/** 記録と締切から、今日やることと、これからの予定日を決める（仕様書 3.4、3.9、3.15） */
import { groupByExamPeriod, type PeriodDeadlines } from '../calendar/deadlines.ts'
import { withTentativeEvents } from '../calendar/tentative.ts'
import { firstStudyDay, isBlocked } from '../domain/blockedDays.ts'
import { addDays, type DateString } from '../domain/date.ts'
import { formatPeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { StudyTask, Subject } from '../domain/records.ts'
import { requiredReportTypes } from '../domain/reports.ts'
import { isFinishedSubject, tasksOfSubject } from '../domain/subjectEdit.ts'
import { schedule, type ScheduleItem } from './schedule.ts'

export interface TodayTask {
  task: StudyTask
  subject: Subject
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
  /** 仮の締切で計画している試験期 */
  tentativePeriods: string[]
}

/** 日付が決まっていて、1日の上限に数えない作業 */
const isDateFixed = ({ kind }: StudyTask) => kind === 'takeExam' || kind === 'attendSchooling'

const later = (a: DateString, b: DateString) => (a > b ? a : b)

/** 今日完了したか、今日はやめた作業。その日の朝にはまだ残っていた */
const isHandledToday = (task: StudyTask, today: DateString) =>
  task.doneDate === today || task.postponedOn === today

export function hasSubmittedAll(data: PlannerData, subject: Subject): boolean {
  return requiredReportTypes(subject.credits).every((type) =>
    data.reports.some(
      (report) =>
        report.subjectCode === subject.code &&
        report.type === type &&
        (report.status === 'passed' || report.status === 'awaitingResult'),
    ),
  )
}

export interface PlanItem extends ScheduleItem {
  subjectCode: string
  /** 本当の締切。目標日を過ぎても、ここまでなら間に合う */
  limit: DateString
}

interface SubjectPlan {
  items: PlanItem[]
  examDate: { task: StudyTask; date: DateString } | null
  problem: string | null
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
  const fail = (reason: string): SubjectPlan => ({
    items: [],
    examDate: null,
    problem: `${name}：${reason}`,
  })
  const { reportDeadline, examPeriod } = deadlines?.events ?? {}
  if (!reportDeadline || !examPeriod) {
    return fail(`${period}の締切が分からないため、計画できません`)
  }

  const tasks = tasksOfSubject(data, subject.code)
  const studyTasks = tasks.filter((task) => !isDateFixed(task))
  // その日の朝の時点で残っていた作業。今日の途中で作業を終えても、今日の分が変わらないようにする
  const open = studyTasks.filter((task) => task.status !== 'done' || task.doneDate === today)
  const lastReport = open.findLastIndex((task) => task.kind === 'writeReport')
  const isReportOpen = studyTasks.some(
    (task) => task.kind === 'writeReport' && task.status !== 'done',
  )
  if (isReportOpen && reportDeadline.end < today) {
    return fail(
      `${period}のリポート締切を過ぎているため、計画できません。受ける試験期を選び直してください`,
    )
  }

  const bufferedGoal = addDays(reportDeadline.end, -data.settings.bufferDays)
  const reportGoal = bufferedGoal >= today ? bufferedGoal : reportDeadline.end
  const dayBeforeExam = addDays(examPeriod.start, -1)
  const items = open.map((task, index) => ({
    id: task.id,
    subjectCode: subject.code,
    goal: index <= lastReport ? reportGoal : dayBeforeExam,
    limit: index <= lastReport ? reportDeadline.end : dayBeforeExam,
    availableFrom: subject.availableFrom ?? today,
    weight: subject.credits / studyTasks.length,
  }))

  const examTask = tasks.find((task) => task.kind === 'takeExam')
  if (!examTask || !hasSubmittedAll(data, subject)) return { items, examDate: null, problem: null }
  const isExamOpen = examTask.status !== 'done' || examTask.doneDate === today
  if (!isExamOpen) return { items, examDate: null, problem: null }
  if (examPeriod.end < today) {
    return {
      items,
      examDate: null,
      problem: `${name}：${period}の試験期間が終わりました。受けたら結果を入れ、受けられなかったら受ける試験期を選び直してください`,
    }
  }
  // 今日できなかった試験は、明日からの日を探す
  const earliest = later(
    examPeriod.start,
    examTask.postponedOn === today ? addDays(today, 1) : today,
  )
  const date = firstStudyDay(data.blockedDays, earliest, examPeriod.end)
  if (date === null) {
    return {
      items,
      examDate: null,
      problem: `${name}：${period}の試験期間（${examPeriod.end}まで）に、試験を受けられる日が残っていません`,
    }
  }
  return { items, examDate: { task: examTask, date }, problem: null }
}

/** 試験期ごとの締切（仮のものを含む） */
export const findDeadlines = (data: PlannerData, today: DateString) =>
  new Map(
    groupByExamPeriod(withTentativeEvents(data.calendarEvents, today)).map((group) => [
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
    return subject ? [{ task, subject }] : []
  }
  const problems: PlanProblem[] = []
  const tentativePeriods = new Set<string>()
  const items: PlanItem[] = []
  const examDates: { task: StudyTask; date: DateString }[] = []

  for (const subject of data.subjects) {
    if (!subject.plannedPeriod || isFinishedSubject(subject)) continue
    const group = deadlines.get(subject.plannedPeriod)
    const plan = planSubject(data, subject, group, today)
    if (plan.problem) {
      problems.push({ level: 'urgent', subjectCode: subject.code, message: plan.problem })
    }
    items.push(...plan.items)
    if (plan.examDate) examDates.push(plan.examDate)
    const usesTentative =
      group?.events.reportDeadline?.tentative || group?.events.examPeriod?.tentative
    if (usesTentative && (plan.items.length > 0 || plan.examDate)) {
      tentativePeriods.add(formatPeriodId(subject.plannedPeriod))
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
  for (const { task, date } of examDates) {
    if (task.status !== 'done') plannedDates.set(task.id, date)
  }

  // 目標日より後ろになった作業があれば、科目ごとに1回だけ知らせる
  for (const subject of data.subjects) {
    if (!subject.plannedPeriod) continue
    const own = items.filter(({ subjectCode }) => subjectCode === subject.code)
    const isAfter = ({ id }: PlanItem, last: DateString) => {
      const date = plannedDates.get(id)
      return date !== undefined && date > last
    }
    const name = subject.name ?? subject.shortName
    const period = formatPeriodId(subject.plannedPeriod)
    if (own.some((item) => isAfter(item, item.limit))) {
      problems.push({
        level: 'urgent',
        subjectCode: subject.code,
        message: `${name}：今の進み方では、${period}に間に合いません`,
      })
    } else if (own.some((item) => isAfter(item, item.goal))) {
      problems.push({
        level: 'info',
        subjectCode: subject.code,
        message: `${name}：${period}の締切には間に合いますが、余裕がなくなる見込みです`,
      })
    }
  }

  const examIds = new Set(examDates.flatMap(({ task, date }) => (date === today ? [task.id] : [])))
  const isToday = (task: StudyTask) =>
    todayIds.has(task.id) || examIds.has(task.id) || isHandledToday(task, today)
  const goals = new Map(items.map(({ id, goal }) => [id, goal]))
  const todayTasks = data.subjects
    .flatMap((subject) => tasksOfSubject(data, subject.code).filter(isToday))
    // 試験を一番上に、そのあとは目標日が早い順に並べる
    .toSorted((a, b) => {
      const key = (task: StudyTask) => (examIds.has(task.id) ? '' : (goals.get(task.id) ?? '9'))
      return key(a).localeCompare(key(b))
    })
  const next = nextId === undefined ? undefined : tasks.get(nextId)
  return {
    today: todayTasks.flatMap(toTodayTask),
    next: (next && toTodayTask(next)[0]) ?? null,
    plannedDates,
    problems,
    isBlockedToday: isBlocked(data.blockedDays, today),
    tentativePeriods: [...tentativePeriods],
  }
}
