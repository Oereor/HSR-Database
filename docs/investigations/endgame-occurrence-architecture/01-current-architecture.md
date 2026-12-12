# 01　从预置单位到搜索卡片

**结论**　模板 ID 能拼出公开 URL，拿到的却是引用表的另一半。定位、顺序在搜索 bundle，展示卡与赛期在 shard，完整位置文案还依赖高难总览。敌方页缺少独立可用的查阅契约。当前两种语言各 195 个目标，不能用私有目录数量推断公开覆盖。

## 生成链路与责任

1. `scripts/data/endgame.ts` 的 `buildEndgameDomain` 读取 ChallengeGroup/StoryGroup/BossGroup 与各 Maze、Tierce 表，AA 来自 ChallengePeakGroupConfig、ChallengePeakConfig 和 ChallengePeakBossConfig。赛期外键、关卡变体、battle slot、stage、waveModel、具体预置、属性与直接召唤关系属于游戏领域。`scripts/data/endgame-occurrences.ts` 的 `stagePlacements` 枚举 fixed 的 enemies，或按组和顺序遍历 orderedEnemies，保留组 ID、位置及波次。此遍历适合做完整性统计，不直接产生搜索条目。
2. `scripts/data/sync.ts` 先建立中立模型，再按语言 `projectEndgame`，用实际 MonsterID 连接本语言怪物名。`collectEndgameSearchTargets` 输入本语言 datasets 与模板目录名。`search-inputs.json` 留存搜索构建输入，`scripts/data/search-documents.ts` 的 `buildSearchDocuments` 生成文档、别名与 endgameTargets，发布为 `static/generated/{locale}/search.json`。同一数值 ID 的 enemy 和 endgame 属于不同 kind。
3. `src/lib/domain/search-index.ts` 的 `collectEndgameSearchOccurrences` 才是搜索枚举点。按 ENDGAME_MODES、groupId 降序、数组原序遍历，调用 `presentedStageWaves`，拒绝重复 locator。再按模板归桶、按数字 ID 排列目标。模板名来自目录，具体卡片仍按 MonsterID 加模板查名、弱点与百科链接。浏览器无需重解数值。
4. `scripts/data/endgame-occurrence-shards.ts` 的 `buildEndgameOccurrenceShards` 按引用找回赛期、关卡、slot、stage、波次和具体单位，用 `buildOccurrenceView` 投影，用 `buildPeriodMetadata` 去重赛期。`sync.ts` 的写盘分支仅序列化 en 私有 shard。`src/lib/server/endgame.ts` 的 `getEndgameOccurrenceTargetIds` 从两个公开语言的索引列出预渲染项。`getEndgameOccurrenceShard` 优先验证私有文件、补画像，文件不存在才经 `resolveEndgameGridItem` 重建，身份错误会抛错。中文走后一路。`src/routes/generated/[locale]/endgame-occurrences/[targetId]/+server.ts` 在构建期输出 JSON，非法语言或无目标返回 404。无同名 static 源文件。
5. 关卡详情由 `buildGroupView → buildWaveViews` 生成，附带直接召唤目标。搜索卡片刻意省略此层，不能在客户端从宿主 shard 恢复反向关系。英文与中文的双路径以及生成端、服务端各自的 stage 回查是未来变更必须共同覆盖的地方。

## 三种身份

| 概念 | 来源、语义与限制 |
|---|---|
| 模板与具体单位 | MonsterTemplateID 是百科路由与搜索桶。MonsterID 是实际变体和 `?monster=` 的值，同一变体可在多个赛期、波次出现。 |
| 数值身份 | `src/lib/domain/endgame-view.ts` 的 `occurrenceIdentity` 序列化变体、贪饕等级、HP 因子与阶段、精英上下文、速度、韧性及机制。仅用于波内合并。详情 `detailOccurrenceIdentity` 还纳入有序召唤 ID 与属性。数值改动会改变此串，不宜作为外链。 |
| EndgameOccurrenceLocator | mode、groupId、字符串 encounterId、battleSlot、stageId、wave.kind、固定波号或 infiniteWaveId、monsterId。`endgameOccurrenceLocatorKey` 按此顺序 JSON 序列化数组。它标识展示卡，无法区分原始组内位置或召唤目标。 |
| EndgameOccurrenceOrder | encounter、battle、stage、wave、card 五个零基序号，控制赛期内展示。调整数组顺序可以不改 locator，改关卡结构或 ID 则不能保证旧链接有效。 |
| EndgameOccurrenceReference / EndgameSearchTargetEntry | 前者组合 locator 与 order，后者含字符串模板 id、本地化 name 和 references。均为派生查询数据。 |
| EndgameOccurrenceShard / EndgameEnemyGridItem | 前者含版本、语言、目标、赛期元数据与键控卡片字典。后者是 key、occurrence、level。key 重复字典键，仍没有结构化 order。 |

