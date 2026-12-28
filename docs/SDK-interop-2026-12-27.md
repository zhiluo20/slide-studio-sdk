# SDK 0.2 可编辑图表与素材互通复测 · 2026-12-27

在 SDK 原工作区（HEAD `9a36805`，含既有未提交修改）运行。包版本 0.2.0，交换文稿与素材协议均为 0.2，原生文稿读取上限仍为 v173。只使用合成试件。本次没有改主工程、编译原生工程、运行产品、接触用户文稿或发布安装包。

![三项编辑后的模拟客流：南港四季为 31、81、64、39 人，北港（复核）为 24、65、缺测、33 人。北港秋季没有观测值。](diagrams/worksheet-readback.svg)

图按[工作表](../examples/chart-layout.json)和[改动清单](../examples/chart-edits.json)绘制，不是原生渲染截图。北港秋季原值为 47。写入 `"—"` 后，缓存以 `0` 占位，`missing: [2]` 标出第三个数据点缺测，因此图中留空。写入 `"0"` 才表示实测为零。

## 实际差异与闭环

1. 原生导出的图表含 `titleOffsetX/Y`、`legendOffsetX/Y` 时，原 JS 报 `Unrecognized keys`，Python 报 `unsupported field`。现在四个可空字段的数值范围均为 [−1.5, 1.5]，打包不会把 0 当作省略。早期本地 CLI 只支持包导入，更新后的 CLI 才接受直接提案。协议版本号不足以辨别二者。
2. [示例图表](../examples/chart-layout.json)使用透明底、手动系列色和标题图例偏移。[三项编辑](../examples/chart-edits.json)把南港春季 28 改成 31、北港列更名、北港秋季改为缺测。JS 和 Python 各自从同一包修改，得到相同的分类、工作表和系列；第二系列为 `[24,65,0,33]`，缺测索引为 `[2]`。旧缓存不一致的输入仍然拒绝，失败不写回。
3. 原生 `setChartData.changes` 在同一对象上执行该批修改，同时清除标题 X、把标题 Y 设为 0.075、图例 X 设为 0，不指定图例 Y。存档重开后标题 X 省略，图例 Y 仍为 −0.05，原 ID 与同页文字不变。另测 `addChart.data` 和整表替换 `setChartData.data`：四轴均为 null 时重开均省略。再次用素材包插入验证 ±1.5 与不透明背景，插入会创建新对象。
4. `radialGauge`、`rose`、`ridge`、`voxel3D`、`auraQuadrant`、`stream` 各跑 11 主题和两种透明状态。132/132 组 JS 提案经原生保存重开，逐份核对工作表、系列、主题、显式颜色、透明、偏移。两端分别重打包原生返回的图表数据，Python 编译结果与初始 JS 提案逐字段相同。这不是 132 次逐个 GUI 导入或渲染截图验收。
5. 旧提案无框时默认全页，指定推荐尺寸时贴左上角。现在代码动画默认 (480,270) 960×540；图表、组件、3D 默认 (320,180) 1280×720。推荐 701×451 时两轴居中为 (609.5,314.5)。原生包导入和提案落点对照通过，也核对了代码动画和组件的不透明状态、滑块值 0。显式坐标及文字、形状原坐标不变。

## 同源与边界

- [Zod 定义](../src/schemas.mjs)与[生成脚本](../scripts/generate-schemas.mjs)驱动两份公开 JSON Schema、[TS 图表类型](../src/chart-contract.d.ts)和 [Python 常量](../python/slidestudio_sdk/_asset_contract.py)。此次生成覆盖图型、主题、偏移字段，Python 还使用生成的偏移范围及原生默认尺寸。不是全量多语言代码生成，工作表计算仍为两套实现，用相同输入和原生输出对照。
- [JS 入口](../src/index.mjs)和 [Python 入口](../python/slidestudio_sdk/__init__.py)分别提供 `setChartCells` / `set_chart_cells` 和非写入式 `toNativeChartEdit` / `to_native_chart_edit`；[CLI](../bin/slide-studio-sdk.mjs)提供 `edit-chart-cells`。本地更新要求已有工作表，原生局部提案限 128 个网格操作，完整请求还受 1 MiB 限制。
- SDK 不把图表或代码私塞进公开文稿 JSON。受保护存档只由原生 CLI 处理。素材来源、许可、控件别名和槽位描述不保证经原生对象实例化后还原，须保留原包。
- 未验证 Mac/iPad GUI、触控拖动、撤销重做、真机放映、标签碰撞、透明像素或自定义 JS/GLSL 实播。生成设备试件不代表上机。未运行远端 CI。

## 复测命令与结果

当时使用已有的原生 `studio-sld`，运行前后时间戳均为 2026-12-27 19:04:32 CST，305852400 字节。各条命令在 SDK 根目录使用现有依赖；最后两条要求先将 `STUDIO_SLD_BIN` 设为可信原生 CLI 的绝对路径，设备试件目录须不存在。

```sh
npm run check:schema
npm run check:types
node bin/slide-studio-sdk.mjs validate examples/demo.json
npm test
(cd python && python3 -B -S -m unittest discover -s tests)
npm run test:exchange
npm run test:conformance -- --python
npm run fixtures:device -- ./new-sdk-kit
```

