#!/usr/bin/env python3
"""Extract FireRed/LeafGreen Pokédex data from a pret/pokefirered checkout.

Usage:
    python3 scripts/build_data.py /path/to/pokefirered

Writes:
    data/pokemon.json         species list for the grid, National Dex order
    data/pokemon/NNN.json     per-species details for the detail page
    data/base-stats.json      base stats and abilities, for a saved Pokémon's stats
    data/matchups.json        type chart + each species' best damaging move per type
    data/moves.json           every move's details
    data/areas.json           every place with wild Pokémon or gifts/trades, and what's there
    data/move-learners.json   which species learn each move, and how
    data/save-meta.json       game numbers and tables for reading a save file in the browser
    images/areas/<Map>.png    each map drawn whole; images/npcs/<gfx>.png trainers' sprites
    sprites/front/NNN.png     front sprites, normal palette
    sprites/shiny/NNN.png     front sprites, shiny palette
    images/maps/<key>.png     the Kanto and Sevii Islands region maps

Requires Pillow (pip install pillow).
"""
import json
from collections import defaultdict
import re
import sys
from pathlib import Path

from PIL import Image

import json_out
from map_data import map_contents, script_labels, trainers_info
from map_render import MapRenderer
from save_meta import defines, save_meta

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
    "UP-GRADE": "Up-Grade", "KING'S ROCK": "King's Rock", "TEACHY TV": "Teachy TV",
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
    s = re.sub(r"\b[A-Z][A-Z']+\b", lambda m: recase(m.group(0)), s)
    return re.sub(r"\s+", " ", s).strip()


def field_moves(src: Path) -> dict[str, str]:
    """Moves you can use outside battle, from the party menu: {"CUT": "Cut a tree or grass."}."""
    menu, strings = read(src, "src/data/party_menu.h"), c_strings(read(src, "src/strings.c"))
    usable = re.findall(r"\bMOVE_(\w+)", re.search(r"sFieldMoves\[\] =\s*\{(.*?)\};", menu, re.S)[1])
    text = dict(re.findall(r"\[FIELD_MOVE_(\w+)\]\s*=\s*(gText_\w+)",
                           re.search(r"sFieldMoveDescriptionTable\[\] =\s*\{(.*?)\};", menu, re.S)[1]))
    return {mv: clean_text(strings[text[mv]]) for mv in usable if mv in text}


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
HALF_POWER_EFFECTS = {"RECHARGE", "SOLAR_BEAM", "SKY_ATTACK", "RAZOR_WIND", "SKULL_BASH", "FOCUS_PUNCH", "SEMI_INVULNERABLE"}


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
            # The other move flags, from include/constants/pokemon.h.
            "protect": "FLAG_PROTECT_AFFECTED" in field(b, "flags"),
            "magicCoat": "FLAG_MAGIC_COAT_AFFECTED" in field(b, "flags"),
            "snatch": "FLAG_SNATCH_AFFECTED" in field(b, "flags"),
            "mirrorMove": "FLAG_MIRROR_MOVE_AFFECTED" in field(b, "flags"),
            "kingsRock": "FLAG_KINGS_ROCK_AFFECTED" in field(b, "flags"),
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


# Mew, Celebi and Jirachi: only ever given out at events or on bonus discs (not in the game data).
EVENT_ONLY = {151, 251, 385}
LEGENDARIES = {144, 145, 146, 150, 151, 243, 244, 245, 249, 250, 251, *range(377, 387)}


def evolves_further(tree: dict, num: int) -> bool:
    """Whether species num has an evolution in this evolution tree."""
    if tree["id"] == num:
        return bool(tree["next"])
    return any(evolves_further(t, num) for t in tree["next"])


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


def base_stats_entry(detail: dict) -> dict:
    """What the My save page needs to work out a Pokémon's stats: base stats in the order
    HP, Attack, Defense, Sp. Atk, Sp. Def, Speed, and its abilities in slot order."""
    order = ["HP", "Attack", "Defense", "Sp. Atk", "Sp. Def", "Speed"]
    return {"stats": [detail["stats"][k] for k in order], "abilities": [a["name"] for a in detail["abilities"]]}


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


# Wild encounter slots: one table per (map, version) in wild_encounters.json.
ENCOUNTER_METHODS = {  # field -> [(method, slot indexes or None for all)]
    "land_mons": [("Walking", None)],
    "water_mons": [("Surfing", None)],
    "rock_smash_mons": [("Rock Smash", None)],
    "fishing_mons": [("Old Rod", [0, 1]), ("Good Rod", [2, 3, 4]), ("Super Rod", [5, 6, 7, 8, 9])],
}

