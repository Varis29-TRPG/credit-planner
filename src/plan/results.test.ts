import { describe, expect, test } from 'vitest'
import { applyCalendars } from '../calendar/deadlines.ts'
import { sampleEvents } from '../calendar/sampleEvents.ts'
import type { DateString } from '../domain/date.ts'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import {
  findPastExams,
  recordTakenExam,
  setExamPeriod,
  setExamResult,
  setTaskStatus,
  takeExamSnapshot,
  tasksOfSubject,
  undoExamResult,
  updateReport,
} from '../domain/subjectEdit.ts'
import type { GradeRecord } from '../gradeImport/parseGradePage.ts'
import { applyImport } from '../gradeImport/reconcile.ts'
import { sampleSyllabus } from '../syllabus/sampleSyllabus.ts'
import { applySyllabus, importSyllabus } from '../syllabus/studyTasks.ts'
import { assignPeriods } from './assignPeriods.ts'
import { completeProcedure, findProcedures, setExamApplied } from './procedures.ts'
import { findPendingExams, findPendingReports } from './results.ts'
import { buildStudyPlan } from './studyPlan.ts'

/** 12月期：試験12月4〜10日、結果1月7日。2月期：締切12月8日、試験2月5〜11日、結果3月3日 */
const december = 'exam:2026:12月期'
const february = 'exam:2026:2月期'
/** 2月期の次に締切が分かる期（2026年12月期からの推定） */
const nextPeriod = 'exam:2027:12月期'
const start: DateString = '2026-11-20'
const noResult = { status: null, date: null }
const record = (code: string, changes: Partial<GradeRecord> = {}): GradeRecord => ({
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
  ...changes,
})
const other = { arrival: 'other', earliestExamPeriod: null, availableFrom: null } as const
const decisions = { sides: {}, arrivals: { ZB02: other, ZB03: other }, removedCodes: [] }
const registered = applyImport(emptyPlannerData, [record('ZB02'), record('ZB03')], decisions)
/** ZB02は記述式（提出方法は未設定）、ZB03は解答選択式（Web） */
const base = applyCalendars(importSyllabus(registered, sampleSyllabus), { examCalendar: sampleEvents }, new Date())

const subjectOf = (data: PlannerData, code = 'ZB03') => data.subjects.find((s) => s.code === code)!
const reportOf = (data: PlannerData, code = 'ZB03') => data.reports.find((r) => r.id === `${code}:basic`)!
const tasksOf = (data: PlannerData, code = 'ZB03') =>
  tasksOfSubject(data, code).map(({ title, status }) => [title, status])
const examsOf = (data: PlannerData, code = 'ZB03') =>
  data.exams.filter((e) => e.subjectCode === code).map(({ period, status }) => [period, status])
const submitted = setTaskStatus(base, 'ZB03:writeReport:basic', 'done', start)

describe('リポートの結果', () => {
  test('結果が出るころを、形式ごとの日数から見込む', () => {
    expect(findPendingReports(base)).toEqual([])
    expect(findPendingReports(submitted)).toMatchObject([{ subject: { code: 'ZB03' }, expectedDate: '2026-11-27' }])
    const essay = updateReport(base, 'ZB02:basic', { status: 'awaitingResult', submittedDate: start })
    expect(findPendingReports(essay)[0].expectedDate).toBe('2026-12-11')
    const unknown = updateReport(base, 'ZB03:basic', { status: 'awaitingResult' })
    expect(findPendingReports(unknown)[0].expectedDate).toBeNull()
  })

  const failed = updateReport(submitted, 'ZB03:basic', { status: 'failed' })

  test('不合格なら、書き直しの作業をすぐ後ろに足す', () => {
    expect(tasksOf(failed).slice(3)).toEqual([
      ['基本リポートを書く', 'done'],
      ['基本リポートを書き直す', 'notStarted'],
      ['科目修得試験を受ける', 'notStarted'],
    ])
    expect(tasksOfSubject(failed, 'ZB03').map((t) => t.order)).toEqual([1, 2, 3, 4, 5, 6])
    expect(findPendingReports(failed)).toEqual([])
    // 何度保存し直しても増えない
    expect(applySyllabus(failed)).toEqual(failed)
  })

  test('取り消すと、結果待ちに戻り、書き直しの作業も消える', () => {
    const undone = updateReport(failed, 'ZB03:basic', { status: 'awaitingResult' })
    expect(reportOf(undone)).toEqual(reportOf(submitted))
    expect(tasksOf(undone)).toEqual(tasksOf(submitted))
  })

  test('書き直しを終えると、もう一度結果待ちになる。また不合格なら、もう1つ足す', () => {
    const again = setTaskStatus(failed, 'ZB03:rewrite:basic:1', 'done', '2026-12-01')
    expect(reportOf(again)).toMatchObject({ status: 'awaitingResult', submittedDate: '2026-12-01' })
    const twice = updateReport(again, 'ZB03:basic', { status: 'failed' })
    expect(tasksOf(twice).filter(([title]) => title.includes('書き直す')).map(([, s]) => s)).toEqual(['done', 'notStarted'])
    const passed = updateReport(again, 'ZB03:basic', { status: 'passed' })
    expect(subjectOf(passed).status).toBe('awaitingExam')
  })

  test('Web以外のリポートは、書き直したあとも提出の手続きを出す', () => {
    const written = setTaskStatus(base, 'ZB02:writeReport:basic', 'done', start)
    const sent = completeProcedure(written, findProcedures(written, start)[0], start)
    const bad = updateReport(sent, 'ZB02:basic', { status: 'failed' })
    expect(findProcedures(bad, start)).toEqual([])
    const rewritten = applySyllabus(setTaskStatus(bad, 'ZB02:rewrite:basic:1', 'done', '2026-12-01'))
    expect(findProcedures(rewritten, start).map((p) => p.kind)).toEqual(['sendReport'])
    expect(tasksOf(rewritten, 'ZB02').filter(([title]) => title.includes('書き直す'))).toHaveLength(1)
  })

  test('締切に間に合えば同じ期のまま、間に合わなければ次の期に組み直す', () => {
    const planned = assignPeriods(submitted, start)
    expect(subjectOf(planned).plannedPeriod).toBe(february)
    const bad = updateReport(planned, 'ZB03:basic', { status: 'failed' })
    expect(subjectOf(assignPeriods(bad, '2026-12-01')).plannedPeriod).toBe(february)
    expect(subjectOf(assignPeriods(bad, '2026-12-09')).plannedPeriod).toBe(nextPeriod)
  })

  test('申し込んだあとに不合格と分かったら、その期には残さない', () => {
    const planned = assignPeriods(submitted, start)
    const applied = setExamApplied(planned, subjectOf(planned), true)
    const bad = updateReport(applied, 'ZB03:basic', { status: 'failed' })
    const next = assignPeriods(bad, '2027-01-16')
    expect(subjectOf(next).plannedPeriod).toBe(nextPeriod)
    expect(examsOf(next)).toEqual([[nextPeriod, 'planned']])
  })

  test('成績ページの取り込みで不合格と分かったときも、書き直しを足す', () => {
    const page = record('ZB03', { basicReport: { status: 'failed', date: '2026-12-01' } })
    const next = applyImport(submitted, [record('ZB02'), page], decisions)
    expect(tasksOf(next).map(([title]) => title)).toContain('基本リポートを書き直す')
  })
})

