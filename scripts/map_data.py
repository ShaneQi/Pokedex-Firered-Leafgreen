"""What's on each FireRed/LeafGreen map, from pokefirered's map.json files and event scripts:
item balls, hidden items, trainers, shops, Game Corner prize counters, item gifts and move tutors."""
import json
import re
from pathlib import Path

TRAINER_BATTLE = re.compile(r"^\s*trainerbattle_(single|double|no_intro|earlyrival)\s+(TRAINER_\w+)", re.M)
STARTERS = {"SQUIRTLE": "Squirtle", "BULBASAUR": "Bulbasaur", "CHARMANDER": "Charmander"}


def script_labels(src: Path) -> dict[str, str]:
    """label -> its script text, up to the next label, from every map and shared script."""
    out = {}
    for f in [*src.glob("data/maps/*/scripts.inc"), *src.glob("data/scripts/*.inc")]:
        parts = re.split(r"^(\w+)::?\s*$", f.read_text(encoding="utf-8"), flags=re.M)
        for label, body in zip(parts[1::2], parts[2::2]):
            out[label] = body
    return out


def follow(labels: dict, label: str, depth: int = 2) -> str:
    """A script and the scripts it jumps to (goto/call, also conditional), `depth` levels deep."""
    seen, todo, text = set(), [(label, 0)], []
    while todo:
        lab, d = todo.pop()
        if lab in seen or lab not in labels:
            continue
        seen.add(lab)
        body = labels[lab]
        text.append(body)
        if d < depth:
            todo += [(t, d + 1) for t in re.findall(r"\b(?:goto|call)\w*\s+(?:[^,\n]+,\s*)*?(\w+)\s*$", body, re.M)]
    return "\n".join(text)


GIVE_ITEM = re.compile(r"^\s*(?:giveitem(?:_msg\s+\w+,)?|additem)\s+(ITEM_\w+)", re.M)


def gift_flag(text: str, at: int) -> str | None:
    """The flag a gift script sets right after giving the item (FLAG_GOT_TM39_FROM_BROCK), if any."""
    m = re.compile(r"^\s*setflag\s+(FLAG_\w+)", re.M).search(text, at)
    if m and m.start() - at < 400 and not GIVE_ITEM.search(text, at, m.start()):
        return m.group(1)
    return None


