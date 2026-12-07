# 行动变化、计数与特殊机制

## 行动值门槛

`ModifyActionDelay.AddNormalizedValue` 用带符号的比例。负数为提前，正数为延后，零值不展示。现行解析从与 trigger 关联的 Ability 树拾取未标成条件的任务，按方向及数值去重，只在一个唯一结果时发布。代码没有解析操作目标。部分遍历中的 `TaskList` 一律标为条件，词法结果只供生产门槛审计，执行证明需要辨认具体父任务。 [行动提取代码](../../../scripts/data/enemy-skill-semantics.ts) · [生产任务树](../../../scripts/data/enemy-skill-tasks.ts)

367 个具体绑定有生产词法范围内的行动变化任务，362 个页面可达，其中 242 个发布。6 个页面绑定因唯一值门槛被过滤，合计 12 个局部候选。84 个页面绑定含条件任务且没有可解的非条件非零值。共享引用图的较宽口径覆盖 1,603 个页面绑定，其中含回调、从属 Ability 和待确定目标的路径。此数为候选分母。 [基线与六组绑定](statistics/baseline.json) · [共享矩阵](statistics/coverage-matrix.json)

步离战首•呼雷【裂地三舍，寸草不留】是解除单值门槛的直接证据。普通模板 `2034010` 的 `203401003` 在 `Config/ConfigAbility/Monster/Monster_W2_LycanKing_00_Ability.json#/AbilityList/14/OnStart/4` 读取 `AllLightTeam` 的 0.2，随后 `/5` 读取 `AllTeammate` 的 0.3。官方描述确认技能延后除自身外的目标。两个输入和各自目标均可解，属于 Verified、ready，显示为我方 20% 延后与其他敌方单位 30% 延后。在语义词典中把相对施法者的队伍与目标选取规则一起核验。当前见到的六组含 `2034015:2034015:203401503` 变体。 [样本索引](evidence/evidence-index.tsv)

按 `(operation, direction, ratio, target, granularity)` 去重。保留先后顺序。相同目标的不同时相可分开显示，条件触发需要有可解释限定才发布。当前已发布的 242 条应先做兼容性对照。已有固定值只能作为各自任务的比例，后续速度变化、额外回合和目标改写可改变战斗预览。

## 插入行动、重置与速度

共有 2,450 个页面绑定出现其他行动类候选，其中 2,090 个能关联到 `TurnInsertAbility`。例如银鬃炮手 `1002030:1002030:100203003` 的同文件 Modifier 监听回调可插入一个对 `ParamEntity` 的行动。其配置含 `InsertAbilityPriority`、`AbortBehaviorFlags` 等控制参数。一次回调的一个插入节点无法推出该技能每回合实际插入次数。比例、固定行动值、直接设置、额外回合以及行动条重置应按不同操作核验。速度修正应归到状态属性。 [任务与上下文频数](statistics/task-inventory.json) · [Modifier 语义](02-modifier-attributes-lifecycle.md)

## 次数、层数与特殊常量

| 案例 | 观察与解释 | 可行性 |
| --- | --- | --- |
| 城邦守护者 `401401211`、`401301006` | 既有说明核实【战甲】受击减 1、降到 0 破坏、回合末复满。天谴先锋的 `MMonster_Heaven_StoneShieldController` 回调写入动态 `MaxLayer` 和 `LayerAddWhenStack`，存在条件路径。固定的触发阈值 0 与实际层数上限分别解释 | partial |
| 化整为零 `406401211` | 【血脉衰弱】随合体前特定召唤物行动变化。剩余值参与裁定者自身削韧，局部乘除表达式的输入仍取运行时层数 | runtime-dependent |
| 屏障 `100402003` | `Monster_W1_Gepard_00_Ability.json#/GlobalModifiers/MMonster_W1_Gepard_00_BlockDamage` 的 `Count=1`，同时有 `BlockDamageExcludeDot` 与快照标记。结合技能描述与解除路径，可按一次抵挡调查 | partial |
| `403501007` 的黑色战技点相关脚本 | `Monster_W4_IronTombCore_00_Ability_Main.json#/GlobalModifiers/MModifier_W4_IronTombCore_00_Main_BanUltra/_CallbackList/0/CallbackConfig/0` 中 `StackBoostPointDirty.DirtyCount=999`。字段和路径可证，999 的产品语义证据不足 | not-worth-publishing |
| 随机选取 | 共有 3,287 个页面绑定能关联到 `Retarget`。例如尼卡多利循环内的 `MaxNumber=1` 仅限制该次选择。目标池、嘲讽、可选实体和循环退出共同影响总命中数 | partial |

层数应保留来源阶段、初始值、最大值、变化方向和触发边界。计数上限和当前计数、一次抵挡与护盾量均应使用各自的类型。补充筛查按任务类型枚举，显式的冷却或伤害阈值须与 Predicate 或状态读写链联接后才视为产品事实。观察到整数的 `SetDynamicValue` 涉及 3,556 个页面绑定，多数属于内部状态。

## 召唤与分页边界

1,276 个页面绑定关联到召唤或战斗事件，1,124 个含 `SummonMonster`。以 `406401202`【执刑就位】为例，`Monster_W4_Serpent_01_Ability.json#/AbilityList/7/OnStart/0/SuccessTaskList` 的现行候选在一个状态分支连续尝试两条召唤，另有嵌套条件的同形候选。具体 ID 来自动态输入，同模板怪物变体的 `CustomValues` 决定召唤对象。TaskList 的静态节点条数只是该路径上的尝试次数。继续用已有召唤单位区显示身份，只有固定上限、次数或明确新增的刷新机制才值得在技能详情表达。 [历史召唤证据](../enemy-skill-details-investigation.md#10-summon-findings)

## 推荐实施

首批支持确定、具不同目标的比例行动变化，用呼雷六个绑定回归。零值、条件变化、插入行动与同目标多次操作设反例。接着与状态专项共用生命周期和计数来源，只选固定且对玩家可见的抵挡次数及目标上限。复杂玩法资源、合体及运行时层数留在官方说明，待有独立的稳定数值事实后再扩展。 [资源与韧性](04-hp-shield-energy-toughness.md) · [实施路线](integration-roadmap.md)
