import type { DateString } from './date.ts'
import type { Report, ReportType, Subject } from './records.ts'
import type { Credits } from './university.ts'

/** リポートと試験で取るときに必要なリポート */
export function requiredReportTypes(credits: Credits): ReportType[] {
  return credits === 4 ? ['basic', 'advanced'] : ['basic']
}

/**
 * 試験に必要なリポートを、締切までに全部出したか。
 * 成績ページから登録したリポートは提出日が分からないので、間に合ったものとして扱う。
 */
export function hasSubmittedAll(
  reports: Report[],
  subject: Subject,
  deadline: DateString | null,
): boolean {
  return requiredReportTypes(subject.credits).every((type) =>
    reports.some(
      (report) =>
        report.subjectCode === subject.code &&
        report.type === type &&
        (report.status === 'passed' || report.status === 'awaitingResult') &&
        (deadline === null || report.submittedDate === null || report.submittedDate <= deadline),
    ),
  )
}

export const reportId = (code: string, type: ReportType) => `${code}:${type}`

export const createReport = (code: string, type: ReportType): Report => ({
  id: reportId(code, type),
  subjectCode: code,
  type,
  format: null,
  submitMethod: 'unset',
  status: 'notSubmitted',
  submittedDate: null,
  passedDate: null,
})
