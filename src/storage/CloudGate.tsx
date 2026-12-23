/** クラウドの記録を開く。必要なら、先に引っ越しを聞く */
import { useEffect, useState, type ReactNode } from 'react'
import { errorText } from '../domain/errorText.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import { MigrationScreen } from '../screens/MigrationScreen.tsx'
import { shouldOfferMigration, summarizeRecord } from './migration.ts'
import type { PlannerStore } from './plannerStore.ts'

interface Props {
  cloud: PlannerStore
  local: PlannerStore
  onSignOut: () => Promise<void>
  children: ReactNode
}

type State =
  | { step: 'loading' }
  | { step: 'ready' }
  | { step: 'migrating'; record: PlannerData }
  | { step: 'failed'; message: string }

export function CloudGate({ cloud, local, onSignOut, children }: Props) {
  const [state, setState] = useState<State>({ step: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let isActive = true
    const open = async (): Promise<State> => {
      const remote = await cloud.load()
      if (remote.subjects.length > 0) return { step: 'ready' }
      const record = await local.load()
      return shouldOfferMigration(remote, record) ? { step: 'migrating', record } : { step: 'ready' }
    }
    open().then(
      (next) => isActive && setState(next),
      (reason: unknown) => isActive && setState({ step: 'failed', message: errorText(reason) }),
    )
    return () => {
      isActive = false
    }
  }, [cloud, local, attempt])

  if (state.step === 'ready') return children
  if (state.step === 'loading') return <p className="loading">記録を読み込んでいます…</p>
  if (state.step === 'migrating') {
    return (
      <MigrationScreen
        summary={summarizeRecord(state.record)}
        onMigrate={async () => {
          await cloud.save(state.record)
          setState({ step: 'ready' })
        }}
        onSkip={() => setState({ step: 'ready' })}
      />
    )
  }
  return (
    <main className="plain">
      <h1>単位管理アプリ</h1>
      <p role="alert" className="alert">
        {state.message}
      </p>
      <div className="actions">
        <button
          type="button"
          className="primary"
          onClick={() => {
            setState({ step: 'loading' })
            setAttempt((count) => count + 1)
          }}
        >
          もう一度読み込む
        </button>
        <button type="button" onClick={() => void onSignOut()}>
          ログアウト
        </button>
      </div>
    </main>
  )
}
