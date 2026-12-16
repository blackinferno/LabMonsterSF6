from __future__ import annotations

import html
import json
import re
import sqlite3
import csv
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
TELEMETRY_LINK_MIN_ACTION_ID = 600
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


FRAME_ARTS_RE = re.compile(r'frame_arts[^>]*>([^<]+)</span>')


def _frame_table_names(path: Path) -> list[str]:
    try:
        rows = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return []
    names: list[str] = []
    for row in rows if isinstance(rows, list) else []:
        match = FRAME_ARTS_RE.search(str((row or {}).get("name") or ""))
        names.append(html.unescape(match.group(1)).strip() if match else "")
    return names


def build_en_move_name_lookup() -> dict[tuple[str, str, str], str]:
    """(slug, control, jp_name) -> en_name from the latest frame-table pair.

    EN official names live in assets/data_<version>_en/<slug>_<control>.json,
    row-aligned with the JP files in assets/data_<version>/. JP name is the
    join key (frame_command_mapping.csv move_name_jp matches exactly).
    """
    jp_dirs = sorted(
        p for p in ASSETS_DIR.glob("data_*")
        if p.is_dir() and not p.name.endswith("_en") and (ASSETS_DIR / f"{p.name}_en").is_dir()
    )
    if not jp_dirs:
        return {}
    jp_dir = jp_dirs[-1]  # latest version folder, e.g. data_2026_10_13
    en_dir = ASSETS_DIR / f"{jp_dir.name}_en"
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
    return lookup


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


def build_modern_sp_only_lookup() -> set[tuple[str, str]]:
    """(slug, jp_name) whose Modern command is SP-only (no usual command).

    Modern frame-table row icons: modern_sp present and no L/M/H/ANY
    button alternative (e.g. Ed Psycho Spark = SP only, Ingrid Sun Shot).
    Such moves must display direction+SP, never an invented motion+ANY
    form derived from the Classic token (236ANY for Psycho Spark).
    """
    jp_dirs = sorted(
        p for p in ASSETS_DIR.glob("data_*")
        if p.is_dir() and not p.name.endswith("_en")
    )
    if not jp_dirs:
        return set()
    out: set[tuple[str, str]] = set()
    for path in sorted(jp_dirs[-1].glob("*_modern.json")):
        slug = canonical_character_slug(path.stem.rpartition("_")[0])
        try:
            rows = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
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
    return out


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
    return [part for part in parts if part]


def _parse_mmdk_value(value: str):
    text = str(value or "").strip()
    if not text:
        return None
    if text.lower() in {"true", "false"}:
        return text.lower() == "true"
    parsed = parse_number(text)
    return parsed if parsed is not None else text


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
        if not MMDK_MAPPING_CSV.exists():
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

        hits_raw = str(row.get("mmdk_hits_json") or "").strip()
        if hits_raw:
            try:
                payload["mmdk_hits"] = json.loads(hits_raw)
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
        return hits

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


def build_low_manual_input_action_ids(rows: list[dict[str, str]]) -> dict[str, set[int]]:
    out: dict[str, set[int]] = defaultdict(set)
    for row in rows:
        character = canonical_character_slug(row.get("character_slug") or "")
        if not character:
            continue
        action_id = parse_first_int_in_text(str(row.get("action_id") or "").strip())
        if action_id is None or action_id >= TELEMETRY_LINK_MIN_ACTION_ID or action_id < 0:
            continue
        has_manual = bool(
            str(row.get("manual_tokens") or "").strip()
            or str(row.get("modern_full") or "").strip()
            or str(row.get("modern_short") or "").strip()
        )
        if has_manual:
            out[character].add(action_id)
    return out


def row_consume_special_keys(row: dict[str, str]) -> list[str]:
    return parse_special_key_list(row.get("consume_special_keys") or "")


def row_gain_special_keys(row: dict[str, str]) -> list[str]:
    return parse_special_key_list(row.get("gain_special_keys") or "")


