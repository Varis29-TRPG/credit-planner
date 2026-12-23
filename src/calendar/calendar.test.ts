import { describe, expect, test, vi } from 'vitest'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import {
  applyCalendars,
  findUnknownEvents,
  groupByExamPeriod,
  groupByInetTerm,
  groupBySchoolingMonth,
  importStartDate,
  isImportStale,
  needsImport,
} from './deadlines.ts'
import { fetchAllCalendars, fetchCalendarEvents } from './fetchEvents.ts'
import { toCalendarEvent } from './parseEvents.ts'
import { inetSamples, sampleEvents, schoolingSamples } from './sampleEvents.ts'
import { withTentativeEvents } from './tentative.ts'
import { readEventTitle } from './titlePatterns.ts'

const now = new Date('2026-12-23T03:00:00Z')
const imported = applyCalendars(emptyPlannerData, { examCalendar: sampleEvents }, now)

describe('予定名を読む', () => {
  test.each([
    ['4月期試験リポート締切日', 'reportDeadline', 4],
    ['10月期体験版締切日', 'webTrialDeadline', 10],
    ['12月期科目修得試験申込期間', 'examApplication', 12],
    ['2月期科目修得試験日', 'examPeriod', 2],
    ['8月期試験結果開示日', 'resultRelease', 8],
    ['6月期写真差替期間', 'ignorable', 6],
    ['6月期受験票発行日', 'ignorable', 6],
    ['リポート締切日（4月期試験）', 'reportDeadline', 4],
    ['Web試験体験版提出締切日（6月期試験）', 'webTrialDeadline', 6],
    ['申込期間（4月期試験）', 'examApplication', 4],
    ['試験日（４月期試験）', 'examPeriod', 4],
    ['結果開示日（4月期試験）', 'resultRelease', 4],
    ['問合せ期間（4月期試験）', 'ignorable', 4],
  ])('知っている書き方：%s', (title, eventType, month) => {
    expect(readEventTitle('examCalendar', title)).toEqual({ eventType, month, term: null })
  })

  test.each([
    '2月期 リポート提出期限',
    '6月期科目修得試験日（延長期間）',
    '～6:00　科目修得試験（延長期間）',
    '',
  ])('知らない書き方は、似ていても読まない：%s', (title) => {
    expect(readEventTitle('examCalendar', title)).toBeNull()
  })
})

describe('日付と試験期を決める', () => {
  const find = (title: string) => imported.calendarEvents.find((e) => e.rawTitle === title)

  test('終日の予定は、終わりの日を1日引く', () => {
    expect(find('2月期体験版締切日')).toMatchObject({ start: '2027-01-05', end: '2027-01-05' })
  })

  test('時刻つきの予定は、日本時間の日付に直す', () => {
    expect(find('12月期科目修得試験申込期間')).toMatchObject({ start: '2026-11-13', end: '2026-11-17' })
    expect(find('2月期科目修得試験申込期間')).toMatchObject({ start: '2027-01-15', end: '2027-01-19' })
  })

  test('ちょうど0時に終わる予定は、前の日まで', () => {
    const event = toCalendarEvent('examCalendar', {
      id: 'x',
      summary: '2月期科目修得試験申込期間',
      start: { dateTime: '2027-01-15T08:00:00+09:00' },
      end: { dateTime: '2027-01-20T00:00:00+09:00' },
    })
    expect(event.end).toBe('2027-01-19')
  })

  test('12月にある2月期の締切は、翌年2月の試験（年度は前の年度）', () => {
    expect(find('2月期試験リポート締切日')?.period).toBe('exam:2026:2月期')
    expect(find('12月期試験結果開示日')?.period).toBe('exam:2026:12月期')
  })

  test('3月にある4月期の締切は、次の年度', () => {
    const start = { date: '2027-03-02' }
    const event = toCalendarEvent('examCalendar', { id: 'x', summary: '4月期試験リポート締切日', start, end: { date: '2027-03-03' } })
    expect(event.period).toBe('exam:2027:4月期')
  })

  test('ない試験期が書いてあれば、分からない予定にする', () => {
    const start = { date: '2027-01-05' }
    const event = toCalendarEvent('examCalendar', { id: 'x', summary: '3月期体験版締切日', start, end: { date: '2027-01-06' } })
    expect(event).toMatchObject({ eventType: 'unknown', period: null })
  })
})

