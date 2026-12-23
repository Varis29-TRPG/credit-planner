/** ログインしたあと、このブラウザの記録をクラウドに引っ越すかを聞く画面 */
import { useState } from 'react'
import { errorText } from '../domain/errorText.ts'
import type { RecordSummary } from '../storage/migration.ts'

interface Props {
  summary: RecordSummary
  onMigrate: () => Promise<void>
  onSkip: () => void
}

export function MigrationScreen({ summary, onMigrate, onSkip }: Props) {
  const [error, setError] = useState<string | null>(null)
  const [isWorking, setIsWorking] = useState(false)
  const migrate = async () => {
    setIsWorking(true)
    setError(null)
    try {
      await onMigrate()
    } catch (reason) {
      setError(errorText(reason))
      setIsWorking(false)
    }
  }
  return (
    <main className="plain">
      <h1>記録の引っ越し</h1>
      <p>
        このブラウザに、{summary.subjectCount}科目の記録（完了した作業{summary.doneTaskCount}
        個）があります。クラウドに移すと、スマホなどでも同じ記録を使えます。
      </p>
      <p className="note">移したあとも、このブラウザの記録は念のため残しておきます。</p>
      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={isWorking}
          onClick={() => void migrate()}
        >
          {isWorking ? '移しています…' : 'クラウドに移す'}
        </button>
        <button type="button" disabled={isWorking} onClick={onSkip}>
          移さずに、空の状態から始める
        </button>
      </div>
      {error !== null && (
        <p role="alert" className="alert">
          移せませんでした。{error} このブラウザの記録は、そのまま残っています。
        </p>
      )}
    </main>
  )
}
