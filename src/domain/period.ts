/** 試験期・学期の種類 */
export const periodKindLabels = {
  exam: '試験期',
  inetTerm: 'iNetの学期',
  schoolingMonth: 'スクーリングの開講月',
} as const
export type PeriodKind = keyof typeof periodKindLabels

/** 試験期・学期を見分けるID。例：'exam:2026:2月期' */
export type PeriodId = `${PeriodKind}:${number}:${string}`

/** 試験期・学期（仕様書 2.3 period） */
export interface Period {
  id: PeriodId
  kind: PeriodKind
  /** 年度（4月〜翌3月）。2027年2月期は2026年度に入る */
  fiscalYear: number
  /** 例：2月期、後学期 */
  label: string
}

/** IDは中身から決まるので、同じ試験期を何度作っても同じIDになる */
export function createPeriod(kind: PeriodKind, fiscalYear: number, label: string): Period {
  return { id: `${kind}:${fiscalYear}:${label}`, kind, fiscalYear, label }
}

/** 科目修得試験の試験期を、年度の中の順番で並べたもの */
export const examPeriodLabels = ['4月期', '6月期', '8月期', '10月期', '12月期', '2月期'] as const

/** 年度初め（4月）の進級で届いた科目が、最初に受けられる試験期（仕様書 3.11） */
export function firstExamPeriodAfterPromotion(fiscalYear: number): Period {
  return createPeriod('exam', fiscalYear, '6月期')
}

/** 画面に出す名前。2月期は年度の翌年なので、実際の年に直す。例：2027年2月期（2026年度） */
export function formatExamPeriod(period: Period): string {
  const year = period.label === '2月期' ? period.fiscalYear + 1 : period.fiscalYear
  return `${year}年${period.label}（${period.fiscalYear}年度）`
}

/** 保存してあるIDから、画面に出す名前を作る */
export function formatPeriodId(id: PeriodId): string {
  const [kind, year, label] = id.split(':')
  const fiscalYear = Number(year)
  if (kind === 'inetTerm') return `${fiscalYear}年度${label}`
  if (kind === 'schoolingMonth') {
    // 1〜3月は年度の翌年
    return `${Number.parseInt(label, 10) <= 3 ? fiscalYear + 1 : fiscalYear}年${label}`
  }
  return formatExamPeriod(createPeriod(kind as PeriodKind, fiscalYear, label))
}

/** 試験期・学期の年度。例：'exam:2026:2月期' は2026 */
export const fiscalYearOfPeriod = (id: PeriodId): number => Number(id.split(':')[1])
