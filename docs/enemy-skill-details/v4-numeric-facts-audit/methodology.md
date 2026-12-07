# 调查方法与版本

| 输入 | 起始状态 |
| --- | --- |
| HSR-Database | `develop`，与 `origin/develop` 对齐，工作树干净，`7d637b69c1b7b99147eef4a9b598c2f85e80d93e` |
| TurnBasedGameData | `main`，工作树干净，`957e082a26122ad5a9f41d7b7746a363c7fcef25`，与项目锁一致 |
| StarRailRes | `master`，工作树干净，`03907e798b46f9eb109a1f882055cdf49ce3d374` |
| HSR-Battle-Engine-Audit | 读本地版本 `f94da7e` 的配置重建与证据边界 |
| 游戏与生成数据 | 4.7.0，`OSPRODWin4.7.0_D17377843_A17211182_L17175930`，Manifest schema 80 |
| 工具链 | Node.js 24.21.0，pnpm 11.9.0，仓库既有依赖 |

## 原始清单与绑定

源清单扫描完整的 ConfigAbility、ConfigCharacter、ConfigGlobalModifier、ConfigGlobalTaskListTemplate、ConfigSummonUnit、ConfigEntity、ConfigCommonSkillPool，以及生成脚本指定的 Excel 表。扫描包含角色、光锥、遗器和玩法定义作对照。布局副本剔除。频数按 JSON Pointer 计数，保留源目录和路径识别的玩法标签。标为 `test-named` 或 `unvisited` 的定义分别表示名称符合测试模式或扫描图未遍历到，实际废弃状态仍需独立证明。

具体绑定以 `(MonsterTemplateID, MonsterID, SkillID)` 去重。以 MonsterConfig 的 SkillList 为分母，包括无页面、缺关联和只匹配 Unique 表的记录。以生成视图中 `skillPhases[].skillIds` 与该 Monster 的 `skills` 交集判定页面可达。双语独立提取。StageConfig 的直接名单提供补充标签，同一 Monster 可能出现在多个玩法。召唤物和 BattleEvent 的声明归属保留，转成独立施法者后，其下游效果需要单独的执行归属证明。

生产覆盖直接调用当前 `buildEnemySkillDetails`，把结果和生成视图逐绑定核对，比较时只去掉 application 的本地化名称。V3 事实及展示组由实际的 `buildEnemySkillFacts` 和 `groupEnemySkillFacts` 统计。一组可含多个目标倍率，一个事实可含同目标多个倍率候选。

调查遍历从 Character 的入口及具名 companion 起步，复用受击回能调查的具名引用与路径标记。扩图保留本地、同文件、公共及全局唯一候选的差别。声明关联、未知监听者、跨施法者、时间轴和 Modifier 回调均保留标记。引用环、歧义、缺文件和单绑定 16,000 节点上限单独计数。覆盖率里的「有证据」包含候选引用。它仍需要经过各专项的路径、操作、目标与单位核验。

## 证据语义

| 等级 | 使用规则 |
| --- | --- |
| Observed | 原始结构、字段、参数或任务位置可定位 |
| Verified | 由直接配置、语义对照或维护者证据验证所述含义。批准的通用规则可应用于相符实例 |
| Inferred | 解释有足够配置依据供后续验证，仍有结算或归属分歧 |
| Unknown | 缺少能确定该结论的依据 |

发布可行性单独记录为 `supported`、`ready`、`infrastructure-required`、`partial`、`runtime-dependent`、`ambiguous` 或 `not-worth-publishing`。共享表的候选状态是按字段和路径自动分流的筛选口径。单绑定可以拥有不同状态的任务，也可以已有生产事实并同时存在未发布的候选。专项报告进一步按核实后的语义、目标和执行粒度评估。

证据表使用相对上游根路径和 RFC 6901 JSON Pointer。参数取具体 Monster 的覆盖，索引列是从 0 开始的发生变化的参数位置。重复 trigger 参数冲突时沿用生产空值规则。原始字典读取用项目无损 JSON 工具。已知零、缺失与未知分别保留。静态表达式的结果只证明操作数可求，数值事实还需要确定归属和单位。

## 复现与分母

在 HSR-Database 根目录运行。以项目 Manifest 对应的生成视图和同一锁定的上游检出为输入，可用 `HSR_DATA_ROOT` 指定同 revision 检出。生成视图缺失时，通过仓库已有 `pnpm data:ensure` 准备输入。

```sh
node --import tsx docs/enemy-skill-details/v4-numeric-facts-audit/scripts/audit.ts
python docs/enemy-skill-details/v4-numeric-facts-audit/scripts/verify.py
```

共享扫描更新 `statistics/` 的汇总和 `evidence/evidence-index.tsv`。可重建的完整绑定和任务索引位于被忽略的 `data/audit/enemy-v4/`，包括 `binding-index.tsv` 和 `effective-tasks.tsv`。专项统计命令见各报告。适用分母、候选状态重叠和召唤/回调限制见 [架构与覆盖率](06-architecture-gates-coverage.md)。

## 复核结果与限制

两次完整扫描均读取 8,430 个原始配置且无解析错误。六项共享 JSON 统计的规范化哈希、证据 TSV 与完整中间 TSV 的原始哈希相同。独立 Python 检查从原始 MonsterConfig 和双语页面复算分母、各类别并交集，逐项定位 631 个共享样本指针。表达式真实样本与合成反例、传播统计、Modifier 的 56 条精确证据以及伤害和资源细分脚本均已运行。输出的候选状态对缺少读值来源的哈希保留歧义。73 个绑定触及图遍历上限，其图统计是已访问部分。引擎运行时语义的缺口及需补的实机证据见 [实机验证](manual-verification.md)。

倍率改动通过定向 Prettier、ESLint 和 `pnpm check`，两份 Vitest 文件的 14 项测试通过，包括双语 SSR。离线 Chromium 使用真实卡芙卡主邻倍率和组件样式检查两种语言各 1440、900、390、320px，未出现横向溢出，倍率单位与对应数值同样式，目标限定为次级字号。全页 Playwright 的 Vite 本地服务启动超时，全页交互及设备项目未完成。生成数据仍与同一锁定输入逐绑定一致。
