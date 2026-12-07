# Modifier 属性、绑定与生命周期

原始定义、具体施加任务、运行时状态实例和本地化状态记录各有自己的身份。原始清点覆盖敌方 Ability 目录、可能被敌方引用的公共定义、其他玩法与语义对照。专项统计在共享有效任务图上按 `(MonsterTemplateID, MonsterID, SkillID, file, pointer)` 对施加点去重，回调属性次数按施加点和属性任务指针计。带状态参数、条件、回调或特殊玩法标记的路径可进入适用分母，发布可行性独立评估。[原始清单](statistics/modifier-inventory.json) · [专项统计](statistics/modifier-effective.json) · [案例索引](statistics/modifier-witnesses.json) · [复算脚本](scripts/modifier-effective.ts)

## 绑定与参数传递

生产 Chance 路径从技能声明的 Ability 取得 `AddModifier.Chance`，按 Modifier 名、目标与已解析数值消歧。V2 已允许没有 Status ID 的独立 Chance。现行回能路径能访问部分状态回调，数据构建器收集合格敌方 Ability 资源的 `GlobalModifiers`。作用域调查扩展到局部状态和独立公共表。[生产构建入口](../../../scripts/data/enemy-skill-details.ts) · [Chance 提取](../../../scripts/data/enemy-skill-semantics.ts) · [V2 schema 清理](../v2-phase1-schema-cleanup.md)

| 配置来源 | 静态解析规则 | 运行时边界 |
| --- | --- | --- |
| `AbilityList[i].Modifiers[name]` | 同一词法 Ability 中保留匹配项。指针包含父 Ability | 实例身份还可能包含 caster、来源 Ability 或目标 |
| `GlobalModifiers[name]` | 解析同一资源的定义。跨文件引用要求已知装载关系 | 跨文件唯一名称只提供索引候选。多个同名定义进入待消歧集合 |
| `ConfigGlobalModifier/**.ModifierMap[name]` | 保留目录、玩法与路径，先匹配明确装载的公共定义集 | 未知注册条件的公共定义保留候选 |
| `AddModifier`、`AdditionConfig.SubModifierList` | 分别建立显式任务边和声明式子状态边，保留条件、目标及实参 | 子状态可为光环，重选目标和移除传播需要单独证据 |
| `SetModifierDynamicValue`、`SetModifierValue`、`InfectModifier` | 为已有实例建写入或传播边。保留 `Remodifier` 选出的 `ParamModifier` | `Override`、`InheritCaster`、`AsSubModifier` 需要单独确定实例继承和参数覆盖 |

施加目标指定初始持有者的候选集合。`ModifierOwnerEntity` 表示状态回调的持有者。`Caster` 与 `ParamEntity` 属于各自的调用上下文。公共 `StanceBreakState` 的 `OnCreate` 同时把持有者用于行动偏移、施加者用于触发击破。引用图需把角色情况、命中目标和 `OnStack`、`OnPhase1`、`OnDestroy` 等事件沿边保留。[引擎审计 M07–M08、M20–M23、M26、M51–M52](../../../../HSR-Battle-Engine-Audit/03-modifier/report.md)

`DynamicValues` 在调用处是具名实参，其表达式哈希按调用环境读取。Modifier 的 `DynamicValues.Floats` 是接收环境中的声明。引擎审计的双累加器候选在 2,394 / 2,507 个简单位置和 684 / 684 条星魂对照中匹配。静态绑定还须核对接收方声明了该哈希、`ReadInfo.Type=None`、无实参哈希冲突、无干预写入。作为角色对照，艾丝妲终结技将输入 36 传为 `MDF_PropertyValue`，接收方 `SpeedDelta` 读取候选哈希 `2128130574`。一般缺参回退、默认值与继承规则仍未知。 [哈希探针](../../../../HSR-Battle-Engine-Audit/05-context-expression/hash-probe.md) · [表达式专项](01-dynamic-value-and-postfix.md)

