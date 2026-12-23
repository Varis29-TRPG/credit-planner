import { describe, expect, test } from 'vitest'
import { applyCalendars } from '../calendar/deadlines.ts'
import type { GoogleEvent } from '../calendar/parseEvents.ts'
import { sampleEvents } from '../calendar/sampleEvents.ts'
import { addBlockedDay } from '../domain/blockedDays.ts'
import type { DateString } from '../domain/date.ts'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import type { Subject } from '../domain/records.ts'
import {
  completeTasksUpTo,
  setExamPeriod,
  setExamResult,
  updateReport,
  updateSubject,
} from '../domain/subjectEdit.ts'
import type { SyllabusEntry } from '../domain/university.ts'
import type { GradeRecord } from '../gradeImport/parseGradePage.ts'
import { applyImport } from '../gradeImport/reconcile.ts'
import { sampleSyllabus } from '../syllabus/sampleSyllabus.ts'
import { importSyllabus } from '../syllabus/studyTasks.ts'
import { assignPeriods, findPeriodChanges, findUnplacedSubjects } from './assignPeriods.ts'
import { buildStudyPlan } from './studyPlan.ts'

const february = 'exam:2026:2月期'
const april = 'exam:2027:4月期'
const june = 'exam:2027:6月期'
/** 2月期のリポート締切（12月8日）を過ぎた日 */
const today: DateString = '2026-12-24'

const day = (summary: string, date: string, next: string): GoogleEvent => ({
  id: `${summary}${date}`,
  summary,
  start: { date },
  end: { date: next },
})
/** 2026年度の4・6・8月期（実際の日付）。2027年度の仮の締切のもとになる */
const spring = [
  day('4月期試験リポート締切日', '2026-03-03', '2026-03-04'),
  day('4月期体験版締切日', '2026-03-15', '2026-03-16'),
  day('4月期科目修得試験申込期間', '2026-03-27', '2026-04-01'),
  day('4月期科目修得試験日', '2026-04-17', '2026-04-24'),
  day('6月期試験リポート締切日', '2026-05-07', '2026-05-08'),
  day('6月期体験版締切日', '2026-05-19', '2026-05-20'),
  day('6月期科目修得試験申込期間', '2026-05-29', '2026-06-03'),
  day('6月期科目修得試験日', '2026-06-19', '2026-06-26'),
  day('8月期試験リポート締切日', '2026-06-30', '2026-07-01'),
  day('8月期科目修得試験申込期間', '2026-07-24', '2026-07-29'),
  day('8月期科目修得試験日', '2026-08-14', '2026-08-21'),
]

const noResult = { status: null, date: null }
const record = (code: string): GradeRecord => ({
  code,
  shortName: `略称${code}`,
  credits: 2,
  category: 'specialized',
  abolishDate: null,
  grade: null,
  basicReport: noResult,
  advancedReport: noResult,
  exam: null,
  liveSchooling: null,
  inetSchooling: null,
  issues: [],
})
const other = { arrival: 'other', earliestExamPeriod: null, availableFrom: null } as const

/** 2単位で、読む作業が3つある架空の科目を作る */
function setUp(count: number, changes: Record<string, Partial<Subject>> = {}, steps = 3): PlannerData {
  const codes = Array.from({ length: count }, (_, i) => `ZD${String(i + 1).padStart(2, '0')}`)
  const syllabus = codes.map(
    (code): SyllabusEntry => ({
      ...sampleSyllabus[2],
      code,
      name: `架空の科目${code}`,
      readingSteps: Array.from({ length: steps }, (_, i) => `第${i + 1}章`),
    }),
  )
  const registered = applyImport(emptyPlannerData, codes.map(record), {
    sides: {},
    arrivals: Object.fromEntries(codes.map((code) => [code, other])),
    removedCodes: [],
  })
  const data = applyCalendars(importSyllabus(registered, syllabus), { examCalendar: [...spring, ...sampleEvents] }, new Date())
  return Object.entries(changes).reduce((d, [code, change]) => updateSubject(d, code, change), data)
}
const periodOf = (data: PlannerData, code = 'ZD01') => data.subjects.find((s) => s.code === code)?.plannedPeriod
const periods = (data: PlannerData) => data.subjects.map((s) => s.plannedPeriod)
const passBasic = (data: PlannerData, code = 'ZD01') =>
  updateReport(data, `${code}:basic`, { status: 'passed' })

