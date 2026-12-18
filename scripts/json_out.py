"""Write data/*.json on many lines, so a change shows in a diff as the lines that changed rather
than one replaced line. Objects and lists go one entry per line (indented by one space), except a
short one holding only plain values (numbers, strings, true/false/null), which stays on one line:
coordinates, a level range, a trainer's party member."""
import json
from pathlib import Path

INLINE_MAX = 100  # longest a plain-values object or list can be and stay on one line


def _key(k) -> str:
    """A key as json writes it, always a string (1 -> "1", True -> "true"): {k: 0} without its ": 0}"."""
    return json.dumps({k: 0}, ensure_ascii=False)[1:-4]


def _plain(v) -> bool:
    return not isinstance(v, (dict, list))


def _fmt(v, depth: int) -> str:
    if _plain(v):
        return json.dumps(v, ensure_ascii=False)
    items = list(v.items()) if isinstance(v, dict) else list(v)
    open_, close = ("{", "}") if isinstance(v, dict) else ("[", "]")
    if not items:
        return open_ + close
    flat = json.dumps(v, ensure_ascii=False, separators=(",", ":"))
    if all(_plain(x[1] if isinstance(v, dict) else x) for x in items) and len(flat) <= INLINE_MAX:
        return flat
    pad = " " * (depth + 1)
    if isinstance(v, dict):
        lines = [f"{pad}{_key(k)}:{_fmt(x, depth + 1)}" for k, x in items]
    else:
        lines = [f"{pad}{_fmt(x, depth + 1)}" for x in items]
    return open_ + "\n" + ",\n".join(lines) + "\n" + " " * depth + close


def dumps(obj) -> str:
    return _fmt(obj, 0) + "\n"


def write(path: Path, obj) -> None:
    Path(path).write_text(dumps(obj), encoding="utf-8")
