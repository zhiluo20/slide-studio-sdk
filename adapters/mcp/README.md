# Slide Studio MCP · 0.3.0 source

Optional local stdio adapter for Claude Code, Codex and other MCP clients. The SDK works without MCP. The offline check needs no model account, running editor or client registration.

这是与核心 SDK 分开交付的可选附件，提供 10 个本地工具。它不属于主程序，不注册或替换 App 的工具，也不启动 App、连接模型或执行素材代码。

## 从离线附件安装

使用 Node.js 22.12+ 和 npm。以下示例适用于已打包的 0.3.0 离线附件；只有源码时，请按[从源码测试](#从源码测试)操作。从 [GitHub Releases](https://github.com/zhiluo20/slide-studio-sdk/releases) 下载时，先核对发行版本和同版 `SHA256SUMS`。只用服务时，在空目录运行：

```sh
npm install --prefix . --offline --ignore-scripts --no-audit --no-fund ./slidestudio-mcp-0.3.0.tgz
node node_modules/@slidestudio/mcp/bin/verify-stdio.mjs
```

服务自带同版本 SDK 和锁定的运行依赖。如果还要直接导入 `@slidestudio/sdk` 或使用核心 CLI，请改为在空目录同时安装两份附件：

```sh
npm install --prefix . --offline --ignore-scripts --no-audit --no-fund \
  ./slidestudio-sdk-0.3.0.tgz ./slidestudio-mcp-0.3.0.tgz
node node_modules/@slidestudio/mcp/bin/slide-studio-mcp.mjs --help
node node_modules/@slidestudio/mcp/bin/verify-stdio.mjs
```

GitHub 自动生成的源码快照和普通 `npm pack` 得到的开发包均不包含离线依赖。

### 自检验证了什么

[`verify-stdio.mjs`](bin/verify-stdio.mjs) 只启动本地 [stdio 子进程](bin/slide-studio-mcp.mjs)。自检核对握手版本、10 个工具和 SDK 的两份 Schema，再回读一页临时文稿和一个 `react_reference` 素材，确认引用需要完整导入。

```mermaid
---
config:
  sequence:
    mirrorActors: false
    diagramMarginX: 12
    messageMargin: 26
  themeVariables:
    actorBkg: "#263453"
    actorTextColor: "#FFFFFF"
    actorBorder: "#6475B1"
    noteBkgColor: "#FFF1E8"
    noteTextColor: "#813316"
    noteBorderColor: "#AA4626"
---
sequenceDiagram
    accTitle: 适配器离线自检
    accDescr: 本地检查程序通过标准输入输出调用服务。双方核对版本、工具、两份定义、一页临时文稿和一个引用素材，最后清理工作区。
    participant Check as 本地自检
    participant Server as stdio 子进程
    Check->>Server: 握手，列出工具
    Server-->>Check: 10 个工具
    Check->>Server: sld_get_schemas
    Server-->>Check: document 和 asset
    Check->>Server: sld_create_deck
    Note over Check,Server: 临时工作区 · offline.sld
    Check->>Server: sld_validate_document
    Server-->>Check: 有效，共 1 页
    Check->>Server: sld_unpack_deck
    Server-->>Check: 首页标题 Offline
    Check->>Server: sld_create_asset / sld_unpack_asset
    Check->>Server: sld_to_native_operation (report: true)
    Server-->>Check: requiresImport: true
```

成功时输出 `"ok":true`。自检结束后关闭连接并删除临时工作区。它不启动 Claude Code 或 Codex，不读写客户端配置，也不发送模型请求。

## 选择输入文件 / Choosing an input file

自检用的 `offline.sld` 是公开交换稿。App 的「协作版」也使用 `.sld`，但扩展名不能证明 SDK 可读。SDK 和 MCP 都不能解码或导入 `.sldshow`。修改扩展名无法在这两种格式之间转换。

The check uses a public exchange deck. The app’s **Editable Copy** also uses `.sld`, so the extension alone does not establish compatibility. Neither the SDK nor MCP decodes or imports `.sldshow`. Renaming either format to the other does not convert it.

| App 选项 / App action | 输出 / Output |
| --- | --- |
| 仅预览 / Preview Only | `.sldshow` · 独立的原生只读交互放映文件。<br>Standalone, read-only native show with interactive playback. |
| 协作版 / Editable Copy | `.sld` · 可编辑副本。选择分享 AI 对话时只带入正文，不含工具调用记录和原始输出。<br>Editable deck. Selected AI conversations include message text but exclude tool logs and raw output. |
| 网页版 / Web Version | 独立的浏览器导出版本。<br>Separate browser export. |
| PDF | 静态页面。<br>Static pages. |

App 打开 `.sldshow` 直接放映，不进入编辑器，也不提供查看源码的入口。文件保留原生交互和运行时代码。只读不是 DRM，不保证源码无法被提取。实播能力因平台而异，iPad 保存自定义 JS／GLSL 组件但不直接运行。

The app opens a show in the player, without an editor or source viewer. Native interactions and runtime code remain in the file. Read-only is not DRM and cannot guarantee that source code stays private. Playback varies by platform: iPad stores custom JavaScript and GLSL components but does not run them directly.

只有选择「仅预览」或「协作版」时，App 才会按需压缩分享副本中适合转码的音视频。普通保存和另存为不转码。

Only the two native sharing options may compress eligible audio or video in the copy. Save and Save As do not transcode media.

遇到原生 `.sldshow` 或超出公开交换范围的 `.sld`，请保留原件，使用匹配的原生读取器。不要让客户端删掉未知内容或降低版本号重试。

- `sld_inspect` 和 `sld_validate_document` 返回错误，不会把文件当作可读的交换稿。
- `sld_unpack_deck` 和以文件为输入的 `sld_create_deck` 不输出部分内容，也不生成降级副本。

## 演讲录音与交换边界 / Native recordings

**原生新版开发中，SDK 和 MCP 0.3.0 不打包或解码这些受保护字段。** 首次随稿保存录音时才需要原生格式 v176；没有录音的稿件不会因此升级。每次重录新增整场版本，不覆盖旧版。AAC/M4A 片段按稳定的幻灯片 ID 与录制时间段关联。**A → B → A** 保留两次访问 A 的顺序。选定整场版本后，翻页不跨版本补播。

保存和另存为保留个人历史与录音。两种原生分享默认都不附带这些私密记录，只有「协作版」可以带入明确选择的内容。「网页版」和 PDF 均不附带这些记录。

**Native app in development.** The first recording saved with a deck requires v176; decks without recordings need no upgrade for this feature. New takes preserve previous ones. AAC/M4A segments follow stable slide IDs and time intervals, including repeat visits. Slide changes use only the selected whole-session take, never another take as a fallback.

Save and Save As keep personal history and recordings. **Preview Only** and **Editable Copy** omit both by default. Only **Editable Copy** lets you include records you explicitly select. **Web Version** and **PDF** exclude both. SDK and MCP 0.3.0 cannot read or write these protected fields. Keep the original when a tool rejects a file; never request a partial conversion.

## 在 Claude Code 本机注册（手动）

以下示例用于 macOS / Linux。先在安装目录保存两个绝对路径。再在**希望使用工具的项目目录**执行注册；可以与安装目录相同。工作目录仅放允许客户端读写的文件。若该名称已在使用，先核实已有配置，勿覆盖。

```sh
SERVER="$PWD/node_modules/@slidestudio/mcp/bin/slide-studio-mcp.mjs"
WORKSPACE="$PWD/slide-studio-workspace"
mkdir -m 700 "$WORKSPACE"
test -f "$SERVER" && node "$SERVER" --help
```

**下面的注册命令会修改 Claude Code 本机配置。** 仅在决定启用后自行执行。保留当前终端中的变量，按需切换到目标项目目录。`--scope local` 只对当前用户的当前项目生效，`--` 后是启动服务的程序和参数。

```sh
claude mcp add --transport stdio --scope local slide-studio -- \
  "$(command -v node)" "$SERVER" --root "$WORKSPACE"
claude mcp get slide-studio
```

检查 `get` 的连接状态是否为 `Connected`，核实 Node、服务入口和 `--root` 路径。也可在该项目的 Claude Code 会话中使用 `/mcp` 查看服务和工具。仅显示已添加不代表已连接。要撤销本次注册，在同一项目运行 `claude mcp remove --scope local slide-studio`。参见 [Claude Code 官方 MCP 文档](https://code.claude.com/docs/en/mcp)中的本地 stdio、作用域和连接状态说明。客户端如何使用和发送工具结果由其自身设置决定。

## 从源码测试

在新 SDK 源码副本的 `adapters/mcp` 中独立运行。离线安装需要本机已有锁文件列出的依赖缓存：

```sh
npm ci --offline --ignore-scripts --no-audit --no-fund
npm test
npm run verify
```

开发依赖 `file:../..` 指向本机 SDK。`.npmrc` 的 `install-links=true` 让 npm 安装副本，不需要 SDK 预先安装依赖或在 npm 发布。更新核心后，请在新工作副本重新安装并测试。源码仓库的 `docs/RELEASE.md` 说明如何生成两个离线附件。两份 manifest 均保留 `private: true`，避免误发到 npm。

## 素材与 Schema / Assets and schemas

MCP 0.3.0 与 SDK 0.3.0 配套使用。文稿和素材 Schema 均为 `0.3`。七类已有素材继续支持完整的 `0.2` 数据，重新打包时保留原版本。新建素材使用 `0.3`。

第八类 `react_reference` 传递组件引用和编辑参数，不包含组件源码。调用 `sld_create_asset` 时传入 `kind`、`title`、`outputPath` 和 `reactReference`。引用中须提供 `name`、40 位小写十六进制 `revision` 和 `variant`（`JS-CSS`、`JS-TW`、`TS-CSS` 或 `TS-TW`）。保留原作者、许可与来源。适配器不会下载组件，也不执行素材代码。

引用必须通过完整的 `.sldasset` 导入。创建时省略 `slideIdForOp`；调用 `sld_to_native_operation` 时传入目标 `slide` 和 `report: true`，会返回 `requiresImport: true`、`blockedField: "reactReference"` 和 `operation: null`。

第九类 `vector_drawing` 保存单页 PDF。使用 `sld_create_asset` 时传入 `kind`、`title`、`outputPath` 和规范 Base64 编码的 `vectorPDF`，省略 `slideIdForOp`。通过完整的公开 `.sldasset` 导入。原生操作报告返回 `requiresImport: true` 和 `blockedField: "vectorPDF"`。此适配器不读取客户端的加密素材包。

### 图表 / Charts

`worksheet.design.glassFinish` 只用于整张图。透明和磨砂主题均可选 `engraved`（整块激光雕刻）、`segmented`（分件）或 `shapeOnly`（仅主体轮廓）。选 `shapeOnly` 时没有矩形底板，整张饼图是一块共享光泽的圆形玻璃。切换图型保留手动选择，`null` 恢复按图型的默认值。不要把该字段放进 `elementStyles`。

Set `worksheet.design.glassFinish` to `engraved` for a single laser-engraved panel, `segmented` for separate pieces, or `shapeOnly` for one highlight across the chart silhouette without a rectangular backing. A non-null choice selects v180 and survives kind changes. Pass null to reset. It is not an element style or an additional theme.

用 `sld_create_asset` 的 `chartData` 创建图表单件，或把同一对象传入 `sld_create_deck` 的 `slides[].charts[].data`。解包文稿后读取 `slides[].chartItems[].data`。工作表设计支持 `clearGlass`、`frostedGlass`、`bodyOpacity`、`showXTicks`、`showYTicks` 和 `elementStyles`。刻度开关不改变文字标签。柱角半径 `barCornerRadius` 为 0–40；0 是直角，图表级 `null` 恢复默认，元素级只可省略。颜色用完整的 `{red, green, blue, opacity}` 对象。请先用 `sld_get_schemas` 核对字段。

Use the same chart data for `sld_create_asset.chartData` and `sld_create_deck` slide specs under `charts[].data`. The complete document stores `chartItems[].data`. Glass themes, explicit opacity, tick visibility, bar corner radii and per-element styles require SDK 0.3 and document v180. A radius of zero gives square corners; null resets the chart radius. Omit a local radius to inherit. Use RGBA objects, not hex strings. The server returns proposals and never applies them to the editor.

## 运行和权限

Claude Code、Codex 等客户端可使用相同的 stdio 入口。将命令设为 `node`，参数依次为本目录下 `bin/slide-studio-mcp.mjs` 的绝对路径、`--root` 和已有的专用工作目录。也可以直接运行：

```sh
node bin/slide-studio-mcp.mjs --root "$WORKSPACE"
```

只在 `WORKSPACE` 放允许客户端读取的测试文件。省略 `--root` 会使用进程当前目录。不要指定仓库、主目录或文件系统根目录，也不要与不可信进程共享可写目录。工具拒绝隐藏路径、上级目录穿越、符号链接、硬链接输入和覆盖写入。标准输出只用于协议。

写入回执中的 `outputPath` 是绝对路径。解包还可返回讲稿、图片字节或创作源码。先确认客户端向谁发送这些信息；超过 2 MiB 的内联响应请指定新的 `outputPath`。输入上限：文稿 JSON 6 MiB、素材 JSON 2 MiB、`.sld` 8 MiB、`.sldasset` 4 MiB。

| 用途 | 工具 |
| --- | --- |
| 读取 SDK 定义 | `sld_get_schemas`（`target` 为 `document`、`asset` 或默认的 `both`） |
| 检查摘要与校验 | `sld_inspect`、`sld_inspect_asset`、`sld_validate_document`、`sld_validate_asset` |
| 新建文稿和九类素材 | `sld_create_deck`、`sld_create_asset` |
| 回读完整内容 | `sld_unpack_deck`、`sld_unpack_asset` |
| 预览原生操作，不写入画布 | `sld_to_native_operation`（`report: true` 显示省略字段和完整导入要求） |

`npm test` 只启动本地 stdio 客户端和子进程，使用临时工作区和合成样例。测试数据来自 SDK 的 `scripts/image-fixtures.mjs`、`examples/chart-layout.json` 和 `tests/animation-credits.json` 的 `html-credit` 用例。测试覆盖帮助和错误、Schema 回读、九类素材、密集文字、图表偏移、图片、署名、路径及写入限制。

[Apache-2.0](LICENSE) · [第三方依赖原文](THIRD_PARTY_NOTICES.md)
