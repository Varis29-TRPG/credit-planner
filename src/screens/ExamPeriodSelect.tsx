/** 受ける試験期を選ぶ欄。科目の詳細と年間計画で使う（仕様書 3.14） */
import { todayInJapan } from '../domain/date.ts'
import { listExamPeriodChoices } from '../domain/examPeriodChoice.ts'
import { formatPeriodId, type PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { Subject } from '../domain/records.ts'
import { recordTakenExam, setExamPeriod } from '../domain/subjectEdit.ts'

interface Props {
  data: PlannerData
  subject: Subject
  onChange: (data: PlannerData) => void
}

export function ExamPeriodSelect({ data, subject, onChange }: Props) {
  const choices = listExamPeriodChoices(data, subject, todayInJapan())
  const current = subject.plannedPeriod
    ? `（今の計画：${formatPeriodId(subject.plannedPeriod)}）`
    : '（今は計画に入っていません）'
  const choose = (period: PeriodId | null) => {
    const isOver = choices.some((choice) => choice.period === period && choice.isOver)
    onChange(
      period && isOver
        ? recordTakenExam(data, subject.code, period)
        : setExamPeriod(data, subject.code, period),
    )
  }
  return (
    <label>
      この期で受ける{' '}
      <select
        value={subject.periodFixed ? (subject.plannedPeriod ?? '') : ''}
        onChange={(event) => choose((event.target.value || null) as PeriodId | null)}
      >
        <option value="">アプリに任せる{!subject.periodFixed && current}</option>
        {choices.map(({ period, problems, isOver }) => (
          <option key={period} value={period}>
            {formatPeriodId(period)}
            {isOver ? '：受けて結果待ち' : problems.length > 0 && '：要確認'}
          </option>
        ))}
      </select>
    </label>
  )
}
