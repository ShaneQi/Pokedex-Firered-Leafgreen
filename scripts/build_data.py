#!/usr/bin/env python3
"""Extract FireRed/LeafGreen Pokédex data from a pret/pokefirered checkout.

Usage:
    python3 scripts/build_data.py /path/to/pokefirered

Writes:
    data/pokemon.json         species list for the grid, National Dex order
    data/pokemon/NNN.json     per-species details for the detail page
    data/matchups.json        type chart + each species' best damaging move per type
    data/moves.json           every move's details
    data/move-learners.json   which species learn each move, and how
    sprites/front/NNN.png     front sprites, normal palette
    sprites/shiny/NNN.png     front sprites, shiny palette

Requires Pillow (pip install pillow).
"""
import json
from collections import defaultdict
import re
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent

GROWTH_RATES = {
    "MEDIUM_FAST": ("Medium Fast", 1_000_000),
    "ERRATIC": ("Erratic", 600_000),
    "FLUCTUATING": ("Fluctuating", 1_640_000),
    "MEDIUM_SLOW": ("Medium Slow", 1_059_860),
    "FAST": ("Fast", 800_000),
    "SLOW": ("Slow", 1_250_000),
}

EGG_GROUPS = {
    "MONSTER": "Monster", "WATER_1": "Water 1", "BUG": "Bug", "FLYING": "Flying",
    "FIELD": "Field", "FAIRY": "Fairy", "GRASS": "Grass", "HUMAN_LIKE": "Human-Like",
    "WATER_3": "Water 3", "MINERAL": "Mineral", "AMORPHOUS": "Amorphous",
    "WATER_2": "Water 2", "DITTO": "Ditto", "DRAGON": "Dragon",
    "UNDISCOVERED": "Undiscovered",
}

STATS = [  # (species_info field, label)
    ("HP", "HP"), ("Attack", "Attack"), ("Defense", "Defense"),
    ("SpAttack", "Sp. Atk"), ("SpDefense", "Sp. Def"), ("Speed", "Speed"),
]

# Gen III item names written without spaces in the game text.
ITEM_NAME_OVERRIDES = {
    "TINYMUSHROOM": "TinyMushroom", "NEVERMELTICE": "NeverMeltIce",
    "BLACKGLASSES": "BlackGlasses", "SILVERPOWDER": "SilverPowder",
    "TWISTEDSPOON": "TwistedSpoon", "BRIGHTPOWDER": "BrightPowder",
    "DEEPSEATOOTH": "DeepSeaTooth", "DEEPSEASCALE": "DeepSeaScale",
    "UP-GRADE": "Up-Grade", "KING'S ROCK": "King's Rock",
}

# Gen III move names written without spaces in the game text.
MOVE_NAME_OVERRIDES = {
    "DOUBLESLAP": "DoubleSlap", "THUNDERPUNCH": "ThunderPunch", "SONICBOOM": "SonicBoom",
    "BUBBLEBEAM": "BubbleBeam", "SOLARBEAM": "SolarBeam", "POISONPOWDER": "PoisonPowder",
    "THUNDERSHOCK": "ThunderShock", "SMOKESCREEN": "SmokeScreen", "SELFDESTRUCT": "Selfdestruct",
    "SOFTBOILED": "Softboiled", "DYNAMICPUNCH": "DynamicPunch", "DRAGONBREATH": "DragonBreath",
    "EXTREMESPEED": "ExtremeSpeed", "ANCIENTPOWER": "AncientPower", "SMELLINGSALT": "SmellingSalt",
    "FEATHERDANCE": "FeatherDance", "GRASSWHISTLE": "GrassWhistle", "VICEGRIP": "ViceGrip",
    "HI JUMP KICK": "Hi Jump Kick", "FAINT ATTACK": "Faint Attack",
}


def read(src: Path, rel: str) -> str:
    return (src / rel).read_text(encoding="utf-8")


