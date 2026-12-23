/** いくつかの画面で使う入力欄 */
import { fiscalYearOf, isDateString, todayInJapan, type DateString } from '../domain/date.ts'
import {
  createPeriod,
  examPeriodLabels,
  firstExamPeriodAfterPromotion,
  formatPeriodId,
  type PeriodId,
} from '../domain/period.ts'
import { arrivalLabels, type Arrival } from '../domain/records.ts'
import type { ArrivalChoice } from '../gradeImport/reconcile.ts'

interface ArrivalFieldsProps {
  choice: ArrivalChoice | undefined
  onChange: (choice: ArrivalChoice) => void
}

export function ArrivalFields({ choice, onChange }: ArrivalFieldsProps) {
  const fiscalYear = fiscalYearOf(todayInJapan())
  const periodIds = [fiscalYear, fiscalYear + 1].flatMap((year) =>
    examPeriodLabels.map((label) => createPeriod('exam', year, label).id),
  )
  // 前の年度に決めた期も、消えずに選ばれたままにする
  const current = choice?.earliestExamPeriod
  if (current && !periodIds.includes(current)) periodIds.unshift(current)
  const chooseArrival = (arrival: Arrival) =>
    onChange({
      arrival,
      earliestExamPeriod:
        arrival === 'promotion' ? firstExamPeriodAfterPromotion(fiscalYear).id : null,
      availableFrom: null,
    })
  return (
    <div className="fields">
      <label>
        どうやって届いた科目か
        <select
          value={choice?.arrival ?? ''}
          onChange={(event) => chooseArrival(event.target.value as Arrival)}
        >
          {!choice && <option value="">選んでください</option>}
          <Options labels={arrivalLabels} />
        </select>
      </label>
      {choice && (
        <label>
          受けられる最初の試験期
          <select
            value={choice.earliestExamPeriod ?? ''}
            onChange={(event) =>
              onChange({ ...choice, earliestExamPeriod: (event.target.value || null) as PeriodId | null })
            }
          >
            <option value="">制限なし</option>
            {periodIds.map((id) => (
              <option key={id} value={id}>
                {formatPeriodId(id)}
              </option>
            ))}
          </select>
        </label>
      )}
      {choice && (choice.arrival === 'additional' || choice.availableFrom !== null) && (
        <DateField
          label={
            choice.arrival === 'additional'
              ? 'テキストが届く見込み日（申込の約2週間後）'
              : '学習を始められる日'
          }
          value={choice.availableFrom}
          onChange={(availableFrom) => onChange({ ...choice, availableFrom })}
        />
      )}
    </div>
  )
}

export function Options({ labels }: { labels: Record<string, string> }) {
  return Object.entries(labels).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ))
}

interface SelectFieldProps<K extends string | number> {
  label: string
  labels: Record<K, string>
  value: K | null
  emptyLabel?: string
  /** 必ずどれかを選ぶ項目（空欄を選べない） */
  isRequired?: boolean
  /** 見た目では省いて、読み上げにだけ使う */
  isLabelHidden?: boolean
  onChange: (value: K | null) => void
}

export function SelectField<K extends string | number>({
  label,
  labels,
  value,
  emptyLabel = '（空欄）',
  isRequired = false,
  isLabelHidden = false,
  onChange,
}: SelectFieldProps<K>) {
  return (
    <label>
      {!isLabelHidden && label}
      <select
        aria-label={isLabelHidden ? label : undefined}
        value={value ?? ''}
        onChange={(event) => onChange((event.target.value || null) as K | null)}
      >
        {!isRequired && <option value="">{emptyLabel}</option>}
        <Options labels={labels} />
      </select>
    </label>
  )
}

interface DateFieldProps {
  label: string
  value: DateString | null
  onChange: (value: DateString | null) => void
}

export function DateField({ label, value, onChange }: DateFieldProps) {
  return (
    <label>
      {label}
      <input
        type="date"
        value={value ?? ''}
        onChange={(event) =>
          onChange(isDateString(event.target.value) ? event.target.value : null)
        }
      />
    </label>
  )
}

interface TextFieldProps {
  label: string
  value: string
  /** 入力欄を離れるかEnterを押したときに、変わっていれば呼ぶ（1文字ごとに保存しない） */
  onSave: (value: string) => void
}

export function TextField({ label, value, onSave }: TextFieldProps) {
  return (
    <label>
      {label}
      <input
        key={value}
        defaultValue={value}
        onBlur={(event) => {
          const next = event.target.value.trim()
          if (next !== value) onSave(next)
        }}
        onKeyDown={(event) => {
          // 日本語の変換を確定するEnterでは保存しない
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur()
        }}
      />
    </label>
  )
}
