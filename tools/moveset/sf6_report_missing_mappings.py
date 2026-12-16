# sf6_report_missing_mappings.py
# Generate "to-fill" reports for manual mapping CSVs.

from __future__ import annotations

import argparse
import csv
from pathlib import Path


ROOT = Path(__file__).resolve().parent
MMDK_ENRICHED = ROOT / "Context" / "mmdk_action_mapping_enriched.csv"
MMDK_TEMPLATE = ROOT / "Context" / "mmdk_action_mapping_template.csv"
FRAME_MAPPING = ROOT / "Context" / "frame_command_mapping.csv"

MMDK_TODO = ROOT / "Context" / "mmdk_action_mapping_todo.csv"
FRAME_TODO = ROOT / "Context" / "frame_command_mapping_todo.csv"


def normalize_headers(fieldnames: list[str]) -> list[str]:
    fixed: list[str] = []
    for name in fieldnames:
        if name.startswith("\ufeff"):
            fixed.append(name.lstrip("\ufeff"))
        else:
            fixed.append(name)
    return fixed


def has_value(value: str | None) -> bool:
    return bool((value or "").strip())


def read_csv_rows(path: Path) -> tuple[list[str], list[dict[str, str]]]:
    with path.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames:
            return [], []
        fieldnames = normalize_headers(list(reader.fieldnames))
        rows: list[dict[str, str]] = []
        for raw in reader:
            row: dict[str, str] = {}
            for key, value in raw.items():
                if key is None:
                    continue
                normalized_key = key.lstrip("\ufeff")
                row[normalized_key] = value or ""
            rows.append(row)
        return fieldnames, rows


def write_csv(path: Path, fieldnames: list[str], rows: list[dict[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def build_mmdk_todo(require_all_modes: bool) -> int:
    source = MMDK_ENRICHED if MMDK_ENRICHED.exists() else MMDK_TEMPLATE
    fieldnames, rows = read_csv_rows(source)
    if not rows:
        return 0

    if require_all_modes:
        required_fields = ["manual_tokens", "modern_full", "modern_short"]
    else:
        required_fields = ["manual_tokens"]
    missing_rows: list[dict[str, str]] = []
    output_fields = ["missing_fields"]
    for name in fieldnames:
        if name not in output_fields:
            output_fields.append(name)

    for row in rows:
        missing = [name for name in required_fields if not has_value(row.get(name))]
        if not missing:
            continue
        out = dict(row)
        out["missing_fields"] = ",".join(missing)
        missing_rows.append(out)

    write_csv(MMDK_TODO, output_fields, missing_rows)
    return len(missing_rows)


def build_frame_todo(require_all_modes: bool) -> int:
    if not FRAME_MAPPING.exists():
        return 0
    fieldnames, rows = read_csv_rows(FRAME_MAPPING)
    if not rows:
        return 0

    missing_rows: list[dict[str, str]] = []
    output_fields = ["missing_fields"]
    for name in fieldnames:
        if name not in output_fields:
            output_fields.append(name)

    for row in rows:
        control_type = (row.get("control_type") or "").strip().lower()
        if require_all_modes:
            required_fields = ["manual_classic", "manual_modern_full", "manual_modern_short"]
        elif control_type == "classic":
            required_fields = ["manual_classic"]
        elif control_type == "modern":
            required_fields = ["manual_modern_full", "manual_modern_short"]
        else:
            required_fields = ["manual_classic", "manual_modern_full", "manual_modern_short"]

        missing = [name for name in required_fields if not has_value(row.get(name))]
        if not missing:
            continue
        out = dict(row)
        out["missing_fields"] = ",".join(missing)
        missing_rows.append(out)

    write_csv(FRAME_TODO, output_fields, missing_rows)
    return len(missing_rows)


def main() -> None:
    parser = argparse.ArgumentParser(description="Report missing manual mapping entries.")
    parser.add_argument(
        "--all-modes",
        action="store_true",
        help="Require classic + modern fields for all rows.",
    )
    args = parser.parse_args()

    mmdk_missing = build_mmdk_todo(args.all_modes)
    frame_missing = build_frame_todo(args.all_modes)
    print(f"Wrote {MMDK_TODO} with {mmdk_missing} rows")
    print(f"Wrote {FRAME_TODO} with {frame_missing} rows")


if __name__ == "__main__":
    main()
