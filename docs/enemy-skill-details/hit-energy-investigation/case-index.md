# 候选案例索引

由脚本生成。保留 Phase 1 两因子候选以供对照。Phase 2A 记录三因子候选、证据分类和独立能量操作。技能名来自上游简中投影或 TextMap。
配置引用以 TurnBasedGameData 为根，井号后是零基 JSON Pointer。每例最多列 12 个节点，完整链见 binding-tasks.tsv 和 call-paths.tsv。

## 两种比例均非 1

- 丰饶灵兽•长右（错误） · 猿啼 · 2023021:202302101:202302104
- 配置与阶段 · monster-directory · 1 · Skill05 · Monster_W2_Beast02_00_RLElite_Skill05_Phase01 · SelectEntity/AllEnemy
- Character Config · `Config/ConfigCharacter/Monster/Monster_W2_Beast02_00_Config_RLElite.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/753`
- 基础值与生效参数 · 10 · `{"skill":["2.5"]}`
- 技能描述 · 对我方全体造成少量量子属性伤害。
- Phase 1 候选 · `{"explicit":{"coverage":"sequential-by-target","values":["all=10"]},"ratio0":{"coverage":"sequential-by-target","values":["all=10"]},"ratio1":{"coverage":"sequential-by-target","values":["all=10"]},"base0Explicit":{"coverage":"sequential-by-target","values":["all=10"]},"base0Ratio0":{"coverage":"sequential-by-target","values":["all=10"]},"base0Ratio1":{"coverage":"sequential-by-target","values":["all=10"]}}`
- Phase 2A · `{"status":"candidate","estimates":{"three_factor_explicit":{"scope":"complete","values":["all=4.4"]},"three_factor_split1":{"scope":"complete","values":["all=4.4"]},"three_factor_base0":{"scope":"complete","values":["all=4.4"]},"three_factor_ratio1":{"scope":"complete","values":["all=4.4"]},"three_factor_all_defaults":{"scope":"complete","values":["all=4.4"]}},"models":[{"target":"all","origin":"Config/ConfigAbility/Monster/Monster_W2_Beast02_00_Ability_RLElite.json#/AbilityList/10/OnStart","context":"linear","tasks":3,"splitSum":"1","configured":3,"unweighted":"10","product":"4.4","embedded":"10","normalized":"4.4","doubleWeighted":3}],"reasons":["both-ratios-non-unit"]}`
- 主要限制 · sequential-by-target

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W2_Beast02_00_RLElite_Skill05_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Beast02_00_Ability_RLElite.json#/AbilityList/10/OnStart/6 | AllEnemy  | [{"IsDynamic":false,"FixedValue":{"Value":"0.6"}},{"IsDynamic":false,"FixedValue":{"Value":"0.6"}},"","",null,"0.6"] | {"attackType":"Normal","damageScale":"2.5"} |
| Monster_W2_Beast02_00_RLElite_Skill05_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Beast02_00_Ability_RLElite.json#/AbilityList/10/OnStart/8 | AllEnemy  | [{"IsDynamic":false,"FixedValue":{"Value":"0.2"}},{"IsDynamic":false,"FixedValue":{"Value":"0.2"}},"","",null,"0.2"] | {"attackType":"Normal","damageScale":"2.5"} |
| Monster_W2_Beast02_00_RLElite_Skill05_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Beast02_00_Ability_RLElite.json#/AbilityList/10/OnStart/10 | AllEnemy  | [{"IsDynamic":false,"FixedValue":{"Value":"0.2"}},{"IsDynamic":false,"FixedValue":{"Value":"0.2"}},"","",null,"0.2"] | {"attackType":"Normal","damageScale":"2.5"} |

## 圆幕先生独立比例扣能

- 惊梦剧团的圆幕先生 · 惊吓播报 · 3002010:3002010:300201002
- 配置与阶段 · monster-directory · 1 · Skill02 · Monster_W3_TV_00_Skill02_Phase01 · SelectEntity/AllEnemy
- Character Config · `Config/ConfigCharacter/Monster/Monster_W3_TV_00_Config.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/1036`
- StageConfig 直接名单样本 · 313081 Trial、313102 Trial、1012160 FarmElement
- 基础值与生效参数 · missing · `{"skill":["1.6","0.2"],"monsterCustomValues":{"FlopSide":-1}}`
- 技能描述 · 对我方全体造成少量量子属性伤害，并使我方全体能量减少。只能在【惊吓频道】状态下使用。
- Phase 1 候选 · `{"base0Explicit":{"coverage":"single","values":["all=0"]},"base0Ratio0":{"coverage":"single","values":["all=0"]},"base0Ratio1":{"coverage":"single","values":["all=0"]}}`
- Phase 2A · `{"status":"no-effect","estimates":{"three_factor_base0":{"scope":"complete","values":["all=0"]},"three_factor_all_defaults":{"scope":"complete","values":["all=0"]}},"models":[],"reasons":["base-missing"],"zero":"inferred-default"}`
- 主要限制 · base-missing

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W3_TV_00_Skill02_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W3_TV_00_Ability.json#/AbilityList/4/OnStart/8 | AllEnemy  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | {"attackType":"Normal","damageScale":"1.6"} |
| Monster_W3_TV_00_Skill02_Phase02 / ModifySPNew | Config/ConfigAbility/Monster/Monster_W3_TV_00_Ability.json#/AbilityList/4/OnStart/13 | AllLightTeamOnlyAddSPOnceForServant  | ["n/a","n/a","","",null,null] | {"FixedAddMaxSPRatio":{"expression":{"OpCodes":"AQAOEQ==","FixedValues":[],"DynamicHashes":[1182405826]},"reads":"AQAOEQ==:SkillParam(Skill02:1)","resolved":"-0.2","raw":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAOEQ==","FixedValues":[],"DynamicHashes":[1182405826]}},"operand":"0.2","operation":"negate-skill-param"}} |

## 同编码的点数扣能

- 蕉研组的助蕉 · 蕉吓学期 · 3002012:3002012:300201202
- 配置与阶段 · monster-directory · 1 · Skill02 · Monster_W3_TV_02_Skill02_Phase01 · SelectEntity/AllEnemy
- Character Config · `Config/ConfigCharacter/Monster/Monster_W3_TV_02_Config_IF.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/1045`
- 基础值与生效参数 · missing · `{"skill":["1","5"],"monsterCustomValues":{"FlopSide":-1,"HardLevel":1}}`
- 技能描述 · 对我方全体造成少量量子属性伤害，并使我方全体能量减少。只能在【课堂频道】状态下使用。
- Phase 1 候选 · `{"base0Explicit":{"coverage":"single","values":["all=0"]},"base0Ratio0":{"coverage":"single","values":["all=0"]},"base0Ratio1":{"coverage":"single","values":["all=0"]}}`
- Phase 2A · `{"status":"no-effect","estimates":{"three_factor_base0":{"scope":"complete","values":["all=0"]},"three_factor_all_defaults":{"scope":"complete","values":["all=0"]}},"models":[],"reasons":["base-missing"],"zero":"inferred-default"}`
- 主要限制 · base-missing

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W3_TV_02_Skill02_Phase02 / ModifySPNew | Config/ConfigAbility/Monster/Monster_W3_TV_02_Ability.json#/AbilityList/4/OnStart/13 | AllLightTeamOnlyAddSPOnceForServant  | ["n/a","n/a","","",null,null] | {"FixedAddValue":{"expression":{"OpCodes":"AQAOEQ==","FixedValues":[],"DynamicHashes":[1182405826]},"reads":"AQAOEQ==:SkillParam(Skill02:1)","resolved":"-5","raw":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAOEQ==","FixedValues":[],"DynamicHashes":[1182405826]}},"operand":"5","operation":"negate-skill-param"}} |

## 普通单体、比例 1

