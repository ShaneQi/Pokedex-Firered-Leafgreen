#!/usr/bin/env python3
"""Build data/badges.json (the eight Kanto badges, their Gym Leaders and what each badge does) and
data/league.json (the Elite Four and the Champion, first challenge and rematch).

Usage:
    python3 scripts/badge_data.py /path/to/pokefirered

Read from pokefirered:
- data/maps/<City>_Gym/scripts.inc: which leader gives which badge flag and TM.
- src/data/trainers.h + src/data/trainer_parties.h: the leader's items, party, levels, IVs and moves.
- data/maps/PokemonLeague_*Room/scripts.inc: which team is fought before and after FLAG_SYS_CAN_LINK_WITH_RS, and the
  Champion's team for each VAR_STARTER_MON. Their overworld sprites go to images/npcs/.
- include/constants/party_menu.h: FIELD_MOVE_* order; party_menu.c lets field move n (Flash..Waterfall)
  be used outside battle only with FLAG_BADGE01_GET + n.

Written by hand from the engine (see notes in the JSON's "rules"):
- pokemon.c CalculateBaseDamage: Boulder Badge Attack, Soul Badge Defense, Volcano Badge Sp. Atk/Sp. Def ×1.1.
- battle_main.c GetWhoStrikesFirst: Thunder Badge Speed ×1.1 (turn order only).
- battle_util.c IsMonDisobedient: traded Pokémon obey up to 10, 30 (badge 2), 50 (4), 70 (6), all (8).
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from build_data import item_names, national_dex_order, read, slug  # noqa: E402
from map_render import MapRenderer  # noqa: E402
from save_meta import defines  # noqa: E402

GYMS = [  # (map folder, area id on the site, badge name, gym type)
    ("PewterCity_Gym", "pewter-city", "Boulder", "Rock"),
    ("CeruleanCity_Gym", "cerulean-city", "Cascade", "Water"),
    ("VermilionCity_Gym", "vermilion-city", "Thunder", "Electric"),
    ("CeladonCity_Gym", "celadon-city", "Rainbow", "Grass"),
    ("FuchsiaCity_Gym", "fuchsia-city", "Soul", "Poison"),
    ("SaffronCity_Gym", "saffron-city", "Marsh", "Psychic"),
    ("CinnabarIsland_Gym", "cinnabar-island", "Volcano", "Fire"),
    ("ViridianCity_Gym", "viridian-city", "Earth", "Ground"),
]
LEAGUE = [  # (name, the type they specialize in, sprite), in the order you face them
    ("Lorelei", "Ice", "LORELEI"), ("Bruno", "Fighting", "BRUNO"), ("Agatha", "Ghost", "AGATHA"),
    ("Lance", "Dragon", "LANCE"), ("Champion", None, "BLUE"),
]
STARTERS = ["Bulbasaur", "Squirtle", "Charmander"]  # VAR_STARTER_MON order
# Battle stat boosts, by badge number (1-based), from the engine (see the docstring).
BOOSTS = {1: ["Attack"], 3: ["Speed"], 5: ["Defense"], 7: ["Sp. Atk", "Sp. Def"]}
OBEY = {2: 30, 4: 50, 6: 70}  # 8: all levels


def main(src: Path) -> None:
    out_items = {i["name"]: i["id"] for i in json.loads((ROOT / "data/items.json").read_text())}
    names = item_names(src)
    dex = national_dex_order(src)
    species_id = {s: n + 1 for n, s in enumerate(dex)}
    trainers = read(src, "src/data/trainers.h")
    parties = read(src, "src/data/trainer_parties.h")
    pm = read(src, "include/constants/party_menu.h")
    field_moves = {int(n): m for m, n in re.findall(r"#define FIELD_MOVE_(\w+)\s+(\d+)", pm)}
    areas = json.loads((ROOT / "data/areas.json").read_text())

    def item_id(const: str):
        name = names.get(const)
        return out_items.get(name) or slug(const)

    def team(trainer: str):
        """A trainer's battle items and party."""
        block = re.search(rf"\[{trainer}\] = \{{(.*?)\n    \}}", trainers, re.S).group(1)
        items = [i for i in re.findall(r"ITEM_(\w+)", re.search(r"\.items = \{([^}]*)\}", block).group(1)) if i != "NONE"]
        party_sym = re.search(r"\.party = \w+\((\w+)\)", block).group(1)
        body = re.search(rf"{party_sym}\[\] = \{{(.*?)\n\}};", parties, re.S).group(1)
        party = []
        for m in re.finditer(r"\.iv = (\d+),\s*\.lvl = (\d+),\s*\.species = SPECIES_(\w+),(?:\s*\.heldItem = ITEM_(\w+),)?\s*\.moves = \{([^}]*)\}", body):
            iv, lvl, sp, held, moves = m.groups()
            party.append({
                "species": species_id[sp], "level": int(lvl), "iv": int(iv) * 31 // 255,
                "item": item_id(held) if held and held != "NONE" else None,
                "moves": [slug(x) for x in re.findall(r"MOVE_(\w+)", moves) if x != "NONE"],
            })
        assert party and len(party) == body.count(".species"), trainer
        return items, party

    badges = []
    for n, (folder, area, badge, gtype) in enumerate(GYMS, 1):
        script = read(src, f"data/maps/{folder}/scripts.inc")
        leader = re.search(r"trainerbattle_single (TRAINER_LEADER_\w+)", script).group(1)
        assert f"setflag FLAG_BADGE0{n}_GET" in script, (folder, n)
        tm = re.search(r"giveitem_msg \w+, ITEM_(TM\d+)", script).group(1)
        items, party = team(leader)
        info = areas["trainers"][leader]
        a = next(x for x in areas["areas"] if x["id"] == area)
        floor = next(f for f in a["areas"] if f["map"] == folder)
        gfx = next(t["gfx"] for t in floor["trainers"] if t["id"] == leader)
        fm = field_moves.get(n - 1)
        badges.append({
            "n": n, "name": f"{badge} Badge", "id": badge.lower(), "type": gtype,
            "area": area, "city": a["name"], "gym": folder, "gfx": gfx, "leader": leader, "leaderName": info["name"], "money": info.get("money"),
            "flag": info.get("flag"),
            "tm": item_id(tm), "hm": slug(fm) if fm and n <= 7 else None,
            "boost": BOOSTS.get(n, []), "obey": OBEY.get(n) or (100 if n == 8 else None),
            "items": [item_id(i) for i in items], "party": party,
        })
    (ROOT / "data/badges.json").write_text(json.dumps(badges, ensure_ascii=False, indent=1) + "\n")
    print(f"wrote {len(badges)} badges")

    flags = defines(src, "include/constants/flags.h", "FLAG_", ("include/constants/opponents.h",))
    renderer = MapRenderer(src)
    members = []
    for n, (name, mtype, gfx) in enumerate(LEAGUE, 1):
        room = f"PokemonLeague_{name}sRoom"
        script = read(src, f"data/maps/{room}/scripts.inc")
        rounds = {}
        for key, cond in (("first", "unset"), ("rematch", "set")):
            label = re.search(rf"call_if_{cond} FLAG_SYS_CAN_LINK_WITH_RS, (\w+_(?:Battle|Rematch))\n", script).group(1)
            body = script.split(f"{label}::")[1].split("\n\n")[0]
            if name == "Champion":  # one team for each starter you may have picked
                by_starter = dict(re.findall(r"VAR_STARTER_MON, (\d), (\w+)", body))
                labels = [by_starter[str(i)] for i in range(len(STARTERS))]
                bodies = [script.split(f"{x}::")[1].split("\n\n")[0] for x in labels]
            else:
                bodies = [body]
            teams = []
            for b in bodies:
                tid = re.search(r"trainerbattle_no_intro (TRAINER_\w+)", b).group(1)
                items, party = team(tid)
                info = areas["trainers"][tid]
                teams.append({"trainer": tid, "flag": info["flag"], "money": info["money"],
                              "items": [item_id(i) for i in items], "party": party})
            rounds[key] = teams
        renderer.sprite(f"OBJ_EVENT_GFX_{gfx}").save(ROOT / f"images/npcs/{gfx.lower()}.png", optimize=True)
        members.append({"n": n, "id": name.lower(), "name": name, "type": mtype, "gfx": gfx.lower(), "map": room, **rounds})
    league = {
        "area": "pokemon-league",
        # The Champion's trainer flags are cleared after every run, so the first win is read from "clear".
        "flags": {"clear": flags["FLAG_SYS_GAME_CLEAR"], "rematch": flags["FLAG_SYS_CAN_LINK_WITH_RS"]},
        "starters": STARTERS, "members": members,
    }
    (ROOT / "data/league.json").write_text(json.dumps(league, ensure_ascii=False, indent=1) + "\n")
    print(f"wrote {len(members)} League trainers")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
