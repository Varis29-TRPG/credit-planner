/** 結果を入れてほしいリポートと試験（F-20、仕様書 S-01、3.6） */
import { addDays, type DateString } from '../domain/date.ts'
import type { PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { Report, Subject } from '../domain/records.ts'
import { examId, isFinishedSubject } from '../domain/subjectEdit.ts'
import { findDeadlines } from './studyPlan.ts'

export interface PendingExam {
  subject: Subject
  period: PeriodId
}

/** 結果開示日になったのに、結果を入れていない試験 */
export function findPendingExams(data: PlannerData, today: DateString): PendingExam[] {
  const deadlines = findDeadlines(data, today)
  return data.subjects.flatMap((subject): PendingExam[] => {
    const period = subject.plannedPeriod
    if (!period || isFinishedSubject(subject)) return []
    const exam = data.exams.find(({ id }) => id === examId(subject.code, period))
    if (exam?.status !== 'planned' && exam?.status !== 'applied') return []

    const { resultRelease, examPeriod } = deadlines.get(period)?.events ?? {}
    const isReleased = resultRelease
      ? resultRelease.start <= today
      : examPeriod !== undefined && examPeriod.end < today
    return isReleased ? [{ subject, period }] : []
  })
}

export interface PendingReport {
  subject: Subject
  report: Report
  /** 結果が出るころ。提出日か形式が分からなければ null */
  expectedDate: DateString | null
}

/** 結果を待っているリポート。いつ出るか決まっていないので、入れるまで出し続ける */
export function findPendingReports(data: PlannerData): PendingReport[] {
  return data.reports.flatMap((report): PendingReport[] => {
    const subject = data.subjects.find(({ code }) => code === report.subjectCode)
    if (report.status !== 'awaitingResult' || !subject || isFinishedSubject(subject)) return []
    const { submittedDate, format } = report
    const expectedDate =
      submittedDate && format
        ? addDays(submittedDate, data.settings.reportReturnDays[format])
        : null
    return [{ subject, report, expectedDate }]
  })
}
