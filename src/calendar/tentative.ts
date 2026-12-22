/** 大学カレンダーにまだ載っていない締切を、前の年の日付から推定する（仕様書 3.2） */
import { addDays, fiscalYearOf, type DateString } from '../domain/date.ts'
import { createPeriod, examPeriodLabels, type PeriodId } from '../domain/period.ts'
import type { CalendarEvent } from '../domain/university.ts'
import { requiredExamEvents, type RequiredExamEvent } from './deadlines.ts'

/** 締切は毎年ほぼ同じ曜日なので、365日ではなく52週ずらす */
const oneYear = 52 * 7

/** 取り込んだ予定に、足りない締切の推定を足したもの。今年度と来年度の分だけ作る */
export function withTentativeEvents(events: CalendarEvent[], today: DateString): CalendarEvent[] {
  const all = [...events]
  const find = (period: PeriodId, type: RequiredExamEvent) =>
    all.find((event) => event.period === period && event.eventType === type)

  const thisYear = fiscalYearOf(today)
  for (const fiscalYear of [thisYear, thisYear + 1]) {
    for (const label of examPeriodLabels) {
      const period = createPeriod('exam', fiscalYear, label).id
      const lastYear = createPeriod('exam', fiscalYear - 1, label).id
      for (const type of requiredExamEvents) {
        const base = find(lastYear, type)
        if (!base || find(period, type)) continue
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
