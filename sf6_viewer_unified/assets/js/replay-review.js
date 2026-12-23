  /*---------- transport ----------*/
  let lastTick = null, frameAcc = 0;
  function loop(ts) {
    if (state.playing && replay()) {
      if (lastTick !== null) {
        frameAcc += (ts - lastTick) / 1000 * 60 * state.speed;
        const step = Math.floor(frameAcc); if (step > 0) {
          frameAcc -= step;
          const rds = scopeRounds(replay());
          const cur = rds.find(rd => state.frame >= rd.fightStart && state.frame <= rd.end);
          const next = cur && rds[rds.indexOf(cur) + 1];
          if (cur && state.frame + step > cur.end) {
            if (next) setFrame(next.fightStart);
            else { setFrame(cur.end); state.playing = false; renderFrame(); }
          } else setFrame(state.frame + step);
        }
      }
      lastTick = ts;
      requestAnimationFrame(loop);
    } else lastTick = null;
  }
  function setPlaying(on) {
    if (!replay()) return;
    const { end } = scopeRange(replay());
    if (on && state.frame >= end) { state.playing = false; renderFrame(); return; }
    state.playing = on;
    renderFrame();
    if (on) requestAnimationFrame(loop);
  }
  /*VIDEO on: transport drives video, not replay; timeline link killed (no seek/playhead sync).*/
  const videoOn = () => $('center').classList.contains('video-on');
  /*vidKind: youtube|vimeo|twitch (Embed API) | twitch-clip|bilibili (iframe only) | null (local/direct mp4).*/
  let vidKind = null, embTime = 0, embPlaying = false;
  let twitchPlayer = null, twitchIsVod = false, vidLoadSeq = 0;
  const ytCmd = (func, args = []) => $('video-frame').contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  /*Vimeo via raw postMessage (no player.js): {method,value?} to player.vimeo.com, events {event,data:{seconds,...}}; needs api=1.*/
  const vimeoCmd = (method, value) => $('video-frame').contentWindow?.postMessage(JSON.stringify(value === undefined ? { method } : { method, value }), 'https://player.vimeo.com');
  const vimeoSubscribe = () => { for (const ev of ['play', 'pause', 'ended', 'timeupdate', 'seeked']) vimeoCmd('addEventListener', ev); };
  const vidSetSpeed = rate => {
    $('video-el').playbackRate = rate;
    if (vidKind === 'youtube') ytCmd('setPlaybackRate', [rate]);
    else if (vidKind === 'vimeo') vimeoCmd('setPlaybackRate', Math.max(0.5, Math.min(2, rate))); // Vimeo floor is 0.5x
    else if (vidKind === 'twitch') { try { twitchPlayer?.setPlaybackRate?.(rate); } catch { } } // undocumented; no-op if absent
  };
  addEventListener('message', e => {
    try {
      const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
      if (!d || typeof d !== 'object') return;
      if (/(^|\.)youtube(-nocookie)?\.com$/.test(new URL(e.origin).hostname)) {
        if (d.event === 'infoDelivery' && d.info?.currentTime != null) { embTime = d.info.currentTime; window.__ytTime = embTime; }
        if (d.event === 'onStateChange') embPlaying = d.info === 1;
      } else if (e.origin === 'https://player.vimeo.com') {
        if (d.event === 'ready') { vimeoSubscribe(); vidSetSpeed(state.speed); vimeoCmd('getCurrentTime'); }
        else if (d.event === 'play') embPlaying = true;
        else if (d.event === 'pause' || d.event === 'ended') embPlaying = false;
        if (d.data?.seconds != null) embTime = d.data.seconds;
        if (d.method === 'getCurrentTime' && typeof d.value === 'number') embTime = d.value;
      }
    } catch { }
  });
  /*If 'ready' raced past us, subscribing on iframe load still lands once the player is up; duplicate subscriptions only repeat idempotent events.*/
  $('video-frame').addEventListener('load', () => { if (vidKind === 'vimeo') { vimeoSubscribe(); vimeoCmd('getCurrentTime'); } });
  const vidSeek = dt => {
    const ve = $('video-el'), fr = $('video-frame');
    if (vidKind === 'twitch' && twitchPlayer) {
      if (!twitchIsVod) return; // live: seek unsupported
      try { twitchPlayer.pause(); embTime = Math.max(0, (twitchPlayer.getCurrentTime?.() || embTime) + dt); twitchPlayer.seek(embTime); embPlaying = false; } catch { }
    } else if (!fr.hidden && (vidKind === 'youtube' || vidKind === 'vimeo')) {
      embTime = Math.max(0, embTime + dt); embPlaying = false;
      if (vidKind === 'youtube') { ytCmd('pauseVideo'); ytCmd('seekTo', [embTime, true]); }
      else { vimeoCmd('pause'); vimeoCmd('setCurrentTime', embTime); }
    } else if (ve.src && !ve.hidden) { ve.pause(); ve.currentTime = Math.max(0, ve.currentTime + dt); }
    /*twitch-clip / bilibili iframes expose no transport API: no-op.*/
  };
  const vidPlayToggle = () => {
    const ve = $('video-el'), fr = $('video-frame');
    if (vidKind === 'twitch' && twitchPlayer) {
      try { const paused = twitchPlayer.isPaused ? twitchPlayer.isPaused() : !embPlaying; paused ? twitchPlayer.play() : twitchPlayer.pause(); embPlaying = paused; } catch { }
    } else if (!fr.hidden && (vidKind === 'youtube' || vidKind === 'vimeo')) {
      if (vidKind === 'youtube') ytCmd(embPlaying ? 'pauseVideo' : 'playVideo');
      else vimeoCmd(embPlaying ? 'pause' : 'play');
      embPlaying = !embPlaying;
    } else if (ve.src && !ve.hidden) { ve.paused ? ve.play().catch(() => { }) : ve.pause(); }
  };
  $('ctl-play').onclick = () => videoOn() ? vidPlayToggle() : setPlaying(!state.playing);
  $('ctl-step-back').onclick = () => videoOn() ? vidSeek(-1 / 60) : setFrame(state.frame - 1, { pause: true });
  $('ctl-step-fwd').onclick = () => videoOn() ? vidSeek(1 / 60) : setFrame(state.frame + 1, { pause: true });
  $('ctl-back5').onclick = () => videoOn() ? vidSeek(-5) : seekClock(5);
  $('ctl-fwd5').onclick = () => videoOn() ? vidSeek(5) : seekClock(-5);
  $('ctl-speed').onchange = e => {
    state.speed = Number(e.target.value);
    if (videoOn()) vidSetSpeed(state.speed);
  };
  function jumpMoment(dir) {
    if (stepOccurrence(dir)) return;
    const r = replay(); if (!r) return;
    const moments = r.keyMoments.filter(m => state.scope === 'full' || m.round === state.scope);
    const target = dir > 0
      ? moments.find(m => m.frame > state.frame + 5)
      : [...moments].reverse().find(m => m.frame < state.frame - 5);
    if (target) { state.selMoment = target; state.selComment = null; setFrame(target.frame); }
  }
  $('ctl-prev-moment').onclick = () => videoOn() ? vidSeek(-10) : jumpMoment(-1);
  $('ctl-next-moment').onclick = () => jumpMoment(1); addEventListener('keydown', e => {
    if (e.target.matches('input,select,textarea,button,[role=button],[tabindex],[contenteditable="true"]') || e.target.closest('[contenteditable="true"],#frameMeterOverlay:not(.hidden),#helpmodal:not(.hidden),#welcomeOverlay:not(.hidden),#updateOverlay:not(.hidden)')) return;
    if (e.code === 'Space') { e.preventDefault(); videoOn() ? vidPlayToggle() : setPlaying(!state.playing); }
    else if (e.key === 'ArrowLeft') videoOn() ? vidSeek(e.shiftKey ? -1 : -1 / 60) : setFrame(state.frame - (e.shiftKey ? 60 : 1), { pause: true });
    else if (e.key === 'ArrowRight') videoOn() ? vidSeek(e.shiftKey ? 1 : 1 / 60) : setFrame(state.frame + (e.shiftKey ? 60 : 1), { pause: true });
  });

  /*---------- splitters / reset ----------*/
  for (const sp of document.querySelectorAll('.splitter')) {
    sp.addEventListener('pointerdown', e => {
      sp.classList.add('dragging'); sp.setPointerCapture(e.pointerId);
      const layoutRect = document.getElementById('layout').getBoundingClientRect();
      const varName = sp.dataset.split === 'library' ? '--lib-w' : '--ana-w';
      const move = ev => {
        const pct = (ev.clientX - layoutRect.left) / layoutRect.width * 100;
        const val = sp.dataset.split === 'library' ? Math.max(8, Math.min(26, pct)) : Math.max(13, Math.min(32, 100 - pct));
        document.documentElement.style.setProperty(varName, val + '%');
        if (replay()) renderAll();
      };
      const up = () => {
        sp.classList.remove('dragging');
        removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    });
  }
  $('btn-reset').onclick = () => {
    for (const el of [document.documentElement, document.body])
      for (const v of ['--lib-w', '--ana-w', '--stage-h', '--tl-h', '--rail-w', '--layout2-lib', '--layout2-ana', '--layout2-stageh', '--layout2-tlh']) el.style.removeProperty(v);
    if (replay()) renderAll();
  };
  addEventListener('resize', () => { if (replay()) renderAll(); });


  for (const sp of document.querySelectorAll('.hsplitter')) {
    sp.addEventListener('pointerdown', e => {
      sp.classList.add('dragging'); sp.setPointerCapture(e.pointerId); const y = e.clientY;
      if (sp.dataset.split === 'tl') {
        const h0 = document.getElementById('timeline').getBoundingClientRect().height;
        const mv = ev => { document.documentElement.style.setProperty('--tl-h', Math.max(104, Math.min(270, h0 + (ev.clientY - y))) + 'px'); if (replay()) renderFrame(); }; const up2 = () => { sp.classList.remove('dragging'); removeEventListener('pointermove', mv); removeEventListener('pointerup', up2); };
        addEventListener('pointermove', mv); addEventListener('pointerup', up2); return;
      }
      const h = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--stage-h')) || 35;
      const move = ev => { const ch = document.getElementById('center').clientHeight || innerHeight; document.documentElement.style.setProperty('--stage-h', Math.max(26, Math.min(58, h + (ev.clientY - y) / ch * 100)) + '%'); if (replay()) renderFrame(); };
      const up = () => { sp.classList.remove('dragging'); removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    });
  }
  /*comments basics: right-click timeline/stage/rows, popover editor, markers*/
  function openComment(x, y, ctx) {
    const r = replay(); if (!r) return;
    let existing = ctx.id ? r.annotations.find(a => String(a.id) === String(ctx.id) && !a.deleted) : null;
    if (!existing && ctx.category) existing = r.annotations.find(a => !a.deleted && (a.category === ctx.category || (ctx.legacy && a.category === ctx.legacy)));
    const isNew = !existing;
    state.commentEdit = { ...ctx, ...(existing || {}), id: existing ? existing.id : (ctx.id || ('c' + Date.now())), isNew };
    if (isNew && !ctx.category) { /*provisional bubble*/
      r.annotations.push({
        id: state.commentEdit.id, frame: ctx.frame, round: ctx.round, category: null,
        text: '', author: ctx.author || 'You', provisional: true, updated_at: new Date().toISOString()
      });
      $('layer-comments').checked = true; renderTimeline(r); renderFrameMeter(r);
    }
    const pop = $('comment-pop'); pop.hidden = false;
    pop.style.left = Math.max(4, Math.min(innerWidth - 320, x)) + 'px';
    pop.style.top = Math.max(4, Math.min(innerHeight - 200, y)) + 'px';
    let title = pop.querySelector('.comment-title');
    if (!title) { title = document.createElement('div'); title.className = 'comment-title'; pop.prepend(title); }
    title.textContent = replayLang() === 'jp' ? (isNew ? 'コメント追加' : 'コメント編集') : (isNew ? 'Add comment' : 'Edit comment');
    let author = pop.querySelector('#comment-author');
    if (!author) {
      author = document.createElement('input'); author.id = 'comment-author'; author.placeholder = replayLang() === 'jp' ? '自分' : 'You';
      pop.insertBefore(author, $('comment-text'));
    }
    author.value = replayLang() === 'jp' && authorName(existing?.author || ctx.author) === 'You' ? '自分' : authorName(existing?.author || ctx.author);
    $('comment-text').value = existing?.text || ctx.text || '';
    $('comment-text').placeholder = replayLang() === 'jp' ? (ctx.category ? 'このスタッツへのメモ…' : 'この場面へのメモ…') : (ctx.category ? 'Note on this stat…' : 'Note for this moment…');
    $('comment-delete').hidden = isNew;
    $('comment-text').focus();
  }
  function cancelComment() {
    const r = replay(), c = state.commentEdit;
    if (r && c && c.isNew) r.annotations = r.annotations.filter(a => a.id !== c.id);
    state.commentEdit = null; $('comment-pop').hidden = true;
    if (r) { renderTimeline(r); renderFrameMeter(r); }
  }
  $('comment-cancel').onclick = cancelComment;
  $('comment-save').onclick = () => {
    const r = replay(), c = state.commentEdit; if (!r || !c) return;
    const text = $('comment-text').value.trim();
    if (!text) { toast('Comment is empty'); return; }
    const authorRaw = (document.querySelector('#comment-author')?.value || 'You').trim() || 'You'; const author = authorRaw === '自分' ? 'You' : authorRaw;
    const old = r.annotations.find(x => x.id === c.id) || {};
    const a = {
      ...old, id: c.id, frame: c.frame, round: c.round, category: c.category || null,
      text, author, provisional: false, updated_at: new Date().toISOString()
    };
    delete a.deleted;
    const i = r.annotations.findIndex(x => x.id === a.id); if (i >= 0) r.annotations[i] = a; else r.annotations.push(a);
    $('layer-comments').checked = true;
    state.selComment = isTimelineAnnotation(a) ? a.id : null; state.selMoment = null;
    persistReplay(r); $('comment-pop').hidden = true; state.commentEdit = null;
    if (isTimelineAnnotation(a)) setFrame(a.frame); else renderAll();
    renderLibrary(); toast('Comment saved');
  };
  $('comment-delete').onclick = () => {
    const r = replay(), c = state.commentEdit; if (!r || !c) return;
    r.annotations = r.annotations.map(a => a.id === c.id ? { ...a, deleted: true, updated_at: new Date().toISOString() } : a);
    if (state.selComment === c.id) state.selComment = null;
    persistReplay(r); $('comment-pop').hidden = true; state.commentEdit = null; renderAll(); renderLibrary();
  };
  addEventListener('pointerdown', e => {
    if (state.occ && !e.target.closest('.ana-row.jumpable,.spec-row.jumpable,.ana-cat>button,.spec-btn,.ana-section,#occ-chip,#ctl-prev-moment,#ctl-next-moment,.occ-marker,#tl-lane,.tl-head,#round-toggle,#btn-review,#review-drawer,#frameMeterOverlay,#comment-pop,#ctx-menu')) {
      state.occ = null; updateOccChip(); if (replay()) renderAll();
    }
    if (!$('comment-pop').hidden && !e.target.closest('#comment-pop,#ctx-menu')) cancelComment();
    if (!$('ctx-menu').hidden && !e.target.closest('#ctx-menu')) $('ctx-menu').hidden = true;
    if (!$('lib-menu').hidden && !e.target.closest('#lib-menu,.card')) $('lib-menu').hidden = true;
  }, true);
  addEventListener('resize', () => { $('ctx-menu').hidden = true; $('lib-menu').hidden = true; });
  const CTX_ICONS = {
    comment: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
    bulb: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.8.7 1 1.5 1 2.5h6c0-1 .2-1.8 1-2.5A6 6 0 0 0 12 3z"/></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/><path d="M10 11v6M14 11v6"/></svg>'
  };
  function ctxIcon(label) { return /delete/i.test(label) ? CTX_ICONS.trash : /suggest/i.test(label) ? CTX_ICONS.bulb : /edit/i.test(label) ? CTX_ICONS.edit : CTX_ICONS.comment; }
  function showCtxMenu(x, y, items) {
    const m = $('ctx-menu'); m.hidden = false;
    m.innerHTML = items.map((it, i) => it[0] === '-' ? '<div class="ctx-sep"></div>'
      : `<button data-i="${i}" role="menuitem" class="${/delete/i.test(it[0]) ? 'danger' : ''}">${ctxIcon(it[0])}${escapeHtml(it[0])}</button>`).join('');
    if (typeof applyI18n === 'function') applyI18n();
    m.style.left = Math.max(4, Math.min(innerWidth - m.offsetWidth - 4, x)) + 'px';
    m.style.top = Math.max(4, Math.min(innerHeight - m.offsetHeight - 4, y)) + 'px';
    m.querySelectorAll('button').forEach(b => b.onclick = () => { m.hidden = true; items[Number(b.dataset.i)][1](); });
  }
  addEventListener('click', e => { if (!e.target.closest('#ctx-menu')) $('ctx-menu').hidden = true; });
  function commentMenu(e, a) {
    if (!a) return; showCtxMenu(e.clientX, e.clientY, [
      ['Edit comment', () => openComment(e.clientX, e.clientY, { ...a })],
      ['Delete comment', () => {
        const r = replay(); r.annotations = r.annotations.map(x => x.id === a.id ? { ...x, deleted: true, updated_at: new Date().toISOString() } : x);
        persistReplay(r); renderAll(); renderLibrary();
      }]]);
  }
  $('timeline').addEventListener('contextmenu', e => {
    e.preventDefault(); const r = replay(); if (!r) return;
    const rect = e.currentTarget.getBoundingClientRect(); setFrame(timelineMap(r, rect.width).frameAt(e.clientX - rect.left), { pause: true });
    showCtxMenu(e.clientX, e.clientY, [['Add comment', () => openComment(e.clientX, e.clientY, { frame: state.frame, round: r.rows[state.frame].round + 1 })]]);
  });
  for (const id of ['fm-p1', 'fm-p2']) $(id).addEventListener('contextmenu', e => {
    e.preventDefault(); const r = replay(); if (!r) return;
    const rect = e.currentTarget.getBoundingClientRect(); setFrame(fmFrameAt(e.currentTarget, e.clientX), { pause: true });
    showCtxMenu(e.clientX, e.clientY, [['Add comment', () => openComment(e.clientX, e.clientY, { frame: state.frame, round: r.rows[state.frame].round + 1 })]]);
  });
  $('stage-col').addEventListener('contextmenu', e => { e.preventDefault(); const r = replay(); if (!r) return; setFrame(state.frame, { pause: true }); showCtxMenu(e.clientX, e.clientY, [['Add comment', () => openComment(e.clientX, e.clientY, { frame: state.frame, round: r.rows[state.frame].round + 1 })]]); });
  addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!$('frameMeterOverlay').classList.contains('hidden')) return; /*modal handler closes it*/
    if (!$('comment-pop').hidden) { cancelComment(); return; }
    if (!$('ctx-menu').hidden) { $('ctx-menu').hidden = true; return; }
    if (!$('lib-menu').hidden) { $('lib-menu').hidden = true; return; }
    if (!$('review-drawer').hidden) return; /*review handler closes it*/
    if (state.occ) { state.occ = null; updateOccChip(); if (replay()) renderAll(); }
  });
  /*---------- misc ----------*/
  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  let toastTimer;
  function toast(msg, ms = 3500) {
    const el = $('toast');
    el.textContent = localizeToast(String(msg)); el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.hidden = true, ms);
  }
  function localizeToast(msg) {
    if (replayLang() !== 'jp') return msg;
    const exact = {
      'No .json files in that selection.': '選択内に .json ファイルがありません。',
      'No .json captures in that folder.': 'そのフォルダに .json リプレイがありません。',
      'Folder permission denied \u2014 use Load folder to pick it again.': 'フォルダ許可がありません — フォルダ読込から選び直してください。',
      'Combo added to Combo List': 'コンボをコンボリストへ追加しました',
      'No combo in scope to suggest on': '提案できるコンボが範囲内にありません',
      'Comment is empty': 'コメントが空です',
      'Comment saved': 'コメントを保存しました',
      'Key saved': 'キーを保存しました',
      'Click an input cell, then press its key': '入力セルをクリックして、キーを押してください',
      'Already in Combo List ✓': 'すでにコンボリストにあります ✓',
      'Suggested combo added to Combo List': '提案コンボをコンボリストへ追加しました',
      'Suggestion saved': '提案を保存しました',
      'Suggestion deleted': '提案を削除しました',
      'Load a replay first': '先にリプレイを読み込んでください',
      'JSZip unavailable': 'JSZip が利用できません',
      'AI review pack exported': 'AI分析用ファイルを書き出しました'
    };
    if (exact[msg]) return exact[msg];
    const pats = [
      [/^(.+): (\d+) new comment\(s\) merged\.$/, (m) => `${m[1]}: 新しいコメント ${m[2]} 件を取り込みました。`],
      [/^Imported (\d+) replay\(s\)(?: \((\d+) merged\))?\.$/, (m) => `リプレイ ${m[1]} 件を読み込みました${m[2] ? `（${m[2]} 件を統合）` : ''}。`],
      [/^Folder open failed: (.+)$/, (m) => `フォルダを開けませんでした: ${m[1]}`],
      [/^Write-back failed: (.+)$/, (m) => `ファイルへの書き戻しに失敗しました: ${m[1]}`],
      [/^Combo save failed: (.+)$/, (m) => `コンボの保存に失敗しました: ${m[1]}`],
      [/^Sample replay failed to load: (.+)$/, (m) => `サンプルリプレイの読込に失敗しました: ${m[1]}`],
      [/^(.+) copied$/, (m) => `${m[1]} をコピーしました`],
      [/^Press a key for (.+)$/, (m) => `${m[1]} のキーを押してください`],
      [/^AI review loaded: (\d+) new annotation\(s\)$/, (m) => `AIレビューを読込みました: 新しい注釈 ${m[1]} 件`],
      [/^AI review load failed: (.+)$/, (m) => `AI分析ファイルの読込に失敗しました: ${m[1]}`]
    ];
    for (const [re, fn] of pats) { const m = msg.match(re); if (m) return fn(m); }
    return msg;
  }

  /*JP i18n: exact-label dictionary for static + rendered UI text. EN is source; JP replaces whole text nodes / placeholders only, never user content (comments, review, notation, names).*/
  const I18N_JP = {
    'Dark': 'DARK', 'Light': 'LIGHT', 'DARK': 'DARK', 'LIGHT': 'LIGHT', 'COMBO LIST': 'COMBO LIST', 'FRAME DATA': 'FRAME DATA', 'COMBO TREE': 'COMBO TREE', 'REPLAY': 'REPLAY',
    'SAVED REPLAYS': '保存リプレイ', 'Load file': 'ファイル読込', 'Load folder': 'フォルダ読込', 'ADVANCED SEARCH': '詳細検索', 'T · Timeout': 'T · タイムアウト', 'D · Draw': 'D · 引き分け',
    'MATCH ANALYSIS': 'マッチ分析', 'TIMELINE': 'タイムライン', 'HEATMAP': 'ヒートマップ',
    'Reset layout': 'レイアウト初期化', 'AI Export': 'AI用出力', 'AI Load': 'AI分析読込', 'Review': 'レビュー', 'REVIEW': 'レビュー',
    'Round 1': 'ラウンド1', 'Round 2': 'ラウンド2', 'Round 3': 'ラウンド3', 'Round 4': 'ラウンド4', 'Round 5': 'ラウンド5', 'Full Match': 'フルマッチ',
    'Dealt': '与ダメ', 'Usage': '使用率', 'Combos': 'コンボ', 'OFFENSE': '攻撃', 'DEFENSE': '防御', 'RESOURCE': 'リソース',
    'Import a replay to begin': 'リプレイを読み込んで開始', 'No video loaded': '動画未読込', 'VIDEO': '動画',
    'Clear': 'クリア', 'Clear all': '全てクリア', 'Close': '閉じる', 'Cancel': 'キャンセル', 'Save': '保存', 'Delete': '削除', 'Edit': '編集', 'New': '新規',
    'Add to combo list': 'コンボリストに追加', 'Add suggested to list': '提案をコンボリストに追加', 'Combo Details': 'コンボ詳細',
    'Original combo': '元のコンボ', 'Same starter · your combo list': '同始動 · 自分のコンボリスト', 'Search combo list…': 'コンボリスト検索…',
    'Damage': 'ダメージ', 'Drive (bars)': 'ドライブ（本）', 'Reviewer': 'レビュアー', 'Notes': 'メモ', 'Search replays…': 'リプレイ検索…',
    'Favorites only': 'お気に入りのみ', 'Date · Newest': '日付 · 新しい順', 'Date · Oldest': '日付 · 古い順', 'Favorites first': 'お気に入り優先',
    'Match Type': '対戦タイプ', 'Rounds': 'ラウンド数', 'Flags': 'フラグ', 'Ranges': '範囲', 'Date': '日付', 'Show Replays': 'リプレイを表示',
    'Anti-air': '対空', 'Throws': '投げ', 'Throw escape': '投げ抜け', 'Drive Rush': 'ドライブラッシュ', 'Cancel Rush': 'キャンセルラッシュ',
    'Drive Parry': 'ドライブパリィ', 'Drive Reversal': 'ドライブリバーサル', 'Burnouts': 'バーンアウト', 'Burnout': 'バーンアウト',
    'Chip damage': '削りダメージ', 'Cross-ups': 'めくり', 'Stuns': 'スタン', 'Average combo damage': '平均コンボダメージ',
    'Comment': 'コメント', 'Comments': 'コメント', 'Add comment': 'コメント追加', 'Highlight': 'ハイライト',
    'Classic': 'クラシック', 'Modern': 'モダン', 'Random': 'ランダム', 'Both': '両方', 'Counter': 'カウンター', 'Punish Counter': 'パニッシュカウンター',
    /*character names (JP)*/
    'Ryu': 'リュウ', 'Luke': 'ルーク', 'Jamie': 'ジェイミー', 'Chun-Li': '春麗', 'Guile': 'ガイル', 'Kimberly': 'キンバリー', 'Juri': 'ジュリ', 'Ken': 'ケン',
    'Blanka': 'ブランカ', 'Dhalsim': 'ダルシム', 'E. Honda': 'エドモンド本田', 'Honda': '本田', 'Dee Jay': 'ディージェイ', 'Manon': 'マノン', 'Marisa': 'マリーザ',
    'Zangief': 'ザンギエフ', 'Lily': 'リリー', 'Cammy': 'キャミィ', 'Rashid': 'ラシード', 'Ed': 'エド', 'Akuma': '豪鬼', 'M. Bison': 'ベガ', 'Terry': 'テリー',
    'Mai': '舞', 'Elena': 'エレナ', 'Sagat': 'サガット', 'C. Viper': 'C.ヴァイパー', 'C.Viper': 'C.ヴァイパー', 'Alex': 'アレックス', 'Ingrid': 'イングリッド',
    'Yasmine': 'ヤスミン', 'Yasmin': 'ヤスミン', 'Arjun': 'アルジュン',
    /*analysis categories + universal stat rows*/
    'PC / C inflicted': 'PC / C 発生', 'Whiffs punished': '空振り確反', 'Avg PC damage': '平均PCダメージ', 'Cancel Drive Rush': 'キャンセルラッシュ',
    'DI hit / attempts': 'DIヒット / 試行', 'DI punish counter': 'DIパニッシュカウンター', 'DI blocked': 'DIガード', 'DI wall splat': 'DI壁ドン',
    'DI combo damage': 'DIコンボダメージ', 'Overdrive (bars spent)': 'OD（消費本数）', 'Throws landed': '投げ成功',
    'Max combo damage': '最大コンボダメージ', 'White damage (converted)': '白ダメージ（変換）', 'Stun combo damage': 'スタンコンボダメージ',
    'Carry distance': '運び距離', 'Corner damage': '壁ダメージ', 'Avg corner damage': '平均壁ダメージ', 'SA damage': 'SAダメージ',
    'SA conversion': 'SA変換率', 'Time cornered': '壁に追い詰められた時間',
    'Perfect Parry (strike)': 'ジャストパリィ（打撃）', 'Perfect Parry (projectile)': 'ジャストパリィ（弾）',
    'DI parried': 'DIパリィ', 'DI perfect parried': 'DIジャストパリィ', 'DI counter': 'DIカウンター', 'Overheads blocked': '中段ガード', 'Whiffs': '空振り', 'Gaps': '隙間', 'Missed punishes': '確定反撃ミス', 'Slow punishes': '確定反撃が遅い', 'Gaps missed': '割り込みミス', 'Gaps slow': '割り込みが遅い', 'Gaps taken': '割り込み成功', 'HELP': 'ヘルプ', 'INFO': '情報', 'Cornered time': '端に追い詰められた時間', 'Timeline': 'タイムライン', 'Replay page guide': 'リプレイページガイド', 'Match Analysis': 'マッチ分析', 'Comments & suggestions': 'コメントと提案', 'Panels': 'パネル', 'Punish': '確定反撃', 'Pressure': '攻め', 'Drive Impact': 'ドライブインパクト', 'Damage': 'ダメージ', 'Corner': '画面端', 'Air defense': '対空', 'Parry': 'パリィ', 'Blockstring': '連携', 'Escape': '脱出',
    'Invincible reversal': '無敵技リバーサル', 'Corner escapes / episodes': '壁脱出 / エピソード', 'Corner side switches': '壁入れ替え',
    'Burnout damage taken': 'バーンアウト被ダメージ',
    'Drive bars used': 'ドライブ使用本数', 'Drive efficiency (dmg/bar)': 'ドライブ効率（ダメ/本）', 'Drive damage inflicted': '与ドライブダメージ',
    'Drive at max waste': 'ドライブ最大無駄時間', 'SA at max waste': 'SA 最大無駄時間',
    /*character specifics heads + rows*/
    'PROJECTILE': '弾', 'Projectiles thrown': '弾発射', 'Projectile hits': '弾ヒット', 'Projectile blocked': '弾ガード', 'Punished throwing': '発射狩られ',
    'TELEPORT': 'テレポート', 'Teleports': 'テレポート回数', 'Ground teleports': '地上テレポート', 'Air teleports': '空中テレポート',
    'Teleport conversions': 'テレポート変換', 'Teleport conversion damage': 'テレポート変換ダメージ', 'Punished teleporting': 'テレポート狩られ', 'Teleport side switches': 'テレポート入れ替え',
    'STANCE': '構え', 'Stance entries': '構え移行', 'Time in stance': '構え時間', 'Stance attacks': '構え攻撃', 'Stance attack damage': '構え攻撃ダメージ',
    'SPECIAL THROWS': 'コマンド投げ', 'Special throw attempts': 'コマンド投げ試行', 'Special throws landed': 'コマ投げ成功',
    'Special throw damage': 'コマ投げダメージ', 'Special throw combo damage': 'コマ投げコンボダメージ', 'Throw combos': '投げコンボ',
    'ARMOR': 'アーマー', 'Armor absorbs': 'アーマー吸収', 'Damage through armor': 'アーマー被ダメージ', 'Armor conversions': 'アーマー変換',
    'ATEMI': '当て身', 'Atemi attempts': '当て身試行', 'Atemi triggered': '当て身成立', 'Atemi damage': '当て身ダメージ',
    'TIMING': 'タイミング', 'Perfect damage': 'パーフェクトダメージ', 'Flash Knuckle attempts': 'フラッシュナックル試行', 'Perfect Flash Knuckle': 'パーフェクト・フラッシュナックル',
    'Sonic Boom attempts': 'ソニックブーム試行', 'Perfect Sonic Boom': 'パーフェクト・ソニックブーム',
    'Somersault Kick attempts': 'サマーソルトキック試行', 'Perfect Somersault Kick': 'パーフェクト・サマーソルトキック', 'Sonic Breaks': 'ソニックブレイク',
    'STOCK': 'ストック', 'FUHA STOCK': '風破ストック', 'Fuha stores': '風破ストック回数', 'Fuha releases': '風破解放', 'Fuha release damage': '風破解放ダメージ',
    'Fuha conversion': '風破変換率', 'Fuha unspent at round end': 'ラウンド終了時残り風破',
    'DOLL': '人形', 'Dolls placed': '人形設置', 'Doll charges': '人形チャージ', 'Doll conversions': '人形変換', 'Doll restocks': '人形補充',
    'DRINK STOCK': '酒ストック', 'Drinks': '飲酒', 'Max drink level': '最大酒レベル', 'Time at Lv3+': 'Lv3以上時間',
    'MEDAL STOCK': 'メダルストック', 'Medals gained': 'メダル獲得', 'Highest medal level': '最高メダルレベル',
    'CAN STOCK': '缶ストック', 'Cans thrown': '缶投擲', 'Can refills': '缶補充', 'Can damage': '缶ダメージ', 'Can conversions': '缶変換',
    'FOCUS STOCK': '気合溜めストック', 'FLAME STOCK': '焔ストック', 'CREST STOCK': '紋章ストック', 'WIND STOCK': '風ストック', 'BAYANI STOCK': 'バヤニストック',
    'Crest charges': '紋章チャージ', 'Bayani charges': 'バヤニチャージ', 'Focus charges': '気合溜めチャージ',
    'Flame charges': '焔チャージ', 'Wind charges': '風チャージ', 'Charges': 'チャージ',
    'Stock spends': 'ストック消費', 'Powered uses': '強化使用',
    'SA1 INSTALL': 'SA1自己強化', 'SA2 INSTALL': 'SA2自己強化', 'SA2 INSTALL (FSE)': 'SA2自己強化（風水エンジン）',
    'SUMO SPIRIT': '肩屋入り', 'Spirit charges': '肩屋入りチャージ', 'Powered Harite': '強化張り手', 'Powered specials': '強化必殺技', 'Powered damage': '強化ダメージ',
    'SUMO STEP': '相撲ステップ', 'Sumo Step uses': '相撲ステップ使用', 'Sumo Step damage': '相撲ステップダメージ', 'Sumo Step conversions': '相撲ステップ変換',
    'POISON': '毒', 'Poison applications': '毒付与', 'Poison uptime': '毒継続時間', 'Poison DOT damage': '毒DOTダメージ', 'Damage while poisoned': '毒中ダメージ',
    'BOMB': '爆弾', 'Bombs planted': '爆弾設置', 'Bomb uptime': '爆弾継続時間', 'Bomb damage': '爆弾ダメージ', 'Bomb combos': '爆弾コンボ',
    'Bomb combo damage': '爆弾コンボダメージ', 'Bomb conversions': '爆弾変換',
    'HEAL': '回復', 'HP healed': '回復量', 'Heal duration': '回復時間', 'Damage taken while healing': '回復中被ダメージ',
    'SA2 heal activations': 'SA2回復発動', 'SA2 activations': 'SA2発動', 'SA2 damage': 'SA2ダメージ', 'Damage during SA2': 'SA2中ダメージ',
    'Drive damage during SA2': 'SA2中ドライブダメージ', 'SA2 COMBOS': 'SA2コンボ', 'SA2 combos': 'SA2コンボ数', 'SA2 combo damage': 'SA2コンボダメージ',
    'SA2 max hits': 'SA2最大ヒット', 'Max SA2 combo': '最大SA2コンボ', 'SA2 PERFECT': 'SA2パーフェクト', 'Perfect SA2 rate': 'SA2パーフェクト率',
    'SA2 PRESSURE': 'SA2圧力', 'Arabian Cyclone uses': 'アラビアンサイクロン使用', 'Tempest Moon uses': 'テンペストムーン使用',
    'WIND': '風', 'Wind damage': '風ダメージ', 'Powered wind uses': '強化風使用',
    'Install activations': '自己強化発動', 'Install duration': '自己強化時間', 'Install damage': '自己強化中ダメージ',
    'Install Drive damage': '自己強化中・ドライブダメージ', 'Install unused at round end': 'ラウンド終了時残り自己強化',
    'Efficiency (damage/sec)': '効率（ダメ/秒）', 'Efficiency (Drive/sec)': '効率（ドライブ/秒）', 'Drive saved': '節約ドライブ',
    /*library / filter / modal / misc UI*/
    'P1 Character': 'P1キャラクター', 'P2 Character': 'P2キャラクター', 'P1 Rank': 'P1ランク', 'P2 Rank': 'P2ランク',
    'P1 Control': 'P1操作タイプ', 'P2 Control': 'P2操作タイプ', 'P1 Player': 'P1プレイヤー', 'P2 Player': 'P2プレイヤー',
    'Replay ID': 'リプレイID', 'MR (either)': 'MR（どちらか）', 'LP (either)': 'LP（どちらか）', 'Ranked': 'ランクマッチ', 'Online': 'オンライン',
    'Favorite': 'お気に入り', 'Suggested combo': '提案コンボ', 'Obsolete': '旧データ', 'Current data': '現行データ', 'Sample': 'サンプル', 'Incomplete': '未完了',
    'SAMPLE': 'サンプル', 'OBSOLETE': '旧データ', 'WIN': '勝利', 'LOSE': '敗北', 'Ranked Match': 'ランクマッチ',
    'Library': 'ライブラリ', 'Replay view': 'リプレイ画面', 'Analysis': '分析', 'AI review': 'AIレビュー', 'Author': '作者', 'Extra Notes': '追加メモ', 'Oki': '起き攻め', 'Auto Input': '自動入力', 'Overwrite': '上書き', 'Keyboard': 'キーボード',
    'This Combo': 'このコンボ', 'Starter': '始動', 'Average': '平均', 'Average per': '平均', 'Top': 'トップ', 'Top Combo': 'トップコンボ',
    'Frame Advantage': 'フレーム有利', 'Carry': '運び', 'D Gauge spent': 'Dゲージ消費', 'D Gauge Damage': 'Dゲージダメージ',
    'D Gauge Delta': 'Dゲージ差分', 'D Gauge Efficiency': 'Dゲージ効率', 'SA Gauge Gain': 'SAゲージ増加',
    'Drop replay JSON files': 'リプレイJSONをドロップ', 'Load': '読込', 'File': 'ファイル', 'OFF': 'OFF', 'ON': 'ON',
    'First Attack': 'ファーストアタック', 'Counter Hit': 'カウンターヒット', 'Drive Impact': 'ドライブインパクト',
    'Wall Splat': '壁ドン', 'Guard': 'ガード', 'Hit': 'ヒット',
    'Key moments': 'キーモーメント', 'Mesh': '網掛け', 'No occurrences': '発生なし', 'Occurrences': '発生箇所',
    'Note on this stat…': 'このスタッツへのメモ…', 'Note for this moment…': 'この場面へのメモ…',
    'RYU': 'リュウ', 'LUKE': 'ルーク', 'JAMIE': 'ジェイミー', 'CHUN-LI': '春麗', 'GUILE': 'ガイル', 'KIMBERLY': 'キンバリー', 'JURI': 'ジュリ', 'KEN': 'ケン',
    'BLANKA': 'ブランカ', 'DHALSIM': 'ダルシム', 'E. HONDA': 'エドモンド本田', 'DEE JAY': 'ディージェイ', 'MANON': 'マノン', 'MARISA': 'マリーザ',
    'ZANGIEF': 'ザンギエフ', 'LILY': 'リリー', 'CAMMY': 'キャミィ', 'RASHID': 'ラシード', 'ED': 'エド', 'AKUMA': '豪鬼', 'M. BISON': 'ベガ', 'TERRY': 'テリー',
    'MAI': '舞', 'ELENA': 'エレナ', 'SAGAT': 'サガット', 'C. VIPER': 'C.ヴァイパー', 'ALEX': 'アレックス', 'INGRID': 'イングリッド', 'YASMINE': 'ヤスミン', 'ARJUN': 'アルジュン',
    'DRAW': 'ドロー', 'Online Match': 'オンラインマッチ', 'No replays match.': '一致するリプレイなし',
    'RYU · SPECIFICS': 'リュウ · 固有', 'LUKE · SPECIFICS': 'ルーク · 固有', 'JAMIE · SPECIFICS': 'ジェイミー · 固有', 'CHUN-LI · SPECIFICS': '春麗 · 固有',
    'GUILE · SPECIFICS': 'ガイル · 固有', 'KIMBERLY · SPECIFICS': 'キンバリー · 固有', 'JURI · SPECIFICS': 'ジュリ · 固有', 'KEN · SPECIFICS': 'ケン · 固有',
    'BLANKA · SPECIFICS': 'ブランカ · 固有', 'DHALSIM · SPECIFICS': 'ダルシム · 固有', 'E. HONDA · SPECIFICS': 'エドモンド本田 · 固有', 'DEE JAY · SPECIFICS': 'ディージェイ · 固有',
    'MANON · SPECIFICS': 'マノン · 固有', 'MARISA · SPECIFICS': 'マリーザ · 固有', 'ZANGIEF · SPECIFICS': 'ザンギエフ · 固有', 'LILY · SPECIFICS': 'リリー · 固有',
    'CAMMY · SPECIFICS': 'キャミィ · 固有', 'RASHID · SPECIFICS': 'ラシード · 固有', 'ED · SPECIFICS': 'エド · 固有', 'AKUMA · SPECIFICS': '豪鬼 · 固有',
    'M. BISON · SPECIFICS': 'ベガ · 固有', 'TERRY · SPECIFICS': 'テリー · 固有', 'MAI · SPECIFICS': '舞 · 固有', 'ELENA · SPECIFICS': 'エレナ · 固有',
    'SAGAT · SPECIFICS': 'サガット · 固有', 'C. VIPER · SPECIFICS': 'C.ヴァイパー · 固有', 'ALEX · SPECIFICS': 'アレックス · 固有', 'INGRID · SPECIFICS': 'イングリッド · 固有',
    'YASMINE · SPECIFICS': 'ヤスミン · 固有', 'ARJUN · SPECIFICS': 'アルジュン · 固有', 'JP · SPECIFICS': 'JP · 固有', 'A.K.I. · SPECIFICS': 'A.K.I. · 固有',
    'SPECIFICS': '固有', 'Delete comment': 'コメント削除', 'Edit comment': 'コメント編集', 'You': '自分', 'Coach': 'コーチ',
    'Add suggested combo to combo list': '提案コンボをコンボリストへ追加', 'Average of combos with the same D gauge spent': '同じDゲージ消費コンボの平均',
    'Average of combos with the same starter': '同じ始動コンボの平均', 'Back 5 seconds': '5秒戻る', 'Back 5s': '5秒戻る',
    'Clear occurrence highlight': '該当箇所ハイライトを消す', 'Clear occurrence highlight (Esc)': '該当箇所ハイライトを消す (Esc)',
    'Clear the review and write a new one': 'レビューを消して新しく書く', 'Click to copy replay ID': 'クリックでリプレイIDをコピー',
    'Clock-frozen / burnout / install mesh': '時間停止 / バーンアウト / 自己強化の網掛け', 'Close advanced search': '詳細検索を閉じる',
    'Close review': 'レビューを閉じる', 'Close without saving': '保存せず閉じる', 'Combo details guide': 'コンボ詳細ガイド',
    'Combo input section': 'コンボ入力セクション', 'Comment editor': 'コメント編集', 'Comments on timeline and frame meter': 'タイムラインとフレームメーターのコメント',
    'Converted with Drive Rush': 'ドライブラッシュで変換', 'Date from': '開始日', 'Date to': '終了日', 'Delete suggestion': '提案を削除',
    'Drag to resize': 'ドラッグでサイズ変更', 'Drag to resize stage': 'ドラッグでステージのサイズ変更', 'Drag to resize timeline': 'ドラッグでタイムラインのサイズ変更',
    'Edit the review markdown': 'レビューを編集', 'Embedded video': '埋め込み動画', 'Export evidence pack for AI review': 'AIレビュー用パックを書き出し',
    'Forward 5 seconds': '5秒進む', 'Forward 5s': '5秒進む',
    'Frame meter — drag to scrub, right-click to comment': 'フレームメーター — ドラッグで移動、右クリックでコメント',
    'Full Match, has comments/suggestions': 'フルマッチ、コメント/提案あり', 'Has comments/suggestions': 'コメント/提案あり',
    'Highlight the selected text': '選択テキストをハイライト', 'In combo list': 'コンボリスト登録済み', 'Key-moment capsules and lines': 'キーモーメントのカプセルとライン',
    'LP maximum': 'LP上限', 'LP minimum': 'LP下限', 'Lab Monster SF6 Home': 'Lab Monster SF6 ホーム', 'Language select': '言語選択',
    'Library guide': 'ライブラリガイド', 'Load AI review zip / JSON': 'AIレビュー zip / JSON を読込', 'Load a folder of replays': 'リプレイフォルダを読込',
    'Load replay files': 'リプレイファイルを読込', 'MR maximum': 'MR上限', 'MR minimum': 'MR下限', 'Match review': '試合レビュー',
    'Mode select': 'モード選択', 'Next key moment': '次のキーモーメント', 'Open the match review. Esc or click outside closes': '試合レビューを開く。Escまたは外側クリックで閉じる',
    'P1 frame meter': 'P1フレームメーター', 'P1 player name': 'P1プレイヤー名', 'P2 frame meter': 'P2フレームメーター', 'P2 player name': 'P2プレイヤー名',
    'Play': '再生', 'Pause': '一時停止', 'Play / pause (Space)': '再生 / 一時停止 (Space)', 'Playback speed': '再生速度', 'Position heatmap': '位置ヒートマップ',
    'Previous key moment': '前のキーモーメント', 'Random select': 'ランダムセレクト', 'Rank among combos with the same D gauge spent': '同じDゲージ消費コンボ中の順位',
    'Rank among combos with the same starter': '同じ始動コンボ中の順位', 'Reload replay library': 'リプレイライブラリを再読込', 'Remove from library': 'ライブラリから削除',
    'Replay guide': 'リプレイガイド', 'Replay predates current frame data; captured values are accurate, but derived labels may mismatch': '現在のフレームデータより古いバージョンのリプレイです。リプレイのデータは正確ですが、齟齬が生じる場合があります',
    'Reset layout proportions': 'レイアウト比率を初期化', 'Review markdown editor': 'レビューを編集', 'Save suggestion': '提案を保存',
    'Search combo list': 'コンボリスト検索', 'Search replays': 'リプレイ検索', 'Sort replays': 'リプレイ並び替え', 'Step +1f': '1f進む', 'Step −1f': '1f戻る',
    'Step back 1 frame': '1フレーム戻る', 'Step forward 1 frame': '1フレーム進む', 'Stock': 'ストック', 'Theme toggle': 'テーマ切替',
    'Toggle light theme': 'ライトテーマ切替', 'This combo values': 'このコンボの値', 'Top combo among combos with the same D gauge spent': '同じDゲージ消費でトップのコンボ',
    'Top combo among combos with the same starter': '同じ始動でトップのコンボ', 'Top value among combos with the same D gauge spent': '同じDゲージ消費でのトップ値',
    'Top value among combos with the same starter': '同じ始動でのトップ値', 'Use as suggestion': '提案として使う', 'Video URL': '動画URL', 'Video view': '動画表示',
    'View suggested combo': '提案コンボを見る', 'Suggest a combo': 'コンボを提案', 'Add to combo list': 'コンボリストへ追加', 'Suggest combo': 'コンボを提案',
    'Character A–Z': 'キャラクター名順', 'Score (P1–P2)': 'スコア (P1–P2)', 'Win condition (any round)': '勝利条件（いずれかのラウンド）',
    'Within a group: OR · Across groups: AND': 'グループ内: OR · グループ間: AND', 'Combo': 'コンボ', 'Next': '次へ', 'Prev': '前へ', 'Help': 'ヘルプ',
    'Choose a video file, or paste a YouTube / Vimeo / Twitch / Bilibili / mp4 URL below.': '動画ファイルを選ぶか、下に YouTube / Vimeo / Twitch / Bilibili / mp4 のURLを貼ってください。',
    'Files stay on this machine — nothing is uploaded.': 'ファイルはこのデバイスに留まり、アップロードされません。',
    'Control buttons can control the video, but the timelineis not synced.': '操作ボタンで動画を操作できますが、 タイムラインは連動していません。',
    'Player name…': 'プレイヤー名…', 'Replay ID…': 'リプレイID…', 'Min': '最小', 'Max': '最大',
    'Write the review in markdown. Cite moments as [R2 66.2] to link them to the replay.': 'レビューを書いてください。[R2 66.2] のように書くと該当箇所にジャンプできます。',
    'Unfavorite': 'お気に入り解除', 'Delete': '削除', 'Import a replay to begin': 'リプレイを読み込んでください',
    'Clear review?': 'レビューを削除しますか？', 'Video could not be loaded': '動画を読み込めませんでした',
    'Use a local file, a direct mp4 URL, or a YouTube / Vimeo / Twitch / Bilibili link.': 'ローカルファイル、mp4の直接URL、または YouTube / Vimeo / Twitch / Bilibili のリンクを使ってください。',
    'Combo Details': 'コンボ詳細', 'Counter': 'カウンター', 'Punish Counter': 'パニッシュカウンター', 'Classic': 'クラシック', 'Modern': 'モダン',
    'Drink level': '酒レベル', 'cancel': 'キャンセル', 'juggle / wait': '追撃 / 待機',
    'SORT': '並び替え', 'INSTALL': '自己強化', 'No video loaded': '動画未読込', 'clock frozen': '時間停止', 'burnout': 'バーンアウト', 'install': '自己強化',
    'RANK': '順位', 'Jump': 'ジャンプ', 'Replay': 'REPLAY',
    'No replays loaded — import LabMonsterCapture': 'リプレイ未読込 — LabMonsterCapture の', 'files.': 'ファイルを読み込んでください。',
    'Sync point: round clock 99→98 · transport controls drive the video': '同期ポイント: ラウンド時計 99→98 · 再生コントロールで動画も操作できます',
    'Unofficial reference built for lab work. Many assets &copy; CAPCOM CO., LTD.': '研究用の非公式リファレンス。各種素材 © CAPCOM CO., LTD.',
    'Round': 'ラウンド', 'Full': 'フル', 'via': '経由', 'Random': 'ランダム', 'New Challenger': 'ニューチャレンジャー', 'No rank': 'ランクなし',
    'Rookie': 'ルーキー', 'Iron': 'アイアン', 'Bronze': 'ブロンズ', 'Silver': 'シルバー', 'Gold': 'ゴールド', 'Platinum': 'プラチナ', 'Diamond': 'ダイヤモンド',
    'Master': 'マスター', 'High Master': 'ハイマスター', 'Grand Master': 'グランドマスター', 'Ultimate Master': 'アルティメットマスター', 'LEGEND': 'レジェンド',
    'V · Victory (normal KO)': 'V · 通常KO', 'C · Chip finish': 'C · 削りKO', 'T · Time Up': 'T · タイムアップ', 'D · Draw': 'D · 引き分け',
    'OD · Overdrive finish': 'OD · オーバードライブKO', 'SA · Super Art finish': 'SA · SA KO', 'CA · Critical Art finish': 'CA · CA KO', 'P · Perfect': 'P · パーフェクト',
    'Throw Escape': '投げ抜け', 'Reversal': 'リバーサル', 'Perfect Parry': 'ジャストパリィ', 'Fuha stock': '風破ストック', 'Dolls': 'ブランカちゃん人形', 'Spray cans': 'スプレー缶', 'Medals': 'メダル', 'Focus': '気合', 'Wind': '風', 'Flame': '焔', 'Crests': '紋章', 'Sumo Spirit': '肩屋入り'
  };
  const I18N_EN = Object.fromEntries(Object.entries(I18N_JP).map(([en, jp]) => [jp, en])); I18N_EN.REPLAY = 'REPLAY'; /*reverse map: 'Replay'->'REPLAY' would otherwise win*/
  function applyI18n() {
    const emptyText = $('stage-empty-text');
    if (emptyText) emptyText.innerHTML = replayLang() === 'jp'
      ? '<code>replay_*.json</code> を読み込むか、<br>ライブラリの<b>読込</b>を使ってください。'
      : 'Load <code>replay_*.json</code> captures,<br>or use <b>Load</b> in the library.';
    const dict = replayLang() === 'jp' ? I18N_JP : I18N_EN;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: n => n.parentElement && !n.parentElement.closest('script,style,textarea,[contenteditable],#review-body,.cd-same-notation,.lib-name,.hud-player') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
    });
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(n => {
      const t = n.nodeValue.trim(); if (dict[t]) n.nodeValue = n.nodeValue.replace(t, dict[t]);
      /*specifics value units: 1.2 bars / 0.12 bars/s*/
      else if (replayLang() === 'jp') n.nodeValue = n.nodeValue.replace(/([\d.]+) bars\/s\b/g, '$1 本/秒').replace(/([\d.]+) bars\b/g, '$1 本');
      else n.nodeValue = n.nodeValue.replace(/([\d.]+) 本\/秒/g, '$1 bars/s').replace(/([\d.]+) 本/g, '$1 bars');
    });
    document.querySelectorAll('[placeholder]').forEach(el => { if (dict[el.placeholder]) el.placeholder = dict[el.placeholder]; });
    document.querySelectorAll('[title]').forEach(el => { const t = el.getAttribute('title'); if (dict[t]) el.setAttribute('title', dict[t]); });
    document.querySelectorAll('[aria-label]').forEach(el => { const t = el.getAttribute('aria-label'); if (dict[t]) el.setAttribute('aria-label', dict[t]); });
    document.querySelectorAll('option').forEach(el => { if (!el.dataset.en) el.dataset.en = el.textContent.trim(); const en = el.dataset.en; el.textContent = replayLang() === 'jp' && I18N_JP[en] ? I18N_JP[en] : en; });
  }
  function renderAll() {
    const r = replay();
    renderStatic(r);
    renderRoundToggle(r);
    renderBottom(r);
    renderAnalysis(r);
    if (r) renderFrame();
    else {
      $('timer').textContent = '99';
      $('detail-headline').textContent = 'Import a replay to begin';
      $('detail-desc').textContent = '';
      $('tl-lane').innerHTML = '';
      const ctx = $('timeline').getContext('2d');
      ctx.clearRect(0, 0, $('timeline').width, $('timeline').height);
    }
    applyI18n();
  }
  renderLibrary();
  renderAll();

  /*Default sample: anonymized Juri vs Blanka proof match (names xxxxxx, no short_id/Buckler link). Data is gzip+base64 in a separate script, loaded lazily only until the user removes the sample.*/
  let sampleLoading = false;
  async function loadSampleReplay() {
    if (state.sampleTrashed || sampleLoading || [...state.library.values()].some(r => r.isSample)) return;
    sampleLoading = true;
    try {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'assets/js/replay_sample_data.js';
        s.onload = resolve; s.onerror = reject;
        document.head.append(s);
      });
      const b64 = window.LM_SAMPLE_REPLAY_GZIP_B64;
      delete window.LM_SAMPLE_REPLAY_GZIP_B64;
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      const parsed = parseReplay(JSON.parse(await new Response(stream).text()), 'sample');
      parsed.isSample = true;
      try { localStorage.setItem('lm-replay-sample-id', parsed.id); } catch { }
      if (!state.library.has(parsed.id)) {
        // Restore saved SAMPLE comments/suggestions, review, favorite.
        try {
          const saved = JSON.parse(localStorage.getItem('lm-replay-sample-comments') || 'null');
          if (Array.isArray(saved)) parsed.annotations = saved;
          const savedReview = JSON.parse(localStorage.getItem('lm-replay-sample-review') || 'null');
          if (savedReview) parsed.review = savedReview;
          if (localStorage.getItem('lm-replay-sample-favorite') === '1') state.favorites.add(parsed.id);
        } catch { }
        parsed._commentsLoaded = true;
        state.library.set(parsed.id, parsed);
      }
      if (!state.selectedId) {
        const st = $('import-status');
        if (/^(No replays loaded|Sample replay)/.test(st.textContent))
          st.textContent = replayLang() === 'jp' ? 'サンプルリプレイを読込みました — リプレイを読み込むと追加できます。' : 'Sample replay loaded — import your captures to add more.';
        selectReplay(parsed.id);
      } else renderLibrary();
      return parsed;
    } catch (err) {
      console.warn('Sample replay unavailable:', err);
      $('import-status').textContent = (replayLang() === 'jp' ? 'サンプルリプレイの読込に失敗しました: ' : 'Sample replay failed to load: ') + (err?.message || err);
      toast('Sample replay failed to load: ' + (err?.message || err), 6000);
      renderLibrary();
    } finally { sampleLoading = false; }
  }
  loadSampleReplay();
  autoScanRememberedFolder();

  /*Replay ID click-to-copy*/
  $('hud-replay-id').onclick = async () => {
    const id = $('hud-replay-id').textContent; if (!id) return;
    try { await navigator.clipboard.writeText(id); toast(`${id} copied`); } catch { /*clipboard unavailable*/ }
  };


  /*Suggest modal copies combo-detail modal + bottom input section verbatim; stored as 'Suggested combo' annotation.*/
  let suggestCtx = null;
  const cdEl = () => $('comboDetailsCommandEdit');
  const cdNotation = () => (cdEl().textContent || '').trim();
  function suggestionFor(r, side, s) { return r.annotations.find(a => !a.deleted && a.category === 'Suggested combo' && a.frame === s.frame && a.side === side); }
  /*Auto Input/Overwrite share combo-page prefs; calc from combo_calc_index (scaled damage, Drive/SA, advantage), manual fields tracked.*/
  const cdAuto = { enabled: true, overwrite: false, manual: new Set() };
  function cdAutoLoadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem('sf6_combo_ui_prefs_v1') || '{}');
      cdAuto.enabled = p.autoInputEnabled !== false; cdAuto.overwrite = p.autoInputOverwriteManual === true;
    } catch (e) { }
  }
  function cdAutoSavePrefs() {
    try {
      const p = JSON.parse(localStorage.getItem('sf6_combo_ui_prefs_v1') || '{}');
      p.autoInputEnabled = cdAuto.enabled; p.autoInputOverwriteManual = cdAuto.overwrite;
      localStorage.setItem('sf6_combo_ui_prefs_v1', JSON.stringify(p));
    } catch (e) { }
  }
  function cdAutoUi() {
    const jp = replayLang() === 'jp';
    const set = (id, on) => {
      const e = $(id); if (!e) return;
      e.classList.toggle('active', !!on); e.setAttribute('aria-pressed', on ? 'true' : 'false');
    };
    set('comboDetailsToggleAutoInputOn', cdAuto.enabled); set('comboDetailsToggleAutoInputOff', !cdAuto.enabled);
    set('comboDetailsToggleAutoInputOverwriteOn', cdAuto.overwrite); set('comboDetailsToggleAutoInputOverwriteOff', !cdAuto.overwrite);
    ['comboDetailsToggleAutoInputOverwriteOn', 'comboDetailsToggleAutoInputOverwriteOff'].forEach(id => {
      const e = $(id); if (e) { e.disabled = !cdAuto.enabled; e.classList.toggle('is-disabled', !cdAuto.enabled); }
    });
    const l1 = $('comboDetailsToggleAutoInputLabel'), l2 = $('comboDetailsToggleAutoInputOverwriteLabel');
    if (l1) l1.textContent = jp ? '自動入力' : 'Auto Input';
    if (l2) l2.textContent = jp ? '上書き' : 'Overwrite';
    const wrap = $('comboDetailsAutoToggleWrap');
    if (wrap) wrap.title = jp ? '自動入力（ベータ）: 提案コンボのダメージ等を自動計算。上書きONで手動入力も置き換えます'
      : 'Auto Input (beta): calculates suggested combo damage etc. Overwrite also replaces manual values';
  }
  function cdTokens() {
    return cdNotation().split(/\s*(?:>>|>|›)\s*/).map(t => t.trim()).filter(Boolean);
  }
  function cdLookup(token) {
    if (!frameIndex || !suggestCtx) return null;
    const r = replay(), slug = charSlug(r.players[suggestCtx.side].name);
    const mode = r.players[suggestCtx.side].commandType === 1 ? 'modern' : 'classic';
    const t = String(token || '').replace(/\s+/g, '').toUpperCase();
    const variants = [t, t.replace(/PP|KK/g, 'ANYANY'), t.replace(/([0-9\]])[PK]$/, '$1ANY'),
      t.replace(/ANYANY/g, 'PP'), t.replace(/ANY/g, 'P'), t.replace(/ANY/g, 'K')];
    for (const v of variants) {
      const rec = frameIndex.byToken.get(`${slug}|${mode}|${v}`) || frameIndex.byToken.get(`${slug}|${v}`);
      if (rec) return rec;
    }
    return null;
  }
  function cdBaseDamage(e) {
    if (!e) return 0;
    const dmg = e.damage;
    if (typeof dmg === 'number' && dmg > 0) return dmg;
    const m = String(dmg || '').match(/(\d+)\s*[x×]\s*(\d+)/i);
    if (m) return Number(m[1]) * Number(m[2]);
    const n = parseInt(String(dmg || '').replace(/[^0-9]/g, ''), 10);
    if (Number.isFinite(n) && n > 0) return n;
    return Number(e.mmdk_combined_damage_sum) || Number(e.mmdk_damage_sum) || 0;
  }
  function cdScaleRule(e) {
    const pct = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(n, 100) / 100 : null; };
    const src = String((e && e.combo_scale) || '');
    const fromText = re => { const m = src.match(re); return m ? Number(m[1]) / 100 : null; };
    return {
      initial: pct(e && e.mmdk_scaling_start) ?? fromText(/始動補正\s*([0-9.]+)\s*%/),
      combo: pct(e && e.mmdk_scaling_combo) ?? fromText(/コンボ補正\s*([0-9.]+)\s*%/),
      immediate: pct(e && e.mmdk_scaling_inst) ?? fromText(/即時補正\s*([0-9.]+)\s*%/),
      multiplier: fromText(/乗算補正\s*([0-9.]+)\s*%/),
      minimum: fromText(/(?:最低(?:保証)?補正|下限)\s*([0-9.]+)\s*%/)
    };
  }
  function cdAutoCalc() {
    if (!cdAuto.enabled || !suggestCtx) return;
    const toks = cdTokens(); if (!toks.length) return;
    const recs = toks.map(cdLookup);
    const calc = firstMult => {
      let total = 0, hits = 0, scaling = 1, penalty = 0.1, first = true;
      toks.forEach((tok, i) => {
        const rec = recs[i], e = rec && rec.entry;
        const base = cdBaseDamage(e);
        const rule = cdScaleRule(e || {});
        if (!base) { if (rule.multiplier != null) { scaling *= (1 - rule.multiplier); penalty *= (1 - rule.multiplier); } return; }
        hits += 1;
        let before = scaling;
        if (hits > 2) before = Math.max(0.08, before - penalty);
        if (hits > 1 && rule.immediate != null) before = Math.max(0.08, before - rule.immediate);
        const name = String((e && (e.move_name_jp || e.move_name_en)) || '');
        let min = /SA3|CA/.test(name) ? 0.5 : /SA2/.test(name) ? 0.4 : /SA1/.test(name) ? 0.3 : 0.08;
        if (rule.minimum) min = Math.max(min, rule.minimum);
        const applied = Math.max(min, Math.floor(before * 100 + 1e-9) / 100);
        total += base * applied * (first ? firstMult : 1); first = false;
        let next = before;
        if (hits === 1 && rule.initial != null) next = Math.min(next, 1 - rule.initial);
        if (hits > 1 && rule.combo != null) next = Math.min(next, 1 - rule.combo);
        if (rule.multiplier != null) { next *= (1 - rule.multiplier); penalty *= (1 - rule.multiplier); }
        scaling = Math.max(0.08, Math.min(1, next));
      });
      return hits ? Math.round(total) : 0;
    };
    let driveReq = 0, saReq = 0;
    toks.forEach((tok, i) => {
      const t = tok.replace(/\s+/g, '').toUpperCase();
      if (t === 'CR') driveReq += 3; else if (t === 'DR') driveReq += 1; else if (t === 'DI') driveReq += 1;
      else if (/ANYANY|PP$|KK$/.test(t) && !/214214|236236/.test(t)) driveReq += 2;
      const name = String((recs[i] && recs[i].entry && (recs[i].entry.move_name_jp || '')) || '');
      const sa = name.match(/SA([123])/) || t.match(/^SA([123])$/);
      if (sa) saReq = Math.max(saReq, Number(sa[1]));
    });
    const last = [...recs].reverse().find(x => x && x.entry && /-?\d/.test(String(x.entry.on_hit || '')));
    const out = {
      damage_normal: calc(1) || '', damage_counter: calc(1.2) || '', damage_punish: calc(1.2) || '',
      drive_req: driveReq ? driveReq.toFixed(1) : '', sa_req: saReq || '',
      frame_adv: last ? String(last.entry.on_hit).trim() : ''
    };
    Object.entries(out).forEach(([field, value]) => {
      if (value === '' || value == null) return;
      const el = document.querySelector(`#comboDetailsAllFields .combo-details-allfields-input[data-field="${field}"]`);
      if (!el) return;
      if (cdAuto.manual.has(field) && !cdAuto.overwrite) return;
      if (String(el.value) !== String(value)) el.value = value;
    });
  }
  /*Frame meter copied from combo details modal design.*/
  function cdMeterHtml(toks) {
    const seg = (n, cls, tok) => {
      if (!n) return '';
      let h = '';
      for (let i = 0; i < n; i++)
        h += `<span class="frame-meter-block frame-meter-${cls}${i === n - 1 && n >= 2 ? ' frame-meter-segment-end' : ''}" title="${escapeHtml(tok)} ${cls} ${n}f">${i === n - 1 && n >= 2 ? n : ''}</span>`;
      return h;
    };
    return toks.map(tok => {
      const rec = cdLookup(tok);
      const su = rec && rec.startup, ac = rec && rec.active, rv = rec && rec.recovery;
      if (!su && !ac && !rv) return `<span class="frame-meter-gap" title="${escapeHtml(tok)}"></span>`;
      return seg(su, 'startup', tok) + seg(ac, 'active', tok) + seg(rv, 'recovery', tok);
    }).join('');
  }
  function cdRenderMeter() {
    const vis = $('frameMeterModalVisual'); if (!vis || !suggestCtx) return;
    const toks = cdTokens();
    vis.innerHTML = toks.length ? cdMeterHtml(toks) : '';
    const orig = $('cd-original-meter');
    if (orig && !orig.innerHTML) {
      const r = replay();
      const ot = comboNotation(r, suggestCtx.side, suggestCtx.seq).split(/\s*(?:>>|>|›|-)\s*/).filter(Boolean);
      orig.innerHTML = cdMeterHtml(ot);
    }
  }
  function cdPreview() {
    cdAutoCalc(); cdRenderMeter();
    if (!suggestCtx) return; const r = replay(); const v = cdNotation();
    $('comboDetailsButtonsIcons').innerHTML = v ? v.split(/( >> | > | - | › )/).map(t => {
      if (/>>|>|›|-/.test(t)) return `<span class="notation-icons sep-icon${t.includes('-') ? ' ext-sep' : ''}"><img src="${ICON}${t.includes('>>') ? 'arrow_double' : t.includes('-') ? 'arrow_3' : 'arrow_single'}.png" alt="${t.trim()}"></span>`;
      const fam = FAMILY_NOTATION.find(([re]) => re.test(t)) || (/rolling/i.test(t) ? [null, '[4]6MP'] : null);
      const named = /saihasho/i.test(t) ? '236K' : /tensenrin/i.test(t) ? '623K' : /drive rush/i.test(t) ? 'DR' : /drive impact/i.test(t) ? 'DI' : /throw/i.test(t) ? 'THROW' : fam ? fam[1] : null;
      return notationHtml(named || t.trim(), r.players[suggestCtx.side].commandType) || escapeHtml(t);
    }).join(' ') : '';
    const dmg = cdDamageOf(), orig = suggestCtx.seq.damage;
    const tags = $('comboDetailsTags');
    if (Number.isFinite(dmg) && dmg > 0) {
      tags.hidden = false;
      tags.innerHTML = `<span class="combo-tag-chip">${dmg >= orig ? '+' : '−'}${Math.abs(dmg - orig).toLocaleString()} ${replayLang() === 'jp' ? 'vs リプレイのコンボ' : 'vs replay combo'} (${orig.toLocaleString()})</span>`;
    } else { tags.hidden = true; tags.innerHTML = ''; }
    const stat = $('comboDetailsStatDamage');
    if (stat) stat.textContent = Number.isFinite(dmg) && dmg > 0 ? dmg.toLocaleString() : orig.toLocaleString();
    const fv = cdReadFields(), setStat = (id, v) => { const e = $(id); if (e) e.textContent = v || '-'; };
    setStat('comboDetailsStatDriveDelta', fv.drive_delta); setStat('comboDetailsStatDriveEff', fv.drive_efficiency);
    setStat('comboDetailsStatSaGain', fv.sa_delta); setStat('comboDetailsStatCarry', fv.carry_distance);
    setStat('comboDetailsStatFrameAdv', fv.frame_adv);
  }
  const cdStarter = notation => (String(notation || '').trim().split(/\s*(?:>>|>|▶)\s*/)[0] || '').toUpperCase();
  function cdRenderSame() {
    if (!suggestCtx) return; const r = replay(); const side = suggestCtx.side;
    const starter = cdStarter(comboNotation(r, side, suggestCtx.seq));
    const q = (($('cd-search') || {}).value || '').trim().toUpperCase();
    const rows = readComboList(side, r).filter(c => String(c.command || '').trim());
    const same = rows.filter(c => cdStarter(c.command) === starter);
    const list = q ? rows.filter(c => String(c.command).toUpperCase().includes(q)
      || String(c.combo_notes || '').toUpperCase().includes(q)) : same;
    $('cd-same').innerHTML = list.length ? list.slice(0, 12).map(c =>
      `<button type="button" class="cd-same-row" data-cd-pick="${escapeHtml(c.command)}" title="Use as suggestion">`
      + `<span class="cd-same-notation">${escapeHtml(c.command)}</span>`
      + `${c.damage ? `<span class="cd-same-meta">${escapeHtml(String(c.damage))} dmg</span>` : ''}`
      + `${c.combo_notes ? `<span class="cd-same-meta">${escapeHtml(c.combo_notes)}</span>` : ''}</button>`).join('')
      : `<div class="cd-same-empty">${q ? 'No combo matches search' : 'No same-starter combo in your list yet — search the full list above'}</div>`;
    $('cd-same').querySelectorAll('[data-cd-pick]').forEach(b => b.onclick = () => {
      cdEl().textContent = b.dataset.cdPick; cdPreview(); cdEl().focus();
    });
  }
  /*All combo data fields: layout copied from combo detail modal.*/
  const CD_FIELD_LABELS = {
    control_mode: ['操作方法', 'Controls'], distance: ['距離', 'Distance'], position: ['位置', 'Position'],
    counter_type: ['カウンター', 'Counter'], bo_state: ['BO/スタン', 'BO/Stun'], drive_req: ['最小Dゲージ', 'Min D Gauge'],
    sa_req: ['最小SAゲージ', 'Min SA Gauge'], vs_character: ['対応キャラ', 'Opp Character'], special_condition: ['特殊条件', 'Special Conditions'],
    damage_jp: ['ジャスパ後', 'After Perfect Parry'], damage_bo_guard: ['BOガード時', 'BO Block'], damage_normal: ['通常', 'Normal'],
    damage_counter: ['C時', 'C'], damage_punish: ['PC時', 'PC'], damage_normal_ca: ['通常(CA)', 'Normal (CA)'],
    damage_counter_ca: ['C(CA)', 'C (CA)'], damage_punish_ca: ['PC(CA)', 'PC (CA)'],
    damage_poison_normal: ['通常(毒)', 'Normal (Poison)'], damage_poison_counter: ['C(毒)', 'C (Poison)'], damage_poison_punish: ['PC(毒)', 'PC (Poison)'],
    damage_poison_normal_ca: ['通常(毒/CA)', 'Normal (Poison/CA)'], damage_poison_counter_ca: ['C(毒/CA)', 'C (Poison/CA)'], damage_poison_punish_ca: ['PC(毒/CA)', 'PC (Poison/CA)'],
    d_guard: ['Dゲージ削り/ガード時', 'D Gauge Chip/Block'], d_normal: ['Dゲージ削り/通常', 'D Gauge Chip/Normal'], d_pc: ['Dゲージ削り/PC', 'D Gauge Chip/PC'],
    drive_delta: ['Dゲージ増減/自分', 'D Gauge Delta/Self'], drive_delta_opponent: ['Dゲージ増減/相手', 'D Gauge Delta/Opp'],
    drive_efficiency: ['Dゲージ効率', 'D Gauge Efficiency'], sa_delta: ['SAゲージ増減/自分', 'SA Delta/Self'],
    sa_delta_opponent: ['SAゲージ増減/相手', 'SA Delta/Opp'], carry_distance: ['運びヒット時', 'Carry on Hit'],
    end_distance: ['コンボ後距離ヒット時', 'End Distance on Hit'], frame_adv: ['フレーム差ヒット時', 'Frame Adv on Hit'],
    opponent_state: ['相手状態', 'Opp State'], side_switch: ['入替', 'Side Switch'], safe_jump: ['詐欺飛び', 'Safe Jump'],
    interrupt: ['割込', 'Interrupt'], game_version: ['ゲームVer', 'Game Version']
  };
  const CD_SELECT_OPTIONS = {
    control_mode: [['', '-'], ['classic', 'Classic'], ['modern', 'Modern'], ['両方', '両方']],
    distance: [['', '-'], ['密着', '密着'], ['先端', '先端']],
    position: [['地上', '地上'], ['空中', '空中'], ['壁', '壁'], ['逆壁', '逆壁'], ['壁付近', '壁付近'], ['端端', '端端']],
    counter_type: [['', '-'], ['C', 'C'], ['PC', 'PC']],
    bo_state: [['', '-'], ['BO', 'BO'], ['スタン', 'スタン']],
    vs_character: [['', '-'], ['デカキャラ以外', 'デカキャラ以外'], ['デカキャラのみ', 'デカキャラのみ'], ['ザンギエフ', 'ザンギエフ']],
    safe_jump: [['不可', '不可'], ['準', '準'], ['後転可', '後転可'], ['その場のみ', 'その場のみ'], ['後転可+その場めくり', '後転可+その場めくり']],
    opponent_state: [['', '-'], ['KD', 'KD'], ['HKD', 'HKD'], ['Crumple', 'Crumple'], ['Wall Bounce', 'Wall Bounce'], ['Wall Splat', 'Wall Splat'], ['Launch', 'Launch']],
    side_switch: [['', '-'], ['Yes', 'Yes'], ['No', 'No']],
    interrupt: [['不可', '不可'], ['可', '可']]
  };
  function cdFieldValues(sug) {
    const vals = { ...(sug && sug.fields ? sug.fields : {}) };
    if (suggestCtx) {
      const r = replay(), s = suggestCtx.seq, cost = seqCost(r, suggestCtx.side, s);
      if (!vals.control_mode) vals.control_mode = r.players[suggestCtx.side].commandType === 1 ? 'modern' : 'classic';
      if (!vals.counter_type && (s.punishCounter || s.counter)) vals.counter_type = s.punishCounter ? 'PC' : 'C';
      const dmgField = s.punishCounter ? 'damage_punish' : s.counter ? 'damage_counter' : 'damage_normal';
      if (!vals[dmgField]) vals[dmgField] = sug && sug.damage ? sug.damage : '';
      if (!vals.drive_req && sug && sug.drive) vals.drive_req = sug.drive;
      if (!vals.sa_req && sug && sug.sa) vals.sa_req = sug.sa;
      if (!sug) { if (cost.drive) vals.drive_req = cost.drive.toFixed(1); if (cost.sa) vals.sa_req = cost.sa; }
    }
    return vals;
  }
  function cdReadFields() {
    const out = {};
    document.querySelectorAll('#comboDetailsAllFields .combo-details-allfields-input[data-field]').forEach(el => {
      const v = String(el.value || '').trim(); if (v) out[el.dataset.field] = v;
    });
    return out;
  }
  function cdDamageOf(fields) {
    const f = fields || cdReadFields();
    for (const k of ['damage_normal', 'damage_counter', 'damage_punish', 'damage_normal_ca', 'damage_counter_ca', 'damage_punish_ca', 'damage_jp']) { const n = parseInt(f[k], 10); if (Number.isFinite(n) && n > 0) return n; }
    return NaN;
  }
  function cdRenderAllFields(sug) {
    const jp = replayLang() === 'jp';
    const r0 = replay(), origNotation = suggestCtx ? comboNotation(r0, suggestCtx.side, suggestCtx.seq) : '';
    const vals = cdFieldValues(sug);
    const cell = field => {
      if (!field) return '<td class="combo-details-layout-empty"></td>';
      const label = CD_FIELD_LABELS[field] ? CD_FIELD_LABELS[field][jp ? 0 : 1] : field;
      const v = vals[field] == null ? '' : String(vals[field]);
      const opts = CD_SELECT_OPTIONS[field];
      const editor = opts
        ? `<select class="combo-details-allfields-input" data-field="${field}">${(opts.some(o => o[0] === v) ? opts : [...opts, [v, v]]).map(o => `<option value="${escapeHtml(o[0])}"${o[0] === v ? ' selected' : ''}>${escapeHtml(o[1])}</option>`).join('')}</select>`
        : `<input class="combo-details-allfields-input" data-field="${field}" type="text" value="${escapeHtml(v)}" autocomplete="off" spellcheck="false">`;
      return `<td class="combo-details-layout-cell" data-field="${field}"><div class="combo-details-layout-cell-inner"><span class="combo-details-layout-label">${escapeHtml(label)}</span>${editor}</div></td>`;
    };
    const section = (title, span, rest) => `<tr class="combo-details-layout-section split"><th colspan="${span}">${title}</th>${rest || ''}</tr>`;
    $('cd-same-wrap').innerHTML =
      `<div class="combo-details-allfields-title">${jp ? '同じ始動 · コンボリスト' : 'Same starter · your combo list'}</div>`
      + `<input id="cd-search" class="combo-details-input" type="search" placeholder="${jp ? 'コンボリスト検索…' : 'Search combo list…'}" autocomplete="off" aria-label="Search combo list">`
      + `<div class="cd-same" id="cd-same"></div>`;
    $('comboDetailsAllFields').innerHTML =
      `<input id="cd-author" type="hidden" value="${sug ? escapeHtml(sug.author || '') : ''}">`
      + `<table class="combo-details-layout-table combo-range-layout-table"><tbody>`
      + section(jp ? '条件' : 'Conditions', 9)
      + `<tr>${['control_mode', 'distance', 'position', 'counter_type', 'bo_state', 'drive_req', 'sa_req', 'vs_character', 'special_condition'].map(cell).join('')}</tr>`
      + section(jp ? 'ダメージ' : 'Damage', 5, `<th colspan="3">${jp ? 'CAダメージ' : 'CA Damage'}</th><th class="empty"></th>`)
      + `<tr>${['damage_jp', 'damage_bo_guard', 'damage_normal', 'damage_counter', 'damage_punish', 'damage_normal_ca', 'damage_counter_ca', 'damage_punish_ca', null].map(cell).join('')}</tr>`
      + section(jp ? 'ダメージ(毒)' : 'Damage (Poison)', 3, `<th colspan="3">${jp ? 'ダメージ(毒/CA)' : 'Damage (Poison/CA)'}</th><th class="empty" colspan="3"></th>`)
      + `<tr>${['damage_poison_normal', 'damage_poison_counter', 'damage_poison_punish', 'damage_poison_normal_ca', 'damage_poison_counter_ca', 'damage_poison_punish_ca', null, null, null].map(cell).join('')}</tr>`
      + section(jp ? 'Dゲージ' : 'D Gauge', 6, `<th colspan="2">${jp ? 'SAゲージ' : 'SA Gauge'}</th><th class="empty"></th>`)
      + `<tr>${['d_guard', 'd_normal', 'd_pc', 'drive_delta', 'drive_delta_opponent', 'drive_efficiency', 'sa_delta', 'sa_delta_opponent', null].map(cell).join('')}</tr>`
      + section(jp ? 'その他' : 'Other', 8, '<th class="empty"></th>')
      + `<tr>${['carry_distance', 'end_distance', 'frame_adv', 'opponent_state', 'safe_jump', 'side_switch', 'interrupt', 'game_version', null].map(cell).join('')}</tr>`
      + `</tbody></table>`;
    $('cd-search').addEventListener('input', cdRenderSame);
    document.querySelectorAll('#comboDetailsAllFields .combo-details-allfields-input[data-field]').forEach(el =>
      el.addEventListener('input', ev => { if (ev.isTrusted) cdAuto.manual.add(el.dataset.field); cdPreview(); cdRenderSame(); }));
  }

  /*---- Bottom input section: copied from combo page (backcombos.js) ----*/
  const CD_DEFAULT_KEYMAP = { '4(タメ)': 'q', '2(タメ)': 'w', '360': 'e', LP: 'y', MP: 'u', HP: 'i', P: 'o', ' 投げ ': 't', '-': '-', LK: 'h', MK: 'j', HK: 'k', K: 'l', ' Any ': 'a', ' DP ': 'P', ' DI ': 'I', ' DR ': 'R', ' CR ': 'C', ' Jump ': 'J', ' Hold ': 'H', ' or ': 'O', ' > ': '>', ' >> ': '<', ' [] ': 'D', '1': '1', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9' };
  const cdBuildModernMap = m => { const o = { ...m }; if (m.LK) o.SP = m.LK; if (m.MK) o.Auto = m.MK;['P', 'K', 'HK', 'LK', 'MK', 'L', 'M', 'H'].forEach(k => delete o[k]); return o; };
  function cdKeymap() {
    const modern = suggestCtx && replay().players[suggestCtx.side].commandType === 1;
    let stored = {};
    try { stored = JSON.parse(localStorage.getItem('sf6_combo_keymap_v1') || '{}'); } catch { }
    const dev = ($('comboDeviceSelect') || {}).value || 'keyboard';
    const raw = stored[dev] || {};
    const map = raw.classic || raw.modern ? (modern ? raw.modern : raw.classic) || {} : raw;
    const base = modern ? cdBuildModernMap(CD_DEFAULT_KEYMAP) : CD_DEFAULT_KEYMAP;
    return dev === 'keyboard' ? { ...base, ...map } : map;
  }
  function cdHotkeyToCommandText(token) {
    const modern = suggestCtx && replay().players[suggestCtx.side].commandType === 1;
    const modernMap = { y: ' L', u: ' M', i: ' H', LP: ' L', MP: ' M', HP: ' H', LK: ' SP', MK: ' Auto', SP: ' SP', Auto: ' Auto', AUTO: ' Auto' };
    if (modern && Object.prototype.hasOwnProperty.call(modernMap, token)) return modernMap[token];
    const map = { q: '4(タメ)', w: '2(タメ)', e: '360', y: ' LP', u: ' MP', i: ' HP', o: ' P', h: ' LK', j: ' MK', k: ' HK', l: ' K', a: ' Any ', t: ' 投げ ', J: ' Jump ', H: ' Hold ', O: ' or', '-': ' - ', '>': ' > ', '<': ' >> ', D: ' [] ' };
    return map[token] || token;
  }
  function cdAppendToken(token, forceEnd) {
    if (!token) return;
    const target = cdEl(); const text = cdHotkeyToCommandText(token);
    if (forceEnd || !getSelection().rangeCount || !target.contains(getSelection().getRangeAt(0).startContainer)) {
      target.textContent = (target.textContent || '') + text;
    } else {
      const range = getSelection().getRangeAt(0); range.deleteContents();
      const node = document.createTextNode(text); range.insertNode(node);
      range.setStartAfter(node); range.setEndAfter(node);
      getSelection().removeAllRanges(); getSelection().addRange(range);
    }
    target.focus();
    const r = document.createRange(); r.selectNodeContents(target); r.collapse(false);
    getSelection().removeAllRanges(); getSelection().addRange(r);
    cdPreview();
  }
  function cdLayoutData(controlMode) {
    const layout = [
      ['7', '8', '9', '', 'y', 'u', 'i', 'o', 't', '-', 'D'],
      ['', '', '', '', 'LP', 'MP', 'HP', 'P', '投げ', 'タゲコン等', 'ディレイ'],
      ['4', '5', '6', '', 'h', 'j', 'k', 'l', 'a', 'H', '>'],
      ['1', '2', '3', '', 'LK', 'MK', 'HK', 'K', 'Any', 'ホールド', 'キャンセル'],
      ['q', 'w', 'e', '', 'J', 'O', 'DP', 'I', 'R', 'C', '<'],
      ['', '', '', '', 'ジャンプ', 'Or', 'パリィ', 'インパクト', 'ドライブ\nラッシュ', 'キャンセル\nラッシュ', '未キャンセル'],
    ];
    if (controlMode === 'modern') {
      layout[0][7] = ''; layout[1][4] = 'L'; layout[1][5] = 'M'; layout[1][6] = 'H'; layout[1][7] = '';
      layout[2][4] = 'SP'; layout[2][5] = 'Auto'; layout[2][6] = ''; layout[2][7] = '';
      layout[3][4] = 'SP'; layout[3][5] = 'AUTO'; layout[3][6] = ''; layout[3][7] = '';
    }
    const iconMap = {
      '7': { src: 'assets/images/icons/key-ul.png', w: 28, h: 28 }, '8': { src: 'assets/images/icons/key-u.png', w: 30, h: 30 }, '9': { src: 'assets/images/icons/key-ur.png', w: 30, h: 30 },
      '4': { src: 'assets/images/icons/key-l.png', w: 30, h: 30 }, '5': { src: 'assets/images/icons/key-nutral.png', w: 32, h: 32 }, '6': { src: 'assets/images/icons/key-r.png', w: 30, h: 30 },
      '1': { src: 'assets/images/icons/key-dl.png', w: 30, h: 30 }, '2': { src: 'assets/images/icons/key-d.png', w: 30, h: 30 }, '3': { src: 'assets/images/icons/key-dr.png', w: 30, h: 30 },
      'q': { src: 'assets/images/icons/key-lc.png', w: 33, h: 33 }, 'w': { src: 'assets/images/icons/key-dc.png', w: 20, h: 20 }, 'e': { src: 'assets/images/icons/key-circle.png', w: 33, h: 33 },
      'y': { src: 'assets/images/icons/icon_punch_l.png', w: 22, h: 22 }, 'u': { src: 'assets/images/icons/icon_punch_m.png', w: 22, h: 22 }, 'i': { src: 'assets/images/icons/icon_punch_h.png', w: 22, h: 22 },
      'o': { src: 'assets/images/icons/icon_punch.png', w: 22, h: 22 }, 't': { src: 'assets/images/icons/icon_throw.png', w: 22, h: 22 }, '-': { src: 'assets/images/icons/arrow_3.png', w: 24, h: 24 },
      'D': { src: 'assets/images/icons/delay.png', w: 33, h: 33 }, 'h': { src: 'assets/images/icons/icon_kick_l.png', w: 22, h: 22 }, 'j': { src: 'assets/images/icons/icon_kick_m.png', w: 22, h: 22 },
      'k': { src: 'assets/images/icons/icon_kick_h.png', w: 22, h: 22 }, 'l': { src: 'assets/images/icons/icon_kick.png', w: 22, h: 22 }, 'a': { src: 'assets/images/icons/key-all.png', w: 24, h: 24 },
      'H': { src: 'assets/images/icons/key-barrage.png', w: 26, h: 26 }, '>': { src: 'assets/images/icons/arrow_single.png', w: 22, h: 22 }, 'J': { src: 'assets/images/icons/jump.png', w: 22, h: 22 },
      'O': { src: 'assets/images/icons/key-or.png', w: 24, h: 24 }, 'P': { src: 'assets/images/icons/icon_punch.png', w: 22, h: 22 }, 'DP': { src: 'assets/images/icons/modern_dp.png', w: 20, h: 20 },
      'I': { src: 'assets/images/icons/modern_dl.png', w: 22, h: 22 }, 'R': { src: 'assets/images/icons/modern_dr.png', w: 24, h: 24 }, 'C': { src: 'assets/images/icons/modern_cr.png', w: 24, h: 24 },
      '<': { src: 'assets/images/icons/arrow_double.png', w: 22, h: 22 },
    };
    if (controlMode === 'modern') {
      const L = { src: 'assets/images/icons/modern_l.png', w: 22, h: 22 }, M = { src: 'assets/images/icons/modern_m.png', w: 22, h: 22 },
        H = { src: 'assets/images/icons/modern_h.png', w: 22, h: 22 }, SP = { src: 'assets/images/icons/modern_sp.png', w: 22, h: 22 },
        Auto = { src: 'assets/images/icons/modern_auto.png', w: 22, h: 22 };
      iconMap.y = L; iconMap.u = M; iconMap.i = H; iconMap.LP = L; iconMap.MP = M; iconMap.HP = H;
      iconMap.L = L; iconMap.M = M; iconMap.SP = SP; iconMap.Auto = Auto; iconMap.AUTO = Auto;
    }
    return {
      layout, iconMap, fallbackIcon: { src: 'assets/images/icons/key-all.png', w: 20, h: 20 },
      descRows: new Set([1, 5]), directionalTokens: new Set(['7', '8', '9', '4', '5', '6', '1', '2', '3']), mixedDescRow: 3
    };
  }
  function cdRenderInputSection() {
    const modern = suggestCtx && replay().players[suggestCtx.side].commandType === 1;
    const { layout, iconMap, fallbackIcon, descRows, directionalTokens, mixedDescRow } = cdLayoutData(modern ? 'modern' : 'classic');
    const keymap = cdKeymap();
    const setKeyCell = (cell, value) => {
      if (!cell) return; const p = cell.querySelector('p') || cell;
      cell.dataset.token = ''; cell.dataset.shortcutAdd = '';
      if (!value) { p.textContent = ''; return; }
      const text = String(value), icon = iconMap[text] || fallbackIcon;
      const hotkey = Object.keys(keymap).find(k => k.trim() === text || k === text) ? keymap[Object.keys(keymap).find(k => k.trim() === text || k === text)] : text;
      p.innerHTML = `<div class="ui-btn-keycell"><img alt="" width="${icon.w}" height="${icon.h}" src="${icon.src}"><span class="ui-btn-key">${escapeHtml(String(hotkey))}</span></div>`;
      if (!/[぀-ヿ一-鿿]/.test(text)) cell.dataset.token = text;
      cell.title = text;
    };
    const setDescCell = (cell, value) => {
      if (!cell) return; const p = cell.querySelector('p') || cell;
      cell.dataset.token = ''; cell.dataset.shortcutAdd = '';
      const text = String(value || '').trim();
      p.innerHTML = text ? `<div class="ui-btn-desc">${escapeHtml(text).replace(/\n/g, '<br/>')}</div>` : '';
    };
    const rows2 = Array.from($('Table2').querySelectorAll('tr')), rows4 = Array.from($('Table4').querySelectorAll('tr'));
    layout.forEach((row, rIdx) => {
      const row2 = rows2[rIdx], row4 = rows4[rIdx];
      if (row2) { row2.classList.remove('ui-icon-row', 'ui-desc-row'); row2.classList.add(descRows.has(rIdx) ? 'ui-desc-row' : 'ui-icon-row'); }
      if (row4) { row4.classList.remove('ui-icon-row', 'ui-desc-row'); row4.classList.add(descRows.has(rIdx) || rIdx === mixedDescRow ? 'ui-desc-row' : 'ui-icon-row'); }
      if (row2) Array.from(row2.querySelectorAll('td')).slice(0, 4).forEach((cell, c) => {
        const value = row[c] || '', isDesc = descRows.has(rIdx) || (rIdx === mixedDescRow && c >= 3);
        if (isDesc) setDescCell(cell, directionalTokens.has(value) ? '' : value); else setKeyCell(cell, value);
      });
      if (row4) Array.from(row4.querySelectorAll('td')).slice(0, 7).forEach((cell, c) => {
        const value = row[c + 4] || '', isDesc = descRows.has(rIdx) || rIdx === mixedDescRow;
        if (isDesc) setDescCell(cell, directionalTokens.has(value) ? '' : value); else setKeyCell(cell, value);
      });
    });
    /*Table5 quick-input shortcuts, same layout as combo page*/
    const tokenLayout = [['236', '41236', '236236'], ['214', '63214', '214214'], ['623', 'Any or DI or DP or 投げ', '4(タメ)646']];
    Array.from($('Table5').querySelectorAll('tr')).forEach((row, rIdx) => {
      Array.from(row.querySelectorAll('td')).forEach((cell, cIdx) => {
        const token = tokenLayout[rIdx] && tokenLayout[rIdx][cIdx];
        const p = cell.querySelector('p') || cell;
        if (cIdx > 2 || rIdx > 2) { cell.style.display = 'none'; return; }
        cell.style.display = '';
        if (token) {
          cell.dataset.token = token; cell.style.cursor = 'pointer';
          const ct = suggestCtx ? replay().players[suggestCtx.side].commandType : 0;
          p.innerHTML = token === 'Any or DI or DP or 投げ'
            ? notationHtml('ANY', ct) + '<span class="cd-shortcut-or">or</span>' + notationHtml('DI', ct) + '<span class="cd-shortcut-or">or</span>' + notationHtml('DP', ct) + '<span class="cd-shortcut-or">or</span>' + notationHtml('THROW', ct)
            : token === '4(タメ)646'
              ? `<span class="notation-icons"><img src="${ICON}key-lc.png" alt="charge"></span>` + notationHtml('646', ct)
              : notationHtml(token, ct) || escapeHtml(token);
        }
        else { cell.dataset.token = ''; p.textContent = ''; }
      });
    });
  }
  let cdCustomizeArm = false;
  $('comboView').addEventListener('click', ev => {
    const cell = ev.target.closest('#Table2 td[data-token], #Table4 td[data-token], #Table5 td[data-token]');
    if (!cell || !cell.dataset.token) return;
    if (cdCustomizeArm) {
      cdCustomizeArm = false;
      toast(`Press a key for ${cell.dataset.token}`);
      const once = e => {
        e.preventDefault();
        const modern = suggestCtx && replay().players[suggestCtx.side].commandType === 1;
        let stored = {}; try { stored = JSON.parse(localStorage.getItem('sf6_combo_keymap_v1') || '{}'); } catch { }
        const dev = $('comboDeviceSelect').value;
        stored[dev] = stored[dev] && (stored[dev].classic || stored[dev].modern) ? stored[dev] : { classic: {}, modern: {} };
        stored[dev][modern ? 'modern' : 'classic'][cell.dataset.token] = e.key;
        localStorage.setItem('sf6_combo_keymap_v1', JSON.stringify(stored));
        cdRenderInputSection(); toast('Key saved');
      };
      addEventListener('keydown', once, { once: true, capture: true });
      return;
    }
    cdAppendToken(cell.dataset.token, true);
  });
  $('comboDeviceSelect').addEventListener('change', cdRenderInputSection);
  $('comboCustomizeBtn').onclick = () => { cdCustomizeArm = true; toast('Click an input cell, then press its key'); };
  cdEl().addEventListener('keydown', ev => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const map = cdKeymap();
    const token = Object.keys(map).find(k => map[k] === ev.key)
      || (/^[0-9]$/.test(ev.key) ? ev.key : null);
    if (!token) return;
    ev.preventDefault(); cdAppendToken(token, false);
  });
  function openSuggestModal(r, side, s) {
    const sug = suggestionFor(r, side, s); suggestCtx = { side, seq: s, id: sug ? sug.id : null };
    cdAutoLoadPrefs(); cdAuto.manual = new Set(sug && sug.fields ? Object.keys(sug.fields) : []);
    const jpL = replayLang() === 'jp';
    $('frameMeterTitle').textContent = jpL ? 'コンボを提案' : 'Suggest a combo';
    const setLab = (forId, en, jp) => { const e = document.querySelector(`label[for="${forId}"]`); if (e) e.textContent = jpL ? jp : en; };
    setLab('comboDetailsNotes', 'Suggestion notes', '提案メモ');
    setLab('comboDetailsOki', 'Oki after suggested combo', '提案コンボ後の起き攻め');
    setLab('comboDetailsExtraNotes', 'Extra notes for reviewer', 'レビュアーへの補足');
    setLab('comboDetailsUrl', 'Reference URL (video etc.)', '参考URL（動画など）');
    cdEl().setAttribute('aria-label', jpL ? '提案コンボ入力' : 'Suggested combo input');
    cdEl().dataset.placeholder = jpL ? '提案コンボを入力…' : 'Enter suggested combo…';
    $('cd-addsuggested').textContent = jpL ? '提案をコンボリストに追加' : 'Add suggested to list';
    $('cd-delete').textContent = jpL ? '提案を削除' : 'Delete suggestion';
    $('cd-cancel').textContent = jpL ? 'キャンセル' : 'Cancel';
    cdAutoUi();
    const cost = seqCost(r, side, s);
    const sideColor = side === 0 ? 'var(--p1,#2f7df6)' : 'var(--p2,#f97316)';
    $('frameMeterMeta').innerHTML = `<span class="cd-meta-char" style="color:${sideColor}">${escapeHtml(jpL ? locCharU(r.players[side].name) : r.players[side].name.toUpperCase())}</span>`
      + `<span class="cd-meta-sep">·</span><span>${jpL ? 'リプレイ' : 'Replay'} <b>${clockAt(r, s.frame).toFixed(1)}</b></span>`
      + `<span class="cd-meta-sep">·</span><span><b>${s.hits}</b> ${jpL ? 'ヒット' : 'hits'}</span>`
      + `<span class="cd-meta-sep">·</span><span class="cd-meta-dmg"><b>${s.damage.toLocaleString()}</b> ${jpL ? 'ダメージ' : 'dmg'}</span>`
      + (cost.drive ? `<span class="cd-meta-sep">·</span><span><b>${cost.drive.toFixed(1)}</b> Drive</span>` : '')
      + (cost.sa ? `<span class="cd-meta-sep">·</span><span><b>${cost.sa}</b> SA</span>` : '');
    $('cd-original-label').textContent = jpL ? '元のコンボ' : 'Original';
    $('cd-suggested-label').textContent = jpL ? '提案コンボ' : 'Suggested';
    $('cd-original-visual').innerHTML = comboNotationHtml(r, side, s);
    $('cd-original-text').textContent = comboNotation(r, side, s);
    $('cd-original-meter').innerHTML = '';
    cdEl().textContent = sug ? sug.notation || '' : '';
    $('comboDetailsNotes').value = sug ? sug.text || '' : '';
    $('comboDetailsOki').value = sug ? sug.oki || '' : '';
    $('comboDetailsExtraNotes').value = sug ? sug.extra || '' : '';
    $('comboDetailsUrl').value = sug ? sug.url || '' : '';
    $('comboDetailsVideoWrap').hidden = !(sug && sug.url);
    $('cd-save').textContent = replayLang() === 'jp' ? '提案を保存' : 'Save suggestion';
    $('cd-delete').hidden = !sug;
    cdRenderAllFields(sug);
    const ov = $('frameMeterOverlay');
    ov.classList.remove('hidden'); ov.setAttribute('aria-hidden', 'false');
    cdRenderInputSection(); cdRenderSame(); cdPreview(); cdEl().focus();
  }
  function closeSuggestModal() {
    const ov = $('frameMeterOverlay');
    ov.classList.add('hidden'); ov.setAttribute('aria-hidden', 'true'); suggestCtx = null;
  }
  cdEl().addEventListener('input', cdPreview);
  $('comboDetailsHelpBtn').onclick = () => openHelp('comments');
  cdAutoLoadPrefs(); cdAutoUi();
  document.querySelectorAll('#comboDetailsAutoToggleWrap .combo-details-auto-toggle-btn').forEach(b => b.onclick = () => {
    const on = /On$/.test(b.id);
    if (/Overwrite/.test(b.id)) { if (!cdAuto.enabled) return; cdAuto.overwrite = on; }
    else cdAuto.enabled = on;
    cdAutoSavePrefs(); cdAutoUi(); cdPreview(); cdRenderSame();
  });
  $('cd-addsuggested').onclick = () => {
    const r = replay(); if (!r || !suggestCtx) return;
    const notation = cdNotation();
    if (!notation) { cdEl().focus(); return; }
    if (comboRegistered(r, suggestCtx.side, notation)) { toast('Already in combo list ✓'); return; }
    const combos = readComboList(suggestCtx.side, r);
    const fields = cdReadFields(), dmg = cdDamageOf(fields);
    const row = {
      ...fields,
      command: notation, buttons: notation,
      control_mode: r.players[suggestCtx.side].commandType === 1 ? 'modern' : 'classic',
      combo_notes: $('comboDetailsNotes').value.trim() || `Suggested vs replay ${r.id}`,
      counter_type: suggestCtx.seq.punishCounter ? 'punish' : suggestCtx.seq.counter ? 'counter' : '', _manual: true
    };
    if (Number.isFinite(dmg) && dmg > 0) row.damage = dmg;
    const blank = combos.findIndex(c => !String(c.command || '').trim() && !String(c.combo_notes || '').trim());
    if (blank >= 0) combos.splice(blank, 0, row); else combos.push(row, {});
    try { localStorage.setItem(comboListKey(suggestCtx.side, r), JSON.stringify({ combos })); }
    catch (e) { toast('Combo save failed: ' + e.message, 6000); return; }
    cdRenderSame(); toast('Suggested combo added to Lab Monster list');
  };
  $('cd-cancel').onclick = closeSuggestModal;
  cdRenderInputSection(); /*key icons present from load, not only after first open*/
  $('frameMeterOverlay').addEventListener('pointerdown', e => { if (e.target.classList.contains('modal-backdrop')) closeSuggestModal(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !$('frameMeterOverlay').classList.contains('hidden') && $('helpmodal').classList.contains('hidden')) closeSuggestModal(); });
  $('cd-save').onclick = () => {
    const r = replay(); if (!r || !suggestCtx) return;
    const notation = cdNotation();
    if (!notation) { cdEl().focus(); return; }
    const fields = cdReadFields(), dmg = cdDamageOf(fields);
    const a = {
      id: suggestCtx.id || ('sug' + Date.now()), frame: suggestCtx.seq.frame, round: suggestCtx.seq.round,
      side: suggestCtx.side, category: 'Suggested combo', notation,
      damage: Number.isFinite(dmg) && dmg > 0 ? dmg : '', drive: fields.drive_req || '', sa: fields.sa_req || '', fields,
      author: authorName($('cd-author').value), text: $('comboDetailsNotes').value.trim(),
      oki: $('comboDetailsOki').value.trim(), extra: $('comboDetailsExtraNotes').value.trim(),
      url: $('comboDetailsUrl').value.trim(), updated_at: new Date().toISOString()
    };
    const i = r.annotations.findIndex(x => x.id === a.id); if (i >= 0) r.annotations[i] = a; else r.annotations.push(a);
    persistReplay(r); closeSuggestModal(); renderBottom(r); renderRoundToggle(r); renderLibrary(); toast('Suggestion saved');
  };
  $('cd-delete').onclick = () => {
    const r = replay(); if (!r || !suggestCtx || !suggestCtx.id) return;
    r.annotations = r.annotations.map(a => a.id === suggestCtx.id ? { ...a, deleted: true, updated_at: new Date().toISOString() } : a);
    persistReplay(r); closeSuggestModal(); renderBottom(r); renderRoundToggle(r); renderLibrary(); toast('Suggestion deleted');
  };

  /*HELP / INFO (section helps; INFO = about/version/privacy)*/
  const HELP_SECTIONS = {
    library: ['Library', 'A library for replay files. Search or ADVANCED SEARCH can find specific matches.'],
    stage: ['Replay View', 'Area that displays the match, inputs, frame meter, state, and navigation. It can also play a recording of an actual video you have.'],
    timeline: ['Timeline', 'Area that displays health, drive, and super as a timeline for the whole match.'],
    analysis: ['Match Analysis', 'Shows various metrics of during the game in numbers. You can also click a stat to see its moments on the timeline.'],
    panels: ['Panels', 'Lists damage dealt, move usage, whiffs, and combos during the match for each player.'],
    comments: ['Commenting', 'You can right-click almost anything to leave a note.'],
    ai: ['AI Review', 'Allows you to export the match for an AI assistant, then load its review back here.']
  };
  const HELP_SECTIONS_JP = {
    library: ['ライブラリ', 'リプレイ用のライブラリ。検索や詳細検索で状況にあった試合を探せます。'],
    stage: ['リプレイ画面', '試合の再現、入力履歴、フレームメーター、状態、およびリプレイ操作を表示するエリア。録画した実際のゲーム動画を再生することもできます。'],
    timeline: ['タイムライン', '試合全体の体力、ドライブ、SAを表示するエリア。'],
    analysis: ['マッチ分析', '試合の各種スタッツを数値で見られます。各種スタッツをクリックするとその場面がタイムラインに表示されます。'],
    panels: ['パネル', '各プレイヤーの与ダメ、使用した技、空振り、コンボを表示します。'],
    comments: ['コメント機能', 'ほぼ全ての項目を右クリックすることでメモを残せます。'],
    ai: ['AI分析', 'AI分析用ファイルを書き出し、結果を取り込むことができます。']
  };
  const HELP_ORDER = ['library', 'stage', 'timeline', 'analysis', 'panels', 'comments', 'ai'];
  let helpIndex = 0;
  function renderHelpSlide() {
    const jp = replayLang() === 'jp';
    const sections = jp ? HELP_SECTIONS_JP : HELP_SECTIONS;
    helpIndex = Math.max(0, Math.min(HELP_ORDER.length - 1, helpIndex));
    const tab = HELP_ORDER[helpIndex];
    const [title, body] = sections[tab] || sections.library;
    $('help-title').textContent = title;
    $('help-step').textContent = (helpIndex + 1) + ' / ' + HELP_ORDER.length;
    $('help-body').textContent = body;
    $('help-prev').textContent = jp ? '戻る' : 'Prev';
    $('help-next').textContent = jp ? '次へ' : 'Next';
    $('help-full').textContent = jp ? 'ヘルプ' : 'Help';
    $('help-close2').textContent = jp ? '閉じる' : 'Close';
    $('help-prev').disabled = helpIndex <= 0;
    $('help-next').disabled = helpIndex >= HELP_ORDER.length - 1;
    const img = $('help-image'), fig = $('help-figure');
    const lang = jp ? 'jp' : 'en', alt = jp ? 'en' : 'jp';
    const candidates = [`assets/images/help/help-13-${helpIndex + 1}_${lang}.png`, `assets/images/help/help-13-${helpIndex + 1}_${alt}.png`];
    let cursor = 0;
    fig.hidden = false;
    img.onerror = () => { cursor += 1; if (cursor < candidates.length) img.src = candidates[cursor]; else fig.hidden = true; };
    img.alt = title;
    img.src = candidates[0];
  }
  function openHelp(tab) {
    const i = HELP_ORDER.indexOf(tab);
    helpIndex = i >= 0 ? i : 0;
    renderHelpSlide();
    $('helpmodal').classList.remove('hidden');
    $('helpmodal').setAttribute('aria-hidden', 'false');
  }
  function closeHelp() { $('helpmodal').classList.add('hidden'); $('helpmodal').setAttribute('aria-hidden', 'true'); }
  $('help-prev').onclick = () => { helpIndex -= 1; renderHelpSlide(); };
  $('help-next').onclick = () => { helpIndex += 1; renderHelpSlide(); };
  $('help-full').onclick = () => { location.href = 'index.html?view=help'; };
  document.addEventListener('click', e => { const b = e.target.closest('[data-help-open]'); if (b) openHelp(b.dataset.helpOpen); });
  /*Header HELP / INFO open the actual existing pages (index.html help/info views), not this modal. Section ? buttons open this modal.*/
  $('appHelpBtn').onclick = () => { location.href = 'index.html?view=help'; };
  $('appInfoBtn').onclick = () => { location.href = 'index.html?view=info'; };
  $('help-close2').onclick = closeHelp;
  $('helpmodal').querySelector('.modal-backdrop').addEventListener('click', closeHelp);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !$('helpmodal').classList.contains('hidden')) closeHelp(); });

  /*Video view: file/URL in replay view; transport drives YouTube/Vimeo/Twitch VOD+live/local, clips+Bilibili iframe-only. Takes rail+meter+detail space (.video-on).*/
  $('video-toggle').onclick = () => {
    const v = $('video-mock'); v.hidden = !v.hidden;
    $('video-toggle').classList.toggle('on', !v.hidden);
    $('center').classList.toggle('video-on', !v.hidden);
    if (v.hidden) { $('video-el').pause(); try { twitchPlayer?.pause(); } catch { } embPlaying = false; const fr = $('video-frame'); if (fr.src) { fr.dataset.src = fr.src; fr.removeAttribute('src'); } v.removeAttribute('style'); $('stage-col').appendChild(v); }
    else { const fr = $('video-frame'); if (!fr.hidden && fr.dataset.src && !fr.src) fr.src = fr.dataset.src; syncPortraitPanels(); requestAnimationFrame(syncPortraitPanels); setTimeout(syncPortraitPanels, 60); }
  };
  /*Parse pasted video URL to embed descriptor, or null for direct media/local file. Twitch VOD/live return API options; clips+Bilibili iframe-only.*/
  const embedInfo = u => {
    try {
      const x = new URL(u), host = x.hostname.replace(/^www\.|^m\./, '');
      const hms = t => !t ? 0 : /^\d+$/.test(t) ? +t : (t.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/) || []).slice(1).reduce((a, v, i) => a + (+v || 0) * [3600, 60, 1][i], 0);
      if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
        const id = host === 'youtu.be' ? x.pathname.slice(1) : (x.searchParams.get('v') || x.pathname.match(/\/(?:shorts|live|embed)\/([\w-]+)/)?.[1]);
        if (!id) return null;
        const start = hms(x.searchParams.get('t') || x.searchParams.get('start'));
        return { kind: 'youtube', start, url: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&enablejsapi=1${start ? '&start=' + start : ''}` };
      }
      if (host === 'vimeo.com' || host === 'player.vimeo.com') {
        const m = x.pathname.match(/\/(?:video\/)?(\d+)(?:\/([0-9a-f]+))?/i); if (!m) return null;
        const hash = x.searchParams.get('h') || m[2], start = hms(new URLSearchParams(x.hash.slice(1)).get('t'));
        return { kind: 'vimeo', start, url: `https://player.vimeo.com/video/${m[1]}?autoplay=1&api=1&player_id=video-frame${hash ? '&h=' + hash : ''}${start ? '#t=' + start + 's' : ''}` };
      }
      if (host === 'twitch.tv' || host === 'clips.twitch.tv') {
        const parent = location.hostname || 'localhost';
        const vid = x.pathname.match(/\/videos\/(\d+)/)?.[1], clip = host.startsWith('clips.') ? x.pathname.split('/').filter(Boolean)[0] : x.pathname.match(/\/clip\/([\w-]+)/)?.[1];
        if (clip) return { kind: 'twitch-clip', url: `https://clips.twitch.tv/embed?clip=${clip}&parent=${parent}&autoplay=true` };
        if (vid) { const t = x.searchParams.get('t'); return { kind: 'twitch', video: vid, start: hms(t), ...(t && /^[\dhms]+$/.test(t) ? { time: t } : {}) }; }
        const ch = x.pathname.split('/').filter(Boolean)[0];
        if (!ch || /^(videos|clip|directory|settings|subscriptions|inventory|drops|wallet|search|login|signup)$/.test(ch)) return null;
        return { kind: 'twitch', channel: ch };
      }
      if (host === 'bilibili.com' || host.endsWith('.bilibili.com')) {
        if (host === 'player.bilibili.com') return { kind: 'bilibili', url: u };
        const bv = x.pathname.match(/\/video\/(BV[\w]+)/)?.[1], av = x.pathname.match(/\/video\/av(\d+)/)?.[1];
        if (!bv && !av) return null;
        const p = Math.max(1, parseInt(x.searchParams.get('p')) || 1), start = Math.max(0, parseInt(x.searchParams.get('t')) || 0);
        return { kind: 'bilibili', start, url: `https://player.bilibili.com/player.html?${bv ? 'bvid=' + bv : 'aid=' + av}&p=${p}&page=${p}&autoplay=1&danmaku=0&high_quality=1&as_wide=1${start ? '&t=' + start : ''}` };
      }
    } catch { } return null;
  };
  /*Twitch interactive embed script, loaded lazily on first Twitch URL.*/
  let twitchScript = null;
  const loadTwitchApi = () => twitchScript ||= new Promise((resolve, reject) => {
    if (window.Twitch?.Player) return resolve();
    const s = document.createElement('script');
    s.src = 'https://player.twitch.tv/js/embed/v1.js';
    s.onload = () => window.Twitch?.Player ? resolve() : reject(new Error('Twitch API unavailable'));
    s.onerror = () => { twitchScript = null; reject(new Error('Twitch API failed to load')); };
    document.head.appendChild(s);
  });
  const setVideoSrc = src => {
    const ve = $('video-el'), fr = $('video-frame'), tw = $('video-twitch'), emb = embedInfo(src), seq = ++vidLoadSeq;
    $('video-empty').hidden = true;
    ve.pause(); ve.removeAttribute('src'); ve.hidden = true;
    fr.hidden = true; fr.removeAttribute('src'); delete fr.dataset.src;
    tw.hidden = true; tw.replaceChildren();
    twitchPlayer = null; twitchIsVod = false; embPlaying = false; embTime = emb?.start || 0; vidKind = emb?.kind || null;
    if (!emb) { ve.hidden = false; ve.src = src; ve.playbackRate = state.speed; ve.play().catch(() => { }); return; }
    if (emb.kind !== 'twitch') { fr.hidden = false; fr.src = emb.url; return; }
    /*Twitch VOD/live via the interactive Embed API (clips have none).*/
    tw.hidden = false; twitchIsVod = !!emb.video;
    loadTwitchApi().then(() => {
      if (seq !== vidLoadSeq) return;
      twitchPlayer = new window.Twitch.Player('video-twitch', {
        width: '100%', height: '100%', autoplay: !$('video-mock').hidden,
        parent: [location.hostname || 'localhost'],
        ...(emb.video ? { video: emb.video, ...(emb.time ? { time: emb.time } : {}) } : { channel: emb.channel }),
      });
      twitchPlayer.addEventListener(window.Twitch.Player.READY, () => vidSetSpeed(state.speed));
      twitchPlayer.addEventListener(window.Twitch.Player.PLAY, () => { embPlaying = true; });
      twitchPlayer.addEventListener(window.Twitch.Player.PAUSE, () => { embPlaying = false; });
      twitchPlayer.addEventListener(window.Twitch.Player.ENDED, () => { embPlaying = false; });
    }).catch(() => {
      if (seq !== vidLoadSeq) return;
      /*API script blocked/offline: plain iframe still plays (no transport).*/
      tw.hidden = true; tw.replaceChildren(); fr.hidden = false;
      const parent = location.hostname || 'localhost';
      fr.src = `https://player.twitch.tv/?${emb.video ? 'video=v' + emb.video : 'channel=' + emb.channel}&parent=${parent}&autoplay=true${emb.time ? '&time=' + emb.time : ''}`;
    });
  };
  $('video-el').addEventListener('loadedmetadata', () => { $('video-empty').hidden = true; });
  $('video-el').addEventListener('error', () => {
    const em = $('video-empty');
    em.hidden = false; em.querySelector('b').textContent = replayLang() === 'jp' ? '動画を読み込めませんでした' : 'Video could not be loaded';
    em.querySelector('span').textContent = replayLang() === 'jp' ? 'ローカルファイル、mp4の直接URL、または YouTube / Vimeo / Twitch / Bilibili のリンクを使ってください。' : 'Use a local file, a direct mp4 URL, or a YouTube / Vimeo / Twitch / Bilibili link.';
  }, true);
  const videoKey = () => 'lm-video:' + (replay()?.id || replay()?.replay_id || 'sample');
  $('video-load').onclick = () => {
    const u = $('video-url').value.trim(); if (!u) return;
    try { localStorage.setItem(videoKey(), u); } catch { }
    const r = replay(); if (r) { r.video = u; persistReplay(r); } setVideoSrc(u);
  };
  $('video-file').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    try { localStorage.setItem(videoKey(), 'file:' + f.name); } catch { }
    const r = replay(); if (r) { r.video = 'file:' + f.name; persistReplay(r); }
    setVideoSrc(URL.createObjectURL(f));
  });
  /*Local video file: same File System Access handle persistence as the replay folder (handle in IndexedDB, permission re-grant on open).*/
  document.querySelector('.video-file').addEventListener('click', async e => {
    if (!window.showOpenFilePicker) return; // fallback: plain file input
    e.preventDefault();
    try {
      const [handle] = await showOpenFilePicker({ id: 'lm-video', types: [{ description: 'Video', accept: { 'video/*': ['.mp4', '.webm', '.mkv', '.mov'] } }] });
      try { await idbKV('readwrite', st => st.put(handle, videoKey())); } catch { }
      try { localStorage.setItem(videoKey(), 'file:' + handle.name); } catch { }
      const r = replay(); if (r) { r.video = 'file:' + handle.name; persistReplay(r); }
      setVideoSrc(URL.createObjectURL(await handle.getFile()));
    } catch (err) { if (err.name !== 'AbortError') $('video-file').click(); }
  });
  /* Restore saved video link per replay when VIDEO is opened. */
  $('video-toggle').addEventListener('click', () => {
    if ($('video-mock').hidden) return;
    let saved = replay()?.video || null; try { saved = saved || localStorage.getItem(videoKey()); } catch { }
    if (!saved) return;
    if (saved.startsWith('file:')) {
      $('video-url').value = '';
      (async () => {
        try {
          const handle = await idbKV('readonly', st => st.get(videoKey()));
          if (handle && (await handle.queryPermission({ mode: 'read' }) === 'granted'
            || await handle.requestPermission({ mode: 'read' }) === 'granted')) {
            setVideoSrc(URL.createObjectURL(await handle.getFile())); return;
          }
        } catch { }
        $('video-empty').querySelector('span').textContent = replayLang() === 'jp' ? '前回のローカルファイル: ' + saved.slice(5) + ' — 下で選び直して許可してください。' : 'Last used local file: ' + saved.slice(5) + ' — pick it again below to grant access.';
      })();
      return;
    }
    if ($('video-url').value.trim() !== saved) { $('video-url').value = saved; setVideoSrc(saved); }
  });

  /*---------- Review drawer + AI export/load (settled zip format) ----------*/
  function reviewState(r) { if (!r.review) r.review = { author: '', markdown: '', editedBy: '' }; return r.review; }
  function saveReview(r) { persistReplay(r); }
  function loadReview(r) { try { const v = JSON.parse(localStorage.getItem(reviewKey(r)) || 'null'); if (v && (!r.review || !r.review.markdown)) r.review = v; } catch { } }
  function mdToHtml(md, images = {}) {
    const lines = String(md || '').split('\n'); let h = '', inList = null, inCode = false, para = [];
    const inline = t => escapeHtml(t)
      .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (m, a, src) => `<img alt="${a}" src="${images[src] || src}">`)
      .replace(/\[R(\d+)\s+([\d.]+)(?:\s+#(\d+))?\]/g, '<button class="citation" data-cite-round="$1" data-cite-clock="$2" data-cite-frame="$3" title="Jump">▶ R$1 · $2</button>')
      .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a class="extlink" href="$2" target="_blank" rel="noopener noreferrer" title="$2">$1</a>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/==([^=]+)==/g, '<mark>$1</mark>')
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>');
    const flushPara = () => { if (para.length) { h += '<p>' + inline(para.join(' ')) + '</p>'; para = []; } };
    const closeList = () => { if (inList) { h += '</' + inList + '>'; inList = null; } };
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      if (/^```/.test(ln)) { flushPara(); closeList(); h += inCode ? '</code></pre>' : '<pre><code>'; inCode = !inCode; continue; }
      if (inCode) { h += escapeHtml(ln) + '\n'; continue; }
      if (/^\s*\|.*\|\s*$/.test(ln) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || '')) {
        flushPara(); closeList();
        const cells = x => x.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
        h += '<table><thead><tr>' + cells(ln).map(c => '<th>' + inline(c) + '</th>').join('') + '</tr></thead><tbody>';
        i += 2; while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { h += '<tr>' + cells(lines[i]).map(c => '<td>' + inline(c) + '</td>').join('') + '</tr>'; i++; }
        i--; h += '</tbody></table>'; continue;
      }
      const hd = ln.match(/^(#{1,3})\s+(.+)/);
      if (hd) { flushPara(); closeList(); h += `<h${hd[1].length}>${inline(hd[2])}</h${hd[1].length}>`; continue; }
      if (/^\s*(-{3,}|\*{3,})\s*$/.test(ln)) { flushPara(); closeList(); h += '<hr>'; continue; }
      if (/^>\s?/.test(ln)) { flushPara(); closeList(); h += '<blockquote>' + inline(ln.replace(/^>\s?/, '')) + '</blockquote>'; continue; }
      const ul = ln.match(/^\s*[-*]\s+(.+)/), ol = ln.match(/^\s*\d+[.)]\s+(.+)/);
      if (ul || ol) {
        flushPara(); const tag = ul ? 'ul' : 'ol';
        if (inList !== tag) { closeList(); h += '<' + tag + '>'; inList = tag; }
        h += '<li>' + inline((ul || ol)[1]) + '</li>'; continue;
      }
      closeList();
      if (!ln.trim()) flushPara(); else para.push(ln.trim());
    }
    flushPara(); closeList(); if (inCode) h += '</code></pre>';
    return h;
  }
  let reviewEditing = false, reviewNewArm = false, reviewNewTimer = null, reviewStatusMsg = '';
  function setReviewEditing(on) {
    reviewEditing = on;
    $('review-drawer').classList.toggle('editing', on);
    $('review-editor-wrap').hidden = !on;
    $('review-edit').textContent = replayLang() === 'jp' ? (on ? 'プレビュー' : '編集') : (on ? 'Preview' : 'Edit');
    $('review-edit').title = replayLang() === 'jp' ? (on ? 'プレビューを表示' : 'レビューを編集') : (on ? 'Show preview' : 'Edit the review markdown');
    $('review-edit').setAttribute('aria-pressed', on ? 'true' : 'false');
    try { syncReviewToolbarTitles(); } catch { }
  }
  function reviewStatus(r, rv) {
    if (reviewStatusMsg) return reviewStatusMsg;
    if (replayLang() === 'jp') {
      if (reviewEditing) return '編集中 — AI分析用出力に含まれます';
      if (rv.editedBy) return `${rv.editedBy} が編集 · AI分析用出力に含まれます`;
      return 'AI分析用出力に含まれます';
    }
    if (reviewEditing) return 'Editing — included in AI Export';
    if (rv.editedBy) return `Edited by ${rv.editedBy} · included in AI Export`;
    return 'Included in AI Export';
  }
  function updateReviewHighlightBtn() {
    const btn = $('review-highlight'), label = btn.querySelector('span');
    const r = replay(); let sel = '', inBody = false, inEditor = false;
    if (reviewEditing) {
      const ed = $('review-editor');
      sel = ed.value.slice(ed.selectionStart, ed.selectionEnd).trim(); inEditor = !!sel;
    }
    else {
      const so = getSelection(); sel = String(so || '').trim();
      inBody = !!(sel && so.anchorNode && $('review-body').contains(so.anchorNode));
    }
    const rv = r ? reviewState(r) : null;
    const marked = !!(rv && sel && rv.markdown.includes('==' + sel + '=='));
    btn.disabled = !(inBody || inEditor);
    if (label) label.textContent = replayLang() === 'jp' ? (marked ? 'ハイライト解除' : 'ハイライト') : (marked ? 'Remove highlight' : 'Highlight');
    btn.title = marked ? 'Remove highlight from the selected text' : 'Highlight the selected text';
  }
  function renderReview() {
    const r = replay(); if (!r) return; loadReview(r); const rv = reviewState(r);
    if (state._reviewFor !== r.id) {
      state._reviewFor = r.id; setReviewEditing(false);
      reviewNewArm = false; $('review-new').textContent = replayLang() === 'jp' ? '新規' : 'New'; $('review-new').classList.remove('confirm');
      reviewStatusMsg = ''; $('review-editor').value = rv.markdown || '';
    }
    const authorEl = $('review-author');
    if (rv.author) {
      authorEl.innerHTML = `<i></i>${escapeHtml(rv.author)}${rv.editedBy ? `<span class="edited">· ${replayLang() === 'jp' ? '編集: ' : 'edited by '}${escapeHtml(rv.editedBy)}</span>` : ''}`;
      authorEl.classList.toggle('you', rv.author === 'You');
    }
    else { authorEl.innerHTML = ''; authorEl.classList.remove('you'); }
    $('review-meta').textContent = `${locChar(r.players[0].name)} vs ${locChar(r.players[1].name)} · ${r.id}`;
    $('review-status').textContent = reviewStatus(r, rv);
    $('review-hint').innerHTML = reviewEditing
      ? (replayLang() === 'jp' ? 'Markdown: <code># 見出し</code> <code>**太字**</code> <code>==ハイライト==</code> <code>[R2 66.2]</code> で該当箇所にジャンプ' : 'Markdown: <code># heading</code> <code>**bold**</code> <code>==highlight==</code> <code>[R2 66.2]</code> citation')
      : (replayLang() === 'jp' ? 'テキストを選択してハイライト · [R2 66.2] で該当箇所にジャンプ' : 'Select text to highlight · [R2 66.2] jumps to that moment');
    if (!reviewEditing) $('review-editor').value = rv.markdown || '';
    $('review-body').innerHTML = rv.markdown ? mdToHtml(rv.markdown, rv.images || {})
      : `<div class="rvempty">${replayLang() === 'jp' ? 'レビューはまだありません。<br>編集して書くか、AI読込でレビューzipを読み込んでください。' : 'No review yet.<br>Edit to write one, or AI Load a review zip.'}</div>`;
    /*Barbell beside a citation whose frame matches a validated AI drill annotation.*/
    $('review-body').querySelectorAll('[data-cite-frame]').forEach(cite => {
      const f = Number(cite.dataset.citeFrame); if (!Number.isFinite(f)) return;
      const ann = r.annotations.find(a => !a.deleted && a.drill && Number(a.drill.frame) === f && validDrill(r, a.drill));
      if (!ann || cite.nextElementSibling?.dataset?.annDrill) return;
      const b = document.createElement('button');
      b.className = 'citation drillcite'; b.dataset.annDrill = ann.id;
      b.title = replayLang() === 'jp' ? 'ドリルをトレーニングリストに保存' : 'Save drill to Training list';
      b.setAttribute('aria-label', b.title);
      b.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6.5v11"/><path d="M3.5 9v6"/><path d="M17.5 6.5v11"/><path d="M20.5 9v6"/><path d="M6.5 12h11"/></svg>';
      b.onclick = e => { e.stopPropagation(); queueAnnotationDrill(r, ann.drill); };
      cite.after(b);
    });
    /*Drill annotations the review text never cited still get a jump+barbell row.*/
    const citedFrames = new Set([...$('review-body').querySelectorAll('[data-cite-frame]')].map(c => Number(c.dataset.citeFrame)));
    const uncited = r.annotations.filter(a => !a.deleted && a.drill && !citedFrames.has(Number(a.drill.frame)) && validDrill(r, a.drill));
    if (uncited.length) {
      const strip = document.createElement('div'); strip.className = 'rvdrills';
      strip.innerHTML = `<b>${replayLang() === 'jp' ? 'ドリル候補' : 'Drill candidates'}</b> `;
      for (const ann of uncited) {
        const jump = document.createElement('button'); jump.className = 'citation';
        jump.textContent = `▶ R${ann.round || (r.rows[ann.drill.frame]?.round + 1)} · ${clockAt(r, ann.drill.frame).toFixed(1)}`;
        jump.title = ann.text || 'Jump';
        jump.onclick = () => { const rd = r.rounds[(r.rows[ann.drill.frame]?.round ?? 0)]; if (rd) setScope(rd.n); setFrame(ann.drill.frame, { pause: true }); };
        const b = document.createElement('button'); b.className = 'citation drillcite'; b.dataset.annDrill = ann.id;
        b.title = replayLang() === 'jp' ? 'ドリルをトレーニングリストに保存' : 'Save drill to Training list';
        b.setAttribute('aria-label', b.title);
        b.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6.5v11"/><path d="M3.5 9v6"/><path d="M17.5 6.5v11"/><path d="M20.5 9v6"/><path d="M6.5 12h11"/></svg>';
        b.onclick = e => { e.stopPropagation(); queueAnnotationDrill(r, ann.drill); };
        strip.append(jump, b, document.createTextNode(' '));
      }
      $('review-body').append(strip);
    }
    $('review-body').querySelectorAll('[data-cite-round]').forEach(a => a.onclick = () => {
      const rd = r.rounds[Math.max(0, Math.min(r.rounds.length - 1, Number(a.dataset.citeRound) - 1))]; if (!rd) return; state.occ = null; updateOccChip(); setScope(rd.n);
      let best = Number(a.dataset.citeFrame); if (!(best >= rd.fightStart && best <= rd.end)) { best = rd.fightStart; let bd = 1e9; for (let f = rd.fightStart; f <= rd.trigger; f++) { const d = Math.abs(clockAt(r, f) - Number(a.dataset.citeClock)); if (d < bd) { bd = d; best = f; } } }
      setFrame(best, { pause: true });
    });
    updateReviewHighlightBtn();
  }
  function openReview() {
    const d = $('review-drawer'); d.hidden = false; setPlaying(false);
    $('btn-review').setAttribute('aria-expanded', 'true'); $('btn-review').classList.add('on');
    renderReview(); d.focus && d.focus();
  }
  function closeReview() {
    const d = $('review-drawer'); if (d.hidden) return; d.hidden = true;
    $('btn-review').setAttribute('aria-expanded', 'false'); $('btn-review').classList.remove('on');
    reviewNewArm = false; clearTimeout(reviewNewTimer);
    $('review-new').textContent = replayLang() === 'jp' ? '新規' : 'New'; $('review-new').classList.remove('confirm');
    $('btn-review').focus();
  }
  $('btn-review').onclick = () => { $('review-drawer').hidden ? openReview() : closeReview(); };
  $('review-close').onclick = closeReview;
  addEventListener('keydown', e => { if (e.key === 'Escape' && $('frameMeterOverlay').classList.contains('hidden') && $('comment-pop').hidden && $('ctx-menu').hidden && $('lib-menu').hidden) closeReview(); });
  document.addEventListener('pointerdown', e => {
    const d = $('review-drawer');
    if (e.button === 0 && !d.hidden && !e.target.closest('#review-drawer,#btn-review,#frameMeterOverlay,#comment-pop,#ctx-menu,#lib-menu')) closeReview();
  }, true);
  $('review-edit').onclick = () => {
    const r = replay(); if (!r) return; loadReview(r);
    if (reviewEditing) { setReviewEditing(false); renderReview(); return; }
    $('review-editor').value = reviewState(r).markdown || '';
    setReviewEditing(true); renderReview(); $('review-editor').focus();
  };
  let reviewPreviewTimer = null;
  $('review-editor').addEventListener('input', () => {
    const r = replay(); if (!r) return;
    const rv = reviewState(r); rv.markdown = $('review-editor').value;
    if (!rv.author) rv.author = 'You'; else if (rv.author !== 'You') rv.editedBy = 'You';
    reviewStatusMsg = ''; saveReview(r);
    $('review-status').textContent = reviewStatus(r, rv); updateReviewHighlightBtn();
    clearTimeout(reviewPreviewTimer);
    reviewPreviewTimer = setTimeout(() => { if (reviewEditing && !$('review-drawer').hidden) renderReview(); }, 250);
  });
  /*Markdown toolbar: wrap/prefix the selection, then fire input so autosave + live preview run through the same path as typing.*/
  const MD_TITLES = {
    bold: ['Bold', '太字'], italic: ['Italic', '斜体'], heading: ['Heading', '見出し'],
    ul: ['Bullet list', '箇条書き'], ol: ['Numbered list', '番号付きリスト'],
    link: ['Link', 'リンク'], image: ['Image', '画像'], code: ['Code', 'コード'],
    quote: ['Quote', '引用'], highlight: ['Highlight', 'ハイライト'],
    citation: ['Insert citation for current moment', '現在の場面の引用を挿入'],
  };
  function syncReviewToolbarTitles() {
    const jp = replayLang() === 'jp';
    document.querySelectorAll('#review-toolbar [data-md]').forEach(b => {
      const t = MD_TITLES[b.dataset.md]; if (t) { b.title = jp ? t[1] : t[0]; b.setAttribute('aria-label', b.title); }
    });
    $('review-toolbar').setAttribute('aria-label', jp ? 'Markdownツールバー' : 'Markdown toolbar');
  }
  $('review-toolbar').addEventListener('mousedown', e => e.preventDefault());
  $('review-toolbar').addEventListener('click', e => {
    const btn = e.target.closest('[data-md]'); if (!btn) return;
    const ed = $('review-editor'), jp = replayLang() === 'jp';
    const s = ed.selectionStart, en = ed.selectionEnd, sel = ed.value.slice(s, en);
    const ph = jp ? 'テキスト' : 'text';
    let ins = '', selStart = null, selEnd = null;
    const wrap = (a, b) => { ins = a + (sel || ph) + b; selStart = s + a.length; selEnd = selStart + (sel || ph).length; };
    const linePrefix = fn => {
      const ls = ed.value.lastIndexOf('\n', s - 1) + 1;
      const block = ed.value.slice(ls, en) || ph;
      const out = block.split('\n').map(fn).join('\n');
      ed.setRangeText(out, ls, en, 'end');
      ed.focus(); ed.setSelectionRange(ls, ls + out.length);
      ed.dispatchEvent(new Event('input', { bubbles: true })); return;
    };
    switch (btn.dataset.md) {
      case 'bold': wrap('**', '**'); break;
      case 'italic': wrap('*', '*'); break;
      case 'highlight': wrap('==', '=='); break;
      case 'code': sel.includes('\n') ? wrap('```\n', '\n```') : wrap('`', '`'); break;
      case 'link': ins = `[${sel || ph}](https://)`; selStart = s + ins.length - 1; selEnd = selStart; break;
      case 'image': ins = `![${sel || (jp ? '画像' : 'image')}](https://)`; selStart = s + ins.length - 1; selEnd = selStart; break;
      case 'heading': return linePrefix(l => '## ' + l.replace(/^#{1,3}\s+/, ''));
      case 'ul': return linePrefix(l => '- ' + l.replace(/^\s*[-*]\s+/, ''));
      case 'ol': { let n = 0; return linePrefix(l => `${++n}. ` + l.replace(/^\s*\d+[.)]\s+/, '')); }
      case 'quote': return linePrefix(l => '> ' + l.replace(/^>\s?/, ''));
      case 'citation': {
        const r = replay(); if (!r) return;
        const rd = r.rounds.find(x => state.frame >= x.fightStart && state.frame <= x.end) || r.rounds[r.rounds.length - 1];
        ins = `[R${rd ? rd.n : 1} ${clockAt(r, state.frame).toFixed(1)}]`;
        selStart = selEnd = s + ins.length; break;
      }
      default: return;
    }
    ed.setRangeText(ins, s, en, 'end');
    ed.focus(); if (selStart !== null) ed.setSelectionRange(selStart, selEnd);
    ed.dispatchEvent(new Event('input', { bubbles: true }));
  });
  document.addEventListener('selectionchange', () => { if (!$('review-drawer').hidden) updateReviewHighlightBtn(); });
  $('review-editor').addEventListener('keyup', updateReviewHighlightBtn);
  $('review-editor').addEventListener('click', updateReviewHighlightBtn);
  $('review-new').onclick = () => {
    const r = replay(); if (!r) return; loadReview(r);
    const hasText = !!(reviewState(r).markdown || '').trim();
    if (hasText && !reviewNewArm) {
      reviewNewArm = true;
      $('review-new').textContent = replayLang() === 'jp' ? 'レビューを削除しますか？' : 'Clear review?'; $('review-new').classList.add('confirm');
      reviewStatusMsg = 'This clears the current review — click again to confirm';
      $('review-status').textContent = reviewStatusMsg;
      clearTimeout(reviewNewTimer);
      reviewNewTimer = setTimeout(() => {
        reviewNewArm = false; reviewStatusMsg = '';
        $('review-new').textContent = replayLang() === 'jp' ? '新規' : 'New'; $('review-new').classList.remove('confirm');
        if (replay()) renderReview();
      }, 3200);
      return;
    }
    clearTimeout(reviewNewTimer); reviewNewArm = false; reviewStatusMsg = '';
    $('review-new').textContent = replayLang() === 'jp' ? '新規' : 'New'; $('review-new').classList.remove('confirm');
    r.review = { author: 'You', markdown: '', editedBy: '' }; saveReview(r);
    $('review-editor').value = ''; setReviewEditing(true); renderReview(); $('review-editor').focus();
  };
  $('review-highlight').addEventListener('mousedown', e => e.preventDefault());
  $('review-highlight').onclick = () => {
    const r = replay(); if (!r) return; const rv = reviewState(r);
    let sel = '';
    if (reviewEditing) {
      const ed = $('review-editor');
      sel = ed.value.slice(ed.selectionStart, ed.selectionEnd).trim();
    }
    else {
      const so = getSelection(); sel = String(so || '').trim();
      if (!sel || !so.anchorNode || !$('review-body').contains(so.anchorNode)) return;
    }
    if (!sel) return;
    if (rv.markdown.includes('==' + sel + '==')) rv.markdown = rv.markdown.replace('==' + sel + '==', sel);
    else if (rv.markdown.includes(sel)) rv.markdown = rv.markdown.replace(sel, '==' + sel + '==');
    else return;
    if (!rv.author) rv.author = 'You'; else if (rv.author !== 'You') rv.editedBy = 'You';
    saveReview(r);
    if (reviewEditing) $('review-editor').value = rv.markdown;
    renderReview();
  };
  $('review-body').addEventListener('contextmenu', e => {
    const r = replay(); if (!r) return; const rv = reviewState(r), jp = replayLang() === 'jp', mark = e.target.closest('mark'), sel = String(getSelection() || '').trim();
    const apply = (from, to) => { rv.markdown = rv.markdown.replace(from, to); if (!rv.author) rv.author = 'You'; else if (rv.author !== 'You') rv.editedBy = 'You'; saveReview(r); renderReview(); };
    if (mark) { e.preventDefault(); showCtxMenu(e.clientX, e.clientY, [[jp ? 'ハイライト解除' : 'Remove highlight', () => apply('==' + mark.textContent + '==', mark.textContent)]]); }
    else if (sel && rv.markdown.includes(sel) && !rv.markdown.includes('==' + sel + '==')) { e.preventDefault(); showCtxMenu(e.clientX, e.clientY, [[jp ? 'ハイライト' : 'Highlight', () => apply(sel, '==' + sel + '==')]]); }
  });
  function exportClean(v) {
    if (v === undefined || v === '—') return null;
    if (typeof v === 'number') return Number.isFinite(v) ? (Object.is(v, -0) ? 0 : v) : null;
    if (Array.isArray(v)) return v.map(exportClean);
    if (v && typeof v === 'object') {
      const out = {};
      for (const [k, x] of Object.entries(v)) out[k] = exportClean(x);
      return out;
    }
    return v;
  }
  function exportValue(v) {
    if (v === '—') return null;
    if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim())) return Number(v);
    return exportClean(v);
  }
  function analysisSummary(r, scope) {
    return [0, 1].map(side => {
      const st = sideStats(r, side, scope);
      return exportClean({
        character: r.players[side].name, damage: st.damage, openings: st.seqs.length, combos: st.combos.length,
        max_combo: st.maxCombo, avg_combo: st.avgCombo, pc: st.pc, counter: st.counter, whiffs_punished: st.whiffPunished, missed_punishes: st.missedPunish, slow_punishes: st.slowPunish, gaps_missed: st.gapsMissed, gaps_slow: st.gapsSlow, gaps_taken: st.gapsTaken,
        avg_pc_damage: st.pc ? Math.round(st.pcDmg / st.pc) : null, drive_rush: st.driveRush, cancel_rush: st.cancelRush,
        di_hit_attempts: `${st.diHit}/${st.diAtt}`, di_combo_damage: st.diDmg,
        di_parried_perfect_counter: `${st.diParried}/${st.diJust}/${st.diCounter}`,
        throws: `${st.throwsHit}/${st.throwsAtt}`, throw_escapes: st.throwEscape, anti_air: `${st.aa}/${st.aaOpp}`,
        drive_parry: st.parry, perfect_parry_strike: st.justStrike, perfect_parry_projectile: st.justProj,
        drive_reversal: `${st.reversalHit}/${st.reversal}`, overheads_blocked: st.ohFaced ? `${st.ohBlocked}/${st.ohFaced}` : null,
        invincible_reversal: `${st.invReversal.filter(a => a.outcome === 'hit').length}/${st.invReversal.length}`,
        stuns: st.stuns, carry_distance: +st.carry.toFixed(1), crossups: st.crossups, corner_damage: st.cornerDmg,
        white_damage_converted: st.whiteConv, white_damage_created: st.whiteMax, white_damage_cashed: st.whiteCashed,
        sa_damage: st.saDmg, sa_conversion: `${st.saHit}/${st.saUses}${st.saKO ? ' · KO' : ''}`,
        drive_bars_used: +st.driveUsed.toFixed(1), overdrive_bars: +st.odBars.toFixed(1),
        drive_efficiency_dmg_per_bar: typeof st.driveEff === 'number' ? st.driveEff : null,
        drive_damage_inflicted_bars: +st.driveDmg.toFixed(1),
        chip_damage: st.chip, burnouts: st.burnouts, burnout_damage_taken: st.burnoutDmg,
        drive_gauge_at_max_waste_s: +st.gaugeWaste.toFixed(1), sa_gauge_at_max_waste_s: +st.saWaste.toFixed(1),
        corner_escapes: `${st.cornerEscapes.esc}/${st.cornerEscapes.ep}`, corner_side_switches: st.cornerEscapes.sw,
        specifics: Object.fromEntries(specificsRows(r, side, scope).map(([h, rows]) =>
          [h, Object.fromEntries(rows.map(([l, v]) => [l, exportValue(v)]))]))
      });
    });
  }
  /*Drill candidates for AI annotations: drill.side is the DUMMY side
    recorded (whiff = whiffer, gap = pressure side), unlike annotation
    side (player coached) and occurrence side (actor).*/
  function drillCandidates(r) {
    const out = [];
    for (const a of r.attempts || []) if (a.outcome === 'whiff')
      out.push({ kind: 'whiff', frame: a.frame, end: a.end, side: a.side, round: a.round,
        clock: +clockAt(r, a.frame).toFixed(2),
        note: r.players[a.side].name + ' whiffs ' + (a.display || a.name) + ' — whiff-punish drill, dummy is ' + r.players[a.side].name });
    for (const side of [0, 1]) for (const g of sideStats(r, side, 'full').gapList || []) {
      if (g.taken) continue;
      out.push({ kind: 'gap', frame: g.frame, side: 1 - side, round: g.round,
        clock: +clockAt(r, g.frame).toFixed(2),
        note: r.players[side].name + (g.slow ? ' is too slow in' : ' does not take') + ' the ' + g.gap + 'f gap before ' + g.move + ' — interrupt drill, dummy is ' + r.players[1 - side].name });
    }
    return out.sort((a, b) => a.frame - b.frame);
  }
  function validDrill(r, drill) {
    if (!drill || typeof drill !== 'object') return null;
    const kind = drill.kind, frame = Number(drill.frame), side = Number(drill.side);
    if ((kind !== 'whiff' && kind !== 'gap') || !Number.isFinite(frame) || (side !== 0 && side !== 1)) return null;
    const c = drillCandidates(r).find(x => x.kind === kind && x.frame === frame && x.side === side);
    return c ? { kind, frame, side } : null;
  }
  function queueAnnotationDrill(r, drill) {
    const c = validDrill(r, drill); if (!c) return false;
    if (c.kind === 'whiff') {
      const a = (r.attempts || []).find(x => x.side === c.side && x.frame === c.frame && x.outcome === 'whiff');
      if (!a) return false;
      exportModsuiteDrill(r, c.side, a.frame - 60, a.end + 15, 'whiff punish', a.frame);
    } else exportModsuiteDrill(r, c.side, c.frame - 195, c.frame + 45, 'interrupt', c.frame);
    return true;
  }
  function occurrenceList(r) {
    const out = [];
    /*side = actor side for the labelled event, except 'Anti-air opportunity' / 'Anti-air success', where side is the defender (the player who had the anti-air opportunity) and the note names the jumper.*/
    const add = (label, side, items, noteFn) => {
      for (const it of items || []) {
        const frame = typeof it === 'object' ? it.frame : it;
        if (!Number.isFinite(frame) || frame < 0 || frame >= r.rows.length) continue;
        const note = (typeof it === 'object' && it.note) || (noteFn ? noteFn(it) : null);
        out.push(exportClean({
          label, side, round: r.rows[frame].round + 1,
          clock: +clockAt(r, frame).toFixed(2), frame, note
        }));
      }
    };
    for (const side of [0, 1]) {
      const st = sideStats(r, side, 'full'), nm = r.players[side].name;
      add('PC / C inflicted', side, st.seqs.filter(x => x.combo && (x.punishCounter || x.counter))
        .map(x => ({ frame: x.frame, note: nm + ' ' + (x.punishCounter ? 'punish counter' : 'counter hit') + ' — ' + x.hits + ' hits, ' + x.damage.toLocaleString() + ' dmg' })));
      add('Whiff punished', side, st.whiffFrames);
      add('Missed punish', side, st.missedPunishFrames);
      add('Slow punish', side, st.slowPunishFrames);
      add('Blockstring gap', side, st.gapFrames);
      add('Drive Rush', side, st.rushFrames, f => nm + ' Drive Rush');
      add('Cancel Rush', side, st.cancelFrames, f => nm + ' cancel Drive Rush');
      add('Drive Impact attempt', side, st.diOcc);
      add('DI punish counter', side, st.diPcFrames);
      add('DI blocked', side, st.diBlockedFrames);
      add('DI wall splat', side, st.diWallFrames);
      add('DI combo', side, st.diComboFrames);
      add('Throw attempt', side, st.throwOcc);
      add('Throws landed', side, st.throwHitFrames);
      add('Anti-air opportunity (opp jump-in)', side, st.aaOcc);
      add('Anti-air success', side, st.aaOcc.filter(x => x.seq));
      add('Cross-up', side, st.crossupSeqs.map(x => ({
        frame: x.frame,
        note: nm + ' cross-up — ' + x.damage.toLocaleString() + ' dmg'
      })));
      if (st.combos.length) {
        const m = st.combos.reduce((a, b) => b.damage > a.damage ? b : a);
        add('Max combo', side, [{
          frame: m.frame, note: nm + ' max combo — ' + m.hits +
            ' hits, ' + m.damage.toLocaleString() + ' dmg'
        }]);
      }
      add('Chip damage', side, st.chipFrames);
      add('Stun inflicted', side, st.stunFrames);
      add('Stun combo', side, st.stunDmgFrames);
      add('SA conversion spend', side, st.saFrames);
      add('Drive Parry', side, st.parryFrames, f => nm + ' Drive Parry');
      add('Perfect Parry (strike)', side, st.justStrikeFrames, f => nm + ' Perfect Parry (strike)');
      add('Perfect Parry (projectile)', side, st.justProjFrames, f => nm + ' Perfect Parry (projectile)');
      add('DI parried', side, st.diParriedFrames);
      add('DI perfect parried', side, st.diJustFrames);
      add('DI counter', side, st.diCounterFrames);
      add('Overhead blocked', side, st.ohFrames);
      add('Drive Reversal', side, st.reversalFrames);
      add('Invincible reversal', side, st.invFrames);
      add('Throw escape', side, st.throwEscapeFrames, f => nm + ' escapes ' + r.players[1 - side].name + "'s throw");
      add('Corner episode', side, st.cornerOcc);
      add('Corner side switch', side, st.cornerSwitchFrames);
      add('Burnout', side, r.keyMoments.filter(m => m.tag === 'BO' && m.side === side)
        .map(m => ({ frame: m.frame, note: nm + ' burnout' })));
      for (const [head, rows] of specificsRows(r, side, 'full'))
        for (const [label, , occ, registered] of rows)
          if (registered) add('Specifics: ' + label, side, occ);
    }
    return out.sort((a, b) => a.frame - b.frame || a.side - b.side || a.label.localeCompare(b.label));
  }
  const RAW_CODE = /^(SPA|ATK|BAS|DMG|GRD|DEM|NG[A-Z]|DPA|CAA|SAA)[_0-9]/;
  /*AI pack: English + canonical notation per control type. Modern manual inputs (623H/ANY), never 623SP where a usual command exists; SP-only moves keep direction+SP/AUTOSP.*/
  function exportCanonToken(tok) {
    let t = String(tok || '').trim().replace(/投げ/g, 'THROW');
    t = t.replace(/([1-9])\(タメ\)/g, '[$1]');
    t = t.replace(/^JUMP(LP|MP|HP|LK|MK|HK)$/i, '8$1')
      .replace(/^JUMP(?=[0-9\[])/i, 'j.')
      .replace(/^9(214|236)(?=[A-Z])/i, 'j.$1')
      .replace(/^j\.(LP|MP|HP|LK|MK|HK)$/i, '8$1');
    if (/^[1-9]DI$/i.test(t)) return 'DI';
    t = t.replace(/(LP|MP|HP)(LP|MP|HP)$/i, 'PP').replace(/(LK|MK|HK)(LK|MK|HK)$/i, 'KK');
    if (/^(LP|MP|HP|LK|MK|HK|P|K)$/i.test(t)) t = '5' + t.toUpperCase(); /*bare P/K -> 5P/5K, never directionless*/
    return t;
  }
  function exportModernToken(tok) {
    let t = exportCanonToken(String(tok || '').trim().toUpperCase());
    if (!t || /^(SA[123]|DI|DR|CR|DP|JP|PP|THROW|4THROW)$/.test(t)) return t;
    if (t === 'CA') return 'SA3';
    if (t === 'DRV') return 'DRv';
    if (/^[1-9]?(AUTO)?SP(HOLD[23]?)?$/.test(t) || /^AUTO(L|M|H)$/.test(t)) return t;
    t = t.replace(/^([0-9]{2,})SP$/, '$1ANY');
    const jump = t.match(/^(J\.)/);
    const prefix = jump ? 'j.' : '';
    if (jump) t = t.slice(jump[1].length);
    t = prefix + t.replace(/PPP|KKK/g, 'ANYANYANY').replace(/PP|KK/g, 'ANYANY')
      .replace(/LP|MP|HP|LK|MK|HK/g, m => m[0])
      .replace(/([0-9\]])[PK](?=$|HOLD|-|\+)/g, '$1ANY')
      .replace(/^[PK]$/, 'ANY');
    if (/^(L|M|H)$/.test(t)) t = '5' + t;
    return t;
  }
  function exportToken(r, side, tok) {
    const t = String(tok || '').trim();
    return r.players[side].commandType === 1 ? exportModernToken(t) : exportCanonToken(t);
  }
  const exportIsNotation = t => /^(JUMP|j\.)?[0-9\[\]][0-9A-Z+\[\]]*$/i.test(t)
    || /^JUMP(LP|MP|HP|LK|MK|HK|L|M|H)$/i.test(t)
    || /^(LP|MP|HP|LK|MK|HK|P|K|L|M|H|ANY(ANY)*|SP|AUTOSP|THROW|SA[123]|CA|DI|DR|CR|DP|JP|PP|DRv)$/i.test(t);
  const exportHasJp = s => /[぀-ヿ一-鿿]/.test(String(s || ''));
  function exportFrameText(v) {
    if (v == null || v === '') return null;
    const s = String(v).replace(/全体\s*/g, 'total ').replace(/(\d+)\s*\+\s*着地後\s*(\d+)/g, '$1 + $2 after landing')
      .replace(/着地後\s*(\d+)/g, '$1 after landing').replace(/(\d+)\s*-\s*着地まで/g, '$1 until landing')
      .replace(/着地まで/g, 'until landing').replace(/※/g, '').trim();
    return s || null;
  }
  function exportMoveName(r, side, frame, starter) {
    const raw = String(starter || '');
    if (/^NGA/.test(raw)) { const s = actionSegments(r, side), n = s.find(g => g.name === raw && frame >= g.frame - 5 && frame <= g.end + 30); return (s.some(g => n && g.round === n.round && n.frame - g.end >= 0 && n.frame - g.end <= 30 && /^(SPA_SP4_OUT|SPA_22K_Parry|ATK_4MK_HAIMEN|SPA_22P_DAGEKI|SPA_Scutum_[PK]|SPA_22HK$|SPA_Armor_kick)/.test(g.name)) ? 'Atemi follow-up ' : '') + (/^NGA_4/.test(raw) ? 'Back Throw' : 'Throw'); }
    if (raw === 'ATK_CTA_4') return 'Drive Reversal';
    if (raw === 'ATK_CTA') return 'Drive Impact';
    let name = openerName(r, side, frame, raw, true);
    const readable = ({ DI: 'Drive Impact', DRv: 'Drive Reversal', DR: 'Drive Rush', CR: 'Cancel Drive Rush', DP: 'Drive Parry', JP: 'Perfect Parry' })[name];
    if (readable) return readable;
    const ext = String(name || '').match(/^\((.+) >\)\s*(\S+)$/);
    if (ext) name = `(${ext[1]} >) ${exportToken(r, side, ext[2])}`;
    else if (exportIsNotation(String(name || '').trim())) name = exportToken(r, side, name);
    name = String(name || '').replace(/(^|> )(OD )?(追撃|派生|追加攻撃)$/, '$1$2Follow-up');
    if (name && !RAW_CODE.test(name) && !exportHasJp(name)) {
      const tok = moveToken(r, side, r.rows[frame]?.[side ? 'p2' : 'p1'].action_id, raw, true, frame), slug = charSlug(r.players[side].name), mode = r.players[side].commandType === 1 ? 'modern' : 'classic';
      for (const t of [tok, exportCanonToken(tok || ''), String(tok || '').replace(/\[(\d)\]/g, '$1(タメ)')]) {
        const rec = frameIndex?.byToken?.get(`${slug}|${mode}|${t}`) || frameIndex?.byToken?.get(`${slug}|${t}`);
        if (rec?.nameEn?.endsWith(name) && rec.nameEn !== name) return rec.nameEn;
      }
      return name;
    }
    const dn = displayName(raw);
    return dn && !RAW_CODE.test(dn) && !exportHasJp(dn) ? dn : 'Unknown move';
  }
  function exportNotation(r, side, s) {
    const starter = exportMoveName(r, side, s.frame, s.starter);
    if (!s.combo) return starter;
    const parts = comboNotation(r, side, s).split(/( >> | > | - )/).map(t => {
      if (/>>|>| - /.test(t)) return t;
      const t0 = t.trim();
      if (RAW_CODE.test(t0)) {
        const dn = displayName(t0);
        return dn && !RAW_CODE.test(dn) && !exportHasJp(dn) ? dn : starter;
      }
      if (exportIsNotation(t0)) return exportToken(r, side, t0);
      return exportHasJp(t0) ? starter : t;
    });
    return parts.join('') || starter;
  }
  /*Registered Modern combos in the pack get the same canonical notation; Classic/both-mode commands stay verbatim.*/
  function exportComboCommand(command, controlMode) {
    const modern = String(controlMode || '').toLowerCase() === 'modern';
    return String(command || '').split(/(>>|>|▶|-|,)/).map(t => {
      const t0 = t.trim();
      if (/^Jump\s+([LMH])$/i.test(t0)) return t.replace(t0, 'j.' + t0.slice(-1).toUpperCase());
      if (/^[LMH]$/i.test(t0)) return t.replace(t0, '5' + t0.toUpperCase());
      if (!exportIsNotation(t0)) return t;
      return t.replace(t0, modern ? exportModernToken(t0) : exportCanonToken(t0));
    }).join('');
  }
  function frameDataExcerpt(r) {
    if (!frameIndex) return { note: 'frame index not loaded yet' };
    return [0, 1].map(side => {
      const seen = new Map(), noData = new Map();
      const filled = e => e && (/\d/.test(e.startup || '') || /\d/.test(e.active || '') || /\d/.test(e.recovery || '') || e.damage != null);
      /*Coverage universe = attack segments + usage attempts (incl. Drive Impact and throws; movement/utility and Drive Reversal excluded), so every usage_whiffs move is either in moves_used or moves_without_frame_data.*/
      const candSegs = [], segKeys = new Set();
      for (const seg of [...actionSegments(r, side),
      ...(r.attempts || []).filter(a => a.side === side)
        .map(a => ({ frame: a.frame, end: a.end, round: a.round, name: a.name, seqFrame: a.seqFrame }))]) {
        const key = seg.frame + '|' + seg.name;
        if (!segKeys.has(key)) { segKeys.add(key); candSegs.push(seg); }
      }
      for (const seg of candSegs) {
        if (/^(BAS_|DEM_|NG[ADFE]|DOWN|RISE|DMG_|GRD_|DPA|ATK_CTA_4$|ATK_CTA_(RUSH|DASH))/.test(seg.name)) continue;
        if (isMoveOnlySeg(r, side, seg)) continue; /*movement/utility: no frame row needed*/
        const id = r.rows[seg.frame][side ? 'p2' : 'p1'].action_id;
        let rec = frameRec(r, side, id);
        if (!filled(rec?.entry)) { const byName = frameRecByName(r, side, seg.name); if (filled(byName?.entry)) rec = byName; }
        const segTok = moveToken(r, side, id, seg.name, true, seg.frame);
        const normalSeg = /^ATK_([1-9])(LP|MP|HP|LK|MK|HK)(?:[A-Z]*_|_|$)/.test(seg.name);
        let notation = rec?.token || segTok || null;
        /*Segment token wins for normals: bare index tokens merge into ground normals.*/
        if (segTok && (normalSeg || /^(LP|MP|HP|LK|MK|HK|P|K|ANY(ANY)*)$/i.test(rec?.token || '') || /^JUMP/i.test(rec?.token || '')))
          notation = segTok;
        const isDI = seg.name === 'ATK_CTA';
        const isThrow = /^NGS(_|$)/.test(seg.name);
        let backThrow = /^NGS_[417]$/.test(seg.name);
        if (isThrow && !backThrow)
          backThrow = actionSegments(r, side).some(x => /^NGA_[417]$/.test(x.name) &&
            x.round === seg.round && x.frame >= seg.frame && x.frame <= seg.end + 30);
        if (isDI) notation = 'DI';
        if (isThrow) notation = backThrow ? '4THROW' : 'THROW';
        /*Extension: borrowed Standing/etc row rejected (mmdk partial or without).*/
        const ext = extensionInfo(r, side, seg.frame, true);
        const extLabel = ext ? `(${ext.origin} >) ${exportToken(r, side, ext.token)}` : null;
        const borrowed = x => !!(ext && x && (/^(Standing|Crouching|Jumping|Close|Far)\b/i.test(x.nameEn || x.name || '')
          || /^(立ち|しゃがみ|ジャンプ|近|遠)/.test(x.nameJp || x.name || '')));
        /*Air normals join standing rows via bare tokens (ATK_8MK under MK): values were standing's, counted full. Reject them (matching mmdk internals stay partial); fallback tries air tokens only.*/
        const airNormal = String(notation || '').match(/^([789])(LP|MP|HP|LK|MK|HK)$/i)
          || seg.name.match(/^ATK_([789])(LP|MP|HP|LK|MK|HK)(?:[A-Z]*_|_|$)/);
        const standingRec = x => !!(airNormal && x && (/^Standing\b/i.test(x.nameEn || x.name || '')
          || new RegExp(`^5?(${airNormal[2]}|${airNormal[2][0]})$`, 'i').test(x.token || '')));
        if (standingRec(rec) || borrowed(rec)) {
          const actionMatches = rec.actionId === id
            || String(rec.entry?.mmdk_action_name || '').replace(/\(\d+\)$/, '') === seg.name.replace(/\(\d+\)$/, '');
          rec = actionMatches ? {
            ...rec, name: '', nameEn: '',
            entry: { ...rec.entry, startup: '', active: '', recovery: '', on_block: null, on_hit: null, block_adv: null, hit_adv: null, damage: null }
          } : null;
        }
        if (!filled(rec?.entry) && notation && frameIndex.byToken) {
          const slug = charSlug(r.players[side].name), mode = r.players[side].commandType === 1 ? 'modern' : 'classic';
          const variants = [...new Set((airNormal
            ? [notation, segTok, 'JUMP' + airNormal[2].toUpperCase(), '8' + airNormal[2].toUpperCase()]
            : [notation, segTok, rec?.token, exportCanonToken(notation),
              notation === 'THROW' ? '投げ' : notation === '4THROW' ? '4投げ' : notation === 'DI' ? '6DI' : null,
              /^8(LP|MP|HP|LK|MK|HK)$/.test(notation) ? 'JUMP' + notation.slice(1) : null,
              /^JUMP(LP|MP|HP|LK|MK|HK)$/i.test(notation) ? '8' + notation.slice(4).toUpperCase() : null])
            .filter(Boolean).flatMap(t => [t, String(t).toUpperCase(), String(t).toLowerCase()]))];
          let airMmdk = null;
          for (const tok of variants) {
            const byTok = frameIndex.byToken.get(`${slug}|${mode}|${tok}`) || frameIndex.byToken.get(`${slug}|${tok}`);
            if (!byTok || standingRec(byTok) || borrowed(byTok)) continue;
            if (airNormal) {
              if (/\d/.test(byTok.entry?.startup || '') || /\d/.test(byTok.entry?.active || '') || /\d/.test(byTok.entry?.recovery || '')) { rec = byTok; airMmdk = null; break; }
              if (!airMmdk && (byTok.entry?.mmdk_damage_sum != null || byTok.hitStart != null)) airMmdk = byTok;
            } else if (filled(byTok?.entry)) { rec = byTok; break; }
          }
          if (airNormal && !rec && airMmdk) rec = airMmdk;
          if (!normalSeg && !isDI && !isThrow && rec?.token) notation = rec.token;
        }
        if (!notation || /^(44|66|9|7|DR|CR|JP|PP|DRv|DP)$/.test(notation)) continue;
        notation = exportToken(r, side, notation);
        if (extLabel) notation = extLabel;
        if (/^(DR|CR|JP|PP|DRv|DP)$/.test(notation)) continue; /*DI/throws kept: they are in usage_whiffs*/
        const rawName = rec && (rec.nameEn || (!exportHasJp(rec.name) ? rec.name : ''));
        let name = rawName && !RAW_CODE.test(rawName) && rawName.toLowerCase() !== String(notation).toLowerCase() && !/^\d*[a-z]{1,3}$/.test(rawName) ? rawName : exportMoveName(r, side, seg.seqFrame ?? seg.frame, seg.name);
        if (isDI) name = 'Drive Impact';
        if (isThrow) name = backThrow ? 'Back Throw' : 'Throw';
        if (name === 'Unknown move' || exportHasJp(name)) name = String(notation);
        /*Notation-like name that disagrees with notation (8HK named 9HK) is a join artifact: notation is the label.*/
        if (/^[0-9\[\]j.]+[A-Z+]*$/i.test(String(name).trim()) && name.toLowerCase() !== String(notation).toLowerCase())
          name = String(notation);
        if (name.toLowerCase() === String(notation).toLowerCase()) name = String(notation);
        if ((airNormal || /^4(LP|MP|HP|LK|MK|HK)$/.test(notation)) && /^Standing\b/i.test(name)) name = String(notation);
        const mmdkOnly = !filled(rec?.entry) && rec?.entry && (rec.entry.mmdk_damage_sum != null || rec.hitStart != null);
        if (filled(rec?.entry) || mmdkOnly) {
          const prev = seen.get(notation);
          const score = e => ['startup', 'active', 'recovery', 'on_block', 'on_hit', 'damage'].filter(k => e[k] != null && e[k] !== '').length;
          const cand = {
            notation, name,
            startup: /\d/.test(rec.entry.startup || '') ? exportFrameText(String(rec.entry.startup).split('|')[0]) : null, active: /\d/.test(rec.entry.active || '') ? exportFrameText(rec.entry.active) : null, recovery: /\d/.test(rec.entry.recovery || '') ? exportFrameText(rec.entry.recovery) : null,
            on_block: exportFrameText(rec.entry.on_block ?? rec.entry.block_adv), on_hit: exportFrameText(rec.entry.on_hit ?? rec.entry.hit_adv),
            damage: rec.entry.damage ?? (rec.entry.mmdk_damage_sum || null),
            ...(mmdkOnly ? {
              frame_source: 'mmdk_internal', hit_window: rec.hitStart != null ? [rec.hitStart, rec.hitEnd] : null,
              note: 'No frame-table row joined for this move; damage/hit window are mmdk internals, not official startup/on-block.'
            } : {})
          };
          if (!prev || score(cand) > score(prev)) seen.set(notation, cand);
          noData.delete(notation);
        } else if (!seen.has(notation) && !noData.has(notation)) {
          noData.set(notation, { notation, name });
        }
      }
      /*Alternate-token phases of a covered move (SA3 label vs its motion, 22P vs 214PP OD) must not also list as without frame data.*/
      for (const [tok, nd] of [...noData]) {
        const dup = [...seen.values()].some(m => m.name.toLowerCase() === nd.name.toLowerCase()
          || (/^SA[123]$/.test(tok) && (m.name === tok || m.name.startsWith(tok + ' '))));
        if (dup) noData.delete(tok);
      }
      const movesUsed = [...seen.values()];
      const fullCount = movesUsed.filter(m => m.startup && m.active && m.recovery).length;
      const partialCount = movesUsed.length - fullCount;
      return {
        character: r.players[side].name,
        coverage: `${fullCount} moves with full frame data (startup/active/recovery), ${partialCount} partial (some values missing or mmdk_internal only — do not treat as full frame data), ${noData.size} used moves without Lab Monster frame data (listed, values not invented); scope is attack attempts/segments incl. Drive Impact and throws, excl. movement/utility and Drive Reversal`,
        coverage_counts: { full: fullCount, partial: partialCount, without: noData.size },
        moves_used: movesUsed, moves_without_frame_data: [...noData.values()]
      };
    });
  }
  function evidencePack(r) {
    const perRound = r.rounds.map(rd => ({
      round: rd.n, label: rd.label, end_clock: +Number(rd.endClock).toFixed(2),
      hp_end: [r.rows[rd.trigger].p1.hp, r.rows[rd.trigger].p2.hp]
    }));
    const perRoundAnalysis = r.rounds.map(rd => ({ round: rd.n, sides: analysisSummary(r, rd.n) }));
    const existingAnnotations = r.annotations.filter(a => !a.deleted && !a.provisional).map(a => ({
      ...a,
      round: a.round || (Number.isFinite(a.frame) && r.rows[a.frame] ? r.rows[a.frame].round + 1 : null),
      clock: Number.isFinite(a.frame) && r.rows[a.frame] ? +clockAt(r, a.frame).toFixed(2) : (a.clock ?? null),
      side: a.side ?? (typeof a.category === 'string' && a.category.includes(':p2:') ? 1 : typeof a.category === 'string' && a.category.includes(':p1:') ? 0 : null)
    }));
    const existingReview = reviewState(r);
    const hasReview = !!String(existingReview.markdown || '').trim();
    const hasHitbox = r.rows.some(row => ((row.p1.box_mask || 0) | (row.p2.box_mask || 0)) !== 0);
    const gameVersion = (($('footerGameVersionText')?.textContent || '').match(/\d{4}\.\d{2}\.\d{2}/) || [null])[0];
    return exportClean({
      export_version: 4, ui_language: replayLang(), capture_schema_version: r.version ?? null,
      game_version: gameVersion, captured_at: r.isSample ? null : (r.capturedAt || null),
      has_hitbox: hasHitbox,
      replay_id: r.id, players: r.players.map((p, i) => ({ side: i, label: 'P' + (i + 1), character: p.name, player: p.nick, rank: p.rank, control: p.commandType === 1 ? 'Modern' : 'Classic', command_type: p.commandType, round_results: p.round_results })),
      score: r.score, rounds: perRound,
      definitions: {
        export_version: 'AI evidence-pack format version (not capture schema or game version)',
        ui_language: 'Lab Monster UI language at export (jp/en); review-language fallback only — see INSTRUCTIONS.md LANGUAGE rule',
        omitted_empty_fields: 'annotations, review and video are omitted when empty/absent; absence means none, not missing data',
        clock: 'round time seconds remaining (play_timer; freezes in cinematics/hitstop — never stage_timer)',
        game_version: 'Lab Monster current frame-data/game version at export time, NOT necessarily the version the capture was played on; captured_at dates the capture (null for SAMPLE, which may be much older), frame_data_excerpt is current Lab Monster data, and captured damage/values are exact from the match',
        damage: 'exact HP drop from capture', combo: 'true strike combo, 2+ distinct moves hitting; single multi-hit move excluded; throws excluded; Drive Impact and Drive Reversal count as moves (DI > 4HP is a combo); the same move repeated non-contiguously counts again (5MP > 5MP is a combo); contiguous phases of one move merge',
        attempts_whiffs: 'usage_whiffs counts attempts started outside opponent hit/blockstun (DI/throws counted even into stun; Drive Reversal excluded, see analysis). A move cast into block/hitstun (e.g. projectile in a blockstring) is not a usage attempt even if it later chips/hits in sequences, so usage need not account for every sequence. Movement/utility specials with no active frames are not attempts/whiffs; with active frames/damage they count. Whiff reasons need hitbox data; absent = no data, not a guess',
        short_usual: 'Modern only: short = SP-button (short command) input detected, usual = manual motion input, unknown = buffered/charge/follow-up/OD/SA overlap where the input method cannot be told apart; notation is always shown in usual-command form regardless',
        poison: 'A.K.I. poison DOT ticks coalesce into damage without inflating hit count and cannot chain a sequence forever; poison damage is DOT, not combo hits',
        move_names: 'English official move names regardless of UI language; extensions read (origin move >) input; normals/throws may read as notation',
        pc_c: 'Punish Counter / Counter combo starters only; standalone counter singles excluded',
        drive_rush_vs_cancel: 'each rush classified once by preceding action; cancel = rush out of an attack',
        throws: 'attempt = NGS throw start; landed = attacker NGA phase + opponent HP drop (victim NGD phase); escape = victim NGE / attacker NGF, not NGD',
        anti_air: 'opportunities = opponent forward-jump episodes; success = grounded hit on airborne opponent',
        carry: 'defender distance moved while in hitstun and attacker not in hitstun (trade frames excluded)',
        drive_bars_used: 'Drive spent on own actions only (1 bar = 10000), including Drive Parry activation/drain; being hit/blocking excluded',
        drive_efficiency: 'damage of Drive-spending sequences / Drive bars spent on them',
        white_damage: 'recoverable pool heal_new - hp; created = every pool episode created (converted, expired or unconverted); converted = created size of episodes a later hit cashed in; cashed = pool remaining at that hit; row % = cashed / created',
        chip_damage: 'real HP damage on block only; parried hits growing the white pool (heal_new holds) are white damage, not chip',
        burnout_damage_taken: 'HP lost while burnout is latched (own Drive <= 0 until it refills to full, per round)',
        sa_conversion: 'a spend converts when a sequence overlaps the spend window or an install starts; each sequence claimed once; KO only on the spend whose sequence KO\'d',
        drive_parry: 'Drive Parry activations (DPA_*_START, or direct DPA_[HML] contact skipping start), phases deduped; Perfect Parry also DI contact net Drive +8000 (normal +5000)',
        invincible_reversal: 'per-character invincible DP table, OD version only (known OD action ID or ~2-bar Drive drop)',
        occurrence_side: 'occurrences[].side is the actor side, except Anti-air opportunity/success where side is the defender and the note names the jumper; this is separate from an annotation side, which is the player being coached (see INSTRUCTIONS.md)',
        combo_lists: 'registered Lab Monster combos for the character, not routes observed in this match; control_mode is the registered mode or unspecified, notation_control is the notation style of command (inferred from L/M/H vs LP/MP/HP tokens when unspecified); do not convert notation between control types',
        whiffs_punished: 'Punish Counter combos landing on an opponent whiffed attempt past its active frames (parried/blocked/wakeup-meaty excluded; hits between pulses of a still-active long/multi-pulse move excluded); single-hit punishes not counted',
        openings: 'damage sequences (combos + throws + single hits); openings = sequence count for that side/scope',
        missed_slow_punishes: 'missed = opponent move blocked at -5 or worse in range with no punish sequence following; slow = punish landed but later than the fastest window (best-guess criteria, range tiers scale with minus frames)',
        drill_candidates: 'derived whiff/gap moments an AI annotation may attach drill:{kind,frame,side} to; kind whiff|gap, frame copied exactly, side is the DUMMY side recorded (whiff = whiffer, gap = pressure side), not the coached player',
        blockstring_gaps: 'gaps_missed/gaps_slow/gaps_taken = openings inside opponent blockstrings not taken / taken late / taken (window from 4f, max 60f; best-guess criteria)',
        corner: 'corner_damage = damage dealt while opponent cornered; corner_escapes = escapes/episodes cornered; corner_side_switches = side switches while cornered',
        crossups: 'sequences whose first hit crossed up (attacker side flipped at hit)',
        stuns: 'stun episodes inflicted (Drive Impact stun); stun combo damage is under Drive Impact, not Damage',
        overdrive_bars: 'Drive bars spent on Overdrive (OD) moves',
        drive_damage_inflicted: 'Drive gauge damage inflicted on opponent, in bars (blocked hits / Drive Impact; full Drive Reversal cost counted when it connects from blockstun)',
        specifics: 'character-specific counters by category; values may be counts, damage, seconds (s) or bars as labelled in the key/value',
        sequence_kinds: 'sequences[].kind: combo = true combo (see combo), throw = landed throw, single = standalone hit; starter/notation may be a move name or input notation',
        occurrence_labels: 'occurrences[].label names the event (PC/C inflicted, Whiff punished, Missed/Slow punish, Blockstring gap, Drive/Cancel Rush, DI ..., Throw ..., Anti-air ..., Cross-up, Max combo, Chip damage, Stun ..., SA conversion spend, Drive/Perfect Parry, DI parried/perfect/counter, Overhead blocked, Drive Reversal, Invincible reversal, Throw escape, Corner episode/side switch, Burnout, Specifics: ...); frame is global across the whole capture (not per-round), round/clock locate it for citations',
        fractions: 'analysis values like "2/3" are successes/attempts; null means not applicable / none faced (e.g. overheads_blocked null = no overheads faced, avg_pc_damage null = no PC combos)',
        win_codes: 'players[].round_results per round: 0 = lost, 1 = V normal/throw KO, 2 = C chip KO, 3 = T timeout, 4 = D draw, 5 = OD finish, 6 = SA finish, 7 = CA finish, 8 = P Perfect (Perfect overrides move type)',
        has_hitbox: 'has_hitbox false = capture has no hitbox bounds, so whiff_reasons are empty by design (not zero reasons); true = reasons derived from attack/hurt bounds',
        overheads_blocked: 'blocked overheads / overheads faced (hit+blocked), overhead = frame-data attribute High/中段',
        di_parried_perfect_counter: 'opponent DI attempts answered by Drive Parry / Perfect Parry / own Drive Impact',
        perfect_parry_split: 'projectile only if an opponent projectile was moving and near the parrier at the Perfect Parry frame, else strike (stationary dolls/entities do not count)',
        gauge_at_max_waste: 'clock-weighted seconds gauge sat full while NOT in hitstun (being comboed cannot spend, so hitstun time is excluded; play_timer interpolation without the cinematic freeze hold, so a held timer counts at most ~1s per held second value; fight-start frame included)',
        resource_use: 'how resources were used is counted in analysis: drive_bars_used, overdrive_bars, drive_rush/cancel_rush, drive_parry/perfect_parry, drive_reversal, DI attempts, sa_conversion/sa_damage, burnouts/burnout_damage_taken, drive_efficiency_dmg_per_bar; judge resource play from that use plus at-max waste, not from gauge level alone',
        rank: 'players[].rank is rank/MR text when captured (may be empty); use it only to calibrate advice level, never as match evidence',
        note: 'combo damage sums need not equal total damage (singles/chip/DOT outside combos)'
      },
      key_moments: r.keyMoments.map(m => ({ round: m.round, clock: +clockAt(r, m.frame).toFixed(2), character: r.players[m.side]?.name || null, frame: m.frame, side: m.side, label: m.label })),
      occurrences: occurrenceList(r),
      drill_candidates: drillCandidates(r).map(({ end, ...c }) => c),
      sequences: r.sequences.map(s => ({ round: s.round, clock: +clockAt(r, s.frame).toFixed(2), frame: s.frame, side: s.side, character: r.players[s.side].name, kind: s.combo ? 'combo' : (/^NGA/.test(s.starter || '') ? 'throw' : 'single'), starter: exportMoveName(r, s.side, s.frame, s.starter), hits: s.hits, damage: s.damage, combo: s.combo, counter: s.counter, punish_counter: s.punishCounter, notation: exportNotation(r, s.side, s) })),
      analysis: { full: analysisSummary(r, 'full'), per_round: perRoundAnalysis },
      usage_whiffs: [0, 1].map(side => {
        const groups = new Map();
        for (const a of (r.attempts || []).filter(x => x.side === side && x.name !== 'ATK_CTA_4')) { /*Drive Reversal: from blockstun, see definitions.attempts_whiffs*/
          const name = exportMoveName(r, side, a.frame, a.name);
          const g = groups.get(name) || { move: name, uses: 0, hit: 0, block: 0, whiff: 0, short: 0, usual: 0, unknown_input: 0, whiff_reasons: {} };
          g.uses++; if (g[a.outcome] != null) g[a.outcome]++;
          if (a.inputMethod === 'short') g.short++; else if (a.inputMethod === 'usual') g.usual++; else if (a.inputMethod === 'unknown') g.unknown_input++;
          if (a.outcome === 'whiff') { const wr = whiffReasonOf(r, side, a); if (wr) g.whiff_reasons[wr.kind] = (g.whiff_reasons[wr.kind] || 0) + 1; }
          groups.set(name, g);
        }
        return { character: r.players[side].name, moves: [...groups.values()].sort((x, y) => y.uses - x.uses) };
      }),
      frame_data_excerpt: frameDataExcerpt(r),
      combo_lists: [0, 1].map(side => {
        const scrubNote = s => r.isSample ? String(s || '').replace(/\bReplay\s+[A-Z0-9]{6,}\b/gi, 'Replay SAMPLE') : (s || '');
        const combos = readComboList(side, r).filter(c => String(c.command || '').trim()).map(c => {
          const registeredMode = String(c.control_mode || '').trim().toLowerCase();
          const modernStyle = /(^|[\s>▶,])(j\.|[0-9]{2,6}|[1-9])?(L|M|H)(?=$|[\s>▶,+])/.test(String(c.command || ''))
            && !/(LP|MP|HP|LK|MK|HK)/.test(String(c.command || ''));
          const notationControl = registeredMode === 'modern' || registeredMode === 'classic'
            ? registeredMode : (modernStyle ? 'modern' : 'classic');
          return {
            command: exportComboCommand(c.command, notationControl),
            control_mode: registeredMode || 'unspecified',
            notation_control: notationControl,
            notes: scrubNote(c.combo_notes)
          };
        });
        return {
          character: r.players[side].name, count: combos.length, combos,
          note: combos.length ? 'registered Lab Monster combos for this character (not observed in this match)' : 'no registered combos in Lab Monster for this character in this browser — empty is genuine, not an export failure; do not invent a combo list'
        };
      }),
      ...(existingAnnotations.length ? { annotations: existingAnnotations } : {}),
      ...(r.video ? { video: { link: r.video, note: 'video is NOT included in this package; the user may send it separately' } } : {}),
      ...(hasReview ? { review: existingReview } : {}),
      notation_conventions: { '>': 'cancel/fastest timing', '>>': 'juggle/wait/delay (users may use > and >> interchangeably; do not over-infer timing)', '-': 'extension/target/auto-combo step: follow-up input in succession, may omit parent prefix in sequences[].notation, not a standing normal (after 236HK, 5LK-5MK are the (Go Ohsatsu >) follow-ups)', '▶': 'target/auto combo (registered routes)', '[4]6/[2]8': 'charge', '8HK/j.214K': 'air normal (8/9/7 = jump direction) / air special', 'SA1/SA2/SA3': 'Super Art level label in sequences; frame_data_excerpt lists the same move under its motion notation', 'modern': 'manual inputs e.g. 623H, OD 623L+H, SA3 236236+L; never 623SP where a usual command exists; genuinely SP-only Modern moves use direction+SP (SP, 4SP, AUTOSP for OD)' }
    });
  }
  $('btn-ai-export').onclick = async () => {
    const r = replay(); if (!r) return toast('Load a replay first'); await loadFrameIndex();
    if (!window.JSZip) return toast('JSZip unavailable');
    const zip = new JSZip();
    const [p1, p2] = r.players;
    zip.file('INSTRUCTIONS.md', [
      '# AI match review',
      `Match: P1 ${p1.name} (${p1.nick || 'unknown player'}, ${p1.commandType === 1 ? 'Modern' : 'Classic'}) vs P2 ${p2.name} (${p2.nick || 'unknown player'}, ${p2.commandType === 1 ? 'Modern' : 'Classic'}), replay ${r.id}, score ${r.score.join('-')}.`,
      'Focus player: if user chat identifies one by name, P1/P2, character, "I am..." or "focus on..." (themselves, a pro, anyone), coach them primarily, opponent for context; chat overrides saved/default focus. If it matches both (mirror) or neither/not in match, ask P1 or P2 and wait — no review/zip until clarified. No focus: review both. side 0=P1, 1=P2.',
      `LANGUAGE (mandatory): write the ENTIRE review.md, every annotation text and your chat summary in ONE language: (1) any language the user explicitly requests; else (2) the language the user typed/spoke their review request in; else (3) if that request is too short/ambiguous to tell (file only, "review this"), evidence.json ui_language (${replayLang() === 'jp' ? 'Japanese' : 'English'}). NEVER switch language because these instructions, evidence, notation or move names are English. Keep JSON keys, category, id, author and notation exactly as specified; never translate notation. Move names in prose may use the response language's normal names.`,
      'This file alone states the output rules; evidence.json "definitions" define the data. On conflict follow this file and flag it.',
      'PNGs: timeline_* = HP/Drive/SA over clock, blue=P1, orange=P2, lines=key moments, dashed=comments, hatched=frozen/burnout/install. heatmap_* = position density, edges=corners.',
      r.video ? `Video link saved (${r.video}); video file NOT included, user may send separately.` : 'No video included.',
      'Omitted annotations/review/video = none. Present ones are existing notes, not match facts.',
      '',
      '## Evidence limits',
      '- No video: spacing, intent, reactions, what a player saw cannot be verified. Label inference as inference.',
      r.rows.some(row => ((row.p1.box_mask || 0) | (row.p2.box_mask || 0)) !== 0) ? '- Hitbox data is present: whiff_reasons are derived from attack/hurt bounds.' : '- has_hitbox is false: no hitbox bounds, whiff_reasons are empty by design. Do not guess why moves whiffed.',
      '- game_version = Lab Monster version at export, not necessarily capture patch.',
      '- Empty combo_lists is genuine. Do not invent moves_without_frame_data values; mmdk_internal is not official frame data.',
      '- Missed/slow punish and gap detection: best-guess criteria, candidates to check, not proven mistakes.',
      '- Close timing is not cause/effect. One short match is not a habit; say "in this match" unless repeated.',
      '- Unshown general SF6 advice must be labelled "general advice"; never present an unshown move/route as evidence-based.',
      '- If fields disagree, flag it and say which you trusted; do not repeat both silently.',
      '- Judge moves by hit+block+whiff together; compare both players before calling an edge.',
      '- Resource advice only at neutral/decision points: never fault a player for holding Drive/SA while in hitstun (they cannot spend then); gauge_at_max_waste already excludes hitstun. Judge resources by how they were used (definitions.resource_use: bars spent, OD, rush, parry, reversal, DI, SA conversion, burnouts, efficiency) plus at-max waste, not gauge level alone.',
      '- Calibrate advice to players[].rank/MR when present: lower ranks get fundamental, executable fixes first; higher ranks can get tighter optimisation. Do not assume pro-level execution or reactions below that level, and do not use rank as evidence for what happened in this match.',
      '- PNGs are coarse: do not over-read shapes beyond evidence.json numbers.',
      '',
      '## Review shape',
      '- review.md: 800-1200 words (Japanese: ~1600-2400 characters). Coach, do not audit or transcribe tables/stats.',
      '- Structure: verdict; focus player (each if no focus): what worked, max three leaks, one drill each; opponent for key context only. End with key takeaways.',
      '- Numbers only where they support advice. Cite as [R<round> <clock> #<frame>], all copied from one event.',
      '',
      '## Annotations',
      '- annotations.json: array of 12-20 total incl. suggestions, every round covered, mostly focus player + key opponent notes (both if no focus).',
      '- Each: {id, frame, round, clock, side, category, text, author:"AI"}, notation only for "Suggested combo", optional drill (below). id ai-01, ai-02... in order. No updated_at.',
      '- Optional drill:{kind:"whiff"|"gap", frame, side} on an annotation recommending practice: copy kind/frame/side EXACTLY from one evidence.json drill_candidates entry (side there is the dummy recorded: whiff = whiffer, gap = pressure side — NOT the coached player in annotation side). Only where the drill genuinely fits the note; omit otherwise. Invalid drill values are dropped on import, annotation kept.',
      '- frame REQUIRED: exact global frame from occurrences/sequences/key_moments; round+clock from same event. Never estimate from clock when an event frame exists.',
      '- side = player coached (0=P1, 1=P2), may differ from event side. Suggested combo: sequence owner or missed-punish player.',
      '- category must be exactly one of: anti-air, combo, defense, drive, neutral, offense, punish, resource, whiff, Suggested combo. No invented categories.',
      '- text: one or two sentences — what happened, and what to do instead.',
      '',
      '## Combo routes',
      '- Observed routes: verbatim sequences[].notation only, preserving > vs >> vs - exactly; > / >> may be interchangeable, do not over-infer timing. Never invent/extend/re-time.',
      '- combo_lists are registered, not observed. Quote only with control_mode/notation_control; never convert/repair notation or claim it happened/would work here.',
      '- "Suggested combo" optional: prefer an observed route fitting same player/situation; registered only if notation_control matches player control. Unshown-in-situation = label "untested", notation only, no damage/frame claims. frame = sequence improved or occurrence.',
      '- Modern notation uses manual inputs (623H), never 623SP where a usual command exists; genuinely SP-only Modern moves use direction+SP (SP, 4SP, AUTOSP for OD).',
      '',
      'Return ONE zip: review.md + annotations.json. images/ only for a chart showing what evidence/PNGs do not, referenced by relative path; else omit.',
      'Do NOT print the full review in chat: 3-line summary + zip only. If you cannot zip, two code blocks (review.md, annotations.json) replace that rule.',
      ''
    ].join('\n'));
    zip.file('evidence.json', JSON.stringify(evidencePack(r)));
    const tl = $('timeline'), hm = $('heatmap');
    const png = async (c, name, title, legend) => {
      const head = 44, out = document.createElement('canvas'), x = out.getContext('2d');
      x.font = '700 17px sans-serif'; const tw = x.measureText(title).width; x.font = '13px sans-serif';
      out.width = Math.max(c.width, Math.ceil(Math.max(tw, x.measureText(legend).width)) + 24); out.height = head + Math.round(c.height * out.width / c.width);
      x.fillStyle = '#111111'; x.fillRect(0, 0, out.width, out.height);
      x.fillStyle = '#ffffff'; x.font = '700 17px sans-serif'; x.fillText(title, 12, 20);
      x.fillStyle = '#bbbbbb'; x.font = '13px sans-serif'; x.fillText(legend, 12, 38);
      x.drawImage(c, 0, head, out.width, out.height - head);
      const b = await new Promise(res => out.toBlob(res, 'image/png')); if (b) zip.file(name, b);
    };
    const tlLegend = `Blue = P1 ${p1.name} · Orange = P2 ${p2.name} · lanes HP / Drive / SA over round clock · lines = key moments · hatched = frozen/burnout/install`;
    const hmLegend = `Stage position density · Blue = P1 ${p1.name} · Orange = P2 ${p2.name} · edges = corners`;
    const savedScope = state.scope, savedFrame = state.frame, savedPlaying = state.playing; state.playing = false; state._exportPng = true;
    for (const rd of r.rounds) {
      state.scope = rd.n; state.frame = rd.fightStart; renderAll();
      await png(tl, `timeline_round${rd.n}.png`, `Timeline — Round ${rd.n} · ${p1.name} vs ${p2.name} · ${r.id}`, tlLegend);
      await png(hm, `heatmap_round${rd.n}.png`, `Heatmap — Round ${rd.n} · ${p1.name} vs ${p2.name} · ${r.id}`, hmLegend);
    }
    state.scope = 'full'; state.frame = r.rounds[0].fightStart; renderAll();
    await png(tl, 'timeline_full.png', `Timeline — Full match · ${p1.name} vs ${p2.name} · ${r.id}`, tlLegend);
    await png(hm, 'heatmap_full.png', `Heatmap — Full match · ${p1.name} vs ${p2.name} · ${r.id}`, hmLegend);
    state._exportPng = false;
    state.scope = savedScope; state.frame = savedFrame; renderAll(); if (savedPlaying) setPlaying(true);
    const blob = await zip.generateAsync({ type: 'blob' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `ai_export_${r.id}.zip`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('AI evidence pack exported');
  };
  $('btn-ai-load').onclick = () => $('ai-file-input').click();
  $('ai-file-input').onchange = async e => {
    const file = e.target.files[0]; e.target.value = ''; const r = replay();
    if (!file || !r) return;
    try {
      let anns = [], reviewMd = '', images = {}, reviewAuthor = 'AI', reviewEditedBy = '', highlights = [];
      if (/\.zip$/i.test(file.name)) {
        const zip = await JSZip.loadAsync(file);
        const annFile = zip.file('annotations.json');
        if (annFile) { const parsed = JSON.parse(await annFile.async('text')); anns = Array.isArray(parsed) ? parsed : (parsed.annotations || []); }
        const revFile = zip.file('review.md'); if (revFile) reviewMd = await revFile.async('text');
        const revJson = zip.file('review.json'); if (revJson) {
          try {
            const rv = JSON.parse(await revJson.async('text'));
            reviewAuthor = String(rv.author || 'AI').trim().slice(0, 40) || 'AI';
            reviewEditedBy = rv.edited_by || rv.editedBy || ''; highlights = rv.highlights || [];
          } catch { }
        }
        for (const name of Object.keys(zip.files)) if (/^images\/.+\.(png|jpe?g|webp)$/i.test(name)) {
          const b = await zip.file(name).async('blob'); images[name] = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(URL.createObjectURL(b)); fr.readAsDataURL(b); });
        }
      } else {
        const data = JSON.parse(await file.text()); anns = Array.isArray(data) ? data : (data.annotations || []);
        const rv = typeof data.review === 'string' ? { markdown: data.review } : (data.review || {});
        reviewMd = rv.markdown || rv.text || data.review_md || data.markdown || '';
        reviewAuthor = String(rv.author || data.author || 'AI').trim().slice(0, 40) || 'AI';
        reviewEditedBy = rv.edited_by || rv.editedBy || data.edited_by || '';
        highlights = rv.highlights || data.highlights || [];
      }
      if (!Array.isArray(anns)) anns = [];
      let fresh = 0; const byId = new Map(r.annotations.map(a => [String(a.id), a]));
      const importNow = new Date().toISOString();
      anns.forEach((raw, idx) => {
        if (!raw || typeof raw !== 'object') return;
        const a = { ...raw };
        if (!a.id) a.id = 'ai-' + String(idx + 1).padStart(2, '0');
        if (a.frame !== undefined && a.frame !== null && a.frame !== '') a.frame = Number(a.frame);
        if (!Number.isFinite(a.frame) && a.round && a.clock !== undefined) {
          const rd = r.rounds[a.round - 1];
          if (rd) { let best = rd.fightStart, bd = 1e9; for (let f = rd.fightStart; f <= rd.end; f++) { const d = Math.abs(clockAt(r, f) - a.clock); if (d < bd) { bd = d; best = f; } } a.frame = best; }
        }
        a.author = authorName(a.author || 'AI');
        a.text = String(a.text || '');
        /*Unknown simple categories from an AI (missed_punish etc.) become neutral; internal slot categories (with ':' or analysis labels) are preserved for human round-trips.*/
        if (a.category && !isAiAnnotation(a) && a.category !== 'Suggested combo' && /^[a-z][a-z_-]*$/.test(a.category))
          a.category = 'neutral';
        if (a.category === 'Suggested combo' && !String(a.notation || '').trim())
          a.category = 'combo'; /*suggestion slot requires notation*/
        const isInternalCategory = !!a.category && !isAiAnnotation(a) && a.category !== 'Suggested combo';
        if (!isInternalCategory && !Number.isFinite(a.frame)) return;
        if (isInternalCategory && !Number.isFinite(a.frame)) { a.frame = state.frame; a.round = a.round || r.rows[state.frame].round + 1; }
        if (Number.isFinite(a.frame) && r.rows[a.frame]) {
          a.round = r.rows[a.frame].round + 1;
          a.clock = +clockAt(r, a.frame).toFixed(2);
        }
        a.side = Number(a.side) === 0 || Number(a.side) === 1 ? Number(a.side) : null;
        if (a.category === 'Suggested combo') {
          const seq = r.sequences.find(q => q.frame === a.frame);
          if (seq && (a.side == null || seq.side === a.side)) a.side = seq.side;
        }
        if (a.drill !== undefined) { const vd = validDrill(r, a.drill); if (vd) a.drill = vd; else delete a.drill; }
        if (!a.updated_at || Number.isNaN(Date.parse(a.updated_at))) a.updated_at = importNow;
        const old = byId.get(String(a.id));
        if (!old) { r.annotations.push(a); byId.set(String(a.id), a); fresh++; }
        else if ((a.updated_at || '') > (old.updated_at || '')) { if (!a.drill) delete old.drill; Object.assign(old, a, { author: a.author || old.author }); byId.set(String(a.id), old); fresh++; }
      });
      if (reviewMd) {
        for (const h0 of highlights) {
          const h = typeof h0 === 'string' ? h0 : (h0?.text || h0?.highlight || '');
          if (h && !reviewMd.includes('==' + h + '==')) reviewMd = reviewMd.replace(h, '==' + h + '==');
        }
        const prevAuthor = r.review?.author;
        r.review = {
          author: reviewAuthor || prevAuthor || 'AI', markdown: reviewMd,
          editedBy: reviewEditedBy || (prevAuthor && prevAuthor !== reviewAuthor ? prevAuthor : ''), images
        }; saveReview(r);
      }
      persistReplay(r); setReviewEditing(false); reviewStatusMsg = '';
      renderAll(); renderLibrary();
      if (reviewMd) openReview(); else renderReview();
      toast(`AI review loaded: ${fresh} new annotation(s)`);
    } catch (err) { toast('AI load failed: ' + err.message, 6000); }
  };

