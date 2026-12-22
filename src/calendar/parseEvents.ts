/** Google Calendar APIから届いた予定を、アプリの締切・日程に直す（仕様書 3.8） */
import {
  addDays,
  fiscalYearOf,
  todayInJapan,
  toDateString,
  type DateString,
} from '../domain/date.ts'
import { createPeriod, examPeriodLabels, type PeriodId } from '../domain/period.ts'
import type { CalendarEvent } from '../domain/university.ts'
import { readExamTitle } from './titlePatterns.ts'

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
 * 「○月期」がどの年の試験期かを、予定の日付から決める。
 * 12月にある「2月期」の締切は翌年2月の試験なので、予定の日付に一番近い年を選ぶ。
 */
function findExamPeriod(month: number, date: DateString): PeriodId | null {
  const label = examPeriodLabels.find((name) => name === `${month}月期`)
  if (!label) return null
  const year = Number(date.slice(0, 4))
  const distance = (y: number) => Math.abs(Date.UTC(y, month - 1, 10) - Date.parse(date))
  const nearest = [year - 1, year, year + 1].sort((a, b) => distance(a) - distance(b))[0]
  const examMonth = `${nearest}-${String(month).padStart(2, '0')}-01`
  return createPeriod('exam', fiscalYearOf(toDateString(examMonth)), label).id
}

export function toExamCalendarEvent(event: GoogleEvent): CalendarEvent {
  const rawTitle = event.summary ?? '（名前のない予定）'
  if (!event.start || !event.end) throw new Error(`「${rawTitle}」の日付がありません`)
  const start = readStart(event.start)
  const title = readExamTitle(rawTitle)
  const period = title && findExamPeriod(title.month, start)
  return {
    id: `examCalendar:${event.id}`,
    source: 'examCalendar',
    sourceUid: event.id,
    rawTitle,
    start,
    end: readEnd(event.end),
    // 「3月期」のように、ない試験期が書いてあるときも、分からない予定として知らせる
    eventType: title && period ? title.eventType : 'unknown',
    period,
    tentative: false,
    needsConfirm: false,
    changed: false,
  }
}
