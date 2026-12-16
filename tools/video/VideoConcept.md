# Video Tooling Concept

This folder provides local-only tooling for:

1. Capturing repeatable UI screenshots from scripted scenarios.
2. Building tutorial videos from still-image timelines using `ffmpeg`.

## Design goals
- Keep scripts dependency-light (`ffmpeg` + optional Playwright Python).
- Keep configs in JSON for easy tweak/reuse.
- Keep outputs in `tools/video/output` to avoid touching runtime app files.

## Expected workflow
1. Update scenario JSON for UI capture steps.
2. Run screenshot capture.
3. Update video config shot order/duration.
4. Render JP/EN outputs.

