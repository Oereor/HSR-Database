# V4 Phase 4 资源操作与复杂机制数值

## 版本与发布范围

Phase 4 将生成数据升级到 Manifest 85。对照基线为 e18c1a891359 和 Manifest 84。两次构建使用 TurnBasedGameData 957e082a2612、StarRailRes 03907e798b46。发布及统计单位为模板、具体怪物和技能三元组。

| 类别 | 发布规则 |
| --- | --- |
| 韧性 | 独立削韧由状态回调或直接任务归属到已知敌方目标。固定值复用站点韧性换算。具有明确比例基准的表示区分当前韧性和韧性上限。 |
| 护盾 | 初始盾值支持固定量、生命或防御力缩放及完整复合值。属性持有者由读取或公式确定，盾的承受者由实际施加目标确定。已有盾的修改要求关联同一个已初始化的盾实例。 |
| 生命与治疗 | HP 扣除保留当前或最大生命基准、非致死下限及显式护盾消耗。HP 设置使用独立的操作类型。直接治疗保留既有读数，并支持固定量、目标已损失生命和复合值。状态治疗附带施加、叠加、回合、解除或受击时机。每层治疗仅接受紧邻的明确层数读取和单次层数乘积。 |
| 能量与战技点 | 独立普通能量支持点数及上限比例的加减与设置，保留设置零。受击回能沿用三因子公式。战技点库存与上限操作均要求普通团队资源的任务及有效量。 |
| 防护与伤害 | 次数屏障通过阻挡标记及受击后消耗识别。战甲通过受击监听和已施加状态的固定负层数识别。均分伤害保留人数分摊前的总倍率。转移保留原承受者、接收方及转出比例。 |

定向解析沿用具体怪物的有效技能参数、受限的局部值和分支读数、Modifier 查找与实参绑定。状态回调在独立帧中读取声明的输入。本轮增加受限的属性比例加固定量，以及对已知目标计数构型保留分母的能力。被动入口确实装载的监听器可将效果归到提供该数值的被动技能。归属要求实际表达式读取该技能的参数。跨文件技能只跟随 Character Config 的明确 Ability 名称注册。护盾状态条件可以使用唯一注册的状态身份，局部定义仍用于证明状态生命周期。

中英文继续采用同一 V3 信息流。比例和缩放属性共用同一数值样式。资源值与条件、实际作用对象及结算时机同行排列。固定文案进入 Site Messages。相同状态、目标、条件和事实的重复周期读数在 UI 合并，生成数据保留原有路径记录。

## 代表绑定与配置来源

源路径以锁定的 TurnBasedGameData 仓库为基准。下表路径中的 Ability 文件位于 Config/ConfigAbility/Monster。

