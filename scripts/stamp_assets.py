"""Version-stamp the site's files so browsers fetch the new ones after an update.

GitHub Pages lets browsers keep files for 10 minutes (and Safari often longer), so a page
could run a new HTML file with an old script. Run this before committing a change:

    python3 scripts/stamp_assets.py

It sets Dex.DATA_VERSION in assets/common.js to a hash of data/ (data files are fetched
with ?v=<it>), then gives every script and stylesheet in the HTML pages ?v=<hash of that file>.
"""
import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def digest(paths) -> str:
    h = hashlib.sha1()
    for p in sorted(paths):
        h.update(p.relative_to(ROOT).as_posix().encode())
        h.update(p.read_bytes())
    return h.hexdigest()[:10]


def main() -> None:
    common = ROOT / "assets/common.js"
    data_version = digest(p for p in (ROOT / "data").rglob("*.json"))
    text = common.read_text(encoding="utf-8")
    new = re.sub(r'DATA_VERSION: "[^"]*"', f'DATA_VERSION: "{data_version}"', text, count=1)
    if new == text and f'DATA_VERSION: "{data_version}"' not in text:
        raise SystemExit("DATA_VERSION not found in assets/common.js")
    common.write_text(new, encoding="utf-8")

    def stamp(m: re.Match) -> str:
        attr, path = m.group(1), m.group(2)
        return f'{attr}="{path}?v={digest([ROOT / path])}"'

    for page in sorted(ROOT.glob("*.html")):
        text = page.read_text(encoding="utf-8")
        new = re.sub(r'(src|href)="(assets/[^"?]+\.(?:js|css))(?:\?v=[^"]*)?"', stamp, text)
        if new != text:
            page.write_text(new, encoding="utf-8")
    print(f"data {data_version}; stamped {len(list(ROOT.glob('*.html')))} pages")


if __name__ == "__main__":
    main()
