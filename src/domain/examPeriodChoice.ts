/** 受ける試験期を自分で選ぶときのルール（仕様書 S-03、3.14） */
import { groupByExamPeriod, type PeriodDeadlines } from '../calendar/deadlines.ts'
import { withTentativeEvents } from '../calendar/tentative.ts'
import { addDays, fiscalYearOf, type DateString } from './date.ts'
import { createPeriod, examPeriodLabels, type PeriodId } from './period.ts'
import type { PlannerData } from './plannerData.ts'
import type { Subject } from './records.ts'
import { hasSubmittedAll } from './reports.ts'
import { maxExamsPerPeriod } from './settings.ts'

export interface ExamPeriodChoice {
  period: PeriodId
  /** 締切（仮のものを含む）。推定もできなければ undefined */
  deadlines: PeriodDeadlines | undefined
  /** この期で受ける予定の、ほかの科目の数 */
  otherCount: number
  /** もう試験が終わった期か（受けたことを記録するために選ぶ） */
  isOver: boolean
  /** この期では受けられないか、受けられないおそれがある理由 */
  problems: string[]
}

/** 終わった試験を「受けた」と記録できる、結果開示日からの日数 */
const resultDays = 60

/** 試験がある月の1日。締切がまだ分からない期を比べるのに使う */
export function firstDayOfExamMonth(period: PeriodId): DateString {
  const [, fiscalYear, label] = period.split(':')
  const month = Number.parseInt(label, 10)
  const year = Number(fiscalYear) + (month <= 3 ? 1 : 0)
  return `${year}-${String(month).padStart(2, '0')}-01` as DateString
}

function findProblems(
  data: PlannerData,
  subject: Subject,
  period: PeriodId,
  deadlines: PeriodDeadlines | undefined,
  otherCount: number,
  today: DateString,
): string[] {
  const problems: string[] = []
  const examMonth = firstDayOfExamMonth(period)
  const { reportDeadline, examApplication, examPeriod } = deadlines?.events ?? {}
  const examEnd = examPeriod?.end ?? examMonth

  if (subject.earliestExamPeriod && examMonth < firstDayOfExamMonth(subject.earliestExamPeriod)) {
    problems.push('受けられる最初の試験期より前です')
  }
  if (subject.abolishDate && examEnd > subject.abolishDate) {
    problems.push(`科目の廃止予定日（${subject.abolishDate}）を過ぎています`)
  }
  if (subject.textbookDeadline && examEnd > subject.textbookDeadline) {
    problems.push(`テキストの対応期限（${subject.textbookDeadline}）を過ぎています`)
  }
  // 締切のあとに出したリポートは、この期の試験には使えない
  if (
    reportDeadline &&
    reportDeadline.end < today &&
    !hasSubmittedAll(data.reports, subject, reportDeadline.end)
  ) {
    problems.push(`リポートの締切（${reportDeadline.end}）を過ぎています`)
  }
  if (examApplication && examApplication.end < today) {
    problems.push(`試験の申込期間（${examApplication.end}まで）が終わっています`)
  }
  if (otherCount >= maxExamsPerPeriod) {
    problems.push(`ほかの科目だけで、1回に受けられる${maxExamsPerPeriod}科目になっています`)
  }
  return problems
}

/** これから受けられる試験期と、受けたばかりの試験期を、今年度と来年度の分だけ並べる */
export function listExamPeriodChoices(
  data: PlannerData,
  subject: Subject,
  today: DateString,
): ExamPeriodChoice[] {
  const fiscalYear = fiscalYearOf(today)
  const known = groupByExamPeriod(withTentativeEvents(data.calendarEvents, today))
  return [fiscalYear, fiscalYear + 1]
    .flatMap((year) => examPeriodLabels.map((label) => createPeriod('exam', year, label).id))
    .flatMap((period) => {
      const deadlines = known.find((group) => group.period === period)
      const examEnd = deadlines?.events.examPeriod?.end
      const isOver = examEnd
        ? examEnd < today
        : firstDayOfExamMonth(period).slice(0, 7) < today.slice(0, 7)
      // 終わった期は、選んでいる期と、結果が出るころの期だけを出す
      const release = deadlines?.events.resultRelease?.end
      const isRecent = release !== undefined && addDays(release, resultDays) >= today
      const hasResult = data.exams.some(
        (exam) =>
          exam.subjectCode === subject.code &&
          exam.period === period &&
          exam.status !== 'planned' &&
          exam.status !== 'applied',
      )
      if (isOver && period !== subject.plannedPeriod && (!isRecent || hasResult)) return []
      const otherCount = data.subjects.filter(
        (other) => other.code !== subject.code && other.plannedPeriod === period,
      ).length
      const problems = isOver
        ? ['この試験は終わっています。受けた場合だけ選んでください']
        : findProblems(data, subject, period, deadlines, otherCount, today)
      return [{ period, deadlines, otherCount, isOver, problems }]
    })
}
