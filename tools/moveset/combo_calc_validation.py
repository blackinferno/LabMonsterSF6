"""Regression guards for combo_calc_index.json (incremental, no pipeline change).

The index legitimately contains raw action names (phase/normal entries the
loader never displays as text) and a few alias collisions, so absolute
zero-tolerance would fail every export. These guards therefore compare a
new payload against the previous one / a saved snapshot and fail only on
*regressions*: coverage drop, lost characters/controls/tokens/moves,
new raw-code names, new alias collisions, new token/name misjoins.
"""
from __future__ import annotations

import csv
import hashlib
import json
import re
from collections import defaultdict
from pathlib import Path

RAW_NAME_RE = re.compile(
    r"^(ATK|SPA|SAA|CAA|THR|NGS|NGA|NGD|DPA|DRD|BAS|DEM)_"
    r"|Sp\d"
    r"|_(Loop|WTM|NGA|NGD|TURNEND|Faint|Tama|Idle)(_|$|\()",
    re.IGNORECASE,
)
FRAME_FIELDS = ("startup", "active", "recovery", "on_hit", "on_block", "damage")
# v2 extended filled-count fields: a drop in any of these is a regression
# even when tokens/entries/completeness hold (cancel/attribute/drive/SA/
# total/first-active/special-keys/poison/followup/hits/combo-scale/scaling).
EXTENDED_FIELDS = (
    "cancel", "attribute",
    "drive_gain", "drive_loss_guard", "drive_loss_punish", "sa_gain",
    "total_frames", "first_active_frame",
    "required_special_keys", "consume_special_keys", "gain_special_keys",
    "applies_poison_on_hit", "triggers_poison_bloom_on_hit",
    "poison_bloom_damage", "poison_bloom_on_hit",
    "followup_parent_move_name_jp", "followup_child_variant", "followup_window",
    "variant_kind",
    "mmdk_hits", "combo_scale",
    "mmdk_scaling_inst", "mmdk_scaling_combo", "mmdk_scaling_start",
)
# v2 set-loss fields (per character/control). Compared only when the old
# summary carries them, so a v1 snapshot never false-fails.
SET_FIELDS = (
    "token_set", "alias_pairs", "modern_sp_only_true",
    "en_names", "id_to_jp_names",
)


def is_raw_name(name: str, action_name: str = "") -> bool:
    name = (name or "").strip()
    if not name:
        return True
    if action_name and name == action_name.strip():
        return True
    return bool(RAW_NAME_RE.search(name))


def _filled(value) -> bool:
    if value is None:
        return False
    if isinstance(value, bool):
        return value
    if isinstance(value, (list, tuple, dict, set)):
        return bool(value)
    return str(value).strip() not in ("", "|")


