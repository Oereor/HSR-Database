# 敌人技能详情文档

## 当前实现与验证

V4 已完成。现行规范覆盖具体 Template–Monster–Skill 绑定、伤害及回能、状态及持续伤害、资源操作、展示归约和未覆盖的运行时边界。点进数值类别可定位数据来源和公开契约。 [权威架构](../architecture/localization-and-data-generation.md#enemy-skill-numeric-facts)

- 生成入口为 `pnpm data:sync`，由正式构建准备锁定的双语数据。公开产物校验和原始配置比对含在 `pnpm ci:validate`。 [开发指南](../development.md) · [部署与 CI](../vercel-deployment-foundation.md)
- 定向验证覆盖 `tests/unit/enemy-skill-*.test.ts` 的解析、投影及 SSR，以及 `tests/e2e/enemy-detail.spec.ts` 和 `tests/e2e/enemy-derived-variants.spec.ts` 的浏览器集成。
- 维护者裁决记录分段伤害、削韧、缩放归属、期限、层数冲突、DoT 缺省零及数值区的展示边界。 [维护者裁决](v4-numeric-facts-audit/maintainer-decisions.md) · [V4 最终报告](v4-numeric-facts-audit/final-review.md)

## 设计演进与实施证据

- [V4 数值覆盖审计](v4-numeric-facts-audit/README.md)保存各阶段报告、原始证据、历史覆盖统计和复算脚本。
- [V3 语义信息流](v3-semantic-fact-flow.md)记录展示模型的设计来源。

- 初始配置证据：[技能详情调查](enemy-skill-details-investigation.md)；更早的[战斗模拟可行性审计](../combat-simulation/combat-simulation-feasibility-audit.md)不代表模拟器已实现。
- V2 简化提案：[redesign 调查](enemy-skill-details-v2-redesign-investigation.md)。其中“总倍率”设计后来由倍率候选契约取代。
- 倍率候选实施：[V2 Phase 4](v2-phase4-multiplier-candidates-cleanup.md)，记录局部线性聚合、跨分支候选与解析边界。
- 展示与内部收敛：[UI Round 1](ui-round1-information-hierarchy.md)、[上线前清理](pre-production-deep-cleanup.md)。

其余 Phase 1/2、V2 Phase 1–3 和条件分支调查按原文件保留，便于追溯设计选择。
本目录所有调查与实施报告都是历史证据，不与权威架构并列作为现行规范；旧字段、schema、覆盖率、文案和验收数量不代表当前状态。
