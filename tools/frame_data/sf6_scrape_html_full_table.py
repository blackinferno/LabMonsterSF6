import datetime
import json
import sqlite3

from playwright.sync_api import sync_playwright

DB_PATH = "sf6_html_full.db"
HEADLESS = False  # Set False to watch runs.
SCRAPE_LOCALES = ("ja-jp", "en")
TAKE_SCREENSHOTS = False

# Canonical keys -> ordered list of site slugs to try.
SLUG_ALIASES = {
    "cviper": ["cviper", "c_viper", "c-viper"],
    "ryu": ["ryu"],
    "luke": ["luke"],
    "kimberly": ["kimberly"],
    "chunli": ["chunli"],
    "manon": ["manon"],
    "zangief": ["zangief"],
    "jp": ["jp"],
    "dhalsim": ["dhalsim"],
    "cammy": ["cammy"],
    "ken": ["ken"],
    "deejay": ["deejay", "dee_jay"],
    "lily": ["lily"],
    "aki": ["aki"],
    "rashid": ["rashid"],
    "blanka": ["blanka"],
    "juri": ["juri"],
    "marisa": ["marisa"],
    "guile": ["guile"],
    "ed": ["ed"],
    "ehonda": ["ehonda", "e_honda"],
    "jamie": ["jamie"],
    "akuma": ["gouki_akuma", "akuma"],
    "mbison": ["vega_mbison", "mbison", "m_bison"],
    "terry": ["terry"],
    "mai": ["mai"],
    "elena": ["elena"],
    "sagat": ["sagat"],
    "alex": ["alex"],
    "ingrid": ["ingrid"],
    "yasmine": ["yasmine"],
    "arjun": ["arjun"],
    "tifa": ["tifa"],
}
CHAR_LIST = list(SLUG_ALIASES.keys())

CONTROL_LABELS = {
    "classic": ["クラシック", "Classic", "CLASSIC", "classic"],
    "modern": ["モダン", "Modern", "MODERN", "modern"],
}

LOCALE_SETTINGS = {
    "ja-jp": {
        "context_locale": "ja-JP",
        "accept_language": "ja,en-US;q=0.9,en;q=0.8",
        "i18next": "ja",
    },
    "en": {
        "context_locale": "en-US",
        "accept_language": "en-US,en;q=0.9,ja;q=0.8",
        "i18next": "en",
    },
}

COLLECT_TABLES_JS = """
() => {
  const tables = [];
  const visited = new Set();
  const stack = [document];
  const isVisible = (el) => {
    if (!el) return false;
    if (el.offsetParent !== null) return true;
    if (el.getClientRects && el.getClientRects().length) return true;
    let node = el;
    while (node) {
      if (node.nodeType === Node.DOCUMENT_FRAGMENT_NODE && node.host) {
        node = node.host;
        continue;
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        const style = window.getComputedStyle(node);
        if (!style) return true;
        if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity || '1') === 0) {
          return false;
        }
      }
      node = node.parentNode;
    }
    return true;
  };

  while (stack.length) {
    const node = stack.pop();
    if (!node || visited.has(node) || typeof node.querySelectorAll !== 'function') continue;
    visited.add(node);
    node.querySelectorAll('table').forEach((el) => {
      if (isVisible(el)) tables.push(el.outerHTML);
    });
    node.querySelectorAll('*').forEach((el) => {
      if (el.shadowRoot && !visited.has(el.shadowRoot)) stack.push(el.shadowRoot);
    });
  }

  return tables;
}
"""

HAS_TABLES_JS = """
() => {
  const visited = new Set();
  const stack = [document];
  while (stack.length) {
    const node = stack.pop();
    if (!node || visited.has(node) || typeof node.querySelectorAll !== 'function') continue;
    visited.add(node);
    if (node.querySelectorAll('table').length) return true;
    node.querySelectorAll('*').forEach((el) => {
      if (el.shadowRoot && !visited.has(el.shadowRoot)) stack.push(el.shadowRoot);
    });
  }
  return false;
}
"""


def build_frame_url(locale: str, slug: str) -> str:
    # Official EN pages are under /6/character/... (no locale segment),
    # while JP pages remain under /6/ja-jp/character/...
    if locale == "en":
        return f"https://www.streetfighter.com/6/character/{slug}/frame"
    return f"https://www.streetfighter.com/6/{locale}/character/{slug}/frame"


