/** 年間計画（仕様書 S-04）：試験期ごとの割り振りを見て、直す */
import { useState } from 'react'
import { fiscalYearOf, todayInJapan, type DateString } from '../domain/date.ts'
import { formatPeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import { examStatusLabels, schoolingStatusLabels } from '../domain/records.ts'
import { maxExamsPerPeriod } from '../domain/settings.ts'
import { findUnknownCompletions } from '../domain/subjectSummary.ts'
import {
  buildYearPlan,
  readTargetCredits,
  setTargetCredits,
  type PeriodEntry,
  type PeriodPlan,
  type YearPlan,
} from '../plan/yearPlan.ts'
import { BlockedDaySection } from './BlockedDaySection.tsx'
import { ExamPeriodSelect } from './ExamPeriodSelect.tsx'
import { formatRange } from './eventText.ts'
import { TextField } from './fields.tsx'
import { describeSchooling } from './schoolingText.ts'
import { UnplacedSubjects } from './UnplacedSubjects.tsx'

interface Props {
  data: PlannerData
  onChange: (data: PlannerData) => void
  onSelect: (code: string) => void
}

export function YearPlanScreen({ data, onChange, onSelect }: Props) {
  const today = todayInJapan()
  const thisYear = fiscalYearOf(today)
  const [fiscalYear, setFiscalYear] = useState(thisYear)
  const plan = buildYearPlan(data, fiscalYear, today)
  const renderPeriod = (period: PeriodPlan) => (
    <PeriodCard
      key={period.period}
      plan={period}
      today={today}
      data={data}
      onChange={onChange}
      onSelect={onSelect}
    />
  )
  const past = plan.periods.filter((period) => period.isOver)
  return (
    <section>
      <div className="band">
        <h2>計画</h2>
      </div>
      <div className="row" role="group" aria-label="年度の切り替え">
        {[thisYear, thisYear + 1].map((year) => (
          <button
            key={year}
            type="button"
            aria-pressed={year === fiscalYear}
            onClick={() => setFiscalYear(year)}
          >
            {year}年度{year === thisYear ? '（今年度）' : '（来年度）'}
          </button>
        ))}
      </div>
      <CreditOutlook key={fiscalYear} data={data} fiscalYear={fiscalYear} plan={plan} onChange={onChange} />
      <UnplacedSubjects data={data} onSelect={onSelect} />
      <h3>試験期ごとの計画</h3>
      {past.length > 0 && (
        <details className="group">
          <summary>終わった試験期（{past.length}期）</summary>
          {past.map(renderPeriod)}
        </details>
      )}
      {[
        ...plan.periods
          .filter((period) => !period.isOver)
          .map((period) => ({ date: period.date, node: renderPeriod(period) })),
        ...plan.schoolings.map(({ subject, schooling, date }) => ({
          date,
          node: (
            <div key={schooling.id} className="card period">
              <h3>スクーリング</h3>
              <p>
                <button type="button" className="link" onClick={() => onSelect(subject.code)}>
                  {subject.name ?? subject.shortName}
                </button>
                （{subject.credits}単位）{' '}
                <span className="tag">{schoolingStatusLabels[schooling.status]}</span>
              </p>
              <p className="note">{describeSchooling(schooling)}</p>
            </div>
          ),
        })),
      ]
        .toSorted((a, b) => a.date.localeCompare(b.date))
        .map(({ node }) => node)}
      <BlockedDaySection data={data} onChange={onChange} />
    </section>
  )
}

interface CreditOutlookProps {
  data: PlannerData
  fiscalYear: number
  plan: YearPlan
  onChange: (data: PlannerData) => void
}

function CreditOutlook({ data, fiscalYear, plan, onChange }: CreditOutlookProps) {
  const [isInvalid, setIsInvalid] = useState(false)
  const { earned, planned, target } = plan
  const expected = earned + planned
  const unknownCount = findUnknownCompletions(data.subjects, data, fiscalYear).length
  const totals = [
    ['修得した単位', earned],
    ['これから取る予定', planned],
    ['年度末の見込み', expected],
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
      <div className="fields">
        <TextField
          label={`${fiscalYear}年度の目標単位`}
          value={target?.toString() ?? ''}
          onSave={(text) => {
            const value = readTargetCredits(text)
            setIsInvalid(value === undefined)
            if (value !== undefined) onChange(setTargetCredits(data, fiscalYear, value))
          }}
        />
      </div>
      {isInvalid && <p className="alert">目標単位は、数字で入れてください。</p>}
      {target !== null && (
        <p className={expected < target ? 'notice' : undefined}>
          {expected < target
            ? `計画どおりに進んでも、目標まで${target - expected}単位足りない見込みです。`
            : '計画どおりに進めば、目標を達成できる見込みです。'}
        </p>
      )}
      {fiscalYear === fiscalYearOf(todayInJapan()) && unknownCount > 0 && (
        <p className="note">
          修得した時期が分からない{unknownCount}科目は、修得した単位に入れていません。今年度に修得した科目があれば、「科目一覧」の「今年度の単位を直す」で選べます。
        </p>
      )}
    </>
  )
}

interface PeriodCardProps {
  plan: PeriodPlan
  today: DateString
  data: PlannerData
  onChange: (data: PlannerData) => void
  onSelect: (code: string) => void
}

function PeriodCard({ plan, today, data, onChange, onSelect }: PeriodCardProps) {
  const { period, deadlines, entries, credits } = plan
  const { reportDeadline, examApplication, examPeriod } = deadlines?.events ?? {}
  const dates = [
    ['リポート締切', reportDeadline],
    ['申込', examApplication],
    ['試験', examPeriod],
  ] as const
  return (
    <div className="card period">
      <h3>{formatPeriodId(period)}</h3>
      <p className="note">
        {deadlines
          ? dates.flatMap(([label, event]) =>
              event ? (
                <span key={label} className={event.end < today ? 'date over' : 'date'}>
                  {label} {formatRange(event)}
                </span>
              ) : (
                []
              ),
            )
          : '締切はまだ分かりません。'}
      </p>
      <p>
        {entries.length}／{maxExamsPerPeriod}科目・{credits}単位
      </p>
      {entries.map((entry) => (
        <EntryRow
          key={entry.subject.code}
          entry={entry}
          data={data}
          onChange={onChange}
          onSelect={onSelect}
        />
      ))}
    </div>
  )
}

interface EntryRowProps {
  entry: PeriodEntry
  data: PlannerData
  onChange: (data: PlannerData) => void
  onSelect: (code: string) => void
}

function EntryRow({ entry: { subject, result }, data, onChange, onSelect }: EntryRowProps) {
  const name = `${subject.name ?? subject.shortName}（${subject.credits}単位）`
  if (result !== null) {
    return (
      <p className="entry">
        {name} <span className="tag">{examStatusLabels[result]}</span>
      </p>
    )
  }
  return (
    <details className="entry">
      <summary>
        {name} {subject.periodFixed && <span className="tag">自分で決定</span>}
      </summary>
      <div className="fields">
        <ExamPeriodSelect data={data} subject={subject} onChange={onChange} />
      </div>
      <button type="button" className="link" onClick={() => onSelect(subject.code)}>
        科目の詳細を見る
      </button>
    </details>
  )
}
