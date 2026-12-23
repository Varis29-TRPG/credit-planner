/** デモの記録。本物と同じルールを通して作るので、画面の動きも本物と同じになる（F-16） */
import { applyCalendars } from '../calendar/deadlines.ts'
import { addBlockedDay } from '../domain/blockedDays.ts'
import { addDays, fiscalYearOf, todayInJapan, toDateString, type DateString } from '../domain/date.ts'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import type { StudyTask } from '../domain/records.ts'
import { setTaskStatus, tasksOfSubject } from '../domain/subjectEdit.ts'
import { readGradePage } from '../gradeImport/readGradePage.ts'
import { applyImport } from '../gradeImport/reconcile.ts'
import { buildSamplePage, type SampleRow } from '../gradeImport/sampleGradePage.ts'
import { assignPeriods } from '../plan/assignPeriods.ts'
import { setWebTrialDone } from '../plan/procedures.ts'
import { setTargetCredits } from '../plan/yearPlan.ts'
import { registerSchooling } from '../schooling/registerSchooling.ts'
import { newFiscalYear, yearLevelIn } from '../syllabus/newYearSubjects.ts'
import { importSyllabus } from '../syllabus/studyTasks.ts'
import { fetchDemoCalendars, isTrialOver } from './demoCalendar.ts'
import { createDemoSyllabus, demoCourses } from './demoSyllabus.ts'

/** 成績ページの日付の書き方にする。例：2026-04-10 → 260410 */
const pageDate = (date: DateString) => date.slice(2).replaceAll('-', '')

/** 架空の成績ページ。isUpdated は、結果が出て、科目が1つ増えたあとのもの */
export function createDemoGradePage(today: DateString, isUpdated: boolean): string {
  const passed = (daysAgo: number): [string, string] => [pageDate(addDays(today, -daysAgo)), '合格']
  const rows: (SampleRow | string)[] = [
    '基礎教育科目',
    { name: '伝わる文章のつくり方', code: 'ZZ01', credits: '2', earned: '2(0)', grade: 'Ｓ', basic: passed(150), exam: '合格' },
    { name: 'ゼロからの英会話ノート', code: 'ZZ02', credits: '1', earned: '1(1)', grade: 'Ｂ', live: '合格' },
    { name: '世界の食文化めぐり', code: 'ZZ09', credits: '2' },
    '専門教育科目',
    { name: '数字に強くなる会計', code: 'ZZ03', credits: '2', earned: '2(0)', grade: 'Ａ', basic: passed(210), exam: '合格' },
    { name: '身近な例で学ぶ経済', code: 'ZZ04', credits: '4', earned: '4(0)', grade: 'Ａ', basic: passed(500), advanced: passed(470), exam: '合格' },
    { name: 'データで読む社会', code: 'ZZ05', credits: '2', basic: passed(20) },
    { name: 'チームで働く心理学', code: 'ZZ06', credits: '2', basic: isUpdated ? passed(0) : undefined },
    { name: '売れる商品の企画術', code: 'ZZ07', credits: '4' },
    { name: 'くらしの中の契約と法律', code: 'ZZ08', credits: '2' },
    { name: '情報を守るしくみ', code: 'ZZ10', credits: '2' },
  ]
  if (isUpdated) rows.push({ name: '環境とまちのデザイン', code: 'ZZ11', credits: '2' })
  return buildSamplePage(rows)
}

const isReading = ({ kind }: StudyTask) => kind === 'read'

export function createDemoData(now: Date): PlannerData {
  const today = todayInJapan(now)
  const fiscalYear = fiscalYearOf(today)
  const enrollment = { fiscalYear, yearLevel: 2, course: demoCourses[1] }
  const newYear = newFiscalYear(today)

  const page = readGradePage(createDemoGradePage(today, false))
  if (!page.ok) throw new Error(page.message)
  const arrival = { arrival: 'other', earliestExamPeriod: null, availableFrom: null } as const
  let data = applyImport(emptyPlannerData, page.records, {
    sides: {},
    arrivals: Object.fromEntries(page.records.map(({ code }) => [code, arrival])),
    removedCodes: [],
  })
  data = importSyllabus(
    { ...data, enrollment },
    createDemoSyllabus(fiscalYear, {
      fiscalYear: newYear,
      yearLevel: yearLevelIn(enrollment, newYear),
    }),
  )
  data = applyCalendars(data, fetchDemoCalendars(today, false).events, now)
  data = setTargetCredits(data, fiscalYear, 16)
  // 次の試験の体験版締切を過ぎているときは、もう受けたことにする（最初から警告だらけにしない）
  data = setWebTrialDone(data, isTrialOver(today))

  // 今年度と前の年度に修得した科目
  const firstDay = toDateString(`${fiscalYear}-04-01`)
  const recent = addDays(today, -45)
  const completedDates: Record<string, DateString> = {
    ZZ01: recent > firstDay ? recent : firstDay,
    ZZ02: addDays(firstDay, -60),
    ZZ03: recent > firstDay ? recent : firstDay,
    ZZ04: addDays(firstDay, -30),
  }
  data = {
    ...data,
    subjects: data.subjects.map((subject) => ({
      ...subject,
      completedDate: completedDates[subject.code] ?? null,
    })),
  }

  /** テキストを読む作業を、前から count 個終わったことにする */
  const read = (code: string, count: number, daysAgo: number) => {
    for (const task of tasksOfSubject(data, code).filter(isReading).slice(0, count)) {
      data = setTaskStatus(data, task.id, 'done', addDays(today, -daysAgo))
    }
  }
  read('ZZ06', 3, 9)
  read('ZZ07', 1, 4)
  read('ZZ08', 1, 2)
  // 今日の分を1つ終えたところ
  read('ZZ10', 1, 0)
  // 出したばかりで、結果を待っているリポート
  const report = tasksOfSubject(data, 'ZZ06').find(({ kind }) => kind === 'writeReport')
  if (report) data = setTaskStatus(data, report.id, 'done', addDays(today, -5))

  data = registerSchooling(data, {
    id: 'demo-schooling',
    subjectCode: 'ZZ09',
    type: 'online',
    classDates: [addDays(today, 12), addDays(today, 13)],
    absenceDeclared: false,
    status: 'applied',
  })
  data = addBlockedDay(data, {
    id: 'demo-trip',
    start: addDays(today, 5),
    end: addDays(today, 7),
    memo: '旅行',
  })
  return assignPeriods(data, today)
}
