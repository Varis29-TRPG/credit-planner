/**
 * 読み取った成績と、アプリの記録を照らし合わせて登録する（仕様書 S-06）。
 *
 * - 大学側に値がある項目は、大学側を正しいとする
 * - 大学側が空欄の項目は、アプリの記録を残す
 * - どちらも初期値にすぎず、最終的には自分で選べる
 */
import type { DateString } from '../domain/date.ts'
import type { PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import {
  examStatusLabels,
  gradeLabels,
  reportStatusLabels,
  type Arrival,
  type Exam,
  type Report,
  type Route,
  type Subject,
} from '../domain/records.ts'
import { subjectCategoryLabels } from '../domain/university.ts'
import { createReport, reportId, requiredReportTypes } from '../domain/reports.ts'
import { findActiveSchooling, isActiveSchooling } from '../domain/schoolings.ts'
import { findExamResult, undatedExamId, type ExamResult } from '../domain/subjectEdit.ts'
import { decideSubjectStatus } from '../domain/subjectStatus.ts'
import { normalizeText } from '../domain/text.ts'
import { recordSchoolingResult } from '../schooling/schoolingResult.ts'
import { applySyllabus } from '../syllabus/studyTasks.ts'
import type { GradeRecord } from './parseGradePage.ts'

export type Side = 'university' | 'app'

export const comparedFieldLabels = {
  shortName: '科目名（略称）',
  credits: '単位数',
  category: '区分',
  abolishDate: '廃止予定日',
  grade: '評価',
  basicReport: '基本リポート',
  advancedReport: '応用リポート',
  exam: '試験',
} as const
export type ComparedField = keyof typeof comparedFieldLabels

/** 大学側とアプリで食い違っている項目 */
export interface Difference {
  field: ComparedField
  university: string
  app: string
  /** 何も選ばなければ、こちらを使う */
  defaultSide: Side
}

export interface Comparison {
  entries: { record: GradeRecord; kind: 'new' | 'changed' | 'same'; differences: Difference[] }[]
  /** アプリにはあるのに、成績ページにない科目 */
  missingSubjects: Subject[]
}

/** 新しい科目がどうやって届いたか（仕様書 3.11） */
export interface ArrivalChoice {
  arrival: Arrival
  earliestExamPeriod: PeriodId | null
  availableFrom: DateString | null
}

/** 確認画面で自分が決めたこと */
export interface ImportDecisions {
  /** 食い違った項目で、どちらを使うか。選んでいなければ初期値を使う */
  sides: Record<string, Partial<Record<ComparedField, Side>>>
  arrivals: Record<string, ArrivalChoice>
  /** 成績ページから消えていて、アプリからも消すと決めた科目 */
  removedCodes: string[]
}

const blank = '（空欄）'
const reportText = (report: { status: string | null; date: DateString | null }) =>
  [
    report.status && reportStatusLabels[report.status as Report['status']],
    report.date,
  ]
    .filter(Boolean)
    .join(' ') || blank

function compareSubject(data: PlannerData, subject: Subject, record: GradeRecord): Difference[] {
  const differences: Difference[] = []
  const add = (field: ComparedField, university: string | null, app: string | null) => {
    if (normalizeText(university ?? '') === normalizeText(app ?? '')) return
    differences.push({
      field,
      university: university || blank,
      app: app || blank,
      defaultSide: university ? 'university' : 'app',
    })
  }
  // シラバスから登録した科目には略称がまだないだけなので、食い違いとしない
  if (subject.shortName !== '') add('shortName', record.shortName, subject.shortName)
  add('credits', record.credits?.toString() ?? null, subject.credits.toString())
  add(
    'category',
    record.category && subjectCategoryLabels[record.category],
    subjectCategoryLabels[subject.category],
  )
  add('abolishDate', record.abolishDate, subject.abolishDate)
  add('grade', record.grade && gradeLabels[record.grade], subject.grade && gradeLabels[subject.grade])

  for (const type of ['basic', 'advanced'] as const) {
    const university = type === 'basic' ? record.basicReport : record.advancedReport
    const app = data.reports.find((r) => r.id === reportId(subject.code, type))
    // 採点前で大学側にまだ載っていないだけなら、食い違いではない
    const appHasResult = app?.status === 'passed' || app?.status === 'failed'
    if (university.status === null && !appHasResult) continue
    add(
      `${type}Report`,
      university.status && reportText(university),
      app ? reportText({ status: app.status, date: app.passedDate }) : null,
    )
  }
  const exam = findExamResult(data, subject.code)
  add('exam', record.exam && examStatusLabels[record.exam], exam && examStatusLabels[exam])
  return differences
}

export function compareWithRecords(data: PlannerData, records: GradeRecord[]): Comparison {
  const codes = new Set(records.map((record) => record.code))
  return {
    entries: records.map((record) => {
      const subject = data.subjects.find((s) => s.code === record.code)
      if (!subject) return { record, kind: 'new', differences: [] }
      const differences = compareSubject(data, subject, record)
      return { record, kind: differences.length > 0 ? 'changed' : 'same', differences }
    }),
    missingSubjects: data.subjects.filter((subject) => !codes.has(subject.code)),
  }
}

/** 修得済み・認定の科目か（届き方を選ばなくてよいか） */
export function isFinished(record: GradeRecord): boolean {
  return (
    record.grade !== null ||
    [record.exam, record.liveSchooling, record.inetSchooling].includes('passed')
  )
}

/** 自分の目で確かめるか、選ぶ必要がある科目か。これ以外は折りたたんでよい */
export function needsAttention(entry: Comparison['entries'][number], isFirstTime: boolean): boolean {
  const { record, kind, differences } = entry
  // 最初の登録では届き方に初期値があるが、2回目以降に増えた科目は必ず選ぶ
  const needsArrival = kind === 'new' && !isFirstTime && !isFinished(record)
  return record.issues.length > 0 || differences.length > 0 || needsArrival
}

/** 成績ページと見比べるための合計 */
export function summarizeRecords(records: GradeRecord[]) {
  const count = (target: GradeRecord[]) => ({
    subjects: target.length,
    credits: target.reduce((sum, record) => sum + (record.credits ?? 0), 0),
  })
  return {
    all: count(records),
    finished: count(records.filter(isFinished)),
    unfinished: count(records.filter((record) => !isFinished(record))),
  }
}

/** 登録する前に直す必要があること。空なら登録できる */
export function findBlockers(comparison: Comparison, decisions: ImportDecisions): string[] {
  return comparison.entries.flatMap(({ record, kind }) => {
    const name = `${record.shortName || '（科目名なし）'}（${record.code}）`
    const blockers: string[] = []
    if (record.shortName.trim() === '') blockers.push(`${name}：科目名を入れてください`)
    if (record.credits === null) blockers.push(`${name}：単位数を選んでください`)
    if (record.category === null) blockers.push(`${name}：区分を選んでください`)
    if (kind === 'new' && !isFinished(record) && !decisions.arrivals[record.code]) {
      blockers.push(`${name}：どうやって届いた科目かを選んでください`)
    }
    return blockers
  })
}

/** 取り方。成績ページから分かるときだけ決める（面接はオンラインか通学か区別できない） */
function readRoute(record: GradeRecord): Route {
  if (record.exam === 'passed') return 'reportAndExam'
  if (record.inetSchooling === 'passed') return 'inet'
  return 'undecided'
}

function createSubject(record: GradeRecord, choice: ArrivalChoice | undefined): Subject {
  if (record.credits === null || record.category === null) {
    throw new Error(`${record.code}：単位数か区分が決まっていないため、登録できません`)
  }
  return {
    code: record.code,
    name: null,
    shortName: record.shortName,
    credits: record.credits,
    category: record.category,
    abolishDate: record.abolishDate,
    textbookEdition: null,
    textbookDeadline: null,
    arrival: choice?.arrival ?? 'other',
    earliestExamPeriod: choice?.earliestExamPeriod ?? null,
    availableFrom: choice?.availableFrom ?? null,
    status: 'notStarted',
    statusFixed: false,
    tasksEdited: false,
    route: readRoute(record),
    routeFixed: false,
    plannedPeriod: null,
    periodFixed: false,
    grade: record.grade,
    completedDate: null,
    completionMark: null,
  }
}

/** 確認した内容を、アプリの記録に反映した新しいデータを返す（元のデータは変えない） */
export function applyImport(
  data: PlannerData,
  records: GradeRecord[],
  decisions: ImportDecisions,
): PlannerData {
  const comparison = compareWithRecords(data, records)
  const blockers = findBlockers(comparison, decisions)
  if (blockers.length > 0) throw new Error(blockers.join('\n'))

  const missingCodes = new Set(comparison.missingSubjects.map((subject) => subject.code))
  const removed = new Set(decisions.removedCodes.filter((code) => missingCodes.has(code)))
  const subjects = new Map(
    data.subjects.filter((s) => !removed.has(s.code)).map((s) => [s.code, { ...s }]),
  )
  const reports = new Map(
    data.reports.filter((r) => !removed.has(r.subjectCode)).map((r) => [r.id, { ...r }]),
  )
  const exams = new Map<string, Exam>(
    data.exams.filter((e) => !removed.has(e.subjectCode)).map((e) => [e.id, { ...e }]),
  )

  for (const { record, kind, differences } of comparison.entries) {
    const { code } = record
    const uses = (field: ComparedField): boolean => {
      if (kind === 'new') return true
      const difference = differences.find((d) => d.field === field)
      if (!difference) return false
      return (decisions.sides[code]?.[field] ?? difference.defaultSide) === 'university'
    }
    const subject = subjects.get(code) ?? createSubject(record, decisions.arrivals[code])
    subjects.set(code, subject)

    if (uses('shortName') || subject.shortName === '') subject.shortName = record.shortName
    if (uses('credits') && record.credits !== null) subject.credits = record.credits
    if (uses('category') && record.category !== null) subject.category = record.category
    if (uses('abolishDate')) subject.abolishDate = record.abolishDate
    if (uses('grade')) subject.grade = record.grade

    const required = requiredReportTypes(subject.credits)
    for (const type of ['basic', 'advanced'] as const) {
      const result = type === 'basic' ? record.basicReport : record.advancedReport
      const id = reportId(code, type)
      // 修得済みの科目には、これから出すリポートを作らない
      if (!reports.has(id) && !isFinished(record) && required.includes(type)) {
        reports.set(id, createReport(code, type))
      }
      const hasRecord = reports.has(id) || result.status !== null
      if (uses(`${type}Report`) && hasRecord) {
        const report = reports.get(id) ?? createReport(code, type)
        report.status = result.status ?? 'notSubmitted'
        report.passedDate = result.status === 'passed' ? result.date : null
        reports.set(id, report)
      }
    }

    if (uses('exam')) {
      if (record.exam === null) {
        for (const exam of [...exams.values()]) {
          if (exam.subjectCode === code && exam.status in resultStatuses) exams.delete(exam.id)
        }
      } else {
        const id = undatedExamId(code)
        exams.set(id, { id, subjectCode: code, kind: 'creditExam', period: null, status: record.exam })
      }
    }

    if (subject.statusFixed) continue
    subject.status = decideSubjectStatus({
      credits: subject.credits,
      route: subject.route,
      grade: subject.grade,
      reports: [...reports.values()].filter((r) => r.subjectCode === code),
      hasPassedExam: [...exams.values()].some(
        (e) => e.subjectCode === code && e.status === 'passed',
      ),
      hasPassedSchooling: [record.liveSchooling, record.inetSchooling].includes('passed'),
      hasStartedTask: data.tasks.some((t) => t.subjectCode === code && t.status !== 'notStarted'),
      hasAppliedSchooling: data.schoolings.some(
        (schooling) =>
          schooling.subjectCode === code &&
          isActiveSchooling(schooling) &&
          schooling.status !== 'notApplied',
      ),
    })
  }
  const next = applySyllabus({
    ...data,
    subjects: [...subjects.values()],
    reports: [...reports.values()],
    exams: [...exams.values()],
    tasks: data.tasks.filter((task) => !removed.has(task.subjectCode)),
    schoolings: data.schoolings.filter((schooling) => !removed.has(schooling.subjectCode)),
  })
  return records.reduce(applySchoolingResult, next)
}

/** 成績ページに載ったスクーリングの結果を、登録してあるスクーリングに反映する */
function applySchoolingResult(data: PlannerData, record: GradeRecord): PlannerData {
  const schooling = findActiveSchooling(data, record.code)
  if (!schooling) return data
  const result = schooling.type === 'inet' ? record.inetSchooling : record.liveSchooling
  if (result === null) return data
  // 前に受けたときの不合格や欠席が載っていることがあるので、受け終わったものだけに反映する
  const isTaken = schooling.status === 'attended' || schooling.status === 'awaitingResult'
  return result === 'passed' || isTaken ? recordSchoolingResult(data, schooling.id, result) : data
}

const resultStatuses: Record<ExamResult, true> = { passed: true, failed: true, absent: true }
