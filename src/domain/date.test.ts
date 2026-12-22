import { describe, expect, test } from 'vitest'
import { fiscalYearOf, isDateString, toDateString, todayInJapan } from './date.ts'

describe('日付の確認', () => {
  test.each(['2027-03-31', '2028-02-29'])('実際にある日付を受け取る：%s', (value) => {
    expect(isDateString(value)).toBe(true)
    expect(toDateString(value)).toBe(value)
  })

  test.each([
    ['ない日付', '2027-02-30'],
    ['うるう年ではない年の2月29日', '2027-02-29'],
    ['ない月', '2027-13-01'],
    ['0が付いていない', '2027-3-31'],
    ['区切りがない', '20270331'],
    ['時刻が付いている', '2027-03-31T00:00:00Z'],
    ['空', ''],
  ])('日付でないものは断る：%s', (_reason, value) => {
    expect(isDateString(value)).toBe(false)
  })

  test('日付でないときは、元の文字が分かるエラーにする', () => {
    expect(() => toDateString('2027-02-30')).toThrow('2027-02-30')
  })
})

test.each([
  ['日本では、もう次の日', '2026-12-22T15:00:00Z', '2026-12-23'],
  ['日本でも、まだ同じ日', '2026-12-22T14:59:59Z', '2026-12-22'],
])('今日を日本時間で数える：%s', (_name, now, expected) => {
  expect(todayInJapan(new Date(now))).toBe(expected)
})

test.each([
  ['2026-04-01', 2026],
  ['2027-03-31', 2026],
  ['2027-04-01', 2027],
] as const)('年度は4月に変わる：%s', (date, expected) => {
  expect(fiscalYearOf(date)).toBe(expected)
})
