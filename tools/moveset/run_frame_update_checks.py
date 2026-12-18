#!/usr/bin/env python3
r"""One-click frame-update pipeline.

Default (unchanged): baseline snapshot -> guarded exporter -> validation/diff.

--full runs the whole chain, reusing the existing scripts:
  preflight MMDK PlayerData (default game folder, required-file timestamps
  checked; stale or incomplete stops before anything destructive)
  -> SF6 HTML scrape -> sf6_html_full.db (freshness-gated, no stale-row mask)
  -> export JP/EN JSON -> promote into assets/data_<version>[_en]
  -> recreate JP HTML tables -> validate frame versions
  -> extract MMDK PlayerData -> DB -> build moveset DB
  -> regenerate linking sheets -> linking review gate (exact auto only;
     new/ambiguous stops with evidence, never guessed)
  -> import linking sheets -> build move_mmdk_map
  -> guarded exporter -> validation/diff vs snapshot

Manual MMDK step (MMDK itself is not automated): dump every character in
game. By default the pipeline reads MMDK's own output directly, with no
copy/move and no manifest:
  G:\SteamLibrary\steamapps\common\Street Fighter 6\reframework\data\MMDK\PlayerData
Override with --mmdk-playerdata PATH or LABMONSTER_MMDK_PLAYERDATA. Every
expected character's required dump files must be present, non-empty, and
fresh by mtime (--mmdk-max-age-days, default 7; --mmdk-not-before for an
exact floor). Expected characters come from the viewer PlayerData folders
(excluding Common), so a future character such as Tifa stops the run until
MMDK has dumped her too. The legacy --mmdk-drop PATH override still uses a
copied drop plus manifest.json with matching game_version/exported_at.

Usage (repo root):
  python tools/moveset/linking_review.py --baseline   # once, pre-update
  python tools/moveset/run_frame_update_checks.py --full
  python tools/moveset/run_frame_update_checks.py --full --from-stage linking
      # resume after filling linking_review.csv decisions
  python tools/moveset/run_frame_update_checks.py --allow-regressions
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import shutil
import sqlite3
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MOVES = ROOT / "tools" / "moveset"
FRAME = ROOT / "tools" / "frame_data"
CONTEXT = MOVES / "Context"
SNAPSHOT = CONTEXT / "combo_calc_index_snapshot.json"
MMDK_DROP = MOVES / "mmdk_drop"
DEFAULT_MMDK_PLAYERDATA = Path(
    r"G:\SteamLibrary\steamapps\common\Street Fighter 6"
    r"\reframework\data\MMDK\PlayerData")
# Atemi/charge are optional: characters without armor/charge moves get
# JSON null or no file from MMDK, which must not block the run.
MMDK_REQUIRED_FILES = (
    "assist_combo.json", "char_info.json",
    "moves_dict.json", "HIT_DT.json", "rects.json", "tgroups.json",
    "triggers.json", "commands.json",
)
STAGES = ["scrape", "mmdk", "linking", "export"]


def run(label: str, cmd: list[str], env: dict | None = None) -> int:
    print(f"\n== {label} ==")
    print(" ".join(cmd))
    full_env = {**os.environ, **(env or {})}
    return subprocess.run(cmd, cwd=ROOT, env=full_env).returncode


def fail(message: str) -> int:
    print(f"\nFAIL: {message}")
    return 1


# --------------------------------------------------------------------------
# mmdk drop preflight
# --------------------------------------------------------------------------

def check_mmdk_drop(drop: Path, game_version: str, max_age_days: float,
                    not_before: str | None) -> Path | None:
    """Return PlayerData dir, or None after printing why it stops."""
    manifest_path = drop / "manifest.json"
    playerdata = drop / "PlayerData"
    if not manifest_path.exists() or not playerdata.is_dir():
        print(f"mmdk drop missing: expected {manifest_path} and {playerdata}/<Char>/")
        print("Manual step: export mmdk into that fixed location, then rerun.")
        return None
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8-sig"))
    except (OSError, json.JSONDecodeError) as e:
        print(f"mmdk manifest unreadable: {e}")
        return None
    version = str(manifest.get("game_version", "")).strip()
    if version != game_version:
        print(f"mmdk drop is for game_version={version or '(missing)'}, "
              f"need {game_version}. Re-export mmdk; not using stale data.")
        return None
    raw_time = str(manifest.get("exported_at", "")).strip()
    try:
        exported = dt.datetime.fromisoformat(raw_time.replace("Z", "+00:00"))
    except ValueError:
        print(f"mmdk manifest exported_at missing/invalid: {raw_time!r}")
        return None
    if exported.tzinfo is None:
        exported = exported.replace(tzinfo=dt.timezone.utc)
    now = dt.datetime.now(dt.timezone.utc)
    age_days = (now - exported).total_seconds() / 86400
    if age_days < -1:
        print(f"mmdk exported_at is in the future: {raw_time}")
        return None
    if age_days > max_age_days:
        print(f"mmdk drop stale: exported {raw_time} ({age_days:.1f} days ago, "
              f"limit {max_age_days}). Re-export mmdk; not using stale data.")
        return None
    if not_before:
        floor = dt.datetime.fromisoformat(not_before.replace("Z", "+00:00"))
        if floor.tzinfo is None:
            floor = floor.replace(tzinfo=dt.timezone.utc)
        if exported < floor:
            print(f"mmdk drop exported {raw_time}, before required {not_before}.")
            return None
    expected = _expected_mmdk_characters()
    actual = {_char_key(p.name): p for p in playerdata.iterdir() if p.is_dir()}
    missing_chars = [name for name in expected if _char_key(name) not in actual]
    incomplete = []
    for name in expected:
        char = actual.get(_char_key(name))
        if char is None:
            continue
        found = _required_mmdk_files(char)
        for required in MMDK_REQUIRED_FILES:
            file = found.get(required)
            if file is None or file.stat().st_size == 0:
                incomplete.append(f"{name}/{required}")
    if missing_chars or incomplete:
        print(f"mmdk drop incomplete: missing characters {missing_chars}, "
              f"missing files {incomplete[:10]}")
        return None
    print(f"mmdk drop OK: {version}, exported {raw_time}, "
          f"{len(expected)} characters")
    return playerdata



def _char_key(name: str) -> str:
    return "".join(ch.lower() for ch in name if ch.isalnum())


def _expected_mmdk_characters() -> list[str]:
    assets = ROOT / "sf6_viewer_unified" / "assets" / "data" / "PlayerData"
    if not assets.is_dir():
        return []
    return sorted(p.name for p in assets.iterdir()
                  if p.is_dir() and _char_key(p.name) != "common")


def _required_mmdk_files(char_dir: Path) -> dict[str, Path]:
    found = {}
    files = [p for p in char_dir.iterdir() if p.is_file()]
    for required in MMDK_REQUIRED_FILES:
        matches = [p for p in files
                   if p.name.lower().endswith(required.lower())]
        if matches:
            found[required] = max(matches, key=lambda p: p.stat().st_mtime)
    return found


def check_mmdk_playerdata(path: Path, max_age_days: float,
                          not_before: str | None) -> Path | None:
    """Validate MMDK's live PlayerData folder by required-file mtimes."""
    playerdata = path / "PlayerData" if (path / "PlayerData").is_dir() else path
    if not playerdata.is_dir():
        print(f"MMDK PlayerData missing: {playerdata}")
        print("Dump all characters in MMDK, or pass --mmdk-playerdata PATH.")
        return None
    expected = _expected_mmdk_characters()
    if not expected:
        print("Cannot determine expected characters from viewer PlayerData.")
        return None
    actual = {_char_key(p.name): p for p in playerdata.iterdir() if p.is_dir()}
    missing_chars = [name for name in expected if _char_key(name) not in actual]
    incomplete, stale, future = [], [], []
    now = dt.datetime.now(dt.timezone.utc)
    floor = None
    if not_before:
        floor = dt.datetime.fromisoformat(not_before.replace("Z", "+00:00"))
        if floor.tzinfo is None:
            floor = floor.replace(tzinfo=dt.timezone.utc)
    oldest = newest = None
    for name in expected:
        char_dir = actual.get(_char_key(name))
        if char_dir is None:
            continue
        found = _required_mmdk_files(char_dir)
        for required in MMDK_REQUIRED_FILES:
            file = found.get(required)
            if file is None or file.stat().st_size == 0:
                incomplete.append(f"{name}/{required}")
                continue
            modified = dt.datetime.fromtimestamp(
                file.stat().st_mtime, dt.timezone.utc)
            oldest = modified if oldest is None else min(oldest, modified)
            newest = modified if newest is None else max(newest, modified)
            age_days = (now - modified).total_seconds() / 86400
            if age_days < -1:
                future.append(f"{name}/{required} ({modified.isoformat()})")
            elif age_days > max_age_days or (floor and modified < floor):
                stale.append(f"{name}/{required} ({modified.isoformat()})")
    if missing_chars or incomplete or stale or future:
        if missing_chars:
            print(f"MMDK PlayerData missing characters: {missing_chars}")
        if incomplete:
            print(f"MMDK PlayerData incomplete: {incomplete[:12]}"
                  f" ({len(incomplete)} files)")
        if stale:
            print(f"MMDK PlayerData stale: {stale[:12]} ({len(stale)} files; "
                  f"limit {max_age_days} days"
                  + (f", not before {not_before}" if not_before else "") + ")")
        if future:
            print(f"MMDK PlayerData timestamps in future: {future[:12]}")
        print("Re-dump the listed characters in MMDK; not using stale data.")
        return None
    print(f"MMDK PlayerData OK: {playerdata}")
    print(f"  {len(expected)} expected characters, required files "
          f"{oldest.isoformat()} .. {newest.isoformat()}")
    return playerdata


