/** 科目ごとの作業リストを作る。シラバスのデータがあれば、章の区切りに合わせる（仕様書 3.12） */
import type { PlannerData } from '../domain/plannerData.ts'
import type { Report, StudyTask, Subject } from '../domain/records.ts'
import { reportId, requiredReportTypes } from '../domain/reports.ts'
import { addRewriteTasks } from '../domain/rewriteTasks.ts'
import { examId, isFinishedSubject } from '../domain/subjectEdit.ts'
import type { SyllabusEntry } from '../domain/university.ts'

/** 科目のシラバスのデータ。何年分かあれば、一番新しい年度のもの */
export function findSyllabusEntry(data: PlannerData, code: string): SyllabusEntry | undefined {
  return data.syllabus
    .filter((entry) => entry.code === code)
    .sort((a, b) => b.fiscalYear - a.fiscalYear)[0]
}

function readingTitles(entry: SyllabusEntry | undefined, parts: number): string[] {
  if (entry && entry.readingSteps.length > 0) return entry.readingSteps.map((step) => `${step}を読む`)
  return Array.from({ length: parts }, (_, i) => `テキストを読む（${i + 1}/${parts}）`)
}

const isSubmitted = (report: Report | undefined) =>
  report?.status === 'passed' || report?.status === 'awaitingResult'

export function createStudyTasks(
  subject: Subject,
  entry: SyllabusEntry | undefined,
  reports: Report[],
  readingParts: number,
): StudyTask[] {
  const types = requiredReportTypes(subject.credits)
  const findReport = (type: (typeof types)[number]) =>
    reports.find((report) => report.id === reportId(subject.code, type))
  // リポートを出しているなら、テキストはもう読んでいる
  const hasRead = types.some((type) => isSubmitted(findReport(type)))

  const drafts: (Pick<StudyTask, 'kind' | 'title' | 'related'> & { key: string; done: boolean })[] = [
    ...readingTitles(entry, readingParts).map((title, i) => ({
      key: `read:${i + 1}`,
      kind: 'read' as const,
      title,
      done: hasRead,
      related: null,
    })),
    ...types.map((type) => ({
      key: `writeReport:${type}`,
      kind: 'writeReport' as const,
      title: type === 'basic' ? '基本リポートを書く' : '応用リポートを書く',
      done: isSubmitted(findReport(type)),
      related: { kind: 'report' as const, id: reportId(subject.code, type) },
    })),
    {
      key: 'takeExam',
      kind: 'takeExam',
      title: '科目修得試験を受ける',
      done: false,
      related: subject.plannedPeriod
        ? { kind: 'exam', id: examId(subject.code, subject.plannedPeriod) }
        : null,
    },
  ]
  return drafts.map(({ key, done, ...draft }, index) => ({
    ...draft,
    id: `${subject.code}:${key}`,
    subjectCode: subject.code,
    order: index + 1,
    status: done ? 'done' : 'notStarted',
    postponedOn: null,
    doneDate: null,
  }))
}

/** 作業リストを作ってよい科目か。スクーリングで取る科目には、そちらの作業がある */
const needsStudyTasks = (subject: Subject) =>
  !isFinishedSubject(subject) &&
  !subject.tasksEdited &&
  (subject.route === 'reportAndExam' || subject.route === 'undecided')

/** 作業が1つもない科目の作業リストを作る。シラバスのデータがなくても作る。足すものがなければ、そのまま返す */
export function fillStudyTasks(data: PlannerData): PlannerData {
  const planned = new Set(data.tasks.map(({ subjectCode }) => subjectCode))
  const added = data.subjects
    .filter((subject) => needsStudyTasks(subject) && !planned.has(subject.code))
    .flatMap((subject) =>
      createStudyTasks(
        subject,
        findSyllabusEntry(data, subject.code),
        data.reports,
        data.settings.readingParts,
      ),
    )
  if (added.length === 0) return data
  return { ...data, tasks: addRewriteTasks([...data.tasks, ...added], data.reports) }
}

