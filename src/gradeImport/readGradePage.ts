import { readGradeRows } from './gradeRows.ts'
import { parseGradePage, type ParseResult } from './parseGradePage.ts'

/** 貼り付けた内容（HTML）から成績を読む。読めないときは、どこでつまずいたかを伝える */
export function readGradePage(html: string): ParseResult {
  if (html.trim() === '') {
    return {
      ok: false,
      message:
        '貼り付けた内容が文字だけで、表の構造が入っていませんでした。文字だけでは空欄の位置が分からず、列を取り違えるので読み取りません。成績閲覧ページの表を、ブラウザで直接選んでコピーしてください。',
    }
  }
  const rows = readGradeRows(html)
  if (rows.length === 0) {
    return {
      ok: false,
      message:
        '貼り付けた内容に、成績の表が見つかりませんでした。成績閲覧ページの表を選んでコピーしたか確かめてください。それでも読めないときは、大学のページの作りが変わった可能性があります。',
    }
  }
  return parseGradePage(rows)
}
