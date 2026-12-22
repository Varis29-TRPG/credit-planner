import { expect, test } from 'vitest'
import { decideSubjectStatus, type StatusEvidence } from './subjectStatus.ts'

const nothing: StatusEvidence = {
  credits: 2,
  route: 'undecided',
  grade: null,
  reports: [],
  hasPassedExam: false,
  hasPassedSchooling: false,
  hasStartedTask: false,
  hasAppliedSchooling: false,
}
const basic = (status: 'passed' | 'awaitingResult' | 'notSubmitted') => ({ type: 'basic', status }) as const
const advanced = (status: 'passed' | 'awaitingResult' | 'notSubmitted') => ({ type: 'advanced', status }) as const

test.each<[string, Partial<StatusEvidence>, string]>([
  ['何もしていない', {}, 'notStarted'],
  ['評価が「認」', { grade: 'recognized' }, 'recognized'],
  ['評価がある', { grade: 'C' }, 'completed'],
  ['試験に合格', { hasPassedExam: true }, 'completed'],
  ['スクーリングに合格', { hasPassedSchooling: true }, 'completed'],
  ['2単位で基本に合格', { reports: [basic('passed')] }, 'awaitingExam'],
  ['4単位で基本だけ合格', { credits: 4, reports: [basic('passed'), advanced('notSubmitted')] }, 'studying'],
  ['4単位で応用が結果待ち', { credits: 4, reports: [basic('passed'), advanced('awaitingResult')] }, 'awaitingResult'],
  ['4単位で両方合格', { credits: 4, reports: [basic('passed'), advanced('passed')] }, 'awaitingExam'],
  ['スクーリングで取る科目は、リポート合格でも試験待ちにしない', { route: 'online', reports: [basic('passed')] }, 'studying'],
  ['作業を始めた', { hasStartedTask: true }, 'studying'],
  ['スクーリングに申し込んだ', { route: 'inet', hasAppliedSchooling: true }, 'studying'],
])('%s', (_name, evidence, expected) => {
  expect(decideSubjectStatus({ ...nothing, ...evidence })).toBe(expected)
})