describe('試験期ごとにまとめる', () => {
  test('必要な締切がそろっていれば、問題なし', () => {
    const groups = groupByExamPeriod(imported.calendarEvents)
    expect(groups.map((g) => g.period)).toEqual(['exam:2026:12月期', 'exam:2026:2月期'])
    expect(groups.flatMap((g) => g.problems)).toEqual([])
    expect(groups[1].events.reportDeadline?.start).toBe('2026-12-08')
  })

  const problemsOf = (events: typeof sampleEvents) =>
    groupByExamPeriod(applyCalendars(emptyPlannerData, { examCalendar: events }, now).calendarEvents)
      .flatMap((g) => g.problems)
      .join('\n')

  test('足りない締切、重なった締切、順番がおかしい日付を知らせる', () => {
    expect(problemsOf(sampleEvents.filter((e) => e.summary !== '2月期試験リポート締切日'))).toContain('リポート締切を読み取れていません')
    expect(problemsOf([...sampleEvents, { ...sampleEvents[7], id: 'again' }])).toContain('リポート締切が2つ')
    const wrong = sampleEvents.map((e) =>
      e.summary === '2月期体験版締切日' ? { ...e, start: { date: '2026-12-01' }, end: { date: '2026-12-02' } } : e,
    )
    expect(problemsOf(wrong)).toContain('前になっています')
  })

  test('読み取れなかった予定は、これからのものだけ知らせる', () => {
    const unknown = (id: string, date: string, next: string) => ({ id, summary: '謎の予定', start: { date }, end: { date: next } })
    const events = [...sampleEvents, unknown('a', '2026-12-23', '2026-12-24'), unknown('b', '2026-12-22', '2026-12-23')]
    const { calendarEvents } = applyCalendars(emptyPlannerData, { examCalendar: events }, now)
    expect(findUnknownEvents(calendarEvents, '2026-12-23').map((e) => e.sourceUid)).toEqual(['a'])
  })
})

describe('取り込み', () => {
  test('読み直すと、増えずに置き換わる', () => {
    expect(applyCalendars(imported, { examCalendar: sampleEvents }, now)).toEqual(imported)
  })

  test('0件なら、前の締切を消さずにエラーにする', () => {
    expect(() => applyCalendars(imported, { examCalendar: [] }, now)).toThrow('1件もありません')
  })

  const after = (hours: number) => new Date(now.getTime() + hours * 60 * 60 * 1000)
  test('1日たったら読み直し、7日たったら古いと知らせる', () => {
    const all = applyCalendars(imported, { inetCalendar: inetSamples, schoolingCalendar: schoolingSamples }, now)
    expect(needsImport(emptyPlannerData, now)).toBe(true)
    expect([23, 24].map((h) => needsImport(all, after(h)))).toEqual([false, true])
    // まだ読んでいないカレンダーがあれば、すぐに読む
    expect(needsImport(imported, now)).toBe(true)
    expect([167, 168].map((h) => isImportStale(imported, after(h)))).toEqual([false, true])
  })

  test('前の年度の分から取り込む', () => {
    expect(importStartDate('2026-12-23')).toBe('2025-04-01')
    expect(importStartDate('2027-03-31')).toBe('2025-04-01')
  })
})

