# Slide Studio SDK 0.2.0 发布操作指南

本版使用 [GitHub Releases](https://github.com/zhiluo20/slide-studio-sdk/releases) 附件交付。这里只生成并验证本地文件，不创建标签、上传文件、注册 npm 名称或向 PyPI 发布。两份 `package.json` 都保留 `private: true`。它是防误发开关，不改变原创代码的 Apache-2.0 许可。

两份附件使用同一份核心源码。只用脚本或 CLI 时选核心；只用 stdio 服务时可以单装适配器。项目还要直接导入 `@slidestudio/sdk` 时，两份都装。

```mermaid
flowchart TD
    accTitle: 两份离线附件如何组装
    accDescr: 核心和四个运行依赖同时进入两份附件。只有适配包加入服务和协议依赖。两个附件的摘要写入同一份校验文件。
    sdk["同版核心与 4 个运行包"] --> core["SDK 核心包"]
    sdk --> adapter["可选 MCP 适配包"]
    server["stdio 服务与协议依赖"] --> adapter
    core --> hashes["SHA256SUMS"]
    adapter --> hashes
    classDef shared fill:#263453,stroke:#263453,color:#fff
    classDef standalone fill:#EEF3FF,stroke:#4056B7,color:#263453
    classDef optional fill:#FFF1E8,stroke:#AA4626,color:#813316
    class sdk,hashes shared
    class core standalone
    class server,adapter optional
```

| 附件 | 谁需要 | 内容 |
| --- | --- | --- |
| `slidestudio-sdk-0.2.0.tgz` | 编写脚本、调用 CLI 或使用 Python 的开发者 | JS、TS 声明、Python 源码、Schema、CLI、示例、说明和 4 个运行包；不包含适配器或协议依赖 |
| `slidestudio-mcp-0.2.0.tgz` | Claude Code 等支持 stdio 的客户端用户 | 可单独安装的服务、离线检查、同版本核心及运行依赖；协议库的 MIT 署名和许可原文随此包提供 |
| `SHA256SUMS` | 所有下载者 | 两个附件的 SHA-256 校验值 |

原生 App、其工具注册表、受保护文稿读取器、用户稿件和内置素材均不属于 SDK。画廊里的八张 App 封面是静态预览，不是原版素材文件。GitHub 自动生成的源码快照包含 `adapters/mcp/` 的源码，和单独下载的核心包不同。仓库中的历史互操作记录不是本次发布验收结果。不要把整个工作目录、验证缓存或本地测试产物当成附件。

## 1. 在全新工作副本验证

使用 Node.js 22.12+、npm 和 Python 3.9+ 构建全部附件。只使用核心 JS 或 CLI 时，Node.js 20+ 即可。不要在有其他人开发依赖的工作区运行 `npm ci`。两次安装相互独立；依赖已缓存时可分别加 `--offline`。

```sh
npm ci --ignore-scripts
npm run check:schema
npm run check:types
npm test
npm run check:package
(cd python && python3 -B -m unittest discover -s tests)
npm run test:exchange
(cd adapters/mcp && npm ci --ignore-scripts && npm test && npm run verify)
```

核心测试不启动适配器。适配器从本机 `file:../..` 安装核心副本，测试不访问模型，也不要求已发布的 SDK。若更换源码修订，应重新准备干净副本。检查 2048 个元素及加权 384 的密集文字边界、七类素材、CLI 以及 JS/Python 交换结果。检查 Schema 时要同时比对 SDK、CLI 和磁盘定义。

## 2. 准备离线附件

在首页、示例、说明和两份文件清单一起定稿后执行。以下以新目录 `release/verified-0.2.0/` 为例，不能复用或清空已有候选目录。

```sh
npm run pack:release -- release/verified-0.2.0
cd release/verified-0.2.0
shasum -a 256 -c SHA256SUMS
tar -tzf slidestudio-sdk-0.2.0.tgz
tar -tzf slidestudio-mcp-0.2.0.tgz
```

输出目录必须尚不存在。Linux 也可使用 `sha256sum -c SHA256SUMS`。普通 `npm pack` 只按各自的文件清单生成开发包，不包含离线依赖。发布脚本先检查核心清单和锁文件，再从两份普通包和已安装的锁定运行依赖组装离线附件。适配包中的核心来自本次打包，不来自注册表。检查第三方许可、文件名和版本，确认无个人路径、编译缓存、临时文件或开发依赖。许可发生变化时先核实上游原文，再更新对应声明。

## 3. 用空缓存复验

在上一步输出目录执行。以下命令只复制两个附件到新建的安装目录；`--offline` 禁止 npm 获取远端依赖。不要在源码树或已有项目的安装目录验收。

```sh
CHECK="$(mktemp -d)"
cp slidestudio-sdk-0.2.0.tgz slidestudio-mcp-0.2.0.tgz "$CHECK/"
cd "$CHECK"
npm install --prefix . --offline --ignore-scripts --no-audit --no-fund --cache "$CHECK/empty-cache" \
  ./slidestudio-sdk-0.2.0.tgz ./slidestudio-mcp-0.2.0.tgz
npm ls --all
node_modules/.bin/slide-studio-sdk validate node_modules/@slidestudio/sdk/examples/demo.json
node_modules/.bin/slide-studio-sdk schema both > schemas.json
node node_modules/@slidestudio/mcp/bin/verify-stdio.mjs
```

验收要求：依赖树完整；示例为两页；回读的 Schema 包含 `document` 和 `asset`；stdio 检查输出 `"ok":true`、10 个工具和 1 页临时文稿。另用两个不同的空目录和新缓存各装一份附件。只装核心时不能出现适配器命令或协议库；只装适配器时也应能通过离线检查。

## 4. 人工确认

- 只以 `zhiluo20/slide-studio-sdk` 的远端 `main` 为基线。按完整提交号和文件树复核，不能只看本地跟踪分支。保留两个首页的画廊、App 精选链接、署名索引、贡献指南中的测试范围和格式说明中的 0.1 示例。
- 比对即将交付的源码修订、版本和校验值。确认核心与适配器的 manifest、锁文件、许可、声明、测试和必要源码均在候选修订中，未混入其他工作区修改。
- 对同一份源码分别在两个新目录组装，逐字节比较两份压缩包和 `SHA256SUMS`。下方历史摘要不能用于核验重新组装的附件。对新加入的图像核对来源、作者及许可，不能把署名链接当作授权。
- [Claude Code 手动注册与检查](../adapters/mcp/README.md)只在用户决定启用后操作。stdio 自检并不证明客户端已注册，也不代表已验证模型调用、原生播放或设备操作。
- 获得发布授权后，仅在经过核对的 0.2.0 源码提交上使用 `v0.2.0`，不要标记原来运行 0.1 的提交。核对该提交的 CI 结果，再附上两份压缩包和校验文件，标明适配器为可选。不向 npm 或 PyPI 发布，也不提供 App 构建。

## 0.2.0 本机核验记录

### 当前候选：同步双语文档与交换边界（2026-12-28，未发布）

两次独立组装的附件和 `SHA256SUMS` 逐字节一致。下列摘要用于比对文件，不是数字签名。原先的 `illustrated-0.2.0` 附件不含本次说明更新，不能与新校验文件混用。

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| `slidestudio-sdk-0.2.0.tgz` | 7,955,688 | `bdfebacda55ae211c622038201ed0e3e8336fff045c6344a28f036020d3c2991` |
| `slidestudio-mcp-0.2.0.tgz` | 9,540,206 | `2b182af6f4c192cf879b3e7b2ef1f7d5c51df2cf177dc2a2b7ef8880b95c4fcb` |

- Node.js 22.23.1 / 24.18.0、Python 3.10.8 / 3.14.5：核心 91 项、Python 53 项、跨语言交换 19 项、适配器 11 项通过，重复运行不累加。三份 Schema、生成文件、类型声明及第三方依赖和许可已核对。
- 只装核心、只装适配器、同时安装、先核心后适配器、先适配器后核心均通过空缓存离线验证。分别核对文件、依赖树、两页示例和两份定义；有适配器时另验 stdio 握手及 10 个工具。
- [开发中的原生录音](FORMAT.md#native-recordings)只更新说明，未扩展 SDK 或适配器。用合成文件核对：遇到不支持的版本、额外成员或未知字段，拒绝读取，不输出降级副本。未测试原生 App、客户端注册或设备，未运行候选提交的远端 CI。

### 历史：双语精选画廊与离线附件（2026-12-28，本机时间，合入远端文档前）

本机候选目录为 `release/illustrated-0.2.0/`。已核对两个旧目录的压缩包和摘要文件，均未覆盖。下次组装须另选新目录。本轮未创建标签、上传附件或发布到注册表。

| 附件 | 普通清单 | 离线文件数 | 压缩字节数 |
| --- | ---: | ---: | ---: |
| `slidestudio-sdk-0.2.0.tgz` | 115 | 787 | 7,952,962 |
| `slidestudio-mcp-0.2.0.tgz` | 7 | 2,743 | 9,535,534 |

两次独立组装的两个附件和 `SHA256SUMS` 分别逐字节相同。实测 SHA-256：

```text
08f89063344f7d6783dacc4a30a645fd75dcb6f7c072098e3908f1c9d55158f9  slidestudio-sdk-0.2.0.tgz
a1725c4405447d06021660d8b37ccb0b6fe1f5d01037dce29bdc8c3f87054f3d  slidestudio-mcp-0.2.0.tgz
```

相对上一轮双语首页，核心清单逐件增加 `examples/featured.mjs`、48 张 SDK 预览和 8 张原生 App 封面。其余差异为核心清单及随包说明；既有运行代码和依赖未变。核心内置 4 个运行包，不含 MCP 入口或协议库。独立适配包内置 99 个包，其中包含同版核心。已逐项核对路径、内容、版本和许可。

- 使用 Node.js 24.18.0、npm 11.16.0 和 Python 3.10.8。Schema 与生成文件、TypeScript、包清单检查通过。核心 91/91、Python 53/53、JS/Python 互读 19/19、适配器 11/11 通过。安装后对两份核心分别复跑互读，结果不重复计数。
- 仅核心、仅适配器、同时安装、先核心后适配器均在独立目录、空缓存、禁用安装脚本的条件下通过。逐件核对安装文件和依赖树；四种安装均回读两页 demo 和两份 Schema。含适配器的三种安装均通过 stdio 自检，返回 10 个工具和一页临时文稿。
- 双语首页分别在 320、390、760、1060 像素宽度和浅深两种配色下检查展开与折叠。随包本地链接和锚点可解析。用安装后的核心生成中英文样稿，逐页离线翻页所得 48 张 JPEG 均与随包图片逐字节相同。另列的 8 张 App 封面不属于 SDK 渲染结果。
- 两种语言各生成两份 12 页文稿及四件独立工作表素材。JS 和 Python 回读文字、形状与工作表编辑结果一致。修改工作表不会改写文稿。HTML 只近似原生模板的轮廓光；本轮未验证原生播放、点按交互、设备操作或模型调用。

### 历史：非首页图文核验（2026-12-28，未重打附件）

在隔离副本中沿用双语首页候选的清单，检查 11 份非首页文档。11 幅 Mermaid 图和两幅本地 SVG 均已离线渲染。两幅 SVG 仅供仓库中的历史报告使用。随包说明不依赖仓库外的图片，独立 wheel 的说明不依赖 npm 目录。

| 检查对象 | 本轮实测 |
| --- | --- |
| 源码 | 核心 91/91、Python 53/53、MCP 11/11、JS/Python 互读 19/19。不同运行时的重复结果不累加。 |
| 生成文件与接口 | 两份 v0.2 Schema、素材指南、TS 与 Python 生成文件一致；类型检查通过。CLI、JS 和磁盘上的两份定义相同。 |
| 示例与自检 | `harbor.mjs` 仍生成两页文稿和独立图表。独立 wheel 的三个 Python 代码块通过。stdio 自检返回 10 个工具、两份 Schema 和一页临时文稿。 |
| 普通清单预检 | `npm pack --dry-run` 为核心 58 项、适配器 7 项。核心不含适配器命令或协议库。 |

这一轮空缓存安装使用下表的**双语首页候选**，仅复核既有安装布局。合并首页和精选模板示例后的新附件另列于本节开头，文件数、字节数和 SHA-256 均重新读取。

### 历史：两组本地候选附件

两组文件都标为 0.2.0。表内为各自生成时的实测值，按目录区分。它们不是已发布版本，也不代表当前图文稿的打包结果。

| 本地目录 | 普通清单（核心 / 适配器） | 核心离线包（文件 / 字节） | 适配器离线包（文件 / 字节） |
| --- | ---: | ---: | ---: |
| `release/0.2.0/` · 适配器拆分 | 49 / 7 | 721 / 1,146,486 | 2,677 / 2,727,776 |
| `release/readme-0.2.0/` · 双语首页 | 58 / 7 | 730 / 3,454,677 | 2,686 / 5,034,339 |

**双语首页候选。** 当时新增两个标识、四枚本地徽标、两张预览和一份示例，适配器所带核心同步更新。该轮使用 Node.js 24.18.0、npm 11.16.0 和 Python 3.10.8。核心 91 项、Python 53 项、适配器 11 项、互读 19 项通过；两次组装的附件逐字节一致。校验值以该目录的 `SHA256SUMS` 为准。

**适配器拆分候选。** 当时将 stdio 入口及其测试迁到 `adapters/mcp/`，先逐字节核对副本，再切换为包导入。CLI 与适配器共用核心的内容构建和本地文件检查。帮助及错误参数测试按入口分别运行。适配器拥有独立清单、锁文件、Apache-2.0 许可、NOTICE、第三方许可原文和安装说明。原生 App 未改动。

该轮核心的运行依赖为 fflate、saxes、xmlchars、Zod，不含适配器和协议库。适配包有 99 个内置包，含同版核心和协议库；保留协议库 1.32.3 的 MIT 原文。离线附件复打两次，SHA-256 一致。逐项核验包内路径、文件内容、版本和第三方许可，未发现个人路径、临时文件或 Node 编译缓存。

Node.js 22.23.1 / 24.18.0 和 Python 3.10.8 / 3.14.5 的本机检查通过。源码及安装后的附件分别通过核心 91 项（含 CLI 10 项）、Python 53 项、适配器 11 项及跨语言交换 19 项，未将重复运行累加。类型检查、生成文件一致性、文稿及素材 Schema 回读、离线 wheel 构建与导入通过。JS、Python 的 2048/384 密集文字实现和原回归文件在迁移前后哈希一致。

空缓存下分别验证仅核心、仅适配器、同时安装和先装核心再装适配器。stdio 实际子进程完成握手、工具枚举和试件往返。未写入 Claude Code 配置、调用付费模型、运行 App 或执行远端发布。本记录不代表已在 Claude Code 会话、其他操作系统或真机完成验收。
