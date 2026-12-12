#!/usr/bin/env python3
"""Build data/tutors.json: every move tutor in FireRed/LeafGreen, where they stand and what they ask.

Usage:
    python3 scripts/tutor_data.py /path/to/pokefirered

Run after build_data.py (it reads data/areas.json for each tutor's place and story order).

Read from pokefirered:
- data/maps/*/map.json: the object event (NPC) whose script leads to a tutor, its position and sprite.
- data/maps/*/scripts.inc + data/scripts/move_tutors.inc: following that script's labels gives the
  MOVETUTOR_* it teaches, the FLAG_TUTOR_* it sets once it has taught (include/constants/flags.h gives the
  number, for save marks) and any item it takes (the Copycat takes a Poké Doll).
- src/field_specials.c: the Cape Brink tutor (CapeBrinkGetMoveToTeachLeadPokemon) teaches Frenzy Plant,
  Blast Burn or Hydro Cannon to a lead sCapeBrinkCompatibleSpecies with friendship 255, once each.
- the NPC's overworld sprite goes to images/npcs/<gfx>.png when build_data.py hasn't drawn it.
- data/maps/TwoIsland_House/scripts.inc: the Move Reminder's price (a Big Mushroom or two Tiny Mushrooms).

Which Pokémon can learn each move comes from data/move-learners.json ("tutor"), built by build_data.py.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from build_data import item_names, national_dex_order, read, slug  # noqa: E402
from save_meta import defines  # noqa: E402
from map_render import MapRenderer  # noqa: E402

CAPE_BRINK_MOVES = ["FRENZY_PLANT", "BLAST_BURN", "HYDRO_CANNON"]  # FLAG_TUTOR_<move>, in species order


def labels(text: str) -> dict[str, str]:
    """Script label -> its body, up to the next label."""
    out, name = {}, None
    for line in text.splitlines():
        m = re.match(r"^(\w+)::?\s*$", line)
        if m:
            name = m.group(1)
            out[name] = ""
        elif name:
            out[name] += line + "\n"
    return out


def main(src: Path) -> None:
    flags = defines(src, "include/constants/flags.h", "FLAG_")
    names = item_names(src)
    dex = national_dex_order(src)
    species_id = {s: n + 1 for n, s in enumerate(dex)}
    items = {i["name"]: i["id"] for i in json.loads((ROOT / "data/items.json").read_text())}
    areas = json.loads((ROOT / "data/areas.json").read_text())["areas"]
    common = labels(read(src, "data/scripts/move_tutors.inc"))

    # Map folder -> (area index, area, floor name); a map with no floor of its own falls back to the
    # longest floor map name it starts with (TwoIsland_CapeBrink_House -> TwoIsland_CapeBrink).
    floors = {f["map"]: (i, a, f["name"]) for i, a in enumerate(areas) for f in a["areas"]}

    def place(map_name: str):
        if map_name in floors:
            return (*floors[map_name], map_name)
        best = max((m for m in floors if map_name.startswith(m + "_")), key=len)
        i, a, _ = floors[best]
        return i, a, re.sub(r"(?<=[a-z])(?=[A-Z])", " ", map_name[len(best) + 1:]), None

    tutors, renderer = [], None
    for mj_path in sorted((src / "data/maps").glob("*/map.json")):
        mj = json.loads(mj_path.read_text())
        local = labels((mj_path.parent / "scripts.inc").read_text()) if (mj_path.parent / "scripts.inc").exists() else {}
        scripts = {**common, **local}
        for obj in mj.get("object_events", []):
            start = obj.get("script")
            if start not in scripts:
                continue
            seen, todo, body = set(), [start], ""
            while todo:  # every label this NPC's script can reach
                lab = todo.pop()
                if lab in seen or lab not in scripts:
                    continue
                seen.add(lab)
                body += scripts[lab]
                todo += re.findall(r"\b(\w+)\b", scripts[lab])
            moves = set(re.findall(r"MOVETUTOR_(\w+)", body))
            cape = "CapeBrinkGetMoveToTeachLeadPokemon" in body
            if not moves and not cape:
                continue
            i_area, area, floor, floor_map = place(mj["name"])
            gfx = obj["graphics_id"].replace("OBJ_EVENT_GFX_", "").lower()
            npc = ROOT / f"images/npcs/{gfx}.png"
            if not npc.exists():  # build_data.py only draws trainers' sprites
                renderer = renderer or MapRenderer(src)
                sprite = renderer.sprite(obj["graphics_id"])
                if sprite:
                    sprite.save(npc, optimize=True)
            base = {
                "area": area["id"],
                "place": area["name"] + (f", {floor}" if floor else ""),
                "map": mj["name"],
                "floor": floor_map,  # the area page's #map-<floor> anchor, when the map is drawn there
                "x": obj["x"], "y": obj["y"],
                "npc": gfx if npc.exists() else None,
                "order": i_area,
            }
            if cape:
                for sp, mv in zip(["VENUSAUR", "CHARIZARD", "BLASTOISE"], CAPE_BRINK_MOVES):
                    tutors.append({**base, "move": slug(mv), "flag": flags[f"FLAG_TUTOR_{mv}"],
                                   "only": species_id[sp], "friendship": 255, "item": None})
                continue
            for mv in sorted(moves):
                flag = re.search(r"setflag (FLAG_TUTOR_\w+)", body)
                took = re.search(r"removeitem (ITEM_\w+)", body)
                item = names.get(took.group(1)[5:]) if took else None
                tutors.append({**base, "move": slug(mv), "flag": flags[flag.group(1)], "only": None,
                               "friendship": None, "item": {"name": item, "id": items.get(item)} if item else None})

    tutors.sort(key=lambda t: (t["order"], t["map"], t["x"]))
    for t in tutors:
        del t["order"]

    # Move Reminder (Two Island): a Big Mushroom, or two Tiny Mushrooms.
    rem = read(src, "data/maps/TwoIsland_House/scripts.inc")
    cost = [(names[c[5:]], int(n or 1)) for c, n in re.findall(r"removeitem (ITEM_\w+)(?:,\s*(\d+))?", rem)]
    reminder = {"area": "two-island", "place": "Two Island, Move Maniac's house",
                "cost": [{"name": nm, "id": items.get(nm), "count": n} for nm, n in cost]}

    out = ROOT / "data/tutors.json"
    out.write_text(json.dumps({"tutors": tutors, "reminder": reminder}, ensure_ascii=False, indent=1) + "\n")
    print(f"{len(tutors)} tutor moves -> {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
