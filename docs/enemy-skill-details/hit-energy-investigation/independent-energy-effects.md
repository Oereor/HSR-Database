# 独立普通能量效果专项审计

扫描了 3,258 份相关配置。Monster Ability 原始目录有 130 个 `ModifySPNew`、8 个 `ModifySP`。含角色、装备、公共及活动的总清点有 1,386 个 `ModifySPNew` 和 67 个 `ModifySP`。沿实际敌方绑定追到 100 个不同源节点，形成 1,087 条任务操作记录，覆盖 560 个绑定。58 个绑定可按明确玩家目标发布；565 条操作记录尚未解析，464 条虽有候选数值但触发、玩法或归属需要更多证据。Monster 目录的 `ModifySP` 样本包含以太战线的 Modifier 定义，本轮未追到实际敌方技能路径上的 `ModifySP` 记录。 [分组清单](field-statistics.json) · [全量绑定](energy-effect-bindings.tsv)

## 字段、输入与归属

| 任务或字段 | 输入与操作 | 证据边界 |
| --- | --- | --- |
| `ModifySP.ModifyFunction` / `ModifyValue` | 明示 `Add` 或 `Set` 时按点数增量或设置，由上下文确认资源归属。 | 缺少 `ModifyFunction` 或遇到其他值时保留未知。部分样本同时带 `IgnoreBlock`，引擎规则未知。 |
| `ModifySPNew.AddValue` / `FixedAddValue` | 以点数为增量，正值恢复、负值扣除。有固定值与动态读两种输入。 | 停云、遗器及「蕉吓学期」的对照支持点数粒度。是否受能量恢复效率影响需要对同一增量比较不同效率。 |
| `AddMaxSPRatio` / `FixedAddMaxSPRatio` | 按目标能量上限比例增加或扣除。圆幕先生两条分支分别提供 0.5 和 -0.2 的证据。 | 效率、舍入、封锁和截断时机未闭合。报告保留原始操作名。 |
| `AddRatio` / `FixedAddRatio` | 原始总清点另有 160 个与 2 个。按字面保留比例增量，比例基准未知。Monster 原始目录和本轮绑定均未发现对应操作。样本包括三月七习剑活动的固定 `AddRatio` 和 Rogue S7 的动态 `FixedAddRatio`。 | 首版省略。 |
| `SetValue` / `SetMaxSPRatio` | 直接设置为点数或上限比例。明确的设置零属于清空，设置上限的 100% 属于填满。 | 向普通玩家展示取决于目标、触发和量表归属。按负增量扣至零与设置零分开。 |

固定包装通过无损数值读取，动态包装保留 `PostfixExpr`、参数来源和参与值。现有生产 resolver 支持固定值、单参数读和已验证的参数乘常量。调查层另支持 `AQAOEQ==`（`01 00 0e 11`），仅在固定池为空、哈希池恰好包含一个安全整数、读取为可解析的 `SkillParam` 且局部作用域无冲突时求负值。其他表达式、运行时属性读和作用域冲突保留原始构型及失败原因。 [表达式与参数 TSV](energy-effect-bindings.tsv)

角色对照中，停云把固定点数写给 `AbilityTargetEntity`，藿藿把上限比例写给队友集合。两个任务使用相同的 `Tag`，分别使用 `FixedAddValue`、`FixedAddMaxSPRatio`，足以对照输入单位。能量恢复效率仍缺少同条件的差异证据。 `Config/ConfigAbility/Avatar/Avatar_Tingyun_00_Ability.json#/AbilityList/6/OnStart/7/FailedTaskList/0` · `Config/ConfigAbility/Avatar/Avatar_Huohuo_00_Ability.json#/AbilityList/6/OnStart/1`

习剑活动的 `AddRatio=1` 指向 `Caster`，Rogue S7 的 `FixedAddRatio` 指向 `ModifierOwnerEntity` 并读取动态值。两种构型都缺少足以约束比例基准的普通敌技对照。本次未发现可直接确认的普通角色能量守恒转移任务。 `Config/ConfigAbility/Activity/Avatar/Avatar_SwordTraining_Mar_7th_10_Ability.json#/AbilityList/3/OnStart/1/SuccessTaskList/1` · `Config/ConfigAbility/Level/Rogue_S7/Level_RogueBuff_Ability_AvatarUp_S7.json#/AbilityList/83/Modifiers/StageAbility_668007_Modifier/_CallbackList/0/CallbackConfig/0/SuccessTaskList/0`

