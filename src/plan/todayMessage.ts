/** 「今日」の画面の一番上に出す文（仕様書 S-01） */
import type { DateString } from '../domain/date.ts'
import type { StudyPlan } from './studyPlan.ts'

export interface TodayMessage {
  /** 見出し。[ふつうの文字, 目立たせる文字, ふつうの文字] */
  headline: [before: string, highlight: string, after: string]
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
    // 多い日や、ほかに手続きがある日に「だけ」と言わない
    const isLight = left <= 3 && due.length === 0
    return {
      headline:
        left < tasks.length
          ? ['', `あと${left}つ`, 'で終わり。']
          : ['今日は', `この${left}つ`, isLight ? 'だけ。' : '。'],
      notes: ['締切と残りの量から、アプリが決めました。', ...check, ...due],
    }
  }
  if (tasks.length > 0) {
    const isAllDone = tasks.every(({ status }) => status === 'done')
    if (!isAllDone) {
      return {
        headline: ['今日は、', 'ここまで。', ''],
        notes: ['残りは、明日からの計画に入れ直しました。', ...check, ...due],
      }
    }
    const outlook =
      plan.problems.length === 0
        ? '計画どおりに進んでいます。'
        : '余裕は少なめですが、締切には間に合う見込みです。'
    return {
      headline: ['今日の分は、', 'これで終わり。', ''],
      notes: [...(isUrgent ? check : [outlook]), ...due],
    }
  }
  if (!hasSubjects) {
    return {
      headline: ['まずは、', '科目の登録', 'から。'],
      notes: ['「成績の取り込み」で登録すると、今日やることをアプリが決めます。', ...due],
    }
  }
  if (isUrgent) {
    return { headline: ['今日の作業を、', '決められません。', ''], notes: [...check, ...due] }
  }
  if (plan.isBlockedToday) {
    return {
      headline: ['今日は、', '勉強しない日。', ''],
      notes: ['勉強できない日として登録してあります。', ...due],
    }
  }
  return {
    headline: ['今日の作業は、', 'ありません。', ''],
    notes: ['計画に、今日始められる作業が入っていません。', ...due],
  }
}
