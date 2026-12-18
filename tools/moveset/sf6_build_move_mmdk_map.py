# sf6_build_move_mmdk_map.py
# Build move_mmdk_map using manual frame-command mappings and MMDK action inputs.

from __future__ import annotations

import json
import re
import sqlite3
import csv
from pathlib import Path


ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "sf6_moveset.db"
OVERRIDES_CSV = ROOT / "Context" / "move_action_overrides.csv"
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


def normalize_frame_move_name(value: str) -> str:
    name = (value or "").strip()
    if not name:
        return ""
    # Remove leading context tags like [ガード時]
    name = re.sub(r"^\[[^\]]+\]", "", name)
    # Remove conditional parentheses, keep core move-name parentheses.
    name = re.sub(
        r"\uFF08[^\uFF09]*(?:\u4E2D\u306B|\u6642|or|\u53EF\u80FD|\u6210\u7ACB|\u4EE5\u4E0B)[^\uFF09]*\uFF09",
        "",
        name,
    )
    name = name.replace("()", "")
    # Remove trailing strength suffix when present in frame rows.
    name = re.sub(r"[\u5F31\u4E2D\u5F37]+$", "", name)
    name = re.sub(r"\s+", " ", name).strip()
    return name


def _action_names(cur: sqlite3.Cursor) -> dict[tuple[str, int], str]:
    # Resolve names from mmdk_actions keyed by canonical slug, so slug
    # variants (akuma/gouki_akuma) do not break a SQL equality join.
    names: dict[tuple[str, int], str] = {}
    for slug, action_id, action_name in cur.execute(
        "SELECT character_slug, action_id, action_name FROM mmdk_actions"
    ):
        slug = canonical_character_slug(slug or "")
        if slug and action_name:
            names.setdefault((slug, int(action_id)), action_name)
    return names


def _build_token_index(rows, names) -> dict[tuple[str, str], list[tuple[int, str]]]:
    index: dict[tuple[str, str], list[tuple[int, str]]] = {}
    for slug, tokens_text, action_id in rows:
        slug = canonical_character_slug(slug or "")
        if not slug:
            continue
        candidate = (int(action_id), names.get((slug, int(action_id)), ""))
        bucket = index.setdefault((slug, tokens_text), [])
        if candidate not in bucket:  # same action via several modes
            bucket.append(candidate)
    return index


def load_action_index(cur: sqlite3.Cursor) -> dict[tuple[str, str], list[tuple[int, str]]]:
    rows = cur.execute(
        """
        SELECT character_slug, tokens_text, action_id
        FROM mmdk_action_inputs
        WHERE tokens_text IS NOT NULL AND tokens_text != ''
        """
    ).fetchall()
    return _build_token_index(rows, _action_names(cur))


def load_action_fallback(cur: sqlite3.Cursor) -> dict[tuple[str, str], list[tuple[int, str]]]:
    rows = cur.execute(
        """
        SELECT character_slug, tokens_text, action_id
        FROM mmdk_action_tokens
        WHERE tokens_text IS NOT NULL AND tokens_text != ''
        """
    ).fetchall()
    return _build_token_index(rows, _action_names(cur))


def choose_best_candidate(
    move_name: str,
    candidates: list[tuple[int, str]],
) -> tuple[int, str] | None:
    if not candidates:
        return None
    if len(candidates) == 1:
        action_id, action_name = candidates[0]
        if can_use_tokens_only_candidate(move_name, action_name):
            return candidates[0]
        return None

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


def can_use_tokens_only_candidate(move_name: str, action_name: str) -> bool:
    # Jump normals share bare button tokens with standing normals in frame data.
    # Do not silently map "ジャンプ中P" + "MP" to ATK_5MP; require manual override.
    if "ジャンプ" in (move_name or ""):
        return (action_name or "").startswith("ATK_8")
    return True


def pick_tokens_from_frame_row(row: sqlite3.Row) -> list[tuple[list[str], str]]:
    # Classic first, then modern: a classic miss must not hide a modern hit.
    groups: list[tuple[list[str], str]] = []
    classic_alts = parse_json_alts(row["manual_classic_json"]) or parse_alternatives(row["manual_classic"] or "")
    if classic_alts:
        groups.append((classic_alts, "manual_classic"))
    modern_full_alts = parse_json_alts(row["manual_modern_full_json"]) or parse_alternatives(row["manual_modern_full"] or "")
    if modern_full_alts:
        groups.append((modern_full_alts, "manual_modern_full"))
    modern_short_alts = parse_json_alts(row["manual_modern_short_json"]) or parse_alternatives(row["manual_modern_short"] or "")
    if modern_short_alts:
        groups.append((modern_short_alts, "manual_modern_short"))
    return groups


