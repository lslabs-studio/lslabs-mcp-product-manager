# MCP Product Manager

[English](README.md) · [繁體中文](README.zh-TW.md) · **简体中文** · [日本語](README.ja.md)

**让 AI 读懂你的项目，挑出值得开放的功能，做成本地 MCP 服务器，再实际调用给你看。无需准备 OpenAPI。**

## 在你的项目中安装 Skill

需要 Node.js 22.x（至少 22.13）或 24 以上和 npm。下方命令会下载 GitHub 的 main 分支。要使用指定版本，在你的项目里执行 `node /path/to/cli.mjs install --to .agents/skills`，路径指向该版本。Claude Code 请改用 `.claude/skills`。

```sh
npx --yes --ignore-scripts https://codeload.github.com/lslabs-studio/lslabs-mcp-product-manager/tar.gz/main install --to .agents/skills
```

用能读写文件和执行命令的 AI 编程助手打开项目，选中刚安装的 Skill，说一句话就能开始。

> 帮我读懂这个项目，判断哪些功能最适合开放给 AI，直接做成能用的 MCP，并实测给我看。

AI 会根据源码和测试比较候选功能，写好对接代码，在项目里留下取舍理由、客户端配置文件和可重复执行的测试。安装本身不会启动 AI 或替你注册服务器。

[五个无 OpenAPI 项目的盲测记录](docs/field-test.md)

## 没有网络服务也能试用

在本仓库根目录运行内置示例。适配器会调用原有装箱函数，13 件商品每箱装 6 件，需要 3 箱。

```sh
node cli.mjs inspect examples/counter
node cli.mjs adapt examples/counter/spec.json --out cartons
node cli.mjs prove cartons examples/counter/cases.json --out checks.json
```

`inspect` 提供文件和行号等线索。AI 负责判断、编写适配器和准备预期答案。`adapt` 生成的工具会以你的系统权限运行经过检查的 Node 或 Python 程序。其他语言需要可用的构建环境或辅助程序。`prove` 通过 MCP 比对完整答案。详见[适配指南](guide/adapter.md)。

## 已有公开 API 时

在包含 OpenAPI 3 JSON 文件的目录运行，把 `getProduct` 换成你想开放的公开 GET 操作的 `operationId`。需要 Node.js 22.x（至少 22.13）或 24 以上及 npm。命令会从 GitHub 下载工具，在新目录生成本地 stdio 服务器。

```sh
npx --yes --ignore-scripts https://codeload.github.com/lslabs-studio/lslabs-mcp-product-manager/tar.gz/main connect openapi.json --get getProduct --out product-mcp
```

文档需有一个公开 HTTPS 服务地址，或加上 `--base https://api.example.com/v1` 并换成你的 API 地址。目前支持 OpenAPI 3.0 和 3.1 的部分格式，路径和查询参数限单个值。检查 `product-mcp/tools.json` 和服务地址后，按照 `product-mcp/client.local.json` 配置 MCP 客户端。客户端会启动服务器，每次调用都向 API 查询。生成文件不会自动注册，也无法证明服务可用。仅开放可公开的 JSON，限无需登录、无写入操作。

## 试试每次查询都会更新的商品数据

拿到源码后，在项目根目录运行 `node examples/service/app.mjs 43120`，保留这个终端，再开一个终端到相同目录运行以下命令。

```sh
node cli.mjs connect examples/service/openapi.json --get getProduct --base http://127.0.0.1:43120/v1 --allow-local --out live
node live/verify.mjs getProduct '{"sku":"tea"}'
```

重跑最后一行，茶的价格保持 180，`revision` 每次递增。按 Ctrl+C 关闭示例服务。允许本地连接的选项仅用于本次练习。要查看自己的 API 有哪些查询可用，运行 `node cli.mjs connect openapi.json --list`。

## 只有公开数据表时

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

只装 Skill 请用 `node cli.mjs install --to ../my-skills`。会复制 `inspect` / `adapt` / `prove` / `connect`、`make`、`tso` 和引导流程，不会注册客户端。[进阶实验](docs/study.md) 使用繁体中文引导，分开开发集和封存的验收集。内置真实模型测试只支持 Claude Code，须有支持的订阅并事先同意使用额度。

完整源码和根目录 `npm pack` 另含本地 [AX Replay 和 Checkout Lab 示例](EXAMPLES.md)。`research` 仅支持 Frankfurter，必须明确加上 `--allow-live`。启用网络或模型前先读[数据边界](SECURITY.md)。

[创建查询](guide/make.md) · [开发与测试](CONTRIBUTING.md) · [MIT](LICENSE)
