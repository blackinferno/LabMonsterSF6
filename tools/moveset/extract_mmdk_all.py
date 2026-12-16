# extract_mmdk_all.py
# Deep universal extractor for modern MMDK JSON dumps
# Produces a structured, SQL-friendly database per file type.

import os, json, sqlite3, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
REPO_ROOT = ROOT.parents[1]
BASE_DIR = REPO_ROOT / "sf6_viewer_unified" / "assets" / "data" / "PlayerData"
OUT_DB = ROOT / "sf6_mmdk_extracted.db"


# ----------------------------------------------------------
def safe_load(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        print(f"! could not read {path}: {e}")
        return None


def find_json(folder, basename):
    """Locate either 'basename.json' or '<char> basename.json'."""
    folder = Path(folder)
    if not folder.is_dir():
        return None
    plain = folder / basename
    if plain.exists():
        return plain
    for f in os.listdir(folder):
        if f.lower().endswith(basename.lower()) and f.lower().endswith(".json"):
            return folder / f
    return None


# ----------------------------------------------------------
def flatten_json(obj, prefix=""):
    """Recursively flattens nested dicts/lists into dot-paths."""
    items = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            new_prefix = f"{prefix}.{k}" if prefix else str(k)
            items.extend(flatten_json(v, new_prefix))
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            new_prefix = f"{prefix}.{i}" if prefix else str(i)
            items.extend(flatten_json(v, new_prefix))
    else:
        items.append((prefix, obj))
    return items


def infer_type(val):
    """Infer numeric / bool / text type."""
    if isinstance(val, bool):
        return (None, None, int(val))
    if isinstance(val, (int, float)):
        return (float(val), None, None)
    if val is None:
        return (None, None, None)
    try:
        # try to interpret numeric strings
        if isinstance(val, str) and val.strip().replace(".", "", 1).isdigit():
            return (float(val), None, None)
    except:
        pass
    return (None, str(val), None)


# ----------------------------------------------------------
def init_db():
    conn = sqlite3.connect(str(OUT_DB))
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    cur = conn.cursor()

    table_names = [
        "atemi_data",
        "assist_combos",
        "charge_data",
        "char_info",
        "damage_collisions",
        "hitboxes",
        "rects",
        "tgroups",
        "triggers",
    ]

    for name in table_names:
        cur.execute(f"DROP TABLE IF EXISTS {name}")
        cur.execute(
            f"""
            CREATE TABLE {name} (
              id INTEGER PRIMARY KEY,
              character TEXT,
              json_key TEXT,
              path TEXT,
              value_num REAL,
              value_text TEXT,
              value_bool INTEGER
            )
        """
        )

    # summary / extraction log
    cur.execute("DROP TABLE IF EXISTS extract_log")
    cur.execute(
        """
        CREATE TABLE extract_log (
          id INTEGER PRIMARY KEY,
          timestamp TEXT,
          character TEXT,
          file_name TEXT,
          rows_inserted INTEGER
        )
    """
    )
    conn.commit()
    return conn


# ----------------------------------------------------------
def build_rows(char, json_key, flat_items):
    rows = []
    for path, value in flat_items:
        n, t, b = infer_type(value)
        rows.append(
            {
                "character": char,
                "json_key": json_key,
                "path": path,
                "value_num": n,
                "value_text": t,
                "value_bool": b,
            }
        )
    return rows


# ----------------------------------------------------------
def process_file(conn, char, table, filename):
    path = find_json(BASE_DIR / char, filename)
    if not path:
        return 0
    data = safe_load(path)
    if not data:
        return 0

    rows = []
    for key, obj in data.items():
        flat = flatten_json(obj)
        rows.extend(build_rows(char, key, flat))

    cur = conn.cursor()
    if rows:
        cur.executemany(
            f"""
            INSERT INTO {table} (character, json_key, path, value_num, value_text, value_bool)
            VALUES (:character, :json_key, :path, :value_num, :value_text, :value_bool)
        """,
            rows,
        )
    cur.execute(
        """
        INSERT INTO extract_log(timestamp, character, file_name, rows_inserted)
        VALUES (?,?,?,?)
    """,
        (datetime.datetime.now().isoformat(timespec="seconds"), char, filename, len(rows)),
    )
    conn.commit()
    return len(rows)


# ----------------------------------------------------------
def main():
    if not BASE_DIR.exists():
        print("❌ BASE_DIR not found:", BASE_DIR)
        return

    conn = init_db()

    json_files = {
        "atemi_data": "Atemi.json",
        "assist_combos": "assist_combo.json",
        "charge_data": "charge.json",
        "char_info": "char_info.json",
        "damage_collisions": "moves_dict.json",
        "hitboxes": "HIT_DT.json",
        "rects": "rects.json",
        "tgroups": "tgroups.json",
        "triggers": "triggers.json",
    }

    for char in sorted(os.listdir(BASE_DIR)):
        cpath = BASE_DIR / char
        if not cpath.is_dir():
            continue
        print(f"\n→ {char}")
        for table, filename in json_files.items():
            rows = process_file(conn, char, table, filename)
            if rows:
                print(f"[{filename}] +{rows}")
            else:
                print(f"[{filename}] (no data or missing)")

    conn.close()
    print(f"\n✅ Extraction complete → {OUT_DB}")


# ----------------------------------------------------------
if __name__ == "__main__":
    main()