def init_db():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    cur.execute("""
        CREATE TABLE IF NOT EXISTS frame_data_raw (
            id INTEGER PRIMARY KEY,
            locale TEXT,
            character_slug TEXT,
            control_type TEXT,
            source_url TEXT,
            scrape_time TEXT,
            json_data TEXT
        )
        """)

    cols = [
        row[1] for row in cur.execute("PRAGMA table_info(frame_data_raw)").fetchall()
    ]
    if "locale" not in cols:
        cur.execute("ALTER TABLE frame_data_raw ADD COLUMN locale TEXT DEFAULT 'ja-jp'")
    conn.commit()
    return conn


def insert_tables(conn, locale, char_key, control_type, src_url, tables_html):
    if not tables_html:
        return 0
    cur = conn.cursor()
    ts = datetime.datetime.now().isoformat(timespec="seconds")
    payload = {"html_tables": tables_html}
    cur.execute(
        """
        INSERT INTO frame_data_raw
            (locale, character_slug, control_type, source_url, scrape_time, json_data)
        VALUES (?,?,?,?,?,?)
        """,
        (
            locale,
            char_key,
            control_type,
            src_url,
            ts,
            json.dumps(payload, ensure_ascii=False),
        ),
    )
    conn.commit()
    return len(tables_html)


def resolve_slug_for_char(context, char_key, locale):
    for candidate in SLUG_ALIASES.get(char_key, [char_key]):
        url = build_frame_url(locale, candidate)
        page = context.new_page()
        resp = page.goto(url, wait_until="domcontentloaded", timeout=30000)
        status = resp.status if resp else 200

        try:
            page.wait_for_load_state("networkidle", timeout=15000)
        except Exception:
            pass

        try:
            has_table = page.evaluate(HAS_TABLES_JS)
        except Exception:
            has_table = False

        try:
            has_tabs = (page.get_by_role("tablist").count() > 0) or (
                page.locator('[role="tab"]').count() > 0
            )
        except Exception:
            has_tabs = False

        page.close()

        if status < 400 and (has_tabs or has_table):
            return candidate

    return None


def wait_for_tables(page, timeout=20000):
    try:
        page.wait_for_function(HAS_TABLES_JS, timeout=timeout)
        return True
    except Exception:
        return False


def collect_tables(page):
    try:
        return page.evaluate(COLLECT_TABLES_JS)
    except Exception:
        return []


def _try_click(locator):
    if not locator or locator.count() == 0:
        return False
    try:
        locator.first.click(timeout=2000)
        return True
    except Exception:
        return False


def click_control_tab(page, control_type, debug=False):
    image_filename = f"logo-{control_type}.png"

    try:
        li_locator = page.locator(f'li:has(img[src*="{image_filename}"])')
        if li_locator.count() > 0 and _try_click(li_locator):
            if debug:
                print(f"    [DEBUG] Clicked {control_type} <li> tab")
            return True
    except Exception as err:
        if debug:
            print(f"    [DEBUG] <li> strategy failed: {err}")

    try:
        img_locator = page.locator(f'img[src*="{image_filename}"]')
        if img_locator.count() > 0:
            parent = img_locator.first.locator("..")
            grandparent = parent.locator("..")
            if _try_click(grandparent) or _try_click(parent):
                if debug:
                    print(f"    [DEBUG] Clicked {control_type} image parent")
                return True
    except Exception as err:
        if debug:
            print(f"    [DEBUG] image strategy failed: {err}")

    labels = CONTROL_LABELS.get(control_type, [])
    for label in labels:
        if _try_click(page.locator(f"li:has-text('{label}')")):
            if debug:
                print(f"    [DEBUG] Clicked via text '{label}'")
            return True

    if debug:
        print(f"    [DEBUG] Failed to click {control_type} tab")
    return False


def tables_are_different(tables1, tables2):
    if not tables1 or not tables2:
        return True

    snapshot1 = "".join(tables1)
    snapshot2 = "".join(tables2)

    if not snapshot1 or not snapshot2:
        return True

    if abs(len(snapshot1) - len(snapshot2)) > 100:
        return True

    return snapshot1 != snapshot2


