/** ブラウザの中の記録を、クラウドに引っ越す（フェーズ4の3番。最初の1回だけ） */
import type { PlannerData } from '../domain/plannerData.ts'

export interface RecordSummary {
  subjectCount: number
  doneTaskCount: number
}

export const summarizeRecord = (data: PlannerData): RecordSummary => ({
  subjectCount: data.subjects.length,
  doneTaskCount: data.tasks.filter((task) => task.status === 'done').length,
})

/**
 * 引っ越しを勧めるか。クラウドにまだ科目がなく、このブラウザには科目があるときだけ。
 * クラウドに科目があれば、もう使い始めているので、上書きしないようにクラウドの方を使う。
 */
export const shouldOfferMigration = (cloud: PlannerData, local: PlannerData): boolean =>
  cloud.subjects.length === 0 && local.subjects.length > 0