describe('スクーリングのカレンダー', () => {
  const data = applyCalendars(
    emptyPlannerData,
    { inetCalendar: inetSamples, schoolingCalendar: schoolingSamples },
    now,
  )

  test.each([
    ['iNetスクーリング申込期間（後学期）', 'inetApplication'],
    ['申込期間(前学期iNetスクーリング)', 'inetApplication'],
    ['iNetスクーリング最終試験期間（後学期）', 'inetExam'],
    ['映像視聴期間（iNetスクーリング前学期）', 'inetViewing'],
    ['キャンセル期限（後学期iNetスクーリング）', 'ignorable'],
  ])('iNetの書き方：%s', (title, eventType) => {
    const term = title.includes('後学期') ? '後学期' : '前学期'
    expect(readEventTitle('inetCalendar', title)).toEqual({ eventType, month: null, term })
  })

  test.each([
    ['申込期間(1月開講スクーリング)　', 'schoolingApplication', 1],
    ['一次申込期間(10月開講スクーリング)', 'schoolingApplication', 10],
    ['二次申込期間(2月開講スクーリング)', 'schoolingApplication', 2],
    ['1月スクーリング受講票発行見込み', 'ignorable', 1],
    ['受講票発行日(4月開講分)※前後する可能性があります', 'ignorable', 4],
  ])('オンライン・通学の書き方：%s', (title, eventType, month) => {
    expect(readEventTitle('schoolingCalendar', title)).toEqual({ eventType, month, term: null })
  })

  test('別のカレンダーの書き方とは混ざらない', () => {
    expect(readEventTitle('examCalendar', '申込期間(1月開講スクーリング)')).toBeNull()
    expect(readEventTitle('schoolingCalendar', '申込期間（4月期試験）')).toBeNull()
  })

  test('iNetは学期ごとにまとめる。視聴期間の終わりは1日引く', () => {
    const [term] = groupByInetTerm(data.calendarEvents)
    expect(term.period).toBe('inetTerm:2026:後学期')
    expect(term.events.inetApplication).toMatchObject({ start: '2026-12-03', end: '2026-12-08' })
    expect(term.events.inetViewing).toMatchObject({ start: '2026-12-14', end: '2027-01-14' })
    expect(term.events.inetExam).toMatchObject({ start: '2027-01-07', end: '2027-01-14' })
  })

  test('オンライン・通学は開講月ごとに、一次・二次の順にまとめる', () => {
    const months = groupBySchoolingMonth(data.calendarEvents)
    expect(months.map(({ period }) => period)).toEqual(['schoolingMonth:2026:1月開講', 'schoolingMonth:2026:2月開講'])
    expect(months[1].applications.map(({ start, end }) => [start, end])).toEqual([
      ['2026-12-21', '2027-01-08'],
      ['2027-01-15', '2027-01-16'],
    ])
  })

  test('次の学期は、前の年の52週後から推定する', () => {
    const terms = groupByInetTerm(withTentativeEvents(data.calendarEvents, '2026-12-24'))
    const next = terms.find(({ period }) => period === 'inetTerm:2027:後学期')
    expect(next?.events.inetViewing).toMatchObject({ start: '2027-12-13', tentative: true })
  })

  test('取り込めなかったカレンダーの予定は、前のまま残す', () => {
    const next = applyCalendars(data, { inetCalendar: inetSamples }, null)
    expect(next.calendarEvents.filter((e) => e.source === 'schoolingCalendar')).toHaveLength(schoolingSamples.length)
    expect(next.settings.lastImportedAt).toBe(data.settings.lastImportedAt)
  })
})

describe('Google Calendar APIを呼ぶ', () => {
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
  const call = (fetcher: typeof fetch, key: string | undefined = 'test-key') =>
    fetchCalendarEvents('cal@example.com', key, '2025-04-01', fetcher)

  test('続きのページがあれば、全部読む', async () => {
    const [first, second] = sampleEvents
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reply({ items: [first], nextPageToken: 'next' }))
      .mockResolvedValueOnce(reply({ items: [second] }))
    expect(await call(fetcher)).toEqual([first, second])
    const urls = fetcher.mock.calls.map(([url]) => new URL(String(url)))
    expect(urls[0].pathname).toContain('cal%40example.com')
    expect(urls[0].searchParams.get('timeMin')).toBe('2025-04-01T00:00:00+09:00')
    expect(urls.map((url) => url.searchParams.get('pageToken'))).toEqual([null, 'next'])
  })

  test.each([
    [400, 'APIキーが正しくない'],
    [403, '許可されていません'],
    [404, '見つかりません'],
    [500, '時間をおいて'],
  ])('失敗したら、理由を知らせる：%i', async (status, expected) => {
    const error = await call(vi.fn<typeof fetch>().mockResolvedValue(reply({}, status))).catch(String)
    expect(error).toContain(expected)
    expect(error).not.toContain('test-key')
  })

  test('1つのカレンダーが失敗しても、ほかは読む。どれが失敗したかを伝える', async () => {
    const fetcher = vi.fn<typeof fetch>(async (url) =>
      String(url).includes('vceik29') ? reply({}, 404) : reply({ items: [sampleEvents[0]] }),
    )
    const { events, errors } = await fetchAllCalendars('test-key', '2025-04-01', fetcher)
    expect(Object.keys(events)).toEqual(['examCalendar', 'schoolingCalendar'])
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain('iNetスクーリングのカレンダー：大学のカレンダーが見つかりません')
  })

  test('キーがない・つながらない・形が違うときも、理由を知らせる', async () => {
    await expect(call(vi.fn(), '')).rejects.toThrow('設定されていません')
    await expect(call(vi.fn<typeof fetch>().mockRejectedValue(new TypeError()))).rejects.toThrow('通信できません')
    await expect(call(vi.fn<typeof fetch>().mockResolvedValue(reply({})))).rejects.toThrow('思っていた形')
  })
})

test('設定した値は、取り込んでも変わらない', () => {
  const data: PlannerData = { ...emptyPlannerData, settings: { ...emptyPlannerData.settings, bufferDays: 3 } }
  expect(applyCalendars(data, { examCalendar: sampleEvents }, now).settings).toMatchObject({ bufferDays: 3 })
})
