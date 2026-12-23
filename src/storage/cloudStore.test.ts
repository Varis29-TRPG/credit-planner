import { describe, expect, test, vi } from 'vitest'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import { createCloudStore, maxBytes, type RemoteDocument, type RemoteStorage } from './cloudStore.ts'
import { describeStorageError } from './firestoreError.ts'
import { shouldOfferMigration, summarizeRecord } from './migration.ts'
import { ConflictError } from './plannerStore.ts'

/** Firestoreのまねをする保存場所。何台もの端末から使える */
function fakeRemote() {
  let current: RemoteDocument | null = null
  const watchers = new Set<(document: RemoteDocument | null) => void>()
  const remote: RemoteStorage = {
    read: async () => current,
    async write(json, expected) {
      // 本物と同じように、少し時間がかかる
      await new Promise((resolve) => setTimeout(resolve, 1))
      if ((current?.revision ?? 0) !== expected) throw new ConflictError()
      current = { json, revision: expected + 1 }
      for (const watcher of watchers) watcher(current)
    },
    watch(onChange) {
      watchers.add(onChange)
      onChange(current)
      return () => watchers.delete(onChange)
    },
  }
  return { remote, get: () => current, watchers }
}
const withBuffer = (bufferDays: number): PlannerData => ({
  ...emptyPlannerData,
  settings: { ...emptyPlannerData.settings, bufferDays },
})
const bufferOf = (data: PlannerData) => data.settings.bufferDays
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

describe('保存と読み込み', () => {
  test('まだ保存していなければ、空の記録を返す。保存したら、そのまま読める', async () => {
    const store = createCloudStore(fakeRemote().remote)
    expect(await store.load()).toEqual(emptyPlannerData)
    await store.save(withBuffer(3))
    expect(await store.load()).toEqual(withBuffer(3))
  })

  test('続けて何度も保存しても、自分どうしで食い違わず、最後の内容が残る', async () => {
    const { remote, get } = fakeRemote()
    const store = createCloudStore(remote)
    await store.load()
    await Promise.all([1, 2, 3, 4].map((days) => store.save(withBuffer(days))))
    expect(bufferOf(await store.load())).toBe(4)
    expect(get()?.revision).toBe(4)
  })

  test('壊れた記録は、空とみなさずにエラーにする', async () => {
    const { remote } = fakeRemote()
    await remote.write('{こわれた', 0)
    await expect(createCloudStore(remote).load()).rejects.toThrow('読み込めません')
  })

  test('大きすぎる記録は、送る前に止める', async () => {
    const { remote, get } = fakeRemote()
    const memo = 'あ'.repeat(maxBytes / 3)
    const day = { id: 'x', start: '2027-01-01', end: '2027-01-01', memo } as const
    const store = createCloudStore(remote)
    await expect(store.save({ ...emptyPlannerData, blockedDays: [day] })).rejects.toThrow('大きくなりすぎて')
    expect(get()).toBeNull()
  })
})

describe('2台の端末で使う', () => {
  async function twoDevices() {
    const shared = fakeRemote()
    const pc = createCloudStore(shared.remote)
    const phone = createCloudStore(shared.remote)
    await pc.save(withBuffer(1))
    await Promise.all([pc.load(), phone.load()])
    return { ...shared, pc, phone }
  }

  test('片方で変えると、もう片方に届く。自分の保存は、自分には知らせない', async () => {
    const { pc, phone } = await twoDevices()
    const onPc = vi.fn()
    const onPhone = vi.fn()
    pc.subscribe!(onPc, vi.fn())
    phone.subscribe!(onPhone, vi.fn())
    await phone.save(withBuffer(5))
    await settle()
    expect(onPc.mock.calls.map(([data]) => bufferOf(data))).toEqual([5])
    expect(onPhone).not.toHaveBeenCalled()
    // 届いた内容に続けて、保存できる
    await pc.save(withBuffer(6))
    expect(bufferOf(await phone.load())).toBe(6)
  })

  test('古い画面からの保存で、もう片方の変更を消さない', async () => {
    const { pc, phone } = await twoDevices()
    await phone.save(withBuffer(5))
    await expect(pc.save(withBuffer(9))).rejects.toThrow(ConflictError)
    expect(bufferOf(await pc.load())).toBe(5)
    await pc.save(withBuffer(9))
    expect(bufferOf(await phone.load())).toBe(9)
  })

  test('食い違ったときに続けて送っていた保存も、上書きしない', async () => {
    const { pc, phone } = await twoDevices()
    await phone.save(withBuffer(5))
    const results = await Promise.allSettled([pc.save(withBuffer(8)), pc.save(withBuffer(9))])
    expect(results.map(({ status }) => status)).toEqual(['rejected', 'rejected'])
    expect(bufferOf(await phone.load())).toBe(5)
  })

  test('保存している間に届いた古い内容で、画面を戻さない', async () => {
    const { pc } = await twoDevices()
    const onPc = vi.fn()
    pc.subscribe!(onPc, vi.fn())
    await Promise.all([pc.save(withBuffer(2)), pc.save(withBuffer(3))])
    await settle()
    expect(onPc).not.toHaveBeenCalled()
  })

  test('知らせるのをやめられる。読めない内容が届いたら、エラーとして知らせる', async () => {
    const { pc, remote, watchers } = await twoDevices()
    const onChange = vi.fn()
    const onError = vi.fn()
    const stop = pc.subscribe!(onChange, onError)
    await remote.write('{こわれた', 1)
    expect(onError).toHaveBeenCalledOnce()
    expect(onChange).not.toHaveBeenCalled()
    stop()
    expect(watchers.size).toBe(0)
  })
})

describe('引っ越し', () => {
  const used = { ...emptyPlannerData, subjects: [{ code: 'ZA01' }] } as unknown as PlannerData

  test('クラウドが空で、このブラウザに科目があるときだけ勧める', () => {
    expect(shouldOfferMigration(emptyPlannerData, used)).toBe(true)
    expect(shouldOfferMigration(used, used)).toBe(false)
    expect(shouldOfferMigration(emptyPlannerData, emptyPlannerData)).toBe(false)
  })

  test('何が移るかを数える', () => {
    const tasks = [{ status: 'done' }, { status: 'notStarted' }] as PlannerData['tasks']
    expect(summarizeRecord({ ...used, tasks })).toEqual({ subjectCount: 1, doneTaskCount: 1 })
  })
})

test('Firestoreのエラーを、分かる文にする', () => {
  expect(describeStorageError({ code: 'permission-denied' }).message).toContain('ルール')
  expect(describeStorageError({ code: 'unavailable' }).message).toContain('つながりません')
  const conflict = new ConflictError()
  expect(describeStorageError(conflict)).toBe(conflict)
})
