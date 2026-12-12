# 敌方单位「出现位置」实施与验收

**当前选中的 MonsterID 决定全部内容。** 4.7.0 数据中，每种语言有 613 个具体单位命中 11,082 条记录。详情页首屏只带可用 ID 和 revision。接近区块或通过锚点导航时才读取对应语言的模板文件。全量对照中，搜索及原关卡展示数据保持一致。

本报告记录 2026-12-12 的实施结果。基线为 `develop` 上的 `a4aa054`，Node.js 24.19.0、pnpm 11.9.0。两份上游分别锁定在 `957e082a26122ad5a9f41d7b7746a363c7fcef25` 和 `03907e798b46f9eb109a1f882055cdf49ce3d374`。本地验证不涉及线上部署。

## 从调查方案到维护者裁决

| [调查时的建议](maintainer-decisions.md) | 本次交付及影响 |
|---|---|
| 默认全部变体，可切当前 | 只跟随既有具体单位选择器。无记录时连同导航一起隐藏，同模板的其他单位不会误入结果 |
| 先直接，后续考虑召唤 | 同时展示直接出场和已有的一层关联。宿主名在卡外，属性属于目标。搜索继续只查预置单位 |
| 轻量赛期行 | 复用完整 compact 卡、头像和阶段 HP 弹层，保留未知与共享状态，关闭百科自链接及递归召唤。每模式只展示最近三个完整赛期，每次追加三个 |
| 模板计数与独立投影 | 共享关卡展示枚举，独立序列化详情分片。具体 ID 集合直接来自非空桶，避免无结果下载。无额外模式或关系筛选 |
| 关卡级定位 | 赛期和关卡分别链接，保留本地化 `?encounter=`。半场、阶段、波次和宿主供人工辨认，不自动打开弹窗 |

## 数据从哪里来