/** 自分の記録が入っている作業か（作り直すと記録が消える） */
const hasOwnRecord = (task: StudyTask) => task.status !== 'notStarted'

/**
 * シラバスの内容を科目に反映し、作業リストをそろえる。
 * 始めている科目の作業は、記録を消さないようにそのまま残す。
 */
export function applySyllabus(data: PlannerData): PlannerData {
  const tasks: StudyTask[] = []
  const subjects: Subject[] = []
  let reports = data.reports
  for (const subject of data.subjects) {
    const current = data.tasks.filter((task) => task.subjectCode === subject.code)
    const entry = findSyllabusEntry(data, subject.code)
    if (!entry) {
      subjects.push(subject)
      tasks.push(...current)
      continue
    }
    // 手で直した正式名は上書きしない
    subjects.push(subject.name === null ? { ...subject, name: entry.name } : subject)
    reports = reports.map((report) => {
      if (report.subjectCode !== subject.code) return report
      const format = entry.reportFormats[report.type] ?? report.format
      // 解答選択式は、必ずWebで出す
      const isWebOnly = format === 'multipleChoice' && report.submitMethod === 'unset'
      return { ...report, format, submitMethod: isWebOnly ? 'web' : report.submitMethod }
    })

    const canCreate = needsStudyTasks(subject) && !current.some(hasOwnRecord)
    tasks.push(...(canCreate ? createStudyTasks(subject, entry, reports, data.settings.readingParts) : current))
  }
  // 登録と結果の取り込みで、新しく出したと分かったリポートの作業を完了にする
  return {
    ...data,
    subjects,
    reports,
    tasks: addRewriteTasks(markSubmittedReports(tasks, reports), reports),
  }
}

function markSubmittedReports(tasks: StudyTask[], reports: Report[]): StudyTask[] {
  const submitted = reports.filter(isSubmitted)
  const ids = new Set(submitted.map((report) => report.id))
  const codes = new Set(submitted.map((report) => report.subjectCode))
  return tasks.map((task) => {
    const isDone =
      (task.kind === 'read' && codes.has(task.subjectCode)) ||
      (task.kind === 'writeReport' && task.related !== null && ids.has(task.related.id))
    return isDone && task.status !== 'done' ? { ...task, status: 'done' } : task
  })
}

/** 読み込んだシラバスを加える。同じ年度の同じ科目は、新しい方に置き換える */
export function importSyllabus(data: PlannerData, entries: SyllabusEntry[]): PlannerData {
  const isReplaced = (old: SyllabusEntry) =>
    entries.some((entry) => entry.code === old.code && entry.fiscalYear === old.fiscalYear)
  const syllabus = [...data.syllabus.filter((old) => !isReplaced(old)), ...entries]
  // 前のシラバスから入れた正式名は、直した名前に置き換えられるように空に戻す
  const subjects = data.subjects.map((subject) =>
    subject.name !== null && subject.name === findSyllabusEntry(data, subject.code)?.name
      ? { ...subject, name: null }
      : subject,
  )
  return applySyllabus({ ...data, subjects, syllabus })
}

/** シラバスのデータについて、画面で知らせること（N-09） */
export function findSyllabusProblems(data: PlannerData): string[] {
  return data.subjects
    .filter((subject) => !isFinishedSubject(subject))
    .flatMap((subject) => {
      const name = `${subject.name ?? subject.shortName}（${subject.code}）`
      const entry = findSyllabusEntry(data, subject.code)
      if (!entry) return [`${name}：シラバスのデータがないので、テキストを決まった数に分けた作業リストにしています`]
      if (entry.credits !== subject.credits) {
        return [
          `${name}：単位数が、成績ページ（${subject.credits}単位）とシラバス（${entry.credits}単位）で違います`,
        ]
      }
      return []
    })
}