def row_telemetry_action_ids(
    row: dict[str, str],
    key: str,
    *,
    character: str,
    allowed_low_manual_action_ids: dict[str, set[int]],
) -> list[int]:
    raw = str(row.get(key) or "").strip()
    if not raw:
        return []
    out: list[int] = []
    seen: set[int] = set()
    for part in raw.split("|"):
        part = str(part or "").strip()
        if not part:
            continue
        m = re.match(r"^-?\d+", part)
        if not m:
            continue
        try:
            aid = int(m.group(0))
        except Exception:
            continue
        if aid in seen:
            continue
        if aid < TELEMETRY_LINK_MIN_ACTION_ID:
            if aid not in allowed_low_manual_action_ids.get(character, set()):
                continue
        seen.add(aid)
        out.append(aid)
    return out


def row_telemetry_link_counts(row: dict[str, str], key: str) -> str:
    return str(row.get(key) or "").strip()


def row_telemetry_observed_starts(row: dict[str, str]) -> int | None:
    return parse_first_int_in_text(str(row.get("telemetry_observed_starts") or "").strip())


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
    # e.g. "5or6LM" -> ["5LM", "6LM"]
    parts = [p for p in re.split(r"(?i)or", source) if p]
    if len(parts) <= 1:
        return [source]
    return parts


def expand_pipe_tokens(token: str) -> list[str]:
    source = str(token or "").strip()
    if not source:
        return []
    parts = [part.strip() for part in source.split("|") if part.strip()]
    if len(parts) <= 1:
        return [source]
    return parts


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
        if control == "classic":
            sources.append((row.get("manual_classic") or "", "classic"))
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
                    key = normalize_token(piped)
                    if not key:
                        continue
                    if key in seen:
                        continue
                    seen[key] = variant
                    out.append((key, variant))

    return out


def collect_row_tokens(row: dict[str, str], target_control: str) -> list[str]:
    return [token for token, _ in collect_row_tokens_with_variant(row, target_control)]


def merge_token_items(
    primary: list[tuple[str, str]],
    frame_ref_row: dict[str, str] | None,
    target_control: str,
) -> list[tuple[str, str]]:
    if not frame_ref_row:
        return primary

    frame_items = collect_row_tokens_with_variant(frame_ref_row, target_control)
    if not frame_items:
        return primary

    frame_by_token = {token: variant for token, variant in frame_items}
    out: list[tuple[str, str]] = []
    seen: set[str] = set()

    # Frame rows are authoritative for Modern shortcut/full-command token assignment.
    # This prevents stale MMDK-only shortcut labels from shadowing current frame data.
    for token, variant in frame_items:
        if token in seen:
            continue
        seen.add(token)
        out.append((token, variant))

    for token, variant in primary:
        if token in seen:
            continue
        if str(target_control or "").strip().lower() == "modern" and frame_by_token:
            continue
        seen.add(token)
        out.append((token, variant))

    return out


def row_controls_to_emit(row: dict[str, str]) -> list[str]:
    out: list[str] = []
    row_control = str(row.get("control_type") or "").strip().lower()
    if row_control in {"classic", "modern"}:
        out.append(row_control)

    if (
        str(row.get("manual_classic") or "").strip()
        or str(row.get("manual_tokens") or "").strip()
    ):
        out.append("classic")

    if (
        str(row.get("manual_modern_full") or "").strip()
        or str(row.get("manual_modern_short") or "").strip()
        or str(row.get("modern_full") or "").strip()
        or str(row.get("modern_short") or "").strip()
    ):
        out.append("modern")

    return dedupe_keep_order(out)


def parse_action_id_from_row(row: dict[str, str]) -> int | None:
    value = parse_number(row.get("mmdk_action_id") or row.get("action_id") or "")
    if isinstance(value, (int, float)):
        return int(value)
    return None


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
            if text.strip() == "":
                continue
            out[key] = text
    return out


