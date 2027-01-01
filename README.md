# hiyocord-service-workers

hiyocordのサービスのテンプレートです。配布すると、利用者はnexusの管理画面の「サービスを追加」にこのリポジトリのURLを入力するだけで、自分のCloudflareに配置できます。

## 作り方
1. このリポジトリをテンプレートにして、公開リポジトリを作る
2. `packages/workers/src` にコマンドを書き、`register.ts` に登録する
3. `packages/workers/src/manifest.ts` に、名前、説明、必要な権限を書く
4. `hiyocord-service.json` の `id` と `channel` を決める。**配布した後は変えない**

利用者に入力してもらう値(APIキーなど)は、`packages/workers/package.json` の `inputs` に書きます。Workerの環境変数として読めます。

```json
"inputs": [{ "name": "API_KEY", "label": "APIキー", "help": "〇〇の画面で発行します", "secret": true }]
```

KVを使うときは、`wrangler.jsonc` に `"kv_namespaces": [{ "binding": "DATA" }]` のようにIDなしで書きます。配置するときに利用者のKVが作られます。

## 配布する
### 初回だけ
1. 署名鍵を作る
   ```bash
   npx gen-key --format=json
   ```
2. SettingsのEnvironmentsで `release` を作り、Required reviewersに自分を設定する。Secretの `RELEASE_SIGNING_KEY` に `private_key` を登録する。**秘密鍵は控えておく。** 失うと、配置済みの利用者に更新を届けられなくなる
3. `hiyocord-service.json` の `public_key` に、`public_key` を書く

### 毎回
1. `packages/workers/package.json` の `version` を上げてマージする
2. Actionsから `release` を実行する

配置済みの利用者には、1日以内に自動で届きます。メジャー版を上げる更新と、KVなどが増える更新は、自動では入りません。

## CIでの確認
CIは、配布するのと同じ成果物を実際に動かし、`/health` と、引数のいらない全コマンドに応答するかを確かめます。依存の更新で動かなくなったことに、配布する前に気づくためです。手元では次のように実行します。

```bash
npm run build && npm run pack && npm run smoke
```

## 動作確認のURL
updaterは新しい版に切り替える前に `/health` を呼びます。200と自分の版のID(`version_id`)を返さなければ、前の版に戻します。必要な設定が揃っているかも、ここで確かめてください。
