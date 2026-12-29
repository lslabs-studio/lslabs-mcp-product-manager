# MCP Product Manager

[English](README.md) · [繁體中文](README.zh-TW.md) · **简体中文** · [日本語](README.ja.md)

**改一段 MCP 工具说明，可能让一个问题开始命中，另一个却漏掉。** 你可以离线比较两版工具列表，也可以启动只读服务器，通过 stdio 核对实际返回的每条数据。

在项目根目录运行以下示例。使用 Node.js 22.x（至少 22.13）或 24 以上，无需安装运行时依赖、登录、调用模型或联网。

## 找出总分看不出的退步

```sh
node cli.mjs tso diff
```

两版对五个合成问题都命中 **4 题**。“Where is my shipment?” 不再命中，换成 “Locate my delivery” 命中。内置演示返回 0。要纳入 CI，请准备完整工具列表和[已标注的问题](packages/mcp/tso-lint/docs/queries.md)，使用 `node cli.mjs tso diff --before old.json --after new.json --cases queries.json`。有退步时返回 1，加上 `--strict` 也会拦下仍未通过的旧题。

BM25 按词语重合程度排序。模型是否真的选对工具、传对参数或答对问题，都需要其他证据。可以导入不同客户端的观测记录，证据不足或互相矛盾时列为未知。

## 用预期数据核对本地服务器

```sh
node cli.mjs make examples/studio.json --out trial
node cli.mjs tso diff trial/queries.json --strict
```

请选择尚不存在的输出目录。[课程表示例](examples/studio.json) 已写好两版说明、公开字段、四组查询及各自的预期数据。`make` 会启动生成的服务器，实际检查 `tools/list` 和 `tools/call`。在 `trial/proof.json` 的 `calls[].reply` 查看返回结果。

`{"class":"Yoga","level":"beginner"}` 查到周六。`{"day":"Friday"}` 返回 `unknown` 和空列表。查询只接受规范化后完全相符的字段值。静态课程表无法理解自然语言、查实时名额或代订。词语测试只比较你提供的两版说明，不会自动改写。

## 选择安装范围

```sh
npm pack --offline --ignore-scripts --workspace @lslabs-studio/tso-lint
```

这行只打包 [tso-lint](packages/mcp/tso-lint/README.md)。在另一个项目用 `npm install --offline --ignore-scripts --no-audit /path/to/archive.tgz` 安装本地压缩包，再运行 `npm exec --offline -- tso-lint diff`。无需等待 npm 上架。

只装 Skill 请用 `node cli.mjs install --to ../my-skills`。会复制 `make`、`tso` 和引导流程，不会注册客户端。[进阶实验](docs/study.md) 使用繁体中文引导，分开开发集和封存的验收集。内置真实模型测试只支持 Claude Code，须有支持的订阅并事先同意使用额度。

完整源码和根目录 `npm pack` 另含本地 [AX Replay 和 Checkout Lab 示例](EXAMPLES.md)。`research` 仅支持 Frankfurter，必须明确加上 `--allow-live`。启用网络或模型前先读[数据边界](SECURITY.md)。

[创建查询](guide/make.md) · [开发与测试](CONTRIBUTING.md) · [MIT](LICENSE)
