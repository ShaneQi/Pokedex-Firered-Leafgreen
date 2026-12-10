"""What the site needs to read a FireRed/LeafGreen save file in the browser: the game's
internal numbers for species, items, moves and flags, and the experience tables."""
import json
import re
from pathlib import Path

NUM_BADGES = 8


def defines(src: Path, rel: str, prefix: str, also: tuple = ()) -> dict[str, int]:
    """#define PREFIX_X <expr> -> value, resolving references to other defines in the file
    (and in the files in `also`)."""
    raw = {}
    for f in (*also, rel):
        raw.update(re.findall(r"^#define\s+(\w+)\s+(.+?)\s*(?://.*)?$", (src / f).read_text(), re.M))
    done: dict[str, int] = {}

    def value(name, depth=0):
        if name in done:
            return done[name]
        expr = raw[name]
        if depth > 50:
            raise ValueError(name)
        expr = re.sub(r"\b[A-Za-z_]\w*\b", lambda m: str(value(m.group(0), depth + 1)) if m.group(0) in raw else m.group(0), expr)
        try:
            v = int(eval(expr, {"__builtins__": {}}))  # numbers, + - * ( ) only by now
        except Exception:
            v = None
        done[name] = v
        return v

    out = {}
    for k in raw:
        if k.startswith(prefix):
            v = value(k)
            if isinstance(v, int):
                out[k] = v
    return out


def exp_tables() -> list[list[int]]:
    """gExperienceTables, in GROWTH_* order (medium fast, erratic, fluctuating, medium slow, fast, slow)."""
    cube = lambda n: n ** 3

    def erratic(n):
        if n <= 50: return (100 - n) * cube(n) // 50
        if n <= 68: return (150 - n) * cube(n) // 100
        if n <= 98: return ((1911 - 10 * n) // 3) * cube(n) // 500
        return (160 - n) * cube(n) // 100

    def fluctuating(n):
        if n <= 15: return ((n + 1) // 3 + 24) * cube(n) // 50
        if n <= 36: return (n + 14) * cube(n) // 50
        return ((n // 2) + 32) * cube(n) // 50

    rates = [cube, erratic, fluctuating, lambda n: (6 * cube(n)) // 5 - 15 * n * n + 100 * n - 140,
             lambda n: (4 * cube(n)) // 5, lambda n: (5 * cube(n)) // 4]
    # The game lists levels 0 and 1 by hand as 0 and 1.
    return [[0, 1] + [f(n) for n in range(2, 101)] for f in rates]


def map_table(src: Path) -> list[list[str]]:
    groups = json.loads((src / "data/maps/map_groups.json").read_text())
    return [groups[g] for g in groups["group_order"]]


def save_meta(src: Path, dex_num: dict, item_names: dict, move_slug: dict, growth: dict) -> dict:
    """dex_num: SPECIES name -> national number; item_names: ITEM name -> shown name;
    move_slug: MOVE name -> slug; growth: SPECIES name -> GROWTH_* name."""
    species = defines(src, "include/constants/species.h", "SPECIES_")
    items = defines(src, "include/constants/items.h", "ITEM_")
    moves = defines(src, "include/constants/moves.h", "MOVE_")
    flags = defines(src, "include/constants/flags.h", "FLAG_", ("include/constants/opponents.h",))
    sys_flags = defines(src, "include/constants/flags.h", "TRAINER_FLAGS_START", ("include/constants/opponents.h",))
    growth_ids = defines(src, "include/constants/pokemon.h", "GROWTH_")

    def table(consts, prefix, value):
        n = max(v for k, v in consts.items() if k.removeprefix(prefix) in value) + 1
        out = [None] * n
        for k, v in consts.items():
            if k.removeprefix(prefix) in value and v < n and out[v] is None:
                out[v] = value[k.removeprefix(prefix)]
        return out

    nat = table(species, "SPECIES_", dex_num)
    return {
        "species": [x or 0 for x in nat],  # internal species number -> national number
        "items": table(items, "ITEM_", item_names),
        "moves": table(moves, "MOVE_", move_slug),
        "growth": {dex_num[sp]: growth_ids["GROWTH_" + g] for sp, g in growth.items() if sp in dex_num},
        "exp": exp_tables(),
        "flags": {
            "badges": [flags[f"FLAG_BADGE0{i}_GET"] for i in range(1, NUM_BADGES + 1)],
            "pokedex": flags["FLAG_SYS_POKEDEX_GET"],
            "nationalDex": flags["FLAG_SYS_NATIONAL_DEX"],
            "trainersStart": sys_flags["TRAINER_FLAGS_START"],
        },
        "eggSpecies": species["SPECIES_EGG"],
        # [mapGroup][mapNum] -> map folder name (as areas.json floors' "map"), for the save's location.
        "maps": map_table(src),
    }, flags
