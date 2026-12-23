/**
 * ほかのアプリから戻ってきたときに、新しい版があるかを調べる。
 * ホーム画面に置いたアプリは開いたまま残りやすく、開き直したときだけ調べると、古い版を使い続けてしまう。
 */
export function checkOnReturn(page: Document, check: () => Promise<unknown>): () => void {
  const onChange = () => {
    if (page.visibilityState !== 'visible') return
    // 電波がないと失敗する。次に戻ってきたときに、また調べる
    check().catch((reason: unknown) => console.warn('新しい版を調べられませんでした。', reason))
  }
  page.addEventListener('visibilitychange', onChange)
  return () => page.removeEventListener('visibilitychange', onChange)
}
