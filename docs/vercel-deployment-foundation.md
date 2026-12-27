# 部署与 CI 维护

> 历史资料。本文记录 Vercel 及 Cloudflare 迁移期间的操作。现行发布、验证和回退见 [Cloudflare 部署指南](cloudflare-deployment.md)，现行数据维护见 [数据更新指南](upstream-maintenance.md)。

本文记录迁移前的构建与发布流程。架构契约见[权威架构](architecture/localization-and-data-generation.md)，环境与普通本地开发见[开发指南](development.md)。
远端项目与分支设置由维护者配置。
早期测量与 Maintenance-06 记录保留在[部署基础历史](investigations/vercel-deployment-foundation-history.md)。

v4.8 的目标平台和切换前验收见[Cloudflare 部署与验收](cloudflare-deployment.md)。本指南记录共享构建、上游维护和 Vercel 迁移期间的回退路径。

## 构建输入与运行边界

[upstream.lock.json](../upstream.lock.json)记录 TurnBasedGameData 和私有 HSR-Assets 的仓库地址与完整 commit SHA。
[scripts/deployment/build.ts](https://github.com/Oereor/HSR-Database/blob/2283ff25429ca2827ca795dad397543816f7f022/scripts/deployment/build.ts)在网站内部 `.upstream/` 准备 shallow pinned sparse checkout，不切换或写入相邻仓库。
TurnBased 的输入由共享 source registry 决定，包含需要的 Excel 表、CHS/EN TextMap 及动态 Config 目录；HSR-Assets 只检出 `manifest.json` 和 `assets/`。正式构建可用 `HSR_DATA_ROOT` 和 `HSR_ASSET_ROOT` 指定匹配 pin 的本地 checkout。
具体表和文件数量随源码/pin 变化，不采用旧测量中的固定数量。

所有 profile 准备消息、游戏数据和视觉资产，校验角色评分配置与概率模型，随后调用 Vite 构建并检查基础输出。玩家资料改造后的部署及验收入口见 [Cloudflare 部署与验收](cloudflare-deployment.md)。
统一资产管线验证源文件的哈希、格式、尺寸与需求覆盖，使用 staging 发布图像和 URL manifest。所有部署 profile 检查最终资源引用，完整 profile 还验证路由闭包。

资料站由 adapter-static 输出到 `build/`，运行时不需要 sibling checkout、Git 或完整 TextMap。
v4.8 的 `/api/player/` 由 Cloudflare Player Worker 代理 Enka.Network，浏览器 Worker 根据随静态站发布的参考资源解析玩家资料、合成属性并计算评分。
Vercel 对 v4.8 候选可验证静态输出。本地 Player 测试可使用 [Enka mock](investigations/player-local-enka-mock.md#入口与安全)或 Cloudflare 指南中的 workerd 验收。

[敌方出现位置](architecture/localization-and-data-generation.md#enemy-appearances)分片由预渲染输出。各 profile 在输出检查时按 Manifest 验证两语模板清单和 revision。完整资源检查也扫描这些无扩展名文件。静态分片不计入页面路由数量。

## 构建 profile

以下命令在本地生成、校验产物，不创建远端 deployment：

| 命令                           | 额外验证职责                                                                        |
| ------------------------------ | ----------------------------------------------------------------------------------- |
| `pnpm deploy:build:preview`    | 轻量 Preview：准备输入、评分模型和发布状态检查、资产覆盖与完整性、Vite 和输出检查 |
| `pnpm deploy:build:production` | Preview 基础加 build-input integrity、数据完整性和双语路由闭包  |
| `pnpm ci:develop`              | Preview 基础加官方名称、type、lint 与 unit checks，提供轻量开发反馈                 |
| `pnpm ci:validate`             | 完整输入与业务语义审计、repository checks、Production 等价资源与输出验证            |

`pnpm deploy:build` 的选择由环境决定：未设置 `VERCEL_ENV` 或值为 `production` 时使用 Production；`preview` / `development` 时使用 Preview；未知值失败。
显式 `--profile` 优先于环境。脚本直接调用 Vite，避免递归触发普通 `build` 的 prebuild。

`data:validate:build-inputs` 独立重读落盘来源、TextMaps、manifest 与产物，检查身份、bytes/hash、schema、inventory 和消费者闭包。
`data:validate:full` 在此基础上验证业务语义、跨语言结构与英文 CJK。
Production 信任受保护发布流程已通过完整 correctness，完整语义验证由 main PR 的 CI 承担；Preview/Development 保留生产者检查与严格资产门禁。

## 分支与 GitHub CI

所有编辑在 `develop`，不得直接修改 `main`。[ci.yml](https://github.com/Oereor/HSR-Database/blob/2283ff25429ca2827ca795dad397543816f7f022/.github/workflows/ci.yml)按事件分流：

- develop push 或目标为 develop 的 PR：运行 `pnpm ci:develop`，check 名为 `Development`。
- 目标为 main 的 PR：运行 `pnpm ci:validate`，check 名为 `Correctness`。安装 Chromium 后复用 build 运行 `test:e2e:smoke`，并验证桌面与移动端 Player Worker。

项目策略允许 develop 直接 push；Development 是非 required 反馈，`develop → main` 应以 Correctness 验证新 merge candidate 后由人工审核。
在 GitHub 分支保护中核对 `Correctness` 必须通过。Fork PR 的完整门禁报错并说明需维护者审核。审核后由维护者把候选放到受信任的同仓库分支，凭该分支的完整检查进入合并审批。

## Vercel 静态 Preview 与回退

[vercel.json](https://github.com/Oereor/HSR-Database/blob/2283ff25429ca2827ca795dad397543816f7f022/vercel.json)仅允许 main 的 Git 自动部署；develop push 不自动触发 Vercel Preview。
经维护者批准进行 Vercel 静态 Preview 验收时，在 GitHub **Actions → Vercel Preview Deployment → Run workflow** 选择分支。
[Preview workflow](https://github.com/Oereor/HSR-Database/blob/2283ff25429ca2827ca795dad397543816f7f022/.github/workflows/vercel-preview.yml) 按 `github.sha` 检出精确提交，使用 Node 24 和固定的 Vercel CLI 59.16.0 上传源码，由 Vercel 远端构建。
按 SHA 检出会产生 detached HEAD。部署命令传入 `--meta githubDeployment=1` 和 `--meta "githubCommitRef=$GITHUB_REF_NAME"`，让 Vercel 按手动触发时选择的分支匹配 Preview 环境变量。例如从 `develop` 触发时，Vercel 可应用限定给 `develop` 的 `HSR_ASSETS_TOKEN`。
workflow summary 提供 ref、commit 与 Preview URL。验收时可用 summary 中的 ref 核对 Vercel 部署元数据中的 `githubCommitRef`。

维护者在 Actions secrets 配置 `VERCEL_TOKEN`、`VERCEL_ORG_ID`、`VERCEL_PROJECT_ID`。
两个 ID 可从现有项目设置或本地链接后的 `.vercel/project.json` 获取；token 与本机状态不提交。
手动 workflow 需要存在于默认分支，Actions 才提供入口。`.vercelignore` 排除本地上游、生成产物与临时认证文件。

Vercel 项目应设置 Node 24.x、冻结锁文件安装、build command `pnpm deploy:build`、output `build`，并为 Production / Preview 配置匹配的 `PUBLIC_SITE_URL`。
在 v4.8 合并前核对 Git Integration 的 Production branch 与自动部署行为，协调合并和 Cloudflare 切换顺序。已有配置允许 `main` 自动触发 Vercel Production。
历史工具链核对见[2026-09-27 报告](investigations/runtime-toolchain-alignment-2026-09-27.md)。
切换前记录最后一个通过页面及 Player API 验收的 Vercel 部署 ID、URL 和源码 SHA。若维护者批准回退，使用该已验证部署，并按切换记录恢复对应的域名与路由。回退后复核中英文首页、玩家查询、详情页和静态资源。
不要为自动验收修改 Deployment Protection；环境或认证阻断时记录未验证项，交由维护者完成受阻检查。

## 私有资产认证

- 在 GitHub Actions 的 HSR-Database 仓库 Secrets 和 Vercel 项目的 Preview / Production 环境变量中配置 `HSR_ASSETS_TOKEN`。使用仅对 HSR-Assets 开放 Contents 读取权限的 fine-grained PAT。设置过期时间，轮换时更新两边配置，验证 Preview 后撤销旧令牌。
- CI 的私有检出步骤、自动维护的资产检查及 Vercel 远端构建使用各自的环境。Preview 上传命令只使用 Vercel 的部署凭据，资产令牌由 Vercel 项目单独提供。资产令牌不进入客户端、静态文件或 Function 打包内容。
- 本地匹配 pin 的 checkout 无需令牌。需要联网准备时设置 `HTTPS_PROXY` 等进程代理变量。Git 凭据只交给校验过的 HSR-Assets HTTPS 请求，临时 helper 用完清理。认证失败时核对仓库地址、PAT 有效期、仓库访问权限、对应环境配置和代理。请勿粘贴令牌或把令牌写入 `.env.example`。

## 游戏版本更新

1. 核对正式游戏数据完整 SHA、发行证据和敌方索引。在干净的网站提交上运行 `pnpm assets:requirements --data-pin <发行数据SHA> --out data/audit/asset-requirements.json`。本地完整检出可设置匹配 pin 的 `HSR_DATA_ROOT`，用其 Git 历史准备首页证据。导出可在资产补齐前完成。
2. 在 HSR-Assets 更新正式发行锁和证据，运行 `pnpm assets missing --requirements <网站需求文件>`，审阅缺失与待确认。按资产仓库指南准备原图、预演、批准并正式导入。正式导入核验发布结果并自动刷新报告，提交前核对归档、需求和报告差异。
3. 恢复上游刷新由维护者另行决定。启用后，定时 Update upstreams 或经批准的手动任务从 `develop` 建立 `automation/update-upstreams-v2`。审核所选 pin、候选覆盖、首页、官方名称、别名、专属光锥和评分结果，再审核进入 `develop` 的 PR。
4. 正式发布候选通过指向 `main` 的 PR 验证 Correctness 和 E2E。v4.8 发布验收、同 SHA 校验和域名切换见 [Cloudflare 部署与验收](cloudflare-deployment.md)。

维护命令 `pnpm upstreams:update` 优先检查最新资产。必需缺图时才尝试现有资产 pin，认证、读取、摘要异常会失败。覆盖与回退诊断见 workflow artifact 和 `data/audit/asset-coverage-{candidate,locked}.json`。图片不足时先完成资产补件。评分来源变化时按[评分政策维护](relic-score-feature/profile-maintenance.md)审核。

定时作业只在已查询 HEAD、选定锁、干净的网站树和工具链匹配同一可信作业最近七天内的完整成功摘要时快退。摘要不可用时执行完整路径。手动输入 `force` 或本地 `pnpm upstreams:update --force` 可执行全量验证。仅检查当前 pin 时运行 `pnpm upstreams:update --locked --force`，查看诊断并保留受跟踪文件。锁定本地验证可指定两个匹配的上游目录。

定时任务读取默认分支的工作流。维护者另行恢复刷新后，验收首次定时运行及私有资产权限。工作流会核对自己的定义和所用 `develop` 代码版本。旧任务和旧 PR 的维护结果分别按其历史处理。

## 本地验证与清理

新克隆或发布边界使用自准备的 `pnpm ci:validate`，不要重复其完整子门禁。
本地浏览器 smoke 可复用同一 build：

```powershell
$env:PLAYWRIGHT_REUSE_BUILD = '1'
pnpm test:e2e:smoke
Remove-Item Env:PLAYWRIGHT_REUSE_BUILD
```

复用构建时，Playwright 为本轮测试启动预览服务。若默认端口 15173 正在使用，可在运行命令前设置 `HSR_PREVIEW_PORT` 为可用的回环端口，Vite 与 Playwright 会共同使用该端口。浏览器须提前安装，其他 E2E 和组件测试按实际风险选择。

`pnpm deploy:build:clean` 清理固定白名单后执行 deployment build，会重新准备上游与生成产物，不是日常检查。
执行前停止同仓库 dev/preview，确认代理与所选 profile；它使用与 `deploy:build` 相同的环境选择。
清理脚本保护 tracked 文件和 `.gitkeep`、拒绝 symlink/junction，不接受自定义删除路径，不清理依赖或相邻仓库；维护 metadata 保留。

旧冷暖耗时、资源体积、联网复现及初次待办见[部署基础历史](investigations/vercel-deployment-foundation-history.md)与[构建管线阶段记录](investigations/)。
这些报告提供当时证据，不能替代当前 pin 的验证结果。