- 永冬灾影 · 霜冻重击 · 1022010:1022010:102201001
- 配置与阶段 · monster-directory · 1 · Skill01 · Monster_W1_Soldier01_02_Skill01_Phase01 · SelectEntity/EnemySelect
- Character Config · `Config/ConfigCharacter/Monster/Monster_W1_Soldier01_02_Config.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/471`
- StageConfig 直接名单样本 · 103202 Mainline、103208 Mainline、312100 Trial
- 基础值与生效参数 · 15 · `{"skill":["3","0.5"]}`
- 技能描述 · 对指定我方单体造成冰属性伤害，并使受到攻击的我方目标行动延后。
- Phase 1 候选 · `{"explicit":{"coverage":"single","values":["primary=15"]},"ratio0":{"coverage":"single","values":["primary=15"]},"ratio1":{"coverage":"single","values":["primary=15"]},"base0Explicit":{"coverage":"single","values":["primary=15"]},"base0Ratio0":{"coverage":"single","values":["primary=15"]},"base0Ratio1":{"coverage":"single","values":["primary=15"]}}`
- Phase 2A · `{"status":"derived-complete","estimates":{"three_factor_split1":{"scope":"complete","values":["primary=15"]},"three_factor_base0":{"scope":"complete","values":["primary=15"]},"three_factor_ratio1":{"scope":"complete","values":["primary=15"]},"three_factor_all_defaults":{"scope":"complete","values":["primary=15"]}},"models":[],"reasons":[],"scope":"complete","values":["primary=15"]}`
- 主要限制 · single

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W1_Soldier01_02_Skill01_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W1_Soldier01_02_Ability.json#/AbilityList/2/OnStart/3 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | {"damageScale":"3"} |

## 单体控制回调缺省比例

- 「星核猎手」卡芙卡 · 言灵 · 2004010:2004010:200401004
- 配置与阶段 · monster-directory · 1 · Skill05 · Monster_W2_Kafka_00_Skill05_Phase01 · SelectEntity/EnemySelect
- Character Config · `Config/ConfigCharacter/Monster/Monster_W2_Kafka_00_Config.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/517`
- StageConfig 直接名单样本 · 30004194 Challenge、30004252 Challenge、30005194 Challenge
- 基础值与生效参数 · 15 · `{"skill":["2","2","1.5","0.5","1.2"]}`
- 技能描述 · 使指定我方单体大概率陷入【支配】状态，并将其行动提前，立即随机攻击1名我方其他目标。
- Phase 1 候选 · `{}`
- Phase 2A · `{"status":"unresolved","estimates":{},"models":[],"reasons":["special-or-unowned-hit"]}`
- 主要限制 · ratio-or-target-unresolved

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W2_Kafka_00_Skill05_Phase02 / DamageByAttackProperty | Config/ConfigGlobalModifier/GlobalModifier_Common_Specific.json#/ModifierMap/MCommon_MindControl_Damage/_CallbackList/0/CallbackConfig/0/SuccessTaskList/9 | ParamEntity  | ["missing","missing","","",null,null] | modifier-callback callback retarget-context conditional {"event":"OnListenCharmMakeDamage","attackType":"Pursued","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQABAQQBAgUR","FixedValues":[],"DynamicHashes":[-1036062872,147321980,1060973310]}}} |

## 重复命中的非 1 比例

- 自动机兵•灰熊 · 破坏指令 · 1013010:1013010:101301009
- 配置与阶段 · monster-directory · 1 · Skill01 · WMonster_W1_Mecha_02_Skill01_Phase01 · SelectEntity/EnemySelect
- Character Config · `Config/ConfigCharacter/Monster/Monster_W1_Mecha03_00_Config.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/307`
- StageConfig 直接名单样本 · 1042010 Cocoon、1042011 Cocoon、1042012 Cocoon
- 基础值与生效参数 · 10 · `{"skill":["3"],"monsterCustomValues":{"Monster_RO_015_SummonID":1012021}}`
- 技能描述 · 对指定我方单体造成物理属性伤害。
- Phase 1 候选 · `{"explicit":{"coverage":"per-impact-only","values":["primary=2"]},"ratio0":{"coverage":"per-impact-only","values":["primary=2"]},"ratio1":{"coverage":"per-impact-only","values":["primary=2"]},"base0Explicit":{"coverage":"per-impact-only","values":["primary=2"]},"base0Ratio0":{"coverage":"per-impact-only","values":["primary=2"]},"base0Ratio1":{"coverage":"per-impact-only","values":["primary=2"]}}`
- Phase 2A · `{"status":"maintainer-confirmed","estimates":{"three_factor_split1":{"scope":"complete","values":["primary=10"]},"three_factor_base0":{"scope":"complete","values":["primary=10"]},"three_factor_ratio1":{"scope":"complete","values":["primary=10"]},"three_factor_all_defaults":{"scope":"complete","values":["primary=10"]}},"models":[],"reasons":[],"scope":"complete","values":["primary=10"]}`
- 主要限制 · per-impact-only

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| WMonster_W1_Mecha_02_Skill01_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W1_Mecha03_00_Ability.json#/AbilityList/2/OnStart/7/TaskList/0 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"0.2"}},"missing","","","5","0.2"] | repeat {"loopCount":"5","attackType":"Normal","damageScale":"0.6"} |

## 有基础值、未找到伤害任务

- 托帕幻象 · 漫长冰期的预兆 · 1004015:1004015:100401504
- 配置与阶段 · monster-directory · 1 · Skill04 · Boss_Cocolia_RL_Skill04_Phase01_VS · SelectEntity/Caster
- Character Config · `Config/ConfigCharacter/Monster/Monster_W1_CocoliaP1_00_Config_VS.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/92`
- StageConfig 直接名单样本 · 4190010 FightFest（有 StageAbility）、4190011 FightFest（有 StageAbility）、4190012 FightFest（有 StageAbility）
- 基础值与生效参数 · 10 · `{"skill":["1.5","1","1","1.125"],"monsterCustomValues":{"Ice_Lance_ID":100201508,"Ice_Lance_ID_2":100201608,"Ice_Lance_ID_3":100201509,"Ice_Lance_ID_4":100201609}}`
- 技能描述 · 召唤4个【冰锋】。
- Phase 1 候选 · `{}`
- Phase 2A · `{"status":"unresolved","estimates":{},"models":[],"reasons":["special-or-unowned-hit"]}`
- 主要限制 · other-effects-only

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Boss_Cocolia_RL_Skill04_Phase02_VS / SummonMonster | Config/ConfigAbility/Monster/Monster_W1_CocoliaP1_00_Ability_VS.json#/AbilityList/4/OnStart/3 |   | ["n/a","n/a","","",null,null] | {"SummonMonsterDataList":[{"MonsterIDFromCustomValue":{"Hash":"-2799204"},"LocationType":"Last"}]} |
| Boss_Cocolia_RL_Skill04_Phase02_VS / SummonMonster | Config/ConfigAbility/Monster/Monster_W1_CocoliaP1_00_Ability_VS.json#/AbilityList/4/OnStart/4 |   | ["n/a","n/a","","",null,null] | {"SummonMonsterDataList":[{"MonsterIDFromCustomValue":{"Hash":"-2799204"},"LocationType":"Last"}]} |
| Boss_Cocolia_RL_Skill04_Phase02_VS / SummonMonster | Config/ConfigAbility/Monster/Monster_W1_CocoliaP1_00_Ability_VS.json#/AbilityList/4/OnStart/5 |   | ["n/a","n/a","","",null,null] | {"SummonMonsterDataList":[{"MonsterIDFromCustomValue":{"Hash":"-1568883145"},"LocationType":"First"}]} |
| Boss_Cocolia_RL_Skill04_Phase02_VS / SummonMonster | Config/ConfigAbility/Monster/Monster_W1_CocoliaP1_00_Ability_VS.json#/AbilityList/4/OnStart/6 |   | ["n/a","n/a","","",null,null] | {"SummonMonsterDataList":[{"MonsterIDFromCustomValue":{"Hash":"-1568883145"},"LocationType":"First"}]} |
| Common_Servant_Forcekill / ForceKill | Config/ConfigAbility/Common_Additional_Ability.json#/AbilityList/0/OnStart/0 | AbilityTargetEntity CasterSummonedMinions:random | ["n/a","n/a","","",null,null] | retarget-context modifier-callback callback conditional inserted-action external-ability {"event":"OnListenCharacterDie"} |

