#!/usr/bin/env python3
"""Build data/items.json: every item in FireRed/LeafGreen, what it does and where to get it.

Usage:
    python3 scripts/item_data.py /path/to/pokefirered

Run after build_data.py (it reads data/areas.json, data/pokemon/ and data/moves.json).

What's read from pokefirered:

- src/data/items.json: name, pocket, price, description, hold effect, how it's used, TM/HM move.
- src/data/pokemon/tmhm_learnsets.h: TM/HM numbers -> moves (via build_data.shown_item_names).
- data/maps/CeladonCity_GameCorner_PrizeRoom/scripts.inc: Game Corner prizes and their coin prices.
- data/maps/CeladonCity_DepartmentStore_Roof/scripts.inc: the vending machine, and the TMs the
  thirsty girl trades for a drink.

And from the site's own data: item balls, hidden items, gifts and marts on each map
(data/areas.json), wild Pokémon's held items and evolutions (data/pokemon/).
The hold effect lines (HOLD below) are written by hand from src/battle_util.c and friends.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from build_data import all_moves, export_sprite, clean_text, item_names, read, shown_item_names, slug  # noqa: E402

POCKETS = {
    "POCKET_ITEMS": "Items", "POCKET_KEY_ITEMS": "Key Items", "POCKET_POKE_BALLS": "Poké Balls",
    "POCKET_TM_CASE": "TMs & HMs", "POCKET_BERRY_POUCH": "Berries",
}
# Names the game writes in capitals that title-casing gets wrong.
NAME_FIXES = {"Hp Up": "HP Up", "Pp Up": "PP Up", "Pp Max": "PP Max", "Ss Ticket": "S.S. Ticket",
              "S.s. Ticket": "S.S. Ticket", "Vs Seeker": "VS Seeker", "Tm Case": "TM Case", "Exp. Share": "Exp. Share"}

TYPES = {"BUG": "Bug", "STEEL": "Steel", "GROUND": "Ground", "ROCK": "Rock", "GRASS": "Grass", "DARK": "Dark",
         "FIGHTING": "Fighting", "ELECTRIC": "Electric", "WATER": "Water", "FLYING": "Flying", "POISON": "Poison",
         "ICE": "Ice", "GHOST": "Ghost", "PSYCHIC": "Psychic", "FIRE": "Fire", "DRAGON": "Dragon", "NORMAL": "Normal"}


def hold_text(effect: str, p: int) -> str | None:
    """What a held item does in battle, from its HOLD_EFFECT_* and parameter."""
    e = effect.removeprefix("HOLD_EFFECT_")
    m = re.fullmatch(r"(\w+)_POWER", e)
    if m and m.group(1) in TYPES:
        return f"Boosts the holder's {TYPES[m.group(1)]}-type moves by {p}%."
    flavor = re.fullmatch(r"CONFUSE_(\w+)", e)
    if flavor:
        return (f"Restores 1/{p} of max HP when the holder's HP falls to half or less. Confuses a Pokémon "
                f"whose nature dislikes {flavor.group(1).lower()} food.")
    stat = {"ATTACK_UP": "Attack", "DEFENSE_UP": "Defense", "SPEED_UP": "Speed", "SP_ATTACK_UP": "Sp. Atk",
            "SP_DEFENSE_UP": "Sp. Def"}.get(e)
    if stat:
        return f"Raises {stat} by one stage when the holder's HP falls to 1/{p} or less. Used once."
    cures = {"CURE_PAR": "paralysis", "CURE_SLP": "sleep", "CURE_PSN": "poison", "CURE_BRN": "a burn",
             "CURE_FRZ": "freezing", "CURE_CONFUSION": "confusion", "CURE_STATUS": "any status problem or confusion"}
    if e in cures:
        return f"Cures {cures[e]} on its own. Used once."
    return {
        "RESTORE_HP": f"Restores {p} HP when the holder's HP falls to half or less. Used once.",
        "RESTORE_PP": f"Restores {p} PP to a move that runs out of PP. Used once.",
        "CRITICAL_UP": f"Raises the critical-hit ratio by two stages when HP falls to 1/{p} or less. Used once.",
        "RANDOM_STAT_UP": f"Sharply raises a random stat when HP falls to 1/{p} or less. Used once.",
        "EVASION_UP": f"Lowers foes' accuracy against the holder by {p}%.",
        "RESTORE_STATS": "Restores any lowered stat. Used once.",
        "MACHO_BRACE": "Doubles the EVs the holder gains, but halves its Speed.",
        "EXP_SHARE": "The holder gets a share of the EXP from battles, even without taking part.",
        "QUICK_CLAW": f"A {p}% chance each turn to move first in its priority bracket.",
        "FRIENDSHIP_UP": "The holder gains friendship 50% faster.",
        "CURE_ATTRACT": "Cures infatuation. Used once.",
        "CHOICE_BAND": "Attack ×1.5, but the holder is locked into the first move it uses.",
        "FLINCH": f"The holder's damaging moves get a {p}% chance to make the foe flinch (moves without "
                  f"their own flinch or status effect). Also needed to evolve Poliwhirl and Slowpoke by trade.",
        "DOUBLE_PRIZE": "Doubles the prize money from a battle the holder takes part in.",
        "REPEL": "If it leads the party, wild Pokémon of a lower level than it appear less often.",
        "SOUL_DEW": "Latias or Latios: Sp. Atk and Sp. Def ×1.5. (Can't be used in the Battle Tower.)",
        "DEEP_SEA_TOOTH": "Clamperl: Sp. Atk ×2. Evolves Clamperl into Huntail by trade.",
        "DEEP_SEA_SCALE": "Clamperl: Sp. Def ×2. Evolves Clamperl into Gorebyss by trade.",
        "CAN_ALWAYS_RUN": "The holder can always run from a wild battle.",
        "PREVENT_EVOLVE": "The holder won't evolve.",
        "FOCUS_BAND": f"A {p}% chance to survive a hit that would knock it out, with 1 HP.",
        "LUCKY_EGG": "The holder gets 1.5× EXP.",
        "SCOPE_LENS": "Raises the holder's critical-hit ratio by one stage.",
        "LEFTOVERS": f"Restores 1/{p} of max HP at the end of every turn.",
        "DRAGON_SCALE": "Evolves Seadra into Kingdra by trade.",
        "LIGHT_BALL": "Pikachu: Sp. Atk ×2.",
        "UP_GRADE": "Evolves Porygon into Porygon2 by trade.",
        "SHELL_BELL": f"Restores 1/{p} of the damage the holder deals.",
        "LUCKY_PUNCH": "Chansey: critical-hit ratio up two stages.",
        "METAL_POWDER": "Ditto: Defense ×2 (before it transforms).",
        "THICK_CLUB": "Cubone or Marowak: Attack ×2.",
        "STICK": "Farfetch'd: critical-hit ratio up two stages.",
    }.get(e)


def category(i: dict) -> str:
    """A finer group within the pocket."""
    pocket = POCKETS[i["pocket"]]
    if pocket == "TMs & HMs":
        return "HM" if i["itemId"].startswith("ITEM_HM") else "TM"
    if pocket != "Items":
        return pocket
    fu, bu = i["fieldUseFunc"], i["battleUseFunc"]
    if fu in ("FieldUseFunc_Medicine", "FieldUseFunc_Ether", "FieldUseFunc_PpUp", "FieldUseFunc_RareCandy",
              "FieldUseFunc_SacredAsh") or bu == "BattleUseFunc_Medicine":
        return "Medicine"
    if bu in ("BattleUseFunc_StatBooster", "BattleUseFunc_PokeDoll"):
        return "Battle items"
    if fu == "FieldUseFunc_EvoItem":
        return "Evolution"
    if fu == "FieldUseFunc_Mail":
        return "Mail"
    if i["holdEffect"] != "HOLD_EFFECT_NONE":
        return "Hold items"
    if fu in ("FieldUseFunc_Repel", "ItemUseOutOfBattle_EscapeRope", "FieldUseFunc_BlackWhiteFlute"):
        return "Field items"
    return "Other"


# name -> (how you get it, a gift entry or None). From data/event_scripts.s and src/item.c.
EXTRA = {
    "VS Seeker": ("", {"area": "vermilion-city", "place": "Vermilion City", "floor": "Pokémon Center", "who": "A woman"}),
    "TM Case": ("Put in your Bag with the first TM you get.", None),
    "Berry Pouch": ("Put in your Bag with the first Berry you get.", None),
    "Safari Ball": ("Handed out, 30 at a time, when you enter the Safari Zone; any left over are taken back.", None),
}


def by_name_any(items: list, name: str) -> dict:
    return next(it for it in items if it["name"] == name)


def slug_of(const: str) -> str:
    return const.removeprefix("ITEM_").lower().replace("_", "-")


def export_icons(src: Path, consts: dict[str, str]) -> None:
    """images/items/<slug>.png: each item's bag icon, drawn with its own palette (TMs share one
    picture in their type's colours). From src/data/item_icon_table.h and src/data/graphics/items.h."""
    files = dict(re.findall(r"(gItemIcon\w+)\[\]\s*=\s*INCBIN_U32\(\"([^\"]+)\"\)", read(src, "src/data/graphics/items.h")))
    out = ROOT / "images/items"
    for const, pic, pal in re.findall(r"\[ITEM_(\w+)\]\s*=\s*\{(\w+),\s*(\w+)\}", read(src, "src/data/item_icon_table.h")):
        if const not in consts or pic not in files or pal not in files:
            continue
        png = src / re.sub(r"\.4bpp\.lz$", ".png", files[pic])
        jasc = src / re.sub(r"\.gbapal\.lz$", ".pal", files[pal])
        export_sprite(png, jasc, out / f"{consts[const]}.png")