- [共享枚举](../../../src/lib/domain/endgame-occurrences.ts)复用关卡内固定波次聚合与生成序列逻辑。稳定身份取结构化 locator，显示顺序另存。固定波次沿用已知数量，PF、AA 不推断生成数量。
- [生成器](../../../scripts/data/enemy-occurrences.ts)按直接 locator，或宿主 locator 加目标 MonsterID，分别建立两种记录。不同宿主和直接记录各自保留。冲突上下文阻断生成。所有数值来自现有关卡和召唤解析，百科等级滑块只影响百科。
- [契约](../../../src/lib/domain/enemy-occurrences.ts)与[生成验证](../../../scripts/data/validation/enemy-occurrences.ts)限定归属、顺序、引用、两种语言的一致性。Manifest 87 新增 availability，新分片版本 1，Endgame 30、Search 3、搜索 shard 4 不变。静态路由 `/generated/{locale}/enemy-occurrences/{templateId}` 添加 revision 与已有画像。详见[架构规范](../../architecture/localization-and-data-generation.md#enemy-appearances)和[部署说明](../../vercel-deployment-foundation.md)。
- [客户端](../../../src/lib/client/enemy-occurrences.ts)按版本、数据 revision、语言和模板合并请求，验证失败即淘汰。[区块](../../../src/lib/components/enemy/EnemyOccurrences.svelte)在恢复变体后接近视口 400px 或命中锚点时加载，组件销毁使旧响应失效。切换变体重置各模式窗口，同模板复用已验证的数据。
- 模式沿用站点顺序。赛期按已知开始时间降序，同日程或无日程按 groupId 降序，无日程整体置后。原数据中混沌 109 的开始时间为 2033-02-20，故部分列表会先出现「永冬试炼」。日期照录，不据此判断实际开放状态。

## 全量对账

[独立脚本](scripts/verify-implementation.mjs)从实际 build 读取每种语言的 665 个模板、120 个赛期。按搜索引用的 order 找到关卡中的半场、Stage、Wave 和卡片，核对其身份及对应搜索分片，再沿卡片中已有的召唤目标重建预期集合。逐条比对目标等级、属性、宿主及顺序，核对赛期、位置元数据和分片归属。去掉内部 identity、自链接与嵌套召唤字段后比较展示对象，嵌套目标单独逐条核对。重复、遗漏、多余记录均会失败。

| 每种语言 | 数量 |
|---|---:|
| 有记录模板 / 无记录模板 | 270 / 395 |
| 仅直接 / 仅召唤 / 两者都有的具体 ID | 391 / 191 / 31 |
| 直接卡 / 宿主与目标关联 | 8,580 / 2,502 |
| 合计 | 11,082 |

两种语言对账均无差异。独立计算的两个搜索 bundle、按文件名排序汇总的 390 个搜索分片、240 组反序列化的 encounters（含召唤目标）、敌方图片内容 SHA-256 与基线相同。历史浏览器证据仅作空白格式调整，解析前后 JSON 等价。所有计数仅描述此 pin。

**边界**　召唤关联表示静态可能性。2,534 条按 placement 统计的关联在关卡卡片聚合后为 2,502 条，不能当作触发次数。仍限制为已解析的一层，不扩大 PF 范围。共享 HP 不生成独立值，未知属性沿用占位。游戏内触发条件和次数未实测，参考[原调查的验证方法](maintainer-decisions.md#可选游戏内验证)。


## 性能与静态发布

[基线](evidence/implementation-before.json)和[最终构建](evidence/implementation-after.json)由[同一脚本](scripts/implementation.mjs)统计。分片大小单位为字节，逐文件压缩后求和。数组是按最邻近秩向上取整的 P50、P90、P95、P99、最大值。

| 语言与编码 | 合计 | P50 | P90 | P95 | P99 | 最大 |
|---|---:|---:|---:|---:|---:|---:|
| 中文原始 | 10,087,065 | 15,962 | 110,118 | 154,130 | 230,126 | 370,155 |
| 中文 gzip 6 | 691,936 | 1,668 | 5,715 | 7,306 | 9,189 | 12,640 |
| 中文 Brotli 5 | 548,983 | 1,406 | 4,330 | 5,393 | 6,566 | 8,301 |
| 英文原始 | 10,221,122 | 16,182 | 111,478 | 155,291 | 234,849 | 376,297 |
| 英文 gzip 6 | 680,388 | 1,617 | 5,715 | 7,377 | 9,195 | 12,661 |
| 英文 Brotli 5 | 547,461 | 1,383 | 4,374 | 5,505 | 6,690 | 8,484 |

双语 540 个公开文件合计 20.31 MB。原调查轻量实验约 13.14 MB。本版保留完整卡片、画像引用、位置及宿主信息。两种语言最大的原始分片均为 `1022010`。生成 inventory 从 2,865 项增至 3,405 项。发布时按语言与模板独立读取，不整包传输。

| 同机样本 | 实施前 | 实施后 |
|---|---:|---:|
| build 文件 | 8,886 | 9,429 |
| build 总字节 | 601,987,253 | 623,696,082 |
| 中文 HTML 中位字节 | 107,678 | 108,483 |
| 英文 HTML 中位字节 | 108,205 | 109,056 |
| 中文 `__data.json` 中位字节 | 16,262 | 16,384 |
| 英文 `__data.json` 中位字节 | 16,378 | 16,500 |
| 完整数据生成 | 30.569 s | 33.381 s |
| Vite 直接构建 | 43.324 s | 44.659 s |

初始页面数据含可用 ID 与 revision，两种语言中位数均增加 122 字节。HTML 还包括静态区块、导航与模块引用。耗时取同工具链的 `node --import tsx scripts/data/sync.ts` 和 `pnpm exec vite build` 各一次，后测是首次集成构建，早于最终审查与锚点修正。文件规模取最终生产构建。单次耗时受本机缓存与负载影响，不据此推断线上延迟。


## 浏览器与手动验收

[网络证据](evidence/implementation-network.json)来自同机 Vite 生产预览和 Playwright Chromium。每个路径在新的浏览器上下文中打开，先核对响应 HTML 与磁盘文件，等待空闲，再点击导航。initial 只计分片与全局搜索请求，shown 为首批卡片 DOM 数。Resource Timing 的 encoded 是响应体，decoded 是解压后字节，transfer 含浏览器估算的协议开销。模拟错误语言的响应由测试拦截生成，不参与传输预算。线上 CDN 压缩与缓存未经测量。

- [无尽寒冬之槊](http://127.0.0.1:15174/enemies/1002013/)与[默认杰帕德](http://127.0.0.1:15174/enemies/1004026/)均没有区块、导航或请求。切换至[杰帕德 100402601](http://127.0.0.1:15174/enemies/1004026/?monster=100402601#occurrences)可对照同位置直接与召唤卡，再切至 100402602 复用原文件。
- [流浪者](http://127.0.0.1:15174/enemies/1002020/#occurrences)从 66 条切到 100202022 的 4 条，只有一次请求。[冰锋](http://127.0.0.1:15174/enemies/1002011/#occurrences)有 35 条纯召唤记录，错误语言被拒绝，键盘重试成功。另一模板 1002015 从 100201502 切至 100201501 时，卡片由首批 3 张变为 0，区块和导航均移除，未追加请求。[银鬃近卫](http://127.0.0.1:15174/enemies/1002040/#occurrences)有 115 条直接与 142 条召唤记录。
- [虚数织叶者](http://127.0.0.1:15174/enemies/8002010/#occurrences)当前变体 76 期、304 条，初始 21 张卡。模板响应体中文 10,450 字节、英文 10,475 字节，解压后分别为 265,977 和 269,480 字节。点击一个模式的「显示更多」只给该模式增加三个赛期。
- [阶段 HP](http://127.0.0.1:15174/enemies/4035010/?monster=403501001#occurrences)、[共享 HP](http://127.0.0.1:15174/enemies/4012070/#occurrences)、[未知 HP](http://127.0.0.1:15174/enemies/3003013/#occurrences)与[异相仲裁 404 普通及绝境](http://127.0.0.1:15174/enemies/2023020/#occurrences)覆盖不同显示和定位语义。

## 复现

在网站仓库根目录使用相同的上游和工具链。以下脚本只读 build，网络脚本还需要与锁定 Playwright 匹配的 Chromium headless shell，若用本地缓存需指定 `PLAYWRIGHT_BROWSERS_PATH`。

```sh
pnpm deploy:build:production
D=docs/investigations/endgame-occurrence-architecture
node "$D/scripts/verify-implementation.mjs"
node "$D/scripts/implementation.mjs"
HSR_PREVIEW_PORT=15174 pnpm preview --strictPort
# 在另一个终端执行
HSR_PREVIEW_PORT=15174 node docs/investigations/endgame-occurrence-architecture/scripts/measure-appearances.mjs
```

## 质量与审查

独立审查后补齐了现行本地化标签变化时的缓存失效、错误画像类型、直接记录混入宿主以及重复阶段的校验。桌面与手机预览另发现末尾锚点在分片到达前可能停在「技能」选中状态。现已给加载中的区块和锚点目标预留视口空间，增加 `aria-current` 断言。未更新任何回归快照。


| 检查 | 结果 |
|---|---|
| `pnpm ci:develop` | 通过，120.011 s，1,387 项通过 |
| `pnpm ci:validate` | 通过，138.478 s，108 个测试文件、1,388 项通过。比前一轮多一项标签失效回归。两轮均跳过 1 项 Windows 专用测试 |
| `pnpm test:components` | 13 项通过 |
| 锚点修正后 `pnpm check`、`pnpm lint` | 通过，Svelte 零错误零警告 |
| `pnpm deploy:build:production` | 通过，最终 profile 63.143 s，含 Vite 44.359 s |
| `pnpm deploy:verify`、`pnpm deploy:verify:routes` | 通过，扫描 5,870 个文本文件，2,284 个公开页面索引及其内部链接 |
| `PLAYWRIGHT_REUSE_BUILD=1 pnpm test:e2e` | 667 项直接通过，1 项重试通过，34 项按既有条件跳过，0 失败。出现位置双端 12 项均首轮通过 |
| `PLAYWRIGHT_REUSE_BUILD=1 pnpm test:e2e:smoke` | 5 项通过 |

Playwright 使用与锁定依赖匹配的 Chromium headless shell 1234（151.0.7922.34）。首轮桌面滚动条回归在 macOS 浮动滚动条下测得 0px，667 通过、34 跳过、1 失败。独立启动验证 `-AppleShowScrollBars Always` 可产生 15px 滚动条。最终轮使用仓库内未提交的启动脚本，仅向未指定 `--hide-scrollbars` 的 Chromium 进程追加该 macOS 参数，保留默认隐藏滚动条的会话。未修改全局偏好、项目配置、依赖、超时或断言。预览中的 Vercel Insights 脚本由部署环境提供，本地会返回 404。

`905d05d` 保存基线并修正历史调查脚本，`6b47f94` 提取共享枚举，`e99d45f` 落地分片与验证，`201bc79` 集成详情页、加载器、回归测试及双语更新日志，`fc32cd2` 修复锚点并补充导航断言。直接和召唤投影在同一数据提交中发布，共享同一份 availability 与验证规则。

最终轮的波动来自 `tests/e2e/player-character.spec.ts:254`。移动端 Player 详情语言切换期间，选择器在点击过程中从 DOM 移除，首次执行达到 30 秒超时。自动重试通过。随后基于相同生产构建指定 `--project=mobile-chromium --repeat-each=3 --workers=1 --retries=0` 单独复测，3 次均通过。未能稳定复现，未修改 Player 逻辑或测试。
