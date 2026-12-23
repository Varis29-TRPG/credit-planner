import { describe, expect, test } from 'vitest'
import { applyCalendars } from '../calendar/deadlines.ts'
import { inetSamples, sampleEvents, schoolingSamples } from '../calendar/sampleEvents.ts'
import type { DateString } from '../domain/date.ts'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import type { Schooling } from '../domain/records.ts'
import { setTaskStatus, tasksOfSubject, updateReport } from '../domain/subjectEdit.ts'
import type { GradeRecord } from '../gradeImport/parseGradePage.ts'
import { applyImport } from '../gradeImport/reconcile.ts'
import { assignPeriods } from '../plan/assignPeriods.ts'
import {
  canUndoProcedure,
  completeProcedure,
  findProcedures,
  undoProcedure,
} from '../plan/procedures.ts'
import { findPendingSchoolings } from '../plan/results.ts'
import { buildStudyPlan } from '../plan/studyPlan.ts'
import { buildYearPlan } from '../plan/yearPlan.ts'
import { sampleSyllabus } from '../syllabus/sampleSyllabus.ts'
import { importSyllabus } from '../syllabus/studyTasks.ts'
import { registerSchooling } from './registerSchooling.ts'
import { declareAbsence, recordSchoolingResult, undoSchoolingResult } from './schoolingResult.ts'

const noResult = { status: null, date: null }
const record = (code: string, credits: 2 | 4, changes: Partial<GradeRecord> = {}): GradeRecord => ({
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
  ...changes,
})
const other = { arrival: 'other', earliestExamPeriod: null, availableFrom: null } as const
const decisions = { sides: {}, arrivals: { ZB01: other, ZB03: other }, removedCodes: [] }
const registered = applyImport(emptyPlannerData, [record('ZB01', 4), record('ZB03', 2)], decisions)
const base = {
  ...applyCalendars(
    importSyllabus(registered, sampleSyllabus),
    { examCalendar: sampleEvents, inetCalendar: inetSamples, schoolingCalendar: schoolingSamples },
    new Date(),
  ),
}
const ready = updateReport(base, 'ZB01:basic', { status: 'passed' })
/** 受講日は2月6・7日 */
const online = registerSchooling(ready, {
  id: 's1',
  subjectCode: 'ZB01',
  type: 'online',
  classDates: ['2027-02-06', '2027-02-07'],
  absenceDeclared: false,
  status: 'applied',
})
/** 試験期間は1月7〜14日 */
const inet = registerSchooling(ready, {
  id: 's2',
  subjectCode: 'ZB03',
  type: 'inet',
  term: 'inetTerm:2026:後学期',
  videoCount: 2,
  status: 'applied',
})

const statusOf = (data: PlannerData): Schooling['status'] => data.schoolings[0].status
const subjectOf = (data: PlannerData, code: string) => data.subjects.find((s) => s.code === code)!
const own = (data: PlannerData, day: DateString) =>
  findProcedures(data, day).filter(({ subject }) => subject !== null)
const today = (data: PlannerData, day: DateString) =>
  buildStudyPlan(data, day).today.filter(({ subject }) => subject.code === 'ZB01')
const attendAll = (data: PlannerData) =>
  setTaskStatus(setTaskStatus(data, 's1:attend:1', 'done', '2027-02-06'), 's1:attend:2', 'done', '2027-02-07')

describe('オンライン・通学の受講から提出まで', () => {
  test('1日目から提出の手続きを出し、締切は最終日の翌日', () => {
    expect(own(online, '2027-02-05')).toEqual([])
    expect(own(online, '2027-02-06')).toMatchObject([
      { kind: 'submitSchooling', title: 'スクーリングの課題と最終試験を提出する', deadline: '2027-02-08' },
    ])
  })

  test('通学は、最終試験だけを提出する', () => {
    const data = { ...online, schoolings: online.schoolings.map((s) => ({ ...s, type: 'onCampus' }) as Schooling) }
    expect(own(data, '2027-02-06')[0].title).toBe('スクーリングの最終試験を提出する')
  })

  test('2日とも受けると受講済み、1日でも取り消すと申込済みに戻る', () => {
    const first = setTaskStatus(online, 's1:attend:1', 'done', '2027-02-06')
    expect(statusOf(first)).toBe('applied')
    const both = attendAll(online)
    expect(statusOf(both)).toBe('attended')
    expect(statusOf(setTaskStatus(both, 's1:attend:2', 'notStarted', '2027-02-07'))).toBe('applied')
  })

  test('提出を済みにすると結果待ちになり、受講の作業も完了になる。取り消せる', () => {
    const [submit] = own(online, '2027-02-07')
    const done = completeProcedure(online, submit, '2027-02-07')
    expect(statusOf(done)).toBe('awaitingResult')
    expect(own(done, '2027-02-07')).toEqual([])
    expect(today(done, '2027-02-08')).toEqual([])
    expect(canUndoProcedure(done, submit)).toBe(true)
    const undone = undoProcedure(done, submit)
    expect(statusOf(undone)).toBe('attended')
    expect(own(undone, '2027-02-07')).toHaveLength(1)
  })
})

