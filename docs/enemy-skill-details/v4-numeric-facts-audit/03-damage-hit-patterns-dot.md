# 伤害、命中分段与持续伤害

## 调查范围与统计口径

从具体 Monster 的技能绑定读取生效参数，检查伤害任务、投射物、分段、循环、分摊以及可归属到施加点的持续伤害回调。原始任务数用于发现配置形态。技能绑定计数按模板、Monster 和技能三元组去重，保留回调、循环和目标条件。原始任务与声明联接的候选量分别见 [任务清单](statistics/task-inventory.json) 和 [覆盖矩阵](statistics/coverage-matrix.json)。

V2 已把直接伤害改为局部倍率候选，V3 可在同一目标下显示多个候选。当前倍率收集器递归读取声明联接的 Ability 树，按局部列表及目标聚合，遇到重定向、循环或嵌套伤害边界时截断局部累加。未映射目标可退化为无目标标签的单项候选。裁定者「罪血锯刑」的阶段局部 600% 与 4,200% 仍是不同候选。 [伤害收集器](../../../scripts/data/enemy-skill-damage.ts) · [V2 候选语义](../v2-phase4-multiplier-candidates-cleanup.md) · [V3 正式记录](../v3-semantic-fact-flow.md)

| 情况 | 页面绑定 | 口径 |
| --- | ---: | --- |
| 有直接伤害证据 | 6,942 | 其中 4,784 已发布直接伤害候选，约 68.9%。 |
| 主动且有入口伤害证据 | 5,272 | 其中 4,197 已发布直接伤害候选，约 79.6%。 |
| 有 `HitSplitRatio` | 921 | 628 也有已发布直接伤害，415 有无路径标志的普通任务；两组可重叠。 |
| 有周期伤害任务 | 1,088 | 追到配置证据，仍需确认状态实际装载、参数与结算条件。 |
| 有 `ByMaxHP` | 405 | 266 至少有一处伤害系数可静态求得；HP 持有者仍需确认。 |
| 有 `ByDefenderMaxHP` | 5 | 3 有静态比例输入。 |
| 有 `DamageValue` | 1,080 | 31 至少有一个静态固定槽，周期、直接和复合分量均在统计范围。 |
| 有 `Pursued`、`TrueDamage` | 595、70 | 分别计数。攻击类型与缩放公式可同时出现。 |
| 有循环、特殊伤害 | 912、375 | 广义任务证据包含多条分支及回调，不能解释为可发布攻击次数。 |
| 有 `HitDamageSplit` | 4 | 1 个联接配置位置，原始普通敌目录组有 3 个位置。 |
| 有 `TriggerModifierCustomEvent` | 399 | 通用自定义事件，不代表存在 DoT 引爆。 |

脚本在共享绑定扫描上复算分项；静态输入只要求至少一条候选任务的列出字段都可求值。组间存在交集，静态输入数量不等于可发布结果。 [专项分项统计](statistics/damage-resource-facets.json) · [复算脚本](scripts/damage-resource-facets.py)

## 直接伤害的缩放前提

| 形态 | 配置证据 | 处理 |
| --- | --- | --- |
| 直接攻击 | `DamageByAttackProperty.AttackProperty.DamagePercentage` 与普通攻击默认式 | 保留现有局部候选与逐目标聚合。 |
| 附加、追加、投射物 | `AttackType=Pursued`、另一个 `OverrideAttacker`、`FireWaveProjectile.PerProjectileDamage` | 先确定事件角色和伤害源。逐枚输入、追加事件和完整施放分别结算。 |
| 最大生命值、真实伤害 | `FormulaType=ByMaxHP`、`AttackType=TrueDamage`、`FinalFormulaType=ByBaseDamage` 可并存 | 保留缩放基准、属性持有者和受伤者。覆盖案例先追到明确的施加点。 |
| 固定、复合伤害 | `DamageValue` 可独立出现，也能和 `DamagePercentage`、`ExtraDamagePercentage` 并存 | 查清各分量参与条件和加成顺序后表达。 |
| 自伤、敌方侧伤害 | `Caster`、`ModifierOwnerEntity`、`AllTeammate` | 分离伤害源与目标。「烛花」已有敌方侧 40% ATK 基线，其他别名按上下文认定。 |
| 分摊、转移 | `HitDamageSplit` 独立操作，另有先算倍率再施加伤害的技能 | 分开记录来源总量、承接者比例和人数依赖。 |
| HP 操作 | `LoseHPByRatio`、`LoseHP`、`SetHP` | 使用生命操作类别，保留下限、护盾交互等输入。 [HP 专项](04-hp-shield-energy-toughness.md) |

当前 `extractHit` 只验证 `DamagePercentage` 能否解析及其符号，产出固定标注 `scaling: 'attack'`。它没有检查 `FormulaType`、`AttackType`、`FinalFormulaType` 或 `OverrideAttacker`。44 个页面绑定有无路径标志、明确列出其他缩放、静态百分比的任务，且已发布至少一个直接伤害事实。这个交集可用于筛查，不能断言交集中的已发布事实全部被误标。建议为常规缩放、非普通事件、固定量和生命缩放建立分类测试再扩大表达式或 Modifier 范围。布洛妮娅投射物和史瓦罗 `PerProjectileDamage` 说明伤害输入可以脱离常规直列。 [任务结构交叉证据](../../../../HSR-Battle-Engine-Audit/02-atomic-operations/report.md)

