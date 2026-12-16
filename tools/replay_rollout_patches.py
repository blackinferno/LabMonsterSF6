"""
Replay Cursor/Codex *** Begin Patch blocks from a rollout JSONL file.
Stops before the translation batch (default: first patch touching script_unified.js).
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import List, Tuple

REPO = Path(__file__).resolve().parents[1]


def norm_rel_path(raw: str) -> Path:
    s = raw.strip().strip('"')
    s = s.replace("\\", "/")
    if ":" in s[:4]:
        s = re.sub(r"^[a-zA-Z]:/", "", s)
        idx = s.lower().find("sf6_viewer_unified/")
        if idx >= 0:
            s = s[idx:]
    return Path(s)


STARTER_RE = re.compile(r"^(\s*--tree-col-starter:)\s*\d+px(\s*;?\s*)$")
MIN_HEIGHT_RE = re.compile(r"^(\s*min-height:)\s*\d+px(\s*;?\s*)$")


def lines_equivalent(a: str, b: str) -> bool:
    if a == b:
        return True
    if STARTER_RE.match(a) and STARTER_RE.match(b):
        return True
    if MIN_HEIGHT_RE.match(a) and MIN_HEIGHT_RE.match(b):
        return True
    return False


def split_pure_insertion_hunk(hunk_raw: List[str]) -> Tuple[List[str], List[str], List[str]] | None:
    """
    If hunk is only context, then + lines, then context (no '-'), return prefix, inserted, suffix lines.
    Otherwise return None.
    """
    prefix: List[str] = []
    inserted: List[str] = []
    suffix: List[str] = []
    phase = "prefix"
    for hl in hunk_raw:
        if not hl:
            continue
        c = hl[0]
        rest = hl[1:]
        if c == "-":
            return None
        if phase == "prefix":
            if c == "+":
                phase = "insert"
                inserted.append(rest)
            elif c == " ":
                prefix.append(rest)
            else:
                return None
        elif phase == "insert":
            if c == "+":
                inserted.append(rest)
            elif c == " ":
                phase = "suffix"
                suffix.append(rest)
            else:
                return None
        else:
            if c == " ":
                suffix.append(rest)
            elif c == "+":
                return None
            else:
                return None
    if not prefix or not inserted or not suffix:
        return None
    return prefix, inserted, suffix


def try_pure_insertion_superseded_skip(
    out: List[str], hunk_raw: List[str], search_from: int
) -> int | None:
    """Skip when inserted block differs but a later rollout already upgraded the same region (mask fill)."""
    parts = split_pure_insertion_hunk(hunk_raw)
    if parts is None:
        return None
    prefix, inserted, suffix = parts
    pl, sl = len(prefix), len(suffix)

    def middle_supersedes_insert(mid: List[str]) -> bool:
        if mid == inserted:
            return True
        t = "\n".join(mid)
        if "resolveMaskFillColor" in t:
            return True
        if "resolvedMaskFill" in t and "getComputedStyle" in t:
            return True
        if len(mid) == len(inserted) and mid and inserted:
            if all(MIN_HEIGHT_RE.match(x) for x in mid) and all(
                MIN_HEIGHT_RE.match(x) for x in inserted
            ):
                return True
        return False

    for i in range(search_from, len(out) - pl + 1):
        if out[i : i + pl] != prefix:
            continue
        for j in range(i + pl, len(out) - sl + 1):
            if out[j : j + sl] != suffix:
                continue
            mid = out[i + pl : j]
            if middle_supersedes_insert(mid):
                return j + sl
    return None


LEGACY_TREE_COLHEAD_GRID = (
    "grid-template-columns: var(--tree-col-starter) var(--tree-col-scale) minmax(320px, 1fr);"
)


def try_combo_table_header_wrap_evolved_skip(out: List[str], old: List[str]) -> int | None:
    """#comboTableHeaderWrap was reduced to a minimal display:none rule; skip older multi-prop hunks."""
    ot = "\n".join(old)
    if "#comboView #comboTableHeaderWrap" not in ot:
        return None
    if "position: absolute" not in ot:
        return None
    full = "\n".join(out)
    i = full.find("#comboView #comboTableHeaderWrap {")
    if i < 0:
        return None
    brace = full.find("{", i)
    depth = 0
    k = brace
    while k < len(full):
        if full[k] == "{":
            depth += 1
        elif full[k] == "}":
            depth -= 1
            if depth == 0:
                block = full[i : k + 1]
                break
        k += 1
    else:
        return None
    if "position: absolute" in ot and "position: absolute" not in block:
        return len(out)
    return None


