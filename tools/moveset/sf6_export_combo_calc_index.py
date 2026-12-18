from __future__ import annotations

import argparse
import html
import json
import re
import sqlite3
import csv
import sys
from collections import defaultdict
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
IN_CSV = ROOT / "tools" / "moveset" / "Context" / "mmdk_action_mapping_enriched.csv"
OUT_JSON = ROOT / "sf6_viewer_unified" / "assets" / "data" / "combo_calc_index.json"
MOVESET_DB = ROOT / "tools" / "moveset" / "sf6_moveset.db"
PLAYERDATA_DIR = ROOT / "sf6_viewer_unified" / "assets" / "data" / "PlayerData"
ASSETS_DIR = ROOT / "sf6_viewer_unified" / "assets"
MOVEMENT_OVERRIDE_CSV = ROOT / "tools" / "moveset" / "Context" / "movement_override_todo.csv"
FRAME_COMMAND_MAPPING_CSV = ROOT / "tools" / "moveset" / "Context" / "frame_command_mapping.csv"
MMDK_MAPPING_CSV = ROOT / "tools" / "moveset" / "Context" / "mmdk_action_mapping_enriched.csv"
WIDTH_PROFILE_CSV = ROOT / "tools" / "moveset" / "Context" / "character_width_profile.csv"
SELF_POS_TO_VS_SCALE = 100.0
MMDK_ON_HIT_ADV_OVERRIDES: dict[tuple[str, str], int] = {
    # AKI snake-whip projectile mids/highs share KD/+44.
    ("aki", "SPA_Jatoben_M"): 44,
    ("aki", "SPA_Jatoben_H"): 44,
    # AKI 紫泡撒強 behaves as KD/+40.
    ("aki", "SPA_ShihouSan"): 40,
}

JAMIE_DRUNK_LEVEL_MAX = 4
JURI_FUHA_LEVEL_MAX = 3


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


def merge_duplicate_slug_rows(
    rows: list[dict[str, str]], key_fields: tuple[str, ...]
) -> list[dict[str, str]]:
    """Merge rows that differ only by slug spelling (chun_li vs chunli).

    Sheets regenerated before the slug aliases above can carry both
    spellings for one character/action; without merging, the exporter
    splits the character and dedupe drops the second row's manual
    values. First non-empty value wins per field (manual-sheet value
    kept on conflict); empty fields fill from the duplicate.
    """
    merged: dict[tuple[str, ...], dict[str, str]] = {}
    order: list[tuple[str, ...]] = []
    for row in rows:
        slug = canonical_character_slug(row.get("character_slug") or "")
        key = (slug,) + tuple(
            str(row.get(field) or "").strip() for field in key_fields
        )
        if not slug or not any(key[1:]):
            # No identity to merge on; keep the row as-is.
            unique = key + (str(len(order)),)
            merged[unique] = row
            order.append(unique)
            continue
        if key not in merged:
            row = dict(row)
            row["character_slug"] = slug
            merged[key] = row
            order.append(key)
            continue
        target = merged[key]
        for field, value in row.items():
            if field == "character_slug":
                continue
            if not str(target.get(field) or "").strip() and str(value or "").strip():
                target[field] = value
    return [merged[key] for key in order]


def _conf_token_norm(token: str) -> str:
    """Notation-equivalence normalization for confidence comparison.

    Manual and frame-table tokens spell the same input differently
    (JUMP投げ vs 投げ, 9214K vs 214K, AUTOM vs M, 236LPMP vs 236PP,
    HOLD suffixes, 66HOLD vs 6HOLD); those are exact, not conflict.
    """
    t = str(token or "").strip().upper()
    t = t.replace("(タメ)", "HOLD")
    t = re.sub(r"^JUMP", "", t)
    t = re.sub(r"^[789](?=\d{2})", "", t)  # 9214K air motion -> 214K
    t = re.sub(r"^[789](?=[A-Z])", "", t)  # 8HP air normal -> HP
    t = re.sub(r"^AUTO(?=[LMH]$)", "", t)  # AUTOM -> M
    t = re.sub(r"(?<=\d)AUTO(?=SP)", "", t)  # 6AUTOSP -> 6SP
    t = re.sub(r"^5(?=SP$)", "", t)  # 5SP -> SP
    t = re.sub(r"66(?=HOLD)", "6", t)  # Rashid run 66HOLD -> 6HOLD
    t = re.sub(r"HOLD[23]?$", "", t)  # hold level is not a different input
    t = re.sub(r"-\d+$", "", t)  # SA direction follow-up 214214M-4
    t = re.sub(r"(?:LP|MP|HP)(?:LP|MP|HP)$", "PP", t)  # OD pair
    t = re.sub(r"(?:LK|MK|HK)(?:LK|MK|HK)$", "KK", t)
    t = re.sub(r"PPP$", "PP", t)
    t = re.sub(r"KKK$", "KK", t)
    t = re.sub(r"ANYANYANY$", "ANYANY", t)
    if t in ("LPLK", "LM"):
        t = "投げ"
    t = re.sub(r"^[46](?=投げ$)", "", t)
    t = re.sub(r"^6(?=DI$|HPHK$)", "", t)
    return t


def _conf_tokens_equivalent(manual: list[str], frame: set[str]) -> bool:
    frame_norm = {_conf_token_norm(t) for t in frame}
    for token in manual:
        norm = _conf_token_norm(token)
        if norm in frame_norm:
            return True
        # Official chain sequence vs sheet shorthand (2L-2L vs 2L,
        # Lor2L-2L vs 2L): same move, exact not conflict. The chain
        # is the real input (2L alone = crouch LK in Modern); see
        # chain_sequence_token.
        if "-" in norm and norm.rsplit("-", 1)[-1] in frame_norm:
            return True
        if any("-" in other and other.rsplit("-", 1)[-1] == norm
               for other in frame_norm):
            return True
        # Generic family token vs strength-specific (236P vs 236HP):
        # equivalent only when one side is actually generic, so
        # 236LP vs 236HP stays a conflict.
        for other in frame_norm:
            if re.sub(r"(?:LP|MP|HP)$", "P", norm) == other and other.endswith("P"):
                return True
            if re.sub(r"(?:LK|MK|HK)$", "K", norm) == other and other.endswith("K"):
                return True
            if norm == re.sub(r"(?:LP|MP|HP)$", "P", other) and norm.endswith("P"):
                return True
            if norm == re.sub(r"(?:LK|MK|HK)$", "K", other) and norm.endswith("K"):
                return True
    return False


def _clean_field(value: object) -> str:
    """Frame/enriched placeholder "|" means empty, never a real value."""
    text = str(value or "").strip()
    return "" if text == "|" else text


def _rel(path: Path) -> str:
    try:
        return str(path.relative_to(ROOT)).replace("\\", "/")
    except ValueError:
        return str(path)


FRAME_ARTS_RE = re.compile(r'frame_arts[^>]*>([^<]+)</span>')


def _frame_table_names(path: Path) -> list[str]:
    try:
        rows = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"WARN frame-table names unreadable {path}: {exc}")
        return []
    names: list[str] = []
    for row in rows if isinstance(rows, list) else []:
        match = FRAME_ARTS_RE.search(str((row or {}).get("name") or ""))
        names.append(html.unescape(match.group(1)).strip() if match else "")
    return names


def latest_frame_version_dir() -> Path | None:
    """Latest assets/data_YYYY_MM_DD dir (JP). EN and modern-SP-only
    lookups must pin this same dir; picking independently let them
    silently read different game versions."""
    # Empty placeholder dirs for an upcoming version (created when the
    # version is bumped, before the scrape promotes data into them) must
    # not pin the lookups: a pre-ingestion baseline export would abort on
    # empty EN/SP-only lookups instead of using the previous pair. Once
    # the full pipeline promotes real JSON, the new dir pins as latest.
    dirs = sorted(
        p for p in ASSETS_DIR.glob("data_*")
        if p.is_dir() and re.fullmatch(r"data_\d{4}_\d{2}_\d{2}", p.name)
        and any(p.glob("*.json"))
    )
    return dirs[-1] if dirs else None


def build_en_move_name_lookup(
    jp_dir: Path | None = None,
) -> tuple[dict[tuple[str, str, str], str], Path | None, Path | None]:
    """(slug, control, jp_name) -> en_name from the latest frame-table pair.

    EN official names live in assets/data_<version>_en/<slug>_<control>.json,
    row-aligned with the JP files in assets/data_<version>/. JP name is the
    join key (frame_command_mapping.csv move_name_jp matches exactly).
    """
    jp_dir = jp_dir or latest_frame_version_dir()
    if jp_dir is None:
        print(f"WARN en-name lookup: no data_YYYY_MM_DD dir under {ASSETS_DIR}")
        return {}, None, None
    en_dir = ASSETS_DIR / f"{jp_dir.name}_en"
    if not en_dir.is_dir():
        print(f"WARN en-name lookup: EN pair missing for pinned {jp_dir.name}: {en_dir}")
        return {}, jp_dir, en_dir
    lookup: dict[tuple[str, str, str], str] = {}
    for en_path in sorted(en_dir.glob("*.json")):
        slug, _, control = en_path.stem.rpartition("_")
        if control not in {"classic", "modern"} or not slug:
            continue
        jp_names = _frame_table_names(jp_dir / en_path.name)
        en_names = _frame_table_names(en_path)
        if len(jp_names) != len(en_names):
            print(f"WARN en-name row mismatch {en_path.name}: jp={len(jp_names)} en={len(en_names)}")
            continue
        slug = canonical_character_slug(slug)
        for jp_name, en_name in zip(jp_names, en_names):
            if jp_name and en_name:
                lookup.setdefault((slug, control, jp_name), en_name)
    if not lookup:
        print(f"WARN en-name lookup empty from {_rel(jp_dir)} + {_rel(en_dir)}")
    return lookup, jp_dir, en_dir


def lookup_en_move_name(
    lookup: dict[tuple[str, str, str], str], slug: str, control: str, jp_name: str
) -> str:
    jp_name = (jp_name or "").strip()
    if not jp_name:
        return ""
    other = "modern" if control == "classic" else "classic"
    return (
        lookup.get((slug, control, jp_name))
        or lookup.get((slug, other, jp_name))
        or ""
    )


def build_modern_sp_only_lookup(
    jp_dir: Path | None = None,
) -> tuple[set[tuple[str, str]], Path | None]:
    """(slug, jp_name) whose Modern command is SP-only (no usual command).

    Modern frame-table row icons: modern_sp present and no L/M/H/ANY
    button alternative (e.g. Ed Psycho Spark = SP only, Ingrid Sun Shot).
    Such moves must display direction+SP, never an invented motion+ANY
    form derived from the Classic token (236ANY for Psycho Spark).
    """
    jp_dir = jp_dir or latest_frame_version_dir()
    if jp_dir is None:
        print(f"WARN modern-sp-only lookup: no data_YYYY_MM_DD dir under {ASSETS_DIR}")
        return set(), None
    out: set[tuple[str, str]] = set()
    for path in sorted(jp_dir.glob("*_modern.json")):
        slug = canonical_character_slug(path.stem.rpartition("_")[0])
        try:
            rows = json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:
            print(f"WARN modern-sp-only unreadable {path}: {exc}")
            continue
        for row in rows if isinstance(rows, list) else []:
            name_html = str((row or {}).get("name") or "")
            match = FRAME_ARTS_RE.search(name_html)
            if not match:
                continue
            icons = re.findall(r"icons/([a-z0-9_-]+)\.png", name_html)
            if "modern_sp" in icons and not any(
                icon in icons for icon in ("modern_l", "modern_m", "modern_h", "key-all")
            ):
                out.add((slug, html.unescape(match.group(1)).strip()))
    if not out:
        print(f"WARN modern-sp-only lookup empty from {_rel(jp_dir)}")
    return out, jp_dir


def load_csv_rows_with_header(path: Path, required: set[str]) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        table = list(csv.reader(f))
    if not table:
        return []

    header_idx = 0
    for index, row in enumerate(table):
        if required.issubset({cell.strip().lstrip("\ufeff") for cell in row}):
            header_idx = index
            break

    header = [cell.strip().lstrip("\ufeff") for cell in table[header_idx]]
    out: list[dict[str, str]] = []
    for raw in table[header_idx + 1 :]:
        if not any(str(cell).strip() for cell in raw):
            continue
        out.append({key: raw[i] if i < len(raw) else "" for i, key in enumerate(header)})
    return out


def parse_alternatives(value: str) -> list[str]:
    if not value:
        return []
    cleaned = str(value).replace("\uFF0F", "/")
    parts = [re.sub(r"\s+", "", part or "") for part in cleaned.split("/")]
    return [part for part in parts if part and part != "|"]


def _parse_mmdk_value(value: str):
    text = str(value or "").strip()
    if not text or text == "|":
        return None
    if text.lower() in {"true", "false"}:
        return text.lower() == "true"
    parsed = parse_number(text)
    return parsed if parsed is not None else text


def normalize_mmdk_hits(hits: object) -> object:
    """Fill missing end_frame from start_frame (single-frame hit)."""
    if isinstance(hits, list):
        for hit in hits:
            if isinstance(hit, dict) and hit.get("end_frame") is None \
                    and hit.get("start_frame") is not None:
                hit["end_frame"] = hit["start_frame"]
    return hits


def strip_null_scaling(entry: dict[str, object]) -> None:
    # Replay pct(null) reads as 0% scaling; omit the key instead.
    for key in [k for k, v in entry.items()
                if k.startswith("mmdk_scaling_") and v is None]:
        del entry[key]


