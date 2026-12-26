# Cloudflare 部署与验收

迁移验收使用 `cf-preview.hsrarchive.cc`。当前正式域名仍由 Vercel 服务，浏览器 canonical、hreflang、robots 和 sitemap 继续指向 `https://hsrarchive.cc`。Cloudflare Preview 另外附加 `X-Robots-Tag: noindex`。现行线上发布和数据维护步骤见 [Vercel 部署与 CI](vercel-deployment-foundation.md)。

## 部署目标与输入

| 目标 | 分支 | 静态站 | Player API |
| --- | --- | --- | --- |
| Preview | `develop` | `hsr-database-static-preview`，`cf-preview.hsrarchive.cc` Custom Domain | `hsr-database-player-preview`，仅挂载 `cf-preview.hsrarchive.cc/api/player/*` |
| Production | `main` | `hsr-database-static-production`，待切换时绑定正式域名 | `hsr-database-player-production`，待切换时挂载同源 API Route |
| API 验收 | `develop` 或 `main` | 无静态站 | `hsr-database-player-acceptance`，使用账户的 `workers.dev` 子域 |

静态 Worker 配置没有 `main`。两语目录页面、资源、普通未命中及浏览器 404 都由 Static Assets 处理。HTML 旧入口使用 Cloudflare 原生 307 跳到规范尾斜杠 URL；`/api/player` 的 308 保留查询串，同源客户端继续调用 `/api/player/`。API Route 的命名空间包含后代路径，脚本只在规范端点执行 Player handler。独立静态配置避免普通非导航未命中进入脚本。[静态站点路由](https://developers.cloudflare.com/workers/static-assets/routing/static-site-generation/) · [Workers Routes](https://developers.cloudflare.com/workers/configuration/routing/routes/)

部署使用 `upstream.lock.json` 和原有正式构建。Cloudflare 模式校验 `build/` 的页面、客户端产物、公开分片、视觉投影和许可清单，公开目录中的额外文件、符号链接和超限资产会使构建失败。Worker 的评分运行数据单独生成在 `.wrangler/player-data/`。完整 benchmark 和审计材料参与构建门禁，部署时仅打包无损合并后的分位数、索引和打分所需引用。

Actions 的 `HSR_ASSETS_TOKEN` 只用于锁定私有资产的准备步骤。`CLOUDFLARE_API_TOKEN` 与 `CLOUDFLARE_ACCOUNT_ID` 只注入 Wrangler 的远端部署步骤。Token 限定到目标账户的 Workers Scripts 编辑权限，Preview 另外需要 `hsrarchive.cc` 区域的 Workers Routes 编辑权限。先确认该区已托管在同一账户、验收子域未被其他服务占用、账户启用了 `workers.dev` 并仍为 Workers Free。令牌通过 Actions secrets 或受控的本地进程环境提供。

## 本地检查

准备匹配 lock 的本地数据与资产检出，或按现有流程准备 `.upstream`。以下命令在 PowerShell 使用同一次构建的输出。

```powershell
$env:HSR_CLOUDFLARE_TARGET = 'preview'
$env:CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = 'false'
$env:WRANGLER_SEND_METRICS = 'false'
pnpm ci:validate
$env:PLAYWRIGHT_REUSE_BUILD = '1'
pnpm test:e2e:smoke
pnpm exec tsx scripts/deployment/cloudflare-static-smoke.ts --preview
pnpm exec wrangler deploy --env preview --dry-run --outdir .wrangler/static-upload
pnpm exec wrangler deploy --config wrangler.player.jsonc --env preview --dry-run --outdir .wrangler/player-upload --outfile .wrangler/player.bundle
pnpm exec tsx scripts/deployment/cloudflare-player-smoke.ts
pnpm exec wrangler check startup --config wrangler.player.jsonc --env preview --worker .wrangler/player.bundle --outfile .wrangler/player-startup.cpuprofile
```

用 `pnpm exec wrangler dev --local --env preview --ip 127.0.0.1 --port 8787` 可手动浏览静态站。静态 smoke 接受显式 URL，省略 URL 则启动 Wrangler 自带的 Miniflare 资产服务。后者也适用于 Wrangler 的本地代理启动失败时。Chromium 由 `pnpm exec playwright install chromium` 准备。复用当前 PowerShell 运行 Vercel 构建前，执行 `Remove-Item Env:HSR_CLOUDFLARE_TARGET`。

## Actions 与 Free 运行时门禁

在默认分支包含 [Cloudflare Deployment](../.github/workflows/cloudflare-deploy.yml) 后，从 Actions 手动选择 `develop` 或 `main`。`validate` 只运行检查。`acceptance` 将所选 SHA 的 API 部署到隔离的 `workers.dev` 验收 Worker。`release` 需要输入在 Free 实例完成实测的完整 `accepted_sha`，并在构建和上传前核对它与所选 SHA 一致。每次运行仅做一次站点预构建，随后复用 `build/` 和生成的 API 数据。`main` 的两个目标可以预置产物，当前没有正式域名或 API Route 绑定。

首次发布前按 Wrangler 日志取得验收 Worker 的实际 URL。用获准测试且展示完整配装的公开 Enka UID 运行脚本，把 UID 仅放进当前进程的 `HSR_PLAYER_ACCEPTANCE_UID`。脚本只输出角色数量、可用评分数量、wall time 和请求关联信息。

```powershell
pnpm exec tsx scripts/deployment/cloudflare-player-edge-smoke.ts 'https://hsr-database-player-acceptance.<账户子域>.workers.dev'
```

使用 Workers Logs 按部署版本与请求时间关联验收，记录新实例首次评分、多角色未命中与重复请求的 CPU、wall time、启动及资源错误。确认真实 Enka 响应包括数值整套评分及六件数值评分。重复运行覆盖多组实际配装，并确认未观察到超过 10 ms 的 CPU 样本或 CPU、内存、启动超限。预览就绪后复查同源评分和 Cache API 命中，核对静态及非 API 404 请求没有进入 API 执行日志。Free 额度按账户核对，Cloudflare 日志配置会隐藏查询参数。[Workers 限制](https://developers.cloudflare.com/workers/platform/limits/) · [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)

API 响应保留浏览器缓存头。Cloudflare 在缓存键内隔离部署版本与规范 UID，缓存同一数据中心内的成功结果 300 秒。错误与评分异常绕过缓存。Cloudflare 与现有 Node handler 共用 Enka 的超时、瞬时错误重试、429 和 `Retry-After` 处理。API 验收不通过时，保持线上 Vercel 和 Preview 发布暂停。后续可评估在 Vercel 保留 API 并另行验证同源转发成本，或在获得批准后评估 Workers Paid。[Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/)

### Player API CPU 优化复测

[基线报告](investigations/cloudflare-player-cpu-baseline.md)记录 `449e88e` 的构建、脱敏样本和可复跑采集命令。保留该次 dry-run 的 `player.js`、source map 和私有量化模块，使用相同 Wrangler、上游锁和测量机器组装候选 Bundle。

```powershell
pnpm exec tsx scripts/deployment/cloudflare-player-smoke.ts .wrangler/player-perf/final/player.js --baseline .wrangler/player-perf/baseline/player.js
pnpm exec tsx scripts/deployment/cloudflare-player-profile.ts .wrangler/player-perf/final/player.js .wrangler/player-perf/retest profile
pnpm exec tsx scripts/deployment/cloudflare-player-profile.ts .wrangler/player-perf/final/player.js .wrangler/player-perf/retest process
```

本地 profile 使用 9230 端口连接 workerd Inspector。每组记录 10 次新实例首次请求和预热后的 50 次未命中。进程 CPU 另以关闭 Inspector 的三个 50 次热请求批次复核，包含本地 workerd 调度与 Cache API 开销。

| 脱敏 Enka 样本 | 首次 V8 基线 / 优化 / 复测中位（ms） | 热 V8 基线 / 优化 / 复测中位（ms） | 热 V8 基线 / 复测 p95（ms） | 热进程 CPU 基线 / 优化中位（ms） |
| --- | ---: | ---: | ---: | ---: |
| phase1-player，6 名 | 18.11 / 17.25 / 14.47 | 2.99 / 2.43 / 2.91 | 4.97 / 4.34 | 5.94 / 6.25 |
| compatibility-control-a，6 名 | 15.89 / 13.82 / 14.54 | 3.11 / 2.41 / 2.54 | 4.07 / 4.89 | 6.56 / 6.25 |
| compatibility-control-b，8 名 | 16.42 / 17.11 / 18.47 | 3.57 / 2.91 / 3.10 | 4.47 / 4.37 | 8.13 / 7.50 |

- 热实例评分平均从 0.85 ms 降到复测的 0.60 ms。评分复用效用和有效次数的计算，保持原有累加顺序。通用评分入口检查任意输入，内部路径仅在标准化已经保证同一校验时复用结果。
- 词条解析与标准化合计从 0.47 ms 降到 0.22 ms。评分、属性合成和展示共用请求内解析结果，各自处理缺失、非法词条和诊断。评分正文、诊断状态、显示数值及顺序均参与差分。
- Worker 缓存未命中直接调用共享的 Enka 加载及重试流程，UID 解析一次。静态预构建生成星魂累计技能修正，极大星魂等级的处理时间仅取决于实际存在的静态等级。延迟生成解码诊断路径的实验在 8 角色样本中使热实例中位数从 3.14 升到 3.65 ms，已撤回。
- 优化版最大已用 JS 堆从 6.11 降到 5.78 MiB，backing storage 从 2.85 到 2.86 MiB。本地 workerd 峰值工作集从 125.08 降到 123.85 MiB，包含模拟缓存。上传 Bundle 从 2,058.74 增至 2,070.38 KiB，gzip 从 992.39 增至 994.24 KiB。Wrangler 本地启动采样的活跃时间为 29.8 → 38.7 ms，分别采到 19 和 21 个样本。首次请求仍有明显波动，第二轮 8 角色样本的首次请求最高 44.29 ms。

独立 workerd Bundle 的 26 个完整响应逐项一致，覆盖三组多角色完整配装、缺槽、兼容缺省、非法与未知词条、重试、错误、重定向和命中。另验证了安全整数最大星魂等级，以及缺失基准时重复请求仍然回源。126 项相关单测通过。完整 `pnpm ci:validate` 通过 112 个测试文件的 1,386 项单测，并验证锁定数据、类型、lint 和正式构建。5 项 Chromium smoke、Cloudflare 静态 smoke、静态及 Player Bundle dry-run 和 Wrangler 启动检查均通过。

### 远端 Free 验收记录

本轮验收使用隔离的 `acceptance` Worker。历史真实 CPU Time 为三个未命中请求 12、9、18 ms，命中 0–1 ms。新版本的真实 CPU Time 由使用获准 UID 的验收人提交。

1. 选用至少三组真实完整配装，优先复用历史 UID。第一次请求可使用全新的验收版本分离缓存，复测时对同一数据中心的同一 UID 等待 300 秒后再测。任意额外查询参数都复用该版本与规范 UID 的缓存键。
2. 逐次核对完整配装角色的整套评分和六件评分，记录样本编号、角色数、测量时间、Worker 版本、`CF-Ray`、CPU Time、wall time 和 outcome。重复请求单列为命中。能用日志确认实例状态时，区分新实例首次评分和热实例未命中，证据不足时记录实例状态未知。
3. 常规完整资料的未命中 CPU 中位数目标为 6–8 ms，代表性未命中全部须 ≤10 ms 且无 CPU、内存或启动超限。关闭此门禁前，状态为远端待验。

### 迁移阶段本地基线

| 项目 | 本地结果 |
| --- | --- |
| 静态产物 | 9,467 个公开文件，638,530,494 字节，最大 `en/search/__data.json` 2,867,132 字节 |
| 双语页面 | 2,304 个规范页面路径 |
| 原始 API Bundle | 16,596.46 KiB 未压缩，3,600.12 KiB gzip |
| 优化 API Bundle | 2,058.74 KiB 未压缩，992.39 KiB gzip |
| benchmark | 2,828 条分布无损映射到 561 组分位数，二进制 1,153,416 字节 |
| workerd 请求 | 与 Vercel handler 的完整 JSON 一致，主样本 6 个角色的整套和单件评分均为数值，另验证了不完整配装和错误响应 |
| 启动采样 | Wrangler 本地报告约 232 ms 活跃时间 |
| 请求采样 | 本地 V8 优化版两次首次请求约 68–86 ms，其中一轮随后三次约 11–25 ms。原版首次约 3,073 ms |
| 本地内存 | 优化版 workerd 进程峰值工作集约 81.5 MB。四次取样中已用 JS 堆最高约 5.1 MB，backing storage 约 3.0 MB。原版对应的两项取样约 22.0 MB 和 18.0 MB |

对原流程单独取样时，Node 读取 benchmark、JSON 解析、稳定序列化、单次 SHA-256 和校验及评分器初始化分别消耗约 31、172、953、47 和 421 ms CPU。该次稳定序列化的堆用量增加约 62 MB。序列化和初始化是把完整校验前移至构建阶段的依据。

上表是 Windows 本地结果。V8 样本包含本地运行时和采样开销。Cloudflare 实际 CPU、内存、启动、计费和 Preview URL 仍须远端验收。Free 的 64 MiB 指未压缩 Bundle，gzip 数值用于观察体积。静态文件限额为每版本 20,000 个、每文件 25 MiB。API 同时受 128 MB 内存、10 ms CPU、1 秒启动和账户每日 100,000 次 Worker 请求限制。 [官方限额](https://developers.cloudflare.com/workers/platform/limits/) · [官方计费](https://developers.cloudflare.com/workers/platform/pricing/)

## 故障排查与回退

- Windows 本地的 Git fixture 触发 5 秒超时时，可用 `pnpm exec vitest run --maxWorkers=2 --testTimeout=30000` 补跑全量单测。随后用 `pnpm deploy:build:production` 生成产物并复用它运行浏览器 smoke。Actions 使用仓库默认测试门禁。
- 资产准备失败时核对来源是否匹配 lock、PAT 的读取权限及代理，使用已有的正式输入验证定位具体缺口。修复来源或认证后重跑同一 profile。
- 上传校验失败时查看文件计数、最大文件及缺失/额外路径。涉及私有数据或文件闭包的失败先修构建，再部署重新验证过的同一 SHA。
- 静态 404 或尾斜杠错误时核对 Static Assets 目标的 `html_handling`、`not_found_handling` 和输出目录。API 返回静态 404 时核对 Custom Domain 已关联静态 Worker，API Route 已挂到独立的 Player Worker。
- 429、超时或解码错误按现有 Enka 错误处理。评分出现 `benchmark-unavailable` 时重新进行锁定构建及评分分布校验，检查版本和 `scoring_failure` 日志。Workers 报 1102 时检查 CPU/内存 outcome，并暂停该版本发布。
- 测试环境可在 Wrangler 或 Cloudflare 面板把静态和 API 分别回退到已验证过的版本。每次发布记录两个 Worker version ID。正式切换后若需回到 Vercel，按切换前保存的记录恢复域名服务，再确认同源 Player API、缓存、404 和 SEO。Vercel 的 Git Integration 和手动 Preview 步骤见[原部署指南](vercel-deployment-foundation.md)。[Workers 版本回退](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

## 正式切换清单

1. 在 Free 上通过目标提交的真实评分验收，记录 Preview URL、版本对、静态统计、实际 CPU 及资源错误，并核对日请求额度余量。
2. 对待切换的 `main` 提交完成 Correctness、浏览器 smoke 和手动 Production 预置。记录当前 Vercel deployment ID、正式域名 DNS 和回退步骤。
3. 经正式切换批准后，为 Production 静态 Worker 配置正式 Custom Domain，为独立 API Worker 配置 `/api/player/*` Route，并核对证书、DNS 和路由优先级。
4. 核对两语详情、查询串、404、资源、canonical、robots、sitemap 和缓存。用真实 Enka 资料重新验证评分，同时观察静态与 API 的调用指标。
5. 保留 Vercel 回退版本及配置，直到切换验收和后续运行观察关闭。上游更新 workflow 的启用单独处理。
