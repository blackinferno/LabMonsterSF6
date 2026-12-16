from __future__ import annotations

import csv
import sqlite3
import re
from collections import Counter
from pathlib import Path


ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "sf6_moveset.db"
OVERRIDES_CSV = ROOT / "Context" / "move_action_overrides.csv"
REPORT_CSV = ROOT / "Context" / "override_context_gaps.csv"


SLUG_ALIASES = {
    "akuma": "gouki_akuma",
    "gouki": "gouki_akuma",
    "goukiakuma": "gouki_akuma",
    "vega": "vega_mbison",
    "bison": "vega_mbison",
    "mbison": "vega_mbison",
    "m_bison": "vega_mbison",
    "vegambison": "vega_mbison",
}


def normalize_slug(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", value.lower())


def canonical_character_slug(value: str) -> str:
    raw = (value or "").strip()
    if not raw:
        return ""
    lowered = raw.lower().replace("-", "_").replace(" ", "_")
    if lowered in SLUG_ALIASES:
        return SLUG_ALIASES[lowered]
    compact = normalize_slug(lowered)
    if compact in SLUG_ALIASES:
        return SLUG_ALIASES[compact]
    return lowered


def read_overrides(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8", newline="") as f:
        table = list(csv.reader(f))
    if not table:
        return []

    header_idx = None
    for index, row in enumerate(table):
        names = set(cell.strip().lstrip("\ufeff") for cell in row)
        if "character_slug" in names and "move_name_jp" in names:
            header_idx = index
            break
    if header_idx is None:
        header_idx = 0

    header = [cell.strip().lstrip("\ufeff") for cell in table[header_idx]]
    out: list[dict[str, str]] = []
    for raw in table[header_idx + 1 :]:
        if not any(cell.strip() for cell in raw):
            continue
        row: dict[str, str] = {}
        for i, key in enumerate(header):
            row[key] = raw[i] if i < len(raw) else ""
        out.append(row)
    return out


def summarize_input_context(cur: sqlite3.Cursor, slug: str, action_id: int) -> tuple[bool, str]:
    cur.execute(
        """
        SELECT mode
        FROM mmdk_action_inputs
        WHERE character_slug = ? AND action_id = ?
        ORDER BY mode
        """,
        (slug, action_id),
    )
    modes = [row[0] for row in cur.fetchall()]
    uniq_modes = sorted(set(modes))
    return (len(uniq_modes) > 0, " | ".join(uniq_modes))


def summarize_token_context(cur: sqlite3.Cursor, slug: str, action_id: int) -> tuple[bool, str]:
    cur.execute(
        """
        SELECT COALESCE(tokens_text, '')
        FROM mmdk_action_tokens
        WHERE character_slug = ? AND action_id = ?
        LIMIT 1
        """,
        (slug, action_id),
    )
    row = cur.fetchone()
    tokens_text = (row[0] if row else "").strip()
    return (bool(tokens_text), tokens_text)


def main() -> None:
    if not DB_PATH.exists():
        raise SystemExit(f"Missing DB: {DB_PATH}")
    if not OVERRIDES_CSV.exists():
        raise SystemExit(f"Missing overrides CSV: {OVERRIDES_CSV}")

    overrides = read_overrides(OVERRIDES_CSV)
    con = sqlite3.connect(str(DB_PATH))
    cur = con.cursor()

    rows: list[dict[str, str]] = []
    gap_counter = Counter()
    checked = 0

    for row in overrides:
        slug = canonical_character_slug((row.get("character_slug") or row.get("Column1") or "").strip())
        move_name = (row.get("move_name_jp") or row.get("Column2") or "").strip()
        action_id_raw = (row.get("action_id") or row.get("Column3") or "").strip()
        if not slug or not move_name or not action_id_raw.isdigit():
            continue
        action_id = int(action_id_raw)
        checked += 1

        cur.execute(
            """
            SELECT COALESCE(action_name, '')
            FROM mmdk_actions
            WHERE character_slug = ? AND action_id = ?
            LIMIT 1
            """,
            (slug, action_id),
        )
        action_row = cur.fetchone()
        action_name = (action_row[0] if action_row else "").strip()
        has_action_name = bool(action_name)

        has_inputs, input_modes = summarize_input_context(cur, slug, action_id)
        has_tokens, tokens_text = summarize_token_context(cur, slug, action_id)

        gap_flags: list[str] = []
        if not has_action_name:
            gap_flags.append("missing_action_name")
        if not has_inputs:
            gap_flags.append("missing_action_inputs")
        if not has_tokens:
            gap_flags.append("missing_action_tokens")

        if not gap_flags:
            continue

        gap_key = "|".join(gap_flags)
        gap_counter[gap_key] += 1
        rows.append(
            {
                "character_slug": slug,
                "move_name_jp": move_name,
                "action_id": str(action_id),
                "action_name": action_name,
                "has_action_name": "1" if has_action_name else "0",
                "has_action_inputs": "1" if has_inputs else "0",
                "input_modes": input_modes,
                "has_action_tokens": "1" if has_tokens else "0",
                "tokens_text": tokens_text,
                "gap_flags": gap_key,
            }
        )

    con.close()

    fieldnames = [
        "character_slug",
        "move_name_jp",
        "action_id",
        "action_name",
        "has_action_name",
        "has_action_inputs",
        "input_modes",
        "has_action_tokens",
        "tokens_text",
        "gap_flags",
    ]
    with REPORT_CSV.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    print(f"Checked override rows: {checked}")
    print(f"Wrote {REPORT_CSV} ({len(rows)} gaps)")
    for key, count in gap_counter.most_common():
        print(f"  {count:4d}  {key}")


if __name__ == "__main__":
    main()

