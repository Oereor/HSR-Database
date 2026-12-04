"""Independently check the generated audit against the pinned JSON and its own totals."""

import csv
import hashlib
import json
import os
import re
import sys
from collections import Counter, defaultdict
from decimal import Decimal
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).resolve().parent
UPSTREAM = Path(os.environ.get("HSR_DATA_ROOT", HERE.parents[3] / "TurnBasedGameData"))
OUTPUT = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE
ARTIFACTS = (
    "field-statistics.json",
    "skill-bindings.tsv",
    "binding-tasks.tsv",
    "call-paths.tsv",
    "case-index.md",
    "energy-effect-bindings.tsv",
)
csv.field_size_limit(2_000_000)


@lru_cache(maxsize=128)
def source(file):
    return json.loads((UPSTREAM / file).read_bytes(), parse_float=Decimal)


def pointer(file, path):
    node = source(file)
    if path:
        assert path.startswith("/"), (file, path)
        for part in path[1:].split("/"):
            key = part.replace("~1", "/").replace("~0", "~")
            node = node[int(key)] if isinstance(node, list) else node[key]
    return node


def location(reference):
    return pointer(*reference.split("#", 1))


def lossless_values(value, key=""):
    # The production reader materializes wrapped numbers as strings.
    if isinstance(value, dict):
        return {key: lossless_values(child, key) for key, child in value.items()}
    if isinstance(value, list):
        return [lossless_values(child) for child in value]
    if key == "Value" and not isinstance(value, bool):
        try:
            return Decimal(value)
        except (ArithmeticError, TypeError, ValueError):
            pass
    return value


def read_tsv(name):
    with (OUTPUT / name).open(encoding="utf-8", newline="") as file:
        for row in csv.DictReader(file, delimiter="\t", quoting=csv.QUOTE_NONE):
            assert None not in row and all(value is not None for value in row.values()), name
            yield row


def percent_categories(stats, emitted):
    assert stats["denominator"] == len(emitted)
    assert stats["semanticReliableNumeric"] == 0
    assert stats["noVerifiedNumericDisplay"] == stats["denominator"]
    for scenario, count in stats["anyCandidate"].items():
        granularity = Counter(
            json.loads(row[scenario])["coverage"] for row in emitted if row[scenario]
        )
        fixed = sum(granularity[k] for k in ("single", "by-target", "sequential-by-target"))
        assert sum(granularity.values()) == count
        assert fixed == stats["fixedComplete"][scenario]
        assert granularity == Counter(stats["candidateGranularity"].get(scenario, {}))


statistics = json.loads((OUTPUT / ARTIFACTS[0]).read_bytes())
coverage = statistics["coverage"]
assert statistics["phase1Baseline"] == json.loads((HERE / "phase1-coverage.json").read_bytes())
assert statistics["phase1Baseline"]["coverage"] == coverage
phase2 = statistics["phase2a"]
bindings = list(read_tsv(ARTIFACTS[1]))
by_binding = {row["binding"]: row for row in bindings}
assert len(by_binding) == len(bindings)
raw_bindings = {
    f'{monster["MonsterTemplateID"]}:{monster["MonsterID"]}:{skill_id}'
    for monster in source("ExcelOutput/MonsterConfig.json")
    for skill_id in monster.get("SkillList", [])
}
assert by_binding.keys() == raw_bindings
for binding in bindings:
    row = location(binding["skill_row"])
    assert str(row["SkillID"]) == binding["skill_id"]
    assert str(row.get("SPHitBase", {}).get("Value", "")) == binding["sp_hit_base"]
percent_categories(coverage["bindings"], bindings)
percent_categories(coverage["normalDirectory"], [b for b in bindings if b["mode"] == "monster-directory"])
percent_categories(coverage["productUnion"], [b for b in bindings if b["locales"]])
for locale, stats in coverage["locales"].items():
    percent_categories(stats, [b for b in bindings if locale in b["locales"].split(",")])
percent_categories(coverage["productBoth"], [
    b for b in bindings if set(b["locales"].split(",")) == set(coverage["locales"])
])

for table, field_stats in statistics["tableStats"].items():
    raw_rows = source(f"ExcelOutput/{table}.json")
    present = sum("SPHitBase" in row for row in raw_rows)
    assert len(raw_rows) == field_stats["denominator"] == coverage["rawRows"][table]["denominator"]
    assert present == field_stats["kind"]["present"]
    assert len(raw_rows) - present == field_stats["kind"]["missing"]
    assert Counter(str(row["SPHitBase"]["Value"]) for row in raw_rows if "SPHitBase" in row) == field_stats["distribution"]

