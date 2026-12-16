# sf6_fill_mmdk_action_names.py
# Fill action_name in mmdk_action_mapping_template.csv from mmdk_actions table.

from __future__ import annotations

import csv
import sqlite3
from pathlib import Path


ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "sf6_moveset.db"
CSV_PATH = ROOT / "Context" / "mmdk_action_mapping_template.csv"


def should_replace(value: str) -> bool:
    text = (value or "").strip()
    if not text:
        return True
    return "(??)" in text or f"({chr(0x30BF)}{chr(0x30E1)})" in text  # (タメ)


def lookup_name(cur: sqlite3.Cursor, character_mmdk: str, action_id: int) -> str:
    row = cur.execute(
        """
        SELECT action_name
        FROM mmdk_actions
        WHERE character_slug = ? AND action_id = ?
        LIMIT 1
        """,
        (character_mmdk, action_id),
    ).fetchone()
    if row and row[0]:
        return str(row[0])
    return ""


def process_normal_header(cur: sqlite3.Cursor) -> int:
    with CSV_PATH.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames:
            raise SystemExit("No headers found in mapping CSV.")
        rows: list[dict[str, str]] = []
        updated = 0
        for raw in reader:
            row = {k.lstrip("\ufeff"): (v or "") for k, v in raw.items() if k}
            action_id_raw = (row.get("action_id") or "").strip()
            character_mmdk = (row.get("character_mmdk") or "").strip()
            action_name = row.get("action_name") or ""
            if should_replace(action_name) and action_id_raw.isdigit() and character_mmdk:
                fixed = lookup_name(cur, character_mmdk, int(action_id_raw))
                if fixed:
                    row["action_name"] = fixed
                    updated += 1
            rows.append(row)
        fieldnames = [name.lstrip("\ufeff") for name in reader.fieldnames]

    with CSV_PATH.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    return updated


def process_generic_header(cur: sqlite3.Cursor) -> int:
    with CSV_PATH.open("r", encoding="utf-8", newline="") as f:
        table = list(csv.reader(f))
    if not table:
        return 0
    # Generic header format observed:
    # row0: Column1..ColumnN
    # row1: character_mmdk,character_slug,action_id,action_name,...
    if len(table) < 2:
        return 0
    updated = 0
    for index in range(2, len(table)):
        row = table[index]
        if len(row) < 4:
            continue
        character_mmdk = (row[0] or "").strip()
        action_id_raw = (row[2] or "").strip()
        action_name = row[3] or ""
        if should_replace(action_name) and action_id_raw.isdigit() and character_mmdk:
            fixed = lookup_name(cur, character_mmdk, int(action_id_raw))
            if fixed:
                row[3] = fixed
                updated += 1

    with CSV_PATH.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerows(table)
    return updated


def main() -> None:
    if not DB_PATH.exists():
        raise SystemExit(f"Missing DB: {DB_PATH}")
    if not CSV_PATH.exists():
        raise SystemExit(f"Missing CSV: {CSV_PATH}")

    conn = sqlite3.connect(str(DB_PATH))
    cur = conn.cursor()

    with CSV_PATH.open("r", encoding="utf-8", newline="") as f:
        preview = next(csv.reader(f), [])

    if preview and preview[0] == "Column1":
        updated = process_generic_header(cur)
    else:
        updated = process_normal_header(cur)

    conn.close()
    print(f"Updated {updated} action_name entries in {CSV_PATH}")


if __name__ == "__main__":
    main()
