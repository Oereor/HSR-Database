# 06 · 深链接、导航与浏览器实测

**建议先让记录行直达关卡（Level 2），赛期标题保留赛期链接。** 四个模式的非默认关卡在实际预览中都能通过 URL 恢复，包括 AA 王棋·绝境。到达后页面位于顶部，用户仍需自己找半场与波次。记录行应保留这些位置。相同 MonsterID 在同一关可跨半场出现，精确定位需要额外的卡片身份与滚动协作。以下候选设计均未实施。

## 实测链路

[浏览器记录](evidence/browser.json) 中的 `searchHop` 是一次真实点击。打开 `/endgame/?q=1002020`，点搜索结果中的关卡，进入 `/endgame/moc/1035/?encounter=5403`，选中 5403，滚动位置为 0。流浪者 1002020 同时出现在第 1、2 半场。点击第二半场的敌方链接进入 `/enemies/1002020/?monster=1002020`。浏览器返回后选中 5403，恢复离开前的 Y=841，再返回恢复搜索词和结果。拟议的敌方页反向入口尚不存在。

- `src/lib/components/endgame/EndgameSearchResults.svelte` 将赛期路径、`endgameEncounterHref(id)` 与 `localizedHref` 组合。后者保留中文无前缀、英文 /en/ 和尾斜线。关卡参数使用 `encodeURIComponent`，例如 `804%3Ahard`。同页局部导航仅生成相对 query，替换原 query 和 fragment。
- `src/lib/domain/endgame-navigation.ts` 中 MoC 按楼层、PF 和 AS 按难度、AA 按骑士与王棋生成局部导航。移动端菜单和桌面侧栏消费同一模型，`EndgameLocalNav.svelte` 在导航后关闭菜单。
- `src/lib/domain/endgame-view.ts::defaultEncounterId` 对 MoC、PF、AS 取最高 ordinal，AA 优先 boss-normal，其次最高 ordinal 的 preliminary，最后首项。空列表返回 undefined。
- `src/routes/endgame/[mode=endgameMode]/[groupId]/+page.svelte` 静态渲染时请求值为 null，`afterNavigate` 才从浏览器 URL 取首个 encounter 值，按字符串精确匹配本赛期，再回退到默认 ID、首项。无 JS 时只能看到静态默认关卡。脚本检查实际响应中的选中链接及 Hydration 后的 `aria-current`，不依赖翻译文案。

| 中文路径后缀 | 静态 HTML 默认 / 非法值回退 | 请求及 Hydration 选中 | 离开 / 后退恢复 Y（px） |
| --- | --- | --- | --- |
| moc/1034/ | 5312 | 5301 | 500 / 500 |
| pf/2025/ | 20254 | 20251 | 500 / 500 |
| as/3020/ | 30204 | 30201 | 500 / 500 |
| aa/8/ | 804:normal | 804:hard | 424 / 424 |

四例均依次点击默认关，后退，前进，再后退，刷新，切英文。点击和前进到默认关均回到顶部，后退和刷新恢复原关及上表位置，切英文保留原关并回顶部。AA 样本页面可滚动距离仅 424px。输入 unknown 时地址保留、显示默认关，重复参数取首项。详见 `navigation`。这些是本次视口和加载环境下的观察，不能保证异步内容改变高度后的像素级恢复。

## 敌方变体与语言切换

`src/lib/components/enemy/EnemyDetailPage.svelte` 静态使用空参数，挂载后才用当前 URL。多变体页若收到单个数字参数，头部脚本暂设 `data-enemy-variant-pending`，在挂载后 tick 或三秒超时清除。`src/lib/domain/enemy-view.ts::selectedEnemyMonster` 要求恰好一个值且属于本模板，否则回默认。`selectMonster` 复制 URL，切回默认时删除参数，使用 goto 的 noScroll 和 keepFocus。`src/lib/components/layout/Navigator.svelte` 通过 localeCounterpartHref 和 location.assign 切换完整文档，带上 query 和 hash。

实测 `/enemies/1002015/?keep=1&monster=100201506#monsters` 静态为 1002015，挂载后为 100201506。选择默认时保留 keep 与 hash，后退、前进、刷新及切英文均匹配地址。跨模板的 100204004 以及两个 monster 参数都回默认。复跑中切回默认后曾分别读到 Y=554 与 0，最后一轮多等 600ms 仍为 0，后退/前进均为 554（见 `enemy`）。暂不能把 noScroll 当作弹层关闭期间不移位的保证。后续如实施变体筛选，需在选择器完全关闭后复测焦点与滚动。本轮不归因或修复。

## Sticky 和现有锚点

`EndgameNodeSection.svelte` 和 `as/ApocalypticShadowNodeSection.svelte` 已有 `battle-{slot}` 及基于 --anchor-offset 的 scroll-margin。`EndgameModeNav.svelte` 顶部吸附，桌面局部导航在侧边。`modes/AnomalyArbitrationDetailContent.svelte` 直接遍历 battle 渲染波次布局，不提供相同半场容器。

