# 代表案例与反例

以下固定数字保留 Phase 1 对照口径。卡芙卡、灰熊、呼雷等案例的结论已经更新。 [维护者实测](maintainer-evidence.md) · [三因子复算与新增案例](case-index.md)

下列键按 `MonsterTemplateID:MonsterID:SkillID` 排列。观察到的是配置与引用关系。数字是候选模型的结果，除明确说明的静态操作数外，运行时均为 **Unknown**。表中的链接进入包含敌名、技能名、阶段、触发键、Character Config、Ability 及 JSON Pointer 的记录。

| 案例 | 三元组、证据和边界 |
| --- | --- |
| 普通单体、比率 1 | 永冬灾影「霜冻重击」`1022010:1022010:102201001`，阶段 1，基数 15，主目标显式 1。候选 15。 [定位](case-index.md#普通单体比例-1) |
| 单体循环、比率 0.2 | 自动机兵•灰熊「破坏指令」`1013010:1013010:101301009`，基数 10。伤害模板只出现一次，在循环上限 5 的任务中。单次候选 2，要记录实际执行次数。 [定位](case-index.md#重复命中的非-1-比例) |
| 比例和恰为 1 | 云骑骁卫•彦卿「快哉风」`2004020:2004020:200402001`，主目标两段各 0.5，基数 10。候选每段 5；总和 10 也符合多种其他模型。 [定位](case-index.md#同目标多段比率和等于-1) |
| 比例和为 6 | 「星核猎手」卡芙卡「残酷」`2004010:2004010:200401006`，基数 10。伤害权重 0.15/0.25 与回能比例 1 并存。候选 60 对照每技能结算、归一化或伤害分段的 10。六个任务都明确指向同一主目标。 [定位](case-index.md#同目标多段比率和不等于-1) |
| 主邻两种模式 | 银鬃炮手「炮击」`1002030:1002030:100203001`，主邻候选 10/10。外宇宙之冰（错误）「碎冰裂寒」`8003011:8003011:800301106`，冻结主目标和邻位候选 15/7.5。后者绑定为 VerseSimulation 样本。 [同值定位](case-index.md#扩散主目标及相邻目标) · [异值定位](case-index.md#扩散主邻比例不同) |
| 群攻与随机重选 | 杰帕德「极寒瀑流」`1004020:1004020:100402004`，一个全体任务，比例 1、基数 15。炽燃徘徊者（错误）「爆裂缭灼」`1023011:1023011:102301106`，先群攻 10，再对灼烧目标与邻位走两个缺省比例任务。后两段分别给出 0 与 10 两套候选。 [群攻定位](case-index.md#全体攻击) · [混合缺省定位](case-index.md#多段带缺省比例) |
| 弹射与重击 | 尼卡多利 `4014012:4014012:401401207` 和 `4014012:4014012:401401208`，首击和后续分支的单次候选均为 5。随机选中优先排除已攻击目标，失败分支可重选。循环、去重与强化目标判断影响受击次数。 [普通定位](case-index.md#弹射或重复随机选目标) · [强化定位](case-index.md#强化弹射) |
| 投射物与外围回调 | 可可利亚「永囚于此的白霜」`1004010:1004010:100401004`，入口 `OnProjectileHit` 的比例 1、基数 10。另有比例缺失的 Modifier 回调，需按回调所有者与事件拆开。 [定位](case-index.md#投射物命中回调) |
| 有基数、入口追不到伤害 | 托帕幻象「漫长冰期的预兆」`1004015:1004015:100401504`，基数 10；`ExcelOutput/MonsterSkillConfig.json#/92`。四个召唤配置，另有死亡清理路径。实际召唤实体的技能另有绑定。 [定位](case-index.md#有基础值未找到伤害任务) |
| 无基数、两侧都有伤害 | 步离战首•呼雷「裂地三舍，寸草不留」`2034010:2034010:203401003`，基数缺失；`ExcelOutput/MonsterSkillConfig.json#/925`。我方群体与敌方友伤分别有比例 1。 [定位](case-index.md#无基础值存在伤害任务) |
| 控制、DoT、引爆与死亡 | 卡芙卡「言灵」`2004010:2004010:200401004` 的缺省比例属于被控制者的间接攻击回调，不能拿基数 15 作为卡芙卡的单体受击回能。「醉于盛会的此刻」`3003051:3003051:300305105` 的两个 DoT 回调为可能监听者。灯昼龙鱼「烛花」`2012010:2012010:201201002` 的死亡任务指向敌阵同伴。 [控制定位](case-index.md#单体控制回调缺省比例) · [引爆定位](case-index.md#持续伤害与引爆) · [死亡定位](case-index.md#死亡效果与敌方友伤) |
| 参数化与状态改写 | 乐变化天人•终「欢乐笑语」`5022020:5022020:502202002` 的 SkillParam 读出 0.35，基数 5，部分单击候选 1.75。幻胧另有比例覆盖定义，见下表。 [动态定位](case-index.md#动态比例) |
| 独立恢复与分摊 | 圆幕先生「惊喜综艺」`3002010:3002010:300201001` 给单体写入 `AddMaxSPRatio` 0.5。治安忠犬「护卫」`5012020:5012020:501202002` 以 `Caster` 为分摊承接者，设 `SelfSplitRatio=0`、`TargetSplitRatio=1`。这两个字段属于伤害分摊。 [恢复定位](case-index.md#普通能量独立修改) · [分摊定位](case-index.md#伤害分摊任务) |

## 回调与特殊资源源定位

路径相对于 TurnBasedGameData。带 `ParamEntity` 的任务需要由实际召唤、回调或重定向确认使用哪个实体。

| 类型与可见效果 | 目标、入参与原始位置 |
| --- | --- |
| 幻胧比例改写 | `ModifyDamageData.AttackData_SPHitRatio=1`，配置事件 `OnBeforeHit`。未找到该 Modifier 名的静态挂载边。 `Config/ConfigAbility/Monster/Monster_W2_Huanlong_00_Ability.json#/GlobalModifiers/Monster_W2_Huanlong_00_SpecialSelf/_CallbackList/0/CallbackConfig/0` |
| 标准能量扣减 | 星期日 `ModifySPNew.FixedAddValue=-999`，目标 `ParamEntity`。实际截断及指向谁待核对。 `Config/ConfigAbility/Monster/Monster_W3_Sunday_00_IF_Ability.json#/AbilityList/18/OnStart/21/TaskList/1` |
| 置零 | `ModifySPNew.SetMaxSPRatio=0`，目标 `Caster`。该样本支持独立清空配置，作用对象是施法实体。 `Config/ConfigAbility/Monster/Monster_W5_Gluttony_01_Ability.json#/AbilityList/20/OnStart/54` |
| BattleEvent 能量 | `OnBattleEventCreate` 中以 `ParamEntity` 为目标执行 `AddValue=-200`、另一步 `SetValue=100`。需继续确认中间节点及实体身份，无法据此确认转移。 `Config/ConfigAbility/Monster/Monster_W4_DawnsEye_01_Ability.json#/AbilityList/8/OnStart/10/OnBattleEventCreate` |
| 能量恢复效率 | 尼卡多利状态的 `StackProperty(SPRatioBase)`，目标 `ModifierOwnerEntity`，属性值取动态表达式。属性名由 `ExcelOutput/AvatarPropertyConfig.json#/18/PropertyName` 和简中 TextMap 确认为「能量恢复效率」。 `Config/ConfigAbility/Monster/Monster_W4_Nikadory_00_Ability.json#/GlobalModifiers/Monster_W4_Nikadory_00_Brave/_CallbackList/3/CallbackConfig/3` |
| 普通及特殊能量并列、忆灵过滤 | 尼卡多利特殊玩法同时配置 `ModifySPNew.SetMaxSPRatio=1` 和 `ModifySpecialSP.SetMaxSPRatio=1`，前者目标 `AllLightTeamOnlyAddSPOnceForServant`。该别名的精确去重与普通受击的归属未知。 `Config/ConfigAbility/Monster/Monster_W4_Nikadory_00_Ability_LocalLegend.json#/GlobalModifiers/Monster_W4_Nikadory_00_LocalLegend_Passive/_CallbackList/1/CallbackConfig/0/SuccessTaskList/0/SuccessTaskList/3/FailedTaskList` |
| 活动战技点 | 火花大会@Official「抬你上麦！」`5014012:5014012:501401203`，GridFight 绑定通过回调可追到 `ModifyTeamBoostPoint.Add`。来源 `Skill06:5=6`，以实际回调条件为准。 [定位](case-index.md#活动能量或特殊资源修改) |

扫描未找到显式 `SPHitRatio=0`，也未找到两张技能表中显式 `SPHitBase=0`。独立的清空任务提供两者区别的对照机制。对同一 SkillID，以全部实例对照了本轮能够求出的候选结果，未确认数值分歧。动态取参数、跨 Ability 及阶段条件的存在足以要求保留绑定粒度。
