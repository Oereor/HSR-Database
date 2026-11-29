# 直接召唤目标共享生命值审阅

本表基于 TurnBasedGameData v4.7.0 和 Phase 3 生成审计。每项对应一个模式中的一对具体 MonsterID，数量按预置召唤者 occurrence 与直接目标计。2026-11-28 可进入的赛期排在前面。表内有 92 项，覆盖 237 条 occurrence 与目标关系，其中 6 条为沿用既有护栏的共享关系。

## Phase 4 人工结论与站内结果

用户在游戏中核对了以下生命池关系。具体 ID 和关卡位置仍见下方 Phase 3 审阅表。站内解析只使用可静态核对的配置证据。

| 召唤者和直接目标 | 玩家确认 | 配置证据与站内结果 |
| --- | --- | --- |
| 奇想林中的蕉研组、心蕉如火的猴把戏 → 四名蕉研组成员 | 共享 | 共享操作使用暗方列表和 CustomValue 标记筛选。普通版可绑定部分具体生成，AS 还缺生成值。筛选标记缺少具体静态绑定，HP 为未知。 |
| 昔在、今在、永在的剧目 → 三个剧目成员 | 共享 | 入场任务经三个标记筛选。现有护栏继续验证操作、范围及生成任务，站内为共享。 |
| 颁赐者，千军首，天谴之矛 → 蛮神，疯王，纷争的化身 | 共享 | `SummonID0` 绑定 `4014012`，共享筛选使用 UniqueID `401401` 或具体 ID `9004112`。站内保留该关系的未知状态。独立 `SummonID1` 的 `4012060` 仍按配置计算。 |
| 「齐响诗班」神主日、万籁齐响的指挥家 → 旧梦的回声 | 共享 | 入场或叠层回调先按同一 CustomValue 生成，再使用 `CasterSummonedMinions`。该读取缺少具体值，站内 HP 为未知。 |
| 业火焚心的影将军 → 蛊言妄念的蚀心兽 | 共享 | 四个生成分支使用 `203302200`，直接声明使用 `2033022`。未找到两者的显式映射，站内 HP 为未知。 |
| 火花大会、万众瞩目的超偶像 → 1 号及 2 号输出端 | 共享 | 前两个生成槽先于 `DefineHPSharedGroup`，共享操作使用 `CasterSummonedMinions`。槽值缺少具体绑定，站内 HP 为未知。 |
| 火花大会、万众瞩目的超偶像 → 直播小助手、攻击性阅读物、摇滚狂徒 | 独立 | 另有后续生成槽，但同样缺少槽到 Variant 的值。当前静态配置无法把上述目标排除出先行生成候选，站内 HP 为未知。 |
| 迷惘之渊的裁定者 → 雉形、犬形、翼蛇形 | 第二阶段的召唤共享 | 共享选择器依赖阶段及当时队伍成员。站内的一层关系保留未知 HP。 |

## Phase 3 审阅记录

下表保留发起审阅时的状态。玩家确认以本页的 Phase 4 结论为准。