def try_tree_mockup_headers_hidden_superseded_skip(out: List[str], old: List[str]) -> int | None:
    """Rollout combined starter+scale mockup headers; repo may hide both (sticky strip layout)."""
    ot = "\n".join(old)
    if "#treeView .tree-mockup-h-starter" not in ot or "width: var(--tree-col-starter)" not in ot:
        return None
    if "#treeView .tree-mockup-h-scale" not in ot:
        return None
    full = "\n".join(out)
    if "width: var(--tree-col-starter)" in full:
        return None
    i0 = full.find("#treeView .tree-mockup-h-starter {")
    i1 = full.find("#treeView .tree-mockup-h-scale {")
    if i0 < 0 or i1 < 0:
        return None
    b0 = full[i0 : i0 + 220]
    b1 = full[i1 : i1 + 220]
    if "display: none" in b0 and "display: none" in b1:
        return len(out)
    return None


def try_tree_mockup_colhead_grid_superseded_skip(out: List[str], old: List[str], new: List[str]) -> int | None:
    ot = "\n".join(old)
    if "#treeView .tree-mockup-colhead" not in ot or LEGACY_TREE_COLHEAD_GRID not in ot:
        return None
    full = "\n".join(out)
    if LEGACY_TREE_COLHEAD_GRID in full:
        return None
    if "#treeView .tree-mockup-colhead" not in full:
        return None
    return len(out)


def try_mask_fill_rollout_superseded_skip(out: List[str], old: List[str], new: List[str]) -> int | None:
    """
    Later rollouts replaced the IIFE (patch 11) and the theme ternary (patch 12) with
    resolveMaskFillColor + const resolvedMaskFill = resolveMaskFillColor().
    If that newer pattern is present, skip applying an older intermediate diff.
    """
    ot = "\n".join(old)
    nt = "\n".join(new)
    if "(() =>" not in ot or "getComputedStyle(svgHost)" not in ot:
        return None
    if "data-theme" not in nt:
        return None
    full = "\n".join(out)
    if "resolveMaskFillColor" not in full:
        return None
    return len(out)


def find_flexible_subsequence_end(needle: List[str], hay: List[str], start: int) -> int | None:
    """Return index just after last consumed hay line, or None if needle not found in order."""
    i = start
    last_exclusive = start
    for nl in needle:
        while i < len(hay) and not lines_equivalent(nl, hay[i]):
            i += 1
        if i >= len(hay):
            return None
        last_exclusive = i + 1
        i += 1
    return last_exclusive


def parse_hunk_lines(hunk_raw: List[str]) -> Tuple[List[str], List[str]]:
    old: List[str] = []
    new: List[str] = []
    for hl in hunk_raw:
        if not hl:
            old.append("")
            new.append("")
            continue
        c = hl[0]
        rest = hl[1:]
        if c == " ":
            old.append(rest)
            new.append(rest)
        elif c == "-":
            old.append(rest)
        elif c == "+":
            new.append(rest)
        else:
            old.append(hl)
            new.append(hl)
    return old, new


def old_index_to_new_index(hunk_raw: List[str]) -> dict:
    oi = ni = 0
    m: dict = {}
    for hl in hunk_raw:
        if not hl:
            continue
        c = hl[0]
        if c == " ":
            m[oi] = ni
            oi += 1
            ni += 1
        elif c == "-":
            oi += 1
        elif c == "+":
            ni += 1
        else:
            m[oi] = ni
            oi += 1
            ni += 1
    return m