Node 24.18.0 全量 91/91，含 CLI 9 项、MCP stdio 8 项。与上一轮记录的 Node 80、Python 38 相比，新增 11 和 8 项，不将重复运行或矩阵单元累加为单测数。TypeScript 严格检查、生成一致性、两页 demo 校验均通过。下表为每个独立解释器的完整结果。

| Python | 通过 | 用时 |
| --- | ---: | ---: |
| 3.9.6 | 46/46 | 4.485s |
| 3.10.8 | 46/46 | 4.754s |
| 3.11.15 | 46/46 | 4.171s |
| 3.12.13 | 46/46 | 4.986s |
| 3.13.13 | 46/46 | 4.870s |
| 3.14.5 | 46/46 | 13.840s |

离线交付复测：用 `npm pack --offline --ignore-scripts` 在系统临时目录中解开 SDK 包，复用本机既有 Node 依赖。Node 22.23.1 从包中运行 `check:schema`、`build:schema`，四个生成文件均与工作区逐字节相同；CLI 与 JS 示例、19 条交换回执和 24 条原生回执重跑通过。用 `python3 -B -m pip wheel --no-index --no-deps --no-build-isolation` 在临时目录从打包源码构建 wheel。Python 3.9.6 和 3.14.5 直接从 wheel 导入，核对 JS 提案和 CLI 修改后的完整素材。单独生成的 1 份五页文稿与 7 个设备素材均为隔离试件，未装机。临时包和试件已随临时目录清理。

```text
Local package: slidestudio-sdk-0.2.0.tgz
PASS package: all four generated files match checkout
PASS package: CLI and JS authoring examples
Local wheel: slidestudio_sdk-0.2.0-py3-none-any.whl
PASS wheel: 3.9.6 JS to Python and CLI parity
PASS wheel: 3.14.5 JS to Python and CLI parity
PASS isolated kit: 1 native deck, 7 asset packages, no device deployment
```

### Node 新增回归及总计

```text
✔ CLI keeps native chart title and legend positions when repacking an edited worksheet (5761.546375ms)
✔ CLI edits a worksheet into a new package, rejects invalid batches and never overwrites the source (5384.46875ms)
✔ stdio preserves zero, null and omitted chart offsets in assets and direct proposals (1843.925958ms)
✔ native insert sizes and centering apply per axis without changing explicit placement or asset metadata (16.850458ms)
✔ addChart preserves explicit offsets and resets without inventing missing axes (71.589792ms)
✔ chart offsets reject non-finite, out-of-range and unknown values before packaging (464.978083ms)
✔ setChartData targets one worksheet with sparse offsets and one-based edits, not a replacement (142.153917ms)
✔ the native grid limits edits to 128 cells and one MiB without limiting local batches to 128 (305.910334ms)
✔ editing worksheet labels and values rebuilds native caches without replacing the asset or its design (2.972ms)
✔ invalid cell batches, stale inputs and non-worksheet assets never change the original (5.19ms)
✔ table edits preserve spans and enforce the encoded asset limit before committing (554.737292ms)
ℹ tests 91
ℹ suites 0
ℹ pass 91
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 76678.56725
```

### JS / Python 交换回执

```text
PASS JS → Python → JS: .sld
PASS JS → Python → JS: embedded PNG/JPEG, mixed layer order and cross-page reuse
PASS JS → Python → JS: flowing_background
PASS JS → Python → JS: code_component
PASS JS → Python → JS: code_animation
PASS JS → Python → JS: scene_3d
PASS JS → Python → JS: text
PASS JS → Python → JS: shape
PASS JS → Python → JS: chart
PASS JS → Python → JS: addChart offsets, theme, manual colors and transparency
PASS same setChartData operation: one-based grid with omitted, zero and null offsets
PASS same JS and Python worksheet edits: header, value, missing point and retained layout
PASS same operation: setSlideBackground
PASS same operation: addCodeComponent
PASS same operation: addCodeAnimation
PASS same operation: addScene3D
PASS same operation: addText
PASS same operation: addShape
PASS same operation: addChart
```

### 原生 CLI 回执

```text
PASS native .sld decode → encode → reopen, including text layout and paint order
PASS native proposal: setSlideBackground, addCodeComponent, addCodeAnimation, addScene3D, addText, addShape, addChart
PASS native .sldasset import → protected .sld → export: flowing_background
PASS native .sldasset import → protected .sld → export: code_component
PASS native .sldasset import → protected .sld → export: code_animation
PASS native .sldasset import → protected .sld → export: scene_3d
PASS native .sldasset import → protected .sld → export: text
PASS native .sldasset import → protected .sld → export: shape
PASS native .sldasset import → protected .sld → export: chart
PASS native placement parity: component, animation, scene and chart
PASS native .sldasset import → protected .sld → export: code_component-opaque
PASS native .sldasset import → protected .sld → export: code_animation-opaque
PASS native opaque animation and component: centered fractional origin and zero slider value
PASS native .sldasset import → protected .sld → export: chart-layout
PASS native addChart preserves all four offsets, including an explicit zero
PASS native addChart.data and setChartData.data: four null axes reopen as automatic placement
PASS native setChartData: cells, reset, zero, untouched axis, original object ID and adjacent text
PASS native .sldasset import → protected .sld → export: chart-layout-edited
PASS native chart layout re-edit: zero, fractional offsets, theme, colors and transparency
PASS Python re-pack and recompile: 132 native worksheets match the JS proposals
PASS native chart matrix: 132 combinations of kind, theme and transparency with manual offsets and colors
PASS native worksheet → asset → operation → native worksheet, including theme, overrides and grid
PASS native PNG/JPEG decode → protected save → reopen, preserving bytes, order, rotation and Morph identities
PASS non-overwrite and invalid selection checks
```