describe('割り振り', () => {
  test('間に合う一番早い期に入れ、5科目を超えたら次の期に回す', () => {
    const data = assignPeriods(setUp(12), today)
    expect(periods(data)).toEqual([
      ...Array<string>(5).fill(april),
      ...Array<string>(5).fill(june),
      'exam:2027:8月期',
      'exam:2027:8月期',
    ])
    expect(buildStudyPlan(data, today).problems).toEqual([])
  })

  test('リポートに合格している科目は、すぐの期に入れる', () => {
    const data = assignPeriods(passBasic(setUp(2), 'ZD02'), today)
    expect(periods(data)).toEqual([april, february])
    expect(data.exams).toMatchObject([
      { subjectCode: 'ZD01', period: april, status: 'planned' },
      { subjectCode: 'ZD02', period: february, status: 'planned' },
    ])
    expect(data.tasks.find((t) => t.id === 'ZD02:takeExam')?.related?.id).toBe(`ZD02:${february}`)
  })

  test('優先順：期限が近い科目 → 残りの作業が少ない科目', () => {
    const base = setUp(7, { ZD07: { abolishDate: '2027-05-31' } })
    const data = assignPeriods(completeTasksUpTo(base, 'ZD06:read:2', today), today)
    expect(periodOf(data, 'ZD07')).toBe(april)
    expect(periodOf(data, 'ZD06')).toBe(april)
    expect(periodOf(data, 'ZD05')).toBe(june)
  })

  test('受けられる最初の期と、学習を始められる日を守る', () => {
    const late = { earliestExamPeriod: june, availableFrom: '2027-04-01' } as const
    expect(periodOf(assignPeriods(setUp(1, { ZD01: late }), today))).toBe(june)
  })

  test('作業が多すぎて1日の上限を超える期には入れない', () => {
    // 作業60個を、1日1つまでの重さにする。4月期の目標日（2月23日）までには62日ある
    const busy = setUp(2, {}, 59)
    const data = { ...busy, settings: { ...busy.settings, dailyMaxCredits: 2 / 60 } }
    expect(periods(assignPeriods(data, today))).toEqual([april, june])
  })

  test('修得済みの科目や、取り方がスクーリングの科目には触らない', () => {
    const data = setUp(2, { ZD01: { grade: 'A' }, ZD02: { route: 'online', routeFixed: true } })
    expect(periods(assignPeriods(data, today))).toEqual([null, null])
    expect(findUnplacedSubjects(assignPeriods(data, today))).toEqual([])
  })
})