| 模板、怪物和技能 | 配置与公开事实 |
| --- | --- |
| 4064012 / 4064012 / 406401210 | Monster_W4_Serpent_01_Ability_IF.json 的 /AbilityList/0/OnStart/8 由注册被动装载 Controller。Controller 的 OnCreate 和带从属谓词的 OnListenCharacterCreate 将 SkillP04 的 45、0.005 传给 DebuffListener。监听器 /_CallbackList/1/CallbackConfig/0/SuccessTaskList/{0,1} 分别消费这两个输入。各持有者在同一条件下受到 45 ÷ 3 = 15 点削韧，且承受按原施法者生命上限算的 0.5% 真伤。伤害任务的 ByMaxHP / ByBaseDamage 与明确的 Caster 覆盖攻击者支持该缩放归属。 |
| 3025013 / 3025013 / 302501307 | Monster_W3_Sunday_00_IF_Ability.json 的 /AbilityList/9/OnStart/3 使用 Character 动态值 714822130 和 143322147 中可解的一臂，发布对自身的条件削韧 80。 |
| 3021042 / 3021042 / 302104201 | Monster_W2_ArgentiTotem_00_Ability_IF.json 的 /AbilityList/13/OnStart/{2,3} 从 Caster.MaxHP 读取基准，Skill01 生效参数 0.15、0.25 经 MDF_ShowValue 传向 Shield Modifier，其创建回调用实际持有者初始化。条件检查已注册状态 230240131，两臂的实际护盾承受者都是自身。 |
| 8015030 / 8015030 / 801503010 | Monster_W5_AsatPramad_00_Ability.json 的 /AbilityList/48/OnStart/20/SuccessTaskList/1 对我方使用固定最大生命比例 1，保留条件生命扣除。同一技能已有的攻击倍率独立保留。 |
| 2004020 / 2004020 / 200402002 | Monster_W2_Yanqing_00_Ability.json 的 /AbilityList/5/OnStart/8 使用 Skill02 的 0.1。自身扣除 10% 生命上限，最低保留 1 点生命。 |
| 8012200 / 8012200 / 801220002 | Monster_W2_HuanlongPart_00_Ability.json 的 /AbilityList/0/OnStart/1 两臂均施加 Heal Modifier。/GlobalModifiers/Monster_W2_HuanlongPart_00_Heal/_CallbackList/0/CallbackConfig/0/SuccessTaskList/1 使用 PassiveSkill02 的 0.5，按施法者生命上限对持有者周期治疗。实际持有者为自身。 |
| 1004020 / 1004020 / 100402003 | Monster_W1_Gepard_00_Ability.json 的 /AbilityList/9/OnStart/2 给其他敌方单位施加屏障。定义的 Count=1、BlockDamageExcludeDot、OnAfterBeingAttacked 阻挡检查和计数消耗共同确立一次抵挡。 |
| 4013010 / 4013010 / 401301006 | Monster_W4_Claymore_00_Ability.json 的 /AbilityList/11/OnStart/4 装载战甲控制器。控制器在 OnAfterBeingAttacked 检查层数并重新施加同一个护甲，定义的 LayerAddWhenStack 为 −1。发布每次消耗一层。 |
| 4014012 / 4014012 / 401401210 | Monster_W4_Nikadory_00_Ability.json 的 /AbilityList/13/OnStart/{5,9,10,12} 用未筛选的 AllLightTeam 计数，并对同一敌对玩家队伍的 AllEnemy 施加伤害。普通分子的有效 Skill06 参数为 14。公开条件下的总攻击倍率 1,400%，按实际人数均分。 |
| 5012020 / 5012020 / 501202002 | Monster_W2_Beast01_05_Ability.json 的 /AbilityList/4/OnStart/2 对选中的敌方单位施加忠勇。MMonster_W2_Beast01_05_Boss 的 OnBeforeBeingHitAll 使用自留 0、转出 1，接收方 Caster 为治安忠犬。发布向自身转移 100%，保留受击条件。 |
| 3002021 / 3002021 / 300202102 | Monster_W1_Mecha01_03_Ability.json 的 /AbilityList/5/OnStart/12 对 Skill02 的有效值 1 求 0 − 1，通过普通队伍资源操作扣除我方 1 点战技点。 |
| 5014030 / 5014030 / 501403006 | Monster_W5_Painter_00_Ability.json 的 /AbilityList/15/OnStart/0/SuccessTaskList/2 在特定分支明确将队伍战技点设为 0。定量事实保留该分支的条件限定。 |

## 覆盖与审计

两种语言各有 11,975 个可达绑定。数值详情从 5,854 增至 5,997。共有 305 个绑定包含资源事实，其中 225 个带直接资源字段。状态记录由 1,668 增至 1,760，结构化状态存在性条件由 69 增至 73。逐绑定比较确认既有直接伤害、弹射、受击回能、普通概率与状态属性、初始期限、周期伤害、层数、直接治疗和独立能量的数值及目标一致。UI 合并 4 条重复的周期治疗读数，继续省略 341 个值为 1 的默认层数读数。

| 操作 | 原始候选 | 进入有界遍历 | 输入与目标可读 | 语义可解 | 发布 | 技术性或其他未闭合 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| DamageStance | 279 | 151 | 45 | 10 | 10 | 35 技术性，141 有未闭合路径 |
| ReduceStanceRatio | 10 | 10 | 10 | 0 | 0 | 比例基准未知 |
| InitShield | 13 | 13 | 1 | 1 | 1 | 13 有未闭合路径 |
| LoseHPByRatio | 242 | 187 | 168 | 158 | 158 | 29 有未闭合路径 |
| LoseHP | 28 | 1 | 0 | 0 | 0 | 运行时数值或路径归属 |
| SetHP | 51 | 19 | 11 | 0 | 0 | 19 个当前遍历输入属于隐式阶段或技术机制 |
| HealHP | 260 | 189 | 74 | 76 | 76 | 64 个既有直接治疗，新增 6 个叠加、4 个回合、2 个受击治疗绑定 |
| 独立普通能量设置 | 11 | 10 | 0 | 0 | 0 | 普通量表或具体绑定归属未确立 |
| ModifySPNew 加减 | 244 | 205 | 148 | 41 | 4 | 新增 2 个回复、2 个扣除绑定，既有 74 个独立能量绑定另计 |
| ModifyTeamBoostPoint | 124 | 97 | 79 | 79 | 59 | 24 个增加、30 个减少、5 个设置 |
| 次数抵挡 | — | 22 | — | 20 | 20 | 两个候选缺少可判断的计数 |
| 战甲层数消耗 | — | 14 | — | 14 | 14 | 有效上限未闭合 |
| 按人数分摊伤害 | — | 23 | — | 23 | 23 | 有明确分母的构型按绑定去重 |
| HitDamageSplit | 4 | 4 | 4 | 4 | 4 | 转出与自留比例合计为 1 |

