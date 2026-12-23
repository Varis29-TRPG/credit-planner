/** 設定（仕様書 2.3 settings）。使いながら直す数値は、ここに1か所にまとめる（N-06） */
import type { DateTimeString } from './date.ts'
import type { ReportFormat } from './university.ts'

/** 組み直しで科目を並べる基準。自分で固定した科目は、これに関係なく先に置く */
export const priorityLabels = {
  nearDeadline: '期限（廃止日・テキストの対応期限）が近い科目',
  awaitingExam: '試験待ちの科目',
  rest: '残りの科目',
} as const
export type Priority = keyof typeof priorityLabels

export interface Settings {
  /** 年度ごとの目標単位。例：{ 2026: 30 } */
  targetCredits: Record<number, number>
  /** 組み直しの優先順（前にあるほど先） */
  priorityOrder: Priority[]
  /** リポート締切の何日前までに作業を終える目標にするか */
  bufferDays: number
  /** 1日に出す勉強の作業の、合計の重さの上限（単位分） */
  dailyMaxCredits: number
  /** シラバスに区切りが書いていない科目で、テキストを読む作業をいくつに分けるか */
  readingParts: number
  /** リポートの結果が出るまでの日数の目安 */
  reportReturnDays: Record<ReportFormat, number>
  /** Web試験体験版を受けたか */
  webTrialDone: boolean
  /** 最後に大学カレンダーを取り込んだ日時。まだなら null */
  lastImportedAt: DateTimeString | null
}

export const defaultSettings: Settings = {
  targetCredits: { 2026: 30 },
  priorityOrder: ['nearDeadline', 'awaitingExam', 'rest'],
  bufferDays: 7,
  dailyMaxCredits: 4,
  readingParts: 4,
  reportReturnDays: { multipleChoice: 7, essay: 21 },
  webTrialDone: false,
  lastImportedAt: null,
}

/** 1回の科目修得試験で受けられる科目の数（大学の決まり） */
export const maxExamsPerPeriod = 5

/** スクーリングの最終日（iNetは試験期間の終わり）から、結果が出るまでの日数の目安 */
export const schoolingResultDays = 30

/** iNetスクーリングを登録するときの、授業動画の本数の初期値 */
export const defaultVideoCount = 13
