#!/usr/bin/env python3
"""Capture UI screenshots from scenario JSON using Playwright (Python)."""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

try:
    from playwright.sync_api import sync_playwright
except Exception:  # pragma: no cover
    sync_playwright = None


def _resolve_tool_root() -> Path:
    env_root = os.environ.get("SF6_TOOL_ROOT", "").strip()
    if env_root:
        resolved = Path(env_root).expanduser().resolve()
        if resolved.name.lower() == "sf6_viewer_unified":
            return resolved.parent
        return resolved

    support_root = Path(__file__).resolve().parents[2]
    candidates = [
        support_root,
        support_root.parent / "SF6_Lab",
        support_root.parent,
    ]
    for root in candidates:
        if (root / "sf6_viewer_unified" / "index.html").exists():
            return root
    return support_root


ROOT_DIR = _resolve_tool_root()
DEFAULT_SCENARIO = Path(__file__).resolve().parent / "ui_capture_scenario.json"


def _resolve_path(config_path: Path, raw_path: str) -> Path:
    p = Path(raw_path)
    if p.is_absolute():
        return p
    a = config_path.parent / p
    if a.exists() or not p.parts:
        return a
    return ROOT_DIR / p


def _resolve_url(base_url: str, goto: str | None) -> str:
    if goto:
        target = str(goto).strip()
        if target.startswith("http://") or target.startswith("https://"):
            return target
        if base_url.endswith("/") and target.startswith("/"):
            return base_url[:-1] + target
        if (not base_url.endswith("/")) and (not target.startswith("/")):
            return base_url + "/" + target
        return base_url + target
    return base_url


def _wait_ms(page, wait_ms: object) -> None:
    try:
        delay = int(wait_ms)
    except Exception:
        delay = 0
    if delay > 0:
        page.wait_for_timeout(delay)


def run_capture(scenario_path: Path, headless: bool) -> int:
    if sync_playwright is None:
        print("[ERROR] Playwright for Python is not installed.", file=sys.stderr)
        print("Install: pip install playwright && python -m playwright install chromium", file=sys.stderr)
        return 2

    with scenario_path.open("r", encoding="utf-8") as f:
        scenario = json.load(f)

    base_url = str(scenario.get("base_url") or "").strip()
    if not base_url:
        print("[ERROR] scenario.base_url is required.", file=sys.stderr)
        return 2

    viewport = scenario.get("viewport") or {}
    width = int(viewport.get("width") or 1920)
    height = int(viewport.get("height") or 1080)
    steps = scenario.get("steps") or []
    if not isinstance(steps, list) or not steps:
        print("[ERROR] scenario.steps must be a non-empty array.", file=sys.stderr)
        return 2

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=headless)
        page = browser.new_page(viewport={"width": width, "height": height})
        try:
            for idx, step in enumerate(steps, start=1):
                if not isinstance(step, dict):
                    continue
                url = _resolve_url(base_url, step.get("goto"))
                if step.get("goto") or idx == 1:
                    page.goto(url, wait_until="networkidle")

                if step.get("click"):
                    page.click(str(step["click"]))
                if step.get("fill"):
                    target = str(step["fill"].get("selector") or "")
                    value = str(step["fill"].get("value") or "")
                    if target:
                        page.fill(target, value)
                if step.get("press"):
                    target = str(step["press"].get("selector") or "body")
                    key = str(step["press"].get("key") or "")
                    if key:
                        page.press(target, key)

                _wait_ms(page, step.get("wait_ms"))

                screenshot_raw = str(step.get("screenshot") or "").strip()
                if screenshot_raw:
                    out_path = _resolve_path(scenario_path, screenshot_raw)
                    out_path.parent.mkdir(parents=True, exist_ok=True)
                    page.screenshot(path=str(out_path), full_page=bool(step.get("full_page")))
                    print(f"[OK] shot #{idx}: {out_path}")
        finally:
            browser.close()
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Capture UI screenshots from a scenario file.")
    parser.add_argument("-s", "--scenario", default=str(DEFAULT_SCENARIO), help="Scenario JSON path")
    parser.add_argument("--headed", action="store_true", help="Run browser in headed mode")
    args = parser.parse_args()

    scenario_path = Path(args.scenario).expanduser().resolve()
    if not scenario_path.exists():
        print(f"[ERROR] Scenario not found: {scenario_path}", file=sys.stderr)
        return 2

    started = time.time()
    code = run_capture(scenario_path, headless=not args.headed)
    print(f"[DONE] elapsed={time.time() - started:.2f}s")
    return code


if __name__ == "__main__":
    raise SystemExit(main())

