# extract_mmdk_all.py
# Deep universal extractor for modern MMDK JSON dumps
# Produces a structured, SQL-friendly database per file type.

import argparse, os, json, re, sqlite3, datetime, sys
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
    for f in sorted(os.listdir(folder)):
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
        if isinstance(val, str) and re.fullmatch(r"-?(?:\d+(?:\.\d+)?|\.\d+)", val.strip()):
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
        "commands",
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
# Atemi (armor) and charge data only exist for characters who have them;
# MMDK writes JSON null (or no file) for everyone else. Absent/null is
# "present, no data", never a strict-mode failure. Core files stay strict.
OPTIONAL_FILES = {"Atemi.json", "charge.json"}


def process_file(conn, char, table, filename):
    path = find_json(BASE_DIR / char, filename)
    if not path:
        return 0 if filename in OPTIONAL_FILES else None
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except Exception as e:
        print(f"! could not read {path}: {e}")
        return None
    if not isinstance(data, dict) or not data:
        # Valid JSON null/empty = character has no such data.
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
    global BASE_DIR, OUT_DB
    parser = argparse.ArgumentParser(description="Extract mmdk PlayerData JSON into SQLite")
    parser.add_argument("--playerdata-dir", type=Path, default=BASE_DIR,
                        help="PlayerData folder (default: viewer assets copy)")
    parser.add_argument("--out", type=Path, default=OUT_DB)
    parser.add_argument("--strict", action="store_true",
                        help="fail if any expected PlayerData file is missing")
    args = parser.parse_args()
    BASE_DIR = args.playerdata_dir
    OUT_DB = args.out
    if not BASE_DIR.exists():
        print("❌ BASE_DIR not found:", BASE_DIR)
        return 1
    char_dirs = sorted(p.name for p in BASE_DIR.iterdir() if p.is_dir())
    if not char_dirs:
        # Abort before init_db() drops the previous extraction.
        print("❌ PlayerData has no character folders, aborting before wipe:", BASE_DIR)
        return 1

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
        # Raw command definitions (ok/ng key flags, charge, rotate):
        # the authoritative input source behind trigger command_no.
        "commands": "commands.json",
    }

    missing = []
    empty = []
    for char in char_dirs:
        print(f"\n→ {char}")
        for table, filename in json_files.items():
            rows = process_file(conn, char, table, filename)
            if rows:
                print(f"[{filename}] +{rows}")
            elif rows is None:
                print(f"[{filename}] (missing or unreadable)")
                missing.append(f"{char}/{filename}")
            else:
                print(f"[{filename}] (present, no data)")
                empty.append(f"{char}/{filename}")

    conn.close()
    print(f"\nMissing files: {len(missing)}" + (": " + ", ".join(missing) if missing else ""))
    print(f"Empty files: {len(empty)}" + (": " + ", ".join(empty) if empty else ""))
    if args.strict and missing:
        print("❌ Strict mode: missing mmdk files (see summary above)")
        return 1
    print(f"\n✅ Extraction complete → {OUT_DB}")
    return 0


# ----------------------------------------------------------
if __name__ == "__main__":
    sys.exit(main())
