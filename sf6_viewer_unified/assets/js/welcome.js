/* Welcome/update notices for replay.html: same markup, strings, seen-state
   keys and checkbox semantics as index.html (script_unified.js), adapted
   only for page context (View full notes goes to index Info). */
(function () {
  'use strict';
  var APP_VERSION = (document.body.getAttribute('data-version') || '1.2.0').trim();
  var FEATURE_VERSION = '1.2.0';
  var LAST_SEEN_KEY = 'lm_last_seen_version';
  var slide = 0, groups = [], updateInfo = null, updateShown = false;
  function $(id) { return document.getElementById(id); }
  function lang() {
    try {
      var v = localStorage.getItem('lm_lang_pref_v1') || localStorage.getItem('i18nextLng');
      if (v) return String(v).toLowerCase() === 'en' ? 'en' : 'jp';
    } catch (e) { }
    return document.body.getAttribute('data-lang') === 'en' ? 'en' : 'jp';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function cmp(a, b) {
    var pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
    for (var i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0); }
    return 0;
  }
  function strings() {
    if (lang() === 'en') return {
      title: "What's new", viewFull: 'View full notes', ok: 'OK', prev: 'Prev', next: 'Next',
      close: 'Close', skip: "Don't show again for this version",
      version: 'Current version: v' + APP_VERSION, noItems: 'No updates available for this range.',
      section: 'Version',
      feature: [
        ['Training Added', 'A new TRAINING page has been added to Lab Monster.', 1],
        ['Combo Trials', 'Tag a combo Combo Trial and it appears as a trial. Set its difficulty and opponent character.', 3],
        ['Drills', 'Add whiff-punish and interrupt drills from the REPLAY Whiffs and Gaps tabs, then organize them into sets.', 2],
        ['Export to the Game', 'Export trials and drills to the STREET FIGHTER 6 OVERDRIVE EDITION folder and practice them in game. See HELP for details.', 5]
      ],
      updTitle: 'Update Available', updMsg: 'A new version is available.',
      updLatest: 'Latest: v{version}', updCurrent: 'Current: v{version}', later: 'Later', update: 'UPDATE'
    };
    return {
      title: 'アップデート情報', viewFull: '詳細を見る', ok: 'OK', prev: '戻る', next: '次へ',
      close: '閉じる', skip: 'このバージョンでは今後表示しない',
      version: '現在のバージョン: v' + APP_VERSION, noItems: '表示できる更新項目がありません。',
      section: 'バージョン',
      feature: [
        ['トレーニングの追加', 'Lab Monsterに新しいTRAININGページが追加されました。', 1],
        ['コンボトライアル', 'コンボにCombo Trialタグを付けるとトライアルとして表示されます。難易度と相手キャラクターを設定できます。', 3],
        ['ドリル', 'REPLAYのWhiffsとGapsタブから差し返し・割り込みドリルを追加し、セットに整理できます。', 2],
        ['ゲームへ書き出し', 'トライアルとドリルをSTREET FIGHTER 6 OVERDRIVE EDITIONフォルダへ書き出して、ゲーム内で練習できます。詳しくはヘルプを確認してください。', 5]
      ],
      updTitle: '更新があります', updMsg: '新しいバージョンが公開されています。',
      updLatest: '最新: v{version}', updCurrent: '現在: v{version}', later: '後で', update: 'UPDATE'
    };
  }
  function lastSeen() { try { return String(localStorage.getItem(LAST_SEEN_KEY) || '').trim(); } catch (e) { return ''; } }
  function markSeen() { try { localStorage.setItem(LAST_SEEN_KEY, APP_VERSION); } catch (e) { } }
  function isFeature() { return APP_VERSION === FEATURE_VERSION; }

  function parseUpdates(text) {
    var updates = [], cur = null, curLang = '';
    String(text || '').split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim(); if (!line) return;
      var m = line.match(/^##\s*UPDATE\s+([^\s|]+)\s*\|\s*([0-9]{4}-[0-9]{2}-[0-9]{2})(?:\s*\|\s*(.+))?$/i);
      if (m) {
        cur = { version: m[1], date: m[2], important: /\bimportant\b/i.test(m[3] || ''), items: { jp: [], en: [] } };
        updates.push(cur); curLang = ''; return;
      }
      if (/^##\s*ROADMAP/i.test(line)) { cur = null; curLang = ''; return; }
      m = line.match(/^###\s*(JP|EN)\s*$/i);
      if (m) { curLang = m[1].toLowerCase(); return; }
      m = line.match(/^-\s+(.+)$/);
      if (m && cur && curLang) cur.items[curLang].push(m[1].trim());
    });
    return updates.sort(function (a, b) { return cmp(b.version, a.version); });
  }
  function buildGroups(updates) {
    var seen = lastSeen(), active = lang();
    var items = function (e) {
      var p = e.items[active] || [];
      return p.length ? p : (e.items[active === 'en' ? 'jp' : 'en'] || []);
    };
    if (!seen) {
      var cur = updates.find(function (e) { return e.version === APP_VERSION; });
      if (!cur) return [];
      var picked = cur.important ? items(cur) : items(cur).slice(0, 5);
      return picked.length ? [{ version: cur.version, date: cur.date, items: picked }] : [];
    }
    var out = [], count = 0;
    updates.forEach(function (e) {
      if (count >= 20 || cmp(e.version, seen) <= 0 || cmp(e.version, APP_VERSION) > 0) return;
      var list = items(e).slice(0, 20 - count);
      if (list.length) { out.push({ version: e.version, date: e.date, items: list }); count += list.length; }
    });
    return out;
  }
  function loadUpdatesText() {
    return fetch('assets/data/updates.txt', { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
      .catch(function () {
        return new Promise(function (resolve, reject) {
          var s = document.createElement('script');
          s.src = 'assets/js/offline_data_bundle.js';
          s.onload = resolve; s.onerror = reject;
          document.head.appendChild(s);
        }).then(function () {
          var bundle = window.OFFLINE_DATA_BUNDLE;
          if (bundle) return bundle['assets/data/updates.txt'] || '';
          if (typeof window.OFFLINE_DATA_BUNDLE_GZ === 'string' && typeof DecompressionStream !== 'undefined') {
            var bin = atob(window.OFFLINE_DATA_BUNDLE_GZ), bytes = new Uint8Array(bin.length);
            for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')))
              .text().then(function (t) {
                var parsed = JSON.parse(t);
                return parsed['assets/data/updates.txt'] || '';
              });
          }
          return '';
        }).catch(function () { return ''; });
      });
  }

  function render() {
    var s = strings(), feature = isFeature();
    var panel = $('welcomePanel'), title = $('welcomeTitle'), step = $('welcomeStep');
    var figure = $('welcomeFigure'), image = $('welcomeImage'), intro = $('welcomeIntro');
    var versionLine = $('welcomeVersionLine'), list = $('welcomeUpdateList');
    var actions = document.querySelector('#welcomeOverlay .welcome-actions');
    var tutorialActions = $('welcomeTutorialActions');
    var checkbox = $('welcomeSkipVersion'), skipLabel = $('welcomeSkipLabel');
    if (!panel) return;
    if (skipLabel) skipLabel.textContent = s.skip;
    var viewFull = $('welcomeViewFull'), ok = $('welcomeOk');
    if (viewFull) viewFull.textContent = s.viewFull;
    if (ok) ok.textContent = s.ok;
    $('welcomePrev').textContent = s.prev;
    $('welcomeNext').textContent = s.next;
    $('welcomeViewFullFeature').textContent = s.viewFull;
    $('welcomeCloseFeature').textContent = s.close;
    if (feature) {
      panel.classList.add('tutorial-panel'); panel.classList.remove('welcome-panel');
      slide = Math.max(0, Math.min(s.feature.length - 1, slide));
      title.textContent = s.feature[slide][0];
      step.textContent = (slide + 1) + ' / ' + s.feature.length;
      step.classList.remove('hidden');
      versionLine.classList.add('hidden');
      intro.textContent = s.feature[slide][1];
      intro.classList.remove('hidden');
      list.innerHTML = '';
      list.parentElement.classList.add('hidden');
      actions.classList.add('hidden');
      tutorialActions.classList.remove('hidden');
      $('welcomeClose').classList.add('hidden');
      /* Checkbox lives in the visible tutorial actions row (same as index). */
      var label = checkbox.closest('.welcome-checkbox');
      if (label) tutorialActions.prepend(label);
      /* Training screenshots help-15-<shot>; JP falls back to EN, missing hides figure. */
      var shot = s.feature[slide][2] || (slide + 1);
      image.onerror = function () {
        if (lang() !== 'en' && image.src.indexOf('_en.png') < 0) image.src = 'assets/images/help/help-15-' + shot + '_en.png';
        else figure.classList.add('hidden');
      };
      image.onload = function () { figure.classList.remove('hidden'); };
      figure.classList.add('hidden');
      image.src = 'assets/images/help/help-15-' + shot + '_' + lang() + '.png';
      $('welcomePrev').disabled = slide === 0;
      $('welcomeNext').disabled = slide === s.feature.length - 1;
    } else {
      panel.classList.remove('tutorial-panel'); panel.classList.add('welcome-panel');
      title.textContent = s.title;
      step.classList.add('hidden');
      figure.classList.add('hidden');
      intro.classList.add('hidden');
      versionLine.textContent = s.version;
      versionLine.classList.remove('hidden');
      list.parentElement.classList.remove('hidden');
      actions.classList.remove('hidden');
      tutorialActions.classList.add('hidden');
      $('welcomeClose').classList.remove('hidden');
      var label2 = checkbox.closest('.welcome-checkbox');
      if (label2) actions.prepend(label2);
      list.innerHTML = groups.length ? groups.map(function (g) {
        return '<li class="welcome-group-header"><strong>' + esc(s.section + ' v' + g.version) + '</strong>' +
          (g.date ? ' <span class="welcome-group-date">' + esc(g.date) + '</span>' : '') + '</li>' +
          g.items.map(function (it) { return '<li>' + esc(it) + '</li>'; }).join('');
      }).join('') : '<li>' + esc(s.noItems) + '</li>';
    }
  }
  function openWelcome() {
    var overlay = $('welcomeOverlay'); if (!overlay) return;
    $('welcomeSkipVersion').checked = false;
    slide = 0;
    render();
    overlay.classList.remove('hidden');
    overlay.setAttribute('aria-hidden', 'false');
  }
  function closeWelcome(mark) {
    if (mark) markSeen();
    var overlay = $('welcomeOverlay');
    overlay.classList.add('hidden');
    overlay.setAttribute('aria-hidden', 'true');
    maybeShowUpdate();
  }
  /* Exact index semantics: dismiss paths respect the checkbox;
     generic OK / View full notes always mark seen. */
  function dismiss() { closeWelcome(!!$('welcomeSkipVersion').checked); }

  function renderUpdate() {
    var s = strings();
    $('updateTitle').textContent = s.updTitle;
    $('updateMessage').textContent = s.updMsg;
    $('updateLatestLine').textContent = s.updLatest.replace('{version}', updateInfo.latestVersion);
    $('updateCurrentLine').textContent = s.updCurrent.replace('{version}', APP_VERSION);
    $('updateLaterBtn').textContent = s.later;
    $('updateNowBtn').textContent = s.update;
  }
  function maybeShowUpdate(attempt) {
    if (!updateInfo || !updateInfo.hasUpdate || updateShown) return;
    attempt = attempt || 0;
    if (!$('welcomeOverlay').classList.contains('hidden') && attempt < 20) {
      setTimeout(function () { maybeShowUpdate(attempt + 1); }, 500);
      return;
    }
    updateShown = true;
    renderUpdate();
    var overlay = $('updateOverlay');
    overlay.classList.remove('hidden');
    overlay.setAttribute('aria-hidden', 'false');
  }
  function closeUpdate() {
    var overlay = $('updateOverlay');
    overlay.classList.add('hidden');
    overlay.setAttribute('aria-hidden', 'true');
  }
  function checkUpdate() {
    var fallback = (document.querySelector('meta[name="lm-release-url"]') || {}).content
      || 'https://github.com/blackinferno/LabMonsterSF6/releases/latest';
    fetch('https://api.github.com/repos/blackinferno/LabMonsterSF6/releases/latest', {
      cache: 'no-cache', headers: { Accept: 'application/vnd.github+json' }
    }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (json) {
        var tag = String(json.tag_name || '').trim().replace(/^v/i, '');
        updateInfo = {
          hasUpdate: !!tag && cmp(tag, APP_VERSION) > 0,
          latestVersion: tag,
          releaseUrl: String(json.html_url || '').trim() || fallback
        };
        maybeShowUpdate();
      }).catch(function () { /* offline/file: no update notice, same as index */ });
  }

  function wire() {
    if (!$('welcomeOverlay')) return;
    $('welcomeClose').addEventListener('click', dismiss);
    document.querySelector('#welcomeOverlay .modal-backdrop').addEventListener('click', dismiss);
    $('welcomeOk').addEventListener('click', function () { closeWelcome(true); });
    $('welcomeViewFull').addEventListener('click', function () {
      closeWelcome(true);
      location.href = 'index.html?view=info';
    });
    $('welcomePrev').addEventListener('click', function () { slide -= 1; render(); });
    $('welcomeNext').addEventListener('click', function () { slide += 1; render(); });
    $('welcomeCloseFeature').addEventListener('click', dismiss);
    $('welcomeViewFullFeature').addEventListener('click', function () {
      dismiss();
      location.href = 'index.html?view=info';
    });
    $('updateClose').addEventListener('click', closeUpdate);
    $('updateLaterBtn').addEventListener('click', closeUpdate);
    document.querySelector('#updateOverlay .modal-backdrop').addEventListener('click', closeUpdate);
    $('updateNowBtn').addEventListener('click', function () {
      closeUpdate();
      if (updateInfo && updateInfo.releaseUrl) window.open(updateInfo.releaseUrl, '_blank', 'noopener,noreferrer');
    });
    addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!$('welcomeOverlay').classList.contains('hidden')) {
        e.stopPropagation(); dismiss();
      } else if (!$('updateOverlay').classList.contains('hidden')) {
        e.stopPropagation(); closeUpdate();
      }
    }, true);
    document.querySelectorAll('.lang-btn[data-lang]').forEach(function (b) {
      b.addEventListener('click', function () {
        setTimeout(function () {
          if (!$('welcomeOverlay').classList.contains('hidden')) render();
          if (!$('updateOverlay').classList.contains('hidden')) renderUpdate();
        }, 0);
      });
    });

    checkUpdate();
    if (lastSeen() === APP_VERSION) return;
    loadUpdatesText().then(function (text) {
      groups = buildGroups(parseUpdates(text));
      if (!groups.length && !isFeature()) { markSeen(); return; }
      openWelcome();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
