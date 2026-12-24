/** 翌年度の科目修得試験の日程表。手やAIで作るファイルを読み、締切に直す（仕様書 S-07、3.2） */
import { addDays, fiscalYearOf, isDateString, type DateString } from '../domain/date.ts'
import { createPeriod, examPeriodLabels, formatExamPeriod } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type {
  CalendarChange,
  CalendarEvent,
  CalendarEventType,
  DateRange,
  ExamSchedule,
  ExamSchedulePeriod,
} from '../domain/university.ts'

export type ExamScheduleResult = { ok: true; schedule: ExamSchedule } | { ok: false; errors: string[] }

/** 日程表に体験版の締切は載っていないので、申込期間の初日から数える */
const webTrialDays = 10

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isDate = (value: unknown): value is DateString => typeof value === 'string' && isDateString(value)
const isRange = (value: unknown): value is DateRange =>
  isObject(value) && isDate(value.start) && isDate(value.end)

function hasAllDates(value: Record<string, unknown>): boolean {
  const { reportDeadline, application, ticketIssue, exam, resultRelease } = value
  return [reportDeadline, ticketIssue, resultRelease].every(isDate) && [application, exam].every(isRange)
}

function isInOrder({ reportDeadline, application, ticketIssue, exam, resultRelease }: ExamSchedulePeriod) {
  return (
    reportDeadline < addDays(application.start, -webTrialDays) &&
    application.start <= application.end &&
    application.end < ticketIssue &&
    ticketIssue < exam.start &&
    exam.start <= exam.end &&
    exam.end < resultRelease
  )
}

const isInMonth = ({ label, exam }: ExamSchedulePeriod, fiscalYear: number) =>
  fiscalYearOf(exam.start) === fiscalYear && Number(exam.start.slice(5, 7)) === Number.parseInt(label, 10)

export function parseExamSchedule(text: string): ExamScheduleResult {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { ok: false, errors: ['ファイルの形式が正しくありません（JSONとして読めません）'] }
  }
  if (!isObject(value) || !Number.isInteger(value.fiscalYear) || !Array.isArray(value.periods)) {
    return { ok: false, errors: ['日程表のファイルではありません（年度か、試験期の一覧がありません）'] }
  }
  const fiscalYear = value.fiscalYear as number
  const listed: unknown[] = value.periods
  const errors: string[] = []
  if (listed.length !== examPeriodLabels.length) {
    errors.push(`試験期が${listed.length}つあります。4月期から2月期までの6つが必要です`)
  }
  const periods = examPeriodLabels.flatMap((label): ExamSchedulePeriod[] => {
    const name = formatExamPeriod(createPeriod('exam', fiscalYear, label))
    const found = listed.filter((entry) => isObject(entry) && entry.label === label)
    if (found.length !== 1) {
      errors.push(`${name}：${found.length === 0 ? '入っていません' : `${found.length}つ入っています`}`)
      return []
    }
    if (!hasAllDates(found[0] as Record<string, unknown>)) {
      errors.push(`${name}：日付が抜けているか、実際にない日付があります`)
      return []
    }
    const { reportDeadline, application, ticketIssue, exam, resultRelease } =
      found[0] as ExamSchedulePeriod
    const period = { label, reportDeadline, application, ticketIssue, exam, resultRelease }
    if (!isInOrder(period)) errors.push(`${name}：日付の順番がおかしいです`)
    if (!isInMonth(period, fiscalYear)) errors.push(`${name}：試験日が、この年度の${label.replace('期', '')}ではありません`)
    return [period]
  })
  return errors.length > 0 ? { ok: false, errors } : { ok: true, schedule: { fiscalYear, periods } }
}

/** 日程表の日付を、カレンダーの予定と同じ形の、仮の締切にする */
export function scheduleEvents({ fiscalYear, periods }: ExamSchedule): CalendarEvent[] {
  return periods.flatMap(({ label, reportDeadline, application, exam, resultRelease }) => {
    const period = createPeriod('exam', fiscalYear, label).id
    const event = (eventType: CalendarEventType, start: DateString, end = start): CalendarEvent => ({
      id: `nextYearSchedule:${period}:${eventType}`,
      source: 'nextYearSchedule',
      sourceUid: null,
      rawTitle: '',
      start,
      end,
      eventType,
      period,
      tentative: true,
      needsConfirm: false,
    })
    return [
      event('reportDeadline', reportDeadline),
      event('webTrialDeadline', addDays(application.start, -webTrialDays)),
      event('examApplication', application.start, application.end),
      event('examPeriod', exam.start, exam.end),
      event('resultRelease', resultRelease),
    ]
  })
}

/**
 * カレンダーの予定のうち、日程表と日付が違うもの。終わったものは除く。
 * 体験版の締切は、日程表に載っておらず計算した日付なので、比べない。
 */
export function findScheduleDifferences(
  schedules: ExamSchedule[],
  events: CalendarEvent[],
  today: DateString,
): CalendarChange[] {
  return schedules.flatMap(scheduleEvents).flatMap((planned): CalendarChange[] => {
    const { eventType, period, start, end } = planned
    if (eventType === 'webTrialDeadline') return []
    const listed = events.filter((event) => event.eventType === eventType && event.period === period)
    const isSame = listed.some((event) => event.start === start && event.end === end)
    if (listed.length === 0 || isSame) return []
    const [{ id, ...to }] = listed
    if (end < today && to.end < today) return []
    return [
      { eventId: id, eventType, period, from: { start, end }, to: { start: to.start, end: to.end }, fromSchedule: true },
    ]
  })
}

/** 日程表を記録に入れる。同じ年度のものは置き換える */
export function importExamSchedule(
  data: PlannerData,
  schedule: ExamSchedule,
  today: DateString,
): PlannerData {
  const old = data.examSchedules.find(({ fiscalYear }) => fiscalYear === schedule.fiscalYear)
  const examSchedules = [
    ...data.examSchedules.filter(({ fiscalYear }) => fiscalYear !== schedule.fiscalYear),
    schedule,
  ].toSorted((a, b) => a.fiscalYear - b.fiscalYear)
  // 同じファイルをもう一度読み込んだだけなら、確認が済んだ違いをまた知らせない
  if (JSON.stringify(old) === JSON.stringify(schedule)) return data
  const differences = findScheduleDifferences([schedule], data.calendarEvents, today)
  const found = new Set(differences.map(({ eventId }) => eventId))
  // 前の日程表と比べた知らせは、もう合っていないので消す
  const waiting = data.calendarChanges.filter(
    ({ eventId, period, fromSchedule }) =>
      !found.has(eventId) && !(fromSchedule && period?.startsWith(`exam:${schedule.fiscalYear}:`)),
  )
  return { ...data, examSchedules, calendarChanges: [...waiting, ...differences] }
}