# Pokémon you get once, from scripts rather than encounter tables. Checked by hand against
# data/maps/*/scripts.inc (givemon, giveegg, setwildbattle, seteventmon), src/roamer.c and
# src/data/ingame_trades.h. (species, kind, place, level, versions, note)
BOTH, FR, LG = ["FR", "LG"], ["FR"], ["LG"]
SPECIAL = [
    *[(sp, "Gift", "Pallet Town, Professor Oak's Lab", 5, BOTH, "Pick one of Bulbasaur, Charmander and Squirtle")
      for sp in ("BULBASAUR", "CHARMANDER", "SQUIRTLE")],
    ("MAGIKARP", "Buy", "Route 4, Pokémon Center", 5, BOTH, "A man sells it for ₽500"),
    ("EEVEE", "Gift", "Celadon City, Condominiums roof", 25, BOTH, None),
    *[(sp, "Gift", "Saffron City, Fighting Dojo", 25, BOTH, "Pick one of Hitmonlee and Hitmonchan")
      for sp in ("HITMONLEE", "HITMONCHAN")],
    ("LAPRAS", "Gift", "Silph Co. 7F", 25, BOTH, None),
    ("OMANYTE", "Gift", "Cinnabar Island, Pokémon Lab", 5, BOTH, "Revived from the Helix Fossil (Mt. Moon: pick it or the Dome Fossil)"),
    ("KABUTO", "Gift", "Cinnabar Island, Pokémon Lab", 5, BOTH, "Revived from the Dome Fossil (Mt. Moon: pick it or the Helix Fossil)"),
    ("AERODACTYL", "Gift", "Cinnabar Island, Pokémon Lab", 5, BOTH, "Revived from the Old Amber (Pewter City Museum)"),
    ("TOGEPI", "Egg", "Five Island, Water Labyrinth", 5, BOTH, "An egg from the Day Care man's friend; hatches at Lv. 5"),
    ("ABRA", "Prize", "Celadon City, Game Corner", 9, FR, "180 coins"),
    ("ABRA", "Prize", "Celadon City, Game Corner", 7, LG, "120 coins"),
    ("CLEFAIRY", "Prize", "Celadon City, Game Corner", 8, FR, "500 coins"),
    ("CLEFAIRY", "Prize", "Celadon City, Game Corner", 12, LG, "750 coins"),
    ("DRATINI", "Prize", "Celadon City, Game Corner", 18, FR, "2,800 coins"),
    ("DRATINI", "Prize", "Celadon City, Game Corner", 24, LG, "4,600 coins"),
    ("SCYTHER", "Prize", "Celadon City, Game Corner", 25, FR, "5,500 coins"),
    ("PINSIR", "Prize", "Celadon City, Game Corner", 18, LG, "2,500 coins"),
    ("PORYGON", "Prize", "Celadon City, Game Corner", 26, FR, "9,999 coins"),
    ("PORYGON", "Prize", "Celadon City, Game Corner", 18, LG, "6,500 coins"),
    ("SNORLAX", "Battle", "Route 12", 30, BOTH, "Asleep on the road: wake it with the Poké Flute"),
    ("SNORLAX", "Battle", "Route 16", 30, BOTH, "Asleep on the road: wake it with the Poké Flute"),
    ("ELECTRODE", "Battle", "Power Plant", 34, BOTH, "Two of them, posing as items"),
    ("ZAPDOS", "Battle", "Power Plant", 50, BOTH, None),
    ("ARTICUNO", "Battle", "Seafoam Islands B4F", 50, BOTH, None),
    ("MOLTRES", "Battle", "Mt. Ember, summit", 50, BOTH, None),
    ("MEWTWO", "Battle", "Cerulean Cave B1F", 70, BOTH, None),
    ("HYPNO", "Battle", "Three Island, Berry Forest", 30, BOTH, "After it kidnaps Lostelle"),
    ("RAIKOU", "Roaming", "Kanto routes", 50, BOTH, "Roams once you have the National Pokédex, if you chose Squirtle"),
    ("ENTEI", "Roaming", "Kanto routes", 50, BOTH, "Roams once you have the National Pokédex, if you chose Bulbasaur"),
    ("SUICUNE", "Roaming", "Kanto routes", 50, BOTH, "Roams once you have the National Pokédex, if you chose Charmander"),
    ("LUGIA", "Event", "Navel Rock", 70, BOTH, "Needs the MysticTicket, which was only given at events"),
    ("HO_OH", "Event", "Navel Rock", 70, BOTH, "Needs the MysticTicket, which was only given at events"),
    ("DEOXYS", "Event", "Birth Island", 30, BOTH, "Needs the AuroraTicket, which was only given at events"),
    ("MR_MIME", "Trade", "Route 2, house", None, BOTH, "For an Abra"),
    ("JYNX", "Trade", "Cerulean City, house", None, BOTH, "For a Poliwhirl"),
    ("NIDORAN_F", "Trade", "Underground Path, Route 5 entrance", None, FR, "For a Nidoran♂"),
    ("NIDORAN_M", "Trade", "Underground Path, Route 5 entrance", None, LG, "For a Nidoran♀"),
    ("FARFETCHD", "Trade", "Vermilion City, house", None, BOTH, "For a Spearow"),
    ("NIDORINA", "Trade", "Route 11 gate, 2F", None, FR, "For a Nidorino"),
    ("NIDORINO", "Trade", "Route 11 gate, 2F", None, LG, "For a Nidorina"),
    ("LICKITUNG", "Trade", "Route 18 gate, 2F", None, FR, "For a Golduck"),
    ("LICKITUNG", "Trade", "Route 18 gate, 2F", None, LG, "For a Slowbro"),
    ("ELECTRODE", "Trade", "Cinnabar Island, Pokémon Lab", None, BOTH, "For a Raichu"),
    ("TANGELA", "Trade", "Cinnabar Island, Pokémon Lab", None, BOTH, "For a Venonat"),
    ("SEEL", "Trade", "Cinnabar Island, Pokémon Lab", None, BOTH, "For a Ponyta"),
]

# Where each SPECIAL Pokémon is on the maps: (place as in SPECIAL, species or None for everything there, map,
# the person, ball or Pokémon in its map.json, the flag set once it's received, traded or fought there).
# The person or thing is named by its script's end (EventScript_<name>), or by its graphics when it has no
# script. Prizes have no flag: you can buy them again and again. Only the roaming beasts have no spot.
SPOTS = [
    ("Pallet Town, Professor Oak's Lab", "BULBASAUR", "PalletTown_ProfessorOaksLab", "BulbasaurBall", "FLAG_SYS_POKEMON_GET"),
    ("Pallet Town, Professor Oak's Lab", "CHARMANDER", "PalletTown_ProfessorOaksLab", "CharmanderBall", "FLAG_SYS_POKEMON_GET"),
    ("Pallet Town, Professor Oak's Lab", "SQUIRTLE", "PalletTown_ProfessorOaksLab", "SquirtleBall", "FLAG_SYS_POKEMON_GET"),
    ("Route 4, Pokémon Center", None, "Route4_PokemonCenter_1F", "MagikarpSalesman", "FLAG_BOUGHT_MAGIKARP"),
    ("Celadon City, Condominiums roof", None, "CeladonCity_Condominiums_RoofRoom", "EeveeBall", "FLAG_GOT_EEVEE"),
    ("Celadon City, Game Corner", None, "CeladonCity_GameCorner_PrizeRoom", "PrizeClerkMons", None),
    ("Saffron City, Fighting Dojo", "HITMONLEE", "SaffronCity_Dojo", "HitmonleeBall", "FLAG_GOT_HITMON_FROM_DOJO"),
    ("Saffron City, Fighting Dojo", "HITMONCHAN", "SaffronCity_Dojo", "HitmonchanBall", "FLAG_GOT_HITMON_FROM_DOJO"),
    ("Silph Co. 7F", None, "SilphCo_7F", "LaprasGuy", "FLAG_GOT_LAPRAS_FROM_SILPH"),
    ("Cinnabar Island, Pokémon Lab", "OMANYTE", "CinnabarIsland_PokemonLab_ExperimentRoom", "FossilScientist", "FLAG_REVIVED_HELIX"),
    ("Cinnabar Island, Pokémon Lab", "KABUTO", "CinnabarIsland_PokemonLab_ExperimentRoom", "FossilScientist", "FLAG_REVIVED_DOME"),
    ("Cinnabar Island, Pokémon Lab", "AERODACTYL", "CinnabarIsland_PokemonLab_ExperimentRoom", "FossilScientist", "FLAG_REVIVED_AMBER"),
    ("Cinnabar Island, Pokémon Lab", "SEEL", "CinnabarIsland_PokemonLab_ExperimentRoom", "Garett", "FLAG_DID_SEELOR_TRADE"),
    ("Cinnabar Island, Pokémon Lab", "ELECTRODE", "CinnabarIsland_PokemonLab_Lounge", "Clifton", "FLAG_DID_ESPHERE_TRADE"),
    ("Cinnabar Island, Pokémon Lab", "TANGELA", "CinnabarIsland_PokemonLab_Lounge", "Norma", "FLAG_DID_TANGENY_TRADE"),
    ("Five Island, Water Labyrinth", None, "FiveIsland_WaterLabyrinth", "EggGentleman", "FLAG_GOT_TOGEPI_EGG"),
    ("Route 12", None, "Route12", "Snorlax", "FLAG_HIDE_ROUTE_12_SNORLAX"),
    ("Route 16", None, "Route16", "Snorlax", "FLAG_HIDE_ROUTE_16_SNORLAX"),
    ("Power Plant", "ELECTRODE", "PowerPlant", "Electrode1", "FLAG_FOUGHT_POWER_PLANT_ELECTRODE_1"),
    ("Power Plant", "ELECTRODE", "PowerPlant", "Electrode2", "FLAG_FOUGHT_POWER_PLANT_ELECTRODE_2"),
    ("Power Plant", "ZAPDOS", "PowerPlant", "Zapdos", "FLAG_FOUGHT_ZAPDOS"),
    ("Seafoam Islands B4F", None, "SeafoamIslands_B4F", "Articuno", "FLAG_FOUGHT_ARTICUNO"),
    ("Mt. Ember, summit", None, "MtEmber_Summit", "Moltres", "FLAG_FOUGHT_MOLTRES"),
    ("Cerulean Cave B1F", None, "CeruleanCave_B1F", "Mewtwo", "FLAG_FOUGHT_MEWTWO"),
    ("Three Island, Berry Forest", None, "ThreeIsland_BerryForest", "Lostelle", "FLAG_RESCUED_LOSTELLE"),  # it attacks when you talk to her
    ("Navel Rock", "LUGIA", "NavelRock_Base", "Lugia", "FLAG_FOUGHT_LUGIA"),
    ("Navel Rock", "HO_OH", "NavelRock_Summit", "OBJ_EVENT_GFX_HO_OH", "FLAG_FOUGHT_HO_OH"),
    ("Birth Island", None, "BirthIsland_Exterior", "Triangle", "FLAG_FOUGHT_DEOXYS"),  # it comes out of the triangle
    ("Route 2, house", None, "Route2_House", "Reyley", "FLAG_DID_MIMIEN_TRADE"),
    ("Cerulean City, house", None, "CeruleanCity_House3", "Dontae", "FLAG_DID_ZYNX_TRADE"),
    ("Underground Path, Route 5 entrance", None, "UndergroundPath_NorthEntrance", "Saige", "FLAG_DID_MS_NIDO_TRADE"),
    ("Vermilion City, house", None, "VermilionCity_House2", "Elyssa", "FLAG_DID_CH_DING_TRADE"),
    ("Route 11 gate, 2F", None, "Route11_EastEntrance_2F", "Turner", "FLAG_DID_NINA_TRADE"),
    ("Route 18 gate, 2F", None, "Route18_EastEntrance_2F", "Haden", "FLAG_DID_MARC_TRADE"),
]
# Maps drawn for these spots though nothing else is there: theirs, and the lab's hallway, which joins its rooms.
SPOT_MAPS = {m for _, _, m, _, _ in SPOTS} | {"CinnabarIsland_PokemonLab_Entrance"}

