import { describe, expect, test } from 'vitest'
import type { DateString } from '../domain/date.ts'
import { schedule, type ScheduleItem } from './schedule.ts'

const today = '2027-01-01'
const items = (name: string, count: number, goal: DateString, changes: Partial<ScheduleItem> = {}) =>
  Array.from({ length: count }, (_, i): ScheduleItem => ({
    id: `${name}${i + 1}`,
    goal,
    availableFrom: today,
    weight: 0.5,
    ...changes,
  }))
/** 日ごとに、その日の作業を並べる */
function byDay(list: ScheduleItem[], dailyMax = 4) {
  const days: Record<string, string[]> = {}
  for (const [id, date] of schedule(list, today, dailyMax)) (days[date.slice(5)] ??= []).push(id)
  return days
}

describe('1日に出す数', () => {
  test('余裕があっても、毎日1つは出す', () => {
    expect(byDay(items('a', 3, '2027-02-01'))).toEqual({ '01-01': ['a1'], '01-02': ['a2'], '01-03': ['a3'] })
  })

  test('1つでは足りなければ、目標日までに均等に増やす', () => {
    expect(byDay(items('a', 6, '2027-01-03'))).toEqual({
      '01-01': ['a1', 'a2'],
      '01-02': ['a3', 'a4'],
      '01-03': ['a5', 'a6'],
    })
  })

  test('遠い締切に作業が多いときは、近い締切が終わる前から多めに出す', () => {
    const days = byDay([...items('near', 2, '2027-01-02'), ...items('far', 6, '2027-01-04')])
    expect(Object.values(days).map((ids) => ids.length)).toEqual([2, 2, 2, 2])
    expect(days['01-01']).toEqual(['near1', 'near2'])
  })

  test('重さの上限を超えない。ちょうど上限までは出す', () => {
    const days = byDay(items('a', 6, '2027-01-01', { weight: 0.4 }), 1.2)
    expect(Object.values(days).map((ids) => ids.length)).toEqual([3, 3])
  })

  test('1つで上限を超える作業も、1つなら出す', () => {
    expect(byDay(items('a', 2, '2027-01-01', { weight: 9 }))).toEqual({ '01-01': ['a1'], '01-02': ['a2'] })
  })
})

test('目標日が近い科目から出し、科目の中の順番は変えない', () => {
  const days = byDay([...items('far', 2, '2027-03-01'), ...items('near', 2, '2027-02-01')])
  expect(Object.values(days).flat()).toEqual(['near1', 'near2', 'far1', 'far2'])
})

test('始められる日より前には出さない', () => {
  const later = items('later', 1, '2027-01-10', { availableFrom: '2027-01-05' })
  expect(byDay([...later, ...items('now', 1, '2027-02-01')])).toEqual({ '01-01': ['now1'], '01-05': ['later1'] })
})

test('目標日を過ぎていても、すべての作業に日付が付く', () => {
  expect(schedule(items('a', 20, '2026-12-01'), today, 4).size).toBe(20)
})

describe('勉強できない日', () => {
  const byDayWith = (list: ScheduleItem[], blocked: { start: DateString; end: DateString }[]) => {
    const days: Record<string, string[]> = {}
    for (const [id, date] of schedule(list, today, 4, blocked)) (days[date.slice(5)] ??= []).push(id)
    return days
  }

  test('その日を飛ばし、残りの日に増やして間に合わせる', () => {
    const blocked = [{ start: '2027-01-02', end: '2027-01-03' }] as const
    expect(byDayWith(items('a', 4, '2027-01-04'), [...blocked])).toEqual({
      '01-01': ['a1', 'a2'],
      '01-04': ['a3', 'a4'],
    })
  })

  test('重なった期間を登録しても、日数を二重に引かない', () => {
    const once = byDayWith(items('a', 9, '2027-01-10'), [{ start: '2027-01-02', end: '2027-01-05' }])
    const twice = byDayWith(items('a', 9, '2027-01-10'), [
      { start: '2027-01-04', end: '2027-01-05' },
      { start: '2027-01-02', end: '2027-01-05' },
    ])
    expect(twice).toEqual(once)
  })

  test('最初の日が勉強できない日なら、次の日から始める', () => {
    expect(Object.keys(byDayWith(items('a', 1, '2027-02-01'), [{ start: today, end: today }]))).toEqual(['01-02'])
  })
})
