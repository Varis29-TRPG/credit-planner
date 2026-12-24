import { describe, expect, test } from 'vitest'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import type { ExamSchedule } from '../domain/university.ts'
import { applyCalendars, groupByExamPeriod } from './deadlines.ts'
import { importExamSchedule, parseExamSchedule } from './examSchedule.ts'
import type { GoogleEvent } from './parseEvents.ts'
import { sampleEvents } from './sampleEvents.ts'
import { sampleSchedule } from './sampleSchedule.ts'
import { withTentativeEvents } from './tentative.ts'

const today = '2026-12-24'
const now = new Date('2026-12-24T03:00:00Z')
/** 4月期だけを変えた日程表 */
const withApril = (change: object): ExamSchedule => ({
  ...sampleSchedule,
  periods: sampleSchedule.periods.map((p, i) => (i === 0 ? { ...p, ...change } : p)),
})
const errorsOf = (value: unknown) => {
  const result = parseExamSchedule(JSON.stringify(value))
  return result.ok ? [] : result.errors
}

describe('日程表のファイルを読む', () => {
  test('正しいファイルは、そのまま読める', () => {
    expect(parseExamSchedule(JSON.stringify(sampleSchedule))).toEqual({ ok: true, schedule: sampleSchedule })
  })

  test('日程表ではないファイルは読まない', () => {
    expect(parseExamSchedule('{こわれた')).toMatchObject({ ok: false })
    for (const value of [[], {}, null, { fiscalYear: 2027 }]) {
      expect(errorsOf(value)[0]).toContain('日程表のファイルではありません')
    }
  })

  test('試験期が抜けていたり、2つあったりしたら読まない', () => {
    const { periods } = sampleSchedule
    expect(errorsOf({ ...sampleSchedule, periods: periods.slice(1) }).join()).toContain('2027年4月期（2027年度）：入っていません')
    expect(errorsOf({ ...sampleSchedule, periods: [...periods, periods[0]] }).join()).toContain('2つ入っています')
    expect(errorsOf({ ...sampleSchedule, periods: [...periods, { label: '5月期' }] }).join()).toContain('試験期が7つあります')
  })

  test.each([
    ['ない日付', { reportDeadline: '2027-02-30' }, '実際にない日付'],
    ['日付の抜け', { ticketIssue: undefined }, '日付が抜けている'],
    ['期間の終わりの抜け', { exam: { start: '2027-04-15' } }, '日付が抜けている'],
    ['順番の間違い', { reportDeadline: '2027-03-28' }, '順番がおかしい'],
    ['始まりと終わりの逆', { application: { start: '2027-03-29', end: '2027-03-25' } }, '順番がおかしい'],
    ['体験版の締切がリポート締切より前になる', { reportDeadline: '2027-03-15' }, '順番がおかしい'],
    ['月の間違い', { exam: { start: '2027-05-01', end: '2027-05-07' } }, '4月ではありません'],
  ])('%s を見つける', (_, change, message) => {
    expect(errorsOf(withApril(change)).join()).toContain(message)
  })

  test('年度の間違いを見つける', () => {
    expect(errorsOf({ ...sampleSchedule, fiscalYear: 2026 })).toHaveLength(6)
  })
})

const start = applyCalendars(emptyPlannerData, { examCalendar: sampleEvents }, now)
const load = (data: PlannerData, schedule = sampleSchedule) => importExamSchedule(data, schedule, today)
const april = (data: PlannerData) =>
  groupByExamPeriod(withTentativeEvents(data, today)).find((g) => g.period === 'exam:2027:4月期')!

