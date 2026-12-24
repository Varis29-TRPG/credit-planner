/** 「今日」の画面で、見出しの下に出す文（仕様書 S-01） */
import type { DateString } from '../domain/date.ts'
import type { StudyPlan } from './studyPlan.ts'

export interface TodayMessage {
  /** 今の状況。目立たせて出す */
  status: string
  notes: string[]
}

interface Situation {
  today: DateString
  hasSubjects: boolean
  /** 今日が締切か、締切を過ぎた手続きの数 */
  dueProcedureCount: number
}

export function describeToday(
  plan: Pick<StudyPlan, 'today' | 'problems' | 'isBlockedToday'>,
  { today, hasSubjects, dueProcedureCount }: Situation,
): TodayMessage {
  const tasks = plan.today.map(({ task }) => task)
  const left = tasks.filter((task) => task.status !== 'done' && task.postponedOn !== today).length
  const isUrgent = plan.problems.some(({ level }) => level === 'urgent')
  const due =
    dueProcedureCount > 0 ? [`ほかに、今日までの手続きが${dueProcedureCount}つあります。`] : []
  // 計画に問題があるのに、安心できる文だけを出さない（N-09）
  const check = isUrgent ? ['計画に問題があります。下のお知らせを確かめてください。'] : []

  if (left > 0) {
    return {
      status: `残り${left}つ`,
      notes: ['締切と残りの量から自動で選んでいます。', ...check, ...due],
    }
  }
  if (tasks.length > 0) {
    const isAllDone = tasks.every(({ status }) => status === 'done')
    if (!isAllDone) {
      return {
        status: '残りは明日以降に回しました',
        notes: [...check, ...due],
      }
    }
    const outlook =
      plan.problems.length === 0
        ? '計画どおりに進んでいます。'
        : '余裕は少なめですが、締切には間に合う見込みです。'
    return {
      status: '全部終わりました',
      notes: [...(isUrgent ? check : [outlook]), ...due],
    }
  }
  if (!hasSubjects) {
    return {
      status: 'まだ科目がありません',
      notes: ['「成績の取り込み」で科目を登録すると、ここに出ます。', ...due],
    }
  }
  if (isUrgent) {
    return { status: '今日の作業を決められません', notes: [...check, ...due] }
  }
  if (plan.isBlockedToday) {
    return {
      status: '今日は勉強しない日です',
      notes: due,
    }
  }
  return {
    status: '今日の作業はありません',
    notes: due,
  }
}
