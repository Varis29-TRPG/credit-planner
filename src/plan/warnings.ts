/** 見落としやすいことを知らせる警告（F-09、仕様書 3.7） */
import { groupByExamPeriod, isImportStale, findUnknownEvents } from '../calendar/deadlines.ts'
import { findConfirmations } from '../calendar/learning.ts'
import { withTentativeEvents } from '../calendar/tentative.ts'
import { daysBetween, fiscalYearOf, type DateString } from '../domain/date.ts'
import { listExamPeriodChoices } from '../domain/examPeriodChoice.ts'
import { formatPeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import { reportTypeLabels, type Subject } from '../domain/records.ts'
import { requiredReportTypes } from '../domain/reports.ts'
import { findActiveSchooling } from '../domain/schoolings.ts'
import { isFinishedSubject } from '../domain/subjectEdit.ts'
import { findUnplacedSubjects } from './assignPeriods.ts'
import { daysLeftOf, findProcedures } from './procedures.ts'
import { buildStudyPlan, findDeadlines } from './studyPlan.ts'
import { buildYearPlan } from './yearPlan.ts'

export interface Warning {
  /** urgent：すぐ対応が必要。info：知っておけばよい（折りたたんで出す） */
  level: 'urgent' | 'info'
  /** どの科目の警告か。科目に関係なければ null */
  subjectCode: string | null
  message: string
}

/** 手続きの締切まで、この日数を切ったら知らせる */
const nearDays = 3

const nameOf = (subject: Subject) => subject.name ?? subject.shortName

/** 4単位科目で、片方のリポートを忘れたまま締切が近づいている */
function findMissingReports(data: PlannerData, today: DateString): Warning[] {
  const deadlines = findDeadlines(data, today)
  return data.subjects.flatMap((subject): Warning[] => {
    if (subject.credits !== 4 || !subject.plannedPeriod || isFinishedSubject(subject)) return []
    const deadline = deadlines.get(subject.plannedPeriod)?.events.reportDeadline
    if (!deadline || deadline.end < today) return []
    const daysLeft = daysBetween(today, deadline.end)
    if (daysLeft >= data.settings.bufferDays) return []

    const missing = requiredReportTypes(subject.credits).filter((type) => {
      const report = data.reports.find((r) => r.subjectCode === subject.code && r.type === type)
      return report?.status !== 'passed' && report?.status !== 'awaitingResult'
    })
    if (missing.length === 0) return []
    const names = missing.map((type) => `${reportTypeLabels[type]}リポート`).join('と')
    return [
      {
        level: 'urgent',
        subjectCode: subject.code,
        message: `${nameOf(subject)}（4単位）：${names}をまだ出していません。締切まであと${daysLeft}日です`,
      },
    ]
  })
}

/** 廃止日かテキストの対応期限までに、受けられる試験が残り少ない */
function findNearExpiry(data: PlannerData, today: DateString): Warning[] {
  const unplaced = new Set(findUnplacedSubjects(data).map(({ subject }) => subject.code))
  return data.subjects.flatMap((subject): Warning[] => {
    const expiry = [subject.abolishDate, subject.textbookDeadline]
      .filter((date) => date !== null)
      .sort()[0]
    // もう割り振れない科目は、「計画に入れられない科目」で知らせている
    if (!expiry || isFinishedSubject(subject) || unplaced.has(subject.code)) return []
    // スクーリングで取る科目は、試験を受けない
    if (findActiveSchooling(data, subject.code)) return []
    const choices = listExamPeriodChoices(data, subject, today)
    // 期限より前の期かどうかは、期限以外の理由も含めた「受けられないおそれ」で判断する
    const chances = choices.filter(({ problems }) => problems.length === 0)
    if (chances.length > 1) return []
    const last = chances[0]
    return [
      {
        level: 'urgent',
        subjectCode: subject.code,
        message: last
          ? `${nameOf(subject)}：期限（${expiry}）までに受けられる試験は、${formatPeriodId(last.period)}の1回だけです`
          : `${nameOf(subject)}：期限（${expiry}）までに受けられる試験が残っていません`,
      },
    ]
  })
}

/** 手続きの締切が近い、または過ぎた */
function findProcedureWarnings(data: PlannerData, today: DateString): Warning[] {
  return findProcedures(data, today).flatMap((procedure): Warning[] => {
    const daysLeft = daysLeftOf(procedure, today)
    if (daysLeft === null || daysLeft >= nearDays) return []
    const { subject, title, overdueAdvice } = procedure
    const name = subject ? `${nameOf(subject)}：` : ''
    const rest = daysLeft === 0 ? '今日までです' : `あと${daysLeft}日です`
    return [
      {
        level: 'urgent',
        subjectCode: subject?.code ?? null,
        message:
          daysLeft < 0
            ? `${name}「${title}」の締切を過ぎています。${overdueAdvice}`
            : `${name}「${title}」は${rest}`,
      },
    ]
  })
}

/** 締切の取り込みに問題がある */
function findCalendarWarnings(data: PlannerData, today: DateString, now: Date): Warning[] {
  const warn = (message: string): Warning => ({ level: 'urgent', subjectCode: null, message })
  const warnings: Warning[] = []
  // まだ1科目もなければ、使い始めたばかりなので知らせない
  if (data.settings.lastImportedAt === null && data.subjects.length > 0) {
    warnings.push(
      warn('大学のカレンダーから、締切をまだ全部は読み込めていません。「締切」の画面で確かめてください'),
    )
  }
  if (isImportStale(data, now)) {
    warnings.push(warn('締切を7日以上読み直せていません。「締切」の画面で読み直してください'))
  }
  for (const { period, events, problems } of groupByExamPeriod(
    withTentativeEvents(data.calendarEvents, today),
  )) {
    const isOver = Object.values(events).every((event) => event.end < today)
    if (isOver) continue
    warnings.push(...problems.map((problem) => warn(`${formatPeriodId(period)}：${problem}`)))
  }
  const unknownCount = findUnknownEvents(data.calendarEvents, today).length
  if (unknownCount > 0) {
    warnings.push(
      warn(`大学のカレンダーに、読み取れなかった予定が${unknownCount}件あります。「締切」の画面で確かめてください`),
    )
  }
  if (findConfirmations(data, today).length > 0) {
    warnings.push(
      warn('新しく覚えた書き方で読んだ予定があります。「締切」の画面で、合っているか確かめてください'),
    )
  }
  return warnings
}

export function findWarnings(data: PlannerData, today: DateString, now = new Date()): Warning[] {
  const fiscalYear = fiscalYearOf(today)
  const { earned, planned, target } = buildYearPlan(data, fiscalYear, today)
  const shortage = target === null ? 0 : target - earned - planned
  const warnings: Warning[] = [
    ...buildStudyPlan(data, today).problems,
    ...findProcedureWarnings(data, today),
    ...findMissingReports(data, today),
    ...findNearExpiry(data, today),
    ...findCalendarWarnings(data, today, now),
    ...findUnplacedSubjects(data).map(
      ({ subject, reason }): Warning => ({
        level: 'info',
        subjectCode: subject.code,
        message: `${nameOf(subject)}：計画に入れられません。${reason}`,
      }),
    ),
  ]
  if (data.subjects.length > 0 && shortage > 0) {
    warnings.push({
      level: 'info',
      subjectCode: null,
      message: `${fiscalYear}年度は、計画どおりに進んでも目標まで${shortage}単位足りない見込みです`,
    })
  }
  return warnings
}
