/** ログインして使うときのアプリ。記録はクラウドに保存する */
import { initializeApp, type FirebaseApp } from 'firebase/app'
import { useState } from 'react'
import App from './App.tsx'
import { AuthGate } from './auth/AuthGate.tsx'
import { createFirebaseAuth } from './auth/firebaseAuth.ts'
import type { FirebaseConfig } from './auth/firebaseConfig.ts'
import { createBrowserStore } from './storage/browserStore.ts'
import { CloudGate } from './storage/CloudGate.tsx'
import { createCloudStore } from './storage/cloudStore.ts'
import { createFirestoreStorage } from './storage/firestoreStorage.ts'

const local = createBrowserStore(localStorage)

export default function SignedInApp({ config }: { config: FirebaseConfig }) {
  const [app] = useState(() => initializeApp(config))
  const [auth] = useState(() => createFirebaseAuth(app))
  return (
    <AuthGate auth={auth}>
      {(user) => <UserApp key={user.uid} app={app} uid={user.uid} onSignOut={auth.signOut} />}
    </AuthGate>
  )
}

interface UserAppProps {
  app: FirebaseApp
  uid: string
  onSignOut: () => Promise<void>
}

function UserApp({ app, uid, onSignOut }: UserAppProps) {
  const [cloud] = useState(() => createCloudStore(createFirestoreStorage(app, uid)))
  return (
    <CloudGate cloud={cloud} local={local} onSignOut={onSignOut}>
      <App store={cloud} onSignOut={onSignOut} />
    </CloudGate>
  )
}
