import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// vitest/config の defineConfig を使うと、Viteの設定とテストの設定を1つのファイルに書ける
export default defineConfig({
  plugins: [react()],
  test: {
    // ルールは画面と切り離してテストするので、ブラウザのまねをしない環境で動かす
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
