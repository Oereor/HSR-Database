# 生命、护盾、能量与韧性

## 调查范围

检查敌方 Ability、Modifier 回调、模板和 BattleEvent 中的资源输入。把固定点数、相对基准的比例、绝对设置、上下限及状态机制分开。配置节点与具体 Monster 技能三元组计数分别见 [任务清单](statistics/task-inventory.json) 和 [覆盖矩阵](statistics/coverage-matrix.json)。不同资源可出现在同一技能，合计覆盖使用绑定并集。

既有 V2 移除了独立生命和韧性候选的早期提案。普通角色受击回能与明确的独立能量加减已经进入生产。三因子受击回能、零值与缺省值边界沿用维护者确认的规则。 [V1 调查](../enemy-skill-details-investigation.md) · [能量实施评估](../hit-energy-investigation/integration-assessment.md)

| 配置证据 | 页面绑定 | 静态输入或当前支持 |
| --- | ---: | --- |
| `HealHP` | 610 | 142 至少有一处治疗所列数值可解；56 有无路径标志、已识别的目标别名与单一最大 HP 系数的候选。 |
| `LoseHPByRatio` | 370 | 264 的列出比例/地板可解，当前生命比例形态仅 1 个页面绑定。 |
| `SetHP`、`LockHP` | 302、214 | 分别有 283、136 至少一处相应静态输入；值 1 常属于内部相位切换。 |
| `InitShield` | 48 | 现有共享静态求值器无法闭合初始化的全部列出参数。 |
| 独立普通 SP 形态 | 517 | 60 个绑定已发布独立能量事实；29 个有设置任务，目标与量表需逐项核对。 |
| 普通受击回能证据 | 4,579 | 3,286 有可发布数值，比例约 71.8%。 |
| 独立 `DamageStance` | 235 | 49 至少有一处静态 `StanceValue`。 |
| `ResetStance`、`SetStanceCount` | 935、659 | 某些操作没有显式输入，避免把操作次数当成韧性点数。 |

`HealHP` 初筛的 56 个页面绑定来自 6 处任务位置。同一任务可对应多个怪物变体，优先校验这几个位置的目标和触发关系，覆盖收益无需等待所有 Modifier 参数实现。页面证据包括间接和条件路径。相同绑定可在多行出现，按列出的配置位置或绑定去重。 [分项统计](statistics/damage-resource-facets.json) · [复算脚本](scripts/damage-resource-facets.py)

## 生命操作

| 配置 | 数值与范围 | 发布边界 |
| --- | --- | --- |
| `HealHP` | `HealByHealerMaxHP`、`HealByTargetMaxHP`、`HealByTargetLostHP`、`HealByBaseValue`。分别检查 `HealPercentage` 和 `ModifyValue`。 | 配置系数可静态，实际恢复受当前生命和治疗修正影响。包含两个分量时关联为同一事实。 |
| `LoseHPByRatio` | 敌方原始 Ability 同时出现 `RatioType=MaxHP`、`CurrentHP`；另有 `Floor`、`ConsumeShield`、`SourceType`。 | 标注最大或当前生命基准及作用对象。下限与护盾交互保留为条件。 |
| `LoseHP` | 点数槽 `DamageValue` 可来自动态计算、其他实体的 HP 或受击差值。 | 固定值与运行时推导分开。 |
| `SetHP` | `ModifyValue` 设置点数，`ModifyRatio` 设置比例。 | 常见于复活、待机和转阶段；只有对玩家有意义的机制值才展示。 |
| `LockHP`、`ModifyLoseHPData` | 有阈值、结算期改写及相应谓词；`LockHP.Threshold=0.01` 存在于银狼系主战锁血回调。 | 先审查结算前后语义与相位。阶段触发阈值和 HP 截断上限分别建模。 |
| `DefineHPSharedGroup`、`ClearHPSharedGroup` | 飞霄系配置并列指定 `MainTarget=Caster` 和 `SubTargets=ParamEntityList`，没有固定转移量。 | 沿用已实现的高难共享 HP，普通数值抽取只标识有独立证据的量。 |
| 上限与治疗修正 | 最大 HP 属性 Modifier 与 `ModifyHealData.Healer_HealRatio` 等回调实现不同效果。 | 保留状态属性修正、治疗公式和实际恢复量三类边界。 |

