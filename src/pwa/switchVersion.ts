/**
 * 待っている新しい版に切り替えて、画面を読み込み直す。
 * 部品（vite-plugin-pwa）の切り替えは、初めて開いたまま新しい版が出たときに読み込み直さず、
 * ボタンを押しても何も起きないように見えるので、自分で行う。
 */
type Waiting = Pick<ServiceWorker, 'state' | 'postMessage' | 'addEventListener'>

export function switchVersion(waiting: Waiting | null | undefined, reload: () => void): void {
  // 別のタブがもう切り替えていたら、読み込み直すだけでよい
  if (!waiting) {
    reload()
    return
  }
  waiting.addEventListener('statechange', () => {
    // redundant は、さらに新しい版に置きかわったとき
    if (waiting.state === 'activated' || waiting.state === 'redundant') reload()
  })
  waiting.postMessage({ type: 'SKIP_WAITING' })
}
