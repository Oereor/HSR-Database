
# 4.8 游戏标签来源审计

基线为 `upstream.lock.json` 中的 TurnBasedGameData 提交
`1d1c113d09a6087123687227eb37ebff699fff5f`，数据版本
`OSPRODWin4.8.0_D17719561_A17631793_L17631793`。英文和简中分别使用该提交的
`TextMapEN` 和 `TextMapCHS`。4.7 对照使用
`957e082a26122ad5a9f41d7b7746a363c7fcef25`。

## 已修复

| 界面 | 权威来源与结果 | 缺失处理 |
| --- | --- | --- |
| 角色、加强形态、LD、忆灵和特殊技能的效果徽标 | `AvatarSkillConfig`、`AvatarSkillConfigLD`、`AvatarServantSkillConfig` 的 `SkillTag`。在领域层保留各级引用，投影时用当前 TextMap 解析。`SkillEffect` 继续决定语义 code。 | `MazeAttack` 可以在缺字段、空值或已知未收录引用 `16752756560315677817` 时使用双语站点文案。新的可见缺文需要审计。未知语义 code 有官方文本时使用该文本，缺文时显示原 code 并记录诊断。 |
| 仓库技 | `AvatarGlobalBuffConfig.SkillTag` 供应徽标，关联技能的 `SkillTypeDesc` 供应类别。4.8 的三条仓库技共用 `12601813654230214900`。 | 沿用已有语义绑定和附属变体关系。 |
| 技能卡标题、等级控件和养成树引用的类别名称 | `SkillTypeDesc` 供应可对应到同一官方类别的卡片标题，覆盖命途权能、先天行迹及其他已有类别。 | 多个不同引用或缺少可用文案时使用现有站点类别名。分类与进度来自原有结构字段和关系。 |
| 遗器图鉴部件、角色配装主属性建议、玩家遗器卡 | 六个槽位以 `RelicBaseType.Type` 为键，共用 `BaseTypeText` 解析结果。缺少部件名时也用同一部位名称拼接。 | 生成时校验六个部位齐全且非空。未知部位控件沿用现有不可用提示。 |
| 角色及光锥基础属性、玩家面板、敌方属性与技能事实、终局敌人卡 | `AvatarPropertyConfig.PropertyName` 供应同义属性名。覆盖生命、攻击、防御、速度、能量上限、基础生命/攻击/防御、效果命中/抵抗、暴击率/伤害、欢愉度。 | 字典中已绑定的属性必须有对应语言的非空文案。 |
| 敌方技能事实中的元素名 | `DamageType.DamageTypeName`，`Thunder` 仍归一为 `Lightning`。 | 元素增减益及伤害模板继续用站点消息格式化。 |
| 白厄、银狼 LV.999 的特殊能量上限 | `AvatarStatusConfig.StatusName`，对应状态 `100140810`（火种溢出）和 `10015062`（隐藏分）。两条状态的说明都把名称绑定到同一特殊资源。 | 正常和缺文情形都使用原站点数值格式。已绑定的名称缺文时记录诊断并使用同语言站点名称。 |
| 有明确 ID 的敌方状态缺名称 | `MonsterStatusConfig.StatusName` 仍是名称来源。投影现在也记录有状态 ID 但缺少名称引用的情况。 | 继续使用现有的状态显示降级。 |

共享字典记录于各语言的 `catalogs/game-labels.json`。生成清单 schema 89 要求两份产物存在，
构建输入校验检查两份字典中的键集和非空标签，完整数据校验与对应 TextMap 重新核对。

## 4.8 样本与 fallback

- `Support`、`12601813654230214900` 在 4.7 EN 为 `Support`，在 4.8 EN 为 `Assist`，两版 CHS 均为「辅助」。4.8 普通表有 67 个不同技能 ID，忆灵表有 23 个，LD 普通技能表另有 2 个。
- `121309` 保留 `Enhance`，官方标签为 `Cancel` /「取消」。`AvatarSkillConfigLD` 的 `101509` 同样保留 `Enhance`，标签为 `End` /「结束」。两者在两种语言的详情页均隐藏。
- 4.8 两种语言各有 30 条可见技能等级使用 `MazeAttack` fallback。该引用可以在未来发版中补齐，届时会直接使用官方文字。未归入技能卡的 `MazeNormal` 仍按原规则排除。
- `data/audit/latest.json` 的 `localeAudits.<locale>.skillTags` 记录表、技能 ID、等级、引用、状态、可见性和实际 fallback；同时记录隐藏技能从上游解析出的标签。常规可用引用由 TextResolver 的健康记录覆盖。无字段、源字段为空、TextMap 空值和未收录引用可分别追踪。

## 已有正确实现

- 敌方技能的 `MonsterSkillConfig.SkillTypeDesc` 与 `SkillTag` 继续采用 Hash→code 映射，显示标签独立解析 TextMap。
- 角色及光锥命途用 `AvatarBaseType.BaseTypeText`，角色和敌人已投影的元素、弱点和抗性行使用 `DamageType.DamageTypeName`。目录筛选沿用已投影名称。
- 遗器词条用 `AvatarPropertyConfig.PropertyNameRelic`（缺少该字段时取 `PropertyName`），行迹属性用 `PropertyNameSkillTree`。玩家已有词条和配装属性继续用这套来源。
- 技能的特殊资源消耗沿用 `SkillNeed` 与参数列表，特殊能量类型和上限沿用 `AvatarUltraSkillConfig.UltraSkillType` 与 `AvatarConfig.SPNeed`。敌方状态和条件的官方名称沿用 `MonsterStatusConfig.StatusName`。

## 有意保留的站点文案

- `MonsterStatusResistanceType` 只提供状态抗性代码和图标。这些代码的抗性名称仍使用站点词表。TextMap 中分散出现的同名短语缺少与该表的引用关系。`MonsterDamageResistanceType.Resistance` 的 CHS 是“抗性较高”一类提示，当前列表需要的是元素名称。
- 黄泉、飞霄、遐蝶、昔涟和阿哈的能量上限沿用站点模板。上游已核对的 `UltraSkillUse` 是能量不足提示，`SkillNeed` 是消费文案，聚合上限面板需要的是独立资源名称。遐蝶的上限仍由战斗计算，静态页面继续使用动态上限占位。
- 敌方合成数值事实中的基础速度、最大生命、全属性抗性、韧性、伤害增减、控制和无状态 ID 的持续伤害名称仍保留其站点上下文。对应通用字段不足以表达这些限定或聚合语义。
- 导航、ARIA、搜索与目录类别、套装分组、终局节点和状态、操作提示、单位、数字格式，以及训练和技能说明的站点模板按原用途保留。


## 校验记录

- 锁定 4.8 快照后运行 `pnpm data:sync`，并完成中英文结构、技能配置、搜索产物和本地化诊断校验。
- `pnpm ci:validate` 通过，包含 `pnpm check`、`pnpm lint`、112 个单测文件中的 1422 项测试、生产构建、资源引用闭包和 2304 个静态页面的路由检查。Windows 本地 Git 和目录联接测试在沙箱外运行，单测并发设为 4。
- Playwright 使用本地构建运行 CI smoke 和桌面、移动端相关 E2E，281 项通过。移动端按既有测试逻辑跳过两项与视口无关的敌方标签检查，桌面端执行了两项检查。
