# MCP Product Manager

[English](README.md) · [繁體中文](README.zh-TW.md) · [简体中文](README.zh-CN.md) · **日本語**

**MCP ツールの説明を書き換えると、これまで拾えなかった質問を拾える一方で、別の質問を取りこぼすことがあります。** このツールでは 2 つのツール一覧をオフラインで比較できます。読み取り専用サーバーを起動して、stdio で受け取った各行を照合することもできます。

リポジトリのルートで以下の例を実行します。Node.js 22.x（22.13 以降）または 24 以降を使用してください。実行時の追加パッケージ、ログイン、モデル呼び出し、ネット接続は不要です。

## 合計点に表れない取りこぼしを見つける

```sh
node cli.mjs tso diff
```

どちらの版も架空の質問 5 件中 **4 件** が該当します。「Where is my shipment?」が外れ、新たに「Locate my delivery」が該当します。組み込み例の終了コードは 0 です。CI では完全なツール一覧と[正解ラベルを付けた質問](packages/mcp/tso-lint/docs/queries.md)を用意し、`node cli.mjs tso diff --before old.json --after new.json --cases queries.json` を使います。改悪があれば 1 を返し、`--strict` を加えると以前からの失敗も検出します。

BM25 は語の重なりを基に順位を付けます。モデルが実際に選んだツール、渡した引数、回答の正しさには別の証拠が必要です。各クライアントの観測記録を読み込めます。記録が足りない場合や矛盾がある場合は判定を保留します。

## ローカルサーバーの応答を期待値と照合する

```sh
node cli.mjs make examples/studio.json --out trial
node cli.mjs tso diff trial/queries.json --strict
```

出力先には新しいフォルダー名を指定します。[時間割の例](examples/studio.json)には 2 つの説明文、公開項目、4 件の検索条件とそれぞれの期待値が入っています。`make` は生成したサーバーを起動して `tools/list` と `tools/call` を確かめます。実際の応答は `trial/proof.json` の `calls[].reply` で確認できます。

`{"class":"Yoga","level":"beginner"}` は土曜日の行を返します。`{"day":"Friday"}` は `unknown` と空の配列を返します。正規化した項目の値が完全に一致する行だけを検索します。固定データのため、自然言語の解釈、リアルタイムの空き確認、予約はできません。語の比較には入力した 2 つの説明文をそのまま使います。

## インストールする範囲を選ぶ

```sh
npm pack --offline --ignore-scripts --workspace @lslabs-studio/tso-lint
```

このコマンドで [tso-lint](packages/mcp/tso-lint/README.md) だけをパッケージ化できます。別のプロジェクトで `npm install --offline --ignore-scripts --no-audit /path/to/archive.tgz` を使ってローカルのアーカイブをインストールし、`npm exec --offline -- tso-lint diff` を実行します。npm での公開は不要です。

Skill だけが必要な場合は `node cli.mjs install --to ../my-skills` を実行します。`make`、`tso` とガイド機能をコピーし、クライアントへの登録は行いません。[詳細な実験](docs/study.md)の案内は繁体字中国語です。開発用の質問と封印した検証用の質問を分けます。実モデルの組み込み実行機能は Claude Code のみで、対応する契約と利用枠の事前承認が必要です。

ソース全体とルートの `npm pack` にはローカルの [AX Replay と Checkout Lab の例](EXAMPLES.md)も含まれます。`research` は Frankfurter 専用で、明示的に `--allow-live` を付ける必要があります。通信やモデルを有効にする前に[データの扱い](SECURITY.md)をご確認ください。

[検索ツールを作る](guide/make.md) · [開発とテスト](CONTRIBUTING.md) · [MIT](LICENSE)
