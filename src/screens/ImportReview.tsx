/** 読み取った科目を、登録する前に確認して直す（F-13） */
import { useState } from 'react'
import { errorText } from '../domain/errorText.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import { examStatusLabels, gradeLabels, reportStatusLabels } from '../domain/records.ts'
import { creditLabels, type Credits, subjectCategoryLabels } from '../domain/university.ts'
import type { GradeRecord, ReportResult } from '../gradeImport/parseGradePage.ts'
import {
  applyImport,
  comparedFieldLabels,
  compareWithRecords,
  findBlockers,
  isFinished,
  needsAttention,
  summarizeRecords,
  type ArrivalChoice,
  type Comparison,
  type ImportDecisions,
  type Side,
} from '../gradeImport/reconcile.ts'
import { ArrivalFields, DateField, SelectField } from './fields.tsx'

interface Props {
  data: PlannerData
  initialRecords: GradeRecord[]
  pageIssues: string[]
  onCancel: () => void
  onRegister: (data: PlannerData) => Promise<void>
}

type Entry = Comparison['entries'][number]

const kindLabels = { new: '新しく追加', changed: '変更あり', same: '変化なし' } as const
const unrestricted: ArrivalChoice = { arrival: 'other', earliestExamPeriod: null, availableFrom: null }