def capture_tables_by_tabpanels(page, debug=False):
    if not wait_for_tables(page, timeout=10000):
        if debug:
            print("    [DEBUG] No tables detected initially")
        page.wait_for_timeout(2000)
        if not wait_for_tables(page, timeout=5000):
            print("    ! Still no tables after extended wait")

    if TAKE_SCREENSHOTS and debug:
        page.screenshot(path="debug_initial.png")

    print("    -> Collecting Classic tables...")
    page.wait_for_timeout(1000)
    if TAKE_SCREENSHOTS and debug:
        page.screenshot(path="debug_classic.png")
    classic_tables = collect_tables(page)
    print(f"    -> Classic: {len(classic_tables)} table(s)")

    modern_tables = []
    print("    -> Clicking Modern tab...")

    if click_control_tab(page, "modern", debug=debug):
        print("    -> Clicked Modern tab, waiting for data...")
        page.wait_for_timeout(2000)

        max_attempts = 10
        for attempt in range(max_attempts):
            wait_time = 600 + (attempt * 300)
            page.wait_for_timeout(wait_time)

            if TAKE_SCREENSHOTS and debug and attempt == 0:
                page.screenshot(path="debug_modern.png")

            temp_tables = collect_tables(page)
            if debug:
                temp_size = sum(len(t) for t in temp_tables) if temp_tables else 0
                classic_size = (
                    sum(len(t) for t in classic_tables) if classic_tables else 0
                )
                print(
                    f"    [DEBUG] Attempt {attempt + 1}: {len(temp_tables)} table(s), size {temp_size} vs {classic_size}"
                )

            if temp_tables and tables_are_different(classic_tables, temp_tables):
                modern_tables = temp_tables
                print(f"    ✓ Modern: {len(modern_tables)} table(s)")
                break

        if not modern_tables:
            print("    ! Failed to capture distinct Modern tables")
    else:
        print("    ! Could not click Modern tab")

    return classic_tables, modern_tables


def scrape_character(context, char_key, conn, locale, debug=False):
    working_slug = resolve_slug_for_char(context, char_key, locale)
    if not working_slug:
        print(f"  ! Could not resolve slug for {char_key}")
        return {"classic": 0, "modern": 0}

    url = build_frame_url(locale, working_slug)
    page = context.new_page()

    page.goto(url, wait_until="domcontentloaded", timeout=30000)

    try:
        page.wait_for_load_state("networkidle", timeout=20000)
    except Exception:
        if debug:
            print("    [DEBUG] networkidle timeout")

    table_appeared = wait_for_tables(page, timeout=15000)
    if not table_appeared:
        page.wait_for_timeout(3000)
        table_appeared = wait_for_tables(page, timeout=10000)

    try:
        page.wait_for_selector('img[src*="logo-classic"]', timeout=10000)
        page.wait_for_timeout(800)
    except Exception:
        page.wait_for_timeout(2000)

    classic_tables, modern_tables = capture_tables_by_tabpanels(page, debug=debug)

    if (
        not modern_tables
        and classic_tables
        and click_control_tab(page, "modern", debug=debug)
    ):
        page.wait_for_timeout(3000)
        fallback_tables = collect_tables(page)
        if fallback_tables and tables_are_different(classic_tables, fallback_tables):
            modern_tables = fallback_tables
            print(f"    ✓ Fallback Modern: {len(modern_tables)} table(s)")

    page.close()

    stored = {"classic": 0, "modern": 0}
    if classic_tables:
        stored["classic"] = insert_tables(
            conn, locale, char_key, "classic", url, classic_tables
        )
    if modern_tables:
        stored["modern"] = insert_tables(
            conn, locale, char_key, "modern", url, modern_tables
        )

    return stored


def make_context(browser, locale_code):
    cfg = LOCALE_SETTINGS.get(locale_code)
    if not cfg:
        raise ValueError(f"Unsupported locale: {locale_code}")

    context = browser.new_context(
        locale=cfg["context_locale"],
        user_agent=(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/121.0.0.0 Safari/537.36"
        ),
        extra_http_headers={"Accept-Language": cfg["accept_language"]},
    )
    context.add_cookies(
        [
            {
                "name": "i18next",
                "value": cfg["i18next"],
                "domain": "www.streetfighter.com",
                "path": "/",
                "httpOnly": False,
                "secure": True,
                "sameSite": "Lax",
            }
        ]
    )
    return context


def main():
    conn = init_db()
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=HEADLESS)

        for locale_code in SCRAPE_LOCALES:
            print(f"\n=== Locale: {locale_code} ===")
            context = make_context(browser, locale_code)
            ok = 0
            for char_key in CHAR_LIST:
                print(f"-> [{locale_code}] {char_key}")
                try:
                    debug = char_key == "cviper"
                    counts = scrape_character(
                        context, char_key, conn, locale_code, debug=debug
                    )
                    print(
                        f"  ✓ Classic: {counts['classic']}, Modern: {counts['modern']}"
                    )
                    ok += 1
                except Exception as err:
                    print(f"  ! Error: {err}")
            context.close()
            print(f"Locale complete: {ok}/{len(CHAR_LIST)} characters")

        browser.close()

    conn.close()
    print(f"\n✓ Complete -> {DB_PATH}")


if __name__ == "__main__":
    main()
