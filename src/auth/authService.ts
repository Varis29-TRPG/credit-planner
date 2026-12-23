/** ログインの窓口（F-15）。画面はこの形だけを知っていて、Firebaseのことは知らない */

/** ログインしている人。名前やメールアドレスは、使わないので持たない（N-02） */
export interface SignedInUser {
  uid: string
}

export interface AuthService {
  /** ログインの状態が分かったときと、変わったときに呼ぶ。返した関数を呼ぶと、知らせるのをやめる */
  observe(onChange: (user: SignedInUser | null) => void): () => void
  /** Googleアカウントでログインする。自分で画面を閉じてやめたときは、何もせずに終わる */
  signIn(): Promise<void>
  signOut(): Promise<void>
}
