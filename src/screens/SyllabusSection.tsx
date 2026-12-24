/** シラバスのデータの読み込み（仕様書 S-06） */
import { useState, type ChangeEvent } from 'react'
import { errorText } from '../domain/errorText.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import { parseSyllabus } from '../syllabus/parseSyllabus.ts'
import { findSyllabusProblems, importSyllabus } from '../syllabus/studyTasks.ts'

interface Props {
  data: PlannerData
  onSave: (data: PlannerData) => Promise<void>
}

export function SyllabusSection({ data, onSave }: Props) {
  const [errors, setErrors] = useState<string[]>([])
  const [message, setMessage] = useState<string | null>(null)

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target
    const file = input.files?.[0]
    if (!file) return
    setMessage(null)
    try {
      const result = parseSyllabus(await file.text())
      setErrors(result.ok ? [] : result.errors)
      if (result.ok) {
        await onSave(importSyllabus(data, result.entries))
        setMessage(`${result.entries.length}科目分のシラバスのデータを読み込みました。作業リストは、科目一覧で科目を押すと見られます。`)
      }
    } catch (reason) {
      setErrors([errorText(reason)])
    } finally {
      // 同じファイルを直して選び直したときも、読み込めるようにする
      input.value = ''
    }
  }

  const problems = data.syllabus.length > 0 ? findSyllabusProblems(data) : []
  return (
    <section>
      <h2>シラバスのデータ</h2>
      <p>
        {data.syllabus.length === 0
          ? 'まだ読み込んでいません。読み込むと、教材名が入り、作業リストが章の区切りどおりになります。'
          : `読み込み済み：${data.syllabus.length}科目分`}
      </p>
      <label>
        シラバスのファイル（syllabus-年度.json）を選ぶ
        <input type="file" accept=".json,application/json" onChange={handleFile} />
      </label>
      {errors.length > 0 && (
        <div role="alert" className="alert">
          <p>読み込めませんでした。今の記録は変えていません。</p>
          <ul>
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      )}
      {message !== null && <p className="success">{message}</p>}
      {problems.length > 0 && (
        <div className="notice">
          <p>確認が必要な科目があります。</p>
          <ul>
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
