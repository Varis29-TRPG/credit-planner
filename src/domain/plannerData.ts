import type {
  BlockedDay,
  Enrollment,
  EventAssignment,
  Exam,
  LearnedPattern,
  Report,
  Schooling,
  StudyTask,
  Subject,
} from './records.ts'
import { defaultSettings, type Settings } from './settings.ts'
import type { CalendarChange, CalendarEvent, ExamSchedule, SyllabusEntry } from './university.ts'

/** 保存する記録のまとまり。機能を足すごとに、ここに種類を足していく */
export interface PlannerData {
  /** 保存の形の版。形を変えたら増やし、古い形からの直し方を storage に書く */
  version: 12
  subjects: Subject[]
  reports: Report[]
  exams: Exam[]
  schoolings: Schooling[]
  tasks: StudyTask[]
  blockedDays: BlockedDay[]
  /** 大学の予定名の、自分で覚えさせた書き方 */
  learnedPatterns: LearnedPattern[]
  /** 読み取れなかった予定に、自分で割り当てた種類と期 */
  eventAssignments: EventAssignment[]
  /** 大学のデータ。読み込み直すと置き換わる */
  syllabus: SyllabusEntry[]
  /** 学年とコース。まだ選んでいなければ null */
  enrollment: Enrollment | null
  /** 大学のデータ。取り込み直すと置き換わる */
  calendarEvents: CalendarEvent[]
  /** 大学が変えた日付のうち、まだ確認していないもの */
  calendarChanges: CalendarChange[]
  /** 大学のデータ。年度ごとに1つ。読み込み直すと置き換わる */
  examSchedules: ExamSchedule[]
  settings: Settings
}

export const emptyPlannerData: PlannerData = {
  version: 12,
  subjects: [],
  reports: [],
  exams: [],
  schoolings: [],
  tasks: [],
  blockedDays: [],
  learnedPatterns: [],
  eventAssignments: [],
  syllabus: [],
  enrollment: null,
  calendarEvents: [],
  calendarChanges: [],
  examSchedules: [],
  settings: defaultSettings,
}
