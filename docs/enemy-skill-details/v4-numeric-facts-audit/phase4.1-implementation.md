# V4 Phase 4.1 数值展示与持续伤害

## 基线

对照基线为 develop 的 dbcc409 和 Manifest 85。Manifest 86 沿用 TurnBasedGameData 957e082a2612 与 StarRailRes 03907e798b46。统计单位为怪物模板、具体怪物与技能三元组。维护者已调整的中英文文案随基线继承。

## 展示规则

一般条件、单一执行时机及外层已经表达的目标从读数中省略。具体状态条件及普通、特殊动作在有数值差异时保留。比较只发生在意义相同的事实之间。明确互斥的数值可以共享一个候选组。仅有相同 conditional 标记的未知路径仍分别处理。

资源事实按实际施加、分支和回调保存。归约需要证明它们是同一个回调操作对不同目标的作用，或来自两个互斥且等价的应用。目标和时机在能共享时只显示一次。合并比较保留完整金额、运算类别、属性持有者、结算单位、非致死下限、护盾消耗和伤害转移接收者。独立顺序操作的次数由事实条目保留。

劣化残躯 4064012 / 4064012 / 406401210 原先展示四条读数，分别对应自身与召唤物的削韧和条件真伤。Monster_W4_Serpent_01_Ability_IF.json 的 /AbilityList/0/OnStart/8 装载 Controller。Controller 在 OnCreate 与带从属证明的 OnListenCharacterCreate 中以相同的 45、0.005 参数装载同一个监听器。监听器的 /_CallbackList/1/CallbackConfig/0/SuccessTaskList/{0,1} 分别读取两个输入。45 ÷ 3 得到 15，真伤的 ByMaxHP 与 Caster 攻击者覆盖把 0.5% 绑定到原施法者生命上限。页面用「自身及自身召唤物」标注这两条读数，生成数据保留四条事实及各自的结算对象。

复合治疗只归约已知互斥的候选。固定加项相同的 20% 和 30% 候选继续展示共有的 +500，不同加项各自随完整公式展示。非等值受击回能沿用布局间距。两种语言的信息流均移除了人工点号，并清理了消息契约和废弃测试选择器。

## 公式证据

| 配置类别 | 证据与处理 |
| --- | --- |
| 通用触电 | GlobalModifier_Common_Specific.json 中 MCommon_DOT_Electric 的 OnPhase1 使用施加者的快照攻击力及固定伤害，两项都乘实际层数。卡芙卡 200401001 与 200401002 的公共接收槽 958446518 无实参、默认或可达写入，按批准的假设处理为零。保留各自目标、100% 基础概率和 3 回合期限，周期倍率为 75%。 |
| 荒宴醉、欢宴罪 | Monster_W3_Figure_01_Ability.json 的 /AbilityList/1/OnStart/6/TaskList/{0,1} 分别施加两个本地状态。荒宴醉以攻击力乘层数。欢宴罪的攻击项乘层数，固定槽位于层数乘积之外。槽缺省时为零，两个独立状态组均显示每层 90%。具体怪物 300305103 的有效倍率为 120%，其期限未知。原有效上限冲突仍留在诊断。 |
| 普通灼烧 | MCommon_DOT_Burn 的攻击、固定槽和 ExtraFormulaType=ByDefence 都进入公式。只有相关输入和快照归属均闭合时才发布。防御项缺省不会沿用固定加项的零值规则。 |
| 普通裂伤 | MCommon_DOT_Bleed 的普通直接公式按攻击力、固定值及层数解析。MCommon_DOT_Tear 则是另一条公式，OnPhase1 的目标生命上限读取、施加者快照攻击力读取和两臂比较可证明取较小值。1002050 / 1002050 / 100205001 的 Monster_W1_Soldier02_00_Ability.json /AbilityList/1 的技能配置传入 0.15 和 5，周期读数为目标生命上限的 15%，最高为施加者攻击力的 500%。 |
| 击破裂伤 | MCommon_Element_Bleed 含额外的击破参数及 ByPureDamage 求值路径。无足够证据的完整公式留在构建诊断。 |
| DoT 引爆 | Monster_W3_Figure_01_Ability.json /AbilityList/7/OnStart/4/TaskList/5 在 DoT 目标筛选后发送 EventType (4, 1) 与 DOT_TriggerRatio。公共及本地 DoT 的 OnCustomEvent 可对照 OnPhase1，事件倍率乘到每个必要伤害项，快照及作用目标保持归属。300305105、300305205、300305305 的 Skill05 有效倍率分别为 100%、125%、100%。每个事件让受影响的 DoT 立即结算一次。/OnStart/6 的移除操作独立发生。 |

固定伤害槽零值作为维护者批准的工程假设记录在 [维护者裁决](maintainer-decisions.md)。固定默认值照常求值。显式未知、绑定失败、潜在写入、未闭合的公式及不明快照保留诊断。只有完整的周期伤害进入公开数据。相关状态的独立数值仍按各自的证明保留。