def summarize(payload: dict, misjoins: list[str] | None = None) -> dict:
    """Small, snapshot-able summary of an index payload."""
    characters = payload.get("characters") if isinstance(payload, dict) else None
    if not isinstance(characters, dict):
        return {"valid": False, "characters": {}}
    out_chars: dict[str, dict] = {}
    alias_targets: dict[tuple[str, str], set[str]] = defaultdict(set)
    raw_names: set[str] = set()
    blank_names = 0
    total_entries = 0
    for character, controls in characters.items():
        if not isinstance(controls, dict):
            continue
        char_summary: dict[str, dict] = {}
        for control, token_map in controls.items():
            if not isinstance(token_map, dict):
                continue
            entries = 0
            completeness = 0
            official_moves: set[str] = set()
            official_with_frame: set[str] = set()
            en_named: set[str] = set()
            action_ids: set[int] = set()
            token_set: set[str] = set()
            alias_pairs: set[str] = set()
            sp_only_true: set[str] = set()
            en_names: set[str] = set()
            id_to_jp: set[str] = set()
            filled_counts: dict[str, int] = {f: 0 for f in EXTENDED_FIELDS}
            for token, entry_list in token_map.items():
                if not isinstance(entry_list, list):
                    continue
                if entry_list:
                    token_set.add(str(token))
                for entry in entry_list:
                    if not isinstance(entry, dict):
                        continue
                    entries += 1
                    total_entries += 1
                    name = str(entry.get("move_name_jp") or "").strip()
                    action_name = str(entry.get("mmdk_action_name") or "").strip()
                    if not name:
                        blank_names += 1
                    elif is_raw_name(name, action_name):
                        raw_names.add(f"{character}|{action_name or name}")
                    else:
                        official_moves.add(name)
                        if any(_filled(entry.get(f)) for f in FRAME_FIELDS):
                            official_with_frame.add(name)
                        if _filled(entry.get("move_name_en")):
                            en_named.add(name)
                    completeness += sum(1 for f in FRAME_FIELDS if _filled(entry.get(f)))
                    for field in EXTENDED_FIELDS:
                        if _filled(entry.get(field)):
                            filled_counts[field] += 1
                    entry_ids = []
                    if isinstance(entry.get("mmdk_action_id"), int):
                        entry_ids.append(entry["mmdk_action_id"])
                    for extra_id in entry.get("mmdk_action_ids") or []:
                        if isinstance(extra_id, int) and extra_id not in entry_ids:
                            entry_ids.append(extra_id)
                    for action_id in entry_ids:
                        action_ids.add(action_id)
                        if name:
                            id_to_jp.add(f"{action_id}|{name}")
                    if entry.get("modern_sp_only") is True:
                        sp_only_true.add(f"{token}|{name}")
                    en_name = str(entry.get("move_name_en") or "").strip()
                    if en_name and name:
                        en_names.add(f"{name}={en_name}")
                    for alias in [action_name, *(entry.get("mmdk_action_aliases") or [])]:
                        alias = str(alias or "").strip()
                        if alias and name:
                            alias_targets[(character, alias)].add(name)
                            alias_pairs.add(f"{alias}|{name}")
            char_summary[control] = {
                "tokens": len(token_map),
                "entries": entries,
                "completeness": completeness,
                "official_moves": sorted(official_moves),
                "official_with_frame": len(official_with_frame),
                "en_named": len(en_named),
                "action_ids": sorted(action_ids),
                "token_set": sorted(token_set),
                "alias_pairs": sorted(alias_pairs),
                "modern_sp_only_true": sorted(sp_only_true),
                "en_names": sorted(en_names),
                "id_to_jp_names": sorted(id_to_jp),
                "filled_counts": filled_counts,
            }
        out_chars[character] = char_summary
    # A base alias shared by strength/OD variants of the same move
    # (SPA_Jatoben -> weak/medium/heavy/OD) or by a raw phase name and
    # its official name is the intended phase join, not a collision.
    # Only aliases joining distinct official moves count.
    def _collision_names(names: set[str]) -> set[str]:
        out = set()
        for name in names:
            if is_raw_name(name):
                continue
            out.add(re.sub(r"^(弱|中|強|OD|SA[123])\s*", "", name))
        return out

    collisions = sorted(
        f"{character}|{alias}|{'/'.join(sorted(names))}"
        for (character, alias), names in alias_targets.items()
        if len(_collision_names(names)) > 1
    )
    return {
        "valid": True,
        "summary_version": 2,
        "version": payload.get("version"),
        "total_entries": total_entries,
        "blank_names": blank_names,
        "raw_names": sorted(raw_names),
        "alias_collisions": collisions,
        "token_name_misjoins": sorted(misjoins or []),
        "characters": out_chars,
    }


def snapshot(payload: dict, frame_csv: Path | None = None) -> dict:
    summary = summarize(payload, token_name_misjoins(payload, frame_csv) if frame_csv else None)
    summary["snapshot_version"] = 2
    summary["payload_sha256"] = hashlib.sha256(
        json.dumps(payload, ensure_ascii=False, sort_keys=True).encode("utf-8")
    ).hexdigest()
    return summary