# Breeding these gives the second stage: Azurill and Wynaut need the Sea/Lax Incense,
# which can't be found in FireRed/LeafGreen.
INCENSE_BABIES = {"AZURILL", "WYNAUT"}


ISLANDS = ["One", "Two", "Three", "Four", "Five", "Six", "Seven"]


def place_names(src: Path) -> tuple[dict[str, tuple[str, str]], dict[str, int], dict[str, str]]:
    """MAP_* -> (location, area), location -> region-map order, and Sevii location -> island,
    from map.json files."""
    sections = json.loads(read(src, "src/data/region_map/region_map_sections.json"))["map_sections"]
    sec_name = {s["id"]: clean_text(s["name"]) for s in sections if "name" in s}
    order = {sec_name[s["id"]]: i for i, s in enumerate(sections) if "name" in s}
    out, island = {}, {"Mt. Ember": "One Island"}  # Mt. Ember's maps aren't named after the island
    for f in (src / "data/maps").glob("*/map.json"):
        m = json.loads(f.read_text(encoding="utf-8"))
        loc = sec_name.get(m.get("region_map_section"), m["name"])
        isl = re.match(r"(%s)Island(?:_|$)" % "|".join(ISLANDS), m["name"])
        if isl:
            island.setdefault(loc, f"{isl.group(1)} Island")
        squashed = re.sub(r"[^a-z0-9]", "", loc.lower().replace("é", "e"))
        parts = m["name"].split("_")
        rest = []
        for i, part in enumerate(parts):
            if part.lower() == squashed:
                rest = parts[i + 1:]
        area = " ".join(re.sub(r"(?<=[a-z])(?=[A-Z0-9])", " ", p) for p in rest)
        out[m["id"]] = (loc, area)
    return out, order, island


def area_slug(name: str) -> str:
    """'Pokémon Mansion' -> 'pokemon-mansion', "Diglett's Cave" -> 'digletts-cave'."""
    return re.sub(r"[^a-z0-9]+", "-", name.lower().replace("é", "e").replace("'", "")).strip("-")


