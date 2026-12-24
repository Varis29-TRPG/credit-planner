/** シラバスのデータを読み込んでいなくても、登録した科目が計画に入る（仕様書 3.12） */
import { expect, test } from 'vitest'
import { applyCalendars } from '../calendar/deadlines.ts'
import { importExamSchedule } from '../calendar/examSchedule.ts'
import { sampleEvents } from '../calendar/sampleEvents.ts'
import { sampleSchedule } from '../calendar/sampleSchedule.ts'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import { deleteTask, setTaskStatus } from '../domain/subjectEdit.ts'
import type { GradeRecord } from '../gradeImport/parseGradePage.ts'
import { applyImport } from '../gradeImport/reconcile.ts'
import { sampleSyllabus } from '../syllabus/sampleSyllabus.ts'
import { importSyllabus } from '../syllabus/studyTasks.ts'
import { findUnplacedSubjects } from './assignPeriods.ts'
import { replan } from './replan.ts'
import { buildStudyPlan } from './studyPlan.ts'

const today = '2026-12-24'
const noResult = { status: null, date: null }
const passed = { status: 'passed', date: '2026-08-01' } as const
const record = (code: string, changes: Partial<GradeRecord> = {}): GradeRecord => ({
  code,
  shortName: `略称${code}`,
  credits: 2,
  category: 'specialized',
  abolishDate: null,
  grade: null,
  basicReport: noResult,
  advancedReport: noResult,
  exam: null,
  liveSchooling: null,
  inetSchooling: null,
  issues: [],
  ...changes,
})
const records = [
  record('ZB01', { credits: 4 }),
  record('ZB02'),
  record('ZB03', { basicReport: passed }),
  record('ZB04', { grade: 'A', exam: 'passed' }),
]
/** 成績ページと締切だけを取り込んで、シラバスは読み込んでいない */
const registered: PlannerData = importExamSchedule(
  applyCalendars(
    applyImport(emptyPlannerData, records, {
      sides: {},
      arrivals: Object.fromEntries(
        records.map(({ code }) => [code, { arrival: 'other', earliestExamPeriod: null, availableFrom: null }]),
      ),
      removedCodes: [],
    }),
    { examCalendar: sampleEvents },
    new Date('2026-12-24T03:00:00Z'),
  ),
  sampleSchedule,
  today,
)
const titles = (data: PlannerData, code: string) =>
  data.tasks.filter((task) => task.subjectCode === code).map(({ title }) => title)

test('作業リストを自動で作り、全部の科目が計画に入って、今日の作業が出る', () => {
  expect(registered.tasks).toEqual([])
  const data = replan(registered, today)
  expect(findUnplacedSubjects(data)).toEqual([])
  expect(titles(data, 'ZB01')).toEqual([
    ...[1, 2, 3, 4].map((n) => `テキストを読む（${n}/4）`),
    '基本リポートを書く',
    '応用リポートを書く',
    '科目修得試験を受ける',
  ])
  // リポートに合格している科目は、試験だけが残る。修得済みの科目には作らない
  expect(data.tasks.filter((t) => t.subjectCode === 'ZB03' && t.status !== 'done')).toMatchObject([{ kind: 'takeExam' }])
  expect(titles(data, 'ZB04')).toEqual([])
  expect(buildStudyPlan(data, today).today.length).toBeGreaterThan(0)
})

test('もう一度呼んでも何も変わらない', () => {
  const data = replan(registered, today)
  expect(replan(data, today)).toBe(data)
})

test('あとからシラバスを読み込むと章の区切りに合わせる。始めた科目の記録は残す', () => {
  const data = replan(registered, today)
  const first = data.tasks.find((task) => task.subjectCode === 'ZB01')!
  const next = replan(importSyllabus(setTaskStatus(data, first.id, 'done', today), sampleSyllabus), today)
  expect(titles(next, 'ZB02')).toContain('2・3章を読む')
  expect(next.tasks.find(({ id }) => id === first.id)).toMatchObject({ title: 'テキストを読む（1/4）', status: 'done' })
})

test('自分で全部消した科目には、作り直さない', () => {
  let data = replan(registered, today)
  for (const task of data.tasks.filter(({ subjectCode }) => subjectCode === 'ZB02')) data = deleteTask(data, task.id)
  data = replan(data, today)
  expect(titles(data, 'ZB02')).toEqual([])
  expect(findUnplacedSubjects(data).map(({ subject }) => subject.code)).toEqual(['ZB02'])
})
