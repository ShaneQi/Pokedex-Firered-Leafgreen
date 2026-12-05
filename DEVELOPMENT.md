# Development

The site is fully static: plain HTML, CSS and JavaScript, with no build step and
no framework. All game data is pre-extracted and committed.

## Layout

| Path | What it is |
| --- | --- |
| `index.html`, `assets/app.js` | Grid page: Kanto/National filter, search |
| `pokemon.html`, `assets/pokemon.js` | Detail page, `pokemon.html?id=N` |
| `assets/styles.css` | Styles for both pages |
| `data/pokemon.json` | Grid list in National Dex order (generated) |
| `data/pokemon/NNN.json` | Per-species details (generated) |
| `data/matchups.json` | Type chart and each species' strongest move of each type (generated) |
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
- `src/data/pokemon/level_up_learnsets.h` (+ `_pointers.h`), `tmhm_learnsets.h`,
  `tutor_learnsets.h`: who learns what (egg moves are not used)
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

Weaknesses section (detail page):

- Defensive multipliers come from the type chart. Levitate, Flash Fire, Volt Absorb,
  Water Absorb, Thick Fat and Wonder Guard are applied when they are the Pokémon's only
  ability, and mentioned otherwise (see `ABILITY_EFFECTS` in `assets/pokemon.js`).
- Attackers are ranked by move power × multiplier × Attack or Sp. Atk (Gen III decides
  physical/special by move type) × 1.5 for same-type moves.
- Left out: moves whose damage ignores type (Seismic Toss, Dragon Rage, Super Fang…),
  one-hit KOs, Hidden Power, Dream Eater, Snore, and variable-power moves listed with
  power 1 (Low Kick, Return…). Multi-hit moves count their typical total; charge/recharge
  moves and Focus Punch count at half power.

## Deployment

Hosted on GitHub Pages straight from the repo root, with no workflow. In
**Settings → Pages**: **Deploy from a branch**, branch `main`, folder `/ (root)`.
Every push to `main` redeploys automatically.
