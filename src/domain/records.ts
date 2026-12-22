/**
 * 自分の記録。大学のデータを取り込み直しても消えない（仕様書 2.2）。
 *
 * - 空の項目は null で表す（undefined は Firestore に保存できないため）
 * - 状態や種類は、保存用の英語の値と画面用の日本語を1つの表にまとめ、型もそこから作る。
 *   画面の言葉を変えても、保存済みのデータは壊れない
 */
import type { DateString } from './date.ts'
import type { PeriodId } from './period.ts'
import {
  availableRouteLabels,
  type CalendarEventType,
  type Credits,
  type ReportFormat,
  type SubjectCategory,
  type UniversityCalendar,
} from './university.ts'

// ---- 学年とコース ----

/** 学年とコース（仕様書 2.3 enrollment） */
export interface Enrollment {
  /** どの年度の学年か。年度が変わったら、学年を自動で進めるために使う */
  fiscalYear: number
  yearLevel: number
  /** 未定なら null */
  course: string | null
}

// ---- 科目 ----

export const arrivalLabels = {
  promotion: '進級時の配本',
  additional: '追加履修',
  other: 'その他',
} as const
export type Arrival = keyof typeof arrivalLabels

export const subjectStatusLabels = {
  notStarted: '未着手',
  studying: '学習中',
  awaitingResult: '結果待ち',
  awaitingExam: '試験待ち',
  completed: '修得済み',
  recognized: '認定',
} as const
export type SubjectStatus = keyof typeof subjectStatusLabels

export const routeLabels = { ...availableRouteLabels, undecided: '未定' } as const
export type Route = keyof typeof routeLabels

export const gradeLabels = { S: 'S', A: 'A', B: 'B', C: 'C', recognized: '認' } as const
export type Grade = keyof typeof gradeLabels

/** 修得日が分からない科目で、fiscalYear 年度に修得したか（false ならそれより前）を自分で選んだもの */
export interface CompletionMark {
  fiscalYear: number
  isInYear: boolean
}

/** 科目（仕様書 2.3 subject） */
export interface Subject {
  /** 科目コード。科目を見分ける手がかり */
  code: string
  /** 正式名。シラバスから取るので、読み込むまでは null */
  name: string | null
  /** 成績ページでの表示名（照合用）。シラバスから登録した科目は、成績ページを取り込むまで空 */
  shortName: string
  credits: Credits
  category: SubjectCategory
  /** 廃止予定日 */
  abolishDate: DateString | null
  /** 手元のテキストの版。例：12版 */
  textbookEdition: string | null
  /** テキスト移行期間の期限 */
  textbookDeadline: DateString | null
  arrival: Arrival
  /** 受けられる最初の試験期。まだ決めていなければ null */
  earliestExamPeriod: PeriodId | null
  /** 学習を始められる日 */
  availableFrom: DateString | null
  status: SubjectStatus
  /** 状態を自分で決めたか（true なら自動で変えない） */
  statusFixed: boolean
  /** 作業リストを自分で直したか（true なら、シラバスを読み込み直しても作り直さない） */
  tasksEdited: boolean
  route: Route
  /** 取り方を自分で決めたか（true なら計画で動かさない） */
  routeFixed: boolean
  /** 受ける試験期。計画が決める */
  plannedPeriod: PeriodId | null
  /** 試験期を自分で決めたか（true なら計画で動かさない） */
  periodFixed: boolean
  grade: Grade | null
  /** 修得日。成績ページには載っていないので、そこから登録した科目は null */
  completedDate: DateString | null
  completionMark: CompletionMark | null
}

/** 作業や手続きが、どのリポート・試験・スクーリングのためのものか */
export interface RelatedRecord {
  kind: 'report' | 'exam' | 'schooling'
  id: string
}

// ---- 勉強の作業 ----

export const studyTaskKindLabels = {
  read: '読む',
  writeReport: 'リポートを書く',
  watchVideo: '動画を見る',
  takeExam: '試験を受ける',
  attendSchooling: 'スクーリングを受ける',
  custom: '自分で作った作業',
} as const
export type StudyTaskKind = keyof typeof studyTaskKindLabels

export const studyTaskStatusLabels = {
  notStarted: '未着手',
  inProgress: '途中',
  done: '完了',
} as const
export type StudyTaskStatus = keyof typeof studyTaskStatusLabels

/** 勉強の作業（仕様書 2.3 studyTask） */
export interface StudyTask {
  id: string
  subjectCode: string
  kind: StudyTaskKind
  /** 例：2・3章を読む */
  title: string
  /** 科目の中での順番（「ここまで完了」に使う） */
  order: number
  status: StudyTaskStatus
  /** 「途中まで」「できなかった」を押した日。その日はもう出さず、次の日から計画に入れ直す */
  postponedOn: DateString | null
  doneDate: DateString | null
  related: RelatedRecord | null
}