paths = {}
for row in read_tsv(ARTIFACTS[3]):
    chain = json.loads(row["chain"])
    assert row["call_path"] not in paths and chain
    paths[row["call_path"]] = chain
    for edge in chain:
        origin, at, destination = edge.split("|")
        location(origin)
        pointer(origin.split("#", 1)[0], at)
        location(destination)

hits = defaultdict(list)
task_rows = {}
next_occurrence = Counter()
for row in read_tsv(ARTIFACTS[2]):
    binding = row["binding"]
    assert binding in by_binding and int(row["occurrence"]) == next_occurrence[binding]
    next_occurrence[binding] += 1
    assert not row["call_path"] or row["call_path"] in paths
    node = pointer(row["file"], row["pointer"])
    task_rows[(binding, row["occurrence"])] = row
    assert node.get("$type", "").split(".")[-1] == row["type"]
    if row["type"] == "DamageByAttackProperty":
        raw_ratio = node["AttackProperty"].get("SPHitRatio")
        emitted = json.loads(row["raw_ratio"], parse_float=Decimal) if row["raw_ratio"] else None
        assert lossless_values(raw_ratio) == lossless_values(emitted), row
        raw_split = node["AttackProperty"].get("HitSplitRatio")
        split = json.loads(row["raw_split"], parse_float=Decimal) if row["raw_split"] else None
        assert lossless_values(split) == lossless_values(raw_split)
        if row["fixed_execution_count"]:
            steps = row["pointer"].split("/")
            loop_index = max(i for i, part in enumerate(steps) if part == "TaskList")
            loop_node = pointer(row["file"], "/".join(steps[:loop_index]))
            assert loop_node["$type"] == "RPG.GameCore.LoopExecuteTaskList"
            assert str(loop_node["MaxLoopCount"]["FixedValue"]["Value"]) == row["fixed_execution_count"]
        hits[binding].append(row)

for binding in bindings:
    assert Counter(row["ratio_kind"] for row in hits[binding["binding"]]) == json.loads(binding["ratio_summary"])
    for scenario, options in statistics["scenarios"].items():
        if not binding[scenario]:
            continue
        candidate = json.loads(binding[scenario])
        if candidate["coverage"] in {"conditional-only", "per-impact-only"}:
            continue
        totals = defaultdict(Decimal)
        base = binding["sp_hit_base"] or options.get("missingBase")
        assert base is not None
        for hit in hits[binding["binding"]]:
            role = hit["target_role"]
            if role in {"self", "enemy-side"}:
                continue
            assert hit["context"] == "entry-path"
            assert set(hit["flags"].split(",")) <= {"", "shared-entry", "timeline"}
            assert role in {"primary", "adjacent", "all"}
            ratio = hit["ratio_value"]
            if not ratio and hit["ratio_kind"] == "missing":
                ratio = options.get("missingRatio")
            assert ratio is not None and ratio != ""
            totals[role] += Decimal(base) * Decimal(ratio)
        actual = {role: Decimal(value) for role, value in
                  (entry.rsplit("=", 1) for entry in candidate["values"])}
        assert actual == totals, (binding["binding"], actual, totals)

def parse_values(encoded):
    return {role: Decimal(value) for role, value in
            (entry.rsplit("=", 1) for entry in encoded)}


effects_by_binding = defaultdict(list)
canonical_effects = {}
for row in read_tsv(ARTIFACTS[5]):
    trace_row = task_rows[(row["binding"], row["occurrence"])]
    assert all(row[key] == trace_row[key] for key in ("file", "pointer", "call_path", "type"))
    binding = by_binding[row["binding"]]
    assert row["skill_id"] == binding["skill_id"] and row["monster_id"] == binding["monster_id"]
    node = pointer(row["file"], row["pointer"])
    raw = json.loads(row["raw_operand"], parse_float=Decimal) if row["raw_operand"] else None
    assert lossless_values(raw) == lossless_values(node.get(row["field"]))
    if row["operand_before_negation"]:
        expr = node[row["field"]]["PostfixExpr"]
        assert expr["OpCodes"] == "AQAOEQ==" and expr["FixedValues"] == []
        assert len(expr["DynamicHashes"]) == 1
        cc = source(row["character"])
        key = str(expr["DynamicHashes"][0])
        read = cc["DynamicValues"]["Floats"][key]["ReadInfo"]
        assert read["Type"] == "SkillParam"
        assert row["parameter_source"].endswith(f'({read["TriggerKey"]}:{read["Index"]})')
        if read["TriggerKey"] == binding["trigger"]:
            assert Decimal(json.loads(binding["params"])["skill"][read["Index"]]) == Decimal(row["operand_before_negation"])
        assert Decimal(row["signed_value"]) == -Decimal(row["operand_before_negation"])
    if row["operation"] in ("clear", "refill"):
        assert row["function"] == "Set"
        assert Decimal(row["signed_value"]) == (0 if row["operation"] == "clear" else 1)
    effects_by_binding[row["binding"]].append(row)
    canonical_effects[(row["binding"], row["field"])] = row

