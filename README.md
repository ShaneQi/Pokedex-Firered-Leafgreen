# Pokédex — FireRed & LeafGreen

A static Pokédex website covering only Pokémon FireRed / LeafGreen, built from
the [pret/pokefirered](https://github.com/pret/pokefirered) decompilation.

## View locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Deploy (GitHub Pages)

`.github/workflows/pages.yml` publishes `index.html`, `assets/`, `data/` and
`sprites/` on every push to `main`. One-time setup: in the repo's
**Settings → Pages**, set **Source** to **GitHub Actions**.

## Rebuild the data

`data/pokemon.json` and `sprites/` are generated from a pokefirered checkout:

```bash
git clone --depth 1 https://github.com/pret/pokefirered.git /tmp/pokefirered
pip install pillow
python3 scripts/build_data.py /tmp/pokefirered
```

Sources used:

- `include/constants/pokedex.h` — National Dex order (1–386)
- `src/data/text/species_names.h` — names
- `src/data/pokemon/species_info.h` — types
- `graphics/pokemon/*/front.png` + `normal.pal` — front sprites