def load_frame_rows(cur: sqlite3.Cursor) -> tuple[
    dict[tuple[str, str], sqlite3.Row],
    dict[tuple[str, str], list[sqlite3.Row]],
]:
    cur.execute(
        """
        SELECT *
        FROM frame_command_inputs
        ORDER BY CASE WHEN control_type = 'classic' THEN 0 ELSE 1 END, control_type
        """
    )
    exact_index: dict[tuple[str, str], sqlite3.Row] = {}
    norm_index: dict[tuple[str, str], list[sqlite3.Row]] = {}
    for row in cur.fetchall():
        char_slug = canonical_character_slug(row["character_slug"] or "")
        if not char_slug:
            continue
        move_name = row["move_name_jp"] or ""
        exact_index.setdefault((char_slug, move_name), row)

        normalized = normalize_frame_move_name(move_name)
        if normalized:
            norm_index.setdefault((char_slug, normalized), []).append(row)
    return exact_index, norm_index


def choose_frame_row(
    move: sqlite3.Row,
    exact_index: dict[tuple[str, str], sqlite3.Row],
    norm_index: dict[tuple[str, str], list[sqlite3.Row]],
    alias_to_frame_names: dict[tuple[str, str], list[str]],
) -> sqlite3.Row | None:
    character_slug = canonical_character_slug(move["character_slug"] or "")
    if not character_slug:
        return None
    move_name = move["name_jp"] or ""

    exact = exact_index.get((character_slug, move_name))
    if exact:
        return exact

    candidates = norm_index.get((character_slug, move_name), [])
    if not candidates:
        alias_names = alias_to_frame_names.get((character_slug, move_name), [])
        for frame_name in alias_names:
            alias_row = exact_index.get((character_slug, frame_name))
            if alias_row:
                return alias_row
        return None
    return candidates[0]


def load_aliases() -> dict[tuple[str, str], str]:
    if not ALIASES_CSV.exists():
        print(f"warning: aliases CSV not found, continuing without it: {ALIASES_CSV}")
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
        key = (character_slug, frame_move_name)
        if key in aliases and aliases[key] != canonical_move_name:
            print(f"warning: duplicate alias {key}: {aliases[key]!r} -> {canonical_move_name!r} (last wins)")
        aliases[key] = canonical_move_name
    return aliases


def invert_aliases(aliases: dict[tuple[str, str], str]) -> dict[tuple[str, str], list[str]]:
    reversed_aliases: dict[tuple[str, str], list[str]] = {}
    for (character_slug, frame_move_name), canonical_move_name in aliases.items():
        reversed_aliases.setdefault((character_slug, canonical_move_name), []).append(frame_move_name)
    return reversed_aliases


def resolve_action_id_from_name(cur: sqlite3.Cursor, character_slug: str, action_name: str) -> int | None:
    action_name = (action_name or "").strip()
    if not character_slug or not action_name:
        return None

    slug = canonical_character_slug(character_slug)
    rows = [
        action_id
        for (name_slug, action_id), name in _action_names(cur).items()
        if name_slug == slug and name == action_name
    ]
    if len(rows) == 1:
        return int(rows[0])
    return None


def load_overrides(cur: sqlite3.Cursor) -> dict[tuple[str, str], int]:
    if not OVERRIDES_CSV.exists():
        print(f"warning: overrides CSV not found, continuing without it: {OVERRIDES_CSV}")
        return {}

    def read_rows() -> list[dict[str, str]]:
        with OVERRIDES_CSV.open("r", encoding="utf-8", newline="") as f:
            table = list(csv.reader(f))
        if not table:
            return []
        header_idx = None
        for index, row in enumerate(table):
            names = set(cell.strip().lstrip("\ufeff") for cell in row)
            if "character_slug" in names and "move_name_jp" in names:
                header_idx = index
                break
        if header_idx is None:
            header_idx = 0
        header = [cell.strip().lstrip("\ufeff") for cell in table[header_idx]]
        rows: list[dict[str, str]] = []
        for raw in table[header_idx + 1 :]:
            if not any(cell.strip() for cell in raw):
                continue
            row: dict[str, str] = {}
            for i, key in enumerate(header):
                row[key] = raw[i] if i < len(raw) else ""
            rows.append(row)
        return rows

    overrides: dict[tuple[str, str], int] = {}
    for row in read_rows():
        character_slug = canonical_character_slug((row.get("character_slug") or row.get("Column1") or "").strip())
        move_name_jp = (row.get("move_name_jp") or row.get("Column2") or "").strip()
        action_id_raw = (row.get("action_id") or row.get("Column3") or "").strip()
        action_name_raw = (row.get("action_name") or "").strip()
        note = (row.get("note") or "").strip()
        if not character_slug or not move_name_jp:
            continue

        action_id: int | None = None
        if action_id_raw.isdigit():
            action_id = int(action_id_raw)
        elif action_id_raw:
            action_id = resolve_action_id_from_name(cur, character_slug, action_id_raw)
        if action_id is None and action_name_raw:
            action_id = resolve_action_id_from_name(cur, character_slug, action_name_raw)
        if action_id is None and note:
            # Only an exact action-name match in the note counts; never
            # invent an action_id from the first number in free text.
            action_id = resolve_action_id_from_name(cur, character_slug, note)
        if action_id is None:
            print(f"warning: unresolved override skipped: {character_slug} {move_name_jp!r}")
            continue
        key = (character_slug, move_name_jp)
        if key in overrides and overrides[key] != action_id:
            print(f"warning: duplicate override {key}: {overrides[key]} -> {action_id} (last wins)")
        overrides[key] = action_id
    return overrides


