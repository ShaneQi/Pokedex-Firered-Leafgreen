#!/usr/bin/env python3
"""Build data/pronunciations.json: how to say each Pokémon's name in English.

The game has no pronunciations, so these come from outside pokefirered: the respellings
printed in the official Pokémon Essential Handbooks (Scholastic, licensed by The Pokémon
Company), as collected on Serebii's pronunciation pages:

    https://serebii.net/pokemon/pronunciation/gen1pokemon.shtml  (and gen2, gen3)

Usage:
    python3 scripts/pronunciation_data.py PAGE.html|PAGE.pdf [...]

Pass the saved Gen 1-3 pages, as HTML or printed to PDF (read with pdftotext -layout). Each entry on a page is "#0001", an icon, then the name,
type icons and the respelling as plain text. Entries found are merged into the existing
file (keyed by National Dex number), so pages can be added one at a time.
"""
import html
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "pronunciations.json"


def tokens(page):
    page = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", page)
    text = re.sub(r"(?s)<[^>]+>", "\n", page)
    return [t for t in (html.unescape(x).strip() for x in text.split("\n")) if t]


def parse(page, names):
    toks = tokens(page)
    found = {}
    for i, t in enumerate(toks):
        m = re.fullmatch(r"#0*(\d+)", t)
        if not m or not 1 <= int(m.group(1)) <= 386:
            continue
        n = int(m.group(1))
        # The respelling is the last text before the next entry's number.
        j = i + 1
        while j < len(toks) and not re.fullmatch(r"#\d{3,4}", toks[j]):
            j += 1
        chunk = toks[i + 1:j]
        if names[n] not in chunk:
            print(f"warning: #{n} {names[n]} not found in its entry: {chunk[:6]}", file=sys.stderr)
            continue
        say = chunk[-1]
        if say == names[n] or not re.search(r"[A-Za-z]", say):
            print(f"warning: #{n} has no respelling: {chunk}", file=sys.stderr)
            continue
        found[n] = say
    return found


def parse_pdf(path, names):
    """A printed page: each entry is one line, "#0001   Bulbasaur   BUL-ba-sore   <sidebar text>"."""
    text = subprocess.run(["pdftotext", "-layout", str(path), "-"], capture_output=True, text=True).stdout
    found = {}
    for line in text.splitlines():
        m = re.search(r"#0*(\d{1,3})\b\s{2,}(.*)$", line)
        if not m or not 1 <= int(m.group(1)) <= 386:
            continue
        n, parts = int(m.group(1)), re.split(r"\s{2,}", m.group(2).strip())
        # Nidoran♀/♂ print as "Nidoran" (the symbol is an image), and the second one's name can drop off.
        if parts and parts[0].replace(" ", "") == re.sub(r"[♀♂]", "", names[n]).replace(" ", ""):
            parts = parts[1:]
        elif n != 32:
            print(f"warning: #{n} {names[n]} not found on its line: {parts[:3]}", file=sys.stderr)
            continue
        if parts:
            found[n] = parts[0]
    return found


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    names = {p["id"]: p["name"] for p in json.loads((ROOT / "data" / "pokemon.json").read_text())}
    data = {int(k): v for k, v in json.loads(OUT.read_text()).items()} if OUT.exists() else {}
    for path in sys.argv[1:]:
        got = parse_pdf(path, names) if path.lower().endswith(".pdf") else \
            parse(Path(path).read_text(encoding="utf-8", errors="replace"), names)
        print(f"{path}: {len(got)} Pokémon")
        data.update(got)
    OUT.write_text(json.dumps({str(k): data[k] for k in sorted(data)}, ensure_ascii=False, indent=0) + "\n")
    missing = [n for n in names if n not in data]
    print(f"{len(data)} of {len(names)} Pokémon have a pronunciation" + (f"; missing {len(missing)}" if missing else ""))


if __name__ == "__main__":
    main()
