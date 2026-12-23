/** 残っている手続き（仕様書 S-01、S-03、3.5） */
import { useState } from 'react'
import { todayInJapan } from '../domain/date.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import {
  canUndoProcedure,
  completeProcedure,
  daysLeftOf,
  findProcedures,
  undoProcedure,
  type Procedure,
} from '../plan/procedures.ts'
import { formatDate } from './eventText.ts'

interface Props {
  data: PlannerData
  onChange: (data: PlannerData) => void
  /** 科目の詳細では、その科目の手続きだけを出す */
  subjectCode?: string
  onSelect?: (code: string) => void
}

export function ProcedureList({ data, onChange, subjectCode, onSelect }: Props) {
  // 押し間違えたときに戻せるように、済みにしたばかりの手続きを覚えておく
  const [completed, setCompleted] = useState<{ title: string; targets: Procedure[] } | null>(null)
  const today = todayInJapan()
  const procedures = findProcedures(data, today).filter(
    ({ subject }) => subjectCode === undefined || subject?.code === subjectCode,
  )
  const applications = procedures.filter(({ kind }) => kind === 'applyExam')
  const complete = (targets: Procedure[], title: string) => {
    setCompleted({ title, targets })
    onChange(targets.reduce((d, target) => completeProcedure(d, target, today), data))
  }
  const undoTargets = completed?.targets.filter((target) => canUndoProcedure(data, target)) ?? []
  if (procedures.length === 0 && undoTargets.length === 0) return null
  return (
    <>
      <h3>残っている手続き</h3>
      <ul className="cards">
        {procedures.map((procedure) => (
          <li key={procedure.id} className="card">
            <div className="card-title">
              <strong>{procedure.title}</strong>
            </div>
            <p className="note">
              {procedure.subject && !subjectCode && onSelect && (
                <>
                  <button
                    type="button"
                    className="link"
                    onClick={() => procedure.subject && onSelect(procedure.subject.code)}
                  >
                    {procedure.subject.name ?? procedure.subject.shortName}
                  </button>
                  ／
                </>
              )}
              {describeDeadline(procedure, daysLeftOf(procedure, today))}
            </p>
            <button
              type="button"
              className="small"
              onClick={() => complete([procedure], procedure.title)}
            >
              済み
            </button>
          </li>
        ))}
      </ul>
      {applications.length > 1 && (
        <button
          type="button"
          onClick={() => complete(applications, `試験の申込（${applications.length}科目）`)}
        >
          試験の申込を{applications.length}科目まとめて済みにする
        </button>
      )}
      {completed !== null && undoTargets.length > 0 && (
        <p className="success">
          「{completed.title}」を済みにしました。{' '}
          <button
            type="button"
            className="small"
            onClick={() => {
              setCompleted(null)
              onChange(undoTargets.reduce(undoProcedure, data))
            }}
          >
            取り消す
          </button>
        </p>
      )}
    </>
  )
}

function describeDeadline(procedure: Procedure, daysLeft: number | null): string {
  if (procedure.deadline === null || daysLeft === null) return procedure.note ?? '締切は分かりません'
  const date = `${formatDate(procedure.deadline)}まで${procedure.tentative ? '（仮）' : ''}`
  const note = procedure.note ? `／${procedure.note}` : ''
  if (daysLeft < 0) return `${date}（過ぎています）${note}`
  return `${date}（${daysLeft === 0 ? '今日まで' : `あと${daysLeft}日`}）${note}`
}
