/** 成績閲覧ページの表を読み取る（仕様書 3.10） */
import { isDateString, type DateString } from '../domain/date.ts'
import type { Grade } from '../domain/records.ts'
import type { ExamResult } from '../domain/subjectEdit.ts'
import { normalizeText } from '../domain/text.ts'
import type { Credits, SubjectCategory } from '../domain/university.ts'
import type { GradeRow } from './gradeRows.ts'

export interface ReportResult {
  status: 'passed' | 'failed' | null
  /** 基準日 */
  date: DateString | null
}

/** 成績ページの1科目分。読めない・空欄の項目は null */
export interface GradeRecord {
  code: string
  shortName: string
  credits: Credits | null
  category: SubjectCategory | null
  abolishDate: DateString | null
  grade: Grade | null
  basicReport: ReportResult
  advancedReport: ReportResult
  exam: ExamResult | null
  /** 面接（オンライン・通学スクーリング） */
  liveSchooling: ExamResult | null
  /** メディア（iNetスクーリング） */
  inetSchooling: ExamResult | null
  /** 読み取れなかった内容。画面に必ず出す（N-09） */
  issues: string[]
}

export type ParseResult =
  | { ok: true; records: GradeRecord[]; issues: string[] }
  | { ok: false; message: string }

const columnPatterns = {
  name: /科目名/,
  abolishDate: /廃止/,
  code: /科目C|科目コード/,
  earned: /修得単位/,
  grade: /評価/,
  basicReport: /基本リ/,
  advancedReport: /応用リ/,
  exam: /試験/,
  liveSchooling: /面接/,
  broadcast: /放送/,
  inetSchooling: /メディア/,
} as const
type ColumnKey = keyof typeof columnPatterns
type Columns = Record<ColumnKey, number>

const columnNames: Record<ColumnKey, string> = {
  name: '授業科目名',
  abolishDate: '科目廃止（予定）日',
  code: '科目C',
  earned: '修得単位',
  grade: '評価',
  basicReport: '基本リ',
  advancedReport: '応用リ',
  exam: '試験',
  liveSchooling: '面接',
  broadcast: '放送',
  inetSchooling: 'メディア',
}
const columnKeys = Object.keys(columnPatterns) as ColumnKey[]

const codePattern = /^[A-Z]{2}\d{2}$/
const categories: Record<string, SubjectCategory> = {
  基礎教育科目: 'basic',
  専門教育科目: 'specialized',
}
const grades: Record<string, Grade> = { S: 'S', A: 'A', B: 'B', C: 'C', 認: 'recognized' }
const results: Record<string, ExamResult> = { 合格: 'passed', 不合格: 'failed', 欠席: 'absent' }

const isCode = (line: string) => codePattern.test(normalizeText(line))

/** 見出しの行から、項目ごとの列の位置を調べる。1つに決まらない項目は missing に入れる */
function findColumns(header: GradeRow): { columns: Columns; missing: ColumnKey[] } {
  const names = header.cells.map((lines) => normalizeText(lines.join('')))
  const missing: ColumnKey[] = []
  const columns = Object.fromEntries(
    columnKeys.map((key) => {
      const found = names.flatMap((name, x) => (columnPatterns[key].test(name) ? [x] : []))
      if (found.length !== 1) missing.push(key)
      return [key, found[0]]
    }),
  ) as Columns
  return { columns, missing }
}

/** '20270331' や '250410' を日付にする。日付でなければ null */
function readCompactDate(text: string): DateString | null {
  const digits = /^\d{6}$/.test(text) ? `20${text}` : text
  if (!/^\d{8}$/.test(digits)) return null
  const date = `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`
  return isDateString(date) ? date : null
}