def c_struct_blocks(text: str, prefix: str) -> dict[str, str]:
    """Map 'NAME' -> body for each '[PREFIX_NAME] = { ... }' designated initializer."""
    pattern = rf"\[{prefix}_(\w+)\]\s*=\s*\n\s*\{{(.*?)\n    \}}"
    return dict(re.findall(pattern, text, re.S))


def field(block: str, name: str) -> str:
    return re.search(rf"\.{name}\s*=\s*([^\n]*?),?\s*(?:\n|$)", block).group(1)


def c_strings(text: str) -> dict[str, str]:
    """Map 'gFooText' -> concatenated string for 'const u8 gFooText[] = _("..." "...");'."""
    out = {}
    for name, body in re.findall(r"u8\s+(\w+)\[\]\s*=\s*_\((.*?)\);", text, re.S):
        parts = re.findall(r'"((?:[^"\\]|\\.)*)"', body)
        out[name] = "".join(parts)
    return out


ACRONYMS = {"HP", "PP", "KO", "IQ"}
WORD_OVERRIDES = {"POISONPOWDER": "PoisonPowder", "DNA": "DNA",
                  "TINYRACCOON": "TinyRaccoon", "TINYSWALLOW": "TinySwallow"}


def recase(word: str) -> str:
    """Game text writes names in caps ('PIDGEY', 'GRASS'); match the site's title case."""
    if word in ACRONYMS:
        return word
    return WORD_OVERRIDES.get(word) or word[0] + word[1:].lower()


def clean_text(s: str) -> str:
    s = s.replace("-\\n", "-")  # word hyphenated across a line break
    s = re.sub(r"\\[np]", " ", s)
    s = s.replace("POKéMON", "Pokémon").replace("POKé", "Poké")
    s = re.sub(r"\b[A-Z][A-Z]+\b", lambda m: recase(m.group(0)), s)
    return re.sub(r"\s+", " ", s).strip()


def title(raw: str) -> str:
    """'MR. MIME' -> 'Mr. Mime', 'HO-OH' -> 'Ho-Oh', "FARFETCH'D" -> "Farfetch'd"."""
    return re.sub(r"[A-Z][A-Z']*", lambda m: m.group(0)[0] + m.group(0)[1:].lower(), raw)


def national_dex_order(src: Path) -> list[str]:
    """Species suffixes (e.g. 'BULBASAUR') in National Dex order, 1..386."""
    text = read(src, "include/constants/pokedex.h")
    body = re.search(r"enum\s*\{\s*NATIONAL_DEX_NONE,(.*?)\}", text, re.S).group(1)
    names = re.findall(r"NATIONAL_DEX_(\w+)", body)
    count = names.index("DEOXYS") + 1  # NATIONAL_DEX_COUNT == NATIONAL_DEX_DEOXYS
    return names[:count]


def species_names(src: Path) -> dict[str, str]:
    text = read(src, "src/data/text/species_names.h")
    return dict(re.findall(r'\[SPECIES_(\w+)\]\s*=\s*_\("([^"]*)"\)', text))


def abilities(src: Path) -> dict[str, dict]:
    text = read(src, "src/data/text/abilities.h")
    names = dict(re.findall(r'\[ABILITY_(\w+)\]\s*=\s*_\("([^"]*)"\)', text))
    desc_vars = dict(re.findall(r"\[ABILITY_(\w+)\]\s*=\s*(s\w+Description)", text))
    descs = dict(re.findall(r'u8\s+(s\w+Description)\[\]\s*=\s*_\("([^"]*)"\)', text))
    return {
        k: {"name": title(v), "description": clean_text(descs[desc_vars[k]])}
        for k, v in names.items()
    }


def item_names(src: Path) -> dict[str, str]:
    items = json.loads(read(src, "src/data/items.json"))["items"]
    return {
        i["itemId"].removeprefix("ITEM_"): ITEM_NAME_OVERRIDES.get(i["english"], title(i["english"]))
        for i in items
    }


