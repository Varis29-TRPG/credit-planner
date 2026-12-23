/** 科目一覧（仕様書 S-02）：全体で今どうなっているかを見る */
import { fiscalYearOf, todayInJapan } from '../domain/date.ts'
import { formatPeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import { gradeLabels, routeLabels, subjectStatusLabels, type Subject } from '../domain/records.ts'
import { findWarnings } from '../plan/warnings.ts'
import { findSyllabusEntry } from '../syllabus/studyTasks.ts'
import { CompletionMarks } from './CompletionMarks.tsx'
import { describeTarget } from './creditText.ts'
import {
  groupSubjects,
  subjectGroupLabels,
  summarizeCredits,
  totalCredits,
  type CreditSummary,
  type SubjectGroup,
} from '../domain/subjectSummary.ts'

interface Props {
  data: PlannerData
  onSelect: (code: string) => void
  onChange: (data: PlannerData) => void
}

export function SubjectListScreen({ data, onSelect, onChange }: Props) {
  if (data.subjects.length === 0) {
    return (
      <section>
        <div className="band">
          <h2>科目一覧</h2>
        </div>
        <p>まだ科目が登録されていません。「成績の取り込み」から登録してください。</p>
      </section>
    )
  }
  const today = todayInJapan()
  const fiscalYear = fiscalYearOf(today)
  const warnedCodes = new Set(findWarnings(data, today).map(({ subjectCode }) => subjectCode))
  const groups = groupSubjects(data.subjects)
  return (
    <section>
      <div className="band">
        <h2>科目一覧</h2>
      </div>
      <Summary
        summary={summarizeCredits(data.subjects, data, fiscalYear)}
        fiscalYear={fiscalYear}
        target={data.settings.targetCredits[fiscalYear]}
      />
      <CompletionMarks data={data} fiscalYear={fiscalYear} onChange={onChange} />
      {(Object.keys(subjectGroupLabels) as SubjectGroup[]).map((group) => (
        // 修得済みは、見る機会が少ないので折りたたんでおく
        <details key={group} className="group" open={group !== 'finished'}>
          <summary>
            {subjectGroupLabels[group]}（{groups[group].length}科目・{totalCredits(groups[group])}単位）
          </summary>
          {groups[group].length === 0 ? (
            <p className="note">該当する科目はありません。</p>
          ) : (
            <ul className="cards">
              {groups[group].map((subject) => (
                <SubjectCard
                  key={subject.code}
                  subject={subject}
                  hasWarning={warnedCodes.has(subject.code)}
                  onSelect={() => onSelect(subject.code)}
                  textbookTitle={findSyllabusEntry(data, subject.code)?.textbook.title}
                />
              ))}
            </ul>
          )}
        </details>
      ))}
    </section>
  )
}

interface SummaryProps {
  summary: CreditSummary
  fiscalYear: number
  /** その年度の目標単位。決めていなければ undefined */
  target: number | undefined
}

function Summary({ summary, fiscalYear, target }: SummaryProps) {
  const totals = [
    ['修得済み', summary.earned],
    ['結果待ち・試験待ち', summary.waiting],
    ['未修得', summary.remaining],
  ] as const
  return (
    <>
      <dl className="totals">
        {totals.map(([label, credits]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {credits}
              <small>単位</small>
            </dd>
          </div>
        ))}
      </dl>
      <p>{describeTarget(summary, fiscalYear, target)}</p>
    </>
  )
}

interface SubjectCardProps {
  subject: Subject
  hasWarning: boolean
  onSelect: () => void
  /** シラバスのデータがなければ undefined */
  textbookTitle: string | undefined
}

function SubjectCard({ subject, hasWarning, onSelect, textbookTitle }: SubjectCardProps) {
  const isFinished = subject.status === 'completed' || subject.status === 'recognized'
  const details = [
    subject.code,
    `${subject.credits}単位`,
    `取り方：${routeLabels[subject.route]}`,
    isFinished
      ? subject.grade && `評価：${gradeLabels[subject.grade]}`
      : `試験期：${subject.plannedPeriod ? formatPeriodId(subject.plannedPeriod) : '未定'}${subject.periodFixed ? '（自分で決定）' : ''}`,
  ]
  return (
    <li className="card">
      <div className="card-title">
        <button type="button" className="link" onClick={onSelect}>
          {subject.name ?? subject.shortName}
        </button>
        <span className={`tag status-${subject.status}`}>{subjectStatusLabels[subject.status]}</span>
        {hasWarning && <span className="tag warned">要確認</span>}
      </div>
      <p className="note">{details.filter(Boolean).join('／')}</p>
      {textbookTitle && <p className="note">教材：『{textbookTitle}』</p>}
    </li>
  )
}
