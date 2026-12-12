#!/usr/bin/env python3
"""Build data/gifts.json: Pokémon you get without catching them (gifts, the Togepi egg, the Magikarp
salesman, Game Corner prizes), with the event flag each sets once you have it (for save marks).

Usage:
    python3 scripts/gift_data.py /path/to/pokefirered

Run after build_data.py: the list itself is the Gift / Egg / Buy / Prize rows build_data.py puts on
data/areas.json (SPECIAL there, checked against givemon / giveegg in data/maps/*/scripts.inc). In-game trades
are in data/trades.json (scripts/trade_data.py).

Read from pokefirered:
- data/maps/*/scripts.inc: the flag each gift's script sets right after givemon / giveegg (checked below).
- include/constants/flags.h: the flags' numbers.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from save_meta import defines  # noqa: E402

KINDS = ("Gift", "Egg", "Buy", "Prize")
# The flag set once you have the Pokémon, and the map whose script sets it. Game Corner prizes have none:
# you can buy them again and again.
FLAGS = {
    1: ("FLAG_SYS_POKEMON_GET", "PalletTown_ProfessorOaksLab"),
    4: ("FLAG_SYS_POKEMON_GET", "PalletTown_ProfessorOaksLab"),
    7: ("FLAG_SYS_POKEMON_GET", "PalletTown_ProfessorOaksLab"),
    129: ("FLAG_BOUGHT_MAGIKARP", "Route4_PokemonCenter_1F"),
    133: ("FLAG_GOT_EEVEE", "CeladonCity_Condominiums_RoofRoom"),
    106: ("FLAG_GOT_HITMON_FROM_DOJO", "SaffronCity_Dojo"),
    107: ("FLAG_GOT_HITMON_FROM_DOJO", "SaffronCity_Dojo"),
    131: ("FLAG_GOT_LAPRAS_FROM_SILPH", "SilphCo_7F"),
    138: ("FLAG_REVIVED_HELIX", "CinnabarIsland_PokemonLab_ExperimentRoom"),
    140: ("FLAG_REVIVED_DOME", "CinnabarIsland_PokemonLab_ExperimentRoom"),
    142: ("FLAG_REVIVED_AMBER", "CinnabarIsland_PokemonLab_ExperimentRoom"),
    175: ("FLAG_GOT_TOGEPI_EGG", "FiveIsland_WaterLabyrinth"),
}


def main() -> None:
    src = Path(sys.argv[1])
    nums = defines(src, "include/constants/flags.h", "FLAG_", ("include/constants/opponents.h",))
    areas = json.loads((ROOT / "data/areas.json").read_text(encoding="utf-8"))["areas"]
    out = []
    for a in areas:
        for s in a["special"]:
            if s["kind"] not in KINDS:
                continue
            flag = None
            if s["kind"] != "Prize":
                name, map_ = FLAGS[s["id"]]
                script = (src / "data/maps" / map_ / "scripts.inc").read_text(encoding="utf-8")
                if not re.search(rf"^\s*setflag\s+{name}\b", script, re.M):
                    sys.exit(f"{map_} doesn't set {name}")
                flag = nums[name]
            out.append({"get": s["id"], "kind": s["kind"], "area": a["id"], "place": s["place"], "level": s["level"],
                        "versions": s["versions"], "note": s["note"], "flag": flag})
    (ROOT / "data/gifts.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(out)} gifts")


if __name__ == "__main__":
    main()
