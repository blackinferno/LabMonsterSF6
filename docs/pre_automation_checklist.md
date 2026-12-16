# Pre-Automation Checklist

Run this before implementing automation logic.

## Baseline snapshot

- Snapshot date: 2026-03-05
- Baseline release: `v1.0.2` (refreshed)
- Goal: freeze stable behavior before automation branches.

## UI regression quick pass

- [ ] JP/EN toggle updates frame table immediately.
- [ ] JP/EN toggle updates combo labels, alerts, and popup text.
- [ ] Help/Info/Update views open and navigate correctly.
- [ ] Frame version selector + compare panel work.
- [ ] Combo presets keep header/body alignment.
- [ ] Frozen headers/columns remain stable during scroll.

## Combo authoring checks

- [ ] Command rendering works for Classic/Modern tokens.
- [ ] Special-condition multi-select UI is clean and localized.
- [ ] Import is blocked when no character is selected.
- [ ] Dedupe confirmations/messages are localized.

## Import/export checks

- [ ] JSON import/export works (single + all characters).
- [ ] XLSX import/export works and column mapping is correct.
- [ ] HTML export works (single + batch ZIP).
- [ ] Success/error messaging is visible and localized.

## Data/version checks

- [ ] `assets/data/versions.json` entries are valid.
- [ ] Each listed version path exists.
- [ ] JP and EN datasets load for current/latest version.
- [ ] Validation script runs without critical mismatch.

## Commit hygiene

- [ ] No temp files staged.
- [ ] Commit message clearly states scope.
- [ ] Baseline commit hash recorded before automation branch.
