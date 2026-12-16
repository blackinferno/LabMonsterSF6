# YMM Export

This script exports a lightweight timeline JSON from the same config used by `generate_video.py`.

## Command
- `python tools/video/scripts/export_ymm_project.py -c tools/video/config_tutorial_basic.json --lang both`

## Inputs
- `tools/video/config*.json`
- `shots[].image_jp` / `shots[].image_en` / `shots[].duration`

## Outputs
- `tools/video/output/timeline_jp.json`
- `tools/video/output/timeline_en.json`

## Optional template assets
- `tools/video/scripts/template.ymmp`
- `tools/video/scripts/templates/template_tutorial_release_v1.ymmp`

These template files are placeholders you can replace with your local YMM project templates.
