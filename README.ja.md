# MCP Product Manager

[English](README.md) · [繁體中文](README.zh-TW.md) · [简体中文](README.zh-CN.md) · **日本語**

**アプリの機能を AI から使えるようにします。** 例えば、お客様が茶葉の価格を尋ねると、AI が商品番号で現在の価格を照会します。公開する操作は自分で選べます。データは引き続き自分のアプリが提供します。

## 既存の API からコマンド一つで MCP サーバーを作る

OpenAPI 3 の JSON ファイルがあるディレクトリで、`getProduct` を公開したい GET 操作の `operationId` に置き換えて実行します。Node.js 22.x（22.13 以降）または 24 以降と npm が必要です。GitHub からツールを取得し、新しいディレクトリにローカルの stdio サーバーを生成します。

```sh
npx --yes --ignore-scripts https://codeload.github.com/lslabs-studio/lslabs-mcp-product-manager/tar.gz/main connect openapi.json --get getProduct --out product-mcp
```

公開 HTTPS サーバーが一つある定義を使うか、`--base https://api.example.com/v1` を実際の API の URL に置き換えて指定します。対象は OpenAPI 3.0 と 3.1 の一部で、パスとクエリのパラメーターは単一の値に限ります。`product-mcp/tools.json` と接続先を確認し、`product-mcp/client.local.json` を使って MCP クライアントを設定します。クライアントがサーバーを起動し、呼び出すたびに API に問い合わせます。生成だけでは登録も動作確認も行いません。認証や書き込みが不要で、公開できる JSON に限ってください。

## AI アシスタントに任せたい場合

プロジェクトのディレクトリで以下を実行して Skill をインストールします。Claude Code の場合は末尾を `.claude/skills` に変更します。MCP クライアントの設定は変わりません。

```sh
npx --yes --ignore-scripts https://codeload.github.com/lslabs-studio/lslabs-mcp-product-manager/tar.gz/main install --to .agents/skills
```

> アプリの API 定義を読み、利用者の役に立つ公開の照会機能を一つ選んで MCP にしてください。実在する商品と、存在しない番号で試した結果を見せてください。変更や予約の操作は除いてください。

OpenAPI ファイルがなければ、公開ルートの実装とテストを基に、アシスタントが必要な定義を作成できます。CLI にはその定義が必要です。`connect openapi.json --list` で対象の操作を確認できます。商品データしかない場合は、下の固定データによる検索を使います。

## 呼び出すたびに更新される商品データで試す

ソースのルートで `node examples/service/app.mjs 43120` を起動し、別のターミナルで同じディレクトリから次のコマンドを実行します。

```sh
node cli.mjs connect examples/service/openapi.json --get getProduct --base http://127.0.0.1:43120/v1 --allow-local --out live
node live/verify.mjs getProduct '{"sku":"tea"}'
```

最後の行を再実行すると、茶葉の価格は 180 のままで `revision` が増えます。Ctrl+C でサンプルを停止します。ローカル接続の許可はこの練習用です。自分の API の候補を見るには `node cli.mjs connect openapi.json --list` を実行します。

## API がまだない場合

公開の時間割を AI に渡し、予約を受け付けずに授業だけを検索できるツールと、授業のない日のテストを依頼します。以下はソースのルートでオフライン実行できます。

```sh
node cli.mjs make examples/studio.json --out trial
node cli.mjs tso diff trial/queries.json --strict
```

出力先には新しいフォルダー名を指定します。[時間割の例](examples/studio.json)には 2 つの説明文、公開項目、4 件の検索条件とそれぞれの期待値が入っています。`make` は生成したサーバーを起動して `tools/list` と `tools/call` を確かめます。実際の応答は `trial/proof.json` の `calls[].reply` で確認できます。

`{"class":"Yoga","level":"beginner"}` は土曜日の行を返します。`{"day":"Friday"}` は `unknown` と空の配列を返します。正規化した項目の値が完全に一致する行だけを検索します。固定データのため、自然言語の解釈、リアルタイムの空き確認、予約はできません。語の比較には入力した 2 つの説明文をそのまま使います。

## 合計点に表れない取りこぼしを見つける

```sh
node cli.mjs tso diff
```

どちらの版も架空の質問 5 件中 **4 件** が該当します。「Where is my shipment?」が外れ、新たに「Locate my delivery」が該当します。組み込み例の終了コードは 0 です。CI では完全なツール一覧と[正解ラベルを付けた質問](packages/mcp/tso-lint/docs/queries.md)を用意し、`node cli.mjs tso diff --before old.json --after new.json --cases queries.json` を使います。改悪があれば 1 を返し、`--strict` を加えると以前からの失敗も検出します。

BM25 は語の重なりを基に順位を付けます。モデルが実際に選んだツール、渡した引数、回答の正しさには別の証拠が必要です。各クライアントの観測記録を読み込めます。記録が足りない場合や矛盾がある場合は判定を保留します。

## インストールする範囲を選ぶ

```sh
npm pack --offline --ignore-scripts --workspace @lslabs-studio/tso-lint
```

このコマンドで [tso-lint](packages/mcp/tso-lint/README.md) だけをパッケージ化できます。別のプロジェクトで `npm install --offline --ignore-scripts --no-audit /path/to/archive.tgz` を使ってローカルのアーカイブをインストールし、`npm exec --offline -- tso-lint diff` を実行します。npm での公開は不要です。

Skill だけが必要な場合は `node cli.mjs install --to ../my-skills` を実行します。`connect`、`make`、`tso` とガイド機能をコピーし、クライアントへの登録は行いません。[詳細な実験](docs/study.md)の案内は繁体字中国語です。開発用の質問と封印した検証用の質問を分けます。実モデルの組み込み実行機能は Claude Code のみで、対応する契約と利用枠の事前承認が必要です。

ソース全体とルートの `npm pack` にはローカルの [AX Replay と Checkout Lab の例](EXAMPLES.md)も含まれます。`research` は Frankfurter 専用で、明示的に `--allow-live` を付ける必要があります。通信やモデルを有効にする前に[データの扱い](SECURITY.md)をご確認ください。

[検索ツールを作る](guide/make.md) · [開発とテスト](CONTRIBUTING.md) · [MIT](LICENSE)
