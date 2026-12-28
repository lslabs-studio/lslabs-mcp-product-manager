# tso-lint

**English** · [繁體中文](#繁體中文) · [简体中文](#简体中文) · [日本語](#日本語)

From the project root, compare two tool descriptions against the same questions. Find a missed intent even if the overall score rises.

```sh
node cli.mjs make examples/studio.json --out trial
node cli.mjs tso diff trial/queries.json --strict
```

[Query sets](docs/queries.md) · [Checks](CHECKS.md) · [Example](docs/before-after.md) · [MIT](LICENSE) · Integrated from tso-lint 0.2.

## 繁體中文

在專案根目錄用同一批問題比較兩版工具描述，找出總分上升時依然漏接的需求。

## 简体中文

在项目根目录用相同的问题比较两版工具描述，找出总分提高时仍然遗漏的需求。

## 日本語

プロジェクトのルートで同じ質問を使って 2 種類のツール説明を比較し、総合点が上がっても取りこぼした依頼を特定します。
