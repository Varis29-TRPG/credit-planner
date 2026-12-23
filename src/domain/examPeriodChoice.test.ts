import { describe, expect, test } from 'vitest'
import { applyCalendars } from '../calendar/deadlines.ts'
import { sampleEvents } from '../calendar/sampleEvents.ts'
import type { GradeRecord } from '../gradeImport/parseGradePage.ts'
import { applyImport } from '../gradeImport/reconcile.ts'
import { sampleSyllabus } from '../syllabus/sampleSyllabus.ts'
import { applySyllabus, importSyllabus } from '../syllabus/studyTasks.ts'
import type { DateString } from './date.ts'
import { listExamPeriodChoices } from './examPeriodChoice.ts'
import { emptyPlannerData, type PlannerData } from './plannerData.ts'
import type { Subject } from './records.ts'
import {
  findCurrentExamResult,
  findPastExams,
  setExamPeriod,
  setExamResult,
  updateReport,
} from './subjectEdit.ts'

const today = '2026-12-23'
const february = 'exam:2026:2月期'
const april = 'exam:2027:4月期'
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
const codes = ['ZB02', 'ZB03', 'ZC01', 'ZC02', 'ZC03', 'ZC04']
const registered = applyImport(emptyPlannerData, codes.map(record), {
  sides: {},
  arrivals: Object.fromEntries(codes.map((code) => [code, other])),
  removedCodes: [],
})
const initial = applyCalendars(importSyllabus(registered, sampleSyllabus), { examCalendar: sampleEvents }, new Date())

const subjectOf = (data: PlannerData) => data.subjects.find((s) => s.code === 'ZB03')!
const allChoicesOf = (data: PlannerData, date: DateString = today) =>
  listExamPeriodChoices(data, subjectOf(data), date)
/** これから受けられる期だけ */
const choicesOf = (data: PlannerData, date: DateString = today) =>
  allChoicesOf(data, date).filter(({ isOver }) => !isOver)
const problemsOf = (data: PlannerData, period: string, date: DateString = today) =>
  choicesOf(data, date).find((choice) => choice.period === period)!.problems.join('\n')
const change = (changes: Partial<Subject>): PlannerData => ({
  ...initial,
  subjects: initial.subjects.map((s) => (s.code === 'ZB03' ? { ...s, ...changes } : s)),
})

describe('選べる試験期', () => {
  test('終わった期は出さず、来年度の最後の期まで並べる', () => {
    expect(choicesOf(initial).map((c) => c.period)).toEqual([
      february,
      ...['4月期', '6月期', '8月期', '10月期', '12月期', '2月期'].map((label) => `exam:2027:${label}`),
    ])
  })

  test('試験の最終日までは出す', () => {
    expect(choicesOf(initial, '2026-12-10')[0].period).toBe('exam:2026:12月期')
    expect(choicesOf(initial, '2026-12-11')[0].period).toBe(february)
  })

  test('受けたばかりの期は、結果開示日から60日まで、受けた記録のために選べる', () => {
    const over = (data: PlannerData, date: DateString) =>
      allChoicesOf(data, date).filter(({ isOver }) => isOver).map(({ period }) => period)
    // 12月期の結果開示日は2027年1月7日
    expect(over(initial, '2026-12-11')).toEqual(['exam:2026:12月期'])
    expect(over(initial, '2027-03-08')).toContain('exam:2026:12月期')
    expect(over(initial, '2027-03-09')).not.toContain('exam:2026:12月期')
  })

  test('締切が発表されていない期も、選べる', () => {
    expect(choicesOf(initial)[1]).toMatchObject({ period: april, deadlines: undefined, problems: [] })
  })
})

