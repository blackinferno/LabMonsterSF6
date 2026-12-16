from __future__ import annotations

import csv
import re
import sqlite3
import shutil
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Iterable, List, Tuple


ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "sf6_moveset.db"
OVERRIDES_CSV = ROOT / "Context" / "move_action_overrides.csv"
REPORT_CSV = ROOT / "Context" / "move_mmdk_match_report.csv"
BACKUP_CSV = ROOT / "Context" / "move_action_overrides.backup.csv"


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
    compact = re.sub(r"[^a-z0-9]", "", lowered)
    if compact in SLUG_ALIASES:
        return SLUG_ALIASES[compact]
    return lowered


def first_int(value: str) -> int | None:
    match = re.search(r"\d+", value or "")
    if not match:
        return None
    return int(match.group(0))


def normalize_name(value: str) -> str:
    text = value or ""
    text = re.sub(r"\s+", "", text)
    text = text.replace("（", "(").replace("）", ")")
    text = re.sub(r"[()]", "", text)
    return text


def candidate_score(move_name_jp: str, action_name: str, action_id: int) -> int:
    move = move_name_jp or ""
    action = (action_name or "").upper()
    score = 0

    if "前方ステップ" in move:
        score += 6 if "DASH_F" in action else -1
    if "後方ステップ" in move:
        score += 6 if "DASH_B" in action else -1
    if "ドライブインパクト" in move:
        score += 6 if ("CTA" in action or "DRIVE_IMPACT" in action) else -1

    if "OD " in move or move.startswith("OD"):
        score += 4 if ("EX" in action or "_OD" in action or "OD_" in action) else 0
    if "SA1" in move:
        score += 5 if ("SA1" in action or "SAA_" in action) else 0
    if "SA2" in move:
        score += 5 if "SA2" in action else 0
    if "SA3" in move or "CA" in move:
        score += 5 if ("SA3" in action or "CAA" in action) else 0
    if "空中" in move or "ジャンプ" in move:
        score += 2 if ("AIR" in action or "JUMP" in action or "ZANKU" in action) else 0

    if "弱" in move:
        score += 2 if re.search(r"(_L\b|LP\b|LK\b)", action) else 0
        score -= 1 if re.search(r"(_M\b|_H\b|MP\b|MK\b|HP\b|HK\b)", action) else 0
    if "中" in move:
        score += 2 if re.search(r"(_M\b|MP\b|MK\b)", action) else 0
        score -= 1 if re.search(r"(_L\b|_H\b|LP\b|LK\b|HP\b|HK\b)", action) else 0
    if "強" in move:
        score += 2 if re.search(r"(_H\b|HP\b|HK\b)", action) else 0
        score -= 1 if re.search(r"(_L\b|_M\b|LP\b|LK\b|MP\b|MK\b)", action) else 0

    # Stable tie-break hint.
    score -= action_id // 10000
    return score


def choose_ambiguous_action(
    move_name_jp: str,
    slug: str,
    candidate_ids: List[int],
    actions: Dict[Tuple[str, int], str],
) -> int | None:
    if not candidate_ids:
        return None
    scored = []
    for action_id in candidate_ids:
        action_name = actions.get((slug, action_id), "")
        scored.append((candidate_score(move_name_jp, action_name, action_id), action_id))
    scored.sort(key=lambda item: (-item[0], item[1]))
    return scored[0][1]


def read_table_rows(path: Path, required_headers: Iterable[str]) -> List[Dict[str, str]]:
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8", newline="") as f:
        table = list(csv.reader(f))
    if not table:
        return []

    header_idx = 0
    required = set(required_headers)
    for index, row in enumerate(table):
        names = set(cell.strip().lstrip("\ufeff") for cell in row)
        if required.issubset(names):
            header_idx = index
            break
    header = [cell.strip().lstrip("\ufeff") for cell in table[header_idx]]

    rows: List[Dict[str, str]] = []
    for raw in table[header_idx + 1 :]:
        if not any(cell.strip() for cell in raw):
            continue
        row: Dict[str, str] = {}
        for i, key in enumerate(header):
            row[key] = raw[i] if i < len(raw) else ""
        rows.append(row)
    return rows


@dataclass
class OverrideSeed:
    action_id: int | None
    candidate_ids: str
    candidate_names: str
    note: str
    source_status: str


