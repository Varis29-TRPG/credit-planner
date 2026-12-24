import { describe, expect, test } from 'vitest'
import { applyCalendars } from '../calendar/deadlines.ts'
import { sampleEvents } from '../calendar/sampleEvents.ts'
import { addBlockedDay } from '../domain/blockedDays.ts'
import { addDays, type DateString } from '../domain/date.ts'
import type { PeriodId } from '../domain/period.ts'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import {
  completeTasksUpTo,
  postponeTask,
  resumeTask,
  setExamPeriod,
  setTaskStatus,
  updateReport,
  updateSubject,
} from '../domain/subjectEdit.ts'
import type { GradeRecord } from '../gradeImport/parseGradePage.ts'
import { applyImport } from '../gradeImport/reconcile.ts'
import { sampleSyllabus } from '../syllabus/sampleSyllabus.ts'
import { importSyllabus } from '../syllabus/studyTasks.ts'
import { findNearestDeadline, findNextReportDeadline } from './nearestDeadline.ts'
import { buildStudyPlan } from './studyPlan.ts'

const noResult = { status: null, date: null }
const record = (code: string, credits: 2 | 4): GradeRecord => ({
  code,
  shortName: `略称${code}`,
  credits,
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
const registered = applyImport(
  emptyPlannerData,
  [record('ZB01', 4), record('ZB02', 2), record('ZB03', 2)],
  { sides: {}, arrivals: { ZB01: other, ZB02: other, ZB03: other }, removedCodes: [] },
)
const initial = applyCalendars(importSyllabus(registered, sampleSyllabus), { examCalendar: sampleEvents }, new Date())

/** 2月期：リポート締切は12月8日、目標は12月1日、試験は2月5〜11日 */
const february: PeriodId = 'exam:2026:2月期'
const start: DateString = '2026-11-20'
const planned = setExamPeriod(initial, 'ZB03', february)
const ids = (data: PlannerData, today: DateString) => buildStudyPlan(data, today).today.map(({ task }) => task.id)

describe('今日の作業', () => {
  test('試験期を選んでいない科目は出さない', () => {
    expect(ids(initial, start)).toEqual([])
    expect(ids(planned, start)).toEqual(['ZB03:read:1'])
  })

  test('目標日が近づいたら、間に合うように増やす', () => {
    // 残り4つを、11月30日と12月1日の2日で終える
    expect(ids(planned, '2026-11-30')).toEqual(['ZB03:read:1', 'ZB03:read:2'])
  })

  test('今日やる理由として、何の締切に間に合わせるかを出す。目標日ではなく、本当の締切の日付にする', () => {
    const [first] = buildStudyPlan(planned, start).today
    expect(first.aim).toEqual({ label: '2月期のリポート締切', date: '2026-12-08', tentative: false })
    // 日付が決まっている試験には、間に合わせる締切がない
    const written = planned.tasks
      .filter((task) => task.subjectCode === 'ZB03' && task.kind !== 'takeExam')
      .reduce((data, task) => setTaskStatus(data, task.id, 'done', start), planned)
    const exam = buildStudyPlan(written, '2027-02-05').today.at(-1)
    expect([exam?.task.kind, exam?.aim]).toEqual(['takeExam', null])
  })

  test('余裕日数に入ったら、本当の締切に合わせる', () => {
    const plan = buildStudyPlan(planned, '2026-12-07')
    expect(plan.today).toHaveLength(2)
    expect([...plan.plannedDates.values()].every((date) => date <= '2026-12-08')).toBe(true)
  })

  test('完了しても、今日の分は増えずに残る。先にやるなら次の作業が出る', () => {
    const done = setTaskStatus(planned, 'ZB03:read:1', 'done', start)
    const plan = buildStudyPlan(done, start)
    expect(plan.today.map(({ task }) => [task.id, task.status])).toEqual([['ZB03:read:1', 'done']])
    expect(plan.next?.task.id).toBe('ZB03:read:2')
    expect(ids(done, '2026-11-21')).toEqual(['ZB03:read:2'])
  })

  test('先にやった作業も、今日の作業に並ぶ', () => {
    const both = completeTasksUpTo(planned, 'ZB03:read:2', start)
    expect(ids(both, start)).toEqual(['ZB03:read:1', 'ZB03:read:2'])
  })

  test('途中まで・できなかった作業は、今日は出し直さず、明日また出す', () => {
    const half = postponeTask(planned, 'ZB03:read:1', true, start)
    const plan = buildStudyPlan(half, start)
    expect(plan.today[0].task).toMatchObject({ id: 'ZB03:read:1', status: 'inProgress', postponedOn: start })
    expect(plan.plannedDates.get('ZB03:read:1')).toBe('2026-11-21')
    expect(ids(half, '2026-11-21')).toEqual(['ZB03:read:1'])

    const none = postponeTask(planned, 'ZB03:read:1', false, start)
    expect(none.tasks.find((t) => t.id === 'ZB03:read:1')?.status).toBe('notStarted')
    expect(resumeTask(none, 'ZB03:read:1')).toEqual(planned)
  })

  test('学習を始められる日が先の科目は、前倒しでも出さない', () => {
    const later = updateSubject(planned, 'ZB03', { availableFrom: '2026-11-25' })
    expect(buildStudyPlan(later, start)).toMatchObject({ today: [], next: null })
    expect(ids(later, '2026-11-25')).toEqual(['ZB03:read:1'])
  })
})

describe('試験を受ける日', () => {
  const submitted = updateReport(planned, 'ZB03:basic', { status: 'passed' })
  const ready = completeTasksUpTo(submitted, 'ZB03:writeReport:basic', start)

  test('試験期間の初日に出す', () => {
    expect(buildStudyPlan(ready, '2027-02-04').plannedDates.get('ZB03:takeExam')).toBe('2027-02-05')
    expect(ids(ready, '2027-02-04')).toEqual([])
    expect(ids(ready, '2027-02-05')).toEqual(['ZB03:takeExam'])
  })

  test('受けられなかったら、次の日にまた出す', () => {
    const missed = postponeTask(ready, 'ZB03:takeExam', false, '2027-02-05')
    expect(buildStudyPlan(missed, '2027-02-05').plannedDates.get('ZB03:takeExam')).toBe('2027-02-06')
    expect(ids(missed, '2027-02-06')).toEqual(['ZB03:takeExam'])
  })

  test('試験期間が終わったら、知らせる', () => {
    expect(ids(ready, '2027-02-11')).toEqual(['ZB03:takeExam'])
    const plan = buildStudyPlan(ready, '2027-02-12')
    expect(plan.today).toEqual([])
    expect(plan.problems.map((p) => p.message).join()).toContain('試験期間が終わりました')
  })

  test('リポートを出していない科目の試験は出さない', () => {
    expect(ids(planned, '2027-02-05')).not.toContain('ZB03:takeExam')
  })
})

describe('知らせること', () => {
  const problems = (data: PlannerData, today: DateString) => buildStudyPlan(data, today).problems.map((p) => p.message).join('\n')

  test('リポート締切を過ぎた・締切が分からない', () => {
    expect(problems(planned, '2026-12-08')).not.toContain('締切を過ぎている')
    expect(problems(planned, '2026-12-09')).toContain('リポート締切を過ぎている')
    expect(problems(setExamPeriod(initial, 'ZB03', 'exam:2027:6月期'), start)).toContain('締切が分からない')
  })

  test('1日の上限のせいで間に合わない見込み', () => {
    const all = ['ZB01', 'ZB02', 'ZB03'].reduce((data, code) => setExamPeriod(data, code, february), initial)
    expect(problems(all, start)).toBe('')
    expect(problems(all, '2026-12-08')).toContain('間に合いません')
  })

  test('仮の締切で計画している期', () => {
    const next = setExamPeriod(initial, 'ZB03', 'exam:2027:2月期')
    expect(buildStudyPlan(next, start).estimatedPeriods).toEqual(['2028年2月期（2027年度）'])
    expect(buildStudyPlan(planned, start).estimatedPeriods).toEqual([])
  })
})

describe('一番近い締切', () => {
  test('始まる前は始まりまで、始まったら終わりまでを数える', () => {
    const at = (today: DateString) => findNearestDeadline(planned, today)
    expect(at('2026-12-23')).toMatchObject({ label: '体験版締切', daysLeft: 13 })
    expect(at('2027-01-06')).toMatchObject({ label: '申込開始', daysLeft: 9 })
    expect(at('2027-01-15')).toMatchObject({ label: '申込の終わり', daysLeft: 4 })
    expect(at('2027-02-11')).toMatchObject({ label: '試験の終わり', daysLeft: 0 })
  })

  test('体験版を受けていれば、体験版の締切は出さない', () => {
    const data = { ...planned, settings: { ...planned.settings, webTrialDone: true } }
    expect(findNearestDeadline(data, '2026-12-23')?.label).toBe('申込開始')
  })

  test('締切がなければ null', () => {
    expect(findNearestDeadline(emptyPlannerData, start)).toBeNull()
  })
})

describe('次のリポート締切', () => {
  test('締切の当日までは出し、過ぎたら次の期のものを出す。受ける予定がない期でも出す', () => {
    const at = (today: DateString) => findNextReportDeadline(planned, today)
    const first = at('2026-12-01')!
    expect(first).toMatchObject({ label: 'リポート締切', period: 'exam:2026:2月期', tentative: false })
    expect(at(first.date)).toMatchObject({ period: 'exam:2026:2月期', daysLeft: 0 })
    const next = at(addDays(first.date, 1))!
    expect(next.period).not.toBe('exam:2026:2月期')
    expect(next.tentative).toBe(true)
  })

  test('締切が分からなければ null', () => {
    expect(findNextReportDeadline(emptyPlannerData, start)).toBeNull()
  })
})

describe('勉強できない日', () => {
  const block = (data: PlannerData, from: DateString, end: DateString) =>
    addBlockedDay(data, { id: `${from}`, start: from, end, memo: '' })

  test('作業を出さず、先にやる作業だけを用意する', () => {
    const plan = buildStudyPlan(block(planned, start, '2026-11-21'), start)
    expect(plan).toMatchObject({ today: [], isBlockedToday: true })
    expect(plan.next?.task.id).toBe('ZB03:read:1')
    expect(plan.plannedDates.get('ZB03:read:1')).toBe('2026-11-22')
  })

  test('その日に済ませた作業は、今日の作業に残る', () => {
    const done = setTaskStatus(block(planned, start, start), 'ZB03:read:1', 'done', start)
    expect(ids(done, start)).toEqual(['ZB03:read:1'])
  })

  const submitted = updateReport(planned, 'ZB03:basic', { status: 'passed' })
  const ready = completeTasksUpTo(submitted, 'ZB03:writeReport:basic', start)
  const examDate = (data: PlannerData, today: DateString) =>
    buildStudyPlan(data, today).plannedDates.get('ZB03:takeExam')

  test('試験は、試験期間の中で最初の勉強できる日に出す', () => {
    const trip = block(ready, '2027-02-04', '2027-02-07')
    expect(examDate(trip, '2027-02-01')).toBe('2027-02-08')
    const missed = postponeTask(block(ready, '2027-02-06', '2027-02-07'), 'ZB03:takeExam', false, '2027-02-05')
    expect(examDate(missed, '2027-02-05')).toBe('2027-02-08')
  })

  test('試験を受けられる日が残っていなければ、知らせる', () => {
    const plan = buildStudyPlan(block(ready, '2027-02-01', '2027-02-20'), start)
    expect(plan.problems.map((p) => p.message).join()).toContain('受けられる日が残っていません')
  })
})
