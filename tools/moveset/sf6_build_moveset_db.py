# sf6_build_moveset_db.py
# Build a normalized moveset DB from SF6 HTML data (classic/modern).
# MMDK data can be merged later to override numeric stats.

from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path
import argparse
from typing import Dict, Iterable, List, Optional, Tuple

from bs4 import BeautifulSoup


ROOT = Path(__file__).resolve().parent
HTML_DIR = ROOT / "sf6_html_full"
OUT_DB = ROOT / "sf6_moveset.db"
MMDK_DB = ROOT / "sf6_mmdk_extracted.db"


ICON_TOKEN_MAP = {
    "key-lc.png": "4(タメ)",
    "key-dc.png": "2(タメ)",
    "key-rc.png": "6(タメ)",  # right charge, symmetric with lc/dc
    "key-plus.png": "+",  # combined-input separator (LP+LK)
    "key-circle.png": "360",
    "delay.png": "[]",
    "key-ul.png": "7",
    "key-u.png": "8",
    "key-ur.png": "9",
    "key-l.png": "4",
    "key-nutral.png": "5",
    "key-r.png": "6",
    "key-dl.png": "1",
    "key-d.png": "2",
    "key-dr.png": "3",
    "arrow_single.png": ">",
    "arrow_double.png": ">>",
    "arrow_3.png": "-",
    "jump.png": "Jump",
    "key-barrage.png": "Hold",
    "key-or.png": "or",
    "icon_throw.png": "投げ",
    "key-all.png": "Any",
    "icon_punch_l.png": "LP",
    "icon_punch_m.png": "MP",
    "icon_punch_h.png": "HP",
    "icon_punch.png": "P",
    "modern_l.png": "L",
    "modern_m.png": "M",
    "modern_h.png": "H",
    "icon_kick_l.png": "LK",
    "icon_kick_m.png": "MK",
    "icon_kick_h.png": "HK",
    "icon_kick.png": "K",
    "modern_sp.png": "SP",
    "modern_auto.png": "Auto",
    "modern_dp.png": "DP",
    "modern_dl.png": "DI",
    "modern_dr.png": "DR",
    "modern_cr.png": "CR",
}



def parse_int(value: str) -> Optional[int]:
    raw = re.sub(r"[^\d\-]", "", value.strip())
    if not raw:
        return None
    try:
        return int(raw)
    except ValueError:
        return None


def clean_text(value: str) -> str:
    return re.sub(r"\s+", " ", value.replace("\u00a0", " ")).strip()


_UNKNOWN_ICONS: set = set()


def icon_to_token(src: str) -> Optional[str]:
    name = (src or "").split("/")[-1].split("?")[0]
    token = ICON_TOKEN_MAP.get(name)
    if token is None and name and name not in _UNKNOWN_ICONS:
        _UNKNOWN_ICONS.add(name)
        print(f"warning: unknown command icon {name!r} (token dropped)")
    return token


def extract_command_tokens(cell) -> List[str]:
    tokens: List[str] = []
    if cell is None:
        return tokens
    p_tags = cell.find_all("p")
    if not p_tags:
        return tokens
    # Prefer classic/modern command line (if present)
    target = None
    for p in p_tags:
        classes = " ".join(p.get("class", []))
        if "frame_classic" in classes or "frame_modern" in classes:
            target = p
            break
    if target is None:
        target = p_tags[0]

    for node in target.descendants:
        if getattr(node, "name", None) == "img":
            src = node.get("src", "")
            token = icon_to_token(src)
            if token:
                tokens.append(token)
    # Modern shortcut icons render SP before the strength (SP+L);
    # canonical token order everywhere else is strength+SP (L+SP).
    normalized: List[str] = []
    i = 0
    while i < len(tokens):
        if tokens[i] == "SP" and i + 1 < len(tokens) and tokens[i + 1] in {"L", "M", "H"}:
            normalized.extend([tokens[i + 1], "SP"])
            i += 2
        else:
            normalized.append(tokens[i])
            i += 1
    return normalized


def extract_move_name(cell) -> str:
    if cell is None:
        return ""
    span = cell.find("span")
    if span:
        return clean_text(span.get_text(" ", strip=True))
    return clean_text(cell.get_text(" ", strip=True))


