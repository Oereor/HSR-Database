# 游戏数据和资产更新

`upstream.lock.json` 将 TurnBasedGameData 和 HSR-Assets 固定到完整 SHA。正式 CI、Preview 和 Production 从这些 pin 构建。定时或手动的 `Update upstreams` 将验证后的变更提到 `develop`，由维护者审核。

## 候选检查和审核

1. 核对游戏发行证据、正式数据 SHA 和敌方索引。可先运行 `pnpm assets:requirements --data-pin <发行数据 SHA> --out data/audit/asset-requirements.json`，供 HSR-Assets 检查需求。资产补件、审核和正式导入在 HSR-Assets 自己的仓库内完成。
2. `Update upstreams` 在干净的 `develop` 提交上准备候选，先验证最新资产。缺少必需资产时，用同一候选游戏数据检查当前锁定资产，只有覆盖完整时才保留现有资产 pin。两组均缺必需资产或出现认证、读取、摘要异常时，查看 Actions artifact 中的覆盖和缺失诊断。
3. 审核 `automation/update-upstreams-v2` → `develop` PR 中的所选 pin、覆盖报告、首页快照、官方名称、玩家别名、专属光锥和评分来源。现有别名保留，新条目采用空别名骨架。没有受管文件变化时流程结束。各语言衍生数据由现行准备步骤生成，遗器概率分布按现有运行时方法计算。[评分来源维护](relic-score-feature/profile-maintenance.md)
4. PR 的 `Development` 通过后由维护者合并，`develop` push 自动发布 Preview。验收后以 PR 进入 `main`，通过 `Correctness` 和 E2E，再由维护者合并触发 Production。[CI/CD 触发矩阵](cloudflare-deployment.md#cicd-触发矩阵)

## 恢复 Actions

1. 待新 workflow 正常合入 `main` 并同步至 `develop` 后，维护者在 Actions 重新启用 `Update upstreams`。定时运行从默认分支加载 workflow，再按 `develop` 的精确提交检出。两个 workflow 文件内容不同时该次运行会明确跳过。定时计划为每天 03:17 UTC。
2. 核对 Actions 设置允许 `GITHUB_TOKEN` 创建 PR，现有 `HSR_ASSETS_TOKEN` 可读资产仓库。先手动勾选 `locked_only`，检查两个现有 pin 并保留诊断。该次运行复用 `pnpm upstreams:update --locked --force`，检查受管文件差异，并跳过推送和 PR 操作。
3. 检查下一次候选运行。有更新时确认 PR 的 head 指向本次机器人提交。GitHub 对 `GITHUB_TOKEN` 创建或更新 PR 引发的 `opened`、`synchronize`、`reopened` 校验可能显示 `Approve workflows to run`，由有写权限的维护者审批当前运行。当前提交没有运行时，先核对工作流和 Actions 设置，再由维护者关闭并重新打开 PR，确认 `Development` 对应当前提交。无更新时记录无变更结果，待下一次实际候选更新核对 PR 环节。[GitHub Actions 触发规则](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow#triggering-a-workflow-from-a-workflow)

## 本地和定时重验

定时运行只在候选 HEAD、当前锁、干净的网站树、工具链和最近七天内成功收据匹配时复用上次结果。收据不可用时执行完整验证。`force` 手动选项或 `pnpm upstreams:update --force` 强制走候选验证。需要只核对当前锁时，运行 `pnpm upstreams:update --locked --force`，可将匹配 pin 的本地检出作为 `HSR_DATA_ROOT` 和 `HSR_ASSET_ROOT`。查看 `data/audit/asset-coverage-*.json`、签名更新诊断和正式准备结果。
