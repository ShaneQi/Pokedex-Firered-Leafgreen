#!/usr/bin/env python3
"""Build data/statuses.json: every status condition, what it does, and what causes and cures it.

Usage:
    python3 scripts/status_data.py /path/to/pokefirered

The rules (the text) are written by hand from the battle engine (src/battle_util.c,
src/battle_script_commands.c, src/field_poison.c). What's read from pokefirered:

- src/data/battle_moves.h: each move's effect, so every move that inflicts a status is listed
  (EFFECTS below maps effects to statuses), with its chance from data/moves.json.
- src/data/pokemon/item_effects.h (gItemEffectTable): medicine that heals each status.
- src/data/items.json (holdEffect): berries and other held items that cure or cause one.

Items are marked "found" when the site's data has a place to get them in FireRed/LeafGreen
(data/areas.json, or a wild Pokémon's held item in data/pokemon/).
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from build_data import item_names, read, slug  # noqa: E402

MAJOR = ["sleep", "poison", "bad-poison", "burn", "freeze", "paralysis"]

# Move effect -> [(status, note)]. A note says when or how it applies.
EFFECTS = {
    "SLEEP": [("sleep", "")],
    "YAWN": [("drowsy", ""), ("sleep", "At the end of the next turn")],
    "REST": [("sleep", "The user, for 2 turns, healing all its HP")],
    "POISON": [("poison", "")],
    "POISON_HIT": [("poison", "")],
    "POISON_TAIL": [("poison", "")],
    "TWINEEDLE": [("poison", "Each of its two hits")],
    "TOXIC": [("bad-poison", "")],
    "POISON_FANG": [("bad-poison", "")],
    "BURN_HIT": [("burn", "")],
    "BLAZE_KICK": [("burn", "")],
    "THAW_HIT": [("burn", "Also thaws the user if it's frozen")],
    "WILL_O_WISP": [("burn", "")],
    "FREEZE_HIT": [("freeze", "")],
    "PARALYZE": [("paralysis", "")],
    "PARALYZE_HIT": [("paralysis", "")],
    "THUNDER": [("paralysis", "")],
    "TRI_ATTACK": [(s, "One of burn, freeze or paralysis, at random") for s in ("burn", "freeze", "paralysis")],
    "SECRET_POWER": [("poison", "In tall grass"), ("sleep", "In long grass"), ("confusion", "On mountains"),
                     ("flinch", "In caves"), ("paralysis", "Indoors, on roads and anywhere else not listed")],
    "CONFUSE": [("confusion", "")],
    "CONFUSE_HIT": [("confusion", "")],
    "SWAGGER": [("confusion", "Also raises the target's Attack 2 stages")],
    "FLATTER": [("confusion", "Also raises the target's Sp. Atk 1 stage")],
    "TEETER_DANCE": [("confusion", "Every other Pokémon in battle")],
    "RAMPAGE": [("confusion", "The user, after 2 or 3 turns of attacking")],
    "ATTRACT": [("infatuation", "Opposite gender only")],
    "FLINCH_HIT": [("flinch", "")],
    "FLINCH_MINIMIZE_HIT": [("flinch", "")],
    "TWISTER": [("flinch", "")],
    "SKY_ATTACK": [("flinch", "")],
    "SNORE": [("flinch", "Only usable while asleep")],
    "FAKE_OUT": [("flinch", "Only on the user's first turn out")],
    "LEECH_SEED": [("leech-seed", "")],
    "TRAP": [("bound", "")],
    "MEAN_LOOK": [("cant-escape", "")],
    "CURSE": [("curse", "Ghost-type user only; it loses ½ its max HP")],
    "NIGHTMARE": [("nightmare", "Only on a sleeping target")],
    "PERISH_SONG": [("perish-song", "Every Pokémon in battle, the user too")],
    "TAUNT": [("taunt", "")],
    "TORMENT": [("torment", "")],
    "DISABLE": [("disable", "")],
    "ENCORE": [("encore", "")],
    "FORESIGHT": [("identified", "")],
}

# Moves that work with a status without inflicting it: effect -> [(status or "major", note)].
RELATED = {
    "HEAL_BELL": [("major", "Heals the user's whole party (not Pokémon with Soundproof)")],
    "REFRESH": [(s, "Heals the user") for s in ("poison", "bad-poison", "burn", "paralysis")],
    "REST": [("major", "Replaces the user's status with 2 turns of sleep")],
    "SAFEGUARD": [("major", "Protects the user's side for 5 turns"), ("confusion", "Protects the user's side for 5 turns")],
    "FACADE": [(s, "Double power while the user has it") for s in ("poison", "bad-poison", "burn", "paralysis")],
    "SMELLINGSALT": [("paralysis", "Double power against it, and heals the target")],
    "SLEEP_TALK": [("sleep", "Uses another of the user's moves while asleep")],
    "DREAM_EATER": [("sleep", "Only works on a sleeping target")],
    "UPROAR": [("sleep", "Nobody can fall asleep, and sleepers wake up, while it lasts")],
}

# Abilities: status -> [(ability, what it does)]. From AbilityBattleEffects and SetMoveEffect.
ABILITIES = {
    "sleep": [("Insomnia", "Can't fall asleep"), ("Vital Spirit", "Can't fall asleep"),
              ("Early Bird", "Sleep runs out twice as fast"),
              ("Effect Spore", "A Pokémon that touches it: 10% chance of sleep, poison or paralysis")],
    "poison": [("Immunity", "Can't be poisoned"), ("Poison Point", "A Pokémon that touches it: ⅓ chance of poison"),
               ("Effect Spore", "A Pokémon that touches it: 10% chance of sleep, poison or paralysis"),
               ("Synchronize", "The Pokémon that poisoned it gets poisoned too")],
    "bad-poison": [("Immunity", "Can't be poisoned"),
                   ("Synchronize", "The Pokémon that badly poisoned it gets regular poison")],
    "burn": [("Water Veil", "Can't be burned"), ("Flame Body", "A Pokémon that touches it: ⅓ chance of a burn"),
             ("Synchronize", "The Pokémon that burned it gets burned too"),
             ("Guts", "Attack ×1.5 instead of halved")],
    "freeze": [("Magma Armor", "Can't be frozen")],
    "paralysis": [("Limber", "Can't be paralyzed"), ("Static", "A Pokémon that touches it: ⅓ chance of paralysis"),
                  ("Effect Spore", "A Pokémon that touches it: 10% chance of sleep, poison or paralysis"),
                  ("Synchronize", "The Pokémon that paralyzed it gets paralyzed too")],
    "major": [("Natural Cure", "Healed when it switches out"),
              ("Shed Skin", "⅓ chance to heal at the end of each turn"),
              ("Guts", "Attack ×1.5 while it has a status"),
              ("Marvel Scale", "Defense ×1.5 while it has a status"),
              ("Shield Dust", "Blocks a damaging move's added chance of a status")],
    "confusion": [("Own Tempo", "Can't be confused")],
    "infatuation": [("Oblivious", "Can't be infatuated"),
                    ("Cute Charm", "A Pokémon of the opposite gender that touches it: ⅓ chance of infatuation")],
    "flinch": [("Inner Focus", "Never flinches"), ("Shield Dust", "Blocks a damaging move's added flinch chance")],
    "perish-song": [("Soundproof", "Not affected")],
    "drowsy": [("Insomnia", "Yawn fails"), ("Vital Spirit", "Yawn fails")],
}

S = lambda **kw: kw  # noqa: E731
STATUSES = [
    S(id="sleep", name="Sleep", abbr="SLP", kind="major",
      summary="Can't move for 1 to 4 turns, then wakes up and moves that turn.",
      effects=["Sleeps for 1 to 4 of its turns (a counter of 2 to 5 that goes down each time it tries to move; "
               "at 0 it wakes and acts). Early Bird counts down twice as fast.",
               "Snore and Sleep Talk can be used while asleep. Dream Eater and Nightmare only work on a sleeper.",
               "Rest always sleeps for 2 turns. An Uproar wakes everyone up.",
               "Catching: ×2."],
      immune=["Insomnia", "Vital Spirit", "anyone during an Uproar"]),
    S(id="poison", name="Poison", abbr="PSN", kind="major",
      summary="Loses ⅛ of its max HP each turn, and 1 HP every 5 steps outside battle.",
      effects=["Loses ⅛ of its max HP at the end of each turn.",
               "Outside battle it loses 1 HP every 5 steps you walk, and can faint from it.",
               "Facade doubles in power for a poisoned user. Catching: ×1.5."],
      immune=["Poison and Steel types", "Immunity"]),
    S(id="bad-poison", name="Bad poison", abbr="PSN", kind="major",
      summary="Loses 1/16 of its max HP, then 2/16, 3/16… more each turn. Only Toxic and Poison Fang cause it.",
      effects=["Loses 1/16 of its max HP the first turn, 2/16 the next, and so on, up to 15/16.",
               "It shows as PSN like regular poison, and hurts like regular poison outside battle.",
               "Facade doubles in power for a poisoned user. Catching: ×1.5."],
      immune=["Poison and Steel types", "Immunity"]),
    S(id="burn", name="Burn", abbr="BRN", kind="major",
      summary="Loses ⅛ of its max HP each turn, and its physical moves do half damage.",
      effects=["Loses ⅛ of its max HP at the end of each turn.",
               "Its Attack is halved for damage, so physical moves do half (not with Guts, which raises Attack ×1.5 "
               "instead).",
               "Facade doubles in power for a burned user. Catching: ×1.5."],
      immune=["Fire types", "Water Veil"]),
    S(id="freeze", name="Freeze", abbr="FRZ", kind="major",
      summary="Can't move; each turn there's a 20% chance it thaws. A Fire move hitting it thaws it at once.",
      effects=["Each time it tries to move there's a 20% chance it thaws and moves; otherwise it can't.",
               "Being hit by a damaging Fire move thaws it. A frozen Pokémon using Flame Wheel or Sacred Fire thaws "
               "itself and attacks.",
               "Catching: ×2."],
      immune=["Ice types", "Magma Armor", "anyone while it's sunny"]),
    S(id="paralysis", name="Paralysis", abbr="PAR", kind="major",
      summary="Speed ×¼, and a 25% chance each turn that it can't move.",
      effects=["Its Speed is quartered.",
               "Each time it tries to move there's a 25% chance it's fully paralyzed and can't.",
               "Smelling Salt does double damage to it and heals it. Facade doubles in power for a paralyzed user. "
               "Catching: ×1.5."],
      immune=["Limber", "Ground types against Thunder Wave", "Ghost types against Glare"]),
    S(id="confusion", name="Confusion", kind="volatile",
      summary="For 1 to 4 turns, a 50% chance each turn that it hurts itself instead of moving.",
      effects=["Each time it tries to move, for 1 to 4 of its turns, there's a 50% chance it hits itself with a "
               "40-power typeless physical attack instead. Then it snaps out of it and moves.",
               "Ends when it switches out. Can be stacked on top of a major status."],
      immune=["Own Tempo", "a side under Safeguard"]),
    S(id="infatuation", name="Infatuation", kind="volatile",
      summary="A 50% chance each turn that it's immobilized by love. Only the opposite gender.",
      effects=["Each time it tries to move there's a 50% chance it can't.",
               "Only works between Pokémon of opposite genders, and ends when either one leaves battle."],
      immune=["Oblivious", "genderless Pokémon", "the same gender"]),
    S(id="flinch", name="Flinch", kind="volatile",
      summary="Loses its turn. Only works if the attacker moves first.",
      effects=["It can't move this turn, so only a move used before the target acts can make it flinch.",
               "A held King's Rock gives moves that can be affected a 10% flinch chance (see each move's page)."],
      immune=["Inner Focus"]),
    S(id="leech-seed", name="Leech Seed", kind="volatile",
      summary="⅛ of its max HP drained each turn to the Pokémon in the seeder's place.",
      effects=["At the end of each turn it loses ⅛ of its max HP, and the Pokémon in the position that seeded it "
               "gets that much back.",
               "Ends when it switches out (Baton Pass passes it on)."],
      immune=["Grass types"]),
    S(id="bound", name="Bound", kind="volatile",
      summary="Takes 1/16 of its max HP each turn for 2 to 5 turns, and can't switch out or run.",
      effects=["Bind, Wrap, Fire Spin, Clamp, Whirlpool and Sand Tomb hold the target for 2 to 5 turns: it loses "
               "1/16 of its max HP at the end of each, and can't switch out or run.",
               "Ends early if the user leaves battle. Rapid Spin frees the user."],
      immune=[]),
    S(id="cant-escape", name="Can't escape", kind="volatile",
      summary="Can't switch out or run while the Pokémon that did it stays in battle.",
      effects=["It can't be switched out and can't run, until the Pokémon that used the move leaves battle.",
               "Baton Pass still works, and passes it on."],
      immune=[]),
    S(id="curse", name="Curse", kind="volatile",
      summary="Loses ¼ of its max HP each turn. From a Ghost-type's Curse.",
      effects=["A Ghost type using Curse loses ½ its max HP; the target then loses ¼ of its max HP at the end of "
               "each turn until it switches out.",
               "A non-Ghost using Curse raises its Attack and Defense and lowers its Speed instead."],
      immune=[]),
    S(id="nightmare", name="Nightmare", kind="volatile",
      summary="A sleeping Pokémon loses ¼ of its max HP each turn.",
      effects=["Only works on a sleeping Pokémon. It loses ¼ of its max HP at the end of each turn until it wakes "
               "up or switches out."],
      immune=["anyone awake"]),
    S(id="perish-song", name="Perish Song", kind="volatile",
      summary="Faints at the end of the third turn after, unless it switches out.",
      effects=["Every Pokémon that hears it gets a count of 3, which goes down at the end of each turn. At 0 it "
               "faints. Switching out removes the count (Baton Pass passes it on)."],
      immune=["Soundproof"]),
    S(id="drowsy", name="Drowsy", kind="volatile",
      summary="Falls asleep at the end of the next turn (Yawn).",
      effects=["At the end of the next turn it falls asleep, unless it has a status by then, it switches out, or "
               "there's an Uproar."],
      immune=["Insomnia", "Vital Spirit", "anyone with a status", "a side under Safeguard"]),
    S(id="taunt", name="Taunt", kind="volatile",
      summary="Can only use damaging moves, for 2 turns.",
      effects=["For 2 turns it can't choose a move with no power (status moves)."],
      immune=[]),
    S(id="torment", name="Torment", kind="volatile",
      summary="Can't use the same move twice in a row.",
      effects=["Until it switches out it can't use the same move two turns running."],
      immune=[]),
    S(id="disable", name="Disable", kind="volatile",
      summary="The last move it used can't be used for 2 to 5 turns.",
      effects=["The move it used last is disabled for 2 to 5 turns."],
      immune=[]),
    S(id="encore", name="Encore", kind="volatile",
      summary="Has to repeat the last move it used for 3 to 6 turns.",
      effects=["For 3 to 6 turns it can only use the move it used last. Fails if that was Encore, Mirror Move or "
               "Struggle, or has no PP left. Ends early if the move runs out of PP."],
      immune=[]),
    S(id="identified", name="Identified", kind="volatile",
      summary="Its evasion is ignored, and a Ghost type can be hit by Normal and Fighting moves.",
      effects=["Foresight and Odor Sleuth make moves against it ignore its raised evasion, and let Normal and "
               "Fighting moves hit it if it's a Ghost type, until it switches out."],
      immune=[]),
]

# Hand-added cures and causes not in the item tables.
EXTRA_ITEMS = {
    "sleep": [{"name": "Poké Flute", "how": "Wakes every Pokémon in battle (not Soundproof), or your party outside "
               "battle", "found": True}],
    "flinch": [{"name": "King's Rock", "how": "Held: 10% flinch chance on the holder's damaging moves that King's Rock affects", "found": None}],
}

ITEM3 = {"CONFUSION": ["confusion"], "PARALYSIS": ["paralysis"], "FREEZE": ["freeze"], "BURN": ["burn"],
         "POISON": ["poison", "bad-poison"], "SLEEP": ["sleep"]}
ITEM3["STATUS_ALL"] = [s for v in ITEM3.values() for s in v]
HOLD = {"CURE_PAR": ["paralysis"], "CURE_SLP": ["sleep"], "CURE_PSN": ["poison", "bad-poison"], "CURE_BRN": ["burn"],
        "CURE_FRZ": ["freeze"], "CURE_CONFUSION": ["confusion"], "CURE_ATTRACT": ["infatuation"],
        "CURE_STATUS": MAJOR + ["confusion"]}


def cure_items(src: Path) -> dict[str, list]:
    names = item_names(src)
    text = read(src, "src/data/pokemon/item_effects.h")
    flags = {}
    for var, body in re.findall(r"static const u8 (sItemEffect_\w+)\[\d*\]\s*=\s*\{(.*?)\};", text, re.S):
        flags[var] = re.findall(r"ITEM3_(\w+)", body) + (["INFATUATION"] if "ITEM0_INFATUATION" in body else [])
    out: dict[str, list] = {}
    for item, var in re.findall(r"\[ITEM_(\w+) - ITEM_POTION\]\s*=\s*(sItemEffect_\w+)", text):
        for f in flags.get(var, []):
            for s in (["infatuation"] if f == "INFATUATION" else ITEM3.get(f, [])):
                out.setdefault(s, []).append({"name": names[item], "how": "Use from the bag"})
    for i in json.loads(read(src, "src/data/items.json"))["items"]:
        if i.get("holdEffect", "").startswith("HOLD_EFFECT_CONFUSE_"):  # Figy, Wiki, Mago, Aguav, Iapapa
            out.setdefault("confusion", []).append({
                "name": names[i["itemId"].removeprefix("ITEM_")],
                "how": "Held: heals ⅛ HP at ½ HP or less, but confuses a Pokémon whose nature dislikes the flavor"})
        for s in HOLD.get(i.get("holdEffect", "").removeprefix("HOLD_EFFECT_"), []):
            out.setdefault(s, []).append({"name": names[i["itemId"].removeprefix("ITEM_")],
                                          "how": "Held: cures it at once in battle"})
    return out


def main() -> None:
    src = Path(sys.argv[1])
    moves = json.loads((ROOT / "data/moves.json").read_text())
    text = read(src, "src/data/battle_moves.h")
    effects = re.findall(r"\[MOVE_(\w+)\]\s*=\s*\{\s*\.effect\s*=\s*EFFECT_(\w+)", text)

    findable = (ROOT / "data/areas.json").read_text() + "".join(
        p.read_text() for p in (ROOT / "data/pokemon").glob("*.json"))
    items = cure_items(src)
    by_id = {s["id"]: s for s in STATUSES}
    for s in STATUSES:
        s.update(moves=[], related=[], abilities=[], items=[])
        if s["kind"] == "major":  # SetMoveEffect: one status at a time; Safeguard blocks them all
            s["immune"] += ["anyone who already has a status", "a side under Safeguard"]
        s.setdefault("abbr", "")

    for move, effect in effects:
        mid = slug(move)
        if mid not in moves:
            continue
        m = moves[mid]
        for sid, note in EFFECTS.get(effect, []):
            chance = m["effectChance"] if m["category"] != "Status" and effect not in ("FAKE_OUT", "RAMPAGE") else 100
            if effect == "TRI_ATTACK":
                note = f"{note} ({chance}% in all)"
                chance = round(chance / 3, 1)
            by_id[sid]["moves"].append({"id": mid, "chance": chance, "note": note})
        for sid, note in RELATED.get(effect, []):
            for t in (MAJOR if sid == "major" else [sid]):
                by_id[t]["related"].append({"id": mid, "note": note})

    for sid, lst in ABILITIES.items():
        for t in (MAJOR if sid == "major" else [sid]):
            by_id[t]["abilities"] += [{"name": a, "text": d} for a, d in lst]

    for sid, lst in items.items():
        seen = set()
        for it in lst:
            if it["name"] in seen:
                continue
            seen.add(it["name"])
            by_id[sid]["items"].append({**it, "found": f'"{it["name"]}' in findable})
    for sid, lst in EXTRA_ITEMS.items():
        by_id[sid]["items"] += [{**it, "found": f'"{it["name"]}' in findable if it["found"] is None else it["found"]}
                                for it in lst]

    for s in STATUSES:
        s["moves"].sort(key=lambda x: moves[x["id"]]["name"])
        s["related"].sort(key=lambda x: moves[x["id"]]["name"])
    out = ROOT / "data/statuses.json"
    out.write_text(json.dumps(STATUSES, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {out} ({len(STATUSES)} statuses)")


if __name__ == "__main__":
    main()