def extract_stats(row) -> Dict[str, Optional[str]]:
    def get_text(cls_prefix: str) -> str:
        cell = row.find("td", class_=lambda c: c and cls_prefix in c)
        if not cell:
            return ""
        return clean_text(cell.get_text(" ", strip=True))

    return {
        "startup": get_text("frame_startup_frame"),
        "active": get_text("frame_active_frame"),
        "recovery": get_text("frame_recovery_frame"),
        "on_hit": get_text("frame_hit_frame"),
        "on_block": get_text("frame_block_frame"),
        "damage": get_text("frame_damage__"),
        "drive_gain": get_text("frame_drive_gauge_gain_hit"),
        "drive_loss_guard": get_text("frame_drive_gauge_lose_dguard"),
        "drive_loss_punish": get_text("frame_drive_gauge_lose_punish"),
        "sa_gain": get_text("frame_sa_gauge_gain"),
        "attribute": get_text("frame_attribute__"),
        "note": get_text("frame_note__"),
    }


def iter_move_rows(html_path: Path) -> Iterable[Dict[str, object]]:
    soup = BeautifulSoup(html_path.read_text(encoding="utf-8"), "lxml")
    table = soup.find("table")
    if not table:
        return []
    category = ""
    for row in table.find_all("tr"):
        if "frame_heading" in " ".join(row.get("class", [])):
            heading = row.get_text(" ", strip=True)
            category = clean_text(heading)
            continue
        cells = row.find_all("td")
        if not cells:
            continue
        name = extract_move_name(cells[0])
        if not name:
            continue
        yield {
            "name_jp": name,
            "category": category,
            "tokens": extract_command_tokens(cells[0]),
            "stats": extract_stats(row),
        }


