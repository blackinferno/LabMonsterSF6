# SF6 Lab - Agent Combo State

## Snapshot

- Date: 2026-03-10
- Release baseline: `v1.0.2` (refreshed package)
- Focus: combo-list stability plus frame-meter performance freeze investigation.

## Current combo-layer behavior

- Classic/Modern control modes are supported with mode-aware command rendering.
- Row and column context menus are available with keyboard shortcuts.
- Import pipeline handles unknown-token workflows and skips rows with empty combo command input.
- Sample combo behavior is stabilized:
  - No sample combo when no character is selected.
  - Sample route switches correctly for Classic vs Modern when applicable.
- Language preference persistence is synchronized across app key and `i18nextLng` compatibility key.

## Data model notes

- Combo schema remains manual-first.
- Auto-fill/automation features are still deferred.
- Existing user-entered values remain authoritative.

## Immediate maintenance priorities

1. Keep combo import/export behavior stable.
2. Keep tutorial/help mappings stable after image updates.
3. Resolve frame-meter freeze under large datasets before automation starts.

## Active issue (2026-03-10)

- User reports a persistent post-edit freeze (~5 seconds) tied to frame-meter interaction under large combo data.
- Already attempted mitigations include:
  - Dirty-only derived recomputation and lighter startup/render flow.
  - Autosave defer/idle scheduling and smaller serialized payload.
  - Reduced undo overhead for high-frequency edit paths.
  - Frame-meter lite/summary/segment rendering paths to reduce DOM and style complexity.
- Result: partial improvement, but freeze remains unacceptable.
- Next engineering direction: canvas-backed frame-meter renderer to minimize DOM/GC churn.

## Deferred

- Resolver and computed-value automation.
- Full combo validation engine.
