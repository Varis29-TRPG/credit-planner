import { expect, test } from 'vitest'
import { createPeriod, firstExamPeriodAfterPromotion, formatExamPeriod, formatPeriodId } from './period.ts'

test('同じ試験期は、いつ作っても同じIDになる', () => {
  expect(createPeriod('exam', 2026, '2月期')).toEqual(createPeriod('exam', 2026, '2月期'))
})

test('年度・種類・名前のどれかが違えば、別のIDになる', () => {
  const ids = [
    createPeriod('exam', 2026, '2月期'),
    createPeriod('exam', 2027, '2月期'),
    createPeriod('exam', 2026, '4月期'),
    createPeriod('schoolingMonth', 2026, '2月期'),
  ].map((period) => period.id)
  expect(new Set(ids).size).toBe(ids.length)
})

test('年度初めの進級で届いた科目は、その年度の6月期から受けられる', () => {
  expect(firstExamPeriodAfterPromotion(2027)).toEqual(createPeriod('exam', 2027, '6月期'))
})

test('学期と開講月の名前', () => {
  expect(formatPeriodId('inetTerm:2026:後学期')).toBe('2026年度後学期')
  expect(formatPeriodId('schoolingMonth:2026:2月開講')).toBe('2027年2月開講')
  expect(formatPeriodId('schoolingMonth:2026:11月開講')).toBe('2026年11月開講')
})

test('2月期は、年度の翌年の2月として表示する', () => {
  expect(formatPeriodId(createPeriod('exam', 2026, '2月期').id)).toBe('2027年2月期（2026年度）')
  expect(formatExamPeriod(createPeriod('exam', 2026, '2月期'))).toBe('2027年2月期（2026年度）')
  expect(formatExamPeriod(createPeriod('exam', 2026, '4月期'))).toBe('2026年4月期（2026年度）')
})