def init_db(conn: sqlite3.Connection) -> None:
    cur = conn.cursor()
    cur.executescript(
        """
        PRAGMA foreign_keys = ON;

        -- Legacy runtime-telemetry tables: nothing reads them (replay and
        -- combo calc use combo_calc_index fields only). Drop so a fresh
        -- DB builds without the old file and stale data cannot linger.
        DROP TABLE IF EXISTS action_telemetry_links;
        DROP TABLE IF EXISTS action_telemetry;

        CREATE TABLE IF NOT EXISTS characters (
            id INTEGER PRIMARY KEY,
            slug TEXT UNIQUE,
            name_jp TEXT,
            name_en TEXT
        );

        CREATE TABLE IF NOT EXISTS moves (
            id INTEGER PRIMARY KEY,
            character_id INTEGER NOT NULL,
            name_jp TEXT NOT NULL,
            name_en TEXT,
            category TEXT,
            move_key TEXT,
            FOREIGN KEY(character_id) REFERENCES characters(id)
        );

        CREATE TABLE IF NOT EXISTS move_inputs (
            id INTEGER PRIMARY KEY,
            move_id INTEGER NOT NULL,
            mode TEXT NOT NULL,
            tokens_json TEXT,
            tokens_text TEXT,
            raw_text TEXT,
            FOREIGN KEY(move_id) REFERENCES moves(id),
            UNIQUE(move_id, mode)
        );

        CREATE TABLE IF NOT EXISTS move_stats (
            id INTEGER PRIMARY KEY,
            move_id INTEGER NOT NULL,
            source TEXT NOT NULL,
            startup TEXT,
            active TEXT,
            recovery TEXT,
            on_hit TEXT,
            on_block TEXT,
            damage_text TEXT,
            drive_gain_text TEXT,
            drive_loss_guard_text TEXT,
            drive_loss_punish_text TEXT,
            sa_gain_text TEXT,
            attribute_text TEXT,
            note_text TEXT,
            damage_value REAL,
            drive_gain_value REAL,
            drive_loss_guard_value REAL,
            drive_loss_punish_value REAL,
            sa_gain_value REAL,
            FOREIGN KEY(move_id) REFERENCES moves(id)
        );

        CREATE TABLE IF NOT EXISTS mmdk_actions (
            id INTEGER PRIMARY KEY,
            character_slug TEXT NOT NULL,
            action_id INTEGER NOT NULL,
            action_name TEXT,
            UNIQUE(character_slug, action_id)
        );

        CREATE TABLE IF NOT EXISTS mmdk_triggers (
            id INTEGER PRIMARY KEY,
            character_slug TEXT NOT NULL,
            trigger_index INTEGER NOT NULL,
            action_id INTEGER,
            command_group_id INTEGER,
            action_dir INTEGER,
            action_status_sub INTEGER,
            option_flags INTEGER,
            category_flags INTEGER,
            fightstyle_flags INTEGER,
            norm_command_no INTEGER,
            norm_command_index INTEGER,
            norm_attribute INTEGER,
            norm_preceding_time INTEGER,
            norm_ok_key_flags INTEGER,
            easy_command_no INTEGER,
            easy_command_index INTEGER,
            easy_attribute INTEGER,
            easy_preceding_time INTEGER,
            sprt_command_no INTEGER,
            sprt_command_index INTEGER,
            sprt_attribute INTEGER,
            sprt_preceding_time INTEGER,
            supr_command_no INTEGER,
            supr_command_index INTEGER,
            supr_attribute INTEGER,
            supr_preceding_time INTEGER,
            raw_json TEXT,
            UNIQUE(character_slug, trigger_index)
        );

        CREATE TABLE IF NOT EXISTS mmdk_action_tokens (
            id INTEGER PRIMARY KEY,
            character_slug TEXT NOT NULL,
            action_id INTEGER NOT NULL,
            action_name TEXT,
            tokens_json TEXT,
            tokens_text TEXT,
            source TEXT,
            UNIQUE(character_slug, action_id)
        );

        CREATE TABLE IF NOT EXISTS mmdk_action_inputs (
            id INTEGER PRIMARY KEY,
            character_slug TEXT NOT NULL,
            action_id INTEGER NOT NULL,
            mode TEXT NOT NULL,
            tokens_json TEXT,
            tokens_text TEXT,
            source TEXT,
            UNIQUE(character_slug, action_id, mode)
        );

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
        );

        CREATE TABLE IF NOT EXISTS move_mmdk_map (
            id INTEGER PRIMARY KEY,
            move_id INTEGER NOT NULL,
            character_slug TEXT NOT NULL,
            action_id INTEGER NOT NULL,
            action_name TEXT,
            match_method TEXT,
            UNIQUE(move_id, action_id),
            FOREIGN KEY(move_id) REFERENCES moves(id)
        );
        """
    )
    conn.commit()


def clear_generated_tables(conn: sqlite3.Connection) -> None:
    cur = conn.cursor()
    for table in (
        "move_mmdk_map",
        "frame_command_inputs",
        "mmdk_action_inputs",
        "mmdk_action_tokens",
        "mmdk_triggers",
        "mmdk_actions",
        "move_stats",
        "move_inputs",
        "moves",
        "characters",
    ):
        cur.execute(f"DELETE FROM {table}")
    # sqlite_sequence exists only after an AUTOINCREMENT insert; a fresh
    # DB (now buildable without the legacy telemetry tables) may lack it.
    if not cur.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='sqlite_sequence'"
    ).fetchone():
        conn.commit()
        return
    cur.execute(
        """
        DELETE FROM sqlite_sequence
        WHERE name IN (
            'characters', 'moves', 'move_inputs', 'move_stats',
            'mmdk_actions', 'mmdk_triggers', 'mmdk_action_tokens',
            'mmdk_action_inputs', 'frame_command_inputs', 'move_mmdk_map'
        )
        """
    )
    conn.commit()


def upsert_character(conn: sqlite3.Connection, slug: str, name_jp: str) -> int:
    cur = conn.cursor()
    cur.execute("SELECT id FROM characters WHERE slug = ?", (slug,))
    row = cur.fetchone()
    if row:
        return int(row[0])
    cur.execute(
        "INSERT INTO characters (slug, name_jp, name_en) VALUES (?, ?, ?)",
        (slug, name_jp, None),
    )
    return int(cur.lastrowid)


