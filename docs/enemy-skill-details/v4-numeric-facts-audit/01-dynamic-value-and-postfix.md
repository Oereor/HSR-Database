# 动态值与后缀表达式

## 结论

构建期可采用有限的后缀栈求值器，先支持有证据的常量读取、具名技能参数、加减乘和取负。将 opcode 与具体绑定拆开，可扩到多哈希表达式，同时保留对运行时读值、未知指令与任务归属的拒绝。除法只有当两个输入的绑定和单位已明确、结果能精确表示为 DecimalString 时才有候选值。独立调查原型已复算真实除法配置，游戏端舍入仍为 Unknown。

## 生产基线与统计口径

生产 `resolveSkillValue` 接受 `IsDynamic: false` 的固定值，以及 `AQAR`（单参数）、`AQAAAAQR`（参数乘固定值）和 `AQAOEQ==`（取负）。动态读取只查 Character `DynamicValues.Floats` 的 `ReadInfo.Type = SkillParam`。参数表按具体 Monster 的有效 SkillList 建立，先将 `OverrideSkillParams` 覆盖到同一 Skill ID 的 `ParamList`，再按 TriggerKey 和零基 Index 查找。不同技能占用同一 TriggerKey 且有效数组不等时，生产清空该 TriggerKey 的可读数组。跨 TriggerKey 的合法引用已经受支持。 [生产 resolver](../../../scripts/data/enemy-skill-params.ts) · [绑定入口](../../../scripts/data/enemy-skill-details.ts) · [V2 乘法调查](../v2-phase3-aqaaaaqr-expression.md)

原始模式统计按文件和 JSON Pointer 计一次，包含敌方 Ability、Character、关联资源、公共定义和用于对照的配置。模式键包含 Base64、解码字节、哈希池项数和固定池项数。原始样本有 102,772 个固定值、72,942 个后缀表达式及 687 种 Base64 字面形状。其中 56,090 个表达式符合三种现有 opcode 的池大小条件，占 76.90%。这是原始编码形状占比，完整解析仍取决于技能归属和参数绑定。

| Base64 | 原始位置 | 有效图表达式调用 | 解码后的字节顺序 |
| --- | ---: | ---: | --- |
| `AAABAAQR` | 135 | 136 | `00 00 01 00 04 11` |
| `AQAAAAUR` | 367 | 831 | `01 00 00 00 05 11` |
| `AQABAQQR` | 3,450 | 9,471 | `01 00 01 01 04 11` |
| `AQABAQECBAIBAwUR` | 16 | 40 | `01 00 01 01 01 02 04 02 01 03 05 11` |

有效图按具体绑定、引用链、任务位置、上下文标记与操作数字段去重，包括能定位定义但需要运行时触发的结构。覆盖率分母不涵盖跳过的视觉节点、目标内部、谓词和未随有效图跟踪的动态实参。挂在同一任务上的多个字段分别计数。类别汇总可重叠，字段精确影响见下表。每个表达式的失败码记录第一个阻断原因，不能将缺少宣告、`ReadInfo=None` 或未知指令直接判成运行时依赖。 [表达式清单](statistics/expression-inventory.json) · [未解析原因](statistics/unresolved-reasons.json) · [方法](methodology.md)

## 指令语义与样本

| 字节 | 指令候选 | 证据与限制 |
| --- | --- | --- |
| `00 i` | 读取 `FixedValues[i]` | V2 的固定乘数、逆序乘法与 `AAAR` 单独取常量互证。已观察的指令参数占一个字节，未推断其它编码变体 |
| `01 i` | 读取 `DynamicHashes[i]` | 现有直接查参和多个具名输入作为对照。池索引不等于技能参数 Index |
| `02` | 左值加右值 | 本地引擎审计中布洛妮娅、停云的额外参数分支提供独立对照，Claymore 的召唤数放大也相容。已有实现可用作候选算术，运行时精度未知 |
| `03` | 左值减右值 | 银鬃近卫的防御下降和尼卡多利先执行一轮后对次数减一分别约束符号与方向 |
| `04` | 左值乘右值 | V2 多段权重和卡芙卡配置已纳入生产基线。艾丝妲灼烧行迹、逆序常量样本和敌方双参数样本支持同一指令 |
| `05` | 左值除以右值 | 银骑士分段的 `10 / 16` 和 Claymore 先算吸收后分摊的结构与技能描述相合。除零缺省、舍入和任何整数截断都为 Unknown |
| `0e` | 取负 | 现行行动变化 resolver 已采用 `01 00 0e 11`。采用单操作数栈模型 |
| `11` | 表达式终止 | 上述现代数值样本以此结尾。原型要求它是最后一条指令且栈深度为一。旧光锥序列化 `AQAK` 具备不同尾字节，保持未解 |

