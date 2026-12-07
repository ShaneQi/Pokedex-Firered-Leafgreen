# Development

The site is fully static: plain HTML, CSS and JavaScript, with no build step and
no framework. All game data is pre-extracted and committed.

## Layout

| Path | What it is |
| --- | --- |
| `index.html`, `assets/app.js` | Grid page: Kanto/National filter, search |
| `pokemon.html`, `assets/pokemon.js` | Pokémon page, `pokemon.html?id=N` |
| `moves.html`, `assets/moves.js` | Moves index: search, type/category filters, sorting |
| `move.html`, `assets/move.js` | Move page, `move.html?id=<slug>` (e.g. `thunder-punch`) |
| `areas.html`, `assets/areas.js` | Areas index: grouped by region/island, search by place or Pokémon |
| `area.html`, `assets/area.js` | Area page, `area.html?id=<slug>` (e.g. `mt-moon`) |
| `assets/common.js` | Helpers shared by every page (move rows, Kanto/National choice, region map, header search, the move popover: tapping any `move.html?id=` link or `[data-move]` element shows its info) |
| `assets/styles.css` | Styles for every page |
| `data/pokemon.json` | Grid list in National Dex order (generated) |
| `data/pokemon/NNN.json` | Per-species details (generated) |
| `data/matchups.json` | Type chart and each species' strongest move of each type (generated) |
| `data/moves.json` | Every move's details, keyed by slug (generated) |
| `data/areas.json` | Every place, its floors with maps and what's on them, and trainers (generated) |
| `data/move-learners.json` | Which species learn each move, and how (generated) |
| `images/maps/<key>.png` | Kanto and Sevii Islands region maps (generated) |
| `images/areas/<Map>.png` | Each map drawn whole, with its people and item balls (generated) |
| `images/npcs/<gfx>.png` | Trainers' overworld sprites (generated) |
| `scripts/map_render.py` | Draws maps from layouts, tilesets and object sprites |
| `assets/save.js` | Reads a save file in the browser (`DexSaveFile.parse`) |
| `assets/save-page.js`, `save.html` | My save page: import, party, boxes, progress |
| `types.html`, `assets/types.js` | Types tab: a card per type and the type chart |
| `type.html`, `assets/type.js` | A type's page (`?id=fire`): matchups, its Pokémon, its moves |
| `info.html`, `assets/info.js` | Info page: how battles work (priority, physical/special and natures built from `data/`) |
| `data/save-meta.json` | Game numbers (species, items, moves), flags and EXP tables for reading saves (generated) |
| `data/base-stats.json` | Base stats (HP, Atk, Def, SpA, SpD, Spe) and abilities, for a saved Pokémon's stats (generated) |
| `scripts/stamp_assets.py` | Version-stamps scripts, styles and data URLs; **run before every commit** |
| `scripts/save_meta.py` | Builds `data/save-meta.json` from the `#define`s in pokefirered |
| `scripts/map_data.py` | Finds items, hidden items, trainers, shops, gifts and tutors on each map |
| `sprites/front/NNN.png`, `sprites/shiny/NNN.png` | Front sprites, normal and shiny palettes (generated) |
| `scripts/build_data.py` | Extracts `data/` and `sprites/` from pokefirered |
| `.nojekyll` | Tells GitHub Pages to serve files as-is |

## Preview locally

`app.js` loads `data/pokemon.json` with `fetch()`, which browsers block for
`file://` pages, so serve the folder over HTTP:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Regenerate the data

Only needed when changing what gets extracted. Requires Python 3 and Pillow.

```bash
git clone --depth 1 https://github.com/pret/pokefirered.git /tmp/pokefirered
pip install pillow
python3 scripts/build_data.py /tmp/pokefirered
```

Sources in pokefirered:

