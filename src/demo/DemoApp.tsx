/** デモ表示（F-16、仕様書 S-08）。本物と同じ画面を、架空のデータで動かす */
import { useState } from 'react'
import App from '../App.tsx'
import { todayInJapan } from '../domain/date.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { PlannerStore } from '../storage/plannerStore.ts'
import { fetchDemoCalendars } from './demoCalendar.ts'
import { createDemoData, createDemoGradePage } from './demoData.ts'
import { closeDemo } from './demoMode.ts'

/** どこにも保存しない。開き直すと最初の状態に戻る */
function createDemoStore(initial: PlannerData): PlannerStore {
  let current = initial
  return {
    load: async () => current,
    save: async (data) => {
      current = data
    },
  }
}

const fetchCalendars = async () => fetchDemoCalendars(todayInJapan(), true)

export default function DemoApp() {
  const [store] = useState(() => createDemoStore(createDemoData(new Date())))
  const [sampleGradePage] = useState(() => createDemoGradePage(todayInJapan(), true))
  return (
    <>
      <div className="demo-bar">
        <span>デモ表示中（架空のデータ）</span>
        <button type="button" className="small" onClick={closeDemo}>
          終わる
        </button>
      </div>
      <details className="demo-guide">
        <summary>このデモで試せること</summary>
        <ul>
          <li>「今日」：作業を「完了」「途中まで」「できなかった」で記録すると、計画が組み直されます</li>
          <li>「締切」：アプリが読み取れなかった予定を割り当てると、書き方を覚えます</li>
          <li>「締切」の「今すぐ読み直す」：大学が締切を早めたときの知らせが出ます</li>
          <li>「成績の取り込み」：見本の成績ページを読み込み、今の記録との違いを確かめられます</li>
        </ul>
        <p className="note">変えた内容はどこにも保存しません。開き直すと最初の状態に戻ります。</p>
      </details>
      <App store={store} fetchCalendars={fetchCalendars} sampleGradePage={sampleGradePage} />
    </>
  )
}