## 全量统计

原始敌方 Ability 目录有 2,908 个资源内全局定义、1,086 个局部定义。独立公共表有 481 个 `ModifierMap` 定义。原始清单同时保留玩法域，避免把公共定义数量直接视为敌方技能覆盖。`MonsterStatusConfig` 的 754 行在生产认可的三种状态类型中有 754 个唯一名称。本版无同名 Status ID 冲突，配置作用域内的同名 Modifier 冲突依然存在。

| 实际施加或定义候选 | 位置 | 具体绑定 | 页面绑定 |
| --- | ---: | ---: | ---: |
| `AddModifier` | 67,072 | 9,642 | 8,588 |
| 有对应 Status ID 的施加 | 16,768 | 5,165 | 4,870 |
| 无对应 Status ID 的施加 | 50,304 | 8,029 | 7,057 |
| `SetModifierValue` | 898 | 393 | 380 |
| 其中显式 `ValueType=LifeTime` | 34 | 17 | 17 |
| `SetModifierDynamicValue` | 827 | 331 | 324 |
| `InfectModifier` | 2 | 2 | 2 |
| 匹配定义且存在属性操作 | 8,652 | 3,196 | 2,960 |
| 可静态求值的属性操作 | 2,652 | 1,586 | 1,432 |
| 直接 `OnStack`／`OnCreate` 写持有者属性且可静态求值 | 1,845 | 1,429 | 1,304 |
| 上述直接写入缺少 Status ID | 987 | 866 | 744 |
| 匹配定义并存在施加或默认期限字段 | 7,987 | 4,012 | 3,707 |
| 施加期限可求得正整数 | 4,453 | 2,538 | 2,437 |
| 施加期限与默认期限均为正整数且数值不同 | 341 | 221 | 219 |

同一绑定可多次施加状态，各行可重叠。另有 864 个 `SetModifierValue` 位置未显式给出 `ValueType`，缺省类型保持 Unknown。直接写入过滤剔除显式标记为独立上下文的动态参数。静态值数量属于所选配置口径中的候选值，条件路径、玩法注册、写入前后的状态更新与重复应用仍要验证。作用域未命中涉及 3,077 个绑定。无法联接局部实参、缺失可求实参或无法读取动态哈希分别另有原因码。未来若接入已装载的资源词法索引，需复核新增量和误绑定率。 [专项目标、作用域、失败原因及单项属性计数](statistics/modifier-effective.json)

## 属性操作与单位

| 配置通道 | 有属性操作的绑定 | 可静态求值候选绑定 | 展示边界 |
| --- | ---: | ---: | --- |
| `AttackAddedRatio` | 284 | 111 | 攻击力比例通道。若要给出最终面板值，需另证基础值和其他通道 |
| `DefenceAddedRatio` | 301 | 220 | 防御力比例通道，减防样本已通过效果文案核对 |
| `SpeedAddedRatio` / `SpeedDelta` / `SpeedOverride` | 678 / 246 / 8 | 201 / 174 / 3 | 比例、速度点数、专门覆盖字段各自建模 |
| `HPAddedRatio` / `HPDelta` | 74 / 11 | 6 / 0 | 生命属性增量通道与生命 HP 事件分开。比例相对的基准属性需按枚举核对 |
| `AllDamageTypeAddedRatio` / `AllDamageTypeTakenRatio` / `AllDamageReduce` | 688 / 435 / 956 | 142 / 105 / 597 | 增伤、受到伤害比例变化和减伤属于不同通道。乘区和组合公式须逐一确认 |
| `AllDamageTypeResistance` / `PhysicalResistanceDelta` | 16 / 29 | 12 / 20 | 全属性与单属性抗性分开。火、冰、虚数、量子等实次数见统计 |
| `CriticalChanceBase` / `CriticalDamageBase` | 18 / 41 | 18 / 9 | 暴击率和暴击伤害分别表达 |
| `StatusResistanceBase` / `SPRatioBase` | 8 / 18 | 8 / 0 | 效果抵抗与能量系数独立。后一字段的恢复效率适用范围待核实 |
| `MaxStance` / `StanceBreakResistance` / `HealTakenRatio` | 27 / 3 / 4 | 12 / 3 / 0 | 专项验证韧性单位、击破抵抗和受治疗含义 |

