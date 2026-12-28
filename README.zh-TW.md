# MCP Product Manager

[English](README.md) · **繁體中文** · [简体中文](README.zh-CN.md) · [日本語](README.ja.md)

**你的產品，最值得先開放哪個功能給 AI？**

把顧客常問的問題和手邊的產品資料交給 AI。它會挑出第一個值得做的功能，建好本機 MCP 伺服器，實際呼叫工具給你看。

## 先拿一張課表試試

用 Claude Code 或 Codex 開啟專案，準備好 **Node.js 22 以上版本**，直接說出需求。

> 我經營一間教室，週六有初階瑜伽，週日有進階皮拉提斯。客人常問課表，也想訂位。幫我決定先做哪個，直接做出來，再試試看有人問週五怎麼答。

**先做課程查詢。** 用現有課表就能回答。等教室能查即時空位、確認預約，再開放訂位。

| 顧客怎麼問 | 工具怎麼處理 |
|---|---|
| 有初階瑜伽嗎？ | 週六有初階瑜伽。 |
| 週五有什麼課？ | 目前的課表沒有列出週五的課程。 |
| 幫我退會。 | 超出課程查詢的範圍。 |

## 已經有 MCP 了？

貼上工具清單和一句 AI 沒接住的問法，請它改寫工具說明，再用原題重測。即使總分進步，內建的 [tso-lint](packages/mcp/tso-lint/README.md) 也會指出哪一題反而退步了。

## 重跑課表示範

```sh
node cli.mjs make examples/studio.json --out trial
node cli.mjs tso diff trial/queries.json --strict
```

[課表範例](examples/studio.json)的三題字詞比對從 **2/3 進步到 3/3**。打開 `trial/proof.json` 看實際回覆，或把 `trial/summary.md` 交給團隊。

[自己的第一個 MCP](GUIDE.zh-TW.md) · [更多範例](EXAMPLES.md) · [參與開發](CONTRIBUTING.md) · [MIT](LICENSE) · [LS-Labs](https://lslabs.tw/)
