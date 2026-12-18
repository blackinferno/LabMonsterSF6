# sf6_export_frame_command_map.py
# Build an editable mapping of frame-data moves -> command tokens.

from __future__ import annotations

import csv
import json
import re
import sqlite3
from pathlib import Path
from typing import Dict, List, Tuple

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent
MOVESET_DB = ROOT / "sf6_moveset.db"
OUT_CSV = ROOT / "Context" / "frame_command_mapping.csv"


FRAME_COLUMNS = [
    "character_slug",
    "control_type",
    "\u6280\u540d",
    "\u52d5\u4f5c\u30d5\u30ec\u30fc\u30e0_\u767a\u751f",
    "\u52d5\u4f5c\u30d5\u30ec\u30fc\u30e0_\u6301\u7d9a",
    "\u52d5\u4f5c\u30d5\u30ec\u30fc\u30e0_\u786c\u76f4",
    "\u786c\u76f4\u5dee_\u30d2\u30c3\u30c8",
    "\u786c\u76f4\u5dee_\u30ac\u30fc\u30c9",
    "\u30ad\u30e3\u30f3\u30bb\u30eb",
    "\u30c0\u30e1\u30fc\u30b8",
    "\u30b3\u30f3\u30dc\u88dc\u6b63\u5024",
    "\u30b2\u30fc\u30b8\u5897\u52a0_\u30d2\u30c3\u30c8",
    "D\u30b2\u30fc\u30b8\u6e1b\u5c11_\u30ac\u30fc\u30c9",
    "D\u30b2\u30fc\u30b8\u6e1b\u5c11_\u30d1\u30cb\u30c3\u30b7\u30e5\u30ab\u30a6\u30f3\u30bf\u30fc",
    "SA\u30b2\u30fc\u30b8\u5897\u52a0",
    "\u5c5e\u6027",
    "\u5099\u8003",
]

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
    "icon_kick_l.png": "LK",
    "icon_kick_m.png": "MK",
    "icon_kick_h.png": "HK",
    "icon_kick.png": "K",
    "modern_l.png": "L",
    "modern_m.png": "M",
    "modern_h.png": "H",
    "modern_sp.png": "SP",
    "modern_auto.png": "Auto",
    "modern_dp.png": "DP",
    "modern_dl.png": "DI",
    "modern_dr.png": "DR",
    "modern_cr.png": "CR",
}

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
    key = (slug or "").strip().lower().replace("-", "_").replace(" ", "_")
    if not key:
        return ""
    if key in CHAR_SLUG_CANONICAL:
        return CHAR_SLUG_CANONICAL[key]
    return CHAR_SLUG_CANONICAL.get(re.sub(r"[^a-z0-9]", "", key), key)


def resolve_frames_db() -> Path:
    candidates = [
        ROOT.parents[1] / "sf6_html_full.db",  # repo root: scrape output
        Path("D:/Users/Edit/Documents/SF6_Lab") / "sf6_html_full.db",
        ROOT / "sf6_html_full.db",
    ]
    for path in candidates:
        if path.exists():
            return path
    return candidates[0]


def table_columns(con: sqlite3.Connection, table_name: str) -> set:
    cur = con.cursor()
    return {
        row[1] for row in cur.execute(f"PRAGMA table_info({table_name})").fetchall()
    }


def td_text(cell) -> str:
    return cell.get_text(" ", strip=True) if cell else ""


def td_move_name(cell) -> str:
    if not cell:
        return ""
    name = cell.find("span")
    if name:
        return td_text(name)
    return td_text(cell)


_UNKNOWN_ICONS: set = set()


def icon_to_token(src: str) -> str:
    name = (src or "").split("/")[-1].split("?")[0]
    token = ICON_TOKEN_MAP.get(name, "")
    if not token and name and name not in _UNKNOWN_ICONS:
        _UNKNOWN_ICONS.add(name)
        print(f"warning: unknown command icon {name!r} (token dropped)")
    return token


def normalize_command_tokens(tokens: List[str]) -> List[str]:
    normalized: List[str] = []
    i = 0
    while i < len(tokens):
        token = tokens[i]
        if token == "SP" and i + 1 < len(tokens) and tokens[i + 1] in {"L", "M", "H"}:
            normalized.extend([tokens[i + 1], token])
            i += 2
            continue
        normalized.append(token)
        i += 1
    return normalized


