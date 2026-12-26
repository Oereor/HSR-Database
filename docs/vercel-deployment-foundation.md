# 部署与 CI 维护

本指南描述仓库当前构建与发布流程。架构契约见[权威架构](architecture/localization-and-data-generation.md)，环境与普通本地开发见[开发指南](development.md)。
远端项目与分支设置由维护者配置。
早期测量与 Maintenance-06 记录保留在[部署基础历史](investigations/vercel-deployment-foundation-history.md)。

## 构建输入与运行边界

[upstream.lock.json](../upstream.lock.json)记录 TurnBasedGameData 和私有 HSR-Assets 的仓库地址与完整 commit SHA。
[scripts/deployment/build.ts](../scripts/deployment/build.ts)在网站内部 `.upstream/` 准备 shallow pinned sparse checkout，不切换或写入相邻仓库。
TurnBased 的输入由共享 source registry 决定，包含需要的 Excel 表、CHS/EN TextMap 及动态 Config 目录；HSR-Assets 只检出 `manifest.json` 和 `assets/`。正式构建可用 `HSR_DATA_ROOT` 和 `HSR_ASSET_ROOT` 指定匹配 pin 的本地 checkout。
具体表和文件数量随源码/pin 变化，不采用旧测量中的固定数量。

所有 profile 准备消息、游戏数据、正式 V2 Benchmark 校验、普通与敌方视觉资产，随后调用 Vite 构建并检查基础输出。
统一资产管线验证源文件的哈希、格式、尺寸与需求覆盖，使用 staging 发布图像和 URL manifest。所有部署 profile 检查最终资源引用，完整 profile 还验证路由闭包。