## 无基础值、存在伤害任务

- 步离战首•呼雷 · 裂地三舍，寸草不留 · 2034010:2034010:203401003
- 配置与阶段 · monster-directory · 2 · Skill04 · Monster_W2_LycanKing_00_Skill04_Phase01 · SelectEntity/AllEnemy
- Character Config · `Config/ConfigCharacter/Monster/Monster_W2_LycanKing_00_Config.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/925`
- StageConfig 直接名单样本 · 312059 Trial、30108122 Challenge、30109052 Challenge
- 基础值与生效参数 · missing · `{"skill":["0.2","0.3","0.5","1000"],"monsterCustomValues":{"WolfSummon01":203201003,"WolfSummon02":203202004}}`
- 技能描述 · 使除自身外的所有目标行动延后，并造成少量雷属性伤害。
- Phase 1 候选 · `{"base0Explicit":{"coverage":"single","values":["all=0"]},"base0Ratio0":{"coverage":"single","values":["all=0"]},"base0Ratio1":{"coverage":"single","values":["all=0"]}}`
- Phase 2A · `{"status":"maintainer-confirmed","estimates":{"three_factor_base0":{"scope":"complete","values":["all=0"]},"three_factor_all_defaults":{"scope":"complete","values":["all=0"]}},"models":[],"reasons":["base-missing"],"zero":"maintainer-confirmed"}`
- 主要限制 · base-missing

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W2_LycanKing_00_Skill04_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_LycanKing_00_Ability.json#/AbilityList/14/OnStart/6 | AllEnemy  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | {"attackType":"Normal","damageScale":"0.5"} |
| Monster_W2_LycanKing_00_Skill04_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_LycanKing_00_Ability.json#/AbilityList/14/OnStart/7 | AllTeammate  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | {"attackType":"Normal","damageScale":"1000"} |

## 同一击的伤害分段与回能比例不同

- 「星核猎手」卡芙卡 · 残酷 · 2004010:2004010:200401006
- 配置与阶段 · monster-directory · 1 · Skill06 · Monster_W2_Kafka_00_Skill06_Phase01 · SelectEntity/EnemySelect
- Character Config · `Config/ConfigCharacter/Monster/Monster_W2_Kafka_00_Config.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/519`
- StageConfig 直接名单样本 · 30004194 Challenge、30004252 Challenge、30005194 Challenge
- 基础值与生效参数 · 10 · `{"skill":["1","1"]}`
- 技能描述 · 当敌方除卡芙卡外的目标或我方陷入【支配】状态的目标对我方陷入触电状态的主目标进行攻击时，追加1次雷属性攻击。该效果每回合只触发1次。
- Phase 1 候选 · `{"explicit":{"coverage":"sequential-by-target","values":["primary=60"]},"ratio0":{"coverage":"sequential-by-target","values":["primary=60"]},"ratio1":{"coverage":"sequential-by-target","values":["primary=60"]},"base0Explicit":{"coverage":"sequential-by-target","values":["primary=60"]},"base0Ratio0":{"coverage":"sequential-by-target","values":["primary=60"]},"base0Ratio1":{"coverage":"sequential-by-target","values":["primary=60"]}}`
- Phase 2A · `{"status":"maintainer-confirmed","estimates":{"three_factor_explicit":{"scope":"complete","values":["primary=10"]},"three_factor_split1":{"scope":"complete","values":["primary=10"]},"three_factor_base0":{"scope":"complete","values":["primary=10"]},"three_factor_ratio1":{"scope":"complete","values":["primary=10"]},"three_factor_all_defaults":{"scope":"complete","values":["primary=10"]}},"models":[{"target":"primary","origin":"Config/ConfigAbility/Monster/Monster_W2_Kafka_00_Ability.json#/AbilityList/13/OnStart","context":"linear","tasks":6,"splitSum":"1","configured":6,"unweighted":"60","product":"10","embedded":"10","normalized":"10","doubleWeighted":0}],"reasons":[],"scope":"complete","values":["primary=10"]}`
- 主要限制 · sequential-by-target

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W2_Kafka_00_Skill06_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Kafka_00_Ability.json#/AbilityList/13/OnStart/9 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},{"IsDynamic":false,"FixedValue":{"Value":"0.15"}},"","",null,"1"] | {"attackType":"Normal","damageScale":"1"} |
| Monster_W2_Kafka_00_Skill06_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Kafka_00_Ability.json#/AbilityList/13/OnStart/12 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},{"IsDynamic":false,"FixedValue":{"Value":"0.15"}},"","",null,"1"] | {"attackType":"Normal","damageScale":"1"} |
| Monster_W2_Kafka_00_Skill06_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Kafka_00_Ability.json#/AbilityList/13/OnStart/15 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},{"IsDynamic":false,"FixedValue":{"Value":"0.15"}},"","",null,"1"] | {"attackType":"Normal","damageScale":"1"} |
| Monster_W2_Kafka_00_Skill06_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Kafka_00_Ability.json#/AbilityList/13/OnStart/18 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},{"IsDynamic":false,"FixedValue":{"Value":"0.15"}},"","",null,"1"] | {"attackType":"Normal","damageScale":"1"} |
| Monster_W2_Kafka_00_Skill06_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Kafka_00_Ability.json#/AbilityList/13/OnStart/21 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},{"IsDynamic":false,"FixedValue":{"Value":"0.15"}},"","",null,"1"] | {"attackType":"Normal","damageScale":"1"} |
| Monster_W2_Kafka_00_Skill06_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Kafka_00_Ability.json#/AbilityList/13/OnStart/24 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},{"IsDynamic":false,"FixedValue":{"Value":"0.25"}},"","",null,"1"] | {"attackType":"Normal","damageScale":"1"} |

## 同目标多段、比率和等于 1

- 云骑骁卫•彦卿 · 快哉风 · 2004020:2004020:200402001
- 配置与阶段 · monster-directory · 1 · Skill01 · Monster_W2_Yanqing_00_Skill01_Phase01 · SelectEntity/EnemySelect
- Character Config · `Config/ConfigCharacter/Monster/Monster_W2_Yanqing_00_Config.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/574`
- StageConfig 直接名单样本 · 30002022 Challenge、30007212 Challenge、30008212 Challenge
- 基础值与生效参数 · 10 · `{"skill":["3.5"],"monsterCustomValues":{"W2_Yanqing_00_Skill02_SummonID01":2002020,"W2_Yanqing_00_Skill02_SummonID02":2002021}}`
- 技能描述 · 对指定我方单体造成冰属性伤害。
- Phase 1 候选 · `{"explicit":{"coverage":"sequential-by-target","values":["primary=10"]},"ratio0":{"coverage":"sequential-by-target","values":["primary=10"]},"ratio1":{"coverage":"sequential-by-target","values":["primary=10"]},"base0Explicit":{"coverage":"sequential-by-target","values":["primary=10"]},"base0Ratio0":{"coverage":"sequential-by-target","values":["primary=10"]},"base0Ratio1":{"coverage":"sequential-by-target","values":["primary=10"]}}`
- Phase 2A · `{"status":"derived-complete","estimates":{"three_factor_split1":{"scope":"complete","values":["primary=10"]},"three_factor_base0":{"scope":"complete","values":["primary=10"]},"three_factor_ratio1":{"scope":"complete","values":["primary=10"]},"three_factor_all_defaults":{"scope":"complete","values":["primary=10"]}},"models":[],"reasons":[],"scope":"complete","values":["primary=10"]}`
- 主要限制 · sequential-by-target

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W2_Yanqing_00_Skill01_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Yanqing_00_Ability.json#/AbilityList/2/OnStart/5 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"0.5"}},"missing","","",null,"0.5"] | {"damageScale":"1.75"} |
| Monster_W2_Yanqing_00_Skill01_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Yanqing_00_Ability.json#/AbilityList/2/OnStart/7 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"0.5"}},"missing","","",null,"0.5"] | {"damageScale":"1.75"} |

## 同目标多段、比率和不等于 1

