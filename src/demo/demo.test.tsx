// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { applyCalendars, findUnknownEvents, needsImport } from '../calendar/deadlines.ts'
import { assignEvent, suggestPeriod } from '../calendar/learning.ts'
import { addDays, type DateString } from '../domain/date.ts'
import { readGradePage } from '../gradeImport/readGradePage.ts'
import { compareWithRecords } from '../gradeImport/reconcile.ts'
import { findUnplacedSubjects } from '../plan/assignPeriods.ts'
import { findPendingReports } from '../plan/results.ts'
import { buildStudyPlan } from '../plan/studyPlan.ts'
import { findWarnings } from '../plan/warnings.ts'
import { Root as AppRoot } from '../Root.tsx'
import { findCandidates, newFiscalYear } from '../syllabus/newYearSubjects.ts'
import { fetchDemoCalendars } from './demoCalendar.ts'
import { createDemoData, createDemoGradePage } from './demoData.ts'

const at = (day: DateString) => new Date(`${day}T03:00:00Z`)
/** いつ開いても見せられるように、1年分を10日おきに確かめる */
const days = Array.from({ length: 37 }, (_, i) => addDays('2027-04-01', i * 10))
/** 満たさない日があれば、その日付が結果に出る */
const failingDays = (check: (day: DateString) => boolean) => days.filter((day) => !check(day))

describe('いつ開いても、見せ場がある', () => {
  test('今日の作業と結果待ちがあり、計画に入らない科目や、間に合わない作業がない', () => {
    expect(
      failingDays((day) => {
        const data = createDemoData(at(day))
        const plan = buildStudyPlan(data, day)
        return (
          plan.today.some(({ task }) => task.status !== 'done') &&
          plan.problems.length === 0 &&
          findPendingReports(data).length === 1 &&
          findUnplacedSubjects(data).length === 0 &&
          findCandidates(data, newFiscalYear(day)).entries.length >= 3
        )
      }),
    ).toEqual([])
  })

  test('開いただけでは、大学のカレンダーを読みに行かない', () => {
    const [day] = days
    expect(needsImport(createDemoData(at(day)), at(day))).toBe(false)
  })

  test('読み取れない予定が1つあり、割り当てると警告も消える', () => {
    const calendarWarnings = (data: ReturnType<typeof createDemoData>, day: DateString) =>
      findWarnings(data, day, at(day)).filter(({ message }) => message.includes('読み取れ'))
    expect(
      failingDays((day) => {
        const data = createDemoData(at(day))
        const [event, ...rest] = findUnknownEvents(data.calendarEvents, day)
        if (!event || rest.length > 0 || calendarWarnings(data, day).length === 0) return false
        const next = assignEvent(data, event, 'reportDeadline', suggestPeriod(event))
        return next.learnedPatterns.length === 1 && calendarWarnings(next, day).length === 0
      }),
    ).toEqual([])
  })

  test('読み直すと、締切が1つだけ早まる', () => {
    expect(
      failingDays((day) => {
        const { events } = fetchDemoCalendars(day, true)
        const { calendarChanges } = applyCalendars(createDemoData(at(day)), events, at(day))
        const [change] = calendarChanges
        return calendarChanges.length === 1 && change.to !== null && change.to.end < change.from.end
      }),
    ).toEqual([])
  })

  test('見本の成績ページでは、結果が1つ変わり、科目が1つ増える', () => {
    expect(
      failingDays((day) => {
        const page = readGradePage(createDemoGradePage(day, true))
        if (!page.ok || page.issues.length > 0) return false
        const { entries, missingSubjects } = compareWithRecords(createDemoData(at(day)), page.records)
        const count = (kind: string) => entries.filter((entry) => entry.kind === kind).length
        return count('changed') === 1 && count('new') === 1 && missingSubjects.length === 0
      }),
    ).toEqual([])
  })
})

describe('デモを開く', () => {
  let root: Root
  let container: HTMLElement
  const setItem = vi.spyOn(Storage.prototype, 'setItem')
  const fetcher = vi.fn()
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('fetch', fetcher)
    vi.stubGlobal('scrollTo', vi.fn())
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    window.location.hash = ''
    vi.unstubAllGlobals()
  })
  const press = (label: string) =>
    act(async () => {
      const button = [...container.querySelectorAll('button')].find((b) => b.textContent?.startsWith(label))
      button!.click()
    })

  test('#demo で開き、全部の画面を触れる。どこにも保存せず、外にもつながらない', async () => {
    window.location.hash = '#demo'
    await act(async () => root.render(<AppRoot />))
    await vi.waitFor(() => expect(container.textContent).toContain('デモ表示中'), { timeout: 5000 })
    await vi.waitFor(() => expect(container.textContent).toContain('アプリが決めました'))
    expect(container.textContent).toContain('に間に合わせるため')
    await press('完了')
    for (const [label, expected] of [
      ['科目一覧', '売れる商品の企画術'],
      ['計画', '年度'],
      ['締切', '読み取れなかった予定があります'],
      ['成績の取り込み', '見本の成績ページを読み込む'],
    ]) {
      await press(label)
      expect(container.textContent).toContain(expected)
    }
    await press('締切')
    await press('今すぐ読み直す')
    expect(container.textContent).toContain('早まりました')
    expect(setItem).not.toHaveBeenCalled()
    expect(fetcher).not.toHaveBeenCalled()
  })
})
