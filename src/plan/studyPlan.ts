/** 記録と締切から、今日やることと、これからの予定日を決める（仕様書 3.4、3.9、3.15） */
import { groupByExamPeriod, type PeriodDeadlines } from '../calendar/deadlines.ts'
import { withTentativeEvents } from '../calendar/tentative.ts'
import { firstStudyDay, isBlocked } from '../domain/blockedDays.ts'
import { addDays, type DateString } from '../domain/date.ts'
import { formatPeriodId, type PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { StudyTask, Subject } from '../domain/records.ts'
import { hasSubmittedAll } from '../domain/reports.ts'
import { findActiveSchooling } from '../domain/schoolings.ts'
import { isFinishedSubject, tasksOfSubject } from '../domain/subjectEdit.ts'
import { schedule, type ScheduleItem } from './schedule.ts'
import { planSchooling } from './schoolingPlan.ts'

/** 何に間に合わせるための作業か。今日やる理由として画面に出す */
export interface Aim {
  /** 例：2月期のリポート締切 */
  label: string
  date: DateString
  tentative: boolean
}

export interface TodayTask {
  task: StudyTask
  subject: Subject
  /** 日付が決まっている作業（試験、スクーリングの受講）では null */
  aim: Aim | null
}

export interface PlanProblem {
  /** urgent：締切に間に合わない・計画できない。info：目標日を過ぎるが、締切には間に合う */
  level: 'urgent' | 'info'
  subjectCode: string
  message: string
}

export interface StudyPlan {
  /** 今日の作業。今日完了したものや、今日はやめたものも含む */
  today: TodayTask[]
  /** 今日の分が終わったあと、先にやるなら次の作業 */
  next: TodayTask | null
  /** これからの作業の予定日 */
  plannedDates: Map<string, DateString>
  /** 計画できない・間に合わない見込みなど、必ず知らせること（N-09） */
  problems: PlanProblem[]
  /** 今日は「勉強できない日」か */
  isBlockedToday: boolean
  /** 前の年から推定した締切で計画している試験期・学期 */
  estimatedPeriods: string[]
}

/** 日付が決まっていて、1日の上限に数えない作業 */
const isDateFixed = ({ kind }: StudyTask) => kind === 'takeExam' || kind === 'attendSchooling'

const later = (a: DateString, b: DateString) => (a > b ? a : b)

/** 今日完了したか、今日はやめた作業。その日の朝にはまだ残っていた */
const isHandledToday = (task: StudyTask, today: DateString) =>
  task.doneDate === today || task.postponedOn === today

export interface PlanItem extends ScheduleItem {
  subjectCode: string
  /** 本当の締切。目標日を過ぎても、ここまでなら間に合う */
  limit: DateString
  aim: Aim
}

export interface SubjectPlan {
  items: PlanItem[]
  /** 日付が決まっている作業（試験、スクーリングの受講） */
  fixedDates: { task: StudyTask; date: DateString }[]
  problem: string | null
  /** 何に向けた計画か。例：2027年2月期（2026年度） */
  label: string
  /** 前の年から推定した日程で計画しているか */
  isEstimated: boolean
}

/** 計画している試験期の締切に合わせて、1科目分の作業の目標日を決める */
export function planSubject(
  data: PlannerData,
  subject: Subject,
  deadlines: PeriodDeadlines | undefined,
  today: DateString,
): SubjectPlan {
  const name = subject.name ?? subject.shortName
  const period = subject.plannedPeriod ? formatPeriodId(subject.plannedPeriod) : ''
  const { reportDeadline, examPeriod } = deadlines?.events ?? {}
  const plan: SubjectPlan = {
    items: [],
    fixedDates: [],
    problem: null,
    label: period,
    isEstimated: [reportDeadline, examPeriod].some((event) => event?.source === 'previousYearEstimate'),
  }
  const fail = (reason: string): SubjectPlan => ({ ...plan, problem: `${name}：${reason}` })
  if (!reportDeadline || !examPeriod) {
    return fail(`${period}の締切が分からないため、計画できません`)
  }

  const tasks = tasksOfSubject(data, subject.code)
  const studyTasks = tasks.filter((task) => !isDateFixed(task))
  // その日の朝の時点で残っていた作業。今日の途中で作業を終えても、今日の分が変わらないようにする
  const open = studyTasks.filter((task) => task.status !== 'done' || task.doneDate === today)
  const lastReport = open.findLastIndex((task) => task.kind === 'writeReport')
  const isSubmitted = hasSubmittedAll(data.reports, subject, reportDeadline.end)
  if (!isSubmitted && reportDeadline.end < today) {
    return fail(
      `${period}のリポート締切を過ぎているため、計画できません。受ける試験期を選び直してください`,
    )
  }

  const examTask = tasks.find((task) => task.kind === 'takeExam')
  if (examPeriod.end < today) {
    // 試験が終わったら、残っていた作業はもう計画しない。受けたかどうか分からなければ聞く
    const isTaken = !examTask || examTask.status === 'done'
    return isTaken
      ? plan
      : fail(
          `${period}の試験期間が終わりました。受けたら結果を入れ、受けられなかったら受ける試験期を選び直してください`,
        )
  }

  const bufferedGoal = addDays(reportDeadline.end, -data.settings.bufferDays)
  const reportGoal = bufferedGoal >= today ? bufferedGoal : reportDeadline.end
  const dayBeforeExam = addDays(examPeriod.start, -1)
  const periodLabel = subject.plannedPeriod?.split(':')[2] ?? ''
  const reportAim: Aim = {
    label: `${periodLabel}のリポート締切`,
    date: reportDeadline.end,
    tentative: reportDeadline.tentative,
  }
  const examAim: Aim = {
    label: `${periodLabel}の試験`,
    date: examPeriod.start,
    tentative: examPeriod.tentative,
  }
  plan.items = open.map((task, index) => ({
    id: task.id,
    subjectCode: subject.code,
    goal: index <= lastReport ? reportGoal : dayBeforeExam,
    limit: index <= lastReport ? reportDeadline.end : dayBeforeExam,
    aim: index <= lastReport ? reportAim : examAim,
    availableFrom: subject.availableFrom ?? today,
    weight: subject.credits / studyTasks.length,
  }))

  if (!examTask || !isSubmitted) return plan
  const isExamOpen = examTask.status !== 'done' || examTask.doneDate === today
  if (!isExamOpen) return plan
  // 今日できなかった試験は、明日からの日を探す
  const earliest = later(
    examPeriod.start,
    examTask.postponedOn === today ? addDays(today, 1) : today,
  )
  const date = firstStudyDay(data.blockedDays, earliest, examPeriod.end)
  if (date === null) {
    return fail(`${period}の試験期間（${examPeriod.end}まで）に、試験を受けられる日が残っていません`)
  }
  return { ...plan, fixedDates: [{ task: examTask, date }] }
}

/** 1科目分の計画。スクーリングを登録していればその日程に、そうでなければ受ける試験期に合わせる */
export function planWork(
  data: PlannerData,
  subject: Subject,
  deadlines: Map<PeriodId, PeriodDeadlines>,
  today: DateString,
): SubjectPlan | null {
  if (isFinishedSubject(subject)) return null
  const schooling = findActiveSchooling(data, subject.code)
  if (schooling) return planSchooling(data, subject, schooling, today)
  const period = subject.plannedPeriod
  return period ? planSubject(data, subject, deadlines.get(period), today) : null
}

/** 試験期ごとの締切（仮のものを含む） */
export const findDeadlines = (data: PlannerData, today: DateString) =>
  new Map(
    groupByExamPeriod(withTentativeEvents(data, today)).map((group) => [
      group.period,
      group,
    ]),
  )

export function buildStudyPlan(data: PlannerData, today: DateString): StudyPlan {
  const deadlines = findDeadlines(data, today)
  const subjects = new Map(data.subjects.map((subject) => [subject.code, subject]))
  const tasks = new Map(data.tasks.map((task) => [task.id, task]))
  const toTodayTask = (task: StudyTask): TodayTask[] => {
    const subject = subjects.get(task.subjectCode)
    const aim = items.find(({ id }) => id === task.id)?.aim ?? null
    return subject ? [{ task, subject, aim }] : []
  }
  const problems: PlanProblem[] = []
  const estimatedPeriods = new Set<string>()
  const items: PlanItem[] = []
  const fixedDates: SubjectPlan['fixedDates'] = []
  const labels = new Map<string, string>()

  for (const subject of data.subjects) {
    const plan = planWork(data, subject, deadlines, today)
    if (!plan) continue
    if (plan.problem) {
      problems.push({ level: 'urgent', subjectCode: subject.code, message: plan.problem })
    }
    items.push(...plan.items)
    fixedDates.push(...plan.fixedDates)
    labels.set(subject.code, plan.label)
    if (plan.isEstimated && (plan.items.length > 0 || plan.fixedDates.length > 0)) {
      estimatedPeriods.add(plan.label)
    }
  }

  const { dailyMaxCredits } = data.settings
  const morning = schedule(items, today, dailyMaxCredits, data.blockedDays)
  const todayIds = new Set([...morning].flatMap(([id, date]) => (date === today ? [id] : [])))

  // 今日の残りはそのまま今日に置き、それ以外を明日から割り振り直す
  const isOpen = (id: string) => tasks.get(id)?.status !== 'done'
  const isLeftForToday = (id: string) => todayIds.has(id) && tasks.get(id)?.postponedOn !== today
  const plannedDates = schedule(
    items.filter(({ id }) => isOpen(id) && !isLeftForToday(id)),
    addDays(today, 1),
    dailyMaxCredits,
    data.blockedDays,
  )
  // 学習を始められる日がまだ先の科目は、前倒しの候補にしない
  const canStart = new Set(items.flatMap((item) => (item.availableFrom <= today ? [item.id] : [])))
  const nextId = [...plannedDates.keys()].find((id) => canStart.has(id))
  for (const { id } of items) if (isOpen(id) && isLeftForToday(id)) plannedDates.set(id, today)
  for (const { task, date } of fixedDates) {
    if (task.status !== 'done') plannedDates.set(task.id, date)
  }

  // 目標日より後ろになった作業があれば、科目ごとに1回だけ知らせる
  for (const subject of data.subjects) {
    const label = labels.get(subject.code)
    if (label === undefined) continue
    const own = items.filter(({ subjectCode }) => subjectCode === subject.code)
    const isAfter = ({ id }: PlanItem, last: DateString) => {
      const date = plannedDates.get(id)
      return date !== undefined && date > last
    }
    const name = subject.name ?? subject.shortName
    if (own.some((item) => isAfter(item, item.limit))) {
      problems.push({
        level: 'urgent',
        subjectCode: subject.code,
        message: `${name}：今の進み方では、${label}に間に合いません`,
      })
    } else if (own.some((item) => isAfter(item, item.goal))) {
      problems.push({
        level: 'info',
        subjectCode: subject.code,
        message: `${name}：${label}の締切には間に合いますが、余裕がなくなる見込みです`,
      })
    }
  }

  const fixedIds = new Set(fixedDates.flatMap(({ task, date }) => (date === today ? [task.id] : [])))
  const isToday = (task: StudyTask) =>
    todayIds.has(task.id) || fixedIds.has(task.id) || isHandledToday(task, today)
  const goals = new Map(items.map(({ id, goal }) => [id, goal]))
  const todayTasks = data.subjects
    .flatMap((subject) => tasksOfSubject(data, subject.code).filter(isToday))
    // 日付が決まっているものを一番上に、そのあとは目標日が早い順に並べる
    .toSorted((a, b) => {
      const key = (task: StudyTask) => (fixedIds.has(task.id) ? '' : (goals.get(task.id) ?? '9'))
      return key(a).localeCompare(key(b))
    })
  const next = nextId === undefined ? undefined : tasks.get(nextId)
  return {
    today: todayTasks.flatMap(toTodayTask),
    next: (next && toTodayTask(next)[0]) ?? null,
    plannedDates,
    problems,
    isBlockedToday: isBlocked(data.blockedDays, today),
    estimatedPeriods: [...estimatedPeriods],
  }
}
