import { describe, expect, test } from 'vitest'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import type { UniversityCalendar } from '../domain/university.ts'
import { findWarnings } from '../plan/warnings.ts'
import { applyCalendars, findUnknownEvents, groupByExamPeriod } from './deadlines.ts'
import {
  assignEvent,
  cancelAssignment,
  confirmPattern,
  findConfirmations,
  findSameEvent,
  findSingleAssignments,
  forgetPattern,
  listPeriodChoices,
  patternToLearn,
  rejectPattern,
  suggestPeriod,
} from './learning.ts'
import type { GoogleEvent } from './parseEvents.ts'
import { sampleEvents } from './sampleEvents.ts'
import { generalizeTitle } from './titlePatterns.ts'

const today = '2026-12-24'
const now = new Date('2026-12-24T03:00:00Z')
const event = (id: string, summary: string, date: string): GoogleEvent => ({
  id,
  summary,
  start: { dateTime: `${date}T10:00:00+09:00` },
  end: { dateTime: `${date}T12:00:00+09:00` },
})
const take = (data: PlannerData, events: GoogleEvent[], calendar: UniversityCalendar = 'examCalendar') =>
  applyCalendars(data, { [calendar]: events }, now)
const get = (data: PlannerData, uid: string) => data.calendarEvents.find((e) => e.sourceUid === uid)!

// 大学が、2027年度からリポート締切の書き方を変えたとする
const april = event('apr', '4月期 リポート提出期限', '2027-02-24')
const june = event('jun', '６月期リポート提出期限', '2027-04-20')
const start = take(emptyPlannerData, [...sampleEvents, april])
const assigned = assignEvent(start, get(start, 'apr'), 'reportDeadline', 'exam:2027:4月期')
const withJune = take(assigned, [...sampleEvents, april, june])

describe('予定名から、期を表す部分を抜く', () => {
  test.each([
    ['2月期 リポート提出期限', '○月期リポート提出期限', true],
    ['１２月期リポート提出期限', '○月期リポート提出期限', true],
    ['受付期間（後学期iNet）', '受付期間(□iNet)', true],
    ['システム停止のお知らせ', 'システム停止のお知らせ', false],
    ['2月期の受付（1月8日まで）', '○月期の受付(1月8日まで)', true],
  ])('%s → %s', (title, pattern, hasPeriod) => {
    expect(generalizeTitle(title)).toEqual({ pattern, hasPeriod })
  })

  test.each(['2月期と4月期の申込', '4月開講（前学期）', '○月期の予定'])(
    '期を1つに決められない予定名は、書き方にしない：%s',
    (title) => expect(generalizeTitle(title)).toBeNull(),
  )
})

describe('割り当てる', () => {
  test('予定名から読める期を、最初に選んでおく', () => {
    expect(get(start, 'apr').eventType).toBe('unknown')
    expect(suggestPeriod(get(start, 'apr'))).toBe('exam:2027:4月期')
    expect(suggestPeriod({ ...get(start, 'apr'), rawTitle: '謎の予定' })).toBeNull()
  })

  test('割り当てた予定は、締切として使われ、もう聞かれない', () => {
    expect(findUnknownEvents(assigned.calendarEvents, today)).toEqual([])
    const group = groupByExamPeriod(assigned.calendarEvents).find((g) => g.period === 'exam:2027:4月期')
    expect(group?.events.reportDeadline?.start).toBe('2027-02-24')
    // 自分で決めた予定なので、合っているかは聞かない
    expect(findConfirmations(assigned, today)).toEqual([])
  })

  test('取り込み直しても、割り当ては残る', () => {
    expect(take(assigned, [...sampleEvents, april])).toEqual(assigned)
  })

  test('大学が予定名を変えたら、前の割り当てを使わない', () => {
    const renamed = take(assigned, [...sampleEvents, { ...april, summary: '6月期 謎の締切' }])
    expect(get(renamed, 'apr')).toMatchObject({ eventType: 'unknown', period: null })
  })

  test('選んだ期が予定名と違うときや、期が書いていないときは、その予定だけに割り当てる', () => {
    const other = assignEvent(start, get(start, 'apr'), 'reportDeadline', 'exam:2027:6月期')
    expect(other.learnedPatterns).toEqual([])
    expect(get(other, 'apr').period).toBe('exam:2027:6月期')
    expect(findSingleAssignments(other).map((e) => e.sourceUid)).toEqual(['apr'])

    const extended = take(emptyPlannerData, [event('ext', '科目修得試験（延長分）', '2027-02-12')])
    expect(patternToLearn(get(extended, 'ext'), 'examPeriod', 'exam:2026:2月期')).toBeNull()
    expect(patternToLearn(get(extended, 'ext'), 'ignorable', null)).toBe('科目修得試験(延長分)')
  })

  test('期を選ばないままや、カレンダーに合わない種類では割り当てない', () => {
    expect(() => assignEvent(start, get(start, 'apr'), 'reportDeadline', null)).toThrow('期を選んで')
    expect(() => assignEvent(start, get(start, 'apr'), 'inetExam', 'inetTerm:2027:前学期')).toThrow('種類')
  })

  test('同じ期・同じ種類の予定があれば分かる。スクーリングの一次と二次は重なりにしない', () => {
    expect(findSameEvent(start, 'reportDeadline', 'exam:2026:2月期')?.start).toBe('2026-12-08')
    expect(findSameEvent(start, 'reportDeadline', 'exam:2027:4月期')).toBeUndefined()
    expect(findSameEvent(start, 'schoolingApplication', 'schoolingMonth:2026:2月開講')).toBeUndefined()
  })

  test('選べる期は、前の年度の最後から次の年度の終わりまで', () => {
    const choices = listPeriodChoices('examCalendar', '2027-04-02')
    expect([choices[0], choices.at(-1), choices.length]).toEqual(['exam:2026:2月期', 'exam:2028:2月期', 13])
    expect(listPeriodChoices('inetCalendar', '2026-12-03')[0]).toBe('inetTerm:2025:後学期')
    expect(listPeriodChoices('schoolingCalendar', '2026-12-03')).toContain('schoolingMonth:2026:1月開講')
  })
})

