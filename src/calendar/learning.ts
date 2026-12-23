/** 読み取れなかった予定への割り当てと、書き方を覚える仕組み（仕様書 3.8） */
import { fiscalYearOf, type DateString } from '../domain/date.ts'
import { createPeriod, examPeriodLabels, type PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { LearnedPattern } from '../domain/records.ts'
import {
  universityCalendarLabels,
  type CalendarEvent,
  type CalendarEventType,
  type UniversityCalendar,
} from '../domain/university.ts'
import { findPeriod, readEvent } from './parseEvents.ts'
import { generalizeTitle, matchPattern } from './titlePatterns.ts'

/** カレンダーごとに、割り当てられる種類 */
export const assignableTypes: Record<UniversityCalendar, CalendarEventType[]> = {
  examCalendar: [
    'reportDeadline',
    'webTrialDeadline',
    'examApplication',
    'examPeriod',
    'resultRelease',
    'ignorable',
  ],
  inetCalendar: ['inetApplication', 'inetViewing', 'inetExam', 'ignorable'],
  schoolingCalendar: ['schoolingApplication', 'ignorable'],
}

/** 大学のカレンダーから来た予定なら、どのカレンダーか。推定した締切などは null */
export const calendarOf = ({ source }: CalendarEvent): UniversityCalendar | null =>
  source in universityCalendarLabels ? (source as UniversityCalendar) : null

/** 割り当てられる期。予定の年度と次の年度の全部に、前の年度の最後の期を足す（結果開示日などのため） */
export function listPeriodChoices(calendar: UniversityCalendar, start: DateString): PeriodId[] {
  const thisYear = fiscalYearOf(start)
  const [kind, labels] = {
    examCalendar: ['exam', examPeriodLabels] as const,
    inetCalendar: ['inetTerm', ['前学期', '後学期']] as const,
    schoolingCalendar: [
      'schoolingMonth',
      [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3].map((month) => `${month}月開講`),
    ] as const,
  }[calendar]
  return [
    createPeriod(kind, thisYear - 1, labels[labels.length - 1]).id,
    ...[thisYear, thisYear + 1].flatMap((year) =>
      labels.map((label) => createPeriod(kind, year, label).id),
    ),
  ]
}

/** 予定名の「○月」や学期から読める期。最初に選んでおく。読めなければ null */
export function suggestPeriod(event: CalendarEvent): PeriodId | null {
  const calendar = calendarOf(event)
  const general = generalizeTitle(event.rawTitle)
  const found = general && matchPattern(general.pattern, event.rawTitle)
  const period = calendar && found ? findPeriod(calendar, found, event.start) : null
  return calendar && period && listPeriodChoices(calendar, event.start).includes(period)
    ? period
    : null
}

/** 割り当てたときに覚える書き方。覚えられなければ null（その予定だけに割り当てる） */
export function patternToLearn(
  event: CalendarEvent,
  eventType: CalendarEventType,
  period: PeriodId | null,
): string | null {
  const general = generalizeTitle(event.rawTitle)
  if (!general) return null
  if (eventType === 'ignorable') return general.pattern
  return general.hasPeriod && period !== null && suggestPeriod(event) === period
    ? general.pattern
    : null
}

/** 覚えた書き方と割り当てを変えて、今ある予定を読み直す */
function relearn(
  data: PlannerData,
  changes: Partial<Pick<PlannerData, 'learnedPatterns' | 'eventAssignments'>>,
): PlannerData {
  const next = { ...data, ...changes }
  const calendarEvents = data.calendarEvents.map((event) => {
    const calendar = calendarOf(event)
    return calendar ? { ...event, ...readEvent(calendar, event, next) } : event
  })
  return { ...next, calendarEvents }
}

/** 予定に種類と期を割り当て、覚えられる書き方なら覚える */
export function assignEvent(
  data: PlannerData,
  event: CalendarEvent,
  eventType: CalendarEventType,
  period: PeriodId | null,
): PlannerData {
  const source = calendarOf(event)
  if (!source || !assignableTypes[source].includes(eventType)) {
    throw new Error(`「${event.rawTitle}」には、この種類を割り当てられません。`)
  }
  if (eventType !== 'ignorable' && period === null) throw new Error('期を選んでください。')

  const pattern = patternToLearn(event, eventType, period)
  const id = `${source}:${pattern}`
  const known = data.learnedPatterns.find((learned) => learned.id === id)
  const learned: LearnedPattern | null =
    pattern === null || known?.eventType === eventType
      ? null
      : { id, pattern, eventType, source, learnedFrom: event.rawTitle, confirmed: false }
  return relearn(data, {
    learnedPatterns: learned
      ? [...data.learnedPatterns.filter((other) => other.id !== id), learned]
      : data.learnedPatterns,
    eventAssignments: [
      ...data.eventAssignments.filter(({ eventId }) => eventId !== event.id),
      {
        eventId: event.id,
        rawTitle: event.rawTitle,
        eventType,
        period: eventType === 'ignorable' ? null : period,
      },
    ],
  })
}

const isReadBy = ({ source, pattern }: LearnedPattern, event: CalendarEvent) =>
  calendarOf(event) === source && matchPattern(pattern, event.rawTitle) !== null

export interface Confirmation {
  pattern: LearnedPattern
  /** その書き方で読んだ、これからの予定 */
  events: CalendarEvent[]
}

/** 覚えた書き方で初めて読んだので、合っているか確かめてもらう予定（終わったものは除く） */
export function findConfirmations(data: PlannerData, today: DateString): Confirmation[] {
  const waiting = data.calendarEvents.filter((event) => event.needsConfirm && event.end >= today)
  return data.learnedPatterns
    .filter(({ confirmed }) => !confirmed)
    .map((pattern) => ({ pattern, events: waiting.filter((event) => isReadBy(pattern, event)) }))
    .filter(({ events }) => events.length > 0)
}

/** 「合っている」。次からは確認なしで読む */
export const confirmPattern = (data: PlannerData, id: string): PlannerData =>
  relearn(data, {
    learnedPatterns: data.learnedPatterns.map((pattern) =>
      pattern.id === id ? { ...pattern, confirmed: true } : pattern,
    ),
  })

/** 「違う」。書き方だけを忘れる。自分で割り当てた予定は残す */
export const rejectPattern = (data: PlannerData, id: string): PlannerData =>
  relearn(data, { learnedPatterns: data.learnedPatterns.filter((pattern) => pattern.id !== id) })

/** 一覧から消す。間違った締切が残らないように、元になった割り当ても取り消す */
export function forgetPattern(data: PlannerData, id: string): PlannerData {
  const target = data.learnedPatterns.find((pattern) => pattern.id === id)
  if (!target) return data
  return relearn(rejectPattern(data, id), {
    eventAssignments: data.eventAssignments.filter(
      (assignment) => !isAssignedBy(target, assignment, data.calendarEvents),
    ),
  })
}

const isAssignedBy = (
  pattern: LearnedPattern,
  { eventId, eventType }: PlannerData['eventAssignments'][number],
  events: CalendarEvent[],
) =>
  eventType === pattern.eventType &&
  events.some((event) => event.id === eventId && isReadBy(pattern, event))

/** 書き方を覚えていない、その予定だけの割り当て。カレンダーから消えた予定は出さない */
export const findSingleAssignments = (data: PlannerData): CalendarEvent[] =>
  data.eventAssignments
    .filter(
      (assignment) =>
        !data.learnedPatterns.some((p) => isAssignedBy(p, assignment, data.calendarEvents)),
    )
    .flatMap(
      ({ eventId, rawTitle }) =>
        data.calendarEvents.find((e) => e.id === eventId && e.rawTitle === rawTitle) ?? [],
    )

export const cancelAssignment = (data: PlannerData, eventId: string): PlannerData =>
  relearn(data, {
    eventAssignments: data.eventAssignments.filter((assignment) => assignment.eventId !== eventId),
  })

/** 同じ期・同じ種類の予定が、もうあるか */
export const findSameEvent = (
  data: PlannerData,
  eventType: CalendarEventType,
  period: PeriodId | null,
): CalendarEvent | undefined =>
  // スクーリングの申込期間は、一次と二次の2つあってよい
  eventType === 'ignorable' || eventType === 'schoolingApplication' || period === null
    ? undefined
    : data.calendarEvents.find((e) => e.eventType === eventType && e.period === period)