for binding in bindings:
    key = binding["binding"]
    estimates = json.loads(binding["phase2a_estimates"])
    assert len(effects_by_binding[key]) == int(binding["ordinary_energy_operations"])
    if binding["phase2a_scope"] == "complete":
        assert binding["phase2a_status"] in ("derived-complete", "maintainer-confirmed")
        assert estimates["three_factor_split1"]["values"] == json.loads(binding["phase2a_values"])
    if binding["phase2a_scope"] == "per-impact":
        assert binding["phase2a_status"] == "derived-per-impact"
        assert "complete" not in {item["scope"] for item in estimates.values()}
    if binding["phase2a_zero"]:
        assert not binding["phase2a_values"]
    for scenario, estimate in estimates.items():
        if estimate["scope"] != "complete":
            continue
        options = phase2["scenarios"][scenario]
        base = Decimal(binding["sp_hit_base"] or options["base"])
        actual = parse_values(estimate["values"])
        expected = defaultdict(Decimal)
        for row in hits[key]:
            role = row["target_role"]
            if role in {"self", "enemy-side"}:
                continue
            assert row["context"] == "entry-path" and role in {"primary", "adjacent", "all"}
            assert set(row["flags"].split(",")) <= {"", "repeat"}
            assert "repeat" not in row["flags"] or row["fixed_execution_count"]
            detail = json.loads(row["details"])
            assert not detail.get("isNotHit") and detail.get("attackType") in (None, "Normal")
            ratio = row["ratio_value"] or (options["ratio"] if row["ratio_kind"] == "missing" else "")
            split = row["split_value"] or (options["split"] if row["split_kind"] == "missing" else "")
            assert ratio and split
            expected[role] += base * Decimal(ratio) * Decimal(split) * Decimal(row["fixed_execution_count"] or "1")
        assert actual == expected, (key, scenario, actual, expected)


def check_phase2(bucket, subset):
    assert len(subset) == bucket["denominator"]
    assert Counter(row["phase2a_status"] for row in subset) == bucket["status"]
    assert Counter(row["phase2a_zero"] for row in subset if row["phase2a_zero"]) == bucket["zero"]
    assert sum(row["phase2a_scope"] == "complete" for row in subset) == bucket["numeric"]["complete"]
    assert sum(row["phase2a_scope"] == "per-impact" for row in subset) == bucket["numeric"]["perImpactOnly"]
    assert sum(bool(effects_by_binding[row["binding"]]) for row in subset) == bucket["energy"]["configured"]
    def reliable(row):
        return any(e["evidence"] in ("maintainer-confirmed", "derived") and
                   e["operation"] not in ("zero-delta", "unknown") for e in effects_by_binding[row["binding"]])
    assert sum(reliable(row) for row in subset) == bucket["energy"]["resolvedPlayer"]
    assert sum(bool(row["phase2a_scope"]) and reliable(row) for row in subset) == bucket["energy"]["resolvedAndHit"]
    for scenario, stats in bucket["revised"].items():
        estimates = [value for row in subset if (value := json.loads(row["phase2a_estimates"]).get(scenario))]
        assert len(estimates) == stats["any"]
        assert sum(v["scope"] == "complete" for v in estimates) == stats["complete"]


check_phase2(phase2["bindings"], bindings)
check_phase2(phase2["productUnion"], [b for b in bindings if b["locales"]])
check_phase2(phase2["normalDirectory"], [b for b in bindings if b["mode"] == "monster-directory"])
for locale, bucket in phase2["locales"].items():
    check_phase2(bucket, [b for b in bindings if locale in b["locales"].split(",")])
by_skill = defaultdict(list)
for binding in bindings:
    by_skill[binding["skill_id"]].append(binding)
for table, bucket in phase2["rawRows"].items():
    raw_rows = source(f"ExcelOutput/{table}.json")
    groups = [by_skill[str(row["SkillID"])] if table == "MonsterSkillConfig" else [] for row in raw_rows]
    assert len(groups) == bucket["denominator"]
    for scenario, tally in bucket["revised"].items():
        estimates = [[json.loads(b["phase2a_estimates"]).get(scenario) for b in group] for group in groups]
        assert sum(any(group) for group in estimates) == tally["any"]
        assert sum(any(i and i["scope"] == "complete" for i in group) for group in estimates) == tally["complete"]

