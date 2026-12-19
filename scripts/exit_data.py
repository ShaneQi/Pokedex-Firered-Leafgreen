#!/usr/bin/env python3
"""Add each map's ways out to data/areas.json: doors, cave mouths and stairs that lead to a map
of another place (or to a building with no map here), and the map edges that join a neighbour.

Usage:
    python3 scripts/exit_data.py /path/to/pokefirered     (after build_data.py)

Read from pokefirered's data/maps/*/map.json: warp_events (each warp's dest_map) and
connections (direction, offset and the neighbouring map). Each floor gets
"exits": [{x, y, to, area?, map?, edge?}]:
- x, y: the tile (for an edge, the middle of the stretch of edge shared with the neighbour)
- to: the destination's name; area: its area page id (left out when it's this page or has none);
  map: its floor (on that page, or on this one when area is left out), when it has its own map
- via: a building with no map here that you walk through to get there (a gate, or the 1F under
  an upstairs floor, so Copycat's House 2F's stairs lead to Saffron City via 1F)
- edge: "up", "down", "left" or "right" for a map edge; left out for a warp.
Ways into a building with no map on the site are left out.
Warps already numbered as ways between this page's own maps ("links") are skipped.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import json_out  # noqa: E402
from build_data import area_slug, place_names  # noqa: E402


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    src = Path(sys.argv[1])
    places, _, _ = place_names(src)
    maps = {}  # MAP_* -> map.json
    for f in (src / "data/maps").glob("*/map.json"):
        m = json.loads(f.read_text(encoding="utf-8"))
        maps[m["id"]] = m
    layouts = {l["id"]: l for l in json.loads((src / "data/layouts/layouts.json").read_text())["layouts"] if "id" in l}
    size = lambda mid: (layouts[maps[mid]["layout"]]["width"], layouts[maps[mid]["layout"]]["height"])

    path = ROOT / "data/areas.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    page = {a["name"]: a["id"] for a in data["areas"]}
    shown = {f["map"]: a for a in data["areas"] for f in a["areas"]}  # map name -> its area page
    by_name = {m["name"]: m for m in maps.values()}

    def real(mid):
        """The map a route's edge really leads to: Routes 5 to 8 join a stand-in copy of Saffron City
        (SaffronCity_Connection) that isn't shown here, so their edges lead to SaffronCity."""
        name = maps[mid]["name"]
        base = by_name.get(name.removesuffix("_Connection")) if name.endswith("_Connection") else None
        return base["id"] if base else mid

    def nice(sub):
        for a, b in (("Pokemon", "Pokémon"), ("Players", "Player's"), ("Rivals", "Rival's"), ("Oaks", "Oak's"),
                     ("Copycats", "Copycat's"), ("Loreleis", "Lorelei's"), ("Hall Of Fame", "Hall of Fame")):
            sub = sub.replace(a, b)
        return sub

    def onward(mid, here_area, here_map):
        """A building with no map here that you walk through (a gate): the one other place's map
        it leads to, found within two buildings, or None. When it leads to no other place, the one
        other map on this page it leads to (the 1F under an upstairs floor: Copycat's House 2F's
        stairs lead down through 1F, which has no map, to Saffron City)."""
        seen, todo, found, here = {mid}, [(mid, 0)], set(), set()
        while todo:
            cur, depth = todo.pop()
            nxt = [w["dest_map"] for w in maps[cur].get("warp_events") or []]
            nxt += [c["map"] for c in maps[cur].get("connections") or []]
            for n in nxt:
                if n not in maps or n in seen:
                    continue
                seen.add(n)
                a = shown.get(maps[n]["name"])
                if a:
                    if a["id"] != here_area["id"]:
                        found.add(n)
                    elif maps[n]["name"] != here_map:
                        here.add(n)
                elif depth < 2 and places[n][0] != here_area["name"]:
                    todo.append((n, depth + 1))
                elif depth < 1:
                    todo.append((n, depth + 1))
        if not found:
            return here.pop() if len(here) == 1 else None
        return found.pop() if len({shown[maps[n]["name"]]["id"] for n in found}) == 1 and len(found) == 1 else None

    def dest(here_area, here_map, mid, via_ok=True):
        """Where a way to map `mid` leads, as an exit entry (without x, y)."""
        loc, sub = places[mid]
        sub = nice(sub)
        name = maps[mid]["name"]
        same = loc == here_area["name"]
        e = {"to": (sub or loc) if same else loc}
        a = shown.get(name)
        if a and a["id"] == here_area["id"]:
            e["map"] = name  # another map on this page
        elif a:
            e["area"], e["map"] = a["id"], name
            if len(a["areas"]) > 1 and sub and not same:
                e["to"] = f"{loc} · {sub}"
        else:
            through = onward(mid, here_area, here_map) if via_ok else None
            if through:
                e = {**dest(here_area, here_map, through, False), "via": loc if not sub else sub if same else f"{loc} {sub}"}
            elif not same and loc in page:
                e["area"] = page[loc]  # a building with no map of its own: its place's page
                if sub:
                    e["to"] = f"{loc} · {sub}"
        return e

    count = 0
    for area in data["areas"]:
        multi = len(area["areas"]) > 1
        for fl in area["areas"]:
            m = by_name[fl["map"]]
            linked = {(l["x"], l["y"]) for l in fl.get("links", [])} if multi else set()
            exits = []
            # Warps: a wide doorway (side-by-side tiles to the same map) is one exit.
            groups: list[list] = []
            for w in m.get("warp_events") or []:
                if w["dest_map"] not in maps or w["dest_map"] == m["id"] or (w["x"], w["y"]) in linked:
                    continue  # MAP_DYNAMIC (back where you came from), this map, or a numbered link
                for g in groups:
                    if g[0]["dest_map"] == w["dest_map"] and any(max(abs(o["x"] - w["x"]), abs(o["y"] - w["y"])) == 1 for o in g):
                        g.append(w)
                        break
                else:
                    groups.append([w])
            for g in groups:
                d = dest(area, fl["map"], g[0]["dest_map"])
                if d.get("map") == fl["map"]:
                    continue
                x, y = sorted(o["x"] for o in g)[len(g) // 2], sorted(o["y"] for o in g)[len(g) // 2]
                exits.append({"x": x, "y": y, **d})
            # Edges: the middle of the stretch shared with the neighbour.
            w, h = fl["w"], fl["h"]
            for c in m.get("connections") or []:
                if c["direction"] not in ("up", "down", "left", "right") or c["map"] not in maps:
                    continue
                nw, nh = size(c["map"])
                o = c["offset"]
                if c["direction"] in ("up", "down"):
                    lo, hi = max(0, o), min(w, o + nw)
                    x, y = (lo + hi - 1) // 2, 0 if c["direction"] == "up" else h - 1
                else:
                    lo, hi = max(0, o), min(h, o + nh)
                    x, y = 0 if c["direction"] == "left" else w - 1, (lo + hi - 1) // 2
                if lo >= hi:
                    continue
                d = dest(area, fl["map"], real(c["map"]))
                exits.append({"x": x, "y": y, **d, "edge": c["direction"]})
            fl["exits"] = [e for e in exits if e.get("area") or e.get("map")]  # only ways to a map shown here
            count += len(exits)
    json_out.write(path, data)
    print(f"{count} exits")


if __name__ == "__main__":
    main()
