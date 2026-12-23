/** 勉強できない日の登録（F-18） */
import { useState } from 'react'
import { addBlockedDay, findRangeProblem, removeBlockedDay } from '../domain/blockedDays.ts'
import { todayInJapan, type DateString } from '../domain/date.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { BlockedDay } from '../domain/records.ts'
import { formatDate } from './eventText.ts'
import { DateField } from './fields.tsx'

interface Props {
  data: PlannerData
  onChange: (data: PlannerData) => void
}

export function BlockedDaySection({ data, onChange }: Props) {
  const [start, setStart] = useState<DateString | null>(null)
  const [end, setEnd] = useState<DateString | null>(null)
  const [memo, setMemo] = useState('')
  const today = todayInJapan()

  // 終わりの日を入れなければ、1日だけとみなす
  const lastDay = end ?? start
  const problem = findRangeProblem(start, lastDay)
  const add = () => {
    if (start === null || lastDay === null || problem !== null) return
    onChange(
      addBlockedDay(data, { id: crypto.randomUUID(), start, end: lastDay, memo: memo.trim() }),
    )
    setStart(null)
    setEnd(null)
    setMemo('')
  }
  const past = data.blockedDays.filter((day) => day.end < today)
  const coming = data.blockedDays.filter((day) => day.end >= today)
  const renderList = (days: BlockedDay[]) => (
    <ul className="cards">
      {days.map((day) => (
        <li key={day.id} className="card row">
          <strong>
            {formatDate(day.start)}
            {day.end !== day.start && `〜${formatDate(day.end)}`}
          </strong>
          <span>{day.memo}</span>
          <button
            type="button"
            className="small"
            onClick={() => onChange(removeBlockedDay(data, day.id))}
          >
            消す
          </button>
        </li>
      ))}
    </ul>
  )
  return (
    <>
      <h3>勉強できない日</h3>
      <p>旅行などの予定を入れておくと、その日を避けて計画を組み直します。</p>
      {coming.length === 0 && <p className="note">これからの予定は登録されていません。</p>}
      {renderList(coming)}
      <form
        className="card"
        onSubmit={(event) => {
          event.preventDefault()
          add()
        }}
      >
        <div className="fields">
          <DateField label="始まりの日" value={start} onChange={setStart} />
          <DateField label="終わりの日（1日だけなら空欄）" value={end} onChange={setEnd} />
          <label>
            メモ
            <input
              value={memo}
              placeholder="例：旅行"
              onChange={(event) => setMemo(event.target.value)}
            />
          </label>
        </div>
        {start !== null && problem !== null && <p className="alert">{problem}</p>}
        <button type="submit" className="primary" disabled={problem !== null}>
          追加する
        </button>
      </form>
      {past.length > 0 && (
        <details className="group">
          <summary>終わった予定（{past.length}件）</summary>
          {renderList(past)}
        </details>
      )}
    </>
  )
}