### 直接治疗

**Verified · ready。** 自动机兵•战犬 `1012010:1012010:101201002`「自愈模块」经 `Monster_W1_Mecha02_00_Config.json` 绑定 `Skill05`，哈希 `-359614841` 读取 `Skill05[0]=0.25`，该 Monster 无该项覆盖。`Monster_W1_Mecha02_00_Ability.json#/AbilityList/11/OnStart/8` 对 `AllTeamMember` 以施法者最大生命值的 25% 为治疗输入。官方描述确认作用范围为敌方全体。建议展示「生命恢复 25% 施法者生命上限（敌方全体）」。

**Verified · ready。** 弗有垂暮的不老仙 `2024016:2024016:202401609`「回生」，`Monster_W2_Xuanlu_00_Config_IF.json` 的 `Skill09[0]=0.015` 进入 `Monster_W2_Xuanlu_00_Ability_IF.json#/AbilityList/15/OnStart/2`，为每个 `CasterSummonedMinions` 提供 1.5% 施法者最大生命治疗。普通变体丰饶玄鹿 `2024010:2024010:202401009` 的 `Monster_W2_Xuanlu_00_Ability.json#/AbilityList/19/OnStart/6` 使用固定 1 且目标为自身，缺少可核对的技能正文。两条同名配置需要保留各自的施法者、对象和可达性。

**Verified · partial。** 反造物主，流溢之恨 `4035010:4035010:403501007`「去反抗，去毁灭」通过 `Monster_W4_IronTombCore_00_Config.json` 的 `Skill07` 联接 `Monster_W4_IronTombCore_00_Ability.json#/AbilityList/13`。`/OnStart/13/SuccessTaskList/2` 对【秘所思】和【逻各斯】使用固定 `HealByTargetMaxHP=1`，文本确认回复全部生命。旁边 `/OnStart/15/TaskList/1` 是带动态点数的 `SetHP`，属于另一段机制。可以展示触发条件下的独立治疗分量。

持续回复需跟随具体 Modifier。拂晓类配置 `Monster_W4_DawnsEye_01_Ability.json#/GlobalModifiers/Modifier_Monster_W4_DawnsEye_01_HOT/_CallbackList/0/CallbackConfig/1` 用 `HealByBaseValue` 和 `ModifyValue`，治疗值读取运行时或调用载荷。复合治疗的类型可用同一事实的“比例乘缩放基准加固定点数”表达，当前示例数值只作类型设计。特殊玩法中 `IsHealRallyHP` 的治疗需要独立资源语义。 [操作对照](../../../../HSR-Battle-Engine-Audit/02-atomic-operations/report.md)

### 扣血反例

`Monster_W1_Soldier03_00_Ability_FateRin.json#/AbilityList/6/OnStart/5` 写有 `TargetType=Caster`、`RatioType=CurrentHP`、固定 0.8、`Floor=1`。这是特殊玩法自损，当前生命 100 和 50 的配置输入分别为 80 与 40；最终 HP 须满足下限规则。万色返空主，归寂 `8015030:8015030:801503010`「令欢愉终归死寂」在 `Monster_W5_AsatPramad_00_Ability.json#/AbilityList/48/OnStart/20/SuccessTaskList/1` 将 `RatioType=MaxHP`、固定 1、`RoundDamage=true` 用于一次条件分支。应保存原始操作和分支，不能推导该技能必定使所有队员倒下。

## 护盾

普通护盾可由 `InitShield` 先建立当前值或按属性缩放。列清 `ShieldValue`、`ShieldPercentage`、`FormulaType`、来源与承受目标；两数同现时保留关系。`ModifyShield` 改写现有盾，`ModifyShieldMax` 可另设上限，`RemoveShield` 常位于销毁回调。`DisplayTarget` 可以指向与护盾实际目标不同的实体。击中次数型防护、护甲层数及免伤状态由相应 Modifier 管理，只有能沿调用链读到的实际护盾量进入该类别。

