"""Summarize damage and resource operands from the shared effective-task scan."""

import csv
import json
import sys
from collections import defaultdict
from pathlib import Path


RESOURCE_FIELDS = {
    "HealHP": ("HealPercentage", "ModifyValue"),
    "LoseHPByRatio": ("Ratio", "Floor"),
    "LoseHP": ("DamageValue",),
    "SetHP": ("ModifyValue", "ModifyRatio"),
    "LockHP": ("Threshold",),
    "InitShield": ("ShieldValue", "ShieldPercentage"),
    "ModifyShield": ("FormulaValue",),
    "ModifyShieldMax": ("FormulaValue",),
    "ModifySP": ("ModifyValue",),
    "ModifySPNew": (
        "AddValue",
        "FixedAddValue",
        "AddMaxSPRatio",
        "FixedAddMaxSPRatio",
        "SetValue",
        "SetMaxSPRatio",
    ),
    "DamageStance": ("StanceValue",),
    "ReduceStanceRatio": ("ReduceValue",),
    "ResetStance": (),
    "LockStance": ("StanceValueRatio",),
    "SetStanceCount": (),
    "DefineHPSharedGroup": (),
    "ClearHPSharedGroup": (),
}
HEAL_TYPES = {"HealByTargetMaxHP", "HealByHealerMaxHP"}
KNOWN_HEAL_TARGETS = {
    "Caster",
    "CasterSummonedMinions",
    "AllTeamMember",
    "AllTeammate",
    "AbilityTargetEntity",
    "AllEnemy",
}


def cases(entry, fields, operands, flags, published):
    task = entry["task"]
    if task == "DamageByAttackProperty":
        attack = fields.get("AttackProperty") or {}
        form = attack.get("FormulaType", "implicit")
        kind = attack.get("AttackType", "implicit")
        yield f"attack/formula/{form}", ("AttackProperty/DamagePercentage",)
        yield f"attack/type/{kind}", ("AttackProperty/DamagePercentage",)
        for name in ("DamageValue", "ExtraDamagePercentage", "BreakDamagePercentage", "HitSplitRatio"):
            if name in attack:
                yield f"attack/field/{name}", (f"AttackProperty/{name}",)
        if "HitSplitRatio" in attack and kind != "DOT" and not flags:
            yield "attack/hit-split-without-flags", ("AttackProperty/HitSplitRatio",)
        if "HitSplitRatio" in attack and "direct-damage" in published:
            yield "attack/split-evidence-and-published-damage", ("AttackProperty/HitSplitRatio",)
        if (
            form not in {"implicit", "ByBreakDamage"}
            and not flags
            and operands.get("/AttackProperty/DamagePercentage", {}).get("value") is not None
            and "direct-damage" in published
        ):
            yield "attack/non-attack-formula-and-published-damage", ("AttackProperty/DamagePercentage",)
        if "OverrideAttacker" in fields:
            yield "attack/other-attacker", ("AttackProperty/DamagePercentage",)
    elif task in {"HitDamageSplit", "TriggerModifierCustomEvent", "FireWaveProjectile"}:
        yield f"damage-mechanism/{task}", ()
    elif task in RESOURCE_FIELDS:
        names = tuple(name for name in RESOURCE_FIELDS[task] if name in fields)
        yield f"resource/{task}", names
        if task in {"HealHP", "InitShield", "LoseHPByRatio"}:
            sub = fields.get("FormulaType", fields.get("RatioType", "implicit"))
            yield f"resource/{task}/{sub}", names
        if task in {"ModifySPNew", "ModifySP"}:
            for name in names:
                yield f"resource/{task}/{name}", (name,)
            if task == "ModifySPNew" and ({"SetValue", "SetMaxSPRatio"} & set(names)):
                yield "resource/ModifySPNew/settings", names
        if (
            task == "HealHP"
            and fields.get("FormulaType") in HEAL_TYPES
            and names == ("HealPercentage",)
            and entry["target"] in KNOWN_HEAL_TARGETS
            and "HealerTargetType" not in fields
            and not fields.get("IsHealRallyHP")
            and fields.get("AliveOnly", True)
            and not flags
            and operands.get("/HealPercentage", {}).get("value") is not None
        ):
            yield "direct-heal-screen", names


def summarize(source):
    totals = defaultdict(lambda: defaultdict(set))
    with source.with_name("binding-index.tsv").open(encoding="utf-8", newline="") as bindings:
        published = {
            row["binding"]: set(row["published"].split(","))
            for row in csv.DictReader(bindings, delimiter="\t", quoting=csv.QUOTE_NONE)
        }
    with source.open(encoding="utf-8", newline="") as stream:
        # JSON strings in the TSV are raw cells, not CSV-quoted cells.
        for entry in csv.DictReader(stream, delimiter="\t", quoting=csv.QUOTE_NONE):
            fields = json.loads(entry["fields"])
            operands = json.loads(entry["operands"])
            flags = json.loads(entry["flags"])
            binding = entry["binding"]
            site = (entry["file"], entry["pointer"])
            for label, names in cases(entry, fields, operands, flags, published[binding]):
                tally = totals[label]
                tally["definedSites"].add(site)
                tally["bindings"].add(binding)
                if entry["visibility"] == "page":
                    tally["pageSites"].add((*site, binding))
                    tally["pageBindings"].add(binding)
                    if names and all(
                        operands.get("/" + name, {}).get("value") is not None for name in names
                    ):
                        tally["staticPageBindings"].add(binding)
    columns = ("definedSites", "bindings", "pageSites", "pageBindings", "staticPageBindings")
    return {
        "units": {
            "definedSites": "file + JSON pointer in shared bound task graph",
            "pageSites": "page binding + file + JSON pointer",
            "staticPageBindings": "at least one visit with all listed input values; semantic review still applies",
        },
        "facets": {
            label: {column: len(tally.get(column, ())) for column in columns}
            for label, tally in sorted(totals.items())
        },
    }


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Usage: damage-resource-facets.py effective-tasks.tsv output.json")
    result = summarize(Path(sys.argv[1]))
    with Path(sys.argv[2]).open("w", encoding="utf-8", newline="\n") as output:
        json.dump(result, output, ensure_ascii=False, indent=2)
        output.write("\n")
