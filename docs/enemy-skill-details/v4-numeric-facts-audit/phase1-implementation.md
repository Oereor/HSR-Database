# V4 Phase 1 实施报告

## 生产语义

- 直接伤害按公式识别攻击力、施法者生命上限和受击者生命上限。真实伤害可带明确的生命缩放。未知公式、未绑定来源及未解的固定或复合分量进入生成诊断。按任务段、目标、基准和结算构型合并能够确认顺序的命中。独立权重缺省取 1，显式零保留，无法解析的显式权重使该命中保持未知。已知兄弟命中可保留为单次候选。
- 行动变化保留方向、作用对象及各个候选。可识别的直接分支按原始比例发布。原有只读到一个值而缺少明确目标的回调仍可显示该值。额外回合及插入行动保留在其各自机制中。
- 直接治疗保留施法者或目标生命上限系数，以及独立的治疗对象。明确分支内的治疗保留条件限定。实际恢复量受生命缺口及运行时修正影响。复活、周期治疗、护盾、阶段设血和不完整的复合治疗不进入该类别。
- Manifest 从 80 升至 81。生产写入仍按具体 Monster–Skill 绑定。公开数据保留分类字段，原始任务、表达式和生成诊断留在构建侧。V3 信息流用双语站点消息显示单位和目标，同目标候选用斜线区分。

## 锁定配置中的代表案例

| MonsterID / SkillID | 改前 → 改后 | 配置证据 |
| --- | --- | --- |
| `2004010 / 200401002` | 主目标攻击力 900% → 300%，相邻目标攻击力 200% | `Monster_W2_Kafka_00_Ability.json#/AbilityList/5/OnStart/{9,13,17}`。三段系数均为 3，独立权重为 0.2、0.3、0.5。 |
| `2004010 / 200401001` | 攻击力 250% | 同文件 `/AbilityList/3/OnStart/{4,7}`。两段均在表达式内乘 0.5。 |
| `3003010 / 300301005` 和 `3003011 / 300301105` | 将攻击力标注改为施法者生命上限。普通型对其他敌方单位 5%、变体 0.25000002%，两者自伤均为 30% | `Monster_W3_Dinosaur_00_Ability.json#/AbilityList/14/OnStart/{11,12}` 和 `/AbilityList/25/OnStart/{10,11}`。均为 `ByMaxHP`，目标分别是 `AllTeammate` 和 `Caster`。 |
| `4014030 / 401403003` 和 `401403002 / 401403003` | 新增单次目标生命上限倍率。普通型 4.5%／12%，覆盖变体 1.5%／4% | Pollux 的 Character `Skill03` 绑定至 `Monster_W4_Pollux_00_Ability.json#/AbilityList/6`。外层选择带标记的目标，内部读取同一 `ParamEntity` 的 `MaxHP`。表达式首个哈希对应写入键，另一项读取 `Skill03[0]`，普通参数 0.3，变体覆盖 0.1。按任务乘以固定因子 0.15 或 0.4。 |
| `2034010 / 203401003` | 恢复两条延后。我方全体 20%，其他敌方单位 30% | `Monster_W2_LycanKing_00_Ability.json#/AbilityList/14/OnStart/{4,5}`。两个静态输入分别作用于 `AllLightTeam` 和 `AllTeammate`。 |
| `1012010 / 101201002` 和 `2024016 / 202401609` | 新增敌方全体 25% 和自身召唤物 1.5%，均按施法者生命上限 | 战犬 `Monster_W1_Mecha02_00_Ability.json#/AbilityList/11/OnStart/8` 读取 `Skill05[0]`。不老仙 `Monster_W2_Xuanlu_00_Ability_IF.json#/AbilityList/15/OnStart/2` 读取 `Skill09[0]`。 |
| `4035010 / 403501007` 和 `5032010 / 503201002` | 新增指定两名敌方单位条件治疗 100%，以及主目标治疗 2%，均按各自目标生命上限 | 前者 `Monster_W4_IronTombCore_00_Ability.json#/AbilityList/13/OnStart/13/SuccessTaskList/2` 的复合别名引用两个静态敌方单位筛选器。后者 `Monster_W5_Witch_00_Ability.json#/AbilityList/4/OnStart/5` 用 `AbilityTargetEntity`。 |
| `4064012 / 406401204` | 主目标攻击力候选 600%／4,200% → 600% | `Monster_W4_Serpent_01_Ability.json#/AbilityList/13/OnStart/{5,7,9,11,13,15,17}` 的分段权重为六次 0.1 和一次 0.4。分段候选与 `/AbilityList/14/OnStart/5` 的独立候选同为 600%。 |
| `5014022 / 501402203` | 撤下原先无目标的 15% 攻击力候选 | `Monster_W5_Pam_00_Ability_FateRin.json#/AbilityList/5/Modifiers/Modifier_Monster_W5_Pam_00_DefenceUp_FateRin/_CallbackList/3/CallbackConfig/4/SuccessTaskList/8` 为 `TrueDamage / ByMaxHP`，作用于状态持有者。回调的来源持有者需要额外的作用域绑定。 |
| `4023020 / 402302004` | 撤下原先无目标的 450% 攻击力候选 | `Monster_W4_Unicorn_00_Ability.json#/AbilityList/8/OnStart/7/SuccessTaskList/6` 的两臂均有显式分段表达式。一路含运行时读值，另一路以两常数表达除法，均超出当前精确十进制解析入口。 |

