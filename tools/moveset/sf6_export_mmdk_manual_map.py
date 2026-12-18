# sf6_export_mmdk_manual_map.py
# Export a CSV template for manual MMDK action -> command token mapping.

from __future__ import annotations

import csv
import json
import re
import sqlite3
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from bs4 import BeautifulSoup

from sf6_build_moveset_db import normalize_slug, parse_action_tokens

ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "sf6_moveset.db"
OUT_PATH = ROOT / "Context" / "mmdk_action_mapping_enriched.csv"
ENRICHED_BACKUP_PATH = ROOT / "Context" / "mmdk_action_mapping_enriched.csv.bak"
LEGACY_TEMPLATE = ROOT / "Context" / "mmdk_action_mapping_template.csv"
PLAYERDATA_DIR = ROOT.parents[1] / "sf6_viewer_unified" / "assets" / "data" / "PlayerData"
FRAMES_DB = ROOT.parent / "frame_data" / "sf6_html_full.db"

BASE_COLUMNS = [
    "character_mmdk",
    "character_slug",
    "action_id",
    "action_name",
    "action_base",
    "playerdata_action_name",
    "playerdata_mot_name",
    "playerdata_frame",
    "playerdata_category",
    "trigger_norm_command_no",
    "trigger_norm_command_index",
    "trigger_norm_ok_key_flags",
    "trigger_norm_attribute",
    "trigger_norm_input_count",
    "trigger_norm_input_ok_flags",
    "candidate_moves",
    "candidate_startup",
    "candidate_damage",
    "ok_key_flags_mapped_tokens",
    "ok_key_flags_mapped_moves",
    "base_mapped_action_names",
    "base_mapped_tokens",
    "base_mapped_move_names",
    "suggested_tokens",
    "manual_tokens",
    "modern_full",
    "modern_short",
    "notes",
]

# Columns added by the enrichment/combo-calc pipeline. The exporter must preserve
# these when regenerating the base MMDK/action mapping, otherwise reruns strip data
# needed by combo_calc_index and the runtime calculator.
ENRICHED_COLUMN_HINTS = [
    "base_mapped_tokens_modern",
    "variant_tag",
    "followup_parent_move_name_jp",
    "followup_child_variant",
    "followup_window",
    "frame_link_move_name_jp",
    "required_special_keys",
    "consume_special_keys",
    "gain_special_keys",
    "mmdk_source_key",
    "mmdk_calc_source_key",
    "mmdk_scaling_inst",
    "mmdk_scaling_combo",
    "mmdk_scaling_start",
    "mmdk_hit_count",
    "mmdk_damage_sum",
    "mmdk_hitstun_first",
    "mmdk_hitstun_max",
    "mmdk_down_time_first",
    "mmdk_juggle_1st_first",
    "mmdk_juggle_add_first",
    "mmdk_juggle_limit_first",
    "mmdk_target_move_x_first",
    "mmdk_target_move_x_sum",
    "mmdk_self_move_x_start",
    "mmdk_self_move_x_end",
    "mmdk_self_move_x_total",
    "mmdk_self_move_x_first_hit",
    "mmdk_hit_followup_source_keys",
    "mmdk_hit_followup_hit_count",
    "mmdk_hit_followup_hitstun_max",
    "mmdk_hit_followup_damage_sum",
    "mmdk_hit_followup_target_move_x_sum",
    "mmdk_hit_followup_self_move_x_total",
    "mmdk_combined_hit_count",
    "mmdk_combined_damage_sum",
    "mmdk_combined_target_move_x_sum",
    "mmdk_combined_self_move_x_total",
    "mmdk_projectile_proxy",
    "mmdk_projectile_action_id",
    "mmdk_projectile_source_key",
    "mmdk_projectile_spawn_start",
    "mmdk_hitstun_inclusive",
    "mmdk_hits_summary",
    "mmdk_hits_json",
    "manual_self_pos_start_x",
    "manual_self_pos_end_x",
    "manual_opp_pos_start_x",
    "manual_opp_pos_end_x",
    "manual_vs_distance_start",
    "manual_vs_distance_end",
    "calc_manual_self_move_x_total",
    "calc_manual_target_move_x_sum",
    "manual_note",
]

