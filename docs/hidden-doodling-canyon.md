# Plan: Fix Combo Table Column-Hide Behavior

## Context
The combo table uses a two-row header (row1 = group headers with colspan, row2 = sub-column labels). When a column is hidden, `updateHeaderGroupSpans` reduces the row1 group header `colspan` in the live DOM. This corrupts every subsequent `buildCellMatrixFromRows` call, which reads the current (wrong) colspans to compute column positions. The cascade:
- `buildComboColumnEntriesFromHeader` produces wrong `colCount` (last column drops off) and wrong group-label associations in the custom panel
- Body cell position logic reads wrong indices → wrong cells get hidden
- `collectHiddenColumns` (a DOM-read feedback loop inside `applyHiddenColumns`) can propagate stale state

Secondary: `applyHiddenColumnsToColgroup` explicitly voids both its parameters (`void hiddenCols; void compact`) and does nothing — leaving colgroup widths out of sync until `applyComboColumnWidths` runs later, causing the "visual space retained" symptom.

## Root Cause Summary

| Bug | Cause |
|-----|-------|
| Hiding col N also affects col N+1 | `updateHeaderGroupSpans` reduces row1 colspan → shifts matrix positions for all cols after the group |
| Hidden body cols keep visual space | `applyHiddenColumnsToColgroup` is a no-op; colgroup width=0 only applied later by `applyComboColumnWidths` |
| Ghost text at far right | `buildComboColumnEntriesFromHeader` uses modified colspans → `colCount` is 1 too low → last panel entry missing |
| Preset-switch artifacts | Same colspan-drift leaves stale DOM state across preset switches |

## Fix

### 1. `updateHeaderGroupSpans` — stop modifying colspans for visible cells (combos.js ~L5287–5340)

**Row1 visible case:** Remove `cell.setAttribute('colspan', String(nextSpan))`. With `table-layout: fixed`, the colgroup controls column widths. A group header spanning N columns (some width=0) naturally renders at the correct visual width without a DOM colspan change.

**Row1 hidden case (visibleCount <= 0):** Keep existing `display:none` + `combo-hidden-col`. Do NOT change colspan either — leave it at the reset/base value.

**Row2:** Same — don't change colspan. Just add/remove `combo-hidden-col` + `display:none`.

Result: DOM colspans are never mutated after `resetHeaderSpans`. `buildCellMatrixFromRows` always sees original colspans. `colCount` stays correct.

```js
// Row1 visible — REMOVE this line:
cell.setAttribute('colspan', String(nextSpan));
// Row2 visible — REMOVE this line:
cell.setAttribute('colspan', String(nextSpan));
```

### 2. `applyHiddenColumnsToColgroup` — make it actually apply width=0 (combos.js ~L5252–5269)

Remove `void hiddenCols; void compact;` and instead set `col.style.width = '0px'` (and min/max) for cols in `hiddenCols`. Sticky cols (≤2) always keep their existing width.

This makes column-space collapse happen immediately inside `applyHiddenColumns`, in sync with cell hiding, rather than depending on the later `applyComboColumnWidths` call.

### 3. `applyHiddenColumns` — remove DOM-feedback loop (combos.js ~L5215–5220)

Remove the `collectHiddenColumns(table)` merge into `effectiveHiddenCols`. `runtimeHiddenCols` (derived from `state.hiddenColumns` + forced fields) is the canonical source of truth. Reading `combo-hidden-col` back from the DOM creates a feedback loop that can amplify or mis-assign hidden columns.

```js
// REMOVE these lines from inside applyHiddenColumns:
collectHiddenColumns(table).forEach((colIndex) => {
  if (Number.isFinite(colIndex) && colIndex > 2) effectiveHiddenCols.add(colIndex);
});
```

Use `runtimeHiddenCols` directly as `effectiveHiddenCols` (already a copy via `enforceForcedHiddenColumns`).

### 4. `applyComboColumnWidths` — remove secondary `collectHiddenColumns` call (combos.js ~L4836)

Remove `collectHiddenColumns(ui.table).forEach(...)` from the hidden-cols computation. Use only `state.hiddenColumns` + `state.runtimeHiddenColumns`. This function already has both.

```js
// REMOVE:
collectHiddenColumns(ui.table).forEach((colIndex) => hiddenCols.add(colIndex));
```

### 5. Popup CSS — add `overflow-y: auto` to outer panel (combo_view.css ~L709)

The outer `#comboColumnTogglePanel` has `overflow: hidden`. On short viewports the panel content can clip. Change to `overflow-y: auto` so the outer panel itself scrolls if the inner grid overflows the clamped max-height. The inner grid already has `overflow: auto`.

```css
/* Change: */
overflow: hidden;
/* To: */
overflow-y: auto;
```

## Files to Modify

- [sf6_viewer_unified/assets/js/combos.js](sf6_viewer_unified/assets/js/combos.js)
  - `updateHeaderGroupSpans` (~L5287, ~L5308, ~L5337): remove `setAttribute('colspan', ...)` in the `else` (visible) branches for both row1 and row2
  - `applyHiddenColumnsToColgroup` (~L5252): replace no-op with actual width=0 application for hidden cols
  - `applyHiddenColumns` (~L5215): remove `collectHiddenColumns` feedback merge
  - `applyComboColumnWidths` (~L4836): remove `collectHiddenColumns` call

- [sf6_viewer_unified/assets/css/combo_view.css](sf6_viewer_unified/assets/css/combo_view.css)
  - `#comboColumnTogglePanel` (~L711): `overflow: hidden` → `overflow-y: auto`

## Dead/Duplicated Logic Removed

- `collectHiddenColumns` called twice as a feedback loop (inside `applyHiddenColumns` and `applyComboColumnWidths`). After fix, `collectHiddenColumns` is only used externally if needed — not as a DOM readback within the same pipeline.
- The colspan-reduction branch in `updateHeaderGroupSpans` (the `else` branch's `setAttribute`). This was doing redundant visual work that the colgroup already handles correctly.

## Verification

1. **Full preset**: Open combo view → select Full → all columns visible, header/body aligned, no ghost text
2. **Basic preset**: Select Basic → only intended columns shown, no header shift
3. **Simple preset**: damage subgroup visible, no right-shift artifacts
4. **Custom — single hide**: Open Custom panel → uncheck ジャスパ後 → only col 13 collapses; col 14 (BO ガード時) stays visible and correctly aligned
5. **Preset switch sequence**: Full → Basic → Custom → Full: no persistent hidden artifacts
6. **Hard refresh**: Reload page with custom hidden state in localStorage → restores correctly
7. **Popup**: Open Custom panel on short viewport — panel scrolls internally, not hidden behind footer