def load_existing_overrides(path: Path) -> Dict[Tuple[str, str], OverrideSeed]:
    rows = read_table_rows(path, ("character_slug", "move_name_jp"))
    out: Dict[Tuple[str, str], OverrideSeed] = {}
    for row in rows:
        slug = canonical_character_slug((row.get("character_slug") or row.get("Column1") or "").strip())
        move_name = (row.get("move_name_jp") or row.get("Column2") or "").strip()
        action_raw = (row.get("action_id") or row.get("Column3") or "").strip()
        candidate_ids = (row.get("candidate_action_ids") or row.get("Column4") or "").strip()
        candidate_names = (row.get("candidate_action_names") or row.get("Column5") or "").strip()
        note = (row.get("note") or row.get("Column6") or "").strip()
        if not slug or not move_name:
            continue
        action_id = int(action_raw) if action_raw.isdigit() else first_int(note)
        key = (slug, move_name)
        prev = out.get(key)
        # Prefer rows that already have a concrete action_id.
        if prev and prev.action_id is not None and action_id is None:
            continue
        source_status = (row.get("source_status") or "").strip()
        out[key] = OverrideSeed(action_id, candidate_ids, candidate_names, note, source_status)
    return out


def merge_override_seeds(
    primary: Dict[Tuple[str, str], OverrideSeed],
    secondary: Dict[Tuple[str, str], OverrideSeed],
) -> Dict[Tuple[str, str], OverrideSeed]:
    out = dict(secondary)
    out.update(primary)
    return out


def load_report() -> Dict[Tuple[str, str], Dict[str, str]]:
    if not REPORT_CSV.exists():
        return {}
    with REPORT_CSV.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        rows = list(reader)
    out: Dict[Tuple[str, str], Dict[str, str]] = {}
    for row in rows:
        slug = canonical_character_slug((row.get("character_slug") or "").strip())
        move = (row.get("move_name_jp") or "").strip()
        if not slug or not move:
            continue
        out[(slug, move)] = row
    return out


def map_method_rank(method: str) -> int:
    value = (method or "").strip()
    if value == "override_csv":
        return 0
    if value.startswith("manual_tokens"):
        return 1
    if value.startswith("name_pattern"):
        return 2
    if value.startswith("tokens"):
        return 3
    return 9


@dataclass
class MoveMapRow:
    action_id: int
    action_name: str
    match_method: str


def load_db_state(conn: sqlite3.Connection) -> tuple[
    List[Tuple[str, str]],
    Dict[Tuple[str, int], str],
    set[Tuple[str, int]],
    Dict[Tuple[str, str], MoveMapRow],
    Dict[Tuple[str, str], List[int]],
]:
    cur = conn.cursor()
    moves = [
        (canonical_character_slug(row[0]), row[1] or "")
        for row in cur.execute(
            """
            SELECT c.slug, m.name_jp
            FROM moves m
            JOIN characters c ON c.id = m.character_id
            ORDER BY c.slug, m.name_jp
            """
        ).fetchall()
    ]

    actions = {
        (canonical_character_slug(row[0]), int(row[1])): (row[2] or "")
        for row in cur.execute(
            "SELECT character_slug, action_id, COALESCE(action_name, '') FROM mmdk_actions"
        ).fetchall()
    }
    valid_action_ids = set(actions.keys())
    for slug_raw, action_id in cur.execute(
        "SELECT character_slug, action_id FROM mmdk_action_inputs"
    ).fetchall():
        valid_action_ids.add((canonical_character_slug(slug_raw), int(action_id)))
    for slug_raw, action_id in cur.execute(
        "SELECT character_slug, action_id FROM mmdk_action_tokens"
    ).fetchall():
        valid_action_ids.add((canonical_character_slug(slug_raw), int(action_id)))

    token_index: Dict[Tuple[str, str], set[int]] = {}
    for slug_raw, tokens_text, action_id in cur.execute(
        "SELECT character_slug, tokens_text, action_id FROM mmdk_action_inputs WHERE tokens_text IS NOT NULL AND tokens_text != ''"
    ).fetchall():
        slug = canonical_character_slug(slug_raw)
        token_index.setdefault((slug, tokens_text), set()).add(int(action_id))
    for slug_raw, tokens_text, action_id in cur.execute(
        "SELECT character_slug, tokens_text, action_id FROM mmdk_action_tokens WHERE tokens_text IS NOT NULL AND tokens_text != ''"
    ).fetchall():
        slug = canonical_character_slug(slug_raw)
        token_index.setdefault((slug, tokens_text), set()).add(int(action_id))

    move_token_candidates: Dict[Tuple[str, str], List[int]] = {}
    for slug_raw, move_name, tokens_text in cur.execute(
        """
        SELECT c.slug, m.name_jp, mi.tokens_text
        FROM move_inputs mi
        JOIN moves m ON m.id = mi.move_id
        JOIN characters c ON c.id = m.character_id
        WHERE mi.mode='classic' AND mi.tokens_text IS NOT NULL AND mi.tokens_text != ''
        """
    ).fetchall():
        slug = canonical_character_slug(slug_raw)
        key = (slug, move_name or "")
        candidates = token_index.get((slug, tokens_text), set())
        if not candidates:
            continue
        bag = set(move_token_candidates.get(key, []))
        bag.update(candidates)
        move_token_candidates[key] = sorted(bag)

    move_map_raw = cur.execute(
        """
        SELECT c.slug, m.name_jp, map.action_id, COALESCE(map.action_name, ''), COALESCE(map.match_method, '')
        FROM move_mmdk_map map
        JOIN moves m ON m.id = map.move_id
        JOIN characters c ON c.id = m.character_id
        """
    ).fetchall()
    move_map: Dict[Tuple[str, str], MoveMapRow] = {}
    for slug_raw, move_name, action_id, action_name, match_method in move_map_raw:
        slug = canonical_character_slug(slug_raw)
        key = (slug, move_name or "")
        row = MoveMapRow(int(action_id), action_name or "", match_method or "")
        prev = move_map.get(key)
        if prev is None:
            move_map[key] = row
            continue
        if (map_method_rank(row.match_method), row.action_id) < (
            map_method_rank(prev.match_method),
            prev.action_id,
        ):
            move_map[key] = row

    return moves, actions, valid_action_ids, move_map, move_token_candidates


