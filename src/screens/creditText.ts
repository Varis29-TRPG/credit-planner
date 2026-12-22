import type { CreditSummary } from '../domain/subjectSummary.ts'

/** 単位の進み具合の要約 */
export function describeTarget(summary: CreditSummary, fiscalYear: number, target?: number): string {
  if (target === undefined) return `${fiscalYear}年度の目標単位は、まだ決めていません。`
  const left = target - summary.earnedThisYear
  const rest = left > 0 ? `目標まであと${left}単位` : '目標を達成しています'
  return `${fiscalYear}年度：目標${target}単位のうち、修得したのは${summary.earnedThisYear}単位（${rest}）`
}
