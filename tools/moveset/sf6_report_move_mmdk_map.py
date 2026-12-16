# sf6_report_move_mmdk_map.py
# Report match coverage for move_mmdk_map with reasons for skips.

from __future__ import annotations

import csv
import json
import re
import sqlite3
from pathlib import Path


ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "sf6_moveset.db"
REPORT_ALL = ROOT / "Context" / "move_mmdk_match_report.csv"
REPORT_UNMAPPED = ROOT / "Context" / "move_mmdk_match_unmapped.csv"
REPORT_FRAME_BASE = ROOT / "Context" / "frame_to_mmdk_report.csv"
REPORT_FRAME_UNLINKED = ROOT / "Context" / "frame_to_mmdk_unlinked.csv"
REPORT_FRAME_UNLINKED_DEDUP = ROOT / "Context" / "frame_to_mmdk_unlinked_dedup.csv"
ALIASES_CSV = ROOT / "Context" / "move_name_aliases.csv"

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


def normalize_tokens(value: str) -> str:
    return re.sub(r"\s+", "", value or "")


def parse_alternatives(value: str) -> list[str]:
    if not value:
        return []
    cleaned = value.replace("\uFF0F", "/")
    parts = [normalize_tokens(part) for part in cleaned.split("/")]
    return [part for part in parts if part]


def parse_json_alts(value: str | None) -> list[str]:
    if not value:
        return []
    try:
        parsed = json.loads(value)
    except json.JSONDecodeError:
        return []
    if isinstance(parsed, list):
        return [normalize_tokens(str(item)) for item in parsed if str(item).strip()]
    return []


def normalize_name(value: str) -> str:
    value = value or ""
    value = re.sub(r"\s+", "", value)
    value = re.sub(r"[\uFF08\uFF09()]", "", value)
    return value


def load_action_index(cur: sqlite3.Cursor) -> dict[tuple[str, str], list[tuple[int, str]]]:
    cur.execute(
        """
        SELECT ai.character_slug, ai.tokens_text, ai.action_id, COALESCE(a.action_name, '')
        FROM mmdk_action_inputs ai
        LEFT JOIN mmdk_actions a
          ON a.character_slug = ai.character_slug
         AND a.action_id = ai.action_id
        WHERE ai.tokens_text IS NOT NULL AND ai.tokens_text != ''
        """
    )
    index: dict[tuple[str, str], list[tuple[int, str]]] = {}
    for slug, tokens_text, action_id, action_name in cur.fetchall():
        slug = canonical_character_slug(slug)
        if not slug:
            continue
        index.setdefault((slug, tokens_text), []).append((action_id, action_name or ""))
    return index


def load_action_fallback(cur: sqlite3.Cursor) -> dict[tuple[str, str], list[tuple[int, str]]]:
    cur.execute(
        """
        SELECT at.character_slug, at.tokens_text, at.action_id, COALESCE(a.action_name, '')
        FROM mmdk_action_tokens at
        LEFT JOIN mmdk_actions a
          ON a.character_slug = at.character_slug
         AND a.action_id = at.action_id
        WHERE at.tokens_text IS NOT NULL AND at.tokens_text != ''
        """
    )
    index: dict[tuple[str, str], list[tuple[int, str]]] = {}
    for slug, tokens_text, action_id, action_name in cur.fetchall():
        slug = canonical_character_slug(slug)
        if not slug:
            continue
        index.setdefault((slug, tokens_text), []).append((action_id, action_name or ""))
    return index


def choose_best_candidate(
    move_name: str,
    candidates: list[tuple[int, str]],
) -> tuple[int, str] | None:
    if not candidates:
        return None
    if len(candidates) == 1:
        return candidates[0]

    move_norm = normalize_name(move_name)
    scored: list[tuple[int, int, str]] = []
    for action_id, action_name in candidates:
        action_norm = normalize_name(action_name)
        score = 0
        if action_norm == move_norm and move_norm:
            score = 3
        elif move_norm and action_norm and (action_norm in move_norm or move_norm in action_norm):
            score = 2
        scored.append((score, action_id, action_name))

    scored.sort(key=lambda item: item[0], reverse=True)
    top_score = scored[0][0]
    if top_score == 0:
        return None
    top = [item for item in scored if item[0] == top_score]
    if len(top) != 1:
        return None
    _, action_id, action_name = top[0]
    return action_id, action_name


