/** 今日やること（仕様書 S-01）。アプリを開いて最初に出る画面 */
import { useState } from 'react'
import { fiscalYearOf, todayInJapan, type DateString } from '../domain/date.ts'
import { formatPeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import { postponeTask, resumeTask, setTaskStatus } from '../domain/subjectEdit.ts'
import { summarizeCredits } from '../domain/subjectSummary.ts'
import { findNearestDeadline } from '../plan/nearestDeadline.ts'
import { buildStudyPlan, type TodayTask } from '../plan/studyPlan.ts'
import { findWarnings } from '../plan/warnings.ts'
import { declareAbsence } from '../schooling/schoolingResult.ts'
import { findSyllabusEntry } from '../syllabus/studyTasks.ts'
import { describeTarget } from './creditText.ts'
import { formatDate } from './eventText.ts'
import { ProcedureList } from './ProcedureList.tsx'
import { ResultList } from './ResultList.tsx'
import { WarningList } from './WarningList.tsx'

interface Props {
  data: PlannerData
  onChange: (data: PlannerData) => void
  onSelect: (code: string) => void
  onOpenSchooling: () => void
}

export function TodayScreen({ data, onChange, onSelect, onOpenSchooling }: Props) {
  const [showsNext, setShowsNext] = useState(false)
  const today = todayInJapan()
  const fiscalYear = fiscalYearOf(today)
  const plan = buildStudyPlan(data, today)
  const isAllDone = plan.today.every(({ task }) => task.status === 'done')

  const renderTask = (item: TodayTask) => (
    <TaskCard
      key={item.task.id}
      item={item}
      today={today}
      textbookTitle={findSyllabusEntry(data, item.subject.code)?.textbook.title}
      onSelect={() => onSelect(item.subject.code)}
      onDone={() => {
        setShowsNext(false)
        onChange(setTaskStatus(data, item.task.id, 'done', today))
      }}
      onPostpone={(hasProgress) => {
        setShowsNext(false)
        onChange(postponeTask(data, item.task.id, hasProgress, today))
      }}
      onCannotAttend={() =>
        item.task.related && onChange(declareAbsence(data, item.task.related.id, true))
      }
      onUndo={() =>
        onChange(
          item.task.status === 'done'
            ? setTaskStatus(data, item.task.id, 'notStarted', today)
            : resumeTask(data, item.task.id),
        )
      }
    />
  )
  return (
    <section>
      <h2>{formatDate(today)}</h2>
      <NearestDeadlineText data={data} today={today} />
      <WarningList warnings={findWarnings(data, today)} onSelect={onSelect} />
      <ResultList data={data} onChange={onChange} onSelect={onSelect} />
      <ProcedureList data={data} onChange={onChange} onSelect={onSelect} />
      <h3>今日の作業</h3>
      {plan.isBlockedToday && <p>今日は勉強しない日です。</p>}
      {!plan.isBlockedToday && plan.today.length === 0 && <p>今日の作業はありません。</p>}
      <ul className="cards">{plan.today.map(renderTask)}</ul>
      {isAllDone && plan.today.length > 0 && <p className="success">今日の作業は終わりました。</p>}
      {isAllDone && plan.next !== null && !showsNext && (
        <button type="button" onClick={() => setShowsNext(true)}>
          明日の分を先にやる
        </button>
      )}
      {isAllDone && plan.next !== null && showsNext && (
        <ul className="cards">{renderTask(plan.next)}</ul>
      )}
      {plan.tentativePeriods.length > 0 && (
        <p className="note">
          {plan.tentativePeriods.join('、')}
          は、締切がまだ発表されていないので、前の年から推定した仮の日付で計画しています。
        </p>
      )}
      {data.subjects.length > 0 && (
        <button type="button" onClick={onOpenSchooling}>
          スクーリングを登録する
        </button>
      )}
      {data.subjects.length > 0 && (
        <p>
          {describeTarget(
            summarizeCredits(data.subjects, data, fiscalYear),
            fiscalYear,
            data.settings.targetCredits[fiscalYear],
          )}
        </p>
      )}
    </section>
  )
}

function NearestDeadlineText({ data, today }: { data: PlannerData; today: DateString }) {
  const nearest = findNearestDeadline(data, today)
  if (nearest === null) {
    return <p>近い締切はありません。締切を読み込めているかは「締切」の画面で確かめられます。</p>
  }
  const { period, label, date, daysLeft, tentative } = nearest
  return (
    <p className="nearest">
      {formatPeriodId(period)} {label}
      {daysLeft === 0 ? 'は今日です' : `まであと${daysLeft}日`}
      <span className="note">
        {' '}
        {formatDate(date)}
        {tentative && '（仮）'}
      </span>
    </p>
  )
}

interface TaskCardProps {
  item: TodayTask
  today: DateString
  textbookTitle: string | undefined
  onSelect: () => void
  onDone: () => void
  onPostpone: (hasProgress: boolean) => void
  /** スクーリングに出られなくなった */
  onCannotAttend: () => void
  onUndo: () => void
}

function TaskCard(props: TaskCardProps) {
  const { item, today, textbookTitle, onSelect, onDone, onPostpone, onCannotAttend, onUndo } = props
  const { task, subject } = item
  const isDone = task.status === 'done'
  const isPostponed = task.postponedOn === today
  return (
    <li className={isDone || isPostponed ? 'card handled' : 'card'}>
      <div className="card-title">
        <strong>{task.title}</strong>
        {task.status === 'inProgress' && <span className="tag">途中</span>}
      </div>
      <p className="note">
        <button type="button" className="link" onClick={onSelect}>
          {subject.name ?? subject.shortName}
        </button>
        {task.kind === 'read' && textbookTitle && `／『${textbookTitle}』`}
      </p>
      {isDone || isPostponed ? (
        <div className="row">
          <span>{isDone ? '✓ 完了' : '残りは明日以降に回しました'}</span>
          <button type="button" className="small" onClick={onUndo}>
            取り消す
          </button>
        </div>
      ) : (
        <div className="row">
          <button type="button" className="primary" onClick={onDone}>
            完了
          </button>
          {/* 試験とスクーリングには「途中まで」がない */}
          {task.kind !== 'takeExam' && task.kind !== 'attendSchooling' && (
            <button type="button" onClick={() => onPostpone(true)}>
              途中まで
            </button>
          )}
          {/* 受講日は動かせないので、次の日に回さず、欠席届の手続きに進む */}
          {task.kind === 'attendSchooling' ? (
            <button type="button" onClick={onCannotAttend}>
              出られなくなった
            </button>
          ) : (
            <button type="button" onClick={() => onPostpone(false)}>
              できなかった
            </button>
          )}
        </div>
      )}
    </li>
  )
}