function readRecord(
  row: GradeRow,
  columns: Columns,
  category: SubjectCategory | null,
): GradeRecord {
  const issues: string[] = []
  const values = (key: ColumnKey) => row.cells[columns[key]].map(normalizeText)
  const unreadable = (key: ColumnKey, value: string) =>
    issues.push(`「${columnNames[key]}」の「${value}」を読み取れませんでした`)

  /** 値が1つだけ入る列を読む。空欄は null。読めない値は知らせる */
  const readOne = <T>(key: ColumnKey, read: (value: string) => T | null | undefined): T | null => {
    const found = values(key)
    if (found.length === 0) return null
    const value = found.length === 1 ? read(found[0]) : null
    if (value === null || value === undefined) {
      unreadable(key, found.join(' '))
      return null
    }
    return value
  }

  const readReport = (key: 'basicReport' | 'advancedReport'): ReportResult => {
    const report: ReportResult = { status: null, date: null }
    for (const value of values(key)) {
      const date = readCompactDate(value)
      const result = results[value]
      if (date !== null && report.date === null) report.date = date
      else if ((result === 'passed' || result === 'failed') && report.status === null) {
        report.status = result
      } else unreadable(key, value)
    }
    if (report.date !== null && report.status === null) {
      issues.push(`「${columnNames[key]}」に日付がありますが、合否が読み取れません`)
    }
    return report
  }

  let code = ''
  let credits: Credits | null = null
  for (const value of values('code')) {
    if (codePattern.test(value) && code === '') code = value
    else if (/^[124]$/.test(value) && credits === null) credits = Number(value) as Credits
    else unreadable('code', value)
  }
  if (credits === null) issues.push('単位数が読み取れませんでした')
  if (category === null) issues.push('区分（基礎教育科目・専門教育科目）が読み取れませんでした')

  const shortName = row.cells[columns.name].join(' ')
  if (shortName === '') issues.push('科目名が読み取れませんでした')

  const earned = readOne('earned', (v) => (/^\d+(\(\d+\))?$/.test(v) ? v : null))
  const grade = readOne('grade', (v) => grades[v])
  const record: GradeRecord = {
    code,
    shortName,
    credits,
    category,
    abolishDate: readOne('abolishDate', readCompactDate),
    grade,
    basicReport: readReport('basicReport'),
    advancedReport: readReport('advancedReport'),
    exam: readOne('exam', (v) => results[v]),
    liveSchooling: readOne('liveSchooling', (v) => results[v]),
    inetSchooling: readOne('inetSchooling', (v) => results[v]),
    issues,
  }
  // 放送授業は使っていない列なので、値が入っていたら知らせるだけにする
  for (const value of values('broadcast')) unreadable('broadcast', value)

  const passed = [record.exam, record.liveSchooling, record.inetSchooling].includes('passed')
  const hasEarned = earned !== null && !earned.startsWith('0')
  if ((passed || hasEarned) && values('grade').length === 0) {
    issues.push('合格か修得単位がありますが、評価が空欄です')
  }
  return record
}

export function parseGradePage(rows: GradeRow[]): ParseResult {
  const headerIndex = rows.findIndex(
    (row) => row.cells.length > 0 && !row.cells.flat().some(isCode),
  )
  if (headerIndex === -1) {
    return {
      ok: false,
      message:
        '表の見出しが見つかりませんでした。見出しの行（「授業科目名」などの行）から選んでコピーしてください。',
    }
  }
  const header = rows[headerIndex]
  const { columns, missing } = findColumns(header)
  if (missing.length > 0) {
    const names = missing.map((key) => `「${columnNames[key]}」`).join('')
    return {
      ok: false,
      message: `表の見出しから、次の列を見つけられませんでした：${names}。表の全体を選んでコピーしてください。それでも読めないときは、大学のページの作りが変わった可能性があります。`,
    }
  }

  const records: GradeRecord[] = []
  const issues: string[] = []
  let category: SubjectCategory | null = null
  rows.forEach((row, index) => {
    if (index === headerIndex || row.text === '') return
    const foundCategory = categories[normalizeText(row.text)]
    if (foundCategory) {
      category = foundCategory
      return
    }
    // 最後の行は、選んだ範囲が途中で終わると右端の枠がコピーされない。左の列はずれないので読む
    const missingCount = header.cells.length - row.cells.length
    const isCutOff =
      index === rows.length - 1 && missingCount > 0 && row.cells.length > columns.code
    // それ以外で枠の数が見出しと違う行は、列を取り違えるおそれがあるので読まない
    if ((missingCount !== 0 && !isCutOff) || !row.cells[columns.code].some(isCode)) {
      issues.push(`科目として読み取れない行がありました：「${row.text}」`)
      return
    }
    const missingCells = Array.from({ length: missingCount }, (): string[] => [])
    const record = readRecord({ ...row, cells: [...row.cells, ...missingCells] }, columns, category)
    if (isCutOff) {
      const names = columnKeys
        .filter((key) => columns[key] >= row.cells.length)
        .map((key) => `「${columnNames[key]}」`)
        .join('')
      record.issues.push(
        `コピーした範囲が途中で終わっていたので、${names}は空欄として読みました。成績ページでも空欄か確かめてください`,
      )
    }
    if (records.some((r) => r.code === record.code)) {
      issues.push(
        `科目コード ${record.code} が2回以上出てきました。最初の行だけを使います（使わない行：「${record.shortName}」）`,
      )
    } else records.push(record)
  })
  if (records.length === 0) {
    return { ok: false, message: '表の見出しは読めましたが、科目が1つも見つかりませんでした。' }
  }
  return { ok: true, records, issues }
}
