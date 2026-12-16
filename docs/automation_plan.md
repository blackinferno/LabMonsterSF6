# Automation Plan

## Current status

As of 2026-03-05, automation implementation is deferred.
Current priority is release stability and data/UX consistency after `v1.0.2`.

## Scope

Automation targets:
1. Combo assistance (fill/validate fields from command + moveset data).
2. Command conversion support (Classic/Modern full/short forms).
3. Data consistency checks (invalid/missing combinations).
4. Optional calculation pipeline (damage/resource/carry/frame outcomes) with manual override.

## Non-goals (phase 1)

- Full AI combo generation.
- Replacing manual authoring.
- Overwriting locked/manual fields.

## Freeze contracts first

- Combo row schema in `assets/js/combos.js`.
- Command token grammar/parsing assumptions.
- Import/export contracts (JSON/XLSX/HTML).
- Character slug/alias normalization.
- Frame-data version layout in `assets/data/versions.json`.

## Phase roadmap

### Phase 0 - Baseline freeze
- Snapshot schema/token rules.
- Run regression checklist once.

### Phase 1 - Resolver foundation
- Resolve command steps to move IDs with mapping/overrides.
- Report unresolved/ambiguous results explicitly.

### Phase 2 - Safe auto-fill
- Fill only empty unlocked fields.
- Preserve manual authority.

### Phase 3 - Validation layer
- Flag impossible/malformed states.
- Warn without blocking manual workflow.

### Phase 4 - Calculation layer
- Add deterministic metrics first.
- Expand incrementally with manual override support.

## Acceptance

- Idempotent runs.
- No locked/manual overwrite.
- Explicit errors and unresolved categories.

## Immediate next tasks

1. Freeze and document baseline from refreshed `v1.0.2`.
2. Add resolver dry-run/report mode.
3. Add fixture set for normal/edge cases.
4. Add repeatable local validation script.