# Moves left out of the "who can hit it" lists: damage that ignores type
# effectiveness, one-hit KOs, variable type (Hidden Power), and moves that need
# special conditions (Dream Eater, Snore). Variable-power moves have power 1 and
# are dropped by the power check.
EXCLUDED_MOVE_EFFECTS = {
    "OHKO", "LEVEL_DAMAGE", "DRAGON_RAGE", "SONICBOOM", "SUPER_FANG", "PSYWAVE",
    "COUNTER", "MIRROR_COAT", "BIDE", "ENDEAVOR", "HIDDEN_POWER", "DREAM_EATER", "SNORE",
}
HITS = {"DOUBLE_HIT": 2, "TWINEEDLE": 2, "MULTI_HIT": 3, "TRIPLE_KICK": 6}  # TRIPLE_KICK: 10+20+30
# Ranked at half power: a charge or recharge turn, or (Focus Punch) fails if the user is hit first.
HALF_POWER_EFFECTS = {"RECHARGE", "SOLAR_BEAM", "SKY_ATTACK", "RAZOR_WIND", "SKULL_BASH", "FOCUS_PUNCH"}


def type_chart(src: Path) -> dict[str, dict[str, float]]:
    """gTypeEffectiveness: attacking type -> defending type -> multiplier (non-1x only)."""
    text = read(src, "src/battle_main.c")
    body = re.search(r"gTypeEffectiveness\[\d*\]\s*=\s*\{(.*?)\};", text, re.S).group(1)
    mult = {"SUPER_EFFECTIVE": 2.0, "NOT_EFFECTIVE": 0.5, "NO_EFFECT": 0.0}
    chart: dict[str, dict[str, float]] = {}
    for atk, dfn, m in re.findall(r"TYPE_(\w+),\s*TYPE_(\w+),\s*TYPE_MUL_(\w+)", body):
        if atk in ("FORESIGHT", "ENDTABLE"):
            continue
        chart.setdefault(atk.capitalize(), {})[dfn.capitalize()] = mult[m]
    return chart


PHYSICAL_TYPES = {"Normal", "Fighting", "Flying", "Poison", "Ground", "Rock", "Bug", "Ghost", "Steel"}
TARGETS = {
    "SELECTED": "One foe", "BOTH": "Both foes", "FOES_AND_ALLY": "All other Pokémon",
    "USER": "User", "DEPENDS": "Varies", "RANDOM": "Random foe", "OPPONENTS_FIELD": "Foes' side",
    "USER_OR_SELECTED": "User or ally",
}
# FireRed/LeafGreen's Cape Brink tutor (field_specials.c): only for these fully evolved
# Kanto starters, and only with maximum friendship.
CAPE_BRINK = {"VENUSAUR": "FRENZY_PLANT", "CHARIZARD": "BLAST_BURN", "BLASTOISE": "HYDRO_CANNON"}


def slug(move: str) -> str:
    return move.lower().replace("_", "-")


def all_moves(src: Path) -> dict[str, dict]:
    """MOVE_X (without prefix) -> move details, from battle_moves.h and its text files."""
    blocks = c_struct_blocks(read(src, "src/data/battle_moves.h"), "MOVE")
    names = dict(re.findall(r'\[MOVE_(\w+)\]\s*=\s*_\("([^"]*)"\)', read(src, "src/data/text/move_names.h")))
    desc_text = read(src, "src/move_descriptions.c")
    desc_vars = dict(re.findall(r"\[MOVE_(\w+)\s*-\s*1\]\s*=\s*(gMoveDescription_\w+)", desc_text))
    descs = c_strings(desc_text)
    out = {}
    for key, b in blocks.items():
        if key == "NONE":
            continue
        mtype = field(b, "type").removeprefix("TYPE_").capitalize()
        power = int(field(b, "power"))
        out[key] = {
            "id": slug(key),
            "name": MOVE_NAME_OVERRIDES.get(names[key], title(names[key])),
            "type": mtype,
            # Gen III: damaging moves are physical or special by type.
            "category": "Status" if power == 0 else ("Physical" if mtype in PHYSICAL_TYPES else "Special"),
            "power": power,  # 1 = varies or fixed damage
            "accuracy": int(field(b, "accuracy")),  # 0 = never misses / not checked
            "pp": int(field(b, "pp")),
            "priority": int(field(b, "priority")),
            "effectChance": int(field(b, "secondaryEffectChance")),
            "target": TARGETS[field(b, "target").removeprefix("MOVE_TARGET_")],
            "contact": "FLAG_MAKES_CONTACT" in field(b, "flags"),
            "description": clean_text(descs[desc_vars[key]]) if key in desc_vars else "",
            "_effect": field(b, "effect").removeprefix("EFFECT_"),
        }
    return out


