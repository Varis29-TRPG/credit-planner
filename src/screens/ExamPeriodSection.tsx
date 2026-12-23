/** 科目の詳細画面の、受ける試験期（仕様書 S-03、3.14） */
import { requiredEventLabels, requiredExamEvents } from '../calendar/deadlines.ts'
import { todayInJapan } from '../domain/date.ts'
import { listExamPeriodChoices } from '../domain/examPeriodChoice.ts'
import { formatPeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { Subject } from '../domain/records.ts'
import { maxExamsPerPeriod } from '../domain/settings.ts'
import { ExamPeriodSelect } from './ExamPeriodSelect.tsx'
import { describeTiming, formatRange } from './eventText.ts'

interface Props {
  data: PlannerData
  subject: Subject
  onChange: (data: PlannerData) => void
}

export function ExamPeriodSection({ data, subject, onChange }: Props) {
  const today = todayInJapan()
  const choices = listExamPeriodChoices(data, subject, today)
  const selected = choices.find(({ period }) => period === subject.plannedPeriod)
  return (
    <>
      <h3>受ける試験期</h3>
      <ExamPeriodSelect data={data} subject={subject} onChange={onChange} />
      {subject.periodFixed && selected?.isOver && (
        <p className="note">受けた試験として記録しています。結果が出たら「今日」の画面で聞きます。</p>
      )}
      {subject.periodFixed && selected && !selected.isOver && selected.problems.length > 0 && (
        <div className="alert">
          <p>{formatPeriodId(selected.period)}では受けられないおそれがあります。</p>
          <ul>
            {selected.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      )}
      {selected && !selected.deadlines && (
        <p className="note">この期の締切は、まだ発表されていません。</p>
      )}
      {selected?.deadlines && (
        <dl className="facts">
          {requiredExamEvents.map((type) => {
            const event = selected.deadlines?.events[type]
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
      )}
      {selected && (
        <p className="note">
          この期に受ける科目：{selected.otherCount + 1}／{maxExamsPerPeriod}科目
        </p>
      )}
    </>
  )
}
