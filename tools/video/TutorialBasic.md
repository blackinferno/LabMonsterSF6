# Tutorial Video Quick Start

## 1) Capture still images (optional)
- Start local server for viewer (example):  
  `python -m http.server 5500`
- Capture scenario:
  `python tools/video/capture_ui_screenshots.py -s tools/video/ui_capture_scenario_tutorial_dual.json`

## 2) Generate video
- JP+EN:
  `python tools/video/generate_video.py -c tools/video/config_tutorial_basic.json --lang both`
- JP only:
  `python tools/video/generate_video.py -c tools/video/config_tutorial_basic.json --lang jp`

## Notes
- Requires `ffmpeg` on PATH.
- Scenario/config paths are resolved relative to each JSON file.
- `SF6_TOOL_ROOT` can be used to point to your workspace root.