def ranking_power(m: dict):
    """Power used to rank attackers in the Weaknesses section, or None to leave the move out."""
    if m["power"] <= 1 or m["_effect"] in EXCLUDED_MOVE_EFFECTS:
        return None
    return m["power"] * HITS.get(m["_effect"], 1) * (0.5 if m["_effect"] in HALF_POWER_EFFECTS else 1)


def evolutions(src: Path, items: dict[str, str]) -> dict[str, list[dict]]:
    """SPECIES -> [{"to": SPECIES, "how": text, "note": text or None}] from evolution.h."""
    text = read(src, "src/data/pokemon/evolution.h")
    out: dict[str, list[dict]] = {}
    for frm, body in re.findall(r"\[SPECIES_(\w+)\]\s*=\s*\{(.*?)\}\}", text, re.S):
        for method, param, to in re.findall(r"\{EVO_(\w+),\s*([^,]+?),\s*SPECIES_(\w+)\}", body + "}"):
            note = None
            if method == "LEVEL" or method in ("LEVEL_NINJASK", "LEVEL_SILCOON", "LEVEL_CASCOON"):
                how = f"Lv. {param}"
                if method in ("LEVEL_SILCOON", "LEVEL_CASCOON"):
                    note = "Which one is fixed by the Pokémon's personality value"
            elif method == "LEVEL_SHEDINJA":
                how = f"Lv. {param}, with a free party slot"
                note = "Appears alongside Ninjask when Nincada evolves"
            elif method.startswith("LEVEL_ATK_"):
                how = f"Lv. {param}, " + {"GT": "Attack > Defense", "EQ": "Attack = Defense", "LT": "Attack < Defense"}[method[-6:-4]]
            elif method == "ITEM":
                how = f"Use {items[param.removeprefix('ITEM_')]}"
            elif method == "TRADE":
                how = "Trade"
            elif method == "TRADE_ITEM":
                how = f"Trade holding {items[param.removeprefix('ITEM_')]}"
            elif method == "FRIENDSHIP":
                how = "Level up with high friendship"
            elif method in ("FRIENDSHIP_DAY", "FRIENDSHIP_NIGHT"):
                how = f"Level up with high friendship, {'day' if method.endswith('DAY') else 'night'}"
                # The time checks are commented out in pokemon.c: FRLG has no clock.
                note = "Not possible in FireRed/LeafGreen, which have no clock"
            elif method == "BEAUTY":
                how = f"Level up with Beauty {param}+"
                note = "Not possible in FireRed/LeafGreen: Beauty is raised with Ruby/Sapphire/Emerald Pokéblocks"
            else:
                raise ValueError(f"unknown evolution method {method}")
            out.setdefault(frm, []).append({"to": to, "how": how, "note": note})
    return out


def pre_evolutions(src: Path) -> dict[str, str]:
    """SPECIES -> the species it evolves from."""
    return {e["to"]: frm for frm, es in evolutions(src, defaultdict(str)).items() for e in es}


