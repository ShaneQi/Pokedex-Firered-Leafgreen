"""What's on each FireRed/LeafGreen map, from pokefirered's map.json files and event scripts:
item balls, hidden items, trainers, shops, item gifts and move tutors."""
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


def who(label: str) -> str:
    """'CeladonCity_Gym_EventScript_Erika' -> 'Erika'; 'PalletTown_..._EventScript_ProfOak' -> 'Prof. Oak'."""
    name = re.sub(r"(?<=[a-z])(?=[A-Z0-9])", " ", label.split("EventScript_")[-1])
    return re.sub(r"\b(Prof|Lt|Mr|Mrs|Dr)\b(?!\.)", r"\1.", name)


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
    out = {"items": [], "trainers": [], "shops": [], "gifts": [], "tutors": []}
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
                out["gifts"].append({"item": item(const), "who": who(label), **pos, "flag": flag})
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
                out["gifts"].append({"item": item(const), "who": "", "flag": gift_flag(script_text, m.end())})
        for kind, tid in TRAINER_BATTLE.findall(script_text):
            if tid in trainers and tid not in seen_trainers:
                seen_trainers.add(tid)
                out["trainers"].append({"id": tid, "gfx": None})
    for t in out["trainers"]:
        starter = next((v for k, v in STARTERS.items() if t["id"].endswith("_" + k)), None)
        if starter:
            t["note"] = f"Has {starter}"
    return out
