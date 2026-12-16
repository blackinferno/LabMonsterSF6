"""Rebuild frame table HTML files from sf6_html_full.db.

Supports both schemas used across older/newer snapshots:
1) frame_tables(character_slug, control_type, html_table)
2) frame_data_raw(character_slug, control_type, json_data[html_tables])
"""

import json
import os
import sqlite3
from pathlib import Path

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[2]
IN_DB = ROOT / "sf6_html_full.db"
OUT_DIR = ROOT / "tools" / "moveset" / "sf6_html_full"
TARGET_LOCALE = os.environ.get("SF6_RECREATE_LOCALE", "ja-jp").strip().lower()

print("Output directory:", OUT_DIR)
OUT_DIR.mkdir(parents=True, exist_ok=True)


def table_exists(cur, name):
    row = cur.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name=? LIMIT 1",
        (name,),
    ).fetchone()
    return bool(row)


def load_rows(cur):
    if table_exists(cur, "frame_tables"):
        return cur.execute(
            "SELECT character_slug, control_type, html_table FROM frame_tables"
        ).fetchall()

    if table_exists(cur, "frame_data_raw"):
        columns = {row[1] for row in cur.execute("PRAGMA table_info(frame_data_raw)").fetchall()}
        if "locale" in columns:
            raw_rows = cur.execute(
                """
                SELECT t.character_slug, t.control_type, t.json_data
                FROM frame_data_raw t
                JOIN (
                    SELECT character_slug, control_type, MAX(id) AS id
                    FROM frame_data_raw
                    WHERE lower(locale)=?
                    GROUP BY character_slug, control_type
                ) latest ON latest.id = t.id
                ORDER BY t.character_slug, t.control_type
                """,
                (TARGET_LOCALE,),
            ).fetchall()
        else:
            raw_rows = cur.execute(
                """
                SELECT t.character_slug, t.control_type, t.json_data
                FROM frame_data_raw t
                JOIN (
                    SELECT character_slug, control_type, MAX(id) AS id
                    FROM frame_data_raw
                    GROUP BY character_slug, control_type
                ) latest ON latest.id = t.id
                ORDER BY t.character_slug, t.control_type
                """
            ).fetchall()
        rows = []
        for slug, control_type, payload_text in raw_rows:
            try:
                payload = json.loads(payload_text or "{}")
                html_tables = payload.get("html_tables")
                html_table = ""
                if isinstance(html_tables, list) and html_tables:
                    html_table = html_tables[0] or ""
                elif isinstance(html_tables, str):
                    html_table = html_tables
                if html_table:
                    rows.append((slug, control_type, html_table))
            except Exception:
                # Keep rebuilding even if one row is malformed.
                continue
        return rows

    raise RuntimeError(
        "No supported table found. Expected frame_tables or frame_data_raw in sf6_html_full.db."
    )


def rebuild_tables():
    conn = sqlite3.connect(str(IN_DB))
    cur = conn.cursor()
    rows = load_rows(cur)
    conn.close()

    print(f"Rebuilding {len(rows)} tables for locale '{TARGET_LOCALE}'...")

    for slug, control_type, html_table in rows:
        try:
            soup = BeautifulSoup(html_table, "html.parser")
            pretty_html = soup.prettify(formatter="html")
            full_doc = (
                "<!DOCTYPE html>\n<html lang='ja'>\n<head>\n"
                "<meta charset='utf-8'>\n"
                f"<title>{slug} ({control_type}) Frame Data</title>\n"
                "<style>\n"
                "table { border-collapse: collapse; width: 100%; }\n"
                "th, td { border: 1px solid #aaa; padding: 4px; }\n"
                "tr.frame_heading__hh7Ah td { background: #eee; font-weight: bold; text-align:center; }\n"
                "</style>\n</head>\n<body>\n"
                f"<h2>{slug} ({control_type})</h2>\n"
                f"{pretty_html}\n"
                "</body>\n</html>"
            )
            out_file = OUT_DIR / f"{slug}_{control_type}.html"
            with open(out_file, "w", encoding="utf-8") as f:
                f.write(full_doc)
            print(f"Recreated table: {slug} ({control_type})")
        except Exception as e:
            print(f"Error rebuilding {slug} ({control_type}): {e}")

    print("\nDone. Rebuilt tables are in", OUT_DIR)


if __name__ == "__main__":
    rebuild_tables()