def resolve_row_move_name(row: dict[str, str], frame_ref_row: dict[str, str] | None = None) -> str:
    if frame_ref_row is not None:
        frame_name = str(frame_ref_row.get("move_name_jp") or "").strip()
        if frame_name:
            return frame_name

    for key in ("frame_link_move_name_jp", "move_name_jp"):
        value = str(row.get(key) or "").strip()
        if value:
            return value

    candidate_moves = str(row.get("candidate_moves") or "").strip()
    if candidate_moves:
        first = str(candidate_moves.split("|")[0]).strip()
        if first:
            return first

    action_name = str(row.get("action_name") or row.get("mmdk_action_name") or "").strip()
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
) -> tuple[dict[tuple[str, str, int], dict[str, str]], dict[tuple[str, int], list[dict[str, str]]]]:
    by_control: dict[tuple[str, str, int], dict[str, str]] = {}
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
            key = (character, control, action_id)
            if key not in by_control:
                by_control[key] = row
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
    for token in tokens:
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
    by_control: dict[tuple[str, str, int], dict[str, str]],
    by_any_control: dict[tuple[str, int], list[dict[str, str]]],
    *,
    character: str,
    control: str,
    action_id: int | None,
) -> dict[str, str] | None:
    if action_id is None:
        return None
    direct = by_control.get((character, control, action_id))
    if direct is not None:
        return direct
    candidates = by_any_control.get((character, action_id), [])
    if not candidates:
        return None
    for preferred in ("classic", "modern"):
        for row in candidates:
            if str(row.get("control_type") or "").strip().lower() == preferred:
                return row
    return candidates[0]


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
    except Exception:
        return generated, {}

    existing_characters = existing_payload.get("characters")
    if not isinstance(existing_characters, dict):
        return generated, {}

    merged: dict[str, dict[str, dict[str, list[dict[str, object]]]]] = dict(generated)
    for character, existing_character in existing_characters.items():
        generated_character = merged.get(character)
        if generated_character is None:
            merged[character] = existing_character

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
    variants = {name}
    variants.add(_re.sub(r"_(NGA|NGD)(_|$)", r"_NGS\2", name))
    phase = r"_(SP_Attack|Attack|Stock\d+|START|END|HIT|LAND|Landing|Loop|TURNEND|OUT|IN|BOM|ATE|GUARD|MISS|WTM|DAGEKI|MOVE|AIR|Faint|Tama|Idle|Parry|turn)(_.*)?$"
    variants.add(_re.sub(phase, "", name, flags=_re.I))
    variants.add(_re.sub(phase, "", _re.sub(r"_(NGA|NGD)(_|$)", r"_NGS\2", name), flags=_re.I))
    return sorted(v for v in variants if v and v != name)


