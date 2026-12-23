  /*---------- bottom panels + analysis ----------*/
  function openerName(r, side, frame, fallback, forceEn) {
    const ext = extensionInfo(r, side, frame, forceEn);
    if (ext) return `(${ext.origin} >) ${ext.token}`;
    const segs = actionSegments(r, side).filter(x => x.frame <= frame && x.end >= frame - 240 && x.round === (r.rows[frame].round ?? 0) + 1);
    for (const x of [...segs].reverse()) {
      if (/^(BAS_|DEM_|NGD|NGF|DOWN|RISE|DMG_|GRD_)/.test(x.name)) continue;
      if (/^NG[AS]/.test(x.name)) return /NGA_4|NGS_4/.test(x.name) ? 'Back Throw' : 'Throw';
      const dn = displayName(x.name);
      /*Official name via officialMoveName (token-like/raw names rejected, token-variant join) — raw rec.name here leaked notation text like 22P as a move name.*/
      const official = officialMoveName(r, side, r.rows[x.frame][side ? 'p2' : 'p1'].action_id, x.name, forceEn);
      const saOff = official && official.match(/^(SA[123]|CA)(\s|$)/);
      if (saOff) return saOff[1] === 'CA' ? 'SA3' : saOff[1];
      if (official && !/^(SA[123]|DI|DR|CR|DRv|DP|JP|PP)$/.test(official)
        && !/^([0-9[\]j.]+[A-Z+]*|(SPA|ATK|BAS|DMG|GRD|DEM|NG[A-Z])_.*)$/i.test(official.trim()))
        return withFollowupOrigin(r, side, x.frame, official, forceEn);
      if (dn && !/^(SA[123]|DI|DR|CR|DRv|DP|JP|PP)$/.test(dn) && !systemTokenForName(dn)) return withFollowupOrigin(r, side, x.frame, locMoveName(dn, r, forceEn), forceEn);
      const tok = moveToken(r, side, r.rows[x.frame][side ? 'p2' : 'p1'].action_id, x.name, false, frame);
      if (tok) return tok;
      if (dn) return dn;
    }
    return locMoveName(displayName(fallback || ''), r, forceEn)
      || (/^(SPA|ATK|BAS|DMG|GRD|DEM|NG[A-Z]|SP_)/.test(String(fallback || '')) || (forceEn && /[぀-ヿ一-鿿]/.test(String(fallback || ''))) ? 'Move' : fallback) || 'Move';
  }
  function bottomMoveHtml(r, side, frame, fallback) {
    const ext = extensionHtml(r, side, frame); if (ext) return ext;
    /*Bottom/combo: icons only; name in title. Exact lookup keeps H/OD.*/
    const name = openerName(r, side, frame, fallback);
    const exact = tokenForOfficialName(r, side, { nameEn: name, nameJp: name });
    if (exact) return `<span title="${escapeHtml(name)}">${notationHtml(exact, r.players[side].commandType)}</span>`;
    const segs = actionSegments(r, side).filter(x => x.frame <= frame && x.end >= frame - 240 && x.round === (r.rows[Math.max(0, Math.min(frame, r.rows.length - 1))].round ?? 0) + 1);
    for (const x of [...segs].reverse()) {
      if (/^(BAS_|DEM_|NGD|NGF|DOWN|RISE|DMG_|GRD_)/.test(x.name)) continue;
      const tok = moveToken(r, side, r.rows[x.frame][side ? 'p2' : 'p1'].action_id, x.name, false, frame);
      if (tok) return `<span title="${escapeHtml(name)}">${notationHtml(tok, r.players[side].commandType, undefined, /^JUMP|^j\./i.test(tok) ? jumpDirAt(r, side, frame) : undefined)}</span>`;
    }
    const ftok = fallback && moveToken(r, side, -1, fallback, false, frame);
    if (ftok) return notationHtml(ftok, r.players[side].commandType);
    const icons = hitMoveHtml(r, side, frame, fallback);
    return icons.includes('notation-icons') ? icons : `<span class="dname">${escapeHtml(name)}</span>`;
  }
  function updateBottomCurrent() {
    for (const el of document.querySelectorAll('[data-ranges]')) {
      const cur = (el.dataset.ranges || '').split(',').some(p => { const [a, b] = p.split('-').map(Number); return state.frame >= a && state.frame <= b; });
      el.classList.toggle('cur', cur);
    }
  }
  function bottomCmtIcon(r, label, displayLabel) {
    const a = r.annotations.find(x => !x.deleted && !x.provisional && (x.category === label || x.category === displayLabel));
    if (!a) return { cls: '', style: '', icon: '' }; const c = authorColor(a.author);
    return {
      cls: ' has-comment', style: ` style="--cmt:${c}"`,
      icon: `<button class="cmticon" data-bottom-cmt="${escapeHtml(label)}" data-bottom-label="${escapeHtml(displayLabel || label)}" title="${escapeHtml(authorName(a.author))}: ${escapeHtml(a.text || '')}" aria-label="Show comment on ${escapeHtml(displayLabel || label)}" style="background:${c}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg></button>`
    };
  }
  /*Whiff reason from hitbox bounds (schema v2/v3 only).*/
  /*Whiff-punish exclusion: hit between pulses of still-active multi-pulse move is reversal, not punish.*/
  function stillActiveMultiPulse(r, victimSide, a, hitFrame) {
    const vic = victimSide ? 'p2' : 'p1';
    let first = -1, last = -1, pulses = 0, wasActive = false;
    const end = Math.min(a.end, hitFrame, r.rows.length - 1);
    for (let f = a.frame; f <= end; f++) {
      const active = !!((r.rows[f][vic].box_mask || 0) & 1);
      if (active) { if (first < 0) first = f; last = f; if (!wasActive) pulses++; }
      wasActive = active;
    }
    if (last < 0) {
      /*No hitbox bounds (older captures, SAMPLE): fall back to the victim still being in a looping action phase at the hit (e.g. SPA_THUNDER_Loop) well into the attempt. Recovery punishes land in end/recovery phases, not Loop.*/
      const prev = r.rows[Math.max(a.frame, hitFrame - 1)][vic];
      return hitFrame - a.frame >= 25 && /Loop/i.test(actionName(r.actions, victimSide, prev.action_id));
    }
    return hitFrame - last <= 4 && (last - first + 1 >= 20 || pulses >= 3);
  }
  function whiffReasonOf(r, side, a) {
    if (a._whiffReason !== undefined) return a._whiffReason;
    const me = side ? 'p2' : 'p1', vic = side ? 'p1' : 'p2';
    let best = null, sawBox = false;
    for (let f = a.frame; f <= Math.min(a.end, r.rows.length - 1); f++) {
      const p = r.rows[f][me], o = r.rows[f][vic];
      if (!((p.box_mask || 0) & 1)) continue;
      sawBox = true;
      const face = p.facing_bit;
      if (face !== 1 && face !== -1) continue;
      const atkRel = face === 1 ? p.box_atk_max_x_rel : p.box_atk_min_x_rel;
      const hurtRel = face === 1 ? o.box_hurt_min_x_rel : o.box_hurt_max_x_rel;
      if (atkRel == null || hurtRel == null) continue;
      const gap = ((o.x + hurtRel / 1000) - (p.x + atkRel / 1000)) * face;
      const ay0 = p.box_atk_min_y_rel, ay1 = p.box_atk_max_y_rel, hy0 = o.box_hurt_min_y_rel, hy1 = o.box_hurt_max_y_rel;
      const yov = [ay0, ay1, hy0, hy1].some(v => v == null) ? null
        : Math.min(p.y + ay1 / 1000, o.y + hy1 / 1000) - Math.max(p.y + ay0 / 1000, o.y + hy0 / 1000);
      if (!best || gap < best.gap) best = { gap, yov };
    }
    let out = null;
    if (sawBox) {
      if (!best) out = { kind: 'invuln', label: 'invuln/down' };
      else if (best.gap > 0) out = { kind: 'short', label: 'short ' + best.gap.toFixed(2), gap: best.gap };
      else if (best.yov != null && best.yov <= 0) out = { kind: 'ymiss', label: 'y-miss' };
      else out = { kind: 'overlap', label: 'overlap?' };
    }
    if (!out) out = entityWhiffReason(r, side, a);
    a._whiffReason = out;
    return out;
  }
  /*Entity/projectile whiff reason: entities spawned by this attempt (owner match, first seen during attempt), tracked by slot+action until vanish (cap 300f); same closest-approach geometry as player boxes; no entity bounds = null.*/
  function entityWhiffReason(r, side, a) {
    const vic = side ? 'p1' : 'p2';
    const last = Math.min(r.rows.length - 1, a.end + 300);
    let best = null, sawBox = false;
    const tracked = new Map();
    for (let f = a.frame; f <= last; f++) {
      const row = r.rows[f], o = row[vic];
      for (const pr of row.proj || []) {
        if (pr[0] !== side || pr.length < 14) continue;
        const key = pr[6] + ':' + pr[1];
        if (!tracked.has(key)) {
          if (f > a.end + 10) continue;
          tracked.set(key, f);
        }
        if (!((pr[7] || 0) & 1)) continue;
        sawBox = true;
        const face = pr[9] === 1 || pr[9] === -1 ? pr[9] : (pr[4] > 0 ? 1 : pr[4] < 0 ? -1 : 0);
        if (!face) continue;
        const atkRel = face === 1 ? pr[11] : pr[10];
        const hurtRel = face === 1 ? o.box_hurt_min_x_rel : o.box_hurt_max_x_rel;
        if (atkRel == null || hurtRel == null) continue;
        const gap = ((o.x + hurtRel / 1000) - (pr[2] + atkRel / 1000)) * face;
        const yov = [pr[12], pr[13], o.box_hurt_min_y_rel, o.box_hurt_max_y_rel].some(v => v == null) ? null
          : Math.min(pr[3] + pr[13] / 1000, o.y + o.box_hurt_max_y_rel / 1000) - Math.max(pr[3] + pr[12] / 1000, o.y + o.box_hurt_min_y_rel / 1000);
        if (!best || gap < best.gap) best = { gap, yov };
      }
      if (f > a.end + 10 && !tracked.size) break;
    }
    if (!sawBox) return null;
    if (!best) return { kind: 'invuln', label: 'invuln/down', entity: true };
    if (best.gap > 0) return { kind: 'short', label: 'short ' + best.gap.toFixed(2), gap: best.gap, entity: true };
    if (best.yov != null && best.yov <= 0) return { kind: 'ymiss', label: 'y-miss', entity: true };
    return { kind: 'overlap', label: 'overlap?', entity: true };
  }
  function whiffReasonLabel(wr) {
    if (!wr) return '';
    if (replayLang() !== 'jp') return wr.label;
    if (wr.kind === 'short') return '距離不足 ' + (wr.gap != null ? wr.gap.toFixed(2) : '');
    if (wr.kind === 'ymiss') return '高度不一致';
    if (wr.kind === 'invuln') return '無敵/ダウン中';
    return '重なりあり？';
  }
  function renderBottom(r) {
    for (const side of [0, 1]) {
      const el = $(`panel-p${side + 1}`); const savedScroll = el.querySelector('.bp-list')?.scrollTop || 0; el.className = `bottom-panel p${side + 1}`;
      if (!r) { el.innerHTML = ''; continue; }
      const tab = state.tabs[side];
      const seqs = r.sequences.filter(s => s.side === side && inScopeRound(s.round));
      let body = '';
      if (tab === 'usage') {
        const atts = r.attempts.filter(a => a.side === side && inScopeRound(a.round));
        const groups = new Map(); for (const a of atts) { const key = openerName(r, side, a.seqFrame ?? a.frame, a.name); /*THROW fwd/neutral merged, 4THROW back*/if (!groups.has(key)) groups.set(key, []); groups.get(key).push(a); }
        const rows = [...groups.entries()].map(([name, list]) => ({ name, list, uses: list.length, hit: list.filter(a => a.outcome === 'hit').length, block: list.filter(a => a.outcome === 'block').length, whiff: list.filter(a => a.outcome === 'whiff').length, short: list.filter(a => a.inputMethod === 'short').length, usual: list.filter(a => a.inputMethod === 'usual').length, unknown: list.filter(a => a.inputMethod === 'unknown').length, dmg: list.reduce((x, a) => x + a.damage, 0) })).sort((a, b) => b.uses - a.uses || b.dmg / b.uses - a.dmg / a.uses || b.dmg - a.dmg || a.list[0].frame - b.list[0].frame).slice(0, 10);
        body = (rows.length ? `<div class="ucolhead"><span></span><span>Move</span><span>Uses</span><span>Dmg/use</span></div>` : '') + rows.map(g => {
          const key = `u${side}:${g.name}`, open = state.expanded[key];
          const cmt = bottomCmtIcon(r, `dmg:p${side + 1}:usage:${g.name}`, `${g.name} · ${r.players[side].name} usage`);
          const seg = (cls, n) => n ? `<i class="${cls}" style="width:${n / g.uses * 100}%"></i>` : '';
          return `<div class="seq-row usage${open ? ' open' : ''}${cmt.cls}"${cmt.style} data-expand="${escapeHtml(key)}" data-ranges="${g.list.map(a => `${a.frame}-${a.frame + 60}`).join(',')}">${cmt.icon}<span class="dchev">▸</span><span class="starter">${bottomMoveHtml(r, side, g.list[0].seqFrame ?? g.list[0].frame, g.name)}</span><span class="dmg" title="${replayLang() === 'jp' ? '合計ダメージ ' + g.dmg.toLocaleString() : g.dmg.toLocaleString() + ' total damage'}">${g.uses}<span class="dim">${atts.length ? Math.round(g.uses / atts.length * 100) : 0}%</span></span><span class="share${g.dmg ? '' : ' zero'}">${Math.round(g.dmg / g.uses).toLocaleString()}</span><span class="ubarwrap"><span class="ubar">${seg('uh', g.hit)}${seg('ub', g.block)}${seg('uw', g.whiff)}</span><span class="ucounts"><b class="hit${g.hit ? '' : ' zero'}">${g.hit}</b> ${replayLang() === 'jp' ? 'ヒット' : 'hit'} · <b class="block${g.block ? '' : ' zero'}">${g.block}</b> ${replayLang() === 'jp' ? 'ガード' : 'block'} · <b class="whiff${g.whiff ? '' : ' zero'}">${g.whiff}</b> ${replayLang() === 'jp' ? '空振り' : 'whiff'}${(g.short || g.usual) ? ` · ${replayLang() === 'jp' ? '簡易' : 'short'} ${g.short} / ${replayLang() === 'jp' ? '通常' : 'usual'} ${g.usual}${g.unknown ? ` / ${replayLang() === 'jp' ? '不明' : 'unknown'} ${g.unknown}` : ''}` : ''}</span></span>${open ? `<span class="instance">${g.list.map(a => { const sq = r.sequences.find(x => x.side === side && x.frame === a.seqFrame); const note = a.note || (a.outcome === 'whiff' && r.sequences.some(x => x.side === 1 - side && x.frame > a.frame && x.frame <= a.frame + 75) ? (replayLang() === 'jp' ? '確定反撃を受けた' : 'punished') : sq && sq.punishCounter ? 'PC' : sq && sq.counter ? (replayLang() === 'jp' ? 'カウンター' : 'Counter') : ''); return `<button class="dinst" data-frame="${a.frame}" data-ranges="${a.frame}-${a.frame + 60}" title="${replayLang() === 'jp' ? '該当箇所にジャンプ' : 'Jump to'} ${state.scope === 'full' ? 'R' + a.round + ' ' : ''}${clockAt(r, a.frame).toFixed(1)} · ${replayLang() === 'jp' ? ({ hit: 'ヒット', block: 'ガード', whiff: '空振り' }[a.outcome] || a.outcome) : a.outcome}${a.damage ? ' · ' + a.damage.toLocaleString() + ' dmg' : ''}"><span class="dtime">${state.scope === 'full' ? 'R' + a.round + ' ' : ''}${clockAt(r, a.frame).toFixed(1)}</span><span class="otag ${a.outcome}">${replayLang() === 'jp' ? ({ hit: 'ヒット', block: 'ガード', whiff: '空振り' }[a.outcome] || a.outcome) : a.outcome[0].toUpperCase() + a.outcome.slice(1)}</span><span class="dnotation">${note ? `<span class="unote">${note}</span>` : ''}</span><span class="didmg${a.damage ? '' : ' zero'}">${a.damage ? a.damage.toLocaleString() : '—'}</span></button>`; }).join('')}</span>` : ''}</div>`;
        }).join('') || `<div class="cempty">${replayLang() === 'jp' ? 'この範囲に技の試行がありません' : 'No move attempts in this scope'}</div>`;
      } else if (tab === 'whiffs') {
        const atts = r.attempts.filter(a => a.side === side && inScopeRound(a.round));
        const whiffs = atts.filter(a => a.outcome === 'whiff');
        const punishOf = a => r.sequences.find(q => q.side === 1 - side && q.punishCounter && q.round === a.round && q.frame >= a.frame && q.frame <= a.end + 30 && !stillActiveMultiPulse(r, side, a, q.frame));
        const groups = new Map();
        for (const a of atts) { const key = openerName(r, side, a.seqFrame ?? a.frame, a.name); if (!groups.has(key)) groups.set(key, { name: key, uses: 0, list: [] }); const g = groups.get(key); g.uses++; if (a.outcome === 'whiff') g.list.push(a); }
        const rows = [...groups.values()].filter(g => g.list.length)
          .map(g => ({ ...g, punished: g.list.filter(a => punishOf(a)).length }))
          .sort((a, b) => b.list.length - a.list.length || b.punished - a.punished || a.list[0].frame - b.list[0].frame);
        body = (rows.length ? `<div class="ucolhead"><span></span><span>Move</span><span>Whiffs</span><span>Punished</span></div>` : '') + rows.map(g => {
          const key = `w${side}:${g.name}`, open = state.expanded[key];
          const cmt = bottomCmtIcon(r, `dmg:p${side + 1}:whiffs:${g.name}`, `${g.name} · ${r.players[side].name} whiffs`);
          return `<div class="seq-row usage whiffrow${open ? ' open' : ''}${cmt.cls}"${cmt.style} data-expand="${escapeHtml(key)}" data-ranges="${g.list.map(a => `${a.frame}-${a.end}`).join(',')}">${cmt.icon}<span class="dchev">▸</span><span class="starter">${bottomMoveHtml(r, side, g.list[0].frame, g.name)}</span><span class="dmg">${g.list.length}<span class="dim">${Math.round(g.list.length / g.uses * 100)}%${replayLang() === 'jp' ? ' / ' + g.uses + ' 回' : ' of ' + g.uses}</span></span><span class="share${g.punished ? '' : ' zero'}">${g.punished || '—'}</span><span class="ubarwrap"><span class="ubar"><i class="uw" style="width:${g.list.length / g.uses * 100}%"></i></span><span class="ucounts"><b class="whiff">${g.list.length}</b> ${replayLang() === 'jp' ? '空振り' : 'whiff'}${g.punished ? ` · <b class="hit">${g.punished}</b> ${replayLang() === 'jp' ? '確定反撃を受けた' : 'punished'}` : ''}</span></span>${open ? `<span class="instance">${g.list.map(a => { const q = punishOf(a); return `<button class="dinst" data-frame="${a.frame}" data-ranges="${a.frame}-${a.end}" title="${replayLang() === 'jp' ? '該当箇所にジャンプ' : 'Jump to whiffed move at'} ${state.scope === 'full' ? 'R' + a.round + ' ' : ''}${clockAt(r, a.frame).toFixed(1)}${q ? (replayLang() === 'jp' ? ' · 確定反撃 ' : ' · punished for ') + q.damage.toLocaleString() : ''}"><span class="dtime">${state.scope === 'full' ? 'R' + a.round + ' ' : ''}${clockAt(r, a.frame).toFixed(1)}</span><span class="otag whiff">${replayLang() === 'jp' ? '空振り' : 'Whiff'}</span><span class="dnotation">${(() => { const wr = whiffReasonOf(r, side, a); return (wr ? '<span class="unote">' + whiffReasonLabel(wr) + '</span>' : '') + (q ? '<span class="unote">' + (replayLang() === 'jp' ? '確定反撃を受けた' : 'punished') + '</span>' : ''); })()}</span><span class="drillbtn" data-whiff-drill="${a.frame}:${a.end}" role="button" tabindex="0" style="display:inline-flex;align-items:center;padding:2px" title="${replayLang() === 'jp' ? '空振り確定反撃ドリルをトレーニングリストに保存' : 'Save whiff-punish drill to Training list'}" aria-label="${replayLang() === 'jp' ? '空振り確定反撃ドリルをトレーニングリストに保存' : 'Save whiff-punish drill to Training list'}"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6.5v11"/><path d="M3.5 9v6"/><path d="M17.5 6.5v11"/><path d="M20.5 9v6"/><path d="M6.5 12h11"/></svg></span><span class="didmg${q ? '' : ' zero'}">${q ? q.damage.toLocaleString() : '—'}</span></button>`; }).join('')}</span>` : ''}</div>`;
        }).join('') || `<div class="cempty">${replayLang() === 'jp' ? 'この範囲に空振りがありません' : 'No whiffs in this scope'}</div>`;
      } else if (tab === 'gaps') {
        const jpG = replayLang() === 'jp';
        const gaps = (sideStats(r, side).gapList || []).filter(g => !g.taken);
        const groups = new Map();
        const chainOf = g => (g.chain && g.chain.length ? g.chain : [{ move: g.move, frame: g.oppFrame ?? g.frame, afterGap: true }]);
        const chainLabel = g => chainOf(g).map(c => c.move).join(' > ');
        const sepIcon = `<span class="notation-icons sep-icon"><img src="${ICON}arrow_single.png" alt=">"></span>`;
        const chainHtml = g => chainOf(g).map((c, ci) => (ci && c.afterGap ? `<span class="unote" title="${jpG ? '割り込み可能な隙間' : 'interruptible gap'}">${g.gap}f</span>${sepIcon}` : ci ? sepIcon : '') + bottomMoveHtml(r, 1 - side, c.frame, c.move)).join('');
        for (const g of gaps) { const k = chainLabel(g); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(g); }
        const rows = [...groups.entries()].map(([name, list]) => ({ name, list, missed: list.filter(g => !g.slow).length, slow: list.filter(g => g.slow).length }))
          .sort((a, b) => b.list.length - a.list.length || b.slow - a.slow || a.list[0].frame - b.list[0].frame);
        const barbell = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6.5v11"/><path d="M3.5 9v6"/><path d="M17.5 6.5v11"/><path d="M20.5 9v6"/><path d="M6.5 12h11"/></svg>`;
        body = (rows.length ? `<div class="ucolhead"><span></span><span>${jpG ? '連携' : 'Pressure string'}</span><span>${jpG ? '隙間' : 'Gaps'}</span><span>${jpG ? '遅い' : 'Slow'}</span></div>` : '') + rows.map(g => {
          const key = `g${side}:${g.name}`, open = state.expanded[key];
          const cmt = bottomCmtIcon(r, `dmg:p${side + 1}:gaps:${g.name}`, `${g.name} · ${r.players[side].name} gaps`);
          return `<div class="seq-row usage whiffrow${open ? ' open' : ''}${cmt.cls}"${cmt.style} data-expand="${escapeHtml(key)}" data-ranges="${g.list.map(x => `${Math.max(0, x.frame - 195)}-${x.frame + 45}`).join(',')}">${cmt.icon}<span class="dchev">▸</span><span class="starter" title="${escapeHtml(g.name)}">${chainHtml(g.list[0])}</span><span class="dmg">${g.list.length}</span><span class="share${g.slow ? '' : ' zero'}">${g.slow || '—'}</span><span class="ubarwrap"><span class="ubar"><i class="uw" style="width:${g.missed / g.list.length * 100}%"></i><i class="ub" style="width:${g.slow / g.list.length * 100}%"></i></span><span class="ucounts"><b class="whiff">${g.missed}</b> ${jpG ? '割り込みミス' : 'missed'}${g.slow ? ` · <b class="block">${g.slow}</b> ${jpG ? '割り込みが遅い' : 'slow'}` : ''}</span></span>${open ? `<span class="instance">${g.list.map(x => `<button class="dinst" data-frame="${x.frame}" data-ranges="${Math.max(0, x.frame - 195)}-${x.frame + 45}" title="${jpG ? '該当箇所にジャンプ' : 'Jump to gap at'} ${state.scope === 'full' ? 'R' + x.round + ' ' : ''}${clockAt(r, x.frame).toFixed(1)} · ${x.gap}f"><span class="dtime">${state.scope === 'full' ? 'R' + x.round + ' ' : ''}${clockAt(r, x.frame).toFixed(1)}</span><span class="otag ${x.slow ? 'block' : 'whiff'}">${x.slow ? (jpG ? '遅い' : 'Slow') : (jpG ? 'ミス' : 'Missed')}</span><span class="dnotation">${chainHtml(x)}${x.trapped ? `<span class="unote">${jpG ? 'フレームトラップ' : 'frame-trapped'}</span>` : ''}${x.tryMove ? `<span class="unote" title="${jpG ? '割り込み試行' : 'interrupt attempt'}">${jpG ? '試行' : 'try'}</span>` + bottomMoveHtml(r, side, x.tryFrame ?? x.frame, x.tryMove) : ''}</span><span class="drillbtn" data-gap-drill="${x.frame}" role="button" tabindex="0" style="display:inline-flex;align-items:center;padding:2px" title="${jpG ? '割り込みドリルをトレーニングリストに保存' : 'Save interrupt drill to Training list'}" aria-label="${jpG ? '割り込みドリルをトレーニングリストに保存' : 'Save interrupt drill to Training list'}">${barbell}</span><span class="didmg zero">—</span></button>`).join('')}</span>` : ''}</div>`;
        }).join('') || `<div class="cempty">${jpG ? 'この範囲に割り込みの隙間がありません' : 'No missed/slow gaps in this scope'}</div>`;
      } else if (tab === 'dealt') {
        const groups = new Map(); for (const s of seqs) { const k0 = (s.hitList && s.hitList[0] && s.hitList[0].name) || ''; const k = (!k0 || systemTokenForName(k0) || /^(SA|Throw|Back Throw)$/.test(k0) || /^((JUMP|j\.)?[1-9]?(LP|MP|HP|LK|MK|HK))$/.test(k0)) ? openerName(r, side, s.frame, s.starter) : k0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
        const total = seqs.reduce((a, s) => a + s.damage, 0);
        const rows = [...groups.entries()].map(([name, list]) => ({ name, list, dmg: list.reduce((a, s) => a + s.damage, 0) })).sort((a, b) => b.dmg - a.dmg || a.list[0].frame - b.list[0].frame);
        body = rows.map(g => {
          const key = `d${side}:${g.name}`, open = state.expanded[key];
          const pcN = g.list.filter(s => s.punishCounter).length, ctrN = g.list.filter(s => s.counter).length;
          /*Board exact: viaDR/saLabel derived per sequence in deriveSequences; notation fallback for cancel-rush combos.*/
          const viaDR = g.list.filter(s => s.viaDR || (s.combo && /(^|[\s>])(CR|DR)([\s>]|$)/.test(comboNotation(r, side, s)))).length;
          const big = g.list.reduce((a, b) => b.damage > a.damage ? b : a);
          const cmt = bottomCmtIcon(r, `dmg:p${side + 1}:dealt:${g.name}`, `${g.name} · ${r.players[side].name} dealt`);
          return `<div class="seq-row dealt${open ? ' open' : ''}${cmt.cls}"${cmt.style} data-expand="${escapeHtml(key)}" data-ranges="${g.list.map(x => `${x.frame}-${x.endFrame}`).join(',')}">${cmt.icon}<span class="starter"><span class="dchev">▸</span>${viaDR ? `<span class="dvia" title="Converted with Drive Rush">${notationHtml('DR', 1)}<span class="notation-icons sep-icon"><img src="${ICON}arrow_single.png" alt=">"></span>${viaDR < g.list.length ? '×' + viaDR : ''}</span>` : ''}${bottomMoveHtml(r, side, big.frame, g.name)} ${g.list.length > 1 ? `<span class="dim">×${g.list.length}</span>` : ''}${pcN ? `<span class="tag pc" title="Punish Counter">PC${pcN === g.list.length ? '' : ' ×' + pcN}</span>` : ''}${ctrN ? `<span class="tag c">${(replayLang() === 'jp' ? 'カウンター' : 'Counter') + (ctrN === g.list.length ? '' : ' ×' + ctrN)}</span>` : ''}</span><span class="dmg">${g.dmg.toLocaleString()}</span><span class="share">${total ? Math.round(g.dmg / total * 100) : 0}%</span><span class="seq-bar"><i style="width:${rows[0] ? Math.max(2, g.dmg / rows[0].dmg * 100) : 0}%"></i></span>${open ? `<span class="instance">${g.list.map(s => { const cost = seqCost(r, side, s); const notation = s.combo ? comboNotationHtml(r, side, s) : bottomMoveHtml(r, side, s.frame, g.name); const costTxt = cost.drive ? 'D ' + cost.drive.toFixed(1) : ''; /*SA cost never shown here: notation/starter already carries SA1/2/3*/ return `<button class="dinst" data-frame="${s.frame}" data-ranges="${s.frame}-${s.endFrame}"><span class="dtime">${state.scope === 'full' ? 'R' + s.round + ' ' : ''}${clockAt(r, s.frame).toFixed(1)}</span>${s.punishCounter ? '<span class="tag pc">PC</span>' : s.counter ? '<span class="tag c">' + (replayLang() === 'jp' ? 'カウンター' : 'Counter') + '</span>' : ''}<span class="dnotation">${notation}</span>${costTxt ? `<span class="dcost">${costTxt}</span>` : ''}<span class="dhits">${s.hits} ${replayLang() === 'jp' ? 'ヒット' : 'hit' + (s.hits === 1 ? '' : 's')}</span><span class="didmg">${s.damage.toLocaleString()}</span></button>`; }).join('')}</span>` : ''}</div>`;
        }).join('') || `<div class="cempty">${replayLang() === 'jp' ? 'この範囲に与ダメージがありません' : 'No damage dealt in this scope'}</div>`;
      } else {
        const combos = seqs.filter(s => s.combo), total = combos.reduce((a, s) => a + s.damage, 0);
        body = combos.map(s => {
          const sugg = r.annotations.find(a => !a.deleted && a.category === 'Suggested combo' && a.frame === s.frame && a.side === side); const notation = comboNotation(r, side, s), reg = comboRegistered(r, side, notation), cost = seqCost(r, side, s);
          const chips = [cost.drive ? `<span class="chip drive">Drive ${cost.drive.toFixed(1)}</span>` : '',
          sugg ? `<span class="chip suggest">Suggestion${sugg.author ? ' · ' + escapeHtml(sugg.author) : ''}</span>` : ''].filter(Boolean).join('');
          return `<div class="seq-row combo" data-frame="${s.frame}" data-ranges="${Math.max(0, s.frame - 239)}-${s.frame + 239}"><span class="starter combo-notation"><span class="combo-meta">${state.scope === 'full' ? 'R' + s.round + ' ' : ''}${clockAt(r, s.frame).toFixed(1)}${s.punishCounter ? (replayLang() === 'jp' ? ' · パニッシュカウンター' : ' · Punish Counter') : s.counter ? (replayLang() === 'jp' ? ' · カウンター' : ' · Counter') : ''} · ${s.hits} ${replayLang() === 'jp' ? 'ヒット' : 'hits'}</span> ${comboNotationHtml(r, side, s)}</span><span class="dmg">${s.damage.toLocaleString()}</span><span class="share"></span><span class="combo-actions"><button class="exportbtn" data-export-trial="${s.frame}" title="${replayLang() === 'jp' ? 'コンボトライアルをトレーニングリストに保存' : 'Save combo trial to Training list'}" aria-label="${replayLang() === 'jp' ? 'コンボトライアルをトレーニングリストに保存' : 'Save combo trial to Training list'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5v11"/><path d="M3.5 9v6"/><path d="M17.5 6.5v11"/><path d="M20.5 9v6"/><path d="M6.5 12h11"/></svg></button><button class="suggestbtn${sugg ? ' has' : ''}" data-suggest="${s.frame}" title="${sugg ? 'View suggested combo' : 'Suggest a combo'}" aria-label="${sugg ? 'View suggested combo' : 'Suggest a combo'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.8.7 1 1.5 1 2.5h6c0-1 .2-1.8 1-2.5A6 6 0 0 0 12 3z"/></svg></button>${reg ? '<button class="addbtn in" disabled title="In combo list" aria-label="In combo list">✓</button>' : `<button class="addbtn" data-add-combo="${s.frame}" title="Add to combo list" aria-label="Add to combo list">+</button>`}</span>${chips ? `<span class="cchips">${chips}</span>` : ''}</div>`;
        }).join('') || `<div class="cempty">${replayLang() === 'jp' ? 'この範囲にコンボがありません' : 'No true combos in this scope'}</div>`;
      }
      const totalDmg = seqs.reduce((a, s) => a + s.damage, 0);
      const charName = escapeHtml(locChar(r.players[side].name));
      const attCount = r.attempts.filter(a => a.side === side && inScopeRound(a.round)).length;
      const moveCount = new Set(r.attempts.filter(a => a.side === side && inScopeRound(a.round)).map(a => openerName(r, side, a.seqFrame ?? a.frame, a.name))).size;
      const comboCount = seqs.filter(s => s.combo).length, comboDmg = seqs.filter(s => s.combo).reduce((a, s) => a + s.damage, 0);
      const jpB = replayLang() === 'jp';
      const summary = tab === 'dealt' ? (jpB ? `<span>始動技</span><span class="ctotal">与ダメ <b>${totalDmg.toLocaleString()}</b> · 始動 ${seqs.length} 種</span>` : `<span>Opening move</span><span class="ctotal"><b>${totalDmg.toLocaleString()}</b> dealt · ${seqs.length} opening${seqs.length === 1 ? '' : 's'}</span>`)
        : tab === 'usage' ? (jpB ? `<span>技の使用</span><span class="ctotal">試行 <b>${attCount}</b> 回 · ${moveCount} 技中トップ ${Math.min(10, moveCount)}</span>` : `<span>Move attempts</span><span class="ctotal"><b>${attCount}</b> attempt${attCount === 1 ? '' : 's'} · top ${Math.min(10, moveCount)} of ${moveCount} move${moveCount === 1 ? '' : 's'}</span>`)
          : tab === 'whiffs' ? (() => { const ws = r.attempts.filter(a => a.side === side && a.outcome === 'whiff' && inScopeRound(a.round)); const kinds = {}; for (const a of ws) { const wr = whiffReasonOf(r, side, a); if (wr) kinds[wr.kind] = (kinds[wr.kind] || 0) + 1; } const jp = replayLang() === 'jp'; const parts = [['short', jp ? '距離不足' : 'short'], ['ymiss', jp ? '高度不一致' : 'y-miss'], ['invuln', jp ? '無敵/ダウン中' : 'invuln/down'], ['overlap', jp ? '重なりあり？' : 'overlap?']].filter(([k]) => kinds[k]).map(([k, l]) => jp ? l + ' ' + kinds[k] : l + ' ' + kinds[k]); return jp ? `<span>空振りした技</span><span class="ctotal">試行<b>${attCount}</b> · 空振り<b>${ws.length}</b>${parts.length ? ' · ' + parts.join(' · ') : ''}</span>` : `<span>Whiffed moves</span><span class="ctotal">attempts <b>${attCount}</b> · whiffs <b>${ws.length}</b>${parts.length ? ' · ' + parts.join(' · ') : ''}</span>`; })()
            : tab === 'gaps' ? (() => { const gs = (sideStats(r, side).gapList || []).filter(g => !g.taken); const missed = gs.filter(g => !g.slow).length, slow = gs.length - missed; return jpB ? `<span>連携の隙間</span><span class="ctotal">割り込みミス<b>${missed}</b> · 遅い<b>${slow}</b></span>` : `<span>Blockstring gaps</span><span class="ctotal">missed <b>${missed}</b> · slow <b>${slow}</b></span>`; })()
            : (jpB ? `<span>コンボ</span><span class="ctotal"><b>${comboDmg.toLocaleString()}</b> · ${comboCount} コンボ</span>` : `<span>True combos</span><span class="ctotal"><b>${comboDmg.toLocaleString()}</b> · ${comboCount} combo${comboCount === 1 ? '' : 's'}</span>`);
      el.innerHTML = `<div class="bp-head"><h3 class="p${side + 1}">${escapeHtml(locCharU(r.players[side].name))}</h3><div class="bp-tabs" role="tablist">${['dealt', 'usage', 'whiffs', 'gaps', 'combos'].map(t => `<button data-tab="${t}" role="tab" aria-selected="${tab === t}" aria-label="${charName} ${t === 'dealt' ? 'damage dealt' : t === 'usage' ? 'move usage' : t === 'whiffs' ? 'whiffed moves' : t === 'gaps' ? 'blockstring gaps' : 'combos'}" title="${t === 'dealt' ? `Damage ${charName} dealt, by opening move` : t === 'usage' ? `${charName} move attempts and outcomes` : t === 'whiffs' ? `${charName} whiffed moves and punishes taken` : t === 'gaps' ? `${charName} missed/slow blockstring gaps` : `${charName} true combos`}" class="${tab === t ? 'active' : ''}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div></div><div class="bp-summary">${summary}</div><div class="bp-list" role="tabpanel" aria-label="${charName} ${tab}">${body}</div>`;
      { const list = el.querySelector('.bp-list'); if (list) list.scrollTop = state._bpReset === side ? 0 : savedScroll; if (state._bpReset === side) state._bpReset = null; }
      updateBottomCurrent();
      el.querySelectorAll('[data-tab]').forEach(b => {
        b.onclick = () => { state.tabs[side] = b.dataset.tab; state._bpReset = side; renderBottom(r); };
        b.onkeydown = e => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault();
          const tabs = ['dealt', 'usage', 'whiffs', 'gaps', 'combos'], i = tabs.indexOf(state.tabs[side]);
          const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
          state.tabs[side] = next; state._bpReset = side; renderBottom(r);
          document.querySelector(`#panel-p${side + 1} [data-tab="${next}"]`)?.focus();
        };
      });
      el.querySelectorAll('[data-bottom-cmt]').forEach(b => b.onclick = e => {
        e.stopPropagation(); const rect = b.getBoundingClientRect();
        openComment(rect.left - 280, rect.bottom + 8, { category: b.dataset.bottomCmt, label: b.dataset.bottomLabel, legacy: b.dataset.bottomLabel, frame: state.frame, round: r.rows[state.frame].round + 1 });
      });
      el.querySelectorAll('[data-expand]').forEach(row => row.onclick = e => { if (e.target.closest('[data-frame],[data-bottom-cmt]')) return; const k = row.dataset.expand; state.expanded[k] = !state.expanded[k]; renderBottom(r); });
      el.querySelectorAll('[data-frame]').forEach(b => b.onclick = e => { if (e.target.closest('[data-add-combo],[data-suggest],[data-export-trial],[data-whiff-drill],[data-gap-drill]')) return; e.stopPropagation(); setFrame(Number(b.dataset.frame)); });
      el.querySelectorAll('[data-add-combo]').forEach(b => b.onclick = e => {
        e.stopPropagation();
        const s = r.sequences.find(x => x.side === side && x.frame === Number(b.dataset.addCombo));
        if (s && registerCombo(r, side, s)) toast('Combo added to Lab Monster list'); renderBottom(r);
      });
      el.querySelectorAll('[data-suggest]').forEach(b => b.onclick = e => { e.stopPropagation(); const s = r.sequences.find(x => x.side === side && x.frame === Number(b.dataset.suggest)); if (s) openSuggestModal(r, side, s); });
      el.querySelectorAll('[data-export-trial]').forEach(b => b.onclick = e => { e.stopPropagation(); const s = r.sequences.find(x => x.side === side && x.frame === Number(b.dataset.exportTrial)); if (s) exportModsuiteTrial(r, side, s); });
      el.querySelectorAll('[data-whiff-drill]').forEach(b => b.onclick = e => { e.stopPropagation(); const [f, en] = b.dataset.whiffDrill.split(':').map(Number); exportModsuiteDrill(r, side, f - 60, en + 15, 'whiff punish', f); });
      el.querySelectorAll('[data-gap-drill]').forEach(b => b.onclick = e => { e.stopPropagation(); const f = Number(b.dataset.gapDrill); exportModsuiteDrill(r, 1 - side, f - 195, f + 45, 'interrupt', f); });
      el.oncontextmenu = e => {
        e.preventDefault();
        const rowEl = e.target.closest('.seq-row');
        if (tab !== 'combos' && rowEl && rowEl.dataset.expand) {
          const mv = rowEl.dataset.expand.split(':').slice(1).join(':');
          categoryCommentMenu(e, `dmg:p${side + 1}:${tab}:${mv}`, `${mv} · ${r.players[side].name} ${tab}`); return;
        }
        if (tab === 'combos' && rowEl && rowEl.dataset.frame) {
          const s = r.sequences.find(x => x.side === side && x.frame === Number(rowEl.dataset.frame));
          if (s) {
            showCtxMenu(e.clientX, e.clientY, [
              ['Add comment', () => openComment(e.clientX, e.clientY, { frame: s.frame, round: s.round })],
              ['Suggest combo', () => openSuggestModal(r, side, s)],
              ['Save trial to Training list', () => exportModsuiteTrial(r, side, s)]]); return;
          }
        }
        const items = [['Add comment', () => openComment(e.clientX, e.clientY, { frame: state.frame, round: r.rows[state.frame].round + 1 })]];
        if (tab === 'combos') items.push(['Suggest combo', () => { const s = [...r.sequences].reverse().find(x => x.side === side && x.combo && state.frame >= x.frame - 30 && state.frame <= x.endFrame + 30) || r.sequences.find(x => x.side === side && x.combo && inScopeRound(x.round)); if (s) openSuggestModal(r, side, s); else toast('No combo in scope to suggest on'); }]); showCtxMenu(e.clientX, e.clientY, items);
      };
    }
    applyI18n();
  }


  /*Lab Monster combo list: localStorage sf6_combo_table_v3:<slug> = {combos:[row]}, row fields command/buttons/control_mode/combo_notes/... (combos.js defaultCombo).*/
  function comboListKey(side, r) { return 'sf6_combo_table_v3:' + charSlug(r.players[side].name); }
  function readComboList(side, r) {
    const slug = charSlug(r.players[side].name);
    const alts = [...new Set([slug, slug.replace('gouki_akuma', 'akuma'), slug.replace('vega_mbison', 'mbison'),
      slug === 'yasmin' ? 'yasmine' : slug, slug === 'yasmine' ? 'yasmin' : slug])];
    for (const a of alts) {
      try {
        const d = JSON.parse(localStorage.getItem('sf6_combo_table_v3:' + a) || 'null');
        if (d && Array.isArray(d.combos) && d.combos.some(c => String(c.command || '').trim())) return d.combos;
      } catch { }
    }
    return [];
  }
  const normCommand = c => String(c || '').toUpperCase().replace(/\s+/g, '').replace(/>>|>|▶|-/g, '>');
  function comboRegistered(r, side, notation) {
    const mode = r.players[side].commandType === 1 ? 'modern' : 'classic';
    return readComboList(side, r).some(c => normCommand(c.command) === normCommand(notation)
      && (!c.control_mode || String(c.control_mode).toLowerCase() === mode || c.control_mode === '両方'));
  }
  function registerCombo(r, side, s) {
    const notation = comboNotation(r, side, s); if (!notation) return false;
    if (comboRegistered(r, side, notation)) return true;
    const combos = readComboList(side, r);
    const row = {
      command: notation, buttons: notation,
      control_mode: r.players[side].commandType === 1 ? 'modern' : 'classic',
      combo_notes: `Replay ${r.id} · ${s.damage.toLocaleString()} dmg${s.punishCounter ? ' · PC' : s.counter ? ' · Counter' : ''}`,
      counter_type: s.punishCounter ? 'punish' : s.counter ? 'counter' : '', _manual: true
    };
    const blank = combos.findIndex(c => !String(c.command || '').trim() && !String(c.combo_notes || '').trim());
    if (blank >= 0) combos.splice(blank, 0, row); else combos.push(row, {});
    try { localStorage.setItem(comboListKey(side, r), JSON.stringify({ combos })); } catch (e) { toast('Combo save failed: ' + e.message, 6000); return false; }
    return true;
  }
  function comboNotation(r, side, s, opts) {
    const allSegs = actionSegments(r, side);
    const segs = allSegs.filter(x => x.end >= s.frame - 30 && x.frame <= s.endFrame && /^(ATK|SPA|SAA|CAA|THR|NGA|NGS|KK_|KILLSTEP)/.test(x.name) && !/STD|WAIT/.test(x.name));
    const hits = (s.hitList && s.hitList.length ? s.hitList.map(h => h.f) : s.hitFrames || [s.frame]);
    const parts = []; let prev = null;
    const me = side ? 'p2' : 'p1', modern = r.players[side].commandType === 1;
    /*Modern Auto (assist) button = btn_raw bit 512 (HK position); Auto+L/M/H press triggering a normal is an auto-combo step, not the manual normal (same action ID).*/
    const autoBtn = x => {
      if (!modern || !/^ATK_/.test(x.name)) return null;
      for (let f = Math.max(1, x.frame - 15); f <= Math.min(r.rows.length - 1, x.frame + 2); f++) {
        if (r.rows[f].round !== x.round - 1) continue;
        const b = r.rows[f][me].btn_raw || 0, pressed = b & ~(r.rows[f - 1][me].btn_raw || 0);
        if ((b & 512) && (pressed & (16 | 128 | 256))) return pressed & 16 ? 'L' : pressed & 128 ? 'M' : 'H';
      }
      return null;
    };
    const tokFor = x => {
      const ab = autoBtn(x); if (ab) return 'Auto ' + ab;
      /*SA phase segment (SAA_2_L) carries the hit; the token lives on the contiguous start segment (SAA_2 = 4HSP).*/
      let src = x;
      if (/^(SAA|CAA)_/.test(x.name)) { const i = allSegs.indexOf(x); for (let j = i - 1; j >= 0 && allSegs[j].end >= x.frame - 5; j--) if (/^(SAA|CAA)_/.test(allSegs[j].name)) src = allSegs[j]; }
      const id = r.rows[src.frame][me].action_id;
      /*Modern SA shortcut press (direction+button+SP, e.g. 4HSP) shows as pressed, like short-form specials.*/
      if (modern && /^(SAA|CAA)_/.test(src.name)) for (let f = Math.max(1, src.frame - 15); f <= Math.min(r.rows.length - 1, src.frame + 5); f++) { const b = r.rows[f][me].btn_raw || 0, pressed = b & ~(r.rows[f - 1][me].btn_raw || 0); if ((b & 32) && (b & (16 | 128 | 256)) && (pressed & (32 | 16 | 128 | 256))) { const d = inputNotation(r.rows[f][me], true)[0]; return (d === '5' ? '' : d) + (b & 256 ? 'H' : b & 128 ? 'M' : 'L') + 'SP'; } }
      let tok = moveToken(r, side, id, src.name, true) || displayName(x.name);
      /*SA token may be bare direction: use SA1/2/3 label.*/
      if (/^(SAA|CAA)/.test(x.name) && (!tok || /^(SA[123]|P|K|ANY|AUTO|[1-9])$/i.test(tok))) {
        const lv = saLevelAt(r, side, x.frame, x.name);
        tok = lv ? 'SA' + lv : null;
      }
      if (/^[1-9]$/.test(tok || '')) return null; // bare direction is never notation
      if (tok) tok = systemTokenForName(tok) || normalTokenForName(tok) || tok.replace(/^(SA[123]|CA)(\s.*)?$/, (w, g) => g === 'CA' ? 'SA3' : g);
      if (/^(LP|MP|HP|LK|MK|HK)$/.test(tok || '')) tok = '5' + tok; /*index bare-button token (Juri FUHAJIN_L = LK)*/
      if (/FUHA.*STORE|STORE.*FUHA/i.test(x.name)) return null;
      if (tok && inputMethodOf(r, side, x) === 'short') { for (let f = Math.max(1, x.frame - 12); f <= Math.min(r.rows.length - 1, x.frame + 1); f++) { if ((r.rows[f][me].btn_raw & 32) && !(r.rows[f - 1][me].btn_raw & 32)) { const d = inputNotation(r.rows[f][me], true)[0]; return (d === '5' ? '' : d) + 'SP'; } } }
      return tok;
    };
    /*Extension/target/auto-combo steps take '-' (follow-up input in succession), not '>' cancel.*/
    const extStep = (x, tok) => /_TC\d*(?:_|$)|Second|Third|Fourth|TUIKA|AUTO.*COMBO|FUNJIN|KILLSTEP_P/i.test(x.name)
      || (/^SPA_/.test(x.name) && /^[1-9]?(LP|MP|HP|LK|MK|HK|L|M|H|P|K|ANY)$/i.test(tok));
    /*Non-hit steps between hits (and before the opener): rush (CR mid-combo / DR or CR into opener) and MH stance/dash parents (Ken Quick Dash KK_*_FUNJIN, Ed Kill Step KILLSTEP_F) whose follow-up carries the hit.*/
    const midSteps = (fromF, toF) => {
      const out = [];
      for (const g of allSegs) {
        if (g.frame <= fromF || g.frame > toF || g.round !== s.round) continue;
        if (/ATK_CTA_RUSH|ATK_CTA_DASH/.test(g.name)) out.push({ tok: rushKindOf(r, side, g, allSegs) === 'Cancel Rush' ? 'CR' : 'DR', hf: g.frame, seg: g });
        else if (/^(KK_|KILLSTEP_F)/.test(g.name)) out.push({ tok: modern ? 'MH' : 'KK', hf: g.frame, seg: g });
      }
      return out;
    };
    for (const hf of hits) {
      let x = [...segs].reverse().find(g => g.frame <= hf && g.end >= hf - 45 && !/^(KK_|KILLSTEP_F)/.test(g.name));
      if (!x) x = segs.find(g => g.frame > hf && g.frame <= hf + 5);
      if (!x) continue;
      const tok = tokFor(x); if (!tok) continue;
      const last = parts[parts.length - 1];
      /*Multi-hit move: same segment hitting again is one step however long it runs; same token from a contiguous phase segment likewise. A repeat from a new segment (623H >> 623H) stays.*/
      if (last && last.seg && (last.seg === x || (last.tok === tok && (/^SA[123]$/.test(tok) || (x.frame <= last.seg.end + 5 && hf - last.hf < 45))))) { last.hf = hf; prev = { hf }; continue; }
      const vic = r.rows[Math.min(r.rows.length - 1, hf)][side ? 'p1' : 'p2'];
      const gap = prev ? hf - prev.hf : 0;
      /*>> = juggle/wait: victim airborne when the move starts, or a long hit gap. SA cancels and the first move after an SA stay > however long the cinematic/orb gap is.*/
      const saRelated = /^(SAA|CAA)/.test(x.name) || (last && last.seg && /^(SAA|CAA)/.test(last.seg.name));
      const airborne = (r.rows[x.frame][side ? 'p1' : 'p2'].y || 0) > 0.1;
      let sep = !parts.length ? '' : extStep(x, tok) ? ' - ' : (!saRelated && (airborne || gap > 45)) ? ' >> ' : ' > ';
      /*Rush/stance steps since the previous hit; before the opener, a raw DR ending into the opener segment counts too (DR > opener). A pre-opener CR cancelled a non-combo move into the opener: plain notation shows it after the opening hit (opener > CR > ...); display notation (opts.bracketPrecursor) shows a blocked precursor bracketed in execution order ([5MK] > CR > opener), matching the exported trial. Whiffed precursor keeps the plain form.*/
      const fromF = prev ? prev.hf : Math.max(0, x.frame - 75);
      let pendingCR = null;
      for (const m of midSteps(fromF, hf)) {
        if (parts.some(p => p.seg === m.seg)) continue;
        if (parts.length && parts[parts.length - 1].tok === m.tok) continue; /*one rush/stance step per hit gap*/
        if (!parts.length && m.seg.end < x.frame - 30) continue;
        if (!prev && m.tok === 'CR') {
          if (opts && opts.bracketPrecursor) {
            const idx = allSegs.indexOf(m.seg), g = idx > 0 ? allSegs[idx - 1] : null;
            const vicK = side ? 'p1' : 'p2';
            let blocked = false;
            if (g && g.round === s.round && g.end >= m.seg.frame - 2
                && r.rows[g.frame][vicK].hp === r.rows[g.end][vicK].hp)
              for (let f = g.frame; f <= g.end; f++) if ((r.rows[f][vicK].blockstun || 0) > 0) { blocked = true; break; }
            const preTok = blocked ? tokFor(g) : null;
            if (preTok) { parts.push({ tok: '[' + preTok + ']', hf: g.frame, sep: '', seg: g }, { ...m, sep: ' > ' }); continue; }
          }
          pendingCR = m; continue;
        }
        parts.push({ ...m, sep: !parts.length ? '' : (m.tok === 'MH' || m.tok === 'KK') && (r.rows[m.seg.frame][side ? 'p1' : 'p2'].y || 0) > 0.1 ? ' >> ' : ' > ' });
      }
      const lastTok = parts.length ? parts[parts.length - 1].tok : '';
      if (lastTok === 'MH' || lastTok === 'KK') sep = ' - ';
      else if (lastTok === 'CR' || lastTok === 'DR') sep = ' > ';
      parts.push({ tok, hf, sep, seg: x }); prev = { hf };
      if (pendingCR) parts.push({ ...pendingCR, sep: ' > ' });
      if (parts.length >= 12) break;
    }
    if (!parts.length) { // fallback: segment scan (starter-only sequences)
      for (const x of segs) {
        const tok = tokFor(x); if (!tok) continue;
        if (parts.length && parts[parts.length - 1].tok === tok) continue;
        parts.push({ tok, hf: x.frame, sep: !parts.length ? '' : extStep(x, tok) ? ' - ' : ' > ', seg: x });
        if (parts.length >= 12) break;
      }
    }
    return parts.length ? parts.map(p => p.sep + p.tok).join('') : (systemTokenForName(displayName(s.starter)) || displayName(s.starter) || '');
  }
  function comboNotationHtml(r, side, s) { return comboNotation(r, side, s, { bracketPrecursor: true }).split(/( >> | > | - )/).map(t => t.trim() === '-' ? `<span class="notation-icons sep-icon ext-sep"><img src="${ICON}arrow_3.png" alt="-" title="extension / target / auto combo"></span>` : />>|>/.test(t) ? `<span class="notation-icons sep-icon"><img src="${ICON}${t.trim() === '>>' ? 'arrow_double' : 'arrow_single'}.png" alt="${t.trim()}" title="${t.trim() === '>>' ? 'juggle / wait' : 'cancel'}"></span>` : (() => { const tk = t.trim(), br = tk.match(/^\[(.+)\]$/); const inner = br ? br[1] : tk; const h = notationHtml(inner.replace(/^Auto ([LMH])$/, 'AUTO$1'), r.players[side].commandType) || escapeHtml(locMoveName(inner, r)); return br ? '[' + h + ']' : h; })()).join(' '); }
  /*Drive/SA per sequence: each drop claimed once; neutral parry excluded, mid-combo parry included.*/  const seqCostCache = new WeakMap();
  function seqCostsOf(r, side) {
    let bySide = seqCostCache.get(r);
    if (!bySide) { bySide = [null, null]; seqCostCache.set(r, bySide); }
    if (bySide[side]) return bySide[side];
    const k = side ? 'p2' : 'p1', ok = side ? 'p1' : 'p2';
    const segs = actionSegments(r, side);
    const seqs = r.sequences.filter(q => q.side === side)
      .slice().sort((a, b) => a.frame - b.frame);
    const costs = new Map(seqs.map(q => [q, { drive: 0, sa: 0 }]));
    const claimed = new Set();
    for (const q of seqs) {
      const from = Math.max(1, q.frame - 60), to = Math.min(r.rows.length - 1, q.endFrame);
      for (let f = from; f <= to; f++) {
        if (claimed.has(f) || r.rows[f].round !== r.rows[q.frame].round) continue;
        const d = r.rows[f - 1][k].drive - r.rows[f][k].drive;
        const seg = segAtFrame(segs, f);
        if (d > 0 && !(r.rows[f][k].hitstun > 0) && !(r.rows[f][k].blockstun > 0) &&
          !((r.rows[f][ok].combo_cnt || 0) > 0 && (r.rows[f][k].combo_cnt || 0) === 0) &&
          !(seg && /^DPA_/.test(seg.name) &&
            !(f >= q.frame && (r.rows[f][k].combo_cnt || 0) > 0))) {
          costs.get(q).drive += d / 10000; claimed.add(f);
        }
        const sd = r.rows[f - 1][k].super - r.rows[f][k].super;
        if (sd >= 9000 && !claimed.has('sa' + f)) {
          costs.get(q).sa += Math.round(sd / 10000); claimed.add('sa' + f);
        }
      }
    }
    bySide[side] = costs; return costs;
  }
  function seqCost(r, side, s) {
    return seqCostsOf(r, side).get(s) || { drive: 0, sa: 0 };
  }
  function cornerEpisodes(r, defSide, roundsIn) {
    const dk = defSide ? 'p2' : 'p1', ak = defSide ? 'p1' : 'p2', eps = [];
    for (const rd of roundsIn) {
      let cur = null;
      for (let f = rd.fightStart; f <= rd.trigger; f++) {
        const me = r.rows[f][dk], opp = r.rows[f][ak];
        if (Math.abs(me.x) >= 7.6 && !cur) cur = { start: f, end: f, round: rd.n, esc: false, sw: false, dmg: 0 };
        if (cur) {
          cur.end = f;
          if (f > rd.fightStart) cur.dmg += Math.max(0, r.rows[f - 1][dk].hp - me.hp);
          const crossed = (me.x - opp.x) * (r.rows[cur.start][dk].x - r.rows[cur.start][ak].x) < 0;
          if (Math.abs(me.x) < 6 || crossed) { cur.esc = true; cur.sw = !!crossed; eps.push(cur); cur = null; }
        }
      }
      if (cur) eps.push(cur);
    }
    const merged = [];
    for (const e of eps) {
      const last = merged[merged.length - 1];
      if (last && last.round === e.round && e.start - last.end < 90) {
        last.end = e.end; last.dmg += e.dmg; last.esc = e.esc; last.sw = last.sw || e.sw;
      }
      else merged.push({ ...e });
    }
    return merged;
  }
  const sideStatsCache = new WeakMap();
  function sideStats(r, side, scope = state.scope) {
    let byKey = sideStatsCache.get(r);
    if (!byKey) { byKey = new Map(); sideStatsCache.set(r, byKey); }
    const key = side + '|' + scope + '|' + (frameIndex ? 1 : 0);
    if (byKey.has(key)) return byKey.get(key);
    const st = computeSideStats(r, side, scope);
    byKey.set(key, st); return st;
  }
  function computeSideStats(r, side, scope) {
    const inSc = round => inScopeRound(round, scope), roundsIn = scopeRounds(r, scope);
    const k = side ? 'p2' : 'p1', v = side ? 'p1' : 'p2', seqs = r.sequences.filter(s => s.side === side && inSc(s.round));
    const atts = r.attempts.filter(a => a.side === side && inSc(a.round));
    const allSegs = actionSegments(r, side), oppSegs = actionSegments(r, 1 - side);
    const segs = allSegs.filter(s => inSc(s.round));
    const count = re => segs.filter(s => re.test(s.name)).length;
    const frames = re => segs.filter(s => re.test(s.name)).map(s => s.frame);
    const nm = r.players[side].name;
    let driveUsed = 0, odSpend = 0, chip = 0, cornerTime = 0, carry = 0, cornerDmg = 0,
      whiteConv = 0, whiteMax = 0, whiteCashed = 0, driveDmg = 0, burnoutDmg = 0, gaugeWaste = 0, saWaste = 0;
    const chipFrames = [];
    for (const rd of roundsIn) {
      /*Burnout latch: drive hitting 0 latches burnout until the gauge refills to full (60000), per round. Damage taken while latched counts, even after drive starts recovering.*/
      let burnout = false, whiteEpisode = 0;
      /*The fight-start frame itself is time spent at max gauge (both players start full); the frame loop below starts at fightStart+1, so count that first frame explicitly.*/
      if (r.rows[rd.fightStart][k].drive >= 60000) gaugeWaste += 1 / 60;
      if (r.rows[rd.fightStart][k].super >= 30000) saWaste += 1 / 60;
      for (let f = rd.fightStart + 1; f <= rd.trigger; f++) {
        const me = r.rows[f][k], opp = r.rows[f][v], pme = r.rows[f - 1][k], popp = r.rows[f - 1][v];
        const seg = segAtFrame(allSegs, f), oppSeg = segAtFrame(oppSegs, f);
        const d = pme.drive - me.drive;
        /*Own-action spend incl. Drive Parry activation/drain; Drive lost in stun is damage taken, not spend.*/
        if (f < rd.trigger && d > 0 && !(me.hitstun > 0) && !(me.blockstun > 0) &&
          !((opp.combo_cnt || 0) > 0 && (me.combo_cnt || 0) === 0)) driveUsed += d;
        if (me.drive <= 0) burnout = true;
        if (burnout && me.drive >= 60000) burnout = false;
        const ownDrop = pme.hp - me.hp;
        if (burnout && ownDrop > 0) burnoutDmg += ownDrop;
        const w = clockWeight(r, f);
        /*At-max waste excludes hitstun: a player being comboed cannot spend, so that time is not a resource decision (takebe 2026-12-20).*/
        if (!(me.hitstun > 0)) {
          if (me.drive >= 60000) gaugeWaste += gaugeWeight(r, f);
          if (me.super >= 30000) saWaste += gaugeWeight(r, f);
        }
        const w0 = Math.max(0, (popp.heal_new ?? popp.hp) - popp.hp);
        const w1 = Math.max(0, (opp.heal_new ?? opp.hp) - opp.hp);
        if (w1 > w0) { whiteMax += w1 - w0; whiteEpisode += w1 - w0; }
        if (Math.abs(opp.x) >= 7.6) cornerTime += w;
        const drop = popp.hp - opp.hp;
        /*Chip is real HP damage on block. A parried hit grows the white pool instead (heal_new holds) — that part is white damage, not chip.*/
        if (drop > 0 && (opp.blockstun || 0) > 0 && !(opp.hitstun > 0)) {
          const healDrop = Math.max(0, (popp.heal_new ?? popp.hp) - (opp.heal_new ?? opp.hp));
          const real = Math.min(drop, healDrop);
          if (real > 0) { chip += real; chipFrames.push({ frame: f, note: nm + ' chip damage — ' + real + ' dmg' }); }
        }
        if ((opp.hitstun || 0) > 0 && (me.hitstun || 0) === 0)
          carry += Math.abs(opp.x - popp.x);
        /*Drive damage inflicted definition.*/
        const dd = popp.drive - opp.drive;
        if (dd > 0 && ((opp.blockstun || 0) > 0 || (opp.hitstun || 0) > 0) &&
          !(oppSeg && /^(ATK_CTA_RUSH|ATK_CTA_DASH|DPA_)/.test(oppSeg.name)))
          driveDmg += dd / 10000;
        /*White conversion: hit while pool up converts episode; % = cashed/created.*/
        if (drop > 0 && w0 > 0 && whiteEpisode > 0) {
          whiteConv += whiteEpisode;
          whiteCashed += Math.min(w0, whiteEpisode); whiteEpisode = 0;
        }
        if (w1 === 0) whiteEpisode = 0;
      }
    }
    /*Overdrive: a ~2-bar single drop attributed to the special active at (or starting just after) the drop, claimed once. 1-bar drops are not OD (Viper Hi Jump, DI, parry rush).*/
    for (const rd of roundsIn) for (let f = rd.fightStart + 1; f <= rd.trigger; f++) {
      const d = r.rows[f - 1][k].drive - r.rows[f][k].drive;
      if (d < 15000 || (r.rows[f][k].hitstun > 0) || (r.rows[f][k].blockstun > 0)) continue;
      const seg = segAtFrame(allSegs, f);
      const next = allSegs.find(g => g.frame > f && g.frame <= f + 5);
      const cand = (seg && /^SPA_/.test(seg.name)) ? seg : (next && /^SPA_/.test(next.name) ? next : null);
      if (!cand) continue;
      const prev = allSegs[allSegs.indexOf(cand) - 1];
      if (prev && /Hi_JUMP/.test(prev.name) && cand.frame - prev.frame <= 10) continue;
      odSpend += d;
    }
    const combos = seqs.filter(s => s.combo);
    const throwSegs = throwSegsOf(r, side).filter(g => inSc(g.round) &&
      roundsIn.some(rd => rd.n === g.round && g.frame >= rd.fightStart && g.frame <= rd.trigger));
    const throwHitSegs = throwSegs.filter(g => throwLanded(r, side, g));
    const throwsHit = throwHitSegs.length;
    const rushAll = rushSegsOf(r, side).filter(g => inSc(g.round));
    const rushFrames = rushAll.filter(g => g.kind === 'Drive Rush').map(g => g.frame);
    const cancelFrames = rushAll.filter(g => g.kind === 'Cancel Rush').map(g => g.frame);
    const driveRush = rushFrames.length, cancelRush = cancelFrames.length;
    const di = diSegsOf(r, side).filter(g => inSc(g.round))
      .map(g => ({ ...g, ...diOutcomeOf(r, side, g) }));
    const oppEps = cornerEpisodes(r, 1 - side, roundsIn); cornerDmg = oppEps.reduce((a, e) => a + e.dmg, 0);
    const oppCornerEp = oppEps.length;
    const oppStuns = oppSegs.filter(s => inSc(s.round) && /STUN/.test(s.name));
    const driveSeqs = seqs.map(s => ({ s, cost: seqCost(r, side, s).drive })).filter(x => x.cost > 0);
    const driveEff = driveSeqs.length ? Math.round(driveSeqs.reduce((a, x) => a + x.s.damage, 0) / driveSeqs.reduce((a, x) => a + x.cost, 0)) : '—';
    /*Anti-air: numerator only inside an opponent forward-jump episode, once per episode (never > denominator).*/
    const jumps = jumpEpisodesOf(r, 1 - side).filter(g => inSc(g.round));
    const aaOcc = jumps.map(ep => {
      const seq = seqs.find(q => q.round === ep.round && q.frame >= ep.frame && q.frame <= ep.end &&
        (r.rows[q.frame][v].y || 0) > 0.2 && (r.rows[q.frame][k].y || 0) <= 0.2);
      return {
        ...ep, seq: seq || null,
        note: r.players[1 - side].name + ' jump-in' + (seq ? ' — ' + nm + ' anti-airs it' : ' — not anti-aired')
      };
    });
    const aa = aaOcc.filter(x => x.seq).length;
    const oppAtts = r.attempts.filter(a => a.side === 1 - side && inSc(a.round));
    const ohSegs = frameIndex ? oppSegs.filter(x => inSc(x.round) && /^(ATK|SPA)/.test(x.name) && /High|中段|※\s*中(\s|$)/.test(frameRec(r, 1 - side, r.rows[x.frame][v].action_id)?.attribute || '')) : [];
    const ohDedup = []; for (const x of ohSegs) { const p = ohDedup[ohDedup.length - 1]; if (p && x.round === p.round && x.frame - p.frame < 45) { p.end = Math.max(p.end, x.end); continue; } ohDedup.push({ ...x }); }
    const ohFaced = ohDedup.map(x => {
      let blocked = false, hit = false;
      for (let f = x.frame; f <= Math.min(r.rows.length - 1, x.end + 25); f++) {
        if (r.rows[f].round + 1 !== x.round) break;
        if ((r.rows[f][k].blockstun || 0) > 0 && !(r.rows[f - 1][k].blockstun > 0)) blocked = true;
        if (r.rows[f - 1][k].hp > r.rows[f][k].hp && (r.rows[f][k].hitstun || 0) > 0) hit = true;
      }
      return { ...x, blocked, hit };
    }).filter(x => x.blocked || x.hit);
    const ohBlocked = ohFaced.filter(x => x.blocked && !x.hit);
    const diFaced = diSegsOf(r, 1 - side).filter(x => inSc(x.round));
    let diParried = 0, diJust = 0, diCounter = 0; const diParriedFrames = [], diJustFrames = [], diCounterFrames = [];
    const ownMerged = mergedActionSegments(r, side);
    for (const a of diFaced) {
      let kind = null;
      const hpDrop = (() => { for (let f = a.frame; f <= Math.min(r.rows.length - 1, a.end + 10); f++)if (r.rows[f - 1][k].hp > r.rows[f][k].hp) return true; return false; })();
      const wall = allSegs.some(x => /WALL_HIT|WALL_BND/.test(x.name) && x.frame >= a.frame && x.frame <= a.end + 30);
      if (!hpDrop && !wall && ownMerged.some((g, i) => isJustParrySeg(ownMerged, i, r, side) && g.frame >= a.frame - 5 && g.frame <= a.end)) kind = 'just';
      else if (!hpDrop && !wall && ownMerged.some(g => /^DPA_[HML]$/.test(g.name) && g.frame >= a.frame - 5 && g.frame <= a.end)) kind = 'parried';
      else if (ownMerged.some(g => g.name === 'ATK_CTA' && g.frame >= a.frame && g.frame <= a.end &&
        (allSegs.some(x => x.name === 'ATK_CTA_2' && x.frame >= g.frame && x.frame <= g.end + 40) ||
          r.sequences.some(q => q.side === side && q.round === a.round && q.frame >= g.frame && q.frame <= g.end + 60)))) kind = 'counter';
      if (kind === 'just') { diJust++; diJustFrames.push({ frame: a.frame, note: nm + ' perfect parries the Drive Impact' }); }
      else if (kind === 'parried') { diParried++; diParriedFrames.push({ frame: a.frame, note: nm + ' parries the Drive Impact' }); }
      else if (kind === 'counter') { diCounter++; diCounterFrames.push({ frame: a.frame, note: nm + ' counters the Drive Impact' }); }
    }
    const diDefFrames = [...diParriedFrames, ...diJustFrames, ...diCounterFrames]
      .sort((a, b) => a.frame - b.frame);
    const whiffList = combos.filter(q => q.punishCounter && oppAtts.some(a => a.outcome === 'whiff' && a.round === q.round && q.frame >= a.frame && q.frame <= a.end + 30
      && !stillActiveMultiPulse(r, 1 - side, a, q.frame)
      && !allSegs.some(x => /^DPA/.test(x.name) && oppAtts.some(p => p.name.split('_').slice(0, 2).join('_') === a.name.split('_').slice(0, 2).join('_') && p.frame >= a.frame - 120 && x.frame <= p.end && x.end >= p.frame))
      && !/BAS_TECH|GETUP|DOWN/.test(actionName(r.actions, side, r.rows[a.frame][k].action_id))
      && (() => { for (let f = a.frame; f <= Math.min(r.rows.length - 1, q.frame); f++)if ((r.rows[f][k].blockstun || 0) > 0) return false; return true; })()
      && (() => {
        const rec = frameRec(r, 1 - side, r.rows[a.frame][v].action_id);
        if (rec && rec.hitEnd != null) return q.frame > a.frame + rec.hitEnd;
        return q.frame >= a.end - 2;
      })()));
    /*Missed/slow punish best-guess criteria.*/
    const punishCands = oppAtts.filter(a => a.outcome === 'block' && inSc(a.round)).filter(a => {
      let rec = frameRec(r, 1 - side, r.rows[a.frame][v].action_id);
      const obOf = rc => { const m = rc && rc.entry ? String(rc.entry.on_block ?? rc.entry.block_adv ?? rc.entry.mmdk_on_block_adv ?? '').match(/[+-]?\d+/) : null; return m ? Number(m[0]) : NaN; };
      let ob = obOf(rec);
      if (Number.isNaN(ob)) { rec = frameRecByName(r, 1 - side, a.name); ob = obOf(rec); }
      if (!(ob <= -5)) return false;
      const row = r.rows[Math.min(a.end, r.rows.length - 1)];
      const dist = Math.abs(row[k].x - row[v].x);
      const maxDist = ob <= -12 ? 3.2 : ob <= -8 ? 2.4 : ob <= -6 ? 1.8 : 1.2;
      if (dist > maxDist) return false;
      if (r.sequences.some(q => q.side === side && q.round === a.round && q.frame >= a.frame && q.frame <= a.end + 45)) return false;
      a._missedOb = ob;
      a._punishTry = atts.find(x => x.round === a.round && x.frame >= a.frame && x.frame <= a.end + 45 && x.outcome !== 'hit') || null;
      a._tryPunished = !!(a._punishTry && r.sequences.some(q => q.side === 1 - side && q.round === a.round && (q.counter || q.punishCounter) && q.frame >= a._punishTry.frame && q.frame <= a._punishTry.end + 30));
      return true;
    });
    const missedPunishList = punishCands.filter(a => !a._punishTry);
    const slowPunishList = punishCands.filter(a => a._punishTry);
    /*Blockstring gaps v1: between two of my blockstun episodes in the same round, an actionable window of 5-60f where the opponent's next attempt starts. Taken = I started an attempt inside the window; missed = I stayed blocking/idle.*/
    const gapList = [];
    for (const rd of roundsIn) {
      const eps = []; let cur = null;
      for (let f = rd.fightStart; f <= rd.trigger; f++) {
        const bs = (r.rows[f][k].blockstun || 0) > 0;
        if (bs && !cur) cur = { start: f, end: f };
        if (cur && bs) cur.end = f;
        if (cur && !bs) { eps.push(cur); cur = null; }
      }
      if (cur) eps.push(cur);
      for (let i = 1; i < eps.length; i++) {
        const gapStart = eps[i - 1].end + 1, gapEnd = eps[i].start - 1, gap = gapEnd - gapStart + 1;
        if (gap < 4 || gap > 60) continue;
        const oppAtt = oppAtts.find(a => a.round === rd.n && a.frame >= gapStart - 30 && a.frame <= gapEnd);
        if (!oppAtt) continue;
        let oppRec = frameRec(r, 1 - side, r.rows[oppAtt.frame][v].action_id);
        if (!oppRec || !(oppRec.startup || oppRec.hitStart)) oppRec = frameRecByName(r, 1 - side, oppAtt.name) || oppRec;
        const oppStartup = oppRec ? (oppRec.startup || oppRec.hitStart) : null;
        const tryAtt0 = atts.find(a => a.round === rd.n && a.frame >= gapStart && a.frame <= gapEnd);
        if (!tryAtt0 && gap < 6 && !(oppStartup >= 12)) continue;
        const tryAtt = atts.find(a => a.round === rd.n && a.frame >= gapStart && a.frame <= gapEnd);
        const taken = !!(tryAtt && tryAtt.outcome === 'hit');
        const slow = !!(tryAtt && tryAtt.outcome !== 'hit');
        const trapped = !!(tryAtt && r.sequences.some(q => q.side === 1 - side && q.round === rd.n && (q.counter || q.punishCounter) && q.frame >= tryAtt.frame && q.frame <= tryAtt.end + 30));
        /*Pressure chain: opponent attempts that caused the preceding blockstun episode(s), walking back while episodes stay in one string (inter-episode window <=60f), capped at 2 preceding moves + the post-gap move. Same attempt causing two episodes (multi-hit) is listed once.*/
        const chain = [];
        for (let j = i - 1; j >= 0 && chain.length < 2; j--) {
          if (j < i - 1 && eps[j + 1].start - eps[j].end > 61) break;
          const prevAtt = [...oppAtts].reverse().find(a => a.round === rd.n && a.outcome === 'block' && a.frame <= eps[j].start && a.frame >= eps[j].start - 90);
          if (!prevAtt) break;
          if (chain.some(c => c.frame === prevAtt.frame)) continue;
          chain.unshift({ move: prevAtt.display || prevAtt.name, frame: prevAtt.frame });
        }
        chain.push({ move: oppAtt.display || oppAtt.name, frame: oppAtt.frame, afterGap: true });
        gapList.push({ frame: gapStart, round: rd.n, gap, taken, slow, trapped, tryMove: tryAtt ? (tryAtt.display || tryAtt.name) : null, tryFrame: tryAtt ? tryAtt.frame : null, move: oppAtt.display || oppAtt.name, oppFrame: oppAtt.frame, chain });
      }
    }
    const mergedSegs = ownMerged;
    const parrySegs = parrySegsOf(r, side).filter(g => inSc(g.round));
    const drSegsAll = mergedSegs.filter(g => inSc(g.round) && g.name === 'ATK_CTA_4')
      .filter((g, i, list) => i === 0 || g.frame - list[i - 1].frame > 90);
    const drHitSegs = drSegsAll.filter(g => seqs.some(q => q.round === g.round && q.frame >= g.frame && q.frame <= g.end + 90));
    /*SA conversion: a spend converts when a sequence overlaps the spend window (combo started before the spend, SA inside it) or an install starts; each sequence claimed once, KO suffix only on the spend whose sequence KO'd.*/
    const saSpends = r.keyMoments.filter(m => /^SA[123]$/.test(m.tag) && m.side === side && inSc(m.round));
    const saClaimed = new Set(), saMatch = new Map();
    for (const m of saSpends) {
      const seq = seqs.find(q => !saClaimed.has(q) && q.round === m.round &&
        q.frame <= m.frame + 240 && m.frame <= q.endFrame + 30);
      if (seq) { saClaimed.add(seq); saMatch.set(m, seq); }
      else if (m.until && m.until - m.frame >= 60) saMatch.set(m, null);
    }
    const saHitSpends = saSpends.filter(m => saMatch.has(m));
    const saKO = saSpends.some(m => saMatch.get(m)?.ko);
    const justSegs = justParrySegsOf(r, side).filter(g => inSc(g.round));
    /*PP projectile: moving opponent projectile near parrier at parry frame.*/
    const justProj = justSegs.filter(s => {
      for (let f = Math.max(0, s.frame - 6); f <= Math.min(r.rows.length - 1, s.frame + 6); f++) {
        const me = r.rows[f][k];
        if ((r.rows[f].proj || []).some(p => p[0] === 1 - side &&
          (Math.abs(p[4] || 0) > 0.005 || Math.abs(p[5] || 0) > 0.005) &&
          Math.abs(p[2] - me.x) <= 1.6 && Math.abs((p[3] || 0) - (me.y || 0)) <= 2.2))
          return true;
      }
      return false;
    });
    const invReversal = invReversalsOf(r, side).filter(g => inSc(g.round));
    const stunSeqs = seqs.filter(x => /STUN/.test(actionName(r.actions, 1 - side, r.rows[x.frame][v].action_id)));
    return {
      seqs, atts, segs, count, frames, ohBlocked: frameIndex ? ohBlocked.length : null, ohFaced: frameIndex ? ohFaced.length : null, ohFrames: ohBlocked.map(a => ({ frame: a.frame, note: nm + ' blocks the overhead' })),
      diParried, diJust, diCounter, diDefFrames, diParriedFrames, diJustFrames, diCounterFrames, justStrike: justSegs.length - justProj.length, justProj: justProj.length,
      justStrikeFrames: justSegs.filter(s => !justProj.includes(s)).map(s => s.frame), justProjFrames: justProj.map(s => s.frame), damage: seqs.reduce((a, s) => a + s.damage, 0), combos,
      maxCombo: combos.reduce((a, s) => Math.max(a, s.damage), 0), avgCombo: combos.length ? Math.round(combos.reduce((a, s) => a + s.damage, 0) / combos.length) : 0,
      pc: combos.filter(s => s.punishCounter).length, counter: combos.filter(s => s.counter && !s.punishCounter).length,
      pcDmg: combos.filter(s => s.punishCounter).reduce((a, s) => a + s.damage, 0),
      whiffPunished: whiffList.length, whiffFrames: whiffList.map(q => ({ frame: q.frame, note: nm + ' punishes a whiff — ' + q.damage.toLocaleString() + ' dmg' })),
      missedPunish: missedPunishList.length, slowPunish: slowPunishList.length, slowPunishFrames: slowPunishList.map(a => ({ frame: a.frame, note: nm + (a._tryPunished ? ' punish attempt counterhit: ' : ' punish too slow/wrong: ') + (a._punishTry.display || a._punishTry.name) + ' vs blocked ' + (a.display || a.name) + ' (' + a._missedOb + ' on block)' })), gapList, gapsMissed: gapList.filter(g => !g.taken && !g.slow).length, gapsTaken: gapList.filter(g => g.taken).length, gapsSlow: gapList.filter(g => g.slow).length, gapFrames: gapList.filter(g => !g.taken).map(g => ({ frame: g.frame, note: g.slow ? nm + (g.trapped ? ' frame-trapped in the ' : ' too slow in the ') + g.gap + 'f gap: ' + g.tryMove + ' vs ' + g.move : nm + ' does not take the ' + g.gap + 'f gap before ' + g.move })), missedPunishFrames: missedPunishList.map(a => ({ frame: a.frame, note: nm + ' misses punish on blocked ' + (a.display || a.name) + ' (' + a._missedOb + ' on block)' })),
      driveRush, cancelRush, rushFrames, cancelFrames, throwFrames: throwSegs.map(s => s.frame), jumpFrames: jumps.map(s => s.frame), jumpEpisodes: jumps, aaOcc, diHit: di.filter(a => a.outcome === 'hit').length, diAtt: di.length,
      diPc: di.filter(a => r.sequences.some(x => x.side === side && x.punishCounter && x.round === a.round && x.frame >= a.frame && x.frame <= a.end + 45)).length,
      diBlocked: di.filter(a => a.outcome === 'block').length,
      diWall: di.filter(a => oppSegs.some(x => /WALL_HIT|WALL_BND/.test(x.name) && x.frame >= a.frame && x.frame <= a.end + 60)).length,
      diDmg: di.reduce((a, x) => a + x.damage, 0), throwsHit, throwsAtt: throwSegs.length,
      aa, aaOpp: jumps.length, cornerSec: (() => { let n = 0; for (const rd of roundsIn) for (let f = rd.fightStart + 1; f <= rd.trigger; f++)if (Math.abs(r.rows[f][k].x) >= 7.6) n += clockWeight(r, f); return n; })(), oppCornerSec: cornerTime, carry, cornerDmg, chip, chipFrames, driveUsed: driveUsed / 10000,
      parry: parrySegs.length, parryFrames: parrySegs.map(x => x.frame), justParry: justSegs.length,
      reversal: drSegsAll.length, reversalHit: drHitSegs.length, reversalFrames: drSegsAll.map(g => ({ frame: g.frame, note: nm + ' Drive Reversal ' + (drHitSegs.includes(g) ? 'connects' : 'whiffs') })), invReversal,
      throwEscape: count(/^NGE(_|$)/), throwEscapeFrames: frames(/^NGE(_|$)/), odBars: odSpend / 10000, driveEff, oppCornerEp, diFrames: di.map(a => a.frame),
      crossupSeqs: seqs.filter(x => { const a0 = r.rows[x.frame][k], v0 = r.rows[x.frame][v]; return a0.y > 0.2 && Math.sign(a0.x - v0.x) !== Math.sign((r.rows[Math.max(0, x.frame - 20)][k].x) - (r.rows[Math.max(0, x.frame - 20)][v].x)); }),
      get crossups() { return this.crossupSeqs.length; },
      whiteConv, whiteMax, whiteCashed, driveDmg, burnoutDmg, gaugeWaste, saWaste,
      cornerEscapes: (() => { const eps = cornerEpisodes(r, side, roundsIn); return { ep: eps.length, esc: eps.filter(e => e.esc).length, sw: eps.filter(e => e.sw).length }; })(),
      burnouts: r.keyMoments.filter(m => m.tag === 'BO' && m.side === side && inSc(m.round)).length,
      saDmg: (() => {
        let d = 0; for (const rd of roundsIn) for (let f = rd.fightStart + 1; f <= rd.trigger; f++) {
          if (/^(SAA|CAA)/.test(actionName(r.actions, side, r.rows[f][k].action_id)) || isInstalling(r, side, r.rows[f][k]))
            d += Math.max(0, r.rows[f - 1][v].hp - r.rows[f][v].hp);
        } return d;
      })(),
      saUses: saSpends.length, saHit: saHitSpends.length, saKO,
      saFrames: saSpends.map(m => ({ frame: m.frame, note: nm + ' ' + m.label + (m.until ? ' — install starts' : saMatch.has(m) ? ' — connects' : ' — whiffs') + (saMatch.get(m)?.ko ? ' — KO' : '') })),
      diPcFrames: di.filter(a => r.sequences.some(x => x.side === side && x.punishCounter && x.round === a.round && x.frame >= a.frame && x.frame <= a.end + 45)).map(a => ({ frame: a.frame, note: nm + ' Drive Impact punish counter' })),
      diBlockedFrames: di.filter(a => a.outcome === 'block').map(a => ({ frame: a.frame, note: nm + ' Drive Impact is blocked' })),
      diWallFrames: di.filter(a => oppSegs.some(x => /WALL_HIT|WALL_BND/.test(x.name) && x.frame >= a.frame && x.frame <= a.end + 60)).map(a => ({ frame: a.frame, note: nm + ' Drive Impact wall splat' })),
      diComboFrames: di.filter(a => a.outcome === 'hit').map(a => ({ frame: a.frame, note: nm + ' Drive Impact combo — ' + a.damage.toLocaleString() + ' dmg' })),
      diOcc: di.map(a => ({ frame: a.frame, note: nm + ' Drive Impact ' + (a.outcome === 'hit' ? 'connects' : a.outcome === 'block' ? 'is blocked' : 'whiffs') })),
      throwOcc: throwSegs.map(g => ({ frame: g.frame, note: nm + ' throw ' + (throwHitSegs.includes(g) ? 'lands' : 'whiffs') })),
      throwHitFrames: throwHitSegs.map(s => ({ frame: s.frame, note: nm + ' throw lands' })),
      cornerOcc: (() => { const eps = cornerEpisodes(r, side, roundsIn); return eps.map(e => ({ frame: e.start, note: nm + (e.esc ? ' escapes the corner' : ' is cornered (no escape)') })); })(),
      cornerSwitchFrames: cornerEpisodes(r, side, roundsIn).filter(e => e.sw).map(e => ({ frame: e.start, note: nm + ' corner side switch' })),
      invFrames: invReversal.map(a => ({ frame: a.frame, note: nm + ' invincible reversal ' + (a.outcome === 'hit' ? 'connects' : a.outcome === 'block' ? 'is blocked' : 'whiffs') })),
      stuns: oppStuns.length, stunFrames: oppStuns.map(s => ({ frame: s.frame, note: r.players[1 - side].name + ' is stunned' })),
      stunDmg: stunSeqs.reduce((a, x) => a + x.damage, 0),
      stunDmgFrames: stunSeqs.map(x => ({ frame: x.frame, note: nm + ' stun combo — ' + x.damage.toLocaleString() + ' dmg' }))
    };
  }
  const CHAR_TYPES = { 'Terry': ['projectile'], 'Dhalsim': ['projectile', 'teleport'], 'Sagat': ['projectile'], 'Ken': ['projectile'], 'Akuma': ['projectile', 'special-throws'], 'Arjun': ['projectile', 'stance', 'special-throws'], 'Alex': ['stance', 'special-throws'], 'Ingrid': ['projectile', 'atemi', 'stock'], 'Ed': ['projectile', 'sa2-combo'], 'Luke': ['timing', 'projectile'], 'Jamie': ['stock', 'sa2-install', 'special-throws'], 'Yasmin': ['stock', 'sa2-install', 'projectile'], 'Yasmine': ['stock', 'sa2-install', 'projectile'], 'Dee Jay': ['projectile', 'sa2-perfect'], 'Cammy': [], 'Chun-Li': ['projectile', 'stance'], 'Ryu': ['stock', 'projectile'], 'Guile': ['projectile', 'timing', 'sa2-install'], 'A.K.I.': ['poison', 'projectile', 'special-throws'], 'Rashid': ['projectile', 'sa2-pressure', 'wind'], 'Manon': ['stock', 'special-throws'], 'Kimberly': ['stock'], 'Marisa': ['special-throws', 'armor', 'atemi'], 'E. Honda': ['stock', 'sumo-step', 'special-throws', 'armor'], 'Honda': ['stock', 'sumo-step', 'special-throws', 'armor'], 'M. Bison': ['bomb'], 'Elena': ['heal'], 'Mai': ['projectile', 'stock'], 'Zangief': ['special-throws', 'armor', 'atemi'], 'C.Viper': ['projectile', 'atemi', 'sa1-install'], 'C. Viper': ['projectile', 'atemi', 'sa1-install'], 'JP': ['projectile', 'atemi', 'special-throws'], 'Lily': ['stock', 'special-throws'], 'Juri': ['stock', 'projectile', 'sa2-install'], 'Blanka': ['doll', 'special-throws', 'sa2-install'] };
  const specificsCache = new WeakMap();
  function specificsRows(r, side, scope = state.scope) {
    let byKey = specificsCache.get(r);
    if (!byKey) { byKey = new Map(); specificsCache.set(r, byKey); }
    const cacheKey = side + '|' + scope + '|' + (frameIndex ? 1 : 0);
    if (byKey.has(cacheKey)) return byKey.get(cacheKey);
    const rows = computeSpecificsRows(r, side, scope);
    byKey.set(cacheKey, rows); return rows;
  }
  function computeSpecificsRows(r, side, scope) {
    const name = r.players[side].name, types = CHAR_TYPES[name] || [], st = sideStats(r, side, scope), rows = [];
    const inSc = round => inScopeRound(round, scope);
    const k = side ? 'p2' : 'p1', v = side ? 'p1' : 'p2';
    const frac = (a, b) => b ? `${a}/${b} · ${Math.round(a / b * 100)}%` : '—';
    const inFight = f => scopeRounds(r, scope).some(rd => f >= rd.fightStart && f <= rd.trigger);
    const segs = st.segs.filter(s => inFight(s.frame));
    const clockSecs = (a, b) => { let t = 0; for (let f = a + 1; f <= b; f++)t += clockWeight(r, f); return t; };
    const att = (re, gap = 45) => {
      const out = []; for (const g of segs) {
        if (!re.test(g.name)) continue;
        const p = out[out.length - 1];
        /*Phase dedupe only: merge contiguous/overlapping phases, or phases within gap with no intervening differently-named segment. Two distinct attempts separated by another move are never merged just for being close.*/
        const intervening = p && segs.some(x => x.frame > p.end && x.frame < g.frame &&
          rpDisplayName(x.name) && rpDisplayName(x.name) !== rpDisplayName(g.name) &&
          !['Drive Rush', 'Drive Parry', 'Perfect Parry', 'Throw Escape', 'SA', 'Fuha store'].includes(rpDisplayName(x.name)));
        if (p && p.round === g.round && ((g.frame <= p.end + 2 && g.name === p.name) || (!intervening && g.frame - p.frame <= gap))) { p.end = Math.max(p.end, g.end); p.b = p.end; continue; }
        out.push({ ...g, a: g.frame, b: g.end, id: r.rows[g.frame][k].action_id, display: rpDisplayName(g.name) });
      } return out;
    };
    /*board damage rows: each sequence counted once however many attempt windows overlap (no per-window seqDmgIn summing)*/
    const uniqDmg = pred => st.seqs.filter(pred).reduce((x, q) => x + q.damage, 0);
    const allSegsSide = mergedActionSegments(r, side).map(s => ({
      ...s, a: s.frame, b: s.end,
      display: /^NG[AF]/.test(s.name) ? null : rpDisplayName(s.name)
    }));
    const segAt = f => {
      let lo = 0, hi = allSegsSide.length - 1, at = null;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (allSegsSide[mid].a <= f) { at = allSegsSide[mid]; lo = mid + 1; } else hi = mid - 1; } return at;
    };
    const belongsHere = (g, f) => {
      const at = segAt(f), gname = g.display ?? rpDisplayName(g.name);
      return !(at && at.a > g.frame && at.display && at.display !== gname &&
        !['Drive Rush', 'Drive Parry', 'Perfect Parry', 'Throw Escape', 'SA', 'Fuha store'].includes(at.display));
    };
    const outcomeOf = (g, win = 150) => {
      const gname = g.display ?? rpDisplayName(g.name);
      const seq = st.seqs.find(q => q.round === g.round && q.frame >= g.frame - 5 && q.frame <= g.end + win &&
        (belongsHere(g, q.frame) || (q.hitList || []).some(h => h.name === gname)))
        || st.seqs.find(q => q.round === g.round && (q.hitList || []).some(h => h.name === gname && h.f >= g.frame && h.f <= g.end + win));
      let blocked = false;
      if (!seq) for (let f = Math.max(1, g.frame); f < Math.min(r.rows.length, g.end + win); f++) {
        if ((r.rows[f][v].blockstun || 0) > 0 && !(r.rows[f - 1][v].blockstun > 0)) {
          if (belongsHere(g, f)) blocked = true; break;
        }
      }
      const punished = r.sequences.some(q => q.side === 1 - side && q.round === g.round && q.frame > g.frame + 10 && q.frame <= g.end + 90);
      return { seq, hit: !!seq, blocked, punished };
    };
    const tally = (list, win) => list.map(g => outcomeOf(g, win));
    const armorStats = list => {
      let absorbs = 0, through = 0, conversions = 0; const absorbSegs = [], convSegs = [];
      for (const g of list) {
        let took = 0, edge = false;
        for (let f = Math.max(1, g.frame); f <= Math.min(r.rows.length - 1, g.end); f++) {
          const d = r.rows[f - 1][k].hp - r.rows[f][k].hp; if (d >= 10) took += d;
          if (r.rows[f][k].sp_armor && !r.rows[f - 1][k].sp_armor) edge = true;        }
        if (edge && !took) took = 1;
        if (took) {
          absorbs++; through += took; absorbSegs.push(g);
          if (outcomeOf(g, 120).hit) { conversions++; convSegs.push(g); }
        }
      }
      return { absorbs, through, conversions, absorbSegs, convSegs };
    };
    const atemiStats = trigRe => {
      const triggered = att(trigRe, 90);
      const dmg = uniqDmg(q => triggered.some(g => q.frame >= g.frame - 30 && q.frame <= g.end + 150));
      return { triggered, dmg };
    };
    /*board motion patterns (verified vs Lab Monster Names + captures)*/
    const PROJ_PAT = {
      'Terry': /^SPA_SP0_/, 'Dhalsim': /^SPA_YOGA(FIRE|ARCH|BLAST|FRAME|COMET)/,
      'Sagat': /^SPA_TigerShot/, 'Ken': /^SPA_HADO(\(\d+\))?$/, 'Akuma': /^SPA_(GOHADO|ZANKU)/,
      'Arjun': /^SPA_236P_/, 'Ingrid': /^SPA_(236P|214P)/,
      'Ed': /^SPA_Psycho(Spark|Shoot)(\(\d+\))?$/, 'Luke': /^SPA_(HADO(\(\d+\))?$|SandBlast)/,
      'Yasmin': /^SPA_22P(\(\d+\))?$/, 'Yasmine': /^SPA_22P(\(\d+\))?$/, 'Dee Jay': /^SPA_1_Air[Ss]lasher_[MH]/,
      'Ryu': /^SPA_(HADO|HADOSHO)/, 'Guile': /^SPA_(SONICBOOM|Sonicblade)/,
      'A.K.I.': /^SPA_(Shien(Hou|Tui|Sen)|Jakeiko|Jatoben)/,
      'Rashid': /^SPA_WHIRLWINDSHOT_START$/, 'Mai': /^SPA_236P_/,
      'C.Viper': /^SPA_Seismo_(L|M|H|OD)/, 'C. Viper': /^SPA_Seismo_(L|M|H|OD)/,
      'JP': /^SPA_SP[13](\(\d+\))?$/, 'Chun-Li': /^SPA_KIKOUKEN(_EX|\(\d+\))?$/,
      'Juri': /^SPA_(FUHAJIN|SHIKKUSEN_(M|2|3)(\(\d+\))?$)/
    };
    const THROW_PAT = {
      'Akuma': [/^SPA_ASURA_NGS$/, /^SPA_ASURA_NGA/],
      'Arjun': [/^SPA_Throw_Grab(_OD)?$/, /^SPA_Throw_(START_ATK|[AB]_ATK)/],
      'Alex': [/^SPA_SP1_NGS/, /^SPA_SP[12](_OD)?_NGA/],
      'Jamie': [/^SPA5(_EX)?_NGS/, /^SPA5(_EX)?_NG[AB]/],
      'A.K.I.': [/^SPA_Akidako_Ganzigarame(_L)?$/, null],
      'Manon': [/^SPA_Lv\d_NGS/, /^SPA_Lv\d(\(\d+\))?$/],
      'Marisa': [/^SPA_Scutum_NGS$/, /^SPA_Scutum_NGA/],
      'E. Honda': [/^OICHO_Throw_NGS/, /^OICHO_Throw_(Ex_)?A/],
      'Honda': [/^OICHO_Throw_NGS/, /^OICHO_Throw_(Ex_)?A/],
      'Zangief': [/^SPA_(PILEDRIVER|SIBERIA|BORSCHT|SUPLEX).*_NGS/,
        /^SPA_(PILEDRIVER_([LMH]|EX)|SIBERIA(\(\d+\))?$|BORSCHT(\(\d+\))?$|SUPLEX(\(\d+\))?$)/],
      'JP': [/^SPA_SP6_(START|NGS)/, /^SPA_SP6_NGA/],
      'Lily': [/^SPA_TomahawkBuster(_Wind)?(_START)?$/, null],
      'Blanka': [/^SPA_WILDHUNT_START(\(\d+\))?$/, null]
    };
    const ARMOR_PAT = {
      'Alex': /^ATK_S_HP_MAX$/,
      'Marisa': /^SPA_(Gradius|Phalanx|Scutum_(START|Loop))/,
      'E. Honda': /^S_Headbutt_Ex(_AIR)?$/, 'Honda': /^S_Headbutt_Ex(_AIR)?$/,
      'Zangief': /^(ATK_5HP(_MAX)?$|SPA_SIBERIA_NGS_L)/
    };
    const ARMOR_IDS = { 'Zangief': [637, 638, 639, 918, 924, 925] };
    const ATEMI_PAT = {
      'Arjun': [/^SPA_22K_Start$/, /^SPA_22K_Parry$/],
      'Alex': [/^ATK_4MK$/, /^ATK_4MK_HAIMEN/],
      'Ingrid': [/^SPA_22P(\(\d+\))?$/, /^SPA_22P_DAGEKI/],
      'Marisa': [/^SPA_Scutum_START/, /^SPA_Scutum_[PK]/],
      'Zangief': [/^SPA_22HK_Idle/, /^SPA_22HK$/],
      'C.Viper': [/^SPA_Armor_Start/, /^SPA_Armor_kick/],
      'C. Viper': [/^SPA_Armor_Start/, /^SPA_Armor_kick/],
      'JP': [/^SPA_SP4_ATE/, /^SPA_SP4_OUT/]
    };
    const saSpends = []; for (const rd of scopeRounds(r, scope)) for (let f = rd.fightStart + 1; f <= rd.trigger; f++) {
      const d = r.rows[f - 1][k].super - r.rows[f][k].super; if (d >= 9000) saSpends.push({ frame: f, level: Math.round(d / 10000) });
    }
    for (const t of types) {
      if (t === 'projectile' && PROJ_PAT[name]) {
        const list = att(PROJ_PAT[name], name === 'Ed' || name === 'Juri' ? 5 : name === 'Guile' ? 40 : 60);
        const t2 = tally(list, 180);
        const hits = list.filter((g, x) => t2[x].hit), blocked = list.filter((g, x) => t2[x].blocked),
          pun = list.filter((g, x) => t2[x].punished && !t2[x].hit);
        rows.push(['PROJECTILE', [['Projectiles thrown', list.length, list.map(g => g.frame)],
        ['Projectile hits', frac(hits.length, list.length), hits.map(g => g.frame)],
        ['Projectile blocked', blocked.length, blocked.map(g => g.frame)],
        ['Punished throwing', pun.length, pun.map(g => g.frame)]]]);
      }
      if (t === 'teleport') {
        const tp = att(/^SPA_YOGATELEPORT(_AIR)?_(START|END)/, 60);
        const air = tp.filter(s => /_AIR_/.test(s.name));
        const ground = tp.filter(s => !/_AIR_/.test(s.name));
        const switched = tp.filter(s => {
          const a = r.rows[Math.max(0, s.frame - 1)], b = r.rows[Math.min(r.rows.length - 1, s.end)];
          return (a[k].x - a[v].x) * (b[k].x - b[v].x) < 0;
        });
        const oppSeqs = r.sequences.filter(q => q.side === 1 - side && inSc(q.round));
        const used = new Set(), conv = [], pun = []; let convDmg = 0;
        for (const g of tp) {
          const mine = st.seqs.find(q => !used.has(q) && q.frame >= g.frame && q.frame <= g.end + 90);
          const theirs = oppSeqs.find(q => q.frame >= g.frame && q.frame <= g.end + 60);
          if (mine && (!theirs || mine.frame <= theirs.frame)) { used.add(mine); conv.push(g); convDmg += mine.damage; }
          else if (theirs) pun.push(g);
        }
        rows.push(['TELEPORT', [['Teleports', tp.length, tp.map(s => s.frame)],
        ['Ground teleports', ground.length, ground.map(s => s.frame)], ['Air teleports', air.length, air.map(s => s.frame)],
        ['Teleport side switches', frac(switched.length, tp.length), switched.map(s => s.frame)],
        ['Teleport conversions', frac(conv.length, tp.length), conv.map(s => s.frame)],
        ['Teleport conversion damage', convDmg.toLocaleString(), conv.map(s => s.frame)],
        ['Punished teleporting', pun.length, pun.map(s => s.frame)]]]);
      }
      if (t === 'special-throws' && THROW_PAT[name]) {
        const [attRe, landRe] = THROW_PAT[name];
        const list = att(attRe, 60);
        const landed = landRe ? att(landRe, 180) : list.filter(g => outcomeOf(g, 90).hit);
        const throwSeqs = st.seqs.filter(q => landed.some(g =>
          (q.hitList || []).some(h => h.f >= g.frame - 30 && h.f <= g.end + 30)));
        const base = [['Special throw attempts', list.length, list.map(g => g.frame)],
        ['Special throws landed', frac(landed.length, list.length), landed.map(g => g.frame)]];
        if (name === 'Jamie') {
          const combos = throwSeqs.filter(q => q.hits >= 2);
          base.push(['Throw combos', frac(combos.length, landed.length), combos.map(q => q.frame)],
            ['Special throw combo damage', combos.reduce((a, q) => a + q.damage, 0).toLocaleString(), combos.map(q => q.frame)]);
        }
        else base.push(['Special throw damage',
          throwSeqs.reduce((a, q) => a + q.damage, 0).toLocaleString(), landed.map(g => g.frame)]);
        rows.push(['SPECIAL THROWS', base]);
      }
      if (t === 'armor' && ARMOR_PAT[name]) {
        const a = armorStats(att(ARMOR_PAT[name], 60)
          .filter(g => !ARMOR_IDS[name] || ARMOR_IDS[name].includes(g.id)));
        rows.push(['ARMOR', [['Armor absorbs', a.absorbs, a.absorbSegs.map(g => g.frame)],
        ['Damage through armor', a.through.toLocaleString(), a.absorbSegs.map(g => g.frame)],
        ['Armor conversions', frac(a.conversions, a.absorbs), a.convSegs.map(g => g.frame)]]]);
      }
      if (t === 'atemi' && ATEMI_PAT[name]) {
        const [attRe, trigRe] = ATEMI_PAT[name];
        const list = att(attRe, 90), trig = att(trigRe, 90);
        const dmg = uniqDmg(q => trig.some(g => q.frame >= g.frame - 30 && q.frame <= g.end + 150));
        rows.push(['ATEMI', [['Atemi attempts', list.length, list.map(g => g.frame)],
        ['Atemi triggered', frac(trig.length, list.length), trig.map(g => g.frame)],
        ['Atemi damage', dmg.toLocaleString(), trig.map(g => g.frame)]]]);
      }
      if (t === 'stance') {
        const re = name === 'Arjun' ? /^SPA_22K_/ : /^ATK_S_/;
        const list = segs.filter(s => re.test(s.name));
        let entries = 0, lastEnd = -999; const entrySegs = [];
        for (const s of list) { if (s.frame - lastEnd > 60) { entries++; entrySegs.push(s); } lastEnd = Math.max(lastEnd, s.end); }
        const atks = name === 'Arjun' ? att(/^SPA_22K_Attack$/, 60)
          : att(/^ATK_S_(LP|MP|HP|LK|MK|HK|DASH_ATTACK|NGS)(_|$)/, 30);
        const dmg = uniqDmg(q => atks.some(g => q.frame >= g.frame - 5 && q.frame <= g.end + 90));
        const base = [['Stance entries', entries, entrySegs.map(s => s.frame)],
        ['Time in stance', list.reduce((a, s) => a + clockSecs(s.frame, s.end), 0).toFixed(1) + 's', entrySegs.map(s => s.frame)],
        ['Stance attacks', atks.length, atks.map(g => g.frame)],
        ['Stance attack damage', dmg.toLocaleString(), atks.map(g => g.frame)]];
        if ((name === 'Arjun' || name === 'Alex') && ATEMI_PAT[name]) {
          const at = atemiStats(ATEMI_PAT[name][1]);
          base.push(['Atemi triggered', at.triggered.length, at.triggered.map(g => g.frame)],
            ['Atemi damage', at.dmg.toLocaleString(), at.triggered.map(g => g.frame)]);
          if (ARMOR_PAT[name]) {
            const ar = armorStats(att(ARMOR_PAT[name], 60));
            base.push(['Armor absorbs', ar.absorbs, ar.absorbSegs.map(g => g.frame)],
              ['Damage through armor', ar.through.toLocaleString(), ar.absorbSegs.map(g => g.frame)],
              ['Armor conversions', frac(ar.conversions, ar.absorbs), ar.convSegs.map(g => g.frame)]);
          }
        }
        rows.push(['STANCE', base]);
      }
      if (t === 'timing') {
        if (name === 'Guile') {
          const groupContig = list => {
            const out = [];
            for (const g of list) {
              const prev = out[out.length - 1];
              if (prev && g.frame <= prev.end + 2) { prev.end = g.end; prev.id = r.rows[g.frame][k].action_id; }
              else out.push({ ...g, id: r.rows[g.frame][k].action_id, display: rpDisplayName(g.name) });
            }
            return out;
          };
          const boom = groupContig(segs.filter(g => /^SPA_SONICBOOM(\(\d+\))?$/.test(g.name) && r.rows[g.frame][k].action_id >= 900 && r.rows[g.frame][k].action_id <= 906));
          const kick = groupContig(segs.filter(g => /^SPA_SOMERSAULT_Start(\(\d+\))?$/.test(g.name) && r.rows[g.frame][k].action_id >= 989 && r.rows[g.frame][k].action_id <= 995));
          const perfBoom = boom.filter(g => [901, 903, 905].includes(g.id));
          const perfKick = kick.filter(g => [990, 992, 994].includes(g.id));
          const perf = [...perfBoom, ...perfKick];
          const perfDmg = uniqDmg(q => perf.some(g => (q.hitList || []).some(h => h.name === g.display && h.f >= g.frame && h.f <= g.end + 180)));
          rows.push(['TIMING', [['Sonic Boom attempts', boom.length, boom.map(s => s.frame)],
          ['Perfect Sonic Boom', frac(perfBoom.length, boom.length), perfBoom.map(s => s.frame)],
          ['Somersault Kick attempts', kick.length, kick.map(s => s.frame)],
          ['Perfect Somersault Kick', frac(perfKick.length, kick.length), perfKick.map(s => s.frame)],
          ['Perfect damage', perfDmg.toLocaleString(), perf.map(s => s.frame)]]]);
        }
        else {
          const releases = att(/^SPA_MOROTE_[MH](\(\d+\))?$/, 30); const perfectSeqs = new Set();
          const allSide = actionSegments(r, side); let perfect = 0, perfectDmg = 0; const perfFrames = [];
          for (const g of releases) {
            const charge = [...allSide].reverse().find(x => x.end < g.frame && /^SPA_HADOSHO$/.test(x.name) && g.frame - x.end <= 5);
            const held = charge ? charge.end - charge.frame + 1 : 0;
            if (held >= 17 && held <= 21) {
              perfect++; perfFrames.push(g.frame);
              const o = outcomeOf(g, 90); if (o.seq && !perfectSeqs.has(o.seq)) { perfectSeqs.add(o.seq); perfectDmg += o.seq.damage; }
            }
          }
          rows.push(['TIMING', [['Flash Knuckle attempts', releases.length, releases.map(s => s.frame)],
          ['Perfect Flash Knuckle', frac(perfect, releases.length), perfFrames],
          ['Perfect damage', perfectDmg.toLocaleString(), perfFrames]]]);
        }
      }
      if (t === 'stock') {
        if (name === 'Juri') {
          let stock = 0, effective = 0; const storeAtts = att(/^SPA_FUHA(_S)?(\(\d+\))?$/, 45), relAtts = att(/^SPA_FUHAJIN/, 5);
          const effStores = [], releases = []; let curRound = -1;
          const events = [...storeAtts.map(s => ({ s, d: 1 })), ...relAtts.map(s => ({ s, d: -1 }))].sort((a, b) => a.s.frame - b.s.frame);
          for (const e of events) {
            const rd = r.rows[e.s.frame].round; if (rd !== curRound) { curRound = rd; stock = 0; }
            if (e.d > 0) { if (stock < 3) { stock++; effective++; effStores.push(e.s); } }
            /*Stock-gated: a release segment with no stock is the ungated follow-through phase of the previous release, not a new release (proof R1: third segment at stock 0).*/
            else if (stock > 0) { stock--; releases.push(e.s); }
          }
          const fuhaHits = st.seqs.flatMap(q => (q.hitList || []).filter(h => /Fuha release/.test(h.name)));
          const hitRel = releases.filter(g => fuhaHits.some(h => h.f >= g.frame && h.f <= g.end + 120));
          const dmg = fuhaHits.reduce((a, h) => a + h.dmg, 0);
          rows.push(['FUHA STOCK', [['Fuha stores', effective, effStores.map(s => s.frame)],
          ['Fuha releases', releases.length, releases.map(s => s.frame)],
          ['Fuha release damage', dmg.toLocaleString(), hitRel.map(s => s.frame)],
          ['Fuha conversion', releases.length ? `${hitRel.length}/${releases.length}` : '—', hitRel.map(s => s.frame)],
          ['Fuha unspent at round end', stock, []]]]);
        }
        else if (name === 'Jamie') {
          let drinks = 0, maxLv = 0, lv3 = 0; const frames = [];
          for (const rd of scopeRounds(r, scope)) for (let f = rd.fightStart; f <= rd.trigger; f++) {
            const lv = r.rows[f][k].style_no || 0;
            if (lv <= 4) {
              maxLv = Math.max(maxLv, lv); if (lv >= 3) lv3 += clockWeight(r, f);
              if (f > rd.fightStart && lv > (r.rows[f - 1][k].style_no || 0)) { drinks++; frames.push(f); }
            }
          }
          rows.push(['DRINK STOCK', [['Drinks', drinks, frames], ['Max drink level', maxLv, frames],
          ['Time at Lv3+', lv3.toFixed(1) + 's', frames]]]);
        }
        else if (name === 'Manon') {
          const gains = att(/^SPA_(Lv\d|04_Lv\d)(\(\d+\))?$/, 180);
          let maxLv = 0; for (const s of segs) { const m = s.name.match(/Lv(\d)/); if (m) maxLv = Math.max(maxLv, Number(m[1])); }
          rows.push(['MEDAL STOCK', [['Medals gained', gains.length, gains.map(s => s.frame)],
          ['Highest medal level', maxLv, gains.map(s => s.frame)]]]);
        }
        else if (name === 'Kimberly') {
          const thrown = att(/^SPA_SprayBomb_[LMH]/, 60), refills = att(/^SPA_SprayBomb_R/, 60);
          const t2 = tally(thrown, 300), conv = thrown.filter((g, x) => t2[x].hit);
          const canDmg = uniqDmg(q => t2.some(x => x.seq === q));
          rows.push(['CAN STOCK', [['Cans thrown', thrown.length, thrown.map(s => s.frame)],
          ['Can conversions', frac(conv.length, thrown.length), conv.map(s => s.frame)],
          ['Can damage', canDmg.toLocaleString(), conv.map(s => s.frame)],
          ['Can refills', refills.length, refills.map(s => s.frame)]]]);
        }
        else if (/Honda/.test(name)) {
          const charges = att(/^(ATK_22P|ATK_22K_[SU])/, 60);
          const powered = segs.filter(s => { const id = r.rows[s.frame][k].action_id; return id >= 936 && id <= 943; })
            .filter((g, x, list) => x === 0 || g.frame - list[x - 1].frame > 120);
          const pDmg = uniqDmg(q => powered.some(g => (q.hitList || []).some(h => h.f >= g.frame && h.f <= g.end + 120)));
          rows.push(['SUMO SPIRIT', [['Spirit charges', charges.length, charges.map(s => s.frame)],
          ['Powered Harite', powered.length, powered.map(s => s.frame)],
          ['Powered damage', pDmg.toLocaleString(), powered.map(s => s.frame)]]]);
        }
        else {
          const cfg = {
            'Ingrid': ['CREST STOCK', 'Crest charges', /^214P_L_(First|Second|Third|Fourth|MAX)/, 'Stock spends', g => /^SPA_214P_H_Stock[12]/.test(g.name)],
            'Yasmin': ['BAYANI STOCK', 'Bayani charges', /^SPA_22P(\(\d+\))?$/, 'Powered uses', g => /_SA2/.test(g.name)],
            'Yasmine': ['BAYANI STOCK', 'Bayani charges', /^SPA_22P(\(\d+\))?$/, 'Powered uses', g => /_SA2/.test(g.name)],
            'Ryu': ['FOCUS STOCK', 'Focus charges', /^SPA_KIAITAME$/, 'Powered uses', g => r.rows[g.frame][k].action_id >= 1052 && /^SPA_(HADO|HADOSHO)/.test(g.name)],
            'Mai': ['FLAME STOCK', 'Flame charges', /^SPA_8PP_START/, 'Powered uses', g => { const id = r.rows[g.frame][k].action_id; return (id >= 950 && id < 1000) || /POWERUP|PowerUp/.test(g.name); }],
            'Lily': ['WIND STOCK', 'Wind charges', /^SPA_CondorWind_START/, 'Powered uses', g => /_Wind/.test(g.name) && !/_END/.test(g.name)]
          }[name]
            || ['STOCK', 'Charges', /STORE|CHARGE/, 'Powered uses', g => /RELEASE/.test(g.name)];
          const charges = att(cfg[2], 60);
          const powered = segs.filter(g => cfg[4](g)).filter((g, x, list) => x === 0 || g.frame - list[x - 1].frame > 60)
            .map(g => ({ ...g, display: rpDisplayName(g.name) }));
          const pDmg = uniqDmg(q => powered.some(g => q.frame >= g.frame - 5 && q.frame <= g.end + 150 &&
            (q.starter === g.display || (q.hitList || []).some(h => h.name === g.display))));
          rows.push([cfg[0], [[cfg[1], charges.length, charges.map(s => s.frame)],
          [cfg[3], powered.length, powered.map(s => s.frame)],
          ['Powered damage', pDmg.toLocaleString(), powered.map(s => s.frame)]]]);
        }
      }
      if (t === 'sumo-step') {
        const uses = att(/^SPA_SUMOSTEP(_|$)/, 60);
        const stepSeqs = st.seqs.filter(q => uses.some(g => (q.hitList || []).some(h => h.f >= g.frame && h.f <= g.end + 180)));
        rows.push(['SUMO STEP', [['Sumo Step uses', uses.length, uses.map(s => s.frame)],
        ['Sumo Step conversions', frac(stepSeqs.length, uses.length), stepSeqs.map(q => q.frame)],
        ['Sumo Step damage', stepSeqs.reduce((a, q) => a + q.damage, 0).toLocaleString(), stepSeqs.map(q => q.frame)]]]);
      }
      if (t === 'doll') {
        const placed = att(/^SPA_BOMB(\(\d+\))?$/, 45), restocks = att(/^DEM_APPEAL_03(\(\d+\))?$/, 60);
        const chargeFrames = [], convFrames = [];
        for (const pl of placed) {
          let slot = null, prev = null, charged = false, contact = false, done = false;
          for (let f = pl.frame; f < r.rows.length && !done; f++) {
            if (r.rows[f].round !== r.rows[pl.frame].round) break;
            const dolls = (r.rows[f].proj || []).filter(p => p[0] === side);
            if (slot === null) { const d = dolls[0]; if (d) { slot = d[6]; prev = d; } continue; }
            const d = dolls.find(p => p[6] === slot);
            if (!d) { if (charged && contact) convFrames.push(f - 1); break; }
            const still = d[4] === 0 && d[5] === 0, wasStill = prev && prev[4] === 0 && prev[5] === 0;
            if (!charged && still && wasStill && prev && d[1] !== prev[1] &&
              actionSegments(r, side).some(x => /^SPA_ROLLING/.test(x.name) && x.frame <= f && x.end >= f)) {
              charged = true; chargeFrames.push(f);
            }
            if (charged && !still && ((r.rows[f][v].blockstun || 0) > 0 || (r.rows[f][v].hitstun || 0) > 0)) contact = true;
            if (charged && contact && prev && d[1] !== prev[1] && Math.abs(d[4]) >= 0.04 && Math.abs(prev[4]) < 0.04) {
              convFrames.push(f); done = true;
            }
            prev = d;
          }
        }
        const dollRows = [['Dolls placed', placed.length, placed.map(s => s.frame)],
        ['Doll charges', chargeFrames.length, chargeFrames],
        ['Doll conversions', placed.length ? `${convFrames.length}/${placed.length}` : '—', convFrames]];
        if (restocks.length) dollRows.push(['Doll restocks', restocks.length, restocks.map(s => s.frame)]);
        rows.push(['DOLL', dollRows]);
      }
      if (t === 'sa1-install' || t === 'sa2-install') {
        let frames = 0, dmg = 0, drive = 0, acts = 0, remaining = 0; const actFrames = [], spans = [];
        for (const rd of scopeRounds(r, scope)) {
          let start = null;
          for (let f = rd.fightStart; f <= rd.trigger + 1; f++) {
            const on = f <= rd.trigger && isInstalling(r, side, r.rows[f][k]);
            if (on && start === null) start = f;
            if (!on && start !== null) { if (f - start >= 90 && saSpends.some(x => x.frame >= start - 300 && x.frame <= start + 30)) spans.push([start, f - 1]); start = null; }
          }
        }
        for (const [a, b] of spans) {
          acts++; actFrames.push(a); frames += clockSecs(a, b);
          remaining = Math.max(remaining, (r.rows[b][k].style_timer || 0) / 60);
          for (let f = Math.max(1, a); f <= b; f++) {
            dmg += Math.max(0, r.rows[f - 1][v].hp - r.rows[f][v].hp);
            drive += Math.max(0, r.rows[f - 1][v].drive - r.rows[f][v].drive) / 10000;
          }
        }
        const base = [['Install activations', acts, actFrames],
        ['Install duration', acts ? frames.toFixed(1) + 's' : '—', actFrames],
        ['Install damage', acts ? dmg.toLocaleString() : '—', []],
        ['Install Drive damage', acts ? drive.toFixed(1) + ' bars' : '—', []]];
        if (/Viper/.test(name)) {
          const powered = att(/^SPA_(Seismo_[LMH]|Seismo_OD|THN_[LMH](_AD)?|Burning)/, 90).filter(s => spans.some(([a, b]) => s.frame >= a && s.frame <= b));
          base.push(['Powered specials', powered.length, powered.map(s => s.frame)],
            ['Drive saved', (powered.length * 2).toFixed(1) + ' bars', powered.map(s => s.frame)]);
        }
        if (name === 'Guile') {
          const breaks = att(/^SAA_2_SonicBreak/, 90);
          base.push(['Sonic Breaks', breaks.length, breaks.map(s => s.frame)]);
        }
        base.push(['Efficiency (damage/sec)', frames ? Math.round(dmg / frames) : '—', []],
          ['Efficiency (Drive/sec)', frames ? (drive / frames).toFixed(2) + ' bars/s' : '—', []],
          ['Install unused at round end', acts ? remaining.toFixed(1) + 's' : '—', []]);
        rows.push([t === 'sa1-install' ? 'SA1 INSTALL' : name === 'Juri' ? 'SA2 INSTALL (FSE)' : 'SA2 INSTALL', base]);
      }
      if (t === 'poison') {
        let apps = 0, dot = 0, up = 0, dmgWhile = 0; const frames = [];
        for (let f = 1; f < r.rows.length; f++) {
          if (!inFight(f)) continue;
          const t0 = r.rows[f - 1][v].poison_timer || 0, t1 = r.rows[f][v].poison_timer || 0;
          if (t0 === 0 && t1 > 0) { apps++; frames.push(f); }
          if (t1 > 0) { up += clockWeight(r, f); const d = r.rows[f - 1][v].hp - r.rows[f][v].hp; if (d > 0 && d < 10) dot += d; }
        }
        dmgWhile = st.seqs.filter(q => (r.rows[q.frame][v].poison_timer || 0) > 0).reduce((a, q) => a + q.damage, 0);
        rows.push(['POISON', [['Poison applications', apps, frames], ['Poison uptime', up.toFixed(1) + 's', frames],
        ['Poison DOT damage', dot.toLocaleString(), []], ['Damage while poisoned', dmgWhile.toLocaleString(), frames]]]);
      }
      if (t === 'bomb') {
        let apps = 0, up = 0; const frames = [], ends = [];
        for (let f = 1; f < r.rows.length; f++) {
          if (!inFight(f)) continue;
          const t0 = r.rows[f - 1][v].poison_timer || 0, t1 = r.rows[f][v].poison_timer || 0;
          if (t0 === 0 && t1 > 0) { apps++; frames.push(f); } if (t0 > 0 && t1 === 0) ends.push(f); if (t1 > 0) up += clockWeight(r, f);
        }
        const det = ends.filter(f => {
          for (let g = Math.max(1, f - 10); g <= Math.min(r.rows.length - 1, f + 30); g++)
            if (r.rows[g - 1][v].hp - r.rows[g][v].hp >= 100) return true; return false;
        });
        const conv = det.filter(f => segs.some(s => /^SPA_(BACKFIST_COMBO|PSYCHO_CRUSHER|DOUBLE_KNEEPRESS|HEADPRESS|SOMERSAULT_SKULL_DRIVER)/.test(s.name) && s.frame <= f + 30 && s.end >= f - 30));
        const combos = st.seqs.filter(q => q.hits >= 2 && det.some(f => (q.hitList || []).some(h => Math.abs(h.f - f) <= 2)));
        const bombDmg = det.reduce((a, f) => {
          let d = 0;
          for (let g = Math.max(1, f - 10); g <= Math.min(r.rows.length - 1, f + 30); g++)
            d = Math.max(d, r.rows[g - 1][v].hp - r.rows[g][v].hp); return a + Math.max(0, d);
        }, 0);
        rows.push(['BOMB', [['Bombs planted', apps, frames], ['Bomb uptime', up.toFixed(1) + 's', frames],
        ['Bomb conversions', frac(conv.length, apps), conv],
        ['Bomb damage', bombDmg.toLocaleString(), det],
        ['Bomb combos', combos.length, combos.map(q => q.frame)],
        ['Bomb combo damage', combos.reduce((a, q) => a + q.damage, 0).toLocaleString(), combos.map(q => q.frame)]]]);
      }
      if (t === 'heal') {
        let healed = 0, healFrames = 0, taken = 0; const uses = saSpends.filter(x => x.level === 2);
        for (const rd of scopeRounds(r, scope)) for (let f = rd.fightStart + 1; f <= rd.trigger; f++) {
          const d = r.rows[f][k].hp - r.rows[f - 1][k].hp; if (d > 0) { healed += d; healFrames += clockWeight(r, f); }
        }
        for (const g of segs.filter(s => /SAA_02_HEAL/.test(s.name)))
          for (let f = g.frame; f <= Math.min(r.rows.length - 1, g.end + 120); f++)taken += Math.max(0, r.rows[f - 1][k].hp - r.rows[f][k].hp);
        rows.push(['HEAL', [['SA2 heal activations', uses.length, uses.map(x => x.frame)],
        ['HP healed', healed.toLocaleString(), uses.map(x => x.frame)],
        ['Heal duration', healFrames.toFixed(1) + 's', uses.map(x => x.frame)],
        ['Damage taken while healing', taken.toLocaleString(), uses.map(x => x.frame)]]]);
      }
      if (t === 'sa2-combo') {
        const uses = saSpends.filter(x => x.level === 2);
        const combos = st.combos.filter(q => uses.some(u => r.rows[u.frame].round + 1 === q.round && q.endFrame >= u.frame - 30 && q.frame <= u.frame + 900));
        rows.push(['SA2 COMBOS', [['SA2 activations', uses.length, uses.map(x => x.frame)],
        ['SA2 combos', combos.length, combos.map(q => q.frame)],
        ['SA2 combo damage', combos.reduce((a, q) => a + q.damage, 0).toLocaleString(), combos.map(q => q.frame)],
        ['Max SA2 combo', combos.length ? Math.max(...combos.map(q => q.damage)).toLocaleString() : '—', combos.map(q => q.frame)]]]);
      }
      if (t === 'sa2-pressure') {
        const uses = saSpends.filter(x => x.level === 2);        let dmg = 0, drive = 0; const powered = [];
        const seenF = new Set();
        for (const u of uses) {
          for (let f = u.frame; f <= Math.min(r.rows.length - 1, u.frame + 540); f++) {
            if (r.rows[f].round !== r.rows[u.frame].round || seenF.has(f)) continue; seenF.add(f);
            if (f > u.frame) {
              dmg += Math.max(0, r.rows[f - 1][v].hp - r.rows[f][v].hp);
              if ((r.rows[f][v].hitstun || 0) > 0 || (r.rows[f][v].blockstun || 0) > 0)
                drive += Math.max(0, r.rows[f - 1][v].drive - r.rows[f][v].drive) / 10000;
            }
          }        }
        for (const g of att(/^SPA_(ARABIAN_CYCLONE|TEMPEST_MOON)/, 60))
          if (uses.some(u => g.frame >= u.frame && g.frame <= u.frame + 540)) powered.push(g);
        rows.push(['SA2 PRESSURE', [['SA2 activations', uses.length, uses.map(x => x.frame)],
        ['Damage during SA2', dmg.toLocaleString(), uses.map(x => x.frame)],
        ['Drive damage during SA2', drive.toFixed(1) + ' bars', uses.map(x => x.frame)],
        ['Powered wind uses', powered.length, powered.map(s => s.frame)]]]);
      }
      if (t === 'sa2-perfect') {
        const uses = saSpends.filter(x => x.level === 2);
        const perf = segs.filter(s => [1218, 1229].includes(r.rows[s.frame][k].action_id) && uses.some(u => s.frame >= u.frame - 30 && s.frame <= u.frame + 600));
        const seqsIn = st.seqs.filter(q => uses.some(u => r.rows[u.frame].round + 1 === q.round && q.frame >= u.frame && q.frame <= u.frame + 900));
        rows.push(['SA2 PERFECT', [['SA2 activations', uses.length, uses.map(x => x.frame)],
        ['SA2 max hits', seqsIn.length ? Math.max(...seqsIn.map(q => q.hits)) : 0, uses.map(x => x.frame)],
        ['SA2 damage', seqsIn.reduce((a, q) => a + q.damage, 0).toLocaleString(), uses.map(x => x.frame)],
        ['Perfect SA2 rate', frac(perf.length, uses.length), perf.map(s => s.frame)]]]);
      }
      if (t === 'wind') {
        const cyc = att(/^SPA_ARABIAN_CYCLONE/, 60), moon = att(/^SPA_TEMPEST_MOON/, 60);
        const all = [...cyc, ...moon];
        rows.push(['WIND', [['Arabian Cyclone uses', cyc.length, cyc.map(s => s.frame)],
        ['Tempest Moon uses', moon.length, moon.map(s => s.frame)],
        ['Wind damage', uniqDmg(q => all.some(g => q.frame >= g.frame - 5 && q.frame <= g.end + 180)).toLocaleString(), all.map(s => s.frame)]]]);
      }
    }

    /*Occurrence objects {frame,note} for board-registered labels only; every other row is aggregate/inert (occ=null) even though frames were computed for its value. Notes use the board reg() phrases.*/
    const REG_NOTES = {
      'Projectiles thrown': 'projectile', 'Teleports': 'teleports',
      'Ground teleports': 'ground teleport', 'Air teleports': 'air teleport',
      'Teleport side switches': 'teleport side switch',
      'Teleport conversions': 'teleport conversion',
      'Punished teleporting': 'punished teleporting',
      'Special throw attempts': 'special throw attempt',
      'Special throws landed': 'special throw lands',
      'Armor absorbs': 'armor absorbs', 'Atemi attempts': 'atemi',
      'Atemi triggered': 'atemi triggers', 'Stance entries': 'enters stance',
      'Perfect Sonic Boom': 'perfect Sonic Boom',
      'Perfect Somersault Kick': 'perfect Somersault Kick',
      'Flash Knuckle attempts': 'Flash Knuckle',
      'Fuha stores': 'Fuha store', 'Fuha releases': 'Fuha release',
      'Drinks': 'drinks', 'Can refills': 'refills the can',
      'Powered Harite': 'powered Harite', 'Sumo Step uses': 'Sumo Step',
      'Dolls placed': 'Blanka-chan Bomb placed',
      'Doll restocks': 'restocks dolls', 'Install activations': 'install starts',
      'Sonic Breaks': 'Sonic Break', 'Bomb conversions': 'converts the bomb',
      'SA2 heal activations': 'SA2 heal', 'SA2 activations': 'SA2',
      'Arabian Cyclone uses': 'Arabian Cyclone',
      'Crest charges': 'crest charges', 'Bayani charges': 'bayani charges',
      'Focus charges': 'focus charges', 'Flame charges': 'flame charges',
      'Wind charges': 'wind charges', 'Medals gained': 'medals gained',
      'Spirit charges': 'spirit charges', 'Can conversions': 'can conversion'
    };
    const oppName = r.players[1 - side].name;
    for (const [, sectionRows] of rows) for (const row of sectionRows) {
      const [label, , occ] = row;
      if (!(label in REG_NOTES) && label !== 'Poison applications' &&
        label !== 'Bombs planted' && label !== 'Bomb combos' && label !== 'SA2 combos') {
        row[2] = null; row[3] = false; continue;
      }
      row[3] = true;
      row[2] = (occ || []).map(f => {
        const frame = typeof f === 'object' ? f.frame : f;
        let note;
        if (label === 'Poison applications') note = name + ' poisons ' + oppName;
        else if (label === 'Bombs planted') note = name + ' plants a bomb on ' + oppName;
        else if (label === 'Bomb combos' || label === 'SA2 combos') {
          const q = st.seqs.find(x => x.frame === frame);
          note = name + (label === 'Bomb combos' ? ' bomb combo' : ' SA2 combo') +
            (q ? ' — ' + q.damage.toLocaleString() + ' dmg' : '');
        }
        else note = name + ' ' + REG_NOTES[label];
        return { frame, note };
      });
    }
    return rows;
  }
  function categoryCommentMenu(e, label, legacy) {
    const r = replay(); if (!r) return;
    const existing = r.annotations.find(a => !a.deleted && !a.provisional && (a.category === label || (legacy && a.category === legacy)));
    const items = [[existing ? 'Edit comment' : 'Add comment',
    () => openComment(e.clientX, e.clientY, { frame: state.frame, round: r.rows[state.frame].round + 1, category: label, label: legacy || label, legacy })]];
    if (existing) items.push(['Delete comment', () => {
      r.annotations = r.annotations.map(a => a.id === existing.id ? { ...a, deleted: true, updated_at: new Date().toISOString() } : a);
      persistReplay(r); renderAll(); renderLibrary();
    }]);
    showCtxMenu(e.clientX, e.clientY, items);
  }
  function renderAnalysis(r) {
    const head = $('analysis-head'), cats = $('analysis-cats');
    if (!r) { head.innerHTML = ''; cats.innerHTML = '<p class="dim">Import a replay.</p>'; return; }
    const draw = state.scope === 'full' ? r.score[0] === r.score[1] : r.rounds[state.scope - 1]?.winner === -1;
    const res = side => draw ? 'DRAW' : (state.scope === 'full' ? r.score[side] > r.score[1 - side] : r.rounds[state.scope - 1]?.winner === side) ? 'WIN' : 'LOSE';
    head.innerHTML = [0, 1].map(side => `<div class="char p${side + 1}">${escapeHtml(locCharU(r.players[side].name))}</div>`).join('')
      + (state.scope === 'full'
        ? `<div class="result"><span class="wl ${res(0).toLowerCase()}">${r.score[0]}</span><span class="mid">–</span><span class="wl ${res(1).toLowerCase()}">${r.score[1]}</span></div>`
        : `<div class="result"><span class="wl ${res(0).toLowerCase()}">${res(0)}</span><span class="mid">–</span><span class="wl ${res(1).toLowerCase()}">${res(1)}</span></div>`);
    const S = [sideStats(r, 0), sideStats(r, 1)];
    const row = (label, get, occ, bar) => ({
      label, vals: [get(S[0]), get(S[1])], occ: occ ? [occ(S[0], 0), occ(S[1], 1)] : null,
      bars: bar ? [bar(S[0], 0), bar(S[1], 1)] : null
    });
    const frac = (a, b) => b ? a / b : 0;
    const nmS = side => r.players[side].name;
    const catsDef = [
      ['offense', 'OFFENSE', [
        row('PC / C inflicted', s => `${s.pc} / ${s.counter}`, (s, side) => s.seqs.filter(x => x.combo && (x.punishCounter || x.counter)).map(x => ({ frame: x.frame, note: `${nmS(side)} ${x.punishCounter ? 'punish counter' : 'counter hit'} — ${x.hits} hits, ${x.damage.toLocaleString()} dmg` })), s => s.pc + s.counter),
        row('Whiffs punished', s => s.whiffPunished, s => s.whiffFrames, s => s.whiffPunished),
        row('Missed punishes', s => s.missedPunish, s => s.missedPunishFrames, (s, i) => S[1 - i].missedPunish),
        row('Slow punishes', s => s.slowPunish, s => s.slowPunishFrames, (s, i) => S[1 - i].slowPunish),
        row('Avg PC damage', s => s.pc ? Math.round(s.pcDmg / s.pc) : '—', null, s => s.pc ? s.pcDmg / s.pc : 0),
        row('Drive Rush', s => s.driveRush, (s, side) => s.rushFrames.map(f => ({ frame: f, note: `${nmS(side)} Drive Rush` })), s => s.driveRush),
        row('Cancel Drive Rush', s => s.cancelRush, (s, side) => s.cancelFrames.map(f => ({ frame: f, note: `${nmS(side)} cancel Drive Rush` })), s => s.cancelRush),
        row('Throws landed', s => s.throwsAtt ? `${s.throwsHit} (${s.throwsHit}/${s.throwsAtt})` : '—', s => s.throwHitFrames, s => frac(s.throwsHit, s.throwsAtt)),
        row('Cross-ups', s => s.crossups, (s, side) => s.crossupSeqs.map(x => ({ frame: x.frame, note: `${nmS(side)} cross-up — ${x.damage.toLocaleString()} dmg` })), s => s.crossups),
        row('Chip damage', s => s.chip, s => s.chipFrames, s => s.chip),
        row('White damage (converted)', s => `${s.whiteConv.toLocaleString()} (${s.whiteMax ? Math.round((s.whiteCashed || 0) / s.whiteMax * 100) : 0}%)`, null, s => frac(s.whiteCashed || 0, s.whiteMax)),
        row('DI hit / attempts', s => s.diAtt ? `${s.diHit}/${s.diAtt}` : '—', s => s.diOcc, s => s.diHit),
        row('DI punish counter', s => s.diPc, s => s.diPcFrames, s => s.diPc),
        row('DI blocked', s => s.diBlocked, s => s.diBlockedFrames, (s, i) => S[1 - i].diBlocked),
        row('DI wall splat', s => s.diWall, s => s.diWallFrames, s => s.diWall),
        row('DI combo damage', s => s.diDmg, s => s.diComboFrames, s => s.diDmg),
        row('Stuns', s => s.stuns, s => s.stunFrames, s => s.stuns),
        row('Stun combo damage', s => s.stunDmg, s => s.stunDmgFrames, s => s.stunDmg),
        row('Max combo damage', s => s.maxCombo || '—', (s, side) => s.combos.length ? [{ frame: s.combos.reduce((a, b) => b.damage > a.damage ? b : a).frame, note: `${nmS(side)} max combo — ${s.combos.reduce((a, b) => b.damage > a.damage ? b : a).hits} hits, ${s.maxCombo.toLocaleString()} damage` }] : [], s => s.maxCombo),
        row('Average combo damage', s => s.avgCombo || '—', null, s => s.avgCombo),
        row('SA damage', s => s.saDmg || '—', null, s => s.saDmg),
        row('SA conversion', s => s.saUses ? `${s.saHit}/${s.saUses}${s.saKO ? ' · KO' : ''}` : '—', s => s.saFrames, s => s.saHit),
        row('Carry distance', s => s.carry.toFixed(1), null, s => s.carry),
        row('Corner damage', s => s.cornerDmg, null, s => s.cornerDmg),
        row('Avg corner damage', s => s.oppCornerEp ? Math.round(s.cornerDmg / s.oppCornerEp) : '—', null, s => s.oppCornerEp ? s.cornerDmg / s.oppCornerEp : 0)]],
      ['defense', 'DEFENSE', [
        row('Drive Parry', s => s.parry, (s, side) => s.parryFrames.map(f => ({ frame: f, note: `${nmS(side)} Drive Parry` })), s => s.parry),
        row('Perfect Parry (strike)', s => s.justStrike, (s, side) => s.justStrikeFrames.map(f => ({ frame: f, note: `${nmS(side)} Perfect Parry (strike)` })), s => s.justStrike),
        row('Perfect Parry (projectile)', s => s.justProj, (s, side) => s.justProjFrames.map(f => ({ frame: f, note: `${nmS(side)} Perfect Parry (projectile)` })), s => s.justProj),
        row('DI parried', s => s.diParried, s => s.diParriedFrames, s => s.diParried),
        row('DI perfect parried', s => s.diJust, s => s.diJustFrames, s => s.diJust),
        row('DI counter', s => s.diCounter, s => s.diCounterFrames, s => s.diCounter),
        row('Gaps missed', s => s.gapsMissed, s => s.gapFrames.filter(g => /does not take/.test(g.note)), (s, i) => S[1 - i].gapsMissed),
        row('Gaps slow', s => s.gapsSlow, s => s.gapFrames.filter(g => !/does not take/.test(g.note)), (s, i) => S[1 - i].gapsSlow),
        row('Gaps taken', s => s.gapsTaken, null, s => s.gapsTaken),
        row('Overheads blocked', s => s.ohFaced ? `${s.ohBlocked}/${s.ohFaced}` : '—', s => s.ohFrames, s => frac(s.ohBlocked || 0, s.ohFaced || 0)),
        row('Anti-air', s => s.aaOpp ? `${s.aa}/${s.aaOpp} · ${Math.round(s.aa / s.aaOpp * 100)}%` : '—', s => s.aaOcc, s => frac(s.aa, s.aaOpp)),
        row('Drive Reversal', s => s.reversal ? `${s.reversalHit} (${s.reversalHit}/${s.reversal})` : '—', s => s.reversalFrames, s => frac(s.reversalHit, s.reversal)),
        row('Invincible reversal', s => s.invReversal.length ? `${s.invReversal.filter(a => a.outcome === 'hit').length}/${s.invReversal.length} · ${Math.round(s.invReversal.filter(a => a.outcome === 'hit').length / s.invReversal.length * 100)}%` : '—', s => s.invFrames, s => frac(s.invReversal.filter(a => a.outcome === 'hit').length, s.invReversal.length)),
        row('Throw escape', s => s.throwEscape, (s, side) => s.throwEscapeFrames.map(f => ({ frame: f, note: `${nmS(side)} escapes ${nmS(1 - side)}'s throw` })), s => s.throwEscape),
        row('Corner escapes / episodes', s => s.cornerEscapes.ep ? `${s.cornerEscapes.esc}/${s.cornerEscapes.ep}` : '—', s => s.cornerOcc, s => frac(s.cornerEscapes.esc, s.cornerEscapes.ep)),
        row('Corner side switches', s => s.cornerEscapes.sw, s => s.cornerSwitchFrames, s => s.cornerEscapes.sw),
        row('Cornered time', s => s.cornerSec.toFixed(1) + 's', null, (s, i) => S[1 - i].cornerSec),
        row('Burnouts', s => s.burnouts, (s, side) => r.keyMoments.filter(m => m.tag === 'BO' && m.side === side && inScopeRound(m.round)).map(m => ({ frame: m.frame, note: `${nmS(side)} burnout` })), (s, i) => S[1 - i].burnouts),
        row('Burnout damage taken', s => s.burnoutDmg, null, (s, i) => S[1 - i].burnoutDmg)]],
      ['resource', 'RESOURCE', [
        row('Drive bars used', s => s.driveUsed.toFixed(1), null, s => s.driveUsed),
        row('Drive efficiency (dmg/bar)', s => s.driveEff, null, s => typeof s.driveEff === 'number' ? s.driveEff : 0),
        row('Drive damage inflicted', s => s.driveDmg.toFixed(1), null, s => s.driveDmg),
        row('Overdrive (bars spent)', s => s.odBars.toFixed(1), null, s => s.odBars),
        row('Drive at max waste', s => s.gaugeWaste.toFixed(1) + 's', null, (s, i) => S[1 - i].gaugeWaste),
        row('SA at max waste', s => s.saWaste.toFixed(1) + 's', null, (s, i) => S[1 - i].saWaste)]]
    ];
    const ANA_NOTES = {};
    const num = v => typeof v === 'number' ? v : parseFloat(String(v)) || 0;
    /*board anaCmt: comment icon + author ring at every level, namespaced keys, plain-label fallback for legacy comments*/
    const anaCmt = (key, label) => {
      const a = r.annotations.find(x => !x.deleted && !x.provisional && (x.category === key || x.category === label || (x.category || '').endsWith(':' + label) || (label === 'Cornered time' && /:(Time cornered|Cornered time)$/.test(x.category || ''))));
      if (!a) return { cls: '', style: '', icon: '' }; const c = authorColor(a.author);
      return {
        cls: ' has-comment', style: ` style="--cmt:${c}"`,
        icon: `<button class="ana-comment-icon" data-ana-key="${escapeHtml(key)}" data-ana-label="${escapeHtml(label)}" title="${escapeHtml(authorName(a.author))}: ${escapeHtml(a.text || '')}" aria-label="Show comment on ${escapeHtml(label)}" style="background:${c}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg></button>`
      };
    };
    {
      const hs = $('heatmap-section'), hc = anaCmt('u:HEATMAP', 'HEATMAP');
      hs.classList.toggle('has-comment', !!hc.cls);
      if (hc.cls) hs.style.setProperty('--cmt', authorColor(r.annotations.find(x => !x.deleted && (x.category === 'u:HEATMAP' || x.category === 'HEATMAP'))?.author));
      else hs.style.removeProperty('--cmt');
      hs.querySelector('.ana-comment-icon')?.remove();
      if (hc.icon) hs.insertAdjacentHTML('afterbegin', hc.icon);
    }
    const INV_ROWS = new Set(['Missed punishes', 'Slow punishes', 'DI blocked', 'Gaps missed', 'Gaps slow', 'Cornered time', 'Burnouts', 'Burnout damage taken', 'Drive at max waste', 'SA at max waste']);
    const SUBHEADS = {
      'PC / C inflicted': 'Punish', 'Drive Rush': 'Pressure', 'DI hit / attempts': 'Drive Impact', 'Max combo damage': 'Damage', 'Carry distance': 'Corner',
      'Drive Parry': 'Parry', 'Gaps missed': 'Blockstring', 'Anti-air': 'Air defense', 'Drive Reversal': 'Escape', 'Burnouts': 'Burnout'
    };
    let html = catsDef.map(([id, title, rows]) => {
      const shares = rows.map(x => { const a = x.bars ? x.bars[0] : num(x.vals[0]), b = x.bars ? x.bars[1] : num(x.vals[1]); return a + b ? a / (a + b) : null; }).filter(x => x !== null);
      const pct = shares.length ? Math.round(shares.reduce((a, x) => a + x, 0) / shares.length * 100) : 50;
      const solo = pct === 0 || pct === 100, bw = w => solo ? w + '%' : `max(0px,calc(${w}% - 3px))`;
      const open = state.anaOpen[id];
      const catCmt = anaCmt('u:' + title, title);
      return `<div class="ana-cat${catCmt.cls}"${catCmt.style}>${catCmt.icon}<button data-cat="${id}"><span class="agname">${title}</span><span class="arrow">${open ? '▾' : '▸'}</span></button>${open ? '' : `<div class="aggrow" title="${title} aggregate — mean of its row bars: ${pct}% ${escapeHtml(locChar(r.players[0].name))} · ${100 - pct}% ${escapeHtml(locChar(r.players[1].name))}"><span class="aggpct b">${pct}%</span><span class="abar aggbar${solo ? ' solo' : ''}"><i class="fb" style="width:${bw(pct)}"></i><i class="fo" style="width:${bw(100 - pct)}"></i></span><span class="aggpct o">${100 - pct}%</span></div>`}${open ? `<div class="cat-body">${rows.map((x, i) => {
        const a = x.bars ? x.bars[0] : num(x.vals[0]), b = x.bars ? x.bars[1] : num(x.vals[1]), tot = a + b, inv = INV_ROWS.has(x.label), half = inv || a === 0 || b === 0, w1 = tot ? (inv ? b : a) / tot * (half ? 50 : 100) : 0, w2 = tot ? (inv ? a : b) / tot * (half ? 50 : 100) : 0, solo2 = (w1 > 0) !== (w2 > 0), bz = w1 === 0 && w2 === 0, bw2 = w => `max(0px,calc(${w}% - 3px))`;
        const sel = state.occ?.key?.startsWith(id + i + ':');
        const sides = sel ? (state.occ.sideScope === 'both' ? '12' : String(state.occ.sideScope + 1)) : '';
        const cmt = anaCmt(`u:${title}:${x.label}`, x.label);
        const dash = v => v === '—' ? ' dash' : '';
        return `${SUBHEADS[x.label] ? `<div class="spec-head ana-subhead">${SUBHEADS[x.label]}</div>` : ''}<div class="ana-row${half ? ' half' : ''}${INV_ROWS.has(x.label) ? ' inv' : ''}${x.occ ? ' jumpable' : ''}${sel ? ' selected' : ''}${cmt.cls}"${cmt.style}${sel ? ` data-sides="${sides}"` : ''} data-occ="${id}:${i}">${cmt.icon}<div class="labels"><span class="vals b${dash(x.vals[0])}" data-side="0">${typeof x.vals[0] === 'number' ? x.vals[0].toLocaleString() : x.vals[0]}</span><span class="lab name">${x.label}</span><span class="vals o${dash(x.vals[1])}" data-side="1">${typeof x.vals[1] === 'number' ? x.vals[1].toLocaleString() : x.vals[1]}</span></div><span class="abar${solo2 ? ' solo' : bz ? ' bothzero' : ''}"><i class="fb" style="width:${bw2(w1)}"></i><i class="fo" style="width:${bw2(w2)}"></i></span></div>${ANA_NOTES[x.label] ? `<div class="anote">${ANA_NOTES[x.label]}</div>` : ''}`;
      }).join('')}</div>` : ''}</div>`;
    }).join('');
    const specOccByKey = new Map();
    for (const side of [0, 1]) {
      const specs = specificsRows(r, side, state.scope); if (!specs.length) continue; const id = 'spec' + side, open = state.anaOpen[id];
      const fullSpecs = specificsRows(r, side, 'full');
      const fullCount = new Map();
      for (const [h, rows] of fullSpecs) for (const [label, , occ, registered] of rows)
        if (registered) fullCount.set(h + '\u0000' + label, (occ || []).length);
      const specCmt = anaCmt(`p${side + 1}:SPECIFICS`, `${r.players[side].name.toUpperCase()} · SPECIFICS`);
      html += `<div class="ana-cat noagg${specCmt.cls}"${specCmt.style}>${specCmt.icon}<button class="spec-btn" data-cat="${id}"><span class="agname p${side + 1}">${escapeHtml(locCharU(r.players[side].name))} · ${replayLang() === 'jp' ? '固有' : 'SPECIFICS'}</span><span class="arrow">${open ? '▾' : '▸'}</span></button>${open ? `<div class="cat-body">${specs.map(([h, rows]) => `<div class="spec-head">${h}</div>${rows.map(([label, val, occ, registered]) => {
        const cmt = anaCmt(`p${side + 1}:${h}:${label}`, label);
        /*Strict board behavior: a registered label with at least one full-match occurrence stays selectable even when it is empty in the current round scope. Aggregate rows are inert: no jumpable class, role, tabindex, or handler.*/
        const jumpable = !!registered && (fullCount.get(h + '\u0000' + label) || 0) >= 1;
        const key = side + ':' + label;
        if (jumpable) specOccByKey.set(key, occ || []);
        return `<div class="spec-row${jumpable ? ' jumpable' : ''}${cmt.cls}"${cmt.style} data-side="${side + 1}"${jumpable ? ` data-spec-occ="${escapeHtml(key)}"` : ''}>${cmt.icon}<span>${label}</span><b class="pval${val === '—' ? ' dash' : ''}">${val}</b></div>${ANA_NOTES[label] ? `<div class="anote">${ANA_NOTES[label]}</div>` : ''}`;
      }).join('')}`).join('')}</div>` : ''}</div>`;
    }
    cats.innerHTML = html;
    document.querySelectorAll('#anabody .ana-comment-icon').forEach(b => b.onclick = e => {
      e.stopPropagation(); const rect = b.getBoundingClientRect();
      openComment(rect.left - 280, rect.bottom + 8, {
        category: b.dataset.anaKey, label: b.dataset.anaLabel,
        legacy: b.dataset.anaLabel, frame: state.frame, round: r.rows[state.frame].round + 1
      });
    });
    cats.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { state.anaOpen[b.dataset.cat] = !state.anaOpen[b.dataset.cat]; renderAnalysis(r); });
    cats.querySelectorAll('[data-occ]').forEach(el => {
      const [id, i] = el.dataset.occ.split(':'); const def = catsDef.find(c => c[0] === id)[2][Number(i)];
      if (def.occ) {
        el.setAttribute('role', 'button'); el.tabIndex = 0; el.title = `${def.label} occurrences: label = both sides, P1/P2 value or bar = that side only; click a side again to show/hide it`; el.setAttribute('aria-label', `Jump to ${def.label} occurrences`);
        el.setAttribute('aria-pressed', state.occ && state.occ.key.startsWith(id + i + ':') ? 'true' : 'false');
      }
      if (!def.occ) return;
      const activate = e => {
        if (e.target.closest('.ana-comment-icon')) return;
        if (!def.occ) return;
        let side = e.target.dataset.side !== undefined ? Number(e.target.dataset.side) : null;
        if (side === null && e.target.closest('.abar')) {
          const rect = e.target.closest('.abar').getBoundingClientRect();
          const fill = e.target.classList.contains('fb') ? 0 : e.target.classList.contains('fo') ? 1 : null;
          side = fill !== null ? fill : ((e.clientX - rect.left) < rect.width / 2 ? 0 : 1);
        }
        if (side === null) {
          const rect = el.getBoundingClientRect();
          if (e.clientY > rect.bottom - 6) side = (e.clientX - rect.left) < rect.width / 2 ? 0 : 1;
          else if (!e.target.closest('.lab')) { const x = e.clientX - rect.left; side = x < 70 ? 0 : x > rect.width - 70 ? 1 : null; }
        }
        const cur = state.occ && state.occ.key.startsWith(id + i + ':') ? state.occ : null;
        const norm = (arr, sd) => arr.map(f => typeof f === 'object' ? { frame: f.frame, side: sd, note: f.note } : { frame: f, side: sd });
        const all = [...norm(def.occ[0], 0), ...norm(def.occ[1], 1)].sort((a, b) => a.frame - b.frame || a.side - b.side);
        if (cur) {
          const prevOcc = cur.frames[cur.index] || null;
          let sides = cur.sideScope === 'both' ? [true, true] : [cur.sideScope === 0, cur.sideScope === 1];
          if (side === null) { if (sides[0] && sides[1]) { state.occ = null; updateOccChip(); renderAll(); return; } sides = [true, true]; }
          else { sides[side] = !sides[side]; if (!sides[0] && !sides[1]) { state.occ = null; updateOccChip(); renderAll(); return; } }
          const scope = sides[0] && sides[1] ? 'both' : sides[0] ? 0 : 1;
          const frames = all.filter(o => sides[o.side]);
          state.occ = { label: def.label, frames, index: 0, key: id + i + ':' + scope, sideScope: scope, all };
          const kept = prevOcc ? frames.findIndex(o => o.frame === prevOcc.frame && o.side === prevOcc.side) : -1;
          if (kept >= 0) { state.occ.index = kept; updateOccChip(); renderAll(); return; }
          if (frames.length) {
            let idx = prevOcc ? frames.findIndex(o => o.frame >= prevOcc.frame) : 0;
            state.occ.index = idx < 0 ? 0 : idx; gotoOccurrence();
          }
          else { state.occ = null; updateOccChip(); renderAll(); }
          return;
        }
        const scope = side === null ? 'both' : side;
        const frames = scope === 'both' ? all : all.filter(o => o.side === scope);
        setOccurrence(def.label, frames, id + i + ':' + scope, scope, all);
      };
      el.onclick = activate;
      el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(e); } };
    });
    cats.querySelectorAll('[data-spec-occ]').forEach(el => {
      const key = el.dataset.specOcc, side = Number(key[0]), label = key.split(':').slice(1).join(':');
      const occ = specOccByKey.get(key) || [];
      if (state.occ && state.occ.key === key) el.classList.add('selected');
      el.setAttribute('role', 'button'); el.tabIndex = 0;
      el.title = replayLang() === 'jp' ? '該当箇所にジャンプ' : `Jump to ${label} occurrences on the timeline`;
      el.setAttribute('aria-label', replayLang() === 'jp' ? '該当箇所にジャンプ' : `Jump to ${label} occurrences`);
      el.setAttribute('aria-pressed', state.occ && state.occ.key === key ? 'true' : 'false');
      const go = () => setOccurrence(label, occ.map(o => ({ frame: o.frame, side, note: o.note })), key, side);
      el.onclick = e => { if (!e.target.closest('.ana-comment-icon')) go(); };
      el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
    });
    cats.oncontextmenu = e => {
      e.preventDefault(); const rowEl = e.target.closest('.ana-row,.spec-row');
      const catEl = e.target.closest('.ana-cat');
      let key = 'u:MATCH ANALYSIS', label = 'Match Analysis';
      if (rowEl?.classList.contains('ana-row')) {
        const [cid, ci] = rowEl.dataset.occ.split(':');
        label = catsDef.find(c => c[0] === cid)?.[2][Number(ci)]?.label || label; key = `u:${catsDef.find(c => c[0] === cid)?.[1] || cid}:${label}`;
      }
      else if (rowEl) {
        label = (rowEl.querySelector('span')?.textContent || label).trim();
        let head = ''; let n = rowEl.previousElementSibling;
        while (n && !n.classList.contains('spec-head')) n = n.previousElementSibling;
        if (n) head = n.textContent.trim();
        if (I18N_EN[label]) label = I18N_EN[label];
        if (I18N_EN[head]) head = I18N_EN[head];
        key = head ? `p${rowEl.dataset.side}:${head}:${label}` : `p${rowEl.dataset.side}:${label}`;
      }
      else if (catEl) {
        label = (catEl.querySelector('.agname')?.textContent || label).trim();
        if (I18N_EN[label]) label = I18N_EN[label];
        key = label.includes('SPECIFICS') ? `p${label.startsWith(r.players[1].name.toUpperCase()) ? 2 : 1}:SPECIFICS` : 'u:' + label;
      }
      if (I18N_EN[label]) label = I18N_EN[label];
      categoryCommentMenu(e, key, label);
    };
    renderHeatmap(r);
    applyI18n();
  }
  $('heatmap-section')?.addEventListener('contextmenu', e => { e.preventDefault(); categoryCommentMenu(e, 'u:HEATMAP', 'HEATMAP'); });
  function gotoOccurrence() {
    const o = state.occ?.frames[state.occ.index]; if (!o) return;
    state.playing = false; state.selMoment = null; state.selComment = null;
    setFrame(o.frame, { pause: true }); updateOccChip(); if (replay()) renderAll();
  }
  function setOccurrence(label, frames, key, sideScope, all) {
    frames = [...frames].sort((a, b) => a.frame - b.frame || a.side - b.side);
    if (state.occ && state.occ.key === key) {
      state.occ = null; updateOccChip();
      if (replay()) renderAll(); return;
    }
    if (!frames.length) { state.occ = null; updateOccChip(); if (replay()) renderAll(); return; }
    state.occ = { label, frames, index: 0, key, sideScope: sideScope ?? 'both', all: all || frames };
    gotoOccurrence();
  }
  function updateOccChip() {
    const chip = $('occ-chip'); if (!state.occ || !state.occ.frames.length) {
      chip.hidden = true; const db = $('occ-chip-drill'); if (db) db.hidden = true;
      $('ctl-prev-moment').title = 'Previous key moment'; $('ctl-next-moment').title = 'Next key moment'; return;
    }
    chip.hidden = false;
    const scope = state.occ.sideScope === 'both' ? 'Both' : 'P' + (state.occ.sideScope + 1);
    const scopeLab = state.scope === 'full' ? 'Full Match' : 'Round ' + state.scope;
    const drillBtn = $('occ-chip-drill');
    if (drillBtn) {
      const isGap = /^Gaps (missed|slow)$/.test(state.occ.label);
      drillBtn.hidden = !isGap;
      drillBtn.title = replayLang() === 'jp' ? '割り込みドリルをトレーニングリストに保存' : 'Save interrupt drill to Training list';
      drillBtn.onclick = e => { e.stopPropagation(); const o = state.occ?.frames[state.occ.index]; const rr = replay(); if (o && rr) exportModsuiteDrill(rr, 1 - o.side, o.frame - 195, o.frame + 45, 'interrupt', o.frame); };
    }
    ($('occ-chip-text') || chip).textContent = state.occ.frames.length
      ? `${state.occ.label} · ${scope} · ${state.occ.index + 1}/${state.occ.frames.length}`
      : `${state.occ.label} · ${scope} · none in ${scopeLab}`;
    $('ctl-prev-moment').title = state.occ.frames.length ? `Previous ${state.occ.label} (${scope}) occurrence` : 'Previous key moment';
    $('ctl-next-moment').title = state.occ.frames.length ? `Next ${state.occ.label} (${scope}) occurrence` : 'Next key moment';
  }
  function stepOccurrence(dir) {
    if (!state.occ || !state.occ.frames.length) return false;
    state.occ.index = (state.occ.index + dir + state.occ.frames.length) % state.occ.frames.length;
    gotoOccurrence(); return true;
  }
  function renderHeatmap(r) {
    // Balance between the dot prototype and the smooth version: smaller,
    // fainter dots sampled more often, composited with a slight blur so
    // neighbouring dots merge without turning into big saturated blobs.
    // A faint unblurred pass on top keeps density peaks (twin corners)
    // readable; x is clamped inset so corner dots are not clipped away.
    const canvas = $('heatmap'), ctx = canvas.getContext('2d');
    const cssW = state._exportPng ? 960 : canvas.clientWidth || 320, cssH = state._exportPng ? 270 : canvas.clientHeight || cssW * 3.7 / 16;
    const dpr = state._exportPng ? 1 : Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(cssW * dpr), H = Math.round(cssH * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const sx = W / 320, sy = H / 90, w = 320, h = 90;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H); ctx.fillStyle = isLightTheme() ? '#e6ebef' : '#0f0f0f'; ctx.fillRect(0, 0, W, H);
    const layer = document.createElement('canvas'); layer.width = W; layer.height = H;
    const lctx = layer.getContext('2d'); lctx.setTransform(sx, 0, 0, sy, 0, 0);
    for (const side of [0, 1]) {
      lctx.fillStyle = isLightTheme() ? (side === 0 ? 'rgba(2,132,199,0.24)' : 'rgba(234,88,12,0.24)') : (side === 0 ? 'rgba(56,182,232,0.09)' : 'rgba(224,138,60,0.09)');
      for (const rd of scopeRounds(r)) for (let f = rd.fightStart; f <= rd.trigger; f += 3) {
        const p = r.rows[f][side === 0 ? 'p1' : 'p2'];
        const px = Math.min(w - 4, Math.max(4, (p.x + 7.65) / 15.3 * w));
        const py = h - 8 - Math.min(1, Math.max(0, p.y) / 2.2) * (h - 18);
        lctx.beginPath(); lctx.arc(px, py, 4.5, 0, Math.PI * 2); lctx.fill();
      }
    }
    ctx.filter = `blur(${1.5 * sx}px)`; ctx.drawImage(layer, 0, 0); ctx.filter = 'none';
    ctx.globalAlpha = 0.3; ctx.drawImage(layer, 0, 0); ctx.globalAlpha = 1;
    ctx.strokeStyle = isLightTheme() ? '#bbbbbb' : '#383838'; ctx.lineWidth = Math.max(1, sy);
    ctx.beginPath(); ctx.moveTo(0, H - 8.5 * sy); ctx.lineTo(W, H - 8.5 * sy); ctx.stroke();
  }