**Verified · 生产缩放误标。** 惊梦剧团的十七分熟 `3003010:3003010:300301005`「厨房事故」，`Monster_W3_Dinosaur_00_Config.json` 绑定 `Skill05`，`Monster_W3_Dinosaur_00_Ability.json#/AbilityList/14/OnStart/11` 对 `AllTeammate` 明确配置 `ByMaxHP`、`DamagePercentage=Skill05[2]=0.05`；相邻的 `/12` 对 `Caster` 采用 `Skill05[1]=0.3`。生成的敌方详情对两个数均标注 `scaling: 'attack'`。投影变体 `3003011:3003011:300301105`，`/AbilityList/25/OnStart/10`、`/11` 的 0.0025000002 / 0.3 同样产生了攻击力标注。该问题可由配置与生成结果交叉证实，现有技能倍率修复应作为单独后续生产任务。 [反例](evidence/counterexamples.md)

## 命中分段

**Observed。** 卡芙卡 `2004010:2004010:200401002`「月光摩挲连绵」，`Skill02` 的配置经 `Monster_W2_Kafka_00_Config.json` 联接 `Monster_W2_Kafka_00_Skill02_Phase02`。生效参数为 `[3, 2]`。在 `Monster_W2_Kafka_00_Ability.json#/AbilityList/5/OnStart` 下，`9`、`13`、`17` 均读取主目标倍率 3，分别配置 `HitSplitRatio=0.2,0.3,0.5`。`18` 给邻位倍率 2，省略分段权重。

| 伤害模型 | 主目标各次倍率 | 主目标合计 | 邻位 |
| --- | --- | --- | --- |
| 当前候选累加 | 300%、300%、300% | 900% | 200% |
| 倍率按 `HitSplitRatio` 分配 | 60%、90%、150% | 300% | 200% |

同一文件 `/AbilityList/3/OnStart/4`、`/7` 的「夜间喧嚣不止」`200401001` 属于另一种输入。两段明确读取 `2.5 × 0.5`，均无 `HitSplitRatio`，候选合计 250%。这个对照排除了“配置总用独立字段提供伤害权重”的普遍规则。2026 年锁定数据中的原始输入支持两种设计并存。受击回能专项的三因子规则仅用于普通能量。实际 HP 损伤如何消费该字段仍为 **Unknown**，保持现有生产候选，优先取得上述同一目标三段伤害的比例实测。 [受击回能基线](../hit-energy-investigation/phase2a-semantics-resolution.md) · [人工验证](manual-verification.md)

## 弹射及重复

尼卡多利 `4014012:4014012:401401207`「那矛尖刺入天帷」和 `401401208`「令昼与夜都焚毁」分别绑定 `Skill04`、`Skill14`。`Monster_W4_Nikadory_00_Config_WithHearse.json` 的 `Skill04[0..2]` 取 `[0.9,5,10]`，后者通过跨 TriggerKey 读取同组参数；该 Monster 无对应覆盖。普通分支从 `Monster_W4_Nikadory_00_Ability.json#/AbilityList/9/OnStart/13/FailedTaskList/0` 和 `/AbilityList/25/OnStart/14/FailedTaskList/0` 写入 `Skill04Damage`。伤害读取同名哈希 `-978129330`。特殊行动分支写入另一哈希，当前普通 Character 缺少该来源。

首段循环 `/AbilityList/9/OnStart/14`、`/AbilityList/25/OnStart/15` 的最大次数为 1。下一条写入 `Skill04Count=Skill04[1 或 2]-1`，随后的循环读同名哈希 `987327062`。实参下循环上限分别为 4、9，两段合计为 5、10 次配置尝试。后段先尝试选择未命中者，失败时使用另一随机选择；同一角色可重复命中，少于循环上限的有效命中仍有可能。推荐先发布限定普通分支的「单次倍率 90% 攻击力」「最多攻击 5 次」或「最多攻击 10 次」；“最多攻击”需定义为完成目标分支审查后的次数，当前证据确立的是尝试上限。既有「单次受击回能 5」来自已批准的三因子规则。**Verified** 的配置输入和 **Inferred** 的展示次数边界均列在 [代表案例](evidence/representative-cases.md)。

同族高难变体有独立 Character 参数。`4014018/401401807` 的特殊分支可解析为 0.6，普通分支为 1.2。静态传播宜先支持可区分的分支候选，允许在单一有序列表中传播写后读。遇到跨 Ability、回调、异实体写入或未收敛的分支保留未知。禁止从一条分支的常量推及同族所有变体。 [表达式专项](01-dynamic-value-and-postfix.md)

## 两类分摊

