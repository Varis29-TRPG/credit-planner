import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import { defaultSettings } from '../domain/settings.ts'
import type { PlannerStore } from './plannerStore.ts'

const storageKey = 'credit-planner'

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
  return data
}

function isPlannerData(value: unknown): value is PlannerData {
  if (typeof value !== 'object' || value === null) return false
  const data = value as Partial<PlannerData>
  const { subjects, reports, exams, schoolings, tasks } = data
  const { blockedDays, syllabus, calendarEvents } = data
  const lists = [subjects, reports, exams, schoolings, tasks, blockedDays, syllabus, calendarEvents]
  const hasRest = data.enrollment !== undefined && typeof data.settings === 'object'
  return data.version === 9 && hasRest && lists.every(Array.isArray)
}

/** ブラウザの中に保存する */
export function createBrowserStore(storage: Pick<Storage, 'getItem' | 'setItem'>): PlannerStore {
  return {
    async load() {
      const text = storage.getItem(storageKey)
      if (text === null) return emptyPlannerData
      let value: unknown
      try {
        value = upgrade(JSON.parse(text))
      } catch {
        value = null
      }
      // 空の記録として扱うと、次の保存で元のデータを消してしまうので、必ず止まる
      if (!isPlannerData(value)) {
        throw new Error('保存した記録が壊れているか、形が違うため読み込めませんでした。')
      }
      return value
    },
    async save(data) {
      storage.setItem(storageKey, JSON.stringify(data))
    },
  }
}
