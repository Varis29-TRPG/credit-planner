import { expect, test } from 'vitest'
import { parseSyllabus } from './parseSyllabus.ts'
import { sampleSyllabus } from './sampleSyllabus.ts'

const [entry] = sampleSyllabus

test('正しいファイルを読む', () => {
  expect(parseSyllabus(JSON.stringify(sampleSyllabus))).toEqual({ ok: true, entries: sampleSyllabus })
})

test.each<[string, unknown, string]>([
  ['JSONではない', undefined, 'JSON'],
  ['空の一覧', [], '1つも'],
  ['一覧ではない', { entry }, '1つも'],
  ['科目の形ではない', ['文字'], '1番目の科目'],
  ['単位数が3', [{ ...entry, credits: 3 }], 'ZB01：単位数'],
  ['4単位なのに応用リポートの形式がない', [{ ...entry, reportFormats: { basic: 'essay', advanced: null } }], 'リポートの形式'],
  ['知らない取り方', [{ ...entry, routes: ['radio'] }], '選べる取り方'],
  ['教材名が空', [{ ...entry, textbook: { ...entry.textbook, title: '' } }], '教材'],
  ['配当年次が文字', [{ ...entry, yearLevel: '3年次' }], '配当年次'],
  ['区分がない', [{ ...entry, category: null }], '区分'],
  ['同じ科目が2回', [entry, entry], '2回'],
])('おかしいファイルは、理由を知らせて読まない：%s', (_name, value, expected) => {
  const result = parseSyllabus(value === undefined ? 'こわれた' : JSON.stringify(value))
  expect(!result.ok && result.errors.join('\n')).toContain(expected)
})
