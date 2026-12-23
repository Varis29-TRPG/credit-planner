/** 今日やること（仕様書 S-01）。アプリを開いて最初に出る画面 */
import { useState } from 'react'
import { fiscalYearOf, todayInJapan, type DateString } from '../domain/date.ts'
import { formatPeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import { postponeTask, resumeTask, setTaskStatus } from '../domain/subjectEdit.ts'
import { summarizeCredits } from '../domain/subjectSummary.ts'
import { findUnplacedSubjects } from '../plan/assignPeriods.ts'
import { findNearestDeadline } from '../plan/nearestDeadline.ts'
import { buildStudyPlan, type TodayTask } from '../plan/studyPlan.ts'
import { findSyllabusEntry } from '../syllabus/studyTasks.ts'
import { describeTarget } from './creditText.ts'
import { formatDate } from './eventText.ts'

interface Props {
  data: PlannerData
  onChange: (data: PlannerData) => void
  onSelect: (code: string) => void
}

export function TodayScreen({ data, onChange, onSelect }: Props) {
  const [showsNext, setShowsNext] = useState(false)
  const today = todayInJapan()
  const fiscalYear = fiscalYearOf(today)
  const plan = buildStudyPlan(data, today)
  const isAllDone = plan.today.every(({ task }) => task.status === 'done')
  const unplaced = findUnplacedSubjects(data)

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
      {plan.problems.length > 0 && (
        <div role="alert" className="alert">
          <ul>
            {plan.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      )}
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
      {unplaced.length > 0 && (
        <details className="notice">
          <summary>計画に入れられない科目が{unplaced.length}科目あります</summary>
          <ul>
            {unplaced.map(({ subject, reason }) => (
              <li key={subject.code}>
                <button type="button" className="link" onClick={() => onSelect(subject.code)}>
                  {subject.name ?? subject.shortName}
                </button>
                ：{reason}
              </li>
            ))}
          </ul>
        </details>
      )}
      {data.subjects.length > 0 && (
        <p>
          {describeTarget(
            summarizeCredits(data.subjects, data.reports, fiscalYear),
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
  onUndo: () => void
}

function TaskCard(props: TaskCardProps) {
  const { item, today, textbookTitle, onSelect, onDone, onPostpone, onUndo } = props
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
          {/* 試験には「途中まで」がない */}
          {task.kind !== 'takeExam' && (
            <button type="button" onClick={() => onPostpone(true)}>
              途中まで
            </button>
          )}
          <button type="button" onClick={() => onPostpone(false)}>
            できなかった
          </button>
        </div>
      )}
      {isDone && task.kind === 'writeReport' && (
        <p className="note">
          Web以外で出すリポートは、送ったあとに、科目の詳細で状態を「結果待ち」にしてください。
        </p>
      )}
    </li>
  )
}
