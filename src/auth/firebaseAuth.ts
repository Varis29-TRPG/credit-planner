/** Firebase Authenticationを使ったログイン */
import type { FirebaseApp } from 'firebase/app'
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import type { AuthService } from './authService.ts'
import { describeAuthError } from './authError.ts'

export function createFirebaseAuth(app: FirebaseApp): AuthService {
  const auth = getAuth(app)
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