describe('組み直し', () => {
  test('自分で決めた期は動かさず、その分をほかの科目で調整する', () => {
    const fixed = ['ZD03', 'ZD04', 'ZD05', 'ZD06'].reduce(
      (data, code) => setExamPeriod(data, code, april),
      setUp(6),
    )
    const data = assignPeriods(fixed, today)
    expect(periods(data)).toEqual([april, june, april, april, april, april])
    // 自分で決めた科目が間に合わなくなっても、動かさずに知らせる
    const later = assignPeriods(data, '2027-03-10')
    expect(periodOf(later, 'ZD03')).toBe(april)
    expect(buildStudyPlan(later, '2027-03-10').problems.map((p) => p.message).join()).toContain('リポート締切を過ぎている')
  })

  test('何度組み直しても、同じ結果になる', () => {
    const data = assignPeriods(setUp(8), today)
    expect(assignPeriods(data, today)).toEqual(data)
  })

  test('余裕日数を切っても、本当の締切に間に合うなら動かさない。過ぎたら次の期へ', () => {
    // 4月期の仮の締切は2027年3月2日
    const data = assignPeriods(setUp(1), today)
    expect(periodOf(assignPeriods(data, '2027-02-27'))).toBe(april)
    expect(periodOf(assignPeriods(data, '2027-03-03'))).toBe(june)
    // まだ計画に入っていなかった科目は、余裕がない期には入れない
    expect(periodOf(assignPeriods(setUp(1), '2027-02-27'))).toBe(june)
  })

  test('申込期間が始まったら、結果を入れるまで動かさない', () => {
    const data = assignPeriods(passBasic(setUp(1)), today)
    for (const date of ['2027-01-15', '2027-01-20', '2027-02-05', '2027-02-20'] as const) {
      expect(periodOf(assignPeriods(data, date))).toBe(february)
    }
  })

  test('締切のあとに出したリポートは、次の期から使う', () => {
    const submit = (submittedDate: DateString) =>
      updateReport(setUp(1), 'ZD01:basic', { status: 'awaitingResult', submittedDate })
    expect(periodOf(assignPeriods(submit('2026-12-08'), today))).toBe(february)
    expect(periodOf(assignPeriods(submit('2026-12-09'), today))).toBe(april)
    // 申込期間が始まっても、間に合わなかった期には残さない
    const late = setExamPeriod(submit('2026-12-09'), 'ZD01', february)
    expect(buildStudyPlan(late, '2027-01-15').problems[0].message).toContain('リポート締切を過ぎている')
  })

  test('不合格や欠席を入れたら、次の期に入れ直す。前の結果は残す', () => {
    const planned = assignPeriods(passBasic(setUp(1)), today)
    const failed = assignPeriods(setExamResult(planned, 'ZD01', 'failed'), '2027-03-03')
    expect(periodOf(failed)).toBe(april)
    expect(failed.exams.map(({ period, status }) => [period, status])).toEqual([
      [february, 'failed'],
      [april, 'planned'],
    ])
    expect(failed.tasks.find((t) => t.kind === 'takeExam')).toMatchObject({ status: 'notStarted' })
  })

  test('変わった科目だけを知らせる。自分で決めた科目は入れない', () => {
    const before = setExamPeriod(assignPeriods(setUp(3), today), 'ZD03', june)
    const after = assignPeriods(before, '2027-03-03')
    expect(findPeriodChanges(before, after).map(({ subject, from, to }) => [subject.code, from, to])).toEqual([
      ['ZD01', april, june],
      ['ZD02', april, june],
    ])
    expect(findPeriodChanges(after, after)).toEqual([])
  })
})

test('勉強できない日が増えて、締切に間に合わなくなったら次の期に組み直す', () => {
  const planned = assignPeriods(setUp(1), today)
  // 作業は4つ。1日に2つまでなので、勉強できる日が2日あれば終わる
  const data = { ...planned, settings: { ...planned.settings, dailyMaxCredits: 1 } }
  const replan = (end: DateString) =>
    periodOf(assignPeriods(addBlockedDay(data, { id: 'x', start: '2026-12-25', end, memo: '' }), today))
  expect(periodOf(data)).toBe(april)
  // 今日と、締切日の3月2日だけ勉強できる
  expect(replan('2027-03-01')).toBe(april)
  expect(replan('2027-03-02')).toBe(june)
})

describe('割り振れない科目', () => {
  test('廃止日までに受けられる期がない', () => {
    const data = assignPeriods(setUp(1, { ZD01: { abolishDate: '2027-03-31' } }), today)
    expect(periodOf(data)).toBeNull()
    expect(findUnplacedSubjects(data)[0].reason).toContain('期限（2027-03-31）')
  })

  test('作業リストがない', () => {
    const data = { ...setUp(1), tasks: [] }
    expect(findUnplacedSubjects(assignPeriods(data, today))[0].reason).toContain('作業リストがない')
  })

  test('締切が1つも分からない', () => {
    const data = { ...setUp(1), calendarEvents: [] }
    expect(findUnplacedSubjects(assignPeriods(data, today))).toHaveLength(1)
  })
})

test('20科目あっても、待たされない速さで終わる', () => {
  const data = setUp(20)
  const start = performance.now()
  assignPeriods(data, today)
  expect(performance.now() - start).toBeLessThan(1000)
})
