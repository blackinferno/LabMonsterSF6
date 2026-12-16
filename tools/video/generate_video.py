#!/usr/bin/env python3
"""Simple still-image video generator for LM tutorial videos.

Usage:
  python tools/video/generate_video.py -c tools/video/config_tutorial_basic.json --lang both
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Iterable

BASE_DIR = Path(__file__).resolve().parent
SUPPORT_ROOT = BASE_DIR.parent.parent
DEFAULT_CONFIG_PATH = BASE_DIR / "config.json"


def _collect_viewer_roots() -> list[Path]:
    roots: list[Path] = []
    env_raw = os.environ.get("SF6_TOOL_ROOT", "").strip()
    if env_raw:
        env_root = Path(env_raw).expanduser().resolve()
        if env_root.name.lower() == "sf6_viewer_unified":
            roots.append(env_root)
        else:
            roots.append(env_root / "sf6_viewer_unified")

    roots.append(SUPPORT_ROOT / "sf6_viewer_unified")
    docs_root = SUPPORT_ROOT.parent
    roots.append(docs_root / "SF6_Lab" / "sf6_viewer_unified")
    roots.append(docs_root / "sf6_viewer_unified")

    out: list[Path] = []
    seen: set[str] = set()
    for root in roots:
        key = str(root).lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(root)
    return out


VIEWER_ROOT_CANDIDATES = _collect_viewer_roots()


def _remap_sf6_viewer_path(raw_path: str) -> Path | None:
    value = str(raw_path or "").replace("\\", "/")
    lower = value.lower()
    marker = "sf6_viewer_unified/"
    idx = lower.find(marker)
    if idx < 0:
        return None

    suffix = value[idx + len(marker):]
    suffix_parts = [part for part in suffix.split("/") if part]
    for viewer_root in VIEWER_ROOT_CANDIDATES:
        candidate = viewer_root.joinpath(*suffix_parts)
        if candidate.exists():
            return candidate
    return None


def _resolve_path_from_config(config_path: Path, raw_path: str) -> Path:
    candidate = Path(raw_path)
    if candidate.is_absolute():
        return candidate
    cfg_relative = config_path.parent / candidate
    if cfg_relative.exists():
        return cfg_relative
    remapped = _remap_sf6_viewer_path(raw_path)
    if remapped:
        return remapped
    return BASE_DIR / candidate


def _which_ffmpeg() -> str:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg was not found on PATH.")
    return ffmpeg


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


def _build_concat_list(lines: Iterable[tuple[Path, float]], out_file: Path) -> None:
    entries = list(lines)
    if not entries:
        raise RuntimeError("No video shots were defined.")
    with out_file.open("w", encoding="utf-8", newline="\n") as f:
        for img_path, duration in entries:
            safe = str(img_path).replace("'", r"'\''")
            f.write(f"file '{safe}'\n")
            f.write(f"duration {duration:.3f}\n")
        # Concat demuxer needs the final file again.
        safe_last = str(entries[-1][0]).replace("'", r"'\''")
        f.write(f"file '{safe_last}'\n")


def _render_lang(config: dict, config_path: Path, lang: str, ffmpeg_bin: str) -> Path:
    fps = int(config.get("fps") or 30)
    width = int(config.get("width") or 1920)
    height = int(config.get("height") or 1080)
    output_dir = _resolve_path_from_config(config_path, str(config.get("output_dir") or "output"))
    output_dir.mkdir(parents=True, exist_ok=True)
    output_name = str(config.get("output_name") or "lm_video").strip() or "lm_video"
    output_path = output_dir / f"{output_name}_{lang}.mp4"

    shots = config.get("shots") or []
    if not isinstance(shots, list):
        raise RuntimeError("config.shots must be an array.")

    resolved: list[tuple[Path, float]] = []
    for i, step in enumerate(shots):
        if not isinstance(step, dict):
            continue
        img_raw = _pick_image(step, lang)
        if not img_raw:
            continue
        img_path = _resolve_path_from_config(config_path, img_raw)
        if not img_path.exists():
            raise RuntimeError(f"Shot image not found (#{i + 1}): {img_path}")
        duration = _to_float(step.get("duration"), 1.0)
        resolved.append((img_path, duration))

    if not resolved:
        raise RuntimeError("No valid shots were found in config.")

    bgm_raw = str(config.get("audio_bgm") or "")
    bgm_path = _resolve_path_from_config(config_path, bgm_raw) if bgm_raw else None
    if bgm_path and not bgm_path.exists():
        raise RuntimeError(f"Audio file not found: {bgm_path}")

    with tempfile.TemporaryDirectory(prefix="lm_video_") as td:
        tmp_dir = Path(td)
        list_file = tmp_dir / "shots.txt"
        silent_video = tmp_dir / "video_silent.mp4"
        _build_concat_list(resolved, list_file)

        vf = (
            f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
            f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2"
        )
        cmd_video = [
            ffmpeg_bin,
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(list_file),
            "-vf",
            vf,
            "-r",
            str(fps),
            "-pix_fmt",
            "yuv420p",
            str(silent_video),
        ]
        subprocess.run(cmd_video, check=True)

        if bgm_path:
            cmd_mux = [
                ffmpeg_bin,
                "-y",
                "-i",
                str(silent_video),
                "-i",
                str(bgm_path),
                "-shortest",
                "-c:v",
                "copy",
                "-c:a",
                "aac",
                str(output_path),
            ]
            subprocess.run(cmd_mux, check=True)
        else:
            shutil.copyfile(silent_video, output_path)

    return output_path


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate tutorial video from still images.")
    parser.add_argument("-c", "--config", default=str(DEFAULT_CONFIG_PATH), help="Path to config JSON")
    parser.add_argument(
        "--lang",
        default="both",
        choices=["jp", "en", "both"],
        help="Language render target",
    )
    args = parser.parse_args()

    config_path = Path(args.config).expanduser().resolve()
    if not config_path.exists():
        print(f"[ERROR] Config not found: {config_path}", file=sys.stderr)
        return 2

    ffmpeg_bin = _which_ffmpeg()
    with config_path.open("r", encoding="utf-8") as f:
        config = json.load(f)

    langs = ["jp", "en"] if args.lang == "both" else [args.lang]
    try:
        for lang in langs:
            out = _render_lang(config, config_path, lang, ffmpeg_bin)
            print(f"[OK] {lang}: {out}")
    except subprocess.CalledProcessError as exc:
        print(f"[ERROR] ffmpeg failed with exit code {exc.returncode}", file=sys.stderr)
        return exc.returncode or 1
    except Exception as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

