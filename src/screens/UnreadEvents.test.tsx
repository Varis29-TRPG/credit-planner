// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { applyCalendars } from '../calendar/deadlines.ts'
import { sampleEvents } from '../calendar/sampleEvents.ts'
import { emptyPlannerData } from '../domain/plannerData.ts'
import { ConfirmationList, LearnedList, UnreadEventList } from './UnreadEvents.tsx'

const allDay = (id: string, summary: string, date: string, next: string) => ({ id, summary, start: { date }, end: { date: next } })
const initial = applyCalendars(
  emptyPlannerData,
  {
    examCalendar: [
      ...sampleEvents,
      allDay('apr', '4月期 リポート提出期限', '2027-02-24', '2027-02-25'),
      allDay('jun', '6月期 リポート提出期限', '2027-04-20', '2027-04-21'),
    ],
  },
  new Date(),
)
function Screen() {
  const [data, setData] = useState(initial)
  const props = { data, today: '2026-12-24', onChange: setData } as const
  return (
    <>
      <UnreadEventList {...props} />
      <ConfirmationList {...props} />
      <LearnedList {...props} />
    </>
  )
}

let root: Root
let container: HTMLElement
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => root.render(<Screen />))
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})
const button = (label: string) =>
  [...container.querySelectorAll('button')].find((b) => b.textContent === label)!
const press = (label: string) => act(async () => button(label).click())
const choose = (index: number, value: string) =>
  act(async () => {
    const select = container.querySelectorAll('select')[index]
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })

test('種類を選んで割り当てると、覚えた書き方で読んだ予定の確認が出て、確定すると消える', async () => {
  expect(container.textContent).toContain('4月期 リポート提出期限')
  expect(button('割り当てる').disabled).toBe(true)
  await choose(0, 'reportDeadline')
  expect(container.textContent).toContain('「○月期リポート提出期限」という書き方を覚えて')
  await press('割り当てる')
  expect(container.textContent).not.toContain('読み取れなかった予定があります')
  expect(container.textContent).toContain('2027年6月期（2027年度）のリポート締切')
  await press('合っている')
  expect(container.textContent).not.toContain('合っていますか')
  await press('消す')
  expect(container.textContent).toContain('読み取れなかった予定があります')
})

test('予定名と違う期を選ぶと、その予定だけに割り当てることを先に知らせる', async () => {
  await choose(0, 'reportDeadline')
  await choose(1, 'exam:2026:2月期')
  expect(container.textContent).toContain('この予定だけに割り当てます')
  expect(container.textContent).toContain('もうあります')
})