引爆语义另用公开机制资料交叉核验，生产倍率和目标均从锁定配置读取。 [DoT 机制资料](https://honkai-star-rail.fandom.com/wiki/DoT)

## 覆盖与逐绑定对照

两种语言各有 11,975 个页面可达绑定，数值结构一致。表格中的绑定和读数按单个语言计。

| 指标 | Manifest 85 | Manifest 86 |
| --- | ---: | ---: |
| 有公开数值的绑定 | 5,997 | 6,017 |
| 有周期伤害的绑定 | 275 | 316 |
| 有独立引爆倍率的绑定 | 0 | 20 |
| 有资源事实的绑定 | 305 | 325 |
| 公开资源事实 | 343 | 403 |
| 资源展示读数 | 339 | 389 |
| 可见人工点号 | 60 | 0 |

旧版 102 个含攻击力分量的绑定均恢复完整公式，各有一条恢复读数。它们都通过可选固定槽的缺省零判定，未发生因显式未知、绑定失败或公式仍不完整导致的撤下。全库有 103 个绑定触发该判定，共记录 129 次，包括同一绑定的多条解析路径。带上限的裂伤为 41 个新增周期伤害绑定，共识别 47 次。锁定数据的完整防御力及带非零固定加项的复合公式未增加公开绑定，合成用例覆盖这些形态。计算不闭合的诊断包括固定量 80 个绑定、防御量 100 个绑定、基础倍率 57 个绑定，同一绑定可能重复计入。

Manifest 85 的快照用于逐绑定比对。直接伤害、弹射、受击回能、独立能量变化和行动变化字段一致。41 个裂伤绑定的原基础概率移入对应状态组，与新增周期伤害共用状态身份。附表记录受既有等值去重影响的其余路径，回归测试固定各类实际读数。

| 原有字段差异 | 配置与有效数值 |
| --- | --- |
| 3002022 / 3002023 的 8 个战技点绑定 | Monster_W1_Mecha01_03_Ability.json 的 /AbilityList/3/OnStart/14 与 Monster_W3_Theater_00_Ability_IF.json 的 /AbilityList/26/OnStart/16 是普通及插入执行中的两条任务。两处均从同一技能参数读到全队恢复 2 点。执行路径分别保留。 |
| 4053020 的 2 个生命扣除绑定 | Monster_W4_Unicorn_01_Ability.json 的 /AbilityList/{10,12}/OnStart 下分别存在普通和插入伤害路径。各自的两条互斥分支均扣除自身生命上限的 5%，每条路径只保留一个读数。 |
| 3024034 / 3024034 / 302403404 | Monster_W3_Sam_01_RS_Ability.json 的 /AbilityList/3/OnStart/35 与 /AbilityList/7/OnStart/34 分属普通 Phase02 和受血量回调调度的插入 Phase02。各自恢复召唤物 100% 的目标生命上限。 |
| 4014013 与 4014021 的 10 个状态资源绑定 | Monster_W4_Nikadory_00_Ability_IF.json 的 StoneShieldController /_CallbackList/3/CallbackConfig/{1,2,3} 分别检查普通、强化及超级护盾身份和剩余层数，随后在成立分支回复全队 1 点。不同护盾的谓词分别保留，未知条件字段不足以证明等价。 |

审计分别计入资源条目与实际展示。Manifest 85 的状态和资源上分别统计到 306 和 169 个泛化条件标签候选。Manifest 86 仅保留两条用于区分同一事实数值的具名状态条件。10 条资源读数使用已证实的目标并集，4 条等价状态应用在展示时归约。资源读数总量的增长包含 20 条引爆和上述可区分的执行路径。

在 Manifest 85 产物仍可用时运行 capture。产物已在另一目录时，可将环境变量 `HSR_PHASE41_GENERATED_ROOT` 指向其 `src/lib/generated`。使用 Manifest 86 和锁定上游执行 compare，输出双语逐绑定差异、旧分量处置及解析诊断统计。 [复算脚本](scripts/phase4.1-coverage.ts)

~~~powershell
pnpm exec tsx docs/enemy-skill-details/v4-numeric-facts-audit/scripts/phase4.1-coverage.ts capture node_modules/hsr-phase41-baseline.json
pnpm exec tsx docs/enemy-skill-details/v4-numeric-facts-audit/scripts/phase4.1-coverage.ts compare node_modules/hsr-phase41-baseline.json node_modules/hsr-phase41-coverage.json
~~~

## 验证

- 定向解析、投影、事实流和 SSR 共 126 项通过。全量 Vitest 的 107 个测试文件、1,409 项通过。覆盖实参来源、写入遮蔽、分支和目标归属、公式粒度、完整金额与以往阶段的数值回归。
- `pnpm data:sync` 和 `pnpm data:validate:full` 通过。完整校验覆盖 2,865 个构建输入和 34 份投影的 17 组双语结构比较。锁定上游仍报告既有的本地化缺失和弱点／抗性冲突。
- 生产构建通过。使用同一 build 的回环静态服务，实体页及两个客户端入口均返回 HTTP 200。桌面及移动 Chromium 共 54 项通过，覆盖中英文 320–390px、变体和阶段、技能切换、状态关联、新引爆、条件候选及非等值回能。
- 变更文件的 Prettier、ESLint、`pnpm check` 和 `git diff --check` 通过。Svelte 检查报告 0 错误和 0 警告。

## Final Review 边界

- 复查防御系数无法绑定的灼烧和仍含运行时击破输入的裂伤。状态的独立概率、期限和层数沿用各自的配置证据。
- 引爆缺省倍率仍留作未知。复查不同事件类型、接收者运行时过滤、连续结算以及移除对后续回合的影响。
- 复查看似重复但分属独立插入动作或不同护盾谓词的读数。只有得到等价或互斥证据时才继续归约。

## 本地提交

| 提交 | 内容 |
| --- | --- |
| `f17e4fb` | `feat(enemy): refine numeric facts and periodic damage`，包含展示、公开数据契约、Manifest 86 及回归 |
| 报告所在提交 | `docs(enemy): report V4 phase 4.1 refinement`，包含报告、裁决、审计脚本和文档索引 |
