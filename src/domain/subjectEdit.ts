/** 科目の詳細画面（仕様書 S-03）で、記録を直すときのルール。どれも新しいデータを返し、元は変えない */
import type { DateString } from './date.ts'
import type { PeriodId } from './period.ts'
import type { PlannerData } from './plannerData.ts'
import { isActiveSchooling } from './schoolings.ts'
import { addRewriteTasks, isRewriteTask } from './rewriteTasks.ts'
import type { Exam, Report, Schooling, StudyTask, StudyTaskStatus, Subject, SubjectStatus } from './records.ts'
import { decideSubjectStatus } from './subjectStatus.ts'

export type ExamResult = 'passed' | 'failed' | 'absent'

export const isFinishedSubject = ({ status }: Subject) =>
  status === 'completed' || status === 'recognized'

export const tasksOfSubject = (data: PlannerData, code: string): StudyTask[] =>
  data.tasks.filter((task) => task.subjectCode === code).sort((a, b) => a.order - b.order)

/** 科目修得試験を受ける作業か（iNetスクーリングの試験とは分ける） */
const isCreditExamTask = (task: StudyTask, code: string) =>
  task.subjectCode === code && task.kind === 'takeExam' && task.related?.kind !== 'schooling'

/** 期が分からない試験の結果は、科目ごとに1件だけ持つ */
export const undatedExamId = (code: string) => `${code}:gradePage`

export const examId = (code: string, period: PeriodId) => `${code}:${period}`

const isExamResult = (status: Exam['status']): status is ExamResult =>
  status === 'passed' || status === 'failed' || status === 'absent'

/** 試験の結果。合格が1つでもあれば合格、なければ一番新しい結果 */
export function findExamResult(data: PlannerData, code: string): ExamResult | null {
  const results = data.exams
    .filter((exam) => exam.subjectCode === code)
    .map((exam) => exam.status)
    .filter(isExamResult)
  return results.includes('passed') ? 'passed' : (results.at(-1) ?? null)
}

/** 今、結果を入れる対象の試験のID。受ける試験期が決まっていなければ、期が分からない試験 */
function currentExamId(data: PlannerData, code: string): string {
  const period = data.subjects.find((subject) => subject.code === code)?.plannedPeriod
  return period ? examId(code, period) : undatedExamId(code)
}

export function findCurrentExamResult(data: PlannerData, code: string): ExamResult | null {
  const status = data.exams.find((exam) => exam.id === currentExamId(data, code))?.status
  return status && isExamResult(status) ? status : null
}

/** 今の試験より前に受けた、試験の結果 */
export const findPastExams = (data: PlannerData, code: string): Exam[] =>
  data.exams.filter(
    (exam) =>
      exam.subjectCode === code &&
      isExamResult(exam.status) &&
      exam.id !== currentExamId(data, code),
  )

const mapSubject = (data: PlannerData, code: string, change: (subject: Subject) => Subject) => ({
  ...data,
  subjects: data.subjects.map((subject) => (subject.code === code ? change(subject) : subject)),
})

/** 記録に合わせて状態を決め直す。自分で決めた状態は変えない */
export function refreshStatus(data: PlannerData, code: string): PlannerData {
  const schoolings = data.schoolings.filter((schooling) => schooling.subjectCode === code)
  return mapSubject(data, code, (subject) => {
    if (subject.statusFixed) return subject
    const status = decideSubjectStatus({
      credits: subject.credits,
      route: subject.route,
      grade: subject.grade,
      reports: data.reports.filter((report) => report.subjectCode === code),
      hasPassedExam: findExamResult(data, code) === 'passed',
      hasPassedSchooling: schoolings.some(({ status }) => status === 'passed'),
      hasStartedTask: data.tasks.some((t) => t.subjectCode === code && t.status !== 'notStarted'),
      hasAppliedSchooling: schoolings.some(
        (schooling) => isActiveSchooling(schooling) && schooling.status !== 'notApplied',
      ),
    })
    return { ...subject, status }
  })
}

// ---- 科目 ----

export function updateSubject(
  data: PlannerData,
  code: string,
  changes: Partial<Omit<Subject, 'code' | 'status' | 'statusFixed'>>,
): PlannerData {
  return refreshStatus(
    mapSubject(data, code, (subject) => ({ ...subject, ...changes })),
    code,
  )
}