def get_or_create_move(
    conn: sqlite3.Connection,
    character_id: int,
    name_jp: str,
    category: str,
    key_hint: str,
) -> int:
    cur = conn.cursor()
    cur.execute(
        "SELECT id FROM moves WHERE character_id = ? AND name_jp = ? AND category = ?",
        (character_id, name_jp, category),
    )
    row = cur.fetchone()
    if row:
        return int(row[0])
    cur.execute(
        "INSERT INTO moves (character_id, name_jp, name_en, category, move_key) VALUES (?, ?, ?, ?, ?)",
        (character_id, name_jp, None, category, key_hint),
    )
    return int(cur.lastrowid)


def upsert_inputs(conn: sqlite3.Connection, move_id: int, mode: str, tokens: List[str]) -> None:
    tokens_text = "".join(tokens)
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO move_inputs (move_id, mode, tokens_json, tokens_text, raw_text)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(move_id, mode) DO UPDATE SET
            tokens_json=excluded.tokens_json,
            tokens_text=excluded.tokens_text,
            raw_text=excluded.raw_text
        """,
        (move_id, mode, json.dumps(tokens, ensure_ascii=False), tokens_text, tokens_text),
    )


def upsert_stats(conn: sqlite3.Connection, move_id: int, stats: Dict[str, str], source: str) -> None:
    cur = conn.cursor()
    cur.execute(
        "SELECT id FROM move_stats WHERE move_id = ? AND source = ?",
        (move_id, source),
    )
    row = cur.fetchone()
    damage_value = parse_int(stats.get("damage") or "")
    drive_gain_value = parse_int(stats.get("drive_gain") or "")
    drive_loss_guard_value = parse_int(stats.get("drive_loss_guard") or "")
    drive_loss_punish_value = parse_int(stats.get("drive_loss_punish") or "")
    sa_gain_value = parse_int(stats.get("sa_gain") or "")
    payload = (
        stats.get("startup"),
        stats.get("active"),
        stats.get("recovery"),
        stats.get("on_hit"),
        stats.get("on_block"),
        stats.get("damage"),
        stats.get("drive_gain"),
        stats.get("drive_loss_guard"),
        stats.get("drive_loss_punish"),
        stats.get("sa_gain"),
        stats.get("attribute"),
        stats.get("note"),
        damage_value,
        drive_gain_value,
        drive_loss_guard_value,
        drive_loss_punish_value,
        sa_gain_value,
    )
    if row:
        cur.execute(
            """
            UPDATE move_stats
            SET startup=?, active=?, recovery=?, on_hit=?, on_block=?,
                damage_text=?, drive_gain_text=?, drive_loss_guard_text=?, drive_loss_punish_text=?,
                sa_gain_text=?, attribute_text=?, note_text=?,
                damage_value=?, drive_gain_value=?, drive_loss_guard_value=?,
                drive_loss_punish_value=?, sa_gain_value=?
            WHERE id = ?
            """,
            (*payload, row[0]),
        )
    else:
        cur.execute(
            """
            INSERT INTO move_stats (
                move_id, source, startup, active, recovery, on_hit, on_block,
                damage_text, drive_gain_text, drive_loss_guard_text, drive_loss_punish_text,
                sa_gain_text, attribute_text, note_text,
                damage_value, drive_gain_value, drive_loss_guard_value, drive_loss_punish_value, sa_gain_value
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (move_id, source, *payload),
        )


