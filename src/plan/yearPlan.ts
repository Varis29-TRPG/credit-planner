/** 年度ごとの、試験期の割り振りと単位の見込み（仕様書 S-04） */
import type { PeriodDeadlines } from '../calendar/deadlines.ts'
import type { DateString } from '../domain/date.ts'
import { createPeriod, examPeriodLabels, fiscalYearOfPeriod, type PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { Exam, Subject } from '../domain/records.ts'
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
  isOver: boolean
}

export interface YearPlan {
  periods: PeriodPlan[]
  /** 今までに、この年度に修得した単位 */
  earned: number
  /** これから、この年度の試験で取る予定の単位 */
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
      isOver: examEnd !== undefined && examEnd < today,
    }
  })
  const upcoming = data.subjects.filter(
    (subject) =>
      !isFinishedSubject(subject) &&
      subject.plannedPeriod !== null &&
      fiscalYearOfPeriod(subject.plannedPeriod) === fiscalYear,
  )
  return {
    periods,
    earned: summarizeCredits(data.subjects, data, fiscalYear).earnedThisYear,
    planned: totalCredits(upcoming),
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