**Verified · infrastructure-required。** 「盾」`3021042:3021042:302104201`「捍卫的冕旒」的 `Monster_W2_ArgentiTotem_02_Config_IF.json` 读取 `Skill01[0]=0.15`、`[1]=0.25`，无该项覆盖。`Monster_W2_ArgentiTotem_00_Ability_IF.json#/AbilityList/13/OnStart/2` 从 `Caster` 读取 `MaxHP`，下一任务两臂把普通/强化系数与该值相乘后传入 `MDF_ShowValue`。全局 `Monster_W2_ArgentiTotem_02_IF_Shield_Modifier/_CallbackList/0/CallbackConfig/0` 在创建时消费该槽为 `ShieldValue`，销毁时移除护盾。推荐展示带条件的「护盾 15% / 25% 自身生命上限」。`/AbilityList/15/OnStart/8` 下的修改/叠加属于另一 Ability 的条件路径，不能由本例推导上限或持续期。

**Observed · ambiguous。** 角色对照的 `ShieldByCasterDefence` 出现在三月七 `OnStack` 回调，战争回响样式的敌方杰帕德与以太战线另有 `ShieldByCasterMaxHP`、`ShieldByTargetMaxHP` 和显式固定槽。纯伤害抵抗实例尼卡多利 `MMonster_Heaven_StoneShield` 的调用传入 `MDF_DamageResistance`、`MDF_CrackedEffect`、`MDF_CrackedDamage`。仅凭命名和显示外观没有独立盾值证据。 [护盾原语及角色对照](../../../../HSR-Battle-Engine-Audit/02-atomic-operations/report.md)

## 能量

| 操作 | 现状 | 建议 |
| --- | --- | --- |
| 普通受击回能 | `SPHitBase × SPHitRatio × HitSplitRatio` 在已有范围内生产支持 | 沿用原有逐次与整段约束；`SPHitRatio` 缺省继续标缺失，炽燃徘徊者已证明缺省不恒为零。 |
| 点数加减、上限比例加减 | `AddValue`、`FixedAddValue`、`AddMaxSPRatio`、`FixedAddMaxSPRatio`，普通我方目标生效 | 沿合法引用扩展到条件、状态持有者与特殊目标中的普通角色。对省略的来源保留未知。 |
| 点数设置、上限比例设置 | `SetValue`、旧 `ModifySP: Set`、`SetMaxSPRatio` | 独立的 `set` 表达，0 和 1 的终态可分别表示清空和设置满值；目标须确认为普通角色。 |
| 独立转移或相对现有量 | `AddRatio`、`FixedAddRatio` 有玩法样本，基准和普通格式未闭合 | 缺来源与目标守恒证据时不推导普通能量转移。 |
| 战技点、特殊 SP、玩法资源 | `ModifyTeamBoostPoint`、`ModifySpecialSP` 或把 `ModifySPNew` 指向 BattleEvent | 按持有者和量表独立表示，保留名称与平台显示单位。 |

普通敌方 Ability 原始目录有 8 个 `SetValue`、6 个 `SetMaxSPRatio` 和 8 个旧 `ModifySP: Set` 操作。这三组源节点与绑定分母独立。反造物主 `4035010:4035010:403501001`「掷下血与伤」的 `Monster_W4_IronTombCore_00_Ability.json#/AbilityList/1/OnStart/8/SuccessTaskList/1` 将 `BattleEvent_60030` 设置为 4，不能发布成“我方角色获得 4 点能量”。该系列 `Monster_W4_IronTombCore_00_Ability_Main.json#/GlobalModifiers/MMonster_W4_IronTombCore_00_Main_P3/OnDynamicValueChange/2/Ranges/0/OnEnterRange/2` 指向 `BattleEvent_60031` 并设置上限比例 1。贪饕构型的 `Monster_W5_Gluttony_01_Ability.json#/AbilityList/20/OnStart/54` 设置 `Caster` 比例 0，同样只有本体量表的证据。

有意义的满能量候选在 `Monster_W4_Nikadory_00_Ability_LocalLegend.json#/GlobalModifiers/Monster_W4_Nikadory_00_LocalLegend_Passive/_CallbackList/1/CallbackConfig/0/SuccessTaskList/0/SuccessTaskList/3/FailedTaskList/2`，指向 `AllLightTeamOnlyAddSPOnceForServant`，设置 100% 上限。原始定义为 **Observed**，普通页面具体技能装载未经证实，发布归属为 **ambiguous**。生产代码现在明确记录 `set-points`、`set-max-energy-ratio` 拦截理由，先保留门槛。

