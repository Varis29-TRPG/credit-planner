/** トップ画面の「次の締切」に出す、一番近い締切と、次のリポート締切（仕様書 S-01） */
import {
  groupByExamPeriod,
  requiredEventLabels,
  type RequiredExamEvent,
} from '../calendar/deadlines.ts'
import { withTentativeEvents } from '../calendar/tentative.ts'
import { daysBetween, type DateString } from '../domain/date.ts'
import type { PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import { isFinishedSubject } from '../domain/subjectEdit.ts'
import { findActiveSchooling, periodOfSchooling } from '../domain/schoolings.ts'
import { isExamApplied } from './procedures.ts'
import { findSchoolingApplications } from './schoolingPlan.ts'

export interface NearestDeadline {
  period: PeriodId
  /** 例：リポート締切、申込開始、申込の終わり */
  label: string
  date: DateString
  daysLeft: number
  tentative: boolean
}

/** 期間がある予定は、始まる前なら始まりまで、始まったら終わりまでを数える */
const rangeLabels: Partial<Record<RequiredExamEvent, [start: string, end: string]>> = {
  examApplication: ['申込開始', '申込の終わり'],
  examPeriod: ['試験開始', '試験の終わり'],
}

/** その期に受ける科目を、全部申し込んだか */
function isAllApplied(data: PlannerData, period: PeriodId): boolean {
  const applied = data.subjects
    .filter((subject) => subject.plannedPeriod === period && !isFinishedSubject(subject))
    .map((subject) => isExamApplied(data, subject))
  return applied.length > 0 && applied.every((isApplied) => isApplied !== false)
}

/** 登録したスクーリングの、申込と受講日 */
function findSchoolingDates(data: PlannerData, today: DateString): NearestDeadline[] {
  return data.subjects.flatMap((subject): NearestDeadline[] => {
    const schooling = findActiveSchooling(data, subject.code)
    const period = schooling && periodOfSchooling(schooling)
    if (!period || isFinishedSubject(subject)) return []
    const at = (label: string, date: DateString, tentative = false): NearestDeadline => ({
      period,
      label,
      date,
      daysLeft: daysBetween(today, date),
      tentative,
    })
    if (schooling.status === 'notApplied') {
      const application = findSchoolingApplications(data, period, today).find(
        ({ end }) => end >= today,
      )
      if (!application) return []
      return application.start <= today
        ? [at('スクーリング申込の終わり', application.end, application.tentative)]
        : [at('スクーリング申込開始', application.start, application.tentative)]
    }
    const next =
      schooling.type === 'inet' || schooling.absenceDeclared
        ? undefined
        : schooling.classDates.find((date) => date >= today)
    return next ? [at('スクーリング受講日', next)] : []
  })
}

/** 次のリポート締切。いつも出すので、受ける予定に関係なく、全部の試験期から選ぶ */
export function findNextReportDeadline(data: PlannerData, today: DateString): NearestDeadline | null {
  const deadlines = groupByExamPeriod(withTentativeEvents(data, today)).flatMap(
    ({ period, events: { reportDeadline } }): NearestDeadline[] =>
      reportDeadline && reportDeadline.end >= today
        ? [
            {
              period,
              label: requiredEventLabels.reportDeadline,
              date: reportDeadline.end,
              daysLeft: daysBetween(today, reportDeadline.end),
              tentative: reportDeadline.tentative,
            },
          ]
        : [],
  )
  return deadlines.toSorted((a, b) => a.date.localeCompare(b.date))[0] ?? null
}

export function findNearestDeadline(data: PlannerData, today: DateString): NearestDeadline | null {
  const planned = new Set(
    data.subjects.flatMap((subject) =>
      subject.plannedPeriod && !isFinishedSubject(subject) ? [subject.plannedPeriod] : [],
    ),
  )
  const types: RequiredExamEvent[] = ['reportDeadline', 'examApplication', 'examPeriod']
  // 体験版は、一度受けていれば受け直さなくてよい
  if (!data.settings.webTrialDone) types.push('webTrialDeadline')

  const candidates = groupByExamPeriod(withTentativeEvents(data, today))
    .filter(({ period }) => planned.size === 0 || planned.has(period))
    .flatMap(({ period, events }) =>
      types.flatMap((type): NearestDeadline[] => {
        const event = events[type]
        if (!event || event.end < today) return []
        if (type === 'examApplication' && isAllApplied(data, period)) return []
        const hasStarted = event.start <= today
        const date = hasStarted ? event.end : event.start
        const label = rangeLabels[type]?.[hasStarted ? 1 : 0] ?? requiredEventLabels[type]
        return [
          { period, label, date, daysLeft: daysBetween(today, date), tentative: event.tentative },
        ]
      }),
    )
  return (
    [...candidates, ...findSchoolingDates(data, today)].toSorted((a, b) =>
      a.date.localeCompare(b.date),
    )[0] ?? null
  )
}
