/** 修得日が分からない科目について、今年度に修得したかをまとめて選ぶ（仕様書 S-02） */
import { useState } from 'react'
import type { PlannerData } from '../domain/plannerData.ts'
import { findUnknownCompletions } from '../domain/subjectSummary.ts'

interface Props {
  data: PlannerData
  fiscalYear: number
  onChange: (data: PlannerData) => void
}

export function CompletionMarks({ data, fiscalYear, onChange }: Props) {
  const [changes, setChanges] = useState<Record<string, boolean>>({})
  const subjects = findUnknownCompletions(data.subjects, data.reports, fiscalYear)
  if (subjects.length === 0) return null

  const isChecked = (code: string) => changes[code] ?? false
  const save = () => {
    const codes = new Set(subjects.map((subject) => subject.code))
    onChange({
      ...data,
      subjects: data.subjects.map((subject) =>
        codes.has(subject.code)
          ? { ...subject, completionMark: { fiscalYear, isInYear: isChecked(subject.code) } }
          : subject,
      ),
    })
  }
  return (
    <details className="note">
      <summary>今年度の単位を直す（修得した時期が分からない{subjects.length}科目は数えていません）</summary>
      <p>
        {fiscalYear}年度（{fiscalYear}年4月から）に修得した科目があれば、チェックを入れて保存してください。
      </p>
      {subjects.map((subject) => (
        <label key={subject.code} className="check">
          <input
            type="checkbox"
            checked={isChecked(subject.code)}
            onChange={(event) => {
              const { checked } = event.target
              setChanges((all) => ({ ...all, [subject.code]: checked }))
            }}
          />
          {subject.name ?? subject.shortName}（{subject.credits}単位）
        </label>
      ))}
      <button type="button" className="primary" onClick={save}>
        保存する
      </button>
    </details>
  )
}
