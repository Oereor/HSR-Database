# 遗器评分 V2 数学与维护契约

本文件是 Rating V2 规范。1505 使用已批准的 NECK / PhysicalAddedRatio / 0.4 覆盖，并保留上游 missing 证据。

## 来源和映射

输入来自 upstream.lock.json 锁定的 TurnBasedGameData，经共享 source registry、lossless raw adapter 和 locale-neutral 派生，进入 生成清单的 runtime/relic-rating-v2.json。Profile schema 6 记录实际 source SHA、八份来源经无损解析及稳定序列化后的内容 SHA-256、主／副映射版本、U 版本与语义 digest。生产不读取相邻仓库。

人工 policy schema 2 的 sourceDigests 绑定已审核的八份输入内容；sourceCommit 保留批准历史。来源内容未变时允许跨 commit 复用审批；来源内容改变时必须人工复核，生成器不更新审批 digest。该审批身份独立于 Profile semanticDigest，具体操作见 [Profile 维护](profile-maintenance.md)。

两份 AvatarValue 提供独立主、副类别偏好；两份 BaseValue 只校验类别到 canonical key 的完整映射，不作为额外乘数。regular/LD 与推荐表必须闭包一致；未知额外 LD 权重源、重复身份、未知字段、非法数值或元素枚举使生成失败。

固定 HP/ATK/DEF 与百分比使用独立 key。主词条只输出 registry 中合法的 key，不输出没有合法主槽的 DefenceDelta。三种 Flat 副词条的最终权重是对应类别偏好乘精确 4/9；百分比不折扣。其他副词条直接使用类别偏好。4/9 是本评分器政策，不宣称复刻官方公式。

伤害球只适用于角色本属性，显式接受 raw Thunder 与 domain Lightning 并映射到 ThunderAddedRatio。其他元素球是 inapplicable，权重零；推荐跨属性球必须复核。

present 保留真实偏好，包括显式零。missing 保留缺失状态；非推荐缺失适用 nonrecommended-missing-zero-v2。推荐缺失标为 blocked-recommended-missing-v2，角色不可评分，其零值仅是候选序列化占位，不参与归一或评分。非法输入被拒绝，不产生可消费的 Profile。推荐集合始终独立。

## 单件和配装

普通可变槽：M=max(合法、适用、present 的主权重)，要求 M>0；a=wMain/M；Q=clamp(actualMain/fiveStarPlus15SameSlotSameKey,0,1)。

副效用 U=Σ(actualSub/highRollReference)×effectiveSubWeight。评分解释与概率模型共用 U，不再次对 Flat 数值或 reference 折扣。P 是实际主词条条件下 Lens B CDF 百分位，不是理论上限百分比。

- 普通可变槽：pieceNormalized=0.35×a×Q+0.65×P。
- HEAD/HAND：pieceNormalized=P；适配度、主完成度为 null，主贡献零。
- 1506 NECK/OBJECT：显式角色 agnostic，pieceNormalized=P；与固定部位使用不同 mode 和理由。
- pieceScore=100×pieceNormalized，成功值限定 0–100；不确定输入明确 unavailable。

Effective Hits 只累计推荐副词条的真实 provider 次数。未推荐正权重可以增加 U，却不能增加 hits；次数不确定保留 partial/unavailable。

六槽权重为 0.1/0.1/0.2/0.2/0.2/0.2。主、副贡献分别加权一次，相加得到 statCompletion；FinalBuildScore=100×clamp(0.95×statCompletion+0.05×SetIntegrity)。Set Integrity 沿用 V1 的纯套装逻辑。Soft/Hard、面板阈值和 modifier 不属于 V2。普通完整配装在 statCompletion 内有效 Main/Sub 是 28/72，更多 agnostic 会减少主份额；Stat/Set 份额另行应用。

## 接口和分布

V2 normalization 只接收 canonical character build 与可信 runtime affixes。光锥、行迹或面板合成失败不阻止可解析遗器评分。共享 panel synthesis 继续服务玩家面板。

presentation 为 version:3、algorithmVersion:3。单件包含 mainMode、mainSuitability、可选 mainCompletion、主／副贡献、U、P、hits 与真实副权重解释；Build 包含 statCompletion、加权主／副贡献、Set Integrity 和 hits。没有 accepted/mismatch、Soft/Hard 或 panel-unavailable 字段。

副百分位是同一有效权重、同一主词条条件的一件自然五星 +15 遗器的效用不超过当前遗器的概率。算法按主副词条互斥计算组合质量，使用实际词条档位和强化规则求右连续 CDF。浏览器在 Worker 内按需查询并复用分布。主权重、套装和展示配置独立于副词条分布键。

数学推导、抽样复核和基准测量见 [确定性概率算法](deterministic-probability.md)。

## 命令和切换

配置 HSR_DATA_ROOT 为已准备的正式 pin 后：

```text
pnpm data:sync
pnpm relic-score:v2:profiles:generate
pnpm relic-score:v2:review
pnpm relic-score:v2:validate
pnpm relic-score:v2:inspect --character=1505
pnpm relic-score:v2:score --input=canonical-build.json
pnpm relic-score:farming:validate
```

审核输入在 `data/relic-score/v2/`，审核报告在本目录。评分命令接受 canonical build，直接使用当前锁定数据与概率模型。上游补齐字段、推荐消失或评分来源内容变化时需要复核。
