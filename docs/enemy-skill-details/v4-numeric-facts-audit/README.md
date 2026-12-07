# V4 敌方技能数值覆盖审计

V4 已完成。维护入口集中于[现行架构](../../architecture/localization-and-data-generation.md#enemy-skill-numeric-facts)、[维护者裁决](maintainer-decisions.md)以及[V4 最终报告](final-review.md)。本目录的调查、路线与覆盖统计保留其历史版本和证据口径。

## 阅读顺序

1. [综合报告](executive-summary.md) 与 [实施路线](integration-roadmap.md)
2. [调查方法](methodology.md)、[类别清单](numeric-fact-taxonomy.md) 与 [实机验证计划](manual-verification.md)
3. [表达式](01-dynamic-value-and-postfix.md)、[Modifier](02-modifier-attributes-lifecycle.md)、[伤害](03-damage-hit-patterns-dot.md)、[生命及资源](04-hp-shield-energy-toughness.md)、[行动与计数](05-action-counters-special-mechanics.md)、[架构与覆盖](06-architecture-gates-coverage.md)
4. [证据索引](evidence/evidence-index.tsv)、[代表案例](evidence/representative-cases.md) 与 [反例](evidence/counterexamples.md)
5. [审计后的维护者裁决](maintainer-decisions.md)、[Phase 1 实施报告](phase1-implementation.md)、[Phase 2 实施报告](phase2-implementation.md)、[Phase 3 实施报告](phase3-implementation.md) 与 [Phase 3.1 实施报告](phase3.1-implementation.md)

[Phase 4 实施报告](phase4-implementation.md) 记录 Manifest 85 的资源事实、真实绑定证据和验收结果。

[Phase 4.1 实施报告](phase4.1-implementation.md) 记录完整持续伤害、引爆倍率、展示归约与双语覆盖对照。

调查使用四个并发席位。三个子代理分别负责 A 表达式、B Modifier、C/D 伤害和资源。主代理完成 E 行动与计数、F 架构与门槛、共享扫描、综合报告和倍率 UI 调整。

| 可复现数据 | 用途 |
| --- | --- |
| [生产基线](statistics/baseline.json) | 所有具体绑定、页面可达、显示事实、行动单值门槛 |
| [任务清单](statistics/task-inventory.json) | 全量原始类型和字段，路径分类、目标与图上调用 |
| [表达式清单](statistics/expression-inventory.json) · [变量传播](statistics/expression-propagation.json) | 原始形态、有效操作数、原型增益和局部传播 |
| [Modifier 清单](statistics/modifier-inventory.json) · [绑定统计](statistics/modifier-effective.json) · [可定位样本](statistics/modifier-witnesses.json) | 定义字段、作用域解析、属性和期限 |
| [伤害和资源细分](statistics/damage-resource-facets.json) | 伤害公式、分段、治疗与能量设置等候选 |
| [覆盖矩阵](statistics/coverage-matrix.json) · [未解析原因](statistics/unresolved-reasons.json) | 适用分母、并交集、生产诊断和扫描缺口 |

## 历史复算

- `scripts/phase4-coverage.ts` 对比 Manifest 84 和 85。命令与使用边界见 [Phase 4 报告](phase4-implementation.md)。
- `scripts/phase4.1-coverage.ts` 对比 Manifest 85 和 86。采样和比较各自要求对应阶段生成的产物。 [Phase 4.1 报告](phase4.1-implementation.md)
- 早期表达式、绑定、任务清单及调查脚本以其报告记录的版本和快照为依据。生产构建与正式 CI 独立于这些历史脚本。 [调查方法](methodology.md)
