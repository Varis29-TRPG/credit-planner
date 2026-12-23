/** スクーリングで取る科目の作業に、目標日を付ける（仕様書 S-05、3.4、3.6、3.9） */
import { groupByInetTerm, groupBySchoolingMonth } from '../calendar/deadlines.ts'
import { withTentativeEvents } from '../calendar/tentative.ts'
import { firstStudyDay } from '../domain/blockedDays.ts'
import { addDays, type DateString } from '../domain/date.ts'
import { formatPeriodId, type PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { Schooling, StudyTask, Subject } from '../domain/records.ts'
import { periodOfSchooling } from '../domain/schoolings.ts'
import { tasksOfSubject } from '../domain/subjectEdit.ts'
import type { CalendarEvent } from '../domain/university.ts'
import type { PlanItem, SubjectPlan } from './studyPlan.ts'

const later = (a: DateString, b: DateString) => (a > b ? a : b)

/** 学期か開講月の申込期間（早い順）。まだ載っていなければ空 */
export function findSchoolingApplications(
  data: PlannerData,
  period: PeriodId | null,
  today: DateString,
): CalendarEvent[] {
  if (period === null) return []
  const events = withTentativeEvents(data.calendarEvents, today)
  const month = groupBySchoolingMonth(events).find((group) => group.period === period)
  if (month) return month.applications
  const application = groupByInetTerm(events).find((term) => term.period === period)?.events
    .inetApplication
  return application ? [application] : []
}

/**
 * 4単位科目の基本リポート。合格していないと申し込めないので、
 * 申込期間が始まる日から、結果待ちの日数を引いた日までに出す。
 */
function planBasicReport(
  data: PlannerData,
  subject: Subject,
  open: StudyTask[],
  applications: CalendarEvent[],
  today: DateString,
): { items: PlanItem[]; problem: string | null } {
  const report = data.reports.find((r) => r.id === `${subject.code}:basic`)
  if (subject.credits !== 4 || report?.status === 'passed') return { items: [], problem: null }
  if (applications.length === 0) return { items: [], problem: null }

  const returnDays = data.settings.reportReturnDays[report?.format ?? 'essay']
  const goal = addDays(applications[0].start, -returnDays)
  const limit = addDays(applications.at(-1)!.end, -returnDays)
  const writing = open.filter((task) => task.kind === 'writeReport')
  const sentLate =
    report?.status === 'awaitingResult' &&
    report.submittedDate !== null &&
    report.submittedDate > limit
  const isTooLate = sentLate || (report?.status !== 'awaitingResult' && limit < today)
  const last = applications.at(-1)!
  const items = writing.map((task) => ({
    id: task.id,
    subjectCode: subject.code,
    goal: goal >= today ? goal : later(limit, today),
    limit: later(limit, today),
    availableFrom: today,
    weight: subject.credits / Math.max(1, writing.length),
    aim: { label: 'スクーリングの申込', date: last.end, tentative: last.tentative },
  }))
  return {
    items,
    problem: isTooLate
      ? '基本リポートの合格が、スクーリングの申込期間に間に合わない見込みです'
      : null,
  }
}

export function planSchooling(
  data: PlannerData,
  subject: Subject,
  schooling: Schooling,
  today: DateString,
): SubjectPlan {
  const name = subject.name ?? subject.shortName
  const period = periodOfSchooling(schooling)
  const applications = findSchoolingApplications(data, period, today)
  const plan: SubjectPlan = {
    items: [],
    fixedDates: [],
    problem: null,
    label: period ? `${formatPeriodId(period)}のスクーリング` : 'スクーリング',
    isTentative: false,
  }
  const withProblem = (problem: string | null): SubjectPlan => ({
    ...plan,
    problem: problem && `${name}：${problem}`,
  })

  const tasks = tasksOfSubject(data, subject.code)
  // その日の朝の時点で残っていた作業
  const open = tasks.filter((task) => task.status !== 'done' || task.doneDate === today)
  const isOwn = (task: StudyTask) => task.related?.id === schooling.id

  // 申し込んでいないまま申込期間が終わったら、受けられないので計画しない
  if (schooling.status === 'notApplied') {
    const last = applications.at(-1)
    if (last && last.end < today) return withProblem(null)
    const report = planBasicReport(data, subject, open, applications, today)
    plan.items.push(...report.items)
    if (report.problem) return withProblem(report.problem)
  }

  if (schooling.type !== 'inet') {
    // 出られなくなったら、欠席届の手続きだけを出す
    if (schooling.absenceDeclared) return plan
    // 受講日は動かせない。済みにするまで、過ぎても出し続ける
    plan.fixedDates = open.filter(isOwn).flatMap((task, index, own) => {
      const all = tasks.filter(isOwn)
      const date = schooling.classDates[all.indexOf(own[index])]
      return date ? [{ task, date: later(date, today) }] : []
    })
    return plan
  }

  const term = groupByInetTerm(withTentativeEvents(data.calendarEvents, today)).find(
    (group) => group.period === schooling.term,
  )
  const { inetViewing: viewing, inetExam: exam } = term?.events ?? {}
  if (!viewing || !exam) return withProblem(`${plan.label}の日程が分からないため、計画できません`)
  plan.isTentative = viewing.tentative || exam.tentative

  const videos = tasks.filter((task) => isOwn(task) && task.kind === 'watchVideo')
  const openVideos = open.filter((task) => videos.includes(task))
  if (openVideos.length > 0 && viewing.end < today) {
    return withProblem(`${plan.label}の視聴期間が終わりました。見ていない動画があります`)
  }
  const dayBeforeExam = addDays(exam.start, -1)
  const aim =
    dayBeforeExam >= today
      ? { label: 'iNetスクーリングの試験', date: exam.start, tentative: exam.tentative }
      : { label: '視聴期間の終わり', date: viewing.end, tentative: viewing.tentative }
  plan.items.push(
    ...openVideos.map((task) => ({
      id: task.id,
      subjectCode: subject.code,
      // 試験期間が始まる前に見終わる。過ぎていたら、視聴期間の終わりまでに見る
      goal: dayBeforeExam >= today ? dayBeforeExam : viewing.end,
      limit: viewing.end,
      availableFrom: later(viewing.start, today),
      weight: subject.credits / videos.length,
      aim,
    })),
  )

  const examTask = open.find((task) => isOwn(task) && task.kind === 'takeExam')
  if (!examTask || (exam.end < today && examTask.status === 'done')) return plan
  const earliest = later(exam.start, examTask.postponedOn === today ? addDays(today, 1) : today)
  const date = firstStudyDay(data.blockedDays, earliest, exam.end)
  if (date === null) {
    return withProblem(
      exam.end < today
        ? `${plan.label}の試験期間が終わりました。受けたら、試験の作業を完了にしてください`
        : `${plan.label}の試験期間（${exam.end}まで）に、試験を受けられる日が残っていません`,
    )
  }
  plan.fixedDates = [{ task: examTask, date }]
  return plan
}
