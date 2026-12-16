#!/usr/bin/env python3
"""
Fetch completed release-linked tasks from Notion.

Usage:
  python tools/notion/notion_release_tasks.py --version 1.0.2
  python tools/notion/notion_release_tasks.py --version 1.0.2 --output json
  python tools/notion/notion_release_tasks.py --version 1.0.2 --output update-bullets

Auth:
  Set NOTION_TOKEN in your environment.
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import sys
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Dict, Iterable, List, Optional, Sequence

NOTION_API_BASE = "https://api.notion.com/v1"
NOTION_VERSION = "2022-06-28"


def _norm_version(value: str) -> str:
    return str(value or "").strip().lower().removeprefix("v")


def _norm_status(value: str) -> str:
    text = str(value or "").strip().lower()
    return re.sub(r"[\s_-]+", "", text)


def _dedupe_keep_order(values: Iterable[str]) -> List[str]:
    out: List[str] = []
    seen = set()
    for item in values:
        key = str(item or "").strip()
        if not key or key in seen:
            continue
        seen.add(key)
        out.append(key)
    return out


def _ensure_list(value) -> List:
    return list(value) if isinstance(value, list) else []


@dataclass
class NotionClient:
    token: str

    def _request(self, method: str, path: str, payload: Optional[dict] = None) -> dict:
        url = f"{NOTION_API_BASE}{path}"
        data = None
        headers = {
            "Authorization": f"Bearer {self.token}",
            "Notion-Version": NOTION_VERSION,
        }
        if payload is not None:
            data = json.dumps(payload).encode("utf-8")
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(url, data=data, method=method.upper(), headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as err:
            body = ""
            try:
                body = err.read().decode("utf-8", errors="replace")
            except Exception:
                pass
            raise RuntimeError(f"Notion API error {err.code} on {path}: {body}") from err
        except urllib.error.URLError as err:
            raise RuntimeError(f"Notion API request failed on {path}: {err}") from err

    def search_databases(self, query: str) -> List[dict]:
        payload = {
            "query": query,
            "filter": {"property": "object", "value": "database"},
            "page_size": 100,
        }
        data = self._request("POST", "/search", payload)
        return _ensure_list(data.get("results"))

    def query_database(self, database_id: str, payload: Optional[dict] = None) -> List[dict]:
        req = dict(payload or {})
        req.setdefault("page_size", 100)
        out: List[dict] = []
        cursor = None
        while True:
            body = dict(req)
            if cursor:
                body["start_cursor"] = cursor
            data = self._request("POST", f"/databases/{database_id}/query", body)
            out.extend(_ensure_list(data.get("results")))
            if not data.get("has_more"):
                break
            cursor = data.get("next_cursor")
            if not cursor:
                break
        return out

    def fetch_page(self, page_id: str) -> dict:
        return self._request("GET", f"/pages/{page_id}")

    def update_page_properties(self, page_id: str, properties: dict) -> dict:
        return self._request("PATCH", f"/pages/{page_id}", {"properties": properties})


def extract_rich_text(prop: dict) -> str:
    texts = []
    for node in _ensure_list((prop or {}).get("rich_text")):
        plain = str(node.get("plain_text") or "")
        if plain:
            texts.append(plain)
    return "".join(texts).strip()


def extract_title(prop: dict) -> str:
    texts = []
    for node in _ensure_list((prop or {}).get("title")):
        plain = str(node.get("plain_text") or "")
        if plain:
            texts.append(plain)
    return "".join(texts).strip()


def extract_status(prop: dict) -> str:
    if not isinstance(prop, dict):
        return ""
    status = prop.get("status")
    if isinstance(status, dict) and status.get("name"):
        return str(status["name"]).strip()
    select = prop.get("select")
    if isinstance(select, dict) and select.get("name"):
        return str(select["name"]).strip()
    return ""


def extract_relation_ids(prop: dict) -> List[str]:
    relations = _ensure_list((prop or {}).get("relation"))
    out = []
    for rel in relations:
        rel_id = str((rel or {}).get("id") or "").strip()
        if rel_id:
            out.append(rel_id)
    return _dedupe_keep_order(out)


def get_page_title(page: dict) -> str:
    properties = page.get("properties") if isinstance(page, dict) else {}
    if not isinstance(properties, dict):
        return ""
    for prop in properties.values():
        if isinstance(prop, dict) and prop.get("type") == "title":
            title = extract_title(prop)
            if title:
                return title
    return ""


def find_database_id(client: NotionClient, title: str) -> str:
    results = client.search_databases(title)
    if not results:
        raise RuntimeError(f"Database '{title}' not found in Notion search.")
    exact = None
    fallback = None
    for item in results:
        db_title = ""
        title_nodes = _ensure_list(item.get("title"))
        if title_nodes:
            db_title = "".join(str(node.get("plain_text") or "") for node in title_nodes).strip()
        if not fallback:
            fallback = item
        if db_title.lower() == title.lower():
            exact = item
            break
    chosen = exact or fallback
    db_id = str((chosen or {}).get("id") or "").strip()
    if not db_id:
        raise RuntimeError(f"Database '{title}' found, but id is missing.")
    return db_id


def find_release_page(
    client: NotionClient,
    release_db_id: str,
    version: str,
    version_property: str = "Version",
) -> dict:
    rows = client.query_database(
        release_db_id,
        payload={
            "filter": {
                "property": version_property,
                "title": {"equals": version},
            }
        },
    )
    if rows:
        return rows[0]

    normalized_target = _norm_version(version)
    rows = client.query_database(release_db_id)
    for row in rows:
        properties = row.get("properties", {})
        prop = properties.get(version_property, {})
        found = extract_title(prop)
        if _norm_version(found) == normalized_target:
            return row
    raise RuntimeError(f"Release page not found for version '{version}'.")


def collect_release_items(
    client: NotionClient,
    version: str,
    release_db_title: str = "LM_Releases",
    roadmap_rel_prop: str = "Related Roadmap Items",
    bugs_rel_prop: str = "Related Bugs",
    techdebt_rel_prop: str = "Related Tech Debt",
    version_property: str = "Version",
    include_non_completed: bool = False,
) -> dict:
    release_db_id = find_database_id(client, release_db_title)
    release_page = find_release_page(client, release_db_id, version, version_property=version_property)
    props = release_page.get("properties", {})

    roadmap_ids = extract_relation_ids(props.get(roadmap_rel_prop, {}))
    bug_ids = extract_relation_ids(props.get(bugs_rel_prop, {}))
    techdebt_ids = extract_relation_ids(props.get(techdebt_rel_prop, {}))

    completed_roadmap_status = {"done", "completed"}
    fixed_bug_status = {"fixed", "done", "closed", "resolved"}
    completed_techdebt_status = {"done", "completed", "closed"}

    def collect(ids: Sequence[str], done_set: set[str]) -> List[dict]:
        out = []
        for page_id in ids:
            page = client.fetch_page(page_id)
            title = get_page_title(page)
            properties = page.get("properties", {})
            status_raw = extract_status(properties.get("Status", {}))
            status_norm = _norm_status(status_raw)
            if not include_non_completed and status_norm and status_norm not in done_set:
                continue
            out.append(
                {
                    "id": str(page.get("id") or ""),
                    "title": title,
                    "status": status_raw,
                    "url": str(page.get("url") or ""),
                }
            )
        return out

    roadmap = collect(roadmap_ids, completed_roadmap_status)
    bugs = collect(bug_ids, fixed_bug_status)
    techdebt = collect(techdebt_ids, completed_techdebt_status)

    all_titles = _dedupe_keep_order(
        [entry["title"] for entry in roadmap + bugs + techdebt if entry.get("title")]
    )
    return {
        "version": version,
        "release_page_id": str(release_page.get("id") or ""),
        "release_page_url": str(release_page.get("url") or ""),
        "roadmap": roadmap,
        "bugs": bugs,
        "techdebt": techdebt,
        "completed_titles": all_titles,
    }


def render_markdown(payload: dict) -> str:
    version = payload.get("version", "")
    lines = [f"# Notion Completed Tasks for v{version}", ""]
    if payload.get("release_page_url"):
        lines.append(f"- Release page: {payload['release_page_url']}")
        lines.append("")
    groups = [
        ("Roadmap (Done)", payload.get("roadmap", [])),
        ("Bugs (Fixed)", payload.get("bugs", [])),
        ("Tech Debt (Done)", payload.get("techdebt", [])),
    ]
    for label, items in groups:
        lines.append(f"## {label}")
        if not items:
            lines.append("- (none)")
            lines.append("")
            continue
        for item in items:
            title = item.get("title") or "(untitled)"
            status = item.get("status") or ""
            if status:
                lines.append(f"- {title} [{status}]")
            else:
                lines.append(f"- {title}")
        lines.append("")
    lines.append("## Suggested Update Bullets")
    if payload.get("completed_titles"):
        for title in payload["completed_titles"]:
            lines.append(f"- {title}")
    else:
        lines.append("- (none)")
    return "\n".join(lines).strip() + "\n"


def render_update_bullets(payload: dict) -> str:
    titles = payload.get("completed_titles", [])
    if not titles:
        return "- (no completed linked tasks found)\n"
    return "".join(f"- {title}\n" for title in titles)


def resolve_cache_path(template: str, version: str) -> Path:
    raw = str(template or "").strip() or "tools/notion/cache/release_tasks_v{version}.json"
    return Path(raw.format(version=version))


def load_cached_payload(path: Path) -> dict:
    if not path.exists():
        raise RuntimeError(f"Offline cache file not found: {path}")
    with path.open("r", encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, dict):
        raise RuntimeError(f"Invalid cache payload format: {path}")
    return data


def save_cached_payload(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
        f.write("\n")


def split_text_chunks(value: str, chunk_size: int = 1900) -> List[str]:
    text = str(value or "")
    if not text:
        return [""]
    chunks: List[str] = []
    start = 0
    while start < len(text):
        chunks.append(text[start : start + chunk_size])
        start += chunk_size
    return chunks


def as_rich_text(value: str) -> List[dict]:
    chunks = split_text_chunks(value)
    out = []
    for chunk in chunks:
        out.append(
            {
                "type": "text",
                "text": {"content": chunk},
            }
        )
    return out


def write_release_updates(
    client: NotionClient,
    payload: dict,
    changelog_property: str = "",
    summary_property: str = "",
    status_property: str = "Status",
    set_release_status: str = "",
) -> None:
    release_page_id = str(payload.get("release_page_id") or "").strip()
    if not release_page_id:
        raise RuntimeError("release_page_id is missing. Cannot write updates.")

    properties = {}
    if changelog_property:
        properties[changelog_property] = {"rich_text": as_rich_text(render_update_bullets(payload).strip())}
    if summary_property:
        summary = f"Completed linked items: {len(payload.get('completed_titles', []))}"
        properties[summary_property] = {"rich_text": as_rich_text(summary)}
    if set_release_status:
        properties[status_property] = {"status": {"name": set_release_status}}

    if not properties:
        return
    client.update_page_properties(release_page_id, properties)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Fetch completed Notion tasks linked to a release version.")
    parser.add_argument("--version", required=True, help="Release version string, e.g. 1.0.2")
    parser.add_argument("--token-env", default="NOTION_TOKEN", help="Environment variable name for Notion token")
    parser.add_argument("--release-db-title", default="LM_Releases", help="Notion release database title")
    parser.add_argument("--release-version-property", default="Version", help="Release version property name")
    parser.add_argument("--roadmap-relation-property", default="Related Roadmap Items")
    parser.add_argument("--bugs-relation-property", default="Related Bugs")
    parser.add_argument("--techdebt-relation-property", default="Related Tech Debt")
    parser.add_argument(
        "--output",
        choices=("markdown", "json", "update-bullets"),
        default="markdown",
        help="Output format",
    )
    parser.add_argument("--include-non-completed", action="store_true", help="Include related pages regardless of status")
    parser.add_argument("--out-file", default="", help="Optional output file path")
    parser.add_argument(
        "--offline",
        action="store_true",
        help="Use cached payload only (no Notion/API calls).",
    )
    parser.add_argument(
        "--cache-file",
        default="tools/notion/cache/release_tasks_v{version}.json",
        help="Cache file path template. Supports {version}.",
    )
    parser.add_argument(
        "--no-cache-write",
        action="store_true",
        help="Do not overwrite cache file after successful online fetch.",
    )
    parser.add_argument(
        "--write-changelog-property",
        default="",
        help="Notion release-page rich text property name to write update bullets into (e.g. Changelog)",
    )
    parser.add_argument(
        "--write-summary-property",
        default="",
        help="Notion release-page rich text property name to write summary into (optional)",
    )
    parser.add_argument(
        "--set-release-status",
        default="",
        help="Optional release status name to set after writing (e.g. Draft, Published)",
    )
    parser.add_argument(
        "--release-status-property",
        default="Status",
        help="Release-page status property name (default: Status)",
    )
    return parser


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    cache_path = resolve_cache_path(args.cache_file, args.version)
    client: Optional[NotionClient] = None

    if args.offline:
        try:
            payload = load_cached_payload(cache_path)
        except Exception as err:
            print(f"[error] {err}", file=sys.stderr)
            return 2
    else:
        token = os.environ.get(args.token_env, "").strip()
        if not token:
            parser.error(f"{args.token_env} is not set.")
        client = NotionClient(token=token)
        try:
            payload = collect_release_items(
                client=client,
                version=args.version,
                release_db_title=args.release_db_title,
                roadmap_rel_prop=args.roadmap_relation_property,
                bugs_rel_prop=args.bugs_relation_property,
                techdebt_rel_prop=args.techdebt_relation_property,
                version_property=args.release_version_property,
                include_non_completed=args.include_non_completed,
            )
            if not args.no_cache_write:
                save_cached_payload(cache_path, payload)
        except Exception as err:
            print(f"[error] {err}", file=sys.stderr)
            return 2

    if args.output == "json":
        text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    elif args.output == "update-bullets":
        text = render_update_bullets(payload)
    else:
        text = render_markdown(payload)

    if args.out_file:
        with open(args.out_file, "w", encoding="utf-8") as f:
            f.write(text)
    else:
        sys.stdout.write(text)

    if args.write_changelog_property or args.write_summary_property or args.set_release_status:
        if args.offline:
            print("[error] Cannot write to Notion in --offline mode.", file=sys.stderr)
            return 3
        if client is None:
            print("[error] Notion client is not initialized.", file=sys.stderr)
            return 3
        try:
            write_release_updates(
                client=client,
                payload=payload,
                changelog_property=args.write_changelog_property,
                summary_property=args.write_summary_property,
                status_property=args.release_status_property,
                set_release_status=args.set_release_status,
            )
            sys.stderr.write("[info] Release page updated in Notion.\n")
        except Exception as err:
            print(f"[error] Failed to write updates to Notion: {err}", file=sys.stderr)
            return 3
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
