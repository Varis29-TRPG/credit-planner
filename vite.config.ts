import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

// vitest/config の defineConfig を使うと、Viteの設定とテストの設定を1つのファイルに書ける
export default defineConfig({
  plugins: [
    react(),
    // ホーム画面に置けるようにし、画面のファイルを端末に保存する（docs/spec.md の3.18）。
    // 開発中の画面では動かない。確かめるときは build してから preview を使う
    VitePWA({
      // 新しい版には、利用者が「更新する」を押したときに切り替える
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: '単位管理アプリ',
        short_name: '単位管理',
        description: '通信制大学の学習計画を、締切から逆算して「今日やること」にするアプリ',
        lang: 'ja',
        start_url: '/',
        display: 'standalone',
        theme_color: '#1d2352',
        background_color: '#1d2352',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // /__/ で始まる場所は、公開後にFirebaseがログインで使うので、アプリの画面に置き換えない
        navigateFallbackDenylist: [/^\/__\//],
      },
    }),
  ],
  test: {
    // ルールは画面と切り離してテストするので、ブラウザのまねをしない環境で動かす
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
