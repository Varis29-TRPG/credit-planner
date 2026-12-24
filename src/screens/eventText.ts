/** 締切の日付を画面に出す文にする */
import { daysBetween, type DateString } from '../domain/date.ts'
import type { CalendarEvent, CalendarSource, DateRange } from '../domain/university.ts'

/** 例：あと13日、期間中（あと3日）、終了 */
export function describeTiming({ start, end }: CalendarEvent, today: DateString): string {
  if (end < today) return '終了'
  if (start > today) return `あと${daysBetween(today, start)}日`
  return start === end ? '今日' : `期間中（あと${daysBetween(today, end)}日）`
}

const dateFormat = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'UTC',
  month: 'numeric',
  day: 'numeric',
  weekday: 'short',
})
export const formatDate = (date: DateString) => dateFormat.format(new Date(`${date}T00:00:00Z`))

const fullDateFormat = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'UTC',
  month: 'long',
  day: 'numeric',
  weekday: 'long',
})
/** 例：12月24日木曜日 */
export const formatFullDate = (date: DateString) =>
  fullDateFormat.format(new Date(`${date}T00:00:00Z`))

/** 仮の締切がどこから来たか */
const tentativeLabels: Partial<Record<CalendarSource, string>> = {
  nextYearSchedule: '（仮・日程表より）',
  previousYearEstimate: '（仮・推定）',
}

/** 例：1/15(金)〜1/19(火)、3/2(火)（仮・推定） */
export const formatRange = ({ start, end, source }: DateRange & { source?: CalendarSource }) =>
  [
    start === end ? formatDate(start) : `${formatDate(start)}〜${formatDate(end)}`,
    source && tentativeLabels[source],
  ]
    .filter(Boolean)
    .join('')