describe('試験の結果', () => {
  const ready = updateReport(base, 'ZB03:basic', { status: 'passed', passedDate: '2026-11-01' })
  const planned = setExamPeriod(ready, 'ZB03', february)
  const pending = (data: PlannerData, today: DateString) => findPendingExams(data, today).map((e) => e.period)

  test('結果開示日になったら聞き、入れたら聞かない', () => {
    expect(pending(planned, '2027-03-02')).toEqual([])
    expect(pending(planned, '2027-03-03')).toEqual([february])
    const applied = setExamApplied(planned, subjectOf(planned), true)
    expect(pending(applied, '2027-03-03')).toEqual([february])
    expect(pending(setExamResult(applied, 'ZB03', 'passed'), '2027-03-03')).toEqual([])
  })

  test('不合格なら、自分で決めた期でも固定を外して、次の期に組み直す', () => {
    const failed = assignPeriods(setExamResult(planned, 'ZB03', 'failed'), '2027-03-03')
    expect(subjectOf(failed)).toMatchObject({ plannedPeriod: nextPeriod, periodFixed: false, route: 'reportAndExam' })
    expect(examsOf(failed)).toEqual([[february, 'failed'], [nextPeriod, 'planned']])
    expect(tasksOf(failed).at(-1)).toEqual(['科目修得試験を受ける', 'notStarted'])
  })

  test('結果を取り消すと、組み直したあとでも元どおりになる。ほかの科目には触らない', () => {
    const taken = setTaskStatus(setExamApplied(planned, subjectOf(planned), true), 'ZB03:takeExam', 'done', '2027-02-05')
    for (const result of ['passed', 'failed', 'absent'] as const) {
      const snapshot = takeExamSnapshot(taken, 'ZB03')
      const entered = assignPeriods(setExamResult(taken, 'ZB03', result), '2027-03-03')
      const later = setTaskStatus(entered, 'ZB02:read:1', 'done', '2027-03-03')
      const undone = undoExamResult(later, snapshot)
      expect(subjectOf(undone)).toEqual(subjectOf(taken))
      expect(examsOf(undone)).toEqual([[february, 'applied']])
      expect(tasksOf(undone)).toEqual(tasksOf(taken))
      expect(tasksOf(undone, 'ZB02')[0][1]).toBe('done')
    }
  })

  test('もう受けた12月期を記録すると、結果開示日に聞く。それまでは動かさず、警告もしない', () => {
    const taken = assignPeriods(recordTakenExam(ready, 'ZB03', december), '2026-12-24')
    expect(subjectOf(taken).plannedPeriod).toBe(december)
    expect(taken.settings.webTrialDone).toBe(true)
    expect(buildStudyPlan(taken, '2026-12-24').problems.filter((p) => p.subjectCode === 'ZB03')).toEqual([])
    expect(buildStudyPlan(taken, '2026-12-24').today.map(({ task }) => task.subjectCode)).not.toContain('ZB03')
    expect(pending(taken, '2027-01-06')).toEqual([])
    expect(pending(taken, '2027-01-07')).toContain(december)
    const failed = assignPeriods(setExamResult(taken, 'ZB03', 'failed'), '2027-01-07')
    expect(subjectOf(failed).plannedPeriod).toBe(february)
    expect(findPastExams(failed, 'ZB03').map(({ period, status }) => [period, status])).toEqual([[december, 'failed']])
  })
})
