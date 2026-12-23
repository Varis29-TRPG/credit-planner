/** スクーリングを受けたあとの記録（F-11、F-20、仕様書 3.6） */
import type { PlannerData } from '../domain/plannerData.ts'
import type { Schooling, SchoolingStatus } from '../domain/records.ts'
import { refreshStatus, updateSubject } from '../domain/subjectEdit.ts'
import { registerSchooling, restoreExamTasks } from './registerSchooling.ts'

export type SchoolingResult = 'passed' | 'failed' | 'absent'

function findSchooling(data: PlannerData, id: string): Schooling {
  const schooling = data.schoolings.find((s) => s.id === id)
  if (!schooling) throw new Error(`スクーリングが見つかりません：${id}`)
  return schooling
}

const replaceSchooling = (data: PlannerData, next: Schooling): PlannerData => ({
  ...data,
  schoolings: data.schoolings.map((s) => (s.id === next.id ? next : s)),
})

/** 状況を変え、科目の状態もそろえる */
export function setSchoolingStatus(
  data: PlannerData,
  id: string,
  status: SchoolingStatus,
): PlannerData {
  const target = findSchooling(data, id)
  return refreshStatus(replaceSchooling(data, { ...target, status }), target.subjectCode)
}

/** スクーリングの作業を、全部終わったことにする */
const finishTasks = (data: PlannerData, id: string): PlannerData => ({
  ...data,
  tasks: data.tasks.map((task) =>
    task.related?.id === id && task.status !== 'done'
      ? { ...task, status: 'done', postponedOn: null }
      : task,
  ),
})

/** 課題と最終試験を出した。受講も終わっているはずなので、受講の作業も完了にする */
export const submitSchoolingWork = (data: PlannerData, id: string): PlannerData =>
  setSchoolingStatus(finishTasks(data, id), id, 'awaitingResult')

/** 「出られなくなった」を押した・取り消した。押すと、欠席届の手続きが出る */
export function declareAbsence(data: PlannerData, id: string, isAbsent: boolean): PlannerData {
  const target = findSchooling(data, id)
  if (target.type === 'inet') return data
  return replaceSchooling(data, { ...target, absenceDeclared: isAbsent })
}

/**
 * 結果を入れる。合格なら修得済みになる。
 * 不合格か欠席なら、取り方を「未定」に戻して、試験で取るための作業リストを作り直す。
 */
export function recordSchoolingResult(
  data: PlannerData,
  id: string,
  result: SchoolingResult,
): PlannerData {
  const { subjectCode } = findSchooling(data, id)
  const next = setSchoolingStatus(data, id, result)
  if (result === 'passed') return finishTasks(next, id)
  const subject = next.subjects.find(({ code }) => code === subjectCode)
  if (!subject) return next
  return updateSubject(restoreExamTasks(next, subject), subjectCode, {
    route: 'undecided',
    routeFixed: false,
  })
}

/** 結果を取り消して、結果を入れる前の状況に戻す */
export function undoSchoolingResult(
  data: PlannerData,
  id: string,
  status: SchoolingStatus,
): PlannerData {
  const target = findSchooling(data, id)
  // 登録し直すと、取り方・試験の計画・作業リストがまとめて元に戻る
  const next = registerSchooling(
    { ...data, schoolings: data.schoolings.filter((s) => s.id !== id) },
    { ...target, status },
  )
  const hasTaken = status === 'attended' || status === 'awaitingResult'
  return hasTaken ? finishTasks(next, id) : next
}