kafka = by_binding["2004010:2004010:200401006"]
assert kafka["phase2a_status"] == "maintainer-confirmed"
assert parse_values(json.loads(kafka["phase2a_values"])) == {"primary": 10}
[kafka_model] = json.loads(kafka["phase2a_models"])
assert (kafka_model["tasks"], kafka_model["product"], kafka_model["unweighted"]) == (6, "10", "60")
grizzly = by_binding["1013010:1013010:101301009"]
assert grizzly["phase2a_status"] == "maintainer-confirmed" and json.loads(grizzly["phase2a_values"]) == ["primary=10"]
assert any(row["fixed_execution_count"] == "5" for row in hits[grizzly["binding"]])
fire = by_binding["1023011:1023011:102301106"]
assert fire["phase2a_status"] == "partial" and not fire["phase2a_scope"]
assert json.loads(fire["phase2a_estimates"])["three_factor_split1"] == {"scope": "partial", "values": ["all=10"]}
assert by_binding["2034010:2034010:203401003"]["phase2a_zero"] == "maintainer-confirmed"
for skill in ("401401207", "401401208"):
    bounce = by_binding["4014012:4014012:" + skill]
    assert bounce["phase2a_scope"] == "per-impact"
    assert json.loads(bounce["phase2a_values"]) == ["impact=5"]
    assert any("conditional" in row["flags"] for row in hits[bounce["binding"]])
ape = by_binding["2023021:202302101:202302104"]
assert not ape["phase2a_scope"]
[ape_model] = json.loads(ape["phase2a_models"])
assert (ape_model["product"], ape_model["embedded"], ape_model["normalized"]) == ("4.4", "10", "4.4")
for binding, field, evidence, operation, unit, value in (
    ("3002010:3002010:300201001", "AddMaxSPRatio", "maintainer-confirmed", "restore", "max-ratio", "0.5"),
    ("3002010:3002010:300201002", "FixedAddMaxSPRatio", "derived", "drain", "max-ratio", "-0.2"),
    ("3002012:3002012:300201202", "FixedAddValue", "derived", "drain", "points", "-5"),
):
    row = canonical_effects[(binding, field)]
    assert tuple(row[k] for k in ("evidence", "operation", "unit", "signed_value")) == (evidence, operation, unit, value)
print(f"Verified Phase 2A arithmetic and {sum(map(len, effects_by_binding.values()))} ordinary energy operand rows")

source_group = statistics["source"]["groups"]["Config/ConfigAbility/Monster"]
raw_damage = Counter()
raw_energy = Counter()


def walk(value):
    if isinstance(value, dict):
        task = value.get("$type", "").split(".")[-1]
        if task in ("ModifySP", "ModifySPNew"):
            fields = ",".join(sorted(set(value) - {"$type", "TargetType"}))
            raw_energy[f"{task}:{fields}"] += 1
        if task == "DamageByAttackProperty":
            prop = value["AttackProperty"]
            raw_damage["total"] += 1
            raw_damage["missing"] += "SPHitRatio" not in prop
            raw_damage["zero"] += prop.get("SPHitRatio", {}).get("FixedValue", {}).get("Value") == 0
        for child in value.values():
            walk(child)
    elif isinstance(value, list):
        for child in value:
            walk(child)


for file in (UPSTREAM / "Config/ConfigAbility/Monster").rglob("*.json"):
    if not file.name.endswith(".layout.json"):
        walk(source(file.relative_to(UPSTREAM).as_posix()))
assert raw_energy == source_group["ordinaryEnergyFieldSets"]
assert raw_damage["total"] == source_group["damageTasks"]
assert raw_damage["missing"] == source_group["damageRatioKind"].get("missing", 0)
assert raw_damage["zero"] == source_group["damageRatioKind"].get("zero", 0)

for case in statistics["cases"].values():
    assert case is None or case in by_binding
case_text = (OUTPUT / ARTIFACTS[4]).read_text(encoding="utf-8")
for name in ("representative-cases.md", "independent-energy-effects.md"):
    authored_cases = HERE / name
    if authored_cases.exists():
        case_text += "\n" + authored_cases.read_text(encoding="utf-8")
case_refs = set(re.findall(r'((?:Config|ExcelOutput)/[^\s|`"]+\.json#/[^\s|`"]+)', case_text))
for ref in case_refs:
    location(ref)
assert case_refs
print(f"Verified {len(bindings)} binding keys, {sum(next_occurrence.values())} task rows, "
      f"{len(paths)} call paths, and {len(case_refs)} case pointers")
if len(sys.argv) > 2:
    baseline = Path(sys.argv[2])
    for file in ARTIFACTS:
        digest = hashlib.sha256((OUTPUT / file).read_bytes()).hexdigest()
        assert digest == hashlib.sha256((baseline / file).read_bytes()).hexdigest(), file
        print(digest, file)
