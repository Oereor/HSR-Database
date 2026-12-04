# 敌方受击回能调查 · Phase 1

本目录记录锁定版本下的配置证据、实际技能绑定和实机验证方案。候选值以展示可行为目的计算，运行时公式、缺省行为与结算时机仍待验证。

- HSR-Database 基线为 `develop` 的 `695f164c9a9655a07b73276715dd61be09aba799`。
- TurnBasedGameData 为 `957e082a26122ad5a9f41d7b7746a363c7fcef25`，版本 `OSPRODWin4.7.0_D17377843_A17211182_L17175930`。
- 本地 HSR-Battle-Engine-Audit `f94da7eecc63deff048f51f92fe8029df119812d` 提供查找线索。它使用的是较早的游戏数据，报告采用当前锁定版本重新定位的配置。

## 复现

在 HSR-Database 根目录运行。使用已安装的 Node.js、仓库自带 `tsx`、`rg` 和 Python 3 标准库。上游默认取隔壁的 `TurnBasedGameData`，可用 `HSR_DATA_ROOT` 指定同一锁定版本的干净检出。

```sh
node --import tsx docs/enemy-skill-details/hit-energy-investigation/audit.ts
node --import tsx docs/enemy-skill-details/hit-energy-investigation/audit.ts --output .repeat
python3 docs/enemy-skill-details/hit-energy-investigation/verify.py \
  docs/enemy-skill-details/hit-energy-investigation/.repeat \
  docs/enemy-skill-details/hit-energy-investigation
```

第一条刷新本目录的生成文件。第二条生成到本目录下的 `.repeat/`，只用于逐字节核验，核验后可删除。校验器也可省略参数，直接检查本目录。所有源路径以 TurnBasedGameData 根为基准，井号后是零基 JSON Pointer。

## 文件

| 文件 | 用途 |
| --- | --- |
| [调查报告](report.md) | 字段语义、统计、覆盖率和实施判断 |
| [字段统计](field-statistics.json) | 完整频数、数据版本、分母、事件与资源类型、代表定位 |
| [技能绑定](skill-bindings.tsv) | 每个模板、实例、技能一行，保留原始基础值、解析状态、六档候选和诊断 |
| [任务证据](binding-tasks.tsv) | 每次配置引用的相关任务、来源、执行上下文、表达式与目标 |
| [调用链](call-paths.tsv) | 通过 `call_path` 连接任务，记录从来源定义经调用节点到目标定义的有序边 |
| [代表案例](representative-cases.md) · [生成索引](case-index.md) | 精选反例与可筛选案例定位 |
| [实机验证](manual-verification.md) · [集成评估](integration-assessment.md) | 验证优先级、建议实施范围和数据层边界 |
| [生成脚本](audit.ts) · [源索引](source.ts) · [绑定遍历](traversal.ts) · [校验器](verify.py) | 环境复现与独立输出核验 |

`stage_types` 只连接 StageConfig 的直接名单，玩法可以复用同一个实例。读取 Activity、BattleEvent、全局 Modifier 和模板提供目录级证据，运行时加载条件、回调注册、召唤实体接力、随机目标和循环次数仍可能超出静态追踪。TSV 中空值保留缺失信息，复杂列使用 JSON。调用路径出现重复节点时保留分支或引用上下文，统计时按所用分母去重。
