/** どの試験期にも割り振れなかった科目（仕様書 3.3） */
import type { PlannerData } from '../domain/plannerData.ts'
import { findUnplacedSubjects } from '../plan/assignPeriods.ts'

interface Props {
  data: PlannerData
  onSelect: (code: string) => void
}

export function UnplacedSubjects({ data, onSelect }: Props) {
  const unplaced = findUnplacedSubjects(data)
  if (unplaced.length === 0) return null
  return (
    <details className="notice">
      <summary>計画に入れられない科目が{unplaced.length}科目あります</summary>
      <ul>
        {unplaced.map(({ subject, reason }) => (
          <li key={subject.code}>
            <button type="button" className="link" onClick={() => onSelect(subject.code)}>
              {subject.name ?? subject.shortName}
            </button>
            ：{reason}
          </li>
        ))}
      </ul>
    </details>
  )
}
