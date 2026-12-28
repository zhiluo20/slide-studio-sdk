# SDK 0.2 素材署名与画布转换验收 · 2026-12-27

**七类整包导入后都保留了发行元数据。只提交画布操作则没有这份绑定。** 两条路径已用支持 v174 绑定的原生 CLI 分别验证。既有 iPad 合成试件是另一组旧版读回证据，未重新连接设备。

![v174 原生 CLI 回导：整包导入保留素材 ID、作者和许可；直接应用提案会生成新的素材 ID，且不带作者和许可。组件参数显示名和动画槽位也只有整包路径保留。](diagrams/asset-binding.svg)

上图对照 2026-12-27 的[原生 CLI 记录](#v174-原生-cli-复测)。前两行核对七类素材，后两行分别取自代码组件和 CSS 动画。素材 ID 指原包身份，不是新建画布对象的 ID。公开 SDK 读取文稿的上限仍为 v173。

## 署名与校验

[共用样例](../tests/animation-credits.json)列出原始字段、严格校验预期及创建后的字段或首个错误字段。两端都测试相同输入。HTML 与 CSS 署名对照采用提供的两行原文和合成 SVG，不执行、抓取或复制原贴的绘图代码。

- 创建入口 `createCodeAnimationAsset` / `create_code_animation_asset` 将可确认的前置 HTML 署名和带 HTTP(S) 的 CSS 署名注释从源码中分离。两行原例得到 `author = SelfMadeSystem`、`license = MIT`；`description` 保留原注释、网址、完整版权行和内部换行。已有说明在前，用一个 LF 分隔。只有来源链接不推断作者或许可。
- 原位保留用 `preserveCreditPosition: true` / `preserve_credit_position=True`。需要移动、署名有冲突或不能完整装入既有字段时拒绝转换，保留输入。作者、许可、说明的 UTF-8 上限分别为 120、64、1024 字节；测试包括多字节文字、恰好 1024 和超过 1 字节。
- 完整素材的验证、归档和解包不执行署名迁移。严格拒绝 HTML 原注释、XML 指令、脚本、真实外链及未分离的 HTTP(S) 注释。CSS 字符串不作注释处理；保留内嵌位图、局部 SVG 引用、无需迁移的注释及分隔 token 的边界。规则只检查输入，不是浏览器沙箱或许可判断。

## 导出与读回

`nativeOperationReport(asset, {slide: 'page'})` / `native_operation_report(asset, 'page')` 与 CLI 的 `to-op … --report`、MCP 的 `sld_to_native_operation(report: true)` 提供同一回执。原有 `toNativeOperation` 和 `to_native_operation` 仍返回单条提案。

- `operation` 是唯一可交给画布的部分；`omittedFields` 按实际输入列出无法携带的身份、标题、来源、说明、标签、推荐尺寸、文本槽位及参数显示名路径。尺寸可用于计算画布框，但不是保存了推荐尺寸。参数值 0、透明 false、图表偏移缺省和显式 null 分别检查。
- `requiresImport: true` 时 `operation` 为 null，`blockedField` 指出第一个不能由单条操作表达的字段。非法素材或非法画布框仍报错，不把导入当作绕过校验的手段。
- `compareAssets(original, returned)` / `compare_assets(original, returned)` 对同类素材做严格校验及默认值归一，再列出 `missing`、`changed`、`added`。数组使用从零起的位置；绑定到实例的参数显示名应以参数 name 为键。差异只包含路径，需对照实际编辑意图判断。

[按种类生成的指南](../schemas/asset-v0.2.guide.json)来自 Zod 字段、运行时字节约束、现有七类示例及操作映射。由开发环境生成，客户端只读取当次所需种类。示例 UUID 为稳定占位符。指南和回执均不写入素材文件。SDK 不为受保护的 v174 文稿添加解码能力；公开文稿读取上限仍为 173，公开交换格式和素材版本均为 0.2。

## v174 原生 CLI 复测

2026-12-27，使用主线已编译的 `studio-sld`（306918224 字节，修改时间 21:44:52，运行前后文件标识、大小及修改时间相同）。[互操作测试](../scripts/conformance.mjs)以现有合成样例为输入，JS 原包直测及 Python 重包后实测均退出 0。JS、Python 只读公开交换包；受保护的文稿由原生 CLI 保存、解码和导出，未提高 SDK 的 v173 读取上限。

此前的失败是测试把两条路径混为一谈：`import-asset` 后读回了“流速”“缩放”，旧断言却要求它们消失。现在分开断言，不接受任选其一。

| 路径 | 严格核对项 | 实测 |
| --- | --- | --- |
| 整包 `import-asset → export-asset` | `schemaVersion/id/kind/title/author/license/description/tags/recommendedSize` 与原包逐项相同，包含多行署名、来源网址和有无推荐尺寸的对照。文本、形状的实例标识与来源 ID 分开判断。 | 7/7 类通过 |
| 无绑定 `toNativeOperation → apply → export-asset` | 提案不携带素材 ID 和发行元数据。回导 ID 更新，作者、许可、说明、标签均缺失。推荐尺寸从框重建，背景无框。核对各类实际可表达的内容和遗漏路径。 | 7/7 类通过 |
| JS 组件与 CSS 动画 | 原包完整保留参数及两个显示名、“状态”槽位的选择器 `.badge` 和默认文字 `LIVE`。直接提案和回导均无参数显示名，提案无槽位字段，回导经 SDK 归一后槽位为空。两路均核对源码、透明度及不透明变体，含滑块值 0。 | 两路通过 |
| 工作表与偏移 | 四轴写入、四个 null 重置、单轴清除、显式 0、保留未指定轴、±1.5 边界。编辑后核对对象 ID、相邻文字、完整图表数据和绑定来源。 | 通过 |
| 图表矩阵 | 6 个图型 × 11 个主题 × 2 种透明状态。逐个对比原生重开后的工作表、系列、配色、布局，再核对 Python 重包重编译与 JS 提案。 | 132/132 通过 |

矩阵检查的是画布提案及存档数据，不是 132 次界面渲染或独立素材绑定测试。图片重开、图层顺序、非法选区与禁止覆盖也通过。另观察到 `addShape` 不携带零宽描边的备用颜色，直接回导的描边 RGB 与原值不同；完整形状包的样式相同。`omittedFields` 列的是发行、身份和控件语义字段，不是所有外观差异清单。此次只调整测试和本文，没有改动 SDK 实现或主工程。

在已有匹配的原生 CLI 且不处于链接期时，将 `STUDIO_SLD_BIN` 设为该可信程序的绝对路径，从 SDK 根目录运行：

```sh
node scripts/conformance.mjs
node scripts/conformance.mjs --python
```

## 现有实体 iPad 试件

对照原始合成试件与未编辑回读文件，7/7 逐字节一致。再对照编辑后的七个 SDK 导出包，JS 与 Python 的字段差异、画布提案或完整导入要求均一致。两端分别验摘要、解包、重包和重开，JS 另读 Python 重包结果。表中摘要为原包和编辑包各自文件 SHA-256 前 16 位，便于辨别试件。

| 种类 | 原包 → 编辑回导 | 已核对的编辑 | 回导后单条操作 |
| --- | --- | --- | --- |
| text | 66c11a20a150de93 → b9792c3c8eea035a | 文字左内边距 8 → 18 | 需完整导入：`textItem.boxStyle.contentLayout` |
| shape | 086a4f9de0e81a4a → ec35510aa0fbcc22 | 旋转缺省 → 30° | 需完整导入：`shapeItem.rotationDegrees` |
| chart | a399aa2fafe370f4 → a9548b0b7ac1494d | 访客人数 → 按季访客人数 | addChart |
| flowing_background | bfc2a82282e5a82b → 15dbd4442b6d45e0 | 流速 1.25 → 0.75 | setSlideBackground |
| scene_3d | bab8a3792781530e → 692eae350f35f306 | 时间轴 5200 → 5450 ms | addScene3D |
| code_animation | a28059c693529f68 → c7cbdd639e35796f | CSS 周期 1.4s → 1.8s | addCodeAnimation |
| code_component | fb276b8b7b94238b → f020b34ecd3711dc | 源码半径系数 0.39 → 0.36 | addCodeComponent |

这七个旧版编辑包均更换素材 ID；四类独立素材标题改变，文字、形状的实例标识和位置也有差异，三类增加推荐尺寸。原试件没有作者、许可、说明、标签、非空文本槽位或参数显示名，不能据此推断 v174 绑定保真。新版 CLI 的整包对照不代替新版 iPad 实测。未验证 App 权限、真机交互、实播、渲染或实际模型表现。

## 文件清单

v174 复测只改动 `scripts/conformance.mjs` 和本文。前一轮 SDK 交付涉及以下 30 个文件，包含在既有改动上增补的文件。两份公开 v0.2 JSON Schema、原有七类试件和版本号均未改动。清单保留当时的路径；后续拆分的 [MCP 适配器](../adapters/mcp/README.md)有独立的入口和测试。

- JS / TS：`src/animation-source.mjs`、`src/animation.mjs`、`src/index.d.ts`、`src/index.mjs`、`src/schemas.mjs`。
- 命令行与本地 MCP：`bin/authoring.mjs`、`bin/slide-studio-mcp.mjs`、`bin/slide-studio-sdk.mjs`。
- Python：`python/slidestudio_sdk/__init__.py`、`python/slidestudio_sdk/_animation_source.py`、`python/slidestudio_sdk/_asset_contract.py`、`python/slidestudio_sdk/_assets.py`、`python/slidestudio_sdk/_chart.py`、`python/slidestudio_sdk/_profile.py`。
- 生成与互读：`schemas/asset-v0.2.guide.json`、`scripts/generate-schemas.mjs`、`scripts/python-bridge.mjs`、`scripts/repack.py`、`scripts/verify-asset-pairs.mjs`。
- 测试：`python/tests/test_delivery.py`、`tests/animation-credits.json`、`tests/asset-delivery.test.mjs`、`tests/cli.test.mjs`、`tests/mcp.test.mjs`、`tests/types.mts`。
- 文档：`CONTRIBUTING.md`、`README.md`、`README.zh-CN.md`、`docs/FORMAT.md`、`docs/SDK-asset-delivery-2026-12-27.md`。

联编时按文件字节核对：`asset-v0.2.guide.json` 的 SHA-256 为 `e5954d1aacb66214c6f4bb184b1c8e200934c7c6a25b03c8dc26e8038e4ff2d6`；`animation-credits.json` 的 SHA-256 为 `84643b169ccc02f5b14ce872770f4c5949341ff3b509f05b4e524bb472ac48c3`。

## 离线复测

2026-12-27 的离线复测中，Node 24.18.0 串行测试 97/97、Python 3.10.8 标准库单测 51/51。两端各自读取同一份 41 组署名与安全样例，不另累加到单测数。生成一致性、TypeScript 严格检查、两页 demo 校验和 19 条 JS/Python 交换检查通过。原有 v0.2 素材 JSON Schema 摘要未变，v174 仍按超出 SDK 公开文稿读取范围拒绝。拆分后的核验结果见[本机核验记录](RELEASE.md#020-本机核验记录)。

以下命令在 SDK 根目录使用已有依赖；最后两条只读本地获准的合成试件。检查脚本不打开文稿，不执行素材代码，也不写入原包目录。

```sh
node scripts/generate-schemas.mjs --check
node node_modules/typescript/bin/tsc --noEmit --strict --module NodeNext --target ES2022 tests/types.mts
node --test --test-concurrency=1 tests/*.test.mjs
(cd python && python3 -B -S -m unittest discover -s tests)
node scripts/exchange.mjs
node scripts/verify-asset-pairs.mjs "$ORIGINALS" "$UNEDITED_READBACK"
node scripts/verify-asset-pairs.mjs "$ORIGINALS" "$EDITED_RECEIPTS"
```

原包目录使用 `<kind>.sldasset`。回导目录每类一份，文件名可为 `<kind>.sldasset`、`SDK-<kind>.sldasset` 或 `SDK-<kind>_….sldasset`。脚本将文件逐字节比较（`identicalBytes`）与两端核对后的字段差异分开，不将预期编辑误报为文件损坏。