describe('出られなくなったとき', () => {
  const absent = declareAbsence(online, 's1', true)

  test('受講と提出を出さず、欠席届だけを出す。元に戻せる', () => {
    expect(own(absent, '2027-02-06').map(({ kind }) => kind)).toEqual(['reportAbsence'])
    expect(today(absent, '2027-02-06')).toEqual([])
    expect(declareAbsence(absent, 's1', false)).toEqual(online)
  })

  test('欠席届を済みにすると欠席になり、試験で取る計画に組み直す', () => {
    const [report] = own(absent, '2027-02-01')
    const done = assignPeriods(completeProcedure(absent, report, '2027-02-01'), '2027-02-01')
    expect(statusOf(done)).toBe('absent')
    expect(subjectOf(done, 'ZB01')).toMatchObject({ route: 'undecided', routeFixed: false })
    expect(subjectOf(done, 'ZB01').plannedPeriod).not.toBeNull()
    expect(tasksOfSubject(done, 'ZB01').map(({ title }) => title)).toContain('応用リポートを書く')
    const undone = undoProcedure(done, report)
    expect(statusOf(undone)).toBe('applied')
    expect(subjectOf(undone, 'ZB01')).toMatchObject({ route: 'online', plannedPeriod: null })
    expect(own(undone, '2027-02-01').map(({ kind }) => kind)).toEqual(['reportAbsence'])
  })
})

describe('結果', () => {
  const pending = (data: PlannerData, day: DateString) =>
    findPendingSchoolings(data, day).map(({ schooling }) => schooling.id)
  const [submit] = own(online, '2027-02-07')
  const waiting = completeProcedure(online, submit, '2027-02-07')

  test('最終日から30日たったら聞く。iNetは試験期間の終わりから数える', () => {
    expect(pending(waiting, '2027-03-08')).toEqual([])
    expect(pending(waiting, '2027-03-09')).toEqual(['s1'])
    const taken = setTaskStatus(inet, 's2:exam', 'done', '2027-01-08')
    expect(statusOf(taken)).toBe('awaitingResult')
    expect(pending(taken, '2027-02-12')).toEqual([])
    expect(pending(taken, '2027-02-13')).toEqual(['s2'])
  })

  test('合格なら修得済みになり、開講した年度の単位に数える', () => {
    const passed = recordSchoolingResult(waiting, 's1', 'passed')
    expect(subjectOf(passed, 'ZB01').status).toBe('completed')
    expect(buildYearPlan(passed, 2026, '2027-03-09')).toMatchObject({ earned: 4, schoolings: [] })
    expect(pending(passed, '2027-03-09')).toEqual([])
  })

  test('不合格なら、試験で取る計画に組み直す。もう終わった基本リポートは残る', () => {
    const failed = assignPeriods(recordSchoolingResult(waiting, 's1', 'failed'), '2027-03-09')
    expect(subjectOf(failed, 'ZB01').route).toBe('undecided')
    expect(tasksOfSubject(failed, 'ZB01').filter(({ status }) => status === 'done').map(({ title }) => title)).toContain('基本リポートを書く')
    expect(tasksOfSubject(failed, 'ZB01').some(({ kind }) => kind === 'attendSchooling')).toBe(false)
  })

  test('取り消すと、組み直したあとでも結果待ちに戻る。終わった受講はまた出さない', () => {
    for (const result of ['passed', 'failed'] as const) {
      const entered = assignPeriods(recordSchoolingResult(waiting, 's1', result), '2027-03-09')
      const undone = undoSchoolingResult(entered, 's1', 'awaitingResult')
      expect(statusOf(undone)).toBe('awaitingResult')
      expect(subjectOf(undone, 'ZB01')).toMatchObject({ route: 'online', plannedPeriod: null })
      expect(today(undone, '2027-03-09')).toEqual([])
      expect(pending(undone, '2027-03-09')).toEqual(['s1'])
    }
  })

  test('不合格のあと、もう一度スクーリングを登録できる。前の記録は残る', () => {
    const failed = recordSchoolingResult(waiting, 's1', 'failed')
    const again = registerSchooling(failed, {
      ...waiting.schoolings[0],
      id: 's9',
      status: 'notApplied',
    } as Schooling)
    expect(again.schoolings.map(({ id, status }) => [id, status])).toEqual([
      ['s1', 'failed'],
      ['s9', 'notApplied'],
    ])
  })

  test('成績ページに結果が載ったら反映する。受ける前の不合格は、前に受けたときのものなので無視する', () => {
    const load = (data: PlannerData, liveSchooling: GradeRecord['liveSchooling']) =>
      statusOf(
        applyImport(
          data,
          [
            record('ZB01', 4, { liveSchooling, grade: liveSchooling === 'passed' ? 'A' : null }),
            record('ZB03', 2),
          ],
          decisions,
        ),
      )
    expect(load(waiting, 'passed')).toBe('passed')
    expect(load(waiting, 'failed')).toBe('failed')
    expect(load(online, 'failed')).toBe('applied')
    expect(load(waiting, null)).toBe('awaitingResult')
  })
})