def resolve_action_name(cur: sqlite3.Cursor, character_slug: str, action_id: int) -> str:
    return _action_names(cur).get(
        (canonical_character_slug(character_slug or ""), int(action_id)), ""
    )


def main() -> None:
    if not DB_PATH.exists():
        raise SystemExit(f"Missing DB: {DB_PATH}")

    con = sqlite3.connect(str(DB_PATH))
    con.row_factory = sqlite3.Row
    cur = con.cursor()

    action_index = load_action_index(cur)
    fallback_index = load_action_fallback(cur)
    exact_frame_index, norm_frame_index = load_frame_rows(cur)
    overrides = load_overrides(cur)
    aliases = load_aliases()
    alias_to_frame_names = invert_aliases(aliases)

    cur.execute(
        """
        SELECT m.id AS move_id, c.slug AS character_slug, m.name_jp
        FROM moves m
        JOIN characters c ON c.id = m.character_id
        """
    )
    moves = cur.fetchall()

    cur.execute("DELETE FROM move_mmdk_map")

    mapped = 0
    skipped = 0
    skip_reasons: dict[str, int] = {}

    def skip(reason: str) -> None:
        nonlocal skipped
        skipped += 1
        skip_reasons[reason] = skip_reasons.get(reason, 0) + 1

    for move in moves:
        move_id = move["move_id"]
        character_slug = canonical_character_slug(move["character_slug"] or "")
        if not character_slug:
            skip("no_character_slug")
            continue
        move_name = move["name_jp"] or ""

        override_action_id = overrides.get((character_slug, move_name))
        if override_action_id is not None:
            action_name = resolve_action_name(cur, character_slug, override_action_id)
            cur.execute(
                """
                INSERT INTO move_mmdk_map (move_id, character_slug, action_id, action_name, match_method)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(move_id, action_id) DO UPDATE SET
                    match_method=excluded.match_method
                """,
                (move_id, character_slug, override_action_id, action_name, "override_csv"),
            )
            mapped += 1
            continue

        frame_row = choose_frame_row(move, exact_frame_index, norm_frame_index, alias_to_frame_names)
        if not frame_row:
            skip("no_frame_row")
            continue

        token_groups = pick_tokens_from_frame_row(frame_row)
        if not token_groups:
            skip("no_tokens")
            continue

        best_match: tuple[int, str] | None = None
        best_method = ""
        saw_candidates = False

        for token_alts, token_source in token_groups:
            if best_match and ":tokens_only" not in best_method:
                break
            for tokens in token_alts:
                for source, index in (
                    ("manual_tokens", action_index),
                    ("fallback_tokens", fallback_index),
                ):
                    candidates = index.get((character_slug, tokens), [])
                    if not candidates:
                        continue
                    saw_candidates = True
                    chosen = choose_best_candidate(move_name, candidates)
                    if chosen:
                        best_match = chosen
                        best_method = f"{source}:{token_source}"
                        break
                    if len(candidates) == 1 and not best_match and can_use_tokens_only_candidate(move_name, candidates[0][1]):
                        best_match = candidates[0]
                        best_method = f"{source}:{token_source}:tokens_only"
                if best_match and ":tokens_only" not in best_method:
                    break

        if not best_match:
            skip("ambiguous_or_guarded" if saw_candidates else "no_candidate")
            continue

        action_id, action_name = best_match
        cur.execute(
            """
            INSERT INTO move_mmdk_map (move_id, character_slug, action_id, action_name, match_method)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(move_id, action_id) DO UPDATE SET
                match_method=excluded.match_method
            """,
            (move_id, character_slug, action_id, action_name, best_method),
        )
        mapped += 1

    con.commit()
    con.close()
    print(f"Mapped {mapped} moves; skipped {skipped} {skip_reasons}")


if __name__ == "__main__":
    main()