- 「星核猎手」卡芙卡 · 残酷 · 2004010:2004010:200401006
- 配置与阶段 · monster-directory · 1 · Skill06 · Monster_W2_Kafka_00_Skill06_Phase01 · SelectEntity/EnemySelect
- Character Config · `Config/ConfigCharacter/Monster/Monster_W2_Kafka_00_Config.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/519`
- StageConfig 直接名单样本 · 30004194 Challenge、30004252 Challenge、30005194 Challenge
- 基础值与生效参数 · 10 · `{"skill":["1","1"]}`
- 技能描述 · 当敌方除卡芙卡外的目标或我方陷入【支配】状态的目标对我方陷入触电状态的主目标进行攻击时，追加1次雷属性攻击。该效果每回合只触发1次。
- Phase 1 候选 · `{"explicit":{"coverage":"sequential-by-target","values":["primary=60"]},"ratio0":{"coverage":"sequential-by-target","values":["primary=60"]},"ratio1":{"coverage":"sequential-by-target","values":["primary=60"]},"base0Explicit":{"coverage":"sequential-by-target","values":["primary=60"]},"base0Ratio0":{"coverage":"sequential-by-target","values":["primary=60"]},"base0Ratio1":{"coverage":"sequential-by-target","values":["primary=60"]}}`
- Phase 2A · `{"status":"maintainer-confirmed","estimates":{"three_factor_explicit":{"scope":"complete","values":["primary=10"]},"three_factor_split1":{"scope":"complete","values":["primary=10"]},"three_factor_base0":{"scope":"complete","values":["primary=10"]},"three_factor_ratio1":{"scope":"complete","values":["primary=10"]},"three_factor_all_defaults":{"scope":"complete","values":["primary=10"]}},"models":[{"target":"primary","origin":"Config/ConfigAbility/Monster/Monster_W2_Kafka_00_Ability.json#/AbilityList/13/OnStart","context":"linear","tasks":6,"splitSum":"1","configured":6,"unweighted":"60","product":"10","embedded":"10","normalized":"10","doubleWeighted":0}],"reasons":[],"scope":"complete","values":["primary=10"]}`
- 主要限制 · sequential-by-target

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W2_Kafka_00_Skill06_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Kafka_00_Ability.json#/AbilityList/13/OnStart/9 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},{"IsDynamic":false,"FixedValue":{"Value":"0.15"}},"","",null,"1"] | {"attackType":"Normal","damageScale":"1"} |
| Monster_W2_Kafka_00_Skill06_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Kafka_00_Ability.json#/AbilityList/13/OnStart/12 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},{"IsDynamic":false,"FixedValue":{"Value":"0.15"}},"","",null,"1"] | {"attackType":"Normal","damageScale":"1"} |
| Monster_W2_Kafka_00_Skill06_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Kafka_00_Ability.json#/AbilityList/13/OnStart/15 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},{"IsDynamic":false,"FixedValue":{"Value":"0.15"}},"","",null,"1"] | {"attackType":"Normal","damageScale":"1"} |
| Monster_W2_Kafka_00_Skill06_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Kafka_00_Ability.json#/AbilityList/13/OnStart/18 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},{"IsDynamic":false,"FixedValue":{"Value":"0.15"}},"","",null,"1"] | {"attackType":"Normal","damageScale":"1"} |
| Monster_W2_Kafka_00_Skill06_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Kafka_00_Ability.json#/AbilityList/13/OnStart/21 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},{"IsDynamic":false,"FixedValue":{"Value":"0.15"}},"","",null,"1"] | {"attackType":"Normal","damageScale":"1"} |
| Monster_W2_Kafka_00_Skill06_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Kafka_00_Ability.json#/AbilityList/13/OnStart/24 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},{"IsDynamic":false,"FixedValue":{"Value":"0.25"}},"","",null,"1"] | {"attackType":"Normal","damageScale":"1"} |

## 多段带缺省比例

- 炽燃徘徊者（错误） · 爆裂缭灼 · 1023011:1023011:102301106
- 配置与阶段 · monster-directory · 1 · Skill08 · Monster_W1_Mecha_Fire_Skill08_Phase01 · SelectEntity/AllEnemy
- Character Config · `Config/ConfigCharacter/Monster/Monster_W1_Mecha04_01_Config_A.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/483`
- StageConfig 直接名单样本 · 899990040 VerseSimulation、899990041 VerseSimulation、899990042 VerseSimulation
- 基础值与生效参数 · 10 · `{"skill":["2","1","1"]}`
- 技能描述 · 对我方全体造成火属性伤害，使陷入灼烧状态的我方目标发生爆炸同时对自身及相邻目标造成火属性伤害，同时解除该目标的灼烧状态。
- Phase 1 候选 · `{"ratio0":{"coverage":"per-impact-only","values":["all=10","AllEnemy:random:1/ParamEntity=0","AllEnemy:random:1/ParamEntityAdjoinEntity=0"]},"ratio1":{"coverage":"per-impact-only","values":["all=10","AllEnemy:random:1/ParamEntity=10","AllEnemy:random:1/ParamEntityAdjoinEntity=10"]},"base0Ratio0":{"coverage":"per-impact-only","values":["all=10","AllEnemy:random:1/ParamEntity=0","AllEnemy:random:1/ParamEntityAdjoinEntity=0"]},"base0Ratio1":{"coverage":"per-impact-only","values":["all=10","AllEnemy:random:1/ParamEntity=10","AllEnemy:random:1/ParamEntityAdjoinEntity=10"]}}`
- Phase 2A · `{"status":"partial","estimates":{"three_factor_split1":{"scope":"partial","values":["all=10"]},"three_factor_base0":{"scope":"partial","values":["all=10"]},"three_factor_ratio1":{"scope":"partial","values":["all=10","AllEnemy:random:1/ParamEntity=10","AllEnemy:random:1/ParamEntityAdjoinEntity=10"]},"three_factor_all_defaults":{"scope":"partial","values":["all=10","AllEnemy:random:1/ParamEntity=10","AllEnemy:random:1/ParamEntityAdjoinEntity=10"]}},"models":[],"reasons":["hit-ratio-missing","overlapping-target-groups","runtime-path-or-target"]}`
- 主要限制 · ratio-or-target-unresolved

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W1_Mecha_Fire_Skill08_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W1_Mecha04_01_Ability.json#/AbilityList/9/OnStart/4 | AllEnemy  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | {"attackType":"Normal","damageScale":"1"} |
| Monster_W1_Mecha_Fire_Skill08_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W1_Mecha04_01_Ability.json#/AbilityList/9/OnStart/8/TaskList/0/TaskList/0 | ParamEntity AllEnemy:random:1 | ["missing","missing","","",null,null] | repeat retarget-context conditional {"loopCount":"unknown","attackType":"Normal","damageScale":"2"} |
| Monster_W1_Mecha_Fire_Skill08_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W1_Mecha04_01_Ability.json#/AbilityList/9/OnStart/8/TaskList/0/TaskList/1 | ParamEntityAdjoinEntity AllEnemy:random:1 | ["missing","missing","","",null,null] | repeat retarget-context conditional {"loopCount":"unknown","attackType":"Normal","damageScale":"1"} |

## 扩散主目标及相邻目标

