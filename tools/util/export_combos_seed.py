import json
import os
import sqlite3
from datetime import datetime, timezone
from typing import Any, Dict, List

DB_PATH = "sf6_combos.db"
OUT_PATH = os.path.join("sf6_viewer_unified", "assets", "data", "combos_seed.json")


def _load_combos(conn: sqlite3.Connection) -> List[Dict[str, Any]]:
    cur = conn.cursor()

    combos = []
    combo_rows = cur.execute(
        """
        SELECT combo_id, character_id, control_mode, combo_notes,
               position, starter_type, resource_condition, tags_json,
               damage_total, drive_delta, sa_delta, carry_distance, end_distance,
               lock_damage, lock_drive, lock_sa, lock_carry, lock_end_distance,
               auto_confidence, game_version, created_at, updated_at
        FROM combos
        ORDER BY combo_id
        """
    ).fetchall()

    for row in combo_rows:
        (
            combo_id,
            character_id,
            control_mode,
            combo_notes,
            position,
            starter_type,
            resource_condition,
            tags_json,
            damage_total,
            drive_delta,
            sa_delta,
            carry_distance,
            end_distance,
            lock_damage,
            lock_drive,
            lock_sa,
            lock_carry,
            lock_end_distance,
            auto_confidence,
            game_version,
            created_at,
            updated_at,
        ) = row

        try:
            tags = json.loads(tags_json) if tags_json else []
            if not isinstance(tags, list):
                tags = []
        except Exception:
            tags = []

        combos.append(
            {
                "combo_id": combo_id,
                "character_id": character_id,
                "control_mode": control_mode,
                "combo_notes": combo_notes or "",
                "position": position or "",
                "starter_type": starter_type or "",
                "resource_condition": resource_condition or "",
                "tags": tags,
                "damage_total": damage_total,
                "drive_delta": drive_delta,
                "sa_delta": sa_delta,
                "carry_distance": carry_distance,
                "end_distance": end_distance,
                "locks": {
                    "damage": bool(lock_damage),
                    "drive": bool(lock_drive),
                    "sa": bool(lock_sa),
                    "carry": bool(lock_carry),
                    "end_distance": bool(lock_end_distance),
                },
                "auto_confidence": auto_confidence,
                "game_version": game_version,
                "created_at": created_at,
                "updated_at": updated_at,
            }
        )

    # Attach steps
    step_rows = cur.execute(
        """
        SELECT step_id, combo_id, step_index, input_text,
               tokens_json, resolved_move_id, resolve_status, step_notes
        FROM combo_steps
        ORDER BY combo_id, step_index
        """
    ).fetchall()

    steps_by_combo: Dict[int, List[Dict[str, Any]]] = {}
    for row in step_rows:
        (
            step_id,
            combo_id,
            step_index,
            input_text,
            tokens_json,
            resolved_move_id,
            resolve_status,
            step_notes,
        ) = row
        try:
            tokens = json.loads(tokens_json) if tokens_json else None
        except Exception:
            tokens = None

        steps_by_combo.setdefault(combo_id, []).append(
            {
                "step_id": step_id,
                "step_index": step_index,
                "input_text": input_text or "",
                "tokens": tokens,
                "resolved_move_id": resolved_move_id,
                "resolve_status": resolve_status or "",
                "step_notes": step_notes or "",
            }
        )

    for combo in combos:
        combo_steps = steps_by_combo.get(combo["combo_id"], [])
        combo["steps"] = sorted(combo_steps, key=lambda s: s.get("step_index", 0))

    return combos


def export_seed(db_path: str = DB_PATH, out_path: str = OUT_PATH) -> str:
    if not os.path.exists(db_path):
        raise FileNotFoundError(f"Missing database at {db_path}")

    conn = sqlite3.connect(db_path)
    try:
        combos = _load_combos(conn)
    finally:
        conn.close()

    payload = {
        "meta": {
            "exported_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "source_db": os.path.abspath(db_path),
            "combo_count": len(combos),
        },
        "combos": combos,
    }

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    return out_path


if __name__ == "__main__":
    dest = export_seed()
    print(f"Wrote seed data to {dest}")
