/** 翌年度の日程表のデータの読み込み（仕様書 S-07） */
import { useState, type ChangeEvent } from 'react'
import { importExamSchedule, parseExamSchedule } from '../calendar/examSchedule.ts'
import type { DateString } from '../domain/date.ts'
import { errorText } from '../domain/errorText.ts'
import type { PlannerData } from '../domain/plannerData.ts'

interface Props {
  data: PlannerData
  today: DateString
  onSave: (data: PlannerData) => Promise<void>
}

export function ExamScheduleSection({ data, today, onSave }: Props) {
  const [errors, setErrors] = useState<string[]>([])
  const [message, setMessage] = useState<string | null>(null)

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target
    const file = input.files?.[0]
    if (!file) return
    setMessage(null)
    try {
      const result = parseExamSchedule(await file.text())
      setErrors(result.ok ? [] : result.errors)
      if (result.ok) {
        await onSave(importExamSchedule(data, result.schedule, today))
        setMessage(`${result.schedule.fiscalYear}年度の日程表を読み込みました。`)
      }
    } catch (reason) {
      setErrors([errorText(reason)])
    } finally {
      // 同じファイルを直して選び直したときも、読み込めるようにする
      input.value = ''
    }
  }

  const years = data.examSchedules.map(({ fiscalYear }) => `${fiscalYear}年度`)
  return (
    <>
      <h3>翌年度の日程表</h3>
      <p>
        {years.length === 0
          ? 'まだ読み込んでいません。読み込むと、前の年からの推定の代わりに、大学が発表した日付で計画します。'
          : `読み込み済み：${years.join('、')}`}
      </p>
      <label>
        日程表のファイル（exam-schedule-年度.json）を選ぶ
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
    </>
  )
}
