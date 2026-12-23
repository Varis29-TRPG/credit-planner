/** Firebaseの設定を、環境変数のファイルから読む（docs/setup.md） */

export interface FirebaseConfig {
  apiKey: string
  authDomain: string
  projectId: string
  appId: string
}

const names: Record<keyof FirebaseConfig, string> = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  appId: 'VITE_FIREBASE_APP_ID',
}

/**
 * 1つも書いていなければ null（ログインなしで、このブラウザだけで使う）。
 * 一部だけ書いてあるのは設定の間違いなので、黙ってログインなしにせず、足りないものを知らせる。
 */
export function readFirebaseConfig(env: Record<string, unknown>): FirebaseConfig | null {
  const read = (key: keyof FirebaseConfig) => String(env[names[key]] ?? '').trim()
  const keys = Object.keys(names) as (keyof FirebaseConfig)[]
  const missing = keys.filter((key) => read(key) === '')
  if (missing.length === keys.length) return null
  if (missing.length > 0) {
    const list = missing.map((key) => names[key]).join('、')
    throw new Error(`Firebaseの設定が足りません：${list}。.env.local を確かめてください。`)
  }
  return {
    apiKey: read('apiKey'),
    authDomain: read('authDomain'),
    projectId: read('projectId'),
    appId: read('appId'),
  }
}
