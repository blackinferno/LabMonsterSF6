# Frame-data update checklist (simple automated flow)

Goal: run `--full`, index updates, short report, done. Full automation
wins over preserving hand-entered inputs: exact derived inputs (official
frame table) supersede manual ones automatically, likely derivations
(action-name/trigger encoding) auto-apply, and the manual sheet is
fallback/override only where derivation is unknown or ambiguous.

The exporter hard-fails only on structural catastrophes: character or
control lost, blank-name growth, raw-code explosion, entry collapse, or
empty EN-name/modern-SP-only lookups. Every other diff vs the previous
index is written, grouped by class, to
`tools/moveset/Context/update_report.md`, together with a per-character
input-confidence table (exact/likely/conflict/unknown; exact also counts
manual/derived agreement). Conflict items are for fixing derivation
rules, not for protecting hand work.

This must work without Remy, just slower: derivation rules live in code
with comments, the report is self-explanatory item by item, and every
fix/override decision is recorded in the repo with its reason
(`linking_review_decisions.csv` / manual overrides), never only in chat.

## Update order (future patches)

No separate pre-ingest baseline run. The new frame table comes first
inside the chain, so exact inputs derive from the new table, not the old
one (e.g. Ken's Modern remap only exists in the new table):

1. **MMDK in game** — guided Dump All Characters, so the dump is from
   the patched game. This is the only manual step.
2. **Run `--full`** — MMDK preflight first (fresh/complete dump check,
   stops before changing anything if the dump is stale or missing),
   then scrape HTML, then check the new HTML (freshness gate: every
   locale/character/control must have a new non-empty row; JP/EN export
   must produce >=64 non-empty files; frame versions validated) and
   promote it into `assets/data_<version>[_en]`.
3. **MMDK extract -> DB**, then linking sheets + gate (exact/high-
   confidence auto, ambiguous recorded with evidence + reason).
4. **Exporter + report** — index writes unless a structural hard
   failure; diffs and per-character input confidence go to
   `tools/moveset/Context/update_report.md`; snapshot auto-refreshes.
5. **Review** — Remy reads the report and fixes derivation rules;
   takebe reload-checks the Replay page and does the verification
   capture; then commit (index, data dirs, snapshot, decisions).

Future addition, after the first successful `--full`: an old-vs-new
frame-table diff report right after the HTML check (rows added/removed/
renamed per character), so table changes are visible before linking.

## One click (recommended)

```powershell
python tools/moveset/run_frame_update_checks.py
```

Snapshot (if none) -> exporter (hard-fail guard + update report) ->
informational diff vs snapshot -> snapshot refreshed to the new index.
Diffs never block; review `tools/moveset/Context/update_report.md`.
`--allow-regressions` now only overrides a structural hard failure.
Validate only: `--skip-export` (no snapshot refresh).

## Before the update (baseline, manual)

```powershell
python tools/moveset/sf6_validate_combo_calc_index.py --snapshot
```

Saves `tools/moveset/Context/combo_calc_index_snapshot.json`
(counts, coverage, official move names, action ids, raw names,
alias collisions, token/name misjoins, plus the v2 sets and filled
counts below).

Validation v2 (per character/control, compared only when the old summary
carries the fields, so a v1 snapshot never false-fails):

- Set loss: any item present before and gone now is a regression —
  `token_set`, `alias_pairs` (alias|official name), `en_names`
  (JP name = EN name pairs), `modern_sp_only_true` (moves flagged
  `modern_sp_only`), `id_to_jp_names` (action id | JP name).
- Extended filled counts: a drop in the filled count of any extended
  field is a regression even when tokens/entries/completeness hold —
  cancel, attribute, drive gain/loss, SA gain, total/first-active frames,
  required/consume/gain special keys, poison fields, follow-up fields,
  `mmdk_hits`, combo scale and mmdk scaling fields.

## Export (guard runs automatically)

```powershell
python tools/moveset/sf6_export_combo_calc_index.py
```

Before overwriting, the exporter compares the new payload against the
existing index and aborts (no write) on: character/control lost,
tokens/entries/completeness/official-with-frame/EN-name coverage drop,
lost move names or action ids, new blank/raw-code names, new alias
collisions, new token/name misjoins, and the v2 set-loss / extended
filled-count drops above. It also prints
`token_mismatch_rows` / `token_override_rows` (wrong-DB-link class).

Pinned frame dir: EN names and `modern_sp_only` are read from the pinned
latest frame-data dir (and its `_en` pair). If either lookup comes back
empty for that dir, the exporter aborts without writing — an empty lookup
would wipe `move_name_en` / `modern_sp_only` from the index. Promote the
EN pair first; `--allow-empty-frame-lookups` overrides only when empty is
genuinely intended.

Intentional game change flagged? Review the list, then:

```powershell
python tools/moveset/sf6_export_combo_calc_index.py --allow-regressions
python tools/moveset/sf6_validate_combo_calc_index.py --snapshot
```

## After export

```powershell
python tools/moveset/sf6_validate_combo_calc_index.py
```

PASS/FAIL vs the saved snapshot (v2 set-loss / filled-count checks active
once the snapshot has been refreshed to v2). Snapshot diff against any
old index:

```powershell
python tools/moveset/sf6_validate_combo_calc_index.py --compare path\to\old_combo_calc_index.json
```

## Delivery check (notation scan)

Run the Replay delivery check against a *current* index copy (the local
Dec-12 copy produces stale false FAILs, e.g. Ingrid/Terry aliases):

```powershell
python delivery_check.py --index path\to\combo_calc_index.json
```

Syntax + proof/batch capture notation scan, explicit PASS/FAIL.

## Full chain (scrape -> mmdk -> linking -> export)

Before ingesting an update, record the linking baseline once (regenerate
it if the key format changed, as with the trigger keys below — see the
pre-ingest sequence at the top):

```powershell
python tools/moveset/linking_review.py --baseline
```

Manual MMDK step (MMDK itself is not automated): dump every character in
game. No copy/move or manifest is needed — by default the pipeline reads
MMDK's own output directly:

```text
G:\SteamLibrary\steamapps\common\Street Fighter 6\reframework\data\MMDK\PlayerData
```

Override the folder with `--mmdk-playerdata PATH` or the
`LABMONSTER_MMDK_PLAYERDATA` environment variable. The legacy copied-drop
route remains available as `--mmdk-drop PATH`, with `manifest.json`
(`game_version` + `exported_at`) in that drop folder.

Then one click:

```powershell
python tools/moveset/run_frame_update_checks.py --full
```

Order: MMDK preflight (every expected character — viewer PlayerData
folders excluding Common, so Tifa counts once she is added there — must
have all required dump files present, non-empty, and fresh by mtime within
7 days or `--mmdk-max-age-days` / `--mmdk-not-before`; stale/missing/
incomplete stops before any changes, never a stale fallback) -> HTML
scrape -> scrape DB
(freshness gate: every locale/character/control must have a new row, so a
failed scrape cannot silently reuse last patch) -> JP/EN JSON export ->
promote into `assets/data_<version>[_en]` -> recreate JP HTML tables ->
validate frame versions -> extract MMDK PlayerData -> build moveset DB ->
regenerate linking sheets -> linking review gate -> import sheets ->
build `move_mmdk_map` -> guarded exporter -> validation/diff.
Backups land in `tools/moveset/Context/pipeline_backups/<timestamp>-<stage>/`.

Sheet/DB details that the chain relies on:

- Canonical character slugs: every join key uses the canonical slug form
  (`gouki_akuma`, `vega_mbison`), never the compact form (`goukiakuma`,
  `vegambison`), so candidate/frame/trigger/base-hint lookups cannot miss
  each other on slug spelling.
- Multi-trigger enriched rows: the enriched sheet emits one row per
  distinct trigger signature (`trigger_norm_command_no`,
  `trigger_norm_command_index`, `trigger_norm_ok_key_flags`,
  `trigger_norm_attribute`) — an action with several triggers keeps each
  row, exact duplicate signatures collapse, and preserved manual fields
  are matched back by signature. Trigger-less backup rows are not
  re-appended when the action already has current trigger rows.
- Partial build refusal: `sf6_build_moveset_db.py --slug/--limit` refuses
  to run against the real `sf6_moveset.db` (a partial build clears every
  generated/manual table first and would wipe the other characters).
  Partial tests must pass a scratch `--out` path.

Linking gate: exact/high-confidence only auto-applies (frame
`match_status=match` token; action token literally in the action name /
single candidate / single base mapping agreeing with the suggestion;
single-candidate override). New or changed ambiguous links stop the run
(exit 2) and are listed with evidence in
`tools/moveset/Context/linking_review.csv` — never guessed. Fill
`decision` (`approve` single proposal only, `manual` + `manual_value`, or
`ignore`), then resume:

```powershell
python tools/moveset/run_frame_update_checks.py --full --from-stage linking
```

Decisions persist in `Context/linking_review_decisions.csv`.

Linking gate, 2026-12-17 revisions:

- Missing sources fail hard: a missing, empty (no header / no data rows),
  or missing-required-column source CSV (`frame_command_mapping.csv`,
  `mmdk_action_mapping_enriched.csv`, `move_action_overrides.csv`) is a
  FAIL with nothing written — never a PASS on absent sheets. This applies
  to `--baseline` too, so a baseline is never recorded from missing data.
- `modern_short` is reviewed, not just the full input: blank
  `manual_modern_short` on Modern frame rows and blank `modern_short` on
  enriched action rows gate for review even when the classic/full inputs
  are already filled. Auto-apply only for a single SP alternative
  (frame rows also require `match_status=match`); otherwise it is listed
  in the review CSV like any other ambiguous link.
- Chain-sequence plain normals (2026-12-17, Ingrid crouch LP
  "2L - 2L"): the official Modern command for some plain normals is a
  chain sequence (crouch LP `2L-2L` for cviper/ryu/chunli/cammy/
  deejay/gouki_akuma/alex/ingrid, Ken `Lor2L-2L`, Dhalsim `1L-2L`,
  Blanka `AutoL-L`, Lily standing LP `L-L`, Mai `AutoL-AutoL`). The
  chain IS the input: pressing `2L` alone executes crouch LK in
  Modern, so never collapse to the last segment. `chain_sequence_token`
  in `linking_review.py` and the exporter preserves the sequence and
  upgrades hand-filled shorthand (`2L`) to the official chain from
  `tokens_modern` / `base_mapped_tokens_modern` evidence; confidence
  treats chain vs shorthand as exact. Target/auto-combo and SA
  follow-up hyphen tokens are untouched. Frame-data page displays
  the official chain as-is, token stays official `2L-2L`.
- Ken Modern OD SP override (2026-12-17, verified in game by takebe):
  Capcom's frame table is wrong after the SP/2SP swap. Base assignment
  is SP = Jinrai Kick, 2SP = Hadoken (1SP/3SP = L/H Hadoken), and the
  OD versions follow it: **AutoSP = OD Jinrai Kick, 2AutoSP = OD
  Hadoken**. The official table still lists OD Hadoken as AutoSP and
  OD Jinrai as 2AutoSP (OD icons not swapped). `OFFICIAL_TOKEN_OVERRIDES`
  in the exporter rewrites those two prefixes at token collection for
  exact, manual and enriched sources, so a future scrape with the same
  wrong icons cannot reintroduce it; if Capcom fixes the table the
  prefixes stop matching and exact tokens pass through. Do not
  "correct" this back to the table without an in-game check.
- Trigger keys: enriched action keys are slug + action_id + trigger
  signature (the four `trigger_norm_*` fields, when present), matching the
  multi-trigger rows above, so rows for the same action with different
  triggers baseline and gate independently. Regenerate the baseline
  (`linking_review.py --baseline`) whenever this key format changes —
  old-format keys never match and everything reads as new/changed.

Import clear semantics (the two sheet imports differ — do not assume
blank means the same thing in both):

- Frame sheet (`sf6_import_frame_command_map.py`): present-but-blank
  manual cells preserve the stored DB value by default (this is how the
  pipeline runs it). `--clear-blank` explicitly clears fields whose
  column is present in the CSV but blank for the row; absent columns are
  still preserved, and an all-blank row deletes the stored mapping only
  when all three manual columns are present.
- Enriched sheet (`sf6_import_mmdk_manual_map.py`): blank clears,
  symmetrically for classic / `modern_full` / `modern_short`, but only
  when the source column is present — an absent column never wipes stored
  data. A non-SP `modern_short` value is invalid: it is dropped, clears
  the stored value, and is counted separately from blank clears in the
  import log.


## Manual / legacy scripts — not in the pipeline

Do not run these during a frame update; the one-click chain above is
the whole flow:

- `sf6_prepare_working_overrides.py` and
  `sf6_generate_link_overrides_template.py` rewrite the curated
  `Context/move_action_overrides.csv` with heuristic candidate scoring.
  The linking review gate (exact auto-apply, ambiguous stops) replaced
  them; running them can clobber reviewed overrides.
- `query.py` (one-off probe, hardcoded paths) and
  `sf6_fill_mmdk_action_names.py` (its template CSV no longer exists)
  are dead; archive after confirming with `git grep`.
- Report/template utilities (`sf6_report_*`,
  `sf6_generate_move_aliases_template.py`, `sf6_export_move_lookup.py`)
  are manual diagnostics only. Reassess after the first successful
  `--full` run; archive any that were not needed.

Legacy runtime telemetry was removed: no `action_telemetry*` tables,
no `telemetry_*` / `rt_*` index fields, and `sf6_moveset.db` can be
built fresh. Nothing in replay or combo calc read them.

## Variants

Extensions/follow-ups, perfect-timing (`_MAX`/`_JUST`/`_PERFECT`),
OD/EX, air, charge/hold and stance/install variants keep their own
row, action id and frame data — never merged into the base move.
The exporter tags them in `variant_kind` (validation guards its
filled count), and `_MAX` phases alias to the base name for replay
display joins only.

Ken Jinrai-cancel SA3/CA (2026-12-17 patch, recorded 2026-12-18):
Shinryu Reppa startup is 2F, not the frame table's 7F, when cancelled
directly from Jinrai Kick's first hit; Capcom's table omits the
conditional. The game uses distinct shared SA3/CA start action IDs
1221-1223 (`SAA_SHINRYUREPPA_START`, vs normal starts 1215-1217;
training capture `combos_ken_20261218_000601.json`: Jinrai 921 ->
1221 -> 1224 CA branch; cancelling from a Jinrai follow-up uses the
normal 1216 start). MMDK PlayerData/enriched rows still carry
pre-patch naming for 1221-1223 (`SAA_3_SINRYU_END(3)` /
`CAA_SHINRYUREPPA` / `CAD_SHINRYUREPPA`, tokenless phases), so there
is no row to link: `emit_ken_jinrai_cancel_sa3_entries` in the
exporter clones the base SA3 entry per ID/control/token (classic
236236P; modern 236236H, 2HSP, 2HSP236236H) with
`variant_kind=jinrai_cancel`, startup/first-active 2, distinct name
`SA3 神龍烈破（迅雷脚キャンセル）`, and
`followup_parent_move_name_jp=弱迅雷脚|中迅雷脚|強迅雷脚` for calc
selection (OD Jinrai excluded, unverified). Active/recovery/total
stay identical to base (capture start phase 103F, same as normal).
Do not merge these clones into the base row or "fix" their IDs to
the MMDK names without a fresh MMDK dump + capture check.