def compare(old: dict, new: dict, *, max_listed: int = 30) -> list[str]:
    """Regression list comparing two summaries (old -> new). Empty = pass."""
    problems: list[str] = []
    if not new.get("valid"):
        return ["new index has no characters object"]
    if not old.get("valid"):
        return problems
    old_chars, new_chars = old.get("characters", {}), new.get("characters", {})
    for character in sorted(set(old_chars) - set(new_chars)):
        problems.append(f"character lost: {character}")
    for character in sorted(set(old_chars) & set(new_chars)):
        for control in sorted(set(old_chars[character]) - set(new_chars[character])):
            problems.append(f"control lost: {character}/{control}")
        for control in sorted(set(old_chars[character]) & set(new_chars[character])):
            o, n = old_chars[character][control], new_chars[character][control]
            for key in ("tokens", "entries", "completeness", "official_with_frame", "en_named"):
                if n.get(key, 0) < o.get(key, 0):
                    problems.append(
                        f"coverage drop {character}/{control} {key}: {o.get(key)} -> {n.get(key)}"
                    )
            lost_moves = sorted(set(o.get("official_moves", [])) - set(n.get("official_moves", [])))
            for move in lost_moves[:max_listed]:
                problems.append(f"move name lost {character}/{control}: {move}")
            if len(lost_moves) > max_listed:
                problems.append(f"move name lost {character}/{control}: +{len(lost_moves)-max_listed} more")
            # v2 set-loss / filled-count checks; skipped for v1 snapshots
            # (fields absent in old) so old baselines never false-fail.
            for field in SET_FIELDS:
                if field not in o:
                    continue
                lost = sorted(set(o.get(field) or []) - set(n.get(field) or []))
                for item in lost[:max_listed]:
                    problems.append(f"{field} lost {character}/{control}: {item}")
                if len(lost) > max_listed:
                    problems.append(
                        f"{field} lost {character}/{control}: +{len(lost)-max_listed} more"
                    )
            if isinstance(o.get("filled_counts"), dict):
                for field, old_count in sorted(o["filled_counts"].items()):
                    new_count = (n.get("filled_counts") or {}).get(field, 0)
                    if isinstance(old_count, int) and new_count < old_count:
                        problems.append(
                            f"filled drop {character}/{control} {field}: "
                            f"{old_count} -> {new_count}"
                        )
            lost_ids = sorted(set(o.get("action_ids", [])) - set(n.get("action_ids", [])))
            if lost_ids:
                problems.append(
                    f"action ids lost {character}/{control}: {lost_ids[:max_listed]}"
                    + (f" +{len(lost_ids)-max_listed} more" if len(lost_ids) > max_listed else "")
                )
    if new.get("blank_names", 0) > old.get("blank_names", 0):
        problems.append(f"blank move names: {old.get('blank_names')} -> {new.get('blank_names')}")
    new_raw = sorted(set(new.get("raw_names", [])) - set(old.get("raw_names", [])))
    for item in new_raw[:max_listed]:
        problems.append(f"new raw-code name: {item}")
    if len(new_raw) > max_listed:
        problems.append(f"new raw-code name: +{len(new_raw)-max_listed} more")
    new_collisions = sorted(set(new.get("alias_collisions", [])) - set(old.get("alias_collisions", [])))
    for item in new_collisions[:max_listed]:
        problems.append(f"new alias collision: {item}")
    if len(new_collisions) > max_listed:
        problems.append(f"new alias collision: +{len(new_collisions)-max_listed} more")
    if old.get("token_name_misjoins") is not None and new.get("token_name_misjoins") is not None:
        new_misjoins = sorted(set(new["token_name_misjoins"]) - set(old["token_name_misjoins"]))
        for item in new_misjoins[:max_listed]:
            problems.append(f"new token/name misjoin: {item}")
        if len(new_misjoins) > max_listed:
            problems.append(f"new token/name misjoin: +{len(new_misjoins)-max_listed} more")
    return problems


_SLUG_ALIASES = {
    "chun_li": "chunli", "c_viper": "cviper",
    "dee_jay": "deejay", "e_honda": "ehonda",
    "akuma": "gouki_akuma", "mbison": "vega_mbison",
    "m_bison": "vega_mbison",
}


def _norm_token(token: str) -> str:
    token = re.sub(r"\s+", "", str(token or "")).upper()
    # Notation equivalence, mirroring exporter confidence rules:
    # JUMP投げ/8HP air forms, HOLD suffixes, throw spellings and
    # Drive Rush aliases are the same input, not misjoins.
    token = re.sub(r"^JUMP", "", token)
    token = re.sub(r"^[789](?=\d{2}|[A-Z])", "", token)
    token = token.replace("(タメ)", "HOLD")
    token = re.sub(r"HOLD[23]?$", "", token)
    token = re.sub(r"-\d+$", "", token)
    if token in ("LPLK", "LM"):
        token = "投げ"
    token = re.sub(r"^[46](?=投げ$)", "", token)
    if token in ("CR", "DR"):
        token = "66"
    token = token.replace("AUTO", "")
    token = token.replace("ANYANY", "PP").replace("ANY", "P")
    token = re.sub(r"(LPMP|LPHP|MPHP)$", "PP", token)
    token = re.sub(r"(LKMK|LKHK|MKHK)$", "KK", token)
    token = re.sub(r"PPP$", "PP", token)
    token = re.sub(r"KKK$", "KK", token)
    return token


