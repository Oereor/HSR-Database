# 代表案例

在 [证据索引](evidence-index.tsv) 中以技能 ID、任务、原始文件或 JSON Pointer 筛选。复现脚本还生成完整的 `data/audit/enemy-v4/effective-tasks.tsv`。模板与 Monster 相同的样本以下用具体完整绑定表示。

| 绑定或范围 | 数值证据 | 等级／发布状态 |
| --- | --- | --- |
| `2004010:2004010:200401002` | 当前主邻 900%／200% 攻击力。主段含 3 个原始 300% 数字及 0.2／0.3／0.5 分段。 | Observed，现倍率 supported，结算假设 Inferred |
| `3003010:3003010:300301005` | `Monster_W3_Dinosaur_00_Ability.json#/AbilityList/14/OnStart/{11,12}` 的 `ByMaxHP` 提供 5% 和 30% 的配置值，当前页面标作攻击力。 | Verified 错标，修复 ready |
| `2034010:2034010:203401003` | `Monster_W2_LycanKing_00_Ability.json#/AbilityList/14/OnStart/{4,5}` 的 20%／30% 行动延后，两个不同目标集合。 | Verified／ready |
| `1002040:1002040:100204001` | 减防 Modifier 实参和回调把 0.5 写入负向防御比例。施加期限 2 与默认 1 不同。 | Verified 数值写入／infrastructure-required，实际期限 Unknown |
| 模板 `4014012` 的 `401401207/208` | 两条分支后循环有一段首次动作和 4／9 的剩余配置次数；普通倍率 90% 有静态参数依据。 | Inferred 粒度／partial |
| `3003051:3003051:300305101` | 具名状态施加概率与状态回调各自有证据。具体 Monster `300305103` 覆盖了基础参数。 | Observed，概率 supported，生命周期 partial |
| `3002010:3002010:300201002` | 明确的普通能量上限比例扣除 20%，保留与受击回能的独立性。 | Verified／supported |
| 模板 `4064012` 的 `406401210` | 回调生效时可见原始韧性参数 45。实际 target、时间和显示单位决定解释。 | Observed／partial |

实现阶段的证据补充 [表达式实样](../01-dynamic-value-and-postfix.md) · [状态指针](../statistics/modifier-witnesses.json) · [历史维护者回能观察](../../hit-energy-investigation/maintainer-evidence.md)