# Gifts whose flag can't be read off the script (none set right after the item, or a later script's flag
# gets picked up), and what shows you got them instead, by map and item: a flag set before the item or in
# the same scene, a trainer you beat in that scene (TRAINER_*), or None when only having the item (a key
# item, which you never lose) shows it.
GIFT_FLAGS = {
    ("PalletTown_ProfessorOaksLab", "ITEM_POKE_BALL"): "FLAG_SYS_POKEDEX_GET",  # given with the Pokédex
    ("PalletTown_RivalsHouse", "ITEM_TOWN_MAP"): "FLAG_HIDE_TOWN_MAP",  # set when the map leaves the table
    ("ViridianCity", "ITEM_TEACHY_TV"): None,
    ("ViridianCity_Mart", "ITEM_OAKS_PARCEL"): "FLAG_SYS_POKEDEX_GET",  # once delivered; before that, it's in the bag
    ("PewterCity_Museum_1F", "ITEM_OLD_AMBER"): "FLAG_GOT_OLD_AMBER",
    ("CeruleanCity", "ITEM_FAME_CHECKER"): "FLAG_GOT_FAME_CHECKER",
    ("CeruleanCity_BikeShop", "ITEM_BICYCLE"): "FLAG_GOT_BICYCLE",
    ("CeruleanCity_House5", "ITEM_POWDER_JAR"): "FLAG_GOT_POWDER_JAR",
    ("Route24", "ITEM_NUGGET"): "TRAINER_TEAM_ROCKET_GRUNT_6",  # the Rocket who gives it, then battles you
    ("VermilionCity_PokemonFanClub", "ITEM_BIKE_VOUCHER"): "FLAG_GOT_BIKE_VOUCHER",
    ("LavenderTown_VolunteerPokemonHouse", "ITEM_POKE_FLUTE"): "FLAG_GOT_POKE_FLUTE",
    ("RocketHideout_B4F", "ITEM_SILPH_SCOPE"): None,
    ("RocketHideout_B4F", "ITEM_LIFT_KEY"): "FLAG_CAN_USE_ROCKET_HIDEOUT_LIFT",
    ("Route12_FishingHouse", "ITEM_NET_BALL"): "FLAG_GOT_RECORD_SETTING_MAGIKARP",
    ("OneIsland_PokemonCenter_1F", "ITEM_METEORITE"): "FLAG_SYS_SEVII_MAP_123",  # same scene as the Tri-Pass
    ("OneIsland_PokemonCenter_1F", "ITEM_TOWN_MAP"): "FLAG_HIDE_TOWN_MAP",  # only if Daisy didn't give it
    ("MtEmber_RubyPath_B3F", "ITEM_RUBY"): "FLAG_GOT_RUBY",
    ("FiveIsland_RocketWarehouse", "ITEM_SAPPHIRE"): "FLAG_RECOVERED_SAPPHIRE",
    ("SixIsland_WaterPath_House1", "ITEM_NEST_BALL"): "FLAG_GOT_NEST_BALL_FROM_WATER_PATH_HOUSE_1",
    ("CeladonCity_Condominiums_1F", "ITEM_TEA"): "FLAG_GOT_TEA",  # not the after-Hall-of-Fame talk flag
}
# Gifts that also count as received while the item is in the bag or PC (key items stay for good; Oak's
# Parcel is in the bag until you deliver it).
GIFT_HAVE = {("ViridianCity", "ITEM_TEACHY_TV"), ("ViridianCity_Mart", "ITEM_OAKS_PARCEL"), ("RocketHideout_B4F", "ITEM_SILPH_SCOPE")}


def gift(mj: dict, const: str, flag: str | None) -> dict:
    """A gift's save marks: the flag that shows you got it, and "have" when holding it shows it too."""
    key = (mj["name"], const)
    out = {"flag": GIFT_FLAGS[key] if key in GIFT_FLAGS else flag}
    if key in GIFT_HAVE:
        out["have"] = True
    return out


def who(label: str) -> str:
    """'CeladonCity_Gym_EventScript_Erika' -> 'Erika'; 'PalletTown_..._EventScript_ProfOak' -> 'Prof. Oak'."""
    name = re.sub(r"(?<=[a-z])(?=[A-Z0-9])", " ", label.split("EventScript_")[-1])
    return re.sub(r"\b(Prof|Lt|Mr|Mrs|Dr)\b(?!\.)", r"\1.", name)


def by_version(body: str) -> dict[str, str]:
    """A script split into what FireRed and LeafGreen run: the `.ifdef FIRERED` part for FR, the
    `.ifdef LEAFGREEN` part for LG, and whatever is outside both for each."""
    m = re.search(r"\.ifdef FIRERED(.*?)\.else\s*\.ifdef LEAFGREEN(.*?)\.endif\s*\.endif", body, re.S)
    if not m:
        return {"FR": body, "LG": body}
    before, after = body[:m.start()], body[m.end():]
    return {"FR": before + m.group(1) + after, "LG": before + m.group(2) + after}


PRIZE_MENU = re.compile(r"^\s*multichoice\s+\d+,\s*\d+,\s*MULTICHOICE_GAME_CORNER_(\w+)", re.M)


