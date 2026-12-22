/**
 * 貼り付けたHTMLから、成績の表の行と枠を取り出す。
 *
 * 大学のページの表は <table> ではなく、<div> を並べて表に見せている。
 * 枠の役割はclass名でしか分からないので、大学がページを作り直したら、ここを直す。
 * HTMLは画面に表示せず、文字だけを取り出す（安全のため）。
 */

const rowSelector = '.cell-b2'
const cellSelector = '.cell-b5'

/** 表の1行。区分の見出しの行には枠がなく、文字だけがある */
export interface GradeRow {
  /** 枠ごとの、中の行。空欄の枠は空の配列になるので、列の位置はずれない */
  cells: string[][]
  /** 行全体の文字 */
  text: string
}

/** 「上段」「下段」のように分かれた値を別々に扱うため、区切りごとに分けて読む。空の行は除く */
function readLines(element: Element): string[] {
  const lines = ['']
  const visit = (node: Node) => {
    if (node.nodeType === node.TEXT_NODE) {
      lines[lines.length - 1] += node.textContent ?? ''
      return
    }
    if (node.nodeName === 'BR' || node.nodeName === 'DIV') lines.push('')
    node.childNodes.forEach(visit)
    if (node.nodeName === 'DIV') lines.push('')
  }
  element.childNodes.forEach(visit)
  return lines.map((line) => line.replace(/\s+/g, ' ').trim()).filter((line) => line !== '')
}

export function readGradeRows(html: string): GradeRow[] {
  const document = new DOMParser().parseFromString(html, 'text/html')
  return Array.from(document.querySelectorAll(rowSelector), (row) => ({
    cells: Array.from(row.querySelectorAll(cellSelector), readLines),
    text: readLines(row).join(' '),
  }))
}
