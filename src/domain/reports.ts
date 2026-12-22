import type { Report, ReportType } from './records.ts'
import type { Credits } from './university.ts'

/** リポートと試験で取るときに必要なリポート */
export function requiredReportTypes(credits: Credits): ReportType[] {
  return credits === 4 ? ['basic', 'advanced'] : ['basic']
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