def prize_counter(labels: dict, label: str, item) -> dict | None:
    """A Game Corner prize clerk's menu: each choice's prize (a species or an item), its coin price
    (VAR_TEMP_2) and, for a Pokémon, the level `givemon` gives it at, per version.
    Returns {"kind": "Pokémon" | "TMs" | "Items", "prizes": [{mon|item, level?, coins, versions}]}."""
    text = follow(labels, label, 2)
    menu = PRIZE_MENU.search(text)
    if not menu or "COIN_PURCHASE" in menu.group(1):
        return None
    prefix = label.split("_EventScript_")[0]
    # The script holding the menu: its `case n, Label` lines lead to each choice.
    menu_script = next(b for l, b in labels.items() if l.startswith(prefix) and menu.group(0).strip() in b)
    rows = []
    for case in re.findall(r"^\s*case\s+\d+,\s*(\w+)", menu_script, re.M):
        body = labels.get(case, "")
        for v, part in by_version(body).items():
            prize = re.search(r"setvar\s+VAR_TEMP_1,\s*(SPECIES|ITEM)_(\w+)", part)
            coins = re.search(r"setvar\s+VAR_TEMP_2,\s*(\d+)", part)
            if not prize or not coins:
                continue
            row = {"coins": int(coins.group(1))}
            if prize.group(1) == "SPECIES":
                row["mon"] = prize.group(2)
                squashed = prize.group(2).replace("_", "").lower()
                give = next((b for l, b in labels.items() if l.startswith(prefix + "_EventScript_Give")
                             and l.split("_EventScript_Give")[-1].lower() == squashed), "")
                lv = re.search(r"givemon\s+\w+,\s*(\d+)", by_version(give)[v])
                row["level"] = int(lv.group(1)) if lv else None
            else:
                if not item(prize.group(2)):
                    continue
                row["item"] = item(prize.group(2))
            same = next((r for r in rows if {k: x for k, x in r.items() if k != "versions"} == row), None)
            if same:
                same["versions"].append(v)
            else:
                rows.append({**row, "versions": [v]})
    if not rows:
        return None
    kind = "Pokémon" if any("mon" in r for r in rows) else "TMs" if all(r["item"].startswith("TM") for r in rows) else "Items"
    return {"kind": kind, "prizes": rows}


def trainers_info(src: Path, read, clean_text, title) -> dict[str, dict]:
    """TRAINER_* -> {class, name, double, party: [[SPECIES, level]], money}."""
    classes = {k: v for k, v in re.findall(r"\[(TRAINER_CLASS_\w+)\]\s*=\s*_\(\"([^\"]*)\"\)",
                                           read(src, "src/data/text/trainer_class_names.h"))}
    money_text = re.search(r"gTrainerMoneyTable\[\]\s*=\s*\{(.*?)\};", read(src, "src/battle_main.c"), re.S).group(1)
    money = re.findall(r"\{(\w+),\s*(\d+)\}", money_text)
    fallback = int(money[-1][1])  # the 0xFF terminator's value is used for unlisted classes
    money = {k: int(v) for k, v in money}
    parties = {}
    for sym, body in re.findall(r"(sParty_\w+)\[\]\s*=\s*\{(.*?)\};", read(src, "src/data/trainer_parties.h"), re.S):
        parties[sym] = [[sp, int(lv)] for lv, sp in
                        re.findall(r"\.lvl\s*=\s*(\d+),.*?\.species\s*=\s*SPECIES_(\w+)", body, re.S)]
    out = {}
    text = read(src, "src/data/trainers.h")
    for tid, body in re.findall(r"\[(TRAINER_\w+)\]\s*=\s*\{(.*?)\n    \}", text, re.S):
        cls = re.search(r"\.trainerClass\s*=\s*(\w+)", body)
        party = re.search(r"\.party\s*=\s*\w+\((sParty_\w+)\)", body)
        if not cls or not party:
            continue
        cls = cls.group(1)
        name = re.search(r'\.trainerName\s*=\s*_\("([^"]*)"\)', body).group(1)
        double = "TRUE" in re.search(r"\.doubleBattle\s*=\s*(\w+)", body).group(1)
        mons = parties.get(party.group(1), [])
        cname = classes.get(cls, "").replace("{PKMN}", "POKéMON")
        out[tid] = {
            "class": clean_text(cname) if cname else "",
            "name": title(name) if name else "",
            "double": double,
            "party": mons,
            "money": 4 * mons[-1][1] * money.get(cls, fallback) * (2 if double else 1) if mons else 0,
        }
    return out