## 本次编辑文件与复测时 SHA-256

以下摘要对应 2026-12-27 复测时的工作副本，保留当时的相对路径和并行修改，不以这些摘要归属全部改动。另有本记录自身。仅在该副本中用 `sed -n '/^~~~text$/,/^~~~$/p' docs/SDK-interop-2026-12-27.md | sed '1d;$d' | shasum -a 256 -c -` 复核。适配器拆分及后续文档更新会改变路径和摘要，离线附件以[对应候选目录的校验文件](RELEASE.md#020-本机核验记录)为准。

~~~text
73a8d190bb0b0049bd46c56fe930b0db61202777017dfd51ebe42f53aa911373  bin/slide-studio-sdk.mjs
68092a9d7fb3edddae6ece11511518f473f2d1c7a444a160b7a4ddcfdd3f14a9  src/schemas.mjs
70bd328a8119c78e4b0d01e1cc93e0e9893ba84e354b3aa2ae1f88b64fc927fb  src/index.mjs
22cb1906f262be81a437fbc5f3867ffd95133d00f48a53eac8ec701ec9e9fbdc  src/index.d.ts
40c492b11a8ed9d38b334ccdf39bf27bf45aca6ad6277d48e66808728aa3f908  src/chart-contract.d.ts
9edbb8c8f0368f30c1b6ecba97545da850c42d09c69d1ae6a07b56b4904d49e8  schemas/asset-v0.2.schema.json
cbc628d9393f263143ac3f5f614bdcacb8b4f1339764a56e68f0ea02a351820d  python/slidestudio_sdk/__init__.py
2a9fde9c84a9e87e703ba580fb15c95247b3672e1bf1ef9afd88d7ad57cfe0ea  python/slidestudio_sdk/_chart.py
e08f87b54b1a663e8e09d0235d248367e37bd464257ebe012b799bd1be71d9b1  python/slidestudio_sdk/_asset_contract.py
c052fb26476f8adba7660eda8575140d6a10ba8b5cda17520adac0cf234a4f0a  scripts/generate-schemas.mjs
b45480fab9dd5cde2023b4418f2ad49918910ca8bca800b6741b4f7cb5b80d51  scripts/exchange-fixtures.mjs
79cfe8aa9dabe9b7afac90056afebc1f9332b4d96bfe56af242327653e61cc6f  scripts/exchange.mjs
02d612a95a97e70d2dad43030eb565c588bcb44395db20c4fd690b5d86cd6789  scripts/python-bridge.mjs
1bdf77fc60dc8cd254a0a11653caa67c6dba793413cc04b351412e4a13c483b2  scripts/repack.py
c5462f09382e875974ecdb8ba4ff7dd3dd220251d152cd5da9034a2a7e0c655e  scripts/conformance.mjs
394480573eaba1f36db5407e1e35b8e3ee5f6880760c6b5adda5114174c8c3a3  tests/structured-assets.test.mjs
5579038a59d83c23059e82608979a24ffa9b580bd81e86de8e2cb7549cc4d90b  tests/cli.test.mjs
ecd34670d5ffbd0a91541dc103571ef5525f9bbfe7bc22ca3ac28f0572aa9f4d  tests/mcp.test.mjs
dbef13ac189fa6e6af888145815213b77f1e40d059017bd9f88657103489c0fd  tests/types.mts
b1f239a09685b7e31f0f67134c17992321b5a100c2673a80d39ef2efbceedf1a  python/tests/test_assets.py
00dd394a549cb13f0225707349d6432d82b7839b86867b37fd26929c1f90037a  examples/chart-layout.json
811a2d963ee421880a97e74af60c847ed25d5c8962f69b63123c1e285e893e57  examples/chart-edits.json
0f261baf49b768fd2266a736eb7823b9651d708cf0ae4b9c939a9701bf1b6227  README.md
173a842694516fc1abc195994625260410cc1fe4891ffd1e7afa725218b018c8  README.zh-CN.md
39f7679c4e898f0cfe672d4428a9eb9b636b5371c2691224844cf4bcae0a67d6  python/README.md
99b47af62b03cb17dbc0633654ae5c2939c2bc47af0fdaed6047533abff0c6e6  CONTRIBUTING.md
b3343bf9faee6651c07ff001c1c0c2bfb6bef6d5527ae7ac42fa35767d54edf3  docs/FORMAT.md
~~~
