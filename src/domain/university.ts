/**
 * 大学から取り込むデータ。
 * 取り込み直しで置き換わるため、自分の記録（records.ts）とは分けて持つ（仕様書 2.2）。
 */
import type { DateString } from './date.ts'
import type { examPeriodLabels, PeriodId } from './period.ts'

export const creditLabels = { 1: '1単位', 2: '2単位', 4: '4単位' } as const
export type Credits = keyof typeof creditLabels

export const subjectCategoryLabels = {
  basic: '基礎教育科目',
  specialized: '専門教育科目',
} as const
export type SubjectCategory = keyof typeof subjectCategoryLabels

/** リポートの形式 */
export const reportFormatLabels = {
  multipleChoice: '解答選択式',
  essay: '記述式',
} as const
export type ReportFormat = keyof typeof reportFormatLabels

/** 科目の取り方。「未定」は自分の記録の側だけにある（records.ts の Route） */
export const availableRouteLabels = {
  reportAndExam: 'リポートと試験',
  inet: 'iNet',
  online: 'オンライン',
  onCampus: '通学',
} as const
export type AvailableRoute = keyof typeof availableRouteLabels

/** 教材 */
export interface Textbook {
  title: string
  author: string
  publisher: string
}

/** シラバスの情報（仕様書 2.3 syllabusEntry）。中身のデータは大学の資料なので公開しない */
export interface SyllabusEntry {
  fiscalYear: number
  /** 科目コード。科目（Subject）とつなぐ */
  code: string
  name: string
  credits: Credits
  textbook: Textbook
  /** テキストの区切り。例：['プロローグ・1章', '2・3章']。書いていない科目は空の配列 */
  readingSteps: string[]
  /** リポートの形式。4単位科目では基本と応用で違うことがある。応用がない科目は null */
  reportFormats: { basic: ReportFormat; advanced: ReportFormat | null }
  /** 区分。前の形のデータから引き継いだときは null */
  category: SubjectCategory | null
  /** シラバスの索引の見出しの年次。索引に載っていない科目は null */
  yearLevel: number | null
  /** 科目があるコース。全員に共通の科目は空の配列 */
  courses: string[]
  /** その科目で選べる取り方 */
  routes: AvailableRoute[]
}

/** 大学が公開しているカレンダー */
export const universityCalendarLabels = {
  examCalendar: '科目修得試験のカレンダー',
  inetCalendar: 'iNetスクーリングのカレンダー',
  schoolingCalendar: 'オンライン・通学の申込期間のカレンダー',
} as const
export type UniversityCalendar = keyof typeof universityCalendarLabels

/** 締切・日程がどこから来たか。下の2つは仮の締切に使う */
export const calendarSourceLabels = {
  ...universityCalendarLabels,
  nextYearSchedule: '翌年度の日程表のデータ',
  previousYearEstimate: '前の年からの推定',
} as const
export type CalendarSource = keyof typeof calendarSourceLabels

export const calendarEventTypeLabels = {
  reportDeadline: 'リポート締切',
  webTrialDeadline: '体験版締切',
  examApplication: '試験の申込期間',
  examPeriod: '試験期間',
  resultRelease: '結果開示日',
  inetApplication: 'iNetの申込期間',
  inetViewing: 'iNetの視聴期間',
  inetExam: 'iNetの試験期間',
  schoolingApplication: 'スクーリングの申込期間',
  ignorable: '無視していい予定',
  /** 捨てずに「読み取れなかった予定」として画面に出す（N-09） */
  unknown: '分からない予定',
} as const
export type CalendarEventType = keyof typeof calendarEventTypeLabels

/** 締切・日程（仕様書 2.3 calendarEvent）。仮の締切もここに入る */
export interface CalendarEvent {
  id: string
  source: CalendarSource
  /** 大学側の識別番号。日付が変わったかを比べるのに使う。仮の締切は null */
  sourceUid: string | null
  /** 大学カレンダーに書いてあるそのままの予定名 */
  rawTitle: string
  start: DateString
  /** 最後の日（この日を含む）。カレンダーの「最終日の翌日」は、取り込むときに直す */
  end: DateString
  eventType: CalendarEventType
  /** 分からない予定など、期が決まらないものは null */
  period: PeriodId | null
  /** 仮の締切かどうか */
  tentative: boolean
  /** 覚えた書き方で初めて読んだので、確認が必要か */
  needsConfirm: boolean
}

export type DateRange = Pick<CalendarEvent, 'start' | 'end'>

/** 日程表の1つの試験期 */
export interface ExamSchedulePeriod {
  label: (typeof examPeriodLabels)[number]
  reportDeadline: DateString
  application: DateRange
  /** 日付の順番を確かめるのに使う。画面には出さない */
  ticketIssue: DateString
  exam: DateRange
  resultRelease: DateString
}

/** 翌年度の日程表（仕様書 2.3 examSchedule）。中身のデータは大学の資料なので公開しない */
export interface ExamSchedule {
  fiscalYear: number
  periods: ExamSchedulePeriod[]
}

/** 前に取り込んだときから変わった予定（仕様書 2.3 calendarChange）。「確認した」を押すまで残す */
export interface CalendarChange {
  eventId: string
  eventType: CalendarEventType
  period: PeriodId | null
  from: DateRange
  /** カレンダーから消えたら null */
  to: DateRange | null
  /** 前の日付が、カレンダーではなく日程表のものか */
  fromSchedule: boolean
}