fixed 在每波按数值身份保留首项并累计 count，spawn-sequence 按每波扁平化各组后取唯一首项，不带 count。PF 和 AA 都走后一路。多种数值身份理论上可共享同一结构键，现有生成器会拒绝这种搜索冲突。若只有召唤细节不同，详情还可能比分片多卡。[全量核对](02-direct-occurrence-coverage.md)未见这两类分歧。不能因本次零差异移除校验。

## 消费路径

- 全局 `src/routes/search/+page.server.ts` 随页提供 searchIndex、四类目录和画像映射。`createGlobalSearchService` 返回同步匹配结果与异步展开器。页面按模式和赛期放置 EndgameEnemyGrid，卡片链接进入具体百科，没有总览那层关卡分组。
- `src/routes/endgame/+page.svelte` 单独在本地匹配赛期名称或 groupId。有查询时按 locale 缓存动态模块与 search.json 的 Promise，失败删除。`createEndgameOccurrenceSearch` 只匹配 endgame 文档，支持名称和完整模板 ID。两个入口都经 `src/lib/search/search.ts`，具体变体的百科检索与高难模板召回不能混用。
- `src/lib/search/endgame.ts` 的 `createEndgameSearchExpander` 每实例维护 locale:id Promise Map。并发加载，校验 schema 4、locale、kind 和 id。单个失败保留其他结果并置 unavailable。按 locator 去重，按 mode 及 groupId 分组，赛期按 ID 降序，内部按 order 排序。两个页面用请求序号丢弃迟到结果。两处实例不共享应用缓存。
- `src/lib/search/presentation.ts` 的 `windowEndgameSeasons` 每模式先切 100 卡，逐次加 100，可能跨赛期截断，不会减少初始分片请求。总览的 `EndgameSearchResults.svelte` 再按 encounterId 和 [slot,stageId,wave] 分组，组合本地化赛期路径和 `endgameEncounterHref`。`getEndgameLanding` 经 `getEndgameSearchEncounterLabel` 处理同名、难度与王棋变体，提供完整 waveCountsBySlot。仅多节点显示 slot。AS 按阶段与阶段内波次，其他模式累加之前阶段的波次数。缺元数据时只可退回原始序号，不能通过命中条数推断。
- [消费实验](evidence/consumer.json)解码两语全局页数据确认其索引等于公开 bundle，并检查所有引用对应的总览文案与波次范围。注入错误 locale 后第一目标重取、并发第二目标只取一次。删除一张卡时连续两次展开均不可用，却只读一次分片，因为引用完整性在缓存成功后才检查。这是故障模拟，不是生产缺卡。未来共享 loader 要能主动淘汰不完整数据。

## 从敌方页出发还缺什么

`EnemyDetailPage.svelte` 已有模板、默认与选中变体、等级、技能和该变体向外的召唤信息。独立展示还需正向可用性摘要、当前语言按模板读取器、完整 references、命中关卡 label 和全槽位波次结构。赛期名称、日程、等级、卡片数值已经在 shard。状态用 `endgamePeriodStatus` 在客户端更新。模式文案、位置计算与链接函数均可复用，不能解析字典键猜顺序。若纳入反向召唤，还需目标归桶、宿主 locator、关系类别和目标的继承后展示属性。建议把结构枚举与位置元数据共享给投影层，将别名、召回、搜索窗口留给搜索。见[方案测量](04-data-contract-and-performance.md)。
