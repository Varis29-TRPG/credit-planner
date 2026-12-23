/** 不合格になったリポートを書き直す作業（F-20、仕様書 3.6） */
import { reportTypeLabels, type Report, type StudyTask } from './records.ts'

const rewriteKey = ':rewrite:'
export const isRewriteTask = (task: StudyTask) => task.id.includes(rewriteKey)

const isTaskOfReport = (task: StudyTask, report: Report) =>
  task.kind === 'writeReport' && task.related?.id === report.id

/**
 * 不合格なのに書く作業が残っていないリポートに、書き直しの作業を足す。
 * 何度呼んでも、必要な分しか増えない。
 */
export function addRewriteTasks(tasks: StudyTask[], reports: Report[]): StudyTask[] {
  let result = tasks
  for (const report of reports) {
    if (report.status !== 'failed') continue
    const own = result.filter((task) => isTaskOfReport(task, report))
    if (own.length === 0 || own.some((task) => task.status !== 'done')) continue

    const last = own.toSorted((a, b) => a.order - b.order).at(-1)!
    const rewrite: StudyTask = {
      ...last,
      id: `${report.subjectCode}${rewriteKey}${report.type}:${own.length}`,
      title: `${reportTypeLabels[report.type]}リポートを書き直す`,
      order: last.order + 1,
      status: 'notStarted',
      postponedOn: null,
      doneDate: null,
    }
    // 書き直しをすぐ後ろに入れるので、それより後の作業を1つずつずらす
    result = [
      ...result.map((task) =>
        task.subjectCode === report.subjectCode && task.order > last.order
          ? { ...task, order: task.order + 1 }
          : task,
      ),
      rewrite,
    ]
  }
  return result
}