- `include/constants/pokedex.h`: National Dex order (1–386)
- `src/data/text/species_names.h`: names (converted from in-game ALL CAPS)
- `src/data/pokemon/species_info.h`: types, base stats, abilities, EV yield, catch rate,
  exp. yield, friendship, growth rate, gender ratio, egg groups/cycles, wild held items,
  Safari Zone flee rate
- `src/data/pokemon/pokedex_entries.h`: category, height, weight
- `src/data/pokemon/pokedex_text_fr.h`, `pokedex_text_lg.h`: FireRed and LeafGreen entries
- `src/data/text/abilities.h`: ability names and descriptions
- `src/data/items.json`: item names
- `src/battle_main.c` (`gTypeEffectiveness`): Gen III type chart
- `src/data/battle_moves.h`, `src/data/text/move_names.h`: move type, power, effect, names
- `src/move_descriptions.c`: move descriptions
- `src/data/pokemon/level_up_learnsets.h` (+ `_pointers.h`), `tmhm_learnsets.h`,
  `tutor_learnsets.h`, `egg_moves.h`: who learns what
- `src/data/pokemon/evolution.h`: evolution chains, and passing egg moves down
  evolution lines (egg moves are only listed for the base species, e.g. Pichu for Pikachu)
- `src/field_specials.c` (`CapeBrinkGetMoveToTeachLeadPokemon`): the Cape Brink tutor
  (Frenzy Plant / Blast Burn / Hydro Cannon), added by hand as it isn't in the tutor table
- `src/data/wild_encounters.json`: wild encounter tables per map and version, with slot rates
- `data/maps/*/map.json` + `src/data/region_map/region_map_sections.json`: place names
- `data/maps/*/scripts.inc`, `src/roamer.c`, `src/data/ingame_trades.h`: gifts, trades,
  Game Corner prizes and one-off battles, copied by hand into `SPECIAL` in the script
- `graphics/region_map/region_map.png` + `.pal` and `kanto.bin`, `sevii_*.bin`: the region
  map images, drawn tile by tile from the tilemaps; `src/data/region_map/region_map_layout_*.h`:
  which map section each 8px cell belongs to (both the map and dungeon layers)
- `graphics/pokemon/*/front.png` + `normal.pal` / `shiny.pal`: sprites, palette index 0 transparent

Text conventions:

- Game text writes names in caps (`PIDGEY`, `GRASS`); these are converted to title case
  to match the site, keeping acronyms such as HP, PP and KO.
- Imperial height/weight use the same rounding as `DexScreen_PrintMonHeight` /
  `DexScreen_PrintMonWeight` in `src/pokedex_screen.c`.
- Wild held items: the common slot is 50%, the rare slot 5%; the same item in both
  slots means it is always held.

Special cases handled by the script:

- **Deoxys:** `front.png` is two stacked 64×64 frames; the game shows the second
  (`DuplicateDeoxysTiles` in `src/decompress.c`), so the script crops to it.
  FireRed's file is used (Attack Forme); LeafGreen's is `front_def.png`.
- **Castform:** uses `castform/normal/`.
- **Unown:** uses `unown/a/`.

Moves:

- Category is Physical/Special by the move's type (Gen III rule), Status if power is 0.
- Power 1 in the game data means variable or fixed damage (Seismic Toss, Low Kick…) and
  is shown as "—".

Evolution:

- Each species' JSON holds its whole family tree from the earliest stage.
- Friendship day/night evolutions (Espeon, Umbreon) are flagged as impossible in
  FireRed/LeafGreen: the time checks are commented out in `GetEvolutionTargetSpecies`
  (`src/pokemon.c`) since the games have no clock. Feebas → Milotic is flagged too, as
  Beauty can only be raised with Ruby/Sapphire/Emerald Pokéblocks.
- Shedinja only needs a free party slot (`src/evolution_scene.c`), no Poké Ball.

Where to find:

- A species' chance in an area is the sum of the encounter slots it fills for that method
  (fishing is split by rod: slots 0–1 Old Rod, 2–4 Good Rod, 5–9 Super Rod).
