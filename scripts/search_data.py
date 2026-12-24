"""Build data/search.json: the per-species facts the Advanced search page filters on, gathered from
data/pokemon/*.json so the page loads one file instead of 386.

    python3 scripts/search_data.py        (after build_data.py)

{"places": [[area id, name], ...],   places with a Pokémon to get there, in the areas' (story) order
 "mons": {number: {
   "height": m, "weight": kg, "catch", "exp", "friendship", "growth", "female": % or null (genderless),
   "eggGroups": [...], "eggCycles", "category", "ev": {stat: points}, "held": [item names],
   "stage": "single" | "first" | "middle" | "final",
   "evolves": [[how, level or null], ...],   what it takes to evolve from this one; how is
                                             level | item | friendship | trade
   "found": [[area id or null, method, version or null], ...]}}}   version: null when in both
"""
import json
import re
from pathlib import Path

import json_out

DATA = Path(__file__).resolve().parent.parent / "data"

METHODS = {"Walking": "walk", "Surfing": "surf", "Rock Smash": "rock",
           "Old Rod": "old", "Good Rod": "good", "Super Rod": "super"}
SPECIAL = {"Gift": "gift", "Egg": "gift", "Buy": "gift", "Prize": "prize", "Trade": "trade",
           "Battle": "battle", "Roaming": "battle", "Event": "battle"}


def evolves_by(how: str) -> list:
    level = re.match(r"Lv\. (\d+)", how)
    if level:
        return ["level", int(level[1])]
    if how.startswith("Use "):
        return ["item", None]
    if how.startswith("Trade"):
        return ["trade", None]
    if "friendship" in how:
        return ["friendship", None]
    if how.startswith("Level up"):  # Feebas: with high Beauty
        return ["level", None]
    raise ValueError(f"unknown evolution method: {how}")


def find(node: dict, mon: int, depth: int = 0):
    """This species' node in its family tree, and how many evolutions deep it is."""
    if node["id"] == mon:
        return node, depth
    for child in node["next"]:
        hit = find(child, mon, depth + 1)
        if hit:
            return hit
    return None


def version(versions: list):
    return versions[0] if len(versions) == 1 else None


def unique(rows: list) -> list:
    return [r for i, r in enumerate(rows) if r not in rows[:i]]


def entry(p: dict) -> dict:
    node, depth = find(p["evolution"], p["id"])
    stage = ("middle" if depth else "first") if node["next"] else ("final" if depth else "single")
    where = p["where"]
    found = [[w["area"], METHODS[w["method"]], version(w["versions"])] for w in where["wild"]]
    found += [[s["area"], SPECIAL[s["kind"]], version(s["versions"])] for s in where["special"]]
    return {
        "height": p["height"]["m"], "weight": p["weight"]["kg"], "catch": p["catchRate"], "exp": p["expYield"],
        "friendship": p["friendship"], "growth": p["growthRate"]["name"], "female": p["femalePercent"],
        "eggGroups": p["eggGroups"], "eggCycles": p["eggCycles"], "category": p["category"],
        "ev": p["evYield"], "held": [h["item"] for h in p["heldItems"]], "stage": stage,
        "evolves": unique([evolves_by(n["how"]) for n in node["next"]]), "found": unique(found),
    }


def main() -> None:
    mons = [json.loads(f.read_text(encoding="utf-8")) for f in sorted((DATA / "pokemon").glob("*.json"))]
    out = {p["id"]: entry(p) for p in mons}
    used = {row[0] for m in out.values() for row in m["found"]} - {None}
    areas = json.loads((DATA / "areas.json").read_text(encoding="utf-8"))["areas"]
    places = [[a["id"], a["name"]] for a in areas if a["id"] in used]
    missing = used - {a for a, _ in places}
    if missing:
        raise SystemExit(f"places not in areas.json: {sorted(missing)}")
    json_out.write(DATA / "search.json", {"places": places, "mons": out})
    print(f"data/search.json: {len(out)} Pokémon, {len(places)} places")


if __name__ == "__main__":
    main()
