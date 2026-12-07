"""Recount binding denominators/intersections and resolve the committed evidence pointers."""

from collections import Counter
import csv
import hashlib
import json
import os
from pathlib import Path


AUDIT = Path(__file__).resolve().parents[1]
REPO = AUDIT.parents[2]
UPSTREAM = Path(os.environ.get("HSR_DATA_ROOT", REPO.parent / "TurnBasedGameData"))
SCRATCH = REPO / "data/audit/enemy-v4"


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def read_tsv(path):
    with path.open(encoding="utf-8", newline="") as source:
        yield from csv.DictReader(source, delimiter="\t", quoting=csv.QUOTE_NONE)


def inspect_bindings():
    baseline = load(AUDIT / "statistics/baseline.json")
    coverage = load(AUDIT / "statistics/coverage-matrix.json")
    rows = list(read_tsv(SCRATCH / "binding-index.tsv"))
    concrete = {row["binding"]: row for row in rows}
    assert len(rows) == len(concrete)
    assert len(concrete) == baseline["concrete"]["bindings"]
    raw = {
        ":".join(map(str, (monster["MonsterTemplateID"], monster["MonsterID"], skill)))
        for monster in load(UPSTREAM / "ExcelOutput/MonsterConfig.json")
        for skill in monster.get("SkillList", [])
    }
    assert raw == concrete.keys()
    eligible = {key for key, row in concrete.items() if row["page"] == "page"}
    for locale in ("zh-CN", "en"):
        visible = set()
        for view in (REPO / f"src/lib/generated/views/{locale}/details/enemies").glob("*.json"):
            entity = load(view)
            template = entity["template"]["monsterTemplateId"]
            for monster in entity["monsters"]:
                phases = {
                    skill for phase in monster["skillPhases"] for skill in phase["skillIds"]
                }
                for skill in monster["skills"]:
                    if skill["id"] in phases:
                        visible.add(f"{template}:{monster['monsterId']}:{skill['id']}")
        assert visible == eligible

    observed = {name: set() for name in coverage["matrix"]}
    published = {name: set() for name in coverage["matrix"]}
    concrete_supported, page_supported = Counter(), Counter()
    concrete_detail, page_detail = 0, 0
    for key, row in concrete.items():
        types = list(filter(None, row["published"].split(",")))
        concrete_supported.update(types)
        concrete_detail += bool(types)
        if key not in eligible:
            continue
        page_detail += bool(types)
        page_supported.update(types)
        for name in types:
            published[name].add(key)
        for name in filter(None, row["observed"].split(",")):
            observed[name].add(key)
    assert concrete_supported == baseline["concrete"]["categories"]
    assert page_supported == baseline["page"]["categories"]
    assert concrete_detail == baseline["concrete"]["withDetail"]
    assert page_detail == baseline["page"]["withDetail"]
    for name, bucket in coverage["matrix"].items():
        assert len(observed[name]) == bucket["observedPageBindings"], name
        assert len(published[name]) == bucket["supportedPageBindings"], name
        assert len(observed[name] & published[name]) == bucket["supportedAndObservedPageBindings"], name
    for name, count in coverage["intersections"].items():
        left, right = name.split("|")
        assert len(observed[left] & observed[right]) == count, name
    measured = set.union(*(keys for name, keys in observed.items() if name not in page_supported))
    assert len(measured) == coverage["newCategoryObservationUnion"]
    assert sum(not concrete[key]["published"] for key in measured) == (
        coverage["newCategoryObservationWithoutPublishedDetail"]
    )
    print(f"{len(concrete)} concrete bindings, {len(eligible)} visible, {page_detail} with detail")
    return concrete


def inspect_evidence(concrete):
    cache = {}

    def locate(file, pointer):
        if file not in cache:
            cache[file] = load(UPSTREAM / file)
        source = cache[file]
        for token in pointer.removeprefix("/").split("/") if pointer else []:
            key = token.replace("~1", "/").replace("~0", "~")
            source = source[int(key)] if isinstance(source, list) else source[key]
        return source

    identifiers = set()
    for row in read_tsv(AUDIT / "evidence/evidence-index.tsv"):
        key = row["binding"]
        assert key in concrete and concrete[key]["page"]
        assert row["evidence_id"] not in identifiers
        identifiers.add(row["evidence_id"])
        assert row["character"] == concrete[key]["character"]
        assert row["trigger"] == concrete[key]["trigger"]
        file, pointer = row["skill_row"].split("#")
        skill = locate(file, pointer)
        assert str(skill["SkillID"]) == key.split(":")[-1]
        task = locate(row["file"], row["pointer"])
        if row["task"] != "@modifier":
            assert task["$type"].rsplit(".", 1)[-1] == row["task"]
        for field, result in json.loads(row["operands"]).items():
            operand = locate(row["file"], row["pointer"] + field)
            assert "IsDynamic" in operand or "PostfixExpr" in operand
            assert result["outcome"] in {"production-resolver", "single-hash", "multi-hash", "unresolved"}
    print(f"{len(identifiers)} evidence sample pointers resolved")


def digests():
    output = {}
    for name in ("baseline", "coverage-matrix", "expression-inventory", "modifier-inventory",
                 "task-inventory", "unresolved-reasons"):
        contents = json.dumps(load(AUDIT / f"statistics/{name}.json"), sort_keys=True)
        output[name] = hashlib.sha256(contents.encode()).hexdigest()
    for file in (AUDIT / "evidence/evidence-index.tsv", SCRATCH / "binding-index.tsv",
                 SCRATCH / "effective-tasks.tsv"):
        with file.open("rb") as source:
            output[file.name] = hashlib.file_digest(source, "sha256").hexdigest()
    return output


if __name__ == "__main__":
    inspect_evidence(inspect_bindings())
    print(json.dumps(digests(), sort_keys=True))