当前表给出经过样本约束的静态候选语义。没有充分证据赋予其它字节最小值、最大值、比较、截断或类型转换规则。配置大量使用 `ByCompareDynamicValue` 等 Predicate 节点，这些结构为已观察的比较界面，但不能据此反推 VM 指令。一个裸字节也可能是读取指令的索引，频数不能当作指令执行次数。 [本地引擎语义审计](../../../../HSR-Battle-Engine-Audit/05-context-expression/report.md) · [上下文与表达式清单](../../../../HSR-Battle-Engine-Audit/05-context-expression/postfix-shapes.tsv)

### 独立复算

以下位置均可在锁定的 TurnBasedGameData 中复查。兼顾结构化证据等级及发布条件，公式求值保留任务粒度。

| 绑定与技能 | 精确定位与有效输入 | 结果与界限 |
| --- | --- | --- |
| `8012146:8012146:801214602` 灾虐的右手 · 荒难的割扯，`Skill02` | `Monster_AML_Boss_00_Part1_Ability_IF.json#/AbilityList/3/OnStart/8/TaskList/1/AttackProperty/DamagePercentage`。Character `Monster_AML_Boss_00_Part1_Config_IF.json` 将 `-1152209713` 绑定到另一技能 `SkillP01[0]`。技能表 `/3332` 的 `801214604` 生效值为 1.2 | `AAABAAQR` 产生 `0.5 × 1.2 = 0.6`。Observed 输入，Inferred 局部伤害候选。特定状态触发的附魔效果不能当作无条件直伤 |
| `3024013:3024013:302401314` 芒寒色正的银骑士 · 枪之横扫，`Skill14` | `Monster_W2_Argenti_00_Ability_IF.json#/AbilityList/9/OnStart/7/TaskList/1/TaskList/0/TaskList/5/AttackProperty/DamagePercentage`。Character `Monster_W2_Argenti_00_Config_IF.json` 把 `-1062921175` 绑定为技能表 `/1540` 的 `Skill14[0]=10` | `AQAAAAUR` 给出 `10 / 16 = 0.625`。外层含四轮，内层由存活数和单体重定向约束。Inferred 单次候选，整体结算依赖循环与目标 |
| `5022020:5022020:502202002` 乐变化天人•终 · 欢乐笑语，`Skill02` | `Monster_XP_Elite02_03_Ability.json#/AbilityList/4/TaskListTemplate/4/TaskList/0/TaskList/0/AttackProperty/DamagePercentage`。Character `Monster_XP_Elite02_03_Config_Small.json` 联到技能表 `/2930` 的 `Skill02[0]=1` 与 `Skill02[2]=0.35` | `AQABAQQR` 给出 `1 × 0.35 = 0.35`。Inferred 条件路径的单次伤害候选，目标为重定向后的 `ParamEntity` |
| `1002040:1002040:100204001` 银鬃近卫 · 奔袭，`Skill01` | `Monster_W1_Soldier01_00_Ability.json#/AbilityList/1/OnStart/4/DynamicValues/MDF_PropertyValue`，`Monster_W1_Soldier01_00_Config.json` 及技能表 `/19` 将值联到 `Skill01[1]=0.5`。同文件 `/GlobalModifiers/Monster_W1_Soldier01_00_DefenceRatioDown/_CallbackList/0/CallbackConfig/0/PropertyValue` 读取 `2128130574` | `AAABAAMR` 给出 `0 − 0.5 = −0.5`，官方描述与负向 `DefenceAddedRatio` 一致。支撑减法方向。状态参数绑定与属性计算边界见 Modifier 报告 |
| `4013010:4013010:401301004` 天谴先锋 · 在滔滔血海中沉溺，`Skill04` | `Monster_W4_Claymore_00_Ability.json#/AbilityList/8/OnStart/7/AttackProperty/DamagePercentage`。Character `Monster_W4_Claymore_00_Config.json` 与技能表 `/1832` 提供 `12,4`。同 Ability 的 `/OnStart/4/TaskList/5`、`/OnStart/5` 分别写入 `SummonCount`、`TargetCount`，哈希配对为 `385809232,-955752910` | 字节给出 `(12 + 4 × SummonCount) / TargetCount`。描述明确吸收越多伤害越高以及目标均分。Inferred 公式候选，伤害数值依赖实际人数 |

