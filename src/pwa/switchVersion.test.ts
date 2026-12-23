import { expect, test, vi } from 'vitest'
import { switchVersion } from './switchVersion.ts'

class FakeWorker extends EventTarget {
  state: ServiceWorkerState = 'installed'
  postMessage = vi.fn()
  change(state: ServiceWorkerState) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
}

test('新しい版が動き出してから、読み込み直す', () => {
  const worker = new FakeWorker()
  const reload = vi.fn()
  switchVersion(worker as unknown as ServiceWorker, reload)
  expect(worker.postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'SKIP_WAITING' })
  worker.change('activating')
  expect(reload).not.toHaveBeenCalled()
  worker.change('activated')
  expect(reload).toHaveBeenCalledOnce()
})

test('別のタブがもう切り替えていたら、すぐに読み込み直す', () => {
  const reload = vi.fn()
  switchVersion(null, reload)
  expect(reload).toHaveBeenCalledOnce()
})
