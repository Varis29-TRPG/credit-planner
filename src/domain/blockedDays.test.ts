import { expect, test } from 'vitest'
import {
  addBlockedDay,
  countStudyDays,
  findRangeProblem,
  firstStudyDay,
  mergeRanges,
  removeBlockedDay,
} from './blockedDays.ts'
import { emptyPlannerData } from './plannerData.ts'

const trip = { start: '2027-01-05', end: '2027-01-07' } as const

test('勉強できる日を、両端を含めて数える', () => {
  expect(countStudyDays([], '2027-01-01', '2027-01-10')).toBe(10)
  expect(countStudyDays([trip], '2027-01-01', '2027-01-10')).toBe(7)
  expect(countStudyDays([trip], '2027-01-06', '2027-01-08')).toBe(1)
  expect(countStudyDays([trip], '2027-01-08', '2027-01-10')).toBe(3)
  expect(countStudyDays([trip], '2027-01-10', '2027-01-09')).toBe(0)
})

test('重なった期間をまとめ、離れた期間は分けたままにする', () => {
  const inside = { start: '2027-01-06', end: '2027-01-06' } as const
  const across = { start: '2027-01-07', end: '2027-01-09' } as const
  const apart = { start: '2027-02-01', end: '2027-02-01' } as const
  const ranges = [apart, across, trip, inside]
  expect(mergeRanges(ranges)).toEqual([{ start: '2027-01-05', end: '2027-01-09' }, apart])
  expect(ranges[2]).toEqual({ start: '2027-01-05', end: '2027-01-07' })
})

test('最初の勉強できる日を探す', () => {
  expect(firstStudyDay([trip], '2027-01-05', '2027-01-10')).toBe('2027-01-08')
  expect(firstStudyDay([trip], '2027-01-05', '2027-01-07')).toBeNull()
})

test.each([
  [null, null, '日付を入れて'],
  ['2027-01-05', '2027-01-04', '前になっています'],
  ['2027-01-01', '2028-01-02', '1年分まで'],
] as const)('登録できない期間：%s〜%s', (start, end, expected) => {
  expect(findRangeProblem(start, end)).toContain(expected)
})

test('早い順に並べて登録し、消せる', () => {
  const first = addBlockedDay(emptyPlannerData, { id: 'b', ...trip, memo: '旅行' })
  const both = addBlockedDay(first, { id: 'a', start: '2027-01-01', end: '2027-01-01', memo: '' })
  expect(both.blockedDays.map((day) => day.id)).toEqual(['a', 'b'])
  expect(removeBlockedDay(both, 'a')).toEqual(first)
  expect(() => addBlockedDay(first, { id: 'c', start: trip.end, end: trip.start, memo: '' })).toThrow('前になって')
})
