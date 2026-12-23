/** スクーリングの登録と取り消し（F-11、仕様書 S-05） */
import { daysBetween } from '../domain/date.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import {
  availableRouteLabels,
  type AvailableRoute,
  type SyllabusEntry,
} from '../domain/university.ts'
import type { Schooling, StudyTask, Subject } from '../domain/records.ts'
import { findActiveSchooling } from '../domain/schoolings.ts'
import {
  isFinishedSubject,
  planExamPeriod,
  tasksOfSubject,
  updateSubject,
} from '../domain/subjectEdit.ts'
import { createStudyTasks, findSyllabusEntry } from '../syllabus/studyTasks.ts'

export type SchoolingRoute = Exclude<AvailableRoute, 'reportAndExam'>

/** その科目にあるスクーリングの種類。シラバスのデータがなければ、分からないので全部から選べる */
export function schoolingRoutesOf(entry: SyllabusEntry | undefined): SchoolingRoute[] {
  const routes = entry?.routes ?? (Object.keys(availableRouteLabels) as AvailableRoute[])
  return routes.filter((route) => route !== 'reportAndExam')
}

/** スクーリングを登録できる科目（まだ修得していなくて、スクーリングがある科目） */
export const findSchoolingSubjects = (data: PlannerData): Subject[] =>
  data.subjects.filter(
    (subject) =>
      !isFinishedSubject(subject) &&
      schoolingRoutesOf(findSyllabusEntry(data, subject.code)).length > 0,
  )

/** 登録できない理由。問題がなければ null */
export function findSchoolingProblem(schooling: Schooling): string | null {
  if (schooling.type === 'inet') {
    const { videoCount } = schooling
    const isValid = Number.isInteger(videoCount) && videoCount >= 1 && videoCount <= 99
    return isValid ? null : '授業動画の本数は、1〜99の数字で入れてください'
  }
  const [first, second] = schooling.classDates
  if (!first) return '受講日を入れてください'
  if (second && second <= first) return '2日目が、1日目より前か同じ日になっています'
  if (second && daysBetween(first, second) > 31) return '1日目と2日目が、1か月以上離れています'
  return null
}

function createSchoolingTasks(schooling: Schooling): StudyTask[] {
  const drafts: Pick<StudyTask, 'id' | 'kind' | 'title'>[] =
    schooling.type === 'inet'
      ? [
          ...Array.from({ length: schooling.videoCount }, (_, i) => ({
            id: `${schooling.id}:video:${i + 1}`,
            kind: 'watchVideo' as const,
            title: `第${i + 1}回の授業動画を見る`,
          })),
          { id: `${schooling.id}:exam`, kind: 'takeExam', title: 'iNetスクーリングの試験を受ける' },
        ]
      : schooling.classDates.map((_, i) => ({
          id: `${schooling.id}:attend:${i + 1}`,
          kind: 'attendSchooling' as const,
          title: `スクーリングを受ける（${i + 1}日目）`,
        }))
  return drafts.map((draft) => ({
    ...draft,
    subjectCode: schooling.subjectCode,
    order: 0,
    status: 'notStarted',
    postponedOn: null,
    doneDate: null,
    related: { kind: 'schooling', id: schooling.id },
  }))
}

const isSchoolingTask = (task: StudyTask) => task.related?.kind === 'schooling'

const replaceTasks = (data: PlannerData, code: string, tasks: StudyTask[]): PlannerData => ({
  ...data,
  tasks: [
    ...data.tasks.filter((task) => task.subjectCode !== code),
    ...tasks.map((task, index) => ({ ...task, order: index + 1 })),
  ],
})

/**
 * スクーリングで取るときに残す作業。テキストを読む作業は作らない（2026-12-23の決定）。
 * 終わった作業と自分で足した作業は記録として残し、4単位科目は申込に必要な基本リポートも残す。
 */
function tasksToKeep(data: PlannerData, subject: Subject): StudyTask[] {
  const basicId = `${subject.code}:basic`
  return tasksOfSubject(data, subject.code).filter(
    (task) =>
      !isSchoolingTask(task) &&
      (task.status === 'done' ||
        task.kind === 'custom' ||
        (subject.credits === 4 && task.kind === 'writeReport' && task.related?.id === basicId)),
  )
}

/** 登録する。同じ科目にこれから受けるスクーリングがあれば、置き換える */
export function registerSchooling(data: PlannerData, schooling: Schooling): PlannerData {
  const problem = findSchoolingProblem(schooling)
  if (problem) throw new Error(problem)
  const { subjectCode: code } = schooling
  const subject = data.subjects.find((s) => s.code === code)
  if (!subject) throw new Error(`科目が見つかりません：${code}`)

  const previous = findActiveSchooling(data, code)
  const created = createSchoolingTasks(schooling)
  // 日程を直しただけなら、見終わった動画などの記録を引き継ぐ
  const tasks = created.map((task) => data.tasks.find(({ id }) => id === task.id) ?? task)
  const next = replaceTasks(
    {
      ...data,
      schoolings: [...data.schoolings.filter((s) => s.id !== previous?.id), schooling],
    },
    code,
    [...tasksToKeep(data, subject), ...tasks],
  )
  // 試験の計画から外してから、取り方を決める
  return updateSubject(planExamPeriod(next, code, null), code, {
    route: schooling.type,
    routeFixed: true,
    periodFixed: false,
  })
}

/** 登録を取り消して、取り方を「未定」に戻す。試験で取るための作業リストも元に戻す */
export function removeSchooling(data: PlannerData, code: string): PlannerData {
  const schooling = findActiveSchooling(data, code)
  const subject = data.subjects.find((s) => s.code === code)
  if (!schooling || !subject) return data
  return updateSubject(
    restoreExamTasks(
      { ...data, schoolings: data.schoolings.filter((s) => s.id !== schooling.id) },
      subject,
    ),
    code,
    { route: 'undecided', routeFixed: false },
  )
}

/** 試験で取るための作業リストに戻す。終わった作業の記録と、自分で足した作業は残す */
export function restoreExamTasks(data: PlannerData, subject: Subject): PlannerData {
  const current = tasksOfSubject(data, subject.code).filter((task) => !isSchoolingTask(task))
  const entry = findSyllabusEntry(data, subject.code)
  if (!entry) return replaceTasks(data, subject.code, current)
  const fresh = createStudyTasks(subject, entry, data.reports, data.settings.readingParts)
  const freshIds = new Set(fresh.map(({ id }) => id))
  const extra = current.filter((task) => !freshIds.has(task.id))
  const merged = fresh.map((task) => current.find(({ id }) => id === task.id) ?? task)
  // 自分で足した作業や書き直しは、試験の前に入れる
  return replaceTasks(data, subject.code, [
    ...merged.filter((task) => task.kind !== 'takeExam'),
    ...extra,
    ...merged.filter((task) => task.kind === 'takeExam'),
  ])
}
