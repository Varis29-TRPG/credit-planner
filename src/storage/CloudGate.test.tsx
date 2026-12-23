// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import { CloudGate } from './CloudGate.tsx'
import type { PlannerStore } from './plannerStore.ts'

const used = { ...emptyPlannerData, subjects: [{ code: 'ZA01' }] } as unknown as PlannerData
const fakeStore = (data: PlannerData) => ({
  load: vi.fn<PlannerStore['load']>(async () => data),
  save: vi.fn<PlannerStore['save']>(async () => undefined),
})
let root: Root
let container: HTMLElement
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.createElement('div')
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  vi.unstubAllGlobals()
})
const open = (cloud: PlannerStore, local: PlannerStore) =>
  act(async () =>
    root.render(
      <CloudGate cloud={cloud} local={local} onSignOut={vi.fn()}>
        <p>アプリ</p>
      </CloudGate>,
    ),
  )
const press = (label: string) =>
  act(async () => {
    const button = [...container.querySelectorAll('button')].find((b) => b.textContent === label)
    button!.click()
  })

test('クラウドに科目があれば、そのまま開く。ブラウザの記録には触らない', async () => {
  const cloud = fakeStore(used)
  const local = fakeStore(used)
  await open(cloud, local)
  expect(container.textContent).toBe('アプリ')
  expect(cloud.save).not.toHaveBeenCalled()
})

test('引っ越しを選ぶと、ブラウザの記録をクラウドに保存して開く。元の記録は消さない', async () => {
  const cloud = fakeStore(emptyPlannerData)
  const local = fakeStore(used)
  await open(cloud, local)
  expect(container.textContent).toContain('1科目の記録')
  await press('クラウドに移す')
  expect(cloud.save).toHaveBeenCalledExactlyOnceWith(used)
  expect(local.save).not.toHaveBeenCalled()
  expect(container.textContent).toBe('アプリ')
})

test('引っ越しに失敗したら、開かずに理由を出し、もう一度押せる', async () => {
  const cloud = fakeStore(emptyPlannerData)
  cloud.save.mockRejectedValueOnce(new Error('つながりません'))
  await open(cloud, fakeStore(used))
  await press('クラウドに移す')
  expect(container.querySelector('[role=alert]')?.textContent).toContain('つながりません')
  await press('クラウドに移す')
  expect(container.textContent).toBe('アプリ')
})

test('クラウドを読めなければ、空の記録として開かない。もう一度読み込める', async () => {
  const cloud = fakeStore(used)
  cloud.load.mockRejectedValueOnce(new Error('許可がありません'))
  await open(cloud, fakeStore(emptyPlannerData))
  expect(container.textContent).toContain('許可がありません')
  expect(container.textContent).not.toContain('アプリ</p>')
  await press('もう一度読み込む')
  expect(container.textContent).toBe('アプリ')
})
