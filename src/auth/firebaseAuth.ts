/** Firebase Authenticationを使ったログイン */
import { initializeApp } from 'firebase/app'
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import type { AuthService } from './authService.ts'
import { describeAuthError } from './authError.ts'
import type { FirebaseConfig } from './firebaseConfig.ts'

export function createFirebaseAuth(config: FirebaseConfig): AuthService {
  const auth = getAuth(initializeApp(config))
  auth.languageCode = 'ja'
  return {
    observe: (onChange) =>
      onAuthStateChanged(auth, (user) => onChange(user && { uid: user.uid })),
    async signIn() {
      const provider = new GoogleAuthProvider()
      // 別のアカウントで入ったままにならないように、毎回アカウントを選べるようにする
      provider.setCustomParameters({ prompt: 'select_account' })
      try {
        await signInWithPopup(auth, provider)
      } catch (reason) {
        const message = describeAuthError(reason)
        if (message !== null) throw new Error(message, { cause: reason })
      }
    },
    signOut: () => signOut(auth),
  }
}
