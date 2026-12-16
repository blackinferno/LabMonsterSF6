#!/usr/bin/env python3
"""Check universal HELP Japanese translation alignment.

Run from the repo root:
    python tools/check_help_translations.py

Reports, per help section:
  - element count vs stable-key count mismatches (translations would
    fall back to exact-text matching in the browser),
  - stable keys with no Japanese text,
  - English lines with no translation at all (by key or by exact text).
Lines that are already Japanese (field labels etc.) need no translation
and are reported separately, not as errors.

Adding a help line: add the English element in index.html, insert a new
stable key at the matching position in HELP_TRANSLATION_KEYS (in
sf6_viewer_unified/assets/js/help_translations_data.js), add its Japanese
to HELP_TRANSLATIONS_BY_KEY.jp, then run this checker. Never reuse a
retired key for a different line.
"""
from __future__ import annotations

import json
import re
import sys
import unicodedata
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / 'sf6_viewer_unified' / 'index.html'
DATA = ROOT / 'sf6_viewer_unified' / 'assets' / 'js' / 'help_translations_data.js'
VOID = {'br', 'img', 'input', 'hr', 'meta', 'link', 'source', 'col'}
JP_RE = re.compile(r'[\u3040-\u30ff\u4e00-\u9fff]')


class Node:
    def __init__(self, tag, attrs, parent=None):
        self.tag, self.attrs, self.parent, self.children = tag, dict(attrs), parent, []

    def text(self):
        return ''.join(c if isinstance(c, str) else c.text() for c in self.children)

    def descendants(self):
        for c in self.children:
            if isinstance(c, Node):
                yield c
                yield from c.descendants()

    def ancestors(self):
        n = self
        while n is not None:
            yield n
            n = n.parent


class Parser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node('root', [])
        self.stack = [self.root]

    def handle_starttag(self, tag, attrs):
        n = Node(tag, attrs, self.stack[-1])
        self.stack[-1].children.append(n)
        if tag not in VOID:
            self.stack.append(n)

    def handle_startendtag(self, tag, attrs):
        self.stack[-1].children.append(Node(tag, attrs, self.stack[-1]))

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == tag:
                del self.stack[i:]
                return

    def handle_data(self, data):
        self.stack[-1].children.append(data)


def normalize(s: str) -> str:
    s = unicodedata.normalize('NFKC', (s or '').replace('\xa0', ' '))
    s = re.sub(r'[\u200b-\u200d\ufeff]', '', s)
    return re.sub(r'\s+', ' ', s).strip()


def load_js_object(src: str, name: str):
    m = re.search(rf'window\.{name}\s*=\s*', src)
    if not m:
        return None
    start = src.index('{', m.end())
    depth = 0
    for i in range(start, len(src)):
        if src[i] == '{':
            depth += 1
        elif src[i] == '}':
            depth -= 1
            if depth == 0:
                return json.loads(re.sub(r',(\s*[}\]])', r'\1', src[start:i + 1]))
    return None


def translatable(helpview):
    out = []
    for el in helpview.descendants():
        if el.tag not in ('li', 'p', 'h3', 'th', 'td'):
            continue
        if 'data-i18n' in el.attrs:
            continue
        if any(any(a in anc.attrs for a in ('data-i18n', 'data-i18n-placeholder', 'data-i18n-aria'))
               for anc in el.ancestors()):
            continue
        if any(any(a in anc.attrs for a in ('data-help-jp', 'data-help-en',
                                            'data-help-jp-html', 'data-help-en-html'))
               for anc in el.ancestors()):
            continue
        if any(d.tag in ('code', 'img', 'svg') for d in el.descendants()):
            continue
        out.append(el)
    return out


def section_id(el) -> str:
    for anc in el.ancestors():
        if anc.tag == 'section' and anc.attrs.get('id'):
            return anc.attrs['id']
    return 'helpView'


def main() -> int:
    parser = Parser()
    parser.feed(INDEX.read_text(encoding='utf-8', errors='replace'))
    helpview = next((n for n in parser.root.descendants()
                     if n.attrs.get('id') == 'helpView'), None)
    if helpview is None:
        print('ERROR: #helpView not found in index.html')
        return 1
    src = DATA.read_text(encoding='utf-8')
    data = load_js_object(src, 'HELP_TRANSLATIONS_DATA') or {}
    keys_map = load_js_object(src, 'HELP_TRANSLATION_KEYS') or {}
    by_key = (load_js_object(src, 'HELP_TRANSLATIONS_BY_KEY') or {}).get('jp', {})
    dict_jp = data.get('jp', {})
    lookup = {}
    for k, v in dict_jp.items():
        lookup.setdefault(normalize(k), v)

    by_section = {}
    for el in translatable(helpview):
        by_section.setdefault(section_id(el), []).append(el)

    problems = 0
    already_jp = 0
    total = 0
    for sec in sorted(set(by_section) | set(keys_map)):
        elements = by_section.get(sec, [])
        keys = keys_map.get(sec, [])
        total += len(elements)
        if len(elements) != len(keys):
            problems += 1
            print(f'MISMATCH #{sec}: {len(elements)} elements vs {len(keys)} keys '
                  f'(browser falls back to text matching for this section)')
        for i, el in enumerate(elements):
            key = keys[i] if i < len(keys) and len(keys) == len(elements) else None
            text = normalize(el.text())
            if key and by_key.get(key):
                continue
            if dict_jp.get(el.text()) or lookup.get(text):
                if key:
                    print(f'  note: {key} has JP only via text dictionary, not by key')
                continue
            if JP_RE.search(text):
                already_jp += 1
                continue
            problems += 1
            print(f'  MISSING JP [{key or sec}]: {text[:100]}')
    orphan_keys = [k for k in by_key
                   if k not in {kk for keys in keys_map.values() for kk in keys}]
    for k in orphan_keys:
        print(f'  note: JP for unknown key {k} (retired?)')
    print(f'Checked {total} help elements in {len(by_section)} sections; '
          f'{already_jp} already Japanese; {problems} problem(s).')
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main())
