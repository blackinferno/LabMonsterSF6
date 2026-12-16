# sf6_import_frame_command_map.py
# Import manual frame-data -> command mappings into the moveset DB.

from __future__ import annotations

import csv
import json
import re
import sqlite3
from pathlib import Path


ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "sf6_moveset.db"
CSV_PATH = ROOT / "Context" / "frame_command_mapping.csv"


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


def canonical_character_slug(value: str) -> str:
    raw = (value or "").strip()
    if not raw:
        return ""
    lowered = raw.lower().replace("-", "_").replace(" ", "_")
    if lowered in SLUG_ALIASES:
        return SLUG_ALIASES[lowered]
    compact = re.sub(r"[^a-z0-9]", "", lowered)
    if compact in SLUG_ALIASES:
        return SLUG_ALIASES[compact]
    return lowered


def normalize_tokens(value: str) -> str:
    return re.sub(r"\s+", "", value or "")


def parse_alternatives(value: str) -> list[str]:
    if not value:
        return []
    cleaned = value.replace("／", "/").replace("|", "/")
    parts = [normalize_tokens(part) for part in cleaned.split("/")]
    return [part for part in parts if part]


def ensure_table(cur: sqlite3.Cursor) -> None:
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS frame_command_inputs (
            id INTEGER PRIMARY KEY,
            character_slug TEXT NOT NULL,
            control_type TEXT NOT NULL,
            move_name_jp TEXT NOT NULL,
            manual_classic TEXT,
            manual_modern_full TEXT,
            manual_modern_short TEXT,
            manual_classic_json TEXT,
            manual_modern_full_json TEXT,
            manual_modern_short_json TEXT,
            source TEXT,
            UNIQUE(character_slug, control_type, move_name_jp)
        )
        """
    )
    existing = {row[1] for row in cur.execute("PRAGMA table_info(frame_command_inputs)")}
    for column in ("manual_classic_json", "manual_modern_full_json", "manual_modern_short_json"):
        if column not in existing:
            cur.execute(f"ALTER TABLE frame_command_inputs ADD COLUMN {column} TEXT")


def main() -> None:
    if not DB_PATH.exists():
        raise SystemExit(f"Missing DB: {DB_PATH}")
    if not CSV_PATH.exists():
        raise SystemExit(f"Missing CSV: {CSV_PATH}")

    con = sqlite3.connect(str(DB_PATH))
    cur = con.cursor()
    ensure_table(cur)
    cur.execute("DELETE FROM frame_command_inputs WHERE lower(control_type) NOT IN ('classic', 'modern')")

    with CSV_PATH.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        allowed_controls = {"classic", "modern"}
        legacy_control_aliases = {"akuma", "gouki", "mbison", "bison", "vega", "m_bison"}
        imported = 0
        skipped_without_tokens = 0
        for row in reader:
            character = (row.get("character_slug") or row.get("\ufeffcharacter_slug") or "").strip()
            control = (row.get("control_type") or "").strip()
            move_name = (row.get("move_name_jp") or "").strip()
            character = canonical_character_slug(character)
            if control.lower() not in allowed_controls:
                # Some legacy rows put an alternate character label in control_type.
                if control.lower() in legacy_control_aliases:
                    control = "classic"
                else:
                    continue
            if not character or not control or not move_name:
                continue

            classic_alts = parse_alternatives(row.get("manual_classic") or "")
            modern_full_alts = parse_alternatives(row.get("manual_modern_full") or "")
            modern_short_alts = parse_alternatives(row.get("manual_modern_short") or "")

            if not (classic_alts or modern_full_alts or modern_short_alts):
                skipped_without_tokens += 1
                continue

            manual_classic = " / ".join(classic_alts) if classic_alts else None
            manual_modern_full = " / ".join(modern_full_alts) if modern_full_alts else None
            manual_modern_short = " / ".join(modern_short_alts) if modern_short_alts else None
            manual_classic_json = json.dumps(classic_alts, ensure_ascii=False) if classic_alts else None
            manual_modern_full_json = json.dumps(modern_full_alts, ensure_ascii=False) if modern_full_alts else None
            manual_modern_short_json = json.dumps(modern_short_alts, ensure_ascii=False) if modern_short_alts else None

            cur.execute(
                """
                INSERT INTO frame_command_inputs (
                    character_slug, control_type, move_name_jp,
                    manual_classic, manual_modern_full, manual_modern_short,
                    manual_classic_json, manual_modern_full_json, manual_modern_short_json,
                    source
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(character_slug, control_type, move_name_jp) DO UPDATE SET
                    manual_classic=COALESCE(excluded.manual_classic, frame_command_inputs.manual_classic),
                    manual_modern_full=COALESCE(excluded.manual_modern_full, frame_command_inputs.manual_modern_full),
                    manual_modern_short=COALESCE(excluded.manual_modern_short, frame_command_inputs.manual_modern_short),
                    manual_classic_json=COALESCE(excluded.manual_classic_json, frame_command_inputs.manual_classic_json),
                    manual_modern_full_json=COALESCE(excluded.manual_modern_full_json, frame_command_inputs.manual_modern_full_json),
                    manual_modern_short_json=COALESCE(excluded.manual_modern_short_json, frame_command_inputs.manual_modern_short_json),
                    source=excluded.source
                """,
                (
                    character,
                    control,
                    move_name,
                    manual_classic,
                    manual_modern_full,
                    manual_modern_short,
                    manual_classic_json,
                    manual_modern_full_json,
                    manual_modern_short_json,
                    "frame_csv",
                ),
            )
            imported += 1

    con.commit()
    con.close()
    print(
        f"Imported {imported} frame mapping row(s) from {CSV_PATH} "
        f"({skipped_without_tokens} skipped without command tokens)"
    )


if __name__ == "__main__":
    main()
