/** 記録を、保存するための文字に直す・文字から戻す。どの保存先でも同じ形を使う */
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import { defaultSettings } from '../domain/settings.ts'

/** 前の形で保存した記録を、1つずつ新しい形に直していく */
function upgrade(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value
  let data = value as Record<string, unknown>
  // 版1には、作業とシラバスがなかった
  if (data.version === 1) data = { ...data, version: 2, tasks: [], syllabus: [] }
  // 版2の科目には、自分で決めた印がなかった
  if (data.version === 2 && Array.isArray(data.subjects)) {
    const marks = { statusFixed: false, tasksEdited: false, completionMark: null }
    data = { ...data, version: 3, subjects: data.subjects.map((s: object) => ({ ...s, ...marks })) }
  }
  // 版3には学年とコースがなく、シラバスにも年次などがなかった
  if (data.version === 3 && Array.isArray(data.syllabus)) {
    const added = { category: null, yearLevel: null, courses: [] }
    const syllabus = data.syllabus.map((entry: object) => ({ ...added, ...entry }))
    data = { ...data, version: 4, syllabus, enrollment: null }
  }
  // 版4には、締切と設定がなかった
  if (data.version === 4) {
    data = { ...data, version: 5, calendarEvents: [], settings: defaultSettings }
  }
  // 版5の作業は、予定日を保存していた。今は計算で決め、代わりに「今日はやめた日」を持つ
  if (data.version === 5 && Array.isArray(data.tasks)) {
    const tasks = data.tasks.map((old: object) => {
      const task: Record<string, unknown> = { ...old, postponedOn: null }
      delete task.plannedDate
      return task
    })
    data = { ...data, version: 6, tasks }
  }
  // 版6には、勉強できない日がなかった
  if (data.version === 6) data = { ...data, version: 7, blockedDays: [] }
  // 版7には、スクーリングがなかった
  if (data.version === 7) data = { ...data, version: 8, schoolings: [] }
  // 版8のスクーリングには、「出られなくなった」の記録がなかった
  if (data.version === 8 && Array.isArray(data.schoolings)) {
    const schoolings = data.schoolings.map((s: { type?: unknown }) =>
      s.type === 'inet' ? s : { absenceDeclared: false, ...s },
    )
    data = { ...data, version: 9, schoolings }
  }
  // 版9には、覚えた書き方と予定の割り当てがなかった
  if (data.version === 9) {
    data = { ...data, version: 10, learnedPatterns: [], eventAssignments: [] }
  }
  // 版10は、日付が変わった印だけを予定に持っていた。今は、前の日付といっしょに別に持つ
  if (data.version === 10 && Array.isArray(data.calendarEvents)) {
    const calendarEvents = data.calendarEvents.map((old: object) => {
      const event: Record<string, unknown> = { ...old }
      delete event.changed
      return event
    })
    data = { ...data, version: 11, calendarEvents, calendarChanges: [] }
  }
  // 版11には、翌年度の日程表がなかった
  if (data.version === 11 && Array.isArray(data.calendarChanges)) {
    const calendarChanges = data.calendarChanges.map((change: object) => ({ ...change, fromSchedule: false }))
    data = { ...data, version: 12, calendarChanges, examSchedules: [] }
  }
  return data
}

function isPlannerData(value: unknown): value is PlannerData {
  if (typeof value !== 'object' || value === null) return false
  const data = value as Partial<PlannerData>
  const { subjects, reports, exams, schoolings, tasks } = data
  const { blockedDays, syllabus, calendarEvents } = data
  const { learnedPatterns, eventAssignments, calendarChanges, examSchedules } = data
  const lists = [
    ...[subjects, reports, exams, schoolings, tasks, blockedDays],
    ...[syllabus, calendarEvents, learnedPatterns, eventAssignments],
    ...[calendarChanges, examSchedules],
  ]
  const hasRest = data.enrollment !== undefined && typeof data.settings === 'object'
  return data.version === emptyPlannerData.version && hasRest && lists.every(Array.isArray)
}

export const writePlannerText = (data: PlannerData): string => JSON.stringify(data)

/** 前の版の形なら、今の形に直して読む。読めなければエラーにする */
export function readPlannerText(text: string): PlannerData {
  let value: unknown
  try {
    value = upgrade(JSON.parse(text))
  } catch {
    value = null
  }
  const version = (value as { version?: unknown } | null)?.version
  if (typeof version === 'number' && version > emptyPlannerData.version) {
    throw new Error(
      '記録が、このアプリより新しい版の形になっているため読み込めませんでした。記録は残っています。アプリを新しい版に更新してください。',
    )
  }
  // 空の記録として扱うと、次の保存で元のデータを消してしまうので、必ず止まる
  if (!isPlannerData(value)) {
    throw new Error('保存した記録が壊れているか、形が違うため読み込めませんでした。')
  }
  return value
}
