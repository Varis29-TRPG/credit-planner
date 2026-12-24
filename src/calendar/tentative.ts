/** 大学カレンダーにまだ載っていない締切を、日程表か、前の年の日付から仮に置く（仕様書 3.2） */
import { addDays, fiscalYearOf, type DateString } from '../domain/date.ts'
import { createPeriod, examPeriodLabels, type PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { CalendarEvent, CalendarEventType } from '../domain/university.ts'
import { inetEvents, requiredExamEvents } from './deadlines.ts'
import { scheduleEvents } from './examSchedule.ts'

/** 締切は毎年ほぼ同じ曜日なので、365日ではなく52週ずらす */
const oneYear = 52 * 7

/** 取り込んだ予定に、足りない締切を仮に足したもの。今年度と来年度の分だけ作る */
export function withTentativeEvents(
  { calendarEvents, examSchedules }: Pick<PlannerData, 'calendarEvents' | 'examSchedules'>,
  today: DateString,
): CalendarEvent[] {
  const all = [...calendarEvents]
  const scheduled = examSchedules.flatMap(scheduleEvents)
  const find = (period: PeriodId, type: CalendarEventType) =>
    all.find((event) => event.period === period && event.eventType === type)

  const thisYear = fiscalYearOf(today)
  for (const fiscalYear of [thisYear, thisYear + 1]) {
    const targets = [
      ...examPeriodLabels.map((label) => ({ kind: 'exam', label, types: requiredExamEvents }) as const),
      ...['前学期', '後学期'].map((label) => ({ kind: 'inetTerm', label, types: inetEvents }) as const),
    ]
    for (const { kind, label, types } of targets) {
      const period = createPeriod(kind, fiscalYear, label).id
      const lastYear = createPeriod(kind, fiscalYear - 1, label).id
      for (const type of types) {
        if (find(period, type)) continue
        // 大学が発表した日程表があれば、推定より優先する
        const announced = scheduled.find((e) => e.period === period && e.eventType === type)
        if (announced) all.push(announced)
        const base = find(lastYear, type)
        if (!base || announced) continue
        all.push({
          ...base,
          id: `previousYearEstimate:${period}:${type}`,
          source: 'previousYearEstimate',
          sourceUid: null,
          start: addDays(base.start, oneYear),
          end: addDays(base.end, oneYear),
          period,
          tentative: true,
        })
      }
    }
  }
  return all
}
