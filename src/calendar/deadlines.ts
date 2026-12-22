/** 取り込んだ締切を記録に入れ、試験期ごとにまとめる（仕様書 S-07、3.8） */
import { fiscalYearOf, toDateString, type DateString, type DateTimeString } from '../domain/date.ts'
import { examPeriodLabels, type PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { CalendarEvent, CalendarEventType } from '../domain/university.ts'
import { toExamCalendarEvent, type GoogleEvent } from './parseEvents.ts'

/** 試験を受けるのに必要な締切。早いものから順に並ぶはずの順番 */
export const requiredExamEvents = [
  'reportDeadline',
  'webTrialDeadline',
  'examApplication',
  'examPeriod',
  'resultRelease',
] as const satisfies CalendarEventType[]
export type RequiredExamEvent = (typeof requiredExamEvents)[number]

/** いつからの予定を取り込むか。来年度の仮の締切を作るために、前の年度の分も取っておく */
export const importStartDate = (today: DateString): DateString =>
  toDateString(`${fiscalYearOf(today) - 1}-04-01`)

const hour = 60 * 60 * 1000
const hoursSince = (time: DateTimeString, now: Date) => (now.getTime() - Date.parse(time)) / hour

/** 開いたときに自動で読み直すか（前回から1日以上たっているか） */
export const needsImport = (data: PlannerData, now = new Date()): boolean =>
  data.settings.lastImportedAt === null || hoursSince(data.settings.lastImportedAt, now) >= 24

/** 取り込みが古いか（7日以上たっているか） */
export const isImportStale = (data: PlannerData, now = new Date()): boolean =>
  data.settings.lastImportedAt !== null && hoursSince(data.settings.lastImportedAt, now) >= 24 * 7

/** 科目修得試験の予定を、新しく取り込んだものに置き換える */
export function applyExamCalendar(data: PlannerData, events: GoogleEvent[], now: Date): PlannerData {
  // 1件もないのはおかしいので、前に取り込んだ締切を消さずに止まる
  if (events.length === 0) {
    throw new Error('カレンダーに予定が1件もありませんでした。前に取り込んだ締切を残しています。')
  }
  return {
    ...data,
    calendarEvents: [
      ...data.calendarEvents.filter((event) => event.source !== 'examCalendar'),
      ...events.map(toExamCalendarEvent),
    ],
    settings: { ...data.settings, lastImportedAt: now.toISOString() },
  }
}

export interface PeriodDeadlines {
  period: PeriodId
  events: Partial<Record<RequiredExamEvent, CalendarEvent>>
  /** 読み取れていない締切や、おかしい日付。画面で必ず知らせる（N-09） */
  problems: string[]
}

export const requiredEventLabels: Record<RequiredExamEvent, string> = {
  reportDeadline: 'リポート締切',
  webTrialDeadline: '体験版締切',
  examApplication: '申込期間',
  examPeriod: '試験日',
  resultRelease: '結果開示日',
}

/** 試験期の順番を数字にする。年度の中では4月期が最初で、2月期が最後 */
function periodOrder(id: PeriodId): number {
  const [, fiscalYear, label] = id.split(':')
  return Number(fiscalYear) * 10 + examPeriodLabels.findIndex((name) => name === label)
}

function findProblems(events: CalendarEvent[]): string[] {
  const problems: string[] = []
  const isListed = events.some((event) => !event.tentative)
  for (const type of requiredExamEvents) {
    const found = events.filter((event) => event.eventType === type)
    if (found.length === 0) problems.push(`${requiredEventLabels[type]}を読み取れていません`)
    // この期の予定が載っているのに一部だけ仮のときは、読み落としかもしれない
    if (found.length > 0 && found.every((event) => event.tentative) && isListed) {
      problems.push(`${requiredEventLabels[type]}を読み取れていません。仮の日付で計画しています`)
    }
    if (found.length > 1) problems.push(`${requiredEventLabels[type]}が${found.length}つあります`)
  }
  const inOrder = requiredExamEvents.flatMap(
    (type) => events.find((event) => event.eventType === type) ?? [],
  )
  inOrder.slice(1).forEach((event, i) => {
    if (event.start <= inOrder[i].start) {
      const names = [inOrder[i], event].map(
        ({ eventType }) => requiredEventLabels[eventType as RequiredExamEvent],
      )
      problems.push(`${names[0]}より${names[1]}が前になっています。読み間違いかもしれません`)
    }
  })
  return problems
}

/** 試験期ごとに締切をまとめる（早い期から順に） */
export function groupByExamPeriod(calendarEvents: CalendarEvent[]): PeriodDeadlines[] {
  const groups = new Map<PeriodId, CalendarEvent[]>()
  for (const event of calendarEvents) {
    if (!event.period?.startsWith('exam:')) continue
    groups.set(event.period, [...(groups.get(event.period) ?? []), event])
  }
  return [...groups]
    .sort(([a], [b]) => periodOrder(a) - periodOrder(b))
    .map(([period, events]) => ({
      period,
      events: Object.fromEntries(
        requiredExamEvents.flatMap((type) => {
          const event = events.find(({ eventType }) => eventType === type)
          return event ? [[type, event]] : []
        }),
      ),
      problems: findProblems(events),
    }))
}

/** 種類や期を読み取れなかった予定（終わったものは除く） */
export const findUnknownEvents = (events: CalendarEvent[], today: DateString): CalendarEvent[] =>
  events.filter((event) => event.eventType === 'unknown' && event.end >= today)
