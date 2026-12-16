# Update Plan (Post 1.0.2)

Last updated: 2026-03-10

## Release state

- `v1.0.2` is published.
- Existing `v1.0.2` release ZIP was replaced with latest fixes.
- GitHub Pages deploy is complete and aligned with release state.

## Completed in 1.0.2 cycle

- Performance improvements for large combo lists.
- Import flow updates (progress popup, unknown-token handling, empty-command-row skip fixes).
- Advanced search UI and help-flow refinements.
- Row/column context menu and row shortcut improvements.
- Notation dictionary and import modal fixes.
- Language persistence (`lm_lang_pref_v1` + `i18nextLng` sync).
- Classic/Modern sample combo consistency fixes.

## Next focus (1.0.3 planning)

1. Online/offline data portability (single backup/restore package).
2. Remaining onboarding/help cleanup.
3. Automation phase kickoff only after baseline freeze.

## Active blocker (pre-1.0.3 gate)

- Combo view still has an unresolved long freeze (~5s) after frame-meter generation/unfocus on large datasets.
- Multiple mitigation passes have already been applied (render throttling, dirty-only recompute, autosave defer, undo reduction, frame-meter lite paths), but user reports blocker persists.
- Current plan before any new feature expansion:
  1. Implement canvas-based frame-meter rendering path (active row first).
  2. Re-profile post-edit freeze under large data.
  3. Only proceed with broader roadmap items after freeze is reduced to acceptable interaction latency.

## Deferred

- Full automation pipeline (resolver, auto-fill, validation).
- Mobile/tablet specific UX pass.

## Safe release workflow (to avoid repo-state issues)

1. Keep normal development in this repo on `main` only.
2. Before release operations: `git status` must be clean and branch must be `main`.
3. Use a separate clean clone for publish operations if runtime-only history diverges.
4. Never rebase unrelated histories in the main working repo.
5. After publish, `git fetch` and verify `main`, tag, release ZIP, and Pages all point to same state.
