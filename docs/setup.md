# 準備の手順

- A. 締切の取り込み（Google Calendar APIのキー）
- B. ログインと同期（Firebase）

## A. 締切の取り込み

大学の公開カレンダーを読むには、Google Calendar APIの「APIキー」が必要。公開カレンダーを読むだけなので、自分のカレンダーの中身は読めない。

### 1. Google Cloudでキーを作る

1. [Google Cloudの画面](https://console.cloud.google.com/)を開き、自分のGoogleアカウントでログインする
2. 画面上のプロジェクト名を押し、「新しいプロジェクト」で `credit-planner` という名前のプロジェクトを作って、選ぶ
3. [Google Calendar APIのページ](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com)を開き、「有効にする」を押す
4. [認証情報のページ](https://console.cloud.google.com/apis/credentials)を開き、「認証情報を作成」→「APIキー」を選ぶ
5. キーに制限を付ける
   - アプリケーションの制限：「ウェブサイト」を選び、`http://localhost:5173/*` を足す
   - APIの制限：「キーを制限」を選び、「Google Calendar API」だけにチェックを入れる

画面の言葉や順番は変わることがある。Calendar APIを読むだけなら、カード登録などの支払いの設定はしなくてよい。

### 2. アプリにキーを入れる

1. プロジェクトのフォルダにある `.env.local` を開く（なければ `.env.example` をコピーして作る）
2. `VITE_GOOGLE_CALENDAR_API_KEY=` のすぐうしろに、キーを貼って保存する
3. アプリを開き直し、「締切」の画面で「今すぐ読み直す」を押す

`.env.local` は `.gitignore` に入れてあるので、GitHubには上がらない。

### 知っておくこと

ブラウザで動くアプリに入れたキーは、アプリを公開すると誰でも見られる。本当の守りは、1の5で付けた制限（使えるAPIと、使える場所）である。アプリを公開するとき（フェーズ4）は、公開先のアドレスも「ウェブサイト」の制限に足す。

## B. ログインと同期

無料のSparkプランだけを使う。カード情報は登録しない。「Blazeにアップグレード」には進まない。

### 1. Firebaseのプロジェクトを作る

1. [Firebaseの画面](https://console.firebase.google.com/)を開き、Aと同じGoogleアカウントでログインする
2. 新しいプロジェクトを作るボタンを押し、画面の下の「Google Cloud プロジェクトに Firebase を追加」を選んで、Aで作った `credit-planner` を選ぶ
3. Googleアナリティクスは使わないので、オフにして進む

### 2. アプリを登録する

1. プロジェクトの最初の画面で、ウェブのアイコン（`</>`）を押す
2. 名前に `credit-planner` と入れて登録する（Firebase Hostingのチェックは、今は入れない）
3. 表示された `firebaseConfig` の値を、`.env.local` に写す（引用符と、最後のコンマは入れない）

| firebaseConfigの項目 | .env.local の行 |
|---|---|
| apiKey | `VITE_FIREBASE_API_KEY=` |
| authDomain | `VITE_FIREBASE_AUTH_DOMAIN=` |
| projectId | `VITE_FIREBASE_PROJECT_ID=` |
| appId | `VITE_FIREBASE_APP_ID=` |

### 3. Googleでのログインを有効にする

1. 左のメニューから「Authentication」を開き、「始める」を押す
2. 「ログイン方法」で「Google」を選び、有効にして、サポートメールに自分のアドレスを選んで保存する
3. 「設定」の「承認済みドメイン」に `localhost` がなければ足す

### 4. データの保存場所を作る

1. 左のメニューから「Firestore」を開き、「データベースの作成」を押す
2. エディションは「Standard」、場所は `asia-northeast1`（東京）を選ぶ。場所はあとから変えられない
3. 「本番環境モード」を選ぶ（最初は誰も読み書きできない。自分だけが使えるルールは、保存先を移すときに設定する）

### 5. 自分だけが読み書きできるようにする

1. Firestoreの画面の「ルール」（「セキュリティ」の中にあることもある）を開く
2. 書いてある内容を全部消し、このフォルダの `firestore.rules` の中身を全部貼る
3. 「公開」を押す

`firestore.rules` を変えたときは、もう一度貼って公開する。

## C. インターネットに公開する

Firebase Hostingに公開すると、`https://（プロジェクトID）.web.app` で開けるようになる。Bの設定が終わってから行う。

### 1. 最初の1回だけ

1. プロジェクトのフォルダに `.firebaserc` を作り、公開先を書く（GitHubには上がらない）
   ```json
   { "projects": { "default": "（プロジェクトID）" } }
   ```
2. `npm run deploy:login` を実行し、開いたブラウザで、Firebaseのプロジェクトを作ったGoogleアカウントでログインする
3. [認証情報のページ](https://console.cloud.google.com/apis/credentials)で、Aで作ったカレンダー用のキーを開き、「ウェブサイト」の制限に `https://（プロジェクトID）.web.app/*` を足す（足さないと、公開したアプリで締切を読み込めない）

### 2. 公開する（アプリを直すたびに）

`npm run deploy` を実行する。テスト・書き方の点検・組み立てを順に行い、どれかに失敗したら公開しない。

開いたままのアプリには「アプリの新しい版があります」と出る。

### 知っておくこと

- 公開されるのは `dist` フォルダの中身だけ。記録、シラバスのデータ、`.env.local` のファイルは入らない
- 公開をやめるときは、Firebaseの画面の「Hosting」から止められる
- ログインした状態はこのPCに残る。消すときは `npx firebase-tools logout` を実行する
