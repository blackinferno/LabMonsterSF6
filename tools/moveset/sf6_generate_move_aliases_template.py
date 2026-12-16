# sf6_generate_move_aliases_template.py
# Generate editable alias template from frame-to-MMDK unlinked report.

from __future__ import annotations

import csv
import re
import sqlite3
from pathlib import Path


ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "sf6_moveset.db"
UNLINKED_CSV = ROOT / "Context" / "frame_to_mmdk_unlinked.csv"
TARGET_CSV = ROOT / "Context" / "move_name_aliases.csv"


def normalize_frame_move_name(value: str) -> str:
    name = (value or "").strip()
    if not name:
        return ""
    name = re.sub(r"^\[[^\]]+\]", "", name)
    name = re.sub(
        r"\uFF08[^\uFF09]*(?:\u4E2D\u306B|\u6642|or|\u53EF\u80FD|\u6210\u7ACB|\u4EE5\u4E0B)[^\uFF09]*\uFF09",
        "",
        name,
    )
    name = name.replace("()", "")
    name = re.sub(r"[\u5F31\u4E2D\u5F37]+$", "", name)
    name = re.sub(r"\s+", " ", name).strip()
    return name


def load_existing_moves(conn: sqlite3.Connection) -> set[tuple[str, str]]:
    cur = conn.cursor()
    cur.execute(
        """
        SELECT c.slug, m.name_jp
        FROM moves m
        JOIN characters c ON c.id = m.character_id
        """
    )
    return {(slug, name or "") for slug, name in cur.fetchall()}


def main() -> None:
    if not UNLINKED_CSV.exists():
        raise SystemExit(f"Missing report: {UNLINKED_CSV}")
    if not DB_PATH.exists():
        raise SystemExit(f"Missing DB: {DB_PATH}")

    conn = sqlite3.connect(str(DB_PATH))
    move_set = load_existing_moves(conn)
    conn.close()

    seen: set[tuple[str, str]] = set()
    rows: list[dict[str, str]] = []
    with UNLINKED_CSV.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            if (row.get("status") or "") != "no_move":
                continue
            character_slug = (row.get("character_slug") or "").strip()
            frame_move_name = (row.get("move_name_jp") or "").strip()
            if not character_slug or not frame_move_name:
                continue
            key = (character_slug, frame_move_name)
            if key in seen:
                continue
            seen.add(key)

            suggestion = normalize_frame_move_name(frame_move_name)
            if (character_slug, suggestion) not in move_set:
                suggestion = ""
            rows.append(
                {
                    "character_slug": character_slug,
                    "frame_move_name_jp": frame_move_name,
                    "canonical_move_name_jp": suggestion,
                    "note": "auto_suggested" if suggestion else "",
                }
            )

    fieldnames = ["character_slug", "frame_move_name_jp", "canonical_move_name_jp", "note"]
    with TARGET_CSV.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)
    print(f"Wrote {TARGET_CSV} with {len(rows)} rows")


if __name__ == "__main__":
    main()
