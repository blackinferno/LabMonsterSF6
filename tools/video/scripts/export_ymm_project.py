#!/usr/bin/env python3
"""Export a simple YMM-like timeline JSON from video config."""

from __future__ import annotations

import argparse
import json
from pathlib import Path


def _pick_image(step: dict, lang: str) -> str:
    if lang == "jp":
        return str(step.get("image_jp") or step.get("image") or "")
    if lang == "en":
        return str(step.get("image_en") or step.get("image") or "")
    return str(step.get("image") or step.get("image_en") or step.get("image_jp") or "")


def _to_float(value: object, fallback: float) -> float:
    try:
        v = float(value)
        if v > 0:
            return v
    except Exception:
        pass
    return fallback


def export_timeline(config_path: Path, lang: str, out_path: Path) -> None:
    with config_path.open("r", encoding="utf-8") as f:
        config = json.load(f)
    fps = int(config.get("fps") or 30)
    shots = config.get("shots") or []

    cursor = 0.0
    clips = []
    for idx, step in enumerate(shots, start=1):
        if not isinstance(step, dict):
            continue
        image = _pick_image(step, lang)
        if not image:
            continue
        duration = _to_float(step.get("duration"), 1.0)
        clip = {
            "id": idx,
            "type": "image",
            "source": image,
            "start_sec": round(cursor, 3),
            "duration_sec": round(duration, 3),
            "start_frame": int(round(cursor * fps)),
            "duration_frame": int(round(duration * fps)),
        }
        clips.append(clip)
        cursor += duration

    payload = {
        "format": "lm_ymm_timeline_v1",
        "lang": lang,
        "fps": fps,
        "duration_sec": round(cursor, 3),
        "clips": clips,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8", newline="\n") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)


def main() -> int:
    parser = argparse.ArgumentParser(description="Export timeline JSON from LM video config.")
    parser.add_argument("-c", "--config", required=True, help="Path to tools/video config JSON")
    parser.add_argument("--lang", default="both", choices=["jp", "en", "both"])
    parser.add_argument("-o", "--output", default="", help="Output path or directory")
    args = parser.parse_args()

    config_path = Path(args.config).expanduser().resolve()
    if not config_path.exists():
        raise SystemExit(f"Config not found: {config_path}")

    output_raw = str(args.output or "").strip()
    if output_raw:
        output_path = Path(output_raw).expanduser().resolve()
    else:
        output_path = (config_path.parent / "output").resolve()

    langs = ["jp", "en"] if args.lang == "both" else [args.lang]
    for lang in langs:
        if output_path.suffix.lower() == ".json" and len(langs) == 1:
            dst = output_path
        else:
            dst = output_path / f"timeline_{lang}.json"
        export_timeline(config_path, lang, dst)
        print(f"[OK] {dst}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

