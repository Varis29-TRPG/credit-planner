/** 科目一覧（仕様書 S-02）の、並べ方と単位の集計 */
import { fiscalYearOf } from './date.ts'
import { fiscalYearOfPeriod } from './period.ts'
import type { Exam, Report, Schooling, Subject, SubjectStatus } from './records.ts'
import { periodOfSchooling } from './schoolings.ts'

export const subjectGroupLabels = {
  active: '進行中',
  notStarted: '未着手',
  finished: '修得済み',
} as const
export type SubjectGroup = keyof typeof subjectGroupLabels

const groupOfStatus: Record<SubjectStatus, SubjectGroup> = {
  studying: 'active',
  awaitingResult: 'active',
  awaitingExam: 'active',
  notStarted: 'notStarted',
  completed: 'finished',
  recognized: 'finished',
}

/** 状態ごとにまとめる。まとまりの中では、登録した順（成績ページの順）のまま */
export function groupSubjects(subjects: Subject[]): Record<SubjectGroup, Subject[]> {
  const groups: Record<SubjectGroup, Subject[]> = { active: [], notStarted: [], finished: [] }
  for (const subject of subjects) groups[groupOfStatus[subject.status]].push(subject)
  return groups
}

export interface CreditSummary {
  /** 修得済み（認定を含む） */
  earned: number
  /** 結果待ち・試験待ち */
  waiting: number
  /** 未修得（学習中・未着手） */
  remaining: number
  /** 今年度に修得したと分かっている単位 */
  earnedThisYear: number
}

/** いつ修得したかの手がかりになる記録 */
export interface CompletionRecords {
  reports: Report[]
  exams: Exam[]
  schoolings: Schooling[]
}

/** その年度に修得したか。分からなければ null */
export function isCompletedIn(
  subject: Subject,
  records: CompletionRecords,
  fiscalYear: number,
): boolean | null {
  const { completedDate, completionMark: mark } = subject
  if (completedDate !== null) return fiscalYearOf(completedDate) === fiscalYear
  if (mark?.fiscalYear === fiscalYear) return mark.isInYear
  // 前の年度に付けた印なら、今年度の修得ではないと分かる
  if (mark && mark.fiscalYear < fiscalYear) return false
  // 結果は試験期と同じ年度のうちに出るので、合格した試験の期から年度が決まる
  const passedExam = records.exams.find(
    (exam) => exam.subjectCode === subject.code && exam.status === 'passed' && exam.period,
  )
  if (passedExam?.period) return fiscalYearOfPeriod(passedExam.period) === fiscalYear
  const passedSchooling = records.schoolings.find(
    (schooling) => schooling.subjectCode === subject.code && schooling.status === 'passed',
  )
  const period = passedSchooling && periodOfSchooling(passedSchooling)
  if (period) return fiscalYearOfPeriod(period) === fiscalYear
  // リポートに合格したのがこの年度なら、修得したのもこの年度より前ではない
  const hasPassedReport = records.reports.some(
    ({ subjectCode, passedDate }) =>
      subjectCode === subject.code && passedDate && fiscalYearOf(passedDate) === fiscalYear,
  )
  return hasPassedReport ? true : null
}

/** 修得した時期が分からない科目 */
export const findUnknownCompletions = (
  subjects: Subject[],
  records: CompletionRecords,
  fiscalYear: number,
): Subject[] =>
  groupSubjects(subjects).finished.filter((s) => isCompletedIn(s, records, fiscalYear) === null)

export const totalCredits = (subjects: Subject[]): number =>
  subjects.reduce((sum, subject) => sum + subject.credits, 0)

export function summarizeCredits(
  subjects: Subject[],
  records: CompletionRecords,
  fiscalYear: number,
): CreditSummary {
  const finished = groupSubjects(subjects).finished
  const waiting = subjects.filter(
    ({ status }) => status === 'awaitingResult' || status === 'awaitingExam',
  )
  const earned = totalCredits(finished)
  return {
    earned,
    waiting: totalCredits(waiting),
    remaining: totalCredits(subjects) - earned - totalCredits(waiting),
    earnedThisYear: totalCredits(
      finished.filter((s) => isCompletedIn(s, records, fiscalYear)),
    ),
  }
}
