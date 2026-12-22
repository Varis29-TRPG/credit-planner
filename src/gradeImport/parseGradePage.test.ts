// @vitest-environment jsdom
import { describe, expect, test } from 'vitest'
import type { GradeRecord } from './parseGradePage.ts'
import { readGradePage as parse } from './readGradePage.ts'
import { buildSamplePage, sampleRows, type SampleRow } from './sampleGradePage.ts'

function parseOk(html: string) {
  const result = parse(html)
  if (!result.ok) throw new Error(result.message)
  return result
}

const plain: SampleRow = { name: '架空の科目', code: 'ZC01', credits: '2' }
const parseOne = (row: Partial<SampleRow>): GradeRecord =>
  parseOk(buildSamplePage(['専門教育科目', { ...plain, ...row }])).records[0]

describe('成績の表を読む', () => {
  const { records, issues } = parseOk(buildSamplePage(sampleRows))
  const find = (code: string) => records.find((r) => r.code === code)

  test('全科目を、読み落としなく読む', () => {
    expect(records.map((r) => r.code)).toEqual(['ZA01', 'ZA02', 'ZB01', 'ZB02', 'ZB03', 'ZB04', 'ZB05'])
    expect(issues).toEqual([])
    expect(records.flatMap((r) => r.issues)).toEqual([])
  })

  test('全角の評価と、6けたの日付を読む', () => {
    expect(find('ZA01')).toMatchObject({
      shortName: '架空の文章術',
      credits: 2,
      category: 'basic',
      grade: 'S',
      basicReport: { status: 'passed', date: '2025-04-10' },
      exam: 'passed',
    })
  })

  test('廃止日と区分を読み、空欄は空のままにする', () => {
    expect(find('ZB01')).toMatchObject({
      credits: 4,
      category: 'specialized',
      abolishDate: '2027-03-31',
      basicReport: { status: 'passed', date: '2025-06-12' },
      advancedReport: { status: null, date: null },
      grade: null,
      exam: null,
    })
  })

  test('試験・面接・メディアの列を取り違えない', () => {
    expect(find('ZA02')).toMatchObject({ exam: null, liveSchooling: 'passed', inetSchooling: null })
    expect(find('ZB02')).toMatchObject({ exam: 'absent', liveSchooling: null, inetSchooling: null })
    expect(find('ZB05')).toMatchObject({ exam: null, liveSchooling: null, inetSchooling: 'passed' })
    expect(find('ZB04')?.grade).toBe('recognized')
  })
})

describe('読み取れないものは、黙って捨てない', () => {
  test.each<[string, Partial<SampleRow>, string]>([
    ['知らない評価', { grade: 'Ｘ' }, 'Ｘ'.normalize('NFKC')],
    ['ない日付', { abolish: '20270231' }, '20270231'],
    ['知らない試験結果', { exam: '保留' }, '保留'],
    ['知らないリポート結果', { basic: ['250410', '審査中'] }, '審査中'],
    ['使っていない放送の列', { broadcast: '合格' }, '放送'],
    ['知らない単位数', { credits: '3' }, '3'],
    ['合格なのに評価が空', { exam: '合格' }, '評価が空欄'],
  ])('%s', (_name, row, expected) => {
    expect(parseOne(row).issues.join('\n')).toContain(expected)
  })

  test('区分の見出しがない', () => {
    const { records } = parseOk(buildSamplePage([plain]))
    expect(records[0].category).toBeNull()
    expect(records[0].issues.join()).toContain('区分')
  })

  test('科目として読めない行', () => {
    const { records, issues } = parseOk(
      buildSamplePage(['専門教育科目', plain, { ...plain, name: '謎の科目', code: '???' }]),
    )
    expect(records).toHaveLength(1)
    expect(issues.join()).toContain('謎の科目')
  })

  test('枠が1つ足りない行は、列を取り違えないように読まない', () => {
    const empty = '<div class="cell-b5"><div class="cell-b6"><div class="cell-box7"></div></div></div>'
    const html = buildSamplePage(['専門教育科目', { ...plain, name: '枠が足りない科目' }, { ...plain, code: 'ZC02' }])
    const { records, issues } = parseOk(html.replace(empty, ''))
    expect(records.map((r) => r.code)).toEqual(['ZC02'])
    expect(issues.join()).toContain('枠が足りない科目')
  })

  test('最後の行の右端がコピーされていなければ、空欄として読み、確かめるように知らせる', () => {
    const html = buildSamplePage(['専門教育科目', plain, { ...plain, code: 'ZC02', grade: '認' }])
    const cutOff = html.slice(0, html.lastIndexOf('<div class="cell-b5">'))
    const { records, issues } = parseOk(cutOff)
    expect(issues).toEqual([])
    expect(records[0].issues).toEqual([])
    expect(records[1]).toMatchObject({ code: 'ZC02', grade: 'recognized', inetSchooling: null })
    expect(records[1].issues.join()).toContain('「メディア」は空欄として読みました')
  })

  test('同じ科目コードが2回ある', () => {
    const { records, issues } = parseOk(buildSamplePage(['専門教育科目', plain, plain]))
    expect(records).toHaveLength(1)
    expect(issues.join()).toContain('ZC01')
  })
})

describe('表として読めないときは、理由を知らせて止まる', () => {
  const page = buildSamplePage(sampleRows)
  test.each([
    ['文字だけ', '', '表の構造が入っていませんでした'],
    ['成績の表ではない', '<div>架空の科目</div><div>ZC01</div>', '成績の表が見つかりませんでした'],
    ['見出しを選んでいない', page.slice(page.indexOf('<div class="cell-b2 b2-kate">')), '見出しが見つかりませんでした'],
    ['科目が1つもない', buildSamplePage([]), '科目が1つも見つかりませんでした'],
    ['列の名前が変わった', page.replace('メディア', '動画'), '「メディア」'],
  ])('%s', (_name, html, expected) => {
    const result = parse(html)
    expect(result.ok).toBe(false)
    expect(!result.ok && result.message).toContain(expected)
  })
})
