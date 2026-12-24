import { useCallback, useEffect, useRef, useState } from 'react'
import { applyCalendars, importStartDate, needsImport } from './calendar/deadlines.ts'
import { fetchAllCalendars, type FetchedCalendars } from './calendar/fetchEvents.ts'
import { todayInJapan, type DateString } from './domain/date.ts'
import { errorText } from './domain/errorText.ts'
import type { PlannerData } from './domain/plannerData.ts'
import { findPeriodChanges, type PeriodChange } from './plan/assignPeriods.ts'
import { replan } from './plan/replan.ts'
import { DeadlineScreen, type ImportState } from './screens/DeadlineScreen.tsx'
import { navIcons } from './screens/icons.tsx'
import { ImportScreen } from './screens/ImportScreen.tsx'
import { CalendarChanges } from './screens/CalendarChanges.tsx'
import { PlanChanges } from './screens/PlanChanges.tsx'
import { SchoolingScreen } from './screens/SchoolingScreen.tsx'
import { SubjectDetailScreen } from './screens/SubjectDetailScreen.tsx'
import { SubjectListScreen } from './screens/SubjectListScreen.tsx'
import { TodayScreen } from './screens/TodayScreen.tsx'
import { YearPlanScreen } from './screens/YearPlanScreen.tsx'
import type { PlannerStore } from './storage/plannerStore.ts'

const calendarApiKey = import.meta.env.VITE_GOOGLE_CALENDAR_API_KEY

const fetchUniversityCalendars = (from: DateString) => fetchAllCalendars(calendarApiKey, from)

const screenLabels = {
  today: '今日',
  subjects: '科目一覧',
  plan: '計画',
  deadlines: '締切',
  import: '成績の取り込み',
} as const
type Screen = keyof typeof screenLabels

interface Props {
  store: PlannerStore
  /** ログインして使っているときだけ渡す */
  onSignOut?: () => Promise<void>
  /** 大学のカレンダーを取ってくる。デモでは、架空の日程に差し替える */
  fetchCalendars?: (from: DateString) => Promise<FetchedCalendars>
  /** 成績の取り込みを試すための、架空の成績ページ。デモのときだけ渡す */
  sampleGradePage?: string
}

function App({
  store,
  onSignOut,
  fetchCalendars = fetchUniversityCalendars,
  sampleGradePage,
}: Props) {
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
  /** 保存できていると分かっている記録。保存に失敗したら、ここに戻す */
  const lastSaved = useRef<PlannerData | null>(null)

  /** 計画を組み直してから保存する。記録や締切を変える操作は、必ずここを通す */
  const save = useCallback(
    async (next: PlannerData) => {
      const planned = replan(next, todayInJapan())
      const changes = findPeriodChanges(next, planned)
      if (changes.length > 0) setPlanChanges(changes)
      // 保存が終わる前に次の操作をしても、前の操作が消えないように、先に画面へ反映する
      latest.current = planned
      setData(planned)
      try {
        await store.save(planned)
        lastSaved.current = planned
      } catch (reason) {
        // 保存できなかった内容を、保存できたように見せ続けない。
        // このあとに別の操作をしていたら、その内容に含まれているので、そちらの保存に任せる
        if (latest.current === planned) {
          const saved = await store.load().catch(() => lastSaved.current)
          if (saved) {
            lastSaved.current = saved
            latest.current = saved
            setData(saved)
          }
        }
        throw reason
      }
    },
    [store],
  )

  const importDeadlines = useCallback(async () => {
    setImportState({ isRunning: true, error: null })
    try {
      const from = importStartDate(todayInJapan())
      const { events, errors } = await fetchCalendars(from)
      const importedAt = errors.length === 0 ? new Date() : null
      if (latest.current) await save(applyCalendars(latest.current, events, importedAt))
      setImportState({ isRunning: false, error: errors.length === 0 ? null : errors.join(' ') })
    } catch (reason) {
      setImportState({ isRunning: false, error: errorText(reason) })
    }
  }, [fetchCalendars, save])

  useEffect(() => {
    store.load().then(
      async (loaded) => {
        latest.current = loaded
        lastSaved.current = loaded
        setData(loaded)
        // 日付が進んだだけでも計画は変わるので、開いたときにも組み直す。変わらなければ保存しない
        if (replan(loaded, todayInJapan()) !== loaded) {
          await save(loaded).catch((reason: unknown) => setSaveError(errorText(reason)))
        }
        if (needsImport(loaded)) void importDeadlines()
      },
      (reason: unknown) => setError(errorText(reason)),
    )
  }, [importDeadlines, save, store])

  // ほかの端末で変えた内容を、開いたままの画面にも出す
  useEffect(
    () =>
      store.subscribe?.(
        (next) => {
          latest.current = next
          lastSaved.current = next
          setData(next)
        },
        (reason) => setSaveError(errorText(reason)),
      ),
    [store],
  )

  /** 画面での1つ1つの変更を保存する。失敗したら、画面を保存できている記録に戻して知らせる */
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
      <header className="bar">
        <h1>単位管理アプリ</h1>
        {data !== null && (
          <nav aria-label="画面の切り替え">
            {(Object.keys(screenLabels) as Screen[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-label={screenLabels[key] + (key === 'deadlines' && importState.error !== null ? '（要確認）' : '')}
                aria-current={screen === key ? 'page' : undefined}
                onClick={() => openScreen(key)}
              >
                {navIcons[key]}
                <span>
                  {/* 幅が狭いメニューでは「取り込み」だけにする */}
                  {key === 'import' && <span className="wide-only">成績の</span>}
                  {key === 'import' ? '取り込み' : screenLabels[key]}
                </span>
                {key === 'deadlines' && importState.error !== null && (
                  <span className="nav-alert">要確認</span>
                )}
              </button>
            ))}
          </nav>
        )}
        {onSignOut && (
          <button
            type="button"
            className="small sign-out"
            onClick={() =>
              onSignOut().catch((reason: unknown) => setSaveError(errorText(reason)))
            }
          >
            ログアウト
          </button>
        )}
      </header>
      {error !== null && (
        <div className="messages">
          <p role="alert" className="alert">
            {error} 元の記録を消さないように、操作を止めています。
          </p>
        </div>
      )}
      {data !== null && (
        <>
          <div className="messages">
            {saveError !== null && (
              <p role="alert" className="alert">
                変更を保存できませんでした。{saveError}
              </p>
            )}
            <CalendarChanges
              changes={data.calendarChanges}
              onConfirm={() => saveChange({ ...data, calendarChanges: [] })}
            />
            <PlanChanges changes={planChanges} onClose={() => setPlanChanges([])} />
          </div>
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
              onSave={save}
            />
          )}
          {screen === 'import' && <ImportScreen data={data} onSave={save} sampleGradePage={sampleGradePage} />}
        </>
      )}
    </main>
  )
}

export default App
