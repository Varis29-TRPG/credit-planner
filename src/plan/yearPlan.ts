/** 年度ごとの、試験期の割り振りと単位の見込み（仕様書 S-04） */
import { groupByInetTerm, type PeriodDeadlines } from '../calendar/deadlines.ts'
import { withTentativeEvents } from '../calendar/tentative.ts'
import { toDateString, type DateString } from '../domain/date.ts'
import { firstDayOfExamMonth } from '../domain/examPeriodChoice.ts'
import { createPeriod, examPeriodLabels, fiscalYearOfPeriod, type PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { Exam, Schooling, Subject } from '../domain/records.ts'
import { findActiveSchooling, periodOfSchooling } from '../domain/schoolings.ts'
import { isFinishedSubject } from '../domain/subjectEdit.ts'
import { summarizeCredits, totalCredits } from '../domain/subjectSummary.ts'
import { findDeadlines } from './studyPlan.ts'

export interface PeriodEntry {
  subject: Subject
  /** この期の試験の結果。まだなら null */
  result: Exam['status'] | null
}

export interface PeriodPlan {
  period: PeriodId
  deadlines: PeriodDeadlines | undefined
  entries: PeriodEntry[]
  /** この期に受ける科目の単位の合計（不合格・欠席だった科目は除く） */
  credits: number
  /** 試験が始まる日。分からなければ、試験がある月の1日 */
  date: DateString
  isOver: boolean
}

export interface SchoolingEntry {
  subject: Subject
  schooling: Schooling
  /** 受講日の1日目か、iNetの試験が始まる日。日程の順に並べるのに使う */
  date: DateString
}

export interface YearPlan {
  periods: PeriodPlan[]
  /** これから受けるスクーリング（日程の順） */
  schoolings: SchoolingEntry[]
  /** 今までに、この年度に修得した単位 */
  earned: number
  /** これから、この年度の試験とスクーリングで取る予定の単位 */
  planned: number
  /** 目標単位。決めていなければ null */
  target: number | null
}

function findEntries(data: PlannerData, period: PeriodId): PeriodEntry[] {
  return data.subjects.flatMap((subject): PeriodEntry[] => {
    const exam = data.exams.find((e) => e.subjectCode === subject.code && e.period === period)
    const hasResult =
      exam?.status === 'passed' || exam?.status === 'failed' || exam?.status === 'absent'
    if (hasResult) return [{ subject, result: exam.status }]
    const isPlanned = subject.plannedPeriod === period && !isFinishedSubject(subject)
    return isPlanned ? [{ subject, result: null }] : []
  })
}

function findSchoolings(data: PlannerData, fiscalYear: number, today: DateString): SchoolingEntry[] {
  const terms = groupByInetTerm(withTentativeEvents(data.calendarEvents, today))
  return data.subjects
    .flatMap((subject): SchoolingEntry[] => {
      const schooling = findActiveSchooling(data, subject.code)
      const period = schooling && periodOfSchooling(schooling)
      if (!period || isFinishedSubject(subject)) return []
      if (fiscalYearOfPeriod(period) !== fiscalYear) return []
      const date =
        schooling.type === 'inet'
          ? terms.find((term) => term.period === period)?.events.inetExam?.start
          : schooling.classDates[0]
      // 日程が分からないときは、年度の終わりに並べる
      return [{ subject, schooling, date: date ?? toDateString(`${fiscalYear + 1}-03-31`) }]
    })
    .toSorted((a, b) => a.date.localeCompare(b.date))
}

export function buildYearPlan(data: PlannerData, fiscalYear: number, today: DateString): YearPlan {
  const deadlines = findDeadlines(data, today)
  const periods = examPeriodLabels.map((label): PeriodPlan => {
    const period = createPeriod('exam', fiscalYear, label).id
    const group = deadlines.get(period)
    const entries = findEntries(data, period)
    const examEnd = group?.events.examPeriod?.end
    return {
      period,
      deadlines: group,
      entries,
      credits: totalCredits(
        entries
          .filter(({ result }) => result === null || result === 'passed')
          .map(({ subject }) => subject),
      ),
      date: group?.events.examPeriod?.start ?? firstDayOfExamMonth(period),
      isOver: examEnd !== undefined && examEnd < today,
    }
  })
  const upcoming = data.subjects.filter(
    (subject) =>
      !isFinishedSubject(subject) &&
      subject.plannedPeriod !== null &&
      fiscalYearOfPeriod(subject.plannedPeriod) === fiscalYear,
  )
  const schoolings = findSchoolings(data, fiscalYear, today)
  return {
    periods,
    schoolings,
    earned: summarizeCredits(data.subjects, data, fiscalYear).earnedThisYear,
    planned: totalCredits([...upcoming, ...schoolings.map(({ subject }) => subject)]),
    target: data.settings.targetCredits[fiscalYear] ?? null,
  }
}

/** 年度の目標単位を変える。null なら決めていない状態に戻す */
export function setTargetCredits(
  data: PlannerData,
  fiscalYear: number,
  target: number | null,
): PlannerData {
  const targetCredits = { ...data.settings.targetCredits }
  if (target === null) delete targetCredits[fiscalYear]
  else targetCredits[fiscalYear] = target
  return { ...data, settings: { ...data.settings, targetCredits } }
}

/** 入力された目標単位を読む。空なら null、数として使えなければ undefined */
export function readTargetCredits(text: string): number | null | undefined {
  const value = text.normalize('NFKC').trim()
  if (value === '') return null
  return /^\d{1,3}$/.test(value) ? Number(value) : undefined
}