def apply_hunks_to_lines(
    file_lines: List[str], hunks: List[List[str]], lenient: bool = False
) -> List[str]:
    out = list(file_lines)
    search_from = 0
    for hi, hunk_raw in enumerate(hunks):
        old, new = parse_hunk_lines(hunk_raw)
        if not old and not new:
            continue
        if not old:
            raise ValueError(f"Hunk {hi}: insertion-only hunks not supported")
        n = len(old)
        found = None
        # Rollout hunks are not guaranteed in file order; always scan from top (repo may
        # reorder sections between edits).
        for j in range(0, max(0, len(out) - n) + 1):
            if j + n <= len(out) and all(
                lines_equivalent(a, b) for a, b in zip(old, out[j : j + n])
            ):
                found = j
                break
        if found is not None:
            merged_new = list(new)
            o2n = old_index_to_new_index(hunk_raw)
            for ok in range(len(old)):
                if not STARTER_RE.match(old[ok]):
                    continue
                nk = o2n.get(ok)
                if nk is None:
                    continue
                merged_new[nk] = out[found + ok]
            out = out[:found] + merged_new + out[found + n :]
            search_from = found + len(merged_new)
            continue

        m = len(new)
        if m == 0:
            continue
        skip_at = None
        for j in range(0, max(0, len(out) - m) + 1):
            if j + m <= len(out) and out[j : j + m] == new:
                skip_at = j
                break
        if skip_at is not None:
            search_from = skip_at + m
            continue
        sub_end = find_flexible_subsequence_end(new, out, 0)
        if sub_end is not None:
            search_from = sub_end
            continue
        ins_end = try_pure_insertion_superseded_skip(out, hunk_raw, 0)
        if ins_end is not None:
            search_from = ins_end
            continue
        mf_end = try_mask_fill_rollout_superseded_skip(out, old, new)
        if mf_end is not None:
            search_from = mf_end
            continue
        grid_end = try_tree_mockup_colhead_grid_superseded_skip(out, old, new)
        if grid_end is not None:
            search_from = grid_end
            continue
        hdr_end = try_tree_mockup_headers_hidden_superseded_skip(out, old)
        if hdr_end is not None:
            search_from = hdr_end
            continue
        hdrw_end = try_combo_table_header_wrap_evolved_skip(out, old)
        if hdrw_end is not None:
            search_from = hdrw_end
            continue
        preview = "\n".join(old[:5])
        msg = (
            f"Hunk {hi}: no match from line {search_from + 1}, "
            f"and post-image not found. Expected:\n{preview}"
        )
        if lenient:
            print(f"WARN {msg}", file=sys.stderr)
            continue
        raise ValueError(msg)
    return out


def parse_patch_ops(patch_text: str) -> List[Tuple[str, Path, object]]:
    lines = patch_text.replace("\r\n", "\n").split("\n")
    ops: List[Tuple[str, Path, object]] = []
    i = 0
    while i < len(lines):
        line = lines[i]
        if line.startswith("*** Update File:"):
            path = norm_rel_path(line.split(":", 1)[1])
            i += 1
            hunks: List[List[str]] = []
            while i < len(lines):
                if lines[i].startswith("***"):
                    break
                if lines[i].strip() == "@@":
                    i += 1
                    chunk: List[str] = []
                    while i < len(lines) and lines[i].strip() != "@@" and not lines[i].startswith(
                        "***"
                    ):
                        chunk.append(lines[i])
                        i += 1
                    hunks.append(chunk)
                else:
                    i += 1
            ops.append(("update", path, hunks))
            continue
        if line.startswith("*** Add File:"):
            path = norm_rel_path(line.split(":", 1)[1])
            i += 1
            body: List[str] = []
            while i < len(lines) and not lines[i].startswith("***"):
                ln = lines[i]
                if ln.startswith("+"):
                    body.append(ln[1:])
                elif ln == "":
                    body.append("")
                i += 1
            ops.append(("add", path, body))
            continue
        if line.startswith("*** Delete File:"):
            path = norm_rel_path(line.split(":", 1)[1])
            i += 1
            ops.append(("delete", path, None))
            continue
        i += 1
    return ops


