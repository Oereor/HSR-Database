# 反例与发布边界

- `4013010:401301001:401301004` 天谴先锋的分摊路径把动态 `TargetCount` 带入伤害和 `MDF_DamageTakenUpRatio`。以固定四人为计算分母会使存活人数变化时的独立事实错误。 [伤害报告](../03-damage-hit-patterns-dot.md) · [Modifier 证据](../statistics/modifier-witnesses.json)
- `100205001` 的直击与全局撕裂回调是不同事件。把后续 DoT 或其他状态回调纳入本次直击会污染倍率和能量。 [回能实证](../../hit-energy-investigation/integration-assessment.md)
- `300305101` 在部分 Monster 变体有负参数覆盖。套用正值默认期限会把不同生命周期配置折成同一回合数。 [状态报告](../02-modifier-attributes-lifecycle.md)
- `100402003` 的普通屏障定义设置 `Count=1`，并带有伤害拦截标志。次数型、伤害量型和永久免疫需要各自证据。 [资源报告](../04-hp-shield-energy-toughness.md)
- `401401207/208` 的同名变量在不同条件分支有不同赋值，静态 90% 属于正常分支；遇到其他阶段或不合法哈希依赖，保留未解析状态。 [表达式报告](../01-dynamic-value-and-postfix.md)
- `403501007` 的 `DirtyCount=999` 是挂在特殊技能封锁状态下的技术配置。现有证据仅支持字段出现与运行时触点。 [行动与计数报告](../05-action-counters-special-mechanics.md)
