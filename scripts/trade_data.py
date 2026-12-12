#!/usr/bin/env python3
"""Build data/trades.json: the in-game NPC trades (what you give, what you get, where, which version).

Usage:
    python3 scripts/trade_data.py /path/to/pokefirered

Run after build_data.py (it reads data/areas.json for the place and area of each trade).

Read from pokefirered:
- src/data/ingame_trades.h: each trade's offered species, nickname, held item, OT and requested
  species. Some trades differ by version inside `#if defined(FIRERED)` / `#elif defined(LEAFGREEN)`.
- data/maps/*/scripts.inc: which map runs each INGAME_TRADE_* (to check every trade has a place), and the
  FLAG_DID_*_TRADE its script sets once done (include/constants/flags.h gives its number, for save marks).
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from build_data import item_names, national_dex_order, read, recase  # noqa: E402
from save_meta import defines  # noqa: E402


def version_text(text: str, ver: str) -> str:
    """Keep only the lines one version is built with (FIRERED or LEAFGREEN)."""
    out, keep = [], [True]
    for line in text.splitlines():
        s = line.strip()
        if s.startswith("#if"):
            keep.append(keep[-1] and (ver in s))
        elif s.startswith("#elif"):
            keep[-1] = keep[-2] and (ver in s)
        elif s.startswith("#else"):
            keep[-1] = keep[-2] and not keep[-1]
        elif s.startswith("#endif"):
            keep.pop()
        elif keep[-1]:
            out.append(line)
    return "\n".join(out)


def trades(src: Path, ver: str, dex: dict, items: dict) -> list[dict]:
    text = version_text(read(src, "src/data/ingame_trades.h"), ver)
    out = []
    for key, body in re.findall(r"\[INGAME_TRADE_(\w+)\]\s*=\s*\{(.*?)\n    \}", text, re.S):
        f = dict(re.findall(r"\.(\w+)\s*=\s*([^\n]+?),?\s*$", body, re.M))
        held = f["heldItem"].removeprefix("ITEM_")
        out.append({
            "key": key,
            "get": dex[f["species"].removeprefix("SPECIES_")],
            "give": dex[f["requestedSpecies"].removeprefix("SPECIES_")],
            "nickname": " ".join(recase(w) for w in re.search(r'_\("(.*)"\)', f["nickname"]).group(1).split()),
            "ot": recase(re.search(r'_\("(.*)"\)', f["otName"]).group(1)),
            "held": None if held == "NONE" else items[held],
        })
    return out


def main() -> None:
    src = Path(sys.argv[1])
    dex = {name: i + 1 for i, name in enumerate(national_dex_order(src))}
    items = item_names(src)

    # Merge the two versions: a trade the same in both is listed once with versions FR+LG.
    merged: dict[tuple, dict] = {}
    for ver, tag in (("FIRERED", "FR"), ("LEAFGREEN", "LG")):
        for t in trades(src, ver, dex, items):
            k = (t["key"], t["get"], t["give"])
            merged.setdefault(k, {**t, "versions": []})["versions"].append(tag)

    # Place and area: the Trade row build_data.py put on the area of the Pokémon you get.
    areas = json.loads((ROOT / "data/areas.json").read_text(encoding="utf-8"))["areas"]
    spots = {}
    for a in areas:
        for s in a["special"]:
            if s["kind"] == "Trade":
                spots.setdefault(s["id"], (a["id"], s["place"]))

    maps, done = {}, {}
    for m in (src / "data/maps").glob("*/scripts.inc"):
        # Each trade's script names its INGAME_TRADE_* and then checks/sets its FLAG_DID_*_TRADE.
        for k, flag in re.findall(r"INGAME_TRADE_(\w+).*?(FLAG_DID_\w+_TRADE)", m.read_text(encoding="utf-8"), re.S):
            maps[k], done[k] = m.parent.name, flag
    flag_nums = defines(src, "include/constants/flags.h", "FLAG_", ("include/constants/opponents.h",))

    out = []
    for t in merged.values():
        if t["key"] not in maps:
            sys.exit(f"No map runs INGAME_TRADE_{t['key']}")
        area, place = spots[t["get"]]
        out.append({"give": t["give"], "get": t["get"], "versions": t["versions"], "area": area, "place": place,
                    "nickname": t["nickname"], "ot": t["ot"], "held": t["held"], "flag": flag_nums[done[t["key"]]]})

    (ROOT / "data/trades.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(out)} trades")


if __name__ == "__main__":
    main()
