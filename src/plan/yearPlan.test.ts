import { describe, expect, test } from 'vitest'
import { applyCalendars } from '../calendar/deadlines.ts'
import { sampleEvents } from '../calendar/sampleEvents.ts'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import { setExamPeriod, setExamResult, updateSubject } from '../domain/subjectEdit.ts'
import type { GradeRecord } from '../gradeImport/parseGradePage.ts'
import { applyImport } from '../gradeImport/reconcile.ts'
import { sampleSyllabus } from '../syllabus/sampleSyllabus.ts'
import { importSyllabus } from '../syllabus/studyTasks.ts'
import { buildYearPlan, readTargetCredits, setTargetCredits } from './yearPlan.ts'

const today = '2026-12-24'
const february = 'exam:2026:2月期'
const noResult = { status: null, date: null }
const record = (code: string, credits: 2 | 4, changes: Partial<GradeRecord> = {}): GradeRecord => ({
  code,
  shortName: `略称${code}`,
  credits,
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
const other = { arrival: 'other', earliestExamPeriod: null, availableFrom: null } as const
const thisYearPass = { grade: 'A', basicReport: { status: 'passed', date: '2026-05-01' } } as const
const registered = applyImport(
  emptyPlannerData,
  [record('ZB01', 4), record('ZB02', 2), record('ZB03', 2), record('ZX01', 2, thisYearPass)],
  { sides: {}, arrivals: { ZB01: other, ZB02: other, ZB03: other }, removedCodes: [] },
)
const initial = applyCalendars(importSyllabus(registered, sampleSyllabus), { examCalendar: sampleEvents }, new Date())
const planned = [
  ['ZB01', february],
  ['ZB02', february],
  ['ZB03', 'exam:2027:4月期'],
].reduce((data, [code, period]) => setExamPeriod(data, code, period as typeof february), initial)

const find = (data: PlannerData, label: string, year = 2026) =>
  buildYearPlan(data, year, today).periods.find(({ period }) => period.endsWith(label))!

describe('試験期ごとの計画', () => {
  test('4月期から2月期まで並べ、終わった期を見分ける', () => {
    const { periods } = buildYearPlan(planned, 2026, today)
    expect(periods.map(({ period }) => period.split(':')[2])).toEqual(['4月期', '6月期', '8月期', '10月期', '12月期', '2月期'])
    expect(find(planned, '12月期').isOver).toBe(true)
    expect(find(planned, ':2月期')).toMatchObject({ isOver: false, credits: 6 })
    expect(find(planned, ':2月期').entries.map(({ subject }) => subject.code)).toEqual(['ZB01', 'ZB02'])
  })

  test('来年度の計画と、締切が分からない期', () => {
    const april = find(planned, ':4月期', 2027)
    expect(april).toMatchObject({ credits: 2, deadlines: undefined, isOver: false })
    expect(find(planned, ':2月期', 2027).deadlines?.events.reportDeadline?.tentative).toBe(true)
  })

  test('結果が出た科目は、受けた期に残す。不合格の単位は数えない', () => {
    const failed = setExamPeriod(setExamResult(planned, 'ZB02', 'failed'), 'ZB02', 'exam:2027:4月期')
    const plan = find(failed, ':2月期')
    expect(plan.entries.map(({ subject, result }) => [subject.code, result])).toEqual([
      ['ZB01', null],
      ['ZB02', 'failed'],
    ])
    expect(plan.credits).toBe(4)
    expect(find(failed, ':4月期', 2027).credits).toBe(4)
  })
})

describe('単位の見込み', () => {
  const outlook = (data: PlannerData, year = 2026) => {
    const { earned, planned: rest, target } = buildYearPlan(data, year, today)
    return [earned, rest, target]
  }

  test('修得した単位と、これから取る予定の単位を分けて出す', () => {
    expect(outlook(planned)).toEqual([2, 6, 30])
    expect(outlook(planned, 2027)).toEqual([0, 2, null])
  })

  test('合格したら、予定から修得に移る。合計は変わらない', () => {
    expect(outlook(setExamResult(planned, 'ZB01', 'passed'))).toEqual([6, 2, 30])
  })

  test('試験を受ける前に別の形で修得した科目を、予定に二重に数えない', () => {
    expect(outlook(updateSubject(planned, 'ZB01', { grade: 'B' }))[1]).toBe(2)
  })
})

describe('目標単位', () => {
  test('年度ごとに変えて、消せる', () => {
    const next = setTargetCredits(planned, 2027, 36)
    expect(next.settings.targetCredits).toEqual({ 2026: 30, 2027: 36 })
    expect(setTargetCredits(next, 2027, null)).toEqual(planned)
    expect(planned.settings.targetCredits).toEqual({ 2026: 30 })
  })

  test.each([
    ['30', 30],
    ['３６', 36],
    ['', null],
    ['三十', undefined],
    ['-5', undefined],
    ['12.5', undefined],
  ])('入力を読む：「%s」', (text, expected) => {
    expect(readTargetCredits(text)).toBe(expected)
  })
})
