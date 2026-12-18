# MMDK data location

No copy/move or manifest is needed for the normal pipeline run. Dump every
character in MMDK, then run:

```powershell
python tools/moveset/run_frame_update_checks.py --full
```

By default it reads MMDK's own output directly:

```text
G:\SteamLibrary\steamapps\common\Street Fighter 6\reframework\data\MMDK\PlayerData
```

Override with `--mmdk-playerdata PATH` or `LABMONSTER_MMDK_PLAYERDATA`.
Preflight stops before changing anything if an expected character is
missing, a required dump file is missing/empty, or required-file mtimes are
stale. Expected characters come from the viewer PlayerData folders
(excluding Common), so Tifa will be required once added there.

This folder is only for the legacy override:

```powershell
python tools/moveset/run_frame_update_checks.py --full --mmdk-drop tools/moveset/mmdk_drop
```

That route expects `manifest.json` plus `PlayerData/<Char>/...` here.