直属路径允许明确主目标、邻位及普通群体。随机、回调实体、Modifier 所有者、召唤物与 BattleEvent 即使有数值，也保留候选归属。圆幕先生使用的 `AllLightTeamOnlyAddSPOnceForServant` 可与技能描述和维护者证据共同支持「我方普通角色」的群体效果；忆灵的过滤、去重与实际入账主体仍未知。特殊能量、战技点、韧性、恢复效率以及明确的敌方内部量表在原始字段清点中分别记录。 [来源与类型](field-statistics.json)

## 圆幕先生路径

普通圆幕先生的 Character Config 将 `Skill01`、`Skill02` 分别导向对应的 `Phase01`，两条路径沿显式 Ability 调用进入 `Phase02`。基础数值从技能行或当前 Monster 的参数覆盖中读取。绑定 TSV 中各实例的值独立查找。

| 技能与 ID | 定位与结论 |
| --- | --- |
| 「惊喜综艺」 · 3002010:3002010:300201001 | 参数行 `ExcelOutput/MonsterSkillConfig.json#/1035`，Character 动态哈希 `-1593212191` 读 `Skill01[0]=0.5`。`ModifySPNew.AddMaxSPRatio` 指向 `AbilityTargetEntity`，维护者实测为单体恢复其上限 **50%**。仅在惊喜频道使用。 `Config/ConfigAbility/Monster/Monster_W3_TV_00_Ability.json#/AbilityList/2/OnStart/5` |
| 「惊吓播报」 · 3002010:3002010:300201002 | 参数行 `ExcelOutput/MonsterSkillConfig.json#/1036`，Character 动态哈希 `1182405826` 读 `Skill02[1]=0.2`。`ModifySPNew.FixedAddMaxSPRatio` 使用 `AQAOEQ==` 后为 **-0.2**，即每名普通我方目标扣除其上限的 **20%**。方向有维护者实测支持，具体百分比来自配置推导。惊吓频道可用；此前的群伤任务与扣能分开。 `Config/ConfigAbility/Monster/Monster_W3_TV_00_Ability.json#/AbilityList/4/OnStart/13` |
| 「蕉吓学期」 · 3002012:3002012:300201202 | 相同哈希、编码和扣能文本，参数行 `ExcelOutput/MonsterSkillConfig.json#/1045` 给出 5，使用 `FixedAddValue` 得 **-5 点**。另一技能 300201102 同路径参数为 15，得到 **-15 点**。该对照也约束同编码的取负含义与两字段单位。 `Config/ConfigAbility/Monster/Monster_W3_TV_02_Ability.json#/AbilityList/4/OnStart/13` |

「惊吓播报」命中比例为 1、基础值缺失。Phase 2A 在闭合普通路径按零评估受击回能，独立扣除仍为上限 20%。目标上限、截断、恢复效率和操作顺序均会影响实际变化，因此 UI 分开描述基础效果。

## 其他可呈现效果与首版边界

「因材施蕉」300201201 恢复我方主目标上限 **20%**；「狼的诅咒」300201402 扣除普通我方上限 **20%**，同名的 300201502 则扣除 **15 点**。按技能和具体 Monster 保留单位。星期日的 `FixedAddValue=-999` 仅确认负点数增量，`ParamEntity` 的实际归属及清空表现仍需约束。贪饕构型的 `SetMaxSPRatio=0` 指向 `Caster`，同一条扩展路径也可能通过 BattleEvent 补满；配置支持将能量设置为零，现有证据不足以在普通敌技中显示清空我方能量。 [代表案例及清空定位](representative-cases.md#回调与特殊资源源定位)

Phase 2B 可先支持独立恢复和扣除的点数或上限比例。明确的设置可以使用相同模型表达，归属未闭合的设置、清空和回满继续省略。 [集成评估](integration-assessment.md)
