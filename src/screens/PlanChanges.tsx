/** 組み直しで受ける期が変わった科目を知らせる（仕様書 3.3） */
import { formatPeriodId } from '../domain/period.ts'
import type { PeriodChange } from '../plan/assignPeriods.ts'

interface Props {
  changes: PeriodChange[]
  onClose: () => void
}

export function PlanChanges({ changes, onClose }: Props) {
  if (changes.length === 0) return null
  const name = (period: PeriodChange['from']) => (period ? formatPeriodId(period) : 'なし')
  return (
    <details className="card">
      <summary>計画を組み直しました（{changes.length}科目の受ける期が変わりました）</summary>
      <ul>
        {changes.map(({ subject, from, to }) => (
          <li key={subject.code}>
            {subject.name ?? subject.shortName}：{name(from)} → {name(to)}
          </li>
        ))}
      </ul>
      <button type="button" className="small" onClick={onClose}>
        確認した
      </button>
    </details>
  )
}
