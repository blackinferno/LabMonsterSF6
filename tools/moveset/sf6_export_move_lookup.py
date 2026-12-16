"""
sf6_export_move_lookup.py
Generates move_lookup.json from mmdk_action_mapping_enriched.csv.

Output: SF6Trial/reframework/data/sf6_trials/move_lookup.json
Format:
{
  "ryu": {
    "classic": {"LP": [600,601,602], "236LP": [900], ...},
    "modern":  {"L": [600,601,602], "SP": [904], ...}
  },
  ...
}

The Lua trainer uses this to resolve user-entered notation → action_id(s).
Multiple action_ids per token means any variant (stand/crouch/etc) is accepted.
"""

import csv
import json
import os
from collections import defaultdict

SCRIPT_DIR  = os.path.dirname(os.path.abspath(__file__))
CSV_PATH    = os.path.join(SCRIPT_DIR, "Context", "mmdk_action_mapping_enriched.csv")
OUTPUT_PATH = os.path.join(SCRIPT_DIR, "..", "..", "SF6Trial",
                           "reframework", "data", "sf6_trials", "move_lookup.json")

def add_token(lookup, token, action_id):
    token = token.strip()
    if not token:
        return
    if token not in lookup:
        lookup[token] = []
    if action_id not in lookup[token]:
        lookup[token].append(action_id)

def build_lookup():
    # {char_slug: {"classic": {token: [action_id,...]}, "modern": {token: [...]}}}
    data = defaultdict(lambda: {"classic": {}, "modern": {}})

    with open(CSV_PATH, encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            char   = row["character_slug"].strip()
            raw_id = row["action_id"].strip()
            if not char or not raw_id:
                continue
            try:
                action_id = int(raw_id)
            except ValueError:
                continue

            classic = data[char]["classic"]
            modern  = data[char]["modern"]

            # Classic: manual_tokens (may contain | for alternatives)
            for tok in row.get("manual_tokens", "").split("|"):
                add_token(classic, tok, action_id)

            # Modern: prefer modern_short, fall back to modern_full
            short = row.get("modern_short", "").strip()
            full  = row.get("modern_full",  "").strip()
            modern_tok = short if short else full
            for tok in modern_tok.split("|"):
                add_token(modern, tok, action_id)

    return {char: dict(modes) for char, modes in sorted(data.items())}

def main():
    os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)
    lookup = build_lookup()

    # Stats
    for char, modes in sorted(lookup.items()):
        c = len(modes["classic"])
        m = len(modes["modern"])
        print(f"  {char:20s}  classic={c:3d}  modern={m:3d}")

    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(lookup, f, ensure_ascii=False, indent=2)

    print(f"\nWrote {OUTPUT_PATH}")
    print(f"Characters: {len(lookup)}")

if __name__ == "__main__":
    main()
