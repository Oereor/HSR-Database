# 开发与维护指南

本指南提供现行操作入口。产品与数据边界见[权威架构](architecture/localization-and-data-generation.md)，仓库操作遵守 [AGENTS.md](../AGENTS.md)。

## 环境与目录

使用 Node.js 24.x（[.nvmrc](../.nvmrc) 为 `24`）、pnpm 11.9.0（支持 `>=11.9.0 <12`）及 Git。
安装前检查 `node --version`、`pnpm --version`，使用锁文件安装，不顺带升级依赖。
Vite 固定为 8.3.1，采用默认浏览器目标；版本对齐的历史依据见[工具链验收](investigations/runtime-toolchain-alignment-2026-09-27.md)。

```text
workspace/
├── TurnBasedGameData/  # 结构化游戏数据及 CHS/EN TextMap，只读
├── HSR-Assets/        # 私有视觉资产归档，只读
└── HSR-Database/       # 网站，develop 分支
```

两个上游是独立 Git 仓库，不是子模块。默认从相邻路径读取，只提取网站需要的配置与资源。
新的本地环境需要先准备两个上游；其来源见[项目 README](../README.md#数据来源与致谢)。
本地 sibling 开发源与部署 pin 是两种入口：部署 profile 会在网站内部 `.upstream/` 准备锁定 SHA，不切换相邻仓库。

正式本地构建 `pnpm build` 的 prebuild，以及 `pnpm relic-score:v2:*` 维护命令，在未显式设置 `HSR_DATA_ROOT`（或值为空白）时，也通过既有准备流程使用 `.upstream/TurnBasedGameData` 中的锁定提交。显式指定的来源必须完整且与 lock 一致，否则在生成之前报错，不切换该仓库或回退到其他来源。`pnpm dev`、独立的 `data:ensure` / `data:sync` 继续使用相邻仓库的本地开发默认值。

## 环境变量与启动

| 变量              | 用途与默认值                                                         |
| ----------------- | -------------------------------------------------------------------- |
| `HSR_DATA_ROOT`   | 游戏数据根目录；开发脚本默认 `../TurnBasedGameData`，正式 prebuild / V2 命令默认准备锁定 `.upstream/TurnBasedGameData` |
| `HSR_ASSET_ROOT`  | 脚本视觉资源根目录，默认 `../HSR-Assets`                            |
| `PUBLIC_SITE_URL` | 页面站点 URL、sitemap 与 robots 的绝对地址基础，应与访问 origin 一致 |

[.env.example](../.env.example) 提供变量参考，本地环境文件不要提交。
当前示例的站点 URL 为 `http://127.0.0.1:5273`，而 [Vite 配置](../vite.config.ts)的开发默认地址是 `http://127.0.0.1:4174`；使用默认端口时在本地覆盖站点 URL。
数据/资源脚本与读取站点 URL 的服务端代码使用进程环境。按下例在 shell 中设置，不假定独立 TypeScript 脚本会自行加载 `.env.local`。

```powershell
$env:HSR_DATA_ROOT = '../TurnBasedGameData'
$env:HSR_ASSET_ROOT = '../HSR-Assets'
$env:PUBLIC_SITE_URL = 'http://127.0.0.1:4174'
pnpm install --frozen-lockfile
pnpm dev
```

`predev` 依次执行 `messages:compile`、`data:ensure` 与 `assets:ensure`，先准备站点消息，再准备或复用生成数据和视觉资源；启动后以终端实际地址为准。
本地开发可在视觉源不可用或缺图时继续使用可用图片和问号占位。用 `pnpm assets:verify` 严格校验落盘资产。在 `data/audit/asset-coverage.json` 查看覆盖、已核准的空用途以及意外缺图原因。

从 sibling 开发数据切回正式构建时，可清除显式游戏数据路径并单独运行准备步骤。prebuild 先解析锁定的数据和资产，再编译消息、准备数据和资产并校验 V2。已有匹配 pin 的本地 HSR-Assets checkout 可离线使用。CI 和 Vercel 将资产检出到 `.upstream/HSR-Assets`。

内容图片缺失或加载失败时，共享组件使用资产 manifest 中的 `utility:missing-image`。256×256 的 PNG 原样投影，并按图片框尺寸显示。装饰性图片仍可静默省略。正式构建必须具备完整可校验的占位图，原图覆盖仍按各自需求和已审核的逐项豁免判定。

```powershell
Remove-Item Env:HSR_DATA_ROOT -ErrorAction SilentlyContinue
pnpm run prebuild
pnpm relic-score:v2:benchmarks:validate
```

V2 校验不会自动修复旧 manifest 或 Profile；若开发命令已将产物切回其他提交，重新执行正式 prebuild。来源提交不一致与评分输入内容变化分别诊断，不能通过改写审批 SHA 或重新标记 Benchmark 来放行。

联网操作先确认代理端口，再配置进程代理变量；本地通常使用 7890，以 [AGENTS.md](../AGENTS.md#internet-connectivity) 为准。
不要把代理、私有路径、token 或本地 `.vercel/` 状态提交到仓库。

## Windows 上游准备诊断

`pnpm run prebuild` 可单独复现正式构建的数据源准备。观察 `[upstream:git]` 中最后启动的操作及其 PID。`fetch` 下载锁定提交和树对象，`checkout` 会继续下载 sparse 工作树需要的 blob。长操作每 30 秒报告耗时和最近一次 Git 输出。HTTPS 传输默认在连续 120 秒低于 1 B/s 时交由 Git 结束，可通过 `GIT_HTTP_LOW_SPEED_LIMIT` 和 `GIT_HTTP_LOW_SPEED_TIME` 调整。代理沿用当前环境，凭据管理器在非交互模式运行。

如需定位慢操作的子进程，可在 PowerShell 将 Trace2 写入仓库内的忽略目录。Trace2 可能包含调用参数，分享前只提取命令名、耗时和退出码。

```powershell
New-Item -ItemType Directory -Force .upstream | Out-Null
$env:GIT_TRACE2_EVENT = (Join-Path (Resolve-Path .upstream) 'git-trace.jsonl').Replace('\', '/')
try { pnpm run prebuild } finally { Remove-Item Env:GIT_TRACE2_EVENT }
```

每个 checkout 有独立的 `.upstream/.lock-<名称>`。遇到占用时先等进程退出再重试。进程意外终止后，确认锁内 PID 和相关 Git 子进程均已退出，再移除对应锁文件。若发布中断后目标目录缺失，在对应的 `.tmp-<名称>-*` 暂存目录内查找 `previous`，保留该目录用于恢复。生成数据和站点输出共用目录，同一工作树一次运行一个完整构建。

## 字体与主题维护

全站无衬线字体由根布局引入锁定版本的 `@fontsource-variable/inter` 和 `@fontsource-variable/noto-sans-sc`，经 Vite 打包为同源 WOFF2 资源。两者使用 100–900 可变字重和 `font-display: swap`；Noto Sans SC 保留供应方的 `unicode-range` 分片，浏览器只请求页面字符需要的文件，不预加载完整中文字库。包的自托管方式见 Fontsource[^fontsource]。

`--font-family-sans` 是字体唯一入口，Tailwind 的 `--font-sans` 引用它；表单和 Toast 同样使用该入口，UID 与代码保留明确的等宽语义。更新字体时只更新对应包及锁文件，保留 [Inter 许可证](../static/licenses/Inter-OFL-1.1.txt) 和 [Noto Sans SC 许可证](../static/licenses/NotoSansSC-OFL-1.1.txt)。

验收需区分构建字体总量和单页实际请求量；检查字体响应、实际渲染字体和缓存复用，不能仅检查 CSS 中的字体名称。生产字体位于带内容哈希的 `_app/immutable/assets/` 下，更新包会生成新的资源地址；本地 preview 的响应头不能作为线上缓存策略的证明。

颜色在 `src/styles/theme.css` 的 shadcn 语义 Token 中定义，`--bg`、`--surface` 和旧文字变量单向映射到这些 Token；`app.css` 保留间距、字号与全局布局基础。默认深色，侧栏设置支持浅色、深色和跟随系统。普通背景采用纯色，立绘使用局部渐变保证文字可读性。新增语义色、图标、偏好和富文本适配请参阅[双主题维护指南](architecture/themes.md)。

### 参考文献

[^fontsource]: Fontsource. Installing Fonts. [自托管与按字符集加载说明](https://fontsource.org/docs/getting-started/install).

## 角色详情展示

角色详情暂时关闭养成计算及材料请求，底层计算与资源保留，光锥养成不受影响。Hero 等级和技能等级均为独立预览；技能按 progression ID 共享状态，切换角色或基础/强化形态时重置，玩家模式使用只读实际等级。

描述 Token 保留动态与固定 RAW PARAM 身份；显式游戏颜色优先，动态参数沿用橙色，固定参数仅在明确的角色属性上下文中使用属性色。技能变体的 iconKey 来自各自原始 SkillIcon，不使用类别或升级行迹图标代替。

行迹仅聚合已验证、无额外条件且同属性同单位的结构化 StatusAddList 加成。普通模式显示完整总量；玩家模式只计算明确已解锁节点，未知状态另行标记。展开明细保留原节点、归属、解锁条件与状态。

## 常用命令与生成产物

命令定义见 [package.json](../package.json)。按需要选择，不把下表作为每次修改的完整检查清单。

| 命令                                      | 用途                                                                            |
| ----------------------------------------- | ------------------------------------------------------------------------------- |
| `pnpm dev` / `pnpm preview`               | 本地开发 / 查看已存在的静态 build                                               |
| `pnpm data:ensure` / `pnpm data:sync`     | 按身份复用或生成 / 显式重新生成网站数据                                         |
| `pnpm data:validate:full`                 | 完整输入与业务语义审计                                                          |
| `pnpm data:validate:build-inputs`         | 独立检查落盘输入、身份、bytes/schema/inventory 及消费者闭包，不重新计算业务语义 |
| `pnpm assets:ensure` / `pnpm assets:sync` | 准备或复用 / 显式同步视觉资源                                               |
| `pnpm assets:verify`                      | 验证视觉资源 manifest、文件集合与图片 metadata                              |
| `pnpm check`                              | 消息校验编译、Svelte、scripts 与 API TypeScript 检查                            |
| `pnpm lint`                               | 按现有 ignore 执行 Prettier 与 ESLint 检查                                      |
| `pnpm test`                               | 运行 Vitest；优先用 `pnpm exec vitest run <相关测试文件>` 做定向验证            |
| `pnpm test:components`                    | 组件浏览器测试                                                                  |
| `pnpm test:e2e` / `pnpm test:e2e:smoke`   | 桌面/移动 E2E / 发布门禁 smoke                                                  |
| `pnpm run prebuild`                      | 校验正式数据源，再编译消息、准备数据与资源及校验评分 Benchmark；不运行 Vite 构建 |
| `pnpm build`                              | 执行正式 prebuild 后生成静态站点；未设置游戏数据路径时默认准备 lock 固定源 |
| `pnpm ci:develop` / `pnpm ci:validate`    | 自准备 pinned 输入的轻量开发验证 / 完整 correctness 验证                        |

数据生成结果主要位于 `src/lib/generated/`、`static/generated/`，视觉资源位于 `src/lib/generated-assets/`、`static/generated-assets/`；这些目录的生成内容被忽略。
敌方图片也由同一投影产生，头像与立绘有独立用途。报告与本地校验缓存位于忽略的 `data/audit/`。
正式评分 Benchmark 与维护输入遵守[遗器评分专题](relic-score-feature/README.md)的独立契约，不能手工改写或混用历史产物。

独立运行 `pnpm test` 或 `pnpm data:validate:full` 前，先准备所需的生成数据。新克隆、更新 pin 或发布前使用自带准备步骤的 CI profile。已有工作区按定向测试的依赖准备。
生成失败不能用旧 build 作为新改动的验收证据。Windows 下清理或重生成前停止同仓库 dev/preview，避免文件发布冲突。

## 验证策略

按 [AGENTS.md 的验证约束](../AGENTS.md#verification-discipline)选择最小有效检查：逻辑用定向单元测试，数据处理用相关 validator，浏览器交互或路由用相关浏览器测试。
完整数据验证与 Production 的 build-input integrity 不是同一证明；后者不能替代语义审计。
不要锁定可变站点文案或 changelog 文字；保护结构、参数、locale、数据和交互契约。

纯文档修改检查 Markdown 格式、内部链接、显式引用及 `git diff --check`，不要求生成、生产构建或 E2E。
仓库 `.prettierignore` 排除了 Markdown；单独检查文档时可使用 `pnpm exec prettier --ignore-path .gitignore --check <文档路径>`，只处理目标文件，保留历史报告排版。
`pnpm format` 是全仓写入命令，不作为定向维护的默认步骤。

发布边界的 `pnpm ci:validate` 已涵盖完整数据、资源、type/lint/unit、静态构建及输出验证，不重复执行其子门禁。
GitHub main PR 随后复用 build 执行 smoke；本地复用方式见[部署指南](vercel-deployment-foundation.md#本地验证与清理)。
远端部署只按明确需要执行，纯文档整理不触发 Preview 或 Production。

## 专题操作入口

- 部署、CI、上游候选更新：[部署与 CI](vercel-deployment-foundation.md)。
- 官方名称刷新与人工别名：[搜索维护](search-v2.md)。
- 中英文 UI 消息：[站点消息](site-ui-messages.md)。
- Profile 审核与 Benchmark 生成：[遗器评分维护](relic-score-feature/README.md)。
- 敌人技能解析与数值解释：[敌人技能专题](enemy-skill-details/README.md)。
- 可选本地私有 Enka 验收：既有[本地 mock 报告的启动步骤](investigations/player-local-enka-mock.md#入口与安全)。默认关闭，使用 loopback，不提交玩家原文；后文结果是历史验收，不能视为本次验证。

## 敌方出现位置验证

[契约与缓存](architecture/localization-and-data-generation.md#enemy-appearances)由数据架构文档维护。修改关卡标签后，先编译消息，再运行 `pnpm data:ensure`。修改投影逻辑时重新运行 `pnpm data:sync` 并按契约变化更新版本。对照当前生产构建，可在仓库根运行以下只读检查，逐项核对双语关卡、搜索、具体变体及召唤关系。

```sh
node docs/investigations/endgame-occurrence-architecture/scripts/verify-implementation.mjs
node --import tsx docs/investigations/endgame-occurrence-architecture/scripts/verify-filter.mjs
```

[节点分组及模式筛选](architecture/localization-and-data-generation.md#occurrence-results)的浏览器回归覆盖 `tests/e2e/` 下的 `enemy-occurrences.spec.ts`、`endgame.spec.ts` 和 `search-v2.spec.ts`。仅当构建来自本次改动时使用 `PLAYWRIGHT_REUSE_BUILD=1`。

## 专属光锥关联

版本更新工作流在刷新锁文件后运行 `pnpm data:signature-light-cones:update --prepare`，单独检出新 pin 的六张维护表。审核更新 PR 中新增的 AvatarID / EquipmentID 和异常提示，并检查 `data/signature-light-cones/profile.json` 的差异。若来源不可用，工作流保留已有关系并报告原因。普通构建仅读取已提交的 Profile。

本地使用与锁文件一致的完整 `HSR_DATA_ROOT`，默认指向相邻 TurnBasedGameData。运行 `pnpm data:signature-light-cones:audit` 只读核对，再用 `pnpm data:signature-light-cones:update` 追加有效限定关系。输出中的 pools 为角色池 ID，对应光锥池 ID 加 1000。复刻、推荐变化和历史池缺失不会覆盖旧值。若出现冲突，先核对原始卡池类型和预制体路径，再修正解析规则并重新运行。常驻组仅由维护者确认修改。更新后执行 `pnpm data:ensure` 和 `pnpm data:validate:full`。

## 中英文 changelog

在 `src/lib/content/changelog/zh-CN/` 与 `src/lib/content/changelog/en/` 新建两个同名 `.svx` 文件：

```text
zh-CN/YYYY-MM-DD-lowercase-kebab-slug.svx
en/YYYY-MM-DD-lowercase-kebab-slug.svx
```

文件名（不含扩展名）提供共享 ID，前缀提供有效 ISO 日期；每份 frontmatter 提供本语言非空标题：

```markdown
---
title: '更新标题'
---

这里写本语言的更新内容，可使用 Markdown、列表和链接。
```

标题包含冒号等 YAML 特殊字符时加引号。不要维护额外索引或只添加一种语言。
现有 Vite 插件在 dev/build 中发现并验证日期、重复 ID、标题与语言配对；deployment profile 也经过同一 Vite 构建。
开发服务器未发现新文件时重启。契约见[架构的 Changelog workflow](architecture/localization-and-data-generation.md#changelog-workflow)。

## 首页版本快照

首页在构建期比较当前数据与上一游戏版本的稳定实体 ID。`pnpm upstreams:update` 在写入新 lock 前自动准备 `data/homepage/<pin SHA>.json`；自动化更新 PR 同时提交快照。普通 CI 和 Vercel 构建离线读取快照，缺失或摘要不符时明确失败，不依赖 shallow checkout 中的历史。

单独刷新当前 pin 使用 `pnpm homepage:refresh`。本地已有完整上游历史时可使用 `pnpm homepage:refresh --source-root ../TurnBasedGameData`，该入口只读取外部仓库。网络入口沿 GitHub 第一父链查找上一实际游戏版本，需要新基线时只下载五张身份表。设置 `GITHUB_TOKEN` 可使用认证 API 配额。本机网络操作需按环境设置代理（Node 24 使用 `NODE_USE_ENV_PROXY=1` 与 `HTTPS_PROXY`），不得绕过代理规则。提交生成快照后再运行数据生成。

生产数据提交沿用严格的 `OSPRODWin<major>.<minor>.<patch>` 标题格式。标题无法解析时，更新器比较该提交和第一父提交的完整根树。只有改动局限于根目录的普通元信息文件（`.gitattributes`、`.gitignore`、`README.md`、`LICENSE`、`LICENSE.md`）才继承最近的生产版本。完整树条目中的模式和 Git 对象 ID 同时覆盖新增、删除和内容变更，数据目录的树 ID 必须保持相同。

lock、checkout 和生成 manifest 的 `sourceCommit` 都使用实际 pin，`sourceVersion` 保留实际提交标题。发生继承时，快照的 `versionCommit` 记录生产提交 SHA，数据准备和构建用其标题解析有效版本。比如 4.7 后的元信息提交仍展示 4.7，其首页基线和新增实体保持不变。下一次正式 4.8 选择最近的 4.7 生产提交作为基线，元信息提交仍保留在第一父链证据中。

快照记录从 pin 到不同版本基线的连续第一父链、需要的根树证据、身份集合和 JSON 完整性摘要。构建离线核对摘要和历史，继承版本时还核对实际 checkout 的 SHA、标题、父 SHA 与树 SHA。正常浅克隆无需补历史，早期生产 pin 的有效快照也可继续使用。遇到未知数据变更、证据不全或身份不符、断链、循环、版本回退或同版本基线不一致时，更新器中止并保留原 lock。已验证的同版本 pin 复用身份集合。跨大版本按实际上游顺序选择基线，例如从 3.8 到 4.0。

角色合并 AvatarConfig 与 AvatarConfigLD，光锥使用 EquipmentID，遗器使用 SetID，敌方单位使用 MonsterTemplateID。生成器检查身份提取与当前 catalog 完全一致；详情路由仍由同一 catalog 生成。新增列表去重并按数值 ID 排序，页面使用当前语言 catalog 展示。首页展示上限分别为 6、6、4、6，完整新增 ID 保留在生成数据中，分类标题链接到对应 overview。

这里的新增是游戏数据快照差异，并不保证正式实装时间。当前角色和光锥只有 Release 标记，敌方模板没有可靠的实装版本字段；遗器具有 ReleaseVersion。当前 pin 的 Release 均为 true，抽查 v4.0–v4.6 的遗器未发现未来 ReleaseVersion。此证据不能排除其他类别提前预置。ReleaseVersion 只用于调查核对，不补造名单，不引入 ID 范围或人工过滤规则。
