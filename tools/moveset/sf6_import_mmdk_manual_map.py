# sf6_import_mmdk_manual_map.py
# Import manual MMDK action -> token mappings into the moveset DB.

from __future__ import annotations

import argparse
import csv
import json
import re
import sqlite3
from pathlib import Path


ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "sf6_moveset.db"
DEFAULT_CSV = ROOT / "Context" / "mmdk_action_mapping_template.csv"


def normalize_slug(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", value.lower())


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
    compact = normalize_slug(lowered)
    if compact in SLUG_ALIASES:
        return SLUG_ALIASES[compact]
    return lowered


def normalize_tokens(value: str) -> str:
    return re.sub(r"\s+", "", value or "")


def parse_alternatives(value: str) -> list[str]:
    if not value:
        return []
    cleaned = value.replace("\uFF0F", "/")
    parts = [normalize_tokens(part) for part in cleaned.split("/")]
    return [part for part in parts if part]


def get_first(row: dict[str, str], keys: list[str]) -> str:
    for key in keys:
        value = (row.get(key) or "").strip()
        if value:
            return value
    return ""


def get_canonical_or_legacy(row: dict[str, str], canonical_key: str, legacy_keys: list[str]) -> str:
    if canonical_key in row:
        return (row.get(canonical_key) or "").strip()
    return get_first(row, legacy_keys)


def load_mapping_rows(csv_path: Path) -> list[dict[str, str]]:
    with csv_path.open("r", encoding="utf-8", newline="") as f:
        table = list(csv.reader(f))
    if not table:
        return []

    header_idx = None
    for index, row in enumerate(table):
        row_set = set(cell.strip() for cell in row)
        if "character_mmdk" in row_set and "action_id" in row_set:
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


def upsert_action_input(
    cur: sqlite3.Cursor,
    character_slug: str,
    action_id: int,
    mode: str,
    tokens_json: str | None,
    tokens_text: str,
    source: str,
) -> None:
    cur.execute(
        """
        INSERT INTO mmdk_action_inputs (
            character_slug, action_id, mode, tokens_json, tokens_text, source
        ) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(character_slug, action_id, mode) DO UPDATE SET
            tokens_json=excluded.tokens_json,
            tokens_text=excluded.tokens_text,
            source=excluded.source
        """,
        (character_slug, action_id, mode, tokens_json, tokens_text, source),
    )


def delete_action_input(
    cur: sqlite3.Cursor,
    character_slug: str,
    action_id: int,
    mode: str,
) -> None:
    cur.execute(
        """
        DELETE FROM mmdk_action_inputs
        WHERE character_slug=? AND action_id=? AND mode=?
        """,
        (character_slug, action_id, mode),
    )


def upsert_action_tokens(
    cur: sqlite3.Cursor,
    character_slug: str,
    action_id: int,
    tokens_json: str | None,
    tokens_text: str,
    source: str,
) -> None:
    cur.execute(
        """
        INSERT INTO mmdk_action_tokens (
            character_slug, action_id, action_name, tokens_json, tokens_text, source
        ) VALUES (?, ?, NULL, ?, ?, ?)
        ON CONFLICT(character_slug, action_id) DO UPDATE SET
            tokens_json=excluded.tokens_json,
            tokens_text=excluded.tokens_text,
            source=excluded.source
        """,
        (character_slug, action_id, tokens_json, tokens_text, source),
    )


def upsert_action_name(
    cur: sqlite3.Cursor,
    character_slug: str,
    action_id: int,
    action_name: str,
) -> None:
    cur.execute(
        """
        INSERT INTO mmdk_actions (character_slug, action_id, action_name)
        VALUES (?, ?, ?)
        ON CONFLICT(character_slug, action_id) DO UPDATE SET
            action_name=COALESCE(NULLIF(excluded.action_name, ''), mmdk_actions.action_name)
        """,
        (character_slug, action_id, action_name),
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Import manual MMDK action mapping CSV.")
    parser.add_argument("--db", default=str(DB_PATH), help="Path to sf6_moveset.db")
    parser.add_argument("--csv", default=str(DEFAULT_CSV), help="Path to mapping CSV")
    args = parser.parse_args()

    db_path = Path(args.db)
    csv_path = Path(args.csv)
    if not db_path.exists():
        raise SystemExit(f"Missing DB: {db_path}")
    if not csv_path.exists():
        raise SystemExit(f"Missing CSV: {csv_path}")

    con = sqlite3.connect(str(db_path))
    cur = con.cursor()

    rows = load_mapping_rows(csv_path)
    skipped_invalid_modern_short = 0
    cleared_blank_modern_short = 0
    for row in rows:
        character = get_first(row, ["character_slug", "character_mmdk", "Column2", "Column1"])
        action_id_raw = get_first(row, ["action_id", "Column3"])
        if not character or not action_id_raw.isdigit():
            continue
        action_id = int(action_id_raw)
        character_slug = canonical_character_slug(character)
        if not character_slug:
            continue
        action_name = get_first(row, ["action_name", "Column4"])

        # Keep action name table in sync with manual map so override reports can resolve names.
        upsert_action_name(cur, character_slug, action_id, action_name)

        # Prefer canonical columns. Legacy ColumnN fallbacks are only for old templates.
        modern_short_raw = get_canonical_or_legacy(row, "modern_short", ["Column8"])
        classic_raw = get_canonical_or_legacy(row, "manual_tokens", ["Column6"])
        modern_full_raw = get_canonical_or_legacy(row, "modern_full", ["Column7"])

        classic_alts = parse_alternatives(classic_raw)
        modern_full_alts = parse_alternatives(modern_full_raw)
        modern_short_alts = parse_alternatives(modern_short_raw)

        if classic_alts:
            classic_text = " / ".join(classic_alts)
            classic_json = json.dumps(classic_alts, ensure_ascii=False)
            upsert_action_input(cur, character_slug, action_id, "classic", classic_json, classic_text, "manual_csv")
            upsert_action_tokens(cur, character_slug, action_id, classic_json, classic_text, "manual_csv")
        if modern_full_alts:
            modern_full_text = " / ".join(modern_full_alts)
            modern_full_json = json.dumps(modern_full_alts, ensure_ascii=False)
            upsert_action_input(cur, character_slug, action_id, "modern_full", modern_full_json, modern_full_text, "manual_csv")
        if modern_short_alts:
            modern_short_alts = [value for value in modern_short_alts if "SP" in value.upper()]
        if modern_short_alts:
            modern_short_text = " / ".join(modern_short_alts)
            modern_short_json = json.dumps(modern_short_alts, ensure_ascii=False)
            upsert_action_input(cur, character_slug, action_id, "modern_short", modern_short_json, modern_short_text, "manual_csv")
        else:
            if modern_short_raw.strip():
                skipped_invalid_modern_short += 1
            delete_action_input(cur, character_slug, action_id, "modern_short")
            cleared_blank_modern_short += 1

    con.commit()
    con.close()
    print(f"Imported mappings from {csv_path}")
    if skipped_invalid_modern_short:
        print(f"Skipped invalid non-SP modern_short rows: {skipped_invalid_modern_short}")
    if cleared_blank_modern_short:
        print(f"Cleared blank modern_short rows: {cleared_blank_modern_short}")


if __name__ == "__main__":
    main()
