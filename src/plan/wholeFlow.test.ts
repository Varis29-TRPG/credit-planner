/** フェーズ3の完了の条件：成績ページを貼らずに、リポートから合格までアプリの中だけで進む */
import { expect, test } from 'vitest'
import { applyCalendars } from '../calendar/deadlines.ts'
import { sampleEvents } from '../calendar/sampleEvents.ts'
import type { DateString } from '../domain/date.ts'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import { setExamResult, setTaskStatus, updateReport } from '../domain/subjectEdit.ts'
import { applyImport } from '../gradeImport/reconcile.ts'
import { sampleSyllabus } from '../syllabus/sampleSyllabus.ts'
import { importSyllabus } from '../syllabus/studyTasks.ts'
import { assignPeriods } from './assignPeriods.ts'
import { completeProcedure, findProcedures } from './procedures.ts'
import { findPendingExams, findPendingReports } from './results.ts'
import { buildStudyPlan } from './studyPlan.ts'
import { buildYearPlan } from './yearPlan.ts'

test('書く → 不合格 → 書き直す → 合格 → 申し込む → 受ける → 合格', () => {
  const noResult = { status: null, date: null }
  let data: PlannerData = applyCalendars(
    importSyllabus(
      applyImport(
        emptyPlannerData,
        [
          {
            code: 'ZB03',
            shortName: '架空の統計',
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
          },
        ],
        {
          sides: {},
          arrivals: { ZB03: { arrival: 'other', earliestExamPeriod: null, availableFrom: null } },
          removedCodes: [],
        },
      ),
      sampleSyllabus,
    ),
    { examCalendar: sampleEvents },
    new Date(),
  )
  const status = () => data.subjects[0].status
  /** アプリと同じように、記録を変えるたびに計画を組み直す */
  const change = (day: DateString, next: (current: PlannerData) => PlannerData) => {
    data = assignPeriods(next(data), day)
  }
  /** 今日の作業に出ているものを、上から順に全部終える */
  const finishToday = (day: DateString) => {
    const titles: string[] = []
    for (const { task } of buildStudyPlan(data, day).today) {
      titles.push(task.title)
      change(day, (current) => setTaskStatus(current, task.id, 'done', day))
    }
    return titles
  }
  /** 出ている手続きを、全部済みにする */
  const finishProcedures = (day: DateString) => {
    const procedures = findProcedures(data, day)
    for (const procedure of procedures) {
      change(day, (current) => completeProcedure(current, procedure, day))
    }
    return procedures.map(({ kind }) => kind)
  }

  change('2026-11-16', (current) => current)
  expect(finishProcedures('2026-11-16')).toEqual(['webTrial'])
  expect(finishToday('2026-11-16')).toEqual(['第1章を読む'])
  expect(finishToday('2026-11-17')).toEqual(['第2章を読む'])
  expect(finishToday('2026-11-18')).toEqual(['第3章を読む'])
  expect(finishToday('2026-11-19')).toEqual(['基本リポートを書く'])
  expect(status()).toBe('awaitingResult')

  const [first] = findPendingReports(data)
  change('2026-11-26', (current) => updateReport(current, first.report.id, { status: 'failed' }))
  expect(finishToday('2026-11-26')).toEqual(['基本リポートを書き直す'])
  change('2026-12-03', (current) =>
    updateReport(current, first.report.id, { status: 'passed', passedDate: '2026-12-03' }),
  )
  expect(status()).toBe('awaitingExam')
  expect(data.subjects[0].plannedPeriod).toBe('exam:2026:2月期')

  expect(finishProcedures('2027-01-14')).toEqual([])
  expect(finishProcedures('2027-01-15')).toEqual(['applyExam'])
  expect(finishToday('2027-02-04')).toEqual([])
  expect(finishToday('2027-02-05')).toEqual(['科目修得試験を受ける'])
  expect(findPendingExams(data, '2027-03-02')).toEqual([])
  expect(findPendingExams(data, '2027-03-03')).toHaveLength(1)

  change('2027-03-03', (current) => setExamResult(current, 'ZB03', 'passed'))
  expect(status()).toBe('completed')
  expect(buildYearPlan(data, 2026, '2027-03-03').earned).toBe(2)
  expect(buildStudyPlan(data, '2027-03-03')).toMatchObject({ today: [], problems: [] })
})