def apply_ops(ops: List[Tuple[str, Path, object]], dry_run: bool, lenient: bool) -> None:
    for kind, rel, payload in ops:
        abs_path = REPO / rel
        if kind == "add":
            assert isinstance(payload, list)
            text = "\n".join(payload) + ("\n" if payload else "")
            if dry_run:
                print(f"  ADD {rel} ({len(payload)} lines)")
            else:
                abs_path.parent.mkdir(parents=True, exist_ok=True)
                abs_path.write_text(text, encoding="utf-8", newline="\n")
            continue
        if kind == "delete":
            if dry_run:
                print(f"  DEL {rel}")
            else:
                if abs_path.exists():
                    abs_path.unlink()
            continue
        if kind == "update":
            assert isinstance(payload, list)
            if not abs_path.exists():
                raise FileNotFoundError(f"Missing file for update: {abs_path}")
            raw = abs_path.read_text(encoding="utf-8", errors="replace")
            file_lines = raw.split("\n")
            if raw.endswith("\n") and file_lines and file_lines[-1] == "":
                file_lines = file_lines[:-1]
            new_lines = apply_hunks_to_lines(file_lines, payload, lenient=lenient)
            new_text = "\n".join(new_lines) + ("\n" if new_lines else "")
            if dry_run:
                print(f"  UPD {rel} ({len(payload)} hunks)")
            else:
                abs_path.write_text(new_text, encoding="utf-8", newline="\n")
            continue


def should_skip_obsolete_index_tree_mockup_patch(patch_text: str) -> bool:
    """index.html no longer uses tree-mockup-colhead (sticky strip markup); skip stale HTML hunks."""
    if "index.html" not in patch_text or "tree-mockup-colhead" not in patch_text:
        return False
    idx = REPO / "sf6_viewer_unified/index.html"
    if not idx.exists():
        return False
    raw = idx.read_text(encoding="utf-8", errors="replace")
    return "tree-mockup-colhead" not in raw


def extract_patches(jsonl: Path, stop_before_script_unified: bool) -> List[str]:
    out: List[str] = []
    with jsonl.open("r", encoding="utf-8", errors="replace") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                o = json.loads(line)
            except json.JSONDecodeError:
                continue
            if o.get("type") != "response_item":
                continue
            p = o.get("payload") or {}
            if p.get("type") != "custom_tool_call" or p.get("name") != "apply_patch":
                continue
            inp = p.get("input") or ""
            if stop_before_script_unified and "script_unified.js" in inp.lower():
                break
            out.append(inp)
    return out


def main() -> int:
    jsonl = REPO / "docs/rollout-2026-03-26T20-13-24-019d29d9-5da2-7961-99c3-44118f111844.jsonl"
    dry = "--dry-run" in sys.argv
    lenient = "--lenient" in sys.argv
    patches = extract_patches(jsonl, stop_before_script_unified=True)
    print(f"Replaying {len(patches)} patches (stop before script_unified.js)")
    for pi, pt in enumerate(patches):
        if should_skip_obsolete_index_tree_mockup_patch(pt):
            print(f"\n[{pi + 1}/{len(patches)}] skip: obsolete index tree-mockup patch")
            continue
        ops = parse_patch_ops(pt)
        print(f"\n[{pi + 1}/{len(patches)}]")
        try:
            apply_ops(ops, dry_run=dry, lenient=lenient)
        except Exception as e:
            print(f"FAILED at patch {pi + 1}: {e}", file=sys.stderr)
            print(pt[:1200], file=sys.stderr)
            return 1
    print("Done.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
