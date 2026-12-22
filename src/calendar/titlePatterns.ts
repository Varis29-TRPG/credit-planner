/**
 * 大学カレンダーの予定名の書き方（仕様書 3.8）。
 * 大学が書き方を変えたら、ここに足す。古い書き方も、過去の予定を読むために残す。
 */
import { normalizeText } from '../domain/text.ts'
import type { CalendarEventType } from '../domain/university.ts'

/** 「○」の部分に、試験期の月が入る */
const examPatterns: [pattern: string, eventType: CalendarEventType][] = [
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
]

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const compiled = examPatterns.map(([pattern, eventType]) => ({
  eventType,
  // 余分な言葉が付いた予定（「延長期間」など）を取り違えないように、全体が一致したときだけ読む
  regExp: new RegExp(`^${escapeRegExp(normalizeText(pattern)).replace('○', '(\\d{1,2})')}$`),
}))

export interface ExamTitle {
  eventType: CalendarEventType
  /** 試験期の月。例：2月期なら2 */
  month: number
}

/** 科目修得試験のカレンダーの予定名を読む。知らない書き方なら null */
export function readExamTitle(title: string): ExamTitle | null {
  const text = normalizeText(title)
  for (const { regExp, eventType } of compiled) {
    const month = regExp.exec(text)?.[1]
    if (month !== undefined) return { eventType, month: Number(month) }
  }
  return null
}
