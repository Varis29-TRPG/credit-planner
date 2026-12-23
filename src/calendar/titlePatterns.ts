/**
 * 大学カレンダーの予定名の書き方（仕様書 3.8）。
 * 大学が書き方を変えたら、ここに足す。古い書き方も、過去の予定を読むために残す。
 */
import { normalizeText } from '../domain/text.ts'
import type { CalendarEventType, UniversityCalendar } from '../domain/university.ts'

type Pattern = [pattern: string, eventType: CalendarEventType]

/** 「○」には月、「□」には「前学期」か「後学期」が入る */
const patterns: Record<UniversityCalendar, Pattern[]> = {
  examCalendar: [
    ['○月期試験リポート締切日', 'reportDeadline'],
    ['○月期体験版締切日', 'webTrialDeadline'],
    ['○月期科目修得試験申込期間', 'examApplication'],
    ['○月期科目修得試験日', 'examPeriod'],
    ['○月期試験結果開示日', 'resultRelease'],
    ['○月期写真差替期間', 'ignorable'],
    ['○月期受験票発行日', 'ignorable'],
    // 2022年2月期までの書き方
    ['リポート締切日(○月期試験)', 'reportDeadline'],
    ['Web試験体験版提出締切日(○月期試験)', 'webTrialDeadline'],
    ['申込期間(○月期試験)', 'examApplication'],
    ['試験日(○月期試験)', 'examPeriod'],
    ['結果開示日(○月期試験)', 'resultRelease'],
    ['受験票発行日(○月期試験)', 'ignorable'],
    ['受験票発送日(○月期試験)', 'ignorable'],
    ['結果発送日(○月期試験)', 'ignorable'],
    ['問合せ期間(○月期試験)', 'ignorable'],
  ],
  inetCalendar: [
    ['iNetスクーリング申込期間(□)', 'inetApplication'],
    ['iNetスクーリング視聴期間(□)', 'inetViewing'],
    ['iNetスクーリング試験期間(□)', 'inetExam'],
    ['キャンセル期限(□iNetスクーリング)', 'ignorable'],
    ['iNetスクーリング受講票発行日(□)', 'ignorable'],
    // 2025年度前学期までの書き方
    ['申込期間(□iNetスクーリング)', 'inetApplication'],
    ['iNetスクーリング最終試験期間(□)', 'inetExam'],
    ['キャンセル期限(□iNetスクーリングの申込分)', 'ignorable'],
    ['受講票発行日(□iNetスクーリングの申込分)', 'ignorable'],
    ['iNetスクーリング講評期間(□)', 'ignorable'],
    // 2023年度までの書き方
    ['申込期間(iNetスクーリング□)', 'inetApplication'],
    ['映像視聴期間(iNetスクーリング□)', 'inetViewing'],
    ['試験期間(iNetスクーリング□)', 'inetExam'],
    ['キャンセル期限(iNetスクーリング□)', 'ignorable'],
    ['受講票発行日(iNetスクーリング□)', 'ignorable'],
    ['結果開示日(iNetスクーリング□)', 'ignorable'],
    ['講評確認期間(iNetスクーリング□)', 'ignorable'],
  ],
  schoolingCalendar: [
    ['申込期間(○月開講スクーリング)', 'schoolingApplication'],
    ['一次申込期間(○月開講スクーリング)', 'schoolingApplication'],
    ['二次申込期間(○月開講スクーリング)', 'schoolingApplication'],
    ['キャンセル期限(○月開講の一次申込分)', 'ignorable'],
    ['キャンセル期限(○月開講の二次申込分)', 'ignorable'],
    ['キャンセル期限(○月開講の申込分)', 'ignorable'],
    ['キャンセル期限(○月開講分)', 'ignorable'],
    ['受講票発行日(○月開講の一次申込分)', 'ignorable'],
    ['受講票発行日(○月開講の二次申込分)', 'ignorable'],
    ['受講票発行日(○月開講分)', 'ignorable'],
    ['受講票発行日(○月開講分)※前後する可能性があります', 'ignorable'],
    ['○月スクーリング受講票発行見込み', 'ignorable'],
  ],
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// 余分な言葉が付いた予定（「延長期間」など）を取り違えないように、全体が一致したときだけ読む
const compile = ([pattern, eventType]: Pattern) => ({
  eventType,
  regExp: new RegExp(
    `^${escapeRegExp(normalizeText(pattern)).replace('○', '(?<month>\\d{1,2})').replace('□', '(?<term>前学期|後学期)')}$`,
  ),
})
const compiled = {
  examCalendar: patterns.examCalendar.map(compile),
  inetCalendar: patterns.inetCalendar.map(compile),
  schoolingCalendar: patterns.schoolingCalendar.map(compile),
}

export interface EventTitle {
  eventType: CalendarEventType
  /** 試験期・開講月の月。例：2月期なら2。学期で書いてある予定では null */
  month: number | null
  /** 前学期か後学期。月で書いてある予定では null */
  term: string | null
}

/** 予定名を読む。知らない書き方なら null */
export function readEventTitle(calendar: UniversityCalendar, title: string): EventTitle | null {
  const text = normalizeText(title)
  for (const { regExp, eventType } of compiled[calendar]) {
    const groups = regExp.exec(text)?.groups
    if (groups) {
      return {
        eventType,
        month: groups.month === undefined ? null : Number(groups.month),
        term: groups.term ?? null,
      }
    }
  }
  return null
}
