/** デモの架空の日程。書き方は大学のカレンダーに合わせ、日付は開いた日に合わせて作る */
import type { FetchedCalendars } from '../calendar/fetchEvents.ts'
import type { GoogleEvent } from '../calendar/parseEvents.ts'
import { addDays, fiscalYearOf, toDateString, type DateString } from '../domain/date.ts'

/** 終わりの日は「最後の日の翌日」で届く。本物のカレンダーと同じ形にする */
const event = (summary: string, start: DateString, days = 1): GoogleEvent => ({
  // 同じ予定は、読み直しても同じ識別番号になる
  id: `${summary}:${start.slice(0, 4)}`,
  summary,
  start: { date: start },
  end: { date: addDays(start, days) },
})

const dayOf = (year: number, month: number, day: number): DateString =>
  toDateString(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`)

interface ExamPeriod {
  month: number
  examStart: DateString
  reportDeadline: DateString
}

const examPeriod = (year: number, month: number): ExamPeriod => {
  const examStart = dayOf(year, month, 5)
  return { month, examStart, reportDeadline: addDays(examStart, -50) }
}

function examEvents({ month, examStart, reportDeadline }: ExamPeriod, reportTitle: string) {
  return [
    event(reportTitle, reportDeadline),
    event(`${month}月期体験版締切日`, trialDeadline({ month, examStart, reportDeadline })),
    event(`${month}月期科目修得試験申込期間`, addDays(examStart, -21), 5),
    event(`${month}月期科目修得試験日`, examStart, 7),
    event(`${month}月期試験結果開示日`, addDays(examStart, 27)),
  ]
}

function inetEvents(year: number) {
  const terms = [
    { term: '前学期', start: dayOf(year, 6, 3) },
    { term: '後学期', start: dayOf(year, 12, 3) },
  ]
  return terms.flatMap(({ term, start }) => [
    event(`iNetスクーリング申込期間（${term}）`, start, 6),
    event(`iNetスクーリング視聴期間（${term}）`, addDays(start, 11), 32),
    event(`iNetスクーリング試験期間（${term}）`, addDays(start, 35), 8),
  ])
}

const periodsAround = (fiscalYear: number): ExamPeriod[] =>
  [fiscalYear - 1, fiscalYear, fiscalYear + 1].flatMap((year) => [
    ...[4, 6, 8, 10, 12].map((month) => examPeriod(year, month)),
    examPeriod(year + 1, 2),
  ])

const trialDeadline = ({ examStart }: ExamPeriod) => addDays(examStart, -31)

/** 次に受ける試験の、体験版の締切が近いか過ぎているか */
export function isTrialOver(today: DateString): boolean {
  const next = periodsAround(fiscalYearOf(today)).find(({ examStart }) => addDays(examStart, 7) > today)
  return next !== undefined && trialDeadline(next) < addDays(today, 7)
}

/**
 * デモの大学カレンダー。
 * isUpdated は、読み直したときの日程。次の体験版締切が2日早まっていて、日付が変わったときの知らせを試せる。
 */
export function fetchDemoCalendars(today: DateString, isUpdated: boolean): FetchedCalendars {
  const fiscalYear = fiscalYearOf(today)
  const periods = periodsAround(fiscalYear)
  const upcoming = periods.filter(({ reportDeadline }) => reportDeadline > today)
  // 来年度の後半は、本物と同じようにまだ載せない（前の年からの推定で計画する）
  const last = upcoming[2]
  const listed = periods.filter(
    ({ examStart }) => fiscalYearOf(examStart) <= fiscalYear || examStart <= last.examStart,
  )
  const exam = listed.flatMap((period) =>
    // 1つだけ、アプリが知らない書き方にしておく
    examEvents(period, `${period.month}月期${period === last ? ' リポート提出期限' : '試験リポート締切日'}`),
  )
  const next = periods.find(({ examStart }) => addDays(examStart, -35) > today)
  const examCalendar =
    isUpdated && next
      ? exam.map((old) => {
          const isTarget =
            old.summary === `${next.month}月期体験版締切日` &&
            old.start?.date === trialDeadline(next)
          return isTarget
            ? { ...event(old.summary!, addDays(trialDeadline(next), -2)), id: old.id }
            : old
        })
      : exam

  const months = Array.from({ length: 12 }, (_, i) => ((i + 3) % 12) + 1)
  const schoolingCalendar = [fiscalYear - 1, fiscalYear].flatMap((year) =>
    months.map((month) =>
      event(
        `申込期間(${month}月開講スクーリング)`,
        addDays(dayOf(month <= 3 ? year + 1 : year, month, 1), -20),
        7,
      ),
    ),
  )
  const inetCalendar = [fiscalYear - 1, fiscalYear].flatMap(inetEvents)
  return { events: { examCalendar, inetCalendar, schoolingCalendar }, errors: [] }
}
