from __future__ import annotations

import csv
import sqlite3
from collections import defaultdict
from pathlib import Path


ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "sf6_moveset.db"
OUT_CSV = ROOT / "Context" / "throw_action_id_review.csv"


def is_ground_throw_action(action_name: str) -> bool:
    name = (action_name or "").upper()
    if not name.startswith("NGS"):
        return False
    # Keep aerial variants out of normal/back throw review.
    if "_AIR" in name or "_8" in name:
        return False
    return True


def main() -> None:
    if not DB_PATH.exists():
        raise SystemExit(f"Missing DB: {DB_PATH}")

    con = sqlite3.connect(str(DB_PATH))
    cur = con.cursor()

    # Character-level known NGS action ids.
    cur.execute(
        """
        SELECT character_slug, action_id, COALESCE(action_name, '')
        FROM mmdk_actions
        WHERE action_name LIKE 'NGS%'
        ORDER BY character_slug, action_id
        """
    )
    ngs_actions_by_char: dict[str, list[tuple[int, str]]] = defaultdict(list)
    for slug, action_id, action_name in cur.fetchall():
        if is_ground_throw_action(action_name):
            ngs_actions_by_char[slug].append((int(action_id), action_name))

    # Moves currently mapped to NGS-family actions.
    cur.execute(
        """
        SELECT c.slug, m.name_jp, map.action_id, COALESCE(map.action_name, ''), map.match_method
        FROM move_mmdk_map map
        JOIN moves m ON m.id = map.move_id
        JOIN characters c ON c.id = m.character_id
        WHERE COALESCE(map.action_name, '') LIKE 'NGS%'
        ORDER BY c.slug, m.name_jp
        """
    )
    mapped_rows = cur.fetchall()
    con.close()

    by_char: dict[str, list[tuple[str, int, str, str]]] = defaultdict(list)
    for slug, move_name, action_id, action_name, match_method in mapped_rows:
        if not is_ground_throw_action(action_name):
            continue
        by_char[slug].append((move_name, int(action_id), action_name, match_method))

    out_rows: list[dict[str, str]] = []
    for slug, items in sorted(by_char.items()):
        if len(items) < 2:
            continue

        action_to_moves: dict[int, list[str]] = defaultdict(list)
        for move_name, action_id, _, _ in items:
            action_to_moves[action_id].append(move_name)

        known_ngs_actions = ngs_actions_by_char.get(slug, [])
        known_ngs_ids = sorted({action_id for action_id, _ in known_ngs_actions})
        known_ngs_text = " | ".join(f"{aid}:{aname}" for aid, aname in known_ngs_actions)

        for move_name, action_id, action_name, match_method in items:
            same_id_moves = sorted(action_to_moves[action_id])
            issue = ""
            if len(same_id_moves) >= 2:
                if len(known_ngs_ids) >= 2:
                    issue = "check_in_game: multiple throw moves share one id but multiple NGS ids exist"
                else:
                    issue = "check_source: multiple throw moves share one id; extracted NGS ids are limited"

            out_rows.append(
                {
                    "character_slug": slug,
                    "move_name_jp": move_name,
                    "mapped_action_id": str(action_id),
                    "mapped_action_name": action_name,
                    "match_method": match_method,
                    "same_id_move_count": str(len(same_id_moves)),
                    "same_id_moves": " | ".join(same_id_moves),
                    "known_ground_ngs_ids": ",".join(str(x) for x in known_ngs_ids),
                    "known_ground_ngs_actions": known_ngs_text,
                    "review_note": issue,
                }
            )

    fieldnames = [
        "character_slug",
        "move_name_jp",
        "mapped_action_id",
        "mapped_action_name",
        "match_method",
        "same_id_move_count",
        "same_id_moves",
        "known_ground_ngs_ids",
        "known_ground_ngs_actions",
        "review_note",
    ]
    with OUT_CSV.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(out_rows)

    flagged = sum(1 for row in out_rows if row["review_note"])
    print(f"Wrote {OUT_CSV} ({len(out_rows)} rows, {flagged} flagged)")


if __name__ == "__main__":
    main()