def merge_mmdk(conn: sqlite3.Connection, mmdk_path: Path) -> None:
    if not mmdk_path.exists():
        print(f"mmdk db not found: {mmdk_path}")
        return

    mcon = sqlite3.connect(str(mmdk_path))
    mcur = mcon.cursor()

    # actions from tgroups
    mcur.execute(
        "SELECT character, path, value_text FROM tgroups WHERE value_text IS NOT NULL"
    )
    action_rows = []
    for character, _, value_text in mcur.fetchall():
        character_slug = canonical_character_slug(str(character or ""))
        if not character_slug:
            continue
        if not value_text:
            continue
        parts = value_text.split(" ", 1)
        if len(parts) != 2:
            continue
        try:
            action_id = int(parts[0])
        except ValueError:
            continue
        action_name = parts[1].strip() or None
        action_rows.append((character_slug, action_id, action_name))
    if action_rows:
        conn.executemany(
            """
            INSERT INTO mmdk_actions (character_slug, action_id, action_name)
            VALUES (?, ?, ?)
            ON CONFLICT(character_slug, action_id) DO UPDATE SET
                action_name=excluded.action_name
            """,
            action_rows,
        )

    # triggers
    mcur.execute(
        "SELECT character, path, value_num, value_text, value_bool FROM triggers"
    )
    entries: Dict[Tuple[str, int], Dict[str, object]] = {}

    def get_value(vnum, vtext, vbool):
        if vtext is not None:
            return vtext
        if vnum is not None:
            return int(vnum) if float(vnum).is_integer() else vnum
        if vbool is not None:
            return bool(vbool)
        return None

    for character, path, vnum, vtext, vbool in mcur.fetchall():
        character_slug = canonical_character_slug(str(character or ""))
        if not character_slug:
            continue
        if not path:
            continue
        parts = path.split(".")
        try:
            idx = int(parts[0])
        except ValueError:
            continue
        rest = parts[1:]
        if not rest:
            continue
        value = get_value(vnum, vtext, vbool)
        key = ".".join(rest)
        entry = entries.setdefault((character_slug, idx), {})
        entry[key] = value

    trigger_rows = []
    for (character, idx), entry in entries.items():
        def fetch_num(name):
            val = entry.get(name)
            return int(val) if isinstance(val, (int, float, bool)) else None

        record = {
            "character_slug": character,
            "trigger_index": idx,
            "action_id": fetch_num("action_id"),
            "command_group_id": fetch_num("command_group_id"),
            "action_dir": fetch_num("action_dir"),
            "action_status_sub": fetch_num("action_status_sub"),
            "option_flags": fetch_num("option_flags"),
            "category_flags": fetch_num("category_flags"),
            "fightstyle_flags": fetch_num("fightstyle_flags"),
            "norm_command_no": fetch_num("norm.command_no"),
            "norm_command_index": fetch_num("norm.command_index"),
            "norm_attribute": fetch_num("norm.attribute"),
            "norm_preceding_time": fetch_num("norm.preceding_time"),
            "norm_ok_key_flags": fetch_num("norm.ok_key_flags"),
            "easy_command_no": fetch_num("easy.command_no"),
            "easy_command_index": fetch_num("easy.command_index"),
            "easy_attribute": fetch_num("easy.attribute"),
            "easy_preceding_time": fetch_num("easy.preceding_time"),
            "sprt_command_no": fetch_num("sprt.command_no"),
            "sprt_command_index": fetch_num("sprt.command_index"),
            "sprt_attribute": fetch_num("sprt.attribute"),
            "sprt_preceding_time": fetch_num("sprt.preceding_time"),
            "supr_command_no": fetch_num("supr.command_no"),
            "supr_command_index": fetch_num("supr.command_index"),
            "supr_attribute": fetch_num("supr.attribute"),
            "supr_preceding_time": fetch_num("supr.preceding_time"),
            "raw_json": json.dumps(entry, ensure_ascii=False),
        }
        trigger_rows.append(
            (
                record["character_slug"],
                record["trigger_index"],
                record["action_id"],
                record["command_group_id"],
                record["action_dir"],
                record["action_status_sub"],
                record["option_flags"],
                record["category_flags"],
                record["fightstyle_flags"],
                record["norm_command_no"],
                record["norm_command_index"],
                record["norm_attribute"],
                record["norm_preceding_time"],
                record["norm_ok_key_flags"],
                record["easy_command_no"],
                record["easy_command_index"],
                record["easy_attribute"],
                record["easy_preceding_time"],
                record["sprt_command_no"],
                record["sprt_command_index"],
                record["sprt_attribute"],
                record["sprt_preceding_time"],
                record["supr_command_no"],
                record["supr_command_index"],
                record["supr_attribute"],
                record["supr_preceding_time"],
                record["raw_json"],
            )
        )

    if trigger_rows:
        conn.executemany(
            """
            INSERT INTO mmdk_triggers (
                character_slug, trigger_index, action_id, command_group_id, action_dir,
                action_status_sub, option_flags, category_flags, fightstyle_flags,
                norm_command_no, norm_command_index, norm_attribute, norm_preceding_time, norm_ok_key_flags,
                easy_command_no, easy_command_index, easy_attribute, easy_preceding_time,
                sprt_command_no, sprt_command_index, sprt_attribute, sprt_preceding_time,
                supr_command_no, supr_command_index, supr_attribute, supr_preceding_time,
                raw_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(character_slug, trigger_index) DO UPDATE SET
                action_id=excluded.action_id,
                command_group_id=excluded.command_group_id,
                action_dir=excluded.action_dir,
                action_status_sub=excluded.action_status_sub,
                option_flags=excluded.option_flags,
                category_flags=excluded.category_flags,
                fightstyle_flags=excluded.fightstyle_flags,
                norm_command_no=excluded.norm_command_no,
                norm_command_index=excluded.norm_command_index,
                norm_attribute=excluded.norm_attribute,
                norm_preceding_time=excluded.norm_preceding_time,
                norm_ok_key_flags=excluded.norm_ok_key_flags,
                easy_command_no=excluded.easy_command_no,
                easy_command_index=excluded.easy_command_index,
                easy_attribute=excluded.easy_attribute,
                easy_preceding_time=excluded.easy_preceding_time,
                sprt_command_no=excluded.sprt_command_no,
                sprt_command_index=excluded.sprt_command_index,
                sprt_attribute=excluded.sprt_attribute,
                sprt_preceding_time=excluded.sprt_preceding_time,
                supr_command_no=excluded.supr_command_no,
                supr_command_index=excluded.supr_command_index,
                supr_attribute=excluded.supr_attribute,
                supr_preceding_time=excluded.supr_preceding_time,
                raw_json=excluded.raw_json
            """,
            trigger_rows,
        )

    mcon.close()
    conn.commit()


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
    # MMDK folder/display names slugify with underscores (Chun-Li ->
    # chun_li, C Viper -> c_viper, Dee Jay -> dee_jay, E Honda ->
    # e_honda); frame table/index slugs have none. One canonical set
    # everywhere, or the exporter splits these into duplicate
    # characters (2026-12-17: 32 -> 36, entries collapse hard fail).
    "chun_li": "chunli",
    "c_viper": "cviper",
    "dee_jay": "deejay",
    "e_honda": "ehonda",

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