def evolution_tree(name: str, evos: dict, pre: dict, dex_num: dict) -> dict:
    """The whole family of `name`, from its earliest stage: {id, how?, note?, next: [...]}."""
    root = name
    while root in pre:
        root = pre[root]

    def node(sp, edge=None):
        n = {"id": dex_num[sp]}
        if edge:
            n["how"] = edge["how"]
            if edge["note"]:
                n["note"] = edge["note"]
        n["next"] = [node(e["to"], e) for e in evos.get(sp, [])]
        return n

    return node(root)


def learnsets(src: Path) -> dict[str, dict]:
    """SPECIES -> {"level": [(lvl, MOVE)], "tm": [(label, MOVE)], "tutor": [(MOVE, note)], "egg": [MOVE]}."""
    learn: dict[str, dict] = {}

    def entry(sp):
        return learn.setdefault(sp, {"level": [], "tm": [], "tutor": [], "egg": []})

    lvl_text = read(src, "src/data/pokemon/level_up_learnsets.h")
    tables = {
        name: re.findall(r"LEVEL_UP_MOVE\(\s*(\d+),\s*MOVE_(\w+)\)", body)
        for name, body in re.findall(r"u16\s+(s\w+LevelUpLearnset)\[\]\s*=\s*\{(.*?)\};", lvl_text, re.S)
    }
    ptrs = re.findall(r"\[SPECIES_(\w+)\]\s*=\s*(s\w+LevelUpLearnset)",
                      read(src, "src/data/pokemon/level_up_learnset_pointers.h"))
    for sp, table in ptrs:
        entry(sp)["level"] = list(dict.fromkeys((int(lv), mv) for lv, mv in tables[table]))

    tm_text = read(src, "src/data/pokemon/tmhm_learnsets.h")
    for sp, body in re.findall(r"\[SPECIES_(\w+)\]\s*=\s*TMHM_LEARNSET\((.*?)\),?\s*\n\s*\n", tm_text + "\n\n", re.S):
        entry(sp)["tm"] = [(f"{k}{n}", mv) for k, n, mv in re.findall(r"TMHM\((TM|HM)(\d\d)_(\w+)\)", body)]

    tutor_text = read(src, "src/data/pokemon/tutor_learnsets.h").split("sTutorLearnsets", 1)[1]
    for sp, body in re.findall(r"\[SPECIES_(\w+)\]\s*=\s*(.*?),\s*\n\s*\n", tutor_text + "\n\n", re.S):
        entry(sp)["tutor"] = [(mv, None) for mv in re.findall(r"TUTOR\(MOVE_(\w+)\)", body)]
    for sp, mv in CAPE_BRINK.items():
        entry(sp)["tutor"].append((mv, "Cape Brink, max friendship"))

    # Egg moves are listed for the base species; evolutions inherit them.
    egg_text = read(src, "src/data/pokemon/egg_moves.h")
    eggs = {sp: re.findall(r"MOVE_(\w+)", body) for sp, body in re.findall(r"egg_moves\((\w+),(.*?)\)", egg_text, re.S)}
    pre = pre_evolutions(src)
    for sp in list(learn):
        anc = sp
        while anc not in eggs and anc in pre:
            anc = pre[anc]
        entry(sp)["egg"] = eggs.get(anc, [])
    return learn


def best_moves_by_type(ls: dict, move_data: dict) -> dict[str, list]:
    """Type -> [move name, ranking power, how learned] of the strongest damaging move of each type.
    Egg moves are not counted."""
    learned = ([(mv, f"Lv. {lv}") for lv, mv in ls["level"]] + [(mv, label) for label, mv in ls["tm"]]
               + [(mv, "Tutor") for mv, _ in ls["tutor"]])
    best: dict[str, list] = {}
    for mv, how in learned:
        m = move_data[mv]
        power = ranking_power(m)
        if power and (m["type"] not in best or power > best[m["type"]][1]):
            best[m["type"]] = [m["name"], power, how]
    return best


