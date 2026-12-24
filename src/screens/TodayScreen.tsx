/** 今日やること（仕様書 S-01）。アプリを開いて最初に出る画面 */
import { useState } from 'react'
import { fiscalYearOf, todayInJapan, type DateString } from '../domain/date.ts'
import { formatPeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import { postponeTask, resumeTask, setTaskStatus } from '../domain/subjectEdit.ts'
import { summarizeCredits } from '../domain/subjectSummary.ts'
import {
  findNearestDeadline,
  findNextReportDeadline,
  type NearestDeadline,
} from '../plan/nearestDeadline.ts'
import { daysLeftOf, findProcedures } from '../plan/procedures.ts'
import { buildStudyPlan, type TodayTask } from '../plan/studyPlan.ts'
import { describeToday } from '../plan/todayMessage.ts'
import { findWarnings } from '../plan/warnings.ts'
import { declareAbsence } from '../schooling/schoolingResult.ts'
import { findSyllabusEntry } from '../syllabus/studyTasks.ts'
import { describeTarget } from './creditText.ts'
import { formatDate, formatFullDate } from './eventText.ts'
import { CheckIcon } from './icons.tsx'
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
  const plan = buildStudyPlan(data, today)
  const warnings = findWarnings(data, today)
  const isAllDone = plan.today.every(({ task }) => task.status === 'done')
  const daysLeft = findProcedures(data, today).map((procedure) => daysLeftOf(procedure, today))
  const { status, notes } = describeToday(plan, {
    today,
    hasSubjects: data.subjects.length > 0,
    dueProcedureCount: daysLeft.filter((days) => days !== null && days <= 0).length,
  })
  // 締切が分からないものや今日までのものがあれば、「今日でなくてもいい」とは言わない
  const canWait = daysLeft.every((days) => days !== null && days > 0)

  const renderTask = (item: TodayTask, index: number) => (
    <TaskCard
      key={item.task.id}
      item={item}
      number={index + 1}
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
      <div className="band hero">
        <p className="hero-date">{formatFullDate(today)}</p>
        <h2>今日のタスク</h2>
        <p className="hero-status">{status}</p>
        {notes.map((note) => (
          <p key={note} className="hero-note">
            {note}
          </p>
        ))}
        <WarningList warnings={warnings.filter(({ level }) => level === 'urgent')} onSelect={onSelect} />
        {plan.today.length > 0 && (
          <ul className="today-tasks" aria-label="今日の作業">
            {plan.today.map(renderTask)}
          </ul>
        )}
        {isAllDone && plan.next !== null && !showsNext && (
          <button type="button" className="hero-button" onClick={() => setShowsNext(true)}>
            明日の分を先にやる
          </button>
        )}
        {isAllDone && plan.next !== null && showsNext && (
          <ul className="today-tasks" aria-label="明日の作業">
            {renderTask(plan.next, plan.today.length)}
          </ul>
        )}
      </div>
      <div className="columns">
        <div>
          <ResultList data={data} onChange={onChange} onSelect={onSelect} />
          <ProcedureList
            data={data}
            title={canWait ? '今日でなくてもいい手続き' : undefined}
            onChange={onChange}
            onSelect={onSelect}
          />
          <WarningList warnings={warnings.filter(({ level }) => level === 'info')} onSelect={onSelect} />
        </div>
        <div>
          <NextDeadlines data={data} today={today} />
          {data.subjects.length > 0 && <CreditCard data={data} fiscalYear={fiscalYearOf(today)} />}
          {plan.estimatedPeriods.length > 0 && (
            <p className="note">
              {plan.estimatedPeriods.join('、')}
              は、締切がまだ発表されていないので、前の年から推定した仮の日付で計画しています。
            </p>
          )}
          {data.subjects.length > 0 && (
            <button type="button" onClick={onOpenSchooling}>
              スクーリングを登録する
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

/** 一番近い締切と、次のリポート締切。同じものなら1つだけ出す */
function NextDeadlines({ data, today }: { data: PlannerData; today: DateString }) {
  const nearest = findNearestDeadline(data, today)
  const report = findNextReportDeadline(data, today)
  const isSame = nearest?.period === report?.period && nearest?.label === report?.label
  return (
    <>
      <h3>次の締切</h3>
      {nearest === null && report === null && (
        <p className="note">
          近い締切はありません。締切を読み込めているかは「締切」の画面で確かめられます。
        </p>
      )}
      {nearest !== null && <DeadlineCard deadline={nearest} />}
      {report !== null && !isSame && <DeadlineCard deadline={report} />}
      {report === null && nearest !== null && (
        <p className="note">次のリポート締切は、まだ分かりません。</p>
      )}
    </>
  )
}

function DeadlineCard({ deadline }: { deadline: NearestDeadline }) {
  const { label, period, date, daysLeft, tentative } = deadline
  return (
    <div className="card nearest">
      <div>
        <strong>{label}</strong>
        <p className="note">
          {formatPeriodId(period)}・{formatDate(date)}
          {tentative && '（仮）'}
        </p>
      </div>
      <strong className="countdown">{daysLeft === 0 ? '今日' : `あと${daysLeft}日`}</strong>
    </div>
  )
}

function CreditCard({ data, fiscalYear }: { data: PlannerData; fiscalYear: number }) {
  const summary = summarizeCredits(data.subjects, data, fiscalYear)
  const target = data.settings.targetCredits[fiscalYear]
  return (
    <>
      <h3>今年度の単位</h3>
      <div className="card">
        {target !== undefined && target > 0 && (
          <progress value={Math.min(summary.earnedThisYear, target)} max={target} aria-hidden="true" />
        )}
        <p>{describeTarget(summary, fiscalYear, target)}</p>
      </div>
    </>
  )
}

/** 今日やる理由。例：2月期のリポート締切（12/8(火)）に間に合わせるため */
function describeReason({ aim, task }: TodayTask): string | null {
  if (aim) {
    const date = `${formatDate(aim.date)}${aim.tentative ? '・仮' : ''}`
    return `${aim.label}（${date}）に間に合わせるため`
  }
  if (task.kind === 'attendSchooling') return '受講日のため'
  if (task.kind === 'takeExam') return '試験期間に入ったため'
  return null
}

interface TaskCardProps {
  item: TodayTask
  number: number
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
  const { item, number, today, textbookTitle } = props
  const { onSelect, onDone, onPostpone, onCannotAttend, onUndo } = props
  const { task, subject } = item
  const isDone = task.status === 'done'
  const isPostponed = task.postponedOn === today
  const isHandled = isDone || isPostponed
  const reason = describeReason(item)
  return (
    <li className={isHandled ? 'task handled' : 'task'}>
      <span className="task-mark" aria-hidden="true">
        {isDone ? <CheckIcon /> : isPostponed ? '–' : number}
      </span>
      <div className="task-body">
        <strong className="task-title">{task.title}</strong>
        {task.status === 'inProgress' && !isPostponed && <span className="tag">途中</span>}
        <p className="note">
          <button type="button" className="link" onClick={onSelect}>
            {subject.name ?? subject.shortName}
          </button>
          {!isHandled && task.kind === 'read' && textbookTitle && `／『${textbookTitle}』`}
        </p>
      </div>
      {isHandled ? (
        <div className="task-end">
          <span>{isDone ? '完了' : '明日以降へ'}</span>
          <button type="button" className="small" onClick={onUndo}>
            取り消す
          </button>
        </div>
      ) : (
        <>
          {reason !== null && <p className="task-reason">{reason}</p>}
          <div className="task-buttons">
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
        </>
      )}
    </li>
  )
}
