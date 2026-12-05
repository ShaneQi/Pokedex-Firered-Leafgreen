#!/usr/bin/env python3
"""Extract FireRed/LeafGreen Pokédex data from a pret/pokefirered checkout.

Usage:
    python3 scripts/build_data.py /path/to/pokefirered

Writes:
    data/pokemon.json        species list in National Dex order
    sprites/front/NNN.png    front sprites with the in-game palette applied

Requires Pillow (pip install pillow).
"""
import json
import re
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent


def read(src: Path, rel: str) -> str:
    return (src / rel).read_text(encoding="utf-8")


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


def species_types(src: Path) -> dict[str, list[str]]:
    text = read(src, "src/data/pokemon/species_info.h")
    out = {}
    for name, block in re.findall(r"\[SPECIES_(\w+)\]\s*=\s*\n\s*\{(.*?)\n    \}", text, re.S):
        m = re.search(r"\.types\s*=\s*\{TYPE_(\w+),\s*TYPE_(\w+)\}", block)
        if m:
            t1, t2 = m.group(1), m.group(2)
            out[name] = [t1] if t1 == t2 else [t1, t2]
    return out


def display_name(raw: str) -> str:
    """'MR. MIME' -> 'Mr. Mime', 'HO-OH' -> 'Ho-Oh', "FARFETCH'D" -> "Farfetch'd"."""
    return re.sub(r"[A-Z][A-Z']*", lambda m: m.group(0)[0] + m.group(0)[1:].lower(), raw)


def gfx_dir(name: str) -> str:
    return name.lower()


def front_sprite_path(src: Path, name: str) -> Path:
    base = src / "graphics/pokemon" / gfx_dir(name)
    if name == "UNOWN":
        return base / "a/front.png"
    if name == "CASTFORM":
        return base / "normal/front.png"
    return base / "front.png"  # Deoxys: FireRed's file (Attack Forme)


def palette_path(src: Path, name: str, sprite: Path) -> Path:
    local = sprite.parent / "normal.pal"
    return local if local.exists() else src / "graphics/pokemon" / gfx_dir(name) / "normal.pal"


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
    im.info["transparency"] = 0  # palette index 0 is transparent on the GBA
    dest.parent.mkdir(parents=True, exist_ok=True)
    im.save(dest, optimize=True, transparency=0)


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    src = Path(sys.argv[1])
    order = national_dex_order(src)
    names = species_names(src)
    types = species_types(src)

    pokemon = []
    for num, name in enumerate(order, start=1):
        sprite = front_sprite_path(src, name)
        export_sprite(sprite, palette_path(src, name, sprite), ROOT / f"sprites/front/{num:03}.png")
        pokemon.append({
            "id": num,
            "name": display_name(names[name]),
            "types": [t.capitalize() for t in types[name]],
            "kanto": num <= 151,
        })

    out = ROOT / "data/pokemon.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(pokemon, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Wrote {len(pokemon)} species to {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
