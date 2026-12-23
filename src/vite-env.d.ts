/// <reference types="vite-plugin-pwa/react" />

interface ImportMetaEnv {
  /** Google Calendar APIのキー。.env.local に書く（docs/setup.md） */
  readonly VITE_GOOGLE_CALENDAR_API_KEY?: string
  /** Firebaseの設定。全部空なら、ログインなしでこのブラウザだけで使う */
  readonly VITE_FIREBASE_API_KEY?: string
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
  readonly VITE_FIREBASE_APP_ID?: string
}
