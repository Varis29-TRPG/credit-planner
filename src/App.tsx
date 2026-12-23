import { useCallback, useEffect, useRef, useState } from 'react'
import { applyCalendars, importStartDate, needsImport } from './calendar/deadlines.ts'
import { fetchAllCalendars } from './calendar/fetchEvents.ts'
import { todayInJapan } from './domain/date.ts'
import { errorText } from './domain/errorText.ts'
import type { PlannerData } from './domain/plannerData.ts'
import { assignPeriods, findPeriodChanges, type PeriodChange } from './plan/assignPeriods.ts'
import { DeadlineScreen, type ImportState } from './screens/DeadlineScreen.tsx'
import { ImportScreen } from './screens/ImportScreen.tsx'
import { PlanChanges } from './screens/PlanChanges.tsx'
import { SchoolingScreen } from './screens/SchoolingScreen.tsx'
import { SubjectDetailScreen } from './screens/SubjectDetailScreen.tsx'
import { SubjectListScreen } from './screens/SubjectListScreen.tsx'
import { TodayScreen } from './screens/TodayScreen.tsx'
import { YearPlanScreen } from './screens/YearPlanScreen.tsx'
import { createBrowserStore } from './storage/browserStore.ts'

const store = createBrowserStore(localStorage)
const calendarApiKey = import.meta.env.VITE_GOOGLE_CALENDAR_API_KEY

const screenLabels = {
  today: '今日',
  subjects: '科目一覧',
  plan: '計画',
  deadlines: '締切',
  import: '成績の取り込み',
} as const
type Screen = keyof typeof screenLabels

interface Props {
  /** ログインして使っているときだけ渡す */
  onSignOut?: () => Promise<void>
}

function App({ onSignOut }: Props) {
  const [data, setData] = useState<PlannerData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [screen, setScreen] = useState<Screen>('today')
  const [selectedCode, setSelectedCode] = useState<string | null>(null)
  /** スクーリングの登録画面を開いているか。code は最初に選んでおく科目 */
  const [schoolingForm, setSchoolingForm] = useState<{ code: string | null } | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [planChanges, setPlanChanges] = useState<PeriodChange[]>([])
  const [importState, setImportState] = useState<ImportState>({ isRunning: false, error: null })
  // 締切を読み込んでいる間に記録が変わっても、古い記録で上書きしないように最新を持っておく
  const latest = useRef<PlannerData | null>(null)

  /** 計画を組み直してから保存する。記録や締切を変える操作は、必ずここを通す */
  const save = useCallback(async (next: PlannerData) => {
    const planned = assignPeriods(next, todayInJapan())
    await store.save(planned)
    const changes = findPeriodChanges(next, planned)
    if (changes.length > 0) setPlanChanges(changes)
    latest.current = planned
    setData(planned)
  }, [])

  const importDeadlines = useCallback(async () => {
    setImportState({ isRunning: true, error: null })
    try {
      const from = importStartDate(todayInJapan())
      const { events, errors } = await fetchAllCalendars(calendarApiKey, from)
      const importedAt = errors.length === 0 ? new Date() : null
      if (latest.current) await save(applyCalendars(latest.current, events, importedAt))
      setImportState({ isRunning: false, error: errors.length === 0 ? null : errors.join(' ') })
    } catch (reason) {
      setImportState({ isRunning: false, error: errorText(reason) })
    }
  }, [save])

  useEffect(() => {
    store.load().then(
      async (loaded) => {
        latest.current = loaded
        setData(loaded)
        // 日付が進んだだけでも計画は変わるので、開いたときにも組み直す
        await save(loaded).catch((reason: unknown) => setSaveError(errorText(reason)))
        if (needsImport(loaded)) void importDeadlines()
      },
      (reason: unknown) => setError(errorText(reason)),
    )
  }, [importDeadlines, save])

  /** 画面での1つ1つの変更を保存する。失敗したら、画面の表示も変えずに知らせる */
  const saveChange = (next: PlannerData) => {
    save(next).then(
      () => setSaveError(null),
      (reason: unknown) => setSaveError(errorText(reason)),
    )
  }
  const openScreen = (next: Screen, code: string | null = null) => {
    setScreen(next)
    setSelectedCode(code)
    setSchoolingForm(null)
    window.scrollTo(0, 0)
  }
  const selected = data?.subjects.find((subject) => subject.code === selectedCode)

  return (
    <main>
      <header className="row">
        <h1>単位管理アプリ</h1>
        {onSignOut && (
          <button
            type="button"
            className="small"
            onClick={() =>
              onSignOut().catch((reason: unknown) => setSaveError(errorText(reason)))
            }
          >
            ログアウト
          </button>
        )}
      </header>
      {error !== null && (
        <p role="alert" className="alert">
          {error} 元の記録を消さないように、操作を止めています。
        </p>
      )}
      {data !== null && (
        <>
          <nav aria-label="画面の切り替え">
            {(Object.keys(screenLabels) as Screen[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-current={screen === key ? 'page' : undefined}
                onClick={() => openScreen(key)}
              >
                {screenLabels[key]}
                {key === 'deadlines' && importState.error !== null && '（要確認）'}
              </button>
            ))}
          </nav>
          {saveError !== null && (
            <p role="alert" className="alert">
              変更を保存できませんでした。{saveError}
            </p>
          )}
          <PlanChanges changes={planChanges} onClose={() => setPlanChanges([])} />
          {schoolingForm && (
            <SchoolingScreen
              data={data}
              initialCode={schoolingForm.code}
              onSave={(next, code) => {
                saveChange(next)
                openScreen('subjects', code)
              }}
              onClose={() => setSchoolingForm(null)}
            />
          )}
          {!schoolingForm && screen === 'today' && (
            <TodayScreen
              data={data}
              onChange={saveChange}
              onSelect={(code) => openScreen('subjects', code)}
              onOpenSchooling={() => setSchoolingForm({ code: null })}
            />
          )}
          {!schoolingForm && screen === 'subjects' && !selected && (
            <SubjectListScreen
              data={data}
              onSelect={(code) => openScreen('subjects', code)}
              onChange={saveChange}
            />
          )}
          {!schoolingForm && screen === 'subjects' && selected && (
            <SubjectDetailScreen
              key={selected.code}
              data={data}
              subject={selected}
              onChange={saveChange}
              onBack={() => openScreen('subjects')}
              onOpenSchooling={() => setSchoolingForm({ code: selected.code })}
            />
          )}
          {screen === 'plan' && (
            <YearPlanScreen
              data={data}
              onChange={saveChange}
              onSelect={(code) => openScreen('subjects', code)}
            />
          )}
          {screen === 'deadlines' && (
            <DeadlineScreen
              data={data}
              importState={importState}
              onImport={() => void importDeadlines()}
              onChange={saveChange}
            />
          )}
          {screen === 'import' && <ImportScreen data={data} onSave={save} />}
        </>
      )}
    </main>
  )
}

export default App