describe('日程表の日付を、仮の締切に使う', () => {
  test('推定より優先する。体験版の締切は、申込期間の初日の10日前', () => {
    const { events, problems } = april(load(start))
    expect(events).toMatchObject({
      reportDeadline: { start: '2027-03-01', source: 'nextYearSchedule', tentative: true },
      webTrialDeadline: { start: '2027-03-15' },
      examApplication: { start: '2027-03-25', end: '2027-03-29' },
      examPeriod: { start: '2027-04-15', end: '2027-04-21' },
      resultRelease: { start: '2027-05-17' },
    })
    expect(problems).toEqual([])
  })

  test('来年度の6つの期が全部、日程表の日付になる。同じ締切が2つ並ばない', () => {
    const periods = groupByExamPeriod(withTentativeEvents(load(start), today)).filter((g) => g.period.startsWith('exam:2027:'))
    expect(periods).toHaveLength(6)
    for (const { events, problems } of periods) {
      expect(Object.values(events).map(({ source }) => source)).toEqual(Array(5).fill('nextYearSchedule'))
      expect(problems).toEqual([])
    }
  })

  test('カレンダーに載っている日付は変えない', () => {
    const data = load(start)
    expect(data.calendarEvents).toEqual(start.calendarEvents)
  })

  test('同じ年度のものは置き換え、ほかの年度のものは残す', () => {
    const other = { ...sampleSchedule, fiscalYear: 2026 }
    const next = load(load({ ...start, examSchedules: [other] }), withApril({ reportDeadline: '2027-02-28' }))
    expect(next.examSchedules.map(({ fiscalYear }) => fiscalYear)).toEqual([2026, 2027])
    expect(april(next).events.reportDeadline?.start).toBe('2027-02-28')
  })
})

describe('カレンダーと日程表の食い違いを知らせる', () => {
  const day = (id: string, summary: string, date: string, next: string): GoogleEvent => ({
    id,
    summary,
    start: { date },
    end: { date: next },
  })
  const report = (date: string, next: string) => day('r', '4月期試験リポート締切日', date, next)
  const take = (data: PlannerData, ...added: GoogleEvent[]) =>
    applyCalendars(data, { examCalendar: [...sampleEvents, ...added] }, now)
  const moved = report('2027-02-24', '2027-02-25')
  const difference = {
    eventType: 'reportDeadline',
    period: 'exam:2027:4月期',
    from: { start: '2027-03-01', end: '2027-03-01' },
    to: { start: '2027-02-24', end: '2027-02-24' },
    fromSchedule: true,
  }

  test('新しく載った日付が日程表と違えば知らせ、カレンダーの日付を使う', () => {
    const data = take(load(start), moved)
    expect(data.calendarChanges).toMatchObject([difference])
    expect(april(data).events.reportDeadline).toMatchObject({ start: '2027-02-24', tentative: false })
    // 確認するまで残り、確認したらもう知らせない
    expect(take(data, moved).calendarChanges).toEqual(data.calendarChanges)
    expect(take({ ...data, calendarChanges: [] }, moved).calendarChanges).toEqual([])
  })

  test('同じ日付なら知らせない。まだ載っていないだけでも知らせない', () => {
    expect(take(load(start), report('2027-03-01', '2027-03-02')).calendarChanges).toEqual([])
    expect(take(load(start)).calendarChanges).toEqual([])
  })

  test('体験版の締切は計算した日付なので、違っていても知らせない', () => {
    expect(take(load(start), day('t', '4月期体験版締切日', '2027-03-14', '2027-03-15')).calendarChanges).toEqual([])
  })

  test('あとから日程表を読み込んだときも比べる。同じファイルなら、また知らせない', () => {
    const data = load(take(start, moved))
    expect(data.calendarChanges).toMatchObject([difference])
    const confirmed = { ...data, calendarChanges: [] }
    expect(load(confirmed).calendarChanges).toEqual([])
    // 直した日程表がカレンダーと合えば、知らせを消す
    expect(load(data, withApril({ reportDeadline: '2027-02-24' })).calendarChanges).toEqual([])
  })

  test('日程表と同じ日付に戻ったら、知らせを消す', () => {
    const data = take(load(start), moved)
    expect(take(data, report('2027-03-01', '2027-03-02')).calendarChanges).toEqual([])
  })
})