def map_contents(src: Path, mj: dict, labels: dict, trainers: dict, items: dict, tutor_moves: dict) -> dict:
    """Everything worth listing on one map; positions are tile coordinates."""
    out = {"items": [], "trainers": [], "shops": [], "prizes": [], "gifts": [], "tutors": []}
    item = lambda const: items.get(const.removeprefix("ITEM_"))
    seen_trainers, seen_gifts = set(), set()

    for o in mj.get("object_events", []):
        if o.get("type", "object") != "object":
            continue
        label = o.get("script", "")
        own = labels.get(label, "")
        pos = {"x": o["x"], "y": o["y"]}
        if o.get("graphics_id") == "OBJ_EVENT_GFX_ITEM_BALL":
            m = re.search(r"finditem\s+(ITEM_\w+)(?:,\s*(\d+))?", own)
            if m and item(m.group(1)):
                out["items"].append({"item": item(m.group(1)), "qty": int(m.group(2) or 1), "hidden": False, **pos,
                                     "flag": o.get("flag")})
            continue
        text = follow(labels, label)
        for kind, tid in TRAINER_BATTLE.findall(own):
            if tid in trainers and tid not in seen_trainers:
                seen_trainers.add(tid)
                out["trainers"].append({"id": tid, "gfx": o.get("graphics_id"), **pos})
        m = re.search(r"pokemart\s+(\w+)", text)
        if m and m.group(1) in labels:
            stock = [item(i) for i in re.findall(r"\.2byte\s+(ITEM_\w+)", labels[m.group(1)]) if i != "ITEM_NONE"]
            out["shops"].append({"who": "Clerk", "items": [s for s in stock if s], **pos})
        counter = prize_counter(labels, label, item)
        if counter:
            out["prizes"].append({**counter, **pos})
        deep = follow(labels, label, 4)
        for m in GIVE_ITEM.finditer(deep):
            const = m.group(1)
            if not item(const) or const in seen_gifts:
                continue
            seen_gifts.add(const)
            flag = gift_flag(deep, m.end())
            if who(label).lower() == item(const).lower():  # a fossil or gem lying on the ground
                out["items"].append({"item": item(const), "qty": 1, "hidden": False, **pos, "flag": flag or o.get("flag")})
            else:
                out["gifts"].append({"item": item(const), "who": who(label), **pos, **gift(mj, const, flag)})
        for const in re.findall(r"MOVETUTOR_(\w+)", text):
            if const in tutor_moves and not any(t["move"] == tutor_moves[const] for t in out["tutors"]):
                out["tutors"].append({"move": tutor_moves[const], "who": who(label), **pos})

    for b in mj.get("bg_events", []):
        if b.get("type") != "hidden_item":
            continue
        # The Game Corner's hidden coins are ITEM_NONE with a *_COINS flag.
        name = "Coins" if b["item"] == "ITEM_NONE" and "_COINS" in b.get("flag", "") else item(b["item"])
        if name:
            out["items"].append({"item": name, "qty": int(b.get("quantity") or 1), "hidden": True,
                                 "underfoot": bool(b.get("underfoot")), "x": b["x"], "y": b["y"], "flag": b.get("flag")})

    # Battles and gifts started by scripts rather than by talking to someone (the rival, a
    # clerk calling you over).
    map_scripts = src / f"data/maps/{mj['name']}/scripts.inc"
    if map_scripts.exists():
        script_text = map_scripts.read_text(encoding="utf-8")
        for m in GIVE_ITEM.finditer(script_text):
            const = m.group(1)
            if item(const) and const not in seen_gifts:
                seen_gifts.add(const)
                out["gifts"].append({"item": item(const), "who": "", **gift(mj, const, gift_flag(script_text, m.end()))})
        for kind, tid in TRAINER_BATTLE.findall(script_text):
            if tid in trainers and tid not in seen_trainers:
                seen_trainers.add(tid)
                out["trainers"].append({"id": tid, "gfx": None})
    for t in out["trainers"]:
        starter = next((v for k, v in STARTERS.items() if t["id"].endswith("_" + k)), None)
        if starter:
            t["note"] = f"Has {starter}"
    return out
