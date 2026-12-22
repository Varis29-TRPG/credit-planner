/** 大学の公開カレンダーに実際に載っていた予定名と日付。書き方を変えたときに、読めなくなっていないか確かめる */
import type { GoogleEvent } from './parseEvents.ts'

let count = 0
const allDay = (summary: string, start: string, end: string): GoogleEvent => ({
  id: `sample${++count}`,
  summary,
  start: { date: start },
  end: { date: end },
})
const timed = (summary: string, start: string, end: string): GoogleEvent => ({
  id: `sample${++count}`,
  summary,
  start: { dateTime: start },
  end: { dateTime: end },
})

export const sampleEvents: GoogleEvent[] = [
  allDay('12月期試験リポート締切日', '2026-10-20', '2026-10-21'),
  allDay('12月期体験版締切日', '2026-11-04', '2026-11-05'),
  timed('12月期科目修得試験申込期間', '2026-11-12T23:00:00Z', '2026-11-17T14:55:00Z'),
  timed('12月期写真差替期間', '2026-11-16T23:00:00Z', '2026-11-20T14:55:00Z'),
  allDay('12月期受験票発行日', '2026-11-25', '2026-11-26'),
  timed('12月期科目修得試験日', '2026-12-04T01:00:00Z', '2026-12-10T06:00:00Z'),
  allDay('12月期試験結果開示日', '2027-01-07', '2027-01-08'),
  allDay('2月期試験リポート締切日', '2026-12-08', '2026-12-09'),
  allDay('2月期体験版締切日', '2027-01-05', '2027-01-06'),
  timed('2月期科目修得試験申込期間', '2027-01-15T08:00:00+09:00', '2027-01-19T23:55:00+09:00'),
  timed('2月期科目修得試験日', '2027-02-05T10:00:00+09:00', '2027-02-11T15:00:00+09:00'),
  allDay('2月期試験結果開示日', '2027-03-03', '2027-03-04'),
]
