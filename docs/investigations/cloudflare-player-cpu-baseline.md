# Player API 在 workerd 的性能基线

基线提交为 `449e88ed9e1cb8616ac34b467f0dd3c691e58b51`。测量环境为 Windows、Core i9-14900HX、Node 24.21.0、pnpm 11.9.0 与 Wrangler 4.177.0。上游锁定 TurnBasedGameData `1d1c113d09a6`、HSR-Assets `32d3e9b082a0`。用户提供的历史远端 CPU 样本为未命中 12、9、18 ms，命中 0–1 ms。

## 复现

在基线源码上用锁定输入运行 `pnpm prebuild`，随后生成并保存 Worker 产物。采集脚本可对任意由同一 Wrangler 配置生成、包含 source map 的 Player Worker Bundle 运行。

```powershell
$env:WRANGLER_SEND_METRICS = 'false'
$env:CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = 'false'
pnpm exec tsx scripts/deployment/cloudflare-player-data.ts
pnpm exec wrangler deploy --config wrangler.player.jsonc --env acceptance --dry-run --outdir .wrangler/player-perf/baseline --outfile .wrangler/player-perf/baseline.bundle
pnpm exec wrangler check startup --config wrangler.player.jsonc --env acceptance --worker .wrangler/player-perf/baseline.bundle --outfile .wrangler/player-perf/baseline-startup.cpuprofile
pnpm exec tsx scripts/deployment/cloudflare-player-profile.ts .wrangler/player-perf/baseline/player.js .wrangler/player-perf/baseline profile
pnpm exec tsx scripts/deployment/cloudflare-player-profile.ts .wrangler/player-perf/baseline/player.js .wrangler/player-perf/baseline process
```

脚本通过 Wrangler 所带的 Miniflare 启动 workerd，在 Worker 外模拟 Enka HTTP 响应。启用版本缓存键，逐次使用不同测试 UID 并断言恰好一次回源。每个样本采集 10 次独立实例的首次请求，另在同一实例预热 20 次后采集 50 次。关闭 Inspector 的进程 CPU 复核独立运行三轮热实例，每轮 50 次，并另记录 10 次首次请求。Windows 短窗口的进程 CPU 以 15.625 ms 量化，适合比较批次均值。该指标同时包含本地代理、Cache API 及 workerd 的其他进程开销。

V8 用 source map 将采样的调用栈归入阶段，`(idle)` 和无 JS 栈的 `(program)` 单列，GC 及其他无法归因的活跃样本仍计入活跃时间。原始 profile、样本统计与资源数据保存在忽略的 `.wrangler/player-perf/`。本地结果用于 A/B，Free 门禁使用远端 Workers Logs 的 CPU Time。

## 测量

| 脱敏 Enka 样本 | 完整评分 | 首次 V8 中位 / p95 / 最大（ms） | 热 V8 中位 / p95 / 最大（ms） | 热进程 CPU 每次中位（ms） |
| --- | ---: | ---: | ---: | ---: |
| phase1-player | 6/6 | 18.11 / 29.50 / 29.50 | 2.99 / 4.97 / 5.33 | 5.94 |
| compatibility-control-a | 6/6 | 15.89 / 20.16 / 20.16 | 3.11 / 4.07 / 5.28 | 6.56 |
| compatibility-control-b | 8/8 | 16.42 / 20.33 / 20.33 | 3.57 / 4.47 / 6.74 | 8.13 |

Wrangler 启动采样活跃 29.8 ms（19 个样本）。采样最高已用 JS 堆为 6.12 MiB，backing storage 为 2.85 MiB。进程峰值工作集首次请求约 74.5 MiB，连续热样本最高约 125.1 MiB，包含 Miniflare 模拟的缓存。上传 Bundle 为 2,058.74 KiB，gzip 为 992.39 KiB。基线主模块的 SHA-256 为 `085314e4fa64efdc5e6f051479cf6758ff697a86ade3bb776163b7b5e8e407f0`。

| 阶段 | 首次平均（ms） | 热实例平均（ms） |
| --- | ---: | ---: |
| 遗器评分 | 1.32 | 0.85 |
| 遗器标准化 | 0.51 | 0.47 |
| 属性合成 | 0.84 | 0.36 |
| Enka 客户端及上游 JSON 解析 | 3.98 | 0.29 |
| Worker 入口及 Cache API | 6.20 | 0.20 |
| Enka 解码 | 2.96 | 0.20 |
| 玩家展示 | 0.44 | 0.20 |
| 响应 JSON | 0.22 | 0.18 |
| 评分展示 | 0.13 | 0.15 |
| Enka 适配 | 0.18 | 0.05 |
| GC 及其他未归因活跃样本 | 0.35 | 0.12 |
| 无 JS 栈的 program 样本 | 3.01 | 0.36 |

热实例优先测量同一遗器的词条查表与数值重复计算，以及单件评分的校验、效用和有效次数遍历。首次请求开销主要落在入口与 Enka 客户端，采样只能定位到包含响应解析、异步调用及首次执行开销的调用栈。优先独立对比 Worker 请求编排，保留输入解码与错误语义。单项行迹及分位数视图开销未从基线采样独立分离。
