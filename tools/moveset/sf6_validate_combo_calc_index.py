#!/usr/bin/env python3
"""Validate combo_calc_index.json and guard against pipeline regressions.

Usage (repo root):
  python tools/moveset/sf6_validate_combo_calc_index.py
      Validate current index; compare against saved snapshot if present.
  python tools/moveset/sf6_validate_combo_calc_index.py --snapshot
      Save current index summary as the baseline snapshot (before an update,
      and again after accepting the new data).
  python tools/moveset/sf6_validate_combo_calc_index.py --compare OLD.json
      Diff current index against another index JSON (snapshot diff).
  python tools/moveset/sf6_validate_combo_calc_index.py --index PATH
      Validate a different index file.

Exit code 0 = PASS, 1 = FAIL (regressions listed). Token/name misjoins are
reported as warnings unless --strict-misjoins (existing data has some).
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
try:
    from combo_calc_validation import compare, format_summary, snapshot, summarize, token_name_misjoins
except Exception as exc:  # never silently skip validation
    print(f"FAIL: combo_calc_validation import failed: {exc}")
    raise SystemExit(1) from exc

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_INDEX = ROOT / "sf6_viewer_unified" / "assets" / "data" / "combo_calc_index.json"
FRAME_CSV = ROOT / "tools" / "moveset" / "Context" / "frame_command_mapping.csv"
SNAPSHOT_PATH = ROOT / "tools" / "moveset" / "Context" / "combo_calc_index_snapshot.json"


def load_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        print(f"FAIL: corrupt/unreadable JSON, not validating against it: {path}: {exc}")
        raise SystemExit(1) from exc


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--index", type=Path, default=DEFAULT_INDEX)
    parser.add_argument("--compare", type=Path, help="old index JSON to diff against")
    parser.add_argument("--snapshot", action="store_true", help="save baseline snapshot and exit")
    parser.add_argument("--strict-misjoins", action="store_true")
    args = parser.parse_args()

    if not args.index.exists():
        print(f"FAIL: index not found: {args.index}")
        return 1
    payload = load_json(args.index)
    misjoins = token_name_misjoins(payload, FRAME_CSV)
    summary = summarize(payload, misjoins)
    print(f"index: {args.index}")
    print(format_summary(summary))
    if not summary["valid"]:
        print("FAIL: no characters object")
        return 1

    if args.snapshot:
        SNAPSHOT_PATH.write_text(
            json.dumps(snapshot(payload, FRAME_CSV), ensure_ascii=False, indent=1), encoding="utf-8"
        )
        print(f"snapshot saved: {SNAPSHOT_PATH}")
        return 0

    problems: list[str] = []
    baseline_label = ""
    if args.compare:
        old_payload = load_json(args.compare)
        problems = compare(summarize(old_payload, token_name_misjoins(old_payload, FRAME_CSV)), summary)
        baseline_label = str(args.compare)
    elif SNAPSHOT_PATH.exists():
        baseline = load_json(SNAPSHOT_PATH)
        if baseline.get("snapshot_version", 1) < 2:
            print("note: baseline snapshot is v1; v2 set-loss/filled checks "
                  "skipped until refreshed with --snapshot")
        problems = compare(baseline, summary)
        baseline_label = str(SNAPSHOT_PATH)
    else:
        print("note: no baseline snapshot yet; run with --snapshot before the frame update")

    if misjoins and args.strict_misjoins:
        label = "FAIL"
        print(f"{label}: {len(misjoins)} token/name misjoin(s) (first 30):")
        for item in misjoins[:30]:
            print("  -", item)
        problems.extend(f"token/name misjoin: {item}" for item in misjoins)

    if problems:
        print(f"FAIL: {len(problems)} regression(s) vs {baseline_label}:")
        for problem in problems:
            print("  -", problem)
        print("If intentional (real game change), re-run exporter with --allow-regressions")
        print("and refresh the baseline: python tools/moveset/sf6_validate_combo_calc_index.py --snapshot")
        return 1
    print("PASS: no regressions" + (f" vs {baseline_label}" if baseline_label else ""))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