# --------------------------------------------------------------------------
# scrape -> DB -> JSON promotion
# --------------------------------------------------------------------------

def versions() -> dict:
    path = ROOT / "sf6_viewer_unified" / "assets" / "data" / "versions.json"
    try:
        return json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, json.JSONDecodeError) as exc:
        print(f"FAIL: versions.json corrupt/unreadable: {path}: {exc}")
        raise SystemExit(1) from exc


def backup(paths: list[Path], label: str) -> Path:
    stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    dest = CONTEXT / "pipeline_backups" / f"{stamp}-{label}"
    dest.mkdir(parents=True, exist_ok=True)
    for path in paths:
        if path.exists():
            shutil.copy2(path, dest / path.name)
    print(f"Backup: {dest}")
    return dest


def scrape_stage(py: str, game_version: str) -> int:
    db = ROOT / "sf6_html_full.db"
    backup([db], "pre-scrape")
    before_max = 0
    expected: set[tuple[str, str, str]] = set()
    if db.exists():
        con = sqlite3.connect(str(db))
        try:
            before_max = con.execute(
                "SELECT COALESCE(MAX(id),0) FROM frame_data_raw").fetchone()[0]
            expected = {(r[0], r[1], r[2]) for r in con.execute(
                "SELECT DISTINCT locale, character_slug, control_type "
                "FROM frame_data_raw")}
        except sqlite3.Error as e:
            return fail(f"cannot read existing scrape DB: {e}")
        finally:
            con.close()
    if run("scrape SF6 HTML -> sf6_html_full.db",
           [py, str(FRAME / "sf6_scrape_html_full_table.py")]) != 0:
        return fail("scraper failed")
    con = sqlite3.connect(str(db))
    try:
        fresh = {(r[0], r[1], r[2]) for r in con.execute(
            "SELECT locale, character_slug, control_type FROM frame_data_raw "
            "WHERE id > ?", (before_max,))}
        empty = con.execute(
            "SELECT COUNT(*) FROM frame_data_raw WHERE id > ? AND "
            "(json_data IS NULL OR json_data NOT LIKE '%html_tables%' "
            "OR json_data LIKE '%\"html_tables\": []%')",
            (before_max,)).fetchone()[0]
    finally:
        con.close()
    missing = sorted(expected - fresh)
    if missing:
        return fail(f"scrape incomplete, stale rows would mask: {missing[:12]}"
                    f" ({len(missing)} missing)")
    if empty:
        return fail(f"scrape stored {empty} empty table payload(s)")
    print(f"Scrape freshness OK: {len(fresh)} fresh locale/character/control rows")

    assets = ROOT / "sf6_viewer_unified" / "assets"
    suffix = game_version.replace(".", "_")
    for locale, dirname in (("ja-jp", f"data_{suffix}"),
                            ("en", f"data_{suffix}_en")):
        export_dir = ROOT / "export_json"
        if export_dir.exists():
            shutil.rmtree(export_dir)
        if run(f"export frame JSON ({locale})",
               [py, str(FRAME / "export_from_html_full.py")],
               env={"SF6_EXPORT_LOCALE": locale}) != 0:
            return fail(f"frame JSON export failed ({locale})")
        files = sorted(export_dir.glob("*.json"))
        if len(files) < 64:
            return fail(f"{locale} export produced {len(files)} files, need >=64")
        for path in files:
            try:
                moves = json.loads(path.read_text(encoding="utf-8-sig"))
            except (OSError, json.JSONDecodeError) as e:
                return fail(f"{locale} export invalid JSON {path.name}: {e}")
            if not isinstance(moves, list) or not moves:
                return fail(f"{locale} export empty move list: {path.name}")
        dest = assets / dirname
        if dest.exists() and any(dest.iterdir()):
            backup(sorted(dest.glob("*.json")), f"pre-promote-{dirname}")
            shutil.rmtree(dest)
        # exist_ok: an empty placeholder dir for the new version may
        # already be there (version bumped before the scrape ran).
        dest.mkdir(parents=True, exist_ok=True)
        for path in files:
            shutil.copy2(path, dest / path.name)
        print(f"Promoted {len(files)} files -> {dest}")
    if run("recreate JP HTML tables for moveset DB",
           [py, str(FRAME / "sf6_recreate_tables_from_html.py")],
           env={"SF6_RECREATE_LOCALE": "ja-jp"}) != 0:
        return fail("HTML table recreation failed")
    if run("validate frame versions",
           [py, str(FRAME / "sf6_validate_frame_versions.py")]) != 0:
        return fail("frame version validation failed")
    return 0


