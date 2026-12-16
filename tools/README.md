# Tools Layout

This folder contains development/maintenance scripts only.

## frame_data/
- Scrape official frame tables
- Export viewer JSON
- Validate frame version sets

## moveset/
- Build and review MMDK/action mappings
- Generate/import mapping templates
- Build `sf6_moveset.db`

## util/
- Utility scripts (seed generation, local dashboard)

## notion/
- Pull completed release-linked tasks from Notion
- Write generated changelog/summary/status back to release pages

## video/
- UI screenshot capture scenarios (Playwright Python)
- Tutorial video render pipeline (`ffmpeg`)
- Config-driven JP/EN renders

Run scripts from repo root so file paths resolve correctly, for example:
- `python tools/frame_data/sf6_scrape_html_full_table.py`
- `python tools/frame_data/export_from_html_full.py`
- `python tools/moveset/sf6_build_moveset_db.py`
- `python tools/video/generate_video.py -c tools/video/config_tutorial_basic.json --lang both`
