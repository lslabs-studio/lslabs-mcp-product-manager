# MCP Product Manager

[English](README.md) · [繁體中文](README.zh-TW.md) · [简体中文](README.zh-CN.md) · **日本語**

**自社サービスのどの機能から AI に任せますか？**

お客様からよく届く質問とサービス資料をエージェントに渡してください。最初に実装する機能を選び、ローカルで MCP サーバーを構築し、実際にツールを呼び出して結果を返します。

## 時間割で試す

**Node.js 22 以上**を用意し、Claude Code または Codex でこのフォルダを開いて、次のように依頼します。

> 土曜は初級ヨガ、日曜は上級ピラティスの教室です。時間割の確認と予約のどちらから始めるべきですか？ 先に作る機能を選んで実装し、金曜のレッスンを聞かれたときの回答も見せてください。

**まずはレッスン検索から。** 公開済みの時間割だけで回答できます。空席を確認し予約を確定できるようになったら、予約機能を追加します。

| お客様の質問 | 結果 |
|---|---|
| 初心者向けのヨガはありますか？ | 土曜に初級ヨガがあります。 |
| 金曜のレッスンは？ | 現在の時間割に金曜の記載はありません。 |
| 退会したいです。 | レッスン検索の対象外です。 |

## 既存の MCP サーバーを改善する

ツール一覧と、AI が適切なツールを選べなかった質問を渡します。説明文を修正して同じ質問で再テストすると、合計点が上がっていても、結果が悪化した質問を内蔵の [tso-lint](packages/mcp/tso-lint/README.md) が見つけます。

## サンプルを実行する

```sh
node cli.mjs make examples/studio.json --out trial
node cli.mjs tso diff trial/queries.json --strict
```

[時間割の例](examples/studio.json)では、語句の一致を調べるテストで **3 問中 2 問から全問正解**に改善しました。サーバーの応答は `trial/proof.json`、チーム向けの要約は `trial/summary.md` に保存されます。

[構築手順](guide/make.md) · [その他の例](EXAMPLES.md) · [開発に参加](CONTRIBUTING.md) · [MIT](LICENSE) · [LS-Labs](https://lslabs.tw/)
