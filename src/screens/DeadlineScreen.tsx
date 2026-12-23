/** 締切の取り込み（仕様書 S-07） */
import {
  findUnknownEvents,
  groupByExamPeriod,
  groupByInetTerm,
  groupBySchoolingMonth,
  inetEventLabels,
  inetEvents,
  isImportStale,
  requiredEventLabels,
  requiredExamEvents,
  type PeriodDeadlines,
} from '../calendar/deadlines.ts'
import { withTentativeEvents } from '../calendar/tentative.ts'
import { todayInJapan, type DateString } from '../domain/date.ts'
import { formatPeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { CalendarEvent } from '../domain/university.ts'
import { setWebTrialDone } from '../plan/procedures.ts'
import { describeTiming, formatRange } from './eventText.ts'

export interface ImportState {
  isRunning: boolean
  error: string | null
}

interface Props {
  data: PlannerData
  importState: ImportState
  onImport: () => void
  onChange: (data: PlannerData) => void
}

export function DeadlineScreen({ data, importState, onImport, onChange }: Props) {
  const today = todayInJapan()
  const { lastImportedAt } = data.settings
  const isStale = isImportStale(data)
  const periods = groupByExamPeriod(withTentativeEvents(data.calendarEvents, today))
  const isOver = ({ events }: PeriodDeadlines) =>
    Object.values(events).every((event) => event.end < today)
  const current = periods.filter((period) => !isOver(period))
  const past = periods.filter(isOver)
  const unknown = findUnknownEvents(data.calendarEvents, today)
  return (
    <section>
      <h2>締切</h2>
      <div className="row">
        <span className={isStale ? 'alert' : undefined}>
          最後に読み込んだ日時：
          {lastImportedAt === null ? 'まだ読み込んでいません' : formatDateTime(lastImportedAt)}
          {isStale && '（7日以上たっています）'}
        </span>
        <button type="button" disabled={importState.isRunning} onClick={onImport}>
          {importState.isRunning ? '読み込んでいます…' : '今すぐ読み直す'}
        </button>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={data.settings.webTrialDone}
          onChange={(event) => onChange(setWebTrialDone(data, event.target.checked))}
        />
        Web試験体験版を受けた（パソコンや通信環境を変えたら、チェックを外すと手続きに戻ります）
      </label>
      {importState.error !== null && (
        <p role="alert" className="alert">
          締切を読み込めませんでした。{importState.error}
          {lastImportedAt !== null && ' 前に読み込んだ締切を表示しています。'}
        </p>
      )}
      {unknown.length > 0 && (
        <div className="alert">
          <p>読み取れなかった予定があります。大学のカレンダーで内容を確かめてください。</p>
          <ul>
            {unknown.map((event) => (
              <li key={event.id}>
                {event.rawTitle}：{formatRange(event)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {lastImportedAt !== null && current.length === 0 && (
        <p className="alert">これから先の試験期の締切が、カレンダーに見つかりませんでした。</p>
      )}
      <h3>科目修得試験</h3>
      {current.length > 0 && (
        <p className="note">
          「（仮）」は、大学のカレンダーにまだ載っていないので、前の年の日付から推定したものです。載ったら自動で置き換わります。
        </p>
      )}
      {current.map((period) => (
        <PeriodCard key={period.period} deadlines={period} today={today} showsProblems />
      ))}
      {past.length > 0 && (
        <details className="group">
          <summary>終わった試験期（{past.length}期）</summary>
          {past.map((period) => (
            <PeriodCard key={period.period} deadlines={period} today={today} />
          ))}
        </details>
      )}
      <SchoolingSection
        events={withTentativeEvents(data.calendarEvents, today)}
        today={today}
      />
    </section>
  )
}

/** スクーリングの日程。終わったものは出さない */
function SchoolingSection({ events, today }: { events: CalendarEvent[]; today: DateString }) {
  const terms = groupByInetTerm(events).filter((term) =>
    Object.values(term.events).some((event) => event.end >= today),
  )
  const months = groupBySchoolingMonth(events).filter(({ applications }) =>
    applications.some((event) => event.end >= today),
  )
  return (
    <>
      <h3>オンライン・通学スクーリングの申込期間</h3>
      {months.length === 0 && <p className="note">これからの申込期間は、まだ載っていません。</p>}
      {months.map(({ period, applications }) => (
        <DateCard
          key={period}
          title={formatPeriodId(period)}
          today={today}
          rows={applications.map((event, index) => [
            applications.length > 1 ? `${index === 0 ? '一次' : '二次'}申込` : '申込',
            event,
          ])}
        />
      ))}
      <h3>iNetスクーリング</h3>
      {terms.length === 0 && <p className="note">これからの日程は、まだ載っていません。</p>}
      {terms.map(({ period, events: byType }) => (
        <DateCard
          key={period}
          title={formatPeriodId(period)}
          today={today}
          rows={inetEvents.flatMap((type) => {
            const event = byType[type]
            return event ? [[inetEventLabels[type], event]] : []
          })}
        />
      ))}
    </>
  )
}

interface DateCardProps {
  title: string
  today: DateString
  rows: [label: string, event: CalendarEvent][]
}

function DateCard({ title, today, rows }: DateCardProps) {
  return (
    <div className="card period">
      <h4>{title}</h4>
      <dl className="facts">
        {rows.map(([label, event]) => (
          <div key={event.id} className={event.end < today ? 'fact over' : 'fact'}>
            <dt>{label}</dt>
            <dd>
              {formatRange(event)}
              <span className="note"> {describeTiming(event, today)}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

interface PeriodCardProps {
  deadlines: PeriodDeadlines
  today: DateString
  /** 終わった期は、取り込む範囲より前の締切が欠けていても困らないので知らせない */
  showsProblems?: boolean
}

function PeriodCard({ deadlines, today, showsProblems = false }: PeriodCardProps) {
  const { period, events, problems } = deadlines
  return (
    <div className="card period">
      <h4>{formatPeriodId(period)}</h4>
      {showsProblems && problems.length > 0 && (
        <ul className="alert">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      <dl className="facts">
        {requiredExamEvents.map((type) => {
          const event = events[type]
          return (
            event && (
              <div key={type} className={event.end < today ? 'fact over' : 'fact'}>
                <dt>{requiredEventLabels[type]}</dt>
                <dd>
                  {formatRange(event)}
                  <span className="note"> {describeTiming(event, today)}</span>
                </dd>
              </div>
            )
          )
        })}
      </dl>
    </div>
  )
}

const formatDateTime = (time: string) =>
  new Date(time).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' })