**Inferred**。尼卡多利 `4014012:4014012:401401210`「千邦荡平，万军成灰」，`Skill06[0]=14`。同一 Ability 文件的 `/AbilityList/13/OnStart/5` 将 `Skill06Count` 清零，`/9` 对 `AllLightTeam` 逐次加一，`/10` 两臂把普通或特殊分子与计数一起送入表达式 `AQABAQUR`，`/12` 对 `AllEnemy` 读取结果。官方描述明确平均分摊。配置和描述支持普通分支分摊前 1,400% ATK、每名接收者 `1,400%/N` 的解释，发布前须证明计数集合和受击集合等价及空集合行为。二人和四人的候选结果为 700% 与 350%，特殊行动使用另外的分子。

「在滔滔血海中沉溺」`401301004` 的分摊分子还依赖吸收召唤物数量。该式的静态项可以作为机制说明中的分量，当前单独展示会掩盖由召唤物改变的实际总量。治安忠犬「护卫」`5012020:5012020:501202002` 是反例。其 `HitDamageSplit` 将伤害承接者设为 `Caster`，配置自留 0、转出 1。这个比例表达转移，和尼卡多利的计数分母属于不同机制。 [两类分摊原始定位](../hit-energy-investigation/case-index.md#伤害分摊任务)

## 周期伤害和立即触发

### 卡芙卡触电

「夜间喧嚣不止」`200401001` 的 `/AbilityList/3/OnStart/9` 把 `Skill01[3]=0.75` 传给 `MCommon_DOT_Electric` 的 `Modifier_Electric_DamagePercentage`，`Skill01[2]=3` 供期限。`GlobalModifier_Common_Specific.json#/ModifierMap/MCommon_DOT_Electric` 声明 `MaxLayer=1`、`LifeStepMoment=ModifierPhase1End`、`UseSnapshotEntity=true`。其 `/_CallbackList/1/CallbackConfig/2` 在 `OnPhase1` 对 `ModifierOwnerEntity` 读取倍率哈希 `672218355` 与层数 `1912601768` 的乘积。此处可证传入 75% 攻击缩放分量，固定伤害槽 `958446518` 的缺省值与快照绑定应在发布完整周期值前闭合。「月光摩挲连绵」的对应施加位于 `/AbilityList/5/OnStart/20/SuccessTaskList/0`，仍引用 `Skill01` 的参数，目标是邻位且受主目标触电的条件限定。

### 「醉于盛会的此刻」

`3003051:3003051:300305101`「为你倾流宝血」通过 `Monster_W3_Figure_01_Config.json` 绑定 `Skill01`。在 `Monster_W3_Figure_01_Ability.json#/AbilityList/1/OnStart/6/TaskList` 下，两个状态实参都取 `Skill01[2]=0.9`，期限取 `Skill01[1]=2`。普通周期位于本文件 `/GlobalModifiers/MMonster_W3_Figure_01_Poison/_CallbackList/0/CallbackConfig/3` 和 `/GlobalModifiers/MMonster_W3_Figure_01_Electric/_CallbackList/0/CallbackConfig/3`。前置任务读取实际层数，分别声明最多 5 层和 1 层。90% 是每层的攻击缩放系数候选，已叠 3 层的风化系数候选为 270%。触电还有 `DamageValue` 槽，部分分量应独立限定。技能描述的「或」约束施加关系，不由两条配置得出一并施加。

`300305105`「为你洗去一切罪」的 `/AbilityList/7/OnStart/4/TaskList/5` 向已有状态传入 `DOT_TriggerRatio=Skill05[0]=1`，`/OnStart/6` 移除 `STAT_DOT`。上述两个本地 Modifier 的 `OnCustomEvent` 会将该比例与当前状态参数相乘。可证独立的立即触发倍率候选 100% 当前周期输入，实时伤害依赖已有状态及其层数。移除与触发是有序的独立节点。技能已写明立即产生一次伤害和解除 DoT，单独展示 100% 价值有限，不恢复旧定性效果块。

### 其他持续伤害的发布边界

`MCommon_DOT_Burn` 的普通周期同时读取攻击、固定伤害和防御力缩放槽，`MCommon_DOT_Poison` 则体现单一倍率乘层数。`MCommon_DOT_Bleed` 和击破裂伤 `MCommon_Element_Bleed` 保持不同语义。后者在回调中读取 `MaxHP` 与击破增益并执行分支，最后输出 `ByPureDamage` 的 `DamageValue`。记录目标最大生命读取和封顶计算的证据，缺少输入上限及应用对象时保留运行时项。有限解析先支持已闭合施加实参的周期/每层分量，带持续时长、层数和目标修饰。跨回合伤害总计留给具体战斗状态。

## 下一步

优先实测伤害 `HitSplitRatio` 语义并统计涉字段候选，随后用显式伤害分类保护已支持的倍数字段。弹射可基于已验证的减法、具名写入和有限局部传播实现，保留常规与条件分支。周期伤害与倍率分摊应分别依赖状态实参链和队伍计数证据，投射物逐枚结算、吸收召唤物和复杂击破计算可独立推进。 [实施路线](integration-roadmap.md)