def height_imperial(dm: int) -> str:
    """Same rounding as DexScreen_PrintMonHeight in src/pokedex_screen.c."""
    inches = 10000 * dm // 254  # tenths of an inch
    if inches % 10 >= 5:
        inches += 10
    feet = inches // 120
    inches = (inches - feet * 120) // 10
    return f"{feet}′{inches:02}″"


def weight_imperial(hg: int) -> str:
    """Same rounding as DexScreen_PrintMonWeight in src/pokedex_screen.c."""
    lbs = hg * 100000 // 4536  # hundredths of a pound
    if lbs % 10 >= 5:
        lbs += 10
    return f"{lbs // 100}.{(lbs % 100) // 10} lbs"


def gender(raw: str):
    if raw == "MON_GENDERLESS":
        return None
    if raw == "MON_MALE":
        return 0.0
    if raw == "MON_FEMALE":
        return 100.0
    return float(re.fullmatch(r"PERCENT_FEMALE\(([\d.]+)\)", raw).group(1))


def gfx_dir(src: Path, name: str) -> Path:
    base = src / "graphics/pokemon" / name.lower()
    if name == "UNOWN":
        return base / "a"
    if name == "CASTFORM":
        return base / "normal"
    return base  # Deoxys: FireRed's file (Attack Forme)


def find_palette(d: Path, filename: str) -> Path:
    return d / filename if (d / filename).exists() else d.parent / filename


def load_jasc(path: Path) -> list[int]:
    lines = path.read_text().split()
    count = int(lines[2])
    vals = [int(v) for v in lines[3:3 + count * 3]]
    return vals + [0] * (768 - len(vals))