def parse_action_tokens(action_name: str) -> Optional[List[str]]:
    if not action_name:
        return None
    name = re.sub(r"\(.*?\)$", "", action_name).strip()
    name = name.replace("__", "_")

    # Basic dashes / system
    if "DASH_F" in name:
        return [">>"]
    if "DASH_B" in name:
        return [">>"]
    if "DRIVE_IMPACT" in name or name.startswith("DI_") or "_DI" in name:
        return ["DI"]
    if "DRIVE_RUSH" in name or name.startswith("DR_") or "_DR" in name:
        return ["DR"]
    if "THR" in name or "THROW" in name:
        return ["投げ"]
    if "JUMP" in name and "HI_JUMP" not in name:
        return ["Jump"]

    def normalize_btn(raw: str, strength: Optional[str]) -> Optional[str]:
        raw = raw.upper()
        if raw in ("LP", "MP", "HP", "LK", "MK", "HK"):
            return raw
        if raw in ("PPP", "PP"):
            raw = "P"
        if raw in ("KKK", "KK"):
            raw = "K"
        if raw in ("P", "K"):
            if strength:
                if raw == "P":
                    return {"L": "LP", "M": "MP", "H": "HP"}.get(strength)
                return {"L": "LK", "M": "MK", "H": "HK"}.get(strength)
            return raw
        return None

    # SPn is a special-move index, not a direction: ATK_SPA_SP2_M
    # is Crack Shoot, not 2MP (crouch MP candidate misjoin).
    name = re.sub(r"_SP\d+(?=_|$)", "_SP", name)
    parts = name.split("_")

    for idx, part in enumerate(parts):
        digit_match = re.search(r"(\d{1,4})", part)
        if not digit_match:
            continue
        digits = digit_match.group(1)
        suffix = part[digit_match.end() :].upper()
        btn = None
        strength = None
        if suffix:
            btn = normalize_btn(suffix, None)
        if btn is None and idx + 1 < len(parts):
            btn = normalize_btn(parts[idx + 1], None)
            if idx + 2 < len(parts):
                strength = parts[idx + 2].upper()
        if btn is None and idx + 2 < len(parts):
            btn = normalize_btn(parts[idx + 1], parts[idx + 2].upper())
        if btn:
            return [digits, btn]
        if btn is None and idx + 1 < len(parts):
            possible_strength = parts[idx + 1].upper()
            if possible_strength in ("L", "M", "H"):
                btn = normalize_btn("P", possible_strength)
                if btn:
                    return [digits, btn]

    # Normals like ATK_5LP / ATK_2HK_Y3
    m = re.match(r"^ATK_(\d{1,3})(LP|MP|HP|LK|MK|HK|P|K)", name)
    if m:
        return [m.group(1), m.group(2)]

    # Specials with numeric command (e.g., SPA_236K_L)
    m = re.search(r"(\d{2,4})(LP|MP|HP|LK|MK|HK|P|K)", name)
    if m:
        return [m.group(1), m.group(2)]

    # Supers like SAA_SA1, zero-padded SA01 / SAA_01, or SA3
    m = re.search(r"(?:SA0?|SAA_0?)([123])", name)
    if m:
        return [f"SA{m.group(1)}"]

    return None


