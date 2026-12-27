# Cloudflare 部署、验收与回退

Cloudflare Workers 是 HSR-Database 唯一正式部署平台。静态 Worker 提供页面和资源，Player Worker 只接收对应域名的 `/api/player/*` 请求。

| 环境 | 分支 | Static Worker / Custom Domain | Player Worker / Route |
| --- | --- | --- | --- |
| Preview | `develop` | `hsr-database-static-preview` · `cf-preview.hsrarchive.cc` | `hsr-database-player-preview` · `cf-preview.hsrarchive.cc/api/player/*` |
| Production | `main` | `hsr-database-static-production` · `hsrarchive.cc` | `hsr-database-player-production` · `hsrarchive.cc/api/player/*` |
| Acceptance | `develop` 或 `main` | — | `hsr-database-player-acceptance` · 账户的 `workers.dev` 子域 |

Production 和 Preview 的 `workers.dev` 和版本预览 URL 均关闭。Preview 返回 `X-Robots-Tag: noindex`，沿用正式站的 canonical、hreflang、robots 和 sitemap。`www.hsrarchive.cc` 的永久重定向由 Dashboard 的 Redirect Rules 管理，保留路径和查询参数。

浏览器同源请求 `/api/player/?uid=…`，旧路径 `/api/player` 保留查询参数并返回 308。边缘代理流式转发公开 Enka JSON。Cache API 按 UID、响应契约和 Worker 版本隔离，有效期 300 秒。`X-HSR-Player-Cache` 给出 HIT、MISS 或 BYPASS，`X-HSR-Player-Format` 标识 `enka-v1`。浏览器 Worker 解码资料、合成属性和计算遗器评分，使用带内容哈希的静态参考资源。

## CI/CD 触发矩阵

| 触发 | 门禁 | 发布 |
| --- | --- | --- |
| PR → `develop` | `Development` | — |
| PR → `main` | `Correctness`、CI smoke、Player 桌面和移动端 E2E | — |
| Push → `develop` | Development、E2E、Cloudflare 本地验证 | Preview |
| Push → `main` | Correctness、E2E、Cloudflare 本地验证 | Production |
| 手动 `validate` | 所选分支对应的完整发布门禁 | — |
| 手动 `release` | 所选分支最新 SHA 对应的完整发布门禁 | Preview 或 Production |
| 手动 `acceptance` | Player 类型、上传 bundle、workerd、启动检查 | 独立 Acceptance Worker |

PR 走 `CI`。Fork PR 的私有资产校验由维护者审查后从本站仓库中的可信分支发起。`Cloudflare Deployment` 独占两个发布分支的 push 门禁，验证和发布共用同一个 runner、同一组锁定上游、同一个 `build/` 和经过 workerd 验证的 Player bundle。`Development` 和 `Correctness` 继续作为 PR 检查名。

迁移期间，常规 CI 与手动发布各自构建，Vercel Preview 有单独的手动入口，Cloudflare release 要求人工提供 Acceptance SHA。现在由同一提交的 CI 结果触发双 Worker 发布，独立 CPU Time 验收按需运行。

Preview、Production 和 Acceptance 分别排队。自动和手动发布共用对应环境的队列。发布据当前分支 HEAD 选择提交，过期的队列任务会跳过。正在发布的任务完成两个 Worker、远端 smoke 或恢复后才释放队列。每次发布的 Actions 摘要包含提交 SHA、运行标识、发布前版本、发布后版本和 smoke 结果。边缘 smoke 核对静态版本、页面、缓存、重定向和 API 的 400/405 契约，常规发布无需向 Enka 请求真实 UID。

## 首次上线与凭证

1. 在推送 Vercel 清理提交前，维护者在 HSR-Database 对应的旧 Vercel 项目中关闭 Git 自动发布或断开该项目的 Git 集成。确认该仓库 GitHub Actions 中专用的 `VERCEL_TOKEN`、`VERCEL_ORG_ID`、`VERCEL_PROJECT_ID` 可以删除。共享令牌的撤销和远端项目删除另行处理。
2. 核对分支保护依赖的 `Development`、`Correctness` 与现有 GitHub Actions 运行权限。沿用 `HSR_ASSETS_TOKEN` 准备锁定的私有资产。`CLOUDFLARE_ACCOUNT_ID` 与 `CLOUDFLARE_API_TOKEN` 仅用于远端操作。核对令牌可在现有账户编辑目标 Worker 和 Custom Domain，并在 `hsrarchive.cc` 区编辑 Workers Routes。
3. 推送 `develop` 后检查 Preview 的 Actions 摘要与 Dashboard 两个活动版本。通过面向 `main` 的 PR 门禁后，由维护者合并并确认 Production 摘要。另在正式域名验证 `www` 到裸域的路径和查询参数，再用获准的公开 UID 检查玩家资料和遗器评分。上游定时恢复见[数据更新指南](upstream-maintenance.md)。

### Preview 首次发布

任一 Preview Worker 的部署查询返回 HTTP 404 和 Cloudflare 错误码 `10007` 时，流程先发布 Static Worker 和 Custom Domain，再发布 Player Worker 和 API Route。两个 Worker 都缺失或只缺一个时均可进入此流程。权限、网络及其他 API 错误会终止发布。

首次发布还没有完整版本对可供回退。失败时 Actions 保留已创建的 Worker，记录查询到的活动版本，并将运行标为失败。修复原因后，从 `develop` 最新提交重新运行 `release`。如果两个 Worker 都已存在且版本不一致，先在 Dashboard 核对版本与绑定，再由维护者用同一已验证提交补齐双 Worker 并复测。Production 发布始终要求两个 Worker 各有一个承载 100% 流量的活动版本。

