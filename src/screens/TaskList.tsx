/** 科目の詳細画面の、作業リスト（仕様書 S-03） */
import { useState } from 'react'
import { todayInJapan, type DateString } from '../domain/date.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import { studyTaskStatusLabels, type StudyTask, type Subject } from '../domain/records.ts'
import {
  addTask,
  completeTasksUpTo,
  deleteTask,
  isFinishedSubject,
  renameTask,
  setTaskStatus,
  tasksOfSubject,
} from '../domain/subjectEdit.ts'
import { buildStudyPlan } from '../plan/studyPlan.ts'
import { formatDate } from './eventText.ts'
import { SelectField, TextField } from './fields.tsx'

interface Props {
  data: PlannerData
  subject: Subject
  onChange: (data: PlannerData) => void
}

export function TaskList({ data, subject, onChange }: Props) {
  const [isEditing, setIsEditing] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const tasks = tasksOfSubject(data, subject.code)
  if (isFinishedSubject(subject) && tasks.length === 0) return null

  const { plannedDates } = buildStudyPlan(data, todayInJapan())
  const doneCount = tasks.filter((task) => task.status === 'done').length
  const add = () => {
    onChange(addTask(data, subject.code, newTitle.trim(), crypto.randomUUID()))
    setNewTitle('')
  }
  return (
    <>
      <h3>
        作業リスト（{tasks.length}個のうち{doneCount}個が完了）
      </h3>
      {tasks.length === 0 && (
        <p>
          作業がありません。シラバスのデータを読み込むと自動で作られます。「作業リストを直す」から自分で足すこともできます。
        </p>
      )}
      <ol className="tasks">
        {tasks.map((task) => (
          <li key={task.id} className={task.status === 'done' ? 'done' : undefined}>
            {isEditing ? (
              <TaskEditor
                task={task}
                onRename={(title) => title && onChange(renameTask(data, task.id, title))}
                onDelete={() => onChange(deleteTask(data, task.id))}
              />
            ) : (
              <TaskRow
                task={task}
                plannedDate={plannedDates.get(task.id)}
                onStatusChange={(status) =>
                  onChange(setTaskStatus(data, task.id, status, todayInJapan()))
                }
                onCompleteUpTo={() => onChange(completeTasksUpTo(data, task.id, todayInJapan()))}
              />
            )}
          </li>
        ))}
      </ol>
      {isEditing && (
        <form
          className="row"
          onSubmit={(event) => {
            event.preventDefault()
            if (newTitle.trim() !== '') add()
          }}
        >
          <input
            aria-label="足す作業の名前"
            placeholder="例：第1章を読む"
            value={newTitle}
            onChange={(event) => setNewTitle(event.target.value)}
          />
          <button type="submit" disabled={newTitle.trim() === ''}>
            作業を足す
          </button>
          <span className="note">まだ終わっていないリポートや試験の前に入ります。</span>
        </form>
      )}
      <button type="button" className="small" onClick={() => setIsEditing(!isEditing)}>
        {isEditing ? '直し終わった' : '作業リストを直す'}
      </button>
    </>
  )
}

interface TaskRowProps {
  task: StudyTask
  /** 計画に入っていなければ undefined */
  plannedDate: DateString | undefined
  onStatusChange: (status: StudyTask['status']) => void
  onCompleteUpTo: () => void
}

function TaskRow({ task, plannedDate, onStatusChange, onCompleteUpTo }: TaskRowProps) {
  const dates = [
    plannedDate && `予定日：${formatDate(plannedDate)}`,
    task.doneDate && `完了日：${formatDate(task.doneDate)}`,
  ].filter(Boolean)
  return (
    <>
      <div>{task.title}</div>
      <div className="row">
        <SelectField
          label={`「${task.title}」の状態`}
          isLabelHidden
          isRequired
          labels={studyTaskStatusLabels}
          value={task.status}
          onChange={(status) => status && onStatusChange(status)}
        />
        {/* 試験とスクーリングは日付が決まっているので、まとめて完了にはしない */}
        {task.status !== 'done' && task.kind !== 'takeExam' && task.kind !== 'attendSchooling' && (
          <button type="button" className="small" onClick={onCompleteUpTo}>
            ここまで完了
          </button>
        )}
        <span className="note">{dates.join('／')}</span>
      </div>
    </>
  )
}

interface TaskEditorProps {
  task: StudyTask
  onRename: (title: string) => void
  onDelete: () => void
}

function TaskEditor({ task, onRename, onDelete }: TaskEditorProps) {
  const [isConfirming, setIsConfirming] = useState(false)
  return (
    <div className="row">
      <TextField label="作業の名前" value={task.title} onSave={onRename} />
      {isConfirming ? (
        <>
          <button type="button" className="small" onClick={onDelete}>
            本当に消す
          </button>
          <button type="button" className="small" onClick={() => setIsConfirming(false)}>
            やめる
          </button>
        </>
      ) : (
        <button type="button" className="small" onClick={() => setIsConfirming(true)}>
          消す
        </button>
      )}
    </div>
  )
}