class MmdkCalcResolver:
    """
    Resolve calculation metadata from the enriched mapping CSV.

    The CSV is the manual authority. This avoids rebuilding inaccurate generated
    values when manual columns were intentionally left blank.
    """

    def __init__(self, _playerdata_dir: Path):
        self.by_action: dict[tuple[str, int], dict[str, object]] = {}
        self.by_source: dict[tuple[str, str], dict[str, object]] = {}
        self.playerdata_dir = _playerdata_dir
        self.playerdata_by_character: dict[str, dict[str, object]] = {}
        if not self.playerdata_dir.is_dir():
            print(f"WARN PlayerData dir missing: {self.playerdata_dir} "
                  "(expected under repo root sf6_viewer_unified/assets/data/PlayerData); "
                  "mmdk calc fallback will be empty")
        if not MMDK_MAPPING_CSV.exists():
            print(f"WARN enriched mapping CSV missing: {MMDK_MAPPING_CSV}")
            return
        rows = load_csv_rows_with_header(MMDK_MAPPING_CSV, {"character_slug", "action_id"})
        for row in rows:
            character = canonical_character_slug(row.get("character_slug") or "")
            action_id = parse_first_int_in_text(row.get("action_id") or "")
            if not character or action_id is None:
                continue
            payload = self._row_payload(row)
            if not payload:
                continue
            self.by_action[(character, action_id)] = payload
            for key_name in ("mmdk_source_key", "mmdk_calc_source_key", "action_name"):
                source_key = str(row.get(key_name) or "").strip()
                if source_key:
                    self.by_source[(character, source_key)] = payload

    def _row_payload(self, row: dict[str, str]) -> dict[str, object]:
        payload: dict[str, object] = {}
        for key, raw in row.items():
            if not key.startswith("mmdk_"):
                continue
            if key in {"mmdk_hits_summary", "mmdk_hits_json"}:
                continue
            parsed = _parse_mmdk_value(raw)
            if parsed is not None:
                payload[key] = parsed
            # null mmdk_scaling_* omitted on purpose (see strip_null_scaling)

        hits_raw = str(row.get("mmdk_hits_json") or "").strip()
        if hits_raw:
            try:
                payload["mmdk_hits"] = normalize_mmdk_hits(json.loads(hits_raw))
            except json.JSONDecodeError:
                payload["mmdk_hits_json"] = hits_raw

        source_key = str(row.get("mmdk_source_key") or row.get("mmdk_calc_source_key") or "").strip()
        if source_key:
            payload["mmdk_source_key"] = source_key
        return payload

    def resolve(self, character: str, action_id: int, action_name: str = "") -> dict[str, object]:
        character = canonical_character_slug(character)
        direct = self.by_action.get((character, int(action_id)))
        if direct:
            payload = dict(direct)
            if movement_strength(payload) > 0:
                return payload
            generated = self._resolve_from_playerdata(character, int(action_id), action_name)
            if generated:
                merged = dict(generated)
                merged.update(payload)
                return merged
            return payload
        if action_name:
            source = self.by_source.get((character, action_name))
            if source:
                payload = dict(source)
                if movement_strength(payload) > 0:
                    return payload
                generated = self._resolve_from_playerdata(character, int(action_id), action_name)
                if generated:
                    merged = dict(generated)
                    merged.update(payload)
                    return merged
                return payload
        generated = self._resolve_from_playerdata(character, int(action_id), action_name)
        if generated:
            return generated
        return {}

    def resolve_distance_fallback(self, character: str, action_name: str, action_id: int | None = None) -> dict[str, object]:
        if action_id is not None:
            direct = self.resolve(character, int(action_id), action_name)
            if direct:
                return direct
        if action_name:
            source = self.by_source.get((canonical_character_slug(character), action_name))
            if source:
                payload = dict(source)
                if movement_strength(payload) > 0:
                    return payload
                generated = self._resolve_from_playerdata(character, int(action_id), action_name) if action_id is not None else {}
                if generated:
                    merged = dict(generated)
                    merged.update(payload)
                    return merged
                return payload
        return {}

    def _resolve_from_playerdata(self, character: str, action_id: int, action_name: str = "") -> dict[str, object]:
        data = self._load_playerdata_character(character)
        moves = data.get("moves") if isinstance(data, dict) else None
        hit_dt = data.get("hit_dt") if isinstance(data, dict) else None
        if not isinstance(moves, dict) or not isinstance(hit_dt, dict):
            return {}

        action = None
        if action_name and action_name in moves:
            action = moves.get(action_name)
        if not isinstance(action, dict):
            for value in moves.values():
                if isinstance(value, dict) and parse_first_int_in_text(value.get("id")) == int(action_id):
                    action = value
                    break
        if not isinstance(action, dict):
            return {}

        hits = self._extract_mmdk_hits(action, hit_dt)
        projectile_meta: dict[str, object] = {}
        if not hits:
            projectile = self._resolve_projectile_action(action, moves, hit_dt)
            if projectile:
                hits = projectile.get("hits", [])
                projectile_meta = {
                    key: value
                    for key, value in projectile.items()
                    if key != "hits" and value is not None
                }
        place = self._extract_self_place_metrics(action, hits)
        if not hits and not place:
            return {}

        payload: dict[str, object] = {
            "mmdk_source_key": str(action.get("name") or action_name or action_id),
            "mmdk_calc_source_key": str(action.get("name") or action_name or action_id),
        }
        if projectile_meta:
            payload.update(projectile_meta)
        if hits:
            payload["mmdk_hit_count"] = len(hits)
            payload["mmdk_damage_sum"] = sum(int(hit.get("dmg") or 0) for hit in hits)
            payload["mmdk_hitstun_first"] = hits[0].get("hitstun")
            payload["mmdk_hitstun_max"] = max((int(hit.get("hitstun") or 0) for hit in hits), default=0)
            payload["mmdk_down_time_first"] = hits[0].get("down_time")
            payload["mmdk_juggle_1st_first"] = hits[0].get("juggle_1st")
            payload["mmdk_juggle_add_first"] = hits[0].get("juggle_add")
            payload["mmdk_juggle_limit_first"] = hits[0].get("juggle_limit")
            target_values = [
                parse_float_like(hit.get("target_move_x"))
                for hit in hits
                if parse_float_like(hit.get("target_move_x")) is not None
            ]
            if target_values:
                payload["mmdk_target_move_x_first"] = target_values[0]
                payload["mmdk_target_move_x_sum"] = sum(target_values)
            payload["mmdk_hits"] = hits
        if place:
            payload.update(place)
        return {key: value for key, value in payload.items() if value is not None}

    def _resolve_projectile_action(
        self,
        action: dict[str, object],
        moves: dict[str, object],
        hit_dt: dict[str, object],
    ) -> dict[str, object]:
        shot_key = action.get("ShotKey")
        if not isinstance(shot_key, dict):
            return {}

        for _, shot in sorted(
            ((key, value) for key, value in shot_key.items() if isinstance(value, dict)),
            key=lambda item: parse_first_int_in_text(item[0]) or 0,
        ):
            projectile_action_id = parse_first_int_in_text(shot.get("ActionId"))
            if projectile_action_id is None:
                continue
            projectile_name = ""
            projectile_action = None
            for candidate_name, candidate in moves.items():
                if not isinstance(candidate, dict):
                    continue
                if parse_first_int_in_text(candidate.get("id")) == int(projectile_action_id):
                    projectile_action = candidate
                    projectile_name = str(candidate_name)
                    break
            if not isinstance(projectile_action, dict):
                continue

            hits = self._extract_mmdk_hits(projectile_action, hit_dt)
            if not hits:
                continue
            return {
                "hits": hits,
                "mmdk_projectile_proxy": True,
                "mmdk_projectile_action_id": int(projectile_action_id),
                "mmdk_projectile_source_key": projectile_name,
                "mmdk_projectile_spawn_start": parse_first_int_in_text(shot.get("_StartFrame")),
                "mmdk_projectile_spawn_end": parse_first_int_in_text(shot.get("_EndFrame")),
            }
        return {}

    def _load_playerdata_character(self, character: str) -> dict[str, object]:
        character = canonical_character_slug(character)
        if character in self.playerdata_by_character:
            return self.playerdata_by_character[character]

        folder = None
        if self.playerdata_dir.exists():
            for candidate in self.playerdata_dir.iterdir():
                if not candidate.is_dir():
                    continue
                if canonical_character_slug(candidate.name) == character:
                    folder = candidate
                    break
        if folder is None:
            self.playerdata_by_character[character] = {}
            return {}

        def load_json(suffix: str) -> dict[str, object]:
            path = folder / f"{folder.name} {suffix}.json"
            if not path.exists():
                return {}
            try:
                return json.loads(path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                return {}

        payload = {
            "moves": load_json("moves_dict"),
            "hit_dt": load_json("HIT_DT"),
        }
        self.playerdata_by_character[character] = payload
        return payload

    def _extract_mmdk_hits(self, action: dict[str, object], hit_dt: dict[str, object]) -> list[dict[str, object]]:
        attack_keys = action.get("AttackCollisionKey")
        if not isinstance(attack_keys, dict):
            return []

        hits: list[dict[str, object]] = []
        seen: set[tuple[int, int]] = set()
        for _, attack in sorted(
            ((key, value) for key, value in attack_keys.items() if isinstance(value, dict)),
            key=lambda item: parse_first_int_in_text(item[0]) or 0,
        ):
            attack_index = parse_first_int_in_text(attack.get("AttackDataListIndex"))
            if attack_index is None or attack_index < 0:
                continue
            hit_id = parse_first_int_in_text(attack.get("HitID"))
            if hit_id is None:
                hit_id = 0
            unique = (int(attack_index), int(hit_id))
            if unique in seen:
                continue
            seen.add(unique)

            hit_key = f"{int(attack_index):03d}"
            hit_record = hit_dt.get(hit_key)
            if not isinstance(hit_record, dict):
                continue
            common = hit_record.get("common")
            if not isinstance(common, dict):
                continue
            hit_payload = common.get(str(hit_id))
            if not isinstance(hit_payload, dict):
                hit_payload = next((value for value in common.values() if isinstance(value, dict)), {})
            if not isinstance(hit_payload, dict) or not hit_payload:
                continue

            move_dest = hit_payload.get("MoveDest")
            if not isinstance(move_dest, dict):
                move_dest = {}
            hits.append(
                {
                    "attack_data_index": int(attack_index),
                    "hit_id": int(hit_id),
                    "start_frame": parse_first_int_in_text(attack.get("_StartFrame")),
                    "end_frame": parse_first_int_in_text(attack.get("_EndFrame")),
                    "dmg": parse_first_int_in_text(hit_payload.get("DmgValue")) or 0,
                    "hitstun": parse_first_int_in_text(hit_payload.get("HitStun")) or 0,
                    "down_time": parse_first_int_in_text(hit_payload.get("DownTime")) or 0,
                    "juggle_1st": parse_first_int_in_text(hit_payload.get("Juggle1st")) or 0,
                    "juggle_add": parse_first_int_in_text(hit_payload.get("JuggleAdd")) or 0,
                    "juggle_limit": parse_first_int_in_text(hit_payload.get("JuggleLimit")) or 0,
                    "target_move_x": parse_float_like(move_dest.get("x")),
                }
            )
        return normalize_mmdk_hits(hits)  # type: ignore[return-value]

    def _extract_self_place_metrics(self, action: dict[str, object], hits: list[dict[str, object]]) -> dict[str, object]:
        place_key = action.get("PlaceKey")
        if not isinstance(place_key, dict):
            return {}

        candidates: list[tuple[int, dict[str, object], list[tuple[int, float]]]] = []
        for key, place in place_key.items():
            if not isinstance(place, dict):
                continue
            if parse_first_int_in_text(place.get("Axis")) not in (None, 0):
                continue
            if parse_first_int_in_text(place.get("OptionFlag")) not in (None, 0):
                continue
            pos_list = place.get("PosList")
            if not isinstance(pos_list, dict):
                continue
            values: list[tuple[int, float]] = []
            for frame_key, raw in pos_list.items():
                frame = parse_first_int_in_text(frame_key)
                value = parse_float_like(raw)
                if frame is None or value is None:
                    continue
                values.append((int(frame), float(value)))
            if values:
                values.sort(key=lambda item: item[0])
                candidates.append((parse_first_int_in_text(key) or 0, place, values))

        if not candidates:
            return {}
        candidates.sort(key=lambda item: item[0])
        _, place, values = candidates[-1]
        start_value = values[0][1]
        end_value = values[-1][1]
        payload: dict[str, object] = {
            "mmdk_self_move_x_start": start_value,
            "mmdk_self_move_x_end": end_value,
            "mmdk_self_move_x_total": end_value - start_value,
        }

        first_hit_frame = None
        if hits:
            first_hit_frame = parse_first_int_in_text(hits[0].get("start_frame"))
        if first_hit_frame is not None:
            first_hit_value = None
            start_frame = parse_first_int_in_text(place.get("_StartFrame")) or 0
            relative_frame = int(first_hit_frame) - int(start_frame)
            for frame, value in values:
                if frame <= relative_frame:
                    first_hit_value = value
                else:
                    break
            if first_hit_value is not None:
                payload["mmdk_self_move_x_first_hit"] = first_hit_value
        return payload


def movement_override_source_key(row: dict[str, str]) -> str:
    return str(row.get("mmdk_distance_source_key") or row.get("mmdk_source_key") or "").strip()


def parse_float_from_row(row: dict[str, str], keys: list[str]) -> float | None:
    for key in keys:
        if key not in row:
            continue
        value = parse_float_like(row.get(key))
        if value is not None:
            return value
    return None


def load_manual_movement_overrides() -> dict[tuple[str, str, str], list[dict[str, object]]]:
    rows: list[dict[str, str]] = []
    if MMDK_MAPPING_CSV.exists():
        rows = load_csv_rows_with_header(
            MMDK_MAPPING_CSV,
            {"character_slug", "action_id"},
        )
    if not rows and FRAME_COMMAND_MAPPING_CSV.exists():
        rows = load_csv_rows_with_header(
            FRAME_COMMAND_MAPPING_CSV,
            {"character_slug", "control_type", "move_name_jp"},
        )
    if not rows and MOVEMENT_OVERRIDE_CSV.exists():
        rows = load_csv_rows_with_header(
            MOVEMENT_OVERRIDE_CSV,
            {"character_slug", "control_type", "move_name_jp"},
        )
    if not rows:
        return {}
    out: dict[tuple[str, str, str], list[dict[str, object]]] = defaultdict(list)
    for row in rows:
        character = canonical_character_slug(row.get("character_slug") or "")
        control = str(row.get("control_type") or "").strip().lower() or "classic"
        row_kind = str(row.get("row_kind") or "").strip().lower()
        move_name = str(row.get("move_name_jp") or "").strip()
        if not move_name:
            move_name = str(row.get("frame_link_move_name_jp") or "").strip()
        if not move_name:
            move_name = str((row.get("candidate_moves") or "").split("|")[0]).strip()
        if row_kind == "mmdk":
            # MMDK rows can still supply movement overrides for a frame-linked move.
            move_name = str(row.get("frame_link_move_name_jp") or move_name).strip()
        if not character or control not in {"classic", "modern"} or not move_name:
            continue

        self_start = parse_float_from_row(row, ["manual_self_pos_start_x", "manual_self_start_x"])
        self_end = parse_float_from_row(row, ["manual_self_pos_end_x", "manual_self_end_x"])
        opp_start = parse_float_from_row(
            row,
            [
                "manual_opp_pos_start_x",
                "manual_opponent_pos_start_x",
                "manual_target_pos_start_x",
            ],
        )
        opp_end = parse_float_from_row(
            row,
            [
                "manual_opp_pos_end_x",
                "manual_opponent_pos_end_x",
                "manual_target_pos_end_x",
            ],
        )
        vs_start = parse_float_from_row(row, ["manual_vs_distance_start", "manual_vs_start"])
        vs_end = parse_float_from_row(row, ["manual_vs_distance_end", "manual_vs_end"])
        calc_self_total = parse_float_like(row.get("calc_manual_self_move_x_total"))
        calc_target_sum = parse_float_like(row.get("calc_manual_target_move_x_sum"))

        self_total: float | None = None
        target_sum: float | None = None
        if self_start is not None and self_end is not None:
            # Position X delta (world space) to VS distance unit conversion.
            self_total = (self_end - self_start) * SELF_POS_TO_VS_SCALE
        elif calc_self_total is not None:
            self_total = calc_self_total

        if opp_start is not None and opp_end is not None:
            # Direct opponent X-position delta (world space) to VS unit conversion.
            target_sum = (opp_end - opp_start) * SELF_POS_TO_VS_SCALE
        elif self_total is not None and vs_start is not None and vs_end is not None:
            target_sum = self_total + (vs_end - vs_start)
        elif calc_target_sum is not None:
            target_sum = calc_target_sum

        # Keep rows where at least one side is manually defined.
        if self_total is None and target_sum is None:
            continue

        action_id = parse_number(row.get("mmdk_action_id") or row.get("action_id") or "")
        action_id_int = int(action_id) if isinstance(action_id, (int, float)) else None
        source_key = str(row.get("mmdk_source_key") or "").strip() or movement_override_source_key(row)

        out[(character, control, move_name)].append(
            {
                "action_id": action_id_int,
                "source_key": source_key,
                "self_start": self_start,
                "self_end": self_end,
                "opp_start": opp_start,
                "opp_end": opp_end,
                "self_total": self_total,
                "target_sum": target_sum,
            }
        )
    return out


def find_manual_movement_override(
    overrides: dict[tuple[str, str, str], list[dict[str, object]]],
    *,
    character: str,
    control: str,
    move_name: str,
    action_id: int | None,
    action_name: str,
    mmdk_source_key: str,
) -> dict[str, object] | None:
    action_name_key = str(action_name or "").strip()
    source_key = str(mmdk_source_key or "").strip()

    def pick_from_candidates(candidates: list[dict[str, object]]) -> dict[str, object] | None:
        if not candidates:
            return None

        # Priority 1: exact action_id match
        if action_id is not None:
            for row in candidates:
                row_action_id = row.get("action_id")
                if isinstance(row_action_id, int) and row_action_id == action_id:
                    return row

        # Priority 2: source-key match
        for row in candidates:
            row_source = str(row.get("source_key") or "").strip()
            if not row_source:
                continue
            if row_source == source_key or row_source == action_name_key:
                return row

        # Priority 3: if unique row for this move, use it.
        if len(candidates) == 1:
            return candidates[0]
        return None

    # Primary: same control type.
    primary = overrides.get((character, control, move_name), [])
    picked = pick_from_candidates(primary)
    if picked is not None:
        return picked

    # Fallback: movement is often shared between classic/modern.
    for fallback_control in ("classic", "modern"):
        if fallback_control == control:
            continue
        fallback_candidates = overrides.get((character, fallback_control, move_name), [])
        picked = pick_from_candidates(fallback_candidates)
        if picked is not None:
            return picked

    return None


def apply_manual_movement_override(entry: dict[str, object], override_row: dict[str, object]) -> None:
    self_total = parse_float_like(override_row.get("self_total"))
    target_sum = parse_float_like(override_row.get("target_sum"))
    self_start = parse_float_like(override_row.get("self_start"))
    self_end = parse_float_like(override_row.get("self_end"))
    source_key = str(override_row.get("source_key") or "").strip() or "MANUAL_OVERRIDE"

    entry["mmdk_distance_source_key"] = source_key
    entry["mmdk_distance_manual_override"] = True
    if self_total is not None:
        entry["mmdk_distance_self_move_x_total"] = self_total
    if self_start is not None:
        entry["mmdk_distance_self_move_x_start"] = self_start
    if self_end is not None:
        entry["mmdk_distance_self_move_x_end"] = self_end
    if target_sum is not None:
        entry["mmdk_distance_target_move_x_sum"] = target_sum


def load_character_width_profile() -> dict[str, dict[str, float]]:
    if not WIDTH_PROFILE_CSV.exists():
        return {}
    rows = load_csv_rows_with_header(
        WIDTH_PROFILE_CSV,
        {"character_slug"},
    )
    out: dict[str, dict[str, float]] = {}
    for row in rows:
        character = canonical_character_slug(row.get("character_slug") or "")
        if not character:

            continue
        width_front = (
            parse_float_like(row.get("width_front_vs"))
            or parse_float_like(row.get("front_width_vs"))
            or parse_float_like(row.get("character_width_front_vs"))
        )
        width_back = (
            parse_float_like(row.get("width_back_vs"))
            or parse_float_like(row.get("back_width_vs"))
            or parse_float_like(row.get("character_width_back_vs"))
        )
        width_half = (
            parse_float_like(row.get("width_half_vs"))
            or parse_float_like(row.get("half_width_vs"))
            or parse_float_like(row.get("character_width_half_vs"))
        )
        if width_front is None and width_half is not None:
            width_front = width_half
        if width_back is None and width_half is not None:
            width_back = width_half
        if (
            (width_front is None or width_front <= 0)
            and (width_back is None or width_back <= 0)
        ):
            continue
        profile: dict[str, float] = {}
        if width_front is not None and width_front > 0:
            profile["front_vs"] = float(width_front)
        if width_back is not None and width_back > 0:
            profile["back_vs"] = float(width_back)
        if profile:
            out[character] = profile
    return out


def parse_number(value: str) -> int | float | None:
    text = str(value or "").strip().replace(",", "")
    if not text:
        return None
    m = re.search(r"-?\d+(?:\.\d+)?", text)
    if not m:
        return None
    raw = m.group(0)
    if "." in raw:
        try:
            return float(raw)
        except ValueError:
            return None
    try:
        return int(raw)
    except ValueError:
        return None


def parse_first_signed_number(value: str) -> int | float | None:
    text = str(value or "").strip().replace(",", "")
    if not text:
        return None
    m = re.search(r"[+-]?\d+(?:\.\d+)?", text)
    if not m:
        return None
    raw = m.group(0)
    if "." in raw:
        try:
            return float(raw)
        except ValueError:
            return None
    try:
        return int(raw)
    except ValueError:
        return None


def parse_first_positive_number(value: str) -> int | float | None:
    text = str(value or "").strip().replace(",", "")
    if not text:
        return None
    matches = re.findall(r"\d+(?:\.\d+)?", text)
    for raw in matches:
        if "." in raw:
            try:
                parsed: int | float = float(raw)
            except ValueError:
                continue
        else:
            try:
                parsed = int(raw)
            except ValueError:
                continue
        if parsed > 0:
            return parsed
    return None


def parse_all_positive_numbers(value: str) -> list[int | float]:
    text = str(value or "").strip().replace(",", "")
    if not text:
        return []
    out: list[int | float] = []
    for raw in re.findall(r"\d+(?:\.\d+)?", text):
        if "." in raw:
            try:
                parsed: int | float = float(raw)
            except ValueError:
                continue
        else:
            try:
                parsed = int(raw)
            except ValueError:
                continue
        if parsed > 0:
            out.append(parsed)
    return out


def parse_damage_for_token_variant(value: str, token_variant: str, control: str) -> int | float | None:
    numbers = parse_all_positive_numbers(value)
    if not numbers:
        return None
    variant = str(token_variant or "").strip().lower()
    control_type = str(control or "").strip().lower()
    # Capcom's Modern damage notation is reduced shortcut damage first, full command in parentheses.
    # Example: "960 (1200)" means 6SP = 960, 623L = 1200.
    if control_type == "modern" and variant == "modern_full" and len(numbers) >= 2:
        return numbers[1]
    return numbers[0]


def movement_strength(payload: dict[str, object]) -> float:
    if not isinstance(payload, dict):
        return 0.0
    values: list[float] = []
    first = parse_float_like(payload.get("mmdk_target_move_x_first"))
    total = parse_float_like(payload.get("mmdk_target_move_x_sum"))
    if first is not None:
        values.append(abs(first))
    if total is not None:
        values.append(abs(total))
    return max(values) if values else 0.0


def parse_float_like(value) -> float | None:
    if isinstance(value, bool):
        return float(int(value))
    if isinstance(value, (int, float)):
        return float(value)
    if value is None:
        return None
    m = re.search(r"-?\d+(?:\.\d+)?", str(value))
    if not m:
        return None
    try:
        return float(m.group(0))
    except ValueError:
        return None


def normalize_active_ranges_text(value: str) -> str:
    text = str(value or "").strip()
    if not text:
        return ""
    prev = None
    # Fix concatenated ranges produced by source exports, e.g. "13-3813-15" -> "13-38,13-15".
    while text != prev:
        prev = text
        text = re.sub(
            r"(\d{1,3})-(\d{1,3})(\d{1,3})-(\d{1,3})",
            r"\1-\2,\3-\4",
            text,
        )
    return text


def row_last_active_frame(row: dict[str, str]) -> int | float | None:
    active_text = normalize_active_ranges_text(row.get("active") or "")
    if not active_text:
        return None
    values = parse_all_positive_numbers(active_text)
    if not values:
        return None
    startup = parse_first_positive_number(row.get("startup") or "")
    if startup is not None:
        upper = startup + 600
        filtered = [v for v in values if v <= upper]
        if filtered:
            return max(filtered)
    coarse_filtered = [v for v in values if v <= 600]
    if coarse_filtered:
        return max(coarse_filtered)
    return max(values)


def row_applies_poison_on_hit(row: dict[str, str]) -> bool:
    override = parse_bool_like(row.get("applies_poison_on_hit_override") or "")
    if override is not None:
        return bool(override)
    name = str(row.get("move_name_jp") or "").strip()
    if "炸裂" in name:
        # Consume/bloom variants should not be treated as poison-apply moves.
        return False
    note = str(row.get("note") or "").strip()
    if not note:
        return False
    if "ヒット時毒状態" in note:
        return True
    return False


def row_triggers_poison_bloom_on_hit(row: dict[str, str]) -> bool:
    override = parse_bool_like(row.get("triggers_poison_bloom_on_hit_override") or "")
    if override is not None:
        return bool(override)
    name = str(row.get("move_name_jp") or "").strip()
    if "炸裂" in name:
        return True
    note = str(row.get("note") or "").strip()
    if not note:
        return False
    return "毒破裂" in note


def row_poison_bloom_damage(row: dict[str, str]) -> int | float | None:
    override = parse_number(str(row.get("poison_bloom_damage_override") or ""))
    if isinstance(override, (int, float)) and override > 0:
        return override
    note = str(row.get("note") or "").strip()
    if not note:
        return None
    # e.g. "毒破裂時ダメージ800/..."
    m = re.search(r"毒破裂時ダメージ\s*([0-9]+(?:\.[0-9]+)?)", note)
    if not m:
        return None
    raw = m.group(1)
    if "." in raw:
        try:
            return float(raw)
        except ValueError:
            return None
    try:
        return int(raw)
    except ValueError:
        return None


def row_poison_bloom_on_hit(row: dict[str, str]) -> int | float | str | None:
    override_raw = str(row.get("poison_bloom_on_hit_override") or "").strip()
    if override_raw:
        if re.fullmatch(r"[dD]", override_raw):
            return "D"
        parsed = parse_number(override_raw)
        if isinstance(parsed, (int, float)):
            return parsed

    note = str(row.get("note") or "").strip()
    if not note or "毒破裂" not in note:
        return None

    # e.g. "...毒破裂時＋22"
    matches = list(re.finditer(r"毒破裂時[^。\n\r]*?[＋+]\s*([0-9]+(?:\.[0-9]+)?)", note))
    if matches:
        raw = matches[-1].group(1)
        if "." in raw:
            try:
                return float(raw)
            except ValueError:
                return None
        try:
            return int(raw)
        except ValueError:
            return None

    # Bloom variants that change hit result to knockdown/crumple/launch should
    # resolve to a down-state frame advantage instead of base numeric values.
    if re.search(r"毒破裂時[^。\n\r]*(?:膝崩れ|吹き飛び|ダウン|挙動変化)", note):
        return "D"

    return None


def dedupe_keep_order(values: list[str]) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for value in values:
        key = str(value or "").strip()
        if not key or key in seen:
            continue
        seen.add(key)
        out.append(key)
    return out


def parse_special_key_list(value: str) -> list[str]:
    text = str(value or "").strip()
    if not text:
        return []
    raw_parts = re.split(r"[|,/]", text)
    out: list[str] = []
    seen: set[str] = set()
    for raw in raw_parts:
        key = str(raw or "").strip().lower()
        key = re.sub(r"\s+", "", key)
        if not key or key == "-" or key == "none":
            continue
        if key in seen:
            continue
        seen.add(key)
        out.append(key)
    return out


def parse_bool_like(value: str) -> bool | None:
    text = str(value or "").strip().lower()
    if not text:
        return None
    if text in {"1", "true", "t", "yes", "y", "on"}:
        return True
    if text in {"0", "false", "f", "no", "n", "off"}:
        return False
    return None


def expand_level_keys(prefix: str, minimum: int, maximum: int) -> list[str]:
    if minimum <= 0 or maximum < minimum:
        return []
    return [f"{prefix}{value}" for value in range(minimum, maximum + 1)]


def parse_first_int_in_text(value: str) -> int | None:
    m = re.search(r"(\d+)", str(value or ""))
    if not m:
        return None
    try:
        return int(m.group(1))
    except ValueError:
        return None


def row_required_special_keys(character: str, row: dict[str, str]) -> list[str]:
    """
    Extract required special-state keys for move variants that share command tokens.
    This allows the calculator to pick the correct entry for install/drink/fuha routes.
    """
    explicit = parse_special_key_list(row.get("required_special_keys") or "")
    if explicit:
        return explicit

    name = str(row.get("move_name_jp") or "")
    note = str(row.get("note") or "")
    text = f"{name} {note}"
    keys: list[str] = []

    if character == "blanka":
        if "ライトニングビースト" in text or "SA2タイマー" in note:
            keys.append("sa2")

    if character == "guile":
        if "ソリッドパンチャー中" in text:
            keys.append("sa2")

    if character == "jamie":
        # e.g. （酔いLv2以上） / [酔いレベル4]
        level_match = re.search(r"(?:酔い(?:レベル|LV)?\s*([1-4]))\s*以上", name, re.IGNORECASE)
        if level_match:
            minimum = parse_first_int_in_text(level_match.group(1) or "")
            if minimum is not None:
                keys.extend(expand_level_keys("drunk", minimum, JAMIE_DRUNK_LEVEL_MAX))
        else:
            exact_level_match = re.search(r"(?:酔い(?:レベル|LV)?\s*([1-4]))", name, re.IGNORECASE)
            if exact_level_match:
                level = parse_first_int_in_text(exact_level_match.group(1) or "")
                if level is not None:
                    keys.append(f"drunk{level}")

        if not keys:
            note_level_match = re.search(
                r"酔い(?:レベル|LV)?\s*([1-4])\s*以上[^。\n\r]*発動可能",
                note,
                re.IGNORECASE,
            )
            if note_level_match:
                minimum = parse_first_int_in_text(note_level_match.group(1) or "")
                if minimum is not None:
                    keys.extend(expand_level_keys("drunk", minimum, JAMIE_DRUNK_LEVEL_MAX))

    if character == "juri":
        if "[チェーンコンボ]" in name or "チェーンコンボ" in name:
            keys.append("sa2")

        fuha_required = False
        if "[強化版]" in name:
            fuha_required = True
        elif "風破ストック" in text:
            # Requirement phrases ("stock available" / "stock >= N"), not gain text.
            if (
                re.search(r"風破ストック[^。\n\r]*(?:ある時|以上|発動可能)", text)
                and not re.search(r"風破ストック[^。\n\r]*増加", text)
            ):
                fuha_required = True

        if fuha_required:
            # "風破ストックがある時" implies stock >= 1.
            minimum = 1
            stock_count = re.search(r"風破ストック\s*([1-3])", text)
            if stock_count:
                parsed = parse_first_int_in_text(stock_count.group(1) or "")
                if parsed is not None:
                    minimum = max(1, min(parsed, JURI_FUHA_LEVEL_MAX))
            keys.extend(expand_level_keys("fuha", minimum, JURI_FUHA_LEVEL_MAX))

    return dedupe_keep_order(keys)


def row_consume_special_keys(row: dict[str, str]) -> list[str]:
    return parse_special_key_list(row.get("consume_special_keys") or "")


def row_gain_special_keys(row: dict[str, str]) -> list[str]:
    return parse_special_key_list(row.get("gain_special_keys") or "")



def row_variant_kind(row: dict[str, str], action_name: str) -> str:
    """Classify a variant without merging it into its base move.

    Extensions/follow-ups, perfect-timing (MAX/JUST/PERFECT), OD/EX,
    air, charge/hold and stance/install variants keep their own row,
    action id and frame data; this tag only makes the kind explicit so
    linking review and validation can tell a deliberate variant from a
    duplicate/misjoin. Empty string = plain/base move.
    """
    name = str(action_name or "").upper()
    tags: list[str] = []
    if _clean_field(row.get("followup_parent_move_name_jp")) or re.search(
        r"_(ADD|FOLLOW|EXT|TC|TUIKA|RE)(_|$)|_(2ND|SECOND|THIRD|FOURTH)(_|$)", name
    ):
        tags.append("extension")
    if re.search(r"_(MAX|MAXHIT|JUST|PERFECT)(_|$)|MAXIMAM", name):
        tags.append("perfect_timing")
    if re.search(r"_(OD|ODA|ODD|EX)(_|$)", name):
        tags.append("od")
    if re.search(r"_(AIR|JUMP)(_|$)|^ATK_[789]|AIR[A-Z]", name):
        tags.append("air")
    if re.search(r"_(HOLD|CHARGE|FULL|HALF)(_|$)|HHOLD|CHARGECHOP", name):
        tags.append("charge")
    if re.search(r"_(STANCE|INSTALL|STOCK\d*|POWERUP|LV\d+)(_|$)|JOSCHOOL|^ATK_S_|_22[HK](_|$)", name):
        tags.append("stance")
    variant_tag = _clean_field(row.get("variant_tag")).lower()
    if variant_tag and variant_tag not in tags:
        tags.append(variant_tag)
    return "|".join(tags)

def row_first_active_frame(row: dict[str, str]) -> int | float | None:
    startup = parse_first_positive_number(row.get("startup") or "")
    if startup is not None:
        return startup
    return parse_first_positive_number(row.get("active") or "")


def row_total_frames(row: dict[str, str]) -> int | float | None:
    startup_text = str(row.get("startup") or "").strip()
    recovery_text = str(row.get("recovery") or "").strip()
    startup = parse_first_positive_number(startup_text)
    recovery = parse_first_positive_number(recovery_text)
    recovery_for_total = recovery
    # Dual recovery notation is hit(block). For total-frame baseline, use block side.
    dual_paren = re.search(r"([0-9]+(?:\.[0-9]+)?)\s*[（(]\s*([0-9]+(?:\.[0-9]+)?)\s*[）)]", recovery_text)
    if dual_paren:
        parsed_block = parse_number(dual_paren.group(2))
        if parsed_block is not None:
            recovery_for_total = parsed_block
    else:
        dual_slash = re.search(r"([0-9]+(?:\.[0-9]+)?)\s*/\s*([0-9]+(?:\.[0-9]+)?)", recovery_text)
        if dual_slash:
            parsed_block = parse_number(dual_slash.group(2))
            if parsed_block is not None:
                recovery_for_total = parsed_block
    last_active = row_last_active_frame(row)

    # `全体 N` in recovery is the most reliable total-frame source.
    if recovery_for_total is not None and "全体" in recovery_text:
        return recovery_for_total
    # When active ranges are present, compute total from the last active frame.
    if last_active is not None and recovery_for_total is not None:
        return last_active + recovery_for_total
    if startup is not None and recovery_for_total is not None:
        return startup + recovery_for_total
    if recovery_for_total is not None:
        return recovery_for_total
    if last_active is not None:
        return last_active
    if startup is not None:
        return startup

    active = parse_first_positive_number(normalize_active_ranges_text(row.get("active") or ""))
    return active


def row_opponent_recovery_frame_from_move_start(
    row: dict[str, str],
    first_active_frame: int | float | None = None,
    mmdk_hitstun_first: int | float | None = None,
    mmdk_on_hit_adv: int | float | None = None,
    mmdk_hitstun_inclusive: bool = False,
) -> int | float | None:
    total = row_total_frames(row)
    first = first_active_frame if (first_active_frame is not None and first_active_frame > 0) else row_first_active_frame(row)
    remaining_after_hit = None
    if total is not None and first is not None and first > 0:
        remaining_after_hit = total - first + 1
        if remaining_after_hit <= 0:
            remaining_after_hit = None

    on_hit = parse_first_signed_number(row.get("on_hit") or "")
    # Prefer explicit frame-advantage values when present.
    if on_hit is not None:
        if remaining_after_hit is not None:
            value = remaining_after_hit + on_hit
            if value > 0:
                return value
            return remaining_after_hit
        if total is not None:
            value = total + on_hit
            if value > 0:
                return value
            return total

    if mmdk_on_hit_adv is not None and mmdk_on_hit_adv > 0:
        if remaining_after_hit is not None:
            value = remaining_after_hit + mmdk_on_hit_adv
            if value > 0:
                return value
            return remaining_after_hit
        return mmdk_on_hit_adv

    # Fall back to MMDK-derived values.
    if mmdk_hitstun_first is not None and mmdk_hitstun_first > 0:
        if mmdk_hitstun_inclusive and remaining_after_hit is not None and first is not None and first > 0:
            # Projectile-style KD+N values behave like on-hit advantage values.
            mmdk_on_hit = first + mmdk_hitstun_first
            value = remaining_after_hit + mmdk_on_hit
            if value > 0:
                return value
        return mmdk_hitstun_first

    if remaining_after_hit is not None:
        return remaining_after_hit
    return total


def normalize_token(token: str) -> str:
    value = str(token or "").strip()
    if not value:
        return ""
    value = (
        value.replace("\u00a0", " ")
        .replace("，", ",")
        .replace("、", ",")
        .replace("＋", "+")
    )
    value = re.sub(r"\s+", "", value)
    value = value.replace(",", "").replace("+", "")
    value = re.sub(r"(?i)throw", "投げ", value)
    return value.upper()


def expand_or_tokens(token: str) -> list[str]:
    source = str(token or "").strip()
    if not source:
        return []
    # e.g. "5or6LM" -> ["5LM", "6LM"], "214LHorMH" -> ["214LH", "214MH"]
    parts = [p for p in re.split(r"(?i)or", source) if p]
    if len(parts) <= 1:
        return [source]
    out = [parts[0]]
    for part in parts[1:]:
        if re.fullmatch(r"[A-Za-z]+", part):
            prefix = re.match(r"^(\d+)", parts[0])
            out.append((prefix.group(1) if prefix else "") + part)
        elif re.fullmatch(r"\d+", parts[0]):
            suffix = re.search(r"([A-Za-z]+)$", part)
            out[0] = parts[0] + (suffix.group(1) if suffix else "")
            out.append(part)
        else:
            out.append(part)
    return out


def expand_pipe_tokens(token: str) -> list[str]:
    source = str(token or "").strip()
    if not source:
        return []
    parts = [part.strip() for part in source.split("|") if part.strip()]
    if not parts:
        return []
    if len(parts) <= 1:
        return parts
    return parts


# Official Modern command for some plain normals is a chain sequence
# (Ingrid/Ryu crouch LP "2L-2L": pressing 2L alone executes crouch LK,
# so the second press is required for crouch LP; Ken "Lor2L-2L",
# Dhalsim "1L-2L", Blanka "AutoL-L", Lily standing LP "L-L"). The
# chain IS the input -- never collapse it to the last segment, that
# would instruct the wrong move. Hand-filled manual_modern_full
# shorthand ("2L") is upgraded to the official chain when evidence
# (tokens_modern / base_mapped_tokens_modern) carries it.
# Target/auto-combo and SA follow-up sequences keep their full
# hyphenated token as before.
PLAIN_NORMAL_ACTION_RE = re.compile(
    r"^ATK_[1-9](?:LP|MP|HP|LK|MK|HK)(?:_B|_C|\(\d+\))?$")
PLAIN_NORMAL_NAME_RE = re.compile(r"^(?:立ち|しゃがみ|ジャンプ)(?:弱|中|強)[PK]")
SIMPLE_PRESS_RE = re.compile(
    r"^(?:Auto|[1-9])?[LMH](?:or[1-9]?[LMH])?$", re.IGNORECASE)


def chain_sequence_token(token: str, *, action_name: str = "",
                         move_name: str = "", evidence: str = "") -> str:
    value = (token or "").strip()
    ev = (evidence or "").strip()
    if "-" not in ev:
        return value
    if not (PLAIN_NORMAL_ACTION_RE.match((action_name or "").strip())
            or PLAIN_NORMAL_NAME_RE.match((move_name or "").strip())):
        return value
    parts = [p.strip() for p in ev.split("-") if p.strip()]
    if len(parts) > 1 and all(SIMPLE_PRESS_RE.match(p) for p in parts) \
            and value in ("", parts[-1]):
        return ev
    return value


# Official-table token overrides: Capcom's 2026.12.17 Modern frame table
# lists Ken OD Hadoken as AutoSP and OD Jinrai Kick as 2AutoSP, but
# in-game (verified by takebe 2026-12-17) the SP/2SP swap applies to the
# OD versions too: SP = Jinrai / AutoSP = OD Jinrai, 2SP = Hadoken /
# 2AutoSP = OD Hadoken. The table's OD icons were not swapped with the
# base moves. Override at token collection so a future scrape carrying
# the same wrong icons cannot reintroduce it; if Capcom fixes the
# table, these prefixes simply stop matching and the exact tokens pass
# through unchanged. Keyed by (slug, JP move name) -> (wrong, right)
# token prefixes, applied to exact, manual and enriched sources alike.
OFFICIAL_TOKEN_OVERRIDES = {
    ("ken", "OD 波動拳"): ("AUTOSP", "2AUTOSP"),
    ("ken", "OD 迅雷脚"): ("2AUTOSP", "AUTOSP"),
}


def official_token_override(row: dict[str, str], token: str) -> str:
    slug = canonical_character_slug(row.get("character_slug") or "")
    names = {
        str(row.get("move_name_jp") or "").strip(),
        str(row.get("frame_link_move_name_jp") or "").strip(),
    }
    for name in names:
        wrong, right = OFFICIAL_TOKEN_OVERRIDES.get((slug, name), (None, None))
        if wrong and token.upper().startswith(wrong):
            return right + token[len(wrong):]
    return token


def collect_row_tokens_with_variant(row: dict[str, str], target_control: str) -> list[tuple[str, str]]:
    control = str(target_control or "").strip().lower()
    if control not in {"classic", "modern"}:
        return []

    sources: list[tuple[str, str]] = []
    has_frame_columns = (
        "manual_classic" in row
        or "manual_modern_full" in row
        or "manual_modern_short" in row
        or "tokens_classic" in row
        or "tokens_modern" in row
    )
    if has_frame_columns:
        row_control = str(row.get("control_type") or "").strip().lower()
        # Exact frame-table tokens supersede manual columns: manual values
        # go stale on control remaps (Ken Modern M: st.MK -> st.MP in
        # 2026.12.17, manual stayed AutoM and calc resolved M to the old
        # MK target combo). Manual is fallback only when exact is empty.
        if control == "classic":
            exact = row.get("tokens_classic") or ""
            sources.append((exact or row.get("manual_classic") or "", "classic"))
        else:
            exact = row.get("tokens_modern") or ""
            if exact:
                short = str(row.get("manual_modern_short") or "").strip()
                # Direction-SP shortcut is derived from the exact token,
                # never trusted from manual_short: stale manual aliases
                # shadow other moves (Ken H Hadoken exact 3SP with manual
                # SP stole neutral SP from M Jinrai; M Jinrai exact
                # 5SP236M with manual 2SP stole 2SP from M Hadoken).
                # Exact may concatenate shortcut+full command
                # (5SP236M, 6SP623M, 2AutoSP236AnyAny); the standalone
                # shortcut is its SP prefix, 5 = neutral (5SP -> SP).
                # Standalone AUTO exact is exempt: it can be an upstream
                # derivation error the manual corrects (JP Stribog exact
                # 1AutoSP, manual 1SP). Non-SP manual shortcuts (Marisa
                # 214M / 4SP, hold variants) are kept as-is.
                sp_prefix = re.match(
                    r"^(5or6HSP|5or6SP|[1-9]AutoSP|[1-9]HSP|[1-9]SP"
                    r"|AutoSP|HSP|SP)(?=$|\d|Any|-)",
                    exact.strip(),
                    re.IGNORECASE,
                )
                if sp_prefix:
                    prefix = sp_prefix.group(1).upper()
                    suffix = exact.strip()[sp_prefix.end():]
                    if suffix or "AUTO" not in prefix:
                        derived_short = {"5SP": "SP", "5AUTOSP": "AUTOSP"}.get(
                            prefix, prefix
                        )
                        short_norm = re.sub(r"\s+", "", short).upper()
                        # Hyphenated exact is a sequence (Jamie OD
                        # AutoSP-SP...): manual_short is the follow-up
                        # press, not the first shortcut; keep it.
                        if not short or (
                            not suffix.startswith("-")
                            and short_norm not in {derived_short, prefix}
                            and re.fullmatch(
                                r"(?:[1-9](?:OR[1-9])?)?(?:AUTO)?H?SP",
                                short_norm,
                            )
                        ):
                            short = derived_short
                variant = "modern_short" if short and exact.strip() == short else "modern_full"
                sources.append((exact, variant))
                if short and short != exact.strip():
                    sources.append((short, "modern_short"))
                # Glued exact (shortcut+full command, e.g. Yasmine SA3
                # 2HSP236236H) must also emit the suffix as the usual
                # command token: calc users enter 236236H, and the
                # manual column may be stale (Yasmine SA3 manual
                # 236236L, CA manual 214214H from the old table).
                exact_suffix = ""
                suffix_clean = False
                if sp_prefix:
                    exact_suffix = exact.strip()[sp_prefix.end():]
                    # Only a clean motion+button suffix is the usual
                    # command. Garbled concatenations (Ingrid flare
                    # 214M3SP214H, Yasmine OD 2AnyAny2Any) are not
                    # entered tokens; their manual token stays.
                    suffix_clean = bool(re.fullmatch(
                        r"\d{2,6}(?:AnyAny|Any|[LMH])",
                        exact_suffix, re.IGNORECASE))
                    if suffix_clean:
                        sources.append((exact_suffix, "modern_full"))
                # Keep a manual usual-command token when exact carries
                # only the shortcut; plain Auto/button manuals are the
                # stale-remap class and stay dropped. When exact
                # already carries a clean full command as suffix, a
                # differing manual is stale and stays dropped too --
                # except hold variants (236L Hold), which extend the
                # suffix and are real entered tokens.
                manual_full = str(row.get("manual_modern_full") or "").strip()
                manual_norm = re.sub(r"\s+", "", manual_full).upper()
                # Generic-Any manual is stale when exact already pins a
                # specific button on the same motion (Ryu Denjin
                # Hashogeki exact 214H, manual 214Any: 214L/M must not
                # resolve to the H-only Denjin version). Hold manuals
                # extend the exact token and are kept by the check below.
                exact_specific = re.fullmatch(
                    r"(\d{2,6})[LMH]", exact.strip(), re.IGNORECASE)
                generic_any_manual = bool(
                    exact_specific
                    and manual_norm == exact_specific.group(1) + "ANY")
                if manual_full and manual_full != exact.strip() \
                        and manual_norm != exact_suffix.upper() \
                        and not generic_any_manual \
                        and (not suffix_clean
                             or manual_norm.startswith(exact_suffix.upper())) \
                        and re.search(r"\d|SP|Any", manual_full):
                    sources.append((manual_full, "modern_full"))
            else:
                sources.extend([
                    (row.get("manual_modern_full") or "", "modern_full"),
                    (row.get("manual_modern_short") or "", "modern_short"),
                ])
        if row_control not in {"classic", "modern"}:
            return []
    elif control == "classic":
        sources.append((row.get("manual_tokens") or "", "classic"))
    else:
        sources.extend([
            (row.get("modern_full") or "", "modern_full"),
            (row.get("modern_short") or "", "modern_short"),
        ])

    out: list[tuple[str, str]] = []
    seen: dict[str, str] = {}
    for source, variant in sources:
        for alt in parse_alternatives(source):
            for expanded in expand_or_tokens(alt):
                for piped in expand_pipe_tokens(expanded):
                    if control == "modern":
                        piped = official_token_override(row, piped)
                    piped = chain_sequence_token(
                        piped,
                        action_name=(row.get("action_name")
                                     or row.get("mmdk_action_name") or ""),
                        move_name=row.get("move_name_jp") or "",
                        evidence=(row.get("tokens_modern")
                                  or row.get("base_mapped_tokens_modern")
                                  or ""))
                    key = normalize_token(piped)
                    if not key or key == "|":
                        continue
                    # Hyphenated target/chain sequences (Ken M-M, Ingrid
                    # 2L-2L) are entered as separate presses in calc, so
                    # also emit the last segment as this entry's step
                    # token; followup scoring picks it on the repeat.
                    keys = [key]
                    if "-" in key:
                        last = normalize_token(key.rsplit("-", 1)[-1])
                        if last and last != key:
                            keys.append(last)
                    for k in keys:
                        if k in seen:
                            continue
                        seen[k] = variant
                        out.append((k, variant))

    return out


def collect_row_tokens(row: dict[str, str], target_control: str) -> list[str]:
    return [token for token, _ in collect_row_tokens_with_variant(row, target_control)]


def merge_token_items(
    primary: list[tuple[str, str]],
    frame_ref_row: dict[str, str] | None,
    target_control: str,
    stats: dict[str, int] | None = None,
    dropped_examples: list[str] | None = None,
    context: str = "",
) -> list[tuple[str, str]]:
    if not frame_ref_row:
        return primary

    frame_items = collect_row_tokens_with_variant(frame_ref_row, target_control)
    if not frame_items:
        return primary

    frame_variants = {variant for _, variant in frame_items}
    out: list[tuple[str, str]] = []
    seen: set[str] = set()

    # Frame rows are authoritative for Modern shortcut/full-command token assignment.
    # This prevents stale MMDK-only shortcut labels from shadowing current frame data.
    for tok, variant in frame_items:
        if tok in seen:
            continue
        seen.add(tok)
        out.append((tok, variant))

    for tok, variant in primary:
        if tok in seen:
            continue
        if str(target_control or "").strip().lower() == "modern" and frame_items:
            # Keep a primary full command when the frame row only carries
            # the shortcut; otherwise the usual command token is lost.
            if variant == "modern_full" and frame_variants <= {"modern_short"}:
                if stats is not None:
                    stats["modern_primary_full_kept_frame_short_only"] = (
                        stats.get("modern_primary_full_kept_frame_short_only", 0) + 1
                    )
            else:
                if stats is not None:
                    stats["modern_primary_token_dropped"] = (
                        stats.get("modern_primary_token_dropped", 0) + 1
                    )
                if dropped_examples is not None and len(dropped_examples) < 20:
                    dropped_examples.append(f"{context} {tok}({variant})")
                continue
        seen.add(tok)
        out.append((tok, variant))

    return out


def row_controls_to_emit(row: dict[str, str]) -> list[str]:
    out: list[str] = []
    row_control = str(row.get("control_type") or "").strip().lower()
    if row_control in {"classic", "modern"}:
        out.append(row_control)

    if _clean_field(row.get("manual_classic")) or _clean_field(row.get("manual_tokens")):
        out.append("classic")

    if (
        _clean_field(row.get("manual_modern_full"))
        or _clean_field(row.get("manual_modern_short"))
        or _clean_field(row.get("modern_full"))
        or _clean_field(row.get("modern_short"))
    ):
        out.append("modern")

    return dedupe_keep_order(out)


def parse_action_id_from_row(row: dict[str, str]) -> int | None:
    # Comma list ("955,956") is several ids; parse_number would strip the
    # comma and invent a giant id. First id is primary, rest go to
    # mmdk_action_ids (parse_all_action_ids_from_row).
    ids = parse_all_action_ids_from_row(row)
    return ids[0] if ids else None


def parse_all_action_ids_from_row(row: dict[str, str]) -> list[int]:
    """Parse all action IDs from a possibly comma-separated mmdk_action_id field."""
    raw = str(row.get("mmdk_action_id") or row.get("action_id") or "").strip()
    if not raw:
        return []
    ids: list[int] = []
    for part in re.split(r"[,\s]+", raw):
        v = parse_number(part)
        if isinstance(v, (int, float)) and int(v) > 0:
            ids.append(int(v))
    return ids


def merged_row_prefer_non_empty(primary: dict[str, str] | None, fallback: dict[str, str] | None) -> dict[str, str]:
    out: dict[str, str] = dict(fallback or {})
    for row in (primary or {},):
        for key, value in row.items():
            if value is None:
                continue
            text = str(value)
            if text.strip() in ("", "|"):
                continue
            out[key] = text
    return out


def resolve_row_move_name(row: dict[str, str], frame_ref_row: dict[str, str] | None = None) -> str:
    if frame_ref_row is not None:
        frame_name = _clean_field(frame_ref_row.get("move_name_jp"))
        if frame_name:
            return frame_name

    for key in ("frame_link_move_name_jp", "move_name_jp"):
        value = _clean_field(row.get(key))
        if value:
            return value

    candidate_moves = _clean_field(row.get("candidate_moves"))
    if candidate_moves:
        first = _clean_field(candidate_moves.split("|")[0])
        if first:
            return first

    action_name = _clean_field(row.get("action_name") or row.get("mmdk_action_name"))
    if action_name:
        return action_name

    return ""


def row_is_jump_move(row: dict[str, str], move_name: str, action_name: str) -> bool:
    text = " ".join(
        str(value or "")
        for value in (
            move_name,
            action_name,
            row.get("playerdata_action_name"),
            row.get("playerdata_mot_name"),
            row.get("manual_tokens"),
            row.get("modern_full"),
            row.get("modern_short"),
        )
    )
    return bool(
        "ジャンプ" in text
        or re.search(r"(?:^|[_\s])Air(?:$|[_\s(])", text, re.IGNORECASE)
        or re.search(r"\bJump\b", text, re.IGNORECASE)
    )


def row_is_parry_move(row: dict[str, str], move_name: str, action_name: str) -> bool:
    text = " ".join(
        str(value or "")
        for value in (
            move_name,
            action_name,
            row.get("playerdata_action_name"),
            row.get("playerdata_mot_name"),
        )
    )
    return "パリィ" in text or "PAR" in text.upper() or action_name.upper().startswith("DPA_")


def load_db_move_mmdk_links() -> dict[tuple[str, str], list[tuple[int, str]]]:
    """Load authoritative frame move -> MMDK action links from the moveset DB."""
    if not MOVESET_DB.exists():
        return {}

    out: dict[tuple[str, str], list[tuple[int, str]]] = defaultdict(list)
    con = sqlite3.connect(str(MOVESET_DB))
    try:
        cur = con.cursor()
        cur.execute(
            """
            SELECT map.character_slug, m.name_jp, map.action_id, map.action_name
            FROM move_mmdk_map map
            JOIN moves m ON m.id = map.move_id
            WHERE map.action_id IS NOT NULL
            """
        )
        for character_raw, move_name_raw, action_id_raw, action_name_raw in cur.fetchall():
            character = canonical_character_slug(character_raw or "")
            move_name = str(move_name_raw or "").strip()
            action_id = parse_first_int_in_text(str(action_id_raw or ""))
            if not character or not move_name or action_id is None:
                continue
            item = (int(action_id), str(action_name_raw or "").strip())
            key = (character, move_name)
            if item not in out[key]:
                out[key].append(item)
    finally:
        con.close()
    return out


def attach_db_mmdk_links_to_frame_rows(frame_rows: list[dict[str, str]]) -> list[dict[str, str]]:
    """
    Frame CSV contains frame values; move_mmdk_map contains the action links.
    Merge only link metadata so calc export can use the already-reviewed DB mapping.
    """
    db_links = load_db_move_mmdk_links()
    if not db_links:
        return frame_rows

    out: list[dict[str, str]] = []
    for row in frame_rows:
        if str(row.get("mmdk_action_id") or row.get("action_id") or "").strip():
            out.append(row)
            continue

        character = canonical_character_slug(row.get("character_slug") or "")
        move_name = str(row.get("move_name_jp") or "").strip()
        links = db_links.get((character, move_name), [])
        if not links:
            out.append(row)
            continue

        linked = dict(row)
        linked["mmdk_action_id"] = ",".join(str(action_id) for action_id, _ in links)
        linked["mmdk_action_name"] = "|".join(action_name for _, action_name in links if action_name)
        out.append(linked)
    return out


def build_frame_reference_index(
    frame_rows: list[dict[str, str]],
) -> tuple[dict[tuple[str, str, int], list[dict[str, str]]], dict[tuple[str, int], list[dict[str, str]]]]:
    by_control: dict[tuple[str, str, int], list[dict[str, str]]] = defaultdict(list)
    by_any_control: dict[tuple[str, int], list[dict[str, str]]] = defaultdict(list)
    for row in frame_rows:
        character = canonical_character_slug(row.get("character_slug") or "")
        control = str(row.get("control_type") or "").strip().lower()
        if not character or control not in {"classic", "modern"}:
            continue
        all_ids = parse_all_action_ids_from_row(row)
        if not all_ids:
            continue
        for action_id in all_ids:
            # Several frame rows can claim one action id (a wrong DB
            # link, e.g. Terry crouch MP claiming Crack Shoot
            # 955-958): keep all, choose by token/name at lookup.
            if row not in by_control[(character, control, action_id)]:
                by_control[(character, control, action_id)].append(row)
            if row not in by_any_control[(character, action_id)]:
                by_any_control[(character, action_id)].append(row)
    return by_control, by_any_control


def frame_row_score(row: dict[str, str] | None) -> int:
    if not row:
        return 0
    score = 0
    for key in ("startup", "active", "recovery", "on_hit", "on_block", "damage"):
        value = str(row.get(key) or "").strip()
        if value and value != "|":
            score += 1
    return score


def build_frame_token_index(
    frame_rows: list[dict[str, str]],
) -> dict[tuple[str, str, str], list[dict[str, str]]]:
    """Fallback frame lookup by input token.

    The action-ID join misses moves whose DB link is absent (combined-input
    variants especially). The frame CSV itself carries the tokens, so index
    those too and let the exporter fall back to the best-filled row.
    """
    index: dict[tuple[str, str, str], list[dict[str, str]]] = {}
    for row in frame_rows:
        character = canonical_character_slug(row.get("character_slug") or "")
        control = str(row.get("control_type") or "").strip().lower()
        if not character or control not in {"classic", "modern"}:
            continue
        tokens = [token for token, _ in collect_row_tokens_with_variant(row, control)]
        token_fields = ("tokens_for_mode", "tokens_norm_for_mode", "tokens_classic") if control == "classic" else ("tokens_for_mode", "tokens_norm_for_mode", "tokens_modern")
        for field in token_fields:
            for alt in parse_alternatives(str(row.get(field) or "")):
                for expanded in expand_or_tokens(alt):
                    for piped in expand_pipe_tokens(expanded):
                        key = normalize_token(piped)
                        if key and key not in tokens:
                            tokens.append(key)
        for token in tokens:
            bucket = index.setdefault((character, control, token), [])
            if row not in bucket:
                bucket.append(row)
    return index


def find_frame_token_row(
    index: dict[tuple[str, str, str], list[dict[str, str]]],
    *,
    character: str,
    control: str,
    tokens: list[str],
    names: list[str] | None = None,
) -> dict[str, str] | None:
    candidates: list[dict[str, str]] = []
    # Combined OD inputs (214MPHP) have no frame row of their own;
    # the OD row is keyed 214PP. Normalize combined pairs to PP/KK.
    lookup_tokens = list(tokens)
    for token in tokens:
        combined = re.sub(r"(LPMP|LPHP|MPHP)$", "PP", token)
        combined = re.sub(r"(LKMK|LKHK|MKHK)$", "KK", combined)
        if combined != token and combined not in lookup_tokens:
            lookup_tokens.append(combined)
    for token in lookup_tokens:
        for row in index.get((character, control, token), []):
            if row not in candidates:
                candidates.append(row)
    if not candidates:
        return None
    # Same token can be several moves (e.g. Juri 236LK normal vs enhanced,
    # -8 vs -3 on block). Prefer a name match; otherwise accept only when
    # every candidate agrees on startup/on_block, never guess between them.
    wanted = {name.strip() for name in (names or []) if name and name.strip()}
    named = [row for row in candidates if str(row.get("move_name_jp") or "").strip() in wanted]
    # Direction variants (Ingrid Sun Banish 4/2/6AnyAnyAny) share the
    # normalized token list; the row whose primary token matches the
    # queried token exactly is the right direction, even when its
    # frame fields are empty (score 0) and siblings are filled.
    def primary_tokens(row: dict[str, str]) -> set[str]:
        fields = ("manual_modern_full", "manual_classic", "tokens_for_mode")
        return {normalize_token(str(row.get(f) or "")) for f in fields} - {""}
    exact = [row for row in candidates if primary_tokens(row) & set(tokens)]
    pool = named or exact or candidates
    if not named and not exact:
        # Jump variants share the ground token with empty on_block; they must
        # not veto the ground move's data.
        filled = [row for row in pool if str(row.get("on_block") or "").strip() not in ("", "|")]
        if filled:
            pool = filled
    signatures = {
        (str(row.get("startup") or "").strip(), str(row.get("on_block") or "").strip())
        for row in pool
    }
    if len(signatures) > 1 and not named and not exact:
        on_blocks = []
        for row in pool:
            try:
                on_blocks.append(int(str(row.get("on_block") or "").strip()))
            except ValueError:
                pass
        # Near-identical variants (normal vs enhanced -11/-10) are a safe
        # best guess; wide disagreement (normal vs enhanced -8/-3) is not.
        if not on_blocks or max(on_blocks) - min(on_blocks) > 2:
            return None
    return max(pool, key=frame_row_score)


def find_frame_reference_row(
    by_control: dict[tuple[str, str, int], list[dict[str, str]]],
    by_any_control: dict[tuple[str, int], list[dict[str, str]]],
    *,
    character: str,
    control: str,
    action_id: int | None,
    tokens: list[str] | None = None,
    names: list[str] | None = None,
) -> dict[str, str] | None:
    if action_id is None:
        return None
    candidates = by_control.get((character, control, action_id), [])
    if not candidates:
        candidates = by_any_control.get((character, action_id), [])
        for preferred in ("classic", "modern"):
            preferred_rows = [
                row for row in candidates
                if str(row.get("control_type") or "").strip().lower() == preferred
            ]
            if preferred_rows:
                candidates = preferred_rows
                break
    if not candidates:
        return None
    if len(candidates) == 1:
        return candidates[0]
    # Multiple frame rows claim this action id: the row whose own
    # input tokens match the enriched row's tokens wins (Terry
    # Crack Shoot 214LK over crouch MP 2MP claiming 955), then a
    # name match, then the best-filled row.
    wanted_tokens = {normalize_token(t) for t in (tokens or []) if t}
    if wanted_tokens:
        token_match = [
            row for row in candidates
            if wanted_tokens & {t for t, _ in collect_row_tokens_with_variant(row, control)}
        ]
        if token_match:
            return max(token_match, key=frame_row_score)
    wanted_names = {n.strip() for n in (names or []) if n and n.strip()}
    name_match = [
        row for row in candidates
        if str(row.get("move_name_jp") or "").strip() in wanted_names
    ]
    if name_match:
        return max(name_match, key=frame_row_score)
    return max(candidates, key=frame_row_score)


def character_frame_completeness(character_payload: object) -> int:
    """Score how much frame-table data a generated character payload contains."""
    if not isinstance(character_payload, dict):
        return 0
    score = 0
    for control_payload in character_payload.values():
        if not isinstance(control_payload, dict):
            continue
        for entries in control_payload.values():
            if not isinstance(entries, list):
                continue
            for entry in entries:
                if not isinstance(entry, dict):
                    continue
                for key in (
                    "damage",
                    "startup",
                    "active",
                    "recovery",
                    "on_hit",
                    "on_block",
                    "first_active_frame",
                    "total_frames",
                ):
                    value = entry.get(key)
                    if value is not None and str(value).strip() != "":
                        score += 1
    return score


def preserve_richer_existing_characters(
    generated: dict[str, dict[str, dict[str, list[dict[str, object]]]]],
) -> tuple[dict[str, dict[str, dict[str, list[dict[str, object]]]]], dict[str, object]]:
    """
    The calc exporter can be run while only one character is being refreshed.
    Keep existing richer character payloads so a partial/incomplete source CSV
    cannot erase already-working frame data for unrelated characters.
    """
    if not OUT_JSON.exists():
        return generated, {}
    try:
        existing_payload = json.loads(OUT_JSON.read_text(encoding="utf-8"))
    except Exception as exc:
        raise SystemExit(
            f"FAIL: existing index corrupt, not overwriting: {OUT_JSON}: {exc}"
        ) from exc

    existing_characters = existing_payload.get("characters")
    if not isinstance(existing_characters, dict):
        raise SystemExit(
            f"FAIL: existing index has no characters object, not overwriting: {OUT_JSON}"
        )

    merged: dict[str, dict[str, dict[str, list[dict[str, object]]]]] = dict(generated)
    preserved_stale: list[str] = []
    for character, existing_character in existing_characters.items():
        generated_character = merged.get(character)
        if generated_character is None:
            merged[character] = existing_character
            preserved_stale.append(character)
    if preserved_stale:
        print(
            "WARN preserving stale character(s) absent from generated data "
            f"(kept from existing index): {', '.join(sorted(preserved_stale))}"
        )

    existing_width_profile = existing_payload.get("character_width_profile_vs")
    if not isinstance(existing_width_profile, dict):
        existing_width_profile = {}
    return merged, existing_width_profile


def action_name_aliases(action_name: str) -> list[str]:
    """Capture phase variants of a linked action name.

    Replay captures record phase actions (SPA_SP1_NGA grab phase,
    SPA_SP0_H_OD, *_START/_TURNEND) whose ids/names are not the
    linked row. Emitting aliases lets the replay join those phases
    to the official move name instead of leaking raw codes
    ("Sp1 Nga", "Sp5"). Strength suffixes are kept, so a weak
    phase never joins the strong row.
    """
    import re as _re

    name = _re.sub(r"\(\d+\)$", "", str(action_name or "").strip())
    if not name:
        return []
    # Capture phases may drop the ATK_ prefix and/or strength
    # (Terry ATK_SPA_SP1_L_START / ATK_SPA_SP2_M captured as
    # ATK_SPA_SP1_END / SPA_SP2_M): emit every intermediate form
    # from iteratively stripping phase, EX/OD and strength
    # suffixes, with and without ATK_.
    phase = r"_(SP_Attack|Attack|Stock\d+|START|END|HIT|LAND|Landing|Loop|TURNEND|OUT|IN|BOM|ATE|GUARD|MISS|WTM|DAGEKI|MOVE|AIR|Faint|Tama|Idle|Parry|turn|FALL|EX|OD|NGA|NGD|NGS|MAX)(_.*)?$"
    variants = set()
    # Grab phases: SPA_SP1_NGA/_NGD join both the _NGS form and the bare
    # base SPA_SP1 (capture may record any of them).
    seeds = {
        name,
        _re.sub(r"_(NGA|NGD)(_|$)", r"_NGS\2", name),
        _re.sub(r"_(NGA|NGD)(_|$)", r"\2", name),
    }
    for seed in seeds:
        cur = seed
        while cur:
            variants.add(cur)
            variants.add(_re.sub(r"^ATK_", "", cur))
            nxt = _re.sub(phase, "", cur, flags=_re.I)
            if nxt == cur:
                nxt = _re.sub(r"_(L|M|H)$", "", cur)
            if nxt == cur:
                break
            cur = nxt
    return sorted(v for v in variants if v and v != name)


def move_name_hint(row: dict[str, str]) -> str:
    return (
        _clean_field(row.get("frame_link_move_name_jp"))
        or _clean_field(row.get("move_name_jp"))
        or "?"
    )


def collect_action_aliases(
    action_name: str, row: dict[str, str], extra_names: list[str] | None = None
) -> list[str]:
    """Aliases from the action name plus enriched identity columns."""
    sources: list[str] = []
    for raw in (
        action_name,
        row.get("action_base"),
        row.get("base_mapped_action_names"),
        row.get("playerdata_action_name"),
        *(extra_names or []),
    ):
        for part in re.split(r"[|/,;]", str(raw or "")):
            part = part.strip()
            if part and part != "|" and part not in sources:
                sources.append(part)
    aliases: set[str] = set()
    for source in sources:
        if source != action_name:
            aliases.add(source)
        aliases.update(action_name_aliases(source))
    aliases.discard(action_name)
    aliases.discard("")
    return sorted(aliases)


# Characters whose (Lv1)/(Lv2)/(Lv3) frame rows are hold-charge levels,
# so plain HOLD aliases Lv2 (see emit_hold_level_frame_entries).
# Ingrid's Lv rows are stock counts and must not get a HOLD alias.
HOLD_LEVEL_ALIAS_CHARACTERS = frozenset({"ed", "gouki_akuma", "cviper"})


def emit_hold_level_frame_entries(bucket, frame_rows, en_move_names, modern_sp_only, stats) -> None:
    """Emit Lv2/Lv3 hold/charge variants the enriched rows collapse.

    Enriched action rows are per MMDK action: Ed's Psycho Flicker Loop
    row candidates Lv1|Lv2|Lv3, so only the Lv1 frame row is ever
    joined and Lv2/Lv3 (1000/1200) never reach the index; the HOLD
    token instead lands on a raw Shoot/OD action. The frame table is
    authoritative for these levels, so for every (Lv2)/(Lv3) frame row
    with no same-named entry, clone the Lv1 sibling entry under
    <sibling token>HOLD2/HOLD3 with the LvN frame values. MMDK damage
    fields are cleared: they describe the Lv1 action and calc is
    MMDK-first, so keeping them would shadow the LvN frame damage.

    User naming (takebe): there is no plain-Hold level. For hold-charge
    Lv families, plain <token>HOLD and <token>HOLD2 both mean Lv2 and
    <token>HOLD3 is Lv3/max, so Lv2 clones are also emitted under
    <token>HOLD. The alias wins over raw entries already sitting on
    these synthesized tokens (Ed 236LKHOLD was an OD-labeled Shoot_L
    at Lv1 damage): the first clone for a token replaces its list.
    Ingrid is excluded: her (LvN) rows are stock levels, not hold
    charge, and modern SA2 already uses a real 214214MHold token.
    """
    existing: dict[tuple[str, str], set[str]] = defaultdict(set)
    for character, controls in bucket.items():
        for control, token_map in controls.items():
            for entries in token_map.values():
                for entry in entries:
                    existing[(character, control)].add(
                        str(entry.get("move_name_jp") or "")
                    )
    alias_cleared: set[tuple[str, str, str]] = set()
    for row in frame_rows:
        character = canonical_character_slug(row.get("character_slug") or "")
        control = str(row.get("control_type") or "").strip().lower()
        move_name = _clean_field(row.get("move_name_jp"))
        level_match = re.search(r"\(Lv([23])\)\s*$", move_name)
        if not character or control not in {"classic", "modern"} or not level_match:
            continue
        if move_name in existing[(character, control)]:
            continue
        sibling_name = re.sub(r"\(Lv[23]\)\s*$", "(Lv1)", move_name)
        siblings: list[tuple[str, dict[str, object]]] = []
        for token, entries in bucket[character][control].items():
            if "HOLD" in token:
                continue
            for entry in entries:
                if str(entry.get("move_name_jp") or "") == sibling_name:
                    siblings.append((token, entry))
        if not siblings:
            stats["hold_level_no_sibling"] = stats.get("hold_level_no_sibling", 0) + 1
            continue
        for token, sibling in siblings:
            entry = json.loads(json.dumps(sibling))
            entry["move_name_jp"] = move_name
            entry["move_name_en"] = lookup_en_move_name(
                en_move_names, character, control, move_name
            )
            entry["modern_sp_only"] = (character, move_name) in modern_sp_only
            entry["damage"] = parse_damage_for_token_variant(
                str(row.get("damage") or ""),
                str(sibling.get("input_token_variant") or ""),
                control,
            )
            for key in (
                "combo_scale", "startup", "active", "recovery", "on_hit",
                "on_block", "cancel", "attribute", "note",
            ):
                entry[key] = _clean_field(row.get(key))
            entry["drive_gain"] = parse_number(row.get("drive_gain") or "")
            entry["drive_loss_guard"] = parse_number(row.get("drive_loss_guard") or "")
            entry["drive_loss_punish"] = parse_number(row.get("drive_loss_punish") or "")
            entry["sa_gain"] = parse_number(row.get("sa_gain") or "")
            entry["first_active_frame"] = row_first_active_frame(row)
            entry["total_frames"] = row_total_frames(row)
            entry["opponent_recovery_frame"] = (
                row_opponent_recovery_frame_from_move_start(row)
            )
            for key in list(entry.keys()):
                if key.startswith("mmdk_") and (
                    "damage" in key or "hit" in key or "scaling" in key
                ):
                    entry[key] = None
            entry.pop("mmdk_hits", None)
            kinds = [
                part for part in str(entry.get("variant_kind") or "").split("|")
                if part
            ]
            if "charge" not in kinds:
                kinds.append("charge")
            entry["variant_kind"] = "|".join(kinds)
            hold_tokens = [f"{token}HOLD{level_match.group(1)}"]
            if (
                level_match.group(1) == "2"
                and character in HOLD_LEVEL_ALIAS_CHARACTERS
            ):
                hold_tokens.append(f"{token}HOLD")
            for index, hold_token in enumerate(hold_tokens):
                token_key = (character, control, hold_token)
                if (
                    character in HOLD_LEVEL_ALIAS_CHARACTERS
                    and token_key not in alias_cleared
                ):
                    replaced = len(
                        bucket[character][control].get(hold_token) or []
                    )
                    if replaced:
                        stats["hold_level_alias_replaced"] = (
                            stats.get("hold_level_alias_replaced", 0) + replaced
                        )
                    bucket[character][control][hold_token] = []
                    alias_cleared.add(token_key)
                bucket[character][control][hold_token].append(
                    entry if index == 0 else json.loads(json.dumps(entry))
                )
                stat_key = (
                    "hold_level_emitted"
                    if index == 0
                    else "hold_level_alias_emitted"
                )
                stats[stat_key] = stats.get(stat_key, 0) + 1
        existing[(character, control)].add(move_name)

# 2026-12-17 patch: Ken SA3/CA Shinryu Reppa startup is 2F (not the
# frame table's 7F) when cancelled directly from Jinrai Kick's first
# hit; Capcom's frame table omits the conditional. The game uses
# distinct start action IDs for this route: 1221-1223
# SAA_SHINRYUREPPA_START, vs normal starts 1215-1217 (training capture
# combos_ken_20261218_000601.json: Jinrai 921 -> 1221 -> 1224 CA
# branch, so the IDs are the shared SA3/CA start; cancelling from a
# Jinrai follow-up uses the normal 1216 start). MMDK PlayerData /
# enriched rows still carry pre-patch naming for these IDs
# (1221 SAA_3_SINRYU_END(3), 1222 CAA_SHINRYUREPPA,
# 1223 CAD_SHINRYUREPPA, all tokenless phases), so there is no row to
# link: clone the base SA3 entry per ID/control/token instead, like
# the hold-level clones above. Selection in calc is by
# followup_parent_move_name_jp (direct Jinrai first hit only; OD
# Jinrai excluded, unverified), and the followup-parent sort puts
# clones after the base row. Active/recovery/total stay identical:
# the capture start phase is 103F, same as a normal SA3 start, so
# only startup/first-active change. Reason recorded in
# PIPELINE_CHECKS.md (Variants).
KEN_JINRAI_CANCEL_SA3_ACTION_IDS = (1221, 1222, 1223)
KEN_JINRAI_CANCEL_SA3_TOKENS = frozenset(
    {"236236P", "236236H", "2HSP", "2HSP236236H"}
)


def emit_ken_jinrai_cancel_sa3_entries(bucket, stats) -> None:
    """Emit Jinrai-cancel SA3/CA variant clones (startup 2F).

    One clone per (control, token, action ID); tokens are the ones
    the base SA3 entry already occupies (classic 236236P; modern
    236236H, 2HSP and the glued 2HSP236236H). Guard is token + base
    name, not the base action ID, so a future MMDK dump that renames
    the normal starts to the capture IDs (1215-1217) keeps working.
    """
    emitted = 0
    found_base = False
    for control, token_map in bucket.get("ken", {}).items():
        for token, entries in list(token_map.items()):
            if token not in KEN_JINRAI_CANCEL_SA3_TOKENS:
                continue
            base = next(
                (
                    entry
                    for entry in entries
                    if str(entry.get("move_name_jp") or "") == "SA3 神龍烈破"
                    and str(entry.get("variant_kind") or "") != "jinrai_cancel"
                ),
                None,
            )
            if base is None:
                continue
            found_base = True
            present_ids = {
                entry.get("mmdk_action_id") for entry in entries
            }
            for variant_id in KEN_JINRAI_CANCEL_SA3_ACTION_IDS:
                if variant_id in present_ids:
                    continue
                entry = json.loads(json.dumps(base))
                entry["move_name_jp"] = "SA3 神龍烈破（迅雷脚キャンセル）"
                entry["move_name_en"] = (
                    "SA3 Shinryu Reppa (Jinrai Kick Cancel)"
                )
                entry["startup"] = "2"
                entry["first_active_frame"] = 2
                entry["followup_parent_move_name_jp"] = (
                    "弱迅雷脚|中迅雷脚|強迅雷脚"
                )
                entry["variant_kind"] = "jinrai_cancel"
                entry["mmdk_action_id"] = variant_id
                entry["mmdk_action_ids"] = [variant_id]
                entry["mmdk_action_name"] = "SAA_SHINRYUREPPA_START"
                # Base aliases (SAA_3_SINRYU etc.) would join this
                # distinct name as an alias collision; the start
                # action name is the variant's only alias.
                entry["mmdk_action_aliases"] = ["SAA_SHINRYUREPPA_START"]
                entries.append(entry)
                emitted += 1
    stats["ken_jinrai_cancel_sa3_emitted"] = emitted
    if not found_base:
        stats["ken_jinrai_cancel_sa3_no_base"] = 1


def main() -> None:
    parser = argparse.ArgumentParser(description="Export combo_calc_index.json")
    parser.add_argument(
        "--allow-regressions",
        action="store_true",
        help="write even if validation finds regressions vs the existing index "
        "(use only for intentional game-data changes, then refresh the snapshot)",
    )
    parser.add_argument(
        "--allow-empty-frame-lookups",
        action="store_true",
        help="write even if EN-name / modern-SP-only lookups are empty "
        "(default: abort, so a missing EN pair cannot wipe names)",
    )
    args = parser.parse_args()
    if not IN_CSV.exists():
        raise SystemExit(f"Missing CSV: {IN_CSV}")

    rows = merge_duplicate_slug_rows(
        load_csv_rows_with_header(IN_CSV, {"character_slug", "action_id"}),
        (
            "action_id", "action_name", "trigger_norm_command_no",
            "trigger_norm_command_index", "trigger_norm_ok_key_flags",
            "trigger_norm_attribute",
        ),
    )
    frame_rows: list[dict[str, str]] = []
    if not FRAME_COMMAND_MAPPING_CSV.exists():
        print(f"WARN frame reference CSV missing: {FRAME_COMMAND_MAPPING_CSV}")
    if FRAME_COMMAND_MAPPING_CSV.exists():
        frame_rows = merge_duplicate_slug_rows(
            load_csv_rows_with_header(
                FRAME_COMMAND_MAPPING_CSV,
                {"character_slug", "control_type", "move_name_jp"},
            ),
            ("control_type", "move_name_jp"),
        )
    frame_rows = attach_db_mmdk_links_to_frame_rows(frame_rows)
    frame_ref_by_control, frame_ref_by_any_control = build_frame_reference_index(frame_rows)
    # Pin one frame version dir for both lookups (provenance below).
    frame_version_dir = latest_frame_version_dir()
    en_move_names, en_jp_dir, en_dir = build_en_move_name_lookup(frame_version_dir)
    modern_sp_only, sp_only_dir = build_modern_sp_only_lookup(frame_version_dir)
    print(
        "frame lookups: "
        f"jp={_rel(frame_version_dir) if frame_version_dir else '(none)'} "
        f"en={_rel(en_dir) if en_dir else '(none)'} en_names={len(en_move_names)} "
        f"modern_sp_only={len(modern_sp_only)} from "
        f"{_rel(sp_only_dir) if sp_only_dir else '(none)'}"
    )
    if (not en_move_names or not modern_sp_only) and not args.allow_empty_frame_lookups:
        raise SystemExit(
            "FAIL: EN-name and/or modern-SP-only lookup empty for pinned "
            f"frame dir {frame_version_dir}; not writing (would wipe "
            "move_name_en/modern_sp_only). Promote the EN pair or re-run "
            "with --allow-empty-frame-lookups."
        )
    if not PLAYERDATA_DIR.is_dir():
        print(f"WARN PlayerData dir missing: {PLAYERDATA_DIR}")
    frame_token_index = build_frame_token_index(frame_rows)
    mmdk_calc_resolver = MmdkCalcResolver(PLAYERDATA_DIR)
    manual_movement_overrides = load_manual_movement_overrides()
    character_width_profile = load_character_width_profile()

    # Build (character_slug, action_id) -> combo_sp_gain for SA moves where gain != 100.
    # combo_sp_gain is a % multiplier applied to SA gauge accumulated from prior hits when the SA fires.
    combo_sp_gain_lookup: dict[tuple[str, int], int] = {}
    if MOVESET_DB.exists():
        _con = sqlite3.connect(str(MOVESET_DB))
        _cur = _con.cursor()
        _cur.execute("SELECT character_slug, action_id, raw_json FROM mmdk_triggers WHERE raw_json IS NOT NULL")
        for _slug, _aid, _rj in _cur.fetchall():
            try:
                _data = json.loads(_rj)
            except Exception:
                continue
            _csg = _data.get("combo_sp_gain")
            if _csg is not None and int(_csg) != 100:
                _cslug = canonical_character_slug(_slug or "")
                if _cslug and _aid is not None:
                    combo_sp_gain_lookup[(_cslug, int(_aid))] = int(_csg)
        _con.close()

    # Manual overrides for SAs whose combo_sp_gain is 100 in the DB but suppress SA gain in-game.
    # Juri SA2, Blanka SA2, and Guile SA2 are custom-combo enablers: no SA gain during active frames.
    _COMBO_SP_GAIN_MANUAL: dict[tuple[str, int], int] = {
        ('juri', 1214): 0,
        ('juri', 1216): 0,
        ('blanka', 1210): 0,
        ('blanka', 1211): 0,
        ('guile', 1210): 0,
        ('guile', 1211): 0,
    }
    combo_sp_gain_lookup.update(_COMBO_SP_GAIN_MANUAL)

    # character -> control -> token -> [entries]
    bucket: dict[str, dict[str, dict[str, list[dict[str, object]]]]] = defaultdict(
        lambda: defaultdict(lambda: defaultdict(list))
    )

    dedupe: set[tuple[str, str, str, str]] = set()
    token_mismatch_rows = 0
    token_override_rows = 0
    stats = {
        "rows_in": len(rows), "dropped_no_slug": 0, "dropped_no_control": 0,
        "dropped_no_token": 0, "dropped_no_name": 0, "dropped_dedupe": 0,
        "frame_ref_none": 0, "unresolved_mismatch": 0, "en_name_miss": 0,
        "modern_primary_token_dropped": 0,
        "modern_primary_full_kept_frame_short_only": 0,
        "adopted_frame_action_id": 0, "adopted_frame_action_name": 0,
    }
    modern_dropped_examples: list[str] = []
    # Input-confidence map (per character): exact = manual/derived token
    # agrees with the official frame-table row; likely = token only from
    # manual/action-name derivation, no frame row; conflict = manual
    # token disjoint from the frame row's tokens (manual input suspect);
    # unknown = named move with no token at all. Recorded in the update
    # report so fixes can be worked item by item without chat context.
    confidence: dict[str, dict[str, int]] = defaultdict(
        lambda: {"exact": 0, "likely": 0, "conflict": 0, "unknown": 0}
    )
    confidence_items: dict[str, list[str]] = defaultdict(list)
    confidence_seen: set[tuple[str, str, str, str]] = set()
    for row in rows:
        character = canonical_character_slug(row.get("character_slug") or "")
        if not character:
            stats["dropped_no_slug"] += 1
            continue

        controls_to_emit = row_controls_to_emit(row)
        if not controls_to_emit:
            stats["dropped_no_control"] += 1
            continue

        action_ids_from_row = parse_all_action_ids_from_row(row)
        action_id_from_row = action_ids_from_row[0] if action_ids_from_row else None
        # Modern SP-only moves must emit even when the enriched sheet
        # left modern_full/modern_short blank: those columns gate
        # row_controls_to_emit, so Ken L/M Hadoken (SPA_HADO id 900 /
        # SPA_HADO(1) id 902, modern columns empty) emitted classic
        # only and 1SP/2SP vanished, while H/OD (modern_short filled)
        # emitted. The DB-linked Modern frame row + SP-only lookup are
        # authoritative for availability; tokens come from that row.
        if "modern" not in controls_to_emit and action_id_from_row is not None:
            modern_frame_rows = frame_ref_by_control.get(
                (character, "modern", action_id_from_row), []
            )
            if any(
                (character, _clean_field(frame_row.get("move_name_jp")))
                in modern_sp_only
                and _clean_field(frame_row.get("tokens_modern"))
                for frame_row in modern_frame_rows
            ):
                controls_to_emit.append("modern")
                stats["modern_sp_only_emitted_from_frame"] = (
                    stats.get("modern_sp_only_emitted_from_frame", 0) + 1
                )
        action_names_from_row = [
            part.strip()
            for part in re.split(
                r"[|]", _clean_field(row.get("action_name") or row.get("mmdk_action_name"))
            )
            if part.strip()
        ]
        action_name_from_row = action_names_from_row[0] if action_names_from_row else ""

        for control in controls_to_emit:
            action_id: int | None = action_id_from_row
            action_ids: list[int] = list(action_ids_from_row)
            action_name = action_name_from_row
            extra_action_names: list[str] = list(action_names_from_row[1:])
            mmdk_calc: dict[str, object] = {}
            frame_ref_row = find_frame_reference_row(
                frame_ref_by_control,
                frame_ref_by_any_control,
                character=character,
                control=control,
                action_id=action_id,
                tokens=collect_row_tokens(row, control),
                names=[
                    str(row.get("frame_link_move_name_jp") or ""),
                    str(row.get("move_name_jp") or ""),
                ],
            )
            # System/basic actions (dash, parry, Drive Rush/Reversal)
            # must not join a frame row by name: sheet manual tokens
            # for those rows can be shifted/wrong (Yasmine dash ->
            # 4投げ, back dash -> 66), and merge_token_items would
            # emit the wrong token as an entry. Manual token + name
            # hint are authoritative for these; confidence = likely.
            if re.match(r"^(BAS_|DPA_|ATK_CTA)", action_name):
                frame_ref_row = None
            # A frame row whose own tokens share nothing with the
            # enriched row's tokens is a wrong DB link (Terry crouch
            # MP 2MP claiming Crack Shoot 214LK): let the exact-token
            # frame row override it, not only score-0 rows.
            row_tokens = collect_row_tokens(row, control)
            frame_tokens = (
                {t for t, _ in collect_row_tokens_with_variant(frame_ref_row, control)}
                if frame_ref_row else set()
            )
            token_mismatch = bool(
                frame_ref_row and row_tokens and frame_tokens
                and not (set(row_tokens) & frame_tokens)
            )
            if token_mismatch:
                token_mismatch_rows += 1
            # Token-mismatch override is only for the Terry class: the
            # enriched name is a plain normal but the manual token is a
            # special motion (214LK claiming crouch MP), so the token's
            # frame row is the real move. The reverse (special/extension
            # row whose manual token is the follow-up button, e.g. Arjun
            # Breathing Ring 6LP, or a normal with a wrong-direction
            # manual token, e.g. Ingrid ATK_2LP manual LP) must NOT
            # override: candidate name + action id are more reliable
            # than the manual token, which is not ground truth.
            motion_token = any(
                re.match(r"^\[?\d\]?\d{2,}", t) or t.startswith("[")
                for t in row_tokens
            )
            frame_name_is_normal = bool(
                frame_ref_row
                and re.match(
                    r"^(立ち|しゃがみ|ジャンプ)",
                    _clean_field(frame_ref_row.get("move_name_jp")),
                )
            )
            override_allowed = (
                frame_row_score(frame_ref_row) == 0
                or (motion_token and frame_name_is_normal)
            )
            if frame_row_score(frame_ref_row) == 0 or token_mismatch:
                token_row = find_frame_token_row(
                    frame_token_index,
                    character=character,
                    control=control,
                    tokens=collect_row_tokens(row, control),
                    names=[
                        str(row.get("frame_link_move_name_jp") or ""),
                        str(row.get("move_name_jp") or ""),
                        str((row.get("candidate_moves") or "").split("|")[0]),
                    ],
                )
                if token_row is not None and override_allowed and (
                    frame_row_score(token_row) > 0 or frame_ref_row is None
                ) and (
                    not token_mismatch
                    or set(row_tokens)
                    & {t for t, _ in collect_row_tokens_with_variant(token_row, control)}
                ):
                    # Score-0 rows still carry the official name
                    # (Ingrid 4AnyAnyAny Sun Banish back): without this
                    # the raw action name leaks as move_name_jp.
                    if token_mismatch:
                        token_override_rows += 1
                    frame_ref_row = token_row
            if token_mismatch and frame_ref_row is not None:
                frame_tokens_now = {t for t, _ in collect_row_tokens_with_variant(frame_ref_row, control)}
                if frame_tokens_now and not (set(row_tokens) & frame_tokens_now):
                    stats["unresolved_mismatch"] += 1
            if frame_ref_row is None:
                stats["frame_ref_none"] += 1
            # Adopt frame/DB link when the enriched row is blank (frame
            # rows carry DB ids/names via attach_db_mmdk_links...).
            if frame_ref_row is not None and action_id is None:
                frame_ids = parse_all_action_ids_from_row(frame_ref_row)
                if frame_ids:
                    action_ids = frame_ids
                    action_id = frame_ids[0]
                    stats["adopted_frame_action_id"] += 1
            if frame_ref_row is not None and not action_name:
                frame_names = [
                    part.strip()
                    for part in re.split(
                        r"[|]",
                        _clean_field(
                            frame_ref_row.get("mmdk_action_name")
                            or frame_ref_row.get("action_name")
                        ),
                    )
                    if part.strip()
                ]
                if frame_names:
                    action_name = frame_names[0]
                    extra_action_names.extend(frame_names[1:])
                    stats["adopted_frame_action_name"] += 1
            primary_tokens = row_tokens
            frame_tokens = (
                {t for t, _ in collect_row_tokens_with_variant(frame_ref_row, control)}
                if frame_ref_row else set()
            )
            conf_key = (character, control, str(action_id or ""), action_name)
            if conf_key not in confidence_seen:
                confidence_seen.add(conf_key)
                if frame_ref_row is not None and frame_tokens and primary_tokens:
                    level = (
                        "exact"
                        if _conf_tokens_equivalent(primary_tokens, frame_tokens)
                        else "conflict"
                    )
                elif frame_ref_row is not None and frame_tokens:
                    level = "exact"  # token derived from frame table
                elif primary_tokens:
                    level = "likely"
                else:
                    level = "unknown"
                # Unknown phase rows with no name hint are noise; only
                # count unknowns a maintainer could act on.
                named = bool(
                    _clean_field(row.get("candidate_moves"))
                    or _clean_field(row.get("frame_link_move_name_jp"))
                )
                if level != "unknown" or named:
                    confidence[character][level] += 1
                    if level in ("conflict", "unknown") and len(
                        confidence_items[character]
                    ) < 25:
                        confidence_items[character].append(
                            f"{level} {control} id={action_id} {action_name} "
                            f"manual={primary_tokens} frame="
                            f"{_clean_field((frame_ref_row or {}).get('move_name_jp'))}"
                            f" frame_tokens={sorted(frame_tokens)}"
                        )
            token_items = merge_token_items(
                collect_row_tokens_with_variant(row, control),
                frame_ref_row,
                control,
                stats=stats,
                dropped_examples=modern_dropped_examples,
                context=f"{character}/{control}/{action_name or move_name_hint(row)}",
            )
            if not token_items:
                stats["dropped_no_token"] += 1
                continue

            move_name = resolve_row_move_name(row, frame_ref_row)
            if not move_name:
                stats["dropped_no_name"] += 1
                continue

            # MMDK mapping CSV is primary; frame table is fallback-only.
            row_for_frames = merged_row_prefer_non_empty(frame_ref_row, row)
            row_for_meta = merged_row_prefer_non_empty(frame_ref_row, row)
            # Enriched notes (plural) fallback when frame note is empty/"|":
            # poison/special-key derivation and the exported note read "note".
            if not _clean_field(row_for_meta.get("note")):
                enriched_note = (
                    _clean_field(row.get("notes")) or _clean_field(row.get("note"))
                )
                if enriched_note:
                    row_for_meta["note"] = enriched_note
            for _key in ("combo_scale", "followup_parent_move_name_jp",
                         "followup_child_variant", "followup_window"):
                if not _clean_field(row_for_frames.get(_key)):
                    _fallback = _clean_field(row.get(_key)) or _clean_field(
                        (frame_ref_row or {}).get(_key)
                    )
                    if _fallback:
                        row_for_frames[_key] = _fallback

            if action_id is not None:
                resolved_calc = mmdk_calc_resolver.resolve(character, action_id, action_name)
                if isinstance(resolved_calc, dict):
                    mmdk_calc = resolved_calc
                distance_calc = mmdk_calc_resolver.resolve_distance_fallback(character, action_name, action_id)
                if isinstance(distance_calc, dict) and distance_calc:
                    source_strength = movement_strength(mmdk_calc)
                    fallback_strength = movement_strength(distance_calc)
                    if fallback_strength > source_strength:
                        mmdk_calc = dict(mmdk_calc)
                        mmdk_calc["mmdk_distance_source_key"] = str(distance_calc.get("mmdk_source_key") or "")
                        mmdk_calc["mmdk_distance_target_move_x_first"] = distance_calc.get("mmdk_target_move_x_first")
                        mmdk_calc["mmdk_distance_target_move_x_sum"] = distance_calc.get("mmdk_target_move_x_sum")
                        mmdk_calc["mmdk_distance_self_move_x_start"] = distance_calc.get("mmdk_self_move_x_start")
                        mmdk_calc["mmdk_distance_self_move_x_end"] = distance_calc.get("mmdk_self_move_x_end")
                        mmdk_calc["mmdk_distance_self_move_x_total"] = distance_calc.get("mmdk_self_move_x_total")
                        mmdk_calc["mmdk_distance_self_move_x_first_hit"] = distance_calc.get("mmdk_self_move_x_first_hit")

            entry = {
                "move_name_jp": move_name,
                "move_name_en": lookup_en_move_name(en_move_names, character, control, move_name),
                "modern_sp_only": (character, move_name) in modern_sp_only,
                "is_jump": row_is_jump_move(row_for_meta, move_name, action_name),
                "is_parry_move": row_is_parry_move(row_for_meta, move_name, action_name),
                "damage": parse_number(row_for_frames.get("damage") or row.get("candidate_damage") or ""),
                "combo_scale": _clean_field(row_for_frames.get("combo_scale")),
                "applies_poison_on_hit": row_applies_poison_on_hit(row_for_meta),
                "triggers_poison_bloom_on_hit": row_triggers_poison_bloom_on_hit(row_for_meta),
                "poison_bloom_damage": row_poison_bloom_damage(row_for_meta),
                "poison_bloom_on_hit": row_poison_bloom_on_hit(row_for_meta),
                "startup": _clean_field(row_for_frames.get("startup")) or _clean_field(row.get("candidate_startup")),
                "active": _clean_field(row_for_frames.get("active")),
                "recovery": _clean_field(row_for_frames.get("recovery")),
                "on_hit": _clean_field(row_for_frames.get("on_hit")),
                "on_block": _clean_field(row_for_frames.get("on_block")),
                "cancel": _clean_field(row_for_frames.get("cancel")),
                "attribute": _clean_field(row_for_frames.get("attribute")),
                "note": _clean_field(row_for_meta.get("note")),
                "followup_parent_move_name_jp": _clean_field(row_for_frames.get("followup_parent_move_name_jp")),
                "followup_child_variant": _clean_field(row_for_frames.get("followup_child_variant")),
                "followup_window": _clean_field(row_for_frames.get("followup_window")),
                "required_special_keys": row_required_special_keys(character, row_for_meta),
                "consume_special_keys": row_consume_special_keys(row_for_meta),
                "gain_special_keys": row_gain_special_keys(row_for_meta),
                "first_active_frame": row_first_active_frame(row_for_frames),
                "total_frames": row_total_frames(row_for_frames),
                "opponent_recovery_frame": row_opponent_recovery_frame_from_move_start(row_for_frames),
                "drive_gain": parse_number(row_for_frames.get("drive_gain") or ""),
                "drive_loss_guard": parse_number(row_for_frames.get("drive_loss_guard") or ""),
                "drive_loss_punish": parse_number(row_for_frames.get("drive_loss_punish") or ""),
                "sa_gain": parse_number(row_for_frames.get("sa_gain") or ""),
                "combo_sp_gain": combo_sp_gain_lookup.get((character, action_id)) if action_id is not None else None,
                "mmdk_action_id": action_id,
                "mmdk_action_ids": action_ids,
                "mmdk_action_name": action_name,
                "mmdk_action_aliases": collect_action_aliases(
                    action_name, row, extra_action_names
                ),
                "variant_kind": row_variant_kind(row_for_frames, action_name),
            }

            if mmdk_calc:
                entry.update(mmdk_calc)
                source_key = str(entry.get("mmdk_source_key") or "").strip()
                on_hit_override = MMDK_ON_HIT_ADV_OVERRIDES.get((character, source_key))
                if on_hit_override is not None:
                    entry["mmdk_on_hit_adv"] = on_hit_override
                entry["opponent_recovery_frame"] = row_opponent_recovery_frame_from_move_start(
                    row_for_frames,
                    first_active_frame=entry.get("first_active_frame"),
                    mmdk_hitstun_first=entry.get("mmdk_hitstun_first"),
                    mmdk_on_hit_adv=entry.get("mmdk_on_hit_adv"),
                    mmdk_hitstun_inclusive=bool(entry.get("mmdk_hitstun_inclusive")),
                )

            # mmdk_calc must not clobber identity or reintroduce null scaling.
            entry["mmdk_action_id"] = action_id
            entry["mmdk_action_ids"] = action_ids
            entry["mmdk_action_name"] = action_name
            if not entry.get("mmdk_action_aliases"):
                entry["mmdk_action_aliases"] = collect_action_aliases(
                    action_name, row, extra_action_names
                )
            strip_null_scaling(entry)
            if "mmdk_hits" in entry:
                entry["mmdk_hits"] = normalize_mmdk_hits(entry["mmdk_hits"])
            if not _clean_field(entry.get("combo_scale")):
                entry["combo_scale"] = _clean_field(row_for_frames.get("combo_scale"))
            if not _clean_field(entry.get("followup_parent_move_name_jp")):
                entry["followup_parent_move_name_jp"] = _clean_field(
                    row_for_frames.get("followup_parent_move_name_jp")
                )
            if not entry["move_name_en"]:
                stats["en_name_miss"] += 1
            manual_override = find_manual_movement_override(
                manual_movement_overrides,
                character=character,
                control=control,
                move_name=move_name,
                action_id=action_id,
                action_name=action_name,
                mmdk_source_key=str(entry.get("mmdk_source_key") or action_name or ""),
            )
            if manual_override:
                apply_manual_movement_override(entry, manual_override)
            for token, token_variant in token_items:
                sig = (character, control, token, f"{action_id or ''}:{move_name}")
                if sig in dedupe:
                    stats["dropped_dedupe"] += 1
                    continue
                dedupe.add(sig)
                entry_for_token = dict(entry)
                entry_for_token["input_token_variant"] = token_variant
                entry_for_token["damage"] = parse_damage_for_token_variant(
                    str(row_for_frames.get("damage") or row.get("candidate_damage") or ""),
                    token_variant,
                    control,
                )
                bucket[character][control][token].append(entry_for_token)

    emit_hold_level_frame_entries(
        bucket, frame_rows, en_move_names, modern_sp_only, stats
    )
    emit_ken_jinrai_cancel_sa3_entries(bucket, stats)

    characters: dict[str, dict[str, dict[str, list[dict[str, object]]]]] = {}
    for character in sorted(bucket.keys()):
        controls: dict[str, dict[str, list[dict[str, object]]]] = {}
        for control in sorted(bucket[character].keys()):
            token_map: dict[str, list[dict[str, object]]] = {}
            for token in sorted(bucket[character][control].keys()):
                # Calc starter resolution tie-breaks on entry order, so
                # standalone moves must precede state/followup variants
                # sharing the token: bracketed install/dash variants
                # (Ken 【奮迅脚】竜巻 960 sorted before M Hadoken under
                # 2SP and won the starter step) and followup-parent
                # rows go last; SP-only standalone rows first. Followup
                # steps still select by prev-entry matching, not order.
                entries = sorted(
                    bucket[character][control][token],
                    key=lambda item: (
                        1 if bool(item.get("is_jump")) else 0,
                        1
                        if re.match(
                            r"^[【\[]", str(item.get("move_name_jp") or "")
                        )
                        else 0,
                        1
                        if _clean_field(item.get("followup_parent_move_name_jp"))
                        else 0,
                        0 if bool(item.get("modern_sp_only")) else 1,
                        str(item.get("move_name_jp") or ""),
                    ),
                )
                token_map[token] = entries
            controls[control] = token_map
        characters[character] = controls

    characters, existing_width_profile = preserve_richer_existing_characters(characters)

    # Characters preserved from the existing index predate move_name_en;
    # backfill from their JP names so EN display works for them too.
    for slug, controls in characters.items():
        for control, token_map in controls.items():
            for entries in token_map.values():
                for entry in entries:
                    if not str(entry.get("move_name_en") or "").strip():
                        entry["move_name_en"] = lookup_en_move_name(
                            en_move_names, slug, control, str(entry.get("move_name_jp") or "")
                        )
                    if "modern_sp_only" not in entry:
                        entry["modern_sp_only"] = (
                            slug, str(entry.get("move_name_jp") or "").strip()
                        ) in modern_sp_only
                    strip_null_scaling(entry)
                    if "mmdk_hits" in entry:
                        entry["mmdk_hits"] = normalize_mmdk_hits(entry["mmdk_hits"])
                    if "mmdk_action_ids" not in entry and isinstance(
                        entry.get("mmdk_action_id"), int
                    ):
                        entry["mmdk_action_ids"] = [entry["mmdk_action_id"]]

    payload_width_profile = {
        slug: character_width_profile[slug]
        for slug in sorted(characters.keys())
        if slug in character_width_profile
    }
    for slug, profile in existing_width_profile.items():
        if slug in characters and slug not in payload_width_profile:
            payload_width_profile[slug] = profile

    payload = {
        "version": 3,
        "source_csv": str(IN_CSV.relative_to(ROOT)).replace("\\", "/"),
        "source_frame_reference_csv": (
            str(FRAME_COMMAND_MAPPING_CSV.relative_to(ROOT)).replace("\\", "/")
            if FRAME_COMMAND_MAPPING_CSV.exists()
            else ""
        ),
        "source_mmdk": str(PLAYERDATA_DIR.relative_to(ROOT)).replace("\\", "/"),
        "source_frame_version_dir": _rel(frame_version_dir) if frame_version_dir else "",
        "source_en_move_names": (
            f"{_rel(en_dir)} frame_arts (jp-name join vs {_rel(en_jp_dir)})"
            if en_dir and en_jp_dir else ""
        ),
        "source_modern_sp_only": (
            f"{_rel(sp_only_dir)} *_modern.json modern_sp icons"
            if sp_only_dir else ""
        ),
        "source_character_width_profile": (
            str(WIDTH_PROFILE_CSV.relative_to(ROOT)).replace("\\", "/")
            if WIDTH_PROFILE_CSV.exists()
            else ""
        ),
        "character_width_profile_vs": payload_width_profile,
        "characters": characters,
    }

    # Regression guard (incremental): compare the new payload against the
    # existing index before overwriting it. Coverage drop, lost moves,
    # new raw-code names, new alias collisions and new token/name
    # misjoins abort the write; --allow-regressions overrides for
    # intentional game-data changes.
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    try:
        from combo_calc_validation import (
            classify_problems,
            compare,
            format_summary,
            hard_problems,
            summarize,
            token_name_misjoins,
            write_update_report,
        )
    except Exception as exc:
        raise SystemExit(
            f"FAIL: combo_calc_validation import failed, not writing: {exc}"
        ) from exc
    if True:

        new_summary = summarize(payload, token_name_misjoins(payload, FRAME_COMMAND_MAPPING_CSV))
        print(f"validation: {format_summary(new_summary)}")
        print(
            f"validation: token_mismatch_rows={token_mismatch_rows} "
            f"token_override_rows={token_override_rows}"
        )
        print("validation stats: " + " ".join(f"{k}={v}" for k, v in stats.items()))
        if modern_dropped_examples:
            print(
                "validation: modern primary tokens dropped (examples): "
                + "; ".join(modern_dropped_examples)
            )
        if OUT_JSON.exists():
            try:
                old_payload = json.loads(OUT_JSON.read_text(encoding="utf-8"))
            except Exception as exc:
                raise SystemExit(
                    f"FAIL: existing index corrupt, not overwriting: {OUT_JSON}: {exc}"
                ) from exc
            old_summary = summarize(
                old_payload, token_name_misjoins(old_payload, FRAME_COMMAND_MAPPING_CSV)
            )
            regressions = compare(old_summary, new_summary)
            hard = hard_problems(old_summary, new_summary, regressions)
            # Simple update flow: diffs vs the previous index/manual
            # inputs are a grouped report to review/fix during the
            # update, not a blocking wall. Only structural hard
            # failures abort the write. Every fix decision belongs in
            # the repo (linking_review_decisions.csv / manual overrides
            # with a reason), never only in chat, so the flow also
            # works without Remy, just slower.
            conf_lines = [
                "",
                "## Input confidence per character",
                "",
                "exact = derived token from official frame table (supersedes",
                "manual automatically); likely = action-name/trigger derivation,",
                "auto-applied; conflict = manual token disjoint from derived",
                "(fix the derivation rule or record an override + reason in",
                "linking_review_decisions.csv / manual overrides); unknown =",
                "named move with no derivation, manual sheet is fallback only.",
                "Exact also counts manual/derived agreement per character.",
                "",
                "| character | exact | likely | conflict | unknown |",
                "|---|---|---|---|---|",
            ]
            for slug in sorted(confidence):
                c = confidence[slug]
                conf_lines.append(
                    f"| {slug} | {c['exact']} | {c['likely']} | "
                    f"{c['conflict']} | {c['unknown']} |"
                )
            conf_lines += ["", "### Conflict/unknown items (capped per character)", ""]
            for slug in sorted(confidence_items):
                conf_lines.append(f"#### {slug}")
                conf_lines += [f"- {item}" for item in confidence_items[slug]]
                conf_lines.append("")
            report_path = write_update_report(
                IN_CSV.parent / "update_report.md",
                old_summary,
                new_summary,
                regressions,
                hard,
                extra_lines=[
                    f"token_mismatch_rows={token_mismatch_rows} "
                    f"token_override_rows={token_override_rows}",
                    "stats: " + " ".join(f"{k}={v}" for k, v in stats.items()),
                ],
                extra_sections=["\n".join(conf_lines)],
            )
            grouped = classify_problems(regressions)
            print(
                f"update report: {report_path} "
                f"({len(regressions)} diff lines, {len(hard)} hard)"
            )
            for label in sorted(grouped, key=lambda k: -len(grouped[k])):
                print(f"  {label}: {len(grouped[label])}")
            if hard and not args.allow_regressions:
                print("FAIL: structural hard failure(s); not writing:")
                for item in hard:
                    print("  -", item)
                raise SystemExit(1)
            if regressions:
                print(
                    "validation: diffs recorded in update report "
                    "(review/fix during update; not blocking)"
                )
            else:
                print("validation: PASS (no diffs vs existing index)")
    # (validation import failure aborts above; never skip the guard)

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {OUT_JSON} ({len(characters)} characters)")


if __name__ == "__main__":
    main()
