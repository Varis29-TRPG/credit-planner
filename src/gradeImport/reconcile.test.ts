import { describe, expect, test } from 'vitest'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import type { GradeRecord } from './parseGradePage.ts'
import {
  applyImport,
  compareWithRecords,
  findBlockers,
  needsAttention,
  summarizeRecords,
  type ImportDecisions,
} from './reconcile.ts'

const noResult = { status: null, date: null }
const record = (code: string, changes: Partial<GradeRecord> = {}): GradeRecord => ({
  code,
  shortName: `架空の科目${code}`,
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
const other = { arrival: 'other', earliestExamPeriod: null, availableFrom: null } as const
const decide = (changes: Partial<ImportDecisions> = {}): ImportDecisions => ({
  sides: {},
  arrivals: { ZA01: other, ZA02: other },
  removedCodes: [],
  ...changes,
})
const register = (...records: GradeRecord[]) => applyImport(emptyPlannerData, records, decide())
const passed = { status: 'passed', date: '2026-08-01' } as const
const statusOf = (data: PlannerData, code = 'ZA01') => data.subjects.find((s) => s.code === code)?.status

describe('最初の登録', () => {
  test('これから取る科目には、必要なリポートを用意する', () => {
    const data = register(record('ZA01'), record('ZA02', { credits: 4 }))
    expect(data.reports.map((r) => r.id)).toEqual(['ZA01:basic', 'ZA02:basic', 'ZA02:advanced'])
    expect(statusOf(data)).toBe('notStarted')
  })

  test('修得済みの科目には、これから出すリポートを作らない', () => {
    const data = register(record('ZA01', { grade: 'A', inetSchooling: 'passed' }))
    expect(data.reports).toEqual([])
    expect(data.subjects[0]).toMatchObject({ status: 'completed', route: 'inet' })
  })

  test('リポートの合格を引き継ぎ、試験待ちにする', () => {
    const data = register(record('ZA01', { basicReport: passed, exam: 'absent' }))
    expect(data.reports[0]).toMatchObject({ status: 'passed', passedDate: '2026-08-01' })
    expect(data.exams[0]).toMatchObject({ status: 'absent', period: null })
    expect(statusOf(data)).toBe('awaitingExam')
  })

  test('届き方で決めた最初の試験期を持つ', () => {
    const promotion = { arrival: 'promotion', earliestExamPeriod: 'exam:2027:6月期', availableFrom: null } as const
    const data = applyImport(emptyPlannerData, [record('ZA01')], decide({ arrivals: { ZA01: promotion } }))
    expect(data.subjects[0]).toMatchObject({ arrival: 'promotion', earliestExamPeriod: 'exam:2027:6月期' })
  })
})

describe('確認画面で上に出す科目', () => {
  const codesOf = (data: PlannerData, records: GradeRecord[], isFirstTime: boolean) =>
    compareWithRecords(data, records)
      .entries.filter((entry) => needsAttention(entry, isFirstTime))
      .map((entry) => entry.record.code)

  test('最初の登録では、読み取れなかった部分がある科目だけ', () => {
    const records = [record('ZA01'), record('ZA02', { issues: ['読めない'] })]
    expect(codesOf(emptyPlannerData, records, true)).toEqual(['ZA02'])
  })

  test('2回目以降は、食い違いがある科目と、届き方を選ぶ新しい科目', () => {
    const data = register(record('ZA01'), record('ZA02'))
    const records = [
      record('ZA01'),
      record('ZA02', { abolishDate: '2028-03-31' }),
      record('ZB01'),
      record('ZB02', { grade: 'A' }),
    ]
    expect(codesOf(data, records, false)).toEqual(['ZA02', 'ZB01'])
  })
})

test('成績ページと見比べるための合計を出す', () => {
  const records = [record('ZA01', { grade: 'A', credits: 4 }), record('ZA02'), record('ZA03', { credits: null })]
  expect(summarizeRecords(records)).toEqual({
    all: { subjects: 3, credits: 6 },
    finished: { subjects: 1, credits: 4 },
    unfinished: { subjects: 2, credits: 2 },
  })
})

describe('登録を止める条件', () => {
  test('単位数・区分・届き方が決まっていない', () => {
    const records = [record('ZB01', { credits: null, category: null })]
    expect(findBlockers(compareWithRecords(emptyPlannerData, records), decide())).toHaveLength(3)
    expect(() => applyImport(emptyPlannerData, records, decide())).toThrow('単位数')
  })

  test('修得済みの科目は、届き方を選ばなくてよい', () => {
    const comparison = compareWithRecords(emptyPlannerData, [record('ZB01', { grade: 'S' })])
    expect(findBlockers(comparison, decide())).toEqual([])
  })
})

describe('2回目以降の照合', () => {
  test('同じ内容を貼り直しても、何も変わらない', () => {
    const records = [
      record('ZA01', { basicReport: passed, exam: 'failed' }),
      record('ZA02', { grade: 'S', exam: 'passed' }),
    ]
    const data = register(...records)
    expect(compareWithRecords(data, records).entries.map((e) => e.kind)).toEqual(['same', 'same'])
    expect(applyImport(data, records, decide())).toEqual(data)
  })

  test('大学側に新しく載った結果を取り込む', () => {
    const data = register(record('ZA01'))
    const next = [record('ZA01', { basicReport: passed })]
    expect(compareWithRecords(data, next).entries[0]).toMatchObject({ kind: 'changed' })
    expect(statusOf(applyImport(data, next, decide()))).toBe('awaitingExam')
  })

  test('採点前で大学側に載っていない「結果待ち」は、消さずに残す', () => {
    const data = register(record('ZA01'))
    data.reports[0].status = 'awaitingResult'
    expect(compareWithRecords(data, [record('ZA01')]).entries[0].kind).toBe('same')
    const next = applyImport(data, [record('ZA01')], decide())
    expect(next.reports[0].status).toBe('awaitingResult')
    expect(statusOf(next)).toBe('awaitingResult')
  })

  test('大学側が空欄なら、アプリの合格を残す。食い違いとしては知らせる', () => {
    const data = register(record('ZA01', { basicReport: passed }))
    const { differences } = compareWithRecords(data, [record('ZA01')]).entries[0]
    expect(differences).toMatchObject([{ field: 'basicReport', defaultSide: 'app' }])
    expect(applyImport(data, [record('ZA01')], decide()).reports[0].status).toBe('passed')
  })

  test('食い違いは、自分で選んだ方を使う', () => {
    const data = register(record('ZA01', { basicReport: passed, abolishDate: '2027-03-31' }))
    const next = applyImport(
      data,
      [record('ZA01', { abolishDate: '2028-03-31' })],
      decide({ sides: { ZA01: { abolishDate: 'app', basicReport: 'university' } } }),
    )
    expect(next.subjects[0].abolishDate).toBe('2027-03-31')
    expect(next.reports[0]).toMatchObject({ status: 'notSubmitted', passedDate: null })
  })

  test('全角と半角の違いだけなら、変更とみなさない', () => {
    const data = register(record('ZA01', { shortName: '架空英語ⅠＡ' }))
    expect(compareWithRecords(data, [record('ZA01', { shortName: '架空英語IA' })]).entries[0].kind).toBe('same')
  })

  test('成績ページから消えた科目は、選んだときだけ消す', () => {
    const data = register(record('ZA01'), record('ZA02'))
    const records = [record('ZA02')]
    expect(compareWithRecords(data, records).missingSubjects.map((s) => s.code)).toEqual(['ZA01'])
    expect(applyImport(data, records, decide()).subjects).toHaveLength(2)
    const removed = applyImport(data, records, decide({ removedCodes: ['ZA01', 'ZA02'] }))
    expect(removed.subjects.map((s) => s.code)).toEqual(['ZA02'])
    expect(removed.reports.map((r) => r.subjectCode)).toEqual(['ZA02'])
  })

  test('元のデータは書き換えない', () => {
    const data = register(record('ZA01'))
    const before = structuredClone(data)
    applyImport(data, [record('ZA01', { grade: 'S', exam: 'passed', basicReport: passed })], decide())
    expect(data).toEqual(before)
  })
})
