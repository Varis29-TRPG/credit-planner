/** Firebaseのログインのエラーを、何をすればよいか分かる文にする */

const messages: Record<string, string> = {
  'auth/popup-blocked':
    'ログインの画面が、ブラウザに止められました。このページのポップアップを許可してから、もう一度押してください。',
  'auth/network-request-failed':
    '通信できませんでした。インターネットにつながっているか確かめてください。',
  'auth/unauthorized-domain':
    'このアドレスからのログインが許可されていません。Firebaseの「承認済みドメイン」に、このアプリのアドレスを足してください。',
  'auth/operation-not-allowed':
    'Googleでのログインが有効になっていません。Firebaseの「ログイン方法」で、Googleを有効にしてください。',
  'auth/configuration-not-found':
    'Firebaseのログイン機能が、まだ始まっていません。FirebaseのAuthenticationの画面で「始める」を押してください。',
  'auth/user-disabled': 'このアカウントは使えなくなっています。',
}

/** 自分で画面を閉じたり、ボタンを2回押したりしただけのもの。エラーとして出さない */
const cancelled = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request']

/** 知らせる必要がなければ null */
export function describeAuthError(reason: unknown): string | null {
  const code =
    typeof reason === 'object' && reason !== null && 'code' in reason ? String(reason.code) : ''
  if (cancelled.includes(code)) return null
  if (code.startsWith('auth/api-key') || code === 'auth/invalid-api-key') {
    return 'Firebaseの設定（APIキー）が正しくないようです。.env.local を確かめてください。'
  }
  return messages[code] ?? `ログインできませんでした（${code || String(reason)}）。`
}
