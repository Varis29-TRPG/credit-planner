import type { PlannerData } from '../domain/plannerData.ts'

/**
 * 保存の窓口。画面はこの形だけを知っていて、実際の保存先は知らない。
 * フェーズ4でFirestoreに移すときは、この形に合う部品を作って入れ替える。
 */
export interface PlannerStore {
  /** まだ何も保存していなければ、空の記録を返す。壊れていて読めなければエラーにする */
  load(): Promise<PlannerData>
  save(data: PlannerData): Promise<void>
}
