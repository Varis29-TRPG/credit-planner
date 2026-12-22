import { describe, expect, test } from 'vitest'
import type { GradeRecord } from '../gradeImport/parseGradePage.ts'
import { applyImport } from '../gradeImport/reconcile.ts'
import { sampleSyllabus } from '../syllabus/sampleSyllabus.ts'
import { importSyllabus } from '../syllabus/studyTasks.ts'
import { emptyPlannerData, type PlannerData } from './plannerData.ts'
import {
  addTask,
  completeTasksUpTo,
  deleteTask,
  renameTask,
  setExamResult,
  setSubjectStatus,
  setTaskStatus,
  tasksOfSubject,
  updateReport,
  updateSubject,
} from './subjectEdit.ts'

const today = '2026-12-23'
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
const records = [record('ZB01', 4), record('ZB02', 2), record('ZB03', 2)]
const decisions = { sides: {}, arrivals: { ZB01: other, ZB02: other, ZB03: other }, removedCodes: [] }
/** ZB01は4単位（基本はWeb、応用は記述式）、ZB02は記述式、ZB03は解答選択式 */
const initial = importSyllabus(applyImport(emptyPlannerData, records, decisions), sampleSyllabus)

const subjectOf = (data: PlannerData, code: string) => data.subjects.find((s) => s.code === code)!
const reportOf = (data: PlannerData, id: string) => data.reports.find((r) => r.id === id)!
const statuses = (data: PlannerData, code: string) => tasksOfSubject(data, code).map((t) => t.status)
const titles = (data: PlannerData, code: string) => tasksOfSubject(data, code).map((t) => t.title)

describe('作業の状態を変える', () => {
  test('1つ始めると学習中になり、戻すと未着手に戻る', () => {
    const started = setTaskStatus(initial, 'ZB03:read:1', 'inProgress', today)
    expect(subjectOf(started, 'ZB03').status).toBe('studying')
    const back = setTaskStatus(started, 'ZB03:read:1', 'notStarted', today)
    expect(back).toEqual(initial)
  })

  test('Webで出すリポートを書き終えたら結果待ちになり、取り消すと未提出に戻る', () => {
    const done = setTaskStatus(initial, 'ZB03:writeReport:basic', 'done', today)
    expect(reportOf(done, 'ZB03:basic')).toMatchObject({ status: 'awaitingResult', submittedDate: today })
    expect(subjectOf(done, 'ZB03').status).toBe('awaitingResult')
    expect(setTaskStatus(done, 'ZB03:writeReport:basic', 'notStarted', today)).toEqual(initial)
  })

  test('提出方法がWebでないリポートは、書き終えただけでは提出したことにしない', () => {
    const done = setTaskStatus(initial, 'ZB02:writeReport:basic', 'done', today)
    expect(reportOf(done, 'ZB02:basic').status).toBe('notSubmitted')
  })

  test('合格しているリポートは、作業を戻しても合格のまま', () => {
    const passed = updateReport(initial, 'ZB03:basic', { status: 'passed' })
    const back = setTaskStatus(passed, 'ZB03:writeReport:basic', 'notStarted', today)
    expect(reportOf(back, 'ZB03:basic').status).toBe('passed')
  })
})

describe('ここまで完了', () => {
  test('選んだ作業とそれより前を完了にし、提出したリポートを結果待ちにする', () => {
    const next = completeTasksUpTo(initial, 'ZB02:writeReport:basic', today)
    expect(statuses(next, 'ZB02')).toEqual(['done', 'done', 'done', 'notStarted'])
    expect(reportOf(next, 'ZB02:basic').status).toBe('awaitingResult')
    expect(statuses(next, 'ZB03')).toEqual(statuses(initial, 'ZB03'))
  })

  test('途中の読む作業を選んだら、リポートには触らない', () => {
    const next = completeTasksUpTo(initial, 'ZB01:read:2', today)
    expect(statuses(next, 'ZB01').filter((s) => s === 'done')).toHaveLength(2)
    expect(next.reports).toEqual(initial.reports)
  })

  test('すでに完了している作業の完了日は変えない', () => {
    const first = setTaskStatus(initial, 'ZB03:read:1', 'done', '2026-12-01')
    const next = completeTasksUpTo(first, 'ZB03:read:2', today)
    expect(tasksOfSubject(next, 'ZB03').map((t) => t.doneDate).slice(0, 3)).toEqual(['2026-12-01', today, null])
  })
})

describe('リポートと試験の結果を直す', () => {
  test('4単位科目は、両方合格したら試験待ちになる', () => {
    const basic = updateReport(initial, 'ZB01:basic', { status: 'passed', passedDate: today })
    expect(subjectOf(basic, 'ZB01').status).toBe('studying')
    const both = updateReport(basic, 'ZB01:advanced', { status: 'passed' })
    expect(subjectOf(both, 'ZB01').status).toBe('awaitingExam')
    expect(statuses(both, 'ZB01').slice(4)).toEqual(['done', 'done', 'notStarted'])
  })

  test('間違えて合格にしても、未提出に戻すと元どおりになる', () => {
    const passed = updateReport(initial, 'ZB03:basic', { status: 'passed', passedDate: today })
    expect(updateReport(passed, 'ZB03:basic', { status: 'notSubmitted' })).toEqual(initial)
  })

  test('試験に合格したら修得済みになり、結果を消すと戻る', () => {
    const passed = setExamResult(initial, 'ZB03', 'passed')
    expect(subjectOf(passed, 'ZB03').status).toBe('completed')
    expect(setExamResult(passed, 'ZB03', null)).toEqual(initial)
  })
})

describe('状態を自分で決める', () => {
  const fixed = setSubjectStatus(initial, 'ZB03', 'awaitingExam')

  test('作業や成績ページの取り込みで、自動では変わらない', () => {
    expect(subjectOf(setTaskStatus(fixed, 'ZB03:read:1', 'done', today), 'ZB03').status).toBe('awaitingExam')
    expect(subjectOf(applyImport(fixed, records, decisions), 'ZB03').status).toBe('awaitingExam')
  })

  test('アプリに任せると、記録から決め直す', () => {
    expect(setSubjectStatus(fixed, 'ZB03', null)).toEqual(initial)
  })
})

describe('作業リストを直す', () => {
  test('足した作業は、これから出すリポートの前に入る', () => {
    const next = addTask(initial, 'ZB02', '用語をまとめる', 'x')
    expect(titles(next, 'ZB02')).toEqual([
      'プロローグ・1章を読む',
      '2・3章を読む',
      '用語をまとめる',
      '基本リポートを書く',
      '科目修得試験を受ける',
    ])
    expect(tasksOfSubject(next, 'ZB02').map((t) => t.order)).toEqual([1, 2, 3, 4, 5])
  })

  test('名前の変更と削除は、シラバスを読み込み直しても残る', () => {
    const edited = deleteTask(renameTask(initial, 'ZB02:read:1', '1章だけ読む'), 'ZB02:read:2')
    const next = applyImport(importSyllabus(edited, sampleSyllabus), records, decisions)
    expect(titles(next, 'ZB02')).toEqual(['1章だけ読む', '基本リポートを書く', '科目修得試験を受ける'])
  })
})

test('評価を直すと、状態も決め直す', () => {
  expect(subjectOf(updateSubject(initial, 'ZB03', { grade: 'A' }), 'ZB03').status).toBe('completed')
})

test('ない作業やリポートを直そうとしたら、エラーにする', () => {
  expect(() => setTaskStatus(initial, 'ない', 'done', today)).toThrow('見つかりません')
  expect(() => updateReport(initial, 'ない', {})).toThrow('見つかりません')
})
