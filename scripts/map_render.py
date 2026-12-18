"""Draw whole FireRed/LeafGreen maps, and their people and item balls, from pokefirered.

A map's layout is a grid of 16x16 metatiles; each metatile is two layers of four 8x8 tiles
from the map's primary tileset (tiles/metatiles 0-639, palettes 0-6) and secondary
tileset (from 640, palettes 7-12).
"""
import json
import re
import struct
from pathlib import Path

from PIL import Image

NUM_PRIMARY = 640
# Which frame of an overworld sprite sheet faces which way (right is left, mirrored).
FACING_FRAME = {"down": 0, "up": 1, "left": 2, "right": 2}


def _pal(path: Path) -> list[tuple]:
    lines = path.read_text().split("\n")
    return [tuple(map(int, line.split())) for line in lines[3:3 + int(lines[2])]]


def _indexed(img: Image.Image, pal: list[tuple]) -> Image.Image:
    """An indexed image as RGBA, palette index 0 transparent."""
    w, h = img.size
    src = img.load()
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = out.load()
    for y in range(h):
        for x in range(w):
            c = src[x, y] & 15
            if c:
                px[x, y] = pal[c] + (255,)
    return out


class MapRenderer:
    def __init__(self, src: Path):
        self.src = src
        layouts = json.loads((src / "data/layouts/layouts.json").read_text())["layouts"]
        self.layouts = {l["id"]: l for l in layouts if "id" in l}
        self._tilesets: dict[str, tuple] = {}
        self._metatiles: dict[tuple, Image.Image] = {}
        self._sprites: dict[tuple, Image.Image | None] = {}
        text = lambda rel: (src / rel).read_text()
        gfx_h = text("src/data/object_events/object_event_graphics.h")
        self._info_ptrs = dict(re.findall(r"\[(OBJ_EVENT_GFX_\w+)\]\s*=\s*&(\w+)",
                                          text("src/data/object_events/object_event_graphics_info_pointers.h")))
        self._info = text("src/data/object_events/object_event_graphics_info.h")
        self._pics = dict(re.findall(r"const u16 (gObjectEventPic_\w+)\[\] = INCBIN_U16\(\"([^\"]+)\.4bpp\"\)", gfx_h))
        self._pal_files = dict(re.findall(r"const u16 (gObjectEventPal_\w+)\[\] = INCBIN_U16\(\"([^\"]+)\.gbapal\"\)", gfx_h))
        self._pal_tags = {tag: sym for sym, tag in re.findall(r"\{(gObjectEventPal_\w+),\s*(OBJ_EVENT_PAL_TAG_\w+)\}",
                                                               text("src/event_object_movement.c"))}
        self._pic_tables = text("src/data/object_events/object_event_pic_tables.h")

    def _tileset_dir(self, sym: str) -> Path:
        """gTileset_SeviiIslands67 -> data/tilesets/secondary/sevii_islands_67 (via its tiles' INCBIN)."""
        if not hasattr(self, "_tile_dirs"):
            headers = (self.src / "src/data/tilesets/headers.h").read_text()
            # Most tileset graphics are in src/data/tilesets/graphics.h; the primary General one is in src/graphics.c.
            graphics = (self.src / "src/data/tilesets/graphics.h").read_text() + (self.src / "src/graphics.c").read_text()
            incbin = dict(re.findall(r"(gTilesetTiles_\w+)\[\] = INCBIN_U32\(\"([^\"]+)/tiles\.4bpp", graphics))
            self._tile_dirs = {ts: self.src / incbin[tiles] for ts, tiles in
                               re.findall(r"struct Tileset (gTileset_\w+) =\s*\{.*?\.tiles = (gTilesetTiles_\w+)",
                                          headers, re.S) if tiles in incbin}
        return self._tile_dirs[sym]

    def _metatile_dir(self, sym: str) -> Path:
        """A tileset's metatiles can live apart from its tiles (SilphCo uses Condominiums' tiles)."""
        if not hasattr(self, "_meta_dirs"):
            headers = (self.src / "src/data/tilesets/headers.h").read_text()
            metas = (self.src / "src/data/tilesets/metatiles.h").read_text()
            incbin = dict(re.findall(r"(gMetatiles_\w+)\[\] = INCBIN_U16\(\"([^\"]+)/metatiles\.bin", metas))
            self._meta_dirs = {ts: self.src / incbin[m] for ts, m in
                               re.findall(r"struct Tileset (gTileset_\w+) =\s*\{.*?\.metatiles = (gMetatiles_\w+)",
                                          headers, re.S) if m in incbin}
        return self._meta_dirs.get(sym) or self._tileset_dir(sym)

    def _tileset(self, primary: str, secondary: str):
        key = (primary, secondary)
        if key not in self._tilesets:
            p, s = self._tileset_dir(primary), self._tileset_dir(secondary)
            pals = [_pal(p / f"palettes/{i:02}.pal") for i in range(7)] + \
                   [_pal(s / f"palettes/{i:02}.pal") for i in range(7, 16)]

            def tiles(d):
                im = Image.open(d / "tiles.png")
                cols = im.size[0] // 8
                return [im.crop((t % cols * 8, t // cols * 8, t % cols * 8 + 8, t // cols * 8 + 8))
                        for t in range(cols * (im.size[1] // 8))]

            def metas(d):
                b = (d / "metatiles.bin").read_bytes()
                return [struct.unpack_from("<8H", b, i) for i in range(0, len(b), 16)]

            blank = Image.new("P", (8, 8))
            t = tiles(p)
            t += [blank] * (NUM_PRIMARY - len(t)) + tiles(s)
            m = metas(self._metatile_dir(primary))
            m += [(0,) * 8] * (NUM_PRIMARY - len(m)) + metas(self._metatile_dir(secondary))
            self._tilesets[key] = (pals, t, m)
        return self._tilesets[key]

    def _metatile(self, key, mid: int) -> Image.Image:
        if (key, mid) in self._metatiles:
            return self._metatiles[(key, mid)]
        pals, tiles, metas = self._tileset(*key)
        img = Image.new("RGBA", (16, 16), (0, 0, 0, 255))
        for i, e in enumerate(metas[mid] if mid < len(metas) else (0,) * 8):
            layer, q = divmod(i, 4)
            t, hf, vf, p = e & 0x3FF, e >> 10 & 1, e >> 11 & 1, e >> 12
            if t >= len(tiles):
                continue
            tile = tiles[t]
            if hf:
                tile = tile.transpose(Image.FLIP_LEFT_RIGHT)
            if vf:
                tile = tile.transpose(Image.FLIP_TOP_BOTTOM)
            rgba = _indexed(tile, pals[p])
            pos = (q % 2 * 8, q // 2 * 8)
            if layer == 0:  # the bottom layer's colour 0 is drawn too
                bg = Image.new("RGBA", (8, 8), pals[p][0] + (255,))
                bg.alpha_composite(rgba)
                img.paste(bg, pos)
            else:
                img.alpha_composite(rgba, pos)
        self._metatiles[(key, mid)] = img
        return img

    def sprite(self, gfx: str, facing: str = "down") -> Image.Image | None:
        """An object event's overworld sprite, or None if it has no plain sprite sheet."""
        if (gfx, facing) in self._sprites:
            return self._sprites[(gfx, facing)]
        img = None
        sym = self._info_ptrs.get(gfx)
        block = sym and re.search(rf"{sym} =\s*\{{(.*?)\n\}};", self._info, re.S)
        if block:
            get = lambda f: re.search(rf"\.{f} = (\w+)", block.group(1)).group(1)
            w, h, table, tag = int(get("width")), int(get("height")), get("images"), get("paletteTag")
            m = re.search(rf"{table}\[\] = \{{\s*\w+\((gObjectEventPic_\w+)", self._pic_tables)
            if m and m.group(1) in self._pics and tag in self._pal_tags:
                sheet = Image.open(self.src / (self._pics[m.group(1)] + ".png"))
                f = FACING_FRAME[facing] if sheet.size[0] // w > 2 else 0
                img = _indexed(sheet.crop((f * w, 0, f * w + w, h)),
                               _pal(self.src / (self._pal_files[self._pal_tags[tag]] + ".pal")))
                if facing == "right":
                    img = img.transpose(Image.FLIP_LEFT_RIGHT)
        self._sprites[(gfx, facing)] = img
        return img

    @staticmethod
    def facing(movement: str) -> str:
        """MOVEMENT_TYPE_FACE_LEFT -> left; anything that turns or walks is drawn facing down."""
        m = re.fullmatch(r"MOVEMENT_TYPE_FACE_(UP|DOWN|LEFT|RIGHT)", movement or "")
        return m.group(1).lower() if m else "down"

    def lookalike_walls(self, map_json: dict) -> list[list[int]]:
        """Tiles you can't walk onto that are drawn like floor you can: [[x, y], ...].

        A map.bin block is a metatile id (bits 0-9) and its collision (bits 10-11). A blocked
        block counts when its metatile looks the same (a few pixels apart at most) as a metatile
        the map uses for walkable floor, as in the Fuchsia Gym, whose walls are invisible."""
        lay = self.layouts[map_json["layout"]]
        key = (lay["primary_tileset"], lay["secondary_tileset"])
        data = (self.src / lay["blockdata_filepath"]).read_bytes()
        w, h = lay["width"], lay["height"]
        blocks = [struct.unpack_from("<H", data, i * 2)[0] for i in range(w * h)]
        floor = {b & 0x3FF for b in blocks if not b >> 10 & 3}
        def pixels(mid):  # the metatile's 256 pixels, 4 bytes (RGBA) each
            raw = self._metatile(key, mid).tobytes()
            return [raw[i:i + 4] for i in range(0, len(raw), 4)]

        def lookalike(mid):
            mine = pixels(mid)
            return any(sum(a != b for a, b in zip(mine, pixels(f))) <= 16 for f in floor)
        same: dict[int, bool] = {}
        walls = []
        for i, b in enumerate(blocks):
            mid = b & 0x3FF
            if b >> 10 & 3 and mid not in floor:
                if mid not in same:
                    same[mid] = lookalike(mid)
                if same[mid]:
                    walls.append([i % w, i // w])
        return walls

    def render(self, map_json: dict) -> Image.Image:
        """The whole map, with its object events drawn where they stand."""
        lay = self.layouts[map_json["layout"]]
        key = (lay["primary_tileset"], lay["secondary_tileset"])
        data = (self.src / lay["blockdata_filepath"]).read_bytes()
        w, h = lay["width"], lay["height"]
        out = Image.new("RGBA", (w * 16, h * 16))
        for i in range(w * h):
            block = struct.unpack_from("<H", data, i * 2)[0]
            out.paste(self._metatile(key, block & 0x3FF), (i % w * 16, i // w * 16))
        for o in map_json.get("object_events", []):
            if o.get("type", "object") != "object":
                continue
            s = self.sprite(o.get("graphics_id"), self.facing(o.get("movement_type", "")))
            if s:
                out.alpha_composite(s, (o["x"] * 16 + (16 - s.size[0]) // 2, o["y"] * 16 + 16 - s.size[1]))
        return out.convert("RGB")