/** 状態を自分で決める。null なら「アプリに任せる」 */
export function setSubjectStatus(
  data: PlannerData,
  code: string,
  status: SubjectStatus | null,
): PlannerData {
  const next = mapSubject(data, code, (subject) => ({
    ...subject,
    status: status ?? subject.status,
    statusFixed: status !== null,
  }))
  return refreshStatus(next, code)
}

/**
 * 受ける試験期を自分で決める。null なら「アプリに任せる」。
 * 科目修得試験を受けるということなので、取り方も「リポートと試験」に決まる。
 */
export function setExamPeriod(
  data: PlannerData,
  code: string,
  period: PeriodId | null,
): PlannerData {
  return mapSubject(planExamPeriod(data, code, period), code, (subject) => ({
    ...subject,
    periodFixed: period !== null,
    ...(period !== null && { route: 'reportAndExam' as const, routeFixed: true }),
  }))
}

/** 受ける試験期を入れ、予定の試験の記録と「試験を受ける」作業をそろえる */
export function planExamPeriod(
  data: PlannerData,
  code: string,
  period: PeriodId | null,
): PlannerData {
  const id = period && examId(code, period)
  // まだ受けていない試験の予定と申込だけを入れ替え、前に受けた結果は残す
  const exams = data.exams.filter(
    (exam) => exam.subjectCode !== code || exam.id === id || isExamResult(exam.status),
  )
  if (period && id && !exams.some((exam) => exam.id === id)) {
    exams.push({ id, subjectCode: code, kind: 'creditExam', period, status: 'planned' })
  }
  const next = mapSubject({ ...data, exams }, code, (subject) => ({
    ...subject,
    plannedPeriod: period,
  }))
  return refreshStatus(
    {
      ...next,
      tasks: data.tasks.map((task) =>
        isCreditExamTask(task, code)
          ? { ...task, related: id ? { kind: 'exam', id } : null }
          : task,
      ),
    },
    code,
  )
}

// ---- リポートと試験 ----

const isTaskOf = (task: StudyTask, kind: 'report' | 'exam', id: string) =>
  task.related?.kind === kind && task.related.id === id

function changeTaskStatus(task: StudyTask, status: StudyTaskStatus, doneDate: DateString | null) {
  return task.status === status
    ? task
    : { ...task, status, doneDate: status === 'done' ? doneDate : null, postponedOn: null }
}

/** リポートの状態に合わせて、そのリポートを書く作業をそろえる */
function syncTasksWithReport(tasks: StudyTask[], report: Report): StudyTask[] {
  const isNotSubmitted = report.status === 'notSubmitted'
  return tasks.flatMap((task) => {
    if (!isTaskOf(task, 'report', report.id)) return [task]
    // 不合格でなくなったら、書き直しの作業はいらない。書き終えたものは記録として残す
    if (isRewriteTask(task) && (isNotSubmitted || task.status !== 'done')) return []
    return [
      isNotSubmitted
        ? changeTaskStatus(task, 'notStarted', null)
        : changeTaskStatus(task, 'done', report.submittedDate),
    ]
  })
}

/** リポートの記録を直し、そのリポートを書く作業もそろえる */
export function updateReport(
  data: PlannerData,
  id: string,
  changes: Partial<Pick<Report, 'status' | 'submitMethod' | 'submittedDate' | 'passedDate'>>,
): PlannerData {
  const current = data.reports.find((report) => report.id === id)
  if (!current) throw new Error(`リポートの記録が見つかりません：${id}`)
  const report = { ...current, ...changes }
  if (report.status !== 'passed') report.passedDate = null
  if (report.status === 'notSubmitted') report.submittedDate = null
  const next: PlannerData = {
    ...data,
    reports: data.reports.map((r) => (r.id === id ? report : r)),
    tasks:
      report.status === current.status
        ? data.tasks
        : addRewriteTasks(syncTasksWithReport(data.tasks, report), [report]),
  }
  return refreshStatus(next, report.subjectCode)
}

/**
 * 今の試験の結果を直す。null なら結果なし。前に受けた試験の結果には触らない。
 * 不合格か欠席なら、次の期をアプリが割り振れるように、試験期の固定を外す。
 */
