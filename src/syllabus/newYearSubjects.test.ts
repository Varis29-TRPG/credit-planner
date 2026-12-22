import { describe, expect, test } from 'vitest'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import type { SyllabusEntry } from '../domain/university.ts'
import type { GradeRecord } from '../gradeImport/parseGradePage.ts'
import { applyImport, compareWithRecords } from '../gradeImport/reconcile.ts'
import { findCandidates, newFiscalYear, registerCandidates, yearLevelIn } from './newYearSubjects.ts'
import { sampleSyllabus } from './sampleSyllabus.ts'

const entry = (code: string, changes: Partial<SyllabusEntry>): SyllabusEntry => ({
  ...sampleSyllabus[2],
  code,
  name: `架空の科目${code}`,
  fiscalYear: 2027,
  yearLevel: 3,
  ...changes,
})
const syllabus = [
  entry('ZY01', {}),
  entry('ZY02', { credits: 4, reportFormats: { basic: 'multipleChoice', advanced: 'essay' } }),
  entry('ZY03', { courses: ['架空コース', '別のコース'] }),
  entry('ZY04', { courses: ['別のコース'] }),
  entry('ZY05', { yearLevel: 2 }),
  entry('ZY06', { yearLevel: null }),
  entry('ZY07', { fiscalYear: 2026 }),
]
const data: PlannerData = {
  ...emptyPlannerData,
  syllabus,
  enrollment: { fiscalYear: 2026, yearLevel: 2, course: null },
}
const codes = (target: PlannerData, year = 2027) =>
  findCandidates(target, year).entries.map((e) => e.code)

test.each([
  ['2026-09-30', 2026],
  ['2026-10-01', 2027],
  ['2027-03-31', 2027],
  ['2027-04-01', 2027],
] as const)('新年度は、10月からは次の年度を指す：%s', (today, expected) => {
  expect(newFiscalYear(today)).toBe(expected)
})

test('学年は年度と一緒に進み、4年次で止まる', () => {
  const enrollment = { fiscalYear: 2026, yearLevel: 2, course: null }
  expect([2026, 2027, 2028, 2029].map((year) => yearLevelIn(enrollment, year))).toEqual([2, 3, 4, 4])
})

describe('候補の選び方', () => {
  test('コースが未定なら、新年度の学年の共通科目だけ', () => {
    expect(codes(data)).toEqual(['ZY01', 'ZY02'])
  })

  test('コースを選ぶと、そのコースの科目も入る', () => {
    const enrollment = { fiscalYear: 2026, yearLevel: 2, course: '架空コース' }
    expect(codes({ ...data, enrollment })).toEqual(['ZY01', 'ZY02', 'ZY03'])
  })

  test('登録済みの科目は出さない', () => {
    expect(codes(registerCandidates(data, ['ZY01'], 2027))).toEqual(['ZY02'])
  })

  test('新年度のシラバスがなければ、前の年度の見込みを見せるだけで登録はできない', () => {
    const old = { ...data, syllabus: syllabus.filter((e) => e.fiscalYear === 2026) }
    expect(findCandidates(old, 2027)).toMatchObject({ syllabusYear: 2026, canRegister: false })
    expect(codes(old)).toEqual(['ZY07'])
    expect(() => registerCandidates(old, ['ZY07'], 2027)).toThrow('2027年度のシラバス')
  })

  test('学年を選んでいなければ、候補を出さない', () => {
    expect(codes({ ...data, enrollment: null })).toEqual([])
  })
})

describe('登録', () => {
  const registered = registerCandidates(data, ['ZY02', 'ZY04'], 2027)

  test('6月期から受けられる科目として、リポートと作業リストまで作る。候補にない科目は登録しない', () => {
    expect(registered.subjects).toHaveLength(1)
    expect(registered.subjects[0]).toMatchObject({
      code: 'ZY02',
      name: '架空の科目ZY02',
      arrival: 'promotion',
      earliestExamPeriod: 'exam:2027:6月期',
      availableFrom: '2027-04-01',
      status: 'notStarted',
    })
    expect(registered.reports.map((r) => r.format)).toEqual(['multipleChoice', 'essay'])
    expect(registered.tasks).toHaveLength(6)
  })

  test('あとで成績ページに載ったら、略称だけを入れ、食い違いとはしない', () => {
    const empty = { status: null, date: null }
    const record: GradeRecord = {
      code: 'ZY02',
      shortName: '架空の略称',
      credits: 4,
      category: 'specialized',
      abolishDate: null,
      grade: null,
      basicReport: empty,
      advancedReport: empty,
      exam: null,
      liveSchooling: null,
      inetSchooling: null,
      issues: [],
    }
    expect(compareWithRecords(registered, [record]).entries[0].kind).toBe('same')
    const next = applyImport(registered, [record], { sides: {}, arrivals: {}, removedCodes: [] })
    expect(next.subjects[0]).toEqual({ ...registered.subjects[0], shortName: '架空の略称' })
    expect(next.tasks).toEqual(registered.tasks)
  })
})
