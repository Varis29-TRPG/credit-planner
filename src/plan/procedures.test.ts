import { describe, expect, test } from 'vitest'
import { applyCalendars } from '../calendar/deadlines.ts'
import { sampleEvents } from '../calendar/sampleEvents.ts'
import type { DateString } from '../domain/date.ts'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import {
  completeTasksUpTo,
  setExamPeriod,
  setExamResult,
  setTaskStatus,
  updateReport,
} from '../domain/subjectEdit.ts'
import type { GradeRecord } from '../gradeImport/parseGradePage.ts'
import { applyImport } from '../gradeImport/reconcile.ts'
import { sampleSyllabus } from '../syllabus/sampleSyllabus.ts'
import { importSyllabus } from '../syllabus/studyTasks.ts'
import { assignPeriods } from './assignPeriods.ts'
import { findNearestDeadline } from './nearestDeadline.ts'
import {
  canUndoProcedure,
  completeProcedure,
  findProcedures,
  isExamApplied,
  setExamApplied,
  setWebTrialDone,
  undoProcedure,
} from './procedures.ts'
import { findWarnings } from './warnings.ts'

/** 2月期：リポート締切12月8日、体験版1月5日、申込1月15〜19日、試験2月5〜11日 */
const february = 'exam:2026:2月期'
const now = new Date('2027-01-01T03:00:00Z')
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
const registered = applyImport(emptyPlannerData, ['ZB02', 'ZB03'].map(record), {
  sides: {},
  arrivals: { ZB02: other, ZB03: other },
  removedCodes: [],
})
/** ZB02は記述式（提出方法は未設定）、ZB03は解答選択式（Web） */
const base = applyCalendars(importSyllabus(registered, sampleSyllabus), { examCalendar: sampleEvents }, now)
const trialDone = setWebTrialDone(base, true)
const planned = setExamPeriod(trialDone, 'ZB03', february)
const ready = updateReport(planned, 'ZB03:basic', { status: 'passed' })
const subject = (data: PlannerData, code: string) => data.subjects.find((s) => s.code === code)!
const ids = (data: PlannerData, today: DateString) => findProcedures(data, today).map(({ id }) => id)
const warnings = (data: PlannerData, today: DateString) =>
  findWarnings(data, today, now).filter(({ level }) => level === 'urgent').map(({ message }) => message).join('\n')

describe('Web試験体験版', () => {
  const waiting = setWebTrialDone(ready, false)

  test('試験を受ける予定ができたら出し、受けたら次からは出さない', () => {
    expect(ids(base, '2026-12-24')).toEqual([])
    const [trial] = findProcedures(waiting, '2026-12-24')
    expect(trial).toMatchObject({ id: 'webTrial', subject: null, deadline: '2027-01-05' })
    const done = completeProcedure(waiting, trial, '2026-12-24')
    expect(ids(done, '2026-12-24')).toEqual([])
    expect(undoProcedure(done, trial)).toEqual(waiting)
  })

  test('受ける予定がある、一番早い試験期の締切に合わせる', () => {
    const both = setExamPeriod(waiting, 'ZB02', 'exam:2027:2月期')
    expect(findProcedures(both, '2026-12-24')[0].deadline).toBe('2027-01-05')
  })

  test('3日を切ったら警告し、過ぎても消さない', () => {
    expect(warnings(waiting, '2027-01-02')).toBe('')
    expect(warnings(waiting, '2027-01-03')).toContain('あと2日')
    expect(warnings(waiting, '2027-01-05')).toContain('今日まで')
    expect(warnings(waiting, '2027-01-06')).toContain('締切を過ぎています')
    expect(ids(waiting, '2027-01-06')).toEqual(['webTrial'])
  })
})

