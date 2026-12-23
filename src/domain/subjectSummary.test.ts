import { expect, test } from 'vitest'
import type { Report, Subject } from './records.ts'
import { createReport } from './reports.ts'
import { findUnknownCompletions, groupSubjects, summarizeCredits } from './subjectSummary.ts'

const noRecords = { reports: [], exams: [], schoolings: [] }

const subject = (code: string, changes: Partial<Subject>): Subject => ({
  code,
  name: null,
  shortName: `架空の科目${code}`,
  credits: 2,
  category: 'basic',
  abolishDate: null,
  textbookEdition: null,
  textbookDeadline: null,
  arrival: 'other',
  earliestExamPeriod: null,
  availableFrom: null,
  status: 'notStarted',
  statusFixed: false,
  tasksEdited: false,
  route: 'undecided',
  routeFixed: false,
  plannedPeriod: null,
  periodFixed: false,
  grade: null,
  completedDate: null,
  completionMark: null,
  ...changes,
})

const subjects = [
  subject('Z1', { status: 'completed', completedDate: '2026-04-01' }),
  subject('Z2', { status: 'studying', credits: 4 }),
  subject('Z3', { status: 'recognized', credits: 1 }),
  subject('Z4', { status: 'notStarted' }),
  subject('Z5', { status: 'awaitingExam', credits: 4 }),
  subject('Z6', { status: 'awaitingResult' }),
  subject('Z7', { status: 'completed', completedDate: '2026-03-31' }),
]

test('進行中・未着手・修得済みに分け、登録した順のまま並べる', () => {
  const groups = groupSubjects(subjects)
  expect(groups.active.map((s) => s.code)).toEqual(['Z2', 'Z5', 'Z6'])
  expect(groups.notStarted.map((s) => s.code)).toEqual(['Z4'])
  expect(groups.finished.map((s) => s.code)).toEqual(['Z1', 'Z3', 'Z7'])
})

test('単位を集計する。足すと全科目の単位数になる', () => {
  const summary = summarizeCredits(subjects, noRecords, 2026)
  expect(summary).toMatchObject({ earned: 5, waiting: 6, remaining: 6 })
  expect(summary.earned + summary.waiting + summary.remaining).toBe(17)
})

test('今年度の修得は4月からを数え、修得日が分からない科目は別に数える', () => {
  expect(summarizeCredits(subjects, noRecords, 2026)).toMatchObject({ earnedThisYear: 2 })
  expect(findUnknownCompletions(subjects, noRecords, 2026).map((s) => s.code)).toEqual(['Z3'])
})

test('今年度に修得した印を付けた科目は数え、それより前の科目は「不明」から外す', () => {
  const marked = [
    subject('Z1', { status: 'completed', completionMark: { fiscalYear: 2026, isInYear: true } }),
    subject('Z2', { status: 'completed', completionMark: { fiscalYear: 2026, isInYear: false } }),
  ]
  expect(summarizeCredits(marked, noRecords, 2026)).toMatchObject({ earnedThisYear: 2 })
  // 次の年度になったら、どちらも今年度の分には数えない
  expect(summarizeCredits(marked, noRecords, 2027)).toMatchObject({ earnedThisYear: 0 })
})

test('リポートの合格日が今年度なら、印がなくても今年度の修得と数える', () => {
  const target = [subject('Z1', { status: 'completed' }), subject('Z2', { status: 'completed' })]
  const report = (code: string, passedDate: Report['passedDate']): Report => ({
    ...createReport(code, 'basic'),
    status: 'passed',
    passedDate,
  })
  const reports = [report('Z1', '2026-04-10'), report('Z2', '2026-03-31')]
  expect(summarizeCredits(target, { ...noRecords, reports }, 2026).earnedThisYear).toBe(2)
  // 前の年度に合格したリポートだけでは、いつ修得したかは決まらない
  expect(findUnknownCompletions(target, { ...noRecords, reports }, 2026).map((s) => s.code)).toEqual(['Z2'])
})

test('合格した試験の期から、修得した年度を決める', () => {
  const target = [subject('Z1', { status: 'completed' })]
  const exams = [
    { id: 'x', subjectCode: 'Z1', kind: 'creditExam', period: 'exam:2026:2月期', status: 'passed' } as const,
  ]
  expect(summarizeCredits(target, { ...noRecords, exams }, 2026).earnedThisYear).toBe(2)
  expect(summarizeCredits(target, { ...noRecords, exams }, 2027).earnedThisYear).toBe(0)
  expect(findUnknownCompletions(target, { ...noRecords, exams }, 2026)).toEqual([])
})

test('合格したスクーリングの開講月から、修得した年度を決める', () => {
  const target = [subject('Z1', { status: 'completed' })]
  const schoolings = [
    {
      id: 's',
      subjectCode: 'Z1',
      type: 'online',
      classDates: ['2027-02-06', '2027-02-07'],
      absenceDeclared: false,
      status: 'passed',
    } as const,
  ].map((s) => ({ ...s, classDates: [...s.classDates] }))
  expect(summarizeCredits(target, { ...noRecords, schoolings }, 2026).earnedThisYear).toBe(2)
  expect(summarizeCredits(target, { ...noRecords, schoolings }, 2027).earnedThisYear).toBe(0)
})

test('科目がなければ、すべて0', () => {
  expect(summarizeCredits([], noRecords, 2026)).toEqual({
    earned: 0,
    waiting: 0,
    remaining: 0,
    earnedThisYear: 0,
  })
})
