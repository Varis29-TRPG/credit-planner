import { describe, expect, test } from 'vitest'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import type { GradeRecord } from '../gradeImport/parseGradePage.ts'
import { applyImport } from '../gradeImport/reconcile.ts'
import { sampleSyllabus } from './sampleSyllabus.ts'
import { findSyllabusProblems, importSyllabus } from './studyTasks.ts'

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
const other = { arrival: 'other', earliestExamPeriod: null, availableFrom: null } as const
const register = (data: PlannerData, ...records: GradeRecord[]) =>
  applyImport(data, records, {
    sides: {},
    arrivals: Object.fromEntries(records.map((r) => [r.code, other])),
    removedCodes: [],
  })
const setUp = (...records: GradeRecord[]) =>
  importSyllabus(register(emptyPlannerData, ...records), sampleSyllabus)
const tasksOf = (data: PlannerData, code: string) =>
  data.tasks.filter((t) => t.subjectCode === code).map((t) => [t.title, t.status])

describe('作業リストを作る', () => {
  test('シラバスの区切りごとに読む作業を作り、リポートと試験を続ける', () => {
    expect(tasksOf(setUp(record('ZB02')), 'ZB02')).toEqual([
      ['プロローグ・1章を読む', 'notStarted'],
      ['2・3章を読む', 'notStarted'],
      ['基本リポートを書く', 'notStarted'],
      ['科目修得試験を受ける', 'notStarted'],
    ])
  })

  test('区切りがない科目は4つに分ける。4単位で基本だけ合格なら、応用から残る', () => {
    expect(tasksOf(setUp(record('ZB01', { credits: 4, basicReport: passed })), 'ZB01')).toEqual([
      ['テキストを読む（1/4）', 'done'],
      ['テキストを読む（2/4）', 'done'],
      ['テキストを読む（3/4）', 'done'],
      ['テキストを読む（4/4）', 'done'],
      ['基本リポートを書く', 'done'],
      ['応用リポートを書く', 'notStarted'],
      ['科目修得試験を受ける', 'notStarted'],
    ])
  })

  test('いつ終えたか分からない作業は、完了日を空にする', () => {
    const { tasks } = setUp(record('ZB02', { basicReport: passed }))
    expect(tasks.filter((t) => t.status === 'done').every((t) => t.doneDate === null)).toBe(true)
  })

  test('修得済みの科目には作らない', () => {
    expect(setUp(record('ZB02', { grade: 'A', exam: 'passed' })).tasks).toEqual([])
  })

  test('シラバスを先に読み込んでも、科目を登録したときに作られる', () => {
    const data = register(importSyllabus(emptyPlannerData, sampleSyllabus), record('ZB02'))
    expect(data).toEqual({ ...setUp(record('ZB02')) })
  })
})

test('正式名と、リポートごとの形式を反映する。解答選択式はWeb提出にする', () => {
  const data = setUp(record('ZB01', { credits: 4 }))
  expect(data.subjects[0]).toMatchObject({ name: '架空の経営入門', shortName: '略称ZB01' })
  expect(data.reports).toMatchObject([
    { type: 'basic', format: 'multipleChoice', submitMethod: 'web' },
    { type: 'advanced', format: 'essay', submitMethod: 'unset' },
  ])
})

describe('読み込み直し', () => {
  const changed = sampleSyllabus.map((entry) => ({ ...entry, readingSteps: ['全体'] }))

  test('同じファイルを読み込み直しても、何も変わらない', () => {
    const data = setUp(record('ZB01', { credits: 4, basicReport: passed }), record('ZB02'))
    expect(importSyllabus(data, sampleSyllabus)).toEqual(data)
  })

  test('手を付けていない科目は作り直し、始めた科目の記録は残す', () => {
    const data = setUp(record('ZB02'), record('ZB03'))
    data.tasks.find((t) => t.subjectCode === 'ZB03')!.status = 'inProgress'
    const next = importSyllabus(data, changed)
    expect(tasksOf(next, 'ZB02')[0]).toEqual(['全体を読む', 'notStarted'])
    expect(tasksOf(next, 'ZB03')).toEqual(tasksOf(data, 'ZB03'))
  })

  test('シラバスの科目名の間違いを直すと、科目にも反映する', () => {
    const fixed = sampleSyllabus.map((entry) => ({ ...entry, name: `${entry.name}（改）` }))
    expect(importSyllabus(setUp(record('ZB02')), fixed).subjects[0].name).toBe('架空の会計学（改）')
  })

  test('手で直した正式名は上書きしない', () => {
    const data = setUp(record('ZB02'))
    data.subjects[0].name = '自分で直した名前'
    expect(importSyllabus(data, sampleSyllabus).subjects[0].name).toBe('自分で直した名前')
  })
})

test('始めた科目のリポートが成績ページで合格になったら、その作業を完了にする', () => {
  const data = setUp(record('ZB02'))
  data.tasks[0].status = 'inProgress'
  const next = register(data, record('ZB02', { basicReport: passed }))
  expect(tasksOf(next, 'ZB02').map(([, status]) => status)).toEqual(['done', 'done', 'done', 'notStarted'])
})

test('シラバスにない科目と、単位数の違いを知らせる', () => {
  const problems = findSyllabusProblems(setUp(record('ZB01'), record('ZX99'), record('ZX98', { grade: 'A' })))
  expect(problems).toHaveLength(2)
  expect(problems.join()).toContain('単位数')
  expect(problems.join()).toContain('ZX99')
})