describe('覚えた書き方で読む', () => {
  test('ほかの期も読む。初めてなので、合っているか確かめてもらい、今日の画面でも知らせる', () => {
    expect(get(withJune, 'jun')).toMatchObject({ eventType: 'reportDeadline', period: 'exam:2027:6月期' })
    const [confirmation, ...rest] = findConfirmations(withJune, today)
    expect(rest).toEqual([])
    expect(confirmation.pattern.pattern).toBe('○月期リポート提出期限')
    expect(confirmation.events.map((e) => e.sourceUid)).toEqual(['jun'])
    const messages = findWarnings(withJune, today, now).map((w) => w.message).join('\n')
    expect(messages).toContain('新しく覚えた書き方')
  })

  test('割り当てたときに、もう取り込んである予定もすぐに読む', () => {
    const both = take(emptyPlannerData, [...sampleEvents, april, june])
    const next = assignEvent(both, get(both, 'apr'), 'reportDeadline', 'exam:2027:4月期')
    expect(get(next, 'jun')).toMatchObject({ period: 'exam:2027:6月期', needsConfirm: true })
  })

  test('合っていれば、次からは確認しない', () => {
    const confirmed = confirmPattern(withJune, withJune.learnedPatterns[0].id)
    const august = event('aug', '8月期リポート提出期限', '2027-06-22')
    const next = take(confirmed, [...sampleEvents, april, june, august])
    expect(get(next, 'aug')).toMatchObject({ eventType: 'reportDeadline', needsConfirm: false })
    expect(findConfirmations(next, today)).toEqual([])
  })

  test('違うと答えたら書き方を忘れ、その予定をもう一度聞く。自分で割り当てた予定は残る', () => {
    const rejected = rejectPattern(withJune, withJune.learnedPatterns[0].id)
    expect(get(rejected, 'jun').eventType).toBe('unknown')
    expect(get(rejected, 'apr').eventType).toBe('reportDeadline')
    expect(findSingleAssignments(rejected).map((e) => e.sourceUid)).toEqual(['apr'])
    expect(get(cancelAssignment(rejected, get(rejected, 'apr').id), 'apr').eventType).toBe('unknown')
  })

  test('一覧から消すと、元になった割り当ても取り消す', () => {
    const forgotten = forgetPattern(withJune, withJune.learnedPatterns[0].id)
    expect(forgotten).toMatchObject({ learnedPatterns: [], eventAssignments: [] })
    expect(findUnknownEvents(forgotten.calendarEvents, today).map((e) => e.sourceUid)).toEqual(['apr', 'jun'])
  })

  test('無視していい予定も覚える。期が書いていなければ、同じ名前だけを読む', () => {
    const notice = event('stop', 'システム停止', '2027-01-10')
    const data = take(emptyPlannerData, [...sampleEvents, notice])
    const ignored = assignEvent(data, get(data, 'stop'), 'ignorable', null)
    const next = take(ignored, [...sampleEvents, notice, event('stop2', 'システム停止', '2027-02-10'), event('x', 'システム停止の延長', '2027-02-11')])
    expect(get(next, 'stop2')).toMatchObject({ eventType: 'ignorable', needsConfirm: true })
    expect(get(next, 'x').eventType).toBe('unknown')
  })

  test('ほかのカレンダーの予定や、最初から知っている書き方の読み方は変えない', () => {
    const other = take(assigned, [event('i', '4月期リポート提出期限', '2027-02-24')], 'inetCalendar')
    expect(get(other, 'i').eventType).toBe('unknown')
    const known = sampleEvents.map((e) => get(start, e.id).eventType)
    expect(sampleEvents.map((e) => get(withJune, e.id).eventType)).toEqual(known)
  })
})
