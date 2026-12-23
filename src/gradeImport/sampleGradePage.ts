/** テストとデモで使う、架空の成績ページ。科目名もコードも成績も、すべて作り物 */

export interface SampleRow {
  name: string
  code: string
  credits: string
  abolish?: string
  earned?: string
  grade?: string
  basic?: [string, string]
  advanced?: [string, string]
  exam?: string
  live?: string
  broadcast?: string
  inet?: string
}

type Cell = string | string[] | undefined

const box = (text: string) => `<div class="cell-box7">${text}</div>`
/** 値が2つある枠は、上段と下段に分かれる。空欄でも枠は残る */
const cell = (value: Cell) =>
  `<div class="cell-b5"><div class="cell-b6">${[value ?? ''].flat().map(box).join('')}</div></div>`
const group = (title: string, values: Cell[]) =>
  `<div class="cell-b3">${title && `<div class="cell-b4">${title}</div>`}<div class="cell-b4">${values.map(cell).join('')}</div></div>`

const header = `<div class="cell-b2">${[
  group('履修科目', [
    '<nobr>授業科目区分／<wbr>授業科目名<wbr>(略称)</nobr>',
    '科目廃止<br>(予定)日',
    ['科目C', '単位'],
  ]),
  group('単位修得結果', ['<nobr>修得<wbr>単位</nobr>', '評価']),
  group('履修結果', [
    ['基本リ<br>基準日', '合否'],
    ['応用リ<br>基準日', '合否'],
    '試験',
    '面接',
    '放送',
    'メディア',
  ]),
].join('')}</div>`

function subjectRow(row: SampleRow): string {
  const twoLines = ['', '']
  const earned = row.earned && `<nobr>${row.earned.replace('(', '<wbr>(')}</nobr>`
  return `<a></a><span></span><a class="link-seiseki"><div class="cell-b2">${[
    group('', [row.name, row.abolish, [row.code, row.credits]]),
    group('', [earned, row.grade]),
    group('', [row.basic ?? twoLines, row.advanced ?? twoLines, row.exam, row.live, row.broadcast, row.inet]),
  ].join('')}</div></a>`
}

/** 大学のページと同じように、<div> を並べて表に見せたHTMLを作る。文字列の行は区分の見出し */
export function buildSamplePage(rows: (SampleRow | string)[]): string {
  const body = rows.map((row) =>
    typeof row === 'string' ? `<div class="cell-b2 b2-kate">${row}</div>` : subjectRow(row),
  )
  return header + body.join('')
}

export const sampleRows: (SampleRow | string)[] = [
  '基礎教育科目',
  { name: '架空の文章術', code: 'ZA01', credits: '2', earned: '2(0)', grade: 'Ｓ', basic: ['250410', '合格'], exam: '合格' },
  { name: '架空英語ⅠＡ', code: 'ZA02', credits: '1', earned: '1(1)', grade: 'Ｂ', live: '合格' },
  '専門教育科目',
  { name: '架空の経営', code: 'ZB01', credits: '4', abolish: '20270331', basic: ['250612', '合格'] },
  { name: '架空の会計', code: 'ZB02', credits: '2', basic: ['260801', '合格'], exam: '欠席' },
  { name: '架空の統計', code: 'ZB03', credits: '2' },
  { name: '架空の認定科目', code: 'ZB04', credits: '2', earned: '2(0)', grade: '認' },
  { name: '架空の動画科目', code: 'ZB05', credits: '2', earned: '2(2)', grade: 'Ａ', inet: '合格' },
]
