import { describe, expect, test } from 'vitest'
import type { StudyTask } from '../domain/records.ts'
import type { PlanProblem, TodayTask } from './studyPlan.ts'
import { describeToday } from './todayMessage.ts'

const today = '2026-12-24'
const make = (status: StudyTask['status'], postponedOn: StudyTask['postponedOn'] = null) =>
  ({ task: { status, postponedOn } }) as TodayTask
const [open, done, later] = [make('notStarted'), make('done'), make('inProgress', today)]
const problem = (level: PlanProblem['level']): PlanProblem => ({ level, subjectCode: 'ZA01', message: '' })

function say(
  tasks: TodayTask[],
  { problems = [] as PlanProblem[], isBlockedToday = false, hasSubjects = true, due = 0 } = {},
) {
  const plan = { today: tasks, problems, isBlockedToday }
  const { status, notes } = describeToday(plan, { today, hasSubjects, dueProcedureCount: due })
  return [status, ...notes].join('／')
}

test('残りの数を出す。前の日にやめた作業は、今日の分に数える', () => {
  expect(say([open, open])).toBe('残り2つ／締切と残りの量から自動で選んでいます。')
  expect(say([open, done, later])).toContain('残り1つ')
  expect(say([make('inProgress', '2026-12-23')])).toContain('残り1つ')
})

test('今日までの手続きがあれば、一緒に知らせる', () => {
  expect(say([open], { due: 1 })).toMatch(/^残り1つ.*今日までの手続きが1つあります/)
  expect(say([], { due: 2 })).toContain('今日までの手続きが2つあります')
})

test('終わったとき', () => {
  expect(say([done])).toBe('全部終わりました／計画どおりに進んでいます。')
  expect(say([done], { problems: [problem('info')] })).toContain('間に合う見込み')
  expect(say([done, later])).toBe('残りは明日以降に回しました')
})

test('作業がないとき', () => {
  expect(say([], { hasSubjects: false })).toContain('まだ科目がありません')
  expect(say([], { isBlockedToday: true })).toContain('勉強しない日')
  expect(say([])).toBe('今日の作業はありません')
})

describe('計画に問題があれば、どの場面でも知らせ、安心できる文は出さない', () => {
  test.each([[[open]], [[done]], [[done, later]], [[]]])('%#', (tasks) => {
    const text = say(tasks, { problems: [problem('urgent')], isBlockedToday: tasks.length === 0 })
    expect(text).toContain('計画に問題があります')
    expect(text).not.toMatch(/計画どおり|間に合う見込み/)
  })
})
