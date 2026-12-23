/** トップ画面に出す、一番近い締切（仕様書 S-01） */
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
import { isExamApplied } from './procedures.ts'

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

export function findNearestDeadline(data: PlannerData, today: DateString): NearestDeadline | null {
  const planned = new Set(
    data.subjects.flatMap((subject) =>
      subject.plannedPeriod && !isFinishedSubject(subject) ? [subject.plannedPeriod] : [],
    ),
  )
  const types: RequiredExamEvent[] = ['reportDeadline', 'examApplication', 'examPeriod']
  // 体験版は、一度受けていれば受け直さなくてよい
  if (!data.settings.webTrialDone) types.push('webTrialDeadline')

  const candidates = groupByExamPeriod(withTentativeEvents(data.calendarEvents, today))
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
  return candidates.toSorted((a, b) => a.date.localeCompare(b.date))[0] ?? null
}
