import sqlite3, json, os, re

from export_from_html_full import export_all as export_from_html_full

RAW_DB = "sf6_html_full.db"
OUT_DIR = "export_json"
os.makedirs(OUT_DIR, exist_ok=True)

CHAR_SLUG_CANONICAL = {
    "gouki": "gouki_akuma",
    "akuma": "gouki_akuma",
    "vega": "vega_mbison",
    "mbison": "vega_mbison",
    "m_bison": "vega_mbison",
}


def canonical_char_slug(slug: str) -> str:
    key = (slug or "").strip().lower()
    if not key:
        return ""
    return CHAR_SLUG_CANONICAL.get(key, key)

# --- Helper formatting functions ---


def fmt(val):
    """Clean values, restore <br>, remove .0, and thousand-separate numbers"""
    if val is None:
        return ""
    val = str(val).strip()

    # Remove float .0 endings
    val = re.sub(r"\.0\b", "", val)

    # Thousand separator for 4+ digit numbers
    if re.fullmatch(r"-?\d{4,}", val):
        val = f"{int(val):,}"

    # Restore line breaks
    val = val.replace("\\n", "<br>").replace("\n", "<br>")
    return val


def move_cell(name):
    """Rebuild tooltip structure if name contains ｜ or |"""
    if not name:
        return ""
    if "｜" in name or "|" in name:
        parts = re.split(r"[｜|]", name, maxsplit=1)
        label, tip = parts[0], parts[1]
        return (
            f"<label>{label}</label>"
            f'<div class="frame_ex___h3rR">'
            f'<div class="frame_inner__Qf7xV">{tip}</div></div>'
        )
    return name


def enrich_icons(name):
    """Add button icons and direction arrows"""
    if not name:
        return ""
    # Replace directions
    name = (
        name.replace(
            "←", '<img src="assets/images/icons/arrow_left.png" class="dir-icon">'
        )
        .replace(
            "→", '<img src="assets/images/icons/arrow_right.png" class="dir-icon">'
        )
        .replace("↑", '<img src="assets/images/icons/arrow_up.png" class="dir-icon">')
        .replace("↓", '<img src="assets/images/icons/arrow_down.png" class="dir-icon">')
    )
    # Replace button letters (L/M/H/SP/SA)
    name = re.sub(r"\b(L|M|H|SP|SA)\b", r'<span class="btn-\1">\1</span>', name)
    return name


# --- Database field map ---
FIELD_MAP = {
    "name": "技名",
    "startup": "動作フレーム_発生",
    "active": "動作フレーム_持続",
    "recovery": "動作フレーム_硬直",
    "hitAdv": "硬直差_ヒット",
    "guardAdv": "硬直差_ガード",
    "cancel": "キャンセル",
    "damage": "ダメージ",
    "comboMod": "コンボ補正値",
    "driveGain": "Dゲージ増加_ヒット",
    "driveLossGuard": "Dゲージ減少_ガード",
    "driveLossPunish": "Dゲージ減少_パニッシュカウンター",
    "saGain": "SAゲージ増加",
    "attribute": "属性",
    "notes": "備考",
}

SECTION_NAMES = {
    "通常技",
    "特殊技",
    "固有技",
    "ターゲットコンボ",
    "投げ技",
    "地上投げ",
    "空中投げ",
    "必殺技",
    "必殺技（派生）",
    "必殺技（OD）",
    "必殺技（SA）",
    "スーパーアーツ",
    "立ち攻撃",
    "しゃがみ攻撃",
    "ジャンプ攻撃",
    "ジャンプ中攻撃",
    "ドライブラッシュ",
    "技リスト",
}


def resolve_raw_db():
    return RAW_DB


def table_columns(con, table_name):
    cur = con.cursor()
    return {row[1] for row in cur.execute(f"PRAGMA table_info({table_name})").fetchall()}


# --- Exporter core ---
def export_all():
    raw_db = resolve_raw_db()
    if not os.path.exists(raw_db):
        raise SystemExit(f"Missing DB: {raw_db}")

    con = sqlite3.connect(raw_db)
    cur = con.cursor()
    cols = table_columns(con, "frame_data_raw")

    # Current schema stores HTML payloads in json_data; reuse maintained exporter.
    if "json_data" in cols and "技名" not in cols:
        con.close()
        print(
            f"Detected payload schema in {raw_db}. "
            "Delegating export to export_from_html_full.py"
        )
        export_from_html_full()
        return

    chars = [
        r[0]
        for r in cur.execute(
            "SELECT DISTINCT character_slug FROM frame_data_raw ORDER BY character_slug"
        ).fetchall()
        if r[0]
    ]

    for char in chars:
        canonical = canonical_char_slug(char)
        for control in ("classic", "modern"):
            rows = cur.execute(
                "SELECT * FROM frame_data_raw WHERE character_slug=? AND control_type=? ORDER BY rowid",
                (char, control),
            ).fetchall()
            if not rows:
                continue

            colnames = [d[0] for d in cur.description]
            section = None
            moves = []

            for r in rows:
                row = dict(zip(colnames, r))
                name = (row.get("技名") or "").strip()

                # Detect section headers
                if name in SECTION_NAMES:
                    section = name
                    continue
                if not name:
                    continue

                move = {"section": section or ""}
                for out_key, db_col in FIELD_MAP.items():
                    val = row.get(db_col)
                    if out_key == "name":
                        val = enrich_icons(fmt(val))
                        val = move_cell(val)
                    else:
                        val = fmt(val)
                    move[out_key] = val
                moves.append(move)

            if moves:
                out_path = os.path.join(OUT_DIR, f"{canonical}_{control}.json")
                with open(out_path, "w", encoding="utf-8") as f:
                    json.dump(moves, f, ensure_ascii=False, indent=2)
                rename_note = f" [{char} -> {canonical}]" if char != canonical else ""
                print(f"Wrote {out_path} ({len(moves)} moves){rename_note}")

    con.close()


if __name__ == "__main__":
    export_all()