对 AS 3020 分别直达 `?encounter=30204#battle-2` 和 `?encounter=30201#battle-2`，网络空闲后读 DOM（`anchors`）。两者在 1440×900 的半场顶部均为 116.375px，在 390×844 均为 115.5px。吸顶模式条底边 100px，计算出的 scroll-margin-top 116px，余量约 16px。该样本的默认与非默认关都有第二半场，无法证明仅在目标关出现的卡片能靠浏览器原生 hash 定位。

## 定位方案比较与建议

| 级别 | 收益 | 代价与边界 |
| --- | --- | --- |
| 1 赛期 | 静态直达，分享简单 | 请求 5301 却看到默认 5312 时，用户需要再次选关 |
| 2 关卡 | 已有编码、历史与语言切换，四模式验证通过 | 需要 JS 才能选非默认关，仍须辨别同关多处命中 |
| 3 展示卡片 | 可定位具体半场、阶段与波次 | 需传递稳定身份，处理渲染时序、历史和无效链接。聚合卡片无法再细分到实际刷新或同类个体 |

Level 3 的 URL 载体与身份编码是两个独立选择。静态站点均可复用当前赛期页面，无需为每个命中扩充路由。

| 候选 | 分享、导航与时序 |
| --- | --- |
| query 增加位置字段 | 能随关卡参数一起解析、进入历史，仍须等 DOM。分散字段可能缺失或互相冲突 |
| 仅 fragment | 可复制且不送往服务端，但需再编码关卡并自行选关，浏览器可能在默认关过早匹配或找不到 |
| encounter 加单个 locator query | 可整体校验并降级到关卡，编码略长，需实现滚动。只改 query 时注意路由回顶 |
| encounter 加稳定 fragment | 保留独立的 Level 2 链接，适合渐进增强。需协调原生锚点与应用滚动，监听同页 hash 变化 |

如确有需求，优先评估最后一种。按 `src/lib/domain/search-index.ts::endgameOccurrenceLocatorKey` 的元组顺序，以 URL 安全方式编码带版本的 mode、groupId、encounterId、battleSlot、stageId、wave.kind、固定波号或 infiniteWaveId、MonsterID。核对路径与关卡，按键精确匹配。卡片排序、数组下标、文案和 MonsterID 单值均不够。当前 `EndgameEnemyCard.svelte` 公开模板与 MonsterID 属性，`EndgameEnemyGrid.svelte` 的循环 key 并未提供完整 DOM 定位契约。

建议等待关卡选中与 DOM 更新，核对导航序号和当前 URL，再对唯一命中执行一次带顶部留白的滚动。新地址取消旧请求，同页连续跳转复用同一处理器，后退/前进优先尊重历史位置。重复点击相同链接可重新定位但不追加重复历史。过期、重复或跨关 locator 只保留关卡，关卡失效沿现有默认逻辑，避免误指同 ID。键盘触发时给可编程聚焦的卡片标题焦点，避免第二次滚动。短时描边配合可读定位提示，在 reduced-motion 下取消动画和平滑滚动。以上交互未在生产中实现或实测。

**召唤目标**。若维护者纳入关联，首版可提供 Level 2 与宿主描述。进一步定位宿主卡片即可借用原按钮，保留打开操作与用户控制。`EndgameSummonDialog.svelte` 在 afterNavigate 关闭，且只在 open 时挂载子卡片。自动打开需处理焦点陷阱、关闭后的历史、导航关闭竞态。再定位某个目标还需宿主键加目标身份、弹层内部滚动和过期回退。宿主有效但目标缺失时建议停在宿主，不自动弹窗。多层召唤与实际召唤次数不在此设计内。

## 浏览器证据和复跑

[脚本](scripts/browser.mjs) 在仓库根运行，Node 24.19.0、pnpm 11.9.0、Playwright 1.62.1。本机缺少默认 shell 1234，使用已缓存的 1243（Chromium 153.0.8010.12），未下载浏览器。两个终端分别执行下列命令，有适配的默认浏览器时可省略 HSR_CHROMIUM。

```sh
HSR_PREVIEW_PORT=15321 pnpm preview --strictPort
HSR_CHROMIUM="$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell" node docs/investigations/endgame-occurrence-architecture/scripts/browser.mjs
```

仅用回环地址。脚本将 visit 直达的解码后 HTML 与 build 中同路径 index.html 比较 SHA-256，按现有 E2E 惯例关闭当日日志提醒，设 reduced motion。网络测量每个入口使用新上下文，`network` 为累计 Navigation/Resource Timing 字节，含页面与其他资源，transfer 是浏览器估计，encoded/decoded 为响应体。预览中本地 `/_vercel/insights/script.js` 返回 404，整页统计不能作为远端 CDN 流量。仅独立的失败实验对首个 shard 模拟 503。其余结果未拦截请求。

复跑中两种搜索均查 1002020 得到 70 卡，切无结果后再查未新增索引或分片请求，失败后重新提交恢复。完整数据见 [JSON](evidence/browser.json)，体积比较见 [04](04-data-contract-and-performance.md)。浏览器验证覆盖所列样本。跨浏览器、真实移动设备、远端边缘缓存及尚未实现的 UI 不在实测范围。