def extract_img_tokens(container, *, exclude_span_children: bool = False) -> List[str]:
    tokens: List[str] = []
    if not container:
        return tokens
    for img in container.find_all("img"):
        if exclude_span_children and img.find_parent("span"):
            continue
        token = icon_to_token(img.get("src", ""))
        if token:
            tokens.append(token)
    return normalize_command_tokens(tokens)


def td_command_tokens(cell, control_type: str) -> Dict[str, str]:
    empty = {"classic": "", "modern_full": "", "modern_short": ""}
    if not cell:
        return empty
    p_tags = cell.find_all("p")
    if not p_tags:
        return empty

    command_line = None
    for p in p_tags:
        classes = " ".join(p.get("class", []))
        if "frame_classic" in classes or "frame_modern" in classes:
            command_line = p
            break
    if command_line is None:
        command_line = p_tags[0]

    if (control_type or "").lower() == "modern":
        shortcut = "".join(extract_img_tokens(command_line, exclude_span_children=True))
        full_span = command_line.find("span")
        full = "".join(extract_img_tokens(full_span)) if full_span else ""
        return {"classic": "", "modern_full": full, "modern_short": shortcut}

    return {
        "classic": "".join(extract_img_tokens(command_line)),
        "modern_full": "",
        "modern_short": "",
    }


def parse_html_frame_rows(character_slug: str, control_type: str, html_table: str):
    rows = []
    dropped_short = 0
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
            dropped_short += 1
            continue
        t = [td_text(td) for td in expanded[:15]]
        t[0] = td_move_name(expanded[0])
        if not t[0]:
            continue
        command_tokens = td_command_tokens(expanded[0], control_type or "")

        rows.append(
            {
                "character_slug": canonical_char_slug(character_slug),
                "control_type": control_type or "",
                "_command_tokens": command_tokens,
                "技名": t[0],
                "動作フレーム_発生": t[1],
                "動作フレーム_持続": t[2],
                "動作フレーム_硬直": t[3],
                "硬直差_ヒット": t[4],
                "硬直差_ガード": t[5],
                "キャンセル": t[6],
                "ダメージ": t[7],
                "コンボ補正値": t[8],
                "ゲージ増加_ヒット": t[9],
                "Dゲージ減少_ガード": t[10],
                "Dゲージ減少_パニッシュカウンター": t[11],
                "SAゲージ増加": t[12],
                "属性": t[13],
                "備考": t[14],
            }
        )
    if dropped_short:
        print(
            f"warning: dropped {dropped_short} frame rows with <15 cells "
            f"({character_slug}/{control_type})"
        )
    return rows


def load_frame_rows(frames_db: Path):
    con = sqlite3.connect(str(frames_db))
    cur = con.cursor()
    cols = table_columns(con, "frame_data_raw")
    out = []

    if all(col in cols for col in FRAME_COLUMNS):
        cur.execute(f"SELECT {', '.join(FRAME_COLUMNS)} FROM frame_data_raw")
        for row in cur.fetchall():
            record = dict(zip(FRAME_COLUMNS, row))
            record["character_slug"] = canonical_char_slug(
                record.get("character_slug") or ""
            )
            out.append(record)
        con.close()
        return out

    if "json_data" in cols:
        if "locale" in cols:
            cur.execute(
                """
                SELECT character_slug, control_type, json_data
                FROM frame_data_raw
                WHERE locale = 'ja-jp'
                  AND id IN (
                    SELECT MAX(id)
                    FROM frame_data_raw
                    WHERE locale = 'ja-jp'
                    GROUP BY character_slug, control_type
                  )
                """
            )
        else:
            cur.execute(
                "SELECT character_slug, control_type, json_data FROM frame_data_raw"
            )
        for slug, control_type, payload_text in cur.fetchall():
            try:
                payload = json.loads(payload_text or "{}")
            except json.JSONDecodeError:
                continue
            html_tables = payload.get("html_tables")
            if isinstance(html_tables, list):
                for html_table in html_tables:
                    out.extend(parse_html_frame_rows(slug, control_type, html_table))
            elif isinstance(html_tables, str):
                out.extend(parse_html_frame_rows(slug, control_type, html_tables))
        con.close()
        return out

    con.close()
    raise SystemExit("Unsupported frame_data_raw schema in frame DB")


