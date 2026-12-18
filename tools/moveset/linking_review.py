#!/usr/bin/env python3
"""Linking gate for frame-name / action-input linking sheets.

Full automation is the goal: exact/likely proposals auto-apply, manual
values are fallback/override only, and nothing here stops the pipeline.
Rows with no proposal (unknown, or modern_short not applicable) and
ambiguous rows that could misjoin are written to
Context/linking_review.csv with evidence for Remy/the update report;
existing manual values are kept and nothing is guessed.  Optional
`decision` entries (approve / manual / ignore, with `reason`) in that
file are copied to the persistent Context/linking_review_decisions.csv
and applied on the next run.

A baseline (Context/linking_baseline.json) records the last checked
state so long-standing unresolved rows are reported once, not every
run; it is created/refreshed automatically.  Only missing/empty source
sheets hard-fail.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONTEXT = ROOT / "Context"
FRAME_CSV = CONTEXT / "frame_command_mapping.csv"
ENRICHED_CSV = CONTEXT / "mmdk_action_mapping_enriched.csv"
OVERRIDES_CSV = CONTEXT / "move_action_overrides.csv"
BASELINE = CONTEXT / "linking_baseline.json"
REVIEW_CSV = CONTEXT / "linking_review.csv"
DECISIONS_CSV = CONTEXT / "linking_review_decisions.csv"

REVIEW_FIELDS = [
    "key", "kind", "character", "item", "current", "proposal",
    "evidence", "decision", "manual_value",
    # Every decision records why, in-repo, so the flow works without
    # Remy/chat context: a maintainer can audit or reverse it later.
    "reason",
]


def read_csv(path: Path) -> tuple[list[str], list[dict[str, str]]]:
    if not path.exists():
        return [], []
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        return list(reader.fieldnames or []), [
            {k: (v or "") for k, v in row.items() if k} for row in reader
        ]


REQUIRED_SOURCES = (
    (FRAME_CSV, ("character_slug", "control_type", "move_name_jp",
                 "manual_classic", "manual_modern_full", "manual_modern_short")),
    (ENRICHED_CSV, ("character_slug", "action_id", "manual_tokens",
                    "modern_full", "modern_short")),
    (OVERRIDES_CSV, ("character_slug", "move_name_jp", "action_id",
                     "candidate_action_ids")),
)


def validate_sources() -> list[str]:
    """Missing/empty source sheets are a hard failure, never a PASS."""
    errors: list[str] = []
    for path, required in REQUIRED_SOURCES:
        if not path.exists():
            errors.append(f"missing source CSV: {path}")
            continue
        fields, rows = read_csv(path)
        if not fields:
            errors.append(f"empty source CSV (no header): {path}")
            continue
        missing = [c for c in required if c not in fields]
        if missing:
            errors.append(
                f"source CSV {path} missing column(s): {', '.join(missing)}")
        if not any(any(v.strip() for v in row.values()) for row in rows):
            errors.append(f"empty source CSV (no data rows): {path}")
    return errors


def write_csv(path: Path, fields: list[str], rows: list[dict[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def digest(*parts: str) -> str:
    return hashlib.sha256("\x1f".join(parts).encode("utf-8")).hexdigest()[:16]


def frame_key(row: dict[str, str]) -> str:
    control = row.get('control_type', '').strip().lower()
    return f"frame|{row.get('character_slug','')}|{control}|{row.get('move_name_jp','')}"


def action_key(row: dict[str, str]) -> str:
    key = f"action|{row.get('character_slug','')}|{row.get('action_id','')}"
    # Same slug+action_id can recur with different triggers; include the
    # trigger signature (as in the enriched exporter) when it is present.
    trigger = [row.get(c, '').strip() for c in (
        'trigger_norm_command_no', 'trigger_norm_command_index',
        'trigger_norm_ok_key_flags', 'trigger_norm_attribute')]
    if any(trigger):
        key += "|" + "|".join(trigger)
    return key


def override_key(row: dict[str, str]) -> str:
    return f"override|{row.get('character_slug','')}|{row.get('move_name_jp','')}"


def snapshot() -> dict:
    _, frame = read_csv(FRAME_CSV)
    _, enriched = read_csv(ENRICHED_CSV)
    _, overrides = read_csv(OVERRIDES_CSV)
    return {
        "frame": {
            frame_key(r): digest(
                r.get("manual_classic", ""), r.get("manual_modern_full", ""),
                r.get("manual_modern_short", ""), r.get("tokens_for_mode", ""),
                r.get("match_status", ""),
            ) for r in frame
        },
        "action": {
            action_key(r): digest(
                r.get("manual_tokens", ""), r.get("modern_full", ""),
                r.get("modern_short", ""), r.get("suggested_tokens", ""),
                r.get("candidate_moves", ""), r.get("frame_link_move_name_jp", ""),
            ) for r in enriched
        },
        "override": {
            override_key(r): digest(
                r.get("action_id", ""), r.get("candidate_action_ids", ""),
            ) for r in overrides
        },
    }


def action_name_token(name: str) -> str:
    """Token literally encoded in an action name, else '' (no guessing)."""
    base = re.sub(r"\(\d+\)$", "", (name or "").strip())
    m = re.fullmatch(r"(?:ATK_)?([1-9](?:LP|MP|HP|LK|MK|HK|P|K))", base)
    if m:
        return m.group(1)
    m = re.fullmatch(
        r"(?:ATK_)?(236|214|623|421|41236|63214|360|720|22|66|44)"
        r"(LP|MP|HP|LK|MK|HK|PP|KK|P|K)", base)
    return "".join(m.groups()) if m else ""


def single(value: str) -> str:
    parts = [p.strip() for p in re.split(r"[|/]", value or "") if p.strip()]
    return parts[0] if len(parts) == 1 else ""


# SP as a token (SP, 4SP, AUTOSP), not letters inside a word (SPIN, XSP).
SP_TOKEN_RE = re.compile(r"(?<![A-Za-z])(?:AUTO)?SP(?![A-Za-z])", re.IGNORECASE)


CLEAN_SHORT_RE = re.compile(
    r"^(?:[1-9]|2\(タメ\)|4\(タメ\))?(?:AUTO)?SP$", re.IGNORECASE)


def clean_short(value: str) -> bool:
    """True for a real SP shortcut token (SP, 4SP, AUTOSP).

    Base-mapped modern tokens sometimes glue short+full together
    (5SP236M); those are ambiguous artifacts, never auto-applied.
    """
    return bool(CLEAN_SHORT_RE.match((value or "").strip()))


def sp_alternatives(value: str) -> list[str]:
    parts = [p.strip() for p in re.split(r"[|/]", value or "") if p.strip()]
    return sorted({p for p in parts if SP_TOKEN_RE.search(p)})


# Official Modern command for some plain normals is a chain sequence
# (Ingrid/Ryu crouch LP "2L-2L": pressing 2L alone executes crouch LK,
# so the second press is required for crouch LP; Ken "Lor2L-2L",
# Dhalsim "1L-2L", Blanka "AutoL-L", Lily standing LP "L-L"). The
# chain IS the input -- never collapse it to the last segment, that
# would instruct the wrong move. Hand-filled manual_modern_full
# shorthand ("2L") is upgraded to the official chain when evidence
# (tokens_modern / base_mapped_tokens_modern) carries it.
# Target/auto-combo and SA follow-up sequences keep their full
# hyphenated token as before.
PLAIN_NORMAL_ACTION_RE = re.compile(
    r"^ATK_[1-9](?:LP|MP|HP|LK|MK|HK)(?:_B|_C|\(\d+\))?$")
PLAIN_NORMAL_NAME_RE = re.compile(r"^(?:立ち|しゃがみ|ジャンプ)(?:弱|中|強)[PK]")
SIMPLE_PRESS_RE = re.compile(
    r"^(?:Auto|[1-9])?[LMH](?:or[1-9]?[LMH])?$", re.IGNORECASE)


def chain_sequence_token(token: str, *, action_name: str = "",
                         move_name: str = "", evidence: str = "") -> str:
    value = (token or "").strip()
    ev = (evidence or "").strip()
    if "-" not in ev:
        return value
    if not (PLAIN_NORMAL_ACTION_RE.match((action_name or "").strip())
            or PLAIN_NORMAL_NAME_RE.match((move_name or "").strip())):
        return value
    parts = [p.strip() for p in ev.split("-") if p.strip()]
    if len(parts) > 1 and all(SIMPLE_PRESS_RE.match(p) for p in parts) \
            and value in ("", parts[-1]):
        return ev
    return value


def load_decisions() -> dict[str, dict[str, str]]:
    decisions: dict[str, dict[str, str]] = {}
    for path in (DECISIONS_CSV, REVIEW_CSV):
        _, rows = read_csv(path)
        for row in rows:
            if row.get("key") and row.get("decision", "").strip():
                decisions[row["key"]] = row
    return decisions


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", action="store_true",
                        help="record current sheets as the pre-update baseline")
    parser.add_argument("--check", action="store_true",
                        help="auto-apply exact links; stop on new/ambiguous")
    args = parser.parse_args()
    source_errors = validate_sources()
    if source_errors:
        for error in source_errors:
            print(f"FAIL: {error}")
        print("Linking gate FAIL: source CSVs missing/empty; nothing written.")
        return 2
    if args.baseline:
        BASELINE.write_text(json.dumps(snapshot(), ensure_ascii=False, indent=1),
                            encoding="utf-8")
        print(f"Linking baseline saved: {BASELINE}")
        return 0
    if not args.check:
        parser.print_help()
        return 2

    if BASELINE.exists():
        baseline = json.loads(BASELINE.read_text(encoding="utf-8"))
    else:
        # Auto-baseline: no extra manual step.  Everything unresolved is
        # still reported this run; the baseline refresh at the end makes
        # later runs report only new/changed rows.
        print("Linking: no baseline yet, creating one automatically")
        baseline = {"frame": {}, "action": {}, "override": {}}
    decisions = load_decisions()

    frame_fields, frame = read_csv(FRAME_CSV)
    enriched_fields, enriched = read_csv(ENRICHED_CSV)
    override_fields, overrides = read_csv(OVERRIDES_CSV)
    review: list[dict[str, str]] = []
    auto = applied = 0

    def gate(key: str, kind: str, character: str, item: str, current: str,
             proposal: str, evidence: str, apply_fn) -> None:
        nonlocal applied
        decision = decisions.get(key, {})
        choice = decision.get("decision", "").strip().lower()
        if choice == "ignore":
            return
        if choice == "approve" and proposal and "|" not in proposal:
            apply_fn(proposal)
            applied += 1
            return
        if choice == "manual" and decision.get("manual_value", "").strip():
            apply_fn(decision["manual_value"].strip())
            applied += 1
            return
        review.append({
            "key": key, "kind": kind, "character": character, "item": item,
            "current": current, "proposal": proposal, "evidence": evidence,
            "decision": decision.get("decision", ""),
            "manual_value": decision.get("manual_value", ""),
            "reason": decision.get("reason", ""),
        })

    # --- frame name -> input -------------------------------------------------
    for row in frame:
        control = row.get("control_type", "").strip().lower()
        if control == "modern":
            chain = chain_sequence_token(
                row.get("manual_modern_full", ""),
                move_name=row.get("move_name_jp", ""),
                evidence=row.get("tokens_modern", ""))
            if chain != row.get("manual_modern_full", "").strip():
                row["manual_modern_full"] = chain
                auto += 1
        # Modern rows need the SP shortcut reviewed too, not just the full
        # input; classic rows only carry manual_classic.
        fields = (["manual_classic"] if control == "classic"
                  else ["manual_modern_full", "manual_modern_short"])
        blank = [f for f in fields if not row.get(f, "").strip()]
        if not blank:
            continue
        key = frame_key(row)
        changed = baseline.get("frame", {}).get(key) != digest(
            row.get("manual_classic", ""), row.get("manual_modern_full", ""),
            row.get("manual_modern_short", ""), row.get("tokens_for_mode", ""),
            row.get("match_status", ""))
        if not changed:
            continue  # long-standing unresolved, already in baseline
        token = row.get("tokens_for_mode", "").strip()
        evidence = (
            f"match_status={row.get('match_status','')} "
            f"tokens_classic={row.get('tokens_classic','')} "
            f"tokens_modern={row.get('tokens_modern','')} "
            f"startup={row.get('startup','')} damage={row.get('damage','')}")
        for field in blank:
            if field == "manual_modern_short":
                shorts = (sp_alternatives(row.get("tokens_modern", ""))
                          or sp_alternatives(token))
                if len(shorts) == 1 and clean_short(shorts[0]):
                    row[field] = shorts[0]
                    auto += 1
                else:
                    gate(key + "|manual_modern_short", "frame_modern_short",
                         row.get("character_slug", ""),
                         f"{control} {row.get('move_name_jp','')} "
                         "manual_modern_short", "",
                         "|".join(shorts), evidence,
                         lambda v, r=row, f=field: r.__setitem__(f, v))
            elif row.get("match_status") == "match" and token and "|" not in token:
                row[field] = chain_sequence_token(
                    token, move_name=row.get("move_name_jp", ""),
                    evidence=token)
                auto += 1
            else:
                gate(key, "frame_input", row.get("character_slug", ""),
                     f"{control} {row.get('move_name_jp','')}", "",
                     token, evidence,
                     lambda v, r=row, f=field: r.__setitem__(f, v))

    # --- mmdk action -> input ------------------------------------------------
    for row in enriched:
        chain = chain_sequence_token(
            row.get("modern_full", ""),
            action_name=row.get("action_name", ""),
            evidence=single(row.get("base_mapped_tokens_modern", "")))
        if chain != row.get("modern_full", "").strip():
            row["modern_full"] = chain
            auto += 1
        # Blank modern_full/modern_short are reviewed even when the classic
        # manual_tokens are already filled.
        if (row.get("manual_tokens", "").strip()
                and row.get("modern_full", "").strip()
                and row.get("modern_short", "").strip()):
            continue
        key = action_key(row)
        changed = baseline.get("action", {}).get(key) != digest(
            row.get("manual_tokens", ""), row.get("modern_full", ""),
            row.get("modern_short", ""), row.get("suggested_tokens", ""),
            row.get("candidate_moves", ""), row.get("frame_link_move_name_jp", ""))
        if not changed:
            continue
        if not row.get("manual_tokens", "").strip():
            suggested = row.get("suggested_tokens", "").strip()
            # Compare token sources only: candidate_moves holds move *names*,
            # so it can never corroborate a suggested token.
            exact_sources = {
                action_name_token(row.get("action_name", "")),
                single(row.get("candidate_tokens", "")),
                single(row.get("ok_key_flags_mapped_tokens", "")),
                single(row.get("base_mapped_tokens", "")),
            } - {""}
            if suggested and exact_sources == {suggested}:
                row["manual_tokens"] = suggested
                modern = chain_sequence_token(
                    single(row.get("base_mapped_tokens_modern", "")),
                    action_name=row.get("action_name", ""),
                    evidence=single(row.get("base_mapped_tokens_modern", "")))
                if modern and not row.get("modern_full", "").strip():
                    row["modern_full"] = modern
                auto += 1
            else:
                gate(key, "action_input", row.get("character_slug", ""),
                     f"{row.get('action_id','')} {row.get('action_name','')}", "",
                     suggested,
                     f"candidate_moves={row.get('candidate_moves','')} "
                     f"candidate_startup/damage={row.get('candidate_startup','')}/"
                     f"{row.get('candidate_damage','')} "
                     f"frame_link={row.get('frame_link_move_name_jp','')} "
                     f"base_tokens={row.get('base_mapped_tokens','')} "
                     f"ok_key_tokens={row.get('ok_key_flags_mapped_tokens','')} "
                     f"exact_sources={sorted(exact_sources)}",
                     lambda v, r=row: r.__setitem__("manual_tokens", v))
        if not row.get("manual_tokens", "").strip():
            continue  # modern review follows once the classic input resolves
        for field in ("modern_full", "modern_short"):
            if row.get(field, "").strip():
                continue
            proposal = (
                chain_sequence_token(
                    single(row.get("base_mapped_tokens_modern", "")),
                    action_name=row.get("action_name", ""),
                    evidence=single(row.get("base_mapped_tokens_modern", "")))
                if field == "modern_full"
                else "|".join(sp_alternatives(
                    row.get("base_mapped_tokens_modern", ""))))
            if (proposal and "|" not in proposal
                    and (field != "modern_short" or clean_short(proposal))):
                row[field] = proposal
                auto += 1
                continue
            gate(key + "|" + field, "action_" + field,
                 row.get("character_slug", ""),
                 f"{row.get('action_id','')} {row.get('action_name','')} {field}",
                 "", proposal,
                 f"manual_tokens={row.get('manual_tokens','')} "
                 f"modern_full={row.get('modern_full','')} "
                 f"base_tokens_modern={row.get('base_mapped_tokens_modern','')} "
                 f"candidate_moves={row.get('candidate_moves','')} "
                 f"frame_link={row.get('frame_link_move_name_jp','')}",
                 lambda v, r=row, f=field: r.__setitem__(f, v))

    # --- frame move -> action id (overrides) ---------------------------------
    for row in overrides:
        key = override_key(row)
        changed = baseline.get("override", {}).get(key) != digest(
            row.get("action_id", ""), row.get("candidate_action_ids", ""))
        candidates = [c.strip() for c in
                      row.get("candidate_action_ids", "").split(",") if c.strip()]
        chosen = row.get("action_id", "").strip()
        if not chosen and len(candidates) == 1:
            row["action_id"] = candidates[0]
            auto += 1
            continue
        if not changed:
            continue
        if chosen and chosen in candidates and len(candidates) == 1:
            continue
        gate(key, "move_action", row.get("character_slug", ""),
             row.get("move_name_jp", ""), chosen,
             "|".join(candidates),
             f"candidate_names={row.get('candidate_action_names','')} "
             f"note={row.get('note','')}",
             lambda v, r=row: r.__setitem__("action_id", v))

    if frame_fields:
        write_csv(FRAME_CSV, frame_fields, frame)
    if enriched_fields:
        write_csv(ENRICHED_CSV, enriched_fields, enriched)
    if override_fields:
        write_csv(OVERRIDES_CSV, override_fields, overrides)

    # Persist every decision the user has made so sheet regeneration keeps it.
    decided = [d for d in decisions.values() if d.get("decision", "").strip()]
    if decided:
        write_csv(DECISIONS_CSV, REVIEW_FIELDS, decided)
    write_csv(REVIEW_CSV, REVIEW_FIELDS, review)
    # Refresh the baseline to the state just checked (sheets already
    # written above), so unresolved rows are reported once.  Decisions
    # persist separately and keep applying after sheet regeneration.
    BASELINE.write_text(json.dumps(snapshot(), ensure_ascii=False, indent=1),
                        encoding="utf-8")

    unknown = sum(1 for r in review if not r["proposal"])
    ambiguous = len(review) - unknown
    print(f"Linking: {auto} exact/likely auto-applied, "
          f"{applied} decision(s) applied, {unknown} unknown and "
          f"{ambiguous} ambiguous reported (not blocking)")
    if review:
        print(f"Report: {REVIEW_CSV} (for Remy/update report; optional "
              "decision=approve/manual/ignore + reason applies next run)")
        for item in review[:10]:
            print(f"  {item['kind']} {item['character']} {item['item']} "
                  f"proposal={item['proposal'] or '-'}")
        if len(review) > 10:
            print(f"  ... and {len(review) - 10} more in the report")
    print("Linking gate PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