def _expand_or(token: str) -> list[str]:
    """Mirror exporter expand_or_tokens: "5or6LM" -> ["5LM", "6LM"],
    "214LHorMH" -> ["214LH", "214MH"], "4or5or6KK" -> ["4KK", "5", "6KK"].
    Frame CSV manual tokens use this form; without expansion every
    or-alternative the exporter emits reads as a token/name misjoin."""
    source = str(token or "").strip()
    if not source:
        return []
    parts = [part for part in re.split(r"(?i)or", source) if part]
    if len(parts) <= 1:
        return [source]
    out = [parts[0]]
    for part in parts[1:]:
        if re.fullmatch(r"[A-Za-z]+", part):
            prefix = re.match(r"^(\d+)", parts[0])
            out.append((prefix.group(1) if prefix else "") + part)
        elif re.fullmatch(r"\d+", parts[0]):
            suffix = re.search(r"([A-Za-z]+)$", part)
            out[0] = parts[0] + (suffix.group(1) if suffix else "")
            out.append(part)
        else:
            out.append(part)
    return out


def _motion(token: str) -> str:
    token = _norm_token(token)
    token = re.sub(r"\(タメ\)", "", token).replace("[", "").replace("]", "")
    token = re.sub(r"(AUTOSP|SP|LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H)$", "", token)
    return token


