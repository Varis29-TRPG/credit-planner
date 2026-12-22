/** シラバスのデータのファイルを読む。手やAIで作るファイルなので、形を細かく確かめる */
import {
  availableRouteLabels,
  reportFormatLabels,
  subjectCategoryLabels,
  type SyllabusEntry,
} from '../domain/university.ts'

export type SyllabusResult = { ok: true; entries: SyllabusEntry[] } | { ok: false; errors: string[] }

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value: unknown): value is string => typeof value === 'string'
const isFilled = (value: unknown): value is string => isText(value) && value.trim() !== ''
const isFormat = (value: unknown) => isText(value) && Object.hasOwn(reportFormatLabels, value)

function findProblems(entry: Record<string, unknown>): string[] {
  const { textbook, readingSteps, reportFormats, routes, credits, category, yearLevel } = entry
  const checks: [boolean, string][] = [
    [Number.isInteger(entry.fiscalYear), '年度（fiscalYear）'],
    [isFilled(entry.code), '科目コード（code）'],
    [isFilled(entry.name), '科目名（name）'],
    [credits === 1 || credits === 2 || credits === 4, '単位数（credits）'],
    [
      // 著者がいない教材もあるので、著者と出版社は空でもよい
      isObject(textbook) &&
        isFilled(textbook.title) &&
        isText(textbook.author) &&
        isText(textbook.publisher),
      '教材（textbook）',
    ],
    [Array.isArray(readingSteps) && readingSteps.every(isFilled), 'テキストの区切り（readingSteps）'],
    [
      isObject(reportFormats) &&
        isFormat(reportFormats.basic) &&
        (credits === 4 ? isFormat(reportFormats.advanced) : reportFormats.advanced === null),
      'リポートの形式（reportFormats）',
    ],
    [
      Array.isArray(routes) &&
        routes.length > 0 &&
        routes.every((route) => isText(route) && Object.hasOwn(availableRouteLabels, route)),
      '選べる取り方（routes）',
    ],
    [isText(category) && Object.hasOwn(subjectCategoryLabels, category), '区分（category）'],
    [yearLevel === null || [1, 2, 3, 4].includes(yearLevel as number), '配当年次（yearLevel）'],
    [Array.isArray(entry.courses) && entry.courses.every(isFilled), 'コース（courses）'],
  ]
  return checks.filter(([isValid]) => !isValid).map(([, name]) => name)
}

export function parseSyllabus(text: string): SyllabusResult {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { ok: false, errors: ['ファイルの形式が正しくありません（JSONとして読めません）'] }
  }
  if (!Array.isArray(value) || value.length === 0) {
    return { ok: false, errors: ['科目が1つも入っていません'] }
  }
  const errors: string[] = []
  const keys = new Set<string>()
  value.forEach((entry: unknown, index) => {
    const label = isObject(entry) && isFilled(entry.code) ? entry.code : `${index + 1}番目の科目`
    const problems = isObject(entry) ? findProblems(entry) : ['科目の形']
    if (problems.length > 0) errors.push(`${label}：${problems.join('、')}が正しくありません`)
    if (isObject(entry)) {
      const key = `${String(entry.fiscalYear)}:${String(entry.code)}`
      if (keys.has(key)) errors.push(`${label}：同じ年度の同じ科目が2回入っています`)
      keys.add(key)
    }
  })
  return errors.length > 0 ? { ok: false, errors } : { ok: true, entries: value as SyllabusEntry[] }
}
