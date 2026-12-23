import { describe, expect, test, vi } from 'vitest'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import { applyCalendars, needsImport } from './deadlines.ts'
import { fetchAllCalendars } from './fetchEvents.ts'
import type { GoogleEvent } from './parseEvents.ts'
import { sampleEvents, schoolingSamples } from './sampleEvents.ts'

const now = new Date('2026-12-24T03:00:00Z')
const take = (data: PlannerData, events: GoogleEvent[]) => applyCalendars(data, { examCalendar: events }, now)
const day = (date: string, next: string) => ({ start: { date }, end: { date: next } })
const replace = (summary: string, change: Partial<GoogleEvent>, events = sampleEvents) =>
  events.map((event) => (event.summary === summary ? { ...event, ...change } : event))
const without = (summary: string) => sampleEvents.filter((event) => event.summary !== summary)

const trial = '2月期体験版締切日' // 2027-01-05
const start = take(emptyPlannerData, sampleEvents)
const from = { start: '2027-01-05', end: '2027-01-05' }
const base = { eventType: 'webTrialDeadline', period: 'exam:2026:2月期', from }

describe('大学が日付を変えた', () => {
  test('初めて取り込んだときと、変わっていないときは、何も知らせない', () => {
    expect(start.calendarChanges).toEqual([])
    expect(take(start, sampleEvents).calendarChanges).toEqual([])
  })

  test('前の日付と新しい日付を残し、予定にはすぐ反映する。確認するまで消えない', () => {
    const moved = replace(trial, day('2027-01-03', '2027-01-04'))
    const next = take(start, moved)
    const to = { start: '2027-01-03', end: '2027-01-03' }
    expect(next.calendarChanges).toMatchObject([{ ...base, to }])
    expect(next.calendarEvents.find((e) => e.rawTitle === trial)).toMatchObject(to)
    expect(take(next, moved).calendarChanges).toEqual(next.calendarChanges)
    // 確認したら、同じ変更はもう知らせない
    expect(take({ ...next, calendarChanges: [] }, moved).calendarChanges).toEqual([])
  })

  test('確認する前にまた変わったら、最初の日付と最新の日付を出す。元に戻れば消す', () => {
    const first = take(start, replace(trial, day('2027-01-03', '2027-01-04')))
    const second = take(first, replace(trial, day('2027-01-08', '2027-01-09')))
    expect(second.calendarChanges).toMatchObject([{ ...base, to: { start: '2027-01-08' } }])
    expect(take(second, sampleEvents).calendarChanges).toEqual([])
  })

  test('消して作り直して識別番号が変わっても、同じ予定として比べる', () => {
    expect(take(start, replace(trial, { id: 'new' })).calendarChanges).toEqual([])
    const moved = take(start, replace(trial, { id: 'new', ...day('2027-01-08', '2027-01-09') }))
    expect(moved.calendarChanges).toMatchObject([{ ...base, to: { start: '2027-01-08' } }])
  })

  test('消えたら知らせる。また載ったら、消えたという知らせをやめる', () => {
    const gone = take(start, without(trial))
    expect(gone.calendarChanges).toMatchObject([{ ...base, to: null }])
    expect(take(gone, without(trial)).calendarChanges).toEqual(gone.calendarChanges)
    expect(take(gone, sampleEvents).calendarChanges).toEqual([])
    const back = take(gone, replace(trial, { id: 'new', ...day('2027-01-08', '2027-01-09') }))
    expect(back.calendarChanges).toMatchObject([{ ...base, to: { start: '2027-01-08' } }])
  })

  test('2つ載っていた同じ予定の片方が消えても、知らせない', () => {
    const twice = [...sampleEvents, { ...sampleEvents.find((e) => e.summary === trial)!, id: 'twice' }]
    expect(take(take(emptyPlannerData, twice), sampleEvents).calendarChanges).toEqual([])
  })

  test('終わった予定と、計画に使わない予定は知らせない。過ぎた日に早まったときは知らせる', () => {
    expect(take(start, without('12月期体験版締切日')).calendarChanges).toEqual([])
    expect(take(start, without('12月期写真差替期間')).calendarChanges).toEqual([])
    const past = take(start, replace(trial, day('2026-12-20', '2026-12-21')))
    expect(past.calendarChanges).toMatchObject([{ ...base, to: { end: '2026-12-20' } }])
  })

  test('スクーリングの一次と二次を取り違えない', () => {
    const load = (data: PlannerData, events: GoogleEvent[]) => applyCalendars(data, { schoolingCalendar: events }, now)
    const summary = '二次申込期間(2月開講スクーリング)'
    const end = { dateTime: '2027-01-17T14:59:00Z' }
    const { calendarChanges } = load(load(emptyPlannerData, schoolingSamples), replace(summary, { id: 'new', end }, schoolingSamples))
    expect(calendarChanges).toMatchObject([
      { from: { start: '2027-01-15', end: '2027-01-16' }, to: { start: '2027-01-15', end: '2027-01-17' } },
    ])
  })
})

describe('取り込みに失敗した', () => {
  const fetchWith = (broken: unknown[]) =>
    fetchAllCalendars(
      'test-key',
      '2025-04-01',
      vi.fn<typeof fetch>(async (url) =>
        new Response(JSON.stringify({ items: String(url).includes('vceik29') ? broken : [sampleEvents[0]] })),
      ),
    )

  test.each([
    ['1件もない', [], '予定が1件もありません'],
    ['日付がない', [{ id: 'x', summary: '謎' }], '日付がありません'],
  ])('中身がおかしいカレンダーだけを失敗にして、ほかは取り込む：%s', async (_name, broken, expected) => {
    const { events, errors } = await fetchWith(broken)
    expect(Object.keys(events)).toEqual(['examCalendar', 'schoolingCalendar'])
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain(expected)
  })

  test('失敗したカレンダーの予定は、消えたことにしない。次に開いたときに読み直す', () => {
    const next = applyCalendars(start, { schoolingCalendar: schoolingSamples }, null, '2026-12-24')
    expect(next.calendarChanges).toEqual([])
    expect(next.calendarEvents.filter((e) => e.source === 'examCalendar')).toHaveLength(sampleEvents.length)
    expect(needsImport(next, now)).toBe(true)
  })
})
