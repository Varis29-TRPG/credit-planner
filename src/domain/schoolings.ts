/** スクーリングの記録を調べる（仕様書 2.3 schooling） */
import { fiscalYearOf, type DateString } from './date.ts'
import { createPeriod, type PeriodId } from './period.ts'
import type { PlannerData } from './plannerData.ts'
import type { Schooling, SchoolingStatus } from './records.ts'

const endedStatuses: SchoolingStatus[] = ['passed', 'failed', 'absent']

/** まだ結果が出ていないスクーリングか */
export const isActiveSchooling = ({ status }: Schooling) => !endedStatuses.includes(status)

/** 科目がこれから受ける（か、結果を待っている）スクーリング。1科目に1つまで */
export const findActiveSchooling = (data: PlannerData, code: string): Schooling | undefined =>
  data.schoolings.find((s) => s.subjectCode === code && isActiveSchooling(s))

/** オンライン・通学の開講月。例：2027-02-06 → 2026年度の「2月開講」 */
export const schoolingMonthOf = (firstDay: DateString): PeriodId =>
  createPeriod('schoolingMonth', fiscalYearOf(firstDay), `${Number(firstDay.slice(5, 7))}月開講`).id

/** 大学カレンダーのどの期（学期か開講月）のスクーリングか。受講日が決まっていなければ null */
export function periodOfSchooling(schooling: Schooling): PeriodId | null {
  if (schooling.type === 'inet') return schooling.term
  const firstDay = schooling.classDates[0]
  return firstDay ? schoolingMonthOf(firstDay) : null
}
