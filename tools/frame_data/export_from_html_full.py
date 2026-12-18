import os, re, json, sqlite3
from bs4 import BeautifulSoup

DB_PATH = "sf6_html_full.db"
OUT_DIR = "export_json"
TARGET_LOCALE = os.environ.get("SF6_EXPORT_LOCALE", "en").strip().lower()
os.makedirs(OUT_DIR, exist_ok=True)

CHAR_SLUG_CANONICAL = {
    "gouki": "gouki_akuma",
    "akuma": "gouki_akuma",
    "vega": "vega_mbison",
    "mbison": "vega_mbison",
    "m_bison": "vega_mbison",
    "chun_li": "chunli",
    "c_viper": "cviper",
    "dee_jay": "deejay",
    "e_honda": "ehonda",

}


def canonical_char_slug(slug: str) -> str:
    key = (slug or "").strip().lower()
    if not key:
        return ""
    return CHAR_SLUG_CANONICAL.get(key, key)


def rewrite_paths(html_text: str) -> str:
    """Rewrite Capcom's absolute icon paths to local relative paths."""
    return html_text.replace(
        'src="/6/assets/images/common/controller/',
        'src="assets/images/icons/',
    ).replace('src="/6/assets/images/common/icon/', 'src="assets/images/icons/')


def clean_html(cell):
    if not cell:
        return ""
    soup = BeautifulSoup(cell, "html.parser")
    for ul in soup.find_all("ul"):
        ul.unwrap()
    for li in soup.find_all("li"):
        li.insert_after(BeautifulSoup("<br/>", "html.parser"))
        li.unwrap()
    for tag in soup(["p", "div", "span"]):
        if not tag.text.strip() and not tag.find("img"):
            tag.unwrap()
    html_text = str(soup).strip()
    html_text = re.sub(r"\s*\n\s*", "", html_text)
    html_text = rewrite_paths(html_text)  # fix Capcomâ€™s /6/ icon paths
    return html_text


def text_or_html(cell):
    if not cell:
        return ""
    if "<" in cell and ">" in cell:
        return clean_html(cell)
    return cell.strip()


def export_character(char_slug, html_table):
    soup = BeautifulSoup(html_table, "html.parser")
    rows = soup.select("tbody tr")
    moves = []
    section = None

    for tr in rows:
        raw_tds = tr.find_all(["td", "th"])
        if not raw_tds:
            continue

        # Section header rows are single cells spanning across the table
        if len(raw_tds) == 1 and raw_tds[0].get("colspan"):
            section = raw_tds[0].get_text(strip=True)
            continue

        # Expand colspan so we always end up with 15 slots per row
        expanded = []
        for td in raw_tds:
            span = td.get("colspan")
            try:
                span = int(span)
            except (TypeError, ValueError):
                span = 1
            span = max(span, 1)
            expanded.extend([td] * span)
        tds = expanded

        # Remove phantom empty first cell (Capcom sometimes injects blank <td>)
        while (
            tds
            and tds[0].name in ("td", "th")
            and (
                not tds[0].get_text(strip=True)
                or re.match(r"^\s*(<br\s*/?>)*\s*$", tds[0].decode_contents(), re.I)
            )
            and not tds[0].find("img")
        ):
            del tds[0]

        if len(tds) < 15:
            continue

        name_html = str(tds[0]).strip()
        if re.match(r"^<td[^>]*>\s*</td>$", name_html):
            continue

        move = {
            "section": section or "",
            "name": text_or_html(str(tds[0])),
            "startup": text_or_html(str(tds[1])),
            "active": text_or_html(str(tds[2])),
            "recovery": text_or_html(str(tds[3])),
            "hitAdv": text_or_html(str(tds[4])),
            "guardAdv": text_or_html(str(tds[5])),
            "cancel": text_or_html(str(tds[6])),
            "damage": text_or_html(str(tds[7])),
            "comboMod": text_or_html(str(tds[8])),
            "driveGain": text_or_html(str(tds[9])),
            "driveLossGuard": text_or_html(str(tds[10])),
            "driveLossPunish": text_or_html(str(tds[11])),
            "saGain": text_or_html(str(tds[12])),
            "attribute": text_or_html(str(tds[13])),
            "notes": text_or_html(str(tds[14])),
        }
        moves.append(move)

    return moves


def export_all():
    con = sqlite3.connect(DB_PATH)
    cur = con.cursor()
    table = "frame_data_raw"
    cols = [r[1] for r in cur.execute(f"PRAGMA table_info({table})").fetchall()]
    has_locale = "locale" in cols

    if has_locale:
        rows = cur.execute(
            f"""
            SELECT t.id, t.character_slug, t.control_type, t.json_data
            FROM {table} t
            JOIN (
              SELECT character_slug, control_type, MAX(id) AS id
              FROM {table}
              WHERE locale=?
              GROUP BY character_slug, control_type
            ) latest ON latest.id = t.id
            ORDER BY t.character_slug, t.control_type
            """,
            (TARGET_LOCALE,),
        ).fetchall()
    else:
        rows = cur.execute(f"""
            SELECT t.id, t.character_slug, t.control_type, t.json_data
            FROM {table} t
            JOIN (
              SELECT character_slug, control_type, MAX(id) AS id
              FROM {table}
              GROUP BY character_slug, control_type
            ) latest ON latest.id = t.id
            ORDER BY t.character_slug, t.control_type
            """).fetchall()

    for _, char, control, blob in rows:
        if not char or not control or not blob:
            continue
        canonical = canonical_char_slug(char)
        try:
            payload = json.loads(blob)
        except json.JSONDecodeError:
            continue

        tables = payload.get("html_tables") or []
        if not tables:
            continue

        html_table = tables[0]
        html_table = re.sub(r"(?is)<tr>\s*<td>\s*</td>", "<tr>", html_table)

        moves = export_character(char, html_table)
        out_path = os.path.join(OUT_DIR, f"{canonical}_{control}.json")
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(moves, f, ensure_ascii=False, indent=2)
        rename_note = f" [{char} -> {canonical}]" if char != canonical else ""
        print(f"Wrote {out_path} ({len(moves)} moves){rename_note}")

    con.close()


if __name__ == "__main__":
    export_all()
