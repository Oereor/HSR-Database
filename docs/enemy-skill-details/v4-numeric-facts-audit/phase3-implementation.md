# V4 Phase 3 状态数值实施报告

## 基线与契约

基线为 develop 的 `85098da`，TurnBasedGameData 锁定 `957e082a2612`，StarRailRes 锁定 `03907e798b46f`。Manifest 83 将状态数值挂到具体 `TemplateID:MonsterID:SkillID` 绑定。`statusEffects` 的键只在该绑定内有效，关联目标、状态 ID、基础概率、条件和互斥组。每条记录可以包含属性、初始回合、每次周期伤害和层数。投影只补本地化名称，完整校验重开锁定配置复算。双语结构比较核对其余全部字段。

V3 信息流沿用属性倍率与单位同样式、目标次级标注、候选斜线和自然换行。支持的比例通道包括攻击、防御、速度、生命上限、造成伤害、受到伤害、减伤、全属性及单属性抗性、暴击率、暴击伤害和效果抵抗。攻击、防御、速度和生命另有点数通道。状态名称缺失时使用明确的属性或效果标签。定向浏览器断言使用语义标识、状态关联、数值和溢出行为。 [现行架构](../../architecture/localization-and-data-generation.md#enemy-skill-status-effects)

## 作用域与发布条件

- `ModifierLookup` 按具体 Ability 的局部表、本资源全局表、已核实挂载的资源及公共表解析。公共表使用 `GlobalModifier_Common_Property` 和 `GlobalModifier_Common_Specific`，两者进入 sparse 输入契约。同层存在多个候选时保留未知。额外资源通过 Character 明确引用和实际 `AbilityList` 的唯一名称匹配挂载。定义的文件、指针和作用域留在构建期。
- 施加处的具名实参逐静态分支读取，在唯一且允许接收调用实参的 `Floats` 槽位绑定。显式零保留，显式未知遮蔽默认，缺省只采用明确声明的固定默认。每个回调独立分析局部写入，施加者和 `ModifierOwnerEntity` 分别建模。任务遍历与 Phase 2 一致使用深度 32、访问 4,096 和每次最多 8 个局部分支状态。
- `StackProperty` 支持 `OnCreate` 和 `OnStack` 对持有者的配置修正。仅有可证的本实例纯层数乘积时表达每层系数。期限优先使用显式施加值，缺省时读取定义，普通正整数回合才发布。初始实例可能被改写时保留未知。层数区分初始值、上限和增量，初始 `Count` 要有同目标同状态尚不存在的分支证据。
- 普通快照 DoT 以施加者攻击力为基准，`OnPhase1` 的伤害单列。已解析的固定量须与攻击缩放粒度一致。触电固定槽未知时明确标为攻击力分量。灼烧的额外 DEF 槽、复杂裂伤和击破裂伤继续保留各自的结算证据。自定义引爆、销毁和受击监听通过各自的回调语义处理。

## 代表绑定

| 具体绑定 | Phase 3 结果 | 锁定配置位置 |
| --- | --- | --- |
| `1002040:100204001:100204001` | 主目标减防 50%，持续 2 回合，定义默认 1。原 100% 基础概率随状态显示。 | `Monster_W1_Soldier01_00_Ability.json#/AbilityList/1/OnStart/4` 及同资源 `Monster_W1_Soldier01_00_DefenceRatioDown` |
| `2012010:201201001:201201001` | 宵明两臂均减防 30%，基础概率 80%，各自选取最多 2 或 1 名我方单位。无 Status ID。 | `Monster_W2_Mecha02_00_Ability.json#/AbilityList/3/OnStart/6`，公共 `MCommon_DefenceRatioDown` |
| `3003013:300301301:300301301` | 蕉师速度比例降低 20%。具体 Monster 的 `PassiveSkillInitiate[2]` 为 0.2。 | `Monster_W3_Dinosaur_02_Ability.json#/AbilityList/3/OnStart/8`；Character 明确引用 `Monster_W3_Dinosaur_00_PassiveSkillInitiate`，其资源定义 `MModifier_Monster_W3_Dinosaur_00_SpeedDownRatio` |
| `2004010:200401001:200401001` | 每次触电的 75% 施加者攻击力分量、初始 3 回合、有效上限 1。直接倍率仍为 250%。 | `Monster_W2_Kafka_00_Ability.json#/AbilityList/3/OnStart/9`，公共 `MCommon_DOT_Electric/_CallbackList/1/CallbackConfig/2`，固定槽 `958446518` |
| `2004010:200401001:200401002` | 主目标已有触电时向邻位施加同一数值的触电。直接倍率仍为主目标 300%、邻位 200%。 | 同资源 `/AbilityList/5/OnStart/20/SuccessTaskList/0` |
| `2004010:200401001:200401004` | 言灵初始 3 回合。锁定公共定义在周期读取期限，初始化路径发布条件成立。 | 同资源 `/AbilityList/11/OnStart/13`；公共 `MCommon_MindControl` 的 `OnPhase1` 使用 `ByCompareModifierValue`。另有子状态及 UI 提示自己的期限。 |
| `3003051:300305101:300305101` | 风化与触电二选一，均为每层 90% 施加者攻击力及初始 2 回合。触电仍为攻击力分量。定义层数上限分别为 5、1，施加任务各传 3，分别标注。 | `Monster_W3_Figure_01_Ability.json#/AbilityList/1/OnStart/6/TaskList/{0,1}`、`Skill01[3,4]`、同资源风化／触电 `OnPhase1` |
| `3003051:300305103:300305101` | 同 SkillID 变体每层为 120%。显式期限 −1 保留未知。`300305105` 的引爆及移除没有新增周期数值。 | `MonsterConfig.OverrideSkillParams` 与同一对施加点 |
| `4013010:401301001:401301004` | 受伤增量依赖存活目标数，保留运行时未知。 | `Monster_W4_Claymore_00_Ability.json#/AbilityList/8/OnStart/12` |

其他已通过的真实属性回归包括 `1002020:1002020:100202002` 的攻击力 30%，`1004032:1004032:100403205` 的速度 50 点，`1004010:1004010:100401005` 的造成伤害 25%，`2002010:2002010:200201001` 的受到伤害 25%，`4014010:4014010:401401009` 的减伤 30%，及 `4053010:4053010:405301002` 的全属性抗性 −15%。

这些通道的任务位置依次为 `Monster_W1_Soldier01_03_Ability.json#/AbilityList/3/OnStart/3`、`Monster_W1_Bronya_00_Ability_IF_02.json#/AbilityList/8/OnStart/1`、`Monster_W1_CocoliaP1_00_Ability.json#/AbilityList/12/OnStart/5`、`Monster_W2_Knight01_00_Ability.json#/AbilityList/2/OnStart/4`、`Monster_W4_Nikadory_00_Ability.json#/AbilityList/11/OnStart/10` 和 `Monster_W4_Manta_00_Ability.json#/AbilityList/4/OnStart/5`。

## 逐绑定覆盖

每种语言均有 11,975 个可达绑定。表格中间列用相同页面键过滤原始求值结果，最终列来自生成投影。实参数值原型列包含尚未将周期回调排除在受击回能检查之外时的结果。

| 类别 | Manifest 82 | 作用域迁移 | 实参及状态原型 | Manifest 83 |
| --- | ---: | ---: | ---: | ---: |
| 任意数值详情 | 5,347 | 5,347 | 5,900 | 5,854 |
| 直接伤害 | 4,803 | 4,803 | 4,803 | 4,803 |
| 弹射 | 46 | 46 | 46 | 46 |
| 受击回能 | 3,288 | 3,427 | 2,913 | 3,427 |
| 基础概率，含实例内 | 1,237 | 1,237 | 1,302 | 1,301 |
| 行动变化 | 289 | 289 | 289 | 245 |
| 独立能量 | 74 | 74 | 74 | 74 |
| 直接治疗 | 64 | 64 | 64 | 64 |
| 状态效果 | 0 | 0 | 1,317 | 1,314 |
| 状态属性 | 0 | 0 | 686 | 683 |
| 初始期限 | 0 | 0 | 562 | 561 |
| 周期伤害 | 0 | 0 | 275 | 275 |
| 层数 | 0 | 0 | 559 | 557 |

每个语种发布 1,592 条状态记录、828 条属性操作及 363 条有周期伤害的状态记录。102 个绑定的周期伤害含明确标注的攻击力分量。两种语言的 11,975 个绑定与构建期结果逐字段一致。

- 作用域诊断记录了 2,612 次局部、10,811 次同资源、842 次跨挂载资源及 3,252 次公共定义绑定。2,961 次未找到该作用域的定义。按具体状态求值得到 4,926 次静态实参成功、487 次显式值未知、50 次不能安全联接接收槽。上述次数包含同一绑定内的多个位置，与按页面绑定统计的调查分母独立。
- 受击回能新增 139 个，原有值逐绑定保留。`1013020:1013020:101302001` 新增主目标 20 点，直接命中位于 `Monster_W1_Mecha04_00_Ability.json#/AbilityList/2/OnStart/8/TaskList/0` 和后续路径；其触电周期属于 `W1_Mecha02_ThunderDOT.OnPhase1`。
- 独立基础概率字段中 568 个绑定迁入状态组，增加 64 个基础概率绑定。直接伤害、弹射、直接治疗和独立能量逐绑定一致。
- 撤下 44 个行动变化候选，来自两个 `OnBeingBreak` 监听。`8003040:8003040:800304006` 原先无目标显示延后 25%，来源为 `Monster_XP_Elite02_01_Ability.json#/AbilityList/0/Modifiers/Monster_XP_Elite02_01_AIChange/_CallbackList/0/CallbackConfig/0`。`8003050:8003050:800305005` 的原值为 50%，来源为 `Monster_AML_Elite01_01_Ability.json#/AbilityList/0/Modifiers/Monster_AML_Elite01_01_ListenPoison/_CallbackList/3/CallbackConfig/0`。两者均等待状态持有者受击破。
- 仍受限于目标别名、时钟、绑定、运行时变量和复合周期公式。原始诊断包含 3,902 次目标不明、608 次期限时钟不明、575 次属性值未知及 143 次仅证实攻击力分量。继续保留数值护盾、独立削韧、复杂生命操作、周期治疗和跨状态计数的 Phase 4 入口。

可用 `pnpm exec tsx docs/enemy-skill-details/v4-numeric-facts-audit/scripts/phase3-bindings.ts ../TurnBasedGameData <输出文件>` 复算构建期数据，使用生成页的 `skillPhases.skillIds` 过滤公开绑定。采样四阶段快照保存在本地忽略区。历史覆盖数字保留原调查口径。 [复算脚本](scripts/phase3-bindings.ts) · [原始审计方法](methodology.md)

## 验证与交付

- 定向解析、表达式、回能、投影和 SSR 测试通过。变更文件的 Prettier、ESLint 及 `pnpm check` 通过。
- `pnpm data:sync`、`pnpm data:validate:full` 与双语结构检查通过。独立快照比较逐字段复核两种语言的 11,975 个可达绑定。
- 全量 Vitest 在受限环境中运行 1,389 项，1,382 项通过。5 项本地 Git fixture 的 fetch 返回 128，2 项符号链接返回 `EPERM`。在可创建符号链接和本地 Git fixture 的环境中单独复验，两个受影响文件的 13 项全部通过。复验命令为 `pnpm exec vitest run tests/unit/deployment-git.test.ts tests/unit/deployment-clean.test.ts --maxWorkers=2`。
- 使用上游锁定目录执行 `pnpm run build` 通过。复用构建执行敌方详情桌面及移动 Chromium，48 项全部通过，覆盖双语直达、阶段和变体切换、条件目标、320–390px 状态关联和横向溢出。回环预览使用 `PLAYWRIGHT_REUSE_BUILD=1`，本地回环地址绕过代理。
- `git diff --check` 通过，交付范围为本地 develop。上游配置和资源仓库保持原锁定提交及干净工作树。

生产提交包括 `d74c42c` 及 `e3ae9cc`。Phase 4 可复用 `ModifierLookup` 的资源和指针、`bindModifierArguments` 的接收槽读取器，以及 `EnemyStaticValues` 的 `inState`、`reachableStatesAt` 和独立 `includeCallback`。
