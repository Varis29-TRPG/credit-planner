/** 大学が変えた日付を見つける（仕様書 3.8） */
import type { DateString } from '../domain/date.ts'
import type { CalendarChange, CalendarEvent, DateRange } from '../domain/university.ts'

type Reading = Pick<CalendarEvent, 'eventType' | 'period'>
const isSameReading = (a: Reading, b: Reading) => a.eventType === b.eventType && a.period === b.period
const isSameRange = (a: DateRange, b: DateRange) => a.start === b.start && a.end === b.end
const rangeOf = ({ start, end }: DateRange): DateRange => ({ start, end })

/** 計画に使う予定か。読めない予定は「読み取れなかった予定」で知らせている */
const isUsed = ({ eventType }: CalendarEvent) => eventType !== 'ignorable' && eventType !== 'unknown'

/**
 * 前の予定と新しい予定（同じカレンダーのもの）を比べ、まだ確認していない変更の一覧を更新する。
 * 確認する前に何度も変わったら、最初の日付と最新の日付を残す。元に戻ったら一覧から消す。
 */
export function updateChanges(
  waiting: CalendarChange[],
  before: CalendarEvent[],
  after: CalendarEvent[],
  today: DateString,
): CalendarChange[] {
  const oldIds = new Set(before.map(({ id }) => id))
  // 大学が消して作り直すと識別番号が変わるので、新しく現れた予定からも探す
  const added = after.filter(({ id }) => !oldIds.has(id))
  const takeAdded = (reading: Reading, rawTitle?: string): CalendarEvent | undefined => {
    const found =
      added.find((event) => isSameReading(event, reading) && event.rawTitle === rawTitle) ??
      added.find((event) => isSameReading(event, reading))
    if (found) added.splice(added.indexOf(found), 1)
    return found
  }

  const changes = new Map(waiting.map((change) => [change.eventId, change]))
  const record = (old: Omit<CalendarChange, 'to' | 'fromSchedule'>, next: CalendarEvent | undefined) => {
    const waitingChange = changes.get(old.eventId)
    const from = waitingChange?.from ?? old.from
    changes.delete(old.eventId)
    if (next && isSameRange(from, next)) return
    const eventId = next?.id ?? old.eventId
    const { eventType, period } = old
    const fromSchedule = waitingChange?.fromSchedule ?? false
    changes.set(eventId, { eventId, eventType, period, from, to: next ? rangeOf(next) : null, fromSchedule })
  }

  // 前に消えた予定が、また載った
  for (const change of waiting) {
    if (change.to !== null) continue
    const back = takeAdded(change)
    if (back) record(change, back)
  }
  for (const old of before.filter(isUsed)) {
    const same = after.find((event) => event.id === old.id && isSameReading(event, old))
    if (same && isSameRange(same, old)) continue
    const next = same ?? takeAdded(old, old.rawTitle)
    // 同じ予定が2つ載っていて、片方が消えただけなら、締切は変わっていない
    if (!next && after.some((event) => isSameReading(event, old) && isSameRange(event, old))) continue
    record({ ...old, eventId: old.id, from: rangeOf(old) }, next)
  }
  return [...changes.values()].filter(
    ({ from, to }) => from.end >= today || (to !== null && to.end >= today),
  )
}

/** 急いで見た方がよい変更か（締切が早まった、消えた） */
export const isUrgentChange = ({ from, to }: CalendarChange): boolean =>
  to === null || to.end < from.end