export function ImportReview({ data, initialRecords, pageIssues, onCancel, onRegister }: Props) {
  const isFirstTime = data.subjects.length === 0
  const [records, setRecords] = useState(initialRecords)
  const [decisions, setDecisions] = useState<ImportDecisions>(() => ({
    sides: {},
    // 最初の登録では「その他」（制限なし）から始め、2回目以降に増えた科目は必ず選ぶ
    arrivals: isFirstTime
      ? Object.fromEntries(initialRecords.map((record) => [record.code, unrestricted]))
      : {},
    removedCodes: [],
  }))
  const [issuesChecked, setIssuesChecked] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const comparison = compareWithRecords(data, records)
  // 直している途中で科目の場所が動かないように、最初に決めた分け方を使い続ける
  const [attentionCodes] = useState(
    () =>
      new Set(
        comparison.entries
          .filter((entry) => needsAttention(entry, isFirstTime))
          .map((entry) => entry.record.code),
      ),
  )
  const attentionEntries = comparison.entries.filter((e) => attentionCodes.has(e.record.code))
  const calmEntries = comparison.entries.filter((e) => !attentionCodes.has(e.record.code))
  const totals = summarizeRecords(records)
  const blockers = findBlockers(comparison, decisions)
  const hasIssues = pageIssues.length > 0 || records.some((record) => record.issues.length > 0)
  const canRegister = blockers.length === 0 && (!hasIssues || issuesChecked)
  const count = (kind: Entry['kind']) => comparison.entries.filter((e) => e.kind === kind).length

  const updateRecord = (code: string, changes: Partial<GradeRecord>) =>
    setRecords((all) => all.map((r) => (r.code === code ? { ...r, ...changes } : r)))

  const register = async () => {
    try {
      await onRegister(applyImport(data, records, decisions))
    } catch (reason) {
      setSaveError(`登録できませんでした。${errorText(reason)}`)
    }
  }

  const renderCards = (entries: Entry[]) => (
    <ul className="cards">
      {entries.map((entry) => (
        <li key={entry.record.code} className="card">
          <EntryCard
            entry={entry}
            arrival={decisions.arrivals[entry.record.code]}
            sides={decisions.sides[entry.record.code] ?? {}}
            onEdit={(changes) => updateRecord(entry.record.code, changes)}
            onArrivalChange={(choice) =>
              setDecisions((d) => ({
                ...d,
                arrivals: { ...d.arrivals, [entry.record.code]: choice },
              }))
            }
            onSideChange={(field, side) =>
              setDecisions((d) => ({
                ...d,
                sides: {
                  ...d.sides,
                  [entry.record.code]: { ...d.sides[entry.record.code], [field]: side },
                },
              }))
            }
          />
        </li>
      ))}
    </ul>
  )

  return (
    <>
      <h3>読み取った内容の確認</h3>
      <p>成績ページと見比べて、合計が合っていれば、1科目ずつ確かめなくて大丈夫です。</p>
      <dl className="totals">
        {(
          [
            ['読み取った科目', totals.all],
            ['修得済み・認定', totals.finished],
            ['まだ修得していない', totals.unfinished],
          ] as const
        ).map(([label, { subjects, credits }]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <span>
                {subjects}
                <small>科目</small>
              </span>{' '}
              <span>
                {credits}
                <small>単位</small>
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="note">
        新しく追加 {count('new')}／変更あり {count('changed')}／変化なし {count('same')}
      </p>
      {isFirstTime && (
        <p className="notice">
          最近の進級や追加履修で届いた科目があれば、「問題なく読めた科目」を開いて、「どうやって届いた科目か」を選び直してください。選ばない科目は、受けられる試験期の制限なしで登録します。
        </p>
      )}
      {pageIssues.length > 0 && (
        <div role="alert" className="alert">
          <p>読み取れなかった部分があります。この部分は登録されません。</p>
          <ul>
            {pageIssues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      )}
      {attentionEntries.length > 0 && (
        <>
          <h4>確認が必要な科目（{attentionEntries.length}科目）</h4>
          {renderCards(attentionEntries)}
        </>
      )}
      {calmEntries.length > 0 && (
        <details className="group">
          <summary>問題なく読めた科目（{calmEntries.length}科目）</summary>
          {renderCards(calmEntries)}
        </details>
      )}
      {comparison.missingSubjects.length > 0 && (
        <div className="notice">
          <p>アプリにはあるのに、成績ページにない科目です。消す科目だけ選んでください。</p>
          {comparison.missingSubjects.map((subject) => (
            <label key={subject.code} className="check">
              <input
                type="checkbox"
                checked={decisions.removedCodes.includes(subject.code)}
                onChange={(event) => {
                  const { checked } = event.target
                  setDecisions((d) => ({
                    ...d,
                    removedCodes: checked
                      ? [...d.removedCodes, subject.code]
                      : d.removedCodes.filter((code) => code !== subject.code),
                  }))
                }}
              />
              {subject.shortName}（{subject.code}）をアプリから消す
            </label>
          ))}
        </div>
      )}
      {blockers.length > 0 && (
        <div className="alert">
          <p>登録する前に、次のところを直してください。</p>
          <ul>
            {blockers.map((blocker) => (
              <li key={blocker}>{blocker}</li>
            ))}
          </ul>
        </div>
      )}
      {hasIssues && (
        <label className="check">
          <input
            type="checkbox"
            checked={issuesChecked}
            onChange={(event) => setIssuesChecked(event.target.checked)}
          />
          読み取れなかった部分を確認しました
        </label>
      )}
      {saveError !== null && (
        <p role="alert" className="alert">
          {saveError}
        </p>
      )}
      <div className="actions">
        <button type="button" className="primary" disabled={!canRegister} onClick={register}>
          登録する
        </button>
        <button type="button" onClick={onCancel}>
          やめて貼り付けに戻る
        </button>
      </div>
    </>
  )
}

interface EntryCardProps {
  entry: Entry
  arrival: ArrivalChoice | undefined
  sides: ImportDecisions['sides'][string]
  onEdit: (changes: Partial<GradeRecord>) => void
  onArrivalChange: (choice: ArrivalChoice) => void
  onSideChange: (field: Entry['differences'][number]['field'], side: Side) => void
}

function EntryCard({ entry, arrival, sides, onEdit, onArrivalChange, onSideChange }: EntryCardProps) {
  const { record, kind, differences } = entry
  return (
    <>
      <div className="card-title">
        <strong>{record.shortName || '（科目名なし）'}</strong>
        <span>{record.code}</span>
        <span>{record.credits === null ? '単位数なし' : `${record.credits}単位`}</span>
        <span className={`tag tag-${kind}`}>{kindLabels[kind]}</span>
      </div>
      <p className="note">{summarize(record)}</p>
      {record.issues.length > 0 && (
        <ul className="alert">
          {record.issues.map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      )}
      {differences.map(({ field, university, app, defaultSide }) => (
        <fieldset key={field} className="difference">
          <legend>{comparedFieldLabels[field]}が食い違っています</legend>
          {(['university', 'app'] as const).map((side) => (
            <label key={side} className="check">
              <input
                type="radio"
                name={`${record.code}-${field}`}
                checked={(sides?.[field] ?? defaultSide) === side}
                onChange={() => onSideChange(field, side)}
              />
              {side === 'university' ? `大学側：${university}` : `アプリ：${app}`}
            </label>
          ))}
        </fieldset>
      ))}
      {kind === 'new' && !isFinished(record) && (
        <ArrivalFields choice={arrival} onChange={onArrivalChange} />
      )}
      <details open={record.credits === null || record.category === null}>
        <summary>内容を直す</summary>
        <RecordFields record={record} onEdit={onEdit} />
      </details>
    </>
  )
}

function summarize(record: GradeRecord): string {
  const report = (label: string, { status, date }: ReportResult) =>
    status && `${label} ${reportStatusLabels[status]}${date ? `（${date}）` : ''}`
  const parts = [
    record.category && subjectCategoryLabels[record.category],
    record.grade && `評価 ${gradeLabels[record.grade]}`,
    report('基本リポート', record.basicReport),
    report('応用リポート', record.advancedReport),
    record.exam && `試験 ${examStatusLabels[record.exam]}`,
    record.liveSchooling && `オンライン・通学スクーリング ${examStatusLabels[record.liveSchooling]}`,
    record.inetSchooling && `iNetスクーリング ${examStatusLabels[record.inetSchooling]}`,
    record.abolishDate && `廃止予定日 ${record.abolishDate}`,
  ]
  return parts.filter(Boolean).join('／')
}

interface RecordFieldsProps {
  record: GradeRecord
  onEdit: (changes: Partial<GradeRecord>) => void
}

const resultLabels = {
  passed: examStatusLabels.passed,
  failed: examStatusLabels.failed,
  absent: examStatusLabels.absent,
}
const reportResultLabels = { passed: reportStatusLabels.passed, failed: reportStatusLabels.failed }

function RecordFields({ record, onEdit }: RecordFieldsProps) {
  return (
    <div className="fields">
      <label>
        科目名（略称）
        <input
          value={record.shortName}
          onChange={(event) => onEdit({ shortName: event.target.value })}
        />
      </label>
      <SelectField
        label="単位数"
        labels={creditLabels}
        value={record.credits}
        onChange={(value) => onEdit({ credits: value === null ? null : (Number(value) as Credits) })}
      />
      <SelectField
        label="区分"
        labels={subjectCategoryLabels}
        value={record.category}
        onChange={(category) => onEdit({ category })}
      />
      <DateField
        label="廃止予定日"
        value={record.abolishDate}
        onChange={(abolishDate) => onEdit({ abolishDate })}
      />
      <SelectField
        label="評価"
        labels={gradeLabels}
        value={record.grade}
        onChange={(grade) => onEdit({ grade })}
      />
      {(['basicReport', 'advancedReport'] as const).map((key) => (
        <div key={key} className="field-pair">
          <SelectField
            label={comparedFieldLabels[key]}
            labels={reportResultLabels}
            value={record[key].status}
            onChange={(status) => onEdit({ [key]: { ...record[key], status } })}
          />
          <DateField
            label="基準日"
            value={record[key].date}
            onChange={(date) => onEdit({ [key]: { ...record[key], date } })}
          />
        </div>
      ))}
      <SelectField
        label="試験"
        labels={resultLabels}
        value={record.exam}
        onChange={(exam) => onEdit({ exam })}
      />
      <SelectField
        label="面接（オンライン・通学）"
        labels={resultLabels}
        value={record.liveSchooling}
        onChange={(liveSchooling) => onEdit({ liveSchooling })}
      />
      <SelectField
        label="メディア（iNet）"
        labels={resultLabels}
        value={record.inetSchooling}
        onChange={(inetSchooling) => onEdit({ inetSchooling })}
      />
    </div>
  )
}