describe('試験の申込', () => {
  const id = `applyExam:ZB03:${february}`

  test('申込期間が始まったら出し、済みにすると申込済みになる', () => {
    expect(ids(ready, '2027-01-14')).toEqual([])
    const [apply] = findProcedures(ready, '2027-01-15')
    expect(apply).toMatchObject({ id, deadline: '2027-01-19' })
    const done = completeProcedure(ready, apply, '2027-01-15')
    expect(isExamApplied(done, subject(done, 'ZB03'))).toBe(true)
    expect(ids(done, '2027-01-15')).toEqual([])
    expect(undoProcedure(done, apply)).toEqual(ready)
  })

  test('リポートを出していない科目には出さない', () => {
    expect(ids(planned, '2027-01-15')).toEqual([])
  })

  test('リポートが締切に間に合わなかった科目には出さない', () => {
    const late = updateReport(planned, 'ZB03:basic', { status: 'awaitingResult', submittedDate: '2026-12-09' })
    expect(ids(late, '2027-01-15')).toEqual([])
  })

  test('申込期間を過ぎたら、選び直すように知らせる。申し込んでいれば知らせない', () => {
    expect(warnings(ready, '2027-01-20')).toContain('申し込んでいなければ、受ける試験期を選び直してください')
    const applied = setExamApplied(ready, subject(ready, 'ZB03'), true)
    expect(warnings(applied, '2027-01-20')).toBe('')
  })

  test('申し込んだ試験は、組み直しで動かさない。自分で期を変えたら申込の記録も外す', () => {
    const auto = assignPeriods(updateReport(trialDone, 'ZB03:basic', { status: 'passed' }), '2026-12-24')
    const applied = setExamApplied(auto, subject(auto, 'ZB03'), true)
    expect(subject(assignPeriods(applied, '2027-01-25'), 'ZB03').plannedPeriod).toBe(february)
    const moved = setExamPeriod(applied, 'ZB03', 'exam:2027:4月期')
    const own = moved.exams.filter((exam) => exam.subjectCode === 'ZB03')
    expect(own.map(({ period, status }) => [period, status])).toEqual([['exam:2027:4月期', 'planned']])
  })

  test('全部申し込んだら、「一番近い締切」は試験日になる', () => {
    expect(findNearestDeadline(ready, '2027-01-15')?.label).toBe('申込の終わり')
    const applied = setExamApplied(ready, subject(ready, 'ZB03'), true)
    expect(findNearestDeadline(applied, '2027-01-15')?.label).toBe('試験開始')
  })
})

describe('リポートの提出', () => {
  const start: DateString = '2026-11-20'
  const essay = setExamPeriod(trialDone, 'ZB02', february)
  const written = setTaskStatus(essay, 'ZB02:writeReport:basic', 'done', start)

  test('Web以外のリポートは、書き終えたら出し、済みにすると結果待ちになる', () => {
    expect(ids(essay, start)).toEqual([])
    const [send] = findProcedures(written, start)
    expect(send).toMatchObject({ title: '基本リポートを提出する', deadline: '2026-12-08' })
    const done = completeProcedure(written, send, '2026-11-22')
    expect(done.reports.find((r) => r.id === 'ZB02:basic')).toMatchObject({
      status: 'awaitingResult',
      submittedDate: '2026-11-22',
    })
    expect(ids(done, start)).toEqual([])
  })

  test('郵送にすると、郵送の手続きとして出す', () => {
    const mail = updateReport(written, 'ZB02:basic', { submitMethod: 'mail' })
    expect(findProcedures(mail, start)[0].title).toBe('基本リポートを郵送する')
  })

  test('Webのリポートは、書き終えたときに提出済みになるので出さない', () => {
    const web = setExamPeriod(trialDone, 'ZB03', february)
    expect(ids(setTaskStatus(web, 'ZB03:writeReport:basic', 'done', start), start)).toEqual([])
  })

  test('受ける期が決まっていなくても、忘れないように出す', () => {
    const data = setTaskStatus(trialDone, 'ZB02:writeReport:basic', 'done', start)
    expect(findProcedures(data, start)).toMatchObject([{ kind: 'sendReport', deadline: null }])
  })

  test('取り消しても、あとから入れたほかの記録と、書き終えた作業は残る', () => {
    const [send] = findProcedures(written, start)
    const done = completeProcedure(written, send, start)
    const later = completeTasksUpTo(done, 'ZB03:read:2', start)
    const undone = undoProcedure(later, send)
    expect(ids(undone, start)).toEqual([send.id])
    expect(undone.tasks).toEqual(later.tasks)
  })
})

test('結果を入れたあとは、済みを取り消せない', () => {
  const [apply] = findProcedures(ready, '2027-01-15')
  const done = completeProcedure(ready, apply, '2027-01-15')
  expect(canUndoProcedure(done, apply)).toBe(true)
  expect(canUndoProcedure(setExamResult(done, 'ZB03', 'passed'), apply)).toBe(false)
})
