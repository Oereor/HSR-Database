# 双主题迁移记录

基线 develop a577af4。网站及两个只读上游工作区均干净。保持路由、双语数据、计算及原图，不更新游戏数据，不推送。每个阶段以本地 Git 历史和下列记录衔接。

## Phase 1 审计

|优先级|位置与风险|处理及验证|
|---|---|---|
|P0|app.html、theme.css、根布局及 Sonner 固定深色|首绘前恢复、根元素统一驱动 Portal，延迟 hydration 验证|
|P0|domain/elements、rarity、endgame-view 的 HEX 及测试解析|映射 CSS，检查未知键、前景与合成底色|
|P0|InlineGameTextToken、MechanicSectionCard 强覆盖|保留原值，优先上下文，再显式色，再倍率或固定参数|
|P1|Navigator 独立 Select、搜索、Footer|单层面板，验证焦点、折叠、Sheet 和语言跳转|
|P1|SemanticIconLabel、导航、目录、装备、敌人、玩家和模式图标|单色用 alpha mask，失败回退，内容图保持原色|
|P1|TrainingSkillTree、skill-tree-connections 黑白语义|检查激活、只读、连线与焦点，冻结几何|
|P1|首页、详情 Hero、RelicIcon、强化对比、技能卡和高难状态|调整局部衬底、阴影及正负提示，保留遮罩及弹层遮光|

子代理 colors 抽查品牌 1、导航 7、命途 18、数值 38、工具 2、模式 4 均白色，七属性按语义着色。技能/星魂/行迹 1405 张内 1222 张有灰阶，26 张带色，保留原图。views 定位技能树与高难覆盖；tests 核实静态详情、玩家 fixture 与 CI 分层。复查生成视图时按原始标记和 color 字段合计，包含重复视图。橙 f29e38ff 39013、f29e38 2916，DE7A66 180、cb2f2f 72、f9b0f0 60。

mode-watcher 1.1.0 导入时直接读 localStorage，禁用存储会抛错。使用单一受保护的同步控制器。后续按基础、业务色、图标、富文本、设置、业务、验证、清理推进。

前序 a82269f · Phase 2 已接入同步控制器、基础色与 Sonner。冻结安装通过，浏览器验证待集成。

前序 b8e5c1f · Phase 3 属性、稀有度、模式及辉光迁移。按 accent 对比度 4.65 微调火、MoC、AA 等。定向 110 通过，1 项本地生成缓存 schema 86 落后于 88，待 CI 重建。

前序 a0c9a7c · Phase 3 修正模式类型。CI 已按锁定 4.7 重新生成本地缓存。

前序 f51f845 · Phase 5 富文本适配与上下文覆盖已完成，图标并行中。数据、描述与合成对比度 66 项通过。

前序 bcd7321 · Phase 4 统一蒙版与原图检测，保留灰阶图衬底。图标相关单测 37 项、组件 6 项通过。

前序 285cac5 · Phase 6 设置面板、中英文、保留 URL 与开拓者偏好，已检查预渲染条件。

前序 8e614a3 · Phase 7A 技能树原有剪影改用 mask，激活反相与描边，几何不变；遗器、差异背景与删除线。

前序 47b6fb7 · Phase 7B/C 高难预告、敌人角标、全局表面。玩家和敌方数值继续复用属性、稀有度及控件语义色。
