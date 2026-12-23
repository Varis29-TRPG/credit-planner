// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { checkOnReturn } from './checkOnReturn.ts'

function show(state: DocumentVisibilityState) {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
  document.dispatchEvent(new Event('visibilitychange'))
}
afterEach(() => vi.restoreAllMocks())

test('戻ってきたときだけ、新しい版を調べる。やめたら調べない', () => {
  const check = vi.fn(async () => undefined)
  const stop = checkOnReturn(document, check)
  show('hidden')
  expect(check).not.toHaveBeenCalled()
  show('visible')
  expect(check).toHaveBeenCalledOnce()
  stop()
  show('visible')
  expect(check).toHaveBeenCalledOnce()
})

test('電波がなくて調べられなくても、止まらず、次にまた調べる', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  const check = vi.fn(async () => Promise.reject(new Error('offline')))
  const stop = checkOnReturn(document, check)
  show('visible')
  await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce())
  show('visible')
  expect(check).toHaveBeenCalledTimes(2)
  stop()
})
