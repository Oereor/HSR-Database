# 文档导航

项目介绍与快速启动见[根 README](../README.md)，仓库操作约束见 [AGENTS.md](../AGENTS.md)。

## 当前规范

[双主题与图标维护](architecture/themes.md) · [迁移与人工验收](audits/dual-theme.md)

| 主题                                                 | 权威来源                                                                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 双语路由、数据生成、验证边界、养成材料与敌人技能详情 | [Localization and Data Generation Architecture](architecture/localization-and-data-generation.md) |
| 遗器评分数学、Profile 与分布身份                     | [遗器评分 V2 契约](relic-score-feature/relic-rating-v2.md)                                        |

专题契约解释本专题；共享数据与 locale 边界仍以架构文档为准。阶段报告不能覆盖现行规范。

## 开发与维护

- [开发指南](development.md)：环境、三仓库布局、常用命令、验证策略与双语 changelog。
- [UI 迁移计划](ui-migration.md)：shadcn-svelte 基础接入、CSS 兼容与分阶段迁移边界。
- [Cloudflare 部署与验收](cloudflare-deployment.md)记录 CI/CD、双 Worker 回退和独立 Player 性能验收。
- [数据更新指南](upstream-maintenance.md)记录上游候选验证、PR 审核和定时 workflow 恢复。
- [站点消息](site-ui-messages.md)：维护中英文 UI 消息、参数契约和 locale 调用。
- [搜索维护](search-v2.md)：名称来源、人工别名、稳定目标与分片加载。
- [遗器评分专题](relic-score-feature/README.md)：Profile 审核、概率计算与模型演进证据。
- [敌人技能专题](enemy-skill-details/README.md)：当前设计入口、解析边界与阶段实施记录。
- [视觉资产与缺图报告](architecture/localization-and-data-generation.md#visual-assets)：语义寻址、网站投影和正式构建门禁。

## 历史资料

[investigations/](investigations/) 保存配置调查、功能实施、性能测量及修复验收；[audits/](audits/) 保存审计与阶段收敛记录。
目录中未单独标为维护指南的报告均描述其原阶段；其中“当前”“已通过”“待办”、数量与版本不代表今日状态。

- [v4.7 Enemy Domain 审计与实施](audits/enemy-domain-4-7.md)
- [2026-11-08 发布前技术债与部署体积审计](audits/2026-11-08-发布前技术债与部署体积审计.md)
- [v4.7 数据与 UI 适配实施](version-4-7/implementation.md)：SeriesSkill、奇缘星魂、阿哈技能树及版本迁移验收。

搜索和部署的旧测量汇集于[搜索实施历史](investigations/search-v2-implementation-history.md)、[部署基础历史](investigations/vercel-deployment-foundation-history.md)和[Cloudflare 迁移本地测量](investigations/cloudflare-migration-local-baseline.md)。[Vercel 部署旧版操作记录](vercel-deployment-foundation.md)保留迁移前的配置和流程。
遗器评分与敌人技能历史留在各自专题目录；[战斗模拟可行性](combat-simulation/)和[贪饕机制调查](voracity-effect/)保留独立主题，不代表完整模拟器已实现。

## 文档维护约定

- README 用于项目介绍与快速入口，不追加详细实现报告。
- 当前技术规范应有明确权威来源；流程变化时同步更新对应现行指南。
- 历史报告保留原结论、数据、日期与语境；用状态提示和后续链接说明取代关系。
- 新文档优先放入已有合适目录，并从相关入口链接，避免重复复制整篇规范。
- 迁移文档时修复相对链接和标题 anchors；历史路径作为证据保留时标明现址。
