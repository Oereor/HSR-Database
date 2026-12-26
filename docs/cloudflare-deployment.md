# Cloudflare 部署与验收

正式域名 hsrarchive.cc 继续使用当前 Vercel 部署。Cloudflare Preview 使用 cf-preview.hsrarchive.cc，并附加 `X-Robots-Tag: noindex`。预览沿用正式站点的 canonical、hreflang、robots 和 sitemap。

| 目标 | 分支 | 静态站 | Player API |
| --- | --- | --- | --- |
| Preview | develop | hsr-database-static-preview | hsr-database-player-preview，仅挂载预览域名的 /api/player/* |
| 隔离 API 验收 | develop 或 main | — | hsr-database-player-acceptance，使用账户的 workers.dev 子域 |
| Cloudflare 预置 | main | hsr-database-static-production | hsr-database-player-production，配置中没有正式域名绑定 |

浏览器同源请求 `/api/player/?uid=…`。代理验证请求并流式返回公开 Enka JSON，响应头 `X-HSR-Player-Format: enka-v1` 标识契约。旧路径 `/api/player` 保留查询串跳转。客户端校验 Enka 内容，Worker 内完成资料解码、属性合成和遗器评分。预览静态站和代理应使用同一提交。遇到版本交接期间的旧标签页，刷新后重试。

Cache API 按 UID、API 格式和 Worker 版本隔离，每个数据中心缓存符合状态与类型检查的响应 300 秒。`X-HSR-Player-Cache` 给出 HIT、MISS 或 BYPASS。上游的 429、Retry-After、超时和瞬时错误按 Player 错误契约返回。JSON 语法或资料字段异常由客户端判定，HTTP 200 且类型符合的错误内容可能在边缘保留到 TTL 到期。日志记录请求时间与版本，查询串脱敏。浏览器 Worker 复用带内容哈希的两个参考资源，静态服务给出 immutable 缓存头。

## 本地和 Actions 验证

使用 Node 24 和 pnpm 11.9.0。正式构建从锁定输入生成玩家属性和评分配置，复核角色权重与自然遗器概率模型。Worker 构建输入清单、静态文件闭包、文件额度、workerd 缓存及启动均有独立检查。`pnpm check:workers` 单独检查 Worker TypeScript，`pnpm check` 也包含该检查。

```powershell
$env:HSR_CLOUDFLARE_TARGET = 'preview'
$env:CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = 'false'
$env:WRANGLER_SEND_METRICS = 'false'
pnpm ci:develop
$env:PLAYWRIGHT_REUSE_BUILD = '1'
pnpm test:e2e:smoke
pnpm exec playwright test tests/e2e/player-worker.spec.ts --project=desktop-chromium --project=mobile-chromium
pnpm exec tsx scripts/deployment/cloudflare-static-smoke.ts --preview
pnpm exec wrangler deploy --env preview --dry-run --outdir .wrangler/static-upload
pnpm exec wrangler deploy --config wrangler.player.jsonc --env preview --dry-run --outdir .wrangler/player-upload --outfile .wrangler/player.bundle --metafile .wrangler/player-meta.json
pnpm exec tsx scripts/deployment/verify-player-bundle.ts .wrangler/player-meta.json .wrangler/player-upload/player.js
pnpm exec tsx scripts/deployment/cloudflare-player-smoke.ts
pnpm exec wrangler check startup --config wrangler.player.jsonc --env preview --worker .wrangler/player.bundle --outfile .wrangler/player-startup.cpuprofile
```

Production 验证使用 `HSR_CLOUDFLARE_TARGET=production` 和 `pnpm ci:validate` 替换上述目标和构建命令。静态 smoke 省略 `--preview`，Wrangler 命令使用 `--env production`。两个目标共用本地 `build/`，完成一个目标的验证后再构建另一个。

Playwright 由 `pnpm exec playwright install chromium` 准备。静态 smoke 省略显式 URL 时使用本地 Miniflare，并核对静态站和 Player Worker 的路由隔离。代理 smoke 用脱敏 Enka 样本走本地 workerd 回源和 Cache API。数学与客户端查询基准见 [确定性概率算法](relic-score-feature/deterministic-probability.md)。

## 维护者远端验收

1. 在默认分支提供 [Cloudflare Deployment](../.github/workflows/cloudflare-deploy.yml) 后，选定包含本次改造的 `develop` SHA。先运行 `validate`，再用 `acceptance` 部署仅供验收的 API。部署步骤使用仓库 secrets 中的 `CLOUDFLARE_ACCOUNT_ID`、限定账户与 Workers Scripts 编辑权限的 `CLOUDFLARE_API_TOKEN`。Preview 还需要预览区的 Workers Routes 编辑权限。锁定私有资产由 `HSR_ASSETS_TOKEN` 独立准备。
2. 在本地进程设置获准的公开 Enka UID 为 `HSR_PLAYER_ACCEPTANCE_UID`。需要验证八名有完整配装的角色时，使用满足该条件的公开样本。运行代理脚本，将实际 Cache 状态、角色数、Worker 版本、CF-Ray、CPU Time、wall time 和 outcome 与 Workers Logs 对照。正常覆盖至少 5 个 MISS 和 5 个 HIT。可用多个获准 UID 或等待 TTL，逐条以响应头分类。记录可辨认的新实例首请求，证据不足时将实例状态记为未知。
3. 在 Free 实例上确认常规请求的 CPU Time 目标低于 5 ms，代表性样本均处于 10 ms 限额内，且没有启动、内存或 CPU 超限。核对账户实际日请求额度。验收通过后，以该完整 SHA 填入 `accepted_sha`，在 `develop` 运行 `release`。Workflow 验证同 SHA 后发布预览静态站和代理。
4. 用同一个获准八角色 UID 运行 Preview 浏览器脚本。核对两语桌面与移动端的八名角色、整套和六件数值评分、返回导航、资料请求复用、参考资源加载与 UI 响应。记录预览 URL、版本对和测试结果。确认普通静态与 404 请求未进入代理执行日志。验收记录保留样本编号和 CF-Ray，公开报告避免记录 UID 或用户资料。

```powershell
pnpm exec tsx scripts/deployment/cloudflare-player-edge-smoke.ts 'https://hsr-database-player-acceptance.<账户子域>.workers.dev'
pnpm exec tsx scripts/deployment/cloudflare-player-preview-smoke.ts 'https://cf-preview.hsrarchive.cc'
```

验收工作只使用隔离 Worker 和预览域名。正式域名切换另行审批。真实 Free 环境 CPU 以 Workers Logs 为准。[Workers 限额](https://developers.cloudflare.com/workers/platform/limits/) · [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) · [历史 CPU 基线](investigations/cloudflare-player-cpu-baseline.md)

## 本地改造前后对照

Windows，Node 24.21.0、pnpm 11.9.0、Wrangler 4.177.0，锁定 TurnBasedGameData `1d1c113d09a6` 和 HSR-Assets `32d3e9b082a0`。改造前数据来自 `51df852` 对应的已记录部署构建和本机 Wrangler 产物。响应体比较使用同一脱敏八角色样本。

| 测量项 | 改造前 | 改造后 |
| --- | ---: | ---: |
| Player Worker 上传，原始 / gzip | 2,070.38 / 994.24 KiB | 4.18 / 1.92 KiB |
| 静态库存 | 9,467 文件，638,530,494 B | 9,470 文件，639,430,442 B |
| 八角色响应，原始 / 本地 gzip | 71,404 / 7,754 B | 84,617 / 4,844 B |
| 浏览器独立的两份 Player 参考资源，原始 / 本地 gzip | — | 860,765 / 47,519 B |
| Vite 构建步骤 | 351.46 s | 67.46–67.69 s |
| 评分相关正式校验 | 4.71 s | 0.63 s |
| Worker 专用评分数据打包 | 6.76 s | — |

改造前的带缓存 production 构建为 514.77 s。改造后的带缓存 `ci:validate` 为 220.39 s，包含完整数据检查、类型检查、lint 和单测，带缓存 `ci:develop` 为 178.66 s。运行的构建 profile 和主机负载有差异。新数据清单首次生成用时 46.93 s，命中生成数据缓存后用时 6.49–7.46 s。表中的 gzip 参考资源大小由本机压缩测量。

数据更新现在派生角色权重并核对审批来源，校验自然概率配置和上游词条，随后生成两个有内容哈希的浏览器资源。移除了 24,292,815 B 的逐角色 benchmark、1,982,449 B 的生成审计、确定性复算数据、构建时分布验证和用于 Worker 上传的 1,153,416 B 分位数包。用户首次计算时，浏览器按有效权重及主词条条件查询概率分布。

Node 查询基准中，单角色首次中位数 64–91 ms，八角色首次 560 ms，八角色分布缓存命中 0.92 ms，八角色冷计算样本的最大堆及 ArrayBuffer 增量 60.9 MiB。该测量独立于网络、浏览器页面渲染和 Cloudflare CPU Time。[算法与基准](relic-score-feature/deterministic-probability.md)

本地 Chromium 使用八角色脱敏样本，从导航到八个角色卡可见耗时 510–572 ms，涵盖桌面和 Pixel 5 视口及两种语言。每组均往返八个角色详情，检查整套与六件遗器评分，并验证一次资料请求和两份参考资源。完整数据校验与 Development 构建均通过，后者包含 1,355 项单测。CI 浏览器 smoke 通过 5 项，Player 浏览器回归通过 56 项，移动端按用例设计跳过 2 项已由桌面视口矩阵覆盖的检查。

本地 Wrangler 启动、静态路由和代理依赖清单均通过。代理依赖只有四个应用模块。workerd 的未压缩与 gzip 回源样本均验证 200 正文、独立缓存命中和单次回源。远端 Free CPU Time 和 Preview 实测由维护者按前述流程记录。
