# SF6 Viewer Unified - Agent Viewer Notes

## Snapshot

- Date: 2026-03-10
- Runtime target: `sf6_viewer_unified/`
- Public baseline: `v1.0.2` (refreshed)

## Current viewer state

- JP/EN frame-data viewing is stable.
- Version switching/comparison is available.
- Combo view is the primary authoring surface.
- Help and onboarding flows were adjusted during 1.0.2 cycle.
- Combo view performance is currently blocked by unresolved frame-meter post-edit freeze under large data.

## Active runtime risk

- Frame-meter interaction can cause long UI stalls (~5s) after generation/unfocus on high-row datasets.
- This is currently the highest-priority runtime issue for the combo authoring workflow.
- Multiple optimizations have already been applied; remaining likely fix is a renderer architecture shift (canvas path).

## Startup/update flow

- GitHub Pages serves the online runtime.
- Release ZIP is distributed via GitHub Releases.
- Launcher-based update flow is used in packaged distribution when launcher is included.

## Operational guidance

- Keep runtime-facing changes in `sf6_viewer_unified/`.
- Keep release artifacts generated, not hand-edited.
- Validate Pages + tag + release ZIP alignment after publish.

## Known process guardrail

To avoid local repo state corruption during publish:

1. Confirm `git status` clean and branch `main` before release operations.
2. If remote/runtime history diverges, publish from a clean clone.
3. After publish, fetch and verify commit/tag/release consistency.
