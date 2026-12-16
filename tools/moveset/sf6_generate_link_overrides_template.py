# sf6_generate_link_overrides_template.py
# Generate move->action override template from unlinked dedup report.

from __future__ import annotations

import csv
from pathlib import Path


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "Context" / "frame_to_mmdk_unlinked_dedup.csv"
TARGET = ROOT / "Context" / "move_action_overrides.csv"


FIELDNAMES = [
    "character_slug",
    "move_name_jp",
    "action_id",
    "action_name",
    "candidate_count",
    "candidate_action_ids",
    "candidate_action_names",
    "note",
]


def read_existing_rows() -> dict[tuple[str, str], dict[str, str]]:
    if not TARGET.exists():
        return {}

    with TARGET.open("r", encoding="utf-8-sig", newline="") as f:
        table = list(csv.reader(f))
    if not table:
        return {}

    header_idx = None
    for index, raw in enumerate(table):
        names = {cell.strip().lstrip("\ufeff") for cell in raw}
        if "character_slug" in names and "move_name_jp" in names:
            header_idx = index
            break
    if header_idx is None:
        return {}

    header = [cell.strip().lstrip("\ufeff") for cell in table[header_idx]]
    rows: dict[tuple[str, str], dict[str, str]] = {}
    for raw in table[header_idx + 1 :]:
        if not any(cell.strip() for cell in raw):
            continue
        row = {key: (raw[i] if i < len(raw) else "") for i, key in enumerate(header)}
        character_slug = (row.get("character_slug") or "").strip()
        move_name_jp = (row.get("move_name_jp") or "").strip()
        if not character_slug or not move_name_jp:
            continue
        rows[(character_slug, move_name_jp)] = {
            field: (row.get(field) or "").strip() for field in FIELDNAMES
        }
    return rows


def main() -> None:
    if not SOURCE.exists():
        raise SystemExit(f"Missing source report: {SOURCE}")

    existing_rows = read_existing_rows()
    rows: list[dict[str, str]] = []
    source_keys: set[tuple[str, str]] = set()
    with SOURCE.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            character_slug = (row.get("character_slug") or "").strip()
            move_name_jp = (row.get("move_name_jp") or "").strip()
            if not character_slug or not move_name_jp:
                continue
            source_keys.add((character_slug, move_name_jp))
            existing = existing_rows.get((character_slug, move_name_jp), {})
            rows.append(
                {
                    "character_slug": character_slug,
                    "move_name_jp": move_name_jp,
                    "action_id": existing.get("action_id", ""),
                    "action_name": existing.get("action_name", ""),
                    "candidate_count": (row.get("candidate_count") or "").strip(),
                    "candidate_action_ids": (row.get("candidate_action_ids") or "").strip(),
                    "candidate_action_names": (row.get("candidate_action_names") or "").strip(),
                    "note": existing.get("note", ""),
                }
            )

    for (character_slug, move_name_jp), existing in sorted(existing_rows.items()):
        if (character_slug, move_name_jp) in source_keys:
            continue
        if not (existing.get("action_id") or existing.get("action_name") or existing.get("note")):
            continue
        preserved = {field: existing.get(field, "") for field in FIELDNAMES}
        preserved["character_slug"] = character_slug
        preserved["move_name_jp"] = move_name_jp
        rows.append(preserved)

    with TARGET.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDNAMES)
        writer.writeheader()
        writer.writerows(rows)

    filled = sum(1 for row in rows if row["action_id"] or row["action_name"] or row["note"])
    print(f"Wrote {TARGET} with {len(rows)} rows ({filled} filled override rows preserved)")


if __name__ == "__main__":
    main()