export function setExamResult(
  data: PlannerData,
  code: string,
  result: ExamResult | null,
): PlannerData {
  const period = data.subjects.find((subject) => subject.code === code)?.plannedPeriod ?? null
  const id = currentExamId(data, code)
  const exams = data.exams.filter((exam) => exam.id !== id)
  if (result !== null || period !== null) {
    exams.push({ id, subjectCode: code, kind: 'creditExam', period, status: result ?? 'planned' })
  }
  const tasks = data.tasks.map((task) =>
    isCreditExamTask(task, code)
      ? changeTaskStatus(task, result === 'passed' ? 'done' : 'notStarted', null)
      : task,
  )
  const isRetry = result === 'failed' || result === 'absent'
  const next = mapSubject({ ...data, exams, tasks }, code, (subject) =>
    isRetry ? { ...subject, periodFixed: false } : subject,
  )
  return refreshStatus(next, code)
}

/** 結果を取り消すときに戻す、試験まわりの記録 */
export interface ExamSnapshot {
  code: string
  period: PeriodId | null
  periodFixed: boolean
  examStatus: Exam['status'] | null
  taskStatus: StudyTaskStatus
}

/** 結果を入れる前に、取り消し用の記録を取る */
export function takeExamSnapshot(data: PlannerData, code: string): ExamSnapshot {
  const subject = data.subjects.find((s) => s.code === code)
  if (!subject) throw new Error(`科目が見つかりません：${code}`)
  return {
    code,
    period: subject.plannedPeriod,
    periodFixed: subject.periodFixed,
    examStatus: data.exams.find(({ id }) => id === currentExamId(data, code))?.status ?? null,
    taskStatus:
      data.tasks.find((task) => isCreditExamTask(task, code))?.status ??
      'notStarted',
  }
}

/** 試験の結果を取り消して、結果を待っている状態に戻す。ほかの記録には触らない */
export function undoExamResult(data: PlannerData, snapshot: ExamSnapshot): PlannerData {
  const { code, period, periodFixed, examStatus, taskStatus } = snapshot
  const id = period ? examId(code, period) : undatedExamId(code)
  const exams = data.exams.flatMap((exam) => {
    if (exam.id !== id) return [exam]
    return examStatus === null ? [] : [{ ...exam, status: examStatus }]
  })
  const next = planExamPeriod({ ...data, exams }, code, period)
  return refreshStatus(
    {
      ...mapSubject(next, code, (subject) => ({ ...subject, periodFixed })),
      tasks: next.tasks.map((task) =>
        isCreditExamTask(task, code)
          ? changeTaskStatus(task, taskStatus, null)
          : task,
      ),
    },
    code,
  )
}

/** もう受けて、結果を待っている試験を記録する（アプリを使い始める前に受けた試験など） */
export function recordTakenExam(data: PlannerData, code: string, period: PeriodId): PlannerData {
  // 体験版を受けていないと試験は受けられないので、体験版も受けたことになる
  const next = { ...data, settings: { ...data.settings, webTrialDone: true } }
  return undoExamResult(setExamPeriod(next, code, period), {
    code,
    period,
    periodFixed: true,
    examStatus: 'applied',
    taskStatus: 'done',
  })
}

// ---- 作業 ----

/** 作業に合わせて、まだ結果の出ていないリポートの状態をそろえる */
function syncReportWithTask(
  report: Report,
  status: StudyTaskStatus,
  today: DateString,
  isAlreadySent: boolean,
): Report {
  if (status !== 'done') {
    return report.status === 'awaitingResult'
      ? { ...report, status: 'notSubmitted', submittedDate: null }
      : report
  }
  // 郵送は、書き終えても送るまでは提出したことにならない
  const canSubmit = report.submitMethod === 'web' || isAlreadySent
  if (report.status !== 'notSubmitted' && report.status !== 'failed') return report
  return canSubmit
    ? { ...report, status: 'awaitingResult', submittedDate: today }
    : // 書き直したリポートも、まだ送っていなければ「未提出」に戻す
      { ...report, status: 'notSubmitted', submittedDate: null }
}

function applyTaskStatus(
  data: PlannerData,
  code: string,
  targets: StudyTask[],
  status: StudyTaskStatus,
  today: DateString,
  isAlreadySent: boolean,
): PlannerData {
  const changed = targets.filter((task) => task.status !== status)
  const ids = new Set(changed.map((task) => task.id))
  const next: PlannerData = {
    ...data,
    tasks: data.tasks.map((task) =>
      ids.has(task.id) ? changeTaskStatus(task, status, today) : task,
    ),
    reports: data.reports.map((report) =>
      changed.some((task) => isTaskOf(task, 'report', report.id))
        ? syncReportWithTask(report, status, today, isAlreadySent)
        : report,
    ),
  }
  return refreshStatus({ ...next, schoolings: syncSchoolings(next, changed) }, code)
}

