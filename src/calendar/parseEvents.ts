/** Google Calendar APIから届いた予定を、アプリの締切・日程に直す（仕様書 3.8） */
import {
  addDays,
  fiscalYearOf,
  todayInJapan,
  toDateString,
  type DateString,
} from '../domain/date.ts'
import { createPeriod, examPeriodLabels, type PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { CalendarEvent, UniversityCalendar } from '../domain/university.ts'
import { matchPattern, readEventTitle, type TitlePeriod } from './titlePatterns.ts'

/** APIの予定の日時。終日の予定は date、時刻つきの予定は dateTime が入る */
export interface GoogleEventTime {
  date?: string
  dateTime?: string
}

export interface GoogleEvent {
  id: string
  summary?: string
  start?: GoogleEventTime
  end?: GoogleEventTime
}

function readInstant(text: string): Date {
  const instant = new Date(text)
  if (Number.isNaN(instant.getTime())) throw new Error(`日時として読み取れません：「${text}」`)
  return instant
}

function readStart({ date, dateTime }: GoogleEventTime): DateString {
  return dateTime ? todayInJapan(readInstant(dateTime)) : toDateString(date ?? '')
}

/** 最後の日。終日の予定の終わりは「最後の日の翌日」で届くので、1日引く */
function readEnd({ date, dateTime }: GoogleEventTime): DateString {
  if (!dateTime) return addDays(toDateString(date ?? ''), -1)
  // ちょうど0時に終わる予定は、前の日までと数える
  return todayInJapan(new Date(readInstant(dateTime).getTime() - 1))
}

/**
 * 「2月期」「2月開講」がどの年の2月かを、予定の日付から決める。
 * 12月にある「2月期」の締切は翌年2月の試験なので、予定の日付に一番近い年を選ぶ。
 */
function fiscalYearOfMonth(month: number, date: DateString): number {
  const year = Number(date.slice(0, 4))
  const distance = (y: number) => Math.abs(Date.UTC(y, month - 1, 10) - Date.parse(date))
  const nearest = [year - 1, year, year + 1].sort((a, b) => distance(a) - distance(b))[0]
  return fiscalYearOf(toDateString(`${nearest}-${String(month).padStart(2, '0')}-01`))
}

export function findPeriod(
  calendar: UniversityCalendar,
  { month, term }: TitlePeriod,
  start: DateString,
): PeriodId | null {
  // iNetの学期の予定は、申込から試験まで同じ年度の中に収まる
  if (term !== null) return createPeriod('inetTerm', fiscalYearOf(start), term).id
  if (month === null || month < 1 || month > 12) return null
  const fiscalYear = fiscalYearOfMonth(month, start)
  if (calendar === 'schoolingCalendar') {
    return createPeriod('schoolingMonth', fiscalYear, `${month}月開講`).id
  }
  const label = examPeriodLabels.find((name) => name === `${month}月期`)
  return label ? createPeriod('exam', fiscalYear, label).id : null
}

/** 自分で割り当てた予定と、覚えた書き方 */
export type Learned = Pick<PlannerData, 'learnedPatterns' | 'eventAssignments'>
type Reading = Pick<CalendarEvent, 'eventType' | 'period' | 'needsConfirm'>
type Unread = Pick<CalendarEvent, 'id' | 'rawTitle' | 'start'>

/** 予定の種類と期を決める。自分の割り当て → 知っている書き方 → 覚えた書き方の順に見る（仕様書 3.8） */
export function readEvent(
  calendar: UniversityCalendar,
  { id, rawTitle, start }: Unread,
  { learnedPatterns, eventAssignments }: Learned,
): Reading {
  const assigned = eventAssignments.find((a) => a.eventId === id && a.rawTitle === rawTitle)
  if (assigned) {
    return { eventType: assigned.eventType, period: assigned.period, needsConfirm: false }
  }
  const title = readEventTitle(calendar, rawTitle)
  const period = title && findPeriod(calendar, title, start)
  if (title && period) return { eventType: title.eventType, period, needsConfirm: false }

  for (const { source, pattern, eventType, confirmed } of learnedPatterns) {
    const found = source === calendar ? matchPattern(pattern, rawTitle) : null
    if (!found) continue
    const learnedPeriod = findPeriod(calendar, found, start)
    if (eventType === 'ignorable' || learnedPeriod) {
      return { eventType, period: learnedPeriod, needsConfirm: !confirmed }
    }
  }
  // 「3月期」のように、ない試験期が書いてあるときも、分からない予定として知らせる
  return { eventType: 'unknown', period: null, needsConfirm: false }
}

const nothingLearned: Learned = { learnedPatterns: [], eventAssignments: [] }

export function toCalendarEvent(
  calendar: UniversityCalendar,
  event: GoogleEvent,
  learned: Learned = nothingLearned,
): CalendarEvent {
  const rawTitle = event.summary ?? '（名前のない予定）'
  if (!event.start || !event.end) throw new Error(`「${rawTitle}」の日付がありません`)
  const id = `${calendar}:${event.id}`
  const start = readStart(event.start)
  return {
    id,
    source: calendar,
    sourceUid: event.id,
    rawTitle,
    start,
    end: readEnd(event.end),
    ...readEvent(calendar, { id, rawTitle, start }, learned),
    tentative: false,
    changed: false,
  }
}
