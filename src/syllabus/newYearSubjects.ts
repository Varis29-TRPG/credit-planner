/** 新年度の科目の候補を、シラバスのデータと学年・コースから選んで登録する（仕様書 3.13） */
import { fiscalYearOf, toDateString, type DateString } from '../domain/date.ts'
import { firstExamPeriodAfterPromotion } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { Enrollment, Subject } from '../domain/records.ts'
import { createReport, requiredReportTypes } from '../domain/reports.ts'
import type { SyllabusEntry } from '../domain/university.ts'
import { applySyllabus } from './studyTasks.ts'

const lastYearLevel = 4

/** 登録の対象にする年度。10月からは、次の年度の準備をする */
export function newFiscalYear(today: DateString): number {
  const month = Number(today.slice(5, 7))
  return fiscalYearOf(today) + (month >= 10 || month <= 3 ? 1 : 0)
}

/** その年度の学年。登録したときから進んだ年度の分だけ上げる */
export function yearLevelIn(enrollment: Enrollment, fiscalYear: number): number {
  return Math.min(lastYearLevel, enrollment.yearLevel + fiscalYear - enrollment.fiscalYear)
}

export interface Candidates {
  /** 候補を選ぶのに使ったシラバスの年度。シラバスがなければ null */
  syllabusYear: number | null
  /** 新年度のシラバスがあって、登録してよいか（なければ見込みを見せるだけ） */
  canRegister: boolean
  entries: SyllabusEntry[]
}

export function findCandidates(data: PlannerData, fiscalYear: number): Candidates {
  const years = data.syllabus.map((entry) => entry.fiscalYear).filter((year) => year <= fiscalYear)
  const syllabusYear = years.length > 0 ? Math.max(...years) : null
  const { enrollment } = data
  if (syllabusYear === null || enrollment === null) {
    return { syllabusYear, canRegister: false, entries: [] }
  }
  const yearLevel = yearLevelIn(enrollment, fiscalYear)
  const registered = new Set(data.subjects.map((subject) => subject.code))
  return {
    syllabusYear,
    canRegister: syllabusYear === fiscalYear,
    entries: data.syllabus.filter(
      (entry) =>
        entry.fiscalYear === syllabusYear &&
        entry.yearLevel === yearLevel &&
        !registered.has(entry.code) &&
        (entry.courses.length === 0 ||
          (enrollment.course !== null && entry.courses.includes(enrollment.course))),
    ),
  }
}

/** シラバスのデータに出てくるコースの名前 */
export const findCourses = (data: PlannerData): string[] => [
  ...new Set(data.syllabus.flatMap((entry) => entry.courses)),
]

function createSubject(entry: SyllabusEntry, fiscalYear: number): Subject {
  if (entry.category === null) throw new Error(`${entry.name}：区分が分からないため、登録できません`)
  return {
    code: entry.code,
    name: entry.name,
    // 成績ページでの略称は、成績ページを取り込んだときに入れる
    shortName: '',
    credits: entry.credits,
    category: entry.category,
    abolishDate: null,
    textbookEdition: null,
    textbookDeadline: null,
    arrival: 'promotion',
    earliestExamPeriod: firstExamPeriodAfterPromotion(fiscalYear).id,
    availableFrom: toDateString(`${fiscalYear}-04-01`),
    status: 'notStarted',
    statusFixed: false,
    tasksEdited: false,
    route: 'undecided',
    routeFixed: false,
    plannedPeriod: null,
    periodFixed: false,
    grade: null,
    completedDate: null,
    completionMark: null,
  }
}

/** 候補の中から選んだ科目を登録し、作業リストまで作る */
export function registerCandidates(
  data: PlannerData,
  codes: string[],
  fiscalYear: number,
): PlannerData {
  const { canRegister, entries } = findCandidates(data, fiscalYear)
  if (!canRegister) throw new Error(`${fiscalYear}年度のシラバスのデータがないため、登録できません`)
  const chosen = entries.filter((entry) => codes.includes(entry.code))
  return applySyllabus({
    ...data,
    subjects: [...data.subjects, ...chosen.map((entry) => createSubject(entry, fiscalYear))],
    reports: [
      ...data.reports,
      ...chosen.flatMap((entry) =>
        requiredReportTypes(entry.credits).map((type) => createReport(entry.code, type)),
      ),
    ],
  })
}
