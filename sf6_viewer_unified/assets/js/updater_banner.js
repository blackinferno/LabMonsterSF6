/* Persistent auto-updater migration banner (index.html + replay.html).
   Close hides for the session; ticking "Don't show again" then Close
   dismisses permanently on both pages (shared localStorage key). */
(function () {
  'use strict';
  var NOTICE_VERSION = '1.2.0';
  var DISMISS_KEY = 'lm_updater_notice_dismissed_v1';
  var SESSION_KEY = 'lm_updater_notice_session_closed_v1';
  try {
    if (localStorage.getItem(DISMISS_KEY) === NOTICE_VERSION) return;
    if (sessionStorage.getItem(SESSION_KEY) === NOTICE_VERSION) return;
  } catch (e) { /* storage unavailable: still show */ }

  function lang() {
    try {
      var v = localStorage.getItem('lm_lang_pref_v1') || localStorage.getItem('i18nextLng');
      if (v) return String(v).toLowerCase() === 'en' ? 'en' : 'jp';
    } catch (e) { }
    return document.body && document.body.getAttribute('data-lang') === 'en' ? 'en' : 'jp';
  }
  function strings() {
    if (lang() === 'en') return {
      title: 'Auto-update is ending.',
      body: 'From this version, Lab Monster will suspend automatic updates — the auto-updater was being flagged by antivirus software, so it has been removed. New versions will still be announced in-app in the mean time; please download them from ',
      github: 'GitHub', or: ' or ', nexus: 'Nexus Mods', tail: ' when prompted.',
      skip: "Don't show again", close: 'Close'
    };
    return {
      title: '自動アップデート一時停止のお知らせ。',
      body: 'このバージョンから、Lab Monster の自動アップデートは一時停止します。自動アップデーターがウイルス対策ソフトに誤検知されていたため、削除しました。復活するまでは、これまで通りアプリ内でお知らせしますので、その際は ',
      github: 'GitHub', or: ' または ', nexus: 'Nexus Mods', tail: ' からダウンロードしてください。',
      skip: '今後表示しない', close: '閉じる'
    };
  }

  var style = document.createElement('style');
  style.textContent =
    '#lmUpdaterBanner{display:flex;align-items:center;gap:12px;flex-wrap:wrap;' +
    'padding:7px max(12px,var(--page-pad,16px));box-sizing:border-box;' +
    'background:#2a1c07;color:#f5e6cf;border-bottom:1px solid #f97306;' +
    'font-size:13px;line-height:1.45;position:relative;z-index:110}' +
    'body[data-theme="light"] #lmUpdaterBanner{background:#fff3e0;color:#4a2c00}' +
    '#lmUpdaterBanner .lm-ub-text{flex:1 1 420px;min-width:0}' +
    '#lmUpdaterBanner a{color:#ffa94d;font-weight:700}' +
    'body[data-theme="light"] #lmUpdaterBanner a{color:#b45309}' +
    '#lmUpdaterBanner .lm-ub-skip{display:inline-flex;align-items:center;gap:5px;' +
    'white-space:nowrap;cursor:pointer;font-size:12px}' +
    '#lmUpdaterBanner .lm-ub-close{border:1px solid currentColor;background:transparent;' +
    'color:inherit;border-radius:4px;padding:2px 10px;cursor:pointer;font-size:12px;white-space:nowrap}' +
    'body.lm-updater-banner-open .site-wrapper{height:calc(100vh - var(--site-header-height) - var(--lm-updater-banner-h,0px))!important}' +
    'body.lm-updater-banner-open .site-main,body.lm-updater-banner-open .replay-main{' +
    'height:calc(100vh - var(--site-header-height) - var(--site-footer-height) - var(--lm-updater-banner-h,0px))!important}';
  document.head.appendChild(style);

  var banner = document.createElement('div');
  banner.id = 'lmUpdaterBanner';
  banner.setAttribute('role', 'status');
  var text = document.createElement('span'); text.className = 'lm-ub-text';
  var skipLabel = document.createElement('label'); skipLabel.className = 'lm-ub-skip';
  var skipBox = document.createElement('input'); skipBox.type = 'checkbox'; skipBox.id = 'lmUpdaterSkip';
  var skipText = document.createElement('span');
  skipLabel.appendChild(skipBox); skipLabel.appendChild(skipText);
  var closeBtn = document.createElement('button');
  closeBtn.type = 'button'; closeBtn.className = 'lm-ub-close';
  banner.appendChild(text); banner.appendChild(skipLabel); banner.appendChild(closeBtn);

  function render() {
    var s = strings();
    var releaseUrl = (document.querySelector('meta[name="lm-release-url"]') || {}).content
      || 'https://github.com/blackinferno/LabMonsterSF6/releases/latest';
    text.textContent = '';
    var strong = document.createElement('strong'); strong.textContent = s.title + ' ';
    var link = document.createElement('a');
    link.href = releaseUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
    link.textContent = s.github;
    text.appendChild(strong);
    text.appendChild(document.createTextNode(s.body));
    text.appendChild(link);
    text.appendChild(document.createTextNode(s.or));
    var nexusLink = document.createElement('a');
    nexusLink.href = 'https://www.nexusmods.com/streetfighter6/mods/3190?tab=files';
    nexusLink.target = '_blank'; nexusLink.rel = 'noopener noreferrer';
    nexusLink.textContent = s.nexus;
    text.appendChild(nexusLink);
    text.appendChild(document.createTextNode(s.tail));
    skipText.textContent = s.skip;
    closeBtn.textContent = s.close;
    syncHeight();
  }
  function syncHeight() {
    if (!banner.isConnected) return;
    document.body.style.setProperty('--lm-updater-banner-h', banner.offsetHeight + 'px');
  }
  function close() {
    try {
      if (skipBox.checked) localStorage.setItem(DISMISS_KEY, NOTICE_VERSION);
      else sessionStorage.setItem(SESSION_KEY, NOTICE_VERSION);
    } catch (e) { }
    document.body.classList.remove('lm-updater-banner-open');
    document.body.style.removeProperty('--lm-updater-banner-h');
    banner.remove();
  }
  closeBtn.addEventListener('click', close);

  function mount() {
    var header = document.getElementById('mainHeader');
    if (header && header.parentNode) header.parentNode.insertBefore(banner, header.nextSibling);
    else document.body.insertBefore(banner, document.body.firstChild);
    document.body.classList.add('lm-updater-banner-open');
    render();
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(syncHeight).observe(banner);
    window.addEventListener('resize', syncHeight);
    /* JP/EN toggle re-render: body data-lang mutation + lang buttons. */
    if (typeof MutationObserver !== 'undefined') {
      new MutationObserver(function () { render(); })
        .observe(document.body, { attributes: true, attributeFilter: ['data-lang'] });
    }
    document.querySelectorAll('.lang-btn').forEach(function (btn) {
      btn.addEventListener('click', function () { setTimeout(render, 0); });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
