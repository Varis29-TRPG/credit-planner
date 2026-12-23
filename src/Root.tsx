/** 設定に合わせて、ログインありかなしかを決める */
import { lazy, Suspense, useSyncExternalStore } from 'react'
import App from './App.tsx'
import { readFirebaseConfig, type FirebaseConfig } from './auth/firebaseConfig.ts'
import { isDemoOpen, watchDemo } from './demo/demoMode.ts'
import { errorText } from './domain/errorText.ts'
import { createBrowserStore } from './storage/browserStore.ts'

// Firebaseは大きいので、使う設定のときだけ読み込む
const SignedInApp = lazy(() => import('./SignedInApp.tsx'))
const DemoApp = lazy(() => import('./demo/DemoApp.tsx'))

function readConfig(): { config: FirebaseConfig | null; error: string | null } {
  try {
    return { config: readFirebaseConfig(import.meta.env), error: null }
  } catch (reason) {
    return { config: null, error: errorText(reason) }
  }
}
const { config, error } = readConfig()
const browserStore = createBrowserStore(localStorage)

export function Root() {
  // デモは、ログインも設定もなしで動く。自分の記録には触らない
  if (useSyncExternalStore(watchDemo, isDemoOpen)) {
    return (
      <Suspense fallback={<p className="loading">デモを準備しています…</p>}>
        <DemoApp />
      </Suspense>
    )
  }
  if (error !== null) {
    return (
      <main className="plain">
        <h1>単位管理アプリ</h1>
        <p role="alert" className="alert">
          {error}
        </p>
      </main>
    )
  }
  if (config === null) return <App store={browserStore} />
  return (
    <Suspense fallback={<p className="loading">読み込んでいます…</p>}>
      <SignedInApp config={config} />
    </Suspense>
  )
}