各行由 [真实配置 fixture](scripts/expression-check.ts) 独立打开原始文件、复算有效输入并验证拒绝路径。第三行同时有条件和重定向标记，说明扩大 opcode 能力并不自动解除语义门槛。 [伤害专项](03-damage-hit-patterns-dot.md) · [Modifier 专项](02-modifier-attributes-lifecycle.md)

### 参数来源与传播范围

| 来源 | 可证能力与处理 |
| --- | --- |
| 固定值、同 Monster 的 SkillParam | 使用无损 DecimalString。输入的 TriggerKey 可能属于同 Monster 的另一技能，索引按有效参数覆盖后的数组解析。缺失、重复/冲突和非法小数保持未解析 |
| Character 具名声明、Ability 读值 | `DynamicValues.Floats` 提供具名数值入口。循环上限、整数随机值等整数域由使用方约束。布尔型 `ByCheckCustomValueBool` 谓词的键与真假判定独立于后缀数值。原型仅接收统一的 DecimalString，拒绝布尔值、带指数和格式不明的包装 |
| `CustomValues`、Modifier 调用参数与默认值 | 具体 Monster 的原始 CustomValues 可以存在，仍需具名的接收槽和有证据的默认优先级。状态参数必须按施加实例、所有者和来源作用域绑定。数字哈希候选只用于核对已知作用域，字符串同名不能证明能见度 |
| `SetDynamicValue` 的常量或可解参数 | 单一线性调用中的相邻读写适合做定位敏感度实验。写节点没有目标，写入键与读值哈希相合，并且右值独立静态。缺省 `ContextScope` 仍需引擎证据，在统计中标记 Inferred |
| HP、实体数、当前属性、层数、随机值、事件或回调载荷 | 运行时依赖。一次值可能来自 `SetDynamicValueByProperty`、`SetDynamicValueByModifierValue`、`SetDynamicValueByCharacterCount` 或 `SetDynamicValueByRandom`。跨目标、阶段、循环迭代或并行任务传播前应证明支配关系与作用域；任一分支仍不明时保留独立已知分支输入 |

尼卡多利 `4014012:4014012:401401207/208` 是局部传播的正反对照。WithHearse Character 的 `Skill04[0,1,2]` 为 `0.9,5,10`，强化技能 `Skill14` 复用前一 TriggerKey 参数。普通和强化 SkillPhase02 分别位于 `Monster_W4_Nikadory_00_Ability.json#/AbilityList/9` 和 `/25`，在 `OnStart/15` 和 `/16` 写入 `Skill04Count`，立即用哈希 `987327062` 读取为后续循环上限。减去初始轮后的候选上限分别为 4 和 9。模板下 3 个具体 Monster 共 6 个技能绑定均由配置复算通过。

