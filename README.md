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

鍵やトークンなど、サービスが自分で作れる値は、`setup` を `true` にします。利用者の入力は、必要なものだけにしてください。

```json
"inputs": [{ "name": "JWT_KEY", "setup": true }]
```

値がないときは、`/health` で `{ "version_id": "...", "missing": ["JWT_KEY"] }` を503で返します。updaterが `packages/workers/src/index.ts` でexportした `Setup` を呼び出し、返された値を保存します。`Setup` は、何度呼び出されても問題ないように実装してください。

```ts
export class Setup extends WorkerEntrypoint<Env> {
  override async fetch(request: Request) {
    const { names } = await request.json<{ names: string[] }>();
    return Response.json({ version_id: this.env.CF_VERSION_METADATA.id, values: await createValues(names) });
  }
}
```

利用者にも変更を許可する場合は `"editable": true` を加えます。詳しくは、hiyocord-updaterの[サービスが作る値](https://github.com/hiyocord/hiyocord-updater/blob/master/docs/design.md#サービスが作る値)を参照してください。

KVを使うときは、`wrangler.jsonc` に `"kv_namespaces": [{ "binding": "DATA" }]` のようにIDなしで書きます。配置するときに利用者のKVが作られます。

## 配布する
`packages/workers/package.json` の `version` を上げてマージすると、CIが自動でGitHub Releaseを作成します。`version` を変えていないマージでは、何も公開しません。

デプロイ済みの利用者の環境には、1日以内に自動で反映されます。メジャーアップデートと、KVなどのリソースが増える更新は、自動では反映されません。

## CIでの確認
CIは、配布するのと同じ成果物を実際に動かし、`/health` と、引数のいらない全コマンドに応答するかを確かめます。`setup` の値があれば、`Setup` を呼び出して作った値で動かします。依存の更新で動かなくなったことに、配布する前に気づくためです。手元では次のように実行します。

```bash
npm run build && npm run pack && npm run smoke
```

## 動作確認のURL
updaterは新しい版に切り替える前に `/health` を呼びます。200と自分の版のID(`version_id`)を返さなければ、前の版に戻します。必要な設定が揃っているかも、ここで確かめてください。