- 银鬃炮手 · 炮击 · 1002030:1002030:100203001
- 配置与阶段 · monster-directory · 1 · Skill01 · Monster_W1_Soldier04_00_Skill01_Phase01 · SelectEntity/EnemySelect
- Character Config · `Config/ConfigCharacter/Monster/Monster_W1_Soldier04_00_Config.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/16`
- StageConfig 直接名单样本 · 103209 Mainline、312121 Trial、312129 Trial
- 基础值与生效参数 · 10 · `{"skill":["1.3","1"]}`
- 技能描述 · 对指定我方单体及其相邻目标造成少量物理属性伤害。
- Phase 1 候选 · `{"explicit":{"coverage":"by-target","values":["primary=10","adjacent=10"]},"ratio0":{"coverage":"by-target","values":["primary=10","adjacent=10"]},"ratio1":{"coverage":"by-target","values":["primary=10","adjacent=10"]},"base0Explicit":{"coverage":"by-target","values":["primary=10","adjacent=10"]},"base0Ratio0":{"coverage":"by-target","values":["primary=10","adjacent=10"]},"base0Ratio1":{"coverage":"by-target","values":["primary=10","adjacent=10"]}}`
- Phase 2A · `{"status":"derived-complete","estimates":{"three_factor_split1":{"scope":"complete","values":["primary=10","adjacent=10"]},"three_factor_base0":{"scope":"complete","values":["primary=10","adjacent=10"]},"three_factor_ratio1":{"scope":"complete","values":["primary=10","adjacent=10"]},"three_factor_all_defaults":{"scope":"complete","values":["primary=10","adjacent=10"]}},"models":[],"reasons":[],"scope":"complete","values":["primary=10","adjacent=10"]}`
- 主要限制 · by-target

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W1_Soldier04_00_Skill01_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W1_Soldier04_00_Ability.json#/AbilityList/1/OnStart/5 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | {"damageScale":"1.3"} |
| Monster_W1_Soldier04_00_Skill01_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W1_Soldier04_00_Ability.json#/AbilityList/1/OnStart/6 | AbilityTargetAdjoinEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | {"damageScale":"1"} |

## 扩散主、邻比例不同

- 外宇宙之冰（错误） · 碎冰裂寒 · 8003011:8003011:800301106
- 配置与阶段 · monster-directory · 1 · Skill06 · Monster_XP_Elite01_01_Skill06_Phase01 · SelectEntity/EnemySelect
- Character Config · `Config/ConfigCharacter/Monster/Monster_XP_Elite01_01_Config_A.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/3219`
- StageConfig 直接名单样本 · 899990060 VerseSimulation、899990061 VerseSimulation、899990062 VerseSimulation
- 基础值与生效参数 · 15 · `{"skill":["4","2"]}`
- 技能描述 · 对陷入冻结状态的我方目标造成冰属性伤害，同时使其冻结状态解除，并对其相邻目标造成冰属性伤害。
- Phase 1 候选 · `{"explicit":{"coverage":"by-target","values":["primary=15","adjacent=7.5"]},"ratio0":{"coverage":"by-target","values":["primary=15","adjacent=7.5"]},"ratio1":{"coverage":"by-target","values":["primary=15","adjacent=7.5"]},"base0Explicit":{"coverage":"by-target","values":["primary=15","adjacent=7.5"]},"base0Ratio0":{"coverage":"by-target","values":["primary=15","adjacent=7.5"]},"base0Ratio1":{"coverage":"by-target","values":["primary=15","adjacent=7.5"]}}`
- Phase 2A · `{"status":"derived-complete","estimates":{"three_factor_split1":{"scope":"complete","values":["primary=15","adjacent=7.5"]},"three_factor_base0":{"scope":"complete","values":["primary=15","adjacent=7.5"]},"three_factor_ratio1":{"scope":"complete","values":["primary=15","adjacent=7.5"]},"three_factor_all_defaults":{"scope":"complete","values":["primary=15","adjacent=7.5"]}},"models":[],"reasons":[],"scope":"complete","values":["primary=15","adjacent=7.5"]}`
- 主要限制 · by-target

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_XP_Elite01_01_Skill06_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_XP_Elite01_01_Ability.json#/AbilityList/12/OnStart/4 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | {"attackType":"Normal","damageScale":"4"} |
| Monster_XP_Elite01_01_Skill06_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_XP_Elite01_01_Ability.json#/AbilityList/12/OnStart/6 | AbilityTargetAdjoinEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"0.5"}},"missing","","",null,"0.5"] | {"attackType":"Normal","damageScale":"2"} |

## 全体攻击

- 杰帕德 · 极寒瀑流 · 1004020:1004020:100402004
- 配置与阶段 · monster-directory · 1 · Skill04 · Monster_W1_Gepard_00_Skill04_Phase01 · SelectEntity/AllEnemy
- Character Config · `Config/ConfigCharacter/Monster/Monster_W1_Gepard_00_Config.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/114`
- StageConfig 直接名单样本 · 30001151 Challenge、30001164 Challenge、30001194 Challenge
- 基础值与生效参数 · 15 · `{"skill":["3.5"],"monsterCustomValues":{"SummonID01":1002050,"SummonID02":1002030}}`
- 技能描述 · 对我方全体造成冰属性伤害。
- Phase 1 候选 · `{"explicit":{"coverage":"single","values":["all=15"]},"ratio0":{"coverage":"single","values":["all=15"]},"ratio1":{"coverage":"single","values":["all=15"]},"base0Explicit":{"coverage":"single","values":["all=15"]},"base0Ratio0":{"coverage":"single","values":["all=15"]},"base0Ratio1":{"coverage":"single","values":["all=15"]}}`
- Phase 2A · `{"status":"derived-complete","estimates":{"three_factor_split1":{"scope":"complete","values":["all=15"]},"three_factor_base0":{"scope":"complete","values":["all=15"]},"three_factor_ratio1":{"scope":"complete","values":["all=15"]},"three_factor_all_defaults":{"scope":"complete","values":["all=15"]}},"models":[],"reasons":[],"scope":"complete","values":["all=15"]}`
- 主要限制 · single

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W1_Gepard_00_Skill04_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W1_Gepard_00_Ability.json#/AbilityList/11/OnStart/6 | AllEnemy  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | {"attackType":"Normal","damageScale":"3.5"} |

## 弹射或重复随机选目标

- 蛮神，疯王，纷争的化身 · 那矛尖刺入天帷 · 4014012:4014012:401401207
- 配置与阶段 · monster-directory · unrestricted · Skill04 · Monster_W4_Nikadory_00_Skill04_Phase01 · SelectEntity/AllEnemy
- Character Config · `Config/ConfigCharacter/Monster/Monster_W4_Nikadory_00_Config_WithHearse.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/1921`
- 基础值与生效参数 · 5 · `{"skill":["0.9","5","10"]}`
- 技能描述 · 连续对我方随机单体目标造成少量虚数属性伤害。
- Phase 1 候选 · `{"explicit":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]},"ratio0":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]},"ratio1":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]},"base0Explicit":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]},"base0Ratio0":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]},"base0Ratio1":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]}}`
- Phase 2A · `{"status":"derived-per-impact","estimates":{"three_factor_split1":{"scope":"partial","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]},"three_factor_base0":{"scope":"partial","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]},"three_factor_ratio1":{"scope":"partial","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]},"three_factor_all_defaults":{"scope":"partial","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]}},"models":[],"reasons":["runtime-path-or-target"],"scope":"per-impact","values":["impact=5"]}`
- 主要限制 · per-impact-only

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W4_Nikadory_00_Skill04_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W4_Nikadory_00_Ability.json#/AbilityList/9/OnStart/14/TaskList/0/TaskList/2 | ParamEntity TauntOrRandomEnemy:random:1 | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | repeat retarget-context conditional {"loopCount":"1","attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-978129330]}}} |
| Monster_W4_Nikadory_00_Skill04_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W4_Nikadory_00_Ability.json#/AbilityList/9/OnStart/16/TaskList/0/TaskList/2 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | retarget-context repeat conditional {"loopCount":"unknown","attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-978129330]}}} |
| Monster_W4_Nikadory_00_Skill04_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W4_Nikadory_00_Ability.json#/AbilityList/9/OnStart/16/TaskList/0/FailedTaskList/0/TaskList/2 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | retarget-context repeat conditional task-list-owner:Retarget {"loopCount":"unknown","attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-978129330]}}} |

## 强化弹射

