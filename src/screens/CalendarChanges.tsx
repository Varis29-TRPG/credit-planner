/** 大学が日付を変えたことを知らせる（仕様書 3.8）。「確認した」を押すまで、どの画面にも出す */
import { isUrgentChange } from '../calendar/changes.ts'
import { formatPeriodId } from '../domain/period.ts'
import { calendarEventTypeLabels, type CalendarChange } from '../domain/university.ts'
import { formatRange } from './eventText.ts'

interface Props {
  changes: CalendarChange[]
  onConfirm: () => void
}

function describe({ from, to }: CalendarChange): string {
  if (to === null) return `${formatRange(from)} → カレンダーから消えました`
  const isEarlier = to.end < from.end
  return `${formatRange(from)} → ${formatRange(to)}${isEarlier ? '（早まりました）' : ''}`
}

export function CalendarChanges({ changes, onConfirm }: Props) {
  if (changes.length === 0) return null
  const sorted = changes.toSorted((a, b) => Number(isUrgentChange(b)) - Number(isUrgentChange(a)))
  const hasMissing = changes.some(({ to }) => to === null)
  return (
    <div role="status" className={changes.some(isUrgentChange) ? 'alert' : 'notice'}>
      <p>大学のカレンダーで、日程が変わりました。計画には反映してあります。</p>
      <ul>
        {sorted.map((change) => (
          <li key={change.eventId}>
            {change.period && `${formatPeriodId(change.period)}の`}
            {calendarEventTypeLabels[change.eventType]}：{describe(change)}
          </li>
        ))}
      </ul>
      {hasMissing && (
        <p>
          消えた予定は、取り消されたか、書き方が変わったのかもしれません。大学のサイトで確かめてください。
        </p>
      )}
      <button type="button" className="small" onClick={onConfirm}>
        確認した
      </button>
    </div>
  )
}
