# Lab Monster SF6

Public runtime repository for the Lab Monster SF6 tool.

## Current Status

- Latest public version: `v1.1.0`
- Game / frame-data version: `2026.12.17`
- GitHub Pages and release ZIP are synchronized.

## Access

- Online (GitHub Pages): https://blackinferno.github.io/LabMonsterSF6/
- Offline package: download the latest ZIP from **Releases**, unzip it, and open `index.html` in your browser.

## What this tool does

- View SF6 frame data (JP/EN)
- Switch between frame-data versions and compare changes
- Build and manage combo lists per character/mode
- Import/export combo data (JSON / XLSX / HTML)
- Review captured replays: timeline, inputs, damage, match analysis, annotations, and AI review export/import

Detailed instructions are in the in-app HELP / INFO pages.

## Replay capture

Replay review uses replay files captured with the separate Lab Monster Capture tool (REFramework Lua script, replay/training only):

- GitHub: https://github.com/blackinferno/LabMonsterCapture
- Nexus Mods: https://www.nexusmods.com/streetfighter6/mods/4600

## Run locally

- Open `sf6_viewer_unified/index.html` directly in your browser.
- No Python/server setup is required for normal offline usage.

## Data and save behavior

- User combo data is saved in browser `localStorage`.
- Saves are scoped by browser origin; online and offline saves are separate.
- Export your data regularly if you need migration/backups.

## Repository scope

- This repo is runtime-focused. Development tools and raw game-data dumps are not included.
