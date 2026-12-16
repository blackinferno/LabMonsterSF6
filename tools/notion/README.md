# Notion Tools

Scripts for pulling release-linked tasks from Notion and writing release notes back.

## Requirements
- Python 3.10+
- Environment variable: `NOTION_TOKEN`

## 1) Read completed tasks for a release
```powershell
python tools/notion/notion_release_tasks.py --version 1.0.2
```

Output formats:
```powershell
python tools/notion/notion_release_tasks.py --version 1.0.2 --output json
python tools/notion/notion_release_tasks.py --version 1.0.2 --output update-bullets
```

Offline (no Notion/API calls, reads cache):
```powershell
python tools/notion/notion_release_tasks.py --version 1.0.2 --offline
```

Custom cache path template (supports `{version}`):
```powershell
python tools/notion/notion_release_tasks.py --version 1.0.2 --offline --cache-file "tools/notion/cache/release_tasks_v{version}.json"
```

## 2) Write back to Notion release page
Write generated bullets into a release-page rich text property (e.g. `Changelog`):
```powershell
python tools/notion/notion_release_tasks.py `
  --version 1.0.2 `
  --write-changelog-property "Changelog"
```

Write summary + set status:
```powershell
python tools/notion/notion_release_tasks.py `
  --version 1.0.2 `
  --write-changelog-property "Changelog" `
  --write-summary-property "Summary" `
  --set-release-status "Draft"
```

## Notes
- Default release DB title is `LM_Releases`.
- Default relation property names:
  - `Related Roadmap Items`
  - `Related Bugs`
  - `Related Tech Debt`
- Override names with CLI options if your Notion schema differs.
- `--offline` supports read/export only. Notion write options require online mode.