CHAR_SLUG_CANONICAL = {
    "gouki": "gouki_akuma",
    "akuma": "gouki_akuma",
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


def canonical_char_slug(slug: str) -> str:
    # One canonical form for every key in this exporter (candidate, frame,
    # ok-flag and base hints): gouki_akuma / vega_mbison, never the
    # normalize_slug() compact form (goukiakuma / vegambison).
    key = (slug or "").strip().lower().replace("-", "_").replace(" ", "_")
    if not key:
        return ""
    if key in CHAR_SLUG_CANONICAL:
        return CHAR_SLUG_CANONICAL[key]
    return CHAR_SLUG_CANONICAL.get(normalize_slug(key), key)


def action_key_slug(slug: str) -> str:
    return normalize_slug(canonical_char_slug(slug))


def find_csv_header_index(rows: List[List[str]], required: Tuple[str, ...]) -> Optional[int]:
    required_set = set(required)
    for index, row in enumerate(rows):
        if required_set.issubset(set(row)):
            return index
    return None


def read_csv_dict_rows(path: Path, required: Tuple[str, ...]) -> Tuple[List[str], List[Dict[str, str]]]:
    if not path.exists():
        return [], []
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        raw_rows = list(csv.reader(f))
    header_index = find_csv_header_index(raw_rows, required)
    if header_index is None:
        return [], []
    header = raw_rows[header_index]
    data_rows = raw_rows[header_index + 1 :]
    return header, [dict(zip(header, row + [""] * max(0, len(header) - len(row)))) for row in data_rows]


def enriched_row_key(row: Dict[str, str]) -> Optional[Tuple[str, int]]:
    char = action_key_slug(row.get("character_slug") or row.get("character_mmdk") or "")
    action_id = (row.get("action_id") or "").strip()
    if not char or not action_id:
        return None
    try:
        return (char, int(action_id))
    except ValueError:
        return None


def enriched_row_signature(row: Dict[str, str]) -> Optional[Tuple[str, int, str, str, str, str]]:
    key = enriched_row_key(row)
    if key is None:
        return None
    return (
        key[0],
        key[1],
        (row.get("trigger_norm_command_no") or "").strip(),
        (row.get("trigger_norm_command_index") or "").strip(),
        (row.get("trigger_norm_ok_key_flags") or "").strip(),
        (row.get("trigger_norm_attribute") or "").strip(),
    )


def load_existing_enriched_rows(
    paths: List[Path],
) -> Tuple[
    Dict[Tuple[str, int, str, str, str, str], Dict[str, str]],
    Dict[Tuple[str, int], Dict[str, str]],
    List[str],
]:
    rows_by_signature: Dict[Tuple[str, int, str, str, str, str], Dict[str, str]] = {}
    rows_by_action: Dict[Tuple[str, int], Dict[str, str]] = {}
    extra_columns: List[str] = []
    base_set = set(BASE_COLUMNS)

    # Legacy runtime-telemetry columns: never preserve, so regeneration
    # drops them instead of self-perpetuating from the old CSV/.bak.
    def _dropped(column: str) -> bool:
        return column.startswith("rt_") or column.startswith("telemetry_")

    def merge_preserved(target: Dict[str, str], source: Dict[str, str]) -> None:
        for column, value in source.items():
            if column in base_set or _dropped(column):
                continue
            if (value or "").strip() and not (target.get(column) or "").strip():
                target[column] = value

    for path in paths:
        header, rows = read_csv_dict_rows(path, ("action_id",))
        for column in header:
            if column not in base_set and not _dropped(column) and column not in extra_columns:
                extra_columns.append(column)
        for row in rows:
            key = enriched_row_key(row)
            if key is None:
                continue
            signature = enriched_row_signature(row)
            if signature is not None:
                merge_preserved(rows_by_signature.setdefault(signature, {}), row)
            merge_preserved(rows_by_action.setdefault(key, {}), row)

    for column in ENRICHED_COLUMN_HINTS:
        if column not in base_set and column not in extra_columns:
            extra_columns.append(column)

    return rows_by_signature, rows_by_action, extra_columns


def append_backup_only_rows(
    writer: csv.DictWriter,
    fieldnames: List[str],
    emitted_signatures: set[Tuple[str, int, str, str, str, str]],
    emitted_actions: set[Tuple[str, int]],
) -> int:
    _, rows = read_csv_dict_rows(ENRICHED_BACKUP_PATH, ("action_id",))
    appended = 0
    for row in rows:
        signature = enriched_row_signature(row)
        action_key = enriched_row_key(row)
        if signature is None or action_key is None:
            continue
        if signature in emitted_signatures:
            continue
        # Trigger-less rows are action-level rows. Do not append them if the
        # current DB already emitted that action with current trigger data.
        if all(not part for part in signature[2:]) and action_key in emitted_actions:
            continue
        output_row = {column: row.get(column, "") for column in fieldnames}
        writer.writerow(output_row)
        emitted_signatures.add(signature)
        emitted_actions.add(action_key)
        appended += 1
    return appended


def resolve_frames_db() -> Path:
    candidates = [
        ROOT.parent / "frame_data" / "sf6_html_full.db",
        ROOT / "sf6_html_full.db",
    ]
    for path in candidates:
        if path.exists():
            return path
    return candidates[0]


def table_columns(con: sqlite3.Connection, table_name: str) -> set:
    cur = con.cursor()
    return {row[1] for row in cur.execute(f"PRAGMA table_info({table_name})").fetchall()}


def td_text(cell) -> str:
    return cell.get_text(" ", strip=True) if cell else ""


def parse_html_frame_rows(character_slug: str, html_table: str):
    rows = []
    soup = BeautifulSoup(html_table or "", "html.parser")
    for tr in soup.select("tbody tr"):
        raw_tds = tr.find_all(["td", "th"])
        if not raw_tds:
            continue
        if len(raw_tds) == 1 and raw_tds[0].get("colspan"):
            continue

        expanded = []
        for td in raw_tds:
            try:
                span = int(td.get("colspan") or 1)
            except ValueError:
                span = 1
            expanded.extend([td] * max(span, 1))

        while expanded and not td_text(expanded[0]) and not expanded[0].find("img"):
            expanded = expanded[1:]
        if len(expanded) < 15:
            continue

        t = [td_text(td) for td in expanded[:15]]
        if not t[0]:
            continue
        rows.append((canonical_char_slug(character_slug), t[0], t[1], t[7]))
    return rows


def load_manual_entries(paths: List[Path]) -> Dict[Tuple[str, int], Dict[str, str]]:
    entries: Dict[Tuple[str, int], Dict[str, str]] = {}
    for path in paths:
        _, rows = read_csv_dict_rows(path, ("action_id",))
        for row in rows:
            key = enriched_row_key(row)
            if key is None:
                continue
            current = entries.setdefault(
                key,
                {"manual_tokens": "", "modern_full": "", "modern_short": "", "notes": ""},
            )
            for field in ("manual_tokens", "modern_full", "modern_short", "notes"):
                value = (row.get(field) or "").strip()
                if field == "modern_short" and value and "SP" not in value.upper():
                    continue
                if value:
                    current[field] = value
    return entries


def load_manual_entries_exact(paths: List[Path]) -> Dict[Tuple[str, int], Dict[str, str]]:
    entries: Dict[Tuple[str, int], Dict[str, str]] = {}
    for path in paths:
        _, rows = read_csv_dict_rows(path, ("action_id",))
        for row in rows:
            key = enriched_row_key(row)
            if key is None:
                continue
            modern_short = (row.get("modern_short") or "").strip()
            if modern_short and "SP" not in modern_short.upper():
                modern_short = ""
            entries[key] = {
                "manual_tokens": (row.get("manual_tokens") or "").strip(),
                "modern_full": (row.get("modern_full") or "").strip(),
                "modern_short": modern_short,
                "notes": (row.get("notes") or "").strip(),
            }
    return entries


def load_db_manual_entries(cur: sqlite3.Cursor) -> Dict[Tuple[str, int], Dict[str, str]]:
    entries: Dict[Tuple[str, int], Dict[str, str]] = {}
    try:
        rows = cur.execute(
            """
            SELECT character_slug, action_id, mode, tokens_text
            FROM mmdk_action_inputs
            WHERE tokens_text IS NOT NULL AND tokens_text != ''
            """
        ).fetchall()
    except sqlite3.OperationalError:
        return entries

    mode_to_field = {
        "classic": "manual_tokens",
        "modern_full": "modern_full",
        "modern_short": "modern_short",
    }
    for character_slug, action_id, mode, tokens_text in rows:
        field = mode_to_field.get(str(mode or ""))
        if not field:
            continue
        tokens_text = str(tokens_text or "").strip()
        if field == "modern_short" and tokens_text and "SP" not in tokens_text.upper():
            continue
        try:
            key = (action_key_slug(str(character_slug or "")), int(action_id))
        except (TypeError, ValueError):
            continue
        current = entries.setdefault(
            key,
            {"manual_tokens": "", "modern_full": "", "modern_short": "", "notes": ""},
        )
        current[field] = tokens_text
    return entries


def merge_manual_entries(
    base: Dict[Tuple[str, int], Dict[str, str]],
    overlay: Dict[Tuple[str, int], Dict[str, str]],
) -> Dict[Tuple[str, int], Dict[str, str]]:
    merged = dict(base)
    for key, values in overlay.items():
        current = merged.setdefault(
            key,
            {"manual_tokens": "", "modern_full": "", "modern_short": "", "notes": ""},
        )
        for field, value in values.items():
            if (value or "").strip():
                current[field] = value
    return merged


def summarize_category(category: Dict[str, object]) -> str:
    if not category:
        return ""
    flags = {
        "H": category.get("_IsHigh"),
        "L": category.get("_IsLow"),
        "OH": category.get("_IsOverhead"),
        "InvS": category.get("_IsMutekiStrike"),
        "InvT": category.get("_IsMutekiThrow"),
        "InvA": category.get("_IsMutekiAll"),
        "Burn": category.get("_IsBurnOutAction"),
    }
    parts = []
    for key, value in flags.items():
        if isinstance(value, bool):
            parts.append(f"{key}:{int(value)}")
    return " ".join(parts)


def action_base_name(name: str) -> str:
    return re.sub(r"\(.*?\)$", "", name).strip()


def load_playerdata_actions(character: str) -> Dict[int, Dict[str, str]]:
    actions: Dict[int, Dict[str, str]] = {}
    if not PLAYERDATA_DIR.exists():
        return actions  # warned once in main()
    # Viewer PlayerData folders use display names (C Viper, Chun-Li,
    # Dee Jay, E Honda, Akuma, M Bison); sheets use canonical slugs
    # (c_viper, gouki_akuma, ...). Resolve by normalized name, like
    # run_frame_update_checks._char_key, with slug aliases folded in.
    def _key(name: str) -> str:
        k = "".join(ch.lower() for ch in name if ch.isalnum())
        return {"goukiakuma": "akuma", "vegambison": "mbison"}.get(k, k)

    dir_path = PLAYERDATA_DIR / character
    if not dir_path.is_dir():
        for cand in PLAYERDATA_DIR.iterdir():
            if cand.is_dir() and _key(cand.name) == _key(character):
                dir_path = cand
                break
    moves_path = dir_path / f"{dir_path.name} moves_dict.json"
    if not moves_path.exists() and dir_path.is_dir():
        for cand in sorted(dir_path.glob("*moves_dict.json")):
            moves_path = cand
            break
    if not moves_path.exists():
        print(f"warning: PlayerData moves_dict not found for {character!r}: {moves_path}")
        return actions
    data = json.loads(moves_path.read_text(encoding="utf-8"))
    for action_name, payload in data.items():
        fab = payload.get("fab") or {}
        action_id = fab.get("ActionID")
        if action_id is None:
            continue
        try:
            action_id_num = int(action_id)
        except (ValueError, TypeError):
            continue
        category = fab.get("Category") or {}
        actions[action_id_num] = {
            "playerdata_action_name": str(action_name),
            "playerdata_mot_name": str(payload.get("mot_name") or ""),
            "playerdata_frame": str(fab.get("Frame") or ""),
            "playerdata_category": summarize_category(category),
        }
    return actions


def summarize_trigger(raw_json: str) -> Tuple[str, str]:
    if not raw_json:
        return ("", "")
    try:
        data = json.loads(raw_json)
    except json.JSONDecodeError:
        return ("", "")
    input_keys = [k for k in data.keys() if k.startswith("norm.command_ptr.") and ".inputs." in k]
    input_indices = set()
    ok_flags = set()
    for key in input_keys:
        match = re.search(r"inputs\.(\d+)\.", key)
        if match:
            input_indices.add(int(match.group(1)))
        if key.endswith("normal.ok_key_flags"):
            ok_flags.add(int(data[key]))
    input_count = str(len(input_indices)) if input_indices else ""
    ok_flags_text = ",".join(str(v) for v in sorted(ok_flags)) if ok_flags else ""
    return (input_count, ok_flags_text)


def load_frame_data() -> Dict[Tuple[str, str], Dict[str, str]]:
    frames_db = resolve_frames_db()
    if not frames_db.exists():
        return {}
    con = sqlite3.connect(str(frames_db))
    cur = con.cursor()
    frame_by_move: Dict[Tuple[str, str], Dict[str, str]] = {}
    cols = table_columns(con, "frame_data_raw")

    if all(col in cols for col in ("character_slug", "技名", "動作フレーム_発生", "ダメージ")):
        cur.execute("SELECT character_slug, 技名, 動作フレーム_発生, ダメージ FROM frame_data_raw")
        for character_slug, name_jp, startup, damage in cur.fetchall():
            if not name_jp:
                continue
            frame_by_move[(canonical_char_slug(character_slug), name_jp)] = {
                "startup": startup or "",
                "damage": damage or "",
            }
        con.close()
        return frame_by_move

    if "json_data" in cols:
        cur.execute("SELECT character_slug, json_data FROM frame_data_raw")
        for character_slug, payload_text in cur.fetchall():
            try:
                payload = json.loads(payload_text or "{}")
            except json.JSONDecodeError:
                continue
            html_tables = payload.get("html_tables")
            parsed_rows = []
            if isinstance(html_tables, list):
                for html_table in html_tables:
                    parsed_rows.extend(parse_html_frame_rows(character_slug, html_table))
            elif isinstance(html_tables, str):
                parsed_rows.extend(parse_html_frame_rows(character_slug, html_tables))

            for slug, name_jp, startup, damage in parsed_rows:
                frame_by_move[(slug, name_jp)] = {
                    "startup": startup or "",
                    "damage": damage or "",
                }

    con.close()
    return frame_by_move


def main() -> None:
    if not DB_PATH.exists():
        raise SystemExit(f"Missing DB: {DB_PATH}")
    if not PLAYERDATA_DIR.exists():
        print(f"warning: PlayerData dir not found, playerdata_* columns will be empty: {PLAYERDATA_DIR}")

    con = sqlite3.connect(str(DB_PATH))
    cur = con.cursor()

    manual_entries = load_db_manual_entries(cur)
    # The editable CSV is authoritative, including intentional blank cells.
    manual_entries.update(load_manual_entries_exact([LEGACY_TEMPLATE, ENRICHED_BACKUP_PATH, OUT_PATH]))
    existing_enriched_by_signature, existing_enriched_by_action, extra_columns = load_existing_enriched_rows(
        [ENRICHED_BACKUP_PATH, OUT_PATH]
    )
    fieldnames = BASE_COLUMNS + [col for col in extra_columns if col not in BASE_COLUMNS]
    frame_by_move = load_frame_data()

    cur.execute(
        """
        SELECT a.character_slug, a.action_id, a.action_name,
               t.trigger_index, t.action_dir, t.norm_command_no, t.norm_command_index,
               t.norm_ok_key_flags, t.norm_attribute, t.raw_json
        FROM mmdk_actions a
        LEFT JOIN mmdk_triggers t
          ON t.character_slug = a.character_slug AND t.action_id = a.action_id
        ORDER BY a.character_slug, a.action_id, t.trigger_index
        """
    )
    rows = cur.fetchall()

    # Candidate moves by tokens (may be multiple).
    cur.execute(
        """
        SELECT c.slug, mi.tokens_text, m.name_jp
        FROM move_inputs mi
        JOIN moves m ON m.id = mi.move_id
        JOIN characters c ON c.id = m.character_id
        WHERE mi.mode = 'classic' AND mi.tokens_text IS NOT NULL AND mi.tokens_text != ''
        """
    )
    candidates_by_tokens: Dict[Tuple[str, str], List[str]] = {}
    for slug, tokens_text, name_jp in cur.fetchall():
        key = (canonical_char_slug(slug or ""), tokens_text)
        names = candidates_by_tokens.setdefault(key, [])
        if name_jp and name_jp not in names:
            names.append(name_jp)

    # OK-key flags hints from mapped actions (normalize slug to match triggers).
    cur.execute(
        """
        SELECT character_slug, action_id, norm_ok_key_flags
        FROM mmdk_triggers
        WHERE norm_ok_key_flags IS NOT NULL
        """
    )
    trigger_ok_flags: Dict[Tuple[str, int], int] = {}
    for character_slug, action_id, ok_flags in cur.fetchall():
        if ok_flags is None:
            continue
        trigger_ok_flags[(canonical_char_slug(character_slug or ""), int(action_id))] = int(ok_flags)

    cur.execute(
        """
        SELECT map.character_slug, map.action_id, mi.tokens_text, m.name_jp
        FROM move_mmdk_map map
        JOIN moves m ON m.id = map.move_id
        JOIN move_inputs mi ON mi.move_id = map.move_id AND mi.mode = 'classic'
        """
    )
    ok_flag_hints: Dict[Tuple[str, int], Dict[str, List[str]]] = {}
    for character_slug, action_id, tokens_text, name_jp in cur.fetchall():
        character_slug = canonical_char_slug(character_slug or "")
        ok_flags = trigger_ok_flags.get((character_slug, int(action_id)))
        if ok_flags is None:
            continue
        key = (character_slug, int(ok_flags))
        bucket = ok_flag_hints.setdefault(key, {"tokens": [], "moves": []})
        if tokens_text and tokens_text not in bucket["tokens"]:
            bucket["tokens"].append(tokens_text)
        if name_jp and name_jp not in bucket["moves"]:
            bucket["moves"].append(name_jp)

    # Build base-action hints from already-mapped actions. Resolve the
    # action name in Python by canonical slug: a SQL equality join misses
    # slug variants (map gouki_akuma vs actions akuma).
    action_names = {
        (canonical_char_slug(slug or ""), int(action_id)): action_name or ""
        for slug, action_id, action_name in cur.execute(
            "SELECT character_slug, action_id, action_name FROM mmdk_actions"
        )
    }
    cur.execute(
        """
        SELECT map.character_slug, map.action_id, mi.tokens_text, m.name_jp
        FROM move_mmdk_map map
        JOIN moves m
          ON m.id = map.move_id
        JOIN move_inputs mi
          ON mi.move_id = map.move_id AND mi.mode = 'classic'
        """
    )
    mapped_rows = [
        (
            character,
            action_names.get((canonical_char_slug(character or ""), int(action_id)), ""),
            tokens_text,
            move_name,
        )
        for character, action_id, tokens_text, move_name in cur.fetchall()
    ]
    base_map: Dict[Tuple[str, str], Dict[str, List[str]]] = {}
    for character, action_name, tokens_text, move_name in mapped_rows:
        base = action_base_name(action_name or "")
        key = (canonical_char_slug(character or ""), base)
        bucket = base_map.setdefault(
            key,
            {"action_names": [], "tokens": [], "move_names": []},
        )
        if action_name and action_name not in bucket["action_names"]:
            bucket["action_names"].append(action_name)
        if tokens_text and tokens_text not in bucket["tokens"]:
            bucket["tokens"].append(tokens_text)
        if move_name and move_name not in bucket["move_names"]:
            bucket["move_names"].append(move_name)

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUT_PATH.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        current_character = None
        playerdata_actions: Dict[int, Dict[str, str]] = {}
        emitted_signatures: set[Tuple[str, int, str, str, str, str]] = set()
        emitted_actions: set[Tuple[str, int]] = set()
        emitted_rows = 0
        skipped_duplicate_triggers = 0
        for (
            character,
            action_id,
            action_name,
            trigger_index,
            action_dir,
            norm_command_no,
            norm_command_index,
            norm_ok_key_flags,
            norm_attribute,
            raw_json,
        ) in rows:
            if character != current_character:
                current_character = character
                playerdata_actions = load_playerdata_actions(character)
            tokens = parse_action_tokens(action_name or "")
            tokens_text = "".join(tokens) if tokens else ""
            base = action_base_name(action_name or "")
            pd_info = playerdata_actions.get(int(action_id), {})
            input_count, ok_flags_text = summarize_trigger(raw_json or "")
            row_key = (action_key_slug(character), int(action_id))
            row_signature = (
                row_key[0],
                row_key[1],
                str(norm_command_no if norm_command_no is not None else "").strip(),
                str(norm_command_index if norm_command_index is not None else "").strip(),
                str(norm_ok_key_flags if norm_ok_key_flags is not None else "").strip(),
                str(norm_attribute if norm_attribute is not None else "").strip(),
            )
            # One row per distinct trigger signature: an action with
            # several triggers keeps each, exact duplicates collapse.
            if row_signature in emitted_signatures:
                skipped_duplicate_triggers += 1
                continue
            emitted_signatures.add(row_signature)
            emitted_actions.add(row_key)
            emitted_rows += 1
            manual = manual_entries.get(row_key, {})
            base_hints = base_map.get((canonical_char_slug(character or ""), base), {})
            base_action_names = "|".join(base_hints.get("action_names", []))
            base_tokens = "|".join(base_hints.get("tokens", []))
            base_move_names = "|".join(base_hints.get("move_names", []))
            character_slug = canonical_char_slug(character or "")
            candidate_tokens = tokens_text or (base_hints.get("tokens", [""])[0] if base_hints.get("tokens") else "")
            candidate_moves = candidates_by_tokens.get((character_slug, candidate_tokens), []) if candidate_tokens else []
            candidate_move_list = "|".join(candidate_moves[:5])
            candidate_startup = []
            candidate_damage = []
            for move_name in candidate_moves[:5]:
                frame_info = frame_by_move.get((character_slug, move_name), {})
                candidate_startup.append(frame_info.get("startup", ""))
                candidate_damage.append(frame_info.get("damage", ""))
            ok_hint = ok_flag_hints.get((character_slug, int(norm_ok_key_flags))) if norm_ok_key_flags is not None else None
            ok_hint_tokens = "|".join(ok_hint.get("tokens", [])[:5]) if ok_hint else ""
            ok_hint_moves = "|".join(ok_hint.get("moves", [])[:5]) if ok_hint else ""
            output_row = {column: "" for column in fieldnames}
            preserved = existing_enriched_by_signature.get(
                row_signature,
                existing_enriched_by_action.get(row_key, {}),
            )
            for column in fieldnames:
                if column not in BASE_COLUMNS:
                    output_row[column] = preserved.get(column, "")
            output_row.update(
                {
                    "character_mmdk": character,
                    "character_slug": character_slug,
                    "action_id": action_id,
                    "action_name": action_name or "",
                    "action_base": base,
                    "playerdata_action_name": pd_info.get("playerdata_action_name", ""),
                    "playerdata_mot_name": pd_info.get("playerdata_mot_name", ""),
                    "playerdata_frame": pd_info.get("playerdata_frame", ""),
                    "playerdata_category": pd_info.get("playerdata_category", ""),
                    "trigger_norm_command_no": norm_command_no if norm_command_no is not None else "",
                    "trigger_norm_command_index": norm_command_index if norm_command_index is not None else "",
                    "trigger_norm_ok_key_flags": norm_ok_key_flags if norm_ok_key_flags is not None else "",
                    "trigger_norm_attribute": norm_attribute if norm_attribute is not None else "",
                    "trigger_norm_input_count": input_count,
                    "trigger_norm_input_ok_flags": ok_flags_text,
                    "candidate_moves": candidate_move_list,
                    "candidate_startup": "|".join(candidate_startup),
                    "candidate_damage": "|".join(candidate_damage),
                    "ok_key_flags_mapped_tokens": ok_hint_tokens,
                    "ok_key_flags_mapped_moves": ok_hint_moves,
                    "base_mapped_action_names": base_action_names,
                    "base_mapped_tokens": base_tokens,
                    "base_mapped_move_names": base_move_names,
                    "suggested_tokens": tokens_text,
                    "manual_tokens": manual.get("manual_tokens", ""),
                    "modern_full": manual.get("modern_full", ""),
                    "modern_short": manual.get("modern_short", ""),
                    "notes": manual.get("notes", ""),
                }
            )
            writer.writerow(output_row)
        appended = append_backup_only_rows(writer, fieldnames, emitted_signatures, emitted_actions)

    con.close()
    print(
        f"Wrote {OUT_PATH} ({emitted_rows} action/trigger rows, "
        f"{skipped_duplicate_triggers} duplicate trigger signatures skipped, "
        f"preserved backup-only rows: {appended})"
    )


if __name__ == "__main__":
    main()
