# MCP Product Manager

[English](README.md) · [繁體中文](README.zh-TW.md) · **简体中文** · [日本語](README.ja.md)

**你的产品，哪个功能最值得先开放给 AI？**

把客户常问的问题和现有的产品资料交给 AI。它会选出第一个值得做的功能，搭建本地 MCP 服务器，再实际调用工具给你看。

## 从一张课表开始

用 Claude Code 或 Codex 打开项目，准备好 **Node.js 22 或更高版本**，直接告诉它你的需求。

> 我开了一家工作室，周六有初级瑜伽，周日有高级普拉提。客户经常查课表，也想预约。帮我选一个功能先做出来，再试试有人问周五的课时会怎么回答。

**先做课程查询。** 现有课表就能回答。等工作室可以查询实时余位、确认预约，再开放订课。

| 客户怎么问 | 工具怎么处理 |
|---|---|
| 有初级瑜伽吗？ | 周六有初级瑜伽。 |
| 周五有什么课？ | 现有课表没有列出周五的课程。 |
| 帮我取消会员资格。 | 这项请求超出课程查询范围。 |

## 已经有 MCP 服务器？

贴上工具列表和一个 AI 没处理好的问题，让它改写工具描述，再用原题复测。即使总分提高，内置的 [tso-lint](packages/mcp/tso-lint/README.md) 也会指出哪些问题的表现变差了。

## 运行示例

```sh
node cli.mjs make examples/studio.json --out trial
node cli.mjs tso diff trial/queries.json --strict
```

[课表示例](examples/studio.json)的三道词语匹配题从 **2/3 提升到 3/3**。在 `trial/proof.json` 里查看实际回复，或把 `trial/summary.md` 发给团队。

[搭建指南](guide/make.md) · [更多示例](EXAMPLES.md) · [参与开发](CONTRIBUTING.md) · [MIT](LICENSE) · [LS-Labs](https://lslabs.tw/)
