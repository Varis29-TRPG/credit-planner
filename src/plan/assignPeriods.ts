/** どの科目をどの試験期に受けるかを割り振る・組み直す（仕様書 3.3） */
import type { PeriodDeadlines } from '../calendar/deadlines.ts'
import { addDays, fiscalYearOf, type DateString } from '../domain/date.ts'
import { listExamPeriodChoices } from '../domain/examPeriodChoice.ts'
import type { PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { Subject } from '../domain/records.ts'
import { hasSubmittedAll } from '../domain/reports.ts'
import type { Priority } from '../domain/settings.ts'
import { isFinishedSubject, planExamPeriod, tasksOfSubject } from '../domain/subjectEdit.ts'
import { schedule } from './schedule.ts'
import { findDeadlines, planSubject, type PlanItem } from './studyPlan.ts'

type Deadlines = Map<PeriodId, PeriodDeadlines>

/** アプリが試験期を決めてよい科目か */
const isAssignable = (subject: Subject) =>
  !isFinishedSubject(subject) &&
  !subject.periodFixed &&
  (subject.route === 'reportAndExam' || subject.route === 'undecided')

/** もう結果が出た試験期か（同じ期をもう一度は受けられない） */
const hasResultIn = (data: PlannerData, code: string, period: PeriodId) =>
  data.exams.some(
    (exam) =>
      exam.subjectCode === code &&
      exam.period === period &&
      (exam.status === 'failed' || exam.status === 'absent' || exam.status === 'passed'),
  )

/** 申し込んだかもしれない試験を、勝手に別の期へ動かさないための確認 */
function isHeld(data: PlannerData, subject: Subject, deadlines: Deadlines, today: DateString) {
  const period = subject.plannedPeriod
  if (!period || hasResultIn(data, subject.code, period)) return false
  const isApplied = data.exams.some(
    (exam) =>
      exam.subjectCode === subject.code && exam.period === period && exam.status === 'applied',
  )
  const { examApplication, reportDeadline } = deadlines.get(period)?.events ?? {}
  const hasStarted = examApplication !== undefined && examApplication.start <= today
  const isReady = hasSubmittedAll(data.reports, subject, reportDeadline?.end ?? null)
  // リポートが不合格になったら、申し込んでいてもその期の試験は受けられない
  return isReady && (isApplied || hasStarted)
}

const clearPeriod = (subject: Subject): Subject => ({ ...subject, plannedPeriod: null })

const replaceSubject = (data: PlannerData, next: Subject): PlannerData => ({
  ...data,
  subjects: data.subjects.map((subject) => (subject.code === next.code ? next : subject)),
})

const countOpenTasks = (data: PlannerData, code: string) =>
  tasksOfSubject(data, code).filter((task) => task.status !== 'done').length

const findExpiry = ({ abolishDate, textbookDeadline }: Subject): DateString | null =>
  [abolishDate, textbookDeadline].filter((date) => date !== null).sort()[0] ?? null

/** 割り振る順に並べる。基準の順番は設定（priorityOrder）で変えられる */
function sortByPriority(data: PlannerData, subjects: Subject[], today: DateString): Subject[] {
  // 選べる一番後ろの試験期（来年度の2月期）より前に期限が来る科目を「期限が近い」とする
  const lastExamMonth = `${fiscalYearOf(today) + 2}-02-01`
  const isNear = (subject: Subject) => {
    const expiry = findExpiry(subject)
    return expiry !== null && expiry < lastExamMonth
  }
  const priorityOf = (subject: Subject): Priority => {
    if (isNear(subject)) return 'nearDeadline'
    return subject.status === 'awaitingExam' ? 'awaitingExam' : 'rest'
  }
  const rank = (subject: Subject) => data.settings.priorityOrder.indexOf(priorityOf(subject))
  return subjects.toSorted(
    (a, b) =>
      rank(a) - rank(b) ||
      (isNear(a) && isNear(b) ? findExpiry(a)!.localeCompare(findExpiry(b)!) : 0) ||
      countOpenTasks(data, a.code) - countOpenTasks(data, b.code),
  )
}

/** 今の割り振りで進めたとき、間に合わない科目 */
function findLateSubjects(
  items: PlanItem[],
  lenientCodes: Set<string>,
  today: DateString,
  { settings, blockedDays }: PlannerData,
): Set<string> {
  const dates = schedule(items, today, settings.dailyMaxCredits, blockedDays)
  return new Set(
    items.flatMap(({ id, subjectCode, goal, limit }) => {
      const date = dates.get(id)
      const last = lenientCodes.has(subjectCode) ? limit : goal
      return date !== undefined && date > last ? [subjectCode] : []
    }),
  )
}

/**
 * 試験期を割り振り直す。記録や締切が変わるたびに呼ぶ。
 * 優先順に、間に合う一番早い期へ入れていく（一番よい組み合わせを探すものではない）。
 */
export function assignPeriods(data: PlannerData, today: DateString): PlannerData {
  const deadlines = findDeadlines(data, today)
  const targets = data.subjects.filter(
    (subject) => isAssignable(subject) && !isHeld(data, subject, deadlines, today),
  )
  const targetCodes = new Set(targets.map(({ code }) => code))
  const { bufferDays } = data.settings

  // 動かす科目をいったん全部外してから、1科目ずつ入れていく
  let working: PlannerData = {
    ...data,
    subjects: data.subjects.map((s) => (targetCodes.has(s.code) ? clearPeriod(s) : s)),
  }
  let items = working.subjects.flatMap((subject) =>
    subject.plannedPeriod && !isFinishedSubject(subject)
      ? planSubject(working, subject, deadlines.get(subject.plannedPeriod), today).items
      : [],
  )
  /** 本当の締切までなら動かさない科目（いま計画している期にそのまま残る科目） */
  const lenient = new Set<string>()
  let late = findLateSubjects(items, lenient, today, data)

  for (const { code, plannedPeriod: current } of sortByPriority(data, targets, today)) {
    const subject = working.subjects.find((s) => s.code === code)
    // 作業リストがない科目は、間に合うかを確かめられない
    if (!subject || tasksOfSubject(working, code).length === 0) continue

    for (const { period, problems } of listExamPeriodChoices(working, subject, today)) {
      if (problems.length > 0 || hasResultIn(data, code, period)) continue
      const candidate = { ...subject, plannedPeriod: period }
      const group = deadlines.get(period)
      const plan = planSubject(working, candidate, group, today)
      if (plan.problem) continue

      const isCurrent = period === current
      const reportEnd = group?.events.reportDeadline?.end
      const isInBuffer = reportEnd !== undefined && addDays(reportEnd, -bufferDays) < today
      const isSubmitted = hasSubmittedAll(working.reports, subject, reportEnd ?? null)
      if (!isCurrent && isInBuffer && !isSubmitted) continue

      const nextItems = [...items, ...plan.items]
      const nextLenient = isCurrent ? new Set([...lenient, code]) : lenient
      const nextLate = findLateSubjects(nextItems, nextLenient, today, data)
      if ([...nextLate].some((lateCode) => !late.has(lateCode))) continue

      working = replaceSubject(working, candidate)
      items = nextItems
      late = nextLate
      if (isCurrent) lenient.add(code)
      break
    }
  }

  // 期が変わった科目だけ、試験の記録と作業もそろえる
  return targets.reduce((result, { code, plannedPeriod }) => {
    const next = working.subjects.find((subject) => subject.code === code)?.plannedPeriod ?? null
    return next === plannedPeriod ? result : planExamPeriod(result, code, next)
  }, data)
}

export interface UnplacedSubject {
  subject: Subject
  reason: string
}

/** どの試験期にも割り振れなかった科目と、その理由（N-09） */
export function findUnplacedSubjects(data: PlannerData): UnplacedSubject[] {
  return data.subjects
    .filter((subject) => isAssignable(subject) && subject.plannedPeriod === null)
    .map((subject) => {
      if (tasksOfSubject(data, subject.code).length === 0) {
        return { subject, reason: '作業リストがないため、計画できません' }
      }
      const expiry = findExpiry(subject)
      return {
        subject,
        reason:
          expiry === null
            ? '来年度までの試験期に、間に合う期が見つかりません'
            : `期限（${expiry}）までに、間に合う試験期が見つかりません`,
      }
    })
}

export interface PeriodChange {
  subject: Subject
  from: PeriodId | null
  to: PeriodId | null
}

/** アプリの組み直しで、受ける期が変わった科目 */
export function findPeriodChanges(before: PlannerData, after: PlannerData): PeriodChange[] {
  return after.subjects.flatMap((subject) => {
    const old = before.subjects.find(({ code }) => code === subject.code)
    if (!old || !isAssignable(subject) || old.plannedPeriod === subject.plannedPeriod) return []
    return [{ subject, from: old.plannedPeriod, to: subject.plannedPeriod }]
  })
}