资料站由 adapter-static 输出到 `build/`，运行时不需要 sibling checkout、Git 或完整 TextMap。
玩家信息另外使用 [api/player.ts](../api/player.ts)提供 Vercel 原生 `/api/player/` Function，运行时请求 Enka.Network，并使用服务端 runtime 数据与评分分布。
`build/` 的静态 preview 与本地 Vite 开发服务不等于远端 Function；可选私有本地验收见[Enka mock 步骤](investigations/player-local-enka-mock.md#入口与安全)。

[敌方出现位置](architecture/localization-and-data-generation.md#enemy-appearances)分片由预渲染输出。各 profile 在输出检查时按 Manifest 验证两语模板清单和 revision。完整资源检查也扫描这些无扩展名文件。静态分片不计入页面路由数量。

## 构建 profile

以下命令在本地生成、校验产物，不创建远端 deployment：

| 命令                           | 额外验证职责                                                                        |
| ------------------------------ | ----------------------------------------------------------------------------------- |
| `pnpm deploy:build:preview`    | 轻量 Preview：准备输入、producer 检查、评分分布、资产覆盖与完整性、Vite 和输出检查 |
| `pnpm deploy:build:production` | Preview 基础加 build-input integrity、数据完整性和双语路由闭包  |
| `pnpm ci:develop`              | Preview 基础加官方名称、type、lint 与 unit checks，提供轻量开发反馈                 |
| `pnpm ci:validate`             | 完整输入与业务语义审计、repository checks、Production 等价资源与输出验证            |

`pnpm deploy:build` 的选择由环境决定：未设置 `VERCEL_ENV` 或值为 `production` 时使用 Production；`preview` / `development` 时使用 Preview；未知值失败。
显式 `--profile` 优先于环境。脚本直接调用 Vite，避免递归触发普通 `build` 的 prebuild。

`data:validate:build-inputs` 独立重读落盘来源、TextMaps、manifest 与产物，检查身份、bytes/hash、schema、inventory 和消费者闭包。
`data:validate:full` 在此基础上验证业务语义、跨语言结构与英文 CJK；`data:validate` 是完整 validator 的 alias。
Production 信任受保护发布流程已通过完整 correctness，完整语义验证由 main PR 的 CI 承担；Preview/Development 保留生产者检查与严格资产门禁。

## 分支与 GitHub CI

所有编辑在 `develop`，不得直接修改 `main`。[ci.yml](../.github/workflows/ci.yml)按事件分流：

- develop push 或目标为 develop 的 PR：运行 `pnpm ci:develop`，check 名为 `Development`。
- 目标为 main 的 PR：运行 `pnpm ci:validate`，check 名为 `Correctness`；安装 Chromium 后复用 build 运行 `test:e2e:smoke`。

项目策略允许 develop 直接 push；Development 是非 required 反馈，`develop → main` 应以 Correctness 验证新 merge candidate 后由人工审核。
在 GitHub 分支保护中核对 `Correctness` 必须通过。Fork PR 的完整门禁报错并说明需维护者审核。审核后由维护者把候选放到受信任的同仓库分支，凭该分支的完整检查进入合并审批。

## 手动 Preview 与 Production

[vercel.json](../vercel.json)仅允许 main 的 Git 自动部署；develop push 不自动触发 Vercel Preview。
需要远端页面/Function 验收时，在 GitHub **Actions → Vercel Preview Deployment → Run workflow** 选择分支。
[Preview workflow](../.github/workflows/vercel-preview.yml) 按 `github.sha` 检出精确提交，使用 Node 24 和固定的 Vercel CLI 59.16.0 上传源码，由 Vercel 远端构建。
按 SHA 检出会产生 detached HEAD。部署命令传入 `--meta githubDeployment=1` 和 `--meta "githubCommitRef=$GITHUB_REF_NAME"`，让 Vercel 按手动触发时选择的分支匹配 Preview 环境变量。例如从 `develop` 触发时，Vercel 可应用限定给 `develop` 的 `HSR_ASSETS_TOKEN`。
workflow summary 提供 ref、commit 与 Preview URL。验收时可用 summary 中的 ref 核对 Vercel 部署元数据中的 `githubCommitRef`。

维护者在 Actions secrets 配置 `VERCEL_TOKEN`、`VERCEL_ORG_ID`、`VERCEL_PROJECT_ID`。
两个 ID 可从现有项目设置或本地链接后的 `.vercel/project.json` 获取；token 与本机状态不提交。
手动 workflow 需要存在于默认分支，Actions 才提供入口。`.vercelignore` 排除本地上游、生成产物与临时认证文件。

Vercel 项目应设置 Node 24.x、冻结锁文件安装、build command `pnpm deploy:build`、output `build`，并为 Production / Preview 配置匹配的 `PUBLIC_SITE_URL`。
同时核对 Git Integration 的 Production branch 为 main、Player Function 产物和所需运行设置；仓库文件不证明这些远端配置当前已生效。
历史工具链核对见[2026-09-27 报告](investigations/runtime-toolchain-alignment-2026-09-27.md)。
合并或 push 到 main 按项目发布流程触发 Git Integration Production；Production 操作需要明确批准。
不要为自动验收修改 Deployment Protection；环境或认证阻断时记录未验证项，交由维护者完成受阻检查。

## 私有资产认证

- 在 GitHub Actions 的 HSR-Database 仓库 Secrets 和 Vercel 项目的 Preview / Production 环境变量中配置 `HSR_ASSETS_TOKEN`。使用仅对 HSR-Assets 开放 Contents 读取权限的 fine-grained PAT。设置过期时间，轮换时更新两边配置，验证 Preview 后撤销旧令牌。
- CI 的私有检出步骤、自动维护的资产检查及 Vercel 远端构建使用各自的环境。Preview 上传命令只使用 Vercel 的部署凭据，资产令牌由 Vercel 项目单独提供。资产令牌不进入客户端、静态文件或 Function 打包内容。
- 本地匹配 pin 的 checkout 无需令牌。需要联网准备时设置 `HTTPS_PROXY` 等进程代理变量。Git 凭据只交给校验过的 HSR-Assets HTTPS 请求，临时 helper 用完清理。认证失败时核对仓库地址、PAT 有效期、仓库访问权限、对应环境配置和代理。请勿粘贴令牌或把令牌写入 `.env.example`。

## 上游候选兼容性维护

`pnpm upstreams:update` 查询两库 HEAD，使用隔离的候选目录准备首页基线和真实数据投影。优先用最新资产候选校验新数据。若有意外必需缺图，再检查当前资产 pin。回退组合通过时推进游戏数据 pin，并保留最新候选的缺图报告。两个组合均失败时保留原锁。认证、下载或文件完整性错误会直接失败。

覆盖报告位于 `data/audit/asset-coverage-candidate.json` 和需要回退时的 `data/audit/asset-coverage-locked.json`。核对类别、ID、用途、所属实体及原因，在 HSR-Assets 补件后重跑。日常构建按锁准备上游，更新 pin 由显式维护入口完成。

通过兼容性门禁后，维护 workflow 刷新专属光锥、官方名称与 alias skeleton，保留评分 Benchmark 和正式 prebuild 门禁。工作流将覆盖报告附在运行记录中。只有维护产物实际变化且门禁通过，才提交到 `automation/update-upstreams` 并创建或更新指向 `develop` 的 PR。保留人工审核与既有发布流程。

V2 审批按审核过的来源内容校验。评分或来源变化触发的失败按现行规则复核，不自动生成审批。参见 [Profile 维护](relic-score-feature/profile-maintenance.md) 和[首页版本快照](development.md#首页版本快照)。

定时任务使用默认分支上的 workflow。从迁移版 `develop` 推送到正常合并前，默认分支的旧任务可能调用已删除的旧入口。正常发布后核对首次定时运行及产物报告。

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