- 蛮神，疯王，纷争的化身 · 令昼与夜都焚毁 · 4014012:4014012:401401208
- 配置与阶段 · monster-directory · 1,2 · Skill14 · Monster_W4_Nikadory_00_Skill14_Phase01 · SelectEntity/AllEnemy
- Character Config · `Config/ConfigCharacter/Monster/Monster_W4_Nikadory_00_Config_WithHearse.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/1922`
- 基础值与生效参数 · 5 · `{"skill":[]}`
- 技能描述 · 连续对我方随机单体目标造成少量虚数属性伤害。
- Phase 1 候选 · `{"explicit":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]},"ratio0":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]},"ratio1":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]},"base0Explicit":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]},"base0Ratio0":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]},"base0Ratio1":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]}}`
- Phase 2A · `{"status":"derived-per-impact","estimates":{"three_factor_split1":{"scope":"partial","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]},"three_factor_base0":{"scope":"partial","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]},"three_factor_ratio1":{"scope":"partial","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]},"three_factor_all_defaults":{"scope":"partial","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=5"]}},"models":[],"reasons":["runtime-path-or-target"],"scope":"per-impact","values":["impact=5"]}`
- 主要限制 · per-impact-only

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W4_Nikadory_00_Skill14_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W4_Nikadory_00_Ability.json#/AbilityList/25/OnStart/15/TaskList/0/TaskList/2 | ParamEntity TauntOrRandomEnemy:random:1 | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | repeat retarget-context conditional {"loopCount":"1","attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-978129330]}}} |
| Monster_W4_Nikadory_00_Skill14_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W4_Nikadory_00_Ability.json#/AbilityList/25/OnStart/17/TaskList/0/TaskList/1/SuccessTaskList/1 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | retarget-context repeat conditional {"loopCount":"unknown","attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-978129330]}}} |
| Monster_W4_Nikadory_00_Skill14_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W4_Nikadory_00_Ability.json#/AbilityList/25/OnStart/17/TaskList/0/TaskList/1/FailedTaskList/1 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | retarget-context repeat conditional {"loopCount":"unknown","attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-978129330]}}} |
| Monster_W4_Nikadory_00_Skill14_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W4_Nikadory_00_Ability.json#/AbilityList/25/OnStart/17/TaskList/0/FailedTaskList/0/TaskList/1/SuccessTaskList/1 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | retarget-context repeat conditional task-list-owner:Retarget {"loopCount":"unknown","attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-978129330]}}} |
| Monster_W4_Nikadory_00_Skill14_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W4_Nikadory_00_Ability.json#/AbilityList/25/OnStart/17/TaskList/0/FailedTaskList/0/TaskList/1/FailedTaskList/1 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | retarget-context repeat conditional task-list-owner:Retarget {"loopCount":"unknown","attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-978129330]}}} |

## 投射物命中回调

- 可可利亚 · 永囚于此的白霜 · 1004010:1004010:100401004
- 配置与阶段 · monster-directory · 1 · Skill04 · Boss_Cocolia_P1_Skill04_Phase01 · SelectEntity/EnemySelect
- Character Config · `Config/ConfigCharacter/Monster/Monster_W1_CocoliaP1_00_Config.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/50`
- StageConfig 直接名单样本 · 30001152 Challenge、30001252 Challenge、30002252 Challenge
- 基础值与生效参数 · 10 · `{"skill":["1.5","2","1.5"]}`
- 技能描述 · 对指定我方单体造成少量冰属性伤害，并有大概率使受到攻击的我方目标陷入冻结状态。
- Phase 1 候选 · `{"explicit":{"coverage":"per-impact-only","values":["primary=10"]},"ratio0":{"coverage":"per-impact-only","values":["primary=10"]},"ratio1":{"coverage":"per-impact-only","values":["primary=10"]},"base0Explicit":{"coverage":"per-impact-only","values":["primary=10"]},"base0Ratio0":{"coverage":"per-impact-only","values":["primary=10"]},"base0Ratio1":{"coverage":"per-impact-only","values":["primary=10"]}}`
- Phase 2A · `{"status":"partial","estimates":{"three_factor_split1":{"scope":"partial","values":["primary=10"]},"three_factor_base0":{"scope":"partial","values":["primary=10"]},"three_factor_ratio1":{"scope":"partial","values":["primary=10"]},"three_factor_all_defaults":{"scope":"partial","values":["primary=10"]}},"models":[],"reasons":["runtime-path-or-target","special-or-unowned-hit"]}`
- 主要限制 · per-impact-only

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Boss_Cocolia_P1_Skill04_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W1_CocoliaP1_00_Ability.json#/AbilityList/10/OnStart/3/OnProjectileHit/1 | AbilityTargetEntity  | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | projectile-callback {"damageScale":"1.5"} |

## 动态比例

- 乐变化天人•终 · 欢乐笑语 · 5022020:5022020:502202002
- 配置与阶段 · monster-directory · 1 · Skill02 · Monster_XP_Elite02_03_Skill02_Phase01 · SelectEntity/EnemySelect
- Character Config · `Config/ConfigCharacter/Monster/Monster_XP_Elite02_03_Config_Small.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/2930`
- StageConfig 直接名单样本 · 205210020 Mainline、205210021 Mainline、205210022 Mainline
- 基础值与生效参数 · 5 · `{"skill":["1","0.5","0.35","0.7"],"monsterCustomValues":{"SummonID1":5023011,"SummonID2":5023012}}`
- 技能描述 · 连续对我方随机单体目标造成风属性伤害，每段攻击有概率对受到攻击的我方目标施加【极乐】效果；施放该技能时，若场上有其他【乐变化天人】存在，则其他【乐变化天人】也会一起施放该技能。
- Phase 1 候选 · `{"explicit":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=1.75","AllEnemy:random:1/ParamEntity=5"]},"ratio0":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=1.75","AllEnemy:random:1/ParamEntity=5"]},"ratio1":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=1.75","AllEnemy:random:1/ParamEntity=5"]},"base0Explicit":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=1.75","AllEnemy:random:1/ParamEntity=5"]},"base0Ratio0":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=1.75","AllEnemy:random:1/ParamEntity=5"]},"base0Ratio1":{"coverage":"per-impact-only","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=1.75","AllEnemy:random:1/ParamEntity=5"]}}`
- Phase 2A · `{"status":"partial","estimates":{"three_factor_split1":{"scope":"partial","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=1.75","AllEnemy:random:1/ParamEntity=5"]},"three_factor_base0":{"scope":"partial","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=1.75","AllEnemy:random:1/ParamEntity=5"]},"three_factor_ratio1":{"scope":"partial","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=1.75","AllEnemy:random:1/ParamEntity=5"]},"three_factor_all_defaults":{"scope":"partial","values":["TauntOrRandomEnemy:random:1/ParamEntity=5","AllEnemy:random:1/ParamEntity=1.75","AllEnemy:random:1/ParamEntity=5"]}},"models":[],"reasons":["runtime-path-or-target"]}`
- 主要限制 · per-impact-only

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_XP_Elite02_03_Skill02_Phase03 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_XP_Elite02_03_Ability.json#/AbilityList/4/TaskListTemplate/2/TaskList/0/SuccessTaskList/0/TaskList/0 | ParamEntity TauntOrRandomEnemy:random:1 | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | conditional retarget-context {"attackType":"Normal","damageScale":"1"} |
| Monster_XP_Elite02_03_Skill02_Phase03 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_XP_Elite02_03_Ability.json#/AbilityList/4/TaskListTemplate/4/TaskList/0/TaskList/0 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-686213500]}},"missing","AQAR:SkillParam(Skill02:2)","",null,"0.35"] | conditional retarget-context task-list-owner:Retarget {"attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQABAQQR","FixedValues":[],"DynamicHashes":[-1847083384,-686213500]}}} |
| Monster_XP_Elite02_03_Skill02_Phase03 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_XP_Elite02_03_Ability.json#/AbilityList/4/TaskListTemplate/4/TaskList/0/FailedTaskList/0/TaskList/0 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-686213500]}},"missing","AQAR:SkillParam(Skill02:2)","",null,"0.35"] | conditional retarget-context task-list-owner:Retarget {"attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQABAQQR","FixedValues":[],"DynamicHashes":[-1847083384,-686213500]}}} |
| Monster_XP_Elite02_03_Skill02_Phase03 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_XP_Elite02_03_Ability.json#/AbilityList/4/TaskListTemplate/4/TaskList/0/TaskList/0 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-686213500]}},"missing","AQAR:SkillParam(Skill02:2)","",null,"0.35"] | conditional retarget-context task-list-owner:Retarget {"attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQABAQQR","FixedValues":[],"DynamicHashes":[-1847083384,-686213500]}}} |
| Monster_XP_Elite02_03_Skill02_Phase03 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_XP_Elite02_03_Ability.json#/AbilityList/4/TaskListTemplate/4/TaskList/0/FailedTaskList/0/TaskList/0 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-686213500]}},"missing","AQAR:SkillParam(Skill02:2)","",null,"0.35"] | conditional retarget-context task-list-owner:Retarget {"attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQABAQQR","FixedValues":[],"DynamicHashes":[-1847083384,-686213500]}}} |
| Monster_XP_Elite02_03_Skill02_Phase03 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_XP_Elite02_03_Ability.json#/AbilityList/4/TaskListTemplate/4/TaskList/0/TaskList/0 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-686213500]}},"missing","AQAR:SkillParam(Skill02:2)","",null,"0.35"] | conditional retarget-context task-list-owner:Retarget {"attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQABAQQR","FixedValues":[],"DynamicHashes":[-1847083384,-686213500]}}} |
| Monster_XP_Elite02_03_Skill02_Phase03 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_XP_Elite02_03_Ability.json#/AbilityList/4/TaskListTemplate/4/TaskList/0/FailedTaskList/0/TaskList/0 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-686213500]}},"missing","AQAR:SkillParam(Skill02:2)","",null,"0.35"] | conditional retarget-context task-list-owner:Retarget {"attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQABAQQR","FixedValues":[],"DynamicHashes":[-1847083384,-686213500]}}} |
| Monster_XP_Elite02_03_Skill02_Phase03 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_XP_Elite02_03_Ability.json#/AbilityList/4/TaskListTemplate/4/TaskList/0/TaskList/0 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-686213500]}},"missing","AQAR:SkillParam(Skill02:2)","",null,"0.35"] | conditional retarget-context task-list-owner:Retarget {"attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQABAQQR","FixedValues":[],"DynamicHashes":[-1847083384,-686213500]}}} |
| Monster_XP_Elite02_03_Skill02_Phase03 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_XP_Elite02_03_Ability.json#/AbilityList/4/TaskListTemplate/4/TaskList/0/FailedTaskList/0/TaskList/0 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-686213500]}},"missing","AQAR:SkillParam(Skill02:2)","",null,"0.35"] | conditional retarget-context task-list-owner:Retarget {"attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQABAQQR","FixedValues":[],"DynamicHashes":[-1847083384,-686213500]}}} |
| Monster_XP_Elite02_03_Skill02_Phase03 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_XP_Elite02_03_Ability.json#/AbilityList/4/TaskListTemplate/2/TaskList/0/FailedTaskList/0/TaskList/0 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":false,"FixedValue":{"Value":"1"}},"missing","","",null,"1"] | conditional retarget-context {"attackType":"Normal","damageScale":"1"} |
| Monster_XP_Elite02_03_Skill02_Phase03 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_XP_Elite02_03_Ability.json#/AbilityList/4/TaskListTemplate/4/TaskList/0/TaskList/0 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-686213500]}},"missing","AQAR:SkillParam(Skill02:2)","",null,"0.35"] | conditional retarget-context task-list-owner:Retarget {"attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQABAQQR","FixedValues":[],"DynamicHashes":[-1847083384,-686213500]}}} |
| Monster_XP_Elite02_03_Skill02_Phase03 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_XP_Elite02_03_Ability.json#/AbilityList/4/TaskListTemplate/4/TaskList/0/FailedTaskList/0/TaskList/0 | ParamEntity AllEnemy:random:1 | [{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-686213500]}},"missing","AQAR:SkillParam(Skill02:2)","",null,"0.35"] | conditional retarget-context task-list-owner:Retarget {"attackType":"Normal","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQABAQQR","FixedValues":[],"DynamicHashes":[-1847083384,-686213500]}}} |