// ---- 手続き ----

export const procedureKindLabels = {
  mailReport: '郵送',
  applyExam: '試験の申込',
  webTrial: '体験版',
  applySchooling: 'スクーリングの申込',
  submitSchoolingWork: 'スクーリングの課題・最終試験の提出',
  reportAbsence: 'スクーリングの欠席届',
} as const
export type ProcedureKind = keyof typeof procedureKindLabels

export const procedureStatusLabels = { pending: 'まだ', done: '済み' } as const
export type ProcedureStatus = keyof typeof procedureStatusLabels

/** 手続き（仕様書 2.3 procedure）。日付は決めず、済むまで表示し続ける */
export interface Procedure {
  id: string
  /** 体験版のように科目に関係ないものは null */
  subjectCode: string | null
  kind: ProcedureKind
  status: ProcedureStatus
  /** いつから並ぶか */
  availableFrom: DateString
  /** 締切（この日まで）。欠席届のように、決まった締切がないものは null */
  deadline: DateString | null
  doneDate: DateString | null
  related: RelatedRecord | null
}

// ---- リポート ----

export const reportTypeLabels = { basic: '基本', advanced: '応用' } as const
export type ReportType = keyof typeof reportTypeLabels

export const submitMethodLabels = { web: 'Web', mail: '郵送', unset: '未設定' } as const
export type SubmitMethod = keyof typeof submitMethodLabels

export const reportStatusLabels = {
  notSubmitted: '未提出',
  awaitingResult: '結果待ち',
  passed: '合格',
  failed: '不合格',
} as const
export type ReportStatus = keyof typeof reportStatusLabels

/** リポート（仕様書 2.3 report） */
export interface Report {
  id: string
  subjectCode: string
  type: ReportType
  /** 形式。シラバスから取るので、読み込むまでは null */
  format: ReportFormat | null
  submitMethod: SubmitMethod
  status: ReportStatus
  submittedDate: DateString | null
  /** 成績ページの「基準日」 */
  passedDate: DateString | null
}

// ---- 試験 ----

export const examKindLabels = { creditExam: '科目修得試験', inetExam: 'iNetの試験' } as const
export type ExamKind = keyof typeof examKindLabels

export const examStatusLabels = {
  planned: '予定',
  applied: '申込済み',
  passed: '合格',
  failed: '不合格',
  absent: '欠席',
} as const
export type ExamStatus = keyof typeof examStatusLabels

/** 試験（仕様書 2.3 exam）。1回受けるごとに1件 */
export interface Exam {
  id: string
  subjectCode: string
  kind: ExamKind
  /** 成績ページから読み取った結果は、期が分からないので null */
  period: PeriodId | null
  status: ExamStatus
}

// ---- スクーリング ----

export const schoolingStatusLabels = {
  notApplied: '未申込',
  applied: '申込済み',
  attended: '受講済み',
  awaitingResult: '結果待ち',
  passed: '合格',
  failed: '不合格',
  absent: '欠席',
} as const
export type SchoolingStatus = keyof typeof schoolingStatusLabels

interface SchoolingBase {
  id: string
  subjectCode: string
  status: SchoolingStatus
}

/** iNetは学期と動画の本数を持つ */
export interface InetSchooling extends SchoolingBase {
  type: 'inet'
  term: PeriodId
  videoCount: number
}

/** オンライン・通学は受講日を持つ（多くは2日間） */
export interface LiveSchooling extends SchoolingBase {
  type: 'online' | 'onCampus'
  classDates: DateString[]
}

/** スクーリング（仕様書 2.3 schooling）。種類に合わない項目は、型の時点で書けないようにする */
export type Schooling = InetSchooling | LiveSchooling

// ---- 覚えた書き方・勉強できない日 ----

/** 覚えた書き方（仕様書 2.3 learnedPattern）。自分で割り当てた分だけを入れる */
export interface LearnedPattern {
  id: string
  /** 例：○月期 リポート提出期限 */
  pattern: string
  eventType: CalendarEventType
  source: UniversityCalendar
  /** 元になった予定名 */
  learnedFrom: string
  /** 初めて読んだ予定で、確認が済んだか */
  confirmed: boolean
}

/** 勉強できない日（仕様書 2.3 blockedDay）。1日だけなら開始日と終了日が同じ */
export interface BlockedDay {
  id: string
  start: DateString
  end: DateString
  memo: string
}
