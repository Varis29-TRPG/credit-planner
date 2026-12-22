import { expect, test } from 'vitest'

// テストの仕組みが動くことだけを確かめる、中身のないテスト。
// フェーズ1で本物のテストができたら消してよい
test('Vitestが動く', () => {
  expect(true).toBe(true)
})
