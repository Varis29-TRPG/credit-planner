import type { Credits } from './university.ts'
import type { Grade, Report, ReportType, Route, SubjectStatus } from './records.ts'
import { requiredReportTypes } from './reports.ts'

/** 状態を決めるのに使う記録 */
export interface StatusEvidence {
  credits: Credits
  route: Route
  grade: Grade | null
  reports: Pick<Report, 'type' | 'status'>[]
  hasPassedExam: boolean
  hasPassedSchooling: boolean
  /** 完了か途中の作業が1つ以上あるか */
  hasStartedTask: boolean
  hasAppliedSchooling: boolean
}

/**
 * 科目の状態を決める（仕様書 3.6「科目の状態の決め方」）。
 * 上から順に当てはめて、最初に当てはまったものにする。
 */
export function decideSubjectStatus(evidence: StatusEvidence): SubjectStatus {
  const { credits, route, grade, reports } = evidence
  const hasReport = (status: Report['status'], type?: ReportType) =>
    reports.some((r) => r.status === status && (type === undefined || r.type === type))

  if (grade === 'recognized') return 'recognized'
  // 評価は修得したときだけ付くので、評価があれば合格している
  if (grade !== null || evidence.hasPassedExam || evidence.hasPassedSchooling) return 'completed'

  // 取り方が未定でも、試験に必要なリポートが全部合格していれば試験を待つだけなので含める
  const canTakeExam = route === 'reportAndExam' || route === 'undecided'
  if (canTakeExam && requiredReportTypes(credits).every((type) => hasReport('passed', type))) {
    return 'awaitingExam'
  }
  if (hasReport('awaitingResult')) return 'awaitingResult'
  if (evidence.hasStartedTask || hasReport('passed') || evidence.hasAppliedSchooling) {
    return 'studying'
  }
  return 'notStarted'
}
