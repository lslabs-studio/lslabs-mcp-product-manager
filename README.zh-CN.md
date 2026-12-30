# MCP Product Manager

[English](README.md) · [繁體中文](README.zh-TW.md) · **简体中文** · [日本語](README.ja.md)

**让 AI 能使用你的产品。** 比如，顾客询问一种茶现在卖多少钱，AI 可以用商品编号查询你的系统。你决定开放哪些查询，数据仍由自己的应用提供。

## 一行命令，把现有 API 转成 MCP 服务器

在包含 OpenAPI 3 JSON 文件的目录运行，把 `getProduct` 换成你想开放的公开 GET 操作的 `operationId`。需要 Node.js 22.x（至少 22.13）或 24 以上及 npm。命令会从 GitHub 下载工具，在新目录生成本地 stdio 服务器。

```sh
npx --yes --ignore-scripts https://codeload.github.com/lslabs-studio/lslabs-mcp-product-manager/tar.gz/main connect openapi.json --get getProduct --out product-mcp
```

文档需有一个公开 HTTPS 服务地址，或加上 `--base https://api.example.com/v1` 并换成你的 API 地址。目前支持 OpenAPI 3.0 和 3.1 的部分格式，路径和查询参数限单个值。检查 `product-mcp/tools.json` 和服务地址后，按照 `product-mcp/client.local.json` 配置 MCP 客户端。客户端会启动服务器，每次调用都向 API 查询。生成文件不会自动注册，也无法证明服务可用。仅开放可公开的 JSON，限无需登录、无写入操作。

## 想直接交给 AI 助手？

在你的项目目录运行以下命令即可安装 Skill。Claude Code 用户把最后的目录换成 `.claude/skills`。安装不会更改 MCP 客户端设置。

```sh
npx --yes --ignore-scripts https://codeload.github.com/lslabs-studio/lslabs-mcp-product-manager/tar.gz/main install --to .agents/skills
```

> 读我的应用 API 定义，挑一个顾客最需要的公开查询，做成 MCP。实际查一件商品，再试一个查不到的编号给我看。不要开放修改或预约。

没有 OpenAPI 文件时，助手可以从已确认的公开路由和测试整理出最小规范。命令本身需要这份规范。助手可用 `connect openapi.json --list` 列出支持的操作。手边只有商品数据时，可用下方的静态查询流程。

## 试试每次查询都会更新的商品数据

拿到源码后，在项目根目录运行 `node examples/service/app.mjs 43120`，保留这个终端，再开一个终端到相同目录运行以下命令。

```sh
node cli.mjs connect examples/service/openapi.json --get getProduct --base http://127.0.0.1:43120/v1 --allow-local --out live
node live/verify.mjs getProduct '{"sku":"tea"}'
```

重跑最后一行，茶的价格保持 180，`revision` 每次递增。按 Ctrl+C 关闭示例服务。允许本地连接的选项仅用于本次练习。要查看自己的 API 有哪些查询可用，运行 `node cli.mjs connect openapi.json --list`。

## 还没有 API？

把公开课表交给 AI 助手，请它创建一个只能查课、不能预约的工具，再试查没有课的日期。以下命令可以在源码根目录离线运行。

```sh
node cli.mjs make examples/studio.json --out trial
node cli.mjs tso diff trial/queries.json --strict
```

请选择尚不存在的输出目录。[课程表示例](examples/studio.json) 已写好两版说明、公开字段、四组查询及各自的预期数据。`make` 会启动生成的服务器，实际检查 `tools/list` 和 `tools/call`。在 `trial/proof.json` 的 `calls[].reply` 查看返回结果。

`{"class":"Yoga","level":"beginner"}` 查到周六。`{"day":"Friday"}` 返回 `unknown` 和空列表。查询只接受规范化后完全相符的字段值。静态课程表无法理解自然语言、查实时名额或代订。词语测试只比较你提供的两版说明，不会自动改写。

## 找出总分看不出的退步

```sh
node cli.mjs tso diff
```

两版对五个合成问题都命中 **4 题**。“Where is my shipment?” 不再命中，换成 “Locate my delivery” 命中。内置演示返回 0。要纳入 CI，请准备完整工具列表和[已标注的问题](packages/mcp/tso-lint/docs/queries.md)，使用 `node cli.mjs tso diff --before old.json --after new.json --cases queries.json`。有退步时返回 1，加上 `--strict` 也会拦下仍未通过的旧题。

BM25 按词语重合程度排序。模型是否真的选对工具、传对参数或答对问题，都需要其他证据。可以导入不同客户端的观测记录，证据不足或互相矛盾时列为未知。

## 选择安装范围

```sh
npm pack --offline --ignore-scripts --workspace @lslabs-studio/tso-lint
```

这行只打包 [tso-lint](packages/mcp/tso-lint/README.md)。在另一个项目用 `npm install --offline --ignore-scripts --no-audit /path/to/archive.tgz` 安装本地压缩包，再运行 `npm exec --offline -- tso-lint diff`。无需等待 npm 上架。

只装 Skill 请用 `node cli.mjs install --to ../my-skills`。会复制 `connect`、`make`、`tso` 和引导流程，不会注册客户端。[进阶实验](docs/study.md) 使用繁体中文引导，分开开发集和封存的验收集。内置真实模型测试只支持 Claude Code，须有支持的订阅并事先同意使用额度。

完整源码和根目录 `npm pack` 另含本地 [AX Replay 和 Checkout Lab 示例](EXAMPLES.md)。`research` 仅支持 Frankfurter，必须明确加上 `--allow-live`。启用网络或模型前先读[数据边界](SECURITY.md)。

[创建查询](guide/make.md) · [开发与测试](CONTRIBUTING.md) · [MIT](LICENSE)