## 持续伤害与引爆

- 「醉于盛会的此刻」 · 为你洗去一切罪 · 3003051:3003051:300305105
- 配置与阶段 · monster-directory · 1 · Skill05 · Monster_W3_Figure_01_Skill05_Phase01 · SelectEntity/AllEnemy
- Character Config · `Config/ConfigCharacter/Monster/Monster_W3_Figure_01_Config.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/1309`
- StageConfig 直接名单样本 · 313104 Trial、313105 Trial、30106121 Challenge
- 基础值与生效参数 · 15 · `{"skill":["1"]}`
- 技能描述 · 使我方全体当前承受的所有持续伤害效果立即产生一次伤害，并解除我方全体的持续伤害效果。
- Phase 1 候选 · `{}`
- Phase 2A · `{"status":"unresolved","estimates":{},"models":[],"reasons":["special-or-unowned-hit"]}`
- 主要限制 · ratio-or-target-unresolved

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W3_Figure_01_Skill05_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W3_Figure_01_Ability.json#/GlobalModifiers/MMonster_W3_Figure_01_Poison/_CallbackList/2/CallbackConfig/2 | ModifierOwnerEntity AllLightTeam:random | ["missing","missing","","",null,null] | retarget-context conditional modifier-callback custom-event-candidate callback {"event":"OnCustomEvent","attackType":"DOT","damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQABAQQBAgQR","FixedValues":[],"DynamicHashes":[375103313,-1839609616,175338262]}}} |
| Monster_W3_Figure_01_Skill05_Phase02 / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W3_Figure_01_Ability.json#/GlobalModifiers/MMonster_W3_Figure_01_Electric/_CallbackList/2/CallbackConfig/2 | ModifierOwnerEntity AllLightTeam:random | ["missing","missing","","",null,null] | retarget-context conditional modifier-callback custom-event-candidate callback {"event":"OnCustomEvent","attackType":"DOT","fixedOrIndependentDamage":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQABAQQR","FixedValues":[],"DynamicHashes":[375103313,958446518]}},"damageScale":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQABAQQBAgQR","FixedValues":[],"DynamicHashes":[375103313,672218355,826833019]}}} |

## 死亡效果与敌方友伤

- 入魔机巧 • 灯昼龙鱼 · 烛花 · 2012010:2012010:201201002
- 配置与阶段 · monster-directory · 1 · SkillP01 · Monster_W2_Mecha02_00_SkillP01_Initiate · Passive/Caster
- Character Config · `Config/ConfigCharacter/Monster/Monster_W2_Mecha02_00_Config.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/650`
- StageConfig 直接名单样本 · 312131 Trial、1012100 FarmElement、1012101 FarmElement
- 基础值与生效参数 · 5 · `{"skill":["0.4","1","0.3","2","30"]}`
- 技能描述 · 受到致命攻击时对敌方全体造成火属性伤害，并大概率使受到攻击的敌方目标防御力降低。
- Phase 1 候选 · `{}`
- Phase 2A · `{"status":"no-effect","estimates":{},"models":[],"reasons":[]}`
- 主要限制 · ratio-or-target-unresolved

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W2_Mecha02_00_SkillP01_Insert / DamageByAttackProperty | Config/ConfigAbility/Monster/Monster_W2_Mecha02_00_Ability.json#/AbilityList/1/OnStart/5/EventList/2/TaskList/0 | AllTeammate  | ["missing","missing","","",null,null] | modifier-callback callback inserted-action timeline {"event":"OnDeathrattle","attackType":"Normal","damageScale":"0.4"} |

## 普通能量独立修改

- 惊梦剧团的圆幕先生 · 惊喜综艺 · 3002010:3002010:300201001
- 配置与阶段 · monster-directory · 1 · Skill01 · Monster_W3_TV_00_Skill01_Phase01 · SelectEntity/EnemySelect
- Character Config · `Config/ConfigCharacter/Monster/Monster_W3_TV_00_Config.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/1035`
- StageConfig 直接名单样本 · 313081 Trial、313102 Trial、1012160 FarmElement
- 基础值与生效参数 · missing · `{"skill":["0.5"],"monsterCustomValues":{"FlopSide":-1}}`
- 技能描述 · 使指定我方单体恢复能量。只能在【惊喜频道】状态下使用。
- Phase 1 候选 · `{}`
- Phase 2A · `{"status":"no-effect","estimates":{},"models":[],"reasons":[]}`
- 主要限制 · other-effects-only

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W3_TV_00_Skill01_Phase02 / ModifySPNew | Config/ConfigAbility/Monster/Monster_W3_TV_00_Ability.json#/AbilityList/2/OnStart/5 | AbilityTargetEntity  | ["n/a","n/a","","",null,null] | {"AddMaxSPRatio":{"expression":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-1593212191]},"reads":"AQAR:SkillParam(Skill01:0)","resolved":"0.5","raw":{"IsDynamic":true,"PostfixExpr":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[-1593212191]}}}} |