def main() -> None:
    if not IN_CSV.exists():
        raise SystemExit(f"Missing CSV: {IN_CSV}")

    rows = load_csv_rows_with_header(IN_CSV, {"character_slug", "action_id"})
    low_manual_action_ids_by_character = build_low_manual_input_action_ids(rows)
    frame_rows: list[dict[str, str]] = []
    if FRAME_COMMAND_MAPPING_CSV.exists():
        frame_rows = load_csv_rows_with_header(
            FRAME_COMMAND_MAPPING_CSV,
            {"character_slug", "control_type", "move_name_jp"},
        )
    frame_rows = attach_db_mmdk_links_to_frame_rows(frame_rows)
    frame_ref_by_control, frame_ref_by_any_control = build_frame_reference_index(frame_rows)
    en_move_names = build_en_move_name_lookup()
    modern_sp_only = build_modern_sp_only_lookup()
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
    for row in rows:
        character = canonical_character_slug(row.get("character_slug") or "")
        if not character:
            continue

        controls_to_emit = row_controls_to_emit(row)
        if not controls_to_emit:
            continue

        action_id_from_row = parse_action_id_from_row(row)
        action_name_from_row = str(row.get("action_name") or row.get("mmdk_action_name") or "").strip()

        for control in controls_to_emit:
            action_id: int | None = action_id_from_row
            action_name = action_name_from_row
            mmdk_calc: dict[str, object] = {}
            frame_ref_row = find_frame_reference_row(
                frame_ref_by_control,
                frame_ref_by_any_control,
                character=character,
                control=control,
                action_id=action_id,
            )
            if frame_row_score(frame_ref_row) == 0:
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
                if token_row is not None and (
                    frame_row_score(token_row) > 0 or frame_ref_row is None
                ):
                    # Score-0 rows still carry the official name
                    # (Ingrid 4AnyAnyAny Sun Banish back): without this
                    # the raw action name leaks as move_name_jp.
                    frame_ref_row = token_row
            token_items = merge_token_items(
                collect_row_tokens_with_variant(row, control),
                frame_ref_row,
                control,
            )
            if not token_items:
                continue

            move_name = resolve_row_move_name(row, frame_ref_row)
            if not move_name:
                continue

            # MMDK mapping CSV is primary; frame table is fallback-only.
            row_for_frames = merged_row_prefer_non_empty(frame_ref_row, row)
            row_for_meta = merged_row_prefer_non_empty(frame_ref_row, row)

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
                "combo_scale": str(row_for_frames.get("combo_scale") or "").strip(),
                "applies_poison_on_hit": row_applies_poison_on_hit(row_for_meta),
                "triggers_poison_bloom_on_hit": row_triggers_poison_bloom_on_hit(row_for_meta),
                "poison_bloom_damage": row_poison_bloom_damage(row_for_meta),
                "poison_bloom_on_hit": row_poison_bloom_on_hit(row_for_meta),
                "startup": str(row_for_frames.get("startup") or row.get("candidate_startup") or "").strip(),
                "active": str(row_for_frames.get("active") or "").strip(),
                "recovery": str(row_for_frames.get("recovery") or "").strip(),
                "on_hit": str(row_for_frames.get("on_hit") or "").strip(),
                "on_block": str(row_for_frames.get("on_block") or "").strip(),
                "cancel": str(row_for_frames.get("cancel") or "").strip(),
                "attribute": str(row_for_frames.get("attribute") or "").strip(),
                "note": str(row_for_meta.get("note") or "").strip(),
                "followup_parent_move_name_jp": str(row_for_frames.get("followup_parent_move_name_jp") or "").strip(),
                "followup_child_variant": str(row_for_frames.get("followup_child_variant") or "").strip(),
                "followup_window": str(row_for_frames.get("followup_window") or "").strip(),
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
                "mmdk_action_name": action_name,
                "mmdk_action_aliases": action_name_aliases(action_name),
                "telemetry_parent_action_ids": row_telemetry_action_ids(row_for_meta, "telemetry_parent_action_ids", character=character, allowed_low_manual_action_ids=low_manual_action_ids_by_character),
                "telemetry_parent_links": row_telemetry_link_counts(row_for_meta, "telemetry_parent_links"),
                "telemetry_child_action_ids": row_telemetry_action_ids(row_for_meta, "telemetry_child_action_ids", character=character, allowed_low_manual_action_ids=low_manual_action_ids_by_character),
                "telemetry_child_links": row_telemetry_link_counts(row_for_meta, "telemetry_child_links"),
                "telemetry_observed_starts": row_telemetry_observed_starts(row_for_meta),
            }

            # Preserve runtime telemetry fields (rt_*) when present in source CSV rows.
            for rt_key, rt_value in row_for_meta.items():
                if not str(rt_key).startswith("rt_"):
                    continue
                raw_rt = str(rt_value or "").strip()
                if not raw_rt:
                    continue
                parsed_rt = parse_number(raw_rt)
                entry[rt_key] = parsed_rt if parsed_rt is not None else raw_rt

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

    characters: dict[str, dict[str, dict[str, list[dict[str, object]]]]] = {}
    for character in sorted(bucket.keys()):
        controls: dict[str, dict[str, list[dict[str, object]]]] = {}
        for control in sorted(bucket[character].keys()):
            token_map: dict[str, list[dict[str, object]]] = {}
            for token in sorted(bucket[character][control].keys()):
                entries = sorted(
                    bucket[character][control][token],
                    key=lambda item: (
                        1 if bool(item.get("is_jump")) else 0,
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
        "source_en_move_names": "assets/data_<latest>_en frame_arts (jp-name join)",
        "source_character_width_profile": (
            str(WIDTH_PROFILE_CSV.relative_to(ROOT)).replace("\\", "/")
            if WIDTH_PROFILE_CSV.exists()
            else ""
        ),
        "character_width_profile_vs": payload_width_profile,
        "characters": characters,
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {OUT_JSON} ({len(characters)} characters)")


if __name__ == "__main__":
    main()
