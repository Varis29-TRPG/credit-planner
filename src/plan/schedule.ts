/** 作業を日ごとに割り振る（仕様書 3.4、3.15）。科目や画面のことは知らず、日付と重さだけで決める */
import { addDays, daysBetween, type DateString } from '../domain/date.ts'

export interface ScheduleItem {
  id: string
  /** この日までに終える */
  goal: DateString
  /** この日から始められる */
  availableFrom: DateString
  /** 1日の上限と比べる重さ（単位分） */
  weight: number
}

/** 小数の足し算の誤差で、ちょうど上限の日が「超えた」とならないようにする */
const tolerance = 1e-9

/** その日に出す作業を、順番どおりに選ぶ。items は出す順に並んでいること */
function pickForDay(items: ScheduleItem[], day: DateString, dailyMax: number): ScheduleItem[] {
  const available = items.filter((item) => item.availableFrom <= day)
  // 目標日ごとに、間に合わせるのに必要な1日の数を計算し、一番多いものに合わせる
  const needed = available.map(({ goal }) => {
    const days = Math.max(1, daysBetween(day, goal) + 1)
    return Math.ceil(available.filter((item) => item.goal <= goal).length / days)
  })
  const count = Math.max(1, ...needed)

  const picked: ScheduleItem[] = []
  let total = 0
  for (const item of available.slice(0, count)) {
    if (picked.length > 0 && total + item.weight > dailyMax + tolerance) break
    picked.push(item)
    total += item.weight
  }
  return picked
}

/** from の日から順に割り振り、作業ごとの予定日を返す */
export function schedule(
  items: ScheduleItem[],
  from: DateString,
  dailyMax: number,
): Map<string, DateString> {
  // sort は同じ目標日の並びを変えないので、科目の中の順番は保たれる
  let remaining = items.toSorted((a, b) => a.goal.localeCompare(b.goal))
  const dates = new Map<string, DateString>()
  for (let day = from; remaining.length > 0; day = addDays(day, 1)) {
    const picked = new Set(pickForDay(remaining, day, dailyMax))
    for (const item of picked) dates.set(item.id, day)
    remaining = remaining.filter((item) => !picked.has(item))
  }
  return dates
}
