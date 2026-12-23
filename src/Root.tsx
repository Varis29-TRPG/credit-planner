/** 設定に合わせて、ログインありかなしかを決める */
import { lazy, Suspense } from 'react'
import App from './App.tsx'
import { readFirebaseConfig, type FirebaseConfig } from './auth/firebaseConfig.ts'
import { errorText } from './domain/errorText.ts'

// Firebaseは大きいので、使う設定のときだけ読み込む
const SignedInApp = lazy(() => import('./SignedInApp.tsx'))

function readConfig(): { config: FirebaseConfig | null; error: string | null } {
  try {
    return { config: readFirebaseConfig(import.meta.env), error: null }
  } catch (reason) {
    return { config: null, error: errorText(reason) }
  }
}
const { config, error } = readConfig()

export function Root() {
  if (error !== null) {
    return (
      <main>
        <h1>単位管理アプリ</h1>
        <p role="alert" className="alert">
          {error}
        </p>
      </main>
    )
  }
  if (config === null) return <App />
  return (
    <Suspense fallback={<p className="loading">読み込んでいます…</p>}>
      <SignedInApp config={config} />
    </Suspense>
  )
}
