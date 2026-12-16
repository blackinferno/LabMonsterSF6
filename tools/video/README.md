# Video Tools

This folder contains the local-only auto video generation workflow for LM tutorials.

## Main commands
- `python tools/video/generate_video.py -c tools/video/config_tutorial_basic.json --lang both`
- `python tools/video/capture_ui_screenshots.py -s tools/video/ui_capture_scenario_tutorial_dual.json`
- `python tools/video/scripts/export_ymm_project.py -c tools/video/config_tutorial_basic.json --lang both`

## Build helper
- `powershell -ExecutionPolicy Bypass -File tools/video/scripts/build_tutorial_release.ps1`

## Notes
- `ffmpeg` is required on PATH.
- Playwright capture requires `pip install playwright` and `python -m playwright install chromium`.
- This tooling is for local development and is not required for runtime deployment.
