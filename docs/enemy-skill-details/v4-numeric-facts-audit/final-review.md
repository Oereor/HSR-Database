# 敌方技能数值详情 V4 最终审查

V4 已完成。本轮从 `8ae5915570c2e33fd3f383b27acc01fb455ba2f3` 收尾，沿用 Manifest 86。维护规范集中在[现行架构](../../architecture/localization-and-data-generation.md#enemy-skill-numeric-facts)和[维护者裁决](maintainer-decisions.md)。覆盖调查、实施路线、历史报告、统计和原始配置证据继续按其当时的 Manifest 保存。

## 清理结果

- 移除无调用者的 `exactlyOneRead` 和仅在原模块使用的导出。中立类型从公开数值类型派生，移除重复字段声明。解析器和展示分组通过领域模块共用资源候选比较，比较保留操作、目标、缩放和限定。高难阶段生命值、召唤和历史审计使用的共享静态求值能力仍有效。
- 公开校验覆盖独立基础概率、状态身份与作用目标，拒绝未声明字段、原始任务和构建诊断。双语比较忽略对象属性顺序和本地化名称，继续校验候选数组顺序。反例覆盖旧 DoT 分量、`primary-shocked`、原始层数上限与无效的概率形状。上述废弃字段此前已退出生产输出。本轮补上防止回流的校验。
- 核对数值区的消息、样式和组件消费者。当前缩放、单位和资源消息仍有有效调用。数值区以布局间距分隔读数，并省略空状态组。尼卡多利 FT 的兼容识别仍限于已证实的弹射路径、施法者状态谓词和分支反转，其证据已纳入维护者裁决。
- 收敛真实数据回归中的固定倍率清单和重复断言，保留 Monster 覆盖、Modifier 实参、回调、弹射、DoT 与公开投影的代表案例。测试先检查原始绑定，再从参数表或明确的原始配置字段读取预期值。上游改名或移除、原始配置形态变化及缺少解析输出分别给出诊断。SSR 用合成消息验证语言与插值，用语义属性检查数值归属。浏览器保留真实技能状态切换、键盘、双语、变体和窄屏布局风险。
- 浏览器复用构建时由 Playwright 启动自己的预览服务，端口可通过 `HSR_PREVIEW_PORT` 指定。Prettier 保留三份生成式历史 JSON 的原始字节，仓库级格式和 ESLint 检查继续执行。V4 历史复算脚本的使用版本已标在[审计索引](README.md)。

## 同版本生产对照

在同一隔离检出内重新生成基线和候选，按 locale、TemplateID、MonsterID 和 SkillID 比较公开数值及派生展示组。两种语言各 665 份敌方详情 JSON 逐字节相同，公开数值、状态与目标、候选关系和资源展示读数逐绑定零差异。Manifest 的 data revision 均为 `e552e49af132252c342a5a9abb889c651b4555262d2e202e1c45baffe4845d93`。下表为每种语言的临时对照计数。

| 指标 | 基线 | 收尾 |
| --- | ---: | ---: |
| 页面可达绑定 | 11,975 | 11,975 |
| 任意数值详情绑定 | 6,017 | 6,017 |
| 周期伤害绑定 | 316 | 316 |
| 含旧 DoT 分量的绑定 | 0 | 0 |
| DoT 引爆绑定 | 20 | 20 |
| 资源事实绑定 | 325 | 325 |
| 公开资源事实 | 403 | 403 |
| 资源展示读数 | 389 | 389 |

以下运行时问题仍超出现有发布证据。FT 活动挂载未闭合，冲突的有效层数上限及 DoT 固定槽的引擎初始化仍待证实。周期快照、特殊计时和未闭合的接收者或资源量表继续沿用保守发布门槛。 [维护者裁决](maintainer-decisions.md)

## CI 等价验证

本地环境为 macOS 27.2.1 arm64、Node.js 24.19.0、pnpm 11.9.0、Playwright 1.62.1，使用它锁定的 headless Chromium 1234（151.0.7922.34）。正式门禁验证的是 `0fe5e6b6facd461eed978c34e5f17abdbc7fd3aa`。隔离检出从空生成目录和空构建目录开始。基线通过 `pnpm messages:compile` 和 `pnpm data:sync` 重生成。Correctness 使用当前源码重新构建，输出的两个抽查 HTML 在两轮浏览器测试后 SHA-256 均一致。

两个 profile 使用 `CI=true` 和 `VITEST_MAX_WORKERS=2`。浏览器使用 `PLAYWRIGHT_REUSE_BUILD=1`、`HSR_PREVIEW_PORT=15184` 和本地锁定的 Chromium 缓存。

| 命令 | 退出状态 | 结果 |
| --- | ---: | --- |
| `pnpm install --frozen-lockfile` | 0 | 从隔离的本地 store 安装，锁文件未改动 |
| `pnpm exec vitest run tests/unit/enemy-skill-*.test.ts tests/unit/enemy-phase-hp.test.ts tests/unit/build-input-validation.test.ts` | 0 | 11 个文件、140 项通过 |
| `pnpm ci:develop` | 0 | 107 个 Vitest 文件、1,380 项通过、1 项按平台跳过，生产构建及输出 smoke 通过 |
| `pnpm ci:validate` | 0 | 同样通过 1,380 项 Vitest，完整校验 2,865 份生成产物、正式遗器 Benchmark、敌方视觉快照、普通资产、官方角色名称、类型、Lint 和构建，校验资产引用闭包及 2,284 个双语页面索引 |
| `PLAYWRIGHT_REUSE_BUILD=1 pnpm test:e2e:smoke` | 0 | 5 项通过 |
| `PLAYWRIGHT_REUSE_BUILD=1 pnpm test:e2e tests/e2e/enemy-detail.spec.ts tests/e2e/enemy-derived-variants.spec.ts` | 0 | Desktop Chromium 和 Mobile Chromium 各 33 项通过 |
| `git diff --check 8ae5915..HEAD` | 0 | 无 diff 空白错误 |

新增契约反例先在旧实现复现校验缺口及对象键顺序误报，修复后通过。隔离安装初次命中空 store，改用已有依赖缓存的隔离副本后完成冻结安装。基线生成先处理本地 tsx 进程通信权限，并按项目顺序补上消息编译。Development 首跑发现合成消息 mock 的类型问题，修正后 Svelte 检查为零错误、零警告。后续全仓库 Lint 暴露三份历史生成 JSON 的格式冲突，按确切路径保留原始字节。默认并发下 7 项 Vitest 超时，两 worker 复跑仍有 2 项在系统休眠窗口超时。保持本轮进程运行期间的防闲置休眠后，两条正式入口通过原有门禁。

两轮浏览器均运行实际页面。本地预览日志中的 Vercel Analytics 404 来自未部署的 `/_vercel/insights/script.js`。本轮覆盖本地 Chromium 和静态生产输出。GitHub Actions Ubuntu、现有 Windows 专属 shim 用例、远程部署及其他浏览器项目未在此环境验证。

## 本地提交与状态

| 提交 | 内容 |
| --- | --- |
| `15eb18d` | 单独提交已有的中文资源措辞改动 |
| `9d8061e` | 收敛数值契约、共享职责及敌方技能回归测试 |
| `c7f8b3b` | 让浏览器验证独立预览本轮构建 |
| `220d674` | 更新权威架构、专题索引及维护者裁决 |
| `0fe5e6b` | 保留字节对照所需的历史审计产物 |
| 本报告所在提交 | 记录最终数据、CI 和浏览器证据 |

提交范围限于本地 `develop`，工作树干净，提交中无生成数据、缓存、依赖更新或上游版本变化。相邻 `TurnBasedGameData` 的 `main` 保持在 `957e082a26122ad5a9f41d7b7746a363c7fcef25`，`StarRailRes` 的 `master` 保持在 `03907e798b46f9eb109a1f882055cdf49ce3d374`，两份工作树与开始时同为干净状态。所有验证及提交均在本地完成。