在已解析定义的属性操作口径下，效果命中无对应枚举观测。其他任务可以用条件、抵抗免疫或直接输入 Chance 影响状态施加，属性表的缺项不能外推到整个战斗系统。`ModifyProperty.ModifyFunction` 允许显式选择写入操作。首版只接入经确认的 `StackProperty` 枚举及符号方向，避免把属性槽位统一简化为最终属性乘以 `1 + ratio`。状态名称缺失时，只要属性、目标及归属无歧义，站点可直接生成「防御力降低 30%」标签。周期、层数和按当前目标数变化的操作保留其粒度。

### 案例与反例

- **B-skill-100204001**。银鬃近卫「奔袭」，`1002040:100204001:100204001`，`Skill01`。`Monster_W1_Soldier01_00_Ability.json#/AbilityList/1/OnStart/4` 把有效 `p1=0.5` 经哈希 `494842016` 传成 `MDF_PropertyValue`。本资源 `/GlobalModifiers/Monster_W1_Soldier01_00_DefenceRatioDown/_CallbackList/0/CallbackConfig/0` 用 `AAABAAMR` 计算 `0-0.5`，向持有者写 `DefenceAddedRatio=-0.5`。`MonsterStatusConfig.json#/0` 的 `ReadParamList` 与简中 TextMap 的 `375598738860759584` 交叉验证属性与方向。**Verified** 的是减防语义和参数通道，50% 属于规则推导。可行性 `infrastructure-required`。施加寿命 2 与定义寿命 1 构成回合时长的运行时反例。
- **B-skill-201201001**。格律诗人「宵明」，`2012010:201201001:201201001`，`Skill01`。`Monster_W2_Mecha02_00_Ability.json#/AbilityList/3/OnStart/6` 的成功和失败路径均有 `TaskList/0` 对 `ParamEntity` 施加 `MCommon_DefenceRatioDown`。有效参数 `[1.5, 0.8, 0.3, 2]`。唯一公共候选 `GlobalModifier_Common_Property.json#/ModifierMap/MCommon_DefenceRatioDown/_CallbackList/0/CallbackConfig/0` 写 `DefenceAddedRatio=-0.3`。此名无 Status ID。数值联接 **Inferred**，可行性 `infrastructure-required`。需要追踪两条分支各自的 `ParamEntity`，全体伤害任务的目标无法直接作为减防目标。
- **B-skill-300301301**。蕉研组的谐乐蕉师「体罚，尝尝蕉训！」，`3003013:300301301:300301301`。`Monster_W3_Dinosaur_02_Ability.json#/AbilityList/3/OnStart/8` 施加速度状态，动态实参读取 `PassiveSkillInitiate[2]`。同名定义在另一资源 `Monster_W3_Dinosaur_00_Ability.json#/GlobalModifiers/MModifier_Monster_W3_Dinosaur_00_SpeedDownRatio`，未命中当前资源或独立公共图。**Observed**，可行性 `ambiguous`。该案需要跨资源装载关系，以及从当前 Monster 的其他技能参数读取的规则。
- **B-skill-401301004**。天谴先锋「在滔滔血海中沉溺」，`4013010:401301001:401301004`。`Monster_W4_Claymore_00_Ability.json#/AbilityList/8/OnStart/12` 将 `MDF_DamageTakenUpRatio` 的输入从 `Skill04[1]=1.2` 与活着的 `AllEnemy` 目标计数 `TargetCount` 组合。对应状态回调写 `AllDamageTypeTakenRatio`。输入归属 **Observed**，可行性 `runtime-dependent`。按四人假定发布数值会忽略战斗中的阵容数量变化。
- Cocolia P2 与 `Monster_XP_Elite02_01` 都定义 `EnterBattleRage`，但回调分别请求 `TriggerAbility` 和 `TurnInsertAbility`。全局同名字典会失去其中一个定义。艾丝妲的充能链则同时执行层数更新、状态属性写入、对子状态的施加和销毁清理。图上的关联不代表同时执行。[引擎审计 M09–M15 与 M27–M28](../../../../HSR-Battle-Engine-Audit/03-modifier/report.md)