“Fixed” 与能量恢复效率的因果关系仍需同条件对照。停云固定点数、藿藿固定比例以及圆幕先生的敌方样本支持输入单位；这些对照和历史实测不足以确定普通加减、固定加减、设置各自对恢复效率、阻断及截断的处理顺序。优先发布配置输入，不把未证的效率绕过行为加到标签中。 [能量操作及定位](../hit-energy-investigation/independent-energy-effects.md)

## 韧性

`DamageStance` 独立指明 `DefenderTargetType`、`StanceValue`、`ForceStanceDamage` 等选项。`AttackProperty.StanceValue` 则是攻击携带分量，需要先确认目标有韧性。`ReduceStanceRatio`、`ResetStance`、`SetStanceCount`、`LockStance`、`SetMonsterStanceVulnerable` 分别提供比例数值、重置、分段计数和保护/允许结算的线索。原始 `Monster_W4_Herta_00_Ability.json#/GlobalTemplates/1/TaskList/11/SuccessTaskList/0` 对 `LastSummonMonsters` 使用 `ReduceStanceRatio.ReduceValue=0.99`，当前或最大韧性为比例基准尚无明确证据。部分 `SetStanceCount` 不含显式值，记录触发而不推断韧性点数。

网站属性面板已用 3 原始单位换 1 展示单位，角色标准攻击的技能韧性数据也有除以 3 的生产换算。独立 `DamageStance.StanceValue` 尚缺运行时对照。自削韧设置 99,999（反造物主技能 `403501007` 的 `/AbilityList/13/OnStart/1/SuccessTaskList/5`）更像强制耗尽的技术量，作为整数输入可读，适合保留现象描述。普通敌方攻击我方无需为内部伤害字段创建削韧条。 [展示单位定义](../../../src/lib/domain/decimal.ts) · [角色技能转换](../../../scripts/data/skill-combat.ts)

### 裁定者的两条路径

- **Verified 配置链 · unit ambiguous。** `4064012:4064012:406401210`「劣化残躯」的 `SkillP04` 读 `[45,0.005]`，该 Monster 没有覆盖，`Monster_W4_Serpent_01_Config_IF.json` 中 `1468367498` 与 `807155847` 指向这两个位置。`Monster_W4_Serpent_01_Ability_IF.json#/AbilityList/0/OnStart/8` 装载 Controller，Controller 的 `OnCreate` 或召唤物创建回调传给监听器 `MDF_StanceDamage` 和 `MDF_DamagePercentage`。监听器在 `/GlobalModifiers/MMonster_W4_Serpent_01_IF_DebuffListener/_CallbackList/1/CallbackConfig/0/SuccessTaskList/0` 消费 45，目标 `ModifierOwnerEntity`，同列 `/1` 消费 0.005，配置为 `TrueDamage / ByMaxHP / ByBaseDamage`。官方文本确认负面状态触发和敌方侧受影响者。韧性展示候选为按面板比例换算的 15 点，须和在同一战斗中已知削韧量比较。
- **Inferred · runtime-dependent。** `4064012:4064012:406401211`「化整为零」的 `SkillP03[5]=48`、`[6]=1440` 在 `/AbilityList/5/OnStart/18` 与局部动态值 `1201824319` 一同读取。`/OnStart/6` 从离队控制状态复制 `MDF_BonusPoint` 至 `AFD_ActualBonusPoint`，哈希及运算证据支持“1440 × 剩余计数 ÷ 48”的候选。保存这一条件输入与归属，实际数量随召唤物行动改变。`MMonster_W4_Serpent_01_IF_Summon_SpecialLimbo` 另有召唤物对自身的强制削韧回调，不能并入 Boss 的合体量。

## 实施边界

先用现有静态读值实现明确目标与基准的直接治疗、简单 HP 操作，必要时按现有目标语义加窄范围角色。`InitShield` 和周期治疗依赖有作用域的 Modifier 参数与属性持有者。能量设置应等静态确认普通角色的有效绑定实例，可与扩展独立能量目标的工作合并。韧性只先展示实测闭合的单位与目标，锁韧、分段韧性、恢复条件和共享 HP 的现有模型分别保留。 [直接与回调方案](integration-roadmap.md)