`ByDefenderMaxHP` 的显式枚举也在锁定的 Gluttony 配置出现。它与 Pollux 借局部变量表达的公式是两条独立证据。按结构解析常规 `DamagePercentage` 和相邻 MaxHP 纯乘积。Pollux 其他技能的复合伤害槽、多变量或当前生命值读数组合仍需额外证据和作用域支持。

## 覆盖变化

基线为 `288e6e2` 的已生成数据。两次生成均使用 TurnBasedGameData `957e082a26122ad5a9f41d7b7746a363c7fcef25`。按页面 `TemplateID:MonsterID:SkillID` 比较双语快照，去除状态本地化名称后逐字段核对。另用同一解析器的公式阶段结果隔离独立分段权重的影响。筛选分母沿用 V4 任务证据，统计不进入 CI 快照断言。 [绑定提取口径](../v3-semantic-fact-flow.md) · [V4 分项统计](statistics/damage-resource-facets.json)

| 页面绑定 | 改前 | 改后 |
| --- | ---: | ---: |
| 页面可达 | 11,975 | 11,975 |
| 有任意数值详情 | 5,232 | 5,289 |
| 直接伤害 | 4,784 | 4,764 |
| 行动变化 | 242 | 263 |
| 直接治疗 | 0 | 64 |
| 受击回能 | 3,286 | 3,286 |
| 独立能量变化 | 60 | 60 |
| 基础概率 | 1,281 | 1,281 |

- 162 个绑定公开生命上限倍率，其中 146 个此前已有伤害详情，16 个首次获得伤害数值。44 个窄筛选绑定在生产复算中均有缩放修正。公式阶段共更改 213 个绑定的伤害事实。
- 分段阶段更改 630 个绑定。V4 的 921 个分段证据绑定中，628 个改前已有公开伤害。逐绑定复算确认这 628 个的候选均受该修复影响。36 个旧伤害绑定失去伤害类别，4 个在公式阶段移除，32 个在分段阶段移除。另有绑定仅损失部分候选。公式移除例为 `5014022 / 501402203`，动态权重移除例为 `4023020 / 402302004`。
- 新恢复 21 个行动变化绑定，包含旧单值门槛排除的 6 个呼雷绑定。其余变化为已知目标或独立条件候选。旧行动覆盖没有减少。
- 56 个页面窄筛选治疗绑定全部发布，来源为战犬、银骑士、不老仙、另一支玄鹿配置和 Witch 配置的五处任务。V4 统计的第六处为普通玄鹿配置 `Monster_W2_Xuanlu_00_Ability.json#/AbilityList/19/OnStart/6`，筛选关联仅见于页面范围外的绑定。
- 双语共有绑定的数值事实逐字段一致。受击回能、独立能量变化和基础概率逐绑定没有变化，长右【猿啼】仍为 4.4 点。

## 验证与后续

- 定向 Vitest 88 项通过，覆盖公式和分段反例、真实 Monster 覆盖、投影与校验、双语 SSR 信息流。
- 变更文件的 Prettier、ESLint、`pnpm check`、`data:sync`、`data:validate:full` 和本地 `pnpm run build` 通过。完整数据验证检查了 2,865 个生成产物，双语比较覆盖全部 11,975 个共有绑定。
- 全量 Vitest 1,352 项通过，7 项因本机环境失败。`deployment-clean` 的两项在创建符号链接时返回 `EPERM`。`deployment-git` 的五项在本地 fixture 的 Git fetch 阶段返回 128，`git ls-remote -- . HEAD` 独立复现了 Git for Windows 子进程的权限错误。
- 桌面与移动 Chromium 的敌方详情 spec 共发现 44 项。复用生产构建的实跑停在预览服务启动，`127.0.0.1:15173` 未就绪，未进入浏览器断言。

在可启动预览服务的环境中，用 `PLAYWRIGHT_REUSE_BUILD=1` 复跑 `tests/e2e/enemy-detail.spec.ts` 的桌面与移动 Chromium 项目。人工复查时，在 320–390 px 视口切换中英文，检查呼雷第二阶段的两条延后、战犬切换技能后的治疗行、玻吕刻斯切换 `401403002` 后的目标生命倍率，以及长标签换行和横向溢出。

Phase 2 可复用缩放分类、带角色的比例事实、局部候选边界、具体绑定校验和按绑定比较的方法。通用表达式、Modifier 作用域、DoT、弹射与独立削韧按后续阶段推进。 [维护者裁决](maintainer-decisions.md)

## 本地提交

- `da5660c` docs(enemy): record V4 numeric semantics decisions
- `3b0bd80` feat(enemy): publish V4 numeric skill facts
- docs(enemy): report V4 phase 1 implementation

伤害、行动和治疗共用版本化数据契约、校验和信息流，在同一提交中交付。
