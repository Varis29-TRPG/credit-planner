# 締切の取り込みの準備（APIキーの作り方）

大学の公開カレンダーを読むには、Google Calendar APIの「APIキー」が必要。公開カレンダーを読むだけなので、自分のカレンダーの中身は読めない。

## 1. Google Cloudでキーを作る

1. [Google Cloudの画面](https://console.cloud.google.com/)を開き、自分のGoogleアカウントでログインする
2. 画面上のプロジェクト名を押し、「新しいプロジェクト」で `credit-planner` という名前のプロジェクトを作って、選ぶ
3. [Google Calendar APIのページ](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com)を開き、「有効にする」を押す
4. [認証情報のページ](https://console.cloud.google.com/apis/credentials)を開き、「認証情報を作成」→「APIキー」を選ぶ
5. キーに制限を付ける
   - アプリケーションの制限：「ウェブサイト」を選び、`http://localhost:5173/*` を足す
   - APIの制限：「キーを制限」を選び、「Google Calendar API」だけにチェックを入れる

画面の言葉や順番は変わることがある。Calendar APIを読むだけなら、カード登録などの支払いの設定はしなくてよい。

## 2. アプリにキーを入れる

1. プロジェクトのフォルダにある `.env.local` を開く（なければ `.env.example` をコピーして作る）
2. `VITE_GOOGLE_CALENDAR_API_KEY=` のすぐうしろに、キーを貼って保存する
3. アプリを開き直し、「締切」の画面で「今すぐ読み直す」を押す

`.env.local` は `.gitignore` に入れてあるので、GitHubには上がらない。

## 知っておくこと

ブラウザで動くアプリに入れたキーは、アプリを公開すると誰でも見られる。本当の守りは、1の5で付けた制限（使えるAPIと、使える場所）である。アプリを公開するとき（フェーズ4）は、公開先のアドレスも「ウェブサイト」の制限に足す。