def map_actions_to_moves(conn: sqlite3.Connection) -> None:
    cur = conn.cursor()
    cur.execute("SELECT id, slug FROM characters")
    character_slugs = {row[0]: row[1] for row in cur.fetchall()}
    normalized_to_slug = {
        normalize_slug(canonical_character_slug(slug)): canonical_character_slug(slug)
        for slug in character_slugs.values()
    }

    cur.execute("SELECT character_slug, action_id, action_name FROM mmdk_actions")
    action_rows = cur.fetchall()
    action_tokens_rows = []
    skipped_counter_sample = 0
    for character_slug, action_id, action_name in action_rows:
        canonical_slug = canonical_character_slug(character_slug)
        if not canonical_slug:
            continue
        # Counter/sample variants share the base move's tokens and would
        # collide in token matching; they are not separate mapped moves.
        if re.search(r"COUNTER|SAMPLE", action_name or "", re.IGNORECASE):
            skipped_counter_sample += 1
            continue
        tokens = parse_action_tokens(action_name or "")
        if not tokens:
            continue
        tokens_text = "".join(tokens)
        action_tokens_rows.append(
            (
                canonical_slug,
                action_id,
                action_name,
                json.dumps(tokens, ensure_ascii=False),
                tokens_text,
                "name_pattern",
            )
        )
    if action_tokens_rows:
        cur.executemany(
            """
            INSERT INTO mmdk_action_tokens (
                character_slug, action_id, action_name, tokens_json, tokens_text, source
            ) VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(character_slug, action_id) DO UPDATE SET
                tokens_json=excluded.tokens_json,
                tokens_text=excluded.tokens_text,
                source=excluded.source
            """,
            action_tokens_rows,
        )

    # Build match map by tokens_text per character
    cur.execute("SELECT mi.move_id, c.slug, mi.tokens_text FROM move_inputs mi JOIN moves m ON m.id=mi.move_id JOIN characters c ON c.id=m.character_id WHERE mi.mode='classic'")
    move_token_rows = cur.fetchall()
    token_map: Dict[Tuple[str, str], List[int]] = {}
    for move_id, slug, tokens_text in move_token_rows:
        if not tokens_text:
            continue
        token_map.setdefault((canonical_character_slug(slug), tokens_text), []).append(move_id)

    cur.execute("SELECT character_slug, action_id, action_name, tokens_text FROM mmdk_action_tokens")
    map_rows = []
    for character_slug, action_id, action_name, tokens_text in cur.fetchall():
        if re.search(r"COUNTER|SAMPLE", action_name or "", re.IGNORECASE):
            continue
        slug = normalized_to_slug.get(normalize_slug(canonical_character_slug(character_slug)))
        if not slug:
            continue
        move_ids = token_map.get((slug, tokens_text), [])
        if len(move_ids) != 1:
            continue
        map_rows.append((move_ids[0], slug, action_id, action_name, "tokens"))

    if map_rows:
        cur.executemany(
            """
            INSERT INTO move_mmdk_map (move_id, character_slug, action_id, action_name, match_method)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(move_id, action_id) DO UPDATE SET
                match_method=excluded.match_method
            """,
            map_rows,
        )

    conn.commit()
    print(
        f"map_actions: {len(action_tokens_rows)} action token rows, "
        f"{len(map_rows)} mapped, {skipped_counter_sample} counter/sample actions skipped"
    )


