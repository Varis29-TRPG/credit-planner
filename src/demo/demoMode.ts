/** デモを開いているかは、アドレスの #demo で決める。リンクを渡すだけでデモが開くようにするため（仕様書 S-08） */
const demoHash = '#demo'

export const isDemoOpen = (): boolean => window.location.hash === demoHash

export function watchDemo(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function openDemo(): void {
  window.location.hash = demoHash
}

export function closeDemo(): void {
  window.location.hash = ''
}
