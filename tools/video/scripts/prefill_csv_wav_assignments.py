#!/usr/bin/env python3
"""Prefill tutorial CSV voice columns by matching WAV files in a directory.

Usage:
  python tools/video/scripts/prefill_csv_wav_assignments.py \
      -i tools/video/scripts/tutorial_first_launch.csv \
      -d tools/video/output/tts_row_clips
"""

from __future__ import annotations

import argparse
import csv
from pathlib import Path


def _collect_wavs(folder: Path) -> list[Path]:
    if not folder.exists():
        return []
    return sorted([p for p in folder.glob("*.wav") if p.is_file()])


def main() -> int:
    parser = argparse.ArgumentParser(description="Prefill voice_jp/voice_en from wav files")
    parser.add_argument("-i", "--input", required=True, help="Input CSV path")
    parser.add_argument("-d", "--wav-dir", required=True, help="Directory containing wav files")
    parser.add_argument("-o", "--output", default="", help="Output CSV path (defaults to in-place)")
    args = parser.parse_args()

    in_path = Path(args.input).expanduser().resolve()
    wav_dir = Path(args.wav_dir).expanduser().resolve()
    out_path = Path(args.output).expanduser().resolve() if args.output else in_path

    if not in_path.exists():
        raise SystemExit(f"Input CSV not found: {in_path}")

    with in_path.open("r", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
        fieldnames = list((rows[0].keys() if rows else []))

    for required in ["voice_jp", "voice_en"]:
        if required not in fieldnames:
            fieldnames.append(required)

    wavs = _collect_wavs(wav_dir)
    jp = [w for w in wavs if "jp" in w.stem.lower()]
    en = [w for w in wavs if "en" in w.stem.lower()]

    for i, row in enumerate(rows):
        if not str(row.get("voice_jp", "")).strip() and i < len(jp):
            row["voice_jp"] = str(jp[i])
        if not str(row.get("voice_en", "")).strip() and i < len(en):
            row["voice_en"] = str(en[i])

    with out_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            writer.writerow(row)

    print(f"[OK] {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
