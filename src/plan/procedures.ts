/**
 * 手続き（F-23、仕様書 3.5）。勉強の作業と違って日付は決めず、済むまで出し続ける。
 *
 * 手続きは保存せず、リポート・試験・設定の状態から毎回作る。
 * 「済み」にすると元の記録が変わるので、手続きと記録が食い違うことがない。
 */
import type { PeriodDeadlines } from '../calendar/deadlines.ts'
import { addDays, daysBetween, type DateString } from '../domain/date.ts'
import { formatPeriodId, type PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import {
  reportTypeLabels,
  type Exam,
  type SchoolingStatus,
  type Subject,
} from '../domain/records.ts'
import { hasSubmittedAll } from '../domain/reports.ts'
import { findActiveSchooling, periodOfSchooling } from '../domain/schoolings.ts'
import { examId, isFinishedSubject, updateReport } from '../domain/subjectEdit.ts'
import {
  recordSchoolingResult,
  setSchoolingStatus,
  submitSchoolingWork,
  undoSchoolingResult,
} from '../schooling/schoolingResult.ts'
import { findSchoolingApplications } from './schoolingPlan.ts'
import { findDeadlines } from './studyPlan.ts'

export type ProcedureKind =
  | 'sendReport'
  | 'applyExam'
  | 'webTrial'
  | 'applySchooling'
  | 'submitSchooling'
  | 'reportAbsence'

export interface Procedure {
  id: string
  kind: ProcedureKind
  /** 体験版のように、科目に関係ないものは null */
  subject: Subject | null
  title: string
  /** この日まで。分からなければ null */
  deadline: DateString | null
  tentative: boolean
  /** 締切を過ぎたときに、どうすればよいか */
  overdueAdvice: string
  /** 締切の日付のほかに伝えること */
  note?: string
}

type Deadlines = Map<PeriodId, PeriodDeadlines>

/** 書き終えたのに、まだ送っていないリポート。Webで出すものは、書き終えたときに提出済みになる */
function findReportsToSend(data: PlannerData, subject: Subject, group?: PeriodDeadlines): Procedure[] {
  const deadline = group?.events.reportDeadline
  return data.reports.flatMap((report): Procedure[] => {
    if (report.subjectCode !== subject.code || report.status !== 'notSubmitted') return []
    // 書き直しがあれば、それも書き終えてから出す
    const writing = data.tasks.filter(
      (task) => task.kind === 'writeReport' && task.related?.id === report.id,
    )
    if (writing.length === 0 || writing.some((task) => task.status !== 'done')) return []
    const name = `${reportTypeLabels[report.type]}リポート`
    return [
      {
        id: `sendReport:${report.id}`,
        kind: 'sendReport',
        subject,
        title: report.submitMethod === 'mail' ? `${name}を郵送する` : `${name}を提出する`,
        deadline: deadline?.end ?? null,
        tentative: deadline?.tentative ?? false,
        overdueAdvice: 'まだ出していなければ、受ける試験期を選び直してください',
      },
    ]
  })
}

/** 申込期間が始まったのに、まだ申し込んでいない試験 */
function findExamToApply(
  data: PlannerData,
  subject: Subject,
  period: PeriodId,
  group: PeriodDeadlines | undefined,
  today: DateString,
): Procedure[] {
  const { examApplication: application, reportDeadline } = group?.events ?? {}
  if (!application || application.start > today) return []
  if (!hasSubmittedAll(data.reports, subject, reportDeadline?.end ?? null)) return []
  const exam = data.exams.find(({ id }) => id === examId(subject.code, period))
  if (exam?.status !== 'planned') return []
  return [
    {
      id: `applyExam:${exam.id}`,
      kind: 'applyExam',
      subject,
      title: `${formatPeriodId(period)}の試験に申し込む`,
      deadline: application.end,
      tentative: application.tentative,
      overdueAdvice: '申し込んでいなければ、受ける試験期を選び直してください',
    },
  ]
}

/** 体験版は一度受ければよい。受ける予定の一番早い試験期に合わせる */
function findWebTrial(
  data: PlannerData,
  periods: PeriodId[],
  deadlines: Deadlines,
  today: DateString,
): Procedure[] {
  if (data.settings.webTrialDone) return []
  const groups = periods.flatMap((period) => deadlines.get(period) ?? [])
  const next = groups
    .filter(({ events }) => events.webTrialDeadline && (events.examPeriod?.end ?? '') >= today)
    .toSorted((a, b) =>
      (a.events.webTrialDeadline?.end ?? '').localeCompare(b.events.webTrialDeadline?.end ?? ''),
    )[0]
  const deadline = next?.events.webTrialDeadline
  if (!deadline) return []
  return [
    {
      id: 'webTrial',
      kind: 'webTrial',
      subject: null,
      title: 'Web試験体験版を受ける（一度受ければ、次からは不要）',
      deadline: deadline.end,
      tentative: deadline.tentative,
      overdueAdvice: `${formatPeriodId(next.period)}の試験を受けられないおそれがあります。大学に確認してください`,
    },
  ]
}

/**
 * 登録したのに、まだ申し込んでいないスクーリング。申込期間が始まったら出す。
 * 一次の申込期間を過ぎたら、二次の終わりを締切にして出し直す。
 */
function findSchoolingToApply(data: PlannerData, subject: Subject, today: DateString): Procedure[] {
  const schooling = findActiveSchooling(data, subject.code)
  if (schooling?.status !== 'notApplied') return []
  const basic = data.reports.find((report) => report.id === `${subject.code}:basic`)
  // 4単位科目は、基本リポートに合格していないと申し込めない
  if (subject.credits === 4 && basic?.status !== 'passed') return []

  const period = periodOfSchooling(schooling)
  const applications = findSchoolingApplications(data, period, today)
  if (period === null || applications.length === 0 || applications[0].start > today) return []
  const application = applications.find(({ end }) => end >= today) ?? applications.at(-1)!
  return [
    {
      id: `applySchooling:${schooling.id}`,
      kind: 'applySchooling',
      subject,
      title: `${formatPeriodId(period)}の${schooling.type === 'inet' ? 'iNet' : ''}スクーリングに申し込む`,
      deadline: application.end,
      tentative: application.tentative,
      overdueAdvice: '申し込んでいなければ、スクーリングの日程を直すか、登録を取り消してください',
    },
  ]
}

/** オンライン・通学の、課題と最終試験の提出。1日目から出し、締切は最終日の翌日 */
function findSchoolingToFinish(data: PlannerData, subject: Subject, today: DateString): Procedure[] {
  const schooling = findActiveSchooling(data, subject.code)
  if (!schooling || schooling.type === 'inet') return []
  const base = { subject, tentative: false }
  if (schooling.absenceDeclared) {
    return [
      {
        ...base,
        id: `reportAbsence:${schooling.id}`,
        kind: 'reportAbsence',
        title: 'スクーリングの欠席届を出す',
        deadline: null,
        overdueAdvice: '',
        note: '早いほどよい（出さないと、翌月の同じ科目のスクーリングに申し込めません）',
      },
    ]
  }
  const [firstDay] = schooling.classDates
  const lastDay = schooling.classDates.at(-1)
  const isTaking = schooling.status === 'applied' || schooling.status === 'attended'
  if (!isTaking || !firstDay || !lastDay || firstDay > today) return []
  return [
    {
      ...base,
      id: `submitSchooling:${schooling.id}`,
      kind: 'submitSchooling',
      title:
        schooling.type === 'online'
          ? 'スクーリングの課題と最終試験を提出する'
          : 'スクーリングの最終試験を提出する',
      deadline: addDays(lastDay, 1),
      overdueAdvice: 'まだ出していなければ、大学に確認してください',
      note: '締切の日の23:59まで',
    },
  ]
}

/** まだ済んでいない手続きを、締切が早い順に並べる */
export function findProcedures(data: PlannerData, today: DateString): Procedure[] {
  const deadlines = findDeadlines(data, today)
  const planned = data.subjects.flatMap((subject) =>
    subject.plannedPeriod && !isFinishedSubject(subject)
      ? [{ subject, period: subject.plannedPeriod }]
      : [],
  )
  // 受ける期が決まっていない科目でも、書き終えたリポートの提出は忘れないように出す
  const unplanned = data.subjects.filter(
    (subject) => !subject.plannedPeriod && !isFinishedSubject(subject),
  )
  const unfinished = data.subjects.filter((subject) => !isFinishedSubject(subject))
  return [
    ...unfinished.flatMap((subject) => [
      ...findSchoolingToApply(data, subject, today),
      ...findSchoolingToFinish(data, subject, today),
    ]),
    ...findWebTrial(data, planned.map(({ period }) => period), deadlines, today),
    ...planned.flatMap(({ subject, period }) => {
      const group = deadlines.get(period)
      return [
        ...findReportsToSend(data, subject, group),
        ...findExamToApply(data, subject, period, group, today),
      ]
    }),
    ...unplanned.flatMap((subject) => findReportsToSend(data, subject)),
  ].toSorted((a, b) => (a.deadline ?? '9').localeCompare(b.deadline ?? '9'))
}

const setExamStatus = (data: PlannerData, id: string, status: Exam['status']): PlannerData => ({
  ...data,
  exams: data.exams.map((exam) => (exam.id === id ? { ...exam, status } : exam)),
})

/** 手続きのIDの後ろに付けた、リポート・試験・スクーリングのID */
const targetIdOf = (id: string) => id.slice(id.indexOf(':') + 1)

/** 手続きを「済み」にする。元の記録を変えるので、次からは手続きに出なくなる */
export function completeProcedure(
  data: PlannerData,
  { id, kind }: Procedure,
  today: DateString,
): PlannerData {
  const targetId = targetIdOf(id)
  if (kind === 'webTrial') return setWebTrialDone(data, true)
  if (kind === 'applyExam') return setExamStatus(data, targetId, 'applied')
  if (kind === 'applySchooling') return setSchoolingStatus(data, targetId, 'applied')
  if (kind === 'submitSchooling') return submitSchoolingWork(data, targetId)
  if (kind === 'reportAbsence') return recordSchoolingResult(data, targetId, 'absent')
  return updateReport(data, targetId, { status: 'awaitingResult', submittedDate: today })
}

/** 「済み」を取り消す。その手続きの記録だけを戻し、あとから入れたほかの記録には触らない */
export function undoProcedure(data: PlannerData, { id, kind }: Procedure): PlannerData {
  const targetId = targetIdOf(id)
  if (kind === 'webTrial') return setWebTrialDone(data, false)
  if (kind === 'applyExam') return setExamStatus(data, targetId, 'planned')
  if (kind === 'applySchooling') return setSchoolingStatus(data, targetId, 'notApplied')
  // 受講は終わっているので、受講の作業は「完了」のまま残す
  if (kind === 'submitSchooling') return setSchoolingStatus(data, targetId, 'attended')
  if (kind === 'reportAbsence') return undoSchoolingResult(data, targetId, 'applied')
  return {
    ...data,
    // リポートを書く作業は終わっているので、作業は「完了」のまま残す
    reports: data.reports.map((report) =>
      report.id === targetId
        ? { ...report, status: 'notSubmitted' as const, submittedDate: null }
        : report,
    ),
  }
}

/** スクーリングの手続きを済みにしたときの状況 */
const schoolingDoneStatus: Partial<Record<ProcedureKind, SchoolingStatus>> = {
  applySchooling: 'applied',
  submitSchooling: 'awaitingResult',
  reportAbsence: 'absent',
}

/** まだ「済み」のままで、取り消せるか（結果を入れたあとなどは取り消せない） */
export function canUndoProcedure(data: PlannerData, { id, kind }: Procedure): boolean {
  const targetId = targetIdOf(id)
  if (kind === 'webTrial') return data.settings.webTrialDone
  if (kind === 'applyExam') {
    return data.exams.some((exam) => exam.id === targetId && exam.status === 'applied')
  }
  const doneStatus = schoolingDoneStatus[kind]
  if (doneStatus) {
    return data.schoolings.some(({ id: own, status }) => own === targetId && status === doneStatus)
  }
  return data.reports.some(
    (report) => report.id === targetId && report.status === 'awaitingResult',
  )
}

/** 体験版を受けたかを直す。機器や通信環境を変えたときは、false にすると手続きに戻る */
export const setWebTrialDone = (data: PlannerData, webTrialDone: boolean): PlannerData => ({
  ...data,
  settings: { ...data.settings, webTrialDone },
})

/** 今の試験期に申し込んだか。申し込む試験がなければ null */
export function isExamApplied(data: PlannerData, subject: Subject): boolean | null {
  if (!subject.plannedPeriod) return null
  const exam = data.exams.find(({ id }) => id === examId(subject.code, subject.plannedPeriod!))
  if (exam?.status === 'applied') return true
  return exam?.status === 'planned' ? false : null
}

/** 申込の記録を直す（押し間違えたとき） */
export function setExamApplied(data: PlannerData, subject: Subject, isApplied: boolean) {
  if (isExamApplied(data, subject) === null || !subject.plannedPeriod) return data
  return setExamStatus(
    data,
    examId(subject.code, subject.plannedPeriod),
    isApplied ? 'applied' : 'planned',
  )
}

/** 締切まであと何日か。過ぎていればマイナス、締切が分からなければ null */
export const daysLeftOf = ({ deadline }: Procedure, today: DateString): number | null =>
  deadline === null ? null : daysBetween(today, deadline)
