/** 年間計画（仕様書 S-04）。今は「勉強できない日」だけ。試験期ごとの割り振りはこのあと足す */
import type { PlannerData } from '../domain/plannerData.ts'
import { BlockedDaySection } from './BlockedDaySection.tsx'

interface Props {
  data: PlannerData
  onChange: (data: PlannerData) => void
}

export function YearPlanScreen({ data, onChange }: Props) {
  return (
    <section>
      <h2>計画</h2>
      <BlockedDaySection data={data} onChange={onChange} />
    </section>
  )
}
