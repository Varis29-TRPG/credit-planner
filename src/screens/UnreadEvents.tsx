/** 読み取れなかった予定の割り当てと、覚えた書き方の確認・一覧（仕様書 S-07、3.8） */
import { useState } from 'react'
import { findUnknownEvents } from '../calendar/deadlines.ts'
import {
  assignableTypes,
  assignEvent,
  calendarOf,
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
} from '../calendar/learning.ts'
import type { DateString } from '../domain/date.ts'
import { formatPeriodId, type PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import {
  calendarEventTypeLabels,
  universityCalendarLabels,
  type CalendarEvent,
  type CalendarEventType,
  type UniversityCalendar,
} from '../domain/university.ts'
import { formatRange } from './eventText.ts'
import { SelectField } from './fields.tsx'

interface Props {
  data: PlannerData
  today: DateString
  onChange: (data: PlannerData) => void
}

/** 例：2027年2月期（2026年度）のリポート締切 */
const describeReading = ({ eventType, period }: CalendarEvent) =>
  eventType === 'ignorable' || period === null
    ? calendarEventTypeLabels[eventType]
    : `${formatPeriodId(period)}の${calendarEventTypeLabels[eventType]}`

export function UnreadEventList({ data, today, onChange }: Props) {
  const unknown = findUnknownEvents(data.calendarEvents, today)
  if (unknown.length === 0) return null
  return (
    <div className="alert">
      <p>
        読み取れなかった予定があります。大学のカレンダーで内容を確かめて、何の予定かを割り当ててください。
      </p>
      {unknown.map((event) => {
        const calendar = calendarOf(event)
        return (
          <div key={event.id} className="card">
            <strong>{event.rawTitle}</strong>
            <p className="note">
              {formatRange(event)}
              {calendar && `／${universityCalendarLabels[calendar]}`}
            </p>
            {calendar && (
              <AssignForm data={data} event={event} calendar={calendar} onChange={onChange} />
            )}
          </div>
        )
      })}
    </div>
  )
}

interface AssignFormProps {
  data: PlannerData
  event: CalendarEvent
  calendar: UniversityCalendar
  onChange: (data: PlannerData) => void
}

function AssignForm({ data, event, calendar, onChange }: AssignFormProps) {
  const [eventType, setEventType] = useState<CalendarEventType | null>(null)
  const [period, setPeriod] = useState<PeriodId | null>(() => suggestPeriod(event))
  const needsPeriod = eventType !== null && eventType !== 'ignorable'
  const isReady = eventType !== null && (!needsPeriod || period !== null)
  const pattern = isReady ? patternToLearn(event, eventType, period) : null
  const same = isReady ? findSameEvent(data, eventType, period) : undefined
  return (
    <>
      <div className="fields">
        <SelectField<string>
          label="何の予定か"
          labels={Object.fromEntries(
            assignableTypes[calendar].map((type) => [type, calendarEventTypeLabels[type]]),
          )}
          value={eventType}
          emptyLabel="選んでください"
          onChange={(value) => setEventType(value as CalendarEventType | null)}
        />
        {needsPeriod && (
          <SelectField<string>
            label="どの期か"
            labels={Object.fromEntries(
              listPeriodChoices(calendar, event.start).map((id) => [id, formatPeriodId(id)]),
            )}
            value={period}
            emptyLabel="選んでください"
            onChange={(value) => setPeriod(value as PeriodId | null)}
          />
        )}
      </div>
      {isReady && (
        <p className="note">
          {pattern === null
            ? 'この予定だけに割り当てます。予定名に期が書かれていないか、選んだ期と違うので、書き方は覚えません。'
            : `「${pattern}」という書き方を覚えて、次から自動で読みます。`}
        </p>
      )}
      {same && (
        <p>
          この期の{calendarEventTypeLabels[same.eventType]}は、もうあります（{formatRange(same)}「
          {same.rawTitle}」）。割り当てると2つになります。
        </p>
      )}
      <button
        type="button"
        disabled={!isReady}
        onClick={() => isReady && onChange(assignEvent(data, event, eventType, period))}
      >
        割り当てる
      </button>
    </>
  )
}

export function ConfirmationList({ data, today, onChange }: Props) {
  return findConfirmations(data, today).map(({ pattern, events }) => (
    <div key={pattern.id} className="notice">
      <p>覚えた書き方「{pattern.pattern}」で、次のように読みました。合っていますか？</p>
      <ul>
        {events.map((event) => (
          <li key={event.id}>
            {event.rawTitle}（{formatRange(event)}）→ {describeReading(event)}
          </li>
        ))}
      </ul>
      <div className="actions">
        <button
          type="button"
          className="primary"
          onClick={() => onChange(confirmPattern(data, pattern.id))}
        >
          合っている
        </button>
        <button type="button" onClick={() => onChange(rejectPattern(data, pattern.id))}>
          違う
        </button>
      </div>
    </div>
  ))
}

export function LearnedList({ data, onChange }: Omit<Props, 'today'>) {
  const singles = findSingleAssignments(data)
  const count = data.learnedPatterns.length + singles.length
  if (count === 0) return null
  return (
    <details className="group">
      <summary>覚えた書き方と、自分で割り当てた予定（{count}件）</summary>
      <p className="note">
        間違っていたら消してください。消すと、その予定は「読み取れなかった予定」に戻ります。
      </p>
      {data.learnedPatterns.map((pattern) => (
        <div key={pattern.id} className="card row">
          <span>
            {pattern.pattern} → {calendarEventTypeLabels[pattern.eventType]}
            <span className="note"> 元の予定名：{pattern.learnedFrom}</span>
          </span>
          <button
            type="button"
            className="small"
            aria-label={`書き方「${pattern.pattern}」を消す`}
            onClick={() => onChange(forgetPattern(data, pattern.id))}
          >
            消す
          </button>
        </div>
      ))}
      {singles.map((event) => (
        <div key={event.id} className="card row">
          <span>
            {event.rawTitle}（{formatRange(event)}）→ {describeReading(event)}
            <span className="note"> この予定だけ</span>
          </span>
          <button
            type="button"
            className="small"
            aria-label={`「${event.rawTitle}」の割り当てを取り消す`}
            onClick={() => onChange(cancelAssignment(data, event.id))}
          >
            取り消す
          </button>
        </div>
      ))}
    </details>
  )
}
