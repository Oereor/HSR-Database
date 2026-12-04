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
next_occurrence = Counter()
for row in read_tsv(ARTIFACTS[2]):
    binding = row["binding"]
    assert binding in by_binding and int(row["occurrence"]) == next_occurrence[binding]
    next_occurrence[binding] += 1
    assert not row["call_path"] or row["call_path"] in paths
    node = pointer(row["file"], row["pointer"])
    assert node.get("$type", "").split(".")[-1] == row["type"]
    if row["type"] == "DamageByAttackProperty":
        raw_ratio = node["AttackProperty"].get("SPHitRatio")
        emitted = json.loads(row["raw_ratio"], parse_float=Decimal) if row["raw_ratio"] else None
        assert lossless_values(raw_ratio) == lossless_values(emitted), row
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

source_group = statistics["source"]["groups"]["Config/ConfigAbility/Monster"]
raw_damage = Counter()


def walk(value):
    if isinstance(value, dict):
        if value.get("$type") == "RPG.GameCore.DamageByAttackProperty":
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
assert raw_damage["total"] == source_group["damageTasks"]
assert raw_damage["missing"] == source_group["damageRatioKind"].get("missing", 0)
assert raw_damage["zero"] == source_group["damageRatioKind"].get("zero", 0)

for case in statistics["cases"].values():
    assert case is None or case in by_binding
case_text = (OUTPUT / ARTIFACTS[4]).read_text(encoding="utf-8")
authored_cases = HERE / "representative-cases.md"
if authored_cases.exists():
    case_text += "\n" + authored_cases.read_text(encoding="utf-8")
case_refs = set(re.findall(r"((?:Config|ExcelOutput)/[^\s|`]+\.json#/[^\s|`]+)", case_text))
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