两个形态的前置分支向 `Skill04Damage`（`-978129330`）写入不同来源。普通分支由 `Skill04[0]` 得到 0.9。特殊分支由 `MMonster_W4_Nikadory_00_FT_SpecialAction` 谓词选择，在 WithHearse Character 中找不到其值哈希 `-224013915`。FT 配置的同哈希有 `Skill04[3]=0.6`，对 WithHearse 无法借用。即使后续循环上限可解，随机目标缺失、条件跳过和重定向仍可改变实际命中次数。 [受击回能案例](../hit-energy-investigation/case-index.md#弹射或重复随机选目标) · [本地哈希对照与反例](../../../../HSR-Battle-Engine-Audit/05-context-expression/hash-probe.md)

## 解析增量

| 独占分类 | 有效图操作数调用 | 页面绑定中操作数调用 |
| --- | ---: | ---: |
| 现有 resolver 返回值 | 467,428 | 444,438 |
| 新增零或单哈希静态求值 | 2,554 | 2,226 |
| 使用至少两个哈希的额外求值 | 822 | 822 |
| 仍未求值 | 137,326 | 126,664 |

两个求值扩展合计涉及 700 个具体绑定，其中 657 个页面可达。这里的调用可包括原来已有其他数值的技能，也可来自技术字段和候选回调，所以需要后续类别 gate 和展示价值筛选。以单个字段统计，直接伤害 `DamagePercentage` 的候选增量为单哈希 184、多哈希 800，行动 `AddNormalizedValue` 为 244、普通能量 `ModifySPNew.FixedAddValue` 为 70、施加期限 `AddModifier.LifeTime` 为 24。Chance 本身暂无新增求值，基础概率类别下的增量来自同任务的其他字段。周期伤害和韧性操作在这一求值口径中没有新增，优先处理作用域、效果路径与领域语义。

有效图的 137,326 个未解中，96,913 个先遇到 `ReadInfo=None`，36,751 个先遇到未绑定哈希或局部变量，58 个先遇到缺少技能参数。变量可能属于未解析的状态绑定、固定值传播或确实依赖战斗状态。现有索引不能给纯运行时依赖的准确全量数。另有 3,027 个未知指令、284 个非有限十进制除法和 293 个非法常量。

相邻写入仅在同一直接 `OnStart` 列表内、写节点紧邻读节点时进行。在共享有效索引标注的 806 个未解析单哈希读中，发现 62 次可代入，覆盖 62 个不同的页面绑定。增量包括 46 个循环上限、10 个内部能量条当前计数和 6 个召唤任务延后比例。62 个写入全部省略 `ContextScope`，只纳入 Inferred 敏感度数据。这个子集越过表达式读取，但没有证明最终执行次数、玩家常规能量或作用实体，不能与静态扩展绑定直接相加。 [传播统计及证据位置](statistics/expression-propagation.json)

## 原型与实施边界

调查原型验证 Base64、读取索引、两个池的消费、所有指令前的栈深度、终止栈和操作数顺序。求值使用仓库十进制加法和乘法。减法由加上相反数推得，除法用 BigInt 余数逐位计算，最多 128 位小数。除零、不终止小数、超界结果、未知指令、非法哈希和未绑定输入返回可统计的原因。即使数学上可表示的结果超过原型防护上限，也先作为未解析保留。

1. 生产首批兼容旧输出，并新增读取常量、逆序乘法和经过真实绑定核对的加减乘、多哈希、取负。保留精确十进制和现有伤害候选合并规则，按字段和绑定核对新增覆盖率。
2. 除法按有分母证据的入口逐步加入。有限十进制可以保留精确值。不能精确表示的结果继续拒绝，直到明确舍入契约或有发布场景确实需要该能力。
3. 优先补充 Modifier 入参和已定位的局部静态读写。只在同调用上下文、目标归属明确且存在无条件支配的定义时进行传播。延迟、回调、合流、循环和跨 Ability 依赖单独验收。
4. 第一个有价值的真实回归包括银鬃近卫的负属性修正、欢乐笑语的两个 SkillParam、尼卡多利的普通及强化循环上限、以及天谴先锋运行时分摊的拒绝。非法输入用合成 fixture 覆盖。

复核命令在网站仓库根目录执行。第二条命令读取由共享扫描生成的 `data/audit/enemy-v4/effective-tasks.tsv`，并输出相邻读写统计。

```powershell
node --import tsx docs/enemy-skill-details/v4-numeric-facts-audit/scripts/expression-check.ts
node --import tsx docs/enemy-skill-details/v4-numeric-facts-audit/scripts/expression-propagation.ts
```