/** 受講か試験の作業に合わせて、スクーリングの状況を進める（取り消したら戻す） */
function syncSchoolings(data: PlannerData, changed: StudyTask[]): Schooling[] {
  return data.schoolings.map((schooling) => {
    if (!isActiveSchooling(schooling)) return schooling
    const isOwn = (task: StudyTask) =>
      task.related?.id === schooling.id &&
      (task.kind === 'attendSchooling' || task.kind === 'takeExam')
    if (!changed.some(isOwn)) return schooling
    const isDone = data.tasks.filter(isOwn).every((task) => task.status === 'done')
    // iNetは試験を受けたら結果待ち。オンライン・通学は、このあと課題と最終試験を出す
    const doneStatus = schooling.type === 'inet' ? 'awaitingResult' : 'attended'
    return { ...schooling, status: isDone ? doneStatus : 'applied' }
  })
}

function findTask(data: PlannerData, id: string): StudyTask {
  const task = data.tasks.find((t) => t.id === id)
  if (!task) throw new Error(`作業が見つかりません：${id}`)
  return task
}

export function setTaskStatus(
  data: PlannerData,
  id: string,
  status: StudyTaskStatus,
  today: DateString,
): PlannerData {
  const task = findTask(data, id)
  return applyTaskStatus(data, task.subjectCode, [task], status, today, false)
}

/** 今日はここでやめる（F-17）。途中までなら「途中」にし、残りは次の日から計画に入れ直す */
export function postponeTask(
  data: PlannerData,
  id: string,
  hasProgress: boolean,
  today: DateString,
): PlannerData {
  const next = hasProgress ? setTaskStatus(data, id, 'inProgress', today) : data
  return {
    ...next,
    tasks: next.tasks.map((task) => (task.id === id ? { ...task, postponedOn: today } : task)),
  }
}

/** 「途中まで」「できなかった」を取り消して、今日の作業に戻す */
export const resumeTask = (data: PlannerData, id: string): PlannerData => ({
  ...data,
  tasks: data.tasks.map((task) => (task.id === id ? { ...task, postponedOn: null } : task)),
})

/**
 * 「ここまで完了」（F-19）：選んだ作業と、それより前の作業をまとめて完了にする。
 * 提出まで済ませたあとに使うものなので、リポートは提出方法に関係なく「結果待ち」にする。
 */
export function completeTasksUpTo(data: PlannerData, id: string, today: DateString): PlannerData {
  const last = findTask(data, id)
  const targets = tasksOfSubject(data, last.subjectCode).filter((task) => task.order <= last.order)
  return applyTaskStatus(data, last.subjectCode, targets, 'done', today, true)
}

/** 作業リストを入れ替えて、順番を振り直す。自分で直した印を付けて、作り直されないようにする */
function replaceTasks(data: PlannerData, code: string, tasks: StudyTask[]): PlannerData {
  const numbered = tasks.map((task, index) => ({ ...task, order: index + 1 }))
  const next = mapSubject(data, code, (subject) => ({ ...subject, tasksEdited: true }))
  return refreshStatus(
    { ...next, tasks: [...data.tasks.filter((task) => task.subjectCode !== code), ...numbered] },
    code,
  )
}

/** 自分で作業を足す。まだ終わっていないリポートか試験があれば、その前に入れる */
export function addTask(data: PlannerData, code: string, title: string, id: string): PlannerData {
  const tasks = tasksOfSubject(data, code)
  const next = tasks.findIndex(
    ({ kind, status }) => (kind === 'writeReport' || kind === 'takeExam') && status !== 'done',
  )
  const position = next === -1 ? tasks.length : next
  const task: StudyTask = {
    id,
    subjectCode: code,
    kind: 'custom',
    title,
    order: 0,
    status: 'notStarted',
    postponedOn: null,
    doneDate: null,
    related: null,
  }
  return replaceTasks(data, code, tasks.toSpliced(position, 0, task))
}

export function renameTask(data: PlannerData, id: string, title: string): PlannerData {
  const { subjectCode } = findTask(data, id)
  const tasks = tasksOfSubject(data, subjectCode).map((t) => (t.id === id ? { ...t, title } : t))
  return replaceTasks(data, subjectCode, tasks)
}

export function deleteTask(data: PlannerData, id: string): PlannerData {
  const { subjectCode } = findTask(data, id)
  const tasks = tasksOfSubject(data, subjectCode).filter((task) => task.id !== id)
  return replaceTasks(data, subjectCode, tasks)
}