def build_working_overrides() -> None:
    if not DB_PATH.exists():
        raise SystemExit(f"Missing DB: {DB_PATH}")

    existing_current = load_existing_overrides(OVERRIDES_CSV)
    existing_backup = load_existing_overrides(BACKUP_CSV)
    existing = merge_override_seeds(existing_current, existing_backup)
    report = load_report()

    conn = sqlite3.connect(str(DB_PATH))
    moves, actions, valid_action_ids, move_map, move_token_candidates = load_db_state(conn)
    conn.close()

    did_backup = False
    if OVERRIDES_CSV.exists() and not BACKUP_CSV.exists():
        shutil.copyfile(OVERRIDES_CSV, BACKUP_CSV)
        did_backup = True

    out_rows: List[Dict[str, str]] = []
    for slug, move_name in moves:
        key = (slug, move_name)
        seed = existing.get(key)
        rep = report.get(key, {})
        candidate_ids = (rep.get("candidate_action_ids") or "").strip() or (seed.candidate_ids if seed else "")
        candidate_names = (rep.get("candidate_action_names") or "").strip() or (seed.candidate_names if seed else "")

        chosen_action: int | None = None
        source_status = ""
        if seed and seed.action_id is not None and (slug, int(seed.action_id)) in valid_action_ids:
            chosen_action = int(seed.action_id)
            source_status = "kept_existing_override"
        elif key in move_map and (slug, move_map[key].action_id) in valid_action_ids:
            chosen_action = move_map[key].action_id
            source_status = f"from_current_map:{move_map[key].match_method}"
        else:
            token_candidates = move_token_candidates.get(key, [])
            if token_candidates and not candidate_ids:
                candidate_ids = ",".join(str(aid) for aid in token_candidates)
                candidate_names = " | ".join(actions.get((slug, aid), "") for aid in token_candidates if actions.get((slug, aid), ""))
            if len(token_candidates) == 1 and (slug, token_candidates[0]) in valid_action_ids:
                chosen_action = token_candidates[0]
                source_status = "auto_move_inputs_single"
            else:
                ids = [int(part) for part in candidate_ids.split(",") if part.strip().isdigit()]
                ids = [aid for aid in ids if (slug, aid) in valid_action_ids]
                if len(ids) == 1:
                    chosen_action = ids[0]
                    source_status = "auto_single_candidate"
                elif len(ids) > 1:
                    picked = choose_ambiguous_action(move_name, slug, ids, actions)
                    if picked is not None:
                        chosen_action = picked
                        source_status = "auto_ambiguous_heuristic"
                    else:
                        source_status = "needs_review"
                else:
                    source_status = "needs_review"

        status = (rep.get("status") or "").strip()
        reason = (rep.get("reason") or "").strip()
        note = (seed.note if seed else "").strip()

        out_rows.append(
            {
                "character_slug": slug,
                "move_name_jp": move_name,
                "action_id": str(chosen_action) if chosen_action is not None else "",
                "candidate_action_ids": candidate_ids,
                "candidate_action_names": candidate_names,
                "note": note,
                "source_status": source_status,
                "report_status": status,
                "report_reason": reason,
            }
        )

    fieldnames = [
        "character_slug",
        "move_name_jp",
        "action_id",
        "candidate_action_ids",
        "candidate_action_names",
        "note",
        "source_status",
        "report_status",
        "report_reason",
    ]
    OVERRIDES_CSV.parent.mkdir(parents=True, exist_ok=True)
    with OVERRIDES_CSV.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(out_rows)

    actionable = sum(1 for row in out_rows if row["action_id"])
    print(f"Wrote {OVERRIDES_CSV} ({len(out_rows)} rows, {actionable} with action_id)")
    if did_backup:
        print(f"Backed up previous file to {BACKUP_CSV}")


if __name__ == "__main__":
    build_working_overrides()