def export_sprite(sprite: Path, pal: Path, dest: Path) -> None:
    im = Image.open(sprite)
    if im.mode != "P":
        raise ValueError(f"{sprite} is not an indexed PNG")
    im = im.copy()
    if im.height > 64:
        # Deoxys: frame 0 is Normal Forme, frame 1 the version's forme. The game
        # copies frame 1 over frame 0 (DuplicateDeoxysTiles), so frame 1 is shown.
        im = im.crop((0, 64, 64, 128))
    im.putpalette(load_jasc(pal))
    dest.parent.mkdir(parents=True, exist_ok=True)
    im.save(dest, optimize=True, transparency=0)  # palette index 0 is transparent


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    src = Path(sys.argv[1])
    order = national_dex_order(src)
    names = species_names(src)
    info = c_struct_blocks(read(src, "src/data/pokemon/species_info.h"), "SPECIES")
    entries = c_struct_blocks(read(src, "src/data/pokemon/pokedex_entries.h"), "NATIONAL_DEX")
    text_fr = c_strings(read(src, "src/data/pokemon/pokedex_text_fr.h"))
    text_lg = c_strings(read(src, "src/data/pokemon/pokedex_text_lg.h"))
    ability_info = abilities(src)
    items = item_names(src)
    move_data = all_moves(src)
    learned = learnsets(src)
    matchups = {"typeChart": type_chart(src), "species": []}
    evos = evolutions(src, items)
    pre = pre_evolutions(src)
    dex_num = {sp: i for i, sp in enumerate(order, start=1)}
    learners = {m["id"]: {"levelUp": [], "tmhm": [], "tutor": [], "egg": []} for m in move_data.values()}

    grid = []
    for num, name in enumerate(order, start=1):
        si, de = info[name], entries[name]

        d = gfx_dir(src, name)
        export_sprite(d / "front.png", find_palette(d, "normal.pal"), ROOT / f"sprites/front/{num:03}.png")
        export_sprite(d / "front.png", find_palette(d, "shiny.pal"), ROOT / f"sprites/shiny/{num:03}.png")

        t1, t2 = re.fullmatch(r"\{TYPE_(\w+),\s*TYPE_(\w+)\}", field(si, "types")).groups()
        types = [t.capitalize() for t in ([t1] if t1 == t2 else [t1, t2])]

        ab = re.findall(r"ABILITY_(\w+)", field(si, "abilities"))
        ab = [ability_info[a] for a in dict.fromkeys(ab) if a != "NONE"]

        eggs = re.findall(r"EGG_GROUP_(\w+)", field(si, "eggGroups"))
        eggs = [EGG_GROUPS[e] for e in dict.fromkeys(eggs)]

        # Wild held items: 50% common, 5% rare; the same item in both slots means always held.
        common, rare = (field(si, f).removeprefix("ITEM_") for f in ("itemCommon", "itemRare"))
        if common != "NONE" and common == rare:
            held = [{"item": items[common], "chance": 100}]
        else:
            held = [{"item": items[i], "chance": c} for i, c in ((common, 50), (rare, 5)) if i != "NONE"]

        growth_name, growth_exp = GROWTH_RATES[field(si, "growthRate").removeprefix("GROWTH_")]
        height, weight = int(field(de, "height")), int(field(de, "weight"))
        desc_var = field(de, "description")

        detail = {
            "id": num,
            "name": title(names[name]),
            "category": clean_text(field(de, "categoryName").strip('_()"')),
            "types": types,
            "flavor": {"firered": clean_text(text_fr[desc_var]), "leafgreen": clean_text(text_lg[desc_var])},
            "height": {"m": height / 10, "imperial": height_imperial(height)},
            "weight": {"kg": weight / 10, "imperial": weight_imperial(weight)},
            "abilities": ab,
            "stats": {label: int(field(si, f"base{key}")) for key, label in STATS},
            "evYield": {label: int(field(si, f"evYield_{key}")) for key, label in STATS
                        if int(field(si, f"evYield_{key}"))},
            "catchRate": int(field(si, "catchRate")),
            "expYield": int(field(si, "expYield")),
            "friendship": int(field(si, "friendship")),
            "growthRate": {"name": growth_name, "expAt100": growth_exp},
            "femalePercent": gender(field(si, "genderRatio")),
            "eggGroups": eggs,
            "eggCycles": int(field(si, "eggCycles")),
            "heldItems": held,
            "safariFleeRate": int(field(si, "safariZoneFleeRate")),
            "evolution": evolution_tree(name, evos, pre, dex_num),
            "moves": {
                "levelUp": [[lv, slug(mv)] for lv, mv in learned[name]["level"]],
                "tmhm": [[label, slug(mv)] for label, mv in learned[name]["tm"]],
                "tutor": [[slug(mv), note] for mv, note in learned[name]["tutor"]],
                "egg": [slug(mv) for mv in learned[name]["egg"]],
            },
        }
        ls = learned[name]
        for lv, mv in ls["level"]:
            learners[slug(mv)]["levelUp"].append([num, lv])
        for label, mv in ls["tm"]:
            learners[slug(mv)]["tmhm"].append([num, label])
        for mv, _ in ls["tutor"]:
            learners[slug(mv)]["tutor"].append(num)
        for mv in ls["egg"]:
            learners[slug(mv)]["egg"].append(num)
        out = ROOT / f"data/pokemon/{num:03}.json"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(detail, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

        grid.append({"id": num, "name": detail["name"], "types": types, "kanto": num <= 151})
        matchups["species"].append({
            "id": num,
            "atk": detail["stats"]["Attack"],
            "spa": detail["stats"]["Sp. Atk"],
            "moves": best_moves_by_type(learned[name], move_data),
        })

    out = ROOT / "data/pokemon.json"
    out.write_text(json.dumps(grid, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    out = ROOT / "data/moves.json"
    public = {m["id"]: {k: v for k, v in m.items() if not k.startswith("_")} for m in move_data.values()}
    out.write_text(json.dumps(public, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    out = ROOT / "data/move-learners.json"
    out.write_text(json.dumps(learners, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    out = ROOT / "data/matchups.json"
    out.write_text(json.dumps(matchups, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Wrote {len(grid)} species")


if __name__ == "__main__":
    main()
