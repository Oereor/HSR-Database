# 人工复核样例

**建议先看流浪者的两个具体 ID、银鬃炮手和异相的两个将杀王棋关卡。** 这几组即可检验变体、固定数量、生成序列和同一变体跨难度数值变化。

以下为 [直接卡片样本](evidence/direct-cases.json) 与 [模板明细](evidence/direct-templates.tsv) 中的实际记录。名称链至具体变体，赛期链至关卡。位置依次为第几个战斗槽位、Stage、波次，从 1 开始，最后一列结合页面数据与源配置说明预期。链接按 README 的站点域名和本地构建路由生成，线上版本可能不同，可把域名替换为本地生产预览地址。现有链接仅选中关卡，需手动找到对应波次。

|敌方单位|TemplateID|MonsterID|模式及赛期|关卡 ID|位置|复核点|
|---|---:|---:|---|---|---|---|
|[流浪者](https://hsrarchive.cc/enemies/1002020/?monster=1002020)|1002020|1002020|[混沌 1035 来生泅渡](https://hsrarchive.cc/endgame/moc/1035/?encounter=5403)|5403|1/1/1|普通，固定 2 个，韧性 20|
|[流浪者](https://hsrarchive.cc/enemies/1002020/?monster=100202022)|1002020|100202022|[混沌 1032 值日行动](https://hsrarchive.cc/endgame/moc/1032/?encounter=5109)|5109|2/1/1|另一变体，固定 2 个，韧性 40|
|[虚数织叶者](https://hsrarchive.cc/enemies/8002010/?monster=8002010)|8002010|8002010|[混沌 1033 学院怪谈](https://hsrarchive.cc/endgame/moc/1033/?encounter=5201)|5201|1/1/1|全模板 76 期、306 张卡|
|[银鬃近卫](https://hsrarchive.cc/enemies/1002040/?monster=1002040)|1002040|1002040|[混沌 1037 漆黑残响](https://hsrarchive.cc/endgame/moc/1037/?encounter=5601)|5601|1/1/1|同波 2 个合并|
|[银鬃尉官](https://hsrarchive.cc/enemies/1003010/?monster=1003010)|1003010|1003010|[混沌 1037 漆黑残响](https://hsrarchive.cc/endgame/moc/1037/?encounter=5601)|5601|1/1/1|精英，速度 132|
|[昔在、今在、永在的剧目](https://hsrarchive.cc/enemies/3004012/?monster=3004012)|3004012|3004012|[混沌 1029 堤溃蚁穴](https://hsrarchive.cc/endgame/moc/1029/?encounter=4811)|4811|1/1/2|两阶段等血，速度、韧性缺值|
|[含辛茹苦的列车长](https://hsrarchive.cc/enemies/5014024/?monster=501402401)|5014024|501402401|[末日 3023 领航冥茫](https://hsrarchive.cc/endgame/as/3023/?encounter=30231)|30231|1/1/1|两阶段异血|
|[万籁齐响的指挥家](https://hsrarchive.cc/enemies/3025013/?monster=302501301)|3025013|302501301|[末日 3004 支配指挥](https://hsrarchive.cc/endgame/as/3004/?encounter=30041)|30041|2/1/1|韧性每管 80，共 10 管|
|[虚构集合体](https://hsrarchive.cc/enemies/8003060/?monster=8003060)|8003060|8003060|[虚构 2028 虚事成理](https://hsrarchive.cc/endgame/pf/2028/?encounter=20281)|20281|1/1/1|韧性缺值，149 张虚构卡|
|[银鬃炮手](https://hsrarchive.cc/enemies/1002030/?monster=1002030)|1002030|1002030|[虚构 2028 虚事成理](https://hsrarchive.cc/endgame/pf/2028/?encounter=20281)|20281|1/1/2|波次 ID 303260112，配置 20 个位置，只显示一种，无固定数量|
|[天谴先锋](https://hsrarchive.cc/enemies/4013010/?monster=4013010)|4013010|4013010|[异相 9 军团再临](https://hsrarchive.cc/endgame/aa/9/?encounter=903%3Apreliminary)|903:preliminary|1/1/1|骑士（三），配置 2 个位置，无固定数量|
|[万色返空主，归寂](https://hsrarchive.cc/enemies/8015030/?monster=801503006)|8015030|801503006|[异相 11 隐藏关卡](https://hsrarchive.cc/endgame/aa/11/?encounter=1104%3Anormal)|1104:normal|1/1/1|将杀王棋，三阶段，速度 185|
|[万色返空主，归寂](https://hsrarchive.cc/enemies/8015030/?monster=801503006)|8015030|801503006|[异相 11 隐藏关卡](https://hsrarchive.cc/endgame/aa/11/?encounter=1104%3Ahard)|1104:hard|1/1/1|将杀王棋•绝境，三阶段，速度 210|
|[冰锋](https://hsrarchive.cc/enemies/1002011/?monster=1002011)|1002011|1002011|无直接出场|—|—|模板仅有召唤关联，列出默认变体便于打开|
|[无尽寒冬之槊](https://hsrarchive.cc/enemies/1002013/?monster=1002013)|1002013|1002013|无|—|—|整个模板既无直接记录，也无已解析直接召唤关联|

两条零直接记录案例可通过 [调查脚本](scripts/direct.mjs) 的模板集合断言复核。敌方详情页当前没有反向记录区域，零记录并不意味着页面会展示空状态。召唤语义及维护者指定案例另见 [召唤调查](03-summoned-occurrence-feasibility.md)。