def natural(a: str):
    return [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", a)]


def wild_encounters(src: Path):
    """SPECIES -> [{place, area, areas, method, levels, chance, versions}] from wild_encounters.json,
    plus the raw rows {(sp, loc, area, method, lo, hi, chance): versions} for the area pages
    and each location's region-map order."""
    group = json.loads(read(src, "src/data/wild_encounters.json"))["wild_encounter_groups"][0]
    rates = {f["type"]: f["encounter_rates"] for f in group["fields"]}
    places, order, island = place_names(src)
    rows: dict[tuple, dict] = {}
    all_areas: dict[str, set] = {}
    for enc in group["encounters"]:
        label = enc["base_label"]
        # Altering Cave's other tables need a Mystery Gift that was never released; only Zubat appears.
        if re.search(r"AlteringCave_\d", label):
            continue
        version = "FR" if label.endswith("_FireRed") else "LG"
        loc, area = places[enc["map"]]
        all_areas.setdefault(loc, set()).add(area)
        for fld, methods in ENCOUNTER_METHODS.items():
            if fld not in enc:
                continue
            mons = enc[fld]["mons"]
            for method, slots in methods:
                per: dict[str, list] = {}
                for i in slots or range(len(mons)):
                    mon = mons[i]
                    sp = mon["species"].removeprefix("SPECIES_")
                    e = per.setdefault(sp, [0, 100, 0])
                    e[0] += rates[fld][i]
                    e[1] = min(e[1], mon["min_level"])
                    e[2] = max(e[2], mon["max_level"])
                for sp, (chance, lo, hi) in per.items():
                    key = (sp, loc, area, method, lo, hi, chance)
                    rows.setdefault(key, set()).add(version)
    # Merge identical rows: first across versions (above), then across areas of one location.
    merged: dict[tuple, dict] = {}
    for (sp, loc, area, method, lo, hi, chance), versions in rows.items():
        v = sorted(versions)
        key = (sp, loc, method, lo, hi, chance, tuple(v))
        r = merged.setdefault(key, {"place": loc, "area": area_slug(loc), "areas": [], "method": method,
                                    "levels": [lo, hi], "chance": chance, "versions": v})
        if area:
            r["areas"].append(area)
    method_order = [m for ms in ENCOUNTER_METHODS.values() for m, _ in ms]
    out: dict[str, list[dict]] = {}
    for key, r in merged.items():
        if set(r["areas"]) == all_areas[r["place"]]:
            r["areas"] = []  # every floor/room of the place
        r["areas"].sort(key=natural)
        out.setdefault(key[0], []).append(r)
    for rs in out.values():
        rs.sort(key=lambda r: (order.get(r["place"], 999), r["place"], method_order.index(r["method"]),
                               -r["chance"], r["versions"]))
    return out, rows, order, island


# Places in SPECIAL whose wording doesn't start with the region-map name.
SPECIAL_AREAS = {"Five Island, Water Labyrinth": "Water Labyrinth", "Three Island, Berry Forest": "Berry Forest"}
EVENT_ISLANDS = {"Navel Rock", "Birth Island"}


def special_area(place: str, names: set[str]):
    """The region-map location a SPECIAL place is in: its longest matching name prefix."""
    if place in SPECIAL_AREAS:
        return SPECIAL_AREAS[place]
    hits = [n for n in names if place == n or place.startswith(n + ",") or place.startswith(n + " ")]
    return max(hits, key=len) if hits else None


# Areas in the order the story reaches them, by chapter. Optional places sit where they
# first become reachable.
STORY = [
    ("Pallet Town to the Boulder Badge (Pewter City)", ["Pallet Town", "Route 1", "Viridian City", "Route 22", "Route 2",
                                          "Viridian Forest", "Pewter City"]),
    ("To the Cascade Badge (Cerulean City)", ["Route 3", "Mt. Moon", "Route 4", "Cerulean City", "Route 24", "Route 25"]),
    ("To the Thunder Badge (Vermilion City)", ["Route 5", "Underground Path", "Route 6", "Vermilion City", "S.S. Anne", "Route 11",
                              "Diglett's Cave"]),
    ("To the Rainbow Badge (Celadon City)", ["Route 9", "Route 10", "Rock Tunnel", "Lavender Town", "Route 8", "Route 7", "Celadon City"]),
    ("To the Soul Badge (Fuchsia City)", ["Rocket Hideout", "Pokémon Tower", "Route 12", "Route 13", "Route 14", "Route 15", "Route 16", "Route 17",
                           "Route 18", "Fuchsia City", "Safari Zone"]),
    ("To the Marsh Badge (Saffron City)", ["Saffron City", "Silph Co."]),
    ("To the Volcano Badge (Cinnabar Island)", ["Power Plant", "Route 19", "Route 20", "Seafoam Islands", "Route 21",
                              "Cinnabar Island", "Pokémon Mansion"]),
    ("Sevii Islands 1–3", ["One Island", "Kindle Road", "Ember Spa", "Treasure Beach", "Mt. Ember", "Two Island",
                           "Cape Brink", "Three Island", "Bond Bridge", "Three Isle Port", "Three Isle Path",
                           "Berry Forest"]),
    ("To the Pokémon League", ["Route 23", "Victory Road", "Indigo Plateau", "Pokémon League"]),
    ("After the League: Sevii Islands 4–7", [
        "Four Island", "Icefall Cave", "Five Island", "Five Isle Meadow", "Memorial Pillar", "Water Labyrinth",
        "Resort Gorgeous", "Lost Cave", "Rocket Warehouse", "Six Island", "Outcast Island", "Water Path", "Ruin Valley",
        "Dotted Hole", "Green Path", "Pattern Bush", "Altering Cave", "Seven Island", "Canyon Entrance", "Sevault Canyon",
        "Tanoby Key", "Tanoby Ruins", "Monean Chamber", "Liptoo Chamber",
        "Weepth Chamber", "Dilford Chamber", "Scufib Chamber", "Rixy Chamber", "Viapois Chamber", "Trainer Tower"]),
    ("After the League: Kanto", ["Cerulean Cave"]),
    ("Event islands", ["Navel Rock", "Birth Island"]),
]

# The region maps: graphics/region_map/<key>.bin drawn with region_map.png, and the matching
# layout of map sections (22x15 cells of 8px; the grid starts at (32, 32) on the screen).
REGION_MAPS = {"kanto": "Kanto", "sevii_123": "Islands 1–3", "sevii_45": "Islands 4–5", "sevii_67": "Islands 6–7"}
MAP_CROP = (24, 16, 216, 160)  # the map itself, without the top bar and side borders
# Map sections that aren't on any region map, drawn at the place they belong to.
MAP_SECTION_ALIASES = {f"{c}_CHAMBER": "TANOBY_CHAMBERS" for c in
                       ("MONEAN", "LIPTOO", "WEEPTH", "DILFORD", "SCUFIB", "RIXY", "VIAPOIS")}


def region_maps(src: Path) -> dict[str, tuple[str, list]]:
    """Write images/maps/<key>.png; return MAPSEC_* -> (map key, [[x, y], ...] grid cells)."""
    gdir = src / "graphics/region_map"
    pal = load_jasc(gdir / "region_map.pal")
    tiles = Image.open(gdir / "region_map.png")
    tp, tw, th = tiles.load(), tiles.size[0] // 8, tiles.size[1]
    cells: dict[str, tuple[str, list]] = {}
    for key in REGION_MAPS:
        data = (gdir / f"{key}.bin").read_bytes()
        img = Image.new("RGB", (240, 160))
        px = img.load()
        for i in range(len(data) // 2):
            e = data[2 * i] | data[2 * i + 1] << 8
            t, hf, vf, pn = e & 0x3FF, e >> 10 & 1, e >> 11 & 1, e >> 12
            sx, sy, tx, ty = t % tw * 8, t // tw * 8, i % 30 * 8, i // 30 * 8
            for y in range(8):
                for x in range(8):
                    xx, yy = (7 - x if hf else x), (7 - y if vf else y)
                    if sy + yy < th:
                        c = (pn * 16 + (tp[sx + xx, sy + yy] & 15)) * 3
                        px[tx + x, ty + y] = tuple(pal[c:c + 3])
        img = img.crop(MAP_CROP)
        # Paint the "switch map" button over with the sea next to it.
        img.paste(img.crop((157, 117, 171, 131)), (173, 117))
        out = ROOT / f"images/maps/{key}.png"
        out.parent.mkdir(parents=True, exist_ok=True)
        img.save(out, optimize=True)
        layout = read(src, f"src/data/region_map/region_map_layout_{key}.h")
        for layer in re.findall(r"\[LAYER_\w+\]\s*=\s*\{(.*?)\n    \}", layout, re.S):
            for y, row in enumerate(re.findall(r"\{([^{}]*)\}", layer)):
                for x, sec in enumerate(re.findall(r"MAPSEC_(\w+)", row)):
                    if sec != "NONE":
                        k, cs = cells.setdefault(sec, (key, []))
                        if [x, y] not in cs:
                            cs.append([x, y])
    for sec, target in MAP_SECTION_ALIASES.items():
        cells[sec] = cells[target]
    return cells


def special_spots(src: Path, flags: dict) -> dict[tuple, list[dict]]:
    """(place, species or None) -> where SPOTS puts it: [{map, x, y, flag?}], with the tile from the map's
    map.json and the flag's number. Fails if the map has no such object or its scripts never set the flag."""
    out: dict[tuple, list[dict]] = {}
    for place, sp, map_name, who, flag in SPOTS:
        d = src / "data/maps" / map_name
        objects = json.loads((d / "map.json").read_text(encoding="utf-8"))["object_events"]
        hits = [o for o in objects if o.get("graphics_id") == who or str(o.get("script")).endswith(f"_EventScript_{who}")]
        if len(hits) != 1:
            raise ValueError(f"{map_name}: {len(hits)} objects for {who}")
        if flag and not re.search(rf"^\s*setflag\s+{flag}\b", (d / "scripts.inc").read_text(encoding="utf-8"), re.M):
            raise ValueError(f"{map_name} never sets {flag}")
        out.setdefault((place, sp), []).append(
            {"map": map_name, "x": hits[0]["x"], "y": hits[0]["y"], **({"flag": flags[flag]} if flag else {})})
    return out


def areas_data(rows, order, island, special, dex_num, map_cells, floors, spots) -> list[dict]:
    """Every location with wild Pokémon, a special encounter or a map worth showing, in story
    order (STORY), with where it is on the region map. `floors` is location -> its maps,
    `spots` is special_spots()."""
    locs: dict[str, dict] = {}

    def loc(name):
        if name not in locs:
            region = "Event islands" if name in EVENT_ISLANDS else "Sevii Islands" if name in island else "Kanto"
            locs[name] = {"id": area_slug(name), "name": name, "region": region, "island": island.get(name),
                          "areas": {}, "special": [], "mons": []}
        return locs[name]

    merged: dict[tuple, list] = {}
    for (sp, place, area, method, lo, hi, chance), versions in rows.items():
        merged.setdefault((place, area, method, sp, lo, hi, chance), set()).update(versions)
    method_order = [m for ms in ENCOUNTER_METHODS.values() for m, _ in ms]
    for (place, area, method, sp, lo, hi, chance), versions in merged.items():
        tables = loc(place)["areas"].setdefault(area, {})
        tables.setdefault(method, []).append(
            {"id": dex_num[sp], "levels": [lo, hi], "chance": chance, "versions": sorted(versions)})

    for name in floors:
        loc(name)

    names = set(order) | set(locs)
    for sp, entries in special.items():
        for e in entries:
            name = special_area(e["place"], names)
            e["area"] = area_slug(name) if name else None
            if name:
                at = spots.get((e["place"], sp)) or spots.get((e["place"], None))
                if not at:
                    raise ValueError(f"add {sp} at {e['place']} to SPOTS")
                loc(name)["special"].append({"id": dex_num[sp], **{k: v for k, v in e.items() if k != "area"}, "spots": at})

    out = []
    story = [(chapter, name) for chapter, names in STORY for name in names]
    missing = set(locs) - {n for _, n in story}
    if missing:
        raise ValueError(f"add these areas to STORY: {sorted(missing)}")
    for chapter, name in story:
        if name not in locs:
            continue  # nothing to catch or receive there
        L = locs[name]
        L["chapter"] = chapter
        L["map"] = map_cells.get(name)
        tables = L["areas"]
        L["areas"] = []
        for fl in sorted(floors.get(name, []), key=lambda f: (f["name"] != "", natural(f["name"]))):
            t = tables.pop(fl["name"], {})
            fl["methods"] = [
                {"method": m, "mons": sorted(t[m], key=lambda r: (-r["chance"], r["versions"], r["id"]))}
                for m in sorted(t, key=method_order.index)]
            L["areas"].append(fl)
        if tables:
            raise ValueError(f"{name}: encounter areas without a map: {sorted(tables)}")
        seen = dict.fromkeys(
            [r["id"] for a in L["areas"] for m in a["methods"] for r in m["mons"]] + [e["id"] for e in L["special"]])
        L["mons"] = list(seen)
        out.append(L)
    return out


def special_encounters() -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = {}
    for sp, kind, place, level, versions, note in SPECIAL:
        out.setdefault(sp, []).append({"kind": kind, "place": place, "level": level,
                                       "versions": versions, "note": note})
    return out


def other_ways(order, wild, special, evos, pre, egg_groups) -> dict[str, dict]:
    """For species with no encounter: how to get one by evolving or breeding, if at all."""
    have = {sp for sp in order if sp in wild or any(e["kind"] != "Event" for e in special.get(sp, []))}
    edge = {e["to"]: e for es in evos.values() for e in es}
    family: dict[str, list[str]] = {}
    for sp in order:
        root = sp
        while root in pre:
            root = pre[root]
        family.setdefault(root, []).append(sp)
    out: dict[str, dict] = {}
    changed = True
    while changed:
        changed = False
        for sp in order:
            if sp in have:
                continue
            if sp in pre and pre[sp] in have and not (edge[sp]["note"] or "").startswith("Not possible"):
                out[sp] = {"how": "evolve", "from": pre[sp], "via": edge[sp]["how"]}
            else:
                root = sp
                while root in pre:
                    root = pre[root]
                egg = next(s for s in family[root] if pre.get(s) == root) if root in INCENSE_BABIES else root
                parents = [s for s in family[root] if s in have and "Undiscovered" not in egg_groups[s]]
                if sp != egg or not parents:
                    continue
                out[sp] = {"how": "breed", "from": parents}
            have.add(sp)
            changed = True
    return out


def sources(details: dict[int, dict], regions: dict[str, str], version: str) -> dict[int, list[str]]:
    """Every way to get each species within one version ("FR" or "LG"), trading with no other game, for the
    Pokémon tab's "Comes from" filter: "kanto" / "sevii" (caught there, one-off battles included), "gift"
    (gift, egg, sale, prize or in-game trade), "evolve", "tradeevo" (evolves when traded), "breed" and "legendary"
    (battled, roaming or at an event). Empty when that version doesn't have it."""
    out = {n: set() for n in details}
    region_key = {"Kanto": "kanto", "Sevii Islands": "sevii"}
    evolutions, eggs = [], []  # (from, to, way), (egg, its possible parents)
    for n, d in details.items():
        for r in d["where"]["wild"]:
            if version in r["versions"]:
                out[n].add(region_key[regions[r["area"]]])
        for e in d["where"]["special"]:
            if version not in e["versions"]:
                continue
            if e["kind"] in ("Gift", "Egg", "Buy", "Prize", "Trade"):
                out[n].add("gift")
            elif n in LEGENDARIES:
                out[n].add("legendary")
            else:
                out[n].add(region_key[regions[e["area"]]])

        def walk(node):
            """The family's species; collects its evolutions that can happen."""
            ids = [node["id"]]
            for nxt in node["next"]:
                if not nxt.get("note", "").startswith("Not possible"):
                    evolutions.append((node["id"], nxt["id"], "tradeevo" if nxt["how"].startswith("Trade") else "evolve"))
                ids += walk(nxt)
            return ids

        tree = d["evolution"]
        if tree["id"] != n:
            continue  # each family once, from its first stage
        family = walk(tree)
        # An egg holds the family's first stage, or the second without the incense (see INCENSE_BABIES).
        egg = tree["next"][0]["id"] if d["name"].upper() in INCENSE_BABIES else n
        eggs.append((egg, [i for i in family if not {"Undiscovered", "Ditto"} & set(details[i]["eggGroups"])]))
    # Evolving and breeding need a Pokémon this version has, so repeat until nothing new turns up.
    size = -1
    while size != (size := sum(map(len, out.values()))):
        for a, b, way in evolutions:
            if out[a]:
                out[b].add(way)
        for egg, parents in eggs:
            if any(out[i] for i in parents):
                out[egg].add("breed")
    order = ["kanto", "sevii", "gift", "evolve", "tradeevo", "breed", "legendary"]
    return {n: [k for k in order if k in ks] for n, ks in out.items()}


def where(name, wild, special, ways, dex_num) -> dict:
    out = {"wild": wild.get(name, []), "special": special.get(name, [])}
    w = ways.get(name)
    if w and w["how"] == "evolve":
        out["evolve"] = {"from": dex_num[w["from"]], "via": w["via"]}
    elif w:
        out["breed"] = [dex_num[s] for s in w["from"]]
    return out


def shown_item_names(src: Path, items: dict, move_data: dict) -> dict[str, str]:
    """Item names as listed on the site: TMs and HMs are named with their move ("TM26 Earthquake")."""
    shown = dict(items)
    for tm, mv in re.findall(r"\b((?:TM|HM)\d\d)_(\w+)", read(src, "src/data/pokemon/tmhm_learnsets.h")):
        if mv in move_data:
            shown[tm] = f"{tm} {move_data[mv]['name']}"
    return shown


def renewable_hidden_items(src: Path) -> dict[str, int]:
    """Hidden items that come back: flag name -> the percent chance each regrows. After 1,500 steps,
    entering one of these maps regrows each map's rare (10%), uncommon (30%) or common (60%) set."""
    text = read(src, "src/renewable_hidden_items.c")
    out = {}
    for tier, chance in (("rare", 10), ("uncommon", 30), ("common", 60)):
        for body in re.findall(rf"\.{tier}\s*=\s*\{{(.*?)\}}", text, re.S):
            for flag in re.findall(r"HIDDEN_ID\((FLAG_\w+)\)", body):
                out[flag] = out.get(flag, 0) + chance
    return out


def resolve_flags(src: Path, floors: dict, trainers: dict, flags: dict, trainers_start: int) -> None:
    """Flag names -> the numbers the save file stores them under; a trainer's flag is
    TRAINER_FLAGS_START + its number. Flags that aren't real flags (0, unset) are dropped."""
    ids = defines(src, "include/constants/opponents.h", "TRAINER_")
    renew = renewable_hidden_items(src)
    for tid, t in trainers.items():
        t["flag"] = trainers_start + ids[tid]
    for fl in floors.values():
        for floor in fl:
            for o in floor["items"] + floor["gifts"]:
                f = o.pop("flag", None)
                if f in renew:
                    o["renew"] = renew[f]
                if f in flags:
                    o["flag"] = flags[f]
                elif f in ids:  # a gift shown by beating the trainer who gives it
                    o["flag"] = trainers_start + ids[f]


def link_floors(floors: dict, warps: dict) -> None:
    """Number the ways between a location's maps: each floor gets "links": [{x, y, n, to, oneway?}].
    Warps that lead to each other share n (a wide doorway of several warp tiles counts once).
    A one-way warp (a hole you fall through) gets its landing spot's n, with oneway: true.
    n is only an id: the site renumbers them in the order the maps are shown.
    Warps to another spot on the same map (the Saffron Gym's teleport tiles, Silph Co's pads) go in
    the floor's "pads": [{"a": [x, y], "b": [x, y], "oneway"?: true}], each pair once."""
    parent: dict = {}
    def find(a):
        while parent.setdefault(a, a) != a:
            a = parent[a]
        return a
    def target(mid, i):
        w = warps[mid][2][i]
        dest = warps.get(w["dest_map"])
        if dest and dest[0] == warps[mid][0] and str(w["dest_warp_id"]).isdigit() and int(w["dest_warp_id"]) < len(dest[2]):
            return (w["dest_map"], int(w["dest_warp_id"]))
        return None
    oneway = []
    for mid, (loc, _, ws) in warps.items():
        for i in range(len(ws)):
            t = target(mid, i)
            if not t or t[0] == mid:
                continue
            if warps[t[0]][2][t[1]]["dest_map"] == mid:  # the way back leads to this map: a pair
                parent[find((mid, i))] = find(t)
            else:
                oneway.append(((mid, i), t))
                find(t)
    groups: dict = {}
    for node in list(parent):
        groups.setdefault(find(node), []).append(node)
    numbered, count = {}, {}
    for root, g in groups.items():
        if len({m for m, _ in g}) > 1 or any(t in g for _, t in oneway):
            loc = warps[root[0]][0]
            count[loc] = count.get(loc, 0) + 1
            for nd in g:
                numbered[nd] = (count[loc], g)
    for mid, (loc, floor, ws) in warps.items():
        floor["links"] = []
        pads, seen = [], set()
        for i, w in enumerate(ws):
            j = target(mid, i)
            if not j or j[0] != mid or j[1] == i or i in seen:
                continue
            back = ws[j[1]]["dest_map"] == mid and str(ws[j[1]]["dest_warp_id"]) == str(i)
            seen.update((i, j[1]) if back else (i,))
            pads.append({"a": [w["x"], w["y"]], "b": [ws[j[1]]["x"], ws[j[1]]["y"]], **({} if back else {"oneway": True})})
        if pads:
            floor["pads"] = pads
    def add(mid, i, entry):
        floor, w = warps[mid][1], warps[mid][2][i]
        if not any(l["x"] == w["x"] and l["y"] == w["y"] for l in floor["links"]):
            floor["links"].append({"x": w["x"], "y": w["y"], **entry})
    name = lambda m: warps[m][1]["name"] or warps[m][1]["map"]
    for nd, (n, g) in numbered.items():
        to = sorted({name(m) for m, _ in g if m != nd[0]})
        add(*nd, {"n": n, "to": to} if to else {"n": n, "to": [], "landing": True})
    for src, t in oneway:
        if t in numbered:
            add(*src, {"n": numbered[t][0], "to": [name(t[0])], "oneway": True})


# Maps whose walls look like floor; their floors get "walls": [[x, y], ...] (MapRenderer.lookalike_walls).
# Only maps where that's the puzzle: elsewhere the same check finds dark filler and edges nobody walks to.
INVISIBLE_WALLS = {"FuchsiaCity_Gym"}

# Maps with statue switches that open and close barrier gates (the Pokémon Mansion). Every statue flips one
# shared flag; each floor's OnLoad redraws its gates from it with a PressSwitch script, and pressing again
# runs the matching ResetSwitch script, which puts back the map as it is drawn (the flag clear).
SWITCH_GATES = {"PokemonMansion_1F", "PokemonMansion_2F", "PokemonMansion_3F", "PokemonMansion_B1F"}


def switch_gates(mj: dict, labels: dict) -> dict:
    """A switch map's statues and gates: {"switches": [[x, y], ...], "gates": [{x, y, w, h, closed}]}.
    switches are the tiles you press A on (the statue's bg_event). A gate is a run of tiles that one script
    blocks with a barrier and the other leaves open; closed: true when it's shut as the map is drawn (and opens with the switch on),
    false when it's open and the switch shuts it."""
    on_load = next((labels.get(m) for m in re.findall(r"map_script MAP_SCRIPT_ON_LOAD,\s*(\w+)", labels.get(f"{mj['name']}_MapScripts", ""))), "")
    press = re.search(r"call_if_set\s+\w+,\s*(\w+)", on_load or "")
    if not press:
        return {}
    tiles = lambda lab: {(int(x), int(y)): (t, c == "1") for x, y, t, c in
                         re.findall(r"setmetatile\s+(\d+),\s*(\d+),\s*(\w+),\s*(\w+)", labels.get(lab, ""))}
    on, off = tiles(press[1]), tiles(press[1].replace("PressSwitch", "ResetSwitch"))
    gates = []
    for shut, other, closed in ((off, on, True), (on, off, False)):
        # The tiles a gate blocks: a barrier you can't cross with the switch one way, open floor the other way
        # (an upright gate's top half stands in the wall row, a wall either way, so it isn't counted).
        todo = {p for p, (t, solid) in shut.items() if solid and "_Barrier_" in t and p in other and not other[p][1]}
        while todo:
            group, stack = set(), [todo.pop()]
            while stack:
                x, y = stack.pop()
                group.add((x, y))
                for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if n in todo:
                        todo.discard(n)
                        stack.append(n)
            xs, ys = [x for x, _ in group], [y for _, y in group]
            gates.append({"x": min(xs), "y": min(ys), "w": max(xs) - min(xs) + 1, "h": max(ys) - min(ys) + 1, "closed": closed})
    switches = [[b["x"], b["y"]] for b in mj.get("bg_events") or [] if str(b.get("script", "")).endswith("_Statue")]
    gates.sort(key=lambda g: (g["y"], g["x"]))
    return {"switches": sorted(switches, key=lambda p: (p[1], p[0])), "gates": gates} if gates and switches else {}


def map_floors(src: Path, items: dict, move_data: dict, dex_num: dict) -> dict:
    """Render every map worth showing to images/areas/<Map>.png and list what's on it.

    Kept: every outdoor map and cave, and indoor maps with wild Pokémon, items, trainers,
    shops, Game Corner prize counters, gifts, tutors or a Pokémon from SPECIAL. Returns {"floors": location -> [floor], "trainers": id -> info}."""
    places, order, _ = place_names(src)
    group = json.loads(read(src, "src/data/wild_encounters.json"))["wild_encounter_groups"][0]
    wild_maps = {e["map"] for e in group["encounters"]}
    shown_items = shown_item_names(src, items, move_data)
    squashed = {k.replace("_", ""): k for k in move_data}
    tutor_moves = {c: slug(squashed[c.replace("_", "")])
                   for c in set(re.findall(r"MOVETUTOR_(\w+)", read(src, "data/scripts/move_tutors.inc")))
                   if c.replace("_", "") in squashed}
    labels = script_labels(src)
    all_trainers = trainers_info(src, read, clean_text, title)
    renderer = MapRenderer(src)
    floors: dict[str, list] = {}
    warps: dict[str, tuple] = {}  # map id -> (location, its floor, its warps)
    used_trainers, used_gfx = {}, set()
    out_dir = ROOT / "images/areas"
    out_dir.mkdir(parents=True, exist_ok=True)
    for f in sorted(src.glob("data/maps/*/map.json")):
        mj = json.loads(f.read_text(encoding="utf-8"))
        loc, area = places[mj["id"]]
        if loc not in order or mj["name"].startswith("Prototype"):
            continue  # unused maps and link-cable rooms
        if mj["name"].endswith("_Connection"):
            continue  # a stand-in the routes show at their edges (SaffronCity_Connection); nobody walks on it
        c = map_contents(src, mj, labels, all_trainers, shown_items, tutor_moves)
        if mj.get("map_type") == "MAP_TYPE_INDOOR" and mj["id"] not in wild_maps and mj["name"] not in SPOT_MAPS and not any(c.values()):
            continue
        img = renderer.render(mj)
        # Lossless: most maps use under 256 colours, which a palette PNG stores in a third of the size.
        small = img.convert("P", palette=Image.ADAPTIVE, colors=256) if img.getcolors(256) else img
        small.save(out_dir / f"{mj['name']}.png", optimize=True)
        for t in c["trainers"]:
            used_trainers[t["id"]] = all_trainers[t["id"]]
            if t.get("gfx"):
                used_gfx.add(t["gfx"])
        walls = {"walls": renderer.lookalike_walls(mj)} if mj["name"] in INVISIBLE_WALLS else {}
        gates = switch_gates(mj, labels) if mj["name"] in SWITCH_GATES else {}
        floors.setdefault(loc, []).append({"map": mj["name"], "name": area, "w": img.size[0] // 16,
                                           "h": img.size[1] // 16, **c, **walls, **gates})
        warps[mj["id"]] = (loc, floors[loc][-1], mj.get("warp_events") or [])
    link_floors(floors, warps)
    npc_dir = ROOT / "images/npcs"
    npc_dir.mkdir(parents=True, exist_ok=True)
    for gfx in used_gfx:
        sprite = renderer.sprite(gfx)
        if sprite:
            sprite.save(npc_dir / f"{gfx.removeprefix('OBJ_EVENT_GFX_').lower()}.png", optimize=True)
    trainers = {tid: {**t, "party": [[dex_num[sp], lv] for sp, lv in t["party"] if sp in dex_num]}
                for tid, t in used_trainers.items()}
    for tid, t in trainers.items():
        if t["class"] == "Rival":
            t["name"] = ""  # the player names the rival
    # Shop stock with prices: [[name, price]].
    price = {shown_items[i["itemId"].removeprefix("ITEM_")]: i["price"]
             for i in json.loads(read(src, "src/data/items.json"))["items"]
             if i["itemId"].removeprefix("ITEM_") in shown_items}
    for fl in floors.values():
        for floor in fl:
            for shop in floor["shops"]:
                shop["items"] = [[n, price.get(n, 0)] for n in shop["items"]]
            for t in floor["trainers"]:
                t["gfx"] = t["gfx"] and t["gfx"].removeprefix("OBJ_EVENT_GFX_").lower()
            for counter in floor["prizes"]:  # a prize Pokémon by its National Dex number
                for r in counter["prizes"]:
                    if "mon" in r:
                        r["id"] = dex_num[r.pop("mon")]
    return {"floors": floors, "trainers": trainers}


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
    wheres = {}
    evos = evolutions(src, items)
    pre = pre_evolutions(src)
    dex_num = {sp: i for i, sp in enumerate(order, start=1)}
    wild, wild_rows, place_order, island = wild_encounters(src)
    special = special_encounters()
    floors = map_floors(src, items, move_data, dex_num)
    meta, flag_ids = save_meta(src, dex_num, shown_item_names(src, items, move_data),
                               {k: slug(k) for k in move_data},
                               {sp: field(info[sp], "growthRate").removeprefix("GROWTH_") for sp in order})
    resolve_flags(src, floors["floors"], floors["trainers"], flag_ids, meta["flags"]["trainersStart"])
    sec_cells = region_maps(src)
    map_cells: dict[str, dict] = {}  # location name -> {"key", "cells"}; Route 4 has two map sections
    for sec in json.loads(read(src, "src/data/region_map/region_map_sections.json"))["map_sections"]:
        sec_id = sec["id"].removeprefix("MAPSEC_")
        if "name" in sec and sec_id in sec_cells:
            key, cells = sec_cells[sec_id]
            m = map_cells.setdefault(clean_text(sec["name"]), {"key": key, "cells": []})
            m["cells"] += [c for c in cells if c not in m["cells"]]
    places = [{"name": n, **m} for n, m in map_cells.items()]
    # Places the region map has no cell for, shown where you enter them (only on their own page).
    for name, hosts in {"S.S. Anne": ["Vermilion City"], "Silph Co.": ["Saffron City"],
                        "Underground Path": ["Route 5", "Route 6"], "Rocket Hideout": ["Celadon City"],
                        "Pokémon League": ["Indigo Plateau"], "Ember Spa": ["Kindle Road"],
                        "Three Isle Path": ["Three Island"], "Rocket Warehouse": ["Five Isle Meadow"],
                        "Tanoby Key": ["Sevault Canyon"]}.items():
        map_cells[name] = {"key": map_cells[hosts[0]]["key"], "cells": [c for h in hosts for c in map_cells[h]["cells"]]}
    areas = {"maps": [{"key": k, "name": v} for k, v in REGION_MAPS.items()],
             "areas": areas_data(wild_rows, place_order, island, special, dex_num, map_cells, floors["floors"],
                                special_spots(src, flag_ids)),
             "trainers": floors["trainers"],
             "places": places}  # also adds "area" to special entries
    egg_groups = {sp: [EGG_GROUPS[e] for e in re.findall(r"EGG_GROUP_(\w+)", field(info[sp], "eggGroups"))]
                  for sp in order}
    ways = other_ways(order, wild, special, evos, pre, egg_groups)
    learners = {m["id"]: {"levelUp": [], "tmhm": [], "tutor": [], "egg": []} for m in move_data.values()}

    grid = []
    details = {}
    base_stats = {}  # for working out a saved Pokémon's stats in the browser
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
            "where": where(name, wild, special, ways, dex_num),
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
        base_stats[num] = base_stats_entry(detail)
        matchups["species"].append({
            "id": num,
            "atk": detail["stats"]["Attack"],
            "spa": detail["stats"]["Sp. Atk"],
            "moves": best_moves_by_type(learned[name], move_data),
            "final": not detail["evolution"] or not evolves_further(detail["evolution"], num),
            "legendary": num in LEGENDARIES,
        })
        wheres[num] = detail["where"]
        details[num] = detail

    # Obtainable in FireRed/LeafGreen: found, given, bought or traded for in the game, or evolved
    # or bred from a Pokémon that is.
    obtainable = {n for n, w in wheres.items() if w["wild"] or w["special"]}
    while True:
        more = {n for n, w in wheres.items() if n not in obtainable and (
            ("evolve" in w and w["evolve"]["from"] in obtainable) or any(b in obtainable for b in w.get("breed", [])))}
        if not more:
            break
        obtainable |= more
    for s in matchups["species"]:
        s["obtainable"] = s["id"] in obtainable
    regions = {a["id"]: a["region"] for a in areas["areas"]}
    ways_in = {v: sources(details, regions, v) for v in BOTH}
    for g in grid:
        n = g["id"]
        g["from"] = {v: ways_in[v][n] for v in BOTH if ways_in[v][n]}
        if bool(g["from"]) != (n in obtainable):
            raise ValueError(f"{g['name']}: sources {g['from']} don't match obtainable")
        if not g["from"]:
            g["from"] = {"other": ["event" if n in EVENT_ONLY else "rse"]}

    out = ROOT / "data/pokemon.json"
    json_out.write(out, grid)
    out = ROOT / "data/moves.json"
    # rank: the power the Weaknesses section ranks a move by (null: left out), as in best_moves_by_type.
    # hits: average number of hits for multi-hit moves (Triple Kick: 10+20+30 = 6 × its power).
    # field: what the move does outside battle, only on the moves that can be used there.
    field_use = {slug(mv): text for mv, text in field_moves(src).items()}
    public = {m["id"]: {**{k: v for k, v in m.items() if not k.startswith("_")}, "rank": ranking_power(m),
                        **({"hits": HITS[m["_effect"]]} if m["_effect"] in HITS else {}),
                        **({"field": field_use[m["id"]]} if m["id"] in field_use else {})}
              for m in move_data.values()}
    json_out.write(out, public)
    out = ROOT / "data/move-learners.json"
    json_out.write(out, learners)
    out = ROOT / "data/areas.json"
    json_out.write(out, areas)
    out = ROOT / "data/save-meta.json"
    json_out.write(out, meta)
    out = ROOT / "data/base-stats.json"
    json_out.write(out, base_stats)
    out = ROOT / "data/matchups.json"
    json_out.write(out, matchups)
    print(f"Wrote {len(grid)} species")


if __name__ == "__main__":
    main()