def pick_tokens_from_frame_row(row: sqlite3.Row) -> tuple[list[str], str]:
    classic_alts = parse_json_alts(row["manual_classic_json"]) or parse_alternatives(row["manual_classic"] or "")
    if classic_alts:
        return classic_alts, "manual_classic"

    modern_full_alts = parse_json_alts(row["manual_modern_full_json"]) or parse_alternatives(row["manual_modern_full"] or "")
    if modern_full_alts:
        return modern_full_alts, "manual_modern_full"

    modern_short_alts = parse_json_alts(row["manual_modern_short_json"]) or parse_alternatives(row["manual_modern_short"] or "")
    if modern_short_alts:
        return modern_short_alts, "manual_modern_short"

    return [], ""


def build_dedup_unlinked_rows(rows: list[dict[str, str]]) -> list[dict[str, str]]:
    grouped: dict[tuple[str, str], dict[str, set[str]]] = {}
    for row in rows:
        key = (canonical_character_slug(row["character_slug"]), row["move_name_jp"])
        bag = grouped.setdefault(
            key,
            {
                "control_types": set(),
                "move_ids": set(),
                "tokens_sources": set(),
                "tokens_alts": set(),
                "candidate_ids": set(),
                "candidate_names": set(),
                "statuses": set(),
                "reasons": set(),
            },
        )
        if row.get("control_type"):
            bag["control_types"].add(row["control_type"])
        if row.get("move_id"):
            bag["move_ids"].add(row["move_id"])
        if row.get("tokens_source"):
            bag["tokens_sources"].add(row["tokens_source"])
        if row.get("tokens_alternatives"):
            bag["tokens_alts"].add(row["tokens_alternatives"])
        if row.get("candidate_action_ids"):
            for action_id in row["candidate_action_ids"].split(","):
                action_id = action_id.strip()
                if action_id:
                    bag["candidate_ids"].add(action_id)
        if row.get("candidate_action_names"):
            for action_name in row["candidate_action_names"].split("|"):
                action_name = action_name.strip()
                if action_name:
                    bag["candidate_names"].add(action_name)
        if row.get("status"):
            bag["statuses"].add(row["status"])
        if row.get("reason"):
            bag["reasons"].add(row["reason"])

    dedup_rows: list[dict[str, str]] = []
    for (character_slug, move_name_jp), bag in sorted(grouped.items()):
        candidate_ids = sorted(bag["candidate_ids"], key=lambda x: (len(x), x))
        candidate_names = sorted(bag["candidate_names"])
        dedup_rows.append(
            {
                "character_slug": character_slug,
                "move_name_jp": move_name_jp,
                "control_types": " | ".join(sorted(bag["control_types"])),
                "move_ids": " | ".join(sorted(bag["move_ids"])),
                "tokens_sources": " | ".join(sorted(bag["tokens_sources"])),
                "tokens_alternatives": " | ".join(sorted(bag["tokens_alts"])),
                "candidate_count": str(len(candidate_ids)),
                "candidate_action_ids": ",".join(candidate_ids),
                "candidate_action_names": " | ".join(candidate_names),
                "statuses": " | ".join(sorted(bag["statuses"])),
                "reasons": " | ".join(sorted(bag["reasons"])),
            }
        )
    return dedup_rows


def load_aliases() -> dict[tuple[str, str], str]:
    if not ALIASES_CSV.exists():
        return {}
    with ALIASES_CSV.open("r", encoding="utf-8", newline="") as f:
        table = list(csv.reader(f))
    if not table:
        return {}

    header_idx = 0
    for index, row in enumerate(table):
        names = set(cell.strip().lstrip("\ufeff") for cell in row)
        if "character_slug" in names and "frame_move_name_jp" in names and "canonical_move_name_jp" in names:
            header_idx = index
            break
    header = [cell.strip().lstrip("\ufeff") for cell in table[header_idx]]

    aliases: dict[tuple[str, str], str] = {}
    for raw in table[header_idx + 1 :]:
        if not any(cell.strip() for cell in raw):
            continue
        row: dict[str, str] = {}
        for i, key in enumerate(header):
            row[key] = raw[i] if i < len(raw) else ""
        character_slug = canonical_character_slug((row.get("character_slug") or "").strip())
        frame_move_name = (row.get("frame_move_name_jp") or "").strip()
        canonical_move_name = (row.get("canonical_move_name_jp") or "").strip()
        if not character_slug or not frame_move_name or not canonical_move_name:
            continue
        aliases[(character_slug, frame_move_name)] = canonical_move_name
    return aliases


