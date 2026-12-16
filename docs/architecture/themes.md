# 双主题与语义颜色

## 主题生命周期

静态预渲染以深色为默认值。app.html 在加载页面样式前读取 hsr-database-theme。允许 light、dark、system，缺失或非法值使用 dark。仅 system 注册媒体查询监听。控制器同时更新根类和唯一的 theme-color，CSS 根据根类设置 color-scheme。存储异常时仅保留本页内存状态。mode-watcher 1.1.0 的模块及启动脚本直接读取存储，无法保证这一降级行为。

Svelte 通过 $lib/client/theme 的 readable 订阅同一个控制器。Settings 读取 preference 并调用 setThemePreference，Sonner 使用 resolved。避免在服务端按主题分叉渲染业务结构。增补设置时复用 Settings 的分组与语义标签、在两个 messages 文件增加对应键，保留语言的 URL 权威和开拓者自己的持久化。修改背景需同步 app.html 中的浏览器工具栏颜色并跑首绘测试。

## 设置面板

侧栏设置保留一个 Popover 和三行控件。外观与开拓者使用单选 Toggle Group，受控值忽略取消选中产生的空字符串。外观图标的 Tooltip 和可访问名称共用本地化文案，Monitor 表示 system，即使系统外观变化也保持选中。语言选项是与其他分段控件同宽的真实链接，使用 aria-current 标识当前 URL。不要给全站 Toggle Group 追加仅用于偏好的样式。

## 浅色表面

| 语义 | 色值 |
| --- | --- |
| 页面 / 正文 | `#e7e7e7` / `#262626` |
| 卡片 / 浮层 / 侧栏 | `#efefef` / `#f2f2f2` / `#ececec` |
| 次级 / 交互强调表面 | `#e3e3e3` / `#e0e0e0` |
| 装饰边框 / 输入边界 | `#cccccc` / `#7a7a7a` |
| 主金色 / 柔和金色 | `#805d20` / `#72541a` |

主金色对 `#dadada` 的对比度只有 4.29:1，对 `#e0e0e0` 为 4.54:1。因此采用后者作为交互表面，次级表面相应上移，保持两者不同。目录卡片星级徽章使用 95% 卡片底色，防止深色画面透底影响星级可读性。

## 色彩与美术

- 先查看 src/styles/theme.css 的公共语义。在 :root 和 :root.light 定义新色，只有需要 Tailwind 工具类时才补 @theme inline。使用 color-mix 处理半透明，禁止拼接 HEX 后缀。主题变量只用于展示。
- 新增属性更新 elements、对应图标映射与双主题令牌，保留 Thunder 别名和 inherit 回退。新增模式更新 endgame-view 的类型映射、图标与 --endgame-*，沿用模式导航和卡片的共享 accent。稀有度通过 getRarityColor 取色，未知键不强制着色。玩家评分沿用原先的前景与强调语义，不添加数值分档或改动评分。
- 透明底剪影使用 MonochromeIcon，指定外层尺寸及父级颜色。其内部 AssetImage 负责原生加载、alt、缺图和地址切换。装饰图传 decorative，纯图标操作需父级可访问名称。遮罩中的黑色仅控制 alpha，Dialog/Sheet 遮光层仍可使用半透明黑。
- 重要灰阶、彩色图和立绘使用 AssetImage。CharacterDetailIcon 只给属性剪影着色，技能等使用局部深色衬底。技能树保留原本的剪影语义、激活反相和属性外圈。富文本内 AvatarCyrene 是角色头像。
- 上游标签与解析产物保留原始颜色。展示优先级为局部 --game-color-override、显式色、倍率或固定参数、正文。新增颜色先核对语境，再向 game-text-color.ts 中的 known 及两套 CSS 添加对应项。未知色通过 light-dark 输出两组结果，对 RGB 做等比向黑或白的混合，优先保留原透明度，对比不足时提升不透明度。结果按规范化颜色缓存，最多 512 项。

## 复查

从仓库根目录运行以下命令。颜色清单统计双语视图中原始标记与结构化字段，计数包括重复视图。

```powershell
rg --no-filename -io '<color=#[a-f0-9]{6,8}>|"color"\s*:\s*"#[a-f0-9]{6,8}"' src/lib/generated/views | ForEach-Object { [regex]::Match($_, '#[A-Fa-f0-9]+').Value.ToLowerInvariant() } | Group-Object | Sort-Object Count -Descending
pnpm exec vitest run tests/unit/theme.test.ts tests/unit/invariants.test.ts tests/unit/description-text.test.ts
pnpm test:components
pnpm ci:validate
$env:PLAYWRIGHT_REUSE_BUILD='1'
pnpm test:e2e tests/e2e/theme.spec.ts tests/e2e/preferences.spec.ts tests/e2e/localization-correctness.spec.ts
```

对照[人工验收清单](../audits/dual-theme.md)检查浅色和深色。对比度测试读取真实 CSS，页面、卡片、侧栏、浮层、选中表面及合成徽章的普通文本目标 4.5:1，重要控件和图形目标 3:1。渐变和美术叠加仍需直接检查。