def walk_evos(tree: dict, out: list) -> None:
    for n in tree.get("next", []):
        out.append((tree["id"], n["id"], n["how"]))
        walk_evos(n, out)


def main() -> None:
    src = Path(sys.argv[1])
    raw = json.loads(read(src, "src/data/items.json"))["items"]
    names = item_names(src)
    moves = json.loads((ROOT / "data/moves.json").read_text())
    move_data = all_moves(src)
    shown = shown_item_names(src, names, move_data)
    tm_moves = {tm: slug(mv) for tm, mv in
                re.findall(r"\b((?:TM|HM)\d\d)_(\w+)", read(src, "src/data/pokemon/tmhm_learnsets.h")) if mv in move_data}
    areas = json.loads((ROOT / "data/areas.json").read_text())

    items, by_shown = [], {}
    for i in raw:
        if "?" in i["english"] or i["itemId"] == "ITEM_NONE":
            continue
        const = i["itemId"].removeprefix("ITEM_")
        name = NAME_FIXES.get(names[const], names[const])
        if re.fullmatch(r"[TH]m\d\d", name):
            name = name.upper()
        it = {
            "id": slug_of(i["itemId"]), "const": const, "name": name, "pocket": POCKETS[i["pocket"]], "category": category(i),
            "price": i["price"], "description": clean_text(i["description_english"]),
        }
        if const in tm_moves and tm_moves[const] in moves:
            it["move"] = tm_moves[const]
        hold = hold_text(i["holdEffect"], i["holdEffectParam"])
        if hold:
            it["hold"] = hold
        it["found"], it["gifts"], it["shops"], it["prizes"], it["wild"], it["evolves"] = [], [], [], [], [], []
        items.append(it)
        key = shown.get(const, names[const])
        if key != name:
            it["key"] = key  # the name the rest of the site's data (areas, saves) uses
        by_shown[key] = it

    # Item balls, hidden items, gifts and marts on every map.
    for a in areas["areas"]:
        for f in a["areas"]:
            place = {"area": a["id"], "place": a["name"], **({"floor": f["name"]} if f["name"] else {})}
            for o in f["items"]:
                it = by_shown.get(o["item"])
                if it:
                    e = {**place, "qty": o["qty"], "hidden": o["hidden"], **({"renew": o["renew"]} if o.get("renew") else {})}
                    if e not in it["found"]:
                        it["found"].append(e)
            for g in f["gifts"]:
                it = by_shown.get(g["item"])
                if it:
                    it["gifts"].append({**place, "who": g["who"]})
            for s in f["shops"]:
                for n, price in s["items"]:
                    it = by_shown.get(n)
                    if it and place not in it["shops"]:
                        it["shops"].append(dict(place))

    celadon = {"area": "celadon-city", "place": "Celadon City"}
    prize = read(src, "data/maps/CeladonCity_GameCorner_PrizeRoom/scripts.inc")
    for const, coins in re.findall(r"setvar VAR_TEMP_1, ITEM_(\w+)\s+setvar VAR_TEMP_2, (\d+)", prize):
        it = by_shown.get(shown.get(const))
        if it:
            it["prizes"].append({**celadon, "floor": "Game Corner", "coins": int(coins)})
    roof = read(src, "data/maps/CeladonCity_DepartmentStore_Roof/scripts.inc")
    for const, money in re.findall(r"setvar VAR_TEMP_0, ITEM_(\w+)\s+checkmoney (\d+)", roof):
        it = by_shown.get(shown.get(const))
        if it:
            it["shops"].append({**celadon, "floor": "Department Store Roof", "vending": int(money)})
    for drink, tm in re.findall(r"setvar VAR_0x8008, ITEM_(\w+)\s+setvar VAR_0x8009, ITEM_(\w+)", roof):
        it = by_shown.get(shown.get(tm))
        if it:
            it["gifts"].append({**celadon, "floor": "Department Store Roof", "who": "Thirsty girl",
                                "for": by_shown[shown.get(drink, names[drink])]["name"]})

    # Items given out by the game's own code or shared scripts, which the map scan above can't see.
    for name, note in EXTRA.items():
        it = by_name_any(items, name)
        it["note"] = note[0]
        if note[1]:
            it["gifts"] = it.get("gifts", []) + [note[1]]

    # Items a Pokémon with Pickup can find after a battle (sPickupItems: cumulative chances out of 100;
    # the loop stops at index 15, so the last entry gets whatever is left).
    table = re.search(r"sPickupItems\[\] =\s*\{(.*?)\};", read(src, "src/battle_script_commands.c"), re.S).group(1)
    prev = 0
    for const, chance in re.findall(r"\{\s*ITEM_(\w+),\s*(\d+)\s*\}", table):
        share = int(chance) - prev if int(chance) > prev else 100 - prev
        prev = max(prev, int(chance))
        it = by_shown.get(shown.get(const, names.get(const)))
        if it and share > 0:
            it["pickup"] = it.get("pickup", 0) + share
    pickers = [int(f.stem) for f in sorted((ROOT / "data/pokemon").glob("*.json"))
               if any(a["name"] == "Pickup" for a in json.loads(f.read_text())["abilities"])]
    for it in items:
        if it.get("pickup"):
            it["pickupBy"] = pickers

    # Wild Pokémon's held items, and items that evolve Pokémon.
    by_name = {it["name"]: it for it in items} | by_shown
    seen_evo = set()
    for p in sorted((ROOT / "data/pokemon").glob("*.json")):
        d = json.loads(p.read_text())
        for h in d.get("heldItems") or []:
            it = by_name.get(h["item"])
            if it:
                it["wild"].append({"id": d["id"], "chance": h["chance"]})
        evos = []
        if d.get("evolution"):
            walk_evos(d["evolution"], evos)
        for frm, to, how in evos:
            m = re.match(r"(?:Use|Trade holding) (.+)", how)
            if m and (frm, to) not in seen_evo and m.group(1) in by_name:
                seen_evo.add((frm, to))
                by_name[m.group(1)]["evolves"].append({"from": frm, "to": to, "trade": how.startswith("Trade")})

    for it in items:
        for k in ("found", "gifts", "shops", "prizes", "wild", "evolves"):
            if not it[k]:
                del it[k]
        it["obtainable"] = any(k in it for k in ("found", "gifts", "shops", "prizes", "wild", "pickup", "note"))
        if not it.get("note"):
            it.pop("note", None)
    export_icons(src, {it["const"]: it["id"] for it in items})
    for it in items:
        del it["const"]
    out = ROOT / "data/items.json"
    out.write_text(json.dumps(items, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(items)} items, {sum(it['obtainable'] for it in items)} with a known source -> {out}")


if __name__ == "__main__":
    main()