describe('受けられないおそれを知らせる', () => {
  test('リポートを出さないまま締切を過ぎた期。出していれば知らせない', () => {
    expect(problemsOf(initial, february)).toContain('リポートの締切（2026-12-08）')
    const passed = updateReport(initial, 'ZB03:basic', { status: 'passed' })
    expect(problemsOf(passed, february)).toBe('')
  })

  test('申込期間は、最後の日を過ぎたら知らせる', () => {
    const passed = updateReport(initial, 'ZB03:basic', { status: 'passed' })
    expect(problemsOf(passed, february, '2027-01-19')).toBe('')
    expect(problemsOf(passed, february, '2027-01-20')).toContain('申込期間')
  })

  test('廃止予定日・テキストの対応期限・受けられる最初の期', () => {
    expect(problemsOf(change({ abolishDate: '2027-03-31' }), april)).toContain('廃止予定日')
    expect(problemsOf(change({ abolishDate: '2027-03-31' }), february)).not.toContain('廃止予定日')
    expect(problemsOf(change({ textbookDeadline: '2027-03-31' }), april)).toContain('対応期限')
    const late = change({ earliestExamPeriod: 'exam:2027:6月期' })
    expect(problemsOf(late, april)).toContain('最初の試験期より前')
    expect(problemsOf(late, 'exam:2027:6月期')).toBe('')
  })

  test('ほかの科目だけで5科目になったら知らせる', () => {
    const fill = (count: number) =>
      codes
        .filter((code) => code !== 'ZB03')
        .slice(0, count)
        .reduce((data, code) => setExamPeriod(data, code, april), initial)
    expect(problemsOf(fill(4), april)).toBe('')
    expect(problemsOf(fill(5), april)).toContain('5科目')
  })
})

describe('試験期を決める', () => {
  const planned = setExamPeriod(initial, 'ZB03', february)
  const examsOf = (data: PlannerData) => data.exams.map(({ period, status }) => [period, status])
  const examTask = (data: PlannerData) => data.tasks.find((t) => t.id === 'ZB03:takeExam')!

  test('取り方も決まり、予定の試験を作って、作業とつなぐ', () => {
    expect(subjectOf(planned)).toMatchObject({
      plannedPeriod: february,
      periodFixed: true,
      route: 'reportAndExam',
      routeFixed: true,
    })
    expect(examsOf(planned)).toEqual([[february, 'planned']])
    expect(examTask(planned).related).toEqual({ kind: 'exam', id: planned.exams[0].id })
    // シラバスを読み込み直しても、つながりは残る
    expect(applySyllabus(planned)).toEqual(planned)
  })

  test('期を変えると、予定の試験が入れ替わる。任せると消える', () => {
    expect(examsOf(setExamPeriod(planned, 'ZB03', april))).toEqual([[april, 'planned']])
    const cleared = setExamPeriod(planned, 'ZB03', null)
    expect(examsOf(cleared)).toEqual([])
    expect(examTask(cleared).related).toBeNull()
  })

  test('不合格の記録は、次の期を選んでも残る', () => {
    const failed = setExamResult(planned, 'ZB03', 'failed')
    expect(examsOf(failed)).toEqual([[february, 'failed']])
    expect(examsOf(setExamPeriod(failed, 'ZB03', april))).toEqual([
      [february, 'failed'],
      [april, 'planned'],
    ])
  })

  test('次の期の結果を入れても、前の不合格の記録は消えない', () => {
    const retry = setExamPeriod(setExamResult(planned, 'ZB03', 'failed'), 'ZB03', april)
    expect(findCurrentExamResult(retry, 'ZB03')).toBeNull()
    expect(findPastExams(retry, 'ZB03').map((e) => e.period)).toEqual([february])
    const passed = setExamResult(retry, 'ZB03', 'passed')
    expect(examsOf(passed)).toEqual([
      [february, 'failed'],
      [april, 'passed'],
    ])
    expect(subjectOf(passed).status).toBe('completed')
  })

  test('結果を入れてから消すと、予定に戻る', () => {
    const passed = setExamResult(planned, 'ZB03', 'passed')
    expect(subjectOf(passed).status).toBe('completed')
    expect(setExamResult(passed, 'ZB03', null)).toEqual(planned)
  })
})