# --------------------------------------------------------------------------
# mmdk -> DB, linking sheets, export
# --------------------------------------------------------------------------

def mmdk_stage(py: str, playerdata: Path) -> int:
    backup([MOVES / "sf6_mmdk_extracted.db", MOVES / "sf6_moveset.db"],
           "pre-mmdk")
    # sf6_moveset.db may be absent: build_moveset_db creates every table
    # it needs (legacy telemetry tables were removed), and the linking
    # sheets re-import the manual inputs later in the chain.
    if run("extract MMDK PlayerData -> DB",
           [py, str(MOVES / "extract_mmdk_all.py"),
            "--playerdata-dir", str(playerdata), "--strict"]) != 0:
        return fail("mmdk extraction failed")
    if run("build moveset DB (HTML + mmdk)",
           [py, str(MOVES / "sf6_build_moveset_db.py")]) != 0:
        return fail("moveset DB build failed")
    return 0


def linking_stage(py: str) -> int:
    backup([CONTEXT / "frame_command_mapping.csv",
            CONTEXT / "mmdk_action_mapping_enriched.csv",
            CONTEXT / "move_action_overrides.csv",
            MOVES / "sf6_moveset.db"], "pre-linking")
    if not (CONTEXT / "linking_baseline.json").exists():
        # Baseline = sheets as they are before this regeneration, so only
        # new/changed links gate.  For a clean pre-update baseline run
        # linking_review.py --baseline before --full.
        if run("linking baseline (none existed)",
               [py, str(MOVES / "linking_review.py"), "--baseline"]) != 0:
            return fail("could not create linking baseline")
    if run("regenerate frame linking sheet",
           [py, str(MOVES / "sf6_export_frame_command_map.py")]) != 0:
        return fail("frame linking sheet export failed")
    if run("regenerate mmdk linking sheet",
           [py, str(MOVES / "sf6_export_mmdk_manual_map.py")]) != 0:
        return fail("mmdk linking sheet export failed")
    gate = run("linking gate (exact/likely auto, rest reported)",
               [py, str(MOVES / "linking_review.py"), "--check"])
    if gate == 2:
        # Only missing/empty source sheets hard-fail here; unknown and
        # ambiguous links are reported, never a manual-review stop.
        print("\nSTOP: linking source sheets missing/empty (see above).")
        return 2
    if gate != 0:
        return fail("linking review gate failed")
    if run("import frame linking sheet",
           [py, str(MOVES / "sf6_import_frame_command_map.py")]) != 0:
        return fail("frame linking import failed")
    if run("import mmdk linking sheet",
           [py, str(MOVES / "sf6_import_mmdk_manual_map.py"), "--csv",
            str(CONTEXT / "mmdk_action_mapping_enriched.csv")]) != 0:
        return fail("mmdk linking import failed")
    if run("build move -> mmdk map",
           [py, str(MOVES / "sf6_build_move_mmdk_map.py")]) != 0:
        return fail("move_mmdk_map build failed")
    return 0