def load_moveset_tokens() -> Dict[Tuple[str, str, str], List[str]]:
    con = sqlite3.connect(str(MOVESET_DB))
    cur = con.cursor()
    cur.execute("""
        SELECT c.slug, m.name_jp, mi.mode, mi.tokens_text
        FROM move_inputs mi
        JOIN moves m ON m.id = mi.move_id
        JOIN characters c ON c.id = m.character_id
        WHERE mi.tokens_text IS NOT NULL AND mi.tokens_text != ''
        """)
    tokens: Dict[Tuple[str, str, str], List[str]] = {}
    for slug, name_jp, mode, tokens_text in cur.fetchall():
        key = (canonical_char_slug(slug or ""), name_jp, mode)
        bucket = tokens.setdefault(key, [])
        if tokens_text not in bucket:
            bucket.append(tokens_text)
    con.close()
    return tokens


def load_existing_manual_entries(
    csv_path: Path,
) -> Dict[Tuple[str, str, str], Tuple[str, str, str]]:
    if not csv_path.exists():
        return {}

    manual_entries: Dict[Tuple[str, str, str], Tuple[str, str, str]] = {}
    with csv_path.open("r", newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        for row in reader:
            slug = canonical_char_slug(
                row.get("character_slug") or row.get("\ufeffcharacter_slug") or ""
            )
            control = (row.get("control_type") or "").strip()
            move_name = (row.get("move_name_jp") or "").strip()
            if not slug or not control or not move_name:
                continue
            manual = (
                (row.get("manual_classic") or "").strip(),
                (row.get("manual_modern_full") or "").strip(),
                (row.get("manual_modern_short") or "").strip(),
            )
            manual_entries[(slug, control, move_name)] = manual
    return manual_entries


def load_db_manual_entries() -> Dict[Tuple[str, str, str], Tuple[str, str, str]]:
    if not MOVESET_DB.exists():
        return {}

    con = sqlite3.connect(str(MOVESET_DB))
    cur = con.cursor()
    tables = {
        row[0]
        for row in cur.execute("SELECT name FROM sqlite_master WHERE type='table'")
    }
    if "frame_command_inputs" not in tables:
        con.close()
        return {}

    manual_entries: Dict[Tuple[str, str, str], Tuple[str, str, str]] = {}
    cur.execute(
        """
        SELECT
            character_slug,
            control_type,
            move_name_jp,
            COALESCE(manual_classic, ''),
            COALESCE(manual_modern_full, ''),
            COALESCE(manual_modern_short, '')
        FROM frame_command_inputs
        """
    )
    for slug, control, move_name, classic, modern_full, modern_short in cur.fetchall():
        slug = canonical_char_slug(slug or "")
        control = (control or "").strip()
        move_name = (move_name or "").strip()
        manual = (
            (classic or "").strip(),
            (modern_full or "").strip(),
            (modern_short or "").strip(),
        )
        if slug and control and move_name and any(manual):
            manual_entries[(slug, control, move_name)] = manual

    con.close()
    return manual_entries


def normalize_name(value: str) -> str:
    text = value or ""
    text = re.sub(r"[ \t\u3000]+", "", text)
    text = re.sub(r"\uFF08.*?\uFF09", "", text)
    text = re.sub(r"\(.*?\)", "", text)
    return text.strip()


def main() -> None:
    frames_db = resolve_frames_db()
    if not frames_db.exists():
        raise SystemExit("Missing frame DB: sf6_html_full.db")
    if not MOVESET_DB.exists():
        raise SystemExit(f"Missing DB: {MOVESET_DB}")

    tokens = load_moveset_tokens()
    frame_rows = load_frame_rows(frames_db)
    manual_entries = load_db_manual_entries()
    # The editable CSV is authoritative, including intentional blank cells.
    manual_entries.update(load_existing_manual_entries(OUT_CSV))
    tokens_norm: Dict[Tuple[str, str, str], List[str]] = {}
    for (slug, name_jp, mode), token_list in tokens.items():
        norm = normalize_name(name_jp)
        if not norm:
            continue
        key = (slug, norm, mode)
        bucket = tokens_norm.setdefault(key, [])
        for token in token_list:
            if token not in bucket:
                bucket.append(token)

    OUT_CSV.parent.mkdir(parents=True, exist_ok=True)
    with OUT_CSV.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(
            [
                "character_slug",
                "control_type",
                "move_name_jp",
                "tokens_classic",
                "tokens_modern",
                "tokens_for_mode",
                "tokens_norm_classic",
                "tokens_norm_modern",
                "tokens_norm_for_mode",
                "match_status",
                "manual_classic",
                "manual_modern_full",
                "manual_modern_short",
                "startup",
                "active",
                "recovery",
                "on_hit",
                "on_block",
                "cancel",
                "damage",
                "combo_scale",
                "drive_gain",
                "drive_loss_guard",
                "drive_loss_punish",
                "sa_gain",
                "attribute",
                "note",
            ]
        )

        dropped_no_data = 0
        fallback_rows = 0
        for record in frame_rows:
            name_jp = record.get("\u6280\u540d") or ""
            if not name_jp:
                dropped_no_data += 1
                continue
            # Skip header rows with no numeric data.
            has_data = any(record.get(col) for col in FRAME_COLUMNS[3:])
            if not has_data:
                dropped_no_data += 1
                continue

            slug = canonical_char_slug(record.get("character_slug") or "")
            control = record.get("control_type") or ""
            classic_tokens = tokens.get((slug, name_jp, "classic"), [])
            modern_tokens = tokens.get((slug, name_jp, "modern"), [])
            # Fall back to the icons parsed from this frame row itself
            # when the moveset DB has no tokens for the move.
            html_tokens = record.get("_command_tokens") or {}
            used_fallback = False
            if not classic_tokens and html_tokens.get("classic"):
                classic_tokens = [html_tokens["classic"]]
                used_fallback = True
            if not modern_tokens and (html_tokens.get("modern_full") or html_tokens.get("modern_short")):
                modern_tokens = [html_tokens.get("modern_full") or html_tokens["modern_short"]]
                used_fallback = True
            if used_fallback:
                fallback_rows += 1
            tokens_for_mode = classic_tokens if control == "classic" else modern_tokens

            norm_name = normalize_name(name_jp)
            norm_classic = tokens_norm.get((slug, norm_name, "classic"), [])
            norm_modern = tokens_norm.get((slug, norm_name, "modern"), [])
            norm_for_mode = norm_classic if control == "classic" else norm_modern

            if tokens_for_mode and used_fallback and not (
                tokens.get((slug, name_jp, "classic" if control == "classic" else "modern"))
            ):
                status = "html_fallback"
            elif tokens_for_mode:
                status = "match" if len(tokens_for_mode) == 1 else "ambiguous"
            elif norm_for_mode:
                status = "norm_match" if len(norm_for_mode) == 1 else "norm_ambiguous"
            else:
                status = "missing"
            manual_classic, manual_modern_full, manual_modern_short = manual_entries.get(
                (slug, control, name_jp),
                ("", "", ""),
            )
            writer.writerow(
                [
                    slug,
                    control,
                    name_jp,
                    "|".join(classic_tokens),
                    "|".join(modern_tokens),
                    "|".join(tokens_for_mode),
                    "|".join(norm_classic),
                    "|".join(norm_modern),
                    "|".join(norm_for_mode),
                    status,
                    manual_classic,
                    manual_modern_full,
                    manual_modern_short,
                    record.get("\u52d5\u4f5c\u30d5\u30ec\u30fc\u30e0_\u767a\u751f")
                    or "",
                    record.get("\u52d5\u4f5c\u30d5\u30ec\u30fc\u30e0_\u6301\u7d9a")
                    or "",
                    record.get("\u52d5\u4f5c\u30d5\u30ec\u30fc\u30e0_\u786c\u76f4")
                    or "",
                    record.get("\u786c\u76f4\u5dee_\u30d2\u30c3\u30c8") or "",
                    record.get("\u786c\u76f4\u5dee_\u30ac\u30fc\u30c9") or "",
                    record.get("\u30ad\u30e3\u30f3\u30bb\u30eb") or "",
                    record.get("\u30c0\u30e1\u30fc\u30b8") or "",
                    record.get("\u30b3\u30f3\u30dc\u88dc\u6b63\u5024") or "",
                    record.get("\u30b2\u30fc\u30b8\u5897\u52a0_\u30d2\u30c3\u30c8")
                    or "",
                    record.get("D\u30b2\u30fc\u30b8\u6e1b\u5c11_\u30ac\u30fc\u30c9")
                    or "",
                    record.get(
                        "D\u30b2\u30fc\u30b8\u6e1b\u5c11_\u30d1\u30cb\u30c3\u30b7\u30e5\u30ab\u30a6\u30f3\u30bf\u30fc"
                    )
                    or "",
                    record.get("SA\u30b2\u30fc\u30b8\u5897\u52a0") or "",
                    record.get("\u5c5e\u6027") or "",
                    record.get("\u5099\u8003") or "",
                ]
            )

    if dropped_no_data:
        print(f"warning: dropped {dropped_no_data} frame rows with no name/data")
    if fallback_rows:
        print(f"used _command_tokens HTML fallback for {fallback_rows} rows")
    print(f"Wrote {OUT_CSV}")


if __name__ == "__main__":
    main()