## 活动能量或特殊资源修改

- 火花大会@Official · 抬你上麦！ · 5014012:5014012:501401203
- 配置与阶段 · GridFight · 1,2,3 · Skill03 · Monster_W5_Vtuber_00_Skill03_Phase00 · SelectEntity/EnemySelect
- Character Config · `Config/ConfigCharacter/GridFight/4.0/Monster_GridFight_W5_Vtuber_00_Config.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/2820`
- 基础值与生效参数 · missing · `{"skill":["0.6","0","4","0.3","0.6","0.3"]}`
- 技能描述 · 开启连麦PK，选择一名我方角色前往副战场战斗，其余角色留在主战场提供支援。连麦PK持续期间，欢愉技始终只能对副战场的敌方目标发动攻击。行动序列上出现连麦PK倒计时。\n连麦PK倒计时结束、处于副战场的我方角色陷入无法战斗状态、处于副战场的所有敌方目标被消灭、副战场没有可以战斗的我方角色，以上任意条件触发时，连麦PK解除。
- Phase 1 候选 · `{}`
- Phase 2A · `{"status":"unresolved","estimates":{},"models":[],"reasons":["base-missing","binding-or-traversal","mode-scope","special-or-unowned-hit"]}`
- 主要限制 · binding-or-traversal-unresolved · traversal-node-limit

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W5_Vtuber_00_Skill06_Win_Phase02 / ModifyTeamBoostPoint | Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/15/OnStart/20/TaskList/1/OnProjectileHit/5 |  AllLightTeamWithAllLightTeamUnselectable:1 | ["n/a","n/a","","",null,null] | declared-companion conditional callback:OnBattleEventCreate modifier-callback callback inserted-action retarget-context task-list-owner:Retarget projectile-callback {"ModifyFunction":"Add","ModifyValue":{"expression":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[1172235516]},"reads":"AQAR:SkillParam(Skill06:5)","resolved":"6"},"event":"OnPhase1"} |
| Monster_W5_Vtuber_00_Skill06_Win_Phase02 / ModifyTeamBoostPoint | Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/15/OnStart/20/TaskList/1/OnProjectileHit/5 |  AllLightTeamWithAllLightTeamUnselectable:1 | ["n/a","n/a","","",null,null] | declared-companion conditional callback:OnBattleEventCreate modifier-callback callback retarget-context inserted-action task-list-owner:Retarget projectile-callback {"ModifyFunction":"Add","ModifyValue":{"expression":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[1172235516]},"reads":"AQAR:SkillParam(Skill06:5)","resolved":"6"},"event":"OnListenDepartedStart"} |
| Monster_W5_Vtuber_00_Skill06_Win_Phase02 / ModifyTeamBoostPoint | Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/15/OnStart/20/TaskList/1/OnProjectileHit/5 |  AllLightTeamWithAllLightTeamUnselectable:1 | ["n/a","n/a","","",null,null] | declared-companion conditional modifier-callback callback inserted-action retarget-context task-list-owner:Retarget projectile-callback {"ModifyFunction":"Add","ModifyValue":{"expression":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[1172235516]},"reads":"AQAR:SkillParam(Skill06:5)","resolved":"6"},"event":"OnLimboWaitHeal"} |
| Monster_W5_Vtuber_00_Skill06_Win_Phase02 / ModifyTeamBoostPoint | Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/15/OnStart/20/TaskList/1/OnProjectileHit/5 |  AllLightTeamWithAllLightTeamUnselectable:1 | ["n/a","n/a","","",null,null] | declared-companion conditional modifier-callback callback retarget-context inserted-action task-list-owner:Retarget projectile-callback {"ModifyFunction":"Add","ModifyValue":{"expression":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[1172235516]},"reads":"AQAR:SkillParam(Skill06:5)","resolved":"6"},"event":"OnLimboWaitHeal"} |
| Monster_W5_Vtuber_00_Skill06_Win_Phase02 / ModifyTeamBoostPoint | Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/15/OnStart/20/TaskList/1/OnProjectileHit/5 |  AllLightTeamWithAllLightTeamUnselectable:1 | ["n/a","n/a","","",null,null] | declared-companion conditional modifier-callback callback inserted-action retarget-context task-list-owner:Retarget projectile-callback {"ModifyFunction":"Add","ModifyValue":{"expression":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[1172235516]},"reads":"AQAR:SkillParam(Skill06:5)","resolved":"6"},"event":"OnLimboWaitHeal"} |
| Monster_W5_Vtuber_00_Skill06_Win_Phase02 / ModifyTeamBoostPoint | Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/15/OnStart/20/TaskList/1/OnProjectileHit/5 |  AllLightTeamWithAllLightTeamUnselectable:1 | ["n/a","n/a","","",null,null] | declared-companion conditional modifier-callback callback retarget-context inserted-action task-list-owner:Retarget projectile-callback {"ModifyFunction":"Add","ModifyValue":{"expression":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[1172235516]},"reads":"AQAR:SkillParam(Skill06:5)","resolved":"6"},"event":"OnLimboWaitHeal"} |
| Monster_W5_Vtuber_00_Skill06_Win_Phase02 / ModifyTeamBoostPoint | Config/ConfigAbility/Monster/Monster_W5_Vtuber_00_Ability.json#/AbilityList/15/OnStart/20/TaskList/1/OnProjectileHit/5 |  AllLightTeamWithAllLightTeamUnselectable:1 | ["n/a","n/a","","",null,null] | declared-companion conditional modifier-callback callback inserted-action retarget-context task-list-owner:Retarget projectile-callback {"ModifyFunction":"Add","ModifyValue":{"expression":{"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[1172235516]},"reads":"AQAR:SkillParam(Skill06:5)","resolved":"6"},"event":"OnLimboWaitHeal"} |

## 伤害分摊任务

- 治安忠犬 · 护卫 · 5012020:5012020:501202002
- 配置与阶段 · monster-directory · 1 · Skill02 · Monster_W2_Beast01_05_Skill02_Phase01 · SelectEntity/FriendSelect
- Character Config · `Config/ConfigCharacter/Monster/Monster_W2_Beast01_05_Config.json`
- 技能表行 · `ExcelOutput/MonsterSkillConfig.json#/2676`
- StageConfig 直接名单样本 · 315010 Trial、315011 Trial、315080 Trial
- 基础值与生效参数 · missing · `{"skill":["3"]}`
- 技能描述 · 对指定敌方单体附加【忠勇】。持有【忠勇】的目标在受到攻击时，治安忠犬将使此次攻击的伤害转移给自身，并使我方获得笑点。
- Phase 1 候选 · `{}`
- Phase 2A · `{"status":"unresolved","estimates":{},"models":[],"reasons":["damage-data-mutation"]}`
- 主要限制 · other-effects-only

| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |
| --- | --- | --- | --- | --- |
| Monster_W2_Beast01_05_Skill02_Phase02 / HitDamageSplit | Config/ConfigAbility/Monster/Monster_W2_Beast01_05_Ability.json#/GlobalModifiers/MMonster_W2_Beast01_05_Boss/_CallbackList/1/CallbackConfig/0/SuccessTaskList/3 | Caster  | ["n/a","n/a","","",null,null] | modifier-callback callback conditional {"SelfSplitRatio":{"IsDynamic":false,"FixedValue":{"Value":"0"}},"TargetSplitRatio":{"IsDynamic":false,"FixedValue":{"Value":"1"}},"event":"OnBeforeBeingHitAll"} |