### Vercel 清理记录

- 删除手动 Preview workflow、固定版本 CLI 安装、`vercel.json`、`.vercelignore` 和仓库内的 Vercel 专用忽略项。
- 删除 `@vercel/analytics`、站点注入及对应依赖锁记录，移除构建 profile、commit 选择、私有资产来源和本地 Player mock 中的 Vercel 平台分支。
- 保留旧发布记录和性能测量作为历史资料。当前构建、数据维护与回退入口已切换到本指南和数据更新指南。[Vercel 旧版操作记录](vercel-deployment-foundation.md)

## 双 Worker 回退

发布前已有完整版本对时，如果上传或 smoke 失败，发布脚本读取实际活动版本，恢复本次运行已更改的版本，并复测两个活动 ID、静态站和 API Route。发布仍标为失败，Actions 摘要记录恢复结果。检测到外部发布时保留外部版本，并报告需要人工处理。

自动恢复失败、运行被人工取消或双 Worker 版本出现分歧时，先暂停 `Cloudflare Deployment` 并等待在途发布退出，避免排队作业抢占人工恢复。使用同一环境最近一次 `Verified release` 中的两个版本 ID。首次自动发布前也可用维护者确认的 v4.8 正式版本对。查询活动版本后回退受影响的 Worker，再检查两个版本均为预期且各承载 100% 流量。

```bash
# Production 示例。Preview 将 target 设为 preview 并使用其两个版本 ID。
target=production
pnpm exec wrangler deployments status --env "$target" --json
pnpm exec wrangler deployments status --config wrangler.player.jsonc --env "$target" --json
pnpm exec wrangler rollback "$STATIC_VERSION_ID" --env "$target"
pnpm exec wrangler rollback "$PLAYER_VERSION_ID" --config wrangler.player.jsonc --env "$target"
```

准备 Chromium 后，复测已回退的环境。Preview 的静态命令追加 `--preview`。如果记录了原静态 commit SHA，再追加 `--expected-sha=<SHA>` 检查 `/_app/version.json`。

```bash
pnpm exec tsx scripts/deployment/cloudflare-static-smoke.ts https://hsrarchive.cc --stable-only
pnpm exec tsx scripts/deployment/cloudflare-player-edge-smoke.ts https://hsrarchive.cc --routing-only
```

检查 Dashboard 中的 Custom Domain、API Route 和 `workers.dev` 状态。版本回退切换 Worker 流量，路由配置单独核对。记录回退版本对和来源 SHA，恢复 workflow 后可从当前分支运行 `release` 重新发布修复后的提交。[Cloudflare 版本回退](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/)

## 本地复现发布验证

使用 Node 24、pnpm 11.9.0 和已安装的 Chromium，按环境依次验证。`preview` 用 `pnpm ci:develop` 并在静态 smoke 后加 `--preview`。`production` 用 `pnpm ci:validate`。两个环境使用同一个本地 `build/`，切换前先完成该目标的校验。已匹配锁的仓库可按[开发指南](development.md)提供给本地构建。

```bash
export HSR_CLOUDFLARE_TARGET=production
export CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV=false
export WRANGLER_SEND_METRICS=false
pnpm ci:validate
PLAYWRIGHT_REUSE_BUILD=1 pnpm test:e2e:smoke
PLAYWRIGHT_REUSE_BUILD=1 pnpm exec playwright test tests/e2e/player-worker.spec.ts --project=desktop-chromium --project=mobile-chromium
pnpm exec tsx scripts/deployment/cloudflare-static-smoke.ts
pnpm exec wrangler deploy --env "$HSR_CLOUDFLARE_TARGET" --no-autoconfig --dry-run --outdir .wrangler/static-upload
pnpm exec wrangler deploy --env "$HSR_CLOUDFLARE_TARGET" --config wrangler.player.jsonc --no-autoconfig --dry-run --outdir .wrangler/player-upload --outfile .wrangler/player.bundle --metafile .wrangler/player-meta.json
pnpm exec tsx scripts/deployment/verify-player-bundle.ts .wrangler/player-meta.json .wrangler/player-upload/player.js
pnpm exec tsx scripts/deployment/cloudflare-player-smoke.ts .wrangler/player-upload/player.js
pnpm exec wrangler check startup --config wrangler.player.jsonc --env "$HSR_CLOUDFLARE_TARGET" --worker .wrangler/player.bundle --outfile .wrangler/player-startup.cpuprofile
```

## 独立 Player 性能验收

在 `Cloudflare Deployment` 选择 `acceptance`，使用 Actions 摘要中的提交和版本 ID 对照 Workers Logs。设置获准的公开 Enka UID 到 `HSR_PLAYER_ACCEPTANCE_UID`，按需覆盖代表性八角色配装。日志按 CF-Ray 对照实际 Cache 状态、CPU Time、wall time、角色数和结果。至少采集 5 个 MISS 和 5 个 HIT。常规目标低于 5 ms，代表性样本应低于 Free 账户的 10 ms CPU 限额，并复核实际账户配额。公开记录使用样本编号和 CF-Ray。

```bash
pnpm exec tsx scripts/deployment/cloudflare-player-edge-smoke.ts   'https://hsr-database-player-acceptance.<账户子域>.workers.dev'
pnpm exec tsx scripts/deployment/cloudflare-player-preview-smoke.ts https://cf-preview.hsrarchive.cc
```

Preview 浏览器脚本检查两语桌面和移动端的角色、整套与六件遗器数值评分、返回导航、请求复用和参考资源。历史测量见[本地迁移基线](investigations/cloudflare-migration-local-baseline.md)和[Free CPU 基线](investigations/cloudflare-player-cpu-baseline.md)。