def _table_counts(conn: sqlite3.Connection) -> Dict[str, int]:
    existing = {
        row[0]
        for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")
    }
    tables = (
        "characters", "moves", "move_inputs", "mmdk_actions", "mmdk_triggers",
        "mmdk_action_tokens", "mmdk_action_inputs", "frame_command_inputs",
        "move_mmdk_map",
    )
    return {
        table: conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
        for table in tables
        if table in existing
    }


def build_db(
    output_path: Path,
    slugs: Optional[List[str]] = None,
    limit: Optional[int] = None,
    mmdk_path: Optional[Path] = None,
) -> None:
    partial = bool(slugs) or bool(limit)
    if limit is not None and limit < 1:
        raise SystemExit("--limit must be >= 1")
    # A partial build clears every generated/manual table first, so running
    # one against the real DB would wipe all other characters and the
    # manual frame/action inputs. Refuse; partial tests need a scratch --out.
    if partial and Path(output_path).resolve() == OUT_DB.resolve():
        raise SystemExit(
            "refusing partial build (--slug/--limit) against the real DB "
            f"{OUT_DB}: it would wipe all characters and manual tables. "
            "Pass a scratch --out path for partial builds."
        )

    html_files = sorted(HTML_DIR.glob("*_classic.html"))
    if slugs:
        allowed = {canonical_character_slug(s) for s in slugs}
        html_files = [
            p for p in html_files
            if canonical_character_slug(p.stem.replace("_classic", "")) in allowed
        ]
    if limit:
        html_files = html_files[:limit]
    if not html_files:
        raise SystemExit(f"no classic HTML files matched in {HTML_DIR}; aborting before wipe")

    conn = sqlite3.connect(str(output_path))
    init_db(conn)
    print(f"row counts before clear: {_table_counts(conn)}")
    clear_generated_tables(conn)
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    for classic_path in html_files:
        raw_slug = classic_path.stem.replace("_classic", "")
        slug = canonical_character_slug(raw_slug)
        modern_path = classic_path.with_name(f"{raw_slug}_modern.html")

        conn.execute("BEGIN")
        char_id = upsert_character(conn, slug, slug)
        for mode, path in (("classic", classic_path), ("modern", modern_path)):
            if not path.exists():
                continue
            for entry in iter_move_rows(path):
                name_jp = entry["name_jp"] or ""
                category = entry["category"] or ""
                tokens = entry["tokens"] or []
                key_hint = f"{slug}:{name_jp}:{category}".strip(":")
                move_id = get_or_create_move(conn, char_id, name_jp, category, key_hint)
                upsert_inputs(conn, move_id, mode, tokens)
                if mode == "classic":
                    upsert_stats(conn, move_id, entry["stats"], source="html")

        conn.commit()

    if mmdk_path:
        merge_mmdk(conn, mmdk_path)
        map_actions_to_moves(conn)
    print(f"row counts after build: {_table_counts(conn)}")
    conn.close()
    print(f"wrote {output_path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build SF6 moveset DB from HTML.")
    parser.add_argument("--out", default=str(OUT_DB), help="Output sqlite DB path.")
    parser.add_argument("--slug", action="append", help="Character slug to include (repeatable).")
    parser.add_argument("--limit", type=int, help="Limit number of characters for quick tests.")
    parser.add_argument("--mmdk", default=str(MMDK_DB), help="Path to sf6_mmdk_extracted.db (optional).")
    parser.add_argument("--no-mmdk", action="store_true", help="Skip merging MMDK tables.")
    args = parser.parse_args()
    mmdk_path = None if args.no_mmdk else Path(args.mmdk)
    build_db(Path(args.out), slugs=args.slug, limit=args.limit, mmdk_path=mmdk_path)
