// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { describeAuthError } from './authError.ts'
import { AuthGate } from './AuthGate.tsx'
import type { AuthService, SignedInUser } from './authService.ts'
import { readFirebaseConfig } from './firebaseConfig.ts'

describe('Firebaseの設定を読む', () => {
  const full = {
    VITE_FIREBASE_API_KEY: ' key ',
    VITE_FIREBASE_AUTH_DOMAIN: 'example.firebaseapp.com',
    VITE_FIREBASE_PROJECT_ID: 'example',
    VITE_FIREBASE_APP_ID: '1:2:web:3',
  }

  test('全部あれば読む。前後の空白は取り除く', () => {
    expect(readFirebaseConfig(full)).toEqual({
      apiKey: 'key',
      authDomain: 'example.firebaseapp.com',
      projectId: 'example',
      appId: '1:2:web:3',
    })
  })

  test('1つもなければ、ログインなしで使う', () => {
    expect(readFirebaseConfig({})).toBeNull()
    expect(readFirebaseConfig({ VITE_FIREBASE_API_KEY: ' ', VITE_FIREBASE_APP_ID: '' })).toBeNull()
  })

  test('一部だけなら、足りないものを知らせる', () => {
    expect(() => readFirebaseConfig({ ...full, VITE_FIREBASE_APP_ID: '' })).toThrow('VITE_FIREBASE_APP_ID')
  })
})

describe('ログインのエラー', () => {
  test('自分で閉じただけなら、エラーにしない', () => {
    expect(describeAuthError({ code: 'auth/popup-closed-by-user' })).toBeNull()
    expect(describeAuthError({ code: 'auth/cancelled-popup-request' })).toBeNull()
  })

  test.each([
    ['auth/unauthorized-domain', '承認済みドメイン'],
    ['auth/operation-not-allowed', '有効になっていません'],
    ['auth/api-key-not-valid.-please-pass-a-valid-api-key.', 'APIキー'],
    ['auth/something-new', 'auth/something-new'],
  ])('何をすればよいかを知らせる：%s', (code, expected) => {
    expect(describeAuthError({ code })).toContain(expected)
  })
})

describe('ログインしているときだけ中を見せる', () => {
  let root: Root
  let container: HTMLElement
  let notify: (user: SignedInUser | null) => void
  const stop = vi.fn()
  const signIn = vi.fn<AuthService['signIn']>()
  const auth: AuthService = {
    observe(onChange) {
      notify = onChange
      return stop
    },
    signIn,
    signOut: vi.fn(),
  }
  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    container = document.createElement('div')
    root = createRoot(container)
    await act(async () => root.render(<AuthGate auth={auth}>{(user) => <p>中身：{user.uid}</p>}</AuthGate>))
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })
  const text = () => container.textContent

  test('分かるまでは、中身もログイン画面も出さない', () => {
    expect(text()).toBe('読み込んでいます…')
  })

  test('ログインすると中身を出し、ログアウトすると隠す', async () => {
    await act(async () => notify(null))
    expect(text()).toContain('Googleアカウントでログイン')
    expect(text()).not.toContain('中身')
    await act(async () => notify({ uid: 'me' }))
    expect(text()).toBe('中身：me')
    await act(async () => notify(null))
    expect(text()).not.toContain('中身')
  })

  test('ログインに失敗したら理由を出し、もう一度押せる', async () => {
    signIn.mockRejectedValueOnce(new Error('通信できませんでした'))
    await act(async () => notify(null))
    const button = container.querySelector('button')!
    await act(async () => button.click())
    expect(container.querySelector('[role=alert]')?.textContent).toBe('通信できませんでした')
    expect(button.disabled).toBe(false)
    await act(async () => button.click())
    expect(container.querySelector('[role=alert]')).toBeNull()
  })

  test('画面を離れたら、見張るのをやめる', async () => {
    await act(async () => root.render(null))
    expect(stop).toHaveBeenCalledOnce()
  })
})
