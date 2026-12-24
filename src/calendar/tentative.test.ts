import { expect, test } from 'vitest'
import { emptyPlannerData } from '../domain/plannerData.ts'
import { applyCalendars, groupByExamPeriod } from './deadlines.ts'
import type { GoogleEvent } from './parseEvents.ts'
import { sampleEvents } from './sampleEvents.ts'
import { withTentativeEvents } from './tentative.ts'

const today = '2026-12-23'
const day = (id: string, summary: string, date: string, next: string): GoogleEvent => ({
  id,
  summary,
  start: { date },
  end: { date: next },
})
/** 2026年度の4月期（実際の日付） */
const april2026 = [
  day('a1', '4月期試験リポート締切日', '2026-03-03', '2026-03-04'),
  day('a2', '4月期体験版締切日', '2026-03-15', '2026-03-16'),
  day('a3', '4月期科目修得試験申込期間', '2026-03-27', '2026-04-01'),
  day('a4', '4月期科目修得試験日', '2026-04-17', '2026-04-24'),
  day('a5', '4月期試験結果開示日', '2026-05-19', '2026-05-20'),
]
const read = (events: GoogleEvent[]) => applyCalendars(emptyPlannerData, { examCalendar: events }, new Date()).calendarEvents
const april2027 = (events: GoogleEvent[]) =>
  groupByExamPeriod(withTentativeEvents({ calendarEvents: read(events), examSchedules: [] }, today)).find((g) => g.period === 'exam:2027:4月期')!

test('載っていない期の締切を、前の年の同じ曜日から推定する', () => {
  const { events, problems } = april2027(april2026)
  // 2026年3月3日も、2027年3月2日も火曜日
  expect(events.reportDeadline).toMatchObject({ start: '2027-03-02', tentative: true, source: 'previousYearEstimate' })
  expect(events.examPeriod).toMatchObject({ start: '2027-04-16', end: '2027-04-22' })
  expect(problems).toEqual([])
})

test('本物が載ったら、本物を使う', () => {
  const real = day('b1', '4月期試験リポート締切日', '2027-02-23', '2027-02-24')
  expect(april2027([...april2026, real]).events.reportDeadline).toMatchObject({ start: '2027-02-23', tentative: false })
})

test('一部だけ載っている期は、読み落としかもしれないので知らせる', () => {
  const real = day('b2', '4月期体験版締切日', '2027-03-14', '2027-03-15')
  expect(april2027([...april2026, real]).problems).toContain(
    'リポート締切を読み取れていません。仮の日付で計画しています',
  )
})

test('来年度の2月期は、今年度の2月期から推定する。もとの予定は変えない', () => {
  const events = read(sampleEvents)
  const all = withTentativeEvents({ calendarEvents: events, examSchedules: [] }, today)
  expect(all.slice(0, events.length)).toEqual(events)
  const next = all.find((e) => e.period === 'exam:2027:2月期' && e.eventType === 'reportDeadline')
  expect(next?.start).toBe('2027-12-07')
})