## 期限、刷新与回调

V2 删除 `simpleTurns` 和 3003051 期限专例。重新接入期限时，优先选能约束到单一施加路径、明确时钟、正整数计数且没有显式运行时覆盖的状态。

| 配置形态 | 可解析事实 | 剩余证据 |
| --- | --- | --- |
| `AddModifier.LifeTime` 和定义 `LifeTime` | 两个位置分别保留，按有效参数求得正整数、零或负值 | 两处并存时的优先级、缺省默认、哨兵值含义 |
| `LifeStepMoment`、`LifeStepImmediately` | `ModifierPhase1End`、`ActionPhaseEnd`、`TurnEnd`、`RoundEnd`、原文 `Unknow` 等独立选项 | 谁的回合、扣减时刻、延迟或额外回合、施加所在回合是否计入 |
| `Stacking`、`MaxLayer`、`LayerAddWhenStack` | 区分叠加上限、每次变化与触发条件 | 首次施加、叠加、刷新、延长与多个 caster 的实例规则 |
| `SetModifierValue(ValueType=LifeTime)`、行为旗标与显式移除 | 可追踪寿命更新及提前移除通路 | 到期、驱散、受击解除、条件解除和离场清理的派发顺序 |
| `TickInterval` | 特殊玩法的间隔输入 | 计时单位与首次触发独立验证 |

**B-skill-300305101** 与 **B-override-300305101**。「醉于盛会的此刻」同一 `Skill01`、同一中毒和触电施加点，`3003051:300305101:300305101` 的 `p1=2`，`3003051:300305103:300305101` 的 `OverrideSkillParams` 将 `p0,p1` 改为 `-1,-1`。前者无默认期限冲突且 `LifeStepMoment=ModifierPhase1End`，历史证据支持「2 个状态回合」的限定解释。后者是 **Observed** 的负寿命输入，哨兵语义与具体适用条件为 Unknown。施加点 `Monster_W3_Figure_01_Ability.json#/AbilityList/1/OnStart/6/TaskList/{0,1}`。[V1 状态调查](../enemy-skill-details-investigation.md) · [持续伤害专项](03-damage-hit-patterns-dot.md)

**B-skill-200401004**。卡芙卡「言灵」的施加点 `Monster_W2_Kafka_00_Ability.json#/AbilityList/11/OnStart/13` 将 `Skill05[0]=2` 和固定 1 用 `AQAAAAIR` 组合，原型得到配置输入 3。公共 `MCommon_MindControl` 定义另有 `SetModifierValue(ValueType=LifeTime)`。数值求解 **Inferred**，展示可行性 `partial`，配置输入不足以支撑「持续 3 回合」。[表达式专项](01-dynamic-value-and-postfix.md)

## 实施边界

先接入词法绑定、公共定义解析与实参环境，优先发布作用于单一持有者的已确认静态属性修改。状态身份维持为可选本地化字段。DoT、生命、能量和行动从相同引用证据读取，各自定义结算粒度。属性乘区、不透明枚举、HP 上下限和直接设置使用各自语义规则。

期限可按已验证时钟逐步恢复。银鬃近卫的 2 对 1 差异能区分施加参数与定义的优先级，实测应记录施加后目标第一次、第二次正常行动开始与结束时的状态，排除再次施加、驱散、离场、额外回合和控制状态。[人工验证计划](manual-verification.md) · [实施路线图](integration-roadmap.md)
