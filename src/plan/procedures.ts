/**
 * 手続き（F-23、仕様書 3.5）。勉強の作業と違って日付は決めず、済むまで出し続ける。
 *
 * 手続きは保存せず、リポート・試験・設定の状態から毎回作る。
 * 「済み」にすると元の記録が変わるので、手続きと記録が食い違うことがない。
 */
import type { PeriodDeadlines } from '../calendar/deadlines.ts'
import { daysBetween, type DateString } from '../domain/date.ts'
import { formatPeriodId, type PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import { reportTypeLabels, type Exam, type Subject } from '../domain/records.ts'
import { hasSubmittedAll } from '../domain/reports.ts'
import { examId, isFinishedSubject, updateReport } from '../domain/subjectEdit.ts'
import { findDeadlines } from './studyPlan.ts'

export type ProcedureKind = 'sendReport' | 'applyExam' | 'webTrial'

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
  return [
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

/** 手続きのIDの後ろに付けた、リポートか試験のID */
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
  return updateReport(data, targetId, { status: 'awaitingResult', submittedDate: today })
}

/** 「済み」を取り消す。その手続きの記録だけを戻し、あとから入れたほかの記録には触らない */
export function undoProcedure(data: PlannerData, { id, kind }: Procedure): PlannerData {
  const targetId = targetIdOf(id)
  if (kind === 'webTrial') return setWebTrialDone(data, false)
  if (kind === 'applyExam') return setExamStatus(data, targetId, 'planned')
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

/** まだ「済み」のままで、取り消せるか（結果を入れたあとなどは取り消せない） */
export function canUndoProcedure(data: PlannerData, { id, kind }: Procedure): boolean {
  const targetId = targetIdOf(id)
  if (kind === 'webTrial') return data.settings.webTrialDone
  if (kind === 'applyExam') {
    return data.exams.some((exam) => exam.id === targetId && exam.status === 'applied')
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