def export_stage(py: str, allow_regressions: bool,
                 skip_export: bool, refresh_snapshot: bool) -> int:
    if SNAPSHOT.exists():
        # Corrupt baseline must abort, not be treated as "no baseline".
        try:
            baseline = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            return fail(f"baseline snapshot corrupt, not proceeding: {SNAPSHOT}: {exc}")
        if isinstance(baseline, dict) and baseline.get("snapshot_version", 1) < 2:
            print("note: baseline snapshot is v1; v2 checks activate after "
                  "the next --snapshot refresh")
    if not SNAPSHOT.exists():
        if run("baseline snapshot (none existed)",
               [py, str(MOVES / "sf6_validate_combo_calc_index.py"),
                "--snapshot"]) != 0:
            return fail("could not create baseline snapshot")
    if not skip_export:
        cmd = [py, str(MOVES / "sf6_export_combo_calc_index.py")]
        if allow_regressions:
            cmd.append("--allow-regressions")
        if run("exporter (hard-fail guard + update report)", cmd) != 0:
            return fail(
                "exporter hard failure; index unchanged "
                "(see tools/moveset/Context/update_report.md)"
            )
    # Diff vs snapshot is informational in the simple flow: the grouped
    # update_report.md is the review surface, worked item by item with
    # decisions recorded in the repo. It never blocks the update.
    if run("validation + diff vs snapshot (informational)",
           [py, str(MOVES / "sf6_validate_combo_calc_index.py")]) != 0:
        print(
            "\nNOTE: diffs vs snapshot recorded; review "
            "tools/moveset/Context/update_report.md"
        )
    if refresh_snapshot or allow_regressions or not skip_export:
        if run("refresh baseline snapshot",
               [py, str(MOVES / "sf6_validate_combo_calc_index.py"),
                "--snapshot"]) != 0:
            return fail("could not refresh snapshot")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--full", action="store_true",
                        help="scrape -> mmdk -> linking -> export chain")
    parser.add_argument("--from-stage", choices=STAGES, default="scrape",
                        help="resume --full at this stage")
    parser.add_argument("--game-version",
                        help="default: versions.json latest")
    parser.add_argument(
        "--mmdk-playerdata", type=Path,
        default=Path(os.environ.get("LABMONSTER_MMDK_PLAYERDATA")
                     or DEFAULT_MMDK_PLAYERDATA),
        help="MMDK PlayerData folder (default: MMDK game folder; "
             "env LABMONSTER_MMDK_PLAYERDATA)")
    parser.add_argument("--mmdk-drop", type=Path,
                        help="legacy copied-drop override with manifest.json")
    parser.add_argument("--mmdk-max-age-days", type=float, default=7)
    parser.add_argument("--mmdk-not-before",
                        help="ISO timestamp floor for MMDK required files")
    parser.add_argument("--allow-regressions", action="store_true")
    parser.add_argument("--skip-export", action="store_true")
    parser.add_argument("--refresh-snapshot", action="store_true")
    args = parser.parse_args()
    py = sys.executable

    if not args.full:
        rc = export_stage(py, args.allow_regressions, args.skip_export,
                          args.refresh_snapshot)
        if rc == 0:
            print("\nPASS: frame-update flow complete")
        return rc

    game_version = args.game_version or str(versions().get("latest", ""))
    if not game_version:
        return fail("no game version (versions.json latest missing)")
    start = STAGES.index(args.from_stage)

    playerdata = None
    if start <= STAGES.index("mmdk"):
        print(f"\n== MMDK preflight (game {game_version}) ==")
        if args.mmdk_drop:
            playerdata = check_mmdk_drop(args.mmdk_drop, game_version,
                                         args.mmdk_max_age_days,
                                         args.mmdk_not_before)
        else:
            playerdata = check_mmdk_playerdata(
                args.mmdk_playerdata, args.mmdk_max_age_days,
                args.mmdk_not_before)
        if playerdata is None:
            return fail("MMDK data missing/stale/incomplete; "
                        "stopped before any changes")
    if start <= STAGES.index("scrape"):
        rc = scrape_stage(py, game_version)
        if rc:
            return rc
    if start <= STAGES.index("mmdk"):
        rc = mmdk_stage(py, playerdata)
        if rc:
            return rc
    if start <= STAGES.index("linking"):
        rc = linking_stage(py)
        if rc:
            return rc
    rc = export_stage(py, args.allow_regressions, args.skip_export,
                      args.refresh_snapshot)
    if rc == 0:
        print("\nPASS: full frame-update pipeline complete")
        print("Next: delivery check against the new index, reload Replay page.")
    return rc


if __name__ == "__main__":
    raise SystemExit(main())
