  /*---------- scope / frame ----------*/
  function scopeRounds(r, scope = state.scope) {
    return scope === 'full' ? r.rounds : r.rounds.filter(rd => rd.n === scope);
  }
  function scopeRange(r) {
    const rds = scopeRounds(r);
    return { start: rds[0].fightStart, end: rds[rds.length - 1].end };
  }
  function setFrame(f, { pause = false } = {}) {
    const r = replay(); if (!r) return;
    const rds = scopeRounds(r);
    let target = Math.round(f);
    const seg = rds.find(rd => target >= rd.fightStart && target <= rd.end)
      || rds.reduce((best, rd) => Math.abs(target - (target < rd.fightStart ? rd.fightStart : rd.end)) <
        Math.abs(target - (target < best.fightStart ? best.fightStart : best.end)) ? rd : best, rds[0]);
    state.frame = Math.max(seg.fightStart, Math.min(seg.end, target));
    if (pause) state.playing = false;
    renderFrame();
  }
  function seekClock(deltaSec) {
    const r = replay(); if (!r) return;
    const rd = scopeRounds(r).find(x => state.frame >= x.fightStart && state.frame <= x.end) || scopeRounds(r)[0];
    const want = clockAt(r, state.frame) + deltaSec;
    let best = rd.fightStart, bd = Infinity;
    for (let f = rd.fightStart; f <= rd.end; f++) {
      const d = Math.abs(clockAt(r, f) - want);
      if (d < bd) { bd = d; best = f; }
    }
    setFrame(best);
  }
  function setScope(scope) {
    const r = replay(); if (!r) return;
    state.scope = scope; state.occ = null; updateOccChip();
    const { start, end } = scopeRange(r);
    if (scope === 'full') { if (state.frame < start || state.frame > end) state.frame = start; }
    else {
      const rd = r.rounds.find(x => x.n === scope);
      if (rd && (state.frame < rd.fightStart || state.frame > rd.end)) state.frame = rd.fightStart;
    }
    renderAll();
  }

  function renderRoundToggle(r) {
    const el = $('round-toggle');
    if (!r) { el.innerHTML = ''; return; }
    const bubble = n => n ? `<span class="comment-bubble" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg></span>` : '';
    const ann = rd => r.annotations.filter(a => !a.deleted && !a.provisional && isCommentAnnotation(a) && (rd === 'full' || (a.round || 1) === rd)).length; const compact = r.rounds.length > 3;
    el.classList.toggle('compact', compact);
    el.innerHTML = r.rounds.map(rd =>
      `<button data-scope="${rd.n}" class="${state.scope === rd.n ? 'active' : ''}${ann(rd.n) ? ' has-cmt' : ''}" ${ann(rd.n) ? 'title="Has comments/suggestions" aria-label="Round ' + rd.n + ', has comments/suggestions"' : ''}>${compact ? 'R' + rd.n : 'Round ' + rd.n}${bubble(ann(rd.n))}</button>`).join('') +
      `<button data-scope="full" class="${state.scope === 'full' ? 'active' : ''}${ann('full') ? ' has-cmt' : ''}" ${ann('full') ? 'title="Has comments/suggestions" aria-label="Full Match, has comments/suggestions"' : ''}>${compact ? 'Full' : 'Full Match'}${bubble(ann('full'))}</button>`;
    el.querySelectorAll('button').forEach(b =>
      b.onclick = () => setScope(b.dataset.scope === 'full' ? 'full' : Number(b.dataset.scope)));
  }

  /*---------- HUD / stage ----------*/
  /*Portrait panels span exactly stage row top -> frame-meter shell bottom, never into the player controls below. Measured, not estimated: the stage height is clamped/splitter-driven, so a % + px guess spills.*/
  function syncPortraitPanels() {
    const stage = $('stage-row'), fm = $('framemeter-shell'), center = $('center'), controls = $('controls');
    if (!stage || !fm) return;
    /*Set now includes detail strip + player controls under the frame meter, so portraits span stage top -> controls bottom.*/
    const top = stage.offsetTop;
    const bottomEl = controls || fm, bottom = bottomEl.offsetTop + bottomEl.offsetHeight;
    /*Outer edges align with the timeline / bottom (combo) sections, which span the full center content width (controls are set-width now); inner edges stop 4px short of the set.*/
    const outerSec = $('timeline-section') || $('bottom-panels');
    const outerL = outerSec ? outerSec.offsetLeft : 2;
    const outerR = outerSec ? outerSec.offsetLeft + outerSec.offsetWidth
      : (center ? center.clientWidth - 2 : stage.offsetLeft + stage.offsetWidth);
    const gap = 4;
    /*The set = P1 rail + player block + P2 rail, adjacent and centered. Frame meter takes the set width so its edges align with the rails; portraits fill from the outer sections to 4px short of the set.*/
    const rails = stage.querySelectorAll('.rail');
    let setL = stage.offsetLeft, setR = stage.offsetLeft + stage.offsetWidth;
    if (center && rails.length >= 2) {
      const cr = center.getBoundingClientRect();
      setL = rails[0].getBoundingClientRect().left - cr.left;
      setR = rails[rails.length - 1].getBoundingClientRect().right - cr.left;
      const setW = Math.max(0, setR - setL) + 'px';
      fm.style.width = setW;
      const detail = $('detail-strip'); if (detail) detail.style.width = setW;
      if (controls) controls.style.width = setW;
    }
    /*Video view spans the whole set: input rails + player block width, stage top -> detail-strip bottom (frame meter + detail space).*/
    const vm = $('video-mock'), col = $('stage-col'), detailEl = $('detail-strip');
    if (vm && col && center && center.classList.contains('video-on')) {
      const cr2 = center.getBoundingClientRect(), colR = col.getBoundingClientRect();
      const stageR = stage.getBoundingClientRect();
      const botR = controls ? controls.getBoundingClientRect() : (detailEl || fm).getBoundingClientRect();
      const portraitShown = [...document.querySelectorAll('.portrait-panel')].some(el => getComputedStyle(el).display !== 'none');
      const vL = portraitShown ? setL : outerL, vR = portraitShown ? setR : outerR;
      if (vm.parentElement !== center) center.appendChild(vm);
      vm.style.left = vL + 'px';
      vm.style.top = (stageR.top - cr2.top) + 'px';
      vm.style.width = Math.max(0, vR - vL) + 'px';
      vm.style.height = Math.max(0, (controls ? botR.top - 3 : botR.bottom) - stageR.top) + 'px';
      vm.style.right = 'auto'; vm.style.bottom = 'auto';
    }
    document.querySelectorAll('.portrait-panel').forEach(el => {
      el.style.top = top + 'px';
      el.style.height = Math.max(0, bottom - top) + 'px';
      if (el.classList.contains('p2')) {
        el.style.left = 'auto';
        el.style.right = Math.max(0, (center ? center.clientWidth : outerR) - outerR) + 'px';
        el.style.width = Math.max(0, outerR - setR - gap) + 'px';
      } else {
        el.style.right = 'auto';
        el.style.left = outerL + 'px';
        el.style.width = Math.max(0, setL - outerL - gap) + 'px';
      }
      el.style.maxWidth = el.style.width;
    });
  }
  if (window.ResizeObserver) {
    const portraitRO = new ResizeObserver(syncPortraitPanels);
    for (const id of ['center', 'stage-row', 'framemeter-shell', 'detail-strip', 'controls']) { const el = $(id); if (el) portraitRO.observe(el); }
  }
  addEventListener('resize', syncPortraitPanels);
  requestAnimationFrame(syncPortraitPanels);
  /*Portrait tune per char/side [scale,x%,y%,flip?]; flip 1=mirrored,0=not, default P1 no/P2 yes. Larger x=character left, larger y=up, both sides.*/
  const PORTRAIT_TUNE = {
    aki: { p1: [1.5, 65, 71], p2: [1.5, 35, 71] },
    alex: { p1: [1.5, 48, 51], p2: [1.5, 52, 51] },
    arjun: { p1: [1.5, 57, 19, 1], p2: [1.5, 43, 19, 0] },
    blanka: { p1: [1.5, 55, 50], p2: [1.5, 45, 50] },
    cammy: { p1: [1.5, 49, 2, 1], p2: [1.5, 51, 2, 0] },
    chunli: { p1: [1.5, 43, 45], p2: [1.5, 57, 45] },
    cviper: { p1: [1.5, 55, 1, 1], p2: [1.5, 45, 1, 0] },
    deejay: { p1: [1.5, 75, 25], p2: [1.5, 25, 25] },
    dhalsim: { p1: [1.5, 50, 20], p2: [1.5, 50, 20] },
    ed: { p1: [1.5, 56, 25], p2: [1.5, 44, 25] },
    ehonda: { p1: [1.5, 49, 73], p2: [1.5, 51, 73] },
    elena: { p1: [1.5, 81, 63], p2: [1.5, 19, 63] },
    gouki_akuma: { p1: [1.5, 47, 38], p2: [1.5, 53, 38] },
    guile: { p1: [1.5, 50, -5, 1], p2: [1.5, 50, -5, 0] },
    ingrid: { p1: [1.5, 65, 50], p2: [1.5, 35, 50] },
    jamie: { p1: [1.5, 35, 20], p2: [1.5, 65, 20] },
    jp: { p1: [1.5, 48, 3], p2: [1.5, 52, 3] },
    juri: { p1: [1.5, 27, 60], p2: [1.5, 63, 60] },
    ken: { p1: [1.5, 52, 33], p2: [1.5, 48, 33] },
    kimberly: { p1: [1.5, 20, 43], p2: [1.5, 80, 43] },
    lily: { p1: [1.5, 55, 77], p2: [1.5, 45, 77] },
    luke: { p1: [1.5, 24, 25], p2: [1.5, 76, 49] },
    mai: { p1: [1.5, 40, 50, 1], p2: [1.5, 60, 50, 0] },
    manon: { p1: [1.5, 50, 24, 1], p2: [1.5, 50, 76, 1] },
    marisa: { p1: [1.5, 78, 45, 1], p2: [1.5, 22, 45, 0] },
    rashid: { p1: [1.5, 66, 53, 1], p2: [1.5, 34, 53, 0] },
    ryu: { p1: [1.5, 50, 23], p2: [1.5, 50, 23] },
    sagat: { p1: [1.5, 45, 15, 1], p2: [1.5, 55, 15, 0] },
    terry: { p1: [1.5, 67, 38], p2: [1.5, 33, 38] },
    vega_mbison: { p1: [1.5, 56, 20, 1], p2: [1.5, 44, 20, 0] },
    yasmine: { p1: [1.5, 48, 27], p2: [1.5, 52, 27] },
    zangief: { p1: [1.5, 62, 23], p2: [1.5, 48, 23] }
  };
  function renderStatic(r) {
    $('hud-replay-id').textContent = r ? r.id : '';
    $('stage-empty').style.display = r ? 'none' : 'flex';
    for (const side of [0, 1]) {
      const p = r?.players[side], s = side === 0 ? 'p1' : 'p2';
      $(`hud-char-${s}`).textContent = p ? locCharU(p.name) : '—'; $(`hud-badges-${s}`).innerHTML = p ? badgesHtml(p, side) : '';
      $(`hud-player-${s}`).innerHTML = p
        ? playerLink(p) + (p.clan ? `<span class="hud-clan"> · ${escapeHtml(p.clan)}</span>` : '') : '';
      $(`hud-rank-${s}`).innerHTML = p && p.rank ? (rankIcon(p) ? `<img src="${rankIcon(p)}" alt="">` : '') + (() => { const parts = String(p.rank).split(' · '); return `<span><b>${escapeHtml(parts[0] || '')}</b>${parts.length > 1 ? ' ' + escapeHtml(parts.slice(1).join(' · ')) : ''}</span>`; })() : '';
      $(`fm-label-${s}`).textContent = p ? locCharU(p.name) : s.toUpperCase();
      const portrait = $(`portrait-${s}`);
      if (portrait) {
        const slug = charSlug(p?.name) === 'yasmin' ? 'yasmine' : charSlug(p?.name);
        const tune = PORTRAIT_TUNE[slug]?.[s] || [1, 50, 50];
        const flip = tune[3] != null ? !!tune[3] : side === 1;
        portrait.style.setProperty('--portrait-scale', tune[0]);
        portrait.style.setProperty('--portrait-flip', flip ? -1 : 1);
        portrait.closest('.portrait-panel')?.style.setProperty('--portrait-flip', flip ? -1 : 1);
        portrait.style.objectPosition = `${flip ? 100 - tune[1] : tune[1]}% ${tune[2]}%`;
        /*Y via element shift (object-position Y has no overflow to move in tall panels): y=0 top, y=100 bottom.*/
        portrait.style.setProperty('--portrait-y-off', `${(50 - tune[2]) * Math.max(tune[0] - 1, 0.5) / tune[0]}%`);
        portrait.onerror = () => { portrait.style.visibility = 'hidden'; };
        portrait.onload = () => { portrait.style.visibility = ''; };
        if (p && slug) {
          portrait.src = `assets/images/characters/${slug}.png`;
          /*Absolute URL: relative url() in a CSS variable resolves against replay.css (assets/css/), not the page, so bg 404'd.*/
          portrait.closest('.portrait-panel')?.style.setProperty('--portrait-bg', `url("${new URL(`assets/images/backgrounds/bg_${slug}.jpg`, document.baseURI).href}")`);
        }
        else {
          portrait.removeAttribute('src');
          portrait.closest('.portrait-panel')?.style.removeProperty('--portrait-bg');
        }
      }
      $(`legend-${s}`).textContent = p ? locChar(p.name) : s.toUpperCase();
      $(`rail-${s}`).querySelector('.rail-head').textContent =
        p ? `${s.toUpperCase()} · ${locCharU(p.name)}` : s.toUpperCase();
      renderWinSlots(r, side);
      $(`drive-${s}`).innerHTML = Array.from({ length: 6 }, () => '<div class="seg"><i></i></div>').join('');
    }
  }

  /*Max style_timer of the install activation containing frame (drain scale).*/
  function installMax(r, side, frame) {
    const k = side ? 'p2' : 'p1', round = r.rows[frame].round;
    if (!r._installMax) r._installMax = {};
    let a = frame; while (a > 0 && r.rows[a - 1].round === round && (r.rows[a - 1][k].style_timer || 0) > 0) a--;
    const key = side + ':' + a;
    if (r._installMax[key]) return r._installMax[key];
    let m = 1; for (let f = a; f < r.rows.length && r.rows[f].round === round && (r.rows[f][k].style_timer || 0) > 0; f++)
      m = Math.max(m, r.rows[f][k].style_timer || 0);
    return r._installMax[key] = m;
  }
  function renderWinSlots(r, side) {
    const s = side === 0 ? 'p1' : 'p2', p = r?.players[side];
    const winsNeeded = Math.min(5, Math.max(2, winsNeededFor(r)));
    let codes = p ? (p.round_results || []).filter(c => c > 0) : [];
    if (r && state.scope !== 'full') {
      const rd = r.rounds.find(x => x.n === state.scope);
      const shown = rd && state.frame >= rd.trigger ? state.scope : state.scope - 1;
      codes = r.rounds.filter(x => x.n <= shown && x.winner === side).map(x => x.codes[side]);
    }
    const slots = Array.from({ length: winsNeeded }, (_, i) => codes[i]);
    if (side === 0) slots.reverse();
    const el = $(`win-slots-${s}`); el.dataset.slots = winsNeeded;
    el.setAttribute('aria-label', r ? (replayLang() === 'jp' ? `${locChar(r.players[side].name)} 勝利ラウンド` : `${r.players[side].name} rounds won`) : 'rounds won');
    el.innerHTML = slots.map(c => c
      ? `<span class="win-badge wb-${WIN_BADGES[c]}" title="${replayLang() === 'jp' ? 'ラウンド勝利: ' + (WIN_BADGES[c] || '') : 'Round won by ' + (WINCOND_NAME[WIN_BADGES[c]] || WIN_BADGES[c])}" aria-label="${replayLang() === 'jp' ? 'ラウンド勝利: ' + (WIN_BADGES[c] || '') : 'Round won by ' + (WINCOND_NAME[WIN_BADGES[c]] || WIN_BADGES[c])}">${WIN_BADGES[c]}</span>`
      : `<span class="win-badge empty" aria-hidden="true"></span>`).join('');
  }
  const INSTALL_STYLE = { Juri: 1, Blanka: 1, Jamie: 5, Yasmin: 1, Yasmine: 1, Guile: 1, 'C.Viper': 1, 'C. Viper': 1 };
  function isInstalling(r, side, p) {
    return (p.style_timer || 0) > 0 && INSTALL_STYLE[r.players[side].name] === (p.style_no || 0);
  }
  function burnoutActive(r, side, frame) {
    const k = side ? 'p2' : 'p1', rd = r.rounds.find(x => frame >= x.start && frame <= x.end);
    if (!rd) return false;
    let on = false;
    for (let f = rd.fightStart; f <= Math.min(frame, rd.trigger); f++) {
      if (r.rows[f][k].drive <= 0) on = true;
      else if (on && r.rows[f][k].drive >= 60000) on = false;
    }
    return on;
  }
  function renderFrame() {
    const r = replay(); if (!r) return;
    const row = r.rows[state.frame];
    $('timer').textContent = Math.ceil(clockAt(r, state.frame));
    for (const side of [0, 1]) {
      const s = side === 0 ? 'p1' : 'p2', p = row[s];
      const hpPct = Math.max(0, p.hp) / (p.vital_max || 10000) * 100;
      $(`hp-${s}`).style.width = hpPct + '%';
      const whitePct = Math.max(0, Math.min(100 - hpPct, ((p.heal_new ?? p.hp) - p.hp) / (p.vital_max || 10000) * 100));
      const whiteEl = $(`hp-white-${s}`);
      whiteEl.style.width = whitePct + '%';
      // White segment sits outward of the remaining-HP edge (HP anchors center).
      if (side === 0) { whiteEl.style.right = hpPct + '%'; whiteEl.style.left = 'auto'; }
      else { whiteEl.style.left = hpPct + '%'; whiteEl.style.right = 'auto'; }
      $(`hp-num-${s}`).textContent = Math.max(0, p.hp).toLocaleString(); $(`hp-num-${s}`).classList.toggle('low', hpPct < 26);
      const driveEl = $(`drive-${s}`); driveEl.classList.toggle('burnout', burnoutActive(r, side, state.frame));
      [...driveEl.children].forEach((seg, i) => {
        const segIdx = side === 0 ? 5 - i : i; const fill = Math.max(0, Math.min(1, (p.drive - segIdx * 10000) / 10000));
        seg.firstChild.style.transform = `scaleX(${fill})`;
      });
      const installing = isInstalling(r, side, p);
      $(`sa-${s}`).classList.toggle('install', installing);
      $(`sa-${s}`).style.width = installing ? Math.ceil(Math.max(0, Math.min(1, (p.style_timer || 0) / installMax(r, side, state.frame))) * 8) / 8 * 100 + '%'
        : (p.super >= 30000 ? 100 : (p.super % 10000) / 100) + '%';
      const prog = p.super >= 30000 ? 1 : (p.super % 10000) / 10000; $(`sa-num-${s}`).textContent = installing ? '' : Math.round(prog * 100) + '%'; $(`sa-num-${s}`).classList.toggle('low', prog < 0.42);
      $(`sa-stock-${s}`).textContent = Math.min(3, Math.floor(p.super / 10000));
      // Fighter rectangle at captured x/y (stage −7.65…+7.65, corner to corner).
      const fig = $(`fighter-${s}`), stageEl = $('stage'), W = stageEl.clientWidth || 800, H = stageEl.clientHeight || 260;
      const figH = Math.max(67, Math.min(134, H * 0.44)), figW = figH * 0.54, asc = Math.max(0.72, Math.min(1.15, H / 260)), edge = figW / 2 + 4;
      fig.style.height = figH + 'px'; fig.style.width = figW + 'px';
      const px = Math.max(edge, Math.min(W - edge, (p.x + 7.65) / 15.3 * W)), lift = (Math.max(0, p.y) / 4.06) * H * 0.36, floorB = H * 0.12;
      fig.style.left = px + 'px'; fig.style.bottom = (floorB + lift) + 'px';
      const sh = $(`shadow-${s}`); if (sh) { sh.style.left = px + 'px'; sh.style.bottom = (floorB - 6 * asc) + 'px'; sh.style.width = (figW * 1.28 - Math.min(4, Math.max(0, p.y)) * 9 * asc) + 'px'; sh.style.opacity = 1 - Math.min(4, Math.max(0, p.y)) * 0.16; }
      const ro = $(`readout-${s}`); ro.style.left = Math.max(84 * asc, Math.min(W - 84 * asc, px)) + 'px'; ro.style.bottom = Math.max(6, floorB + lift - 26 * asc) + 'px';
      /*Red highlight for the whole hitstun (combo refreshes it naturally by keeping the victim in hitstun).*/
      const fmSt = fmState(r, side, state.frame);
      fig.classList.toggle('hurt', fmSt === 'hitstun');
      fig.classList.toggle('guard', fmSt === 'blockstun'); /*subtle tint until blockstun ends*/
      // Readout pill is facing-relative (board readoutFor); hit label/bottom stay canonical 1P.
      const roHtml = readoutHtmlBoard(r, side, state.frame);
      $(`readout-${s}`).innerHTML = roHtml;
      $(`readout-${s}`).style.display = roHtml ? 'flex' : 'none';
    }
    { /*Overlap: true positions, ghost behind, pills clear.*/
      const f1 = $('fighter-p1'), f2 = $('fighter-p2'), W = $('stage').clientWidth || 800, H = $('stage').clientHeight || 260;
      const asc = Math.max(0.72, Math.min(1.15, H / 260)), figW = parseFloat(f1.style.width) || 60;
      const px1 = parseFloat(f1.style.left), px2 = parseFloat(f2.style.left);
      const overlap = Math.abs(px1 - px2) < figW, front1 = (row.p1.hitstun || 0) <= (row.p2.hitstun || 0);
      f1.classList.toggle('ghost', overlap && !front1);
      f2.classList.toggle('ghost', overlap && front1);
      const r1 = $('readout-p1'), r2 = $('readout-p2');
      r1.style.left = Math.max(84 * asc, Math.min(W - 84 * asc, px1)) + 'px';
      r2.style.left = Math.max(84 * asc, Math.min(W - 84 * asc, px2)) + 'px';
      if (Math.abs(px1 - px2) < 150 * asc && r1.innerHTML && r2.innerHTML) {
        /*Screen-order slots; separation by actual pill widths.*/
        const mid = (px1 + px2) / 2, [rl, rr] = px1 <= px2 ? [r1, r2] : [r2, r1];
        const sep = Math.min(144 * asc, ((rl.offsetWidth || 90) + (rr.offsetWidth || 90)) / 2 + 8 * asc);
        rl.style.left = Math.max(76 * asc, Math.min(W - 76 * asc, mid - sep / 2)) + 'px';
        rr.style.left = Math.max(76 * asc, Math.min(W - 76 * asc, mid + sep / 2)) + 'px';
        if (sep >= 140 * asc) rr.style.bottom = (parseFloat(rr.style.bottom) + 27 * asc) + 'px';
      }
    }
    // Projectiles: [owner, action_id, x, y, spd_x, spd_y, slot], each with
    // its board readout pill above the marker (Saihasho / Doll · charged /
    // "<character> projectile"), stacked clear of the fighter readouts.
    {
      const H = $('stage').clientHeight || 260, W = $('stage').clientWidth || 800, asc = Math.max(0.72, Math.min(1.15, H / 260));
      const projLabels = projLabelsBoard(r, row, state.frame);
      const placedPills = ['readout-p1', 'readout-p2'].map(id => $(id)).filter(el => el.innerHTML)
        .map(el => ({ x: parseFloat(el.style.left) || 0, b: parseFloat(el.style.bottom) || 0, w: el.offsetWidth || 140 * asc }));
      $('projectiles').innerHTML = (row.proj || []).map((pr, pi) => {
        const px = Math.max(58 * asc, Math.min(W - 58 * asc, (pr[2] + 7.65) / 15.3 * W));
        /*Entity y=origin: use box center; fighter-scale to head, compress above.*/
        const cy = pr.length >= 14 && ((pr[7] || 0) & 1) && [pr[12], pr[13]].every(v => v != null && Math.abs(v) < 10000) ? pr[3] + (pr[12] + pr[13]) / 2000 : pr[3];
        const figH2 = Math.max(67, Math.min(134, H * 0.44)), yy = Math.max(0, cy);
        const py = Math.min(H - 8, H * 0.12 + (yy <= 1.66 ? yy / 1.66 * figH2 : figH2 + (yy - 1.66) / 4.06 * H * 0.36));
        let pb = py + 16 * asc;
        const label = projLabels[pi], pw = label ? label.length * 13 * asc + 28 * asc : 0;
        /*Stack clear of readouts and placed proj pills, width-aware.*/
        if (label) for (let guard = 0; guard < 8; guard++) {
          const hit = placedPills.find(q => Math.abs(q.x - px) < (q.w + pw) / 2 && Math.abs(q.b - pb) < 30 * asc);
          if (!hit) break; pb = hit.b + 30 * asc;
        }
        if (label) placedPills.push({ x: px, b: pb, w: pw });
        const sideCls = pr[0] === 0 ? 'p1' : 'p2';
        return `<div class="${sideCls}" style="left:${(pr[2] + 7.65) / 15.3 * 100}%;bottom:${py}px"></div>` +
          (label ? `<div class="readout projread" style="display:flex;left:${px}px;bottom:${pb}px;border-color:var(--${sideCls})">${escapeHtml(label)}</div>` : '');
      }).join('');
    }
    // Round-end center band: trigger … trigger+120f, persists while paused.
    const rd = r.rounds.find(x => state.frame >= x.trigger && state.frame <= x.end &&
      (state.scope === 'full' || x.n === state.scope));
    const band = $('round-end-band');
    if (rd) {
      band.hidden = false;
      band.textContent = rd.label;
      band.className = rd.label.length > 5 ? 'long ' : '';
      band.classList.add(rd.label.toLowerCase().replace(' ', '-'));
    } else band.hidden = true;


    // Event bands: TEXT ONLY (no icons), board popupColors, 75f or opponent
    // takeover (opponent event/landed hit >10f later cuts the band).
    const seqs = [0, 1].map(side => [...r.sequences].reverse().find(x => x.side === side && state.frame >= x.frame && state.frame <= (x.lastHitFrame ?? x.endFrame) + 20 && inScopeRound(x.round)));
    const latest = Math.max(...seqs.map(x => x ? (x.lastHitFrame ?? x.frame) : -1));
    for (const side of [0, 1]) {
      /*Board popupEnd: instant band 75f, cut earlier only by opponent KEY MOMENT or landed hit (sequence start/any hit) >10f after event; extra bands never cut; install band until install end.*/
      const evEnd = e => {
        if (e.until) return e.until + 1; let cut = e.frame + 75;
        for (const o of r.keyMoments) if (o.side !== side && o.frame > e.frame + 10 && o.frame < cut) cut = o.frame;
        for (const x of r.sequences) {
          if (x.side === side) continue;
          if (x.frame > e.frame + 10 && x.frame < cut) cut = x.frame;
          for (const h of (x.hitFrames || [])) if (h > e.frame + 10 && h < cut) cut = h;
        }
        return cut;
      };
      const cands = r.events.filter(e => e.side === side && state.frame >= e.frame && state.frame < evEnd(e) && inScopeRound(e.round))
        .sort((a, b) => (state.frame - a.frame) - (state.frame - b.frame));
      const ev = cands[0] || null, instEv = cands.find(e => e.until && e !== ev) || null;
      const showBand = (el, e, isInstall) => {
        el.hidden = !e; if (!e) return;
        const label = e.label.toUpperCase();
        el.innerHTML = escapeHtml(replayLang() === 'jp' && typeof I18N_JP !== 'undefined' && I18N_JP[e.label] ? I18N_JP[e.label] : label) + (e.whiff ? `<span class="whifftag">(${replayLang() === 'jp' ? '空振り' : 'Whiff'})</span>` : '');
        el.setAttribute('aria-label', label + (e.whiff ? ' (Whiff)' : ''));
        const [bg, fg] = popupColors(e.label), n = parseInt(bg.slice(1), 16);
        el.style.background = `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},0.82)`;
        el.style.color = fg;
        /*board length shrink: scaled by arena height, install exempt, whiff tag not counted in label length*/
        const asc = Math.max(.72, Math.min(1.15, ($('stage').clientHeight || 260) / 260));
        el.style.fontSize = isInstall ? '' : label.length > 18 ? Math.max(11, 13 * asc) + 'px'
          : label.length > 14 ? Math.max(12.5, 15 * asc) + 'px' : '';
      };
      showBand($(`event-band-p${side + 1}`), ev, false);
      const s = side === 0 ? 'p1' : 'p2';
      /*Board stacking: install band stacks below a newer instant band; alone it takes the main slot. No separate INSTALL timer band.*/
      showBand($(`install-band-p${side + 1}`), instEv, true);
      const seq = seqs[side], show = seq && ((seq.lastHitFrame ?? seq.frame) >= latest - 5);
      const hl = $(`hit-label-p${side + 1}`); hl.hidden = !show;
      if (show) {
        const info = seqHitInfo(r, side, seq, state.frame);
        if (!info) hl.hidden = true;
        else {
          const col = side ? 'var(--p2)' : 'var(--p1)'; hl.style.borderColor = col;
          const parts = [];
          if (info.html) parts.push(`<span class="di">${info.html}</span>`);
          if (info.hits >= 2) parts.push(`<span class="dh" style="color:${col}">${info.hits} ${replayLang() === 'jp' ? 'ヒット' : 'HITS'}</span>`);
          parts.push(`<span class="dd">${info.cum.toLocaleString()}</span>` + (info.hits >= 2 ? `<span class="dm">(+${info.last.dmg.toLocaleString()})</span>` : ''));
          hl.innerHTML = parts.join('<span class="dsep">·</span>'); hl.setAttribute('aria-label', replayLang() === 'jp' ? `${info.hits} ヒット、${info.cum.toLocaleString()} ダメージ` : `${info.hits} hits, ${info.cum.toLocaleString()} damage`);
        }
      }
      const st = stockState(r, side, state.frame), se = $(`stock-p${side + 1}`);
      se.innerHTML = st ? `<img src="${ICON}${st.icon}" alt=""><span class="stock-count${st.count === 0 ? ' zero' : ''}">${st.count}</span>` : ''; se.classList.toggle('dim', !!st && st.count === 0); se.title = st ? `${st.label}: ${st.count}` : '';
    }
    renderWinSlots(r, 0); renderWinSlots(r, 1);
    renderRails(r); renderFrameMeter(r); renderTimeline(r); renderDetail(r); updateBottomCurrent();
    const playBtn = $('ctl-play'), playState = state.playing ? 'pause' : 'play';
    if (playBtn.dataset.state !== playState) {
      playBtn.dataset.state = playState;
      playBtn.innerHTML = state.playing
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
      playBtn.setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
    }
  }


  function stockState(r, side, frame) {
    const name = r.players[side].name, k = side ? 'p2' : 'p1', row = r.rows[frame][k];
    const countPat = (gain, spend, init = 0, cap = 99) => { let c = init; const rd = (r.rows[frame].round ?? 0) + 1; for (const seg of actionSegments(r, side)) { if (seg.frame > frame) break; if (seg.round !== rd) continue; if (gain.test(seg.name)) c = Math.min(cap, c + 1); if (spend.test(seg.name)) c = Math.max(0, c - 1); } return c; };
    if (/Jamie/i.test(name)) return { icon: 'powerup_jamie_drink.png', count: Math.min(4, row.style_no || 0), label: 'Drink level' };
    if (/Juri/i.test(name)) return { icon: 'powerup_juri_fuha.png', count: countPat(/^SPA_FUHA_S$/, /^SPA_FUHAJIN/, 0, 3), label: 'Fuha stock' };
    if (/Blanka/i.test(name)) return { icon: 'powerup_blanka_doll.png', count: countPat(/APPEAL_03/i, /SPA_BOMB/i, 3, 5), label: 'Dolls' };
    if (/Kimberly/i.test(name)) return { icon: 'powerup_kimberly_spray.png', count: countPat(/SprayBomb_R/i, /SprayBomb(?!_R)/i, 1, 2), label: 'Spray cans' };
    if (/Manon/i.test(name)) return { icon: 'powerup_manon_medal.png', count: Math.min(5, countPat(/SPA_Lv\d/i, /$^/, 0, 5)), label: 'Medals' };
    if (/Ryu/i.test(name)) return { icon: 'powerup_ryu_focus.png', count: countPat(/KIAITAME/i, /1052|DENJIN/i, 0, 1), label: 'Focus' };
    if (/Lily/i.test(name)) return { icon: 'powerup_lily_wind.png', count: countPat(/^SPA_CondorWind_(?!START)/i, /^SPA_TomahawkBuster_Wind_START/i, 0, 3), label: 'Wind' };
    if (/Mai/i.test(name)) return { icon: 'powerup_mai_flame.png', count: countPat(/SAA_1|SAA1/i, /FLAME|KACHOUSEN.*POWER/i, 0, 5), label: 'Flame' };
    if (/Ingrid/i.test(name)) return { icon: 'powerup_ingrid_crest.png', count: countPat(/214P|CREST/i, /STOCK/i, 0, 3), label: 'Crests' };
    if (/Honda/i.test(name)) return { icon: 'powerup_honda_kataire.png', count: countPat(/ATK_22[KP]/i, /$^/, 0, 3), label: 'Sumo Spirit' };
    return null;
  }
  function railNotation(r, side, row, hold) {
    const p = row[side ? 'p2' : 'p1'], btn = p.btn_raw || 0, modern = r.players[side].commandType === 1;
    const has = b => !!(btn & b);
    if (modern) { /*Modern DI bit = HP slot (64), DR bit = HK slot (512)*/
      if (has(64)) return 'DI';
      if (has(16) && has(128)) return 'THROW';
      if (has(512)) return 'DR';
    }
    else {
      if (has(64) && has(512)) return 'DI'; if (has(16) && has(128)) return 'THROW';
      if (has(32) && has(256)) return (hold || 0) >= 10 ? 'DP' : 'DR';
    }
    return null;
  }
  function notationIcons(nt, side, commandType, facingRight) {
    const dirMap = facingRight ? // nt facing-relative; mirror by facing, not side
      { '1': 'key-dl', '2': 'key-d', '3': 'key-dr', '4': 'key-l', '5': 'key-nutral', '6': 'key-r', '7': 'key-ul', '8': 'key-u', '9': 'key-ur' }
      : { '1': 'key-dr', '2': 'key-d', '3': 'key-dl', '4': 'key-r', '5': 'key-nutral', '6': 'key-l', '7': 'key-ur', '8': 'key-u', '9': 'key-ul' };
    const btnMap = commandType === 1 ? { L: 'modern_l', M: 'modern_m', H: 'modern_h', SP: 'modern_sp', DI: 'modern_dl', DR: 'modern_dr' }
      : { LP: 'icon_punch_l', MP: 'icon_punch_m', HP: 'icon_punch_h', LK: 'icon_kick_l', MK: 'icon_kick_m', HK: 'icon_kick_h' };
    if (nt === 'N') return `<img src="${ICON}key-nutral.png" alt="N">`;
    let h = ''; const d = nt[0]; if (dirMap[d] && d !== '5') h += `<img src="${ICON}${dirMap[d]}.png" alt="${d}">`; // N only pure neutral
    for (const b of nt.slice(1).split('+').filter(Boolean)) h += btnMap[b] ? `<img src="${ICON}${btnMap[b]}.png" alt="${b}">` : escapeHtml(b);
    return h || escapeHtml(nt);
  }
  function renderRails(r) {
    for (const side of [0, 1]) {
      const rowsEl = $(`rail-p${side + 1}`).querySelector('.rail-rows'); const inputs = r.inputs[side];
      let idx = inputs.length - 1;
      while (idx >= 0 && inputs[idx].frame > state.frame) idx--;
      // Round-scoped: never show the previous round's inputs.
      const curRound = r.rows[state.frame].round, slice = [];
      const maxRows = Math.max(1, Math.floor((rowsEl.clientHeight || 300) / 23));
      for (let i = idx; i >= 0 && slice.length < maxRows; i--) {
        if (r.rows[inputs[i].frame].round !== curRound) break;
        slice.push(inputs[i]);
      }
      rowsEl.innerHTML = slice.map((e, k) => {
        const hold = e.hold;
        const sys = railNotation(r, side, r.rows[e.frame], e.hold);
        // No charge icon in rail; charge arrows only for explicit [4]6/[2]8 notation.
        const dirPrefix = /^[1-9]/.test(e.notation) && e.notation[0] !== '5'
          ? notationIcons(e.notation[0], side, r.players[side].commandType, r.rows[e.frame][side ? 'p2' : 'p1'].facing_right) : '';
        return `<div class="input-row${k === 0 ? ' cur current' : ''}">
         <span class="hold">${Math.min(99, hold)}</span><span>${sys ? dirPrefix + notationHtml(sys, r.players[side].commandType) : notationIcons(e.notation, side, r.players[side].commandType, r.rows[e.frame][side ? 'p2' : 'p1'].facing_right)}</span></div>`;
      }).join('');
    }
  }

  /*---------- frame meter (±60f) ----------*/
  function fmState(r, side, f) {
    const k = side ? 'p2' : 'p1', vic = side ? 'p1' : 'p2';
    const p = r.rows[f][k], name = actionName(r.actions, side, p.action_id);
    if (/^DPA/.test(name)) return 'parry';
    if (/^(NGA|NGF)/.test(name) && (p.hitstun || 0) > 0) return 'hitstun';
    const isThrow = /^(NGS|NGA|THR)/.test(name);
    const isAtk = isThrow || /^(ATK|SPA|SAA|CAA|SA[123]_)/.test(name);
    if (isAtk) {
      /*Connect frame is active by definition (projectile / cinematic / throw-success HP drop, or blockstun start on the victim).*/
      if (f > 0 && r.rows[f].round === r.rows[f - 1].round &&
        (r.rows[f][vic].hp < r.rows[f - 1][vic].hp ||
          ((r.rows[f][vic].blockstun || 0) > 0 && (r.rows[f - 1][vic].blockstun || 0) === 0 &&
            !/^(DRD|GRD|DMG)/.test(actionName(r.actions, 1 - side, r.rows[f][vic].action_id)))))
        return 'active';
      if ((p.hitstop || 0) > 0 && f > 0 && r.rows[f - 1][vic].hp > r.rows[f][vic].hp) return 'active';
      /*No-hitbox committed actions are recovery throughout (board): Drive Rush, SA cinematic/install, landings, teleports/runs.*/
      if (/ATK_CTA_RUSH|ATK_CTA_DASH/.test(name)) return 'recovery';
      if (p.action_id === 1221 && charSlug(r.players[side].name) === 'ken') { /*Jinrai SA3 2f startup; 1222/1223 cinematic blue*/
        let s0 = f; while (s0 && r.rows[s0 - 1][k].action_id === 1221 && r.rows[s0 - 1].round === r.rows[f].round) s0--;
        return r.rows.slice(s0, f).some(x => !x[k].hitstop) ? 'recovery' : 'startup';
      }
      if (/^(SAA|CAA|SA[123]_)/.test(name)) return 'recovery';
      if (/_(LAND|LANDING|END)$/.test(name) && !/^ATK_[1-9]/.test(name)) return 'recovery';
      let start = f; while (start > 0 && r.rows[start - 1][k].action_id === p.action_id && r.rows[start - 1].round === r.rows[f].round) start--;
      let off = 0; for (let i = start; i < f; i++)if (!(r.rows[i][k].hitstop > 0)) off++;
      if (isThrow && /^(NGS|NGA)/.test(name)) return off < 4 ? 'startup' : off < 12 ? 'active' : 'recovery';
      if (/^(SPA_THUNDER_START|SPA_ROLLING_8_M_START|SPA_AERIAL_START|ATK_2MPK_START)$/.test(name)) return 'startup';
      const rec = frameRec(r, side, p.action_id);
      const rec2 = (rec && (rec.startup || rec.hitStart != null)) ? rec : frameRecByName(r, side, name);
      if (rec2 && (rec2.startup || rec2.hitStart != null)) {
        const su = rec2.startup || (rec2.hitStart + 1);
        if (off + 1 < su) return 'startup';
        if (rec2.active) return off + 1 < su + rec2.active ? 'active' : 'recovery';
        /*No active text: active at least through last connect/block inside this segment (retrospective), else a short window.*/
        let end = f; while (end + 1 < r.rows.length && r.rows[end + 1][k].action_id === p.action_id && r.rows[end + 1].round === r.rows[f].round) end++;
        let lastConn = -1, oo = 0;
        for (let i = start; i <= end; i++) {
          if (i > start && (r.rows[i][vic].hp < r.rows[i - 1][vic].hp ||
            ((r.rows[i][vic].blockstun || 0) > 0 && (r.rows[i - 1][vic].blockstun || 0) === 0))) lastConn = oo;
          if (!(r.rows[i][k].hitstop > 0)) oo++;
        }
        const actEnd = Math.max(su + 2, lastConn + 1);
        return off + 1 < actEnd ? 'active' : 'recovery';
      }
      /*Attack with no frame data: infer startup from the earliest connect/block offset of this action in this replay (capture-derived); pre-connect frames are startup.*/
      if (!/^(SAA|CAA|NGA)/.test(name)) {
        if (!r._fmInfer) r._fmInfer = new Map();
        const ik = side + '|' + p.action_id;
        if (!r._fmInfer.has(ik)) {
          let best = null;
          for (const seg of actionSegments(r, side)) {
            if (r.rows[seg.frame][k].action_id !== p.action_id) continue;
            let oo = 0;
            for (let i = seg.frame; i <= seg.end; i++) {
              if (i > seg.frame && (r.rows[i][vic].hp < r.rows[i - 1][vic].hp ||
                ((r.rows[i][vic].blockstun || 0) > 0 && (r.rows[i - 1][vic].blockstun || 0) === 0))) {
                if (best == null || oo < best) best = oo; break;
              }
              if (!(r.rows[i][k].hitstop > 0)) oo++;
            }
          }
          r._fmInfer.set(ik, best);
        }
        const infer = r._fmInfer.get(ik);
        if (infer != null && infer > 0 && infer <= 60) {
          if (off < infer) return 'startup';
          if (off < infer + 4) return 'active';
          return 'recovery';
        }
      }
      return 'recovery';
    }
    if ((p.hp || 0) <= 0 || /^(BAS_DN|BAS_TECH|DOWN|WALL_DOWN|STUN|RISE)/.test(name)) return 'down';
    if ((p.hitstun || 0) > 0 || p.act_st === 32 || /^(DMG|WALL_HIT|WALL_BND|NGD|NGF)/.test(name) || /^\d+_DMG_/.test(name)) return 'hitstun';
    if ((p.blockstun || 0) > 0 || /^(DRD|GRD)/.test(name)) return 'blockstun';
    return 'neutral';
  }
  const FM_COLORS = { startup: '#01b696', active: '#cd2b67', recovery: '#016fb9', hitstun: '#f7e733', blockstun: '#f7e733', parry: '#5a1e6c', neutral: '#8a8f98' }; /*neutral gray identical in light/dark (takebe 2026-12-16); pre-match well below stays theme-specific*/
  function renderFrameMeter(r) {
    for (const side of [0, 1]) {
      const canvas = $(`fm-p${side + 1}`);
      const w = canvas.clientWidth || 600, dpr = Math.min(3, window.devicePixelRatio || 1);
      const ch = canvas.clientHeight || 18;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(ch * dpr);
      }
      const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const fmLight = isLightTheme();
      ctx.fillStyle = fmLight ? '#e3e6ea' : '#0b0f14'; ctx.fillRect(0, 0, w, 18);
      const cell = w / 121, states = [];
      for (let k = -60; k <= 60; k++) {
        const f = state.frame + k, x = (k + 60) * cell;
        /*Board: FM segments exist only fightStart..round end; intro / between-round frames are blank well, not states.*/
        if (f < 0 || f >= r.rows.length || !r.rounds.some(rd => f >= rd.fightStart && f <= rd.end)) { states.push(null); continue; }
        const st = fmState(r, side, f); states.push(st);
        if (st === 'down') {
          const cols = ['#f8fafc', '#cfd4db'];
          for (let y = 0, i = 0; y < 18; y += 2, i++) { ctx.fillStyle = cols[i % 2]; ctx.fillRect(x, y, cell, Math.min(2, 18 - y)); }
        }
        else { ctx.fillStyle = FM_COLORS[st] || '#8a8f98'; ctx.fillRect(x, 0, cell, 18); }
      }
      /*board edges: 1px black cell lines, 2px black segment boundaries; combo-details treatment: 2px top/bottom frame + segment-end frame counts (white bold, black outline) when the run fits.*/
      ctx.fillStyle = '#000';
      for (let i = 1; i <= 120; i++)ctx.fillRect(i * cell, 0, 1, 18);
      for (let i = 1; i < 121; i++)if (states[i] && states[i - 1] && states[i] !== states[i - 1])
        ctx.fillRect(i * cell - 1, 0, 2, 18);
      ctx.fillRect(0, 0, w, 2); ctx.fillRect(0, 16, w, 2);
      if (cell >= 5.5) {
        ctx.font = '800 10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        for (let i = 0; i < 121;) {
          if (!states[i] || states[i] === 'neutral') { i++; continue; }
          let j = i; while (j + 1 < 121 && states[j + 1] === states[i]) j++;
          const len = j - i + 1;
          if (len >= 3 && j < 120) {
            const tx = (j + 0.5) * cell;
            ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText(String(len), tx, 9.5);
            ctx.fillStyle = '#fff'; ctx.fillText(String(len), tx, 9.5);
          }
          i = j + 1;
        }
      }
      ctx.fillStyle = fmLight ? 'rgba(17,17,17,0.28)' : 'rgba(255,255,255,0.35)';
      ctx.fillRect(60 * cell + cell / 2 - 2.5, 0, 5, 18);
      ctx.fillStyle = fmLight ? '#111' : '#fff';
      ctx.fillRect(60 * cell + cell / 2 - 1, 0, 2, 18);
    }
    const lane = $('fm-comment-lane');
    if (lane) {
      const fmComments = $('layer-comments').checked ? r.annotations.filter(a => !a.deleted && !a.provisional && isTimelineAnnotation(a) && Math.abs(a.frame - state.frame) <= 60 && inScopeRound(a.round || 1))
        .map(a => `<button class="comment-marker${state.selComment === a.id ? ' sel' : ''}" style="left:${(a.frame - state.frame + 60.5) / 121 * 100}%;background:${authorColor(a.author)};--cmt:${authorColor(a.author)}" data-comment="${escapeHtml(a.id)}" title="${escapeHtml(authorName(a.author))} · ${clockAt(r, a.frame).toFixed(1)} — ${escapeHtml(a.text || '')}" aria-label="Comment by ${escapeHtml(authorName(a.author))}">${escapeHtml(authorName(a.author)[0].toUpperCase())}</button>`).join('') : '';
      lane.innerHTML = fmComments;
      lane.querySelectorAll('[data-comment]').forEach(el => {
        el.onclick = () => { const a = r.annotations.find(x => String(x.id) === String(el.dataset.comment)); if (a) { state.selComment = a.id; state.selMoment = null; setFrame(a.frame); } };
        el.oncontextmenu = e => { e.preventDefault(); const a = r.annotations.find(x => String(x.id) === String(el.dataset.comment)); if (a) { state.selComment = a.id; setFrame(a.frame, { pause: true }); commentMenu(e, a); } };
      });
    }
  }
  function fmFrameAt(canvas, clientX) {
    const rect = canvas.getBoundingClientRect();
    const innerW = canvas.clientWidth || rect.width, cell = innerW / 121;
    const border = (rect.width - innerW) / 2;
    return state.frame + Math.round((clientX - rect.left - border - innerW / 2) / cell);
  }
  for (const side of [0, 1]) {
    const canvas = $(`fm-p${side + 1}`);
    let dragging = false, dragX = 0, dragFrame = 0;
    let wasPlaying = false;
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0) return; dragging = true; wasPlaying = state.playing; state.playing = false; canvas.setPointerCapture(e.pointerId);
      const rect = canvas.getBoundingClientRect();
      dragX = e.clientX;
      dragFrame = fmFrameAt(canvas, e.clientX);
      setFrame(dragFrame);
    });
    canvas.addEventListener('pointermove', e => {
      if (!dragging) return;
      const rect = canvas.getBoundingClientRect();
      setFrame(dragFrame + Math.round((e.clientX - dragX) / (canvas.clientWidth / 121)));
    });
    const fmUp = () => { if (dragging && wasPlaying) setPlaying(true); dragging = false; };
    canvas.addEventListener('pointerup', fmUp); canvas.addEventListener('pointercancel', fmUp);
  }

  /*---------- timeline ----------*/
  // x mapping: equal segment per round in scope; post-end tail compressed
  // (bend at trigger, tail half its frame-proportional share) like the board.
  function timelineMap(r, width) {
    const rds = scopeRounds(r); const margin = 44, plotW = width - margin - 8;
    const gutter = rds.length > 1 ? plotW * 0.038 : 0;
    const segW = (plotW - gutter * (rds.length - 1)) / rds.length;
    const segX0 = i => margin + i * (segW + gutter);
    const geom = rd => {
      const a = rd.fightStart, ko = rd.trigger, end = Math.max(ko, rd.end);
      const koT = end > a ? (ko - a) / (end - a) : 1, koU = 1 - (1 - koT) * 0.5; return { a, ko, end, koT, koU };
    };
    const segT = (rd, f) => {
      const { a, end, koT, koU } = geom(rd);
      const t = Math.max(0, Math.min(1, (f - a) / Math.max(1, end - a)));
      return t <= koT ? (koT ? t / koT * koU : koU) : koU + (t - koT) / Math.max(1e-9, 1 - koT) * (1 - koU);
    };
    const segF = (rd, u) => {
      const { a, end, koT, koU } = geom(rd);
      const t = u <= koU ? (koU ? u / koU * koT : koT) : koT + (u - koU) / Math.max(1e-9, 1 - koU) * (1 - koT);
      return Math.round(a + Math.max(0, Math.min(1, t)) * (end - a));
    };
    const x = frame => {
      let i = rds.findIndex(rd => frame >= rd.fightStart - 200 && frame <= rd.end + 200);
      if (i < 0) i = frame < rds[0].fightStart ? 0 : rds.length - 1;
      return segX0(i) + segT(rds[i], frame) * segW;
    };
    const frameAt = px => {
      let i = rds.length - 1;
      for (let j = 0; j < rds.length; j++) {
        const boundary = j < rds.length - 1 ? (segX0(j) + segW + segX0(j + 1)) / 2 : Infinity;
        if (px <= boundary) { i = j; break; }
      }
      return segF(rds[i], Math.max(0, Math.min(1, (px - segX0(i)) / segW)));
    };
    return { x, frameAt, rds, margin, segW, gutter };
  }

  const AUTHOR_COLORS = ['#c9a7ff', '#4fd2f2', '#ff8fb3', '#7ee08a', '#ffb020', '#8ab6ff'];
  function authorColor(a) {
    const n = String(a ?? '').trim() || 'You';
    if (n === 'Coach') return '#c9a7ff'; if (n === 'You') return '#4fd2f2';
    let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0; return AUTHOR_COLORS[h % AUTHOR_COLORS.length];
  }
  function authorName(a) { return String(a ?? '').trim() || 'You'; }
  function renderTimeline(r) {
    // Board canvas in real CSS pixels (DPR transform only): the old
    // virtual 1000x150 space was stretched non-uniformly to the actual
    // box, squashing label text vertically at wide/short sizes. Lane
    // geometry scales from the board's 150px design height; fonts and
    // the 44px scale margin stay true CSS px at every size.
    const canvas = $('timeline');
    const cssW = state._exportPng ? 1176 : canvas.clientWidth || 800, cssH = state._exportPng ? 225 : canvas.clientHeight || 144;
    const dpr = state._exportPng ? 1 : Math.min(3, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(cssW * dpr)) canvas.width = Math.round(cssW * dpr);
    if (canvas.height !== Math.round(cssH * dpr)) canvas.height = Math.round(cssH * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { x, rds, margin, segW, gutter } = timelineMap(r, cssW);
    const sy = cssH / 150, plotTop = 4 * sy, plotBottom = 138 * sy, axisY = cssH - 2;
    ctx.clearRect(0, 0, cssW, cssH);
    const line = (x1, y1, x2, y2, col, w, dash) => {
      ctx.strokeStyle = col; ctx.lineWidth = w || 1;
      ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
    };
    const text = (t, tx, ty, col, align, size, weight) => {
      ctx.fillStyle = col; ctx.textAlign = align || 'left';
      ctx.font = `${weight || 400} ${size || 10}px 'Noto Sans JP',sans-serif`; ctx.fillText(t, tx, ty);
    };
    const lanes = [
      { label: 'HP', y: 4, hh: 48, max: 11000, ticks: [0, 5500, 11000], fmt: v => v.toLocaleString(), get: p => p.hp },
      { label: 'DRIVE', y: 58, hh: 40, max: 60000, ticks: [0, 30000, 60000], fmt: v => v / 10000, get: p => p.drive },
      { label: 'SA', y: 104, hh: 34, max: 30000, ticks: [0, 10000, 20000, 30000], fmt: v => v / 10000, get: p => p.super, step: true },
    ];
    for (const lane of lanes) { lane.y *= sy; lane.hh *= sy; }
    for (const rd of rds) {
      const i = rds.indexOf(rd), x0 = margin + i * (segW + gutter), x1 = x0 + segW;
      // Lane backgrounds: darker well per lane; the gaps between
      // lanes and the scale-value margin stay panel gray, and the
      // post-KO tail is the lighter strip (board).
      for (const lane of lanes) {
        ctx.fillStyle = isLightTheme() ? 'rgba(0,0,0,0.045)' : 'rgba(0,0,0,0.55)';
        ctx.fillRect(x(rd.fightStart), lane.y, x(rd.trigger) - x(rd.fightStart), lane.hh);
        ctx.fillStyle = isLightTheme() ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.09)';
        ctx.fillRect(x(rd.trigger), lane.y, x(rd.end) - x(rd.trigger), lane.hh);
      }
      // horizontal gridlines + scale labels (top/bottom only, board)
      for (const lane of lanes) for (const tv of lane.ticks) {
        const y = lane.y + lane.hh - tv / lane.max * lane.hh;
        if (tv !== 0 && tv !== lane.max) line(x0, y, x1, y, isLightTheme() ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.09)', 1, [3, 4]);
        if (tv === lane.max) text(String(lane.fmt(tv)), x0 - 5, lane.y + 9, isLightTheme() ? '#666666' : '#9a9a9a', 'right', 9);
        if (tv === 0) text('0', x0 - 5, lane.y + lane.hh - 2, isLightTheme() ? '#666666' : '#9a9a9a', 'right', 9);
      }
      if (rds.length > 1 && i > 0) line(x0 - 2, plotTop, x0 - 2, plotBottom, isLightTheme() ? '#bbbbbb' : '#383838');
      // vertical gridlines + clock ticks every 5s; hide a tick label
      // that would collide with the end label (e.g. end 60.5 vs tick 60)
      const koLab = `${clockAt(r, rd.trigger).toFixed(1)} ${rd.label}`;
      ctx.font = "400 10px 'Noto Sans JP',sans-serif";
      const koHalf = ctx.measureText(koLab).width / 2;
      const koX = Math.min(x(rd.trigger), cssW - koHalf - 1);
      // tick labels need >=26 CSS px between centers or they smush
      // together (narrow window / Full Match segments): gridlines
      // still draw, only the numbers thin out.
      let lastTickX = -Infinity;
      for (let f = rd.fightStart; f <= rd.trigger; f++) {
        const t = r.rows[f].play_timer;
        if (t % 5 === 0 && t < 99 && t !== rd.endClock && (f === rd.fightStart || r.rows[f - 1].play_timer !== t)) {
          line(x(f), plotTop, x(f), plotBottom, isLightTheme() ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.07)');
          if (Math.abs(x(f) - koX) >= koHalf + 14 && x(f) - lastTickX >= 26) {
            text(String(t), x(f), axisY, isLightTheme() ? '#666666' : '#9a9a9a', 'center'); lastTickX = x(f);
          }
        }
      }
      if (Math.abs(x0 + 8 - koX) >= koHalf + 14)
        text('99', x0 + 2, axisY, isLightTheme() ? '#666666' : '#9a9a9a');
      text(koLab, koX, axisY, isLightTheme() ? '#555555' : '#777', 'center');
      if ($('layer-mesh').checked) {
        // freeze hatch (single diagonal), install cross-hatch, burnout tint
        const hatch = (fx1, fx2, col, cross) => {
          const al = isLightTheme() ? (cross ? ['0.16', '0.55', '0.85'] : ['0.12', '0.40', '0.65']) : (cross ? ['0.07', '0.30', '0.45'] : ['0.05', '0.15', '0.30']); for (const lane of lanes) {
            ctx.save(); ctx.beginPath(); ctx.rect(fx1, lane.y, fx2 - fx1, lane.hh); ctx.clip();
            ctx.fillStyle = col.replace('A', al[0]); ctx.fillRect(fx1, lane.y, fx2 - fx1, lane.hh);
            ctx.strokeStyle = col.replace('A', al[1]); ctx.lineWidth = 1; ctx.beginPath();
            for (let hx = fx1 - lane.hh; hx < fx2 + lane.hh; hx += cross ? 6 : 5) {
              ctx.moveTo(hx, lane.y + lane.hh); ctx.lineTo(hx + lane.hh, lane.y);
              if (cross) { ctx.moveTo(hx, lane.y); ctx.lineTo(hx + lane.hh, lane.y + lane.hh); }
            }
            ctx.stroke(); ctx.restore();
            ctx.strokeStyle = col.replace('A', al[2]); ctx.strokeRect(fx1, lane.y, fx2 - fx1, lane.hh);
          }
        };
        for (const [fa, fb] of (r.freezeSpans?.[rd.n] || []))
          hatch(x(fa), Math.max(x(fa) + 3, x(fb)), isLightTheme() ? 'rgba(71,85,105,A)' : 'rgba(138,143,152,A)', false);
        for (const side of [0, 1]) {
          const rgb = side ? '255,160,40' : '47,185,236', boRgb = side ? '240,125,30' : '56,182,232';
          // install mesh only for SA-linked install spans (moment.until)
          for (const m of r.keyMoments.filter(m => m.side === side && m.until && m.round === rd.n)) {
            let a = m.frame; const kk = side ? 'p2' : 'p1';
            for (let f = Math.max(rd.fightStart, m.frame - 30); f <= m.until; f++)
              if (isInstalling(r, side, r.rows[f][kk])) { a = f; break; }
            hatch(x(a), Math.max(x(a) + 3, x(Math.min(m.until, rd.end))), `rgba(${rgb},A)`, true);
          }
          let bo = null;
          for (let f = rd.fightStart; f <= rd.end; f++) {
            const isBo = burnoutActive(r, side, Math.min(f, rd.trigger)) && f <= rd.end;
            if (isBo && bo === null) bo = f;
            if ((!isBo || f === rd.end) && bo !== null) {
              const bx2 = x(f === rd.end ? rd.end : f);
              ctx.fillStyle = isLightTheme() ? 'rgba(100,116,139,0.30)' : 'rgba(140,145,155,0.20)'; ctx.fillRect(x(bo), lanes[1].y, bx2 - x(bo), lanes[1].hh);
              ctx.fillStyle = `rgba(${boRgb},${isLightTheme() ? '0.20' : '0.10'})`; ctx.fillRect(x(bo), lanes[1].y, bx2 - x(bo), lanes[1].hh);
              ctx.strokeStyle = `rgba(${boRgb},${isLightTheme() ? '0.75' : '0.45'})`; ctx.strokeRect(x(bo), lanes[1].y, bx2 - x(bo), lanes[1].hh); bo = null;
            }
          }
        }
      }
    }
    // Key-moment + comment lines in the chart (capsule lane above has no stems)
    if ($('layer-moments').checked) for (const m of r.keyMoments.filter(m => state.scope === 'full' || m.round === state.scope)) {
      ctx.save(); ctx.globalAlpha = isLightTheme() ? 0.9 : 0.45;
      line(x(m.frame), plotTop, x(m.frame), plotBottom, momentLineColor(m), isLightTheme() ? 1.6 : 1);
      ctx.restore();
    }
    if ($('layer-comments').checked) for (const a of r.annotations.filter(a => !a.deleted && !a.provisional && isTimelineAnnotation(a) && inScopeRound(a.round || 1))) {
      ctx.save(); ctx.globalAlpha = 0.55;
      line(x(a.frame), plotTop, x(a.frame), plotBottom, authorColor(a.author), 1, [4, 4]);
      ctx.restore();
    }
    // data lines: P1 solid #2fb9ec 2px, P2 dashed #f07d1e 1.6px (board)
    for (const lane of lanes) for (const side of [1, 0]) {
      ctx.strokeStyle = side === 0 ? '#2fb9ec' : '#f07d1e'; /*fixed bar colors both themes; only background lightens*/
      ctx.setLineDash(side === 0 ? [] : [6, 4]);
      ctx.lineWidth = side === 0 ? 2 : 1.6;
      for (const rd of rds) {
        ctx.beginPath();
        let started = false, prevY = null;
        for (let f = rd.fightStart; f <= rd.end; f++) {
          const px = x(f);
          const py = lane.y + lane.hh - Math.max(0, Math.min(1, lane.get(r.rows[f][side === 0 ? 'p1' : 'p2']) / lane.max)) * lane.hh;
          if (!started) { ctx.moveTo(px, py); started = true; }
          else if (lane.step) { ctx.lineTo(px, prevY); ctx.lineTo(px, py); }
          else ctx.lineTo(px, py);
          prevY = py;
        }
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    // occurrence lines over data (board: side color, current white halo)
    if (state.occ) state.occ.frames.forEach((o, i) => {
      const ox = x(o.frame), col = o.side === 0 ? '#38b6e8' : '#e08a3c';
      if (i === state.occ.index) { ctx.save(); ctx.globalAlpha = 0.5; line(ox, plotTop, ox, plotBottom, isLightTheme() ? '#f97306' : '#ffffff', 5); ctx.restore(); }
      ctx.save(); ctx.globalAlpha = 0.9; line(ox, plotTop, ox, plotBottom, col, i === state.occ.index ? 2.6 : 2); ctx.restore();
    });
    // solid lane boundaries + HP/Drive/SA labels above lines (board)
    for (const rd of rds) {
      const i = rds.indexOf(rd), x0 = margin + i * (segW + gutter);
      for (const lane of lanes) {
        line(x0, lane.y + 0.5, x0 + segW, lane.y + 0.5, isLightTheme() ? '#bbbbbb' : '#383838', 1);
        line(x0, lane.y + lane.hh - 0.5, x0 + segW, lane.y + lane.hh - 0.5, isLightTheme() ? '#bbbbbb' : '#383838', 1);
        ctx.font = "800 10px 'Noto Sans JP',sans-serif";
        const tw = ctx.measureText(lane.label).width;
        const boxH = Math.min(15, Math.max(11, lane.hh - 4));
        ctx.fillStyle = isLightTheme() ? 'rgba(255,255,255,0.88)' : 'rgba(8,8,8,0.78)';
        if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x0 + 4, lane.y + 3, tw + 10, boxH, 3); ctx.fill(); }
        else ctx.fillRect(x0 + 4, lane.y + 3, tw + 10, boxH);
        text(lane.label, x0 + 9, lane.y + 3 + boxH / 2 + 3.5, isLightTheme() ? '#333333' : '#ffffff', 'left', 10, 800);
      }
    }
    // playhead: halo + bright line + clock head (board); hidden in AI-export PNGs
    if (!state._exportPng) {
      const px = x(state.frame);
      line(px, 2, px, plotBottom + 2, isLightTheme() ? 'rgba(249,115,6,0.28)' : 'rgba(255,255,255,0.35)', 6);
      line(px, 2, px, plotBottom + 2, isLightTheme() ? '#ea580c' : '#ffffff', 2.6);
      ctx.fillStyle = '#f97306';
      if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(px - 24, 0, 48, 17, 4); ctx.fill(); }
      else ctx.fillRect(px - 24, 0, 48, 17);
      text(clockAt(r, state.frame).toFixed(1), px, 12.5, '#fff', 'center', 11, 900);
    }

    // moment capsules / occurrence / comment markers, jointly row-packed
    const lane = $('tl-lane'), laneW = lane.clientWidth || cssW - 52;
    const cxOf = (frame, wpx) => Math.max(wpx / 2, Math.min(Math.max(wpx / 2, laneW - wpx / 2), x(frame) - 44));
    const toCss = (frame, wpx) => cxOf(frame, wpx || 35);
    const packRows = [];
    const packTop = (frame, wpx) => {
      const cpx = cxOf(frame, wpx);
      let row = packRows.findIndex(right => cpx - wpx / 2 >= right + 3);
      if (row < 0) { row = packRows.length; packRows.push(0); }
      packRows[row] = cpx + wpx / 2; return row * 17;
    };
    const items = [];
    if ($('layer-moments').checked) for (const m of r.keyMoments.filter(m => state.scope === 'full' || m.round === state.scope))
      items.push({
        frame: m.frame, w: Math.max(35, m.tag.length * 7.5 + 20),
        html: top => `<button class="moment ${m.end ? 'end' : m.side === 0 ? 'p1' : 'p2'}${state.selMoment === m ? ' sel' : ''}" style="left:${toCss(m.frame, Math.max(35, m.tag.length * 7.5 + 20))}px;top:${top}px;color:${momentColor(m)}" data-frame="${m.frame}" data-moment="${m.frame}|${m.tag}|${m.side}" title="${escapeHtml(m.end ? m.label : locCharU(r.players[m.side]?.name || '') + ' ' + m.label)} · ${clockAt(r, m.frame).toFixed(1)}${m.detail ? ' — ' + escapeHtml(locNote(m.detail, r)) : ''}">${m.tag}</button>`
      });
    if (state.occ) state.occ.frames.forEach((o, i) => items.push({
      frame: o.frame, w: 22,
      html: top => `<button class="occ-marker${i === state.occ.index ? ' cur' : ''}" style="left:${toCss(o.frame, 22)}px;top:${top}px;background:${o.side === 0 ? 'var(--p1)' : 'var(--p2)'}" data-frame="${o.frame}" data-occ-i="${i}" title="${escapeHtml(replayLang() === 'jp' && typeof I18N_JP !== 'undefined' && I18N_JP[state.occ.label] ? I18N_JP[state.occ.label] : state.occ.label)} · P${o.side + 1} · ${i + 1}/${state.occ.frames.length} · ${clockAt(r, o.frame).toFixed(1)}${o.note ? ' — ' + escapeHtml(locNote(o.note, r)) : ''}" aria-label="${replayLang() === 'jp' ? '該当箇所' : 'Occurrence'} ${i + 1} / ${state.occ.frames.length}"><span>${i + 1}</span></button>`
    }));
    if ($('layer-comments').checked) for (const a of r.annotations.filter(a => !a.deleted && !a.provisional && isTimelineAnnotation(a) && inScopeRound(a.round || 1)))
      items.push({
        frame: a.frame, w: 22,
        html: top => `<button class="comment-marker${state.selComment === a.id ? ' sel' : ''}" style="left:${toCss(a.frame, 22)}px;top:${top}px;background:${authorColor(a.author)}" data-comment="${escapeHtml(a.id)}" title="${escapeHtml(authorName(a.author))} · ${clockAt(r, a.frame).toFixed(1)} — ${escapeHtml(a.text || '')}" aria-label="Comment by ${escapeHtml(authorName(a.author))}">${escapeHtml(authorName(a.author)[0].toUpperCase())}</button>`
      });
    items.sort((a, b) => cxOf(a.frame, a.w) - cxOf(b.frame, b.w));
    lane.innerHTML = items.map(it => it.html(packTop(it.frame, it.w))).join('');
    const lanePad = $('layer-comments').checked && r.annotations.some(a => !a.deleted && !a.provisional && isTimelineAnnotation(a) && inScopeRound(a.round || 1)) ? 21 : 19;
    lane.style.height = (packRows.length ? (packRows.length - 1) * 17 + lanePad : 8) + 'px';
    lane.querySelectorAll('[data-frame]').forEach(el => {
      el.onclick = () => {
        if (el.dataset.occI !== undefined && state.occ) { state.occ.index = Number(el.dataset.occI); gotoOccurrence(); return; }
        if (el.dataset.moment) {
          const [mf, tag, ms] = el.dataset.moment.split('|');
          state.selMoment = r.keyMoments.find(m => m.frame === Number(mf) && m.tag === tag && String(m.side) === ms) || null; state.selComment = null;
        }
        setFrame(Number(el.dataset.frame));
      };
      el.oncontextmenu = e => {
        e.preventDefault(); e.stopPropagation();
        setFrame(Number(el.dataset.frame), { pause: true });
        showCtxMenu(e.clientX, e.clientY, [['Add comment', () => openComment(e.clientX, e.clientY, { frame: state.frame, round: r.rows[state.frame].round + 1 })]]);
      };
    });
    lane.querySelectorAll('[data-comment]').forEach(el => {
      el.onclick = () => { const a = r.annotations.find(x => x.id === el.dataset.comment); if (a) { state.selComment = a.id; state.selMoment = null; setFrame(a.frame); } };
      el.oncontextmenu = e => { e.preventDefault(); const a = r.annotations.find(x => x.id === el.dataset.comment); if (a) { state.selComment = a.id; setFrame(a.frame, { pause: true }); commentMenu(e, a); } };
    });
    lane.oncontextmenu = e => {
      if (e.target.closest('[data-comment],[data-frame]')) return; e.preventDefault();
      const rect = lane.getBoundingClientRect();
      const f = Math.round(timelineMap(r, $('timeline').clientWidth || rect.width + 52).frameAt(e.clientX - rect.left + 44));
      setFrame(f, { pause: true });
      showCtxMenu(e.clientX, e.clientY, [['Add comment', () => openComment(e.clientX, e.clientY, { frame: state.frame, round: r.rows[state.frame].round + 1 })]]);
    };
  }
  for (const id of ['layer-moments', 'layer-comments', 'layer-mesh']) $(id).onchange = e => {
    if (id === 'layer-moments' && !e.target.checked) state.selMoment = null;
    if (id === 'layer-comments' && !e.target.checked) state.selComment = null;
    const ml = $('mesh-legend'); if (ml) ml.style.opacity = $('layer-mesh').checked ? '' : '0.35';
    if (replay()) renderAll();
  }; $('occ-chip-x').onclick = e => { e.stopPropagation(); state.occ = null; updateOccChip(); if (replay()) renderAll(); };
  {
    const canvas = $('timeline');
    let dragging = false;
    const seek = e => {
      const r = replay(); if (!r) return;
      const rect = canvas.getBoundingClientRect();
      setFrame(timelineMap(r, rect.width).frameAt(e.clientX - rect.left));
    };
    canvas.addEventListener('pointerdown', e => { if (e.button !== 0) return; dragging = true; canvas.setPointerCapture(e.pointerId); seek(e); });
    canvas.addEventListener('pointermove', e => { if (dragging) seek(e); });
    canvas.addEventListener('pointerup', () => dragging = false);
  }

  /*Display-time localization for occurrence notes / key-moment details. Source strings stay English (AI export uses them). Normal-move and normal-throw notation text is stripped (icons show it in panels).*/
  function locNote(txt, r) {
    let t = String(txt || '');
    t = t.replace(/\b[1-9](LP|MP|HP|LK|MK|HK)\b/g, '').replace(/\b[468]?THROW\b/g, '').replace(/\s{2,}/g, ' ').replace(/\s+([—·:,)])/g, ' $1').trim();
    if (replayLang() !== 'jp') return t;
    const subs = [
      [/punish counter/gi, 'パニッシュカウンター'], [/counter[- ]hit/gi, 'カウンター'], [/counterhit/gi, 'カウンターを受けた'],
      [/misses punish on blocked/gi, 'ガードさせた技への確定反撃ミス'], [/punish too slow\/wrong:/gi, '確定反撃が遅い/技選択ミス:'],
      [/punish attempt counterhit:/gi, '確定反撃の試行にカウンター:'], [/vs blocked/gi, 'vs ガードさせた'], [/on block/gi, 'ガード時'],
      [/frame-trapped in the (\d+)f gap:/gi, '$1fの隙間で暴れ潰し:'], [/too slow in the (\d+)f gap:/gi, '$1fの隙間で遅い:'],
      [/does not take the (\d+)f gap before/gi, '$1fの隙間を使わなかった:'], [/punishes a whiff/gi, '空振りに確定反撃'],
      [/chip damage/gi, '削りダメージ'], [/jump-in/gi, '飛び込み'], [/anti-airs it/gi, '対空した'], [/not anti-aired/gi, '対空できなかった'],
      [/(?:just|perfect) parries the Drive Impact/gi, 'ドライブインパクトをジャストパリィ'], [/parries the Drive Impact/gi, 'ドライブインパクトをパリィ'],
      [/counters the Drive Impact/gi, 'ドライブインパクトにカウンター'], [/blocks the overhead/gi, '中段をガード'],
      [/Drive Reversal connects/gi, 'ドライブリバーサルがヒット'], [/Drive Reversal whiffs/gi, 'ドライブリバーサルが空振り'],
      [/Drive Impact punish counter/gi, 'ドライブインパクトでパニッシュカウンター'], [/Drive Impact is blocked/gi, 'ドライブインパクトをガードされた'],
      [/Drive Impact wall splat/gi, 'ドライブインパクトで壁ドン'], [/Drive Impact combo/gi, 'ドライブインパクトコンボ'],
      [/Drive Impact connects/gi, 'ドライブインパクトがヒット'], [/Drive Impact whiffs/gi, 'ドライブインパクトが空振り'],
      [/throw lands/gi, '投げが決まった'], [/throw whiffs/gi, '投げが空振り'], [/escapes the corner/gi, '画面端から脱出'],
      [/is cornered \(no escape\)/gi, '画面端に追い詰められた（脱出なし）'], [/corner side switch/gi, '画面端で左右入れ替え'],
      [/invincible reversal connects/gi, '無敵技がヒット'], [/invincible reversal is blocked/gi, '無敵技をガードされた'], [/invincible reversal whiffs/gi, '無敵技が空振り'],
      [/is stunned/gi, 'スタンした'], [/stun combo/gi, 'スタンコンボ'], [/cross-up/gi, 'めくり'], [/max combo/gi, '最大コンボ'],
      [/cancel Drive Rush/gi, 'キャンセルドライブラッシュ'], [/Drive Rush/gi, 'ドライブラッシュ'], [/Drive Parry/gi, 'ドライブパリィ'],
      [/(?:Just|Perfect) Parry \(strike\)/gi, 'ジャストパリィ（打撃）'], [/(?:Just|Perfect) Parry \(projectile\)/gi, 'ジャストパリィ（弾）'],
      [/escapes (.+?)'s throw/gi, '$1の投げを抜けた'], [/burnout/gi, 'バーンアウト'], [/install starts/gi, '自己強化開始'],
      [/armors through (\d+) hits?/gi, 'アーマーで$1ヒット耐えた'], [/combos/gi, 'コンボ'], [/combo/gi, 'コンボ'], [/connects/gi, 'ヒット'], [/whiffs/gi, '空振り'], [/lands/gi, 'ヒット'], [/hits/gi, 'ヒット'], [/damage/gi, 'ダメージ'], [/\bdmg\b/gi, 'ダメージ'],
      [/wins the match/gi, 'が試合に勝利'], [/takes Round (\d+)/gi, 'がラウンド$1を取った'], [/first attack of Round (\d+)/gi, 'ラウンド$1のファーストアタック'],
      [/First hit/gi, '最初のヒット'], [/burns out — Drive empty/gi, 'バーンアウト — ドライブが空'], [/stock spent/gi, 'ストック消費'], [/stocks spent/gi, 'ストック消費'],
      [/(?:Just|Perfect)-parry succeeds/gi, 'ジャストパリィ成功'],
      [/crest charges/gi, '紋章チャージ'], [/bayani charges/gi, 'バヤニチャージ'], [/focus charges/gi, '気合溜めチャージ'],
      [/flame charges/gi, '炎チャージ'], [/wind charges/gi, '風チャージ'], [/medals gained/gi, 'メダル獲得'],
      [/spirit charges/gi, '肩屋入りチャージ'], [/can conversion/gi, '缶変換'],
      [/Drive Reversal/gi, 'ドライブリバーサル'], [/Drive Impact/gi, 'ドライブインパクト']
    ];
    for (const [re, jp] of subs) t = t.replace(re, jp);
    if (r) for (const p of r.players || []) { const jn = CHAR_NAME_JP[p.name]; if (jn) { t = t.split(p.name.toUpperCase()).join(jn).split(p.name).join(jn); } }
    const pairs = moveNamePairs(r);
    if (pairs) for (const [en, jp] of [...pairs].sort((a, b) => b[0].length - a[0].length)) {
      if (en.length < 4) continue;
      t = t.split(en).join(jp);
    }
    return t;
  }
  function renderDetail(r) {
    const set = (_clock, head, col, desc, parts) => {
      const h = $('detail-headline');
      if (parts) {
        h.innerHTML = parts.map(p => `<span style="color:${p.col}">${escapeHtml(p.t)}</span>`).join('');
        h.style.color = '';
      } else {
        h.textContent = head; h.style.color = (isLightTheme() && ['#bdbdbd', '#c8c8c8', '#9aa0a8'].includes(col)) ? '#555555' : col;
      }
      h.style.fontSize = (head.length > 20 ? 17 : head.length > 15 ? 20 : head.length > 11 ? 23 : 26) + 'px';
      $('detail-desc').innerHTML = desc;
    };
    /*Detail headline colors.*/
    const neutralCol = () => isLightTheme() ? '#333333' : '#e8e8e8';
    const evCol = label => {
      const L = String(label || '');
      let col = null;
      if (/just parry|perfect parry|drive parry|parried/i.test(L)) col = '#c9a7ff';
      else if (/punish counter/i.test(L)) col = isLightTheme() ? '#9f1239' : '#f43f5e';
      else if (/drive impact|\bDI\b/i.test(L)) col = isLightTheme() ? '#9f1239' : '#f43f5e';
      else if (/counter/i.test(L)) col = isLightTheme() ? '#a21caf' : '#ffd21f';
      else if (/first attack/i.test(L)) col = '#2dd4bf';
      else if (/drive reversal|drive rush|cancel.*rush/i.test(L)) col = '#35d07f';
      else if (/reversal/i.test(L)) col = '#ff5fa2';
      else if (/throw escape/i.test(L)) col = neutralCol();
      else if (/burnout/i.test(L)) col = '#9aa0a8';
      else if (/wall splat|stun/i.test(L)) col = '#ffd21f';
      else if (/SA1\b/i.test(L)) col = '#ffd21f';
      else if (/SA[23]\b|super art/i.test(L)) col = '#c9a7ff';
      else if (/perfect/i.test(L)) col = '#ffd21f';
      else if (/time over/i.test(L)) col = '#a78bfa';
      else if (/draw/i.test(L)) col = '#9aa0a8';
      else if (/^KO$/i.test(L.trim())) col = '#ff5a4d';
      if (!col) return neutralCol();
      if (!isLightTheme() || !/^#[0-9a-f]{6}$/i.test(col)) return col;
      if (col === '#ffd21f') return '#b45309';
      if (col === '#9aa0a8') return '#555555';
      const rgb = [1, 3, 5].map(i => parseInt(col.slice(i, i + 2), 16));
      const lum = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
      if (lum <= 0.45) return col;
      const d = rgb.map(v => Math.round(v * 0.45 / lum));
      return `rgb(${d[0]},${d[1]},${d[2]})`;
    };
    const splitHead = (side, actor, event, eventLabel) => side >= 0
      ? [{ t: actor + ' — ', col: 'var(--p' + (side + 1) + ')' }, { t: event, col: evCol(eventLabel) }]
      : [{ t: event, col: evCol(eventLabel) }];
    const nm = side => `<b style="color:var(--p${side + 1})">${escapeHtml(locChar(r.players[side].name))}</b>`;
    if (state.occ) {
      const o = state.occ.frames[state.occ.index]; if (Math.abs(o.frame - state.frame) < 3) {
        const occLab = replayLang() === 'jp' && typeof I18N_JP !== 'undefined' && I18N_JP[state.occ.label] ? I18N_JP[state.occ.label] : state.occ.label.toUpperCase();
        set(clockAt(r, o.frame).toFixed(1), (o.side === 0 || o.side === 1 ? locCharU(r.players[o.side].name) + ' — ' : '') + occLab, null,
          `${o.note ? escapeHtml(locNote(o.note, r)) + ' — ' : ''}${replayLang() === 'jp' ? `該当箇所 <b>${state.occ.index + 1} / ${state.occ.frames.length}</b>` : `occurrence <b>${state.occ.index + 1} of ${state.occ.frames.length}</b>`}${state.scope === 'full' ? (replayLang() === 'jp' ? ' · ラウンド ' : ' · Round ') + (r.rows[o.frame].round + 1) : ''}`,
          splitHead(o.side === 0 || o.side === 1 ? o.side : -1, o.side === 0 || o.side === 1 ? locCharU(r.players[o.side].name) : '', occLab, state.occ.label)); return;
      }
    }
    const row = r.rows[state.frame];
    const cmt = $('layer-comments').checked && state.selComment ? r.annotations.find(a => String(a.id) === String(state.selComment) && !a.deleted && isTimelineAnnotation(a) && Math.abs(a.frame - state.frame) < 3) : null;
    if (cmt) {
      const cmtLab = replayLang() === 'jp' ? 'コメント' : 'COMMENT';
      const head = authorName(cmt.author).toUpperCase() + ' ' + cmtLab;
      set(clockAt(r, cmt.frame).toFixed(1), head, null, escapeHtml(cmt.text || ''),
        [{ t: authorName(cmt.author).toUpperCase() + ' ', col: authorColor(cmt.author) }, { t: cmtLab, col: neutralCol() }]); return;
    }
    let near = null;
    for (const m of r.keyMoments) {
      if (state.scope !== 'full' && m.round !== state.scope) continue;
      if ((r.rows[state.frame].round + 1) !== m.round || state.frame < m.frame) continue;
      const limit = (m.end || m.label === 'SA3 (CA)') ? Infinity : 75;
      if (state.frame < m.frame + limit && (!near || m.frame > near.frame)) near = m;
    }
    if (state.selMoment && Math.abs(state.selMoment.frame - state.frame) < 3) near = state.selMoment;
    if (near) {
      const nearLab = replayLang() === 'jp' && typeof I18N_JP !== 'undefined' && I18N_JP[near.label] ? I18N_JP[near.label] : near.label.toUpperCase();
      const head = near.end ? nearLab
        : (near.side >= 0 ? locCharU(r.players[near.side].name) + ' — ' : '') + nearLab;
      set(clockAt(r, near.frame).toFixed(1), head, null,
        escapeHtml(locNote(near.detail || '', r)),
        splitHead(near.end ? -1 : near.side, near.side >= 0 ? locCharU(r.players[near.side].name) : '', nearLab, near.label)); return;
    }
    const hit = [0, 1].map(side => (row[side ? 'p2' : 'p1'].hitstun || 0) > 0 || fmState(r, side, state.frame) === 'hitstun');
    const block = [0, 1].map(side => (row[side ? 'p2' : 'p1'].blockstun || 0) > 0);
    const mv = side => {
      const p = row[side ? 'p2' : 'p1']; const t = moveToken(r, side, p.action_id);
      const icons = t ? notationHtml(t, r.players[side].commandType, p.facing_right) : '';
      /*Normals + normal throws: icons only. Specials / command throws / SA: official name only (JP in JP mode), no icons. SA with no official name falls through to the SA1/2/3 label.*/
      const ext = extensionHtml(r, side, state.frame); if (ext) return ext;
      if (t && /^((JUMP|j\.)?[1-9]?(LP|MP|HP|LK|MK|HK)|[468]?THROW)$/i.test(t.trim())) return icons;
      if (t && /^(DI|DR|CR|DP|JP|PP|DRv|SA[123])$/i.test(t.trim())) return icons; // system moves: icons, never raw Cta Rush text
      const dn = officialMoveName(r, side, p.action_id, actionName(r.actions, side, p.action_id));
      if (dn && /^((JUMP|j\.)?[1-9](LP|MP|HP|LK|MK|HK)|[468]?THROW)$/i.test(dn.trim())) return notationHtml(dn.trim().toUpperCase(), r.players[side].commandType, p.facing_right);
      const named = dn && !systemTokenForName(dn) && !/^(Throw|Back Throw|投げ|SA[123]|DI|DR|CR|DP|JP|PP|DRv)$/.test(dn.trim())
        && !/^(Standing|Crouching|Jumping|Close|Far)\b.*\b(Punch|Kick)$/i.test(dn.trim())
        && !/^(立ち|しゃがみ|ジャンプ|近|遠)/.test(dn.trim())
        && !/^([0-9[\]j.]+[A-Z+]*|(SPA|ATK|BAS|DMG|GRD|DEM|NG[A-Z])_.*)$/i.test(dn.trim())
        && !/^(Bas|Dmg|Grd|Dem|Std|Drd|Crh|Cl|St|Cta)\b/i.test(dn.trim());
      if (named) return escapeHtml(withFollowupOrigin(r, side, state.frame, dn));
      const sysDn = systemTokenForName(dn);
      return icons || (sysDn ? notationHtml(sysDn, r.players[side].commandType, p.facing_right) : null);
    };
    const jpD = replayLang() === 'jp';
    /*Attacker clause only for an actual attacking action: movement (forward step / dash) during hitstun is not "connecting".*/
    const atkMv = side => {
      const raw = actionName(r.actions, side, row[side ? 'p2' : 'p1'].action_id);
      if (/^(BAS_|DEM_|DMG_|GRD_|DOWN|RISE)/.test(raw)) return null;
      const v = mv(side);
      return v && !/前方ステップ|後方ステップ|ステップ|ダッシュ|Forward Step|Back Step|\bDash\b|\bWalk\b/.test(v) ? v : null;
    };
    const clock = clockAt(r, state.frame).toFixed(1);
    if (hit[1] || hit[0]) {
      const atk = hit[1] ? 0 : 1, def = 1 - atk;
      set(clock, `${locCharU(r.players[atk].name)} ${jpD ? 'コンボ' : 'COMBO'}`, 'var(--p' + (atk + 1) + ')',
        jpD ? `${nm(def)} はヒット硬直中${atkMv(atk) ? ` — ${nm(atk)} の ${atkMv(atk)} がヒット中` : ''}。` : `${nm(def)} is in hitstun${atkMv(atk) ? ` — ${nm(atk)}'s ${atkMv(atk)} is connecting` : ''}.`); return;
    }
    if (block[1] || block[0]) {
      const atk = block[1] ? 0 : 1, def = 1 - atk;
      set(clock, `${locCharU(r.players[atk].name)} ${jpD ? '攻め' : 'PRESSURE'}`, 'var(--p' + (atk + 1) + ')',
        jpD ? (atkMv(atk) ? `${nm(def)} は ${nm(atk)} の ${atkMv(atk)} をガード中。` : `${nm(def)} はガード硬直中。`) : (atkMv(atk) ? `${nm(def)} is blocking ${nm(atk)}'s ${atkMv(atk)}.` : `${nm(def)} is in blockstun.`)); return;
    }
    const bo = [0, 1].find(side => burnoutActive(r, side, state.frame));
    if (bo !== undefined) {
      set(clock, `${locCharU(r.players[bo].name)} ${jpD ? 'バーンアウト' : 'BURNOUT'}`, null,
        jpD ? `${nm(bo)} はバーンアウト中 — ゲージが回復するまでドライブは空。` : `${nm(bo)} is in burnout — Drive is empty until the gauge refills.`,
        [{ t: locCharU(r.players[bo].name) + ' ', col: 'var(--p' + (bo + 1) + ')' }, { t: jpD ? 'バーンアウト' : 'BURNOUT', col: evCol('Burnout') }]); return;
    }
    const air = [0, 1].filter(side => row[side ? 'p2' : 'p1'].y > 0.15);
    if (air.length) {
      set(clock, air.length === 2 ? (jpD ? '空中' : 'AIRBORNE') : `${locCharU(r.players[air[0]].name)} ${jpD ? '空中' : 'AIRBORNE'}`, null,
        jpD ? (air.length === 2 ? '両者とも空中。' : `${nm(air[0])} は空中。`) : (air.length === 2 ? 'Both players are airborne.' : `${nm(air[0])} is airborne.`),
        air.length === 2 ? [{ t: jpD ? '空中' : 'AIRBORNE', col: neutralCol() }]
          : [{ t: locCharU(r.players[air[0]].name) + ' ', col: 'var(--p' + (air[0] + 1) + ')' }, { t: jpD ? '空中' : 'AIRBORNE', col: neutralCol() }]); return;
    }
    const acts = [0, 1].map(side => [side, mv(side)]).filter(x => x[1] && x[1] !== 'NEUTRAL');
    set(clock, jpD ? 'ニュートラル' : 'NEUTRAL', neutralCol(),
      acts.length ? acts.map(x => `${nm(x[0])} — ${x[1]}`).join(' · ') + '。' : (jpD ? '両者とも自由に動ける状態。' : 'Both players are free to act.'));
  }

