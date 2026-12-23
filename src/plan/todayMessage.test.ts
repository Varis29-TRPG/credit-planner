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
  const { headline, notes } = describeToday(plan, { today, hasSubjects, dueProcedureCount: due })
  return `${headline.join('')}${notes.join('')}`
}

test('残りの数を出す。前の日にやめた作業は、今日の分に数える', () => {
  expect(say([open, open])).toBe('今日はこの2つだけ。締切と残りの量から、アプリが決めました。')
  expect(say([open, done, later])).toContain('あと1つで終わり。')
  expect(say([make('inProgress', '2026-12-23')])).toContain('この1つだけ')
})

test('多い日や、今日までの手続きがある日は「だけ」と言わない', () => {
  expect(say([open, open, open, open])).toContain('今日はこの4つ。')
  expect(say([open], { due: 1 })).toMatch(/^今日はこの1つ。.*今日までの手続きが1つあります/)
})

test('終わったとき', () => {
  expect(say([done])).toBe('今日の分は、これで終わり。計画どおりに進んでいます。')
  expect(say([done], { problems: [problem('info')] })).toContain('間に合う見込み')
  expect(say([done, later])).toContain('今日は、ここまで。残りは、明日から')
})

test('作業がないとき', () => {
  expect(say([], { hasSubjects: false })).toContain('科目の登録から')
  expect(say([], { isBlockedToday: true })).toContain('勉強しない日')
  expect(say([])).toContain('今日の作業は、ありません')
})

describe('計画に問題があれば、どの場面でも知らせ、安心できる文は出さない', () => {
  test.each([[[open]], [[done]], [[done, later]], [[]]])('%#', (tasks) => {
    const text = say(tasks, { problems: [problem('urgent')], isBlockedToday: tasks.length === 0 })
    expect(text).toContain('計画に問題があります')
    expect(text).not.toMatch(/計画どおり|間に合う見込み/)
  })
})
