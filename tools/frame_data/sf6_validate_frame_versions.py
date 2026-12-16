import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
MANIFEST = ROOT / "sf6_viewer_unified" / "assets" / "data" / "versions.json"


def load_manifest(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def json_files_in_dir(path: Path) -> set[str]:
    if not path.exists() or not path.is_dir():
        return set()
    return {p.name for p in path.glob("*_*.json") if p.name != "versions.json"}


def main() -> int:
    if not MANIFEST.exists():
        print(f"[ERROR] Manifest not found: {MANIFEST}")
        return 1

    data = load_manifest(MANIFEST)
    versions = data.get("versions") or []
    latest = str(data.get("latest") or "").strip()
    if not versions:
        print("[ERROR] versions.json has no versions.")
        return 1

    by_id = {}
    for entry in versions:
        version_id = str(entry.get("id") or "").strip()
        rel_path = str(entry.get("path") or "").strip()
        if not version_id or not rel_path:
            print(f"[WARN] Invalid manifest entry skipped: {entry}")
            continue
        abs_path = ROOT / "sf6_viewer_unified" / rel_path.replace("/", "\\")
        by_id[version_id] = abs_path

    if latest not in by_id:
        print(f"[ERROR] latest='{latest}' not found in versions entries.")
        return 1

    latest_files = json_files_in_dir(by_id[latest])
    if not latest_files:
        print(f"[ERROR] No frame json files found in latest path: {by_id[latest]}")
        return 1

    print(f"[OK] Manifest: {MANIFEST}")
    print(f"[OK] Latest: {latest} ({len(latest_files)} files)")

    failed = False
    for version_id, folder in by_id.items():
        files = json_files_in_dir(folder)
        missing = sorted(latest_files - files)
        extras = sorted(files - latest_files)
        status = "OK"
        if missing or extras:
            status = "WARN"
        if not files:
            status = "ERROR"
            failed = True
        print(f"\n[{status}] {version_id} -> {folder}")
        print(f"  files: {len(files)}")
        if missing:
            print(f"  missing vs latest: {len(missing)}")
            for name in missing[:12]:
                print(f"    - {name}")
            if len(missing) > 12:
                print(f"    ... +{len(missing) - 12} more")
        if extras:
            print(f"  extra vs latest: {len(extras)}")
            for name in extras[:12]:
                print(f"    + {name}")
            if len(extras) > 12:
                print(f"    ... +{len(extras) - 12} more")

    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
