/** ログイン（仕様書 S-08）。デモ表示への切り替えは、フェーズ5で足す */
import { useState } from 'react'
import { errorText } from '../domain/errorText.ts'
import type { AuthService } from './authService.ts'

export function LoginScreen({ auth }: { auth: AuthService }) {
  const [error, setError] = useState<string | null>(null)
  const [isWorking, setIsWorking] = useState(false)

  const signIn = async () => {
    setIsWorking(true)
    setError(null)
    try {
      await auth.signIn()
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setIsWorking(false)
    }
  }
  return (
    <main>
      <h1>単位管理アプリ</h1>
      <p>通信制大学の学習計画を、締切から逆算して「今日やること」にするアプリです。</p>
      <button type="button" className="primary" disabled={isWorking} onClick={() => void signIn()}>
        Googleアカウントでログイン
      </button>
      {error !== null && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
    </main>
  )
}