def main() -> None:
    if not DB_PATH.exists():
        raise SystemExit(f"Missing DB: {DB_PATH}")

    con = sqlite3.connect(str(DB_PATH))
    con.row_factory = sqlite3.Row
    cur = con.cursor()

    action_index = load_action_index(cur)
    aliases = load_aliases()

    cur.execute(
        """
        SELECT m.id AS move_id, c.slug AS character_slug, m.name_jp, m.category
        FROM moves m
        JOIN characters c ON c.id = m.character_id
        ORDER BY c.slug, m.name_jp
        """
    )
    moves = cur.fetchall()
    move_id_by_key: dict[tuple[str, str], int] = {}
    for move in moves:
        move_id_by_key[(canonical_character_slug(move["character_slug"]), move["name_jp"] or "")] = int(move["move_id"])

    cur.execute(
        "SELECT move_id, action_id, action_name, match_method FROM move_mmdk_map"
    )
    mapped_rows = {
        (row[0], row[1]): (row[2], row[3]) for row in cur.fetchall()
    }
    mapped_by_move: dict[int, tuple[int, str, str]] = {}
    for (move_id, action_id), (action_name, match_method) in mapped_rows.items():
        mapped_by_move[move_id] = (action_id, action_name or "", match_method or "")

    report_rows: list[dict[str, str]] = []
    unmapped_rows: list[dict[str, str]] = []

    for move in moves:
        move_id = move["move_id"]
        character_slug = canonical_character_slug(move["character_slug"])
        move_name = move["name_jp"] or ""
        category = move["category"] or ""

        cur.execute(
            """
            SELECT * FROM frame_command_inputs
            WHERE character_slug = ? AND move_name_jp = ?
            ORDER BY CASE WHEN control_type = 'classic' THEN 0 ELSE 1 END, control_type
            """,
            (character_slug, move_name),
        )
        frame_row = cur.fetchone()

        status = "unmapped"
        reason = ""
        control_type = ""
        tokens_source = ""
        tokens_alts: list[str] = []
        candidate_ids: list[int] = []
        candidate_names: list[str] = []
        mapped_action_id = ""
        mapped_action_name = ""
        match_method = ""

        if not frame_row:
            status = "no_frame_row"
            reason = "no frame_command_inputs row"
        else:
            control_type = frame_row["control_type"] or ""
            tokens_alts, tokens_source = pick_tokens_from_frame_row(frame_row)
            if not tokens_alts:
                status = "no_tokens"
                reason = "no manual tokens"
            else:
                # aggregate candidates across alts
                candidates_map: dict[int, str] = {}
                for tokens in tokens_alts:
                    candidates = action_index.get((character_slug, tokens), [])
                    for action_id, action_name in candidates:
                        candidates_map[action_id] = action_name or ""
                candidate_ids = sorted(candidates_map.keys())
                candidate_names = [candidates_map[aid] for aid in candidate_ids]

                if not candidate_ids:
                    status = "no_candidates"
                    reason = "no mmdk action tokens match"
                else:
                    chosen = choose_best_candidate(move_name, [(aid, candidates_map[aid]) for aid in candidate_ids])
                    if chosen is None and len(candidate_ids) > 1:
                        status = "ambiguous"
                        reason = "multiple candidates"

        if move_id in mapped_by_move:
            action_id, action_name, match_method = mapped_by_move[move_id]
            mapped_action_id = str(action_id)
            mapped_action_name = action_name
            status = "mapped"

        row = {
            "character_slug": character_slug,
            "move_name_jp": move_name,
            "category": category,
            "control_type": control_type,
            "tokens_source": tokens_source,
            "tokens_alternatives": " / ".join(tokens_alts),
            "candidate_count": str(len(candidate_ids)) if candidate_ids else "0",
            "candidate_action_ids": ",".join(str(aid) for aid in candidate_ids),
            "candidate_action_names": " | ".join(candidate_names),
            "mapped_action_id": mapped_action_id,
            "mapped_action_name": mapped_action_name,
            "match_method": match_method,
            "status": status,
            "reason": reason,
        }
        report_rows.append(row)
        if status != "mapped":
            unmapped_rows.append(row)

    fieldnames = [
        "character_slug",
        "move_name_jp",
        "category",
        "control_type",
        "tokens_source",
        "tokens_alternatives",
        "candidate_count",
        "candidate_action_ids",
        "candidate_action_names",
        "mapped_action_id",
        "mapped_action_name",
        "match_method",
        "status",
        "reason",
    ]
    REPORT_ALL.parent.mkdir(parents=True, exist_ok=True)
    with REPORT_ALL.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(report_rows)

    with REPORT_UNMAPPED.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(unmapped_rows)

    # Frame-data base report (one row per frame_command_inputs)
    cur.execute(
        """
        SELECT f.id AS frame_id, f.character_slug, f.control_type, f.move_name_jp,
               f.manual_classic, f.manual_modern_full, f.manual_modern_short,
               f.manual_classic_json, f.manual_modern_full_json, f.manual_modern_short_json,
               m.id AS move_id
        FROM frame_command_inputs f
        LEFT JOIN characters c ON c.slug = f.character_slug
        LEFT JOIN moves m ON m.character_id = c.id AND m.name_jp = f.move_name_jp
        ORDER BY f.character_slug, f.move_name_jp, f.control_type
        """
    )
    frame_rows = cur.fetchall()
    frame_report: list[dict[str, str]] = []
    frame_unlinked: list[dict[str, str]] = []

    for row in frame_rows:
        move_id = row["move_id"]
        resolved_by_alias = ""
        if move_id is None:
            canonical_name = aliases.get((canonical_character_slug(row["character_slug"]), row["move_name_jp"] or ""))
            if canonical_name:
                move_id = move_id_by_key.get((canonical_character_slug(row["character_slug"]), canonical_name))
                if move_id is not None:
                    resolved_by_alias = canonical_name
        tokens_alts, tokens_source = pick_tokens_from_frame_row(row)
        candidates_map: dict[int, str] = {}
        for tokens in tokens_alts:
            candidates = action_index.get((canonical_character_slug(row["character_slug"]), tokens), [])
            for action_id, action_name in candidates:
                candidates_map[action_id] = action_name or ""
        candidate_ids = sorted(candidates_map.keys())
        candidate_names = [candidates_map[aid] for aid in candidate_ids]

        if move_id is None:
            status = "no_move"
            reason = "frame row has no matching move"
            mapped_action_id = ""
            mapped_action_name = ""
            match_method = ""
        else:
            mapped = cur.execute(
                "SELECT action_id, action_name, match_method FROM move_mmdk_map WHERE move_id = ?",
                (move_id,),
            ).fetchone()
            if mapped:
                mapped_action_id = str(mapped[0])
                mapped_action_name = mapped[1] or ""
                match_method = mapped[2] or ""
                status = "linked"
                reason = ""
            else:
                mapped_action_id = ""
                mapped_action_name = ""
                match_method = ""
                if not tokens_alts:
                    status = "no_tokens"
                    reason = "no manual tokens"
                elif not candidate_ids:
                    status = "no_candidates"
                    reason = "no mmdk action tokens match"
                else:
                    status = "unlinked"
                    reason = "candidates exist but not linked"
                if resolved_by_alias:
                    reason = f"{reason}; alias:{resolved_by_alias}"

        record = {
            "character_slug": canonical_character_slug(row["character_slug"]),
            "control_type": row["control_type"],
            "move_name_jp": row["move_name_jp"],
            "move_id": str(move_id or ""),
            "tokens_source": tokens_source,
            "tokens_alternatives": " / ".join(tokens_alts),
            "candidate_count": str(len(candidate_ids)) if candidate_ids else "0",
            "candidate_action_ids": ",".join(str(aid) for aid in candidate_ids),
            "candidate_action_names": " | ".join(candidate_names),
            "mapped_action_id": mapped_action_id,
            "mapped_action_name": mapped_action_name,
            "match_method": match_method,
            "status": status,
            "reason": reason,
        }
        frame_report.append(record)
        if status != "linked":
            frame_unlinked.append(record)

    frame_fields = [
        "character_slug",
        "control_type",
        "move_name_jp",
        "move_id",
        "tokens_source",
        "tokens_alternatives",
        "candidate_count",
        "candidate_action_ids",
        "candidate_action_names",
        "mapped_action_id",
        "mapped_action_name",
        "match_method",
        "status",
        "reason",
    ]
    with REPORT_FRAME_BASE.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=frame_fields)
        writer.writeheader()
        writer.writerows(frame_report)

    with REPORT_FRAME_UNLINKED.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=frame_fields)
        writer.writeheader()
        writer.writerows(frame_unlinked)

    frame_dedup_rows = build_dedup_unlinked_rows(frame_unlinked)
    frame_dedup_fields = [
        "character_slug",
        "move_name_jp",
        "control_types",
        "move_ids",
        "tokens_sources",
        "tokens_alternatives",
        "candidate_count",
        "candidate_action_ids",
        "candidate_action_names",
        "statuses",
        "reasons",
    ]
    with REPORT_FRAME_UNLINKED_DEDUP.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=frame_dedup_fields)
        writer.writeheader()
        writer.writerows(frame_dedup_rows)

    con.close()
    print(f"Wrote {REPORT_ALL}")
    print(f"Wrote {REPORT_UNMAPPED}")
    print(f"Wrote {REPORT_FRAME_BASE}")
    print(f"Wrote {REPORT_FRAME_UNLINKED}")
    print(f"Wrote {REPORT_FRAME_UNLINKED_DEDUP}")


if __name__ == "__main__":
    main()

