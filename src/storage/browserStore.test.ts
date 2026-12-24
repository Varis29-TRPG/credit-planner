import { expect, test } from 'vitest'
import { emptyPlannerData } from '../domain/plannerData.ts'
import { createBrowserStore } from './browserStore.ts'

function fakeStorage(initial: string | null = null) {
  let value = initial
  return { getItem: () => value, setItem: (_key: string, next: string) => void (value = next) }
}

test('何も保存していなければ、空の記録を返す', async () => {
  expect(await createBrowserStore(fakeStorage()).load()).toEqual(emptyPlannerData)
})

test('保存した記録を、そのまま読み込める', async () => {
  const store = createBrowserStore(fakeStorage())
  const data = {
    ...emptyPlannerData,
    exams: [{ id: 'x', subjectCode: 'ZA01', kind: 'creditExam', period: null, status: 'passed' } as const],
  }
  await store.save(data)
  expect(await store.load()).toEqual(data)
})

test('前の版で保存した記録は、中身を残したまま今の形に直す', async () => {
  const subjects = [{ code: 'ZA01' }]
  const old = JSON.stringify({ version: 1, subjects, reports: [], exams: [] })
  expect(await createBrowserStore(fakeStorage(old)).load()).toEqual({
    ...emptyPlannerData,
    subjects: [{ code: 'ZA01', statusFixed: false, tasksEdited: false, completionMark: null }],
  })
})

test('版5の作業から、使わなくなった予定日を外して引き継ぐ', async () => {
  const tasks = [{ id: 'a', status: 'inProgress', plannedDate: null }]
  const old = JSON.stringify({ ...emptyPlannerData, version: 5, tasks })
  expect(await createBrowserStore(fakeStorage(old)).load()).toEqual({
    ...emptyPlannerData,
    tasks: [{ id: 'a', status: 'inProgress', postponedOn: null }],
  })
})

test('版6の記録に、勉強できない日の入れ物を足す', async () => {
  const old = JSON.stringify({ ...emptyPlannerData, version: 6, blockedDays: undefined })
  expect(await createBrowserStore(fakeStorage(old)).load()).toEqual(emptyPlannerData)
})

test('版3で保存したシラバスも、中身を残したまま引き継ぐ', async () => {
  const old = JSON.stringify({ ...emptyPlannerData, version: 3, enrollment: undefined, syllabus: [{ code: 'ZA01' }] })
  expect(await createBrowserStore(fakeStorage(old)).load()).toEqual({
    ...emptyPlannerData,
    syllabus: [{ code: 'ZA01', category: null, yearLevel: null, courses: [] }],
  })
})

test('版9の記録には、覚えた書き方と予定の割り当てを足して読む', async () => {
  const old = JSON.stringify({ ...emptyPlannerData, version: 9, learnedPatterns: undefined, eventAssignments: undefined })
  expect(await createBrowserStore(fakeStorage(old)).load()).toEqual(emptyPlannerData)
})

test('版10の予定から、使わなくなった印を外して読む', async () => {
  const old = JSON.stringify({ ...emptyPlannerData, version: 10, calendarChanges: undefined, calendarEvents: [{ id: 'a', changed: false }] })
  expect(await createBrowserStore(fakeStorage(old)).load()).toEqual({ ...emptyPlannerData, calendarEvents: [{ id: 'a' }] })
})

test('版11の記録には日程表を足し、変更の知らせはカレンダーどうしを比べたものとして読む', async () => {
  const old = JSON.stringify({ ...emptyPlannerData, version: 11, examSchedules: undefined, calendarChanges: [{ eventId: 'a' }] })
  expect(await createBrowserStore(fakeStorage(old)).load()).toEqual({
    ...emptyPlannerData,
    calendarChanges: [{ eventId: 'a', fromSchedule: false }],
  })
})

test('このアプリより新しい形の記録は、更新するように知らせて止まる', async () => {
  await expect(createBrowserStore(fakeStorage('{"version":99}')).load()).rejects.toThrow('新しい版に更新')
})

test.each(['{こわれた', 'null', '{"version":99}', '{"version":1,"subjects":[]}'])(
  '読めない記録は、空とみなさずにエラーにする：%s',
  async (text) => {
    await expect(createBrowserStore(fakeStorage(text)).load()).rejects.toThrow('読み込めません')
  },
)