def token_name_misjoins(payload: dict, frame_csv: Path) -> list[str]:
    """Entries whose token matches none of the frame rows for their move name.

    Catches wrong DB links of the Terry crouch-MP-claims-Crack-Shoot class.
    Only official (non-raw) names present in the frame CSV are checked;
    token variants are normalized (ANY/P, combined OD pairs).
    """
    if not frame_csv.exists():
        print(f"WARN token/name misjoin check skipped, frame CSV missing: {frame_csv}")
        return []
    frame_tokens: dict[tuple[str, str, str], set[str]] = defaultdict(set)
    with frame_csv.open(encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            character = _SLUG_ALIASES.get(
                str(row.get("character_slug") or "").strip().lower(),
                str(row.get("character_slug") or "").strip().lower(),
            )
            control = str(row.get("control_type") or "").strip().lower()
            name = str(row.get("move_name_jp") or "").strip()
            if not character or not name:
                continue
            for field in ("tokens_for_mode", "tokens_norm_for_mode", "manual_classic",
                          "manual_modern_full", "manual_modern_short"):
                for alt in re.split(r"[|/]", str(row.get(field) or "")):
                    for expanded in _expand_or(alt):
                        token = _norm_token(expanded)
                        if token:
                            frame_tokens[(character, control, name)].add(token)
    misjoins: set[str] = set()
    characters = payload.get("characters") if isinstance(payload, dict) else {}
    for character, controls in (characters or {}).items():
        if not isinstance(controls, dict):
            continue
        for control, token_map in controls.items():
            if not isinstance(token_map, dict):
                continue
            for token, entry_list in token_map.items():
                for entry in entry_list or []:
                    if not isinstance(entry, dict):
                        continue
                    name = str(entry.get("move_name_jp") or "").strip()
                    if not name or is_raw_name(name, str(entry.get("mmdk_action_name") or "")):
                        continue
                    known = frame_tokens.get((character, control, name))
                    if known and _norm_token(token) not in known and _motion(token) not in {_motion(k) for k in known}:
                        misjoins.add(f"{character}/{control} token {token} -> {name}")
    return sorted(misjoins)


def format_summary(summary: dict) -> str:
    chars = summary.get("characters", {})
    completeness = sum(
        c.get("completeness", 0) for controls in chars.values() for c in controls.values()
    )
    official = sum(
        len(c.get("official_moves", [])) for controls in chars.values() for c in controls.values()
    )
    sp_only = sum(
        len(c.get("modern_sp_only_true", []))
        for controls in chars.values() for c in controls.values()
    )
    return (
        f"characters={len(chars)} entries={summary.get('total_entries', 0)} "
        f"modern_sp_only_true={sp_only} "
        f"official_moves={official} completeness={completeness} "
        f"raw_names={len(summary.get('raw_names', []))} "
        f"alias_collisions={len(summary.get('alias_collisions', []))} "
        f"blank_names={summary.get('blank_names', 0)}"
    )


# ---------------------------------------------------------------------------
# Simple update flow: existing index / manual inputs are not ground truth,
# so diffs vs the previous index are a report for review during the update,
# not a blocking wall. Only structural catastrophes hard-fail.
# ---------------------------------------------------------------------------

_PROBLEM_CLASSES = (
    ("character lost", "character/control lost"),
    ("control lost", "character/control lost"),
    ("new alias collision", "new alias collisions"),
    ("new token/name misjoin", "new token/name misjoins"),
    ("new raw-code name", "new raw-code names"),
    ("blank move names", "blank move names"),
    ("move name lost", "move names lost"),
    ("en_names lost", "EN names lost"),
    ("modern_sp_only_true lost", "modern_sp_only flags lost"),
    ("token_set lost", "tokens lost"),
    ("alias_pairs lost", "alias pairs lost"),
    ("id_to_jp_names lost", "action-id/name pairs lost"),
    ("action ids lost", "action ids lost"),
    ("coverage drop", "coverage drops"),
    ("filled drop", "filled-count drops"),
)


def classify_problems(problems: list[str]) -> dict[str, list[str]]:
    """Group compare() problem lines by class for the update report."""
    grouped: dict[str, list[str]] = defaultdict(list)
    for problem in problems:
        label = "other"
        for prefix, name in _PROBLEM_CLASSES:
            if problem.startswith(prefix):
                label = name
                break
        grouped[label].append(problem)
    return dict(grouped)


def hard_problems(old: dict, new: dict, problems: list[str]) -> list[str]:
    """Structural catastrophes only: lost character/control, blank-name
    growth, raw-code explosion, or a collapse in total/per-character
    entries. Everything else is report-only (manual inputs and the old
    index are not ground truth; diffs are reviewed from the report)."""
    hard = [
        p for p in problems
        if p.startswith(("character lost", "control lost", "blank move names"))
    ]
    raw_growth = len(new.get("raw_names", [])) - len(old.get("raw_names", []))
    if raw_growth > 50:
        hard.append(f"raw-code name explosion: +{raw_growth} new raw names")
    old_total = old.get("total_entries", 0)
    new_total = new.get("total_entries", 0)
    if old_total and new_total < old_total * 0.8:
        hard.append(f"total entries collapse: {old_total} -> {new_total}")
    for character, controls in (old.get("characters") or {}).items():
        for control, summary in (controls or {}).items():
            old_entries = summary.get("entries", 0)
            new_entries = (
                ((new.get("characters") or {}).get(character) or {})
                .get(control, {})
                .get("entries", 0)
            )
            if old_entries >= 20 and new_entries < old_entries * 0.6:
                hard.append(
                    f"entries collapse {character}/{control}: "
                    f"{old_entries} -> {new_entries}"
                )
    return hard


def write_update_report(
    path: Path,
    old: dict,
    new: dict,
    problems: list[str],
    hard: list[str],
    extra_lines: list[str] | None = None,
    extra_sections: list[str] | None = None,
) -> Path:
    """Grouped diff report Remy reads after an update run; takebe only
    needs the summary counts printed by the exporter."""
    grouped = classify_problems(problems)
    lines = [
        "# Lab Monster frame-data update report",
        "",
        "Diff of the candidate combo_calc_index.json vs the existing",
        "index. Existing/manual inputs are not ground truth: items here",
        "are for review/fix during the update, not automatic failures.",
        "If hard failures are listed, the index was NOT written.",
        "",
        f"- old: {format_summary(old)}",
        f"- new: {format_summary(new)}",
        f"- problem lines: {len(problems)} "
        "(capped '+N more' lines represent more underlying items)",
        f"- hard failures: {len(hard)}",
    ]
    for line in extra_lines or []:
        lines.append(f"- {line}")
    lines += ["", "## Hard failures", ""]
    lines += [f"- {item}" for item in hard] or ["- none"]
    for label in sorted(grouped, key=lambda k: -len(grouped[k])):
        items = grouped[label]
        lines += ["", f"## {label} ({len(items)} lines)", ""]
        lines += [f"- {item}" for item in items[:60]]
        if len(items) > 60:
            lines.append(f"- ... +{len(items) - 60} more lines in this class")
    for section in extra_sections or []:
        lines += ["", section]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path
