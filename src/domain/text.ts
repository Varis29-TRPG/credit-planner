/** 全角と半角、空白の違いをなくして、比べられる形にそろえる。例：「Ｓ」→「S」 */
export function normalizeText(text: string): string {
  return text.normalize('NFKC').replace(/\s+/g, '')
}
