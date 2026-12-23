  /*---------- library ----------*/
  function isObsolete(r) {
    const m = ($('footerGameVersionText')?.textContent || '').match(/(\d{4})\.(\d{2})\.(\d{2})/);
    if (!m || !r.uploadedAt) return false;
    const verDate = new Date(+m[1], +m[2] - 1, +m[3]);
    if (verDate > new Date()) return false; /*version prepared ahead of time: not yet effective, badge nothing*/
    return r.uploadedAt < verDate;
  }
  /*Library advance filter: combo-page pattern (checkbox control-groups + ranges in a modal), separate replay-side logic. Within a group OR, across groups AND. Session-only; Clear resets.*/
  const libFilterState = {
    p1Char: new Set(), p2Char: new Set(), p1Rank: new Set(), p2Rank: new Set(),
    p1Control: new Set(), p2Control: new Set(),
    battle: new Set(), score: new Set(), rounds: new Set(), win: new Set(), flags: new Set(),
    dateFrom: '', dateTo: '', mrMin: '', mrMax: '', lpMin: '', lpMax: '',
    idSearch: '', p1Name: '', p2Name: '',
  };
  let libFilterSig = '';
  function libRankTier(p) {
    const lr = p.league_rank, mr = p.master_rating || 0;
    if (lr === 39) return 'New Challenger';
    if (lr >= 1 && lr <= 35) return LEAGUES[Math.floor((lr - 1) / 5)];
    if (lr === 36) {
      if (p.master_league === 37) return 'LEGEND';
      if (mr >= 1800) return 'Ultimate Master';
      if (mr >= 1700) return 'Grand Master';
      if (mr >= 1600) return 'High Master';
      return 'Master';
    }
    return 'No rank';
  }
  function libFlagValues(r) {
    const ann = (r.annotations || []).filter(x => !x.deleted && !x.provisional);
    const obs = isObsolete(r);
    return {
      favorite: state.favorites.has(r.id),
      comments: ann.some(x => x.category !== 'Suggested combo'),
      suggested: ann.some(x => x.category === 'Suggested combo'),
      review: !!r.review, obsolete: obs, current: !obs,
      sample: !!r.isSample, incomplete: !r.complete,
    };
  }
  function libFilterActiveCount() {
    let n = 0;
    for (const k of ['p1Char', 'p2Char', 'p1Rank', 'p2Rank', 'p1Control', 'p2Control', 'battle', 'score', 'rounds', 'win', 'flags'])
      n += libFilterState[k].size;
    if (libFilterState.dateFrom || libFilterState.dateTo) n++;
    if (libFilterState.mrMin !== '' || libFilterState.mrMax !== '') n++;
    if (libFilterState.lpMin !== '' || libFilterState.lpMax !== '') n++;
    if (libFilterState.idSearch.trim()) n++;
    if (libFilterState.p1Name.trim()) n++;
    if (libFilterState.p2Name.trim()) n++;
    return n;
  }
  function matchesLibFilters(r) {
    const f = libFilterState;
    const charMatch = (set, p) => !set.size || set.has(p.name) || (set.has('__random__') && p.isRandom);
    const textMatch = (q, v) => !q.trim() || String(v || '').toLowerCase().includes(q.trim().toLowerCase());
    if (!textMatch(f.idSearch, r.id)) return false;
    if (!textMatch(f.p1Name, r.players[0].nick)) return false;
    if (!textMatch(f.p2Name, r.players[1].nick)) return false;
    if (!charMatch(f.p1Char, r.players[0])) return false;
    if (!charMatch(f.p2Char, r.players[1])) return false;
    const controlMatch = (set, p) => !set.size ||
      (set.has('modern') && p.commandType === 1) ||
      (set.has('classic') && p.commandType !== 1);
    if (!controlMatch(f.p1Control, r.players[0])) return false;
    if (!controlMatch(f.p2Control, r.players[1])) return false;
    if (f.p1Rank.size && !f.p1Rank.has(libRankTier(r.players[0]))) return false;
    if (f.p2Rank.size && !f.p2Rank.has(libRankTier(r.players[1]))) return false;
    if (f.battle.size && !f.battle.has(r.battleType === 1 ? 'ranked' : 'online')) return false;
    if (f.score.size && !f.score.has(`${r.score[0]}-${r.score[1]}`)) return false;
    if (f.rounds.size && !f.rounds.has(String(r.rounds.length))) return false;
    if (f.win.size && !r.players.some(p => (p.round_results || []).some(c => f.win.has(WIN_BADGES[c])))) return false;
    if (f.flags.size) {
      const vals = libFlagValues(r);
      if (![...f.flags].some(k => vals[k])) return false;
    }
    if (f.dateFrom || f.dateTo) {
      const d = r.uploadedAt ? r.uploadedAt.toISOString().slice(0, 10) : '';
      if (!d || (f.dateFrom && d < f.dateFrom) || (f.dateTo && d > f.dateTo)) return false;
    }
    const inRange = (vals, min, max) => vals.some(v => v > 0 &&
      (min === '' || v >= Number(min)) && (max === '' || v <= Number(max)));
    if ((f.mrMin !== '' || f.mrMax !== '') &&
      !inRange(r.players.map(p => p.master_rating || 0), f.mrMin, f.mrMax)) return false;
    if ((f.lpMin !== '' || f.lpMax !== '') &&
      !inRange(r.players.map(p => p.league_point || 0), f.lpMin, f.lpMax)) return false;
    return true;
  }
  function ensureLibFilterOptions() {
    const list = [...state.library.values()];
    const sig = list.map(r => `${r.id}:${state.favorites.has(r.id) ? 1 : 0}:${(r.annotations || []).length}:${r.review ? 1 : 0}`).join('|');
    if (sig === libFilterSig) return;
    libFilterSig = sig;
    const countBy = fn => {
      const m = new Map();
      for (const r of list) for (const v of fn(r)) m.set(v, (m.get(v) || 0) + 1);
      return m;
    };
    const opts = (m, labelFn = v => v, order = null) => {
      let vals = [...m.keys()];
      vals.sort(order ? (a, b) => order.indexOf(a) - order.indexOf(b) : (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
      return vals.map(v => [String(v), labelFn(v), m.get(v)]);
    };
    const fixed = (defs, m) => defs.map(([v, label]) => [v, label, m.get(v) || 0]);
    const rankOrder = ['New Challenger', ...LEAGUES, 'Master', 'High Master', 'Grand Master', 'Ultimate Master', 'LEGEND', 'No rank'];
    const flagDefs = [['favorite', 'Favorite'], ['comments', 'Comments'], ['suggested', 'Suggested combo'],
    ['review', 'Review'], ['obsolete', 'Obsolete'], ['current', 'Current data'],
    ['sample', 'Sample'], ['incomplete', 'Incomplete']];
    const options = {
      p1Char: [['__random__', locChar('Random'), list.filter(r => r.players[0].isRandom).length],
      ...opts(countBy(r => [r.players[0].name]), v => locChar(v))],
      p2Char: [['__random__', locChar('Random'), list.filter(r => r.players[1].isRandom).length],
      ...opts(countBy(r => [r.players[1].name]), v => locChar(v))],
      p1Rank: opts(countBy(r => [libRankTier(r.players[0])]), v => v, rankOrder),
      p2Rank: opts(countBy(r => [libRankTier(r.players[1])]), v => v, rankOrder),
      p1Control: fixed([['modern', 'Modern'], ['classic', 'Classic']],
        countBy(r => [r.players[0].commandType === 1 ? 'modern' : 'classic'])),
      p2Control: fixed([['modern', 'Modern'], ['classic', 'Classic']],
        countBy(r => [r.players[1].commandType === 1 ? 'modern' : 'classic'])),
      battle: fixed([['ranked', 'Ranked Match'], ['online', 'Online Match']],
        countBy(r => [r.battleType === 1 ? 'ranked' : 'online'])),
      score: opts(countBy(r => [`${r.score[0]}-${r.score[1]}`]), v => v.replace('-', '–')),
      rounds: opts(countBy(r => [String(r.rounds.length)])),
      win: fixed(['V', 'C', 'T', 'D', 'OD', 'SA', 'CA', 'P'].map(v => [v, `${v} · ${WINCOND_NAME[v]}`]),
        countBy(r => [...new Set(r.players.flatMap(p =>
          (p.round_results || []).map(c => WIN_BADGES[c]).filter(Boolean)))])),
      flags: fixed(flagDefs, countBy(r => {
        const vals = libFlagValues(r);
        return flagDefs.map(([k]) => k).filter(k => vals[k]);
      })),
    };
    // Prune dynamic selections that no longer exist in the library.
    for (const k of ['p1Char', 'p2Char', 'p1Rank', 'p2Rank', 'score', 'rounds']) {
      const present = new Set(options[k].map(([v]) => v));
      for (const v of [...libFilterState[k]]) if (!present.has(v)) libFilterState[k].delete(v);
    }
    document.querySelectorAll('[data-lib-filter-group]').forEach(el => {
      const key = el.dataset.libFilterGroup;
      el.innerHTML = options[key].length ? options[key].map(([v, label, n]) =>
        `<label class="lib-filter-item${n ? '' : ' zero'}"><input type="checkbox" data-lib-filter="${key}" value="${escapeHtml(v)}"${libFilterState[key].has(v) ? ' checked' : ''}>${escapeHtml(label)}<span class="lib-filter-n">${n}</span></label>`).join('')
        : '<span class="lib-filter-none">—</span>';
    });
  }
  function updateLibFilterUi(count) {
    const n = libFilterActiveCount();
    const badge = $('lib-filter-count');
    badge.hidden = !n; badge.textContent = n || '';
    $('lib-filter-clear').hidden = !n;
    $('lib-filter-toggle').classList.toggle('active', !!n);
    const shown = count === undefined ? sortedLibrary().length : count;
    $('lib-filter-show').textContent = `Show ${shown} replay${shown === 1 ? '' : 's'}`;
  }
  function clearLibFilters() {
    for (const k of ['p1Char', 'p2Char', 'p1Rank', 'p2Rank', 'p1Control', 'p2Control', 'battle', 'score', 'rounds', 'win', 'flags'])
      libFilterState[k].clear();
    for (const k of ['dateFrom', 'dateTo', 'mrMin', 'mrMax', 'lpMin', 'lpMax', 'idSearch', 'p1Name', 'p2Name']) libFilterState[k] = '';
    document.querySelectorAll('[data-lib-range]').forEach(el => { el.value = ''; });
    libFilterSig = ''; ensureLibFilterOptions();
    renderLibrary(); $('lib-list').scrollTop = 0;
  }
  (function wireLibFilters() {
    const modal = $('lib-filter-modal'), toggle = $('lib-filter-toggle');
    if (!modal || !toggle) return;
    const close = () => { modal.hidden = true; toggle.setAttribute('aria-expanded', 'false'); toggle.focus(); };
    toggle.onclick = () => {
      ensureLibFilterOptions(); updateLibFilterUi();
      modal.hidden = false; toggle.setAttribute('aria-expanded', 'true');
      $('lib-filter-close').focus();
    };
    $('lib-filter-close').onclick = close;
    $('lib-filter-show').onclick = close;
    $('lib-filter-clear').onclick = clearLibFilters;
    $('lib-filter-clear2').onclick = clearLibFilters;
    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden && $('helpmodal').classList.contains('hidden')) close(); });
    modal.addEventListener('change', e => {
      const cb = e.target.closest('[data-lib-filter]'); if (!cb) return;
      const set = libFilterState[cb.dataset.libFilter];
      cb.checked ? set.add(cb.value) : set.delete(cb.value);
      renderLibrary(); $('lib-list').scrollTop = 0;
    });
    modal.addEventListener('input', e => {
      const inp = e.target.closest('[data-lib-range]'); if (!inp) return;
      libFilterState[inp.dataset.libRange] = inp.value;
      renderLibrary(); $('lib-list').scrollTop = 0;
    });
  })();

  function sortedLibrary() {
    const q = $('lib-search').value.trim().toLowerCase();
    const mode = $('lib-sort').value;
    let list = [...state.library.values()].filter(matchesLibFilters);
    if (mode === 'fav-only') list = list.filter(r => state.favorites.has(r.id));
    if (q) list = list.filter(r => [r.id, r.uploadedAt ? r.uploadedAt.toISOString().slice(0, 10) : '',
    r.battleType === 1 ? 'ranked match' : 'online match', r.score.join('-'), r.score.join('–'),
    ...r.players.flatMap(p => [p.name, p.nick || '', p.clan || '', String(p.short_id || ''), p.rank || '',
    p.commandType === 1 ? 'modern' : 'classic', p.isRandom ? 'random' : '',
    ...(p.round_results || []).map(c => WIN_BADGES[c] || '')])]
      .join(' ').toLowerCase().includes(q));
    const idx = new Map(list.map((r, i) => [r.id, i]));
    const byDate = (a, b) => (!a.uploadedAt && !b.uploadedAt) ? idx.get(a.id) - idx.get(b.id)
      : !a.uploadedAt ? 1 : !b.uploadedAt ? -1
        : (b.uploadedAt - a.uploadedAt) || idx.get(a.id) - idx.get(b.id);
    if (mode === 'date-asc') list.sort((a, b) => (!a.uploadedAt || !b.uploadedAt) ? byDate(a, b) : -byDate(a, b));
    else if (mode === 'fav-first') list.sort((a, b) =>
      (state.favorites.has(b.id) - state.favorites.has(a.id)) || byDate(a, b));
    else if (mode === 'char-az') list.sort((a, b) =>
      a.players[0].name.localeCompare(b.players[0].name) ||
      a.players[1].name.localeCompare(b.players[1].name) || idx.get(a.id) - idx.get(b.id));
    else list.sort(byDate);
    return list;
  }
  $('lib-search').oninput = () => { renderLibrary(); $('lib-list').scrollTop = 0; };
  $('lib-sort').onchange = () => { renderLibrary(); $('lib-list').scrollTop = 0; };
  addEventListener('click', e => { if (!e.target.closest('#lib-menu')) $('lib-menu').hidden = true; });

  const ICON = 'assets/images/icons/';
  const isLightTheme = () => document.body.getAttribute('data-theme') === 'light';
  /*Universal header: theme toggle persisted like index (lm_site_theme).*/
  (function () {
    const t = document.getElementById('themeToggle'); if (!t) return;
    const apply = (light, persist) => {
      document.body.setAttribute('data-theme', light ? 'light' : 'dark'); t.checked = !!light;
      if (persist) try { localStorage.setItem('lm_site_theme', light ? 'light' : 'dark'); } catch (e) { }
    };
    let light = document.body.getAttribute('data-theme') === 'light';
    try { const v = localStorage.getItem('lm_site_theme'); if (v === 'light') light = true; else if (v === 'dark') light = false; } catch (e) { }
    apply(light, false); t.addEventListener('change', e => { apply(e.target.checked, true); if (typeof renderAll === 'function') renderAll(); });
  })();
  /*JP/EN toggle; swaps PP/JP icon.*/
  (function () {
    const btns = document.querySelectorAll('.lang-btn[data-lang]'); if (!btns.length) return;
    const apply = lang => { document.body.setAttribute('data-lang', lang); btns.forEach(b => b.classList.toggle('active', b.dataset.lang === lang)); };
    apply(replayLang());
    btns.forEach(b => b.addEventListener('click', () => {
      const lang = b.dataset.lang === 'en' ? 'en' : 'jp';
      try { localStorage.setItem('lm_lang_pref_v1', lang); localStorage.setItem('i18nextLng', lang); } catch (e) { }
      apply(lang); renderAll();
    }));
  })();

  /*Frame-data join (combo_calc_index.json): characters[slug][mode][token]=[entries] with mmdk_action_id.*/
  let frameIndex = null, frameIndexPromise = null;
  function charSlug(name) {
    const m = { 'Chun-Li': 'chunli', 'C. Viper': 'cviper', 'E. Honda': 'ehonda', 'Akuma': 'gouki_akuma', 'M. Bison': 'vega_mbison', 'Dee Jay': 'deejay', 'A.K.I.': 'aki', 'Yasmine': 'yasmin' };
    return m[name] || String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }
  function parseFrameNum(v) { const m = String(v ?? '').match(/\d+/); return m ? Number(m[0]) : null; }
  function parseActiveFrames(v) {
    const t = String(v ?? ''); let total = 0, found = false;
    for (const m of t.matchAll(/(\d+)\s*[-~]\s*(\d+)/g)) { total += Math.max(0, Number(m[2]) - Number(m[1]) + 1); found = true; }
    if (found) return total; const n = parseFrameNum(t); return n || null;
  }
  async function fetchFrameIndexData() {
    try {
      const r = await fetch('assets/data/combo_calc_index.json');
      if (r.ok) return await r.json();
    } catch { /*file:// - fall through to offline bundle*/ }
    try {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'assets/js/offline_data_bundle.js';
        s.onload = resolve; s.onerror = reject;
        document.head.appendChild(s);
      });
      let bundle = window.OFFLINE_DATA_BUNDLE;
      if (!bundle && typeof window.OFFLINE_DATA_BUNDLE_GZ === 'string') {
        const binary = atob(window.OFFLINE_DATA_BUNDLE_GZ);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        let text;
        if (typeof DecompressionStream !== 'undefined') {
          const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
          text = await new Response(stream).text();
        } else if (window.pako) {
          text = window.pako.ungzip(bytes, { to: 'string' });
        }
        if (text) bundle = JSON.parse(text);
      }
      const raw = bundle && bundle['assets/data/combo_calc_index.json'];
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }
  function loadFrameIndex() {
    if (frameIndexPromise) return frameIndexPromise;
    frameIndexPromise = fetchFrameIndexData().then(data => {
      if (!data || !data.characters) return null;
      const byAction = new Map(), proj = new Map(), byName = new Map(), byToken = new Map(), byMoveName = new Map(), canonTok = new Map(), spOnlyTok = new Map();
      /*Canonical Modern notation = usual command (236H), never short SP form; rail keeps true press.*/
      const isShortTok = t => /SP|AUTO/.test(String(t || '').toUpperCase());
      const modernizeTok = t => String(t || '').toUpperCase()
        .replace(/LP|MP|HP|LK|MK|HK/g, m => m[0])
        .replace(/PP|KK/g, 'ANYANY')
        .replace(/([0-9\]])[PK](?=$|HOLD|-|_)/g, '$1ANY');
      for (const [slug, modes] of Object.entries(data.characters)) {
        for (const mode of ['modern', 'classic']) {
          const tokenMap = modes && modes[mode]; if (!tokenMap) continue;
          for (const [token, rows] of Object.entries(tokenMap)) {
            if (!Array.isArray(rows)) continue;
            for (const e of rows) {
              if (!e) continue;
              const hits = Array.isArray(e.mmdk_hits) ? e.mmdk_hits.filter(h => h && h.start_frame != null) : [];
              const rec = {
                slug, token, mode, actionId: e.mmdk_action_id, entry: e, variantKind: e.variant_kind || '', spOnly: !!e.modern_sp_only, startup: parseFrameNum(e.startup), active: parseActiveFrames(e.active),
                recovery: parseFrameNum(e.recovery), name: e.move_name_en || e.move_name || e.mmdk_action_name || '', nameEn: e.move_name_en || '', nameJp: e.move_name_jp || e.move_name || '',
                hitStart: hits.length ? Math.min(...hits.map(h => h.start_frame)) : null,
                hitEnd: hits.length ? Math.max(...hits.map(h => h.end_frame)) : null, attribute: String(e.attribute || '').replace(/<[^>]*>/g, '')
              };
              /*Frame-data quality first, then usual-command token over short SP token for the same action.*/
              const rank = r2 => [(r2.startup || r2.hitStart != null) ? 1 : 0, isShortTok(r2.token) ? 0 : 1];
              const better = (old) => { if (!old) return true; const a = rank(rec), b = rank(old); return a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]); };
              if (e.mmdk_action_id != null) {
                const fb = `${slug}|${e.mmdk_action_id}`;
                /*Index every linked id (mmdk_action_ids): phase ids join exactly, not via alias stripping.*/
                const allIds = Array.isArray(e.mmdk_action_ids) && e.mmdk_action_ids.length ? e.mmdk_action_ids : [e.mmdk_action_id];
                for (const aid of allIds) {
                  if (aid == null) continue;
                  const key = `${slug}|${mode}|${aid}`, fb2 = `${slug}|${aid}`;
                  if (better(byAction.get(key))) byAction.set(key, rec);
                  if (better(byAction.get(fb2))) byAction.set(fb2, rec);
                }
                /*Canonical token tracked separately: usual-command notation even if frame-rich short row keeps data.*/
                const cr = (isShortTok(token) ? 0 : 2) + (mode === 'modern' ? 1 : 0);
                const co = canonTok.get(fb);
                if (!co || cr > co.rank) canonTok.set(fb, { token, mode, rank: cr });
                /*SP-only Modern moves have no usual command: canonical is direction+SP, never invented motion+ANY.*/
                if (e.modern_sp_only && mode === 'modern' && isShortTok(token)) {
                  const so = spOnlyTok.get(fb);
                  if (!so || String(token).length < String(so).length) spOnlyTok.set(fb, token);
                }
              }
              const tk = `${slug}|${mode}|${token}`, tfb = `${slug}|${token}`;
              const score = r2 => ['startup', 'active', 'recovery', 'on_block', 'on_hit', 'damage', 'mmdk_damage_sum'].filter(k => /\d/.test(String(r2.entry[k] ?? '')) || r2.entry[k] != null && (k === 'damage' || k === 'mmdk_damage_sum')).length;
              if (!byToken.get(tk) || score(rec) > score(byToken.get(tk))) byToken.set(tk, rec);
              if (!byToken.get(tfb) || score(rec) > score(byToken.get(tfb))) byToken.set(tfb, rec);
              if (/^[0-9\[]/.test(token) && !/^(P|K|ANY|AUTO|[1-9])$/i.test(token)) for (const mn of [rec.nameEn, rec.nameJp]) {
                if (!mn) continue; const mk = `${slug}|${mode}|${mn.toLowerCase()}`; let arr = byMoveName.get(mk); if (!arr) byMoveName.set(mk, arr = []);
                if (!arr.some(x => x.token === token)) arr.push(rec);
              }
              const baseName = String(e.mmdk_action_name || '').replace(/\(\d+\)$/, '');
              if (baseName) {
                /*Phase aliases join the linked row instead of leaking prettified raw names; exporter + generated.*/
                /*Capture phases may drop ATK_/strength: every intermediate strip form, with/without ATK_.*/
                const aliasOf = n => {
                  const out = new Set();
                  for (const seed of [n, n.replace(/_(NGA|NGD)(_|$)/, '_NGS$2')]) {
                    let cur = seed;
                    while (cur) {
                      out.add(cur); out.add(cur.replace(/^ATK_/, ''));
                      let nxt = cur.replace(/_(SP_Attack|Attack|Stock\d+|START|END|HIT|LAND|Landing|Loop|TURNEND|OUT|IN|BOM|ATE|GUARD|MISS|WTM|DAGEKI|MOVE|AIR|Faint|Tama|Idle|Parry|turn|FALL|EX|OD)(_.*)?$/i, '');
                      if (nxt === cur) nxt = cur.replace(/_(L|M|H)$/, '');
                      if (nxt === cur) break;
                      cur = nxt;
                    }
                  }
                  return [...out];
                };
                const aliases = new Set([...aliasOf(baseName),
                ...(Array.isArray(e.mmdk_action_aliases) ? e.mmdk_action_aliases.flatMap(aliasOf) : [])]);
                for (const an of aliases) {
                  if (!an) continue;
                  const nk = `${slug}|${mode}|${an}`, nfb = `${slug}|${an}`;
                  if (better(byName.get(nk))) byName.set(nk, rec);
                  if (better(byName.get(nfb))) byName.set(nfb, rec);
                }
              }
              if (e.mmdk_projectile_action_id != null) { const pk = `${slug}|${mode}|${e.mmdk_projectile_action_id}`, pf = `${slug}|${e.mmdk_projectile_action_id}`; if (better(proj.get(pk))) proj.set(pk, rec); if (better(proj.get(pf))) proj.set(pf, rec); }
            }
          }
        }
      }
      for (const rec of new Set([...byAction.values(), ...byName.values()])) {
        if (rec.mode !== 'modern' || rec.actionId == null) continue;
        const spTok = spOnlyTok.get(`${rec.slug}|${rec.actionId}`);
        if (spTok) { rec.token = spTok; continue; }
        const c = canonTok.get(`${rec.slug}|${rec.actionId}`);
        if (c && !isShortTok(c.token)) rec.token = c.mode === 'modern' ? c.token : modernizeTok(c.token);
      }
      frameIndex = { byAction, proj, byName, byToken, byMoveName };
      /*Attempts depend on frame data (active-frame movement exclusion); re-derive now that the index is in.*/
      for (const rp of state.library.values()) if (rp.sequences) rp.attempts = deriveAttempts(rp);
      if (replay()) renderAll();
      return frameIndex;
    }).catch(() => null);
    return frameIndexPromise;
  }
  function frameRec(r, side, actionId) {
    if (!frameIndex) return null;
    const slug = charSlug(r.players[side].name), mode = r.players[side].commandType === 1 ? 'modern' : 'classic';
    const rec = frameIndex.byAction.get(`${slug}|${mode}|${actionId}`) || frameIndex.byAction.get(`${slug}|${actionId}`) || null;
    /*Ken Jinrai-cancel SA3 (1221-1223): 2f startup, not normal 7f; segment-id override, no-op if variant_kind row already 2f.*/
    return rec && slug === 'ken' && actionId > 1220 && actionId < 1224 ? { ...rec, startup: 2, entry: { ...rec.entry, startup: '2' } } : rec;
  }
  /*Command-normal ID token beats motion name.*/
  function commandNormalToken(r, side, actionId) {
    if (!frameIndex || actionId == null) return null;
    const slug = charSlug(r.players[side].name);
    const rec = frameIndex.byAction.get(`${slug}|classic|${actionId}`) || frameRec(r, side, actionId);
    const tok = rec ? String(rec.token || '').toUpperCase() : '';
    return /^[1-9](LP|MP|HP|LK|MK|HK)$/.test(tok) ? tok : null;
  }
  function frameRecByName(r, side, name) {
    if (!frameIndex || !frameIndex.byName || !name) return null;
    const slug = charSlug(r.players[side].name), mode = r.players[side].commandType === 1 ? 'modern' : 'classic';
    const variants = [name, name.replace(/_(NGA|NGD)(_|$)/, '_NGS$2'), name.replace(/^ATK_/, '')];
    let v = name.replace(/_(NGA|NGD)(_|$)/, '_NGS$2');
    for (let i = 0; i < 6; i++) {
      const w = v.replace(/^ATK_/, '').replace(/_(SP_Attack|Attack|Stock\d+|START|END|HIT|LAND|Landing|Loop|TURNEND|CR|EX|OD|AIR|GUARD|MISS|WTM|DAGEKI|ATK|MOVE|BOM|IN|OUT|Full|Half|Charge|Faint|Tama|Idle|Parry|turn|fake|MAX|FALL|F|B|R|L|M|H)$/i, '')
        .replace(/_Lv\d+$/i, '').replace(/_(L|M|H|LP|MP|HP|LK|MK|HK)$/, '').replace(/_\d+$/, '');
      if (w === v) break; v = w; variants.push(v);
    }
    for (const cand of variants) {
      const rec = frameIndex.byName.get(`${slug}|${mode}|${cand}`) || frameIndex.byName.get(`${slug}|${cand}`);
      if (rec && (rec.startup || rec.hitStart != null || rec.token)) return rec;
    }
    return null;
  }
  /*Official move name in current language: frame-table join by action ID, then by capture action name, else prettified name localized via EN->JP pairs for the two characters in the replay.*/
  const RAW_NAME_JP = { 'Rolling Attack': 'ローリングアタック', 'Vertical Rolling': 'バーチカルローリング', 'Aerial Rolling': 'エアリアルローリング', 'Tensenrin': '天穿輪', 'Saihasho': '歳破衝', 'Fuha Store': '風破ストック', 'Fuha release': '風破解放', 'Enhanced Fuha release': '強化風破解放', 'Thunder': 'エレクトリックサンダー', 'Rolling': 'ローリングアタック', 'Electric Thunder': 'エレクトリックサンダー', 'Blanka-chan Doll': 'ブランカちゃん人形', 'Blanka-chan Bomb': 'ブランカちゃん人形', 'Throw Escape': '投げ抜け', 'Guard': 'ガード', 'Gou Hadoken': '豪波動拳', 'Gou Hadoken (full charge)': '豪波動拳（フルチャージ）', 'Gou Hadoken (half charge)': '豪波動拳（ハーフチャージ）' };
  const movePairCache = new WeakMap();
  function moveNamePairs(r) {
    if (!r || !frameIndex) return null;
    let m = movePairCache.get(r);
    if (m && m._fi === frameIndex) return m;
    m = new Map(Object.entries(RAW_NAME_JP)); m._fi = frameIndex;
    const slugs = new Set(r.players.map(p => charSlug(p.name)));
    for (const rec of frameIndex.byAction.values()) {
      if (!slugs.has(rec.slug) || !rec.name || !rec.nameJp || rec.name === rec.nameJp) continue;
      if (/^[0-9[\]j.]+[A-Z+]*$/.test(rec.name)) continue;
      if (!m.has(rec.name)) m.set(rec.name, rec.nameJp);
    }
    movePairCache.set(r, m); return m;
  }
  function locMoveName(name, r, forceEn) {
    const n = String(name || '');
    if (forceEn || replayLang() !== 'jp' || !n) return n;
    const od = n.match(/^OD (.+)$/);
    const pairs = moveNamePairs(r);
    const jp = (pairs && pairs.get(od ? od[1] : n)) || RAW_NAME_JP[od ? od[1] : n];
    return jp ? (od ? 'OD ' + jp : jp) : n;
  }
  /*System moves icon-only everywhere; canonicalize per-character frame-table names to system token.*/
  function systemTokenForName(name) {
    const s = String(name || '').trim().replace(/^\[[^\]]*\]\s*/, '');
    if (/^(Drive Impact|ドライブインパクト)(\s*[:：(（]|$)/.test(s)) return 'DI';
    if (/^(Drive Reversal|ドライブリバーサル)(\s*[:：(（]|$)/.test(s)) return 'DRv';
    if (/^(Cancel Drive Rush|キャンセルドライブラッシュ|キャンセルラッシュ)(\s*[:：(（]|$)/.test(s)) return 'CR';
    if (/^(Parry Drive Rush|Drive Rush|パリィドライブラッシュ|ドライブラッシュ)(\s*[:：(（]|$)/.test(s)) return 'DR';
    if (/^(Just Parry|Perfect Parry|ジャストパリィ|パーフェクトパリィ)(\s*[:：(（]|$)/.test(s)) return 'JP';
    if (/^(Drive Parry|ドライブパリィ)(\s*[:：(（]|$)/.test(s)) return 'DP';
    return null;
  }
  /*Normal official names are icons-only too; command normals keep names for grouping.*/
  function normalTokenForName(name) {
    const s = String(name || '').trim();
    let m = s.match(/^(立ち|しゃがみ|ジャンプ|垂直ジャンプ|近|遠)(弱|中|強)([PK])(?:\s|[（(]|$)/);
    if (m) return (m[1] === 'しゃがみ' ? '2' : /ジャンプ/.test(m[1]) ? 'JUMP' : '5') + ({ '弱': 'L', '中': 'M', '強': 'H' })[m[2]] + m[3];
    m = s.match(/^(Standing|Crouching|Jumping|Close|Far)\s+(Light|Medium|Heavy)\s+(Punch|Kick)\b/i);
    if (m) return (/crouch/i.test(m[1]) ? '2' : /jump/i.test(m[1]) ? 'JUMP' : '5') + m[2][0].toUpperCase() + (/punch/i.test(m[3]) ? 'P' : 'K');
    return null;
  }
  function officialMoveName(r, side, actionId, rawName, forceEn) {
    /*forceEn: AI export pack is English regardless of UI language; internal notation/names deliberately stay English there.*/
    const jpUi = !forceEn && replayLang() === 'jp';
    const enName = x => x && (x.nameEn || (!/[぀-ヿ一-鿿]/.test(x.name || '') ? x.name : ''));
    const rec = frameRec(r, side, actionId) || frameRecByName(r, side, rawName);
    const tokenLike = s => !s || /^(SA[123]|DI|DR|DP)$/.test(s) || /^[0-9[\]j.]+[A-Z+]*$/.test(s.trim()) || /^[0-9]?ANY(ANY)*$/i.test(s.trim()) || /^[LMH]?HOLD[23]?$/i.test(s.trim()) || /^(SPA|ATK|BAS|DMG|GRD|DEM|NG[A-Z])_/.test(s.trim());
    /*Canonicalize truncated family names / reject raw state codes leaking from index rows (Thunder, Rolling, Cta Rush, Drd Crh).*/
    const canon = s => { s = String(s || '').trim(); if (/^(Drd|Crh|Cl|St|Std|Bas|Dmg|Grd|Dem)(\s|$)/i.test(s)) return ''; if (s === 'Thunder') return 'Electric Thunder'; if (s === 'Rolling') return 'Rolling Attack'; if (/^Cta (Rush|Dash)$/i.test(s)) return 'DR'; if (/^Cta$/i.test(s)) return 'DI'; return systemTokenForName(s) || normalTokenForName(s) || s; };
    let official = canon(rec && (jpUi ? (rec.nameJp || rec.nameEn || rec.name) : enName(rec)));
    if (/^(DI|DR|CR|DRv|DP|JP|PP)$/.test(official) || /^((JUMP|j\.)?[1-9]?(LP|MP|HP|LK|MK|HK))$/.test(official)) return official;
    /*Phase/token row name may be notation/empty: try token row, then prettified capture name.*/
    if (tokenLike(official) && frameIndex) {
      /*Token-variant join: capture P/K family vs frame Any/strength tokens; try variants.*/
      const slug = charSlug(r.players[side].name), mode = r.players[side].commandType === 1 ? 'modern' : 'classic';
      const embedded = String(rawName || '').match(/(?:^|_)(\d{2,6}(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K))(?:_|$)/);
      const baseTok = (rec && rec.token) || (embedded && embedded[1]) || (tokenLike(official) ? official : '');
      /*Strength variants vs frame rows; strength from raw name when present, else strip prefix.*/
      const rawStr = (String(rawName || '').match(/_([LMH])(?:_|$)/) || [])[1] || '';
      const motion = String(baseTok).replace(/(LP|MP|HP|LK|MK|HK|PP|KK|AnyAny|Any|[LMHPK])$/i, '');
      const strVars = motion && motion !== String(baseTok) ? (rawStr
        ? [motion + rawStr + 'P', motion + rawStr + 'K', motion + rawStr]
        : ['L', 'M', 'H'].flatMap(s => [motion + s + 'P', motion + s + 'K', motion + s])) : [];
      const anyNorm = String(baseTok).replace(/ANY/g, 'Any');
      const holdBase = String(baseTok).replace(/HOLD[23]?$/i, '');
      const holdVars = holdBase !== String(baseTok) ? ['Auto' + holdBase, holdBase + 'P', holdBase] : [];
      const variants = [...new Set([baseTok, anyNorm, ...holdVars, ...strVars,
        String(baseTok).replace(/PP$/, 'AnyAny').replace(/KK$/, 'AnyAny').replace(/([0-9\]])[PK]$/, '$1Any'),
        String(baseTok).replace(/AnyAny$/i, 'PP'), String(baseTok).replace(/AnyAny$/i, 'KK'),
        String(baseTok).replace(/(ANY)+$/i, m => 'K'.repeat(m.length / 3)),
        String(baseTok).replace(/(ANY)+$/i, m => 'P'.repeat(m.length / 3)),
        String(baseTok).replace(/Any$/i, 'P'), String(baseTok).replace(/Any$/i, 'K'),
        String(baseTok).replace(/([0-9\]])[PK]$/, '$1K'), String(baseTok).replace(/([0-9\]])[PK]$/, '$1P')].filter(Boolean))];
      for (const vt of variants) {
        const tr = frameIndex.byToken.get(`${slug}|${mode}|${vt}`) || frameIndex.byToken.get(`${slug}|${vt}`)
          || frameIndex.byToken.get(`${slug}|${mode}|${String(vt).toUpperCase()}`) || frameIndex.byToken.get(`${slug}|${String(vt).toUpperCase()}`);
        const tn = canon(tr && (jpUi ? (tr.nameJp || tr.nameEn || tr.name) : enName(tr)));
        if (/^(DI|DR|CR|DRv|DP|JP|PP)$/.test(tn) || /^((JUMP|j\.)?[1-9]?(LP|MP|HP|LK|MK|HK))$/.test(tn)) return tn;
        if (!tokenLike(tn)) { official = rawStr ? tn : tn.replace(/^(弱|中|強) /, '').replace(/^[LMH] /, ''); break; }
      }
    }
    if (!tokenLike(official)) return locMoveName(official, r, forceEn);
    /*Raw state codes are not moves; prettify fallback must not resurrect them title-cased.*/
    if (/^(BAS|DMG|GRD|DEM|NG[A-Z])_/.test(String(rawName || ''))) return '';
    const pretty = displayName(rawName || '') || String(rawName || '').replace(/^(SPA_|SPD_|ATK_)/, '')
      .replace(/_(START|END|HIT|LAND|Loop|CR|AIR|GUARD|MISS|WTM|IN|OUT|Charge)(_.*)?$/i, '')
      .replace(/_(L|M|H|LP|MP|HP|LK|MK|HK|\d+)(_\d+)*$/, '').replace(/_/g, ' ').toLowerCase()
      .replace(/\b\w/g, c => c.toUpperCase()).trim()
      .replace(/^(.+) Od$/, 'OD $1').replace(/^(.+) (Full|Half)$/, '$1 ($2 charge)');
    /*Never resurrect token/phase names displayName rejected: 623p Sp Attack, 214p H Stock1, 22k Attack, Lv1, Faint...*/
    const usable = canon(/^[A-Z][a-z]{0,2}( [A-Z][a-z]{0,2})*$/.test(pretty) && pretty.length <= 5
      || /\d/.test(pretty) || /\b(Sp|Spa\d*|Spd|Nga|Ngd|Ngs|Turnend|Stock|Attack|Faint|Tama|Idle)\b/i.test(pretty) ? '' : pretty);
    if (/^(DI|DR|CR|DRv|DP|JP|PP)$/.test(usable)) return usable;
    if (usable) return locMoveName(usable, r, forceEn);
    /*EN name missing + token-like capture name: show JP official name (not in EN AI pack).*/
    if (forceEn) return '';
    const jpName = canon(rec && rec.nameJp);
    return jpName && !tokenLike(jpName) ? jpName : '';
  }
  /*Generic follow-up names （追撃 etc.): prefix origin from preceding segment (DB followup_parent empty for these).*/
  function isGenericFollowup(name) { return /^(OD )?(追撃|派生|追加攻撃|Follow-?up)$/i.test(String(name || '').trim()); }
  function withFollowupOrigin(r, side, frame, name, forceEn) {
    const label = forceEn ? String(name || '').replace(/^(OD )?(追撃|派生|追加攻撃)$/, '$1Follow-up') : name;
    if (!isGenericFollowup(name) || frame == null) return label;
    const segs = mergedActionSegments(r, side);
    let idx = segs.findIndex(g => frame >= g.frame && frame <= g.end);
    if (idx < 0) idx = segs.length - 1;
    for (let i = idx - 1; i >= 0; i--) {
      const g = segs[i];
      if (g.round !== segs[idx].round || frame - g.end > 180) break;
      if (!/^(ATK_|SPA_)/.test(g.name) || /^(ATK_CTA|SPA_\d)/.test(g.name) && !/^SPA_\d/.test(g.name)) continue;
      const origin = officialMoveName(r, side, r.rows[g.frame][side ? 'p2' : 'p1'].action_id, g.name, forceEn)
        .replace(/^(弱|中|強) /, '').replace(/^[LMH] /, '');
      if (origin && !isGenericFollowup(origin)) return origin + ' > ' + label;
    }
    return label;
  }
  /*Extension: "(origin >) input icons", no extension name. Single-button token, SPA_/follow-up segment, named special within 180f before.*/
  function extensionInfo(r, side, frame, forceEn) {
    if (frame == null || !r.rows[frame]) return null;
    const segs = mergedActionSegments(r, side);
    let idx = segs.findIndex(g => frame >= g.frame && frame <= g.end);
    if (idx < 0) { idx = segs.length - 1; while (idx > 0 && segs[idx].frame > frame) idx--; }
    const g = segs[idx]; if (!g || frame - g.end > 240) return null;
    const id = r.rows[g.frame][side ? 'p2' : 'p1'].action_id;
    const tok = moveToken(r, side, id, g.name, false, frame);
    if (!tok || !/^([1-9](L|M|H|LP|MP|HP|LK|MK|HK|P|K|ANY|ANYANY)|L|M|H|LP|MP|HP|LK|MK|HK|P|K|ANY|ANYANY)$/i.test(tok.trim())) return null; /*bare button = stance extension (Joschool LK/MK/HK, Modern L/M/H)*/
    const official = officialMoveName(r, side, id, g.name, forceEn);
    const rec = frameRec(r, side, id) || frameRecByName(r, side, g.name);
    const parent = rec && rec.entry && rec.entry.followup_parent_move_name_jp;
    if (!isGenericFollowup(official) && !parent && !/^SPA_/.test(g.name) && !/_\d[LMHPK]$/.test(g.name) && !/^(L|M|H|LP|MP|HP|LK|MK|HK|P|K|ANY|ANYANY)$/i.test(tok.trim()) && !/[（(]\d段目[)）]|\(\d\)$/.test(official)) return null;
    for (let i = idx - 1; i >= 0; i--) {
      const p = segs[i];
      if (p.round !== g.round || g.frame - p.end > 180) break;
      if (!/^(ATK_|SPA_)/.test(p.name) || p.name === g.name) continue;
      const origin = officialMoveName(r, side, r.rows[p.frame][side ? 'p2' : 'p1'].action_id, p.name, forceEn)
        .replace(/^(弱|中|強) /, '').replace(/^[LMH] /, '');
      const baseOf = s => String(s).replace(/[（(]\d段目[)）]|\(\d\)$/g, '').trim();
      if (!origin || baseOf(origin) === baseOf(official) || isGenericFollowup(origin) || systemTokenForName(origin)
        || /^([0-9[\]j.]+[A-Z+]*|(SPA|ATK|BAS|DMG|GRD|DEM|NG[A-Z])_.*)$/i.test(origin.trim())) continue;
      return { origin, token: tok.trim() };
    }
    return null;
  }
  function extensionHtml(r, side, frame, popout) {
    const ext = extensionInfo(r, side, frame); if (!ext) return null;
    const icons = notationHtml(ext.token, r.players[side].commandType);
    /*Popout has no room for "(origin >) input": icons only, origin in title. Combo/detail keep full format.*/
    if (popout) return `<span title="(${escapeHtml(ext.origin)} >) ${escapeHtml(ext.token)}">${icons}</span>`;
    return `<span class="dname">(${escapeHtml(ext.origin)} <span class="notation-icons sep-icon"><img src="${ICON}arrow_single.png" alt=">"></span>)</span> ${icons}`;
  }
  /*SA level from capture: name level, else super-gauge spend (10000/20000/30000) scanning back to the SA start segment.*/
  function saLevelAt(r, side, frame, name) {
    const n = String(name || '');
    const m = n.match(/SA([123])(?![0-9])|SAA_?0?([123])(?:_|$)|Lv\s*([123])/i);
    if (m) return Number(m[1] || m[2] || m[3]);
    if (/^CAA/.test(n)) return 3;
    if (frame == null || !r || !r.rows[frame]) return null;
    const k = side ? 'p2' : 'p1', round = r.rows[frame].round;
    for (let f = frame; f > Math.max(0, frame - 3600); f--) {
      if (r.rows[f].round !== round) break;
      const drop = r.rows[f - 1][k].super - r.rows[f][k].super;
      if (drop >= 9000) return Math.max(1, Math.min(3, Math.round(drop / 10000)));
    }
    return null;
  }
  function tokenForOfficialName(r, side, rec) {
    if (!frameIndex?.byMoveName || !rec) return null;
    const slug = charSlug(r.players[side].name), mode = r.players[side].commandType === 1 ? 'modern' : 'classic', base = String(rec.token || '').toUpperCase();
    const motion = (base.match(/^(\[[1-9]\][1-9]|[0-9]+)/) || [])[1] || '', fam = /P/.test(base) ? 'P' : /K/.test(base) ? 'K' : '';
    let best = null, bestScore = -1;
    for (const mn of [rec.nameEn, rec.nameJp]) {
      if (!mn) continue;
      for (const md of [mode, mode === 'modern' ? 'classic' : 'modern']) for (const hit of frameIndex.byMoveName.get(`${slug}|${md}|${mn.toLowerCase()}`) || []) {
        const t = String(hit.token).toUpperCase(), pre = mn.startsWith('OD') ? 'OD' : ({ '弱': 'L', '中': 'M', '強': 'H' }[mn[0]] || mn[0]);
        const strOk = !/^(OD|[LMH])$/.test(pre) ? 0 : pre === 'OD' ? /(PP|KK|ANYANY|LH|LM|MH)$/.test(t) : new RegExp('(' + pre + '[PK]|' + pre + ')$').test(t) && !/(PP|KK|ANYANY|LPHP|MPHP|LKMK|MKHK)$/.test(t);
        const score = (motion && t.startsWith(motion) ? 8 : 0) + (fam && t.includes(fam) ? 4 : 0) + (strOk ? 2 : 0) + (md === mode ? 1 : 0) + ((hit.startup || hit.hitStart != null) ? .5 : 0) - (/SP|AUTO/.test(t) ? .25 : 0);
        if (score > bestScore) { bestScore = score; best = t; }
      }
    }
    return best;
  }
  function moveToken(r, side, actionId, name, raw, frame) {
    const n = name || actionName(r.actions, side, actionId);
    const rec = frameRec(r, side, actionId);
    if (!raw) {
      const sa = (n + ' ' + (rec ? rec.name : '')).match(/(?:SAA|CAA)_?0?([123])|\bSA([123])\b/);
      if (sa) return 'SA' + (sa[1] || sa[2]);
      if (/^(SAA|CAA|SA[123]_)/.test(n) || /^(START_HIT|START)$/.test(n) && frame != null) { const lv = saLevelAt(r, side, frame, n); if (lv) return 'SA' + lv; }
    }
    if (/ATK_CTA_4/.test(n)) return 'DRv';
    if (/ATK_CTA_RUSH|ATK_CTA_DASH/.test(n)) return 'DR';
    if (/ATK_CTA/.test(n)) return 'DI';
    if (/^DPA/.test(n)) return 'DP';
    /*Name-embedded normal beats a generic/mismatched index token (ATK_2MPK_P index token "P", ATK_6HK index token "6KKK"), but a clean command-normal token from the action-ID join beats the motion name (Blanka ATK_5HP id644 = 6HP).*/
    let m = n.match(/^ATK_([1-9])(LP|MP|HP|LK|MK|HK)(?:[A-Z]*_|_|$)/);
    if (m) return commandNormalToken(r, side, actionId) || (m[1] === '8' ? 'JUMP' + m[2] : m[1] + m[2]);
    m = n.match(/^ATK_8[1-9](LP|MP|HP|LK|MK|HK)(?:_|$)/); if (m) return 'JUMP' + m[1];
    m = n.match(/^ATK_(LP|MP|HP|LK|MK|HK)(?:_|$)/); if (m) return '5' + m[1];
    const sysTok = rec && (systemTokenForName(rec.nameEn) || systemTokenForName(rec.nameJp) || systemTokenForName(rec.name));
    if (sysTok) return sysTok;
    if (rec) {
      const off = String(rec.nameEn || rec.nameJp || ''), tok0 = String(rec.token || '').toUpperCase();
      const pre = off.startsWith('OD') ? 'OD' : ({ '弱': 'L', '中': 'M', '強': 'H' }[off[0]] || off[0]); const needStr = /^(OD|[LMH])$/.test(pre) && (pre === 'OD' ? !/(PP|KK|ANYANY|LH|LM|MH)$/.test(tok0) : !new RegExp('(' + pre + '[PK]|' + pre + ')$').test(tok0) || /(PP|KK|ANYANY|LPHP|MPHP|LKMK|MKHK)$/.test(tok0));
      if (!tok0 || /^(P|K|ANY|AUTO|[1-9])$/i.test(tok0) || needStr) { const exact = tokenForOfficialName(r, side, rec); if (exact) return exact; }
    }
    if (rec && rec.token && !/^(P|K|ANY|AUTO|[1-9])$/i.test(rec.token)) return String(rec.token).toUpperCase();
    /*Embedded motion+button: SPA_236K, SPA_214P_START_H, SPA_22P*/
    m = n.match(/(?:^|_)(\d{2,6})(LP|MP|HP|LK|MK|HK|PP|KK|P|K)(?:_(L|M|H|EX|OD))?(?:_|$)/);
    if (m) {
      let btn = m[2]; const str = m[3] || (n.match(/_(L|M|H|EX|OD)(?:_|$)/) || [])[1];
      if ((btn === 'P' || btn === 'K') && str) btn = (str === 'EX' || str === 'OD') ? btn + btn : str + btn;
      return m[1] + btn;
    }
    m = n.match(/(?:ATK_)?([1-9])?_?(LP|MP|HP|LK|MK|HK)\b/);
    if (m) return (/JUMP|AIR|_J_/i.test(n) ? 'JUMP' : (m[1] || '5')) + m[2];
    /*Throws: forward/neutral merge as THROW, back throw separate (4THROW). Directional-specific throws (Zangief, named THR_* specials) stay distinct.*/
    const th = n.match(/^(?:NGA|NGS)_([1-9])$|^NGS$/);
    if (th) {
      const z = /Zangief/i.test(r.players[side].name);
      if (th[1] === '4' || th[1] === '7' || th[1] === '1') return '4THROW';
      if (z && th[1]) return th[1] + 'THROW';
      return 'THROW';
    }
    if (/^THROW$/i.test(n) || n === '投げ') return 'THROW';
    if (/ROLLING_8|ROLLING.*VERTICAL/i.test(n)) return '[2]8MK';
    if (/ROLLING/i.test(n)) return '[4]6MP';
    if (/TENSENRIN/i.test(n)) return '623K';
    if (/THUNDER/i.test(n)) return '22P';
    if (/SPA_BOMB/i.test(n)) return '214P';
    if (/FUHA/i.test(n)) return '214K';
    const FAM = [[/GOHADO|HADO(?!SHO)/, '236P'], [/SYORYU/, '623P'], [/SOMERSAULT|JackKnife/i, '[2]8K'],
    [/Gradius/i, '236P'], [/Burning/i, /AIR/i.test(n) ? 'JUMP236K' : '236K'], [/Hayagake/i, '236K'],
    [/BushinSenpu/i, /AIR/i.test(n) ? 'JUMP214K' : '214K'], [/SHIKKUSEN/, 'JUMP214K'],
    [/HEADPRESS/, '[2]8K'], [/PSYCHO_CRUSHER/, '[4]6P'], [/PILEDRIVER/, '360P'],
    [/SIBERIA/, '63214K'], [/DLARIAT/, 'PPP'], [/YOGAFLOAT/, '2KK'], [/SONICBOOM/, '[4]6P'],
    [/KIKOUKEN/, '[4]6P'], [/YOGAFIRE/, '236P'], [/ASURA/, '214P'], [/SPINING_MIXER|SPINNING_MIXER/i, '236K'],
    [/TATSUMAKI/, '214K'], [/SHIEN|ShienHou|Shihou/i, '236P'], [/Jatoben/i, '214P'],
    [/BusterWolf/, 'SA1'], [/MexicanTyphoon/, '360P'], [/CondorWind/, '214P'], [/REVEDGE/, 'K'],
    [/8Wall9/, '9'], [/SPA_Lv\d/, '63214P'], [/SPA3_/, '623K']];
    const pn = r.players[side].name;
    if (/Ed/.test(pn) && /SPA_SP5/.test(n)) return '5HP'; /*Psycho Knuckle hold phase*/
    if (/Terry/.test(pn) && /SP1/.test(n)) return '623P';
    if (/Alex/.test(pn) && /SP1/.test(n)) return '63214P';
    if (/JP/.test(pn) && /SP2/.test(n)) return '214P';
    if (/Sagat/.test(pn) && /SPA_03/.test(n)) return '214K';
    if (/Manon/.test(pn) && /SPA_04/.test(n)) return '236P';
    for (const [re, tok] of FAM) if (re.test(n)) return tok;
    /*Index entry under the action's own name (phase variants: SPA_GOHADO_Half, SPA_ASURA_F, SPA_SONICBOOM …).*/
    const byName = frameRecByName(r, side, n);
    if (byName) { const exact = tokenForOfficialName(r, side, byName); if (exact && (!byName.token || /^(P|K|ANY|AUTO|[1-9])$/i.test(byName.token) || /^(OD|[LMH])\s/.test(byName.nameEn || byName.nameJp || ''))) return exact; }
    if (byName && byName.token && !/^(P|K|ANY|AUTO|[1-9])$/i.test(byName.token)) return String(byName.token).toUpperCase();
    if (rec && rec.token && !/^[1-9]$/.test(rec.token)) return String(rec.token).toUpperCase();
    const sa = n.match(/(?:SAA|CAA)_?0?([123])/); if (sa) return 'SA' + sa[1]; return null;
  }
  const DIR_ICON = { '1': 'key-dl', '2': 'key-d', '3': 'key-dr', '4': 'key-l', '5': 'key-nutral', '6': 'key-r', '7': 'key-ul', '8': 'key-u', '9': 'key-ur' };
  function replayLang() { try { const v = localStorage.getItem('lm_lang_pref_v1') || localStorage.getItem('i18nextLng'); if (v) return String(v).toLowerCase() === 'en' ? 'en' : 'jp'; } catch (e) { } return document.body.getAttribute('data-lang') === 'en' ? 'en' : 'jp'; }
  /*Character display names: internal name stays English (keys, AI export, comment labels); display surfaces localize in JP. JP / A.K.I. are written the same in Japanese.*/
  const CHAR_NAME_JP = { 'Ryu': 'リュウ', 'Luke': 'ルーク', 'Jamie': 'ジェイミー', 'Chun-Li': '春麗', 'Guile': 'ガイル', 'Kimberly': 'キンバリー', 'Juri': 'ジュリ', 'Ken': 'ケン', 'Blanka': 'ブランカ', 'Dhalsim': 'ダルシム', 'E. Honda': 'エドモンド本田', 'Honda': '本田', 'Dee Jay': 'ディージェイ', 'Manon': 'マノン', 'Marisa': 'マリーザ', 'Zangief': 'ザンギエフ', 'Lily': 'リリー', 'Cammy': 'キャミィ', 'Rashid': 'ラシード', 'Ed': 'エド', 'Akuma': '豪鬼', 'M. Bison': 'ベガ', 'Terry': 'テリー', 'Mai': '舞', 'Elena': 'エレナ', 'Sagat': 'サガット', 'C. Viper': 'C.ヴァイパー', 'C.Viper': 'C.ヴァイパー', 'Alex': 'アレックス', 'Ingrid': 'イングリッド', 'Yasmine': 'ヤスミン', 'Yasmin': 'ヤスミン', 'Arjun': 'アルジュン', 'Random': 'ランダム' };
  function locChar(name) { const n = String(name || ''); return replayLang() === 'jp' ? (CHAR_NAME_JP[n] || n) : n; }
  function locCharU(name) { const n = String(name || ''); return replayLang() === 'jp' ? (CHAR_NAME_JP[n] || n) : n.toUpperCase(); }
  function parryIcon() { return btnIcon(replayLang() === 'en' ? 'PP' : 'JP', true); }
  function btnIcon(b, modern) {
    /*Family P/K in Modern is any strength button, never SP: 623K renders motion + ANY, not 623SP.*/
    if (modern && (b === 'P' || b === 'K')) return `<img src="${ICON}key-all.png" alt="ANY" title="ANY">`;
    const mm = {
      LP: 'modern_l', MP: 'modern_m', HP: 'modern_h', LK: 'modern_l', MK: 'modern_m', HK: 'modern_h',
      L: 'modern_l', M: 'modern_m', H: 'modern_h', SP: 'modern_sp', DI: 'modern_dl', DR: 'modern_dr', DP: 'modern_dp', JP: 'modern_jp', PP: 'modern_pp', DRv: 'modern_drv', CR: 'modern_cr', AUTO: 'modern_auto'
    };
    const cm = {
      LP: 'icon_punch_l', MP: 'icon_punch_m', HP: 'icon_punch_h', LK: 'icon_kick_l', MK: 'icon_kick_m', HK: 'icon_kick_h',
      L: 'icon_punch_l', M: 'icon_punch_m', H: 'icon_punch_h', P: 'icon_punch', K: 'icon_kick', THROW: 'icon_throw'
    };
    const f = (modern ? mm[b] : cm[b]) || mm[b]; return f ? `<img src="${ICON}${f}.png" alt="${b}" title="${b}">` : escapeHtml(b);
  }
  /*Canonical notation is 1P perspective (left, facing right) for hit label/bottom/combo rows on either side; only readout pill mirrors directional icons when facing left.*/
  function notationHtml(token, commandType, facingRight, jumpDir) {
    if (!token) return '';
    const modern = commandType === 1, mir = facingRight === false;
    let t = String(token).trim().replace(/^[1-9]THROW$/, 'THROW').replace(/^[46](LP\+LK|投げ)$/, 'THROW');
    if (mir && !/^(SA[123]|CA)$/.test(t)) {
      const MIR = { '1': '3', '2': '2', '3': '1', '4': '6', '5': '5', '6': '4', '7': '9', '8': '8', '9': '7' };
      /*Mirror only the directional prefix (charge / motion / single dir / 4THROW): SA3, HOLD3, 360 must not be digit-flipped.*/
      t = t.replace(/^(JUMP|j\.)?(\[([1-9])\]([1-9])|([1-9]+))?/,
        (whole, jump, pre, cd, fd, digits) => {
          if (cd) return (jump || '') + '[' + MIR[cd] + ']' + MIR[fd];
          if (digits) return (jump || '') + (/^(360|720)/.test(digits) ? digits : [...digits].map(d => MIR[d]).join(''));
          return whole;
        })
        .replace(/-([46])$/, (w, d) => '-' + MIR[d]);
    }
    const sysT = systemTokenForName(t);
    if (sysT) return `<span class="notation-icons" title="${escapeHtml(t)}">${sysT === 'JP' ? parryIcon() : btnIcon(sysT, true)}</span>`;
    if (t === 'Drive Reversal' || t === 'DRv') return `<span class="notation-icons" title="Drive Reversal">${btnIcon('DRv', true)}</span>`;
    if (t === 'Just Parry' || t === 'Perfect Parry' || t === 'JP' || t === 'PP') return `<span class="notation-icons" title="${replayLang() === 'en' ? 'Perfect Parry' : 'ジャストパリィ'}">${parryIcon()}</span>`;
    if (/^(SA[123]|CA)$/.test(t)) return escapeHtml(t);
    let h = '', rest = t.replace(/投げ/g, 'THROW');
    const dir = d => `<img src="${ICON}${DIR_ICON[d]}.png" alt="${d}">`;
    if (/^JUMP/i.test(rest)) { h += dir(jumpDir || (mir ? '7' : '9')); rest = rest.slice(4); } // actual jump arrow + button
    else if (/^j\./i.test(rest)) { h += dir(jumpDir || (mir ? '7' : '9')); rest = rest.slice(2); } // j.HK / j.236K
    const charge = rest.match(/^(?:\[([1-9])\]|([24])\(タメ\))([1-9])/) || rest.match(/^(4)(6)(?=[A-Z+])/) || rest.match(/^(2)(8)(?=[A-Z+])/);
    if (charge) {
      const c = charge[1] || charge[2];
      const file = (c === '2' || c === '8') ? 'key-dc' : 'key-lc';
      const flip = c === '6' ? ' style="transform:scaleX(-1)"' : c === '8' ? ' style="transform:scaleY(-1)"' : '';
      h += `<img src="${ICON}${file}.png" alt="[${c}]" title="charge ${c}"${flip}>` + dir(charge[3]); rest = rest.slice(charge[0].length);
    }
    else if (/^(360|720)(?=[A-Z+])/.test(rest)) { const n = rest[0] === '7' ? 2 : 1; for (let i = 0; i < n; i++) h += `<img src="${ICON}key-circle.png" alt="360" title="360">`; rest = rest.slice(3); } // 360 = key-circle icon (720 = double), same asset as combo list
    else {
      const motion = rest.match(/^([1-9]{2,})/); // any motion: 236, 2141236, 623623, 22, 66…
      if (motion) { for (const d of motion[1]) h += dir(d); rest = rest.slice(motion[1].length); }
      else { const d = rest.match(/^([1-9])/); if (d) { if (d[1] !== '5') h += dir(d[1]); rest = rest.slice(1); } }
    } // 5 omitted with buttons
    rest = rest.replace(/^\+/, '');
    // Button stream: DI/DR/DP/THROW badges, PP/KK/PPP/KKK, ANY, AUTO, HOLD, LH/LM/MH, SP combos
    while (rest) {
      let m;
      if (m = rest.match(/^(THROW|DRv|CR|JP|DI|DR|DP)/)) { h += btnIcon(m[1] === 'THROW' ? 'THROW' : m[1], m[1] !== 'THROW'); rest = rest.slice(m[1].length); }
      else if (m = rest.match(/^(PPP|KKK|PP|KK)/)) { const bs = m[1].length === 3 ? (m[1][0] === 'P' ? ['LP', 'MP', 'HP'] : ['LK', 'MK', 'HK']) : (m[1][0] === 'P' ? ['LP', 'HP'] : ['LK', 'HK']); for (const b of bs) h += btnIcon(b, modern); rest = rest.slice(m[1].length); }
      else if (m = rest.match(/^(LP|MP|HP|LK|MK|HK|SP|AUTO)/)) { h += btnIcon(m[1], modern); rest = rest.slice(m[1].length); }
      else if (m = rest.match(/^ANY/)) { h += `<img src="${ICON}key-all.png" alt="ANY" title="ANY">`; rest = rest.slice(3); }
      else if (m = rest.match(/^HOLD([23])?/)) { h += `<img src="${ICON}key-barrage${m[1] || ''}.png" alt="hold${m[1] || ''}">`; rest = rest.slice(m[0].length); }
      else if (m = rest.match(/^[LMH]/)) { h += btnIcon(m[0], modern); rest = rest.slice(1); }
      else if (m = rest.match(/^[PK]/)) { h += btnIcon(m[0], modern); rest = rest.slice(1); }
      else if (m = rest.match(/^[1-9]/)) { if (m[0] !== '5') h += dir(m[0]); rest = rest.slice(1); }
      else if (m = rest.match(/^TAUNT/)) { h += escapeHtml('Taunt'); rest = rest.slice(5); }
      else if (rest[0] === '+') rest = rest.slice(1);
      else break;
    }
    const noTitle = /^([1-9]?(LP|MP|HP|LK|MK|HK)|[468]?THROW)$/i.test(t.trim());
    if (rest) return escapeHtml(t === 'THROW' ? '' : t) && h ? `<span class="notation-icons"${noTitle ? '' : ` title="${escapeHtml(t)}"`}>${h}</span>` : escapeHtml(t);
    return h ? `<span class="notation-icons"${noTitle ? '' : ` title="${escapeHtml(t)}"`}>${h}</span>` : escapeHtml(t);
  }
  const RAW_NAME_FALLBACK = {
    BAS_STD_Loop: '', BAS_STD_CRH: '', BAS_STD_START: '', SPA_ROLLING_B_Loop_CR: 'Rolling Attack', SPA_ROLLING_B_Loop: 'Rolling Attack', SPA_ROLLING_F_Loop: 'Rolling Attack', SPA_ROLLING_F_Loop_CR: 'Rolling Attack',
    SPA_GOHADO: 'Gou Hadoken', SPA_GOHADO_OD: 'OD Gou Hadoken', SPA_GOHADO_Full: 'Gou Hadoken (full charge)', SPA_GOHADO_Half: 'Gou Hadoken (half charge)', SPA_TENSENRIN: 'Tensenrin', SPA_FUHA: 'Fuha Store', SPA_THUNDER: 'Electric Thunder', SPA_BOMB: 'Blanka-chan Doll',
    NGA_6: 'THROW', NGA_4: 'THROW', NGA_8: 'THROW', '投げ': 'THROW', ATK_CTA_4: 'DRv', ATK_CTA: 'DI'
  };
  function displayName(name) {
    const n = String(name || '');
    if (n in RAW_NAME_FALLBACK) return RAW_NAME_FALLBACK[n];
    if (/^act_\d+$/i.test(n) || /^\d/.test(n) || /(^|_)(Drd|Cl|St|Std|Wait|Crouch|Stand)(_|$)/i.test(n)) return ''; // raw action names e.g. 5360_Drd_Cl_St
    if (/^NGE(_|$)/.test(n)) return 'Throw Escape'; /*NGD_* landed victim phase: hidden below*/
    if (/^NG[A-Z](_|$)/.test(n)) return ''; // NGE/NGF/NGS… raw throw-state codes, never title-case (Nge)
    if (/^(CAA|CA_)/.test(n)) return 'SA3'; // SA3 cinematic phases e.g. CAA_03
    const sa = n.match(/^(?:SAA|CAA)_?0?([123])/); if (sa) return 'SA' + sa[1];
    if (/^(SAA|SA[123]_)/.test(n)) return '';
    if (/^(BAS_|DMG_|GRD_|\d+_DMG_|\d+_GRD_|DEM_)/.test(n)) return '';
    if (/^(SPA|ATK|SPD)_?(SP\d|\d)/.test(n) || /^SP_\d/.test(n)) return ''; // SPA_SP1 / SP_01_: token or nothing, no raw code
    if (/_(NGA|NGD|NGS|TURNEND)(_|$)/i.test(n)) return ''; // grab/phase codes, never "Sp1 Nga" 
    if (/^(DRD|CRH|CL|ST|STD|WAIT|CROUCH|STAND)(_|$)/i.test(n)) return ''; // raw state codes, never title-case (Drd Crh)
    if (/^SPA_THUNDER/.test(n)) return 'Electric Thunder';
    if (/^SPA_ROLLING_8/.test(n)) return 'Vertical Rolling';
    if (/^SPA_(AERIAL|ROLLING.*AIR)/.test(n)) return 'Aerial Rolling';
    if (/^SPA_ROLLING/.test(n)) return 'Rolling Attack';
    if (/^DPA_[HML](_|$)/.test(n)) return 'JP';
    if (/^(DPA|DRD)_/.test(n)) return 'DP';
    if (/^ATK_CTA_(RUSH|DASH)/.test(n)) return 'DR';
    if (/^ATK_CTA_4/.test(n)) return 'DRv';
    if (/^ATK_CTA/.test(n)) return 'DI';
    const pretty = n.replace(/^(SPA_|ATK_)/, '').replace(/_(Loop|CR|START|END|LAND)(_.*)?$/, '')
      .replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
      .replace(/^(.+) Od$/, 'OD $1').replace(/^(.+) (Full|Half)$/, '$1 ($2 charge)');
    return /^[A-Z][a-z]{0,2}( [A-Z][a-z]{0,2})*$/.test(pretty) && pretty.length <= 5 ? '' : pretty;
  }
  function moveHtml(r, side, actionId, name, facingRight, frame) {
    /*Popout: specials/command throws official localized name, normals/normal throws/system/extension icons only.*/
    const ext = frame != null && extensionHtml(r, side, frame, true); if (ext) return ext;
    const tok = moveToken(r, side, actionId, name, false, frame);
    if (tok && /^((JUMP|j\.)?[1-9]?(LP|MP|HP|LK|MK|HK)|[468]?THROW|DI|DR|CR|DP|JP|PP|DRv|SA[123])$/i.test(tok.trim()))
      return notationHtml(tok, r.players[side].commandType, facingRight);
    let dnId = actionId, dnName = name;
    if ((/SP_Attack/.test(name || '') || name === 'SPA_03') && frame != null) { /*attack/pillar phase inherits cast strength*/
      const segs = mergedActionSegments(r, side), gi = segs.findIndex(g => frame >= g.frame && frame <= g.end), prev = segs[gi - 1];
      if (prev && segs[gi].frame - prev.end <= 3 && (name !== 'SPA_03' || prev.name === name)) { dnId = r.rows[prev.frame][side ? 'p2' : 'p1'].action_id; dnName = prev.name; }
    }
    let dn = officialMoveName(r, side, dnId, dnName || actionName(r.actions, side, dnId)).replace(/\s*[（(](?:projectile|飛び道具)[)）]$/, ''); /*pill short form; detail keeps official*/
    if (/Arjun/i.test(r.players[side].name) && /SP_Attack/.test(name || '')) dn = (/^OD /.test(dn) ? 'OD ' : '') + (replayLang() === 'jp' ? '過剰な正義' : 'Justice Beyond');
    if (isGenericFollowup(dn) && tok) /*follow-up popout: input icons, origin in title*/
      return `<span title="${escapeHtml(withFollowupOrigin(r, side, frame, dn))}">${notationHtml(tok, r.players[side].commandType, facingRight)}</span>`;
    if (dn && !systemTokenForName(dn) && !/^(Throw|Back Throw|投げ|SA[123]|DI|DR|CR|DP|JP|PP|DRv)$/.test(dn.trim())
      && !/^(Standing|Crouching|Jumping|Close|Far)\b.*\b(Punch|Kick)$/i.test(dn.trim()) && !/^(立ち|しゃがみ|ジャンプ|近|遠)/.test(dn.trim())
      && !/^([0-9[\]j.]+[A-Z+]*|(SPA|ATK|BAS|DMG|GRD|DEM|NG[A-Z])_.*)$/i.test(dn.trim()))
      return escapeHtml(withFollowupOrigin(r, side, frame, dn));
    if (tok) return notationHtml(tok, r.players[side].commandType, facingRight);
    return /^([468]?THROW|DI|DR|CR|DP|JP|PP|DRv|SA[123])$/.test(dn) ? notationHtml(dn, r.players[side].commandType, facingRight) : escapeHtml(dn);
  }
  /*Readout: named move first, else Hit hidden / Guard / jump dir / input chips. Raw state codes fall through to inputs.*/
  function readoutHtmlBoard(r, side, frame) {
    const k = side ? 'p2' : 'p1', p = r.rows[frame][k], name = actionName(r.actions, side, p.action_id);
    const segs = mergedActionSegments(r, side);
    const gi = segs.findIndex(g => frame >= g.frame && frame <= g.end);
    const seg = gi >= 0 ? segs[gi] : null;
    if (seg && /^(NGA|NGF)/.test(name) && !(segs[gi - 1] && segs[gi - 1].name === 'NGS')) {
      if ((p.hitstun || 0) > 0) return '';
    } else if (seg && isJustParrySeg(segs, gi, r, side)) return notationHtml('JP', 1);
    else if (/^(SAA|CAA)/.test(name)) {
      const lv = saLevelAt(r, side, frame, name);
      if (lv) return 'SA' + lv + (lv === 3 && p.hp <= 0.25 * (p.vital_max || 10000) ? ' (CA)' : '');
    }
    /*Landed throw keeps its Throw readout segment. NGD_* is the victim phase of that landed throw, not a throw escape; escape is victim NGE / attacker NGF.*/
    const throwLanded = seg && /^(NGS|NGA)/.test(name) && r.sequences.some(x => x.side === side && x.isThrow && x.frame >= seg.frame - 2 && x.frame <= seg.end + 2);
    const isMove = /^(ATK_|SPA_|SAA|CAA|DPA)/.test(name) || throwLanded;
    if (isMove) { const h = moveHtml(r, side, p.action_id, name, p.facing_right, frame); if (h) return h; }
    if ((p.hitstun || 0) > 0) return ''; // Hit: pill hidden (board)
    if ((p.blockstun || 0) > 0) return 'Guard';
    const inputs = r.inputs[side] || []; let last = null;
    for (const e of inputs) {
      if (e.frame > frame) break;
      if (r.rows[e.frame].round !== r.rows[frame].round) continue;
      if (e.notation !== 'N') last = e;
    }
    if ((p.y || 0) > 0.15) {
      const d = last && /^[789]/.test(last.notation) ? last.notation[0] : null;
      let jump = d;
      if (!jump) {
        const xo = r.rows[frame][side ? 'p1' : 'p2'].x;
        const dx = p.x - r.rows[Math.max(0, frame - 12)][k].x;
        const toward = (xo - p.x) >= 0 ? dx : -dx;
        jump = toward > 0.25 ? '9' : toward < -0.25 ? '7' : '8';
      }
      const scr = p.facing_right ? jump : { '7': '9', '8': '8', '9': '7' }[jump];
      return `<img src="${ICON}${DIR_ICON[scr]}.png" alt="${jump}">`;
    }
    if (!last) return `<img src="${ICON}key-nutral.png" alt="N">`;
    const sys = railNotation(r, side, r.rows[last.frame], last.hold);
    if (sys) return notationHtml(sys, r.players[side].commandType, p.facing_right);
    return notationIcons(last.notation, side, r.players[side].commandType, p.facing_right);
  }
  /*Projectile popout labels.*/
  function projSpawnMap(r) {
    if (r._projSpawn) return r._projSpawn;
    const map = new Map(), active = new Map(), segs = [0, 1].map(side => mergedActionSegments(r, side));
    r.rows.forEach((row, f) => {
      const seen = new Set();
      /*Existing first: ring->shot before residual inherits.*/
      const prs = [...(row.proj || [])].sort((a, b) => (active.has((b[0] === 1 ? 1 : 0) + '|' + b[6]) ? 1 : 0) - (active.has((a[0] === 1 ? 1 : 0) + '|' + a[6]) ? 1 : 0));
      for (const pr of prs) {
        const owner = pr[0] === 1 ? 1 : 0, key = owner + '|' + pr[6]; seen.add(key);
        let seg = segs[owner].find(g => f >= g.frame && f <= g.end) || [...segs[owner]].reverse().find(g => g.frame <= f && f - g.end <= 180);
        if (seg) for (let i = segs[owner].indexOf(seg); i > 0 && segs[owner][i - 1].name === seg.name && seg.frame - segs[owner][i - 1].end <= 3; i--) seg = segs[owner][i - 1]; /*phase -> cast start (strength)*/
        const sn = seg?.name || '', ring = /^SPA_236K_(LP|MP|HP)$/.test(sn);
        if (active.has(key)) {
          const a = active.get(key);
          /*Ring transforms into extension shot: identity becomes the extension, else shot/ring labels swap.*/
          if (ring && a.lastId !== pr[1] && !a.ext) { a.ext = true; a.shot = f; a.actionId = pr[1]; a.segName = sn; a.segFrame = seg?.frame ?? f; }
          a.lastId = pr[1]; a.x = pr[2]; a.y = pr[3]; a.end = f;
        } else {
          const act = [...active.values()].filter(a => a.owner === owner);
          const ringOrig = ring && act.find(a => a.shot === f);
          /*Residual ring keeps ring identity; sub-entity at a live entity's spot (pillar phases) inherits its identity.*/
          const parent = !ringOrig && act.find(a => Math.abs(a.x - pr[2]) < 0.05 && Math.abs((a.y || 0) - (pr[3] || 0)) < 0.05);
          const src = ringOrig ? [ringOrig.origActionId, ringOrig.origSegName, ringOrig.origSegFrame]
            : parent ? [parent.actionId, parent.segName, parent.segFrame] : null;
          active.set(key, {
            owner, frame: f, end: f, x: pr[2], y: pr[3], actionId: src ? src[0] : pr[1], lastId: pr[1],
            segName: src ? src[1] : sn, segFrame: src ? src[2] : (seg?.frame ?? f),
            origActionId: pr[1], origSegName: sn, origSegFrame: seg?.frame ?? f,
            ext: src ? false : /_(LP|MP|HP|LK|MK|HK|6P|4P|2P|8P|6K|4K|2K|8K)$/.test(sn) || /PsychoShoot/.test(sn)
          });
        }
        map.set(f + '|' + key, active.get(key));
      }
      for (const key of [...active.keys()]) if (!seen.has(key)) active.delete(key);
    });
    r._projSpawn = map; return map;
  }


  /*Doll charged.*/
  function dollChargedSet(r, o) { r._dc ??= new Map(); if (r._dc.has(o)) return r._dc.get(o); const a = actionSegments(r, o).filter(g => /SPA_ROLLING|SPA_THUNDER|^SAA_/.test(g.name)), s = new Set(), m = new Map(); r.rows.forEach((row, f) => { const seen = new Set(); for (const p of row.proj || []) { if ((p[0] ? 1 : 0) !== o) continue; seen.add(p[6]); let t = m.get(p[6]); if (!t) { m.set(p[6], { p, c: 0 }); continue } if (!t.c && !p[4] && !p[5] && !t.p[4] && !t.p[5] && p[1] !== t.p[1] && a.some(g => g.frame <= f && g.end >= f)) t.c = 1; if (t.c) s.add(f + '|' + p[6]); t.p = p } for (const k of [...m.keys()]) if (!seen.has(k)) m.delete(k) }); r._dc.set(o, s); return s }
  function projLabelsBoard(r, row, frame) {
    const jp = replayLang() === 'jp', spawn = projSpawnMap(r);
    const items = (row.proj || []).map(pr => {
      const owner = pr[0] === 1 ? 1 : 0, name = r.players[owner]?.name || '', sp = spawn.get(frame + '|' + owner + '|' + pr[6]);
      let base = '';
      if (/Juri/i.test(name)) base = jp ? '歳破衝' : 'Saihasho';
      else if (/Blanka/i.test(name)) base = dollChargedSet(r, owner).has(frame + '|' + pr[6])
        ? (jp ? 'ブランカちゃん人形 · 帯電' : 'Doll · charged') : (jp ? 'ブランカちゃん人形' : 'Doll');
      else {
        const slug = charSlug(name), mode = r.players[owner].commandType === 1 ? 'modern' : 'classic';
        const rec = frameIndex && (frameIndex.proj.get(`${slug}|${mode}|${sp?.actionId}`) || frameIndex.proj.get(`${slug}|${sp?.actionId}`)
          || frameIndex.proj.get(`${slug}|${mode}|${pr[1]}`) || frameIndex.proj.get(`${slug}|${pr[1]}`));
        const recName = rec && (jp ? (rec.nameJp || rec.nameEn || rec.name) : (rec.nameEn || (!/[぀-ヿ一-鿿]/.test(rec.name || '') ? rec.name : '')));
        base = recName && !systemTokenForName(recName) && !normalTokenForName(recName)
          && !/^([0-9[\]j.]+[A-Z+]*|(SPA|ATK|BAS|DMG|GRD|DEM|NG[A-Z])_.*)$/i.test(String(recName).trim())
          ? locMoveName(String(recName).trim(), r) : '';
        if (sp?.segName) {
          const dn = officialMoveName(r, owner, r.rows[sp.segFrame][owner ? 'p2' : 'p1'].action_id, sp.segName);
          const ok = dn && !systemTokenForName(dn) && !/^([0-9[\]j.]+[A-Z+]*|(SPA|ATK|BAS|DMG|GRD|DEM|NG[A-Z])_.*)$/i.test(dn.trim());
          /*Cast seg carries true strength; same core (ignoring (projectile)/(飛び道具)) -> seg name wins.*/
          const core = x => String(x).replace(/\s*[（(](?:projectile|飛び道具)[)）]$/, '').replace(/^(OD )?(弱|中|強) /, '').replace(/^(OD )?[LMH] /, '');
          if (ok && (!base || core(dn) === core(base))) base = dn;
        }
        base = base.replace(/\s*[（(](?:projectile|飛び道具)[)）]$/, '');
        if (/Arjun/i.test(name) && /神気|Divine Pillar/.test(base)) {
          const s2 = mergedActionSegments(r, owner), g2 = s2.findIndex(g => frame >= g.frame && frame <= g.end);
          if (g2 > 0 && /SP_Attack/.test(s2[g2].name)) base = (/^OD /.test(officialMoveName(r, owner, r.rows[s2[g2 - 1].frame][owner ? 'p2' : 'p1'].action_id, s2[g2 - 1].name)) ? 'OD ' : '') + (jp ? '過剰な正義' : 'Justice Beyond');
        }
        if (!base) base = jp ? '弾' : (name ? name + ' projectile' : 'Projectile');
      }
      /*Moving = displacement (spd stays set after stopping, e.g. DJ).*/
      const bp = (r.rows[Math.max(sp?.frame ?? frame, frame - 4)]?.proj || []).find(q => (q[0] === 1 ? 1 : 0) === owner && q[6] === pr[6]);
      return {
        pr, owner, base, ext: !!sp?.ext, moving: !!bp && Math.abs(pr[2] - bp[2]) + Math.abs((pr[3] || 0) - (bp[3] || 0)) > 0.06,
        spawn: sp?.frame, segFrame: sp?.segFrame, end: sp?.end ?? frame
      };
    });
    /*One cast, several sub-entities: one pill per cast group (longest-lived).*/
    const groups = [];
    for (const x of items) {
      const g = groups.find(g => g.some(y => y.owner === x.owner && y.base === x.base && y.ext === x.ext
        && y.segFrame === x.segFrame && (y.spawn === x.spawn || Math.abs(y.pr[2] - x.pr[2]) < 0.15))); g ? g.push(x) : groups.push([x]);
    }
    for (const g of groups) if (g.length > 1) { const rep = g.reduce((a, b) => b.end > a.end ? b : a); for (const x of g) x.suppress = x !== rep; }
    return items.map(x => {
      if (x.suppress) return '';
      const dup = items.filter(y => y.owner === x.owner && y.base === x.base && !y.suppress);
      if (dup.length < 2) return x.base;
      if (dup.some(y => y.ext !== x.ext)) return x.base + (x.ext ? (jp ? '（派生）' : ' (extension)') : (jp ? '（本体）' : ' (originator)'));
      return x.base;
    });
  }
  /*Event band colors.*/
  function popupColors(label) {
    if (/PUNISH COUNTER/i.test(label)) return ['#ff5a3c', '#141414'];
    if (/COUNTER HIT/i.test(label)) return ['#ffd21f', '#141414'];
    if (/COUNTER/i.test(label)) return ['#ffd21f', '#141414'];
    if (/FIRST ATTACK/i.test(label)) return ['#38b6e8', '#141414'];
    if (/DRIVE REVERSAL/i.test(label)) return ['#35d07f', '#141414'];
    if (/DRIVE IMPACT/i.test(label)) return ['#ff6a3d', '#141414'];
    if (/CANCEL.*RUSH|DRIVE RUSH/i.test(label)) return ['#2fd06b', '#141414'];
    if (/JUST PARRY|PERFECT PARRY|DRIVE PARRY/i.test(label)) return ['#c9a7ff', '#141414'];
    if (/REVERSAL/i.test(label)) return ['#ff5fa2', '#141414'];
    if (/THROW ESCAPE/i.test(label)) return ['#ffffff', '#141414'];
    if (/BURNOUT/i.test(label)) return ['#8a9099', '#141414'];
    if (/WALL SPLAT|DOLL/i.test(label)) return ['#ffd21f', '#141414'];
    if (/SA2|SA3|SUPER ART/i.test(label)) return ['#c9a7ff', '#141414'];
    return ['#ffd21f', '#141414'];
  }
  /*Landed-hit input: latest attacker segment at/before HP-drop frame with token/name.*/
  const FAMILY_NOTATION = [[/ROLLING_8|ROLLING.*VERTICAL/i, '[2]8MK'], [/ROLLING/, '[4]6MP'], [/TENSENRIN/, '623K'], [/FUHA/, '214K'], [/THUNDER/, '22P'], [/SPA_BOMB/, '214P']];
  function jumpDirAt(r, side, f) {
    const inputs = r.inputs[side] || []; let last = null;
    for (const e of inputs) { if (e.frame > f) break; if (/^[789]/.test(e.notation)) last = e; }
    if (last && f - last.frame <= 90) return last.notation[0];
    const k = side ? 'p2' : 'p1', xo = r.rows[f][side ? 'p1' : 'p2'].x;
    const dx = r.rows[f][k].x - r.rows[Math.max(0, f - 12)][k].x;
    const toward = (xo - r.rows[f][k].x) >= 0 ? dx : -dx;
    return toward > 0.25 ? '9' : toward < -0.25 ? '7' : '8';
  }
  function hitMoveHtml(r, side, hitFrame, fallbackName) {
    const segs = actionSegments(r, side).filter(x => x.frame <= hitFrame && x.end >= hitFrame - 240 && x.round === (r.rows[hitFrame].round ?? 0) + 1);
    let textFallback = '';
    for (const x of [...segs].reverse()) {
      // Never stop at neutral/cinematic phases: the landed input is earlier.
      if (/^(BAS_|DEM_|NGD|NGF|DOWN|RISE)/.test(x.name)) continue;
      if (/^(DMG_|GRD_)/.test(x.name)) continue;
      const id = r.rows[x.frame][side ? 'p2' : 'p1'].action_id;
      const tok = moveToken(r, side, id, x.name, false, hitFrame);
      /*Hit popout matches readout: special name, normal/extension icons.*/
      if (extensionInfo(r, side, x.frame)) return extensionHtml(r, side, x.frame, true);
      if (/^(SPA_|THR_)/.test(x.name)) { const h = moveHtml(r, side, id, x.name, undefined, x.frame); if (h && !h.includes('notation-icons')) return h; }
      if (tok) return notationHtml(tok, r.players[side].commandType, undefined, /^JUMP|^j\./i.test(tok) ? jumpDirAt(r, side, hitFrame) : undefined);
      const fam = FAMILY_NOTATION.find(([re]) => re.test(x.name));
      if (fam) return notationHtml(fam[1], r.players[side].commandType);
      if (!textFallback && /^(SAA|CAA)/.test(x.name)) {
        const lv = saLevelAt(r, side, hitFrame, x.name);
        if (lv) textFallback = 'SA' + lv;
      }
      if (!textFallback) {
        const dn = officialMoveName(r, side, id, x.name);
        if (dn) textFallback = /^(THROW|DI|DR|CR|DP|JP|PP|DRv|SA[123])$/.test(dn) ? notationHtml(dn, r.players[side].commandType) : escapeHtml(dn);
      }
    }
    if (textFallback) return textFallback;
    const ftok = fallbackName && moveToken(r, side, -1, fallbackName, false, hitFrame);
    if (ftok) return notationHtml(ftok, r.players[side].commandType);
    const dn = officialMoveName(r, side, -1, fallbackName || '');
    const fam = FAMILY_NOTATION.find(([re]) => re.test(String(fallbackName || '')));
    if (fam) return notationHtml(fam[1], r.players[side].commandType);
    if (dn && /^([1-9](LP|MP|HP|LK|MK|HK)|Throw|Back Throw)$/i.test(dn.trim())) return notationHtml(/^Back/i.test(dn) ? '4THROW' : /Throw/i.test(dn) ? 'THROW' : dn.trim().toUpperCase(), r.players[side].commandType);
    return dn ? escapeHtml(dn) : '';
  }
  /*Board hit label data: cumulative damage/hits up to current frame, notation of the last landed hit, (+last hit) when multi-hit.*/
  function seqHitInfo(r, side, seq, frame) {
    const vic = side ? 'p1' : 'p2', atk = side ? 'p2' : 'p1'; let cum = 0, last = null, landed = 0;
    for (let f = Math.max(1, seq.frame); f <= Math.min(frame, seq.endFrame); f++) {
      const drop = r.rows[f - 1][vic].hp - r.rows[f][vic].hp;
      if (drop > 0) { cum += drop; last = { frame: f, dmg: drop }; landed++; }
    }
    if (!last) return null;
    const cc = r.rows[last.frame][atk].combo_cnt || 0;
    const hits = seq.combo ? Math.max(landed, cc || landed) : landed;
    return { cum, last, hits, html: hitMoveHtml(r, side, last.frame, seq.starter) };
  }
  function winsNeededFor(r) {
    if (!r) return 2; const played = Math.max(...r.players.map(p => (p.round_results || []).length), r.rounds.length);
    const maxScore = Math.max(...r.score, 0);
    if (maxScore >= 3 || played > 3) return 3;
    if (r.complete && played === 1 && maxScore === 1) return 1;
    return 2;
  }

  function rankIcon(player) {
    const lr = player?.league_rank, ml = player?.master_league, mr = player?.master_rating || 0;
    if (lr >= 1 && lr <= 35) return ICON + 'rank_' + ['rookie', 'iron', 'bronze', 'silver', 'gold', 'plat', 'diamond'][Math.floor((lr - 1) / 5)] + '.png';
    if (lr === 36) return ICON + 'rank_' + (ml === 37 ? 'legend' : mr >= 1800 ? 'um' : mr >= 1700 ? 'gm' : mr >= 1600 ? 'hm' : 'master') + '.png'; return '';
  }
  function badgesHtml(player, side) {
    const random = player.isRandom ? `<span class="badge random-badge" title="Random select"><img src="${ICON}random.png" alt="Random" onerror="this.outerHTML='?'"></span>` : '';
    const control = player.commandType === 0 ? `<span class="badge" title="Classic"><img src="${ICON}control_classic.png" alt="C"></span>`
      : player.commandType === 1 ? `<span class="badge" title="Modern"><img src="${ICON}control_modern.png" alt="M"></span>` : '';
    // Board: Character + random + control on both sides; P2 column right-aligned.
    return random + control;
  }
  function playerLink(player) {
    const nick = escapeHtml(player.nick || '');
    return player.short_id
      ? `<a class="buckler-link" href="https://www.streetfighter.com/6/buckler/ja-jp/profile/${player.short_id}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${nick}</a>`
      : nick;
  }
  function winBadgesHtml(r, chronological = true) {
    // Library: chronological R1→R2 per side, two groups (board .winbadges).
    const winsNeeded = winsNeededFor(r);
    return [0, 1].map(side => {
      const codes = (r.players[side].round_results || []).filter(c => c > 0);
      const slots = Array.from({ length: winsNeeded }, (_, i) => codes[i]);
      return `<span class="winbadges">${slots.map(c => c
        ? `<span class="win-badge wb-${WIN_BADGES[c]}" title="${replayLang() === 'jp' ? 'ラウンド勝利: ' + (WIN_BADGES[c] || '') : 'Round won by ' + (WINCOND_NAME[WIN_BADGES[c]] || WIN_BADGES[c])}" aria-label="${replayLang() === 'jp' ? 'ラウンド勝利: ' + (WIN_BADGES[c] || '') : 'Round won by ' + (WINCOND_NAME[WIN_BADGES[c]] || WIN_BADGES[c])}">${WIN_BADGES[c]}</span>`
        : `<span class="win-badge empty" aria-hidden="true"></span>`).join('')}</span>`;
    }).join('');
  }

  function renderLibrary() {
    const prevScroll = $('lib-list').scrollTop;
    ensureLibFilterOptions();
    const list = sortedLibrary();
    $('lib-count').textContent = replayLang() === 'jp'
      ? (list.length === state.library.size ? `${state.library.size} 件` : `${list.length} / ${state.library.size} 件`)
      : list.length === state.library.size
        ? `${state.library.size} replay${state.library.size === 1 ? '' : 's'}`
        : `${list.length} / ${state.library.size} replays`;
    updateLibFilterUi(list.length);
    const el = $('lib-list');
    if (!list.length) {
      el.innerHTML = `<div class="lib-empty">No replays match.</div>`;
      return;
    }
    el.innerHTML = list.map(r => {
      const sel = r.id === state.selectedId;
      const [a, b] = r.players;
      const date = r.uploadedAt ? r.uploadedAt.toISOString().slice(0, 10) : '';
      const fav = state.favorites.has(r.id);
      const col = (p, side) => { const parts = (p.rank || '').split(' · '); return `<div class="libcol${side ? ' r' : ''}"><div class="libchar ${sel ? (side ? 'o' : 'b') : ''}">${escapeHtml(locChar(p.name))}${badgesHtml(p, 0)}</div><div class="libplayer">${escapeHtml(p.nick || '')}</div>${sel ? `<div class="librank">${rankIcon(p) ? `<img src="${rankIcon(p)}" alt="">` : ''}<span class="rk">${escapeHtml(parts[0] || '')}</span></div><div class="libmr">${parts.slice(1).map(escapeHtml).join('<br>')}</div>` : `<div class="libranktxt">${escapeHtml(parts[0] || '')}</div>`}</div>`; };
      const head = `<div class="libcols">${col(a, 0)}${col(b, 1)}</div>`;
      const wl = s => r.score[0] === r.score[1] ? 'DRAW' : (s ? r.score[1] > r.score[0] : r.score[0] > r.score[1]) ? 'WIN' : 'LOSE';
      const body = sel ? `<div class="libwl"><div class="libwlrow"><span class="${wl(0).toLowerCase()}">${wl(0)}</span><span class="score">${r.score[0]}–${r.score[1]}</span><span class="${wl(1).toLowerCase()}">${wl(1)}</span></div><div class="libwincond${winsNeededFor(r) >= 4 ? ' many' : ''}" data-slots="${winsNeededFor(r)}">${winBadgesHtml(r)}</div></div><div class="meta"><div>${r.id} · ${date}</div><div>${r.battleType === 1 ? 'Ranked Match' : 'Online Match'}</div></div>`
        : `<div class="libcompactmeta"><div class="libscore"><span class="${wl(0).toLowerCase()}">${wl(0)}</span><span class="score">${r.score[0]}–${r.score[1]}</span><span class="${wl(1).toLowerCase()}">${wl(1)}</span></div><div class="libiddate">${[r.id, date].filter(Boolean).join(' · ')}</div></div>`;
      return `<div class="card${sel ? ' sel' : ''}${isObsolete(r) ? ' has-obs' : ''}${r.annotations.filter(x => !x.deleted && !x.provisional && isCommentAnnotation(x)).length ? ' has-cmt' : ''}" data-id="${r.id}" tabindex="0" role="button" aria-expanded="${sel}" title="${escapeHtml(locChar(a.name))} vs ${escapeHtml(locChar(b.name))} — ${r.id}">${r.isSample ? '<div class="sample-label">SAMPLE</div>' : ''}${isObsolete(r) ? '<div class="obsolete-label" title="Replay predates current frame data; captured values exact, derived labels may mismatch">OBSOLETE</div>' : ''}${head}${body}
      <div class="foot"><button class="star${fav ? ' on' : ''}" data-fav="${r.id}" title="${fav ? 'Remove favorite' : 'Add favorite'}" aria-label="${fav ? 'Remove favorite' : 'Add favorite'}" aria-pressed="${fav}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z"/></svg></button>
      ${r.annotations.filter(x => !x.deleted && !x.provisional && isCommentAnnotation(x)).length ? `<span class="comment-bubble" title="Comments" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg></span>` : ''}
      ${sel || r.isSample ? `<button class="trash" data-del="${r.id}" title="${r.isSample ? 'Remove sample replay' : 'Remove from library'}" aria-label="Remove from library"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/><path d="M10 11v6M14 11v6"/></svg></button>` : ''}</div></div>`;
    }).join('');
    el.scrollTop = prevScroll;
    applyI18n();
    el.querySelectorAll('.card').forEach(card => {
      card.onclick = () => selectReplay(card.dataset.id);
      card.oncontextmenu = e => {
        e.preventDefault(); const id = card.dataset.id, menu = $('lib-menu'); menu.hidden = false;
        const fav = state.favorites.has(id);
        menu.innerHTML = `<button data-m="load"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>Load</button><button data-m="fav"><svg class="ctxstar${fav ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z"/></svg>${fav ? 'Unfavorite' : 'Favorite'}</button><div class="ctx-sep"></div><button data-m="del" class="danger"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/><path d="M10 11v6M14 11v6"/></svg>Delete</button>`;
        if (typeof applyI18n === 'function') applyI18n();
        menu.style.left = Math.max(4, Math.min(innerWidth - menu.offsetWidth - 4, e.clientX)) + 'px';
        menu.style.top = Math.max(4, Math.min(innerHeight - menu.offsetHeight - 4, e.clientY)) + 'px';
        menu.querySelectorAll('button').forEach(b => b.onclick = () => {
          menu.hidden = true;
          if (b.dataset.m === 'load') selectReplay(id);
          if (b.dataset.m === 'fav') { state.favorites.has(id) ? state.favorites.delete(id) : state.favorites.add(id); saveFavorites(); persistReplay(state.library.get(id)); renderLibrary(); }
          if (b.dataset.m === 'del') deleteReplay(id);
        });
      };
    });
    el.querySelectorAll('[data-fav]').forEach(btn => btn.onclick = e => {
      e.stopPropagation();
      const id = btn.dataset.fav;
      state.favorites.has(id) ? state.favorites.delete(id) : state.favorites.add(id);
      saveFavorites(); persistReplay(state.library.get(id)); renderLibrary();
    });
    el.querySelectorAll('[data-del]').forEach(btn => btn.onclick = e => {
      e.stopPropagation(); deleteReplay(btn.dataset.del);
    });
    el.querySelectorAll('.card').forEach(card => card.onkeydown = e => {
      if (e.target !== card) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectReplay(card.dataset.id); }
    });
  }

  function deleteReplay(id) {
    const wasSelected = state.selectedId === id;
    const order = [...state.library.keys()];
    const at = order.indexOf(id);
    const entry = state.library.get(id);
    if (entry && entry.isSample) {
      state.sampleTrashed = true;
      try {
        localStorage.removeItem('lm-replay-sample-deleted');
        localStorage.removeItem('lm-replay-sample-comments');
        localStorage.removeItem('lm-replay-sample-review');
        localStorage.removeItem('lm-replay-sample-favorite');
        if (localStorage.getItem('lm-replay-selected') === '__sample__') localStorage.removeItem('lm-replay-selected');
      } catch { }
      if (state.restoreSelectedId === '__sample__') state.restoreSelectedId = null;
    }
    state.library.delete(id);
    if (state.restoreSelectedId === id) {
      state.restoreSelectedId = null;
      try { if (localStorage.getItem('lm-replay-selected') === id) localStorage.removeItem('lm-replay-selected'); } catch { }
    }
    state.favorites.delete(id); saveFavorites();
    if (!(entry && entry.isSample)) {
      try { localStorage.removeItem('lm-replay-comments-' + id); localStorage.removeItem('lm-replay-review-' + id); } catch { }
    }
    if (!wasSelected) { renderLibrary(); return; }
    state.selectedId = null;
    const rest = [...state.library.keys()];
    const next = rest[Math.min(at, rest.length - 1)];
    renderLibrary();
    if (next) selectReplay(next);
    else { try { localStorage.removeItem('lm-replay-selected'); } catch { } state.restoreSelectedId = null; renderAll(); }
  }
  function selectReplay(id) {
    state.selectedId = id;
    // Remember last selected replay across refresh (SAMPLE clears it,
    // unless a remembered-folder restore is still pending).
    try {
      const sel = state.library.get(id);
      if (sel && !sel.isSample) { localStorage.setItem('lm-replay-selected', id); state.restoreSelectedId = id; }
      else if (sel && sel.isSample && !state.restorePending) { localStorage.setItem('lm-replay-selected', '__sample__'); state.restoreSelectedId = '__sample__'; }
    } catch { }
    state.scope = 1;               // Round 1 default (settled 2026-12-13)
    state.playing = false;
    const r = replay();
    state.frame = r ? r.rounds[0].fightStart : 0;
    if (r && !r.isSample && !r._commentsLoaded) { try { const saved = JSON.parse(localStorage.getItem('lm-replay-comments-' + r.id) || 'null'); if (Array.isArray(saved)) { const byId = new Map(r.annotations.map(a => [a.id, a])); for (const a of saved) { if (!a.id) continue; const old = byId.get(a.id); if (!old || (a.updated_at || '') > (old.updated_at || '')) byId.set(a.id, a); } r.annotations = [...byId.values()]; } } catch { } r._commentsLoaded = true; }
    state.occ = null; state.selMoment = null; state.selComment = null; state.expanded = {}; state.anaOpen = {};
    updateOccChip(); loadFrameIndex(); renderLibrary(); renderAll(); if (typeof renderReview === 'function') renderReview();
    requestAnimationFrame(() => { if (replay() === r) renderFrame(); });
  }