原始候选来自当前绑定的词法任务和已关联 Modifier 中的原始任务，口径以 [复算脚本](scripts/phase4-coverage.ts) 为准。同一绑定的不同分支可同时含已发布和未闭合的操作。输入阶段统计统一资源遍历中可读的目标和已配置数值，直接治疗沿用另一个既有入口。次数、防护和分摊类别由配置关系识别，缺少可直接计数的单一原始任务类型。统计用于审核数据变更。

生成 Manifest 84 后，用脚本的 capture 模式写入工作缓存中的双语快照，再用 Manifest 85 复算覆盖和逐绑定差异。

~~~powershell
pnpm exec tsx docs/enemy-skill-details/v4-numeric-facts-audit/scripts/phase4-coverage.ts capture node_modules/hsr-phase4-baseline.json
pnpm exec tsx docs/enemy-skill-details/v4-numeric-facts-audit/scripts/phase4-coverage.ts compare node_modules/hsr-phase4-baseline.json node_modules/hsr-phase4-coverage.json
~~~

## 语义边界与 Final Review

- 406401211 的 1440 × 剩余计数 ÷ 48 依赖在场状态，403501007 的原始 99,999 位于绕过韧性保护的自削清空路径，远超该单位的基础韧性。两者均留在构建诊断。ResetStance 等未给出独立数值的任务保留原机制。比例削韧的实际数据缺少已证实基准。
- 当前锁定数据没有通过生产发布门槛的普通能量设置和清晰的生命设置绑定。旧 ModifySP 设置和新点数、上限比例设置，以及 HP 独立设置通过合成测试验证。继续核查普通角色持有者与剧情回调的有效归属。BattleEvent 60030、60031、特殊终结技及 DirtyCount=999 留在构建边界。
- 拂晓 HOT 定义存在，但有效调用在 BattleEvent 资源，数值及当前页面的具体绑定未闭合。当前发布的周期治疗来自另一条有明确状态和静态系数的配置。固定及复合直接治疗通过合成用例验证。
- 401401211 的相关战甲控制器未在该页面被动入口证明，401301006 的消耗有独立证据。战甲归零效果、上限及各类恢复规则应一起复查。401301004 的分摊总分子依赖吸收召唤物的数量。当前只发布能证明静态总分子的均分输入。
- 复查现有的 FT 特殊分支识别、有效层数冲突与 DoT 固定槽。它们仍沿用各自已证实的发布边界。

## 验证与提交

- 已通过定向 Vitest 和 SSR、TypeScript 与 Svelte 检查、数据同步、2,865 个产物的完整数据校验、双语结构比较及逐绑定覆盖比对。
- 全量 Vitest 首轮在 Windows 受限环境内有 8 项 fixture 失败。允许创建目录联接和临时 Git checkout 后，全量 107 个测试文件、1,403 项通过。
- 生产构建完成。受限环境下 Vite 预览与回环静态服务未达到就绪状态。允许本地浏览器验证后，用 `python -m http.server 15184 --bind 127.0.0.1 --directory build` 提供同一生产构建。实体页面和两个客户端入口均返回 HTTP 200，相关 Playwright 桌面与移动 Chromium 共 50 项通过。
- 变更文件的 Prettier、ESLint 及 `git diff --check` 通过。网站功能提交与报告提交分别落在本地 develop。结束时两个上游仓库的提交和工作树状态与基线相同。

| 本地提交 | 内容 |
| --- | --- |
| `9c0dfa9` | `feat(enemy): publish scoped resource and damage facts` |
| 报告所在提交 | `docs(enemy): report V4 phase 4 implementation` |
