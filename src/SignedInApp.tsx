/** ログインして使うときのアプリ */
import { useState } from 'react'
import App from './App.tsx'
import { AuthGate } from './auth/AuthGate.tsx'
import { createFirebaseAuth } from './auth/firebaseAuth.ts'
import type { FirebaseConfig } from './auth/firebaseConfig.ts'

export default function SignedInApp({ config }: { config: FirebaseConfig }) {
  const [auth] = useState(() => createFirebaseAuth(config))
  return (
    <AuthGate auth={auth}>{(user) => <App key={user.uid} onSignOut={auth.signOut} />}</AuthGate>
  )
}
