/**
 * 日本時間の日付（年-月-日）。例：'2027-03-31'
 *
 * Date型は時刻と時差を含み、日付が1日ずれる原因になるため、文字列で持つ。
 * この形なら、文字列のまま比べても日付の順番になる。
 */
export type DateString = `${number}-${number}-${number}`

/** 日付と時刻（ISO 8601形式）。例：'2026-12-23T03:00:00.000Z' */
export type DateTimeString = string

/** 「年-月-日」の形で、実際にある日付かどうか（2027-02-30 などは false） */
export function isDateString(value: string): value is DateString {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  // ない日付は、エラーになるか別の日に繰り越されるので、元の文字列に戻るかで見分ける
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/** 外から来た文字列を日付として受け取る。日付でなければ、黙って進めずにエラーにする（N-09） */
export function toDateString(value: string): DateString {
  if (!isDateString(value)) {
    throw new Error(`日付として読み取れません：「${value}」`)
  }
  return value
}

/** 日本時間での今日。端末の時差の設定に左右されない */
export function todayInJapan(now: Date = new Date()): DateString {
  const nineHours = 9 * 60 * 60 * 1000
  return toDateString(new Date(now.getTime() + nineHours).toISOString().slice(0, 10))
}

/** 年度（4月〜翌3月）。2027-02-10 は2026年度（仕様書 3.1） */
export function fiscalYearOf(date: DateString): number {
  const [year, month] = date.split('-').map(Number)
  return month >= 4 ? year : year - 1
}

/** 日付を進める（マイナスなら戻す） */
export function addDays(date: DateString, days: number): DateString {
  const next = new Date(`${date}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + days)
  return toDateString(next.toISOString().slice(0, 10))
}

/** from から to までの日数。to が前の日ならマイナス */
export function daysBetween(from: DateString, to: DateString): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / (24 * 60 * 60 * 1000))
}
