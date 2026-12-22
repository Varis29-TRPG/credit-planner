import { expect, test } from 'vitest'
import { defaultSettings, defaultVideoCount, priorityLabels } from './settings.ts'

test('初期値が仕様書（2.3 設定、3.4、3.6）のとおり', () => {
  expect(defaultSettings).toMatchObject({
    targetCredits: { 2026: 30 },
    priorityOrder: ['nearDeadline', 'awaitingExam', 'rest'],
    bufferDays: 7,
    dailyMaxCredits: 4,
    readingParts: 4,
    reportReturnDays: { multipleChoice: 7, essay: 21 },
  })
  expect(defaultVideoCount).toBe(13)
})

test('優先順に、すべての基準が1回ずつ入っている', () => {
  expect([...defaultSettings.priorityOrder].sort()).toEqual(Object.keys(priorityLabels).sort())
})
