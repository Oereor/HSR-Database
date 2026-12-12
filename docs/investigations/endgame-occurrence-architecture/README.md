# 敌方百科高难出场关联调查

> 后续交付见[出现位置实施报告](implementation-report.md)和[统一展示与模式筛选报告](filter-report.md)。下文保留原调查时的基线和候选方案。

2026-12-12 的调查快照。只包含报告、独立脚本和证据。未修改生产契约、数据生成、站点、消息、测试、CI 或上游。本文不替代[架构规范](../../architecture/localization-and-data-generation.md)、[搜索规范](../../search-v2.md)、[开发指南](../../development.md)与[部署指南](../../vercel-deployment-foundation.md)。

**先读[综合报告](executive-summary.md)，再看[维护者决策](maintainer-decisions.md)和[候选实施路线](proposed-implementation-roadmap.md)。** 想在站点打开具体记录可直接查看[代表案例](representative-cases.md)。

| 主题 | 复核入口 |
|---|---|
| [01 生成、身份与消费](01-current-architecture.md) | [消费实验](evidence/consumer.json) |
| [02 直接出场](02-direct-occurrence-coverage.md) | [全量汇总](evidence/direct-summary.json)、[模板明细](evidence/direct-templates.tsv)、[样例数据](evidence/direct-cases.json) |
| [03 召唤反查](03-summoned-occurrence-feasibility.md) | [汇总](evidence/summons.json)、[每条卡片关系](evidence/summons-cards.tsv) |
| [04 契约与性能](04-data-contract-and-performance.md) | [文件大小和序列化实验](evidence/size.json) |
| [05 产品与界面](05-product-and-ui-design.md) | 模板明细、消费实验和双端线框 |
| [06 导航与深链接](06-navigation-and-deep-links.md) | [浏览器记录](evidence/browser.json) |

## 环境与版本

| 项目 | 调查开始时 |
|---|---|
| 网站 | develop，`7c14aacfafed74592ecb6cef682a8bbc35a8071c`，工作树干净 |
| TurnBasedGameData | main，`957e082a26122ad5a9f41d7b7746a363c7fcef25` |
| StarRailRes | master，`03907e798b46f9eb109a1f882055cdf49ce3d374` |
| 上游 | 两个相邻 checkout 均干净且与 [lock](../../../upstream.lock.json) 一致 |
| 本机 | macOS 27.2.1 (26B131)，登录 shell Node 26.5.0，调查改用已安装的 Node 24.19.0、pnpm 11.9.0 |
| 数据 | OSPRODWin4.7.0_D17377843_A17211182_L17175930，zh-CN 和 en，revision `e552e49af132252c342a5a9abb889c651b4555262d2e202e1c45baffe4845d93` |
| 契约 | Manifest 86，Endgame 30，搜索 3，occurrence shard 4。以源码和当前文件为准，历史报告只用于了解决策和背景 |

## 复现

从网站仓库根运行，需要现有依赖、已编译消息、相同 pin 的双语生成视图、`data/audit/latest.json` 及完整静态 build。缺少输入时先按开发指南准备同版本生产构建。调查沿用本机已有产物，未重新生成、升级或联网部署。

```sh
export PATH="$HOME/.nvm/versions/node/v24.19.0/bin:$PATH"
D=docs/investigations/endgame-occurrence-architecture
pnpm data:validate:build-inputs
node --import tsx "$D/scripts/direct.mjs"
node --import tsx "$D/scripts/summons.mjs"
node --import tsx "$D/scripts/consumer.mjs"
node --import tsx "$D/scripts/size.mjs"
```

脚本只覆盖各自的调查证据，不加入生产命令。浏览器另按[第六篇](06-navigation-and-deep-links.md)使用回环地址与已安装 Chromium。统计以一份语言计数，另一份验证，文件体积明确区分单语与双语。数据事实以产物与断言为准，故障注入和候选序列化是实验，无法从现有配置得出的结论保留未知，产品建议均未批准。

**验证记录**　构建输入校验通过，2,865 个产物、192,223,685 B、1,142 个路由。初次受沙箱限制无法创建 tsx 本机管道，获准后同一命令通过。四个数据脚本复跑前后证据 SHA-256 一致。体积脚本还将两语每个宿主的召唤子卡 ID、等级及展示属性与实际关卡页面数据逐项比对。浏览器复跑的网络与选关行为一致，滚动波动单列在第六篇。未运行整套 CI、重建或部署。既有 build 的来源核验基于数据 revision、静态搜索字节、页面模型及浏览器 HTML，对构建时的 Git HEAD 不作额外推断。
