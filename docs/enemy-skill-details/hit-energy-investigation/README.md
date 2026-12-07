# 敌方受击回能调查

[Phase 2B 接入评估](integration-assessment.md)记录现行规则、生产覆盖率和省略边界。[Phase 2A 语义报告](phase2a-semantics-resolution.md)保留当时的模型比较。[维护者实机证据](maintainer-evidence.md)按实测精度记录六组观察。[独立能量修改](independent-energy-effects.md)覆盖恢复、扣除和设置任务。

Phase 1 审计已提交于 `2bb6ea305f474044d4d4aa51beff39ffd6903308`。两个阶段均使用锁定的 TurnBasedGameData `957e082a26122ad5a9f41d7b7746a363c7fcef25`（`OSPRODWin4.7.0_D17377843_A17211182_L17175930`）。生成统计记录当前调查脚本运行时的项目 Git revision。Phase 1 报告保留历史观点及证据等级，其原覆盖率另存为冻结基线。 [Phase 1 报告](report.md) · [历史实机计划](manual-verification.md) · [冻结覆盖率](phase1-coverage.json)

## 复现

在 HSR-Database 根目录运行。使用已安装的 Node.js、仓库自带 `tsx`、`rg` 和 Python 3 标准库。上游默认取隔壁的 `TurnBasedGameData`，可用 `HSR_DATA_ROOT` 指定同一锁定版本的干净检出。

```sh
node --import tsx docs/enemy-skill-details/hit-energy-investigation/audit.ts
node --import tsx docs/enemy-skill-details/hit-energy-investigation/audit.ts --output .repeat
python3 docs/enemy-skill-details/hit-energy-investigation/verify.py \
  docs/enemy-skill-details/hit-energy-investigation/.repeat \
  docs/enemy-skill-details/hit-energy-investigation
```

第二次生成只用于逐字节核验，可删除本目录下的 `.repeat/`。不带参数运行校验器会检查本目录。所有源路径以 TurnBasedGameData 根为基准，井号后是零基 JSON Pointer。

## 产物

| 文件 | 用途 |
| --- | --- |
| [字段统计](field-statistics.json) | 配置频数、版本、Phase 1 口径、Phase 2A 缺省规则对照、独立效果和覆盖率 |
| [技能绑定](skill-bindings.tsv) | 每个模板、MonsterID、技能一行，保留两因子历史候选、三因子证据等级及对照模型 |
| [关联任务](binding-tasks.tsv) · [调用链](call-paths.tsv) | 各次配置引用的实际任务、字段状态、动态来源和固定循环次数；任务的 `call_path` 可追溯调用边 |
| [能量修改绑定](energy-effect-bindings.tsv) | 独立普通能量操作的字段、实验用参数、值、单位、目标与未解析原因 |
| [代表案例](representative-cases.md) · [生成案例索引](case-index.md) | 历史反例与当前案例定位 |
| [生成器](audit.ts) · [语义](semantics.ts) · [覆盖率计算](phase2-coverage.ts) | 生成可重复的绑定、模型对照与统计 |
| [源索引](source.ts) · [绑定遍历](traversal.ts) · [校验器](verify.py) | 原始配置发现、保留调用路径与独立校验 |

`stage_types` 只连接 StageConfig 的直接名单，同一实例可在多种玩法复用。调用路径出现同一节点时保留各自分支和调用上下文。缺省或未解析在专门字段标记。受击回能与独立能量操作保持独立。对于复杂路径，表中以候选、部分或未解析标记，供后续筛选。
