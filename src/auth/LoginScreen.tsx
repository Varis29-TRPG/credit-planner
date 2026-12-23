/** ログイン（仕様書 S-08） */
import { useState } from 'react'
import { errorText } from '../domain/errorText.ts'
import { openDemo } from '../demo/demoMode.ts'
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
    <main className="welcome">
      <h1>単位管理アプリ</h1>
      <h2>
        <span>今日やることを、</span>
        <em>自動で全部決める。</em>
      </h2>
      <p>
        試験やリポートの締切と、残りの量から逆算して、今日の作業を選びます。通信制大学の学習計画のためのアプリです。
      </p>
      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={isWorking}
          onClick={() => void signIn()}
        >
          Googleアカウントでログイン
        </button>
        <button type="button" onClick={openDemo}>
          デモを見る（ログイン不要）
        </button>
      </div>
      <p className="note">デモは架空のデータで動きます。変えた内容は、どこにも保存しません。</p>
      {error !== null && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
    </main>
  )
}