| Review ID | 模式 | 召唤者 | 直接目标 | 当前 HP | 待核内容 | 出现次数 | 用户判断 |
| --- | --- | --- | --- | --- | --- | ---: | --- |
| MOC-3004020-3002011 | MoC | 奇想林中的蕉研组 `3004020` | 蕉研组的助蕉 `3002011` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [11](#moc-3004020-3002011) |  |
| MOC-3004020-3002021 | MoC | 奇想林中的蕉研组 `3004020` | 蕉研组的财富蕉师 `3002021` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [11](#moc-3004020-3002021) |  |
| MOC-3004020-3002041 | MoC | 奇想林中的蕉研组 `3004020` | 蕉研组的筑梦蕉师 `3002041` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [11](#moc-3004020-3002041) |  |
| MOC-3004020-3003013 | MoC | 奇想林中的蕉研组 `3004020` | 蕉研组的谐乐蕉师 `3003013` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [11](#moc-3004020-3003013) |  |
| AA-3004020-3002011 | AA | 奇想林中的蕉研组 `3004020` | 蕉研组的助蕉 `3002011` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [2](#aa-3004020-3002011) |  |
| AA-3004020-3002021 | AA | 奇想林中的蕉研组 `3004020` | 蕉研组的财富蕉师 `3002021` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [2](#aa-3004020-3002021) |  |
| AA-3004020-3002041 | AA | 奇想林中的蕉研组 `3004020` | 蕉研组的筑梦蕉师 `3002041` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [2](#aa-3004020-3002041) |  |
| AA-3004020-3003013 | AA | 奇想林中的蕉研组 `3004020` | 蕉研组的谐乐蕉师 `3003013` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [2](#aa-3004020-3003013) |  |
| MOC-3004012-3003031 | MoC | 昔在、今在、永在的剧目 `3004012` | 「身陷樊笼的往昔」 `3003031` | shared | 沿用既有受检规则，成员标记来自入场任务 | [1](#moc-3004012-3003031) |  |
| MOC-3004012-3003041 | MoC | 昔在、今在、永在的剧目 `3004012` | 「同音共律的来日」 `3003041` | shared | 沿用既有受检规则，成员标记来自入场任务 | [1](#moc-3004012-3003041) |  |
| MOC-3004012-3003051 | MoC | 昔在、今在、永在的剧目 `3004012` | 「醉于盛会的此刻」 `3003051` | shared | 沿用既有受检规则，成员标记来自入场任务 | [1](#moc-3004012-3003051) |  |
| MOC-4014020-4014012 | MoC | 颁赐者，千军首，天谴之矛 `4014020` | 蛮神，疯王，纷争的化身 `4014012` | unresolved | 天谴之矛的具名筛选器缺少该具体 Variant 的匹配证据 | [6](#moc-4014020-4014012) |  |
| MOC-5014010-5012070 | MoC | 火花大会@Official `5014010` | 1号输出端 `5012070` | unresolved | 共享组按当时已生成的实体取成员 | [5](#moc-5014010-5012070) |  |
| MOC-5014010-5012080 | MoC | 火花大会@Official `5014010` | 2号输出端 `5012080` | unresolved | 共享组按当时已生成的实体取成员 | [5](#moc-5014010-5012080) |  |
| MOC-5014010-5014011 | MoC | 火花大会@Official `5014010` | 直播小助手 `5014011` | unresolved | 共享组按当时已生成的实体取成员 | [5](#moc-5014010-5014011) |  |
| MOC-5014010-501203102 | MoC | 火花大会@Official `5014010` | 攻击性阅读物 `501203102` | unresolved | 共享组按当时已生成的实体取成员 | [5](#moc-5014010-501203102) |  |
| MOC-5014010-501203103 | MoC | 火花大会@Official `5014010` | 攻击性阅读物 `501203103` | unresolved | 共享组按当时已生成的实体取成员 | [5](#moc-5014010-501203103) |  |
| AA-3004012-3003031 | AA | 昔在、今在、永在的剧目 `3004012` | 「身陷樊笼的往昔」 `3003031` | shared | 沿用既有受检规则，成员标记来自入场任务 | [1](#aa-3004012-3003031) |  |
| AA-3004012-3003041 | AA | 昔在、今在、永在的剧目 `3004012` | 「同音共律的来日」 `3003041` | shared | 沿用既有受检规则，成员标记来自入场任务 | [1](#aa-3004012-3003041) |  |
| AA-3004012-3003051 | AA | 昔在、今在、永在的剧目 `3004012` | 「醉于盛会的此刻」 `3003051` | shared | 沿用既有受检规则，成员标记来自入场任务 | [1](#aa-3004012-3003051) |  |
| AA-3025016-3022010 | AA | 「齐响诗班」神主日 `3025016` | 旧梦的回声 `3022010` | unresolved | 共享组按当时已生成的实体取成员 | [2](#aa-3025016-3022010) |  |
| AA-4014020-4014012 | AA | 颁赐者，千军首，天谴之矛 `4014020` | 蛮神，疯王，纷争的化身 `4014012` | unresolved | 天谴之矛的具名筛选器缺少该具体 Variant 的匹配证据 | [1](#aa-4014020-4014012) |  |
| AA-5014010-5012070 | AA | 火花大会@Official `5014010` | 1号输出端 `5012070` | unresolved | 共享组按当时已生成的实体取成员 | [3](#aa-5014010-5012070) |  |
| AA-5014010-5012080 | AA | 火花大会@Official `5014010` | 2号输出端 `5012080` | unresolved | 共享组按当时已生成的实体取成员 | [3](#aa-5014010-5012080) |  |
| AA-5014010-5014011 | AA | 火花大会@Official `5014010` | 直播小助手 `5014011` | unresolved | 共享组按当时已生成的实体取成员 | [3](#aa-5014010-5014011) |  |
| AA-5014010-501203102 | AA | 火花大会@Official `5014010` | 攻击性阅读物 `501203102` | unresolved | 共享组按当时已生成的实体取成员 | [3](#aa-5014010-501203102) |  |
| AA-5014010-501203103 | AA | 火花大会@Official `5014010` | 攻击性阅读物 `501203103` | unresolved | 共享组按当时已生成的实体取成员 | [3](#aa-5014010-501203103) |  |
| AA-501401003-5012070 | AA | 火花大会@Official `501401003` | 1号输出端 `5012070` | unresolved | 共享组按当时已生成的实体取成员 | [1](#aa-501401003-5012070) |  |
| AA-501401003-5012080 | AA | 火花大会@Official `501401003` | 2号输出端 `5012080` | unresolved | 共享组按当时已生成的实体取成员 | [1](#aa-501401003-5012080) |  |
| AA-501401003-5014011 | AA | 火花大会@Official `501401003` | 直播小助手 `5014011` | unresolved | 共享组按当时已生成的实体取成员 | [1](#aa-501401003-5014011) |  |
| AA-501401003-501203102 | AA | 火花大会@Official `501401003` | 攻击性阅读物 `501203102` | unresolved | 共享组按当时已生成的实体取成员 | [1](#aa-501401003-501203102) |  |
| AA-501401003-501203103 | AA | 火花大会@Official `501401003` | 攻击性阅读物 `501203103` | unresolved | 共享组按当时已生成的实体取成员 | [1](#aa-501401003-501203103) |  |
| AS-203501201-2033022 | AS | 业火焚心的影将军 `203501201` | 蛊言妄念的蚀心兽 `2033022` | unresolved | 共享组读取暗方在场实体，生成 ID 与声明 ID 待映射 | [3](#as-203501201-2033022) |  |
| AS-203501202-2033022 | AS | 业火焚心的影将军 `203501202` | 蛊言妄念的蚀心兽 `2033022` | unresolved | 共享组读取暗方在场实体，生成 ID 与声明 ID 待映射 | [3](#as-203501202-2033022) |  |
| AS-203501203-2033022 | AS | 业火焚心的影将军 `203501203` | 蛊言妄念的蚀心兽 `2033022` | unresolved | 共享组读取暗方在场实体，生成 ID 与声明 ID 待映射 | [3](#as-203501203-2033022) |  |
| AS-203501204-2033022 | AS | 业火焚心的影将军 `203501204` | 蛊言妄念的蚀心兽 `2033022` | unresolved | 共享组读取暗方在场实体，生成 ID 与声明 ID 待映射 | [3](#as-203501204-2033022) |  |
| AS-300402101-3002012 | AS | 心蕉如火的猴把戏 `300402101` | 蕉研组的助蕉 `3002012` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [3](#as-300402101-3002012) |  |
| AS-300402101-3002022 | AS | 心蕉如火的猴把戏 `300402101` | 蕉研组的财富蕉师 `3002022` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [3](#as-300402101-3002022) |  |
| AS-300402101-3002042 | AS | 心蕉如火的猴把戏 `300402101` | 蕉研组的筑梦蕉师 `3002042` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [3](#as-300402101-3002042) |  |
| AS-300402101-3003015 | AS | 心蕉如火的猴把戏 `300402101` | 蕉研组的谐乐蕉师 `3003015` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [3](#as-300402101-3003015) |  |
| AS-300402102-3002012 | AS | 心蕉如火的猴把戏 `300402102` | 蕉研组的助蕉 `3002012` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [3](#as-300402102-3002012) |  |
| AS-300402102-3002022 | AS | 心蕉如火的猴把戏 `300402102` | 蕉研组的财富蕉师 `3002022` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [3](#as-300402102-3002022) |  |
| AS-300402102-3002042 | AS | 心蕉如火的猴把戏 `300402102` | 蕉研组的筑梦蕉师 `3002042` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [3](#as-300402102-3002042) |  |
| AS-300402102-3003015 | AS | 心蕉如火的猴把戏 `300402102` | 蕉研组的谐乐蕉师 `3003015` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [3](#as-300402102-3003015) |  |
| AS-300402103-3002012 | AS | 心蕉如火的猴把戏 `300402103` | 蕉研组的助蕉 `3002012` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [3](#as-300402103-3002012) |  |
| AS-300402103-3002022 | AS | 心蕉如火的猴把戏 `300402103` | 蕉研组的财富蕉师 `3002022` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [3](#as-300402103-3002022) |  |
| AS-300402103-3002042 | AS | 心蕉如火的猴把戏 `300402103` | 蕉研组的筑梦蕉师 `3002042` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [3](#as-300402103-3002042) |  |
| AS-300402103-3003015 | AS | 心蕉如火的猴把戏 `300402103` | 蕉研组的谐乐蕉师 `3003015` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [3](#as-300402103-3003015) |  |
| AS-300402104-3002012 | AS | 心蕉如火的猴把戏 `300402104` | 蕉研组的助蕉 `3002012` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [4](#as-300402104-3002012) |  |
| AS-300402104-3002022 | AS | 心蕉如火的猴把戏 `300402104` | 蕉研组的财富蕉师 `3002022` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [4](#as-300402104-3002022) |  |
| AS-300402104-3002042 | AS | 心蕉如火的猴把戏 `300402104` | 蕉研组的筑梦蕉师 `3002042` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [4](#as-300402104-3002042) |  |
| AS-300402104-3003015 | AS | 心蕉如火的猴把戏 `300402104` | 蕉研组的谐乐蕉师 `3003015` | unresolved | 共享组经运行时列表筛选，具体成员待核 | [4](#as-300402104-3003015) |  |
| AS-302501301-3022011 | AS | 万籁齐响的指挥家 `302501301` | 旧梦的回声 `3022011` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-302501301-3022011) |  |
| AS-302501302-3022011 | AS | 万籁齐响的指挥家 `302501302` | 旧梦的回声 `3022011` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-302501302-3022011) |  |
| AS-302501303-3022011 | AS | 万籁齐响的指挥家 `302501303` | 旧梦的回声 `3022011` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-302501303-3022011) |  |
| AS-302501304-3022011 | AS | 万籁齐响的指挥家 `302501304` | 旧梦的回声 `3022011` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-302501304-3022011) |  |
| AS-406401201-406201002 | AS | 迷惘之渊的裁定者 `406401201` | 金血忆灵•雉形 `406201002` | unresolved | 共享任务所在阶段或其选择器成员待核 | [2](#as-406401201-406201002) |  |
| AS-406401201-406201007 | AS | 迷惘之渊的裁定者 `406401201` | 金血忆灵•雉形 `406201007` | unresolved | 共享任务所在阶段或其选择器成员待核 | [2](#as-406401201-406201007) |  |
| AS-406401201-406202002 | AS | 迷惘之渊的裁定者 `406401201` | 金血忆灵•犬形 `406202002` | unresolved | 共享任务所在阶段或其选择器成员待核 | [2](#as-406401201-406202002) |  |
| AS-406401201-406301003 | AS | 迷惘之渊的裁定者 `406401201` | 金血忆灵•翼蛇形 `406301003` | unresolved | 共享任务所在阶段或其选择器成员待核 | [2](#as-406401201-406301003) |  |
| AS-406401202-406201003 | AS | 迷惘之渊的裁定者 `406401202` | 金血忆灵•雉形 `406201003` | unresolved | 共享任务所在阶段或其选择器成员待核 | [2](#as-406401202-406201003) |  |
| AS-406401202-406201008 | AS | 迷惘之渊的裁定者 `406401202` | 金血忆灵•雉形 `406201008` | unresolved | 共享任务所在阶段或其选择器成员待核 | [2](#as-406401202-406201008) |  |
| AS-406401202-406202003 | AS | 迷惘之渊的裁定者 `406401202` | 金血忆灵•犬形 `406202003` | unresolved | 共享任务所在阶段或其选择器成员待核 | [2](#as-406401202-406202003) |  |
| AS-406401202-406301004 | AS | 迷惘之渊的裁定者 `406401202` | 金血忆灵•翼蛇形 `406301004` | unresolved | 共享任务所在阶段或其选择器成员待核 | [2](#as-406401202-406301004) |  |
| AS-406401203-406201004 | AS | 迷惘之渊的裁定者 `406401203` | 金血忆灵•雉形 `406201004` | unresolved | 共享任务所在阶段或其选择器成员待核 | [2](#as-406401203-406201004) |  |
| AS-406401203-406201009 | AS | 迷惘之渊的裁定者 `406401203` | 金血忆灵•雉形 `406201009` | unresolved | 共享任务所在阶段或其选择器成员待核 | [2](#as-406401203-406201009) |  |
| AS-406401203-406202004 | AS | 迷惘之渊的裁定者 `406401203` | 金血忆灵•犬形 `406202004` | unresolved | 共享任务所在阶段或其选择器成员待核 | [2](#as-406401203-406202004) |  |
| AS-406401203-406301005 | AS | 迷惘之渊的裁定者 `406401203` | 金血忆灵•翼蛇形 `406301005` | unresolved | 共享任务所在阶段或其选择器成员待核 | [2](#as-406401203-406301005) |  |
| AS-406401204-406201005 | AS | 迷惘之渊的裁定者 `406401204` | 金血忆灵•雉形 `406201005` | unresolved | 共享任务所在阶段或其选择器成员待核 | [2](#as-406401204-406201005) |  |
| AS-406401204-406201010 | AS | 迷惘之渊的裁定者 `406401204` | 金血忆灵•雉形 `406201010` | unresolved | 共享任务所在阶段或其选择器成员待核 | [2](#as-406401204-406201010) |  |
| AS-406401204-406202005 | AS | 迷惘之渊的裁定者 `406401204` | 金血忆灵•犬形 `406202005` | unresolved | 共享任务所在阶段或其选择器成员待核 | [2](#as-406401204-406202005) |  |
| AS-406401204-406301006 | AS | 迷惘之渊的裁定者 `406401204` | 金血忆灵•翼蛇形 `406301006` | unresolved | 共享任务所在阶段或其选择器成员待核 | [2](#as-406401204-406301006) |  |
| AS-501401401-501203107 | AS | 万众瞩目的超偶像 `501401401` | 攻击性阅读物 `501203107` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-501401401-501203107) |  |
| AS-501401401-501207101 | AS | 万众瞩目的超偶像 `501401401` | 1号输出端 `501207101` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-501401401-501207101) |  |
| AS-501401401-501208101 | AS | 万众瞩目的超偶像 `501401401` | 2号输出端 `501208101` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-501401401-501208101) |  |
| AS-501401401-501301003 | AS | 万众瞩目的超偶像 `501401401` | 摇滚狂徒 `501301003` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-501401401-501301003) |  |
| AS-501401401-501401103 | AS | 万众瞩目的超偶像 `501401401` | 直播小助手 `501401103` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-501401401-501401103) |  |
| AS-501401402-501203108 | AS | 万众瞩目的超偶像 `501401402` | 攻击性阅读物 `501203108` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-501401402-501203108) |  |
| AS-501401402-501207102 | AS | 万众瞩目的超偶像 `501401402` | 1号输出端 `501207102` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-501401402-501207102) |  |
| AS-501401402-501208102 | AS | 万众瞩目的超偶像 `501401402` | 2号输出端 `501208102` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-501401402-501208102) |  |
| AS-501401402-501301003 | AS | 万众瞩目的超偶像 `501401402` | 摇滚狂徒 `501301003` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-501401402-501301003) |  |
| AS-501401402-501401104 | AS | 万众瞩目的超偶像 `501401402` | 直播小助手 `501401104` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-501401402-501401104) |  |
| AS-501401403-501203109 | AS | 万众瞩目的超偶像 `501401403` | 攻击性阅读物 `501203109` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-501401403-501203109) |  |
| AS-501401403-501207103 | AS | 万众瞩目的超偶像 `501401403` | 1号输出端 `501207103` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-501401403-501207103) |  |
| AS-501401403-501208103 | AS | 万众瞩目的超偶像 `501401403` | 2号输出端 `501208103` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-501401403-501208103) |  |
| AS-501401403-501301003 | AS | 万众瞩目的超偶像 `501401403` | 摇滚狂徒 `501301003` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-501401403-501301003) |  |
| AS-501401403-501401105 | AS | 万众瞩目的超偶像 `501401403` | 直播小助手 `501401105` | unresolved | 共享组按当时已生成的实体取成员 | [1](#as-501401403-501401105) |  |
| AS-501401404-501203110 | AS | 万众瞩目的超偶像 `501401404` | 攻击性阅读物 `501203110` | unresolved | 共享组按当时已生成的实体取成员 | [2](#as-501401404-501203110) |  |
| AS-501401404-501207104 | AS | 万众瞩目的超偶像 `501401404` | 1号输出端 `501207104` | unresolved | 共享组按当时已生成的实体取成员 | [2](#as-501401404-501207104) |  |
| AS-501401404-501208104 | AS | 万众瞩目的超偶像 `501401404` | 2号输出端 `501208104` | unresolved | 共享组按当时已生成的实体取成员 | [2](#as-501401404-501208104) |  |
| AS-501401404-501301003 | AS | 万众瞩目的超偶像 `501401404` | 摇滚狂徒 `501301003` | unresolved | 共享组按当时已生成的实体取成员 | [2](#as-501401404-501301003) |  |
| AS-501401404-501401106 | AS | 万众瞩目的超偶像 `501401404` | 直播小助手 `501401106` | unresolved | 共享组按当时已生成的实体取成员 | [2](#as-501401404-501401106) |  |

## 赛期、位置与配置证据

位置格式为「关卡 ID、节点、StageID、波次、出怪组、站位」。固定波次省略出怪组。AA 连续出怪使用原始 WaveID。链接打开对应赛期和关卡。

### MOC-3004020-3002011

- [与梦共舞 1019](https://hsrarchive.cc/endgame/moc/1019/?encounter=3812#battle-2) `3812 / 2 / 30109122 / 2 / 1`
- [创世纷争 1021](https://hsrarchive.cc/endgame/moc/1021/?encounter=4011#battle-2) `4011 / 2 / 30111112 / 2 / 1`
- [出故乡记 1022](https://hsrarchive.cc/endgame/moc/1022/?encounter=4110#battle-2) `4110 / 2 / 30112102 / 2 / 1`
- [彼岸之息 1023](https://hsrarchive.cc/endgame/moc/1023/?encounter=4212#battle-2) `4212 / 2 / 30113122 / 2 / 1`
- [博徒困境 1025](https://hsrarchive.cc/endgame/moc/1025/?encounter=4405#battle-2) `4405 / 2 / 30115052 / 2 / 1`
- [博徒困境 1025](https://hsrarchive.cc/endgame/moc/1025/?encounter=4410#battle-2) `4410 / 2 / 30115102 / 2 / 1`
- [范畴错误 1027](https://hsrarchive.cc/endgame/moc/1027/?encounter=4611#battle-2) `4611 / 2 / 30117112 / 2 / 1`
- [网络谜踪 1030](https://hsrarchive.cc/endgame/moc/1030/?encounter=4911#battle-1) `4911 / 1 / 30120111 / 2 / 1`
- [演剧终焉 1031](https://hsrarchive.cc/endgame/moc/1031/?encounter=5010#battle-1) `5010 / 1 / 30121101 / 2 / 1`
- [学院怪谈 1033](https://hsrarchive.cc/endgame/moc/1033/?encounter=5210#battle-1) `5210 / 1 / 30123101 / 2 / 1`
- [物竞天择 1036](https://hsrarchive.cc/endgame/moc/1036/?encounter=5510#battle-1)（当前） `5510 / 1 / 30126101 / 2 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability.json#/AbilityList/6/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/0/CallbackConfig/8/TaskList/1`

### MOC-3004020-3002021

- [与梦共舞 1019](https://hsrarchive.cc/endgame/moc/1019/?encounter=3812#battle-2) `3812 / 2 / 30109122 / 2 / 1`
- [创世纷争 1021](https://hsrarchive.cc/endgame/moc/1021/?encounter=4011#battle-2) `4011 / 2 / 30111112 / 2 / 1`
- [出故乡记 1022](https://hsrarchive.cc/endgame/moc/1022/?encounter=4110#battle-2) `4110 / 2 / 30112102 / 2 / 1`
- [彼岸之息 1023](https://hsrarchive.cc/endgame/moc/1023/?encounter=4212#battle-2) `4212 / 2 / 30113122 / 2 / 1`
- [博徒困境 1025](https://hsrarchive.cc/endgame/moc/1025/?encounter=4405#battle-2) `4405 / 2 / 30115052 / 2 / 1`
- [博徒困境 1025](https://hsrarchive.cc/endgame/moc/1025/?encounter=4410#battle-2) `4410 / 2 / 30115102 / 2 / 1`
- [范畴错误 1027](https://hsrarchive.cc/endgame/moc/1027/?encounter=4611#battle-2) `4611 / 2 / 30117112 / 2 / 1`
- [网络谜踪 1030](https://hsrarchive.cc/endgame/moc/1030/?encounter=4911#battle-1) `4911 / 1 / 30120111 / 2 / 1`
- [演剧终焉 1031](https://hsrarchive.cc/endgame/moc/1031/?encounter=5010#battle-1) `5010 / 1 / 30121101 / 2 / 1`
- [学院怪谈 1033](https://hsrarchive.cc/endgame/moc/1033/?encounter=5210#battle-1) `5210 / 1 / 30123101 / 2 / 1`
- [物竞天择 1036](https://hsrarchive.cc/endgame/moc/1036/?encounter=5510#battle-1)（当前） `5510 / 1 / 30126101 / 2 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability.json#/AbilityList/6/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/0/CallbackConfig/8/TaskList/1`

### MOC-3004020-3002041

- [与梦共舞 1019](https://hsrarchive.cc/endgame/moc/1019/?encounter=3812#battle-2) `3812 / 2 / 30109122 / 2 / 1`
- [创世纷争 1021](https://hsrarchive.cc/endgame/moc/1021/?encounter=4011#battle-2) `4011 / 2 / 30111112 / 2 / 1`
- [出故乡记 1022](https://hsrarchive.cc/endgame/moc/1022/?encounter=4110#battle-2) `4110 / 2 / 30112102 / 2 / 1`
- [彼岸之息 1023](https://hsrarchive.cc/endgame/moc/1023/?encounter=4212#battle-2) `4212 / 2 / 30113122 / 2 / 1`
- [博徒困境 1025](https://hsrarchive.cc/endgame/moc/1025/?encounter=4405#battle-2) `4405 / 2 / 30115052 / 2 / 1`
- [博徒困境 1025](https://hsrarchive.cc/endgame/moc/1025/?encounter=4410#battle-2) `4410 / 2 / 30115102 / 2 / 1`
- [范畴错误 1027](https://hsrarchive.cc/endgame/moc/1027/?encounter=4611#battle-2) `4611 / 2 / 30117112 / 2 / 1`
- [网络谜踪 1030](https://hsrarchive.cc/endgame/moc/1030/?encounter=4911#battle-1) `4911 / 1 / 30120111 / 2 / 1`
- [演剧终焉 1031](https://hsrarchive.cc/endgame/moc/1031/?encounter=5010#battle-1) `5010 / 1 / 30121101 / 2 / 1`
- [学院怪谈 1033](https://hsrarchive.cc/endgame/moc/1033/?encounter=5210#battle-1) `5210 / 1 / 30123101 / 2 / 1`
- [物竞天择 1036](https://hsrarchive.cc/endgame/moc/1036/?encounter=5510#battle-1)（当前） `5510 / 1 / 30126101 / 2 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability.json#/AbilityList/6/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/0/CallbackConfig/8/TaskList/1`

### MOC-3004020-3003013

- [与梦共舞 1019](https://hsrarchive.cc/endgame/moc/1019/?encounter=3812#battle-2) `3812 / 2 / 30109122 / 2 / 1`
- [创世纷争 1021](https://hsrarchive.cc/endgame/moc/1021/?encounter=4011#battle-2) `4011 / 2 / 30111112 / 2 / 1`
- [出故乡记 1022](https://hsrarchive.cc/endgame/moc/1022/?encounter=4110#battle-2) `4110 / 2 / 30112102 / 2 / 1`
- [彼岸之息 1023](https://hsrarchive.cc/endgame/moc/1023/?encounter=4212#battle-2) `4212 / 2 / 30113122 / 2 / 1`
- [博徒困境 1025](https://hsrarchive.cc/endgame/moc/1025/?encounter=4405#battle-2) `4405 / 2 / 30115052 / 2 / 1`
- [博徒困境 1025](https://hsrarchive.cc/endgame/moc/1025/?encounter=4410#battle-2) `4410 / 2 / 30115102 / 2 / 1`
- [范畴错误 1027](https://hsrarchive.cc/endgame/moc/1027/?encounter=4611#battle-2) `4611 / 2 / 30117112 / 2 / 1`
- [网络谜踪 1030](https://hsrarchive.cc/endgame/moc/1030/?encounter=4911#battle-1) `4911 / 1 / 30120111 / 2 / 1`
- [演剧终焉 1031](https://hsrarchive.cc/endgame/moc/1031/?encounter=5010#battle-1) `5010 / 1 / 30121101 / 2 / 1`
- [学院怪谈 1033](https://hsrarchive.cc/endgame/moc/1033/?encounter=5210#battle-1) `5210 / 1 / 30123101 / 2 / 1`
- [物竞天择 1036](https://hsrarchive.cc/endgame/moc/1036/?encounter=5510#battle-1)（当前） `5510 / 1 / 30126101 / 2 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability.json#/AbilityList/6/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/0/CallbackConfig/8/TaskList/1`

### AA-3004020-3002011

- [烈阳幻域 2](https://hsrarchive.cc/endgame/aa/2/?encounter=203%3Apreliminary#battle-1) `203:preliminary / 1 / 30502013 / 305020132 / 305020132 / 1`
- [隐藏关卡 11](https://hsrarchive.cc/endgame/aa/11/?encounter=1103%3Apreliminary#battle-1)（当前） `1103:preliminary / 1 / 30511013 / 305110132 / 305110132 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability.json#/AbilityList/6/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/0/CallbackConfig/8/TaskList/1`

### AA-3004020-3002021

- [烈阳幻域 2](https://hsrarchive.cc/endgame/aa/2/?encounter=203%3Apreliminary#battle-1) `203:preliminary / 1 / 30502013 / 305020132 / 305020132 / 1`
- [隐藏关卡 11](https://hsrarchive.cc/endgame/aa/11/?encounter=1103%3Apreliminary#battle-1)（当前） `1103:preliminary / 1 / 30511013 / 305110132 / 305110132 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability.json#/AbilityList/6/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/0/CallbackConfig/8/TaskList/1`

### AA-3004020-3002041

- [烈阳幻域 2](https://hsrarchive.cc/endgame/aa/2/?encounter=203%3Apreliminary#battle-1) `203:preliminary / 1 / 30502013 / 305020132 / 305020132 / 1`
- [隐藏关卡 11](https://hsrarchive.cc/endgame/aa/11/?encounter=1103%3Apreliminary#battle-1)（当前） `1103:preliminary / 1 / 30511013 / 305110132 / 305110132 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability.json#/AbilityList/6/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/0/CallbackConfig/8/TaskList/1`

### AA-3004020-3003013

- [烈阳幻域 2](https://hsrarchive.cc/endgame/aa/2/?encounter=203%3Apreliminary#battle-1) `203:preliminary / 1 / 30502013 / 305020132 / 305020132 / 1`
- [隐藏关卡 11](https://hsrarchive.cc/endgame/aa/11/?encounter=1103%3Apreliminary#battle-1)（当前） `1103:preliminary / 1 / 30511013 / 305110132 / 305110132 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability.json#/AbilityList/6/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/0/CallbackConfig/8/TaskList/1`

### MOC-3004012-3003031

- [堤溃蚁穴 1029](https://hsrarchive.cc/endgame/moc/1029/?encounter=4811#battle-1) `4811 / 1 / 30119111 / 2 / 1`

配置证据
- `MMonster_W3_DollElite_Boss_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_FigureBoss_00_Ability.json#/GlobalModifiers/MMonster_W3_DollElite_Boss_Initiate/_CallbackList/4/CallbackConfig/1/TaskList/0`

### MOC-3004012-3003041

- [堤溃蚁穴 1029](https://hsrarchive.cc/endgame/moc/1029/?encounter=4811#battle-1) `4811 / 1 / 30119111 / 2 / 1`

配置证据
- `MMonster_W3_DollElite_Boss_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_FigureBoss_00_Ability.json#/GlobalModifiers/MMonster_W3_DollElite_Boss_Initiate/_CallbackList/4/CallbackConfig/1/TaskList/0`

### MOC-3004012-3003051

- [堤溃蚁穴 1029](https://hsrarchive.cc/endgame/moc/1029/?encounter=4811#battle-1) `4811 / 1 / 30119111 / 2 / 1`

配置证据
- `MMonster_W3_DollElite_Boss_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_FigureBoss_00_Ability.json#/GlobalModifiers/MMonster_W3_DollElite_Boss_Initiate/_CallbackList/4/CallbackConfig/1/TaskList/0`

### MOC-4014020-4014012

- [创世纷争 1021](https://hsrarchive.cc/endgame/moc/1021/?encounter=4012#battle-2) `4012 / 2 / 30111122 / 2 / 1`
- [出故乡记 1022](https://hsrarchive.cc/endgame/moc/1022/?encounter=4111#battle-2) `4111 / 2 / 30112112 / 2 / 1`
- [彼岸之息 1023](https://hsrarchive.cc/endgame/moc/1023/?encounter=4210#battle-2) `4210 / 2 / 30113102 / 2 / 1`
- [创世之柱 1026](https://hsrarchive.cc/endgame/moc/1026/?encounter=4511#battle-2) `4511 / 2 / 30116112 / 2 / 1`
- [演剧终焉 1031](https://hsrarchive.cc/endgame/moc/1031/?encounter=5012#battle-1) `5012 / 1 / 30121121 / 2 / 1`
- [漆黑残响 1037](https://hsrarchive.cc/endgame/moc/1037/?encounter=5612#battle-2) `5612 / 2 / 30127122 / 2 / 1`

配置证据
- `Monster_W4_Hearse_00_Passive · Monster_W4_Nikadory_00_Self` `Config/ConfigAbility/Monster/Monster_W4_Hearse_00_Ability.json#/GlobalModifiers/Monster_W4_Hearse_00_Passive/_CallbackList/2/CallbackConfig/0/SuccessTaskList/3`

### MOC-5014010-5012070

- [网络谜踪 1030](https://hsrarchive.cc/endgame/moc/1030/?encounter=4912#battle-1) `4912 / 1 / 30120121 / 2 / 1`
- [演剧终焉 1031](https://hsrarchive.cc/endgame/moc/1031/?encounter=5011#battle-1) `5011 / 1 / 30121111 / 2 / 1`
- [学院怪谈 1033](https://hsrarchive.cc/endgame/moc/1033/?encounter=5211#battle-1) `5211 / 1 / 30123111 / 2 / 1`
- [学院怪谈 1033](https://hsrarchive.cc/endgame/moc/1033/?encounter=5212#battle-3) `5212 / 3 / 30123123 / 2 / 1`
- [来生泅渡 1035](https://hsrarchive.cc/endgame/moc/1035/?encounter=5412#battle-1) `5412 / 1 / 30125121 / 2 / 1`

配置证据
- `Monster_W5_Vtuber_00_PassiveSkillInitiate · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/20/OnStart/0/SuccessTaskList/12`

### MOC-5014010-5012080

- [网络谜踪 1030](https://hsrarchive.cc/endgame/moc/1030/?encounter=4912#battle-1) `4912 / 1 / 30120121 / 2 / 1`
- [演剧终焉 1031](https://hsrarchive.cc/endgame/moc/1031/?encounter=5011#battle-1) `5011 / 1 / 30121111 / 2 / 1`
- [学院怪谈 1033](https://hsrarchive.cc/endgame/moc/1033/?encounter=5211#battle-1) `5211 / 1 / 30123111 / 2 / 1`
- [学院怪谈 1033](https://hsrarchive.cc/endgame/moc/1033/?encounter=5212#battle-3) `5212 / 3 / 30123123 / 2 / 1`
- [来生泅渡 1035](https://hsrarchive.cc/endgame/moc/1035/?encounter=5412#battle-1) `5412 / 1 / 30125121 / 2 / 1`

配置证据
- `Monster_W5_Vtuber_00_PassiveSkillInitiate · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/20/OnStart/0/SuccessTaskList/12`

### MOC-5014010-5014011

- [网络谜踪 1030](https://hsrarchive.cc/endgame/moc/1030/?encounter=4912#battle-1) `4912 / 1 / 30120121 / 2 / 1`
- [演剧终焉 1031](https://hsrarchive.cc/endgame/moc/1031/?encounter=5011#battle-1) `5011 / 1 / 30121111 / 2 / 1`
- [学院怪谈 1033](https://hsrarchive.cc/endgame/moc/1033/?encounter=5211#battle-1) `5211 / 1 / 30123111 / 2 / 1`
- [学院怪谈 1033](https://hsrarchive.cc/endgame/moc/1033/?encounter=5212#battle-3) `5212 / 3 / 30123123 / 2 / 1`
- [来生泅渡 1035](https://hsrarchive.cc/endgame/moc/1035/?encounter=5412#battle-1) `5412 / 1 / 30125121 / 2 / 1`

配置证据
- `Monster_W5_Vtuber_00_PassiveSkillInitiate · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/20/OnStart/0/SuccessTaskList/12`

### MOC-5014010-501203102

- [网络谜踪 1030](https://hsrarchive.cc/endgame/moc/1030/?encounter=4912#battle-1) `4912 / 1 / 30120121 / 2 / 1`
- [演剧终焉 1031](https://hsrarchive.cc/endgame/moc/1031/?encounter=5011#battle-1) `5011 / 1 / 30121111 / 2 / 1`
- [学院怪谈 1033](https://hsrarchive.cc/endgame/moc/1033/?encounter=5211#battle-1) `5211 / 1 / 30123111 / 2 / 1`
- [学院怪谈 1033](https://hsrarchive.cc/endgame/moc/1033/?encounter=5212#battle-3) `5212 / 3 / 30123123 / 2 / 1`
- [来生泅渡 1035](https://hsrarchive.cc/endgame/moc/1035/?encounter=5412#battle-1) `5412 / 1 / 30125121 / 2 / 1`

配置证据
- `Monster_W5_Vtuber_00_PassiveSkillInitiate · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/20/OnStart/0/SuccessTaskList/12`

### MOC-5014010-501203103

- [网络谜踪 1030](https://hsrarchive.cc/endgame/moc/1030/?encounter=4912#battle-1) `4912 / 1 / 30120121 / 2 / 1`
- [演剧终焉 1031](https://hsrarchive.cc/endgame/moc/1031/?encounter=5011#battle-1) `5011 / 1 / 30121111 / 2 / 1`
- [学院怪谈 1033](https://hsrarchive.cc/endgame/moc/1033/?encounter=5211#battle-1) `5211 / 1 / 30123111 / 2 / 1`
- [学院怪谈 1033](https://hsrarchive.cc/endgame/moc/1033/?encounter=5212#battle-3) `5212 / 3 / 30123123 / 2 / 1`
- [来生泅渡 1035](https://hsrarchive.cc/endgame/moc/1035/?encounter=5412#battle-1) `5412 / 1 / 30125121 / 2 / 1`

配置证据
- `Monster_W5_Vtuber_00_PassiveSkillInitiate · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/20/OnStart/0/SuccessTaskList/12`

### AA-3004012-3003031

- [智械残局 1](https://hsrarchive.cc/endgame/aa/1/?encounter=101%3Apreliminary#battle-1) `101:preliminary / 1 / 30501011 / 305010112 / 305010112 / 1`

配置证据
- `MMonster_W3_DollElite_Boss_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_FigureBoss_00_Ability.json#/GlobalModifiers/MMonster_W3_DollElite_Boss_Initiate/_CallbackList/4/CallbackConfig/1/TaskList/0`

### AA-3004012-3003041

- [智械残局 1](https://hsrarchive.cc/endgame/aa/1/?encounter=101%3Apreliminary#battle-1) `101:preliminary / 1 / 30501011 / 305010112 / 305010112 / 1`

配置证据
- `MMonster_W3_DollElite_Boss_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_FigureBoss_00_Ability.json#/GlobalModifiers/MMonster_W3_DollElite_Boss_Initiate/_CallbackList/4/CallbackConfig/1/TaskList/0`

### AA-3004012-3003051

- [智械残局 1](https://hsrarchive.cc/endgame/aa/1/?encounter=101%3Apreliminary#battle-1) `101:preliminary / 1 / 30501011 / 305010112 / 305010112 / 1`

配置证据
- `MMonster_W3_DollElite_Boss_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_FigureBoss_00_Ability.json#/GlobalModifiers/MMonster_W3_DollElite_Boss_Initiate/_CallbackList/4/CallbackConfig/1/TaskList/0`

### AA-3025016-3022010

- [不协和音 3](https://hsrarchive.cc/endgame/aa/3/?encounter=304%3Anormal#battle-1) `304:normal / 1 / 30503021 / 305030211 / 305030211 / 1`
- [不协和音 3](https://hsrarchive.cc/endgame/aa/3/?encounter=304%3Ahard#battle-1) `304:hard / 1 / 30503022 / 305030221 / 305030221 / 1`

配置证据
- `MMonster_W3_Sunday_00_PassiveSkillInitiate_EnterBattle · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W3_Sunday_00_Ability.json#/GlobalModifiers/MMonster_W3_Sunday_00_PassiveSkillInitiate_EnterBattle/_CallbackList/0/CallbackConfig/8`

### AA-4014020-4014012

- [嗡鸣如笑 7](https://hsrarchive.cc/endgame/aa/7/?encounter=703%3Apreliminary#battle-1) `703:preliminary / 1 / 30507013 / 305070132 / 305070132 / 1`

配置证据
- `Monster_W4_Hearse_00_Passive · Monster_W4_Nikadory_00_Self` `Config/ConfigAbility/Monster/Monster_W4_Hearse_00_Ability.json#/GlobalModifiers/Monster_W4_Hearse_00_Passive/_CallbackList/2/CallbackConfig/0/SuccessTaskList/3`

### AA-5014010-5012070

- [网络风波 4](https://hsrarchive.cc/endgame/aa/4/?encounter=404%3Anormal#battle-1) `404:normal / 1 / 30504021 / 305040212 / 305040212 / 1`
- [幸福语法 6](https://hsrarchive.cc/endgame/aa/6/?encounter=602%3Apreliminary#battle-1) `602:preliminary / 1 / 30506012 / 305060122 / 305060122 / 1`
- [军团再临 9](https://hsrarchive.cc/endgame/aa/9/?encounter=902%3Apreliminary#battle-1) `902:preliminary / 1 / 30509012 / 305090122 / 305090122 / 1`

配置证据
- `Monster_W5_Vtuber_00_PassiveSkillInitiate · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/20/OnStart/0/SuccessTaskList/12`

### AA-5014010-5012080

- [网络风波 4](https://hsrarchive.cc/endgame/aa/4/?encounter=404%3Anormal#battle-1) `404:normal / 1 / 30504021 / 305040212 / 305040212 / 1`
- [幸福语法 6](https://hsrarchive.cc/endgame/aa/6/?encounter=602%3Apreliminary#battle-1) `602:preliminary / 1 / 30506012 / 305060122 / 305060122 / 1`
- [军团再临 9](https://hsrarchive.cc/endgame/aa/9/?encounter=902%3Apreliminary#battle-1) `902:preliminary / 1 / 30509012 / 305090122 / 305090122 / 1`

配置证据
- `Monster_W5_Vtuber_00_PassiveSkillInitiate · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/20/OnStart/0/SuccessTaskList/12`

### AA-5014010-5014011

- [网络风波 4](https://hsrarchive.cc/endgame/aa/4/?encounter=404%3Anormal#battle-1) `404:normal / 1 / 30504021 / 305040212 / 305040212 / 1`
- [幸福语法 6](https://hsrarchive.cc/endgame/aa/6/?encounter=602%3Apreliminary#battle-1) `602:preliminary / 1 / 30506012 / 305060122 / 305060122 / 1`
- [军团再临 9](https://hsrarchive.cc/endgame/aa/9/?encounter=902%3Apreliminary#battle-1) `902:preliminary / 1 / 30509012 / 305090122 / 305090122 / 1`

配置证据
- `Monster_W5_Vtuber_00_PassiveSkillInitiate · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/20/OnStart/0/SuccessTaskList/12`

### AA-5014010-501203102

- [网络风波 4](https://hsrarchive.cc/endgame/aa/4/?encounter=404%3Anormal#battle-1) `404:normal / 1 / 30504021 / 305040212 / 305040212 / 1`
- [幸福语法 6](https://hsrarchive.cc/endgame/aa/6/?encounter=602%3Apreliminary#battle-1) `602:preliminary / 1 / 30506012 / 305060122 / 305060122 / 1`
- [军团再临 9](https://hsrarchive.cc/endgame/aa/9/?encounter=902%3Apreliminary#battle-1) `902:preliminary / 1 / 30509012 / 305090122 / 305090122 / 1`

配置证据
- `Monster_W5_Vtuber_00_PassiveSkillInitiate · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/20/OnStart/0/SuccessTaskList/12`

### AA-5014010-501203103

- [网络风波 4](https://hsrarchive.cc/endgame/aa/4/?encounter=404%3Anormal#battle-1) `404:normal / 1 / 30504021 / 305040212 / 305040212 / 1`
- [幸福语法 6](https://hsrarchive.cc/endgame/aa/6/?encounter=602%3Apreliminary#battle-1) `602:preliminary / 1 / 30506012 / 305060122 / 305060122 / 1`
- [军团再临 9](https://hsrarchive.cc/endgame/aa/9/?encounter=902%3Apreliminary#battle-1) `902:preliminary / 1 / 30509012 / 305090122 / 305090122 / 1`

配置证据
- `Monster_W5_Vtuber_00_PassiveSkillInitiate · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/20/OnStart/0/SuccessTaskList/12`

### AA-501401003-5012070

- [网络风波 4](https://hsrarchive.cc/endgame/aa/4/?encounter=404%3Ahard#battle-1) `404:hard / 1 / 30504022 / 305040222 / 305040222 / 1`

配置证据
- `Monster_W5_Vtuber_00_PassiveSkillInitiate · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/20/OnStart/0/SuccessTaskList/12`

### AA-501401003-5012080

- [网络风波 4](https://hsrarchive.cc/endgame/aa/4/?encounter=404%3Ahard#battle-1) `404:hard / 1 / 30504022 / 305040222 / 305040222 / 1`

配置证据
- `Monster_W5_Vtuber_00_PassiveSkillInitiate · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/20/OnStart/0/SuccessTaskList/12`

### AA-501401003-5014011

- [网络风波 4](https://hsrarchive.cc/endgame/aa/4/?encounter=404%3Ahard#battle-1) `404:hard / 1 / 30504022 / 305040222 / 305040222 / 1`

配置证据
- `Monster_W5_Vtuber_00_PassiveSkillInitiate · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/20/OnStart/0/SuccessTaskList/12`

### AA-501401003-501203102

- [网络风波 4](https://hsrarchive.cc/endgame/aa/4/?encounter=404%3Ahard#battle-1) `404:hard / 1 / 30504022 / 305040222 / 305040222 / 1`

配置证据
- `Monster_W5_Vtuber_00_PassiveSkillInitiate · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/20/OnStart/0/SuccessTaskList/12`

### AA-501401003-501203103

- [网络风波 4](https://hsrarchive.cc/endgame/aa/4/?encounter=404%3Ahard#battle-1) `404:hard / 1 / 30504022 / 305040222 / 305040222 / 1`

配置证据
- `Monster_W5_Vtuber_00_PassiveSkillInitiate · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/20/OnStart/0/SuccessTaskList/12`

### AS-203501201-2033022

- [天狼战首 3011](https://hsrarchive.cc/endgame/as/3011/?encounter=30111#battle-2) `30111 / 2 / 420301 / 1 / 1`
- [兵锋天狼 3016](https://hsrarchive.cc/endgame/as/3016/?encounter=30161#battle-2) `30161 / 2 / 420391 / 1 / 1`
- [仙客天狼 3020](https://hsrarchive.cc/endgame/as/3020/?encounter=30201#battle-2) `30201 / 2 / 420511 / 1 / 1`

配置证据
- `Monster_W2_Feixiao_00_IF_Passive01 · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W2_Feixiao_00_Ability_IF.json#/AbilityList/0/OnStart/5/TaskList/0`

### AS-203501202-2033022

- [天狼战首 3011](https://hsrarchive.cc/endgame/as/3011/?encounter=30112#battle-2) `30112 / 2 / 420302 / 1 / 1`
- [兵锋天狼 3016](https://hsrarchive.cc/endgame/as/3016/?encounter=30162#battle-2) `30162 / 2 / 420392 / 1 / 1`
- [仙客天狼 3020](https://hsrarchive.cc/endgame/as/3020/?encounter=30202#battle-2) `30202 / 2 / 420512 / 1 / 1`

配置证据
- `Monster_W2_Feixiao_00_IF_Passive01 · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W2_Feixiao_00_Ability_IF.json#/AbilityList/0/OnStart/5/TaskList/0`

### AS-203501203-2033022

- [天狼战首 3011](https://hsrarchive.cc/endgame/as/3011/?encounter=30113#battle-2) `30113 / 2 / 420303 / 1 / 1`
- [兵锋天狼 3016](https://hsrarchive.cc/endgame/as/3016/?encounter=30163#battle-2) `30163 / 2 / 420393 / 1 / 1`
- [仙客天狼 3020](https://hsrarchive.cc/endgame/as/3020/?encounter=30203#battle-2) `30203 / 2 / 420513 / 1 / 1`

配置证据
- `Monster_W2_Feixiao_00_IF_Passive01 · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W2_Feixiao_00_Ability_IF.json#/AbilityList/0/OnStart/5/TaskList/0`

### AS-203501204-2033022

- [天狼战首 3011](https://hsrarchive.cc/endgame/as/3011/?encounter=30114#battle-2) `30114 / 2 / 420304 / 1 / 1`
- [兵锋天狼 3016](https://hsrarchive.cc/endgame/as/3016/?encounter=30164#battle-2) `30164 / 2 / 420394 / 1 / 1`
- [仙客天狼 3020](https://hsrarchive.cc/endgame/as/3020/?encounter=30204#battle-2) `30204 / 2 / 420514 / 1 / 1`

配置证据
- `Monster_W2_Feixiao_00_IF_Passive01 · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W2_Feixiao_00_Ability_IF.json#/AbilityList/0/OnStart/5/TaskList/0`

### AS-300402101-3002012

- [冽风猢狲 3005](https://hsrarchive.cc/endgame/as/3005/?encounter=30051#battle-2) `30051 / 2 / 420181 / 1 / 1`
- [猢狲博弈 3007](https://hsrarchive.cc/endgame/as/3007/?encounter=30071#battle-2) `30071 / 2 / 420231 / 1 / 1`
- [猢狲骑士 3014](https://hsrarchive.cc/endgame/as/3014/?encounter=30141#battle-2) `30141 / 2 / 420361 / 1 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability_IF.json#/AbilityList/0/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/2/CallbackConfig/8/TaskList/1`

### AS-300402101-3002022

- [冽风猢狲 3005](https://hsrarchive.cc/endgame/as/3005/?encounter=30051#battle-2) `30051 / 2 / 420181 / 1 / 1`
- [猢狲博弈 3007](https://hsrarchive.cc/endgame/as/3007/?encounter=30071#battle-2) `30071 / 2 / 420231 / 1 / 1`
- [猢狲骑士 3014](https://hsrarchive.cc/endgame/as/3014/?encounter=30141#battle-2) `30141 / 2 / 420361 / 1 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability_IF.json#/AbilityList/0/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/2/CallbackConfig/8/TaskList/1`

### AS-300402101-3002042

- [冽风猢狲 3005](https://hsrarchive.cc/endgame/as/3005/?encounter=30051#battle-2) `30051 / 2 / 420181 / 1 / 1`
- [猢狲博弈 3007](https://hsrarchive.cc/endgame/as/3007/?encounter=30071#battle-2) `30071 / 2 / 420231 / 1 / 1`
- [猢狲骑士 3014](https://hsrarchive.cc/endgame/as/3014/?encounter=30141#battle-2) `30141 / 2 / 420361 / 1 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability_IF.json#/AbilityList/0/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/2/CallbackConfig/8/TaskList/1`

### AS-300402101-3003015

- [冽风猢狲 3005](https://hsrarchive.cc/endgame/as/3005/?encounter=30051#battle-2) `30051 / 2 / 420181 / 1 / 1`
- [猢狲博弈 3007](https://hsrarchive.cc/endgame/as/3007/?encounter=30071#battle-2) `30071 / 2 / 420231 / 1 / 1`
- [猢狲骑士 3014](https://hsrarchive.cc/endgame/as/3014/?encounter=30141#battle-2) `30141 / 2 / 420361 / 1 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability_IF.json#/AbilityList/0/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/2/CallbackConfig/8/TaskList/1`

### AS-300402102-3002012

- [冽风猢狲 3005](https://hsrarchive.cc/endgame/as/3005/?encounter=30052#battle-2) `30052 / 2 / 420182 / 1 / 1`
- [猢狲博弈 3007](https://hsrarchive.cc/endgame/as/3007/?encounter=30072#battle-2) `30072 / 2 / 420232 / 1 / 1`
- [猢狲骑士 3014](https://hsrarchive.cc/endgame/as/3014/?encounter=30142#battle-2) `30142 / 2 / 420362 / 1 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability_IF.json#/AbilityList/0/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/2/CallbackConfig/8/TaskList/1`

### AS-300402102-3002022

- [冽风猢狲 3005](https://hsrarchive.cc/endgame/as/3005/?encounter=30052#battle-2) `30052 / 2 / 420182 / 1 / 1`
- [猢狲博弈 3007](https://hsrarchive.cc/endgame/as/3007/?encounter=30072#battle-2) `30072 / 2 / 420232 / 1 / 1`
- [猢狲骑士 3014](https://hsrarchive.cc/endgame/as/3014/?encounter=30142#battle-2) `30142 / 2 / 420362 / 1 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability_IF.json#/AbilityList/0/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/2/CallbackConfig/8/TaskList/1`

### AS-300402102-3002042

- [冽风猢狲 3005](https://hsrarchive.cc/endgame/as/3005/?encounter=30052#battle-2) `30052 / 2 / 420182 / 1 / 1`
- [猢狲博弈 3007](https://hsrarchive.cc/endgame/as/3007/?encounter=30072#battle-2) `30072 / 2 / 420232 / 1 / 1`
- [猢狲骑士 3014](https://hsrarchive.cc/endgame/as/3014/?encounter=30142#battle-2) `30142 / 2 / 420362 / 1 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability_IF.json#/AbilityList/0/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/2/CallbackConfig/8/TaskList/1`

### AS-300402102-3003015

- [冽风猢狲 3005](https://hsrarchive.cc/endgame/as/3005/?encounter=30052#battle-2) `30052 / 2 / 420182 / 1 / 1`
- [猢狲博弈 3007](https://hsrarchive.cc/endgame/as/3007/?encounter=30072#battle-2) `30072 / 2 / 420232 / 1 / 1`
- [猢狲骑士 3014](https://hsrarchive.cc/endgame/as/3014/?encounter=30142#battle-2) `30142 / 2 / 420362 / 1 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability_IF.json#/AbilityList/0/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/2/CallbackConfig/8/TaskList/1`

### AS-300402103-3002012

- [冽风猢狲 3005](https://hsrarchive.cc/endgame/as/3005/?encounter=30053#battle-2) `30053 / 2 / 420183 / 1 / 1`
- [猢狲博弈 3007](https://hsrarchive.cc/endgame/as/3007/?encounter=30073#battle-2) `30073 / 2 / 420233 / 1 / 1`
- [猢狲骑士 3014](https://hsrarchive.cc/endgame/as/3014/?encounter=30143#battle-2) `30143 / 2 / 420363 / 1 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability_IF.json#/AbilityList/0/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/2/CallbackConfig/8/TaskList/1`

### AS-300402103-3002022

- [冽风猢狲 3005](https://hsrarchive.cc/endgame/as/3005/?encounter=30053#battle-2) `30053 / 2 / 420183 / 1 / 1`
- [猢狲博弈 3007](https://hsrarchive.cc/endgame/as/3007/?encounter=30073#battle-2) `30073 / 2 / 420233 / 1 / 1`
- [猢狲骑士 3014](https://hsrarchive.cc/endgame/as/3014/?encounter=30143#battle-2) `30143 / 2 / 420363 / 1 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability_IF.json#/AbilityList/0/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/2/CallbackConfig/8/TaskList/1`

### AS-300402103-3002042

- [冽风猢狲 3005](https://hsrarchive.cc/endgame/as/3005/?encounter=30053#battle-2) `30053 / 2 / 420183 / 1 / 1`
- [猢狲博弈 3007](https://hsrarchive.cc/endgame/as/3007/?encounter=30073#battle-2) `30073 / 2 / 420233 / 1 / 1`
- [猢狲骑士 3014](https://hsrarchive.cc/endgame/as/3014/?encounter=30143#battle-2) `30143 / 2 / 420363 / 1 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability_IF.json#/AbilityList/0/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/2/CallbackConfig/8/TaskList/1`

### AS-300402103-3003015

- [冽风猢狲 3005](https://hsrarchive.cc/endgame/as/3005/?encounter=30053#battle-2) `30053 / 2 / 420183 / 1 / 1`
- [猢狲博弈 3007](https://hsrarchive.cc/endgame/as/3007/?encounter=30073#battle-2) `30073 / 2 / 420233 / 1 / 1`
- [猢狲骑士 3014](https://hsrarchive.cc/endgame/as/3014/?encounter=30143#battle-2) `30143 / 2 / 420363 / 1 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability_IF.json#/AbilityList/0/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/2/CallbackConfig/8/TaskList/1`

### AS-300402104-3002012

- [冽风猢狲 3005](https://hsrarchive.cc/endgame/as/3005/?encounter=30054#battle-2) `30054 / 2 / 420184 / 1 / 1`
- [猢狲博弈 3007](https://hsrarchive.cc/endgame/as/3007/?encounter=30074#battle-2) `30074 / 2 / 420234 / 1 / 1`
- [猢狲骑士 3014](https://hsrarchive.cc/endgame/as/3014/?encounter=30144#battle-2) `30144 / 2 / 420364 / 1 / 1`
- [兵锋骑士 3019](https://hsrarchive.cc/endgame/as/3019/?encounter=30194#battle-3) `30194 / 3 / 420494 / 1 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability_IF.json#/AbilityList/0/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/2/CallbackConfig/8/TaskList/1`

### AS-300402104-3002022

- [冽风猢狲 3005](https://hsrarchive.cc/endgame/as/3005/?encounter=30054#battle-2) `30054 / 2 / 420184 / 1 / 1`
- [猢狲博弈 3007](https://hsrarchive.cc/endgame/as/3007/?encounter=30074#battle-2) `30074 / 2 / 420234 / 1 / 1`
- [猢狲骑士 3014](https://hsrarchive.cc/endgame/as/3014/?encounter=30144#battle-2) `30144 / 2 / 420364 / 1 / 1`
- [兵锋骑士 3019](https://hsrarchive.cc/endgame/as/3019/?encounter=30194#battle-3) `30194 / 3 / 420494 / 1 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability_IF.json#/AbilityList/0/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/2/CallbackConfig/8/TaskList/1`

### AS-300402104-3002042

- [冽风猢狲 3005](https://hsrarchive.cc/endgame/as/3005/?encounter=30054#battle-2) `30054 / 2 / 420184 / 1 / 1`
- [猢狲博弈 3007](https://hsrarchive.cc/endgame/as/3007/?encounter=30074#battle-2) `30074 / 2 / 420234 / 1 / 1`
- [猢狲骑士 3014](https://hsrarchive.cc/endgame/as/3014/?encounter=30144#battle-2) `30144 / 2 / 420364 / 1 / 1`
- [兵锋骑士 3019](https://hsrarchive.cc/endgame/as/3019/?encounter=30194#battle-3) `30194 / 3 / 420494 / 1 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability_IF.json#/AbilityList/0/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/2/CallbackConfig/8/TaskList/1`

### AS-300402104-3003015

- [冽风猢狲 3005](https://hsrarchive.cc/endgame/as/3005/?encounter=30054#battle-2) `30054 / 2 / 420184 / 1 / 1`
- [猢狲博弈 3007](https://hsrarchive.cc/endgame/as/3007/?encounter=30074#battle-2) `30074 / 2 / 420234 / 1 / 1`
- [猢狲骑士 3014](https://hsrarchive.cc/endgame/as/3014/?encounter=30144#battle-2) `30144 / 2 / 420364 / 1 / 1`
- [兵锋骑士 3019](https://hsrarchive.cc/endgame/as/3019/?encounter=30194#battle-3) `30194 / 3 / 420494 / 1 / 1`

配置证据
- `MMonster_W3_Theather_00_Initiate · ParamEntityList` `Config/ConfigAbility/Monster/Monster_W3_Theater_00_Ability_IF.json#/AbilityList/0/Modifiers/MMonster_W3_Theather_00_Initiate/_CallbackList/2/CallbackConfig/8/TaskList/1`

### AS-302501301-3022011

- [支配指挥 3004](https://hsrarchive.cc/endgame/as/3004/?encounter=30041#battle-2) `30041 / 2 / 420161 / 1 / 1`

配置证据
- `MMonster_W3_Sunday_00_IF_PassiveSkillInitiate_EnterBattle · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W3_Sunday_00_IF_Ability.json#/GlobalModifiers/MMonster_W3_Sunday_00_IF_PassiveSkillInitiate_EnterBattle/_CallbackList/0/CallbackConfig/8`

### AS-302501302-3022011

- [支配指挥 3004](https://hsrarchive.cc/endgame/as/3004/?encounter=30042#battle-2) `30042 / 2 / 420162 / 1 / 1`

配置证据
- `MMonster_W3_Sunday_00_IF_PassiveSkillInitiate_EnterBattle · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W3_Sunday_00_IF_Ability.json#/GlobalModifiers/MMonster_W3_Sunday_00_IF_PassiveSkillInitiate_EnterBattle/_CallbackList/0/CallbackConfig/8`

### AS-302501303-3022011

- [支配指挥 3004](https://hsrarchive.cc/endgame/as/3004/?encounter=30043#battle-2) `30043 / 2 / 420163 / 1 / 1`

配置证据
- `MMonster_W3_Sunday_00_IF_PassiveSkillInitiate_EnterBattle · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W3_Sunday_00_IF_Ability.json#/GlobalModifiers/MMonster_W3_Sunday_00_IF_PassiveSkillInitiate_EnterBattle/_CallbackList/0/CallbackConfig/8`

### AS-302501304-3022011

- [支配指挥 3004](https://hsrarchive.cc/endgame/as/3004/?encounter=30044#battle-2) `30044 / 2 / 420164 / 1 / 1`

配置证据
- `MMonster_W3_Sunday_00_IF_PassiveSkillInitiate_EnterBattle · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W3_Sunday_00_IF_Ability.json#/GlobalModifiers/MMonster_W3_Sunday_00_IF_PassiveSkillInitiate_EnterBattle/_CallbackList/0/CallbackConfig/8`

### AS-406401201-406201002

- [遗忘冽风 3018](https://hsrarchive.cc/endgame/as/3018/?encounter=30181#battle-1) `30181 / 1 / 420401 / 1 / 1`
- [支配遗忘 3021](https://hsrarchive.cc/endgame/as/3021/?encounter=30211#battle-2) `30211 / 2 / 420541 / 1 / 1`

配置证据
- `MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP · AllDarkTeam - ModifierOwnerEntity` `Config/ConfigAbility/Monster/Monster_W4_Serpent_01_Ability_IF.json#/GlobalModifiers/MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP/_CallbackList/0/CallbackConfig/0`

### AS-406401201-406201007

- [遗忘冽风 3018](https://hsrarchive.cc/endgame/as/3018/?encounter=30181#battle-1) `30181 / 1 / 420401 / 1 / 1`
- [支配遗忘 3021](https://hsrarchive.cc/endgame/as/3021/?encounter=30211#battle-2) `30211 / 2 / 420541 / 1 / 1`

配置证据
- `MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP · AllDarkTeam - ModifierOwnerEntity` `Config/ConfigAbility/Monster/Monster_W4_Serpent_01_Ability_IF.json#/GlobalModifiers/MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP/_CallbackList/0/CallbackConfig/0`

### AS-406401201-406202002

- [遗忘冽风 3018](https://hsrarchive.cc/endgame/as/3018/?encounter=30181#battle-1) `30181 / 1 / 420401 / 1 / 1`
- [支配遗忘 3021](https://hsrarchive.cc/endgame/as/3021/?encounter=30211#battle-2) `30211 / 2 / 420541 / 1 / 1`

配置证据
- `MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP · AllDarkTeam - ModifierOwnerEntity` `Config/ConfigAbility/Monster/Monster_W4_Serpent_01_Ability_IF.json#/GlobalModifiers/MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP/_CallbackList/0/CallbackConfig/0`

### AS-406401201-406301003

- [遗忘冽风 3018](https://hsrarchive.cc/endgame/as/3018/?encounter=30181#battle-1) `30181 / 1 / 420401 / 1 / 1`
- [支配遗忘 3021](https://hsrarchive.cc/endgame/as/3021/?encounter=30211#battle-2) `30211 / 2 / 420541 / 1 / 1`

配置证据
- `MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP · AllDarkTeam - ModifierOwnerEntity` `Config/ConfigAbility/Monster/Monster_W4_Serpent_01_Ability_IF.json#/GlobalModifiers/MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP/_CallbackList/0/CallbackConfig/0`

### AS-406401202-406201003

- [遗忘冽风 3018](https://hsrarchive.cc/endgame/as/3018/?encounter=30182#battle-1) `30182 / 1 / 420402 / 1 / 1`
- [支配遗忘 3021](https://hsrarchive.cc/endgame/as/3021/?encounter=30212#battle-2) `30212 / 2 / 420542 / 1 / 1`

配置证据
- `MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP · AllDarkTeam - ModifierOwnerEntity` `Config/ConfigAbility/Monster/Monster_W4_Serpent_01_Ability_IF.json#/GlobalModifiers/MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP/_CallbackList/0/CallbackConfig/0`

### AS-406401202-406201008

- [遗忘冽风 3018](https://hsrarchive.cc/endgame/as/3018/?encounter=30182#battle-1) `30182 / 1 / 420402 / 1 / 1`
- [支配遗忘 3021](https://hsrarchive.cc/endgame/as/3021/?encounter=30212#battle-2) `30212 / 2 / 420542 / 1 / 1`

配置证据
- `MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP · AllDarkTeam - ModifierOwnerEntity` `Config/ConfigAbility/Monster/Monster_W4_Serpent_01_Ability_IF.json#/GlobalModifiers/MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP/_CallbackList/0/CallbackConfig/0`

### AS-406401202-406202003

- [遗忘冽风 3018](https://hsrarchive.cc/endgame/as/3018/?encounter=30182#battle-1) `30182 / 1 / 420402 / 1 / 1`
- [支配遗忘 3021](https://hsrarchive.cc/endgame/as/3021/?encounter=30212#battle-2) `30212 / 2 / 420542 / 1 / 1`

配置证据
- `MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP · AllDarkTeam - ModifierOwnerEntity` `Config/ConfigAbility/Monster/Monster_W4_Serpent_01_Ability_IF.json#/GlobalModifiers/MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP/_CallbackList/0/CallbackConfig/0`

### AS-406401202-406301004

- [遗忘冽风 3018](https://hsrarchive.cc/endgame/as/3018/?encounter=30182#battle-1) `30182 / 1 / 420402 / 1 / 1`
- [支配遗忘 3021](https://hsrarchive.cc/endgame/as/3021/?encounter=30212#battle-2) `30212 / 2 / 420542 / 1 / 1`

配置证据
- `MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP · AllDarkTeam - ModifierOwnerEntity` `Config/ConfigAbility/Monster/Monster_W4_Serpent_01_Ability_IF.json#/GlobalModifiers/MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP/_CallbackList/0/CallbackConfig/0`

### AS-406401203-406201004

- [遗忘冽风 3018](https://hsrarchive.cc/endgame/as/3018/?encounter=30183#battle-1) `30183 / 1 / 420403 / 1 / 1`
- [支配遗忘 3021](https://hsrarchive.cc/endgame/as/3021/?encounter=30213#battle-2) `30213 / 2 / 420543 / 1 / 1`

配置证据
- `MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP · AllDarkTeam - ModifierOwnerEntity` `Config/ConfigAbility/Monster/Monster_W4_Serpent_01_Ability_IF.json#/GlobalModifiers/MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP/_CallbackList/0/CallbackConfig/0`

### AS-406401203-406201009

- [遗忘冽风 3018](https://hsrarchive.cc/endgame/as/3018/?encounter=30183#battle-1) `30183 / 1 / 420403 / 1 / 1`
- [支配遗忘 3021](https://hsrarchive.cc/endgame/as/3021/?encounter=30213#battle-2) `30213 / 2 / 420543 / 1 / 1`

配置证据
- `MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP · AllDarkTeam - ModifierOwnerEntity` `Config/ConfigAbility/Monster/Monster_W4_Serpent_01_Ability_IF.json#/GlobalModifiers/MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP/_CallbackList/0/CallbackConfig/0`

### AS-406401203-406202004

- [遗忘冽风 3018](https://hsrarchive.cc/endgame/as/3018/?encounter=30183#battle-1) `30183 / 1 / 420403 / 1 / 1`
- [支配遗忘 3021](https://hsrarchive.cc/endgame/as/3021/?encounter=30213#battle-2) `30213 / 2 / 420543 / 1 / 1`

配置证据
- `MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP · AllDarkTeam - ModifierOwnerEntity` `Config/ConfigAbility/Monster/Monster_W4_Serpent_01_Ability_IF.json#/GlobalModifiers/MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP/_CallbackList/0/CallbackConfig/0`

### AS-406401203-406301005

- [遗忘冽风 3018](https://hsrarchive.cc/endgame/as/3018/?encounter=30183#battle-1) `30183 / 1 / 420403 / 1 / 1`
- [支配遗忘 3021](https://hsrarchive.cc/endgame/as/3021/?encounter=30213#battle-2) `30213 / 2 / 420543 / 1 / 1`

配置证据
- `MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP · AllDarkTeam - ModifierOwnerEntity` `Config/ConfigAbility/Monster/Monster_W4_Serpent_01_Ability_IF.json#/GlobalModifiers/MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP/_CallbackList/0/CallbackConfig/0`

### AS-406401204-406201005

- [遗忘冽风 3018](https://hsrarchive.cc/endgame/as/3018/?encounter=30184#battle-1) `30184 / 1 / 420404 / 1 / 1`
- [支配遗忘 3021](https://hsrarchive.cc/endgame/as/3021/?encounter=30214#battle-2) `30214 / 2 / 420544 / 1 / 1`

配置证据
- `MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP · AllDarkTeam - ModifierOwnerEntity` `Config/ConfigAbility/Monster/Monster_W4_Serpent_01_Ability_IF.json#/GlobalModifiers/MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP/_CallbackList/0/CallbackConfig/0`

### AS-406401204-406201010

- [遗忘冽风 3018](https://hsrarchive.cc/endgame/as/3018/?encounter=30184#battle-1) `30184 / 1 / 420404 / 1 / 1`
- [支配遗忘 3021](https://hsrarchive.cc/endgame/as/3021/?encounter=30214#battle-2) `30214 / 2 / 420544 / 1 / 1`

配置证据
- `MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP · AllDarkTeam - ModifierOwnerEntity` `Config/ConfigAbility/Monster/Monster_W4_Serpent_01_Ability_IF.json#/GlobalModifiers/MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP/_CallbackList/0/CallbackConfig/0`

### AS-406401204-406202005

- [遗忘冽风 3018](https://hsrarchive.cc/endgame/as/3018/?encounter=30184#battle-1) `30184 / 1 / 420404 / 1 / 1`
- [支配遗忘 3021](https://hsrarchive.cc/endgame/as/3021/?encounter=30214#battle-2) `30214 / 2 / 420544 / 1 / 1`

配置证据
- `MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP · AllDarkTeam - ModifierOwnerEntity` `Config/ConfigAbility/Monster/Monster_W4_Serpent_01_Ability_IF.json#/GlobalModifiers/MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP/_CallbackList/0/CallbackConfig/0`

### AS-406401204-406301006

- [遗忘冽风 3018](https://hsrarchive.cc/endgame/as/3018/?encounter=30184#battle-1) `30184 / 1 / 420404 / 1 / 1`
- [支配遗忘 3021](https://hsrarchive.cc/endgame/as/3021/?encounter=30214#battle-2) `30214 / 2 / 420544 / 1 / 1`

配置证据
- `MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP · AllDarkTeam - ModifierOwnerEntity` `Config/ConfigAbility/Monster/Monster_W4_Serpent_01_Ability_IF.json#/GlobalModifiers/MMonster_W4_Serpent_01_IF_SkillEX03_ShareHP/_CallbackList/0/CallbackConfig/0`

### AS-501401401-501203107

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30171#battle-1) `30171 / 1 / 420431 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401401-501207101

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30171#battle-1) `30171 / 1 / 420431 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401401-501208101

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30171#battle-1) `30171 / 1 / 420431 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401401-501301003

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30171#battle-1) `30171 / 1 / 420431 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401401-501401103

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30171#battle-1) `30171 / 1 / 420431 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401402-501203108

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30172#battle-1) `30172 / 1 / 420432 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401402-501207102

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30172#battle-1) `30172 / 1 / 420432 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401402-501208102

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30172#battle-1) `30172 / 1 / 420432 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401402-501301003

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30172#battle-1) `30172 / 1 / 420432 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401402-501401104

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30172#battle-1) `30172 / 1 / 420432 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401403-501203109

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30173#battle-1) `30173 / 1 / 420433 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401403-501207103

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30173#battle-1) `30173 / 1 / 420433 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401403-501208103

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30173#battle-1) `30173 / 1 / 420433 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401403-501301003

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30173#battle-1) `30173 / 1 / 420433 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401403-501401105

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30173#battle-1) `30173 / 1 / 420433 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401404-501203110

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30174#battle-1) `30174 / 1 / 420434 / 1 / 1`
- [仙客天狼 3020](https://hsrarchive.cc/endgame/as/3020/?encounter=30204#battle-3) `30204 / 3 / 420524 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401404-501207104

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30174#battle-1) `30174 / 1 / 420434 / 1 / 1`
- [仙客天狼 3020](https://hsrarchive.cc/endgame/as/3020/?encounter=30204#battle-3) `30204 / 3 / 420524 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401404-501208104

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30174#battle-1) `30174 / 1 / 420434 / 1 / 1`
- [仙客天狼 3020](https://hsrarchive.cc/endgame/as/3020/?encounter=30204#battle-3) `30204 / 3 / 420524 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401404-501301003

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30174#battle-1) `30174 / 1 / 420434 / 1 / 1`
- [仙客天狼 3020](https://hsrarchive.cc/endgame/as/3020/?encounter=30204#battle-3) `30204 / 3 / 420524 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`

### AS-501401404-501401106

- [偶像螟蝗 3017](https://hsrarchive.cc/endgame/as/3017/?encounter=30174#battle-1) `30174 / 1 / 420434 / 1 / 1`
- [仙客天狼 3020](https://hsrarchive.cc/endgame/as/3020/?encounter=30204#battle-3) `30204 / 3 / 420524 / 1 / 1`

配置证据
- `Monster_W5_Vtuber_00_IF_SkillP01 · CasterSummonedMinions` `Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability_IF.json#/AbilityList/0/OnStart/13`
