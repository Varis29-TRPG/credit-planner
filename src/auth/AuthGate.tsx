/** ログインしているときだけ、中の画面を出す（F-15、仕様書 S-08） */
import { useEffect, useState, type ReactNode } from 'react'
import type { AuthService, SignedInUser } from './authService.ts'
import { LoginScreen } from './LoginScreen.tsx'

interface Props {
  auth: AuthService
  children: (user: SignedInUser) => ReactNode
}

export function AuthGate({ auth, children }: Props) {
  // undefined は、ログインしているかまだ分からない状態
  const [user, setUser] = useState<SignedInUser | null | undefined>(undefined)
  useEffect(() => auth.observe(setUser), [auth])

  if (user === undefined) return <p className="loading">読み込んでいます…</p>
  return user === null ? <LoginScreen auth={auth} /> : children(user)
}
