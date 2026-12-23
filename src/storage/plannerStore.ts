import type { PlannerData } from '../domain/plannerData.ts'

/**
 * 保存の窓口。画面はこの形だけを知っていて、実際の保存先は知らない。
 * ブラウザの中（browserStore）と、クラウド（cloudStore）を入れ替えられる。
 */
export interface PlannerStore {
  /** まだ何も保存していなければ、空の記録を返す。壊れていて読めなければエラーにする */
  load(): Promise<PlannerData>
  /** 保存できなければエラーにする。ほかの端末が先に変えていたら ConflictError */
  save(data: PlannerData): Promise<void>
  /** ほかの端末での変更を知らせる。返した関数を呼ぶと、知らせるのをやめる */
  subscribe?(onChange: (data: PlannerData) => void, onError: (error: Error) => void): () => void
}

/** ほかの端末で先に記録が変わっていた。上書きすると、その変更が消えてしまう */
export class ConflictError extends Error {
  constructor() {
    super(
      'ほかの端末で記録が変わっていたので、最新の記録を読み直しました。今の操作は保存されていないので、もう一度行ってください。',
    )
    this.name = 'ConflictError'
  }
}
