/** 勉強できない日（F-18）の計算と登録 */
import { addDays, daysBetween, type DateString } from './date.ts'
import type { PlannerData } from './plannerData.ts'
import type { BlockedDay } from './records.ts'

/** 開始日から終了日まで（両方を含む） */
export type DateRange = Pick<BlockedDay, 'start' | 'end'>

/** 入力の間違いで何年も計画が止まらないように、1回に登録できる長さを決めておく */
const maxDays = 366

export const isBlocked = (ranges: DateRange[], date: DateString): boolean =>
  ranges.some(({ start, end }) => start <= date && date <= end)

/** 重なっている期間をまとめる。同じ日を2回数えないため */
export function mergeRanges(ranges: DateRange[]): DateRange[] {
  const merged: DateRange[] = []
  for (const { start, end } of ranges.toSorted((a, b) => a.start.localeCompare(b.start))) {
    const last = merged.at(-1)
    if (last && start <= last.end) {
      if (end > last.end) last.end = end
    } else merged.push({ start, end })
  }
  return merged
}

/** from から to まで（両方を含む）のうち、勉強できる日の数。ranges はまとめてあること */
export function countStudyDays(ranges: DateRange[], from: DateString, to: DateString): number {
  if (to < from) return 0
  const blocked = ranges.reduce((sum, range) => {
    const start = range.start > from ? range.start : from
    const end = range.end < to ? range.end : to
    return start <= end ? sum + daysBetween(start, end) + 1 : sum
  }, 0)
  return daysBetween(from, to) + 1 - blocked
}

/** from から to までで、最初の勉強できる日。なければ null */
export function firstStudyDay(
  ranges: DateRange[],
  from: DateString,
  to: DateString,
): DateString | null {
  for (let date = from; date <= to; date = addDays(date, 1)) {
    if (!isBlocked(ranges, date)) return date
  }
  return null
}

/** 登録できない理由。問題がなければ null */
export function findRangeProblem(start: DateString | null, end: DateString | null): string | null {
  if (start === null || end === null) return '日付を入れてください'
  if (end < start) return '終わりの日が、始まりの日より前になっています'
  if (daysBetween(start, end) >= maxDays) return '1回に登録できるのは1年分までです'
  return null
}

export function addBlockedDay(data: PlannerData, day: BlockedDay): PlannerData {
  const problem = findRangeProblem(day.start, day.end)
  if (problem) throw new Error(problem)
  return {
    ...data,
    blockedDays: [...data.blockedDays, day].toSorted((a, b) => a.start.localeCompare(b.start)),
  }
}

export const removeBlockedDay = (data: PlannerData, id: string): PlannerData => ({
  ...data,
  blockedDays: data.blockedDays.filter((day) => day.id !== id),
})
