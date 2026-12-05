# Development

The site is fully static: plain HTML, CSS and JavaScript, with no build step and
no framework. All game data is pre-extracted and committed.

## Layout

| Path | What it is |
| --- | --- |
| `index.html` | The page |
| `assets/styles.css`, `assets/app.js` | Styling and grid/search/filter logic |
| `data/pokemon.json` | Species list in National Dex order (generated) |
| `sprites/front/NNN.png` | Front sprites by National Dex number (generated) |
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
- `src/data/pokemon/species_info.h`: types
- `graphics/pokemon/*/front.png` + `normal.pal`: front sprites, palette index 0 transparent

Special cases handled by the script:

- **Deoxys:** `front.png` is two stacked 64×64 frames; the game shows the second
  (`DuplicateDeoxysTiles` in `src/decompress.c`), so the script crops to it.
  FireRed's file is used (Attack Forme); LeafGreen's is `front_def.png`.
- **Castform:** uses `castform/normal/`.
- **Unown:** uses `unown/a/`.

## Deployment

Hosted on GitHub Pages straight from the repo root, with no workflow. In
**Settings → Pages**: **Deploy from a branch**, branch `main`, folder `/ (root)`.
Every push to `main` redeploys automatically.