- Rows that are the same in both versions are merged; rows that are the same across
  floors/rooms of one place are merged, and the floor list is dropped when it covers all
  of them.
- `data/areas.json` holds the same encounters by place (region-map section), then by
  floor/room (the map name after the section's name, e.g. `MtMoon_B1F` → B1F), then by
  method. Sevii places get their island from the map name (`FiveIsland_LostCave_*`);
  Mt. Ember is set to One Island by hand. Gifts/trades are placed by the longest
  region-map name their place starts with (`SPECIAL_AREAS` covers the exceptions).
- Areas are ordered by `STORY` in the script (chapters by badge, then Sevii, post-game,
  event islands); the build fails if an area is missing from it.
- Region map: the images are cropped to the map (no top bar/borders) and the "switch map"
  button is painted over with sea. On the cropped 192×144 image the 22×15 grid of 8px cells
  starts at (8, 16) (on screen the cursor grid starts at (32, 32), see `region_map.c`).
  Tanoby's seven chambers are drawn at Tanoby Chambers; S.S. Anne, Silph Co. and the
  Underground Path have no cell, so their page highlights where you enter them.
- Altering Cave's alternative tables are skipped: they need a Mystery Gift that was never
  released, so only Zubat appears.
- Gifts, trades, prizes, static battles (`givemon`, `giveegg`, `setwildbattle`,
  `seteventmon`) and the roamer are in `SPECIAL`. The Pokémon Tower Marowak is left out
  (it can't be caught); Lugia, Ho-Oh and Deoxys are marked as event-only.
- Species with no encounter get "evolve from X" if the pre-evolution can be obtained and
  the evolution is possible, or "breed X" if they are the egg species of an obtainable,
  breedable family (Azurill and Wynaut need incense FRLG doesn't have). Anything left is
  shown as trade-only.

Area maps and what's on them (`map_render.py`, `map_data.py`):

- Every outdoor map and cave is drawn; indoor maps only if they have wild Pokémon or
  something listed below. Prototype (link-cable) maps are skipped.
- Drawing: `data/layouts/layouts.json` gives each map's block data (`map.bin`, u16 per
  16×16 metatile, id = low 10 bits) and tilesets. Each metatile is 8 tile entries (bottom
  layer 4, top layer 4; tile = low 10 bits, h/v flip bits 10/11, palette = top 4 bits).
  Primary tilesets hold tiles/metatiles 0–639 and palettes 0–6, secondary ones the rest.
  A tileset's folder is found through its tiles' `INCBIN` (`src/data/tilesets/graphics.h`,
  `src/graphics.c` for General). Images are saved as palette PNGs when they fit (lossless).
- People and item balls: `object_events` with the first frame facing the way their
  `MOVEMENT_TYPE_FACE_*` says (down otherwise), via `object_event_graphics_info*.h`,
  `object_event_pic_tables.h` and the palette tag table in `event_object_movement.c`.
- Item balls: `finditem` in the object's script. Hidden items: `bg_events` of type
  `hidden_item` (the Game Corner's are coins: `ITEM_NONE` with a `*_COINS` flag).
- Trainers: `trainerbattle_*` in the object's script, plus scripted ones in the map's
  `scripts.inc` (the rival, with "Has <starter>"). Parties from `trainer_parties.h`; prize
  money is 4 × last Pokémon's level × the class's `gTrainerMoneyTable` value (×2 for doubles).
- Shops: `pokemart` lists with prices from `items.json`. Gifts: `giveitem`, `giveitem_msg`
  and `additem` up to 4 scripts deep from the person; gifts with no person (story events)
  have no spot on the map. Tutors: `MOVETUTOR_*`.
- Places with no region-map cell are drawn on their host's cells (S.S. Anne → Vermilion
  City, Silph Co. → Saffron City, Rocket Hideout → Celadon City, and so on; see
  `main()` in the script).

Save files (`assets/save.js`, `scripts/save_meta.py`):

- The save is read entirely in the browser. Layout from pokefirered's `include/save.h`
  and `src/save.c`: two slots of 14 sectors (0x1000 each, 3968 data bytes, footer with id,
  checksum, signature 0x08012025, counter). The newest complete slot wins. A `.dmsync` file
  is a Delta wrapper around the same sectors; the sector alignment is found from the footer
  signature, so both work.
- SaveBlock2: trainer name/ID, Pokédex owned/seen bits. SaveBlock1: party (100-byte
  Pokémon), money and coins (XORed with the key in SaveBlock2), bag pockets (quantities XORed
  with the key), event flags (`seen`/`flags`, 0x120 bytes). PC storage: `currentBox`, then 14
  boxes of 30 × 80-byte Pokémon, then box names.
- Pokémon: the 48-byte substructure block is XORed with personality ^ OT ID and ordered by
  `personality % 24` (`GetSubstruct`). Level comes from the party byte, or from EXP for boxed
  Pokémon.
- Progress is matched to the site's data by flag number: `save-meta.json` maps the
  `FLAG_*` names in the scripts to numbers; `areas.json` items and gifts carry a `flag`, and
  trainers carry `flag` (`TRAINER_FLAGS_START` + trainer number).
- The save lives in `localStorage.dexSave`; `dexSaveHidden` = "1" hides its progress.
  `Dex.save` is null while hidden (so every page drops its indicators), `Dex.storedSave` is
  the save regardless; the My save page always uses the stored one. The header switch is
  added by `common.js` only when a save is stored.
- Weaknesses with a save: `renderMatchups` lists only the save's Pokémon, scoring each move it
  knows, level-up moves up to its level and TMs/HMs in the bag or PC (`move-learners.json`),
  using `moves.json`'s `rank` (the same `ranking_power` as `best_moves_by_type`).
- Rival variants share a fight: `Dex.trainerKey` drops the starter suffix when counting.

Header search:

- `assets/common.js` adds the search box to every page's header and searches every entry
  of `Dex.searchSources`. A new tab adds itself there with a label and a loader returning
  `[{name, url, sub?, img?, keys?}]`.

Weaknesses section (Pokémon page):

- Defensive multipliers come from the type chart. Levitate, Flash Fire, Volt Absorb,
  Water Absorb, Thick Fat and Wonder Guard are applied when they are the Pokémon's only
  ability, and mentioned otherwise (see `ABILITY_EFFECTS` in `assets/pokemon.js`).
- Every attacker with a damaging move the target isn't immune to is listed (not only
  super-effective ones), ranked by its best move's score; the move-type chips cover every type
  that can hurt it, most effective first. The list shows 12, then "Show all".
- Attackers are ranked by move power × multiplier × Attack or Sp. Atk (Gen III decides
  physical/special by move type) × 1.5 for same-type moves.
- Left out: moves whose damage ignores type (Seismic Toss, Dragon Rage, Super Fang…),
  one-hit KOs, Hidden Power, Dream Eater, Snore, and variable-power moves listed with
  power 1 (Low Kick, Return…), and egg moves. Multi-hit moves count their typical total; charge/recharge
  moves and Focus Punch count at half power.

## Deployment

Hosted on GitHub Pages straight from the repo root, with no workflow. In
**Settings → Pages**: **Deploy from a branch**, branch `main`, folder `/ (root)`.
Every push to `main` redeploys automatically.

Caching:

- GitHub Pages lets browsers keep files for 10 minutes (Safari often longer), so a new page
  could run an old script. `python3 scripts/stamp_assets.py` adds `?v=<hash>` to every script
  and stylesheet in the HTML pages and sets `Dex.DATA_VERSION` (data files are fetched through
  `Dex.json`, which adds it). Run it after any change to `assets/` or `data/`, before committing;
  running it again changes nothing. Load data with `Dex.json`, not `fetch`, so it gets the version.
