'use strict';
/*Training management: trials+drills list like combo list.
  Storage lm_training_v1 = {entries:[{id,kind,char,title,notation,satisfied,origin:{replay,frame},source,payload,filename}]}
  Replay exports queue into lm_training_queue_v1 (replay-export.js downloadJson hook).
  Trial-file import preview marks duplicates vs entries and vs combo list;
  selected add to entries, trial entries can add to combo list.*/
const KEY = 'lm_training_v1', QUEUE = 'lm_training_queue_v1';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = c => String(c || '').toUpperCase().replace(/\s+/g, '').replace(/>>|>|▶|-/g, '>');
let lang = localStorage.getItem('lm_lang_pref_v1') || 'jp';
const T = { en: { done: 'Satisfied', exp: 'Export', del: 'Delete', addCombo: 'Add to combo list', have: 'Already have', dup: 'Duplicate', add: 'Add selected', origin: 'Origin', notationOnly: 'notation-only', captured: 'REC', merge: 'merge into existing', exportedTo: 'Exported to', downloaded: 'Downloaded', files: 'files', exportFailed: 'Export failed', exporting: 'Exporting…' }, jp: { done: '達成', exp: '書き出し', del: '削除', addCombo: 'コンボリストへ追加', have: '登録済み', dup: '重複', add: '選択を追加', origin: '出典', notationOnly: '表記のみ', captured: 'REC', merge: '既存に統合', exportedTo: '書き出し先', downloaded: 'ダウンロードしました', files: '件', exportFailed: '書き出しに失敗しました', exporting: '書き出し中…' } };
const t = k => (T[lang] || T.en)[k] || k;
function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{"entries":[]}') } catch { return { entries: [] } } }
function save(d) { localStorage.setItem(KEY, JSON.stringify(d)) }
const VIEW_KEY = 'lm_training_view_state_v1'; const savedView = (() => { try { return JSON.parse(localStorage.getItem(VIEW_KEY) || '{}') } catch { return {} } })();
function saveView() { try { localStorage.setItem(VIEW_KEY, JSON.stringify({ trialChar, drillChar })) } catch { } }
let data = load(), preview = [], charFilter = '', detailId = '', trialChar = savedView.trialChar || '', drillChar = savedView.drillChar || '', trialControl = localStorage.getItem('lm_combo_control_mode_v1') === 'modern' ? 'modern' : 'classic', filteredTrials = [], filteredDrills = [], lastClickedId = ''; const collapsedLevels = new Set(); const collapsedSets = new Set();/* Tag catalog copied literally from combos.js TAG_CATALOG; values stored as EN keys. */
const TAG_CATALOG = [{ jp: 'C', en: 'C' }, { jp: 'PC', en: 'PC' }, { jp: 'スタン', en: 'Stun' }, { jp: '壁', en: 'Corner' }, { jp: '空中', en: 'Air' }, { jp: 'BO', en: 'BO' }, { jp: 'DI', en: 'DI' }, { jp: 'SA1', en: 'SA1' }, { jp: 'SA2', en: 'SA2' }, { jp: 'SA3', en: 'SA3' }, { jp: '昇竜反撃', en: 'DP Punish' }, { jp: 'リーサル', en: 'Lethal' }, { jp: '運び', en: 'Carry' }, { jp: '入替', en: 'Side Switch' }, { jp: 'ジャスパ', en: 'Just Parry' }, { jp: 'デカキャラ', en: 'Big' }, { jp: '詐欺飛び', en: 'Safe Jump' }, { jp: '準詐欺', en: 'Semi-safe' }, { jp: '起き攻め', en: 'Oki' }, { jp: '定番', en: 'BnB' }, { jp: '微歩き', en: 'Microwalk' }, { jp: '要練習', en: 'Practicing' }, { jp: '取得済', en: 'Mastered' }, { jp: 'トライアル', en: 'Combo Trial' }, { jp: '動画', en: 'Video' }];
const DRILL_TAGS = [{ jp: '差し返し', en: 'Whiff Punish' }, { jp: '割り込み', en: 'Interrupt' }, { jp: '起き攻め', en: 'Oki' }, { jp: '対空', en: 'Anti-Air' }, { jp: '投げ抜け', en: 'Throw Tech' }, { jp: 'DI返し', en: 'DI Counter' }, { jp: '起き上がり', en: 'Wakeup' }];
const TAG_CATALOG_MAP = new Map([...TAG_CATALOG, ...DRILL_TAGS].map(t => [t.en, t]));
function hashStringToMod(text, mod = 16) { const value = String(text || ''); let hash = 0; for (let i = 0; i < value.length; i += 1) { hash = ((hash << 5) - hash) + value.charCodeAt(i); hash |= 0 } return Math.abs(hash) % Math.max(1, Number(mod) || 8) }
function tagLabel(key) { const e = TAG_CATALOG_MAP.get(key); return e ? (lang === 'en' ? e.en : e.jp) : key }
function renderTagChip(key, removable = false) /*removal only via +tag modal, like combo list*/ { const mod = hashStringToMod(key); const slug = key.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); return `<span class="combo-tag-chip tagmod-${mod} tag-${esc(slug)}" data-tag="${esc(key)}"><span class="combo-tag-chip-label">${esc(tagLabel(key))}</span>${removable ? `<button type="button" class="combo-tag-chip-del" data-tag="${esc(key)}" aria-label="Remove tag">×</button>` : ''}</span>` } const selected = new Set(); const ALL_CHARS = ['Ryu', 'Luke', 'Jamie', 'Chun-Li', 'Guile', 'Kimberly', 'Juri', 'Ken', 'Blanka', 'Dhalsim', 'E. Honda', 'Dee Jay', 'Manon', 'Marisa', 'Zangief', 'Lily', 'Cammy', 'Rashid', 'Ed', 'Akuma', 'M. Bison', 'Terry', 'Mai', 'Elena', 'Sagat', 'C. Viper', 'Alex', 'Ingrid', 'Yasmine', 'Arjun', 'JP', 'A.K.I.'];
/*Replay-export queue is absorbed at init below, after syncFromComboList()
  creates notation-only trials a captured trial can merge into.*/
/*auto-tag drills by generated type (label is in title/description)*/
{ let changed = false; for (const e of data.entries) { if (e.kind !== 'drill') continue; const txt = ((e.title || '') + ' ' + ((e.payload && e.payload[0] && e.payload[0].info && e.payload[0].info.description) || '')).toLowerCase(); const auto = txt.includes('whiff punish') ? 'Whiff Punish' : txt.includes('interrupt') ? 'Interrupt' : ''; if (auto && !(e.tags || []).includes(auto)) { e.tags = [...(e.tags || []), auto]; changed = true } } if (changed) save(data) }
for (const id of ['trial-char', 'drill-char']) { const sel = document.getElementById(id); if (sel) sel.innerHTML = '<option value="">Select character</option>' + ALL_CHARS.map(c => `<option>${c}</option>`).join('') }
/*sample drill so the Drills column is not empty on first use*/
try { if (!localStorage.getItem('lm_training_sample_drill')) { localStorage.setItem('lm_training_sample_drill', '1'); if (!data.entries.some(e => e.kind === 'drill')) { data.entries.push({ id: 'sample-drill', kind: 'drill', char: 'Ed', title: 'SAMPLE whiff punish', notation: '5MK > 2LP', filename: 'Ed_SAMPLE_whiff_slots30.json', origin: { replay: 'SAMPLE', frame: 1544 }, payload: { dummy_counter: 'punish', gauges: { dg_stock: 4, sa_stock: 1 } } }); save(data) } } } catch { }
function slug(name) { return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') }
function comboList(char) { for (const k of Object.keys(localStorage)) { if (!k.startsWith('sf6_combo_table_v3:')) continue; try { const d = JSON.parse(localStorage.getItem(k)); if (d.combos && k.endsWith(slug(char))) return d.combos } catch { } } return [] }
function inComboList(e) { return !!e.notation && comboList(e.char).some(c => (e.comboId && c._id === e.comboId) || (norm(c.command) === norm(e.notation) && controlCompat(comboControlOf(c), trialControlOf(e)))) }
/*Combo list <-> Training sync: Combo Trial tag is the link.
  Tagged combo auto-appears as notation-only trial + Practicing tag;
  trophy -> Mastered (Practicing off); delete trial -> untag Combo Trial
  + Practicing, keep Mastered; untag in combo list -> trial removed.*/
function comboTagList(c) { return String((c && c.tags) || '').split(',').map(x => x.trim()).filter(Boolean).map(x => x === 'Practising' ? 'Practicing' : x) }
function setComboTagList(c, tags) { c.tags = [...new Set(tags)].join(', ') }
/*Control values in combo tables are not always 'classic'/'modern':
  canonicalControlMode (combos-calc) also accepts クラシック/モダン/C/M and
  両方/both, and control_mode may be blank with the mode only inferred from
  notation tokens (getComboModeForMatch). Raw `c.control_mode || 'classic'`
  filed every blank/モダン/両方 Modern combo under Classic. Mirror that
  canonicalization + inference here (regexes copied from combos-core).*/
const CLASSIC_ONLY_TOKEN_REGEX = /(?:\b(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K)\b|\d+(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K)\b)/i;
const MODERN_ONLY_TOKEN_REGEX = /(?:\b(?:SP|Auto|[LMH]{1,3})\b|\d+(?:SP|Auto|[LMH]{1,3})\b)/i;
function canonControl(raw) { const v = String(raw || '').trim().toLowerCase(); if (v === 'classic' || v === 'クラシック' || v === 'c') return 'classic'; if (v === 'modern' || v === 'モダン' || v === 'm') return 'modern'; if (v === 'both' || v === '両方' || v === 'common' || v === 'all' || v === 'shared') return 'both'; return '' }
function inferControl(text) { const route = String(text || ''); const cl = CLASSIC_ONLY_TOKEN_REGEX.test(route), mo = MODERN_ONLY_TOKEN_REGEX.test(route); if (cl && !mo) return 'classic'; if (mo && !cl) return 'modern'; if (cl && mo) return 'both'; return '' }
function comboControlOf(c) { const mode = canonControl(c && c.control_mode), inferred = inferControl(((c && c.command) || '') + ' ' + ((c && c.buttons) || '')); if ((mode === 'classic' || mode === 'modern') && (inferred === 'classic' || inferred === 'modern')) return inferred; return mode || inferred || 'classic' }
function trialControlOf(e) { const own = canonControl(e && e.control); if (own === 'both') return 'both'; return canonControl(e && e.payload && e.payload.control) || own || inferControl(e && e.notation) || 'classic' }
const controlCompat = (a, b) => a === b || a === 'both' || b === 'both';
function comboTableForChar(char) {
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith('sf6_combo_table_v3:') || !k.endsWith(':' + slug(char))) continue;
    try { const d = JSON.parse(localStorage.getItem(k)); if (d && Array.isArray(d.combos)) return { key: k, data: d } } catch { }
  }
  return null;
}
function updateComboTagsForTrial(e, fn) {
  if (!e || e.kind !== 'trial' || !e.notation) return false;
  const table = comboTableForChar(e.char); if (!table) return false;
  const combo = table.data.combos.find(c => c && e.comboId && c._id === e.comboId) || table.data.combos.find(c => c && norm(c.command) === norm(e.notation) && controlCompat(comboControlOf(c), trialControlOf(e)));
  if (!combo) return false;
  setComboTagList(combo, fn(comboTagList(combo)));
  localStorage.setItem(table.key, JSON.stringify(table.data));
  return true;
}
function syncTrialSatisfied(e) {
  if (!e || e.kind !== 'trial') return;
  e.tags = (e.tags || []).map(x => x === 'Practising' ? 'Practicing' : x).filter(x => x !== 'Practicing' && x !== 'Mastered');
  e.tags.push(e.satisfied ? 'Mastered' : 'Practicing');
  updateComboTagsForTrial(e, tags => {
    tags = tags.filter(x => x !== 'Practicing' && x !== 'Mastered');
    if (!tags.includes('Combo Trial')) tags.push('Combo Trial');
    tags.push(e.satisfied ? 'Mastered' : 'Practicing');
    return tags;
  });
}
function removeEntries(list) { /*combo._recordedTrial intentionally kept: re-adding the trial restores REC data*/
  const ids = new Set(list.map(e => e.id));
  list.forEach(e => { if (e.kind === 'trial') updateComboTagsForTrial(e, tags => tags.filter(x => x !== 'Combo Trial' && x !== 'Practicing')) });
  data.entries = data.entries.filter(x => !ids.has(x.id));
  /* Purge selection state pointing at deleted entries: a stale selected id kept
     a phantom selection alive, and a stale lastClickedId anchor made every later
     Shift-click range-select findIndex(-1) and silently do nothing. */
  ids.forEach(id => selected.delete(id));
  if (ids.has(lastClickedId)) lastClickedId = '';
  if (ids.has(detailId)) detailId = '';
}
const SPECIAL_TAGS = ['Combo Trial', 'Practicing', 'Mastered'];
const ordinaryTags = tags => [...new Set((tags || []).map(x => x === 'Practising' ? 'Practicing' : x).filter(x => x && !SPECIAL_TAGS.includes(x)))];
/*Trial tag edit -> linked combo. Ordinary/custom tags mirror exactly.
  Special tags keep existing semantics: Combo Trial toggle links/unlinks,
  Practicing/Mastered toggle sets satisfied (trophy state), Clear clears
  ordinary tags only (does not unlink/delete the trial). Drills never sync.*/
function setTrialTags(e, next) {
  const prev = [...(e.tags || [])];
  next = [...new Set((next || []).map(x => x === 'Practising' ? 'Practicing' : x).filter(Boolean))];
  e.tags = next;
  if (!e || e.kind !== 'trial') return;
  const removed = prev.filter(x => !next.includes(x)), added = next.filter(x => !prev.includes(x));
  if (added.includes('Mastered')) e.satisfied = true;
  else if (added.includes('Practicing') || removed.includes('Mastered')) e.satisfied = false;
  const want = e.satisfied ? 'Mastered' : 'Practicing';
  const unlink = removed.includes('Combo Trial') && !next.includes('Combo Trial');
  e.tags = [...ordinaryTags(next), want];
  updateComboTagsForTrial(e, tags => {
    const out = [...ordinaryTags(next)];
    if (!unlink && (tags.includes('Combo Trial') || added.includes('Combo Trial') || next.includes('Combo Trial'))) out.push('Combo Trial', want);
    else if (e.satisfied) out.push('Mastered'); /*unlink keeps Mastered, drops Practicing (delete semantics)*/
    return out;
  });
  e.comboTags = [...ordinaryTags(next), ...(unlink ? (e.satisfied ? ['Mastered'] : []) : ['Combo Trial', want])];
  if (unlink && e.source === 'combo-list-tag') syncFromComboList();
}
function syncFromComboList() {
  let changed = false;
  const linked = new Set();
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith('sf6_combo_table_v3:')) continue;
    let d; try { d = JSON.parse(localStorage.getItem(k)) } catch { continue }
    if (!d || !Array.isArray(d.combos)) continue;
    const suffix = k.split(':').pop();
    const char = ALL_CHARS.find(c => slug(c) === suffix) || suffix;
    let tableChanged = false;
    const claimed = new Set();
    const tableCommands = new Set(d.combos.filter(c => c && String(c.command || '').trim()).map(c => norm(c.command)));
    for (const c of d.combos) {
      if (!c || !String(c.command || '').trim()) continue;
      let tags = comboTagList(c);
      if (String(c.tags || '').includes('Practising')) { setComboTagList(c, tags); tableChanged = true }
      const control = comboControlOf(c);
      /*Stable link first: combo row _id (survives command edits), then last
        synced notation, then current notation+control. Notation-only matching
        broke on every command edit: old trial was deleted, a fresh one
        created (level/tags/satisfied/opponent lost) and the edit appeared
        to revert to the trial command.*/
      let e = data.entries.find(x => x.kind === 'trial' && x.char === char && !claimed.has(x.id) && c._id && x.comboId === c._id)
        || data.entries.find(x => x.kind === 'trial' && x.char === char && !claimed.has(x.id) && x.comboNotation && canonTrialNotation(x.comboNotation) === canonTrialNotation(c.command) && controlCompat(trialControlOf(x), control))
        || data.entries.find(x => x.kind === 'trial' && x.char === char && !claimed.has(x.id) && controlCompat(trialControlOf(x), control) && canonTrialNotation(x.notation) === canonTrialNotation(c.command));
      if (e) claimed.add(e.id);
      /*Recorded data kept on the combo row: command/control edit
        invalidates it; an existing REC trial backfills it (migration
        for trials merged before this field existed); a notation-only
        matched trial restores from it.*/
      if (recordedWrapperOf(c) && recordedStaleForCombo(c)) { delete c[RECORDED_FIELD]; tableChanged = true }
      if (e && isCapturedTrial(e) && canonTrialNotation(c.command) === canonTrialNotation(e.comboNotation || e.notation) && controlCompat(trialControlOf(e), control)) {
        const w = recordedWrapperFor(e, c.command);
        if (JSON.stringify(c[RECORDED_FIELD] || null) !== JSON.stringify(w)) { c[RECORDED_FIELD] = w; tableChanged = true }
      } else if (e && restoreRecordedFromCombo(e, c)) changed = true;
      const comboNotes = [c.combo_notes, c.notes].filter(Boolean).join(' ');
      const comboVs = String(c.vs_character || '');
      if (!tags.includes('Combo Trial')) {
        /*Matched but unlinked trial (import/replay): ordinary tags still sync.
          First contact (comboTags never set) merges union so pre-existing
          trial-only tags are not wiped; after that combo is authoritative
          here because trial edits mirror back immediately.*/
        if (e) {
          /*Merged captured payload is stale once the linked combo command
            (or control) changes: drop it back to notation-only. Only for
            entries actually linked to this combo row, never hijack an
            unrelated captured trial that merely shares notation.*/
          if (isCapturedTrial(e) && ((c._id && e.comboId === c._id) || e.captured) && (canonTrialNotation(c.command) !== canonTrialNotation(e.comboNotation || e.notation) || !controlCompat(trialControlOf(e), control))) {
            if (!e.title || e.title === e.notation || e.title === e.comboNotation) e.title = c.command;
            dropCapturedPayload(e); e.notation = c.command; e.control = control; changed = true;
          }
          let ordinary = ordinaryTags(tags);
          if (e.comboTags === undefined) {
            ordinary = [...new Set([...ordinary, ...ordinaryTags(e.tags)])];
            const merged = [...ordinary, ...tags.filter(x => SPECIAL_TAGS.includes(x) && x !== 'Combo Trial')];
            if (merged.join(',') !== tags.join(',')) { setComboTagList(c, merged); tags = merged; tableChanged = true }
          }
          const special = (e.tags || []).filter(x => x === 'Practicing' || x === 'Mastered');
          const nextTags = [...ordinary, ...special];
          if (JSON.stringify(e.tags || []) !== JSON.stringify(nextTags)) { e.tags = nextTags; changed = true }
          if (JSON.stringify(e.comboTags || []) !== JSON.stringify(tags) || (e.comboNotes || '') !== comboNotes || (e.comboVsCharacter || '') !== comboVs) { e.comboTags = [...tags]; e.comboNotes = comboNotes; e.comboVsCharacter = comboVs; changed = true }
          if (c._id && e.comboId !== c._id) { e.comboId = c._id; changed = true }
          if (e.comboNotation !== c.command) { e.comboNotation = c.command; changed = true }
          if (e.control !== control && e.source === 'combo-list-tag') { e.control = control; changed = true }
        }
        continue;
      }
      if (!e) {
        /*Adopt an orphaned combo-list trial (its command was edited before
          comboId linking existed, so it matches no combo now) instead of
          creating a fresh entry and deleting the orphan with its
          level/tags/satisfied/opponent.*/
        e = data.entries.find(x => x.kind === 'trial' && x.source === 'combo-list-tag' && x.char === char && !claimed.has(x.id) && controlCompat(trialControlOf(x), control) && !tableCommands.has(norm(x.comboNotation || x.notation)));
        if (e) claimed.add(e.id);
      }
      if (!e) {
        e = { id: 't' + Date.now() + Math.random().toString(36).slice(2, 7), kind: 'trial', char, title: c.command, notation: c.command, control, notationOnly: true, source: 'combo-list-tag', filename: char + '_trial.json', satisfied: tags.includes('Mastered'), tags: [] };
        data.entries.push(e); changed = true;
      }
      linked.add(e.id);
      /*Command/control edit in combo list updates the linked trial in place;
        level/tags/satisfied/opponent/favorite/lock are untouched. A title
        that was just the old command follows; a custom title is kept.*/
      if (isCapturedTrial(e) && (canonTrialNotation(c.command) !== canonTrialNotation(e.comboNotation || e.notation) || !controlCompat(trialControlOf(e), control))) dropCapturedPayload(e);
      if (e.notation !== c.command) { if (!e.title || e.title === e.notation || e.title === e.comboNotation) e.title = c.command; e.notation = c.command; changed = true }
      if (e.control !== control) { e.control = control; changed = true }
      if (c._id && e.comboId !== c._id) { e.comboId = c._id; changed = true }
      if (e.comboNotation !== c.command) { e.comboNotation = c.command; changed = true }
      if (restoreRecordedFromCombo(e, c)) changed = true;
      let ordinary = ordinaryTags(tags);
      if (e.comboTags === undefined && ordinaryTags(e.tags).some(x => !ordinary.includes(x))) {
        ordinary = [...new Set([...ordinary, ...ordinaryTags(e.tags)])];
      }
      const prevComboTags = e.comboTags || [];
      if (tags.includes('Mastered')) e.satisfied = true;
      else if (tags.includes('Practicing')) e.satisfied = false;
      else if (prevComboTags.includes('Mastered')) e.satisfied = false;
      const want = e.satisfied ? 'Mastered' : 'Practicing';
      const next = [...ordinary, 'Combo Trial', want];
      if (next.join(',') !== tags.join(',')) { setComboTagList(c, next); tags = next; tableChanged = true }
      const nextTags = [...ordinary, want];
      if (JSON.stringify(e.tags || []) !== JSON.stringify(nextTags)) { e.tags = nextTags; changed = true }
      if (JSON.stringify(e.comboTags || []) !== JSON.stringify(tags) || (e.comboNotes || '') !== comboNotes || (e.comboVsCharacter || '') !== comboVs) { e.comboTags = [...tags]; e.comboNotes = comboNotes; e.comboVsCharacter = comboVs; changed = true }
    }
    if (tableChanged) localStorage.setItem(k, JSON.stringify(d));
  }
  const before = data.entries.length;
  data.entries = data.entries.filter(e => !(e.kind === 'trial' && e.source === 'combo-list-tag' && !linked.has(e.id)));
  if (data.entries.length !== before) changed = true;
  for (const e of data.entries) if ((e.tags || []).includes('Practising')) { e.tags = e.tags.map(x => x === 'Practising' ? 'Practicing' : x); changed = true }
  if (changed) save(data);
}
function isDup(e) { return data.entries.some(x => x.kind === e.kind && canonCharName(x.char) === canonCharName(e.char) && ((e.notation && canonTrialNotation(x.notation) === canonTrialNotation(e.notation)) || x.title === e.title)) }
/* Collapse per-hit continuation steps (SF6CM imports): plain-button steps with
   contiguous action_ids right after a special (214+PP#1062 > HP#1063 > HP#1064)
   auto-count in game; recording form is one step action_id=1063 ids=[1063,1064,1065].
   Legit link HP#612 after is kept (not contiguous). */
function collapseTrialPayload(obj) {
  if (!obj || obj.schema !== 'sf6.custom-trial.v1' || !Array.isArray(obj.steps)) return obj;
  const out = JSON.parse(JSON.stringify(obj)), steps = [], drop = new Set();
  for (let i = 0; i < out.steps.length; i++) {
    const st = out.steps[i], fam = (String(st.notation || '').match(/([PK])$/) || [])[1];
    const isSpecial = fam && /\d/.test(st.notation) && String(st.notation).includes('+') && st.action_id > 0;
    if (!isSpecial) { steps.push(st); continue }
    const cont = [];
    let expect = st.action_id + 1;
    for (let j = i + 1; j < out.steps.length; j++) {
      const c = out.steps[j];
      if (/^[LMH][PK]$/.test(c.notation || '') && c.notation.endsWith(fam) && !c.skill_cmd && c.action_id === expect) { cont.push(c); drop.add(j); expect++ } else break;
    }
    if (cont.length) { st.action_ids = cont.map(c => c.action_id); st.action_id = cont[0].action_id; i += cont.length }
    steps.push(st);
  }
  if (!drop.size) return obj;
  out.steps = steps;
  if (out.demo) for (const k of ['step_frames', 'judge_frames']) if (Array.isArray(out.demo[k])) out.demo[k] = out.demo[k].filter((_, i) => !drop.has(i));
  if (out.demo && typeof out.demo.for === 'string') out.demo.for = out.demo.for.split('>').filter((_, i) => !drop.has(i)).join('>');
  return out;
}

/*Drill sets (takebe 2026-12-22): drill file format is always 30 slots;
  a set = several drills filled into one file. Sets are sections like
  trial difficulty, user-named, header neutral white (color block already
  encodes drill type). Default Parked set (JP 未分類) receives replay-queue
  drills and pre-set drills. Imported 30-slot bundle splits into one entry
  per filled slot grouped under a set named from the filename; each entry
  keeps a 30-slot payload with only its slot filled so individual export
  still works, set export recombines the first 30 slots.*/
const PARKED_SET_ID = 'parked';
const drillSetName = set => !set ? '' : set.id === PARKED_SET_ID ? (lang === 'jp' ? '未分類' : 'Parked') : set.name;
/*Sets stay global containers, but header count/export follow the
  selected opponent character (takebe 2026-12-23): count is that
  character's drills in the set, export writes only those (the
  in-game dummy is one character). Search does not shrink count.*/
const drillCharOf = e => e.opponent || e.char || '';
const setDrillsForChar = (setId, char) => data.entries.filter(e => e.kind === 'drill' && e.setId === setId && drillCharOf(e) === char);
function drillSlotsOf(e) { return e && Array.isArray(e.payload) ? e.payload.filter(x => x && !x.empty && Array.isArray(x.timeline) && x.timeline.length) : [] }
/*Imported drill char comes from filename (Terry.json / Terry_foo.json):
  strip extension/suffix, canonicalize known fighters (vs Terry, not
  vs Terry.json). Existing entries normalized in ensureDrillSets.*/
function cleanCharName(v) { const base = String(v || '').replace(/\.json$/i, '').split('_')[0].trim(); return fighterNameOf(base) || base }
function buildDrillFile(slots) {
  const out = [];
  for (let i = 0; i < 30; i++) {
    const slot = slots[i];
    out.push(slot ? { ...JSON.parse(JSON.stringify(slot)), id: i + 1, empty: false } : { active: false, empty: true, id: i + 1, weight: 1 });
  }
  return out;
}
function ensureDrillSets() {
  if (!Array.isArray(data.drillSets)) data.drillSets = [];
  if (!data.drillSets.some(x => x.id === PARKED_SET_ID)) data.drillSets.unshift({ id: PARKED_SET_ID, name: 'Parked' });
  const ids = new Set(data.drillSets.map(x => x.id));
  let changed = false;
  /*Legacy bundle entries carrying several filled slots split into one
    entry per slot (same tags/set/title + slot number) so set export
    cannot silently drop slots 2..n.*/
  const split = [];
  for (const e of data.entries) {
    const slots = e.kind === 'drill' ? drillSlotsOf(e) : [];
    if (slots.length > 1) {
      slots.forEach((slot, i) => {
        const c = i === 0 ? e : { ...JSON.parse(JSON.stringify(e)), id: (e.id || 'd') + '-slot' + (i + 1), title: (e.title || 'Drill') + ' ' + (i + 1) };
        c.payload = buildDrillFile([slot]);
        c.notation = (slot.timeline || []).join(' ');
        split.push(c);
      });
      changed = true;
    } else split.push(e);
  }
  data.entries = split;
  for (const e of data.entries) if (e.kind === 'drill') { if (!ids.has(e.setId)) { e.setId = PARKED_SET_ID; changed = true } const cc = cleanCharName(e.char); if (cc && cc !== e.char) { e.char = cc; changed = true } if (e.opponent && /\.json$/i.test(e.opponent)) { e.opponent = cleanCharName(e.opponent); changed = true } }
  return changed;
}
function findOrCreateDrillSet(name) {
  ensureDrillSets();
  const clean = String(name || '').trim();
  if (!clean) return data.drillSets[0];
  let set = data.drillSets.find(x => x.id !== PARKED_SET_ID && x.name === clean);
  if (!set) { set = { id: 'set' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name: clean }; data.drillSets.push(set) }
  return set;
}
function exportDrillSet(entries, name) {
  const drills = entries.filter(e => e.kind === 'drill');
  const slots = [], skipped = [];
  for (const e of drills) { const slot = drillSlotsOf(e)[0]; if (slot) slots.push(slot); else skipped.push(e) }
  if (!slots.length) { showExportToast(lang === 'jp' ? '書き出せるドリルがありません' : 'No exportable drills', true); return false }
  if (slots.length > 30) showExportToast((lang === 'jp' ? '30件を超えるため先頭30件のみ書き出します（' : 'Over 30 drills: exporting first 30 only (') + slots.length + ')', true);
  else if (skipped.length) showExportToast((lang === 'jp' ? 'スロットのないドリルを除外: ' : 'Skipped drills without a slot: ') + skipped.length, true);
  const clean = String(name || 'drill_set').replace(/[<>:\"/\\|?*\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '') || 'drill_set';
  const first = drills[0] || {};
  download(clean + '.json', buildDrillFile(slots.slice(0, 30)), first.opponent || first.char || '', null);
  return true;
}
function pushUndo() { trainUndo.push(trainSnapshot()); trainRedo = [] }

function parseFiles(name, obj) {
  if (obj && obj.schema === 'sf6.custom-trial.v1') { obj = collapseTrialPayload(obj); return [{ kind: 'trial', char: obj.character || '', opponent: fighterNameOf(obj.opponent), title: obj.title || name, notation: (obj.steps || []).map(s => s.notation).join(' > '), payload: obj, filename: name, source: 'trial-file' }] }
  if (Array.isArray(obj) && obj.some(x => x && !x.empty && Array.isArray(x.timeline))) {
    const setName = name.replace(/\.json$/i, '');
    return obj.map((slot, i) => ({ slot, i })).filter(x => x.slot && !x.slot.empty && Array.isArray(x.slot.timeline) && x.slot.timeline.length).map(({ slot, i }) => ({ kind: 'drill', char: cleanCharName(name), title: ((slot.info && slot.info.description) || '').split(';')[0] || (setName + ' ' + (i + 1)), notation: (slot.timeline || []).join(' '), payload: buildDrillFile([slot]), filename: name, source: 'drill-file', setName }));
  }
  if (obj && Array.isArray(obj.entries)) return [{ kind: 'bundle', payload: obj, filename: name, title: name }];
  return [];
}

/*Captured-trial merge: a captured trial (replay queue / imported trial
  file, real payload timing) matching an existing notation-only or
  combo-linked trial by char + control + normalized notation merges its
  payload into that entry in place, keeping level/tags/satisfied/
  favorite/lock/opponent/custom title/order (No.). Editing the linked
  combo command afterwards drops the payload (see syncFromComboList):
  captured timing no longer matches the edited notation. An existing
  already-captured entry is never overwritten: duplicate handling stays
  as before (preview dup unchecked, queue entry kept separate).*/
function parseFile(name, obj) { return parseFiles(name, obj)[0] || null }
function canonCharName(name) { const a = { yasmin: 'yasmine', gouki: 'akuma', vega: 'mbison' }; const k = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, ''); return a[k] || k }
function canonTrialNotation(n) {
  return String(n || '').toUpperCase().replace(/\bXX+\b/g, '>').split(/>>|>|▶|\s-\s/).map(tok => {
    tok = tok.replace(/[\s+()\[\]]/g, '');
    if (!tok || tok === 'XX' || tok === 'XXX') return '';
    tok = tok.replace(/^JUMP/, 'J').replace(/^J\./, 'J');
    tok = tok.replace(/^OD(\d+)([PK])$/, '$1$2$2');
    tok = tok.replace(/^5(?=[A-Z])/, '');
    if (tok === 'CR') tok = 'DRC';
    return tok;
  }).filter(Boolean).join('>');
}
function isCapturedTrial(e) { return !!(e && e.kind === 'trial' && e.payload && typeof e.payload === 'object' && !Array.isArray(e.payload) && e.payload.schema === 'sf6.custom-trial.v1' && !e.notationOnly) }
function dropCapturedPayload(e) { delete e.payload; delete e.origin; e.notationOnly = true; e.captured = false }
/*Recorded payload also persists on the combo-list row itself
  (combo._recordedTrial in sf6_combo_table_v3:<slug>), so removing the
  trial (untag/delete) and re-adding it later restores the REC data.
  Wrapper keeps a notation+control snapshot: editing the combo command
  or control invalidates it (same rule as edit-after-merge above);
  formatting-only edits keep it (canonical notation compare). Unknown
  combo fields survive combo save/JSON import (spread + export all
  keys in combos-calc); XLSX sheet export has no column for it.*/
const RECORDED_FIELD = '_recordedTrial';
function recordedWrapperOf(c) { const w = c && c[RECORDED_FIELD]; return (w && typeof w === 'object' && w.payload && w.payload.schema === 'sf6.custom-trial.v1') ? w : null }
function recordedStaleForCombo(c) { const w = recordedWrapperOf(c); return !!w && (canonTrialNotation(c.command) !== canonTrialNotation(w.notation) || !controlCompat(canonControl(w.control) || inferControl(w.notation) || 'classic', comboControlOf(c))) }
function recordedWrapperFor(e, notation) { return { notation: notation || e.comboNotation || e.notation, control: trialControlOf(e), opponent: e.opponent || '', level: trialLevel(e), title: e.title || '', filename: e.filename || '', ...(e.origin ? { origin: JSON.parse(JSON.stringify(e.origin)) } : {}), payload: JSON.parse(JSON.stringify(e.payload)) } }
function findComboRowForTrial(e) {
  const table = comboTableForChar(e.char); if (!table) return null;
  const combo = table.data.combos.find(c => c && e.comboId && c._id === e.comboId) || table.data.combos.find(c => c && canonTrialNotation(c.command) === canonTrialNotation(e.notation) && controlCompat(comboControlOf(c), trialControlOf(e)));
  return combo ? { table, combo } : null;
}
function persistRecordedToCombo(e) {
  if (!isCapturedTrial(e)) return false;
  const hit = findComboRowForTrial(e); if (!hit) return false;
  /*Never bless a stale payload under an edited command.*/
  if (canonTrialNotation(hit.combo.command) !== canonTrialNotation(e.comboNotation || e.notation)) return false;
  hit.combo[RECORDED_FIELD] = recordedWrapperFor(e, hit.combo.command);
  localStorage.setItem(hit.table.key, JSON.stringify(hit.table.data));
  if (hit.combo._id) e.comboId = hit.combo._id;
  return true;
}
function restoreRecordedFromCombo(e, c) {
  const w = recordedWrapperOf(c);
  if (!w || recordedStaleForCombo(c) || isCapturedTrial(e)) return false;
  e.payload = collapseTrialPayload(JSON.parse(JSON.stringify(w.payload)));
  if (w.title) { e.title = w.title; e.payload.title = w.title }
  e.level = Number.isFinite(parseInt(w.level, 10)) ? parseInt(w.level, 10) : trialLevel(e);
  e.payload.level = e.level;
  if (w.opponent) e.opponent = w.opponent;
  if (w.filename) e.filename = w.filename;
  if (w.origin) e.origin = JSON.parse(JSON.stringify(w.origin));
  e.notationOnly = false; e.captured = true;
  return true;
}
function mergeTargetFor(incoming) {
  if (!isCapturedTrial(incoming) || !incoming.notation) return null;
  return data.entries.find(x => x.kind === 'trial' && x.id !== incoming.id && canonCharName(x.char) === canonCharName(incoming.char)
    && controlCompat(trialControlOf(x), trialControlOf(incoming))
    && canonTrialNotation(x.notation) === canonTrialNotation(incoming.notation)
    && !isCapturedTrial(x) && (x.notationOnly || !x.payload || x.source === 'combo-list-tag')) || null;
}
function mergeCapturedInto(target, incoming) {
  const payload = collapseTrialPayload(JSON.parse(JSON.stringify(incoming.payload)));
  payload.title = target.title || payload.title;
  payload.level = trialLevel(target);
  const tc = canonControl(target.control);
  if (tc === 'classic' || tc === 'modern') payload.control = tc;
  target.payload = payload;
  target.notationOnly = false;
  target.captured = true;
  if (incoming.origin) target.origin = incoming.origin;
  if (incoming.filename) target.filename = incoming.filename;
  persistRecordedToCombo(target);
  return target;
}
/*Queue/bundle absorption: merge captured into matching notation trial,
  else append (id duplicates skipped). Returns true if entries changed.*/
function absorbEntry(e) {
  if (!e || data.entries.some(x => x.id && x.id === e.id)) return false;
  const target = mergeTargetFor(e);
  if (target) { mergeCapturedInto(target, e); return true }
  if (isCapturedTrial(e)) { e.captured = true; persistRecordedToCombo(e) }
  if (e.kind === 'drill' && !e.setId) e.setId = PARKED_SET_ID;
  data.entries.push(e);
  return true;
}
function absorbQueue() {
  let changed = false;
  try {
    const q = JSON.parse(localStorage.getItem(QUEUE) || '[]');
    if (q.length) { for (const e of q) changed = absorbEntry(e) || changed; localStorage.removeItem(QUEUE) }
  } catch { }
  if (changed) save(data);
  return changed;
}
/*Import preview marking: captured file matching a notation trial is a
  merge (checked by default), not a duplicate.*/
function markPreview(e) {
  const target = mergeTargetFor(e);
  e.merge = !!target;
  e.mergeTargetId = target ? target.id : '';
  e.dup = !target && isDup(e);
  return e;
}

/*ModSuite opponent: numeric fighter_id (recording rec_20261222_164628:
  Yasmine fighter_id 33, opponent 1 = Ryu). IDs from ModSuite _labels
  fighter_id per character; modsuite_labels.json carries no fighter_id.*/
const FIGHTER_ID = { Ryu: 1, Luke: 2, Kimberly: 3, 'Chun-Li': 4, Manon: 5, Zangief: 6, JP: 7, Dhalsim: 8, Cammy: 9, Ken: 10, 'Dee Jay': 11, Lily: 12, 'A.K.I.': 13, Rashid: 14, Blanka: 15, Juri: 16, Marisa: 17, Guile: 18, Ed: 19, 'E. Honda': 20, Jamie: 21, Akuma: 22, Gouki: 22, Sagat: 25, 'M. Bison': 26, Vega: 26, Terry: 27, Mai: 28, Elena: 29, 'C. Viper': 30, Alex: 31, Ingrid: 32, Yasmine: 33, Yasmin: 33, Arjun: 34 };
function fighterIdOf(v) {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  if (!v || typeof v !== 'string') return null;
  if (FIGHTER_ID[v]) return FIGHTER_ID[v];
  const key = v.replace(/[\s.\-]/g, '').toLowerCase();
  for (const [name, id] of Object.entries(FIGHTER_ID)) if (name.replace(/[\s.\-]/g, '').toLowerCase() === key) return id;
  return null;
}
function fighterNameOf(v) { const id = fighterIdOf(v); if (!id) return ''; return ALL_CHARS.find(c => FIGHTER_ID[c] === id) || '' }
/*Trial opponent: explicit picker/import/replay choice wins. Auto rules
  (takebe 2026-12-22): Zangief-specific combo -> Zangief (more specific),
  Big/デカキャラ tag -> Marisa. Zangief specificity is read from explicit
  tag/title/notes text only (no Zangief tag in catalog).*/
function autoOpponentOf(e) {
  if (!e || e.kind !== 'trial') return '';
  /*Combo-list Opp Character field vs_character (対応キャラ): values are
    ザンギエフ / デカキャラのみ / デカキャラ以外 / '' (normalizeVsCharacterValue).
    This is the source of truth; Big tag and explicit text are fallbacks.*/
  const vs = String(e.comboVsCharacter || '');
  if (vs === 'ザンギエフ' || /^zangief$/i.test(vs)) return 'Zangief';
  if (vs === 'デカキャラのみ' || /^big(_only)?$/i.test(vs)) return 'Marisa';
  if (vs === 'デカキャラ以外' || /^non[-_ ]?big$/i.test(vs)) return '';
  const tags = [...(e.tags || []), ...(e.comboTags || [])];
  const text = [e.title, e.comboNotes, e.notes, tags.join(' ')].filter(Boolean).join(' ');
  if (/zangief|ザンギエフ/i.test(text)) return 'Zangief';
  if (tags.includes('Big') || tags.includes('デカキャラ')) return 'Marisa';
  return '';
}
/*Default opponent is Ryu (takebe 2026-12-22): unset trial shows vs Ryu
  and exports opponent 1; auto Big/Zangief and explicit choice override.*/
function effectiveOpponentOf(e) { return (e && e.opponent) || autoOpponentOf(e) || (e && e.kind === 'trial' ? 'Ryu' : '') }
/*Chip label: auto Big (デカキャラのみ/Big tag) reads vs Big / vs デカキャラ,
  not vs Marisa — Marisa is only the export dummy. Explicit Marisa picker
  choice (e.opponent) keeps vs Marisa. Export fighter_id unchanged.*/
function opponentLabelOf(e) { const opp = effectiveOpponentOf(e); if (e && !e.opponent && opp === 'Marisa') return lang === 'jp' ? 'デカキャラ' : 'Big'; return opp }
const ICON = 'assets/images/icons/';
const DIR_ICON = { '1': 'key-dl', '2': 'key-d', '3': 'key-dr', '4': 'key-l', '5': 'key-nutral', '6': 'key-r', '7': 'key-ul', '8': 'key-u', '9': 'key-ur' };
function btnIcon(b) { const m = { LP: 'icon_punch_l', MP: 'icon_punch_m', HP: 'icon_punch_h', LK: 'icon_kick_l', MK: 'icon_kick_m', HK: 'icon_kick_h', L: 'modern_l', M: 'modern_m', H: 'modern_h', SP: 'modern_sp', DI: 'modern_dl', DR: 'modern_dr', CR: 'modern_cr', PP: 'modern_pp', DP: 'modern_dp', P: 'icon_punch', K: 'icon_kick' }; const f = m[b]; return f ? `<img src="${ICON}${f}.png" alt="${b}" title="${b}">` : esc(b) }
function notationIcons(s) {
  /*Stored notation is the combo command verbatim; extensions often arrive
    with xx already blanked upstream ("236PP > > 6P") or as a follow-up step
    ("> >6+P" from trial-file steps). Collapse consecutive separators (with
    optional xx between) into the blocky extension arrow (arrow_3, the
    combo-list "-" icon), not "> >" + gap.*/
  const src = String(s || '')
    .replace(/(?:\s*>\s*(?:xxx?\s*)?){2,}/gi, ' >> ')
    .replace(/\s*>\s*xxx?\b\s*/gi, ' >> ')
    .replace(/\bxxx?\s*>\s*/gi, ' >> ');
  return src.split(/(\s*>>\s*|\s*xxx?\s+|\s*>\s*|\s+-\s+)/i).map(part => {
    if (!part.trim()) return '';
    if (/>>/.test(part)) return `<span class="notation-icons" title="extension / cancel"><img src="${ICON}arrow_3.png" alt="-"></span>`;
    if (/^\s*xxx?\s+$/i.test(part)) return `<span class="notation-icons" title="extension / cancel"><img src="${ICON}arrow_3.png" alt="-"></span>`;
    if (/>/.test(part)) return `<span class="notation-icons"><img src="${ICON}arrow_single.png" alt=">"></span>`;
    if (/-/.test(part)) return `<span class="notation-icons"><img src="${ICON}arrow_3.png" alt="-"></span>`;
    let t = part.trim().replace(/\+/g, ''), h = '';
    /*Drive-system words (combo-list tokens DR/CR, replay RAW DR/DRC,
      Parry/PP Perfect Parry): render as their icons, not letter soup.*/
    if (/^(?:drive\s*)?parry$/i.test(t)) return `<span class="notation-icons" title="Parry">${btnIcon('DP')}</span>`;
    if (/^(?:perfect|just)\s*parry$|^JP$/i.test(t)) return `<span class="notation-icons" title="Perfect Parry">${btnIcon('PP')}</span>`;
    if (/^raw\s*dr$|^drive\s*rush$|^DR$/i.test(t)) return `<span class="notation-icons" title="Raw Drive Rush">${btnIcon('DR')}</span>`;
    if (/^DRC$|^CR$|^(?:drive\s*rush\s*)?cancel(?:\s*drive\s*rush)?$/i.test(t)) return `<span class="notation-icons" title="Drive Rush Cancel">${btnIcon('CR')}</span>`;
    const od = t.match(/^OD\s*(.+)$/i) || t.match(/^(.+?)\s*\(OD\)$/i);
    if (od) { h += '<span title="Overdrive">OD</span>'; t = od[1].trim() }
    /*Combo-list canonical jump form is "Jump HP" (jump.png icon, combos-tree
      tokenRegex); also accept j.HP / J.HP / Jump P variants.*/
    const jump = t.match(/^(?:jump\s*|j\.?\s*)(?=(?:LP|MP|HP|LK|MK|HK|PP|KK|SP|L|M|H|P|K)\b)/i) || t.match(/^jump$/i);
    if (jump) { h += `<img src="${ICON}jump.png" alt="Jump" title="Jump">`; t = t.slice(jump[0].length) }
    const motion = t.match(/^([1-9]{2,})/); if (motion) { for (const d of motion[1]) h += `<img src="${ICON}${DIR_ICON[d]}.png" alt="${d}">`; t = t.slice(motion[1].length) }
    else { const d = t.match(/^([1-9])/); if (d) { if (d[1] !== '5') h += `<img src="${ICON}${DIR_ICON[d[1]]}.png" alt="${d[1]}">`; t = t.slice(1) } }
    while (t) {
      const m = t.match(/^(LP|MP|HP|LK|MK|HK|SP|DI|DR|CR|DP|PP|KK|L|M|H|P|K)/); if (!m) { h += esc(t); break }
      /*PP/KK after a motion = OD two-button: generic Punch+Punch /
        Kick+Kick icons (icon_punch/icon_kick, as combo list P/K), not a
        specific LP+HP / LK+HK pair. Standalone PP above is Perfect Parry.*/
      if (m[1] === 'KK') { h += btnIcon('K') + btnIcon('K') } else if (m[1] === 'PP' && h) { h += btnIcon('P') + btnIcon('P') } else h += btnIcon(m[1]); t = t.slice(m[1].length)
    }
    return `<span class="notation-icons" title="${esc(part.trim())}">${h || esc(part)}</span>`;
  }).join(' ')
}

const SVG = {
  exp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m0 0 4 4m-4-4-4 4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
  add: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  del: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13"/></svg>'
};
function charThumb(name) {
  const order = ['ryu', 'luke', 'jamie', 'chunli', 'guile', 'kimberly', 'juri', 'ken', 'blanka', 'dhalsim', 'ehonda', 'jp', 'marisa', 'manon', 'deejay', 'zangief', 'lily', 'cammy', 'rashid', 'aki', 'ed', 'gouki_akuma', 'vega_mbison', 'terry', 'mai', 'elena', 'sagat', 'cviper', 'ingrid', 'yasmine', 'arjun', 'tifa'];
  const special = { gouki_akuma: 22, vega_mbison: 23, alex: 29, jp: 15, deejay: 12, marisa: 14, manon: 13, ingrid: 30, yasmine: 31, arjun: 32, tifa: 33 };
  const alias = { 'chun_li': 'chunli', 'e_honda': 'ehonda', 'deejay': 'deejay', 'dee_jay': 'deejay', 'm_bison': 'vega_mbison', 'akuma': 'gouki_akuma', 'gouki': 'gouki_akuma', 'c_viper': 'cviper', 'a_k_i': 'aki' };
  let s = alias[slug(name)] || slug(name); const n = special[s] || order.indexOf(s) + 1;
  return n ? `assets/images/characters/select_character${n}_over.png` : '';
}
/*Trial difficulty: entry.level mirrors payload.level. Notation-only
  trials have no payload (export builds one), so entry.level is what
  notationTrial exports; real payloads keep payload.level in sync.*/
function trialLevel(e) { const n = parseInt(e.level ?? (e.payload && e.payload.level) ?? 0, 10); return Number.isFinite(n) && n >= 0 ? n : 0 }
function setTrialLevel(e, lv) { e.level = lv; if (e.payload && typeof e.payload === 'object' && !Array.isArray(e.payload)) e.payload.level = lv; persistRecordedToCombo(e) }
const entryControl = e => trialControlOf(e);
/*Move entries (multi-select drag / context-menu difficulty) to a
  position: before/after beforeId card, or bottom of the level section
  (after its last same char/control trial) when beforeId is null.
  level != null also sets difficulty on moved trials. Undoable.*/
function moveEntries(ids, level, beforeId, after, setId) {
  const idSet = new Set(ids); if (!idSet.size || (beforeId && idSet.has(beforeId))) return false;
  const moving = data.entries.filter(x => idSet.has(x.id)); if (!moving.length) return false;
  const rest = data.entries.filter(x => !idSet.has(x.id));
  let idx;
  if (beforeId) { idx = rest.findIndex(x => x.id === beforeId); if (idx < 0) return false; if (after) idx++ }
  else if (setId != null) { idx = rest.length; rest.forEach((x, i) => { if (x.kind === 'drill' && x.setId === setId) idx = i + 1 }) }
  else if (level != null) { idx = rest.length; const m0 = moving[0]; rest.forEach((x, i) => { if (x.kind === 'trial' && trialLevel(x) === level && x.char === m0.char && entryControl(x) === entryControl(m0)) idx = i + 1 }) }
  else idx = rest.length;
  const before = trainSnapshot();
  if (level != null) moving.forEach(x => { if (x.kind === 'trial') setTrialLevel(x, level) });
  if (setId != null) moving.forEach(x => { if (x.kind === 'drill') x.setId = setId });
  data.entries = [...rest.slice(0, idx), ...moving, ...rest.slice(idx)];
  if (trainSnapshot() === before) return false;
  trainUndo.push(before); trainRedo = []; save(data); render(); return true;
}
/*Compact imported-drill summary: payload timeline is raw dummy inputs
  ("15f : 7", "38f : 5", "5f : 5 + HP" ...). Card shows button presses
  and direction changes as icons only; neutral waits collapse into the
  total-frame chip, repeats group xN, long sequences cap with +N more.
  Full timeline stays in payload/export and in the title tooltip.*/
function drillTimelineOf(e) { const slot = drillSlotsOf(e)[0]; if (slot) return slot.timeline; const m = String(e.notation || '').match(/\d+\s*f\s*:[^]*?(?=\s+\d+\s*f\s*:|$)/g); return m && m.length > 2 ? m.map(x => x.trim()) : null }
function drillSummary(e) {
  const tl = drillTimelineOf(e); if (!tl) return null;
  let total = 0, pendingDir = ''; const events = [];
  const btnOf = ev => String(ev).replace(/^[1-9]/, '');
  const push = ev => { const prev = events[events.length - 1]; if (ev && prev !== ev && !(btnOf(ev) && btnOf(ev) === btnOf(prev))) events.push(ev) };
  for (const line of tl) {
    const m = String(line).match(/^(\d+)\s*f\s*:\s*(.+)$/); if (!m) continue;
    total += +m[1];
    const parts = m[2].split('+').map(x => x.trim()).filter(Boolean);
    const dir = /^[1-9]$/.test(parts[0] || '') ? parts.shift() : '';
    const btns = parts.filter(x => /^[A-Z]{1,3}$/.test(x));
    if (btns.length) {
      /*Keep first meaningful direction before the button (charge/motion
        hint); direction wiggle between buttons is raw noise.*/
      if (pendingDir && !(dir && dir !== '5')) push(pendingDir);
      push((dir && dir !== '5' ? dir : '') + btns.join(''));
      pendingDir = '';
    } else if (dir && dir !== '5' && !pendingDir) pendingDir = dir;
  }
  if (pendingDir) push(pendingDir);
  if (!events.length) return null;
  /*Consecutive repeats (4,4,4 / HK,HK) collapse to one, no xN:
    repeated raw taps are noise, distinct sequences stay.*/
  return { groups: events.map(tok => ({ tok, n: 1 })), total, full: tl.join('  ') };
}
function drillSummaryHtml(e) {
  const sum = drillSummary(e); if (!sum) return '';
  const CAP = 14, shown = sum.groups.slice(0, CAP), rest = sum.groups.length - shown.length;
  const seq = shown.map(g => notationIcons(g.tok)).join(`<span class="notation-icons"><img src="${ICON}arrow_single.png" alt=">"></span>`);
  return `<span class="train-drill-seq" title="${esc(sum.full)} (Σ${sum.total}f)">${seq}${rest ? `<span class="train-drill-more">… +${rest}</span>` : ''}</span>`;
}
function card(e, sectionIndex) {
  const chip = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 16; return `<span class="combo-tag-chip tagmod-${h}">${s}</span>` };
  const title = String(e.title || '').toLowerCase().startsWith(String(e.char || '').toLowerCase() + ' ') ? String(e.title).slice(String(e.char).length + 1) : e.title;
  /*Left colored block only, no portrait image (takebe 2026-12-22):
    block color = trial difficulty / drill type.*/
  const stripClass = e.kind === 'trial'
    ? 'train-strip-lv' + Math.min(2, trialLevel(e))
    : 'train-strip-' + (((e.tags || []).find(k => DRILL_TAGS.some(d => d.en === k)) || 'neutral').toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  const drillOpp = e.kind !== 'trial' ? cleanCharName(e.opponent || e.char || '') : '';
  return `<article class="entry train-card${e.satisfied ? ' training-done' : ''}${selected.has(e.id) ? ' selected' : ''}" data-id="${esc(e.id)}" draggable="true">
   <div class="train-color-block ${stripClass}" aria-hidden="true"></div><div class="train-main"><div class="train-title">${Number.isFinite(sectionIndex) ? `<span class="train-no">No.${sectionIndex + 1}</span>` : ''}<span class="train-title-text" title="Rename">${esc(title)}</span>${e.payload && e.payload.recorded && e.payload.recorded.damage ? `<span class="train-dmg">DMG ${e.payload.recorded.damage}</span>` : ''}${e.payload && e.payload.recorded ? `<span class="train-dmg">D${e.payload.recorded.drive_bars ?? ((e.notation.match(/DRC/g) || []).length * 3 + (e.notation.match(/RAW DR/g) || []).length + (e.notation.match(/OD/g) || []).length * 2)}</span>` : ''}${e.notationOnly ? chip(t('notationOnly')) : isCapturedTrial(e) ? chip(t('captured')) : ''}${e.kind === 'trial' ? `<button type="button" class="train-opp${e.opponent ? ' explicit' : autoOpponentOf(e) ? ' auto' : ''}" title="${lang === 'jp' ? '相手：クリックで変更' : 'Opponent: click to change'}${!e.opponent && autoOpponentOf(e) ? (lang === 'jp' ? '（自動）' : ' (auto)') : ''}">vs ${esc(opponentLabelOf(e))}</button>` : drillOpp ? `<span class="train-drill-opp" title="${lang === 'jp' ? '相手' : 'Opponent'}">vs ${esc(drillOpp)}</span>` : ''}<span class="train-sat-group"><button type="button" class="fav-btn${e.favorite ? ' on' : ''}" title="Favorite" aria-label="Favorite"><svg viewBox="0 0 24 24" width="18" height="18" fill="${e.favorite ? '#f5c518' : '#cbd5e1'}" stroke="${e.favorite ? '#f5c518' : '#cbd5e1'}" stroke-width="1.8"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9 6.6 19.8l1.1-6.1L3.2 9.4l6.1-.8z"/></svg></button><button type="button" class="lock-btn${e.locked ? ' on' : ''}" title="Lock (protected from delete)" aria-label="Lock"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#cbd5e1" stroke-width="2"><rect x="5" y="11" width="14" height="9" rx="2" fill="#cbd5e1" stroke="none"/>${e.locked ? '<path d="M8 11V8a4 4 0 0 1 8 0v3"/>' : '<path d="M8 11V8a4 4 0 0 1 7.5-2"/>'}</svg></button><button type="button" class="sat-btn${e.satisfied ? ' on' : ''}" title="${t('done')}" aria-label="${t('done')}"><svg viewBox="0 0 24 24" width="18" height="18" fill="#cbd5e1"><path d="M18 4h3a1 1 0 0 1 1 1c0 3.31-2.69 6-6 6h-.36A6.99 6.99 0 0 1 13 15.92V18h3a1 1 0 0 1 1 1v1H7v-1a1 1 0 0 1 1-1h3v-2.08A6.99 6.99 0 0 1 8.36 11H8a6 6 0 0 1-6-6 1 1 0 0 1 1-1h3V3h12v1zM6 6H4.01A4 4 0 0 0 8 10V6H6zm12 0h-2v4a4 4 0 0 0 3.99-4H18z"/></svg></button></span></div>
   <div class="train-notation">${e.kind === 'drill' ? (drillSummaryHtml(e) || notationIcons(e.notation)) : notationIcons(e.notation)}</div>
   <div class="train-meta">${e.origin ? `<a class="train-origin" href="replay.html">▶ ${esc(e.origin.replay)} f${esc(e.origin.frame)}</a>` : `<span class="train-origin train-origin-none">${lang === 'jp' ? 'リプレイなし' : 'NO REPLAY'}</span>`}${e.kind === 'trial' && e.payload && e.payload.dummy_counter === 'punish' && !(e.tags || []).includes('PC') ? renderTagChip('PC', false) : e.kind === 'trial' && e.payload && e.payload.dummy_counter === 'counter' && !(e.tags || []).includes('C') ? renderTagChip('C', false) : ''}${(e.tags || []).map(k => renderTagChip(k, false)).join('')}<button type="button" class="tag-add" title="Add tag">+ tag</button></div></div>
   <div class="train-actions"><button type="button" class="icon-btn exp" title="${t('exp')}" aria-label="${t('exp')}">${SVG.exp}</button>${e.kind === 'trial' ? (inComboList(e) ? `<button type="button" class="icon-btn add-combo in" disabled title="${lang === 'jp' ? 'コンボリストに登録済み' : 'In combo list'}" aria-label="${lang === 'jp' ? 'コンボリストに登録済み' : 'In combo list'}">✓</button>` : `<button type="button" class="icon-btn add-combo" title="${t('addCombo')}" aria-label="${t('addCombo')}">${SVG.add}</button>`) : ''}<button type="button" class="icon-btn del" title="${t('del')}" aria-label="${t('del')}">${SVG.del}</button></div></article>`;
}

function renderDetail(list) {
  const e = list.find(x => x.id === detailId) || list[0]; const box = $('entry-detail'); if (!box) return;
  if (!e) { box.innerHTML = '<div class="train-empty"><strong>' + (lang === 'jp' ? '未選択' : 'NOTHING SELECTED') + '</strong><span>' + (lang === 'jp' ? '項目を選んでください' : 'Select an entry.') + '</span></div>'; return }
  detailId = e.id; if (ev.target.classList.contains('train-title-text')) { const inp = document.createElement('input'); inp.className = 'train-title-input'; inp.value = e.title; ev.target.replaceWith(inp); inp.focus(); inp.select(); const commit = () => { const v = inp.value.trim(); if (v) { e.title = v; if (e.payload && typeof e.payload === 'object' && !Array.isArray(e.payload)) e.payload.title = v; persistRecordedToCombo(e); save(data) } render() }; inp.onblur = commit; inp.onkeydown = k => { if (k.key === 'Enter') inp.blur(); if (k.key === 'Escape') { inp.value = e.title; inp.blur() } }; return } const p = e.payload || {}; const thumb = charThumb(e.char);
  const rows = [];
  const row = (k, v) => { if (v !== undefined && v !== null && v !== '') rows.push(`<dt>${k}</dt><dd>${v}</dd>`) };
  row(lang === 'jp' ? '種類' : 'Kind', esc(e.kind));
  row(lang === 'jp' ? '出典' : 'Origin', e.origin ? `<a href="replay.html">▶ ${esc(e.origin.replay)} f${esc(e.origin.frame)}</a>` : '');
  row(lang === 'jp' ? 'カウンター' : 'Counter', esc(p.dummy_counter || ''));
  row('Drive / SA', p.gauges ? esc(p.gauges.dg_stock) + ' / ' + esc(p.gauges.sa_stock) : '');
  row(lang === 'jp' ? '開始位置' : 'Start', p.start ? esc(p.start.p1) + ' / ' + esc(p.start.p2) : '');
  row(lang === 'jp' ? 'ファイル' : 'File', esc(e.filename || ''));
  row(lang === 'jp' ? '状態' : 'Status', e.satisfied ? (lang === 'jp' ? '達成' : 'Satisfied') : (lang === 'jp' ? '未達成' : 'Not satisfied'));
  box.innerHTML = `<div class="train-detail-char">${thumb ? `<img src="${thumb}" alt="">` : ''}<div><small>${esc(e.kind).toUpperCase()}</small><strong>${esc(e.char)}</strong></div></div>  <h3>${esc(e.title)}</h3>
  <div class="train-detail-notation">${notationIcons(e.notation)}<div class="train-detail-text">${esc(e.notation)}</div></div>
  <dl>${rows.join('')}</dl>
  <div class="train-detail-actions"><button type="button" class="detail-exp">${t('exp')}</button>${e.kind === 'trial' ? `<button type="button" class="detail-add">${t('addCombo')}</button>` : ''}<button type="button" class="detail-del danger">${t('del')}</button></div>`;
  box.querySelector('.detail-exp').onclick = () => download(e.filename || (e.char + '_' + e.kind + '.json'), e.payload || notationTrial(e), e.char, e);
  const add = box.querySelector('.detail-add'); if (add) add.onclick = () => addToComboList(e); box.querySelector('.detail-del').onclick = () => { removeEntries([e]); detailId = ''; save(data); render() };
}

function detailCell(e) {
  const p = e.payload || {}; const rows = [];
  const row = (k, v) => { if (v !== undefined && v !== null && v !== '') rows.push(`<dt>${k}</dt><dd>${v}</dd>`) };
  row('Counter', esc(p.dummy_counter || ''));
  row('Drive / SA', p.gauges ? esc(p.gauges.dg_stock) + ' / ' + esc(p.gauges.sa_stock) : '');
  row('Start', p.start ? esc(p.start.p1) + ' / ' + esc(p.start.p2) : '');
  row('Origin', e.origin ? esc(e.origin.replay) + ' f' + esc(e.origin.frame) : '');
  row('File', esc(e.filename || ''));
  return `<article class="train-detail-cell"><h3>${esc(e.char)} — ${esc(e.title)}</h3><div class="train-notation">${notationIcons(e.notation)}</div><dl>${rows.join('')}</dl></article>`;
}

function render() {

  const L = lang === 'jp' ? { character: 'キャラクター', search: '検索', hide: '達成済みを隠す', import: '読み込み', bundle: '一括', selected: '件選択中' } : { character: 'CHARACTER', search: 'SEARCH', hide: 'Hide satisfied', import: 'IMPORT', bundle: 'BUNDLE', selected: 'selected' };
  document.querySelectorAll('[data-label]').forEach(el => { if (L[el.dataset.label]) el.textContent = L[el.dataset.label] });
  document.querySelectorAll('.lang-btn').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
  const chars = [...new Set(data.entries.map(e => e.char).filter(Boolean))].sort();
  const ci = $('trainCharImg'); if (ci) { ci.src = charFilter ? charThumb(charFilter) : 'assets/images/characters/select_character_random_over.png'; ci.alt = charFilter || 'Select Character' } const cn = $('charName'); if (cn) cn.textContent = charFilter || 'ALL';
  const ti = $('trialCharImg'); if (ti) ti.src = trialChar ? charThumb(trialChar) : 'assets/images/characters/select_character_random_over.png'; const di = $('drillCharImg'); if (di) di.src = drillChar ? charThumb(drillChar) : 'assets/images/characters/select_character_random_over.png';
  const hide = $('hide-done')?.checked;
  const tq = ($('trial-search')?.value || '').toLowerCase(), dq = ($('drill-search')?.value || '').toLowerCase();
  const base = data.entries.filter(e => !hide || !e.satisfied);
  const trials = !trialChar ? [] : base.filter(e => e.kind === 'trial' && e.char === trialChar && controlCompat(trialControlOf(e), trialControl) && (!tq || (e.title + e.char + e.notation).toLowerCase().includes(tq)));
  filteredTrials = trials; const drills = !drillChar ? [] : base.filter(e => e.kind !== 'trial' && (e.opponent || e.char) === drillChar && (!dq || (e.title + e.char + (e.opponent || '') + e.notation).toLowerCase().includes(dq)));
  filteredDrills = drills; $('trial-count').textContent = trials.length; $('drill-count').textContent = drills.length;
  const noMap = new Map(), noCount = {}; data.entries.forEach(e => { if (e.kind === 'trial' && e.char === trialChar && controlCompat(entryControl(e), trialControl)) { const lv = trialLevel(e); noCount[lv] = (noCount[lv] || 0) + 1; noMap.set(e.id, noCount[lv] - 1) } });
  const lvGroups = { 0: [], 1: [], 2: [] }; trials.forEach(e => { const lv = trialLevel(e); (lvGroups[lv] = lvGroups[lv] || []).push(e) });
  $('entries-trial').innerHTML = (trials.length ? Object.keys(lvGroups) : []).sort((a, b) => a - b).map(lv => `<details class="train-level" data-level="${lv}" ${collapsedLevels.has(String(lv)) ? '' : 'open'}><summary>${(lang === 'jp' ? ['初級', '中級', '上級'] : ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'])[lv] || ('LEVEL ' + lv)} <span class="train-count">${lvGroups[lv].length}</span></summary><div class="train-level-list">${lvGroups[lv].map(e => card(e, noMap.get(e.id))).join('')}</div></details>`).join('') || (!trialChar ? '<div class="train-empty"><strong>' + (lang === 'jp' ? 'キャラクターを選択するとコンボトライアルを表示します。' : 'Select a character to load combo trials.') + '</strong></div>' : '<div class="train-empty"><strong>' + (lang === 'jp' ? 'コンボトライアルなし' : 'NO COMBO TRIALS') + '</strong><span>' + (lang === 'jp' ? 'リプレイ・コンボリスト（トライアルタグ）から保存、またはファイルを読み込んでください' : 'Save from a replay, tag a combo as Combo Trial, or import trial files.') + '</span></div>');
  document.querySelectorAll('.train-level').forEach(d => d.addEventListener('toggle', () => { d.open ? collapsedLevels.delete(d.dataset.level) : collapsedLevels.add(d.dataset.level) }));
  ensureDrillSets();
  /*Drills are character-specific like trials: no ALL view, empty state
    until an opponent character is picked (remembered '' = none, so a
    saved ALL migrates to none). Sets stay global (setId only, no char);
    within the selected character every set renders, even empty under
    search, as a drag-drop target. Parked only when drills exist.*/
  const setGroups = data.drillSets.map(set => ({ set, all: data.entries.filter(e => e.kind === 'drill' && e.setId === set.id), mine: setDrillsForChar(set.id, drillChar), shown: drills.filter(e => e.setId === set.id) })).map(g => ({ ...g, noMap: new Map(g.mine.map((e, i) => [e.id, i])) })).filter(g => g.set.id !== PARKED_SET_ID || g.all.length || data.entries.some(e => e.kind === 'drill'));
  $('entries-drill').innerHTML = !drillChar ? '<div class="train-empty"><strong>' + (lang === 'jp' ? '相手キャラクターを選択するとドリルを表示します。' : 'Select an opponent character to load drills.') + '</strong></div>' : (setGroups.map(({ set, mine, shown, noMap }) => `<details class="train-drillset" data-set="${esc(set.id)}" ${collapsedSets.has(set.id) ? '' : 'open'}><summary><span class="train-set-name">${esc(drillSetName(set))}</span> <span class="train-count">${mine.length}/30</span><span class="train-set-actions"><button type="button" class="icon-btn set-exp" data-set="${esc(set.id)}"${mine.length ? '' : ' aria-disabled="true"'} title="${mine.length ? (lang === 'jp' ? drillChar + 'のドリルを書き出し' : 'Export ' + drillChar + ' drills in this set') : (lang === 'jp' ? 'このセットに' + drillChar + 'のドリルがありません' : 'No ' + drillChar + ' drills in this set')}" aria-label="${lang === 'jp' ? 'セットを書き出し' : 'Export set'}">${SVG.exp}</button>${set.id !== PARKED_SET_ID ? `<button type="button" class="icon-btn set-rename" data-set="${esc(set.id)}" title="${lang === 'jp' ? '名前変更' : 'Rename set'}" aria-label="${lang === 'jp' ? '名前変更' : 'Rename set'}">✎</button><button type="button" class="icon-btn set-del" data-set="${esc(set.id)}" title="${lang === 'jp' ? 'セットと中のドリルを削除' : 'Delete set and its drills'}" aria-label="${lang === 'jp' ? 'セット削除' : 'Delete set'}">${SVG.del}</button>` : ''}</span></summary><div class="train-set-list">${shown.map(e => card(e, noMap.get(e.id))).join('')}</div></details>`).join('') || '<div class="train-empty"><strong>' + (lang === 'jp' ? 'ドリルなし' : 'NO DRILLS') + '</strong><span>' + (lang === 'jp' ? '空振り・割り込みから保存、またはファイルを読み込んでください' : 'Save from whiffs / gaps, or import drill files.') + '</span></div>');
  document.querySelectorAll('.train-drillset').forEach(d => d.addEventListener('toggle', () => { d.open ? collapsedSets.delete(d.dataset.set) : collapsedSets.add(d.dataset.set) }));
  const pv = $('preview'); pv.hidden = !preview.length;
  $('preview-list').innerHTML = preview.map((e, i) => `<label class="train-preview-row"><input type="checkbox" class="pv" data-i="${i}" ${e.dup ? '' : 'checked'}><span>${esc(e.kind)} · ${esc(e.char)} · ${esc(e.title)} ${e.setName ? ' · ' + esc(e.setName) : ''} ${e.merge ? '(' + t('merge') + ')' : e.dup ? '(' + t('dup') + ')' : ''}</span></label>`).join('');
  const add = $('add-selected'); add.hidden = !preview.length; add.textContent = t('add') + (preview.length ? ' (' + preview.length + ')' : '');
  add.onclick = () => { document.querySelectorAll('.pv:checked').forEach(c => { const e = preview[+c.dataset.i]; const target = e.merge ? data.entries.find(x => x.id === e.mergeTargetId && !isCapturedTrial(x)) || mergeTargetFor(e) : null; if (target) mergeCapturedInto(target, e); else if (e.merge && isCapturedTrial(e) && data.entries.some(x => x.kind === 'trial' && canonCharName(x.char) === canonCharName(e.char) && canonTrialNotation(x.notation) === canonTrialNotation(e.notation) && isCapturedTrial(x))) { /*second captured copy in same import: duplicate, skip*/ } else { e.id = e.id || ('t' + Date.now() + Math.random().toString(36).slice(2, 7)); if (isCapturedTrial(e)) e.captured = true; delete e.dup; delete e.merge; delete e.mergeTargetId; if (e.kind === 'drill') e.setId = e.setName ? findOrCreateDrillSet(e.setName).id : PARKED_SET_ID; delete e.setName; data.entries.push(e); persistRecordedToCombo(e) } }); preview = []; save(data); render() };
  { const alive = new Set(data.entries.map(e => e.id));[...selected].forEach(id => { if (!alive.has(id)) selected.delete(id) }); if (lastClickedId && !alive.has(lastClickedId)) lastClickedId = '' }
}
document.querySelector('.train-columns').onclick = ev => {
  const setBtn = ev.target.closest('.set-exp, .set-rename, .set-del');
  if (setBtn) {
    ev.preventDefault(); ev.stopPropagation();
    ensureDrillSets();
    const set = data.drillSets.find(x => x.id === setBtn.dataset.set); if (!set) return;
    if (setBtn.classList.contains('set-exp')) { const mine = setDrillsForChar(set.id, drillChar); if (!mine.length) { showExportToast(lang === 'jp' ? 'このセットに' + drillChar + 'のドリルがありません' : 'No ' + drillChar + ' drills in this set', true); return } const setName = drillSetName(set); const charPart = String(drillChar || '').replace(/[\s.\-]/g, ''); exportDrillSet(mine, charPart && !setName.replace(/[\s.\-]/g, '').toLowerCase().startsWith(charPart.toLowerCase()) ? charPart + '_' + setName : setName) }
    else if (setBtn.classList.contains('set-rename')) { const name = prompt(lang === 'jp' ? 'セット名' : 'Set name', set.name); if (name && name.trim() && name.trim() !== set.name) { pushUndo(); set.name = name.trim(); save(data); render() } }
    else { /*Deleting a set deletes its drills (takebe 2026-12-23), not move
      to Parked. Locked drills follow bulk delete: protected, so they
      alone move to Parked. Undo restores set + drills (snapshot).*/
      const members = data.entries.filter(e => e.kind === 'drill' && e.setId === set.id);
      const locked = members.filter(e => e.locked), del = members.filter(e => !e.locked);
      const msg = lang === 'jp'
        ? `セット「${drillSetName(set)}」と中のドリル${del.length}件を削除しますか？${locked.length ? `ロック中の${locked.length}件は未分類に残ります。` : ''}`
        : `Delete set "${drillSetName(set)}" and its ${del.length} drill${del.length === 1 ? '' : 's'}?${locked.length ? ` ${locked.length} locked drill${locked.length === 1 ? '' : 's'} will stay in Parked.` : ''}`;
      if (confirm(msg)) { pushUndo(); locked.forEach(e => e.setId = PARKED_SET_ID); removeEntries(del); data.drillSets = data.drillSets.filter(x => x.id !== set.id); collapsedSets.delete(set.id); save(data); render() }
    }
    return;
  }
  const row = ev.target.closest('.entry'); if (!row) return; lastPanel = row.closest('#entries-drill') ? 'drill' : 'trial'; const e = data.entries.find(x => x.id === row.dataset.id); if (!e) return; detailId = e.id; if (ev.target.classList.contains('train-title-text')) { const inp = document.createElement('input'); inp.className = 'train-title-input'; inp.value = e.title; ev.target.replaceWith(inp); inp.focus(); inp.select(); const commit = () => { const v = inp.value.trim(); if (v) { e.title = v; if (e.payload && typeof e.payload === 'object' && !Array.isArray(e.payload)) e.payload.title = v; persistRecordedToCombo(e); save(data) } render() }; inp.onblur = commit; inp.onkeydown = k => { if (k.key === 'Enter') inp.blur(); if (k.key === 'Escape') { inp.value = e.title; inp.blur() } }; return }
  if (e.kind === 'trial' && ev.target.closest('.train-opp')) { charTarget = 'opponent'; opponentTargetIds = [e.id]; openCharSelect(); return }
  if (ev.ctrlKey || ev.metaKey) { if (selected.has(e.id) && selected.size > 1) selected.delete(e.id); else selected.add(e.id); lastClickedId = e.id; render(); return }
  if (ev.shiftKey && lastClickedId) { const list = e.kind === 'trial' ? filteredTrials : filteredDrills; const a = list.findIndex(x => x.id === lastClickedId), b = list.findIndex(x => x.id === e.id); if (a >= 0 && b >= 0) { selected.clear(); list.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => selected.add(x.id)) } else { selected.clear(); selected.add(e.id); lastClickedId = e.id } render(); return }
  if (ev.target.classList.contains('sel-box')) { ev.target.checked ? selected.add(e.id) : selected.delete(e.id); lastClickedId = e.id; render(); return }
  if (ev.target.classList.contains('sat-box')) { e.satisfied = ev.target.checked; syncTrialSatisfied(e); save(data); render(); return }
  if (ev.target.closest('.sat-btn')) { e.satisfied = !e.satisfied; syncTrialSatisfied(e); save(data); render(); return }
  if (ev.target.closest('.fav-btn')) { e.favorite = !e.favorite; save(data); render(); return }
  if (ev.target.closest('.lock-btn')) { e.locked = !e.locked; save(data); render(); return }
  if (ev.target.classList.contains('level-tag')) { const inp = document.createElement('input'); inp.className = 'train-title-input'; inp.type = 'number'; inp.min = '0'; inp.value = trialLevel(e); ev.target.replaceWith(inp); inp.focus(); inp.select(); const commit = () => { const v = parseInt(inp.value, 10); if (Number.isFinite(v) && v >= 0) { setTrialLevel(e, v); save(data) } render() }; inp.onblur = commit; inp.onkeydown = k => { if (k.key === 'Enter') inp.blur(); if (k.key === 'Escape') { inp.value = trialLevel(e); inp.blur() } }; return }
  if (ev.target.classList.contains('tag-add')) { document.querySelector('.train-tagpop')?.remove(); const pop = document.createElement('div'); pop.className = 'train-tagpop combo-multi-panel active'; const draw = () => { pop.innerHTML = `<div class="combo-multi-body combo-tag-picker">${[...(e.kind === 'drill' ? [...DRILL_TAGS, ...TAG_CATALOG.filter(t => ['Corner', 'Air', 'BO', 'DI', 'Practicing', 'Mastered'].includes(t.en))] : TAG_CATALOG), ...(e.tags || []).filter(x => !TAG_CATALOG.some(t => t.en === x) && !DRILL_TAGS.some(t => t.en === x)).map(x => ({ en: x, jp: x }))].map(t => { const sel = t.en === 'Combo Trial' ? ((e.comboTags || []).includes('Combo Trial') || (e.tags || []).includes(t.en)) : (e.tags || []).includes(t.en); return `<button type="button" class="combo-tag-opt tagmod-${hashStringToMod(t.en)} ${sel ? 'is-selected' : ''}" data-value="${esc(t.en)}">${esc(lang === 'en' ? t.en : t.jp)}</button>` }).join('')}</div><div class="combo-multi-actions"><input class="train-title-input" placeholder="${lang === 'jp' ? 'カスタムタグ…' : 'custom tag'}"><button type="button" data-action="clear">${lang === 'jp' ? 'クリア' : 'Clear'}</button></div>`; const inp = pop.querySelector('input'); inp.onkeydown = k => { if (k.key === 'Enter' && inp.value.trim()) { setTrialTags(e, [...(e.tags || []), inp.value.trim()]); save(data); render(); draw() } if (k.key === 'Escape') pop.remove() } }; draw(); document.body.appendChild(pop); const r = ev.target.getBoundingClientRect(); pop.style.left = Math.min(r.left, innerWidth - 380) + 'px'; pop.style.top = (r.bottom + 4) + 'px'; pop.onclick = x => { const btn = x.target.closest('button.combo-tag-opt[data-value]'); if (btn) { const v = btn.dataset.value; setTrialTags(e, ((e.tags || []).includes(v) || (v === 'Combo Trial' && (e.comboTags || []).includes(v))) ? (e.tags || []).filter(t => t !== v) : [...(e.tags || []), v]); save(data); render(); draw(); return } if (x.target.dataset?.action === 'clear') { setTrialTags(e, e.kind === 'trial' ? (e.tags || []).filter(t => SPECIAL_TAGS.includes(t)) : []); save(data); render(); draw() } }; const close = x => { if (!pop.contains(x.target) && x.target !== ev.target) { pop.remove(); document.removeEventListener('mousedown', close, true) } }; setTimeout(() => document.addEventListener('mousedown', close, true), 0); return }
  if (ev.target.closest('.del')) { if (!e.locked) { removeEntries([e]); save(data) } render(); return }
  if (ev.target.closest('.exp')) { download(e.filename || (e.char + '_' + e.kind + '.json'), e.payload || notationTrial(e), e.char, e); return }
  if (ev.target.closest('.add-combo')) { addToComboList(e); return }
  /* Plain click: single-select like combo list (clicking selected card keeps it; buttons/tags/title handled above) */
  if (!ev.target.closest('button, a, input, select, textarea, .combo-tag-chip, .train-title-text')) { selected.clear(); selected.add(e.id); lastClickedId = e.id }
  render();
};
/* Export folder = folder imported from (File System Access handle in IndexedDB); fallback normal download */
let importDirHandle = null;
function dirDb() { return new Promise((res, rej) => { const r = indexedDB.open('lm_training_dir_v1', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) }) }
async function storeDirHandle(h) { importDirHandle = h; dirPermGranted = true; /*picker was readwrite*/ try { const db = await dirDb(); db.transaction('kv', 'readwrite').objectStore('kv').put(h, 'importDir') } catch { } }
async function loadDirHandle() { if (importDirHandle) return importDirHandle; try { const db = await dirDb(); importDirHandle = await new Promise(res => { const q = db.transaction('kv').objectStore('kv').get('importDir'); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null) }) } catch { } return importDirHandle }
let exportToastTimer = 0, exportBatch = [], exportPending = 0, dirPermGranted = false; function showExportToast(msg, isError) {
  document.querySelector('.train-export-toast')?.remove();
  const el = document.createElement('div'); el.className = 'train-export-toast'; el.setAttribute('role', 'status'); el.textContent = msg;
  el.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:9999;max-width:min(92vw,560px);padding:10px 16px;border-radius:8px;border:1px solid ' + (isError ? '#e05252' : '#f39c2c') + ';background:rgba(24,24,28,.96);color:#fff;font-size:14px;line-height:1.4;text-align:center;box-shadow:0 8px 28px rgba(0,0,0,.45);pointer-events:none;word-break:break-all';
  document.body.appendChild(el); clearTimeout(exportToastTimer); exportToastTimer = setTimeout(() => el.remove(), isError ? 5000 : 3500);
}
function noticeExported(name, folder) {
  exportBatch.push({ name, folder }); clearTimeout(exportToastTimer);
  exportToastTimer = setTimeout(() => {
    const batch = exportBatch; exportBatch = []; if (!batch.length) return;
    const folders = [...new Set(batch.map(x => x.folder).filter(Boolean))];
    const dest = folders.length ? t('exportedTo') + ': ' + folders.join(', ') : t('downloaded');
    const msg = batch.length === 1 ? '✓ ' + batch[0].name + ' — ' + dest : '✓ ' + batch.length + ' ' + t('files') + ' — ' + dest;
    showExportToast(msg, false);
  }, 500);
}
/*Character subfolder under the remembered import folder: the import
  folder may be the base (SF6_CustomTrials_data with one folder per
  fighter), so entry exports go into that character's subfolder, not
  the base. Stored names are display names (M. Bison, A.K.I., C. Viper,
  E. Honda, Dee Jay, Chun-Li) while fighter folders use ModSuite names
  (Bison, AKI, CViper, EHonda, DeeJay, ChunLi): match existing
  subfolders case/punctuation-insensitively through these aliases, and
  create with the ModSuite folder name when none exists. If the
  remembered folder already is the character folder, write directly
  there (no nesting). Bundle export passes no character -> base.*/
const CHAR_FOLDER_ALIAS = { mbison: 'Bison', bison: 'Bison', vega: 'Bison', vegambison: 'Bison', aki: 'AKI', cviper: 'CViper', ehonda: 'EHonda', honda: 'EHonda', deejay: 'DeeJay', chunli: 'ChunLi', yasmin: 'Yasmine', yasmine: 'Yasmine', gouki: 'Akuma', akuma: 'Akuma', goukiakuma: 'Akuma' };
const charFolderKey = name => { const k = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, ''); return (CHAR_FOLDER_ALIAS[k] || k).toLowerCase() };
const charFolderName = name => CHAR_FOLDER_ALIAS[String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '')] || String(name || '').trim();
let exportSubdirCache = { base: null, map: new Map() };
async function exportDirFor(dir, charName) {
  const baseLabel = dir.name || '';
  if (!charName || !String(charName).trim()) return { dir, label: baseLabel };
  const key = charFolderKey(charName);
  if (charFolderKey(baseLabel) === key) return { dir, label: baseLabel };
  if (exportSubdirCache.base !== dir) exportSubdirCache = { base: dir, map: new Map() };
  const hit = exportSubdirCache.map.get(key);
  if (hit) return hit;
  let sub = null;
  for await (const h of dir.values()) { if (h.kind === 'directory' && charFolderKey(h.name) === key) { sub = h; break } }
  if (!sub) sub = await dir.getDirectoryHandle(charFolderName(charName), { create: true });
  const out = { dir: sub, label: (baseLabel ? baseLabel + '/' : '') + sub.name };
  exportSubdirCache.map.set(key, out);
  return out;
}
/*Export filename = character + title (takebe): sanitized, JP kept,
  path-illegal chars stripped, no duplicate character prefix.*/
function exportFileName(entry, fallback) {
  if (!entry || !entry.title) return fallback;
  const clean = v => String(v || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  const char = clean(entry.char).replace(/[\s.\-]/g, '');
  let title = clean(entry.title); if (!title) return fallback;
  const titleKey = title.replace(/[\s.\-]/g, '').toLowerCase(); if (char && titleKey.startsWith(char.toLowerCase())) { const rest = title.replace(new RegExp('^' + char.split('').join('[\\s.\\-]*'), 'i'), ''); title = clean(rest.replace(/^[\s_\-]+/, '')); if (!title) return fallback }
  const base = clean((char ? char + '_' : '') + title).slice(0, 120).replace(/[. ]+$/, '');
  return base ? base + '.json' : fallback;
}
async function download(name, obj, charName, entry) {
  name = exportFileName(entry, name);
  if (!exportPending) showExportToast(t('exporting') + ' ' + name, false); /*immediate feedback, before any await*/
  exportPending++;
  try { return await downloadInner(name, obj, charName, entry) } finally { exportPending-- }
}
async function downloadInner(name, obj, charName, entry) {
  obj = collapseTrialPayload(await obj); /*notationTrial async; collapse per-hit steps on passthrough*/
  /*Opponent character in file (no in-game option to change it): entry
    opponent (drill opponent / imported trial) or payload opponent,
    written as numeric fighter_id; omitted when unknown, never invented.
    Drill slot-array payloads have no opponent field in their format.*/
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    const oppId = fighterIdOf(effectiveOpponentOf(entry)) || fighterIdOf(obj.opponent);
    const title = entry && entry.title ? entry.title : null;
    const lv = entry && entry.kind === 'trial' ? trialLevel(entry) : null; if ((oppId && obj.opponent !== oppId) || (title && obj.title !== title) || (lv != null && obj.level !== lv)) obj = { ...obj, ...(oppId ? { opponent: oppId } : {}), ...(title ? { title } : {}), ...(lv != null ? { level: lv } : {}) };
  }
  const text = JSON.stringify(obj, null, 2) + '\n';
  try {
    const dir = await loadDirHandle();
    if (dir) {
      let perm = dirPermGranted ? 'granted' : await dir.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') perm = await dir.requestPermission({ mode: 'readwrite' }); /*same click flow: write below proceeds after grant*/
      dirPermGranted = perm === 'granted';
      if (perm === 'granted') { const dest = await exportDirFor(dir, charName); const fh = await dest.dir.getFileHandle(name, { create: true }); const w = await fh.createWritable(); await w.write(text); await w.close(); noticeExported(name, dest.label); return }
    }
  } catch { }
  try {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    noticeExported(name, '');
  } catch { showExportToast('✗ ' + name + ' — ' + t('exportFailed'), true) }
}
async function importFromFolder() {
  if (!window.showDirectoryPicker) { $('file-input').click(); return }
  let dir; try { dir = await showDirectoryPicker({ mode: 'readwrite' }) } catch { return }
  await storeDirHandle(dir); preview = [];
  const walk = async d => { for await (const h of d.values()) { if (h.kind === 'directory') await walk(h); else if (h.name.endsWith('.json')) { try { const f = await h.getFile(); for (const e of parseFiles(f.name, JSON.parse(await f.text()))) if (e.kind !== 'bundle') { markPreview(e); preview.push(e) } } catch { } } } };
  await walk(dir); render();
}
/*Notation-only trial export: normalize combo-list notation to ModSuite
  label notation (Jump HP -> 9 > j.HP, 5MK -> MK, 2MK -> 2+MK,
  214MK -> 214+MK), resolve action/skill/check from
  assets/data/modsuite_labels.json like replay-export.js (fetch fails on
  file:// -> action_id 0 fallback, notation/demo still synthesized).
  Bundled trials judge the jump itself before a jump-in (9, action_id 37,
  check_type 1), so a jump attack gets a preceding 9 step; without it the
  trial starts mid-air and the jump attack is never recognized.
  Demo inputs are synthesized per step (direction+button masks, facing
  right: back=1 down=2 fwd=4 up=8, LP=16 MP=32 HP=64 LK=128 MK=256
  HK=512, same bits as replay-export modsuiteMaskToken).*/
let modsuiteLabelsPromise = null;
function loadModsuiteLabels() {
  if (!modsuiteLabelsPromise) modsuiteLabelsPromise = fetch('assets/data/modsuite_labels.json')
    .then(x => x.ok ? x.json() : null).catch(() => null);
  return modsuiteLabelsPromise;
}
const MODSUITE_CHAR_FILE = { 'A.K.I.': 'AKI', 'M. Bison': 'Bison', 'C. Viper': 'CViper', 'Chun-Li': 'ChunLi', 'Dee Jay': 'DeeJay', 'E. Honda': 'EHonda', 'C.Viper': 'CViper', 'Yasmin': 'Yasmine' };
function modsuiteNotation(n) {
  let s = String(n || '').trim().replace(/^\[(.*)\]$/, '$1').replace(/\s+/g, ' ');
  /*Drive-system forms: combo-list DR/CR tokens, replay RAW DR/DRC,
    Parry / PP (Perfect Parry starter). Labels carry RAW DR/DRC;
    Parry resolves to action 483 in notationTrial.*/
  if (/^(?:drive\s*)?parry$/i.test(s) || /^(?:perfect|just)\s*parry$/i.test(s) || /^PP$/i.test(s) || /^JP$/i.test(s)) return 'Parry';
  if (/^raw\s*dr$/i.test(s) || /^drive\s*rush$/i.test(s) || /^DR$/i.test(s)) return 'RAW DR';
  if (/^DRC$/i.test(s) || /^CR$/i.test(s) || /^(?:drive\s*rush\s*)?cancel(?:\s*drive\s*rush)?$/i.test(s)) return 'DRC';
  /*Overdrive annotation: OD236P / OD 236LP / 236P (OD) -> 236+PP
    (OD = two buttons of same type in ModSuite labels).*/
  const od = s.match(/^OD\s*(.+)$/i) || s.match(/^(.+?)\s*\(OD\)$/i);
  if (od) {
    const inner = modsuiteNotation(od[1]);
    const m = inner.match(/^(\d{2,6})\+(LP|MP|HP|LK|MK|HK|P|K)$/);
    if (m) return m[1] + '+' + (/P/.test(m[2]) ? 'PP' : 'KK');
    if (/^DP$/.test(inner)) return '623+PP';
    return inner;
  }
  const jump = s.match(/^(?:jump\s*|j\.?\s*)(LP|MP|HP|LK|MK|HK|PP|KK|P|K)$/i);
  if (jump) return 'j.' + jump[1].toUpperCase();
  if (/^jump$/i.test(s)) return '9';
  s = s.replace(/\s+/g, '').toUpperCase();
  let m = s.match(/^5(LP|MP|HP|LK|MK|HK)$/); if (m) return m[1];
  m = s.match(/^([1-9])\+?(LP|MP|HP|LK|MK|HK|PP|KK|P|K|ANY)$/); if (m) return m[1] + '+' + (m[2] === 'ANY' ? 'P' : m[2]);
  m = s.match(/^(\d{3,6})\+?(LP|MP|HP|LK|MK|HK|PP|KK|P|K)$/); if (m) return m[1] + '+' + m[2];
  m = s.match(/^(LP|MP|HP|LK|MK|HK|PP|KK|P|K)$/); if (m) return m[1];
  return s;
}
const MODSUITE_ICON = { LP: '<ICON ls>L', MP: '<ICON ms>M', HP: '<ICON hs>H', LK: '<ICON lk>L', MK: '<ICON mk>M', HK: '<ICON hk>H' };
function modsuiteText(notation) {
  if (notation === 'DRC' || notation === 'RAW DR') return '<ICON 6><ICON 6>';
  if (notation === 'Parry') return 'Parry';
  if (notation.startsWith('>')) return '>' + modsuiteText(notation.slice(1));
  let m = notation.match(/^(\d)\+(LP|MP|HP|LK|MK|HK)$/);
  if (m) return `<ICON ${m[1]}><ICON +>${MODSUITE_ICON[m[2]]}`;
  m = notation.match(/^(\d{3,6})\+(LP|MP|HP|LK|MK|HK|PP|KK|P|K)$/);
  if (m) return `<CMD _${m[1]}><ICON +><ICON s>`;
  m = notation.match(/^(LP|MP|HP|LK|MK|HK)$/);
  if (m) return MODSUITE_ICON[m[1]];
  return notation;
}
async function notationTrial(e) {
  const labels = await loadModsuiteLabels();
  const tbl = labels && (labels[MODSUITE_CHAR_FILE[e.char] || String(e.char || '').replace(/[\s.]/g, '')] || null);
  /*xx/xxx = cancel/extension separator (notation_dict blanks it):
    the following step is a follow-up, ModSuite label form '>6+P' etc.
    Kept as '>'-prefixed notation; label lookup falls back to plain form
    when the character has no follow-up entry, so it never blanks.*/
  const raw = [];
  {
    const parts = String(e.notation || '').split(/\s*(>>|xxx?|>| - )\s*/i);
    let ext = false;
    for (const p of parts) {
      if (/^(>>|>| - )$/i.test(p)) { ext = false; continue }
      if (/^xxx?$/i.test(p)) { ext = true; continue }
      if (!p.trim()) continue;
      const n = modsuiteNotation(p);
      raw.push(ext && !n.startsWith('>') ? '>' + n : n);
      ext = false;
    }
  }
  const notations = [];
  for (const n of raw) {
    if (/^j\./.test(n) && notations[notations.length - 1] !== '9') notations.push('9');
    notations.push(n);
  }
  const BTN = { LP: 16, MP: 32, HP: 64, LK: 128, MK: 256, HK: 512, PP: 16 | 32, KK: 128 | 256, P: 64, K: 512 };
  const DIR = { 1: 1 | 2, 2: 2, 3: 4 | 2, 4: 1, 5: 0, 6: 4, 7: 1 | 8, 8: 8, 9: 4 | 8 };
  const steps = [], stepFrames = [], judgeFrames = [], rle = [], timeline = [];
  let frame = 0;
  const push = (frames, mask, tok) => { rle.push([frames, mask]); timeline.push(`${frames}f : ${tok}`); frame += frames };
  push(12, 0, '5');
  for (const notation of notations) {
    const group = tbl && (tbl.g[notation] || (notation.startsWith('>') ? tbl.g[notation.slice(1)] : null));
    const actionId = group && group.length ? group[0] : (notation === '9' ? 37 : notation === '8' ? 36 : notation === '7' ? 38 : notation === 'Parry' ? 483 : 0);
    const lab = tbl && actionId && tbl.a[String(actionId)];
    let skillId = lab ? lab[1] : 0, strType = lab ? lab[2] : 0;
    const check = notation === '9' || notation === '8' || notation === '7' || notation === 'Parry' ? 1 : (lab ? lab[3] : 0);
    if (trialControlOf(e) === 'modern' && tbl && actionId && tbl.m[String(actionId)]) {
      skillId = tbl.m[String(actionId)][0]; strType = tbl.m[String(actionId)][1];
    }
    steps.push({ action_id: actionId, action_ids: group && group.length ? group : (actionId ? [actionId] : []), check_type: check, ex_action_type: 0, flags: 0, judge_type: 0, next_step: -1, notation, option1: 0, option2: 0, skill_id: skillId, strength_type: strType, style_no: 0, text: modsuiteText(notation), trigger_no: 0 });
    stepFrames.push(frame); judgeFrames.push(frame);
    if (notation === '9' || notation === '8' || notation === '7') {
      push(8, DIR[notation], notation); push(22, 0, '5');
    } else if (notation === 'Parry') {
      push(3, BTN.MP | BTN.MK, '5+MP+MK'); push(25, 0, '5');
    } else if (notation === 'RAW DR') {
      push(3, DIR[6] | BTN.MP | BTN.MK, '6+MP+MK'); push(25, 0, '5');
    } else if (notation === 'DRC') {
      push(4, DIR[6], '6'); push(4, 0, '5'); push(3, DIR[6], '6'); push(25, 0, '5');
    } else if (/^j\./.test(notation)) {
      const btn = notation.slice(2);
      push(3, BTN[btn] || 0, '5+' + btn); push(35, 0, '5');
    } else {
      const bare = notation.replace(/^>/, '');
      const m = bare.match(/^(\d{1,6})\+(LP|MP|HP|LK|MK|HK|PP|KK|P|K)$/);
      const b = bare.match(/^(LP|MP|HP|LK|MK|HK|PP|KK|P|K)$/);
      if (m && m[1].length > 1) {
        for (const d of m[1].slice(0, -1)) push(4, DIR[d] || 0, d);
        push(3, (DIR[m[1].slice(-1)] || 0) | (BTN[m[2]] || 0), m[1].slice(-1) + '+' + m[2]);
      } else if (m) push(3, (DIR[m[1]] || 0) | (BTN[m[2]] || 0), bare);
      else if (b) push(3, BTN[b[1]] || 0, '5+' + b[1]);
      else push(3, 0, '5');
      push(30, 0, '5');
    }
  } push(30, 0, '5');
  const oppId = fighterIdOf(effectiveOpponentOf(e));
  return { schema: 'sf6.custom-trial.v1', character: e.char, ...(fighterIdOf(e.char) ? { fighter_id: fighterIdOf(e.char) } : {}), ...(oppId ? { opponent: oppId } : {}), control: trialControlOf(e) === 'both' ? trialControl : trialControlOf(e), title: e.title, notes: 'Lab Monster notation-only (best effort): ' + notations.join(' > '), level: trialLevel(e), order: 0, end_delay: 0, gauges: { dg_stock: 'max', sa_stock: 'max', dg_heal: 'auto', sa_heal: 'auto' }, start: { p1: -150, p2: 150 }, steps, demo: { frames: frame, rle, timeline, judge_frames: judgeFrames, step_frames: stepFrames } }
}
function addToComboList(e) {
  const existing = comboTableForChar(e.char);
  const key = existing ? existing.key : 'sf6_combo_table_v3:' + slug(e.char);
  const combos = existing ? existing.data.combos : [];
  let row = combos.find(c => c && e.comboId && c._id === e.comboId) || combos.find(c => c && norm(c.command) === norm(e.notation) && controlCompat(comboControlOf(c), trialControlOf(e)));
  if (!row) {
    row = { command: e.notation, buttons: e.notation, control_mode: trialControlOf(e), combo_notes: 'Combo trial · ' + e.title, counter_type: e.payload && e.payload.dummy_counter === 'punish' ? 'punish' : e.payload && e.payload.dummy_counter === 'counter' ? 'counter' : '', _manual: true };
    const blank = combos.findIndex(c => !String(c.command || '').trim()); if (blank >= 0) combos.splice(blank, 0, row); else combos.push(row, {});
  }
  const tags = comboTagList(row).filter(x => x !== 'Practicing' && x !== 'Mastered');
  if (!tags.includes('Combo Trial')) tags.push('Combo Trial');
  tags.push(e.satisfied ? 'Mastered' : 'Practicing');
  setComboTagList(row, tags);
  if (isCapturedTrial(e) && canonTrialNotation(row.command) === canonTrialNotation(e.comboNotation || e.notation)) row[RECORDED_FIELD] = recordedWrapperFor(e, row.command);
  localStorage.setItem(key, JSON.stringify(existing ? existing.data : { combos }));
  if (row._id) { e.comboId = row._id; e.comboNotation = row.command }
  if (e.source !== 'combo-list-tag' && !e.payload) e.source = 'combo-list-tag';
  syncTrialSatisfied(e); save(data); render();
}
const _btn_import = $('btn-import'); if (_btn_import) _btn_import.onclick = importFromFolder;
$('file-input').onchange = async ev => {
  preview = [];
  for (const f of ev.target.files) { if (!f.name.endsWith('.json')) continue; try { for (const e of parseFiles(f.name, JSON.parse(await f.text()))) if (e.kind !== 'bundle') { markPreview(e); preview.push(e) } } catch { } }
  render();
};
const _btn_combo_tag = $('btn-combo-tag'); if (_btn_combo_tag) _btn_combo_tag.onclick = () => {
  preview = [];
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith('sf6_combo_table_v3:')) continue; let d; try { d = JSON.parse(localStorage.getItem(k)) } catch { continue }
    for (const c of d.combos || []) {
      const tag = [c.combo_notes, c.notes, c.tags, c.tag].join(' '); if (!/combo trial/i.test(tag) || !c.command) continue;
      const e = { kind: 'trial', char: k.split(':')[1], title: c.command, notation: c.command, control: comboControlOf(c), notationOnly: true, source: 'combo-list-tag', filename: k.split(':')[1] + '_trial.json' }; e.dup = isDup(e); preview.push(e)
    }
  } render();
};
const _btn_bundle_export = $('btn-bundle-export'); if (_btn_bundle_export) _btn_bundle_export.onclick = () => download('labmonster_training_bundle.json', { schema: 'lm.training.v1', entries: data.entries, drillSets: data.drillSets || [] });
const _btn_bundle_import = $('btn-bundle-import'); if (_btn_bundle_import) _btn_bundle_import.onclick = () => $('bundle-input').click();
$('bundle-input').onchange = async ev => { const f = ev.target.files[0]; if (!f) return; try { const d = JSON.parse(await f.text()); ensureDrillSets(); for (const s of d.drillSets || []) if (s && s.id && s.id !== PARKED_SET_ID && !data.drillSets.some(x => x.id === s.id)) data.drillSets.push({ id: s.id, name: s.name || s.id }); for (const e of d.entries || []) absorbEntry(e); ensureDrillSets(); save(data); render() } catch { } };
['trial-search', 'drill-search', 'hide-done'].forEach(id => $(id)?.addEventListener('input', render)); $('trial-char')?.addEventListener('change', e => { trialChar = e.target.value; saveView(); render() }); $('drill-char')?.addEventListener('change', e => { drillChar = e.target.value; saveView(); render() });
const charOverlay = $('charSelectOverlay');
const openCharSelect = () => { const all = charOverlay.querySelector('.char-card[data-char=""]'); if (all) all.style.display = 'none'; /*no ALL card: trials, drills and opponent all pick a character*/ charOverlay.classList.remove('hidden'); charOverlay.setAttribute('aria-hidden', 'false') };
let opponentTargetIds = [];
const closeCharSelect = () => { charOverlay.classList.add('hidden'); charOverlay.setAttribute('aria-hidden', 'true') };
let charTarget = 'trial'; $('trial-char-btn').onclick = () => { charTarget = 'trial'; openCharSelect() }; $('drill-char-btn').onclick = () => { charTarget = 'drill'; openCharSelect() };
$('charSelectClose').onclick = closeCharSelect;
charOverlay.onclick = ev => { const c = ev.target.closest('.char-card'); if (c) { const v = c.dataset.char ? (c.dataset.nameEn || c.querySelector('img')?.alt || '') : ''; if (charTarget === 'opponent') { /*No ALL card: Ryu = default (clears explicit unless overriding auto Big/Zangief); picking the auto character clears back to auto*/ data.entries.forEach(x => { if (opponentTargetIds.includes(x.id)) { x.opponent = (v === autoOpponentOf(x) || (v === 'Ryu' && !autoOpponentOf(x))) ? '' : v; persistRecordedToCombo(x) } }); opponentTargetIds = []; save(data) } else if (charTarget === 'trial') { trialChar = v; $('trialCharImg').src = v ? charThumb(v) : 'assets/images/characters/select_character_random_over.png'; saveView() } else { drillChar = v; $('drillCharImg').src = v ? charThumb(v) : 'assets/images/characters/select_character_random_over.png'; saveView() } closeCharSelect(); render() } else if (ev.target === charOverlay || ev.target.classList.contains('overlay-bg')) closeCharSelect() };
document.addEventListener('keydown', ev => { if (ev.key !== 'Escape') return; document.querySelector('.train-ctx')?.remove(); document.querySelector('.train-tagpop')?.remove(); if (!charOverlay.classList.contains('hidden')) closeCharSelect() });
document.querySelectorAll('.lang-btn').forEach(b => b.onclick = () => { lang = b.dataset.lang; localStorage.setItem('lm_lang_pref_v1', lang); applyCharacterSelectLanguage(lang); render() });
const theme = localStorage.getItem('lm_site_theme'); if (theme) document.body.dataset.theme = theme;
const tt = $('themeToggle'); if (tt) { tt.checked = document.body.dataset.theme === 'light'; tt.onchange = () => { document.body.dataset.theme = tt.checked ? 'light' : 'dark'; localStorage.setItem('lm_site_theme', document.body.dataset.theme) } }
/*Drag reorder; trial drag across difficulty sections changes
  difficulty. Multi-select: dragging a selected card moves all selected
  of that kind. Drop on a card = at that card; drop on section
  header/empty section area = bottom of that difficulty.*/
let dragIds = [];
const clearDragOver = () => document.querySelectorAll('.drag-over,.drag-before,.drag-after').forEach(el => el.classList.remove('drag-over', 'drag-before', 'drag-after'));
/*Drop position from pointer half of target card, not global index
  direction: in ALL view drills of many characters interleave in one
  global order, so index direction does not match what the user sees.
  moveEntries itself is id-based, so ALL/filtered both map correctly.*/
const dropAfter = (ev, row) => { const r = row.getBoundingClientRect(); return ev.clientY > r.top + r.height / 2 };
document.querySelector('.train-columns').addEventListener('dragstart', ev => { const row = ev.target.closest('.entry'); if (!row) return; const e = data.entries.find(x => x.id === row.dataset.id); if (!e) return; dragIds = selected.has(e.id) ? data.entries.filter(x => selected.has(x.id) && x.kind === e.kind).map(x => x.id) : [e.id]; ev.dataTransfer.setData('text/plain', e.id); ev.dataTransfer.effectAllowed = 'move' });
document.querySelector('.train-columns').addEventListener('dragover', ev => { const row = ev.target.closest('.entry'), sec = ev.target.closest('.train-level, .train-drillset'); if (!row && !sec) return; ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; clearDragOver(); if (row) row.classList.add(dropAfter(ev, row) ? 'drag-after' : 'drag-before'); else sec.classList.add('drag-over') });
document.querySelector('.train-columns').addEventListener('dragleave', ev => { if (!ev.currentTarget.contains(ev.relatedTarget)) clearDragOver() });
document.querySelector('.train-columns').addEventListener('dragend', () => { dragIds = []; clearDragOver() });
document.querySelector('.train-columns').addEventListener('drop', ev => {
  const row = ev.target.closest('.entry'), sec = ev.target.closest('.train-level, .train-drillset');
  if (!row && !sec) return; ev.preventDefault(); clearDragOver();
  const ids = dragIds.length ? dragIds : [ev.dataTransfer.getData('text/plain')]; dragIds = [];
  const moving = data.entries.filter(x => ids.includes(x.id)); if (!moving.length) return;
  lastPanel = moving[0].kind === 'trial' ? 'trial' : 'drill';
  if (row) {
    const to = data.entries.find(x => x.id === row.dataset.id);
    if (!to || to.kind !== moving[0].kind || ids.includes(to.id)) return;
    const level = to.kind === 'trial' ? trialLevel(to) : null;
    const setId = to.kind === 'drill' ? (to.setId || PARKED_SET_ID) : null;
    moveEntries(ids, level, to.id, dropAfter(ev, row), setId);
  } else if (moving[0].kind === 'trial' && sec.classList.contains('train-level')) {
    moveEntries(ids, parseInt(sec.dataset.level, 10) || 0, null, false);
  } else if (moving[0].kind === 'drill' && sec.classList.contains('train-drillset')) {
    moveEntries(ids, null, null, false, sec.dataset.set);
  }
});
document.addEventListener('keydown', ev => { if ((ev.key === 'Delete' || ev.key === 'Backspace') && selected.size && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { removeEntries(data.entries.filter(x => selected.has(x.id) && !x.locked)); selected.clear(); save(data); render() } });

/* Character select: literal copy of script_unified.js initCharacterSelect language part
   (applyCharacterSelectLanguage + getSelectThumbForSlug + CHARACTER_SELECT_SPECIAL),
   adapted only for Training: ALL card pinned first, filter value stays English name. */
const CHAR_ORDER = ['ryu', 'luke', 'jamie', 'chunli', 'guile', 'kimberly', 'juri', 'ken', 'blanka', 'dhalsim', 'ehonda', 'jp', 'marisa', 'manon', 'deejay', 'zangief', 'lily', 'cammy', 'rashid', 'aki', 'ed', 'gouki_akuma', 'vega_mbison', 'terry', 'mai', 'elena', 'sagat', 'cviper', 'ingrid', 'yasmine', 'arjun', 'tifa'];
const CHARACTER_SELECT_SPECIAL = { gouki_akuma: { jp: 'assets/images/characters/select_character22_gouki_over.png', en: 'assets/images/characters/select_character22_over.png' }, vega_mbison: { jp: 'assets/images/characters/select_character23_vega_over.png', en: 'assets/images/characters/select_character23_over.png' }, alex: 'assets/images/characters/select_character29_over.png', jp: 'assets/images/characters/select_character15_over.png', deejay: 'assets/images/characters/select_character12_over.png', marisa: 'assets/images/characters/select_character14_over.png', manon: 'assets/images/characters/select_character13_over.png', ingrid: 'assets/images/characters/select_character30_over.png', yasmine: 'assets/images/characters/select_character31_over.png', arjun: 'assets/images/characters/select_character32_over.png', tifa: 'assets/images/characters/select_character33_over.png' };
function getSelectThumbForSlug(slug, active) { if (!slug) return null; const special = CHARACTER_SELECT_SPECIAL[slug]; if (special) { if (typeof special === 'string') return special; return special[active] || special.jp || special.en || null } const idx = CHAR_ORDER.indexOf(slug); if (idx === -1) return null; return `assets/images/characters/select_character${idx + 1}_over.png` }
const charGrid = charOverlay.querySelector('.char-grid');
if (charGrid && !charGrid.dataset.baseOrder) { charGrid.dataset.baseOrder = Array.from(charGrid.querySelectorAll('.char-card')).map(c => c.getAttribute('data-char')).filter(Boolean).join(',') }
document.querySelectorAll('.char-card').forEach(card => { const spanEl = card.querySelector('span'), imgEl = card.querySelector('img'); if (!card.dataset.nameJp) card.dataset.nameJp = (spanEl && spanEl.textContent) || card.getAttribute('data-char') || ''; if (!card.dataset.nameEn) card.dataset.nameEn = (imgEl && imgEl.getAttribute('alt')) || card.dataset.nameJp || '' });
function applyCharacterSelectLanguage(active) {
  if (!charGrid) return;
  Array.from(charGrid.querySelectorAll('.char-card')).forEach(card => {
    const slug = card.getAttribute('data-char'), spanEl = card.querySelector('span'), imgEl = card.querySelector('img');
    if (slug === 'gouki_akuma') { card.dataset.nameJp = 'Gouki'; card.dataset.nameEn = 'Akuma'; if (spanEl) spanEl.textContent = active === 'en' ? 'Akuma' : 'Gouki'; if (imgEl) imgEl.alt = active === 'en' ? 'Akuma' : 'Gouki' }
    else if (slug === 'vega_mbison') { card.dataset.nameJp = 'Vega'; card.dataset.nameEn = 'M. Bison'; if (spanEl) spanEl.textContent = active === 'en' ? 'M.Bison' : 'Vega'; if (imgEl) imgEl.alt = active === 'en' ? 'M.Bison' : 'Vega' }
    const customThumb = getSelectThumbForSlug(slug, active);
    if (customThumb && imgEl) imgEl.src = customThumb;
  });
  const baseOrder = (charGrid.dataset.baseOrder || '').split(',').map(v => v.trim()).filter(Boolean);
  if (!baseOrder.length) return;
  let nextOrder = baseOrder.slice();
  if (active === 'en') {
    nextOrder = baseOrder.filter(slug => slug !== 'gouki_akuma' && slug !== 'vega_mbison');
    const insertAfter = (arr, slug, afterSlug) => { const idx = arr.indexOf(afterSlug); if (idx < 0) arr.push(slug); else arr.splice(idx + 1, 0, slug) };
    const insertBefore = (arr, slug, beforeSlug) => { const idx = arr.indexOf(beforeSlug); if (idx < 0) arr.push(slug); else arr.splice(idx, 0, slug) };
    insertAfter(nextOrder, 'gouki_akuma', 'aki');
    insertBefore(nextOrder, 'vega_mbison', 'mai');
  }
  nextOrder.forEach(slug => { const card = charGrid.querySelector(`.char-card[data-char="${slug}"]`); if (card) charGrid.appendChild(card) });
  const allCard = charGrid.querySelector('.char-card[data-char=""]');
  if (allCard) charGrid.prepend(allCard);
}
applyCharacterSelectLanguage(lang);
/*trial control tabs: same markup/pref key as combo list*/
function syncTrialControlTabs() { $('trialTabClassic')?.classList.toggle('active', trialControl === 'classic'); $('trialTabModern')?.classList.toggle('active', trialControl === 'modern') }
function setTrialControl(mode) { trialControl = mode; localStorage.setItem('lm_combo_control_mode_v1', mode); syncTrialControlTabs(); render() }
$('trialTabClassic')?.addEventListener('click', () => setTrialControl('classic')); $('trialTabModern')?.addEventListener('click', () => setTrialControl('modern'));
syncTrialControlTabs();
if (ensureDrillSets()) save(data);
syncFromComboList();
absorbQueue();
syncFromComboList();
render();
/*Live cross-tab sync: combo tag edits (combo tab autosaves the table) and
  Training edits/queue from another tab appear without reload. Storage events
  do not fire in the writing tab, and the syncing flag + debounce guard loops.
  Selection/search inputs are untouched by render(); scroll is restored.*/
let trainSyncing = false, trainSyncTimer = 0;
window.addEventListener('storage', ev => {
  if (ev.key && ev.key !== KEY && ev.key !== QUEUE && !ev.key.startsWith('sf6_combo_table_v3:')) return;
  clearTimeout(trainSyncTimer);
  trainSyncTimer = setTimeout(() => {
    if (trainSyncing) return;
    trainSyncing = true;
    try {
      const scrolls = [window, $('entries-trial'), $('entries-drill'), document.querySelector('.train-columns')].filter(Boolean).map(el => [el, el === window ? scrollY : el.scrollTop]);
      if (!ev.key || ev.key === KEY || ev.key === QUEUE) data = load();
      ensureDrillSets();
      syncFromComboList();
      absorbQueue();
      syncFromComboList();
      render();
      scrolls.forEach(([el, y]) => { if (el === window) scrollTo(scrollX, y); else el.scrollTop = y });
    } finally { trainSyncing = false }
  }, 150);
});
/* Combo-list shortcuts that fit Training: copy/paste/cut, undo/redo, search focus. No replace. */
let trainClipboard = [], trainUndo = [], trainRedo = [], lastPanel = 'trial';
const trainSnapshot = () => JSON.stringify({ entries: data.entries, drillSets: data.drillSets || [] });
const trainRestore = snap => { const d = JSON.parse(snap); if (Array.isArray(d)) { data.entries = d } else { data.entries = d.entries || []; data.drillSets = d.drillSets || [] } ensureDrillSets() };
document.addEventListener('keydown', ev => {
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  const mod = ev.ctrlKey || ev.metaKey; if (!mod) return; const k = ev.key.toLowerCase();
  if (k === 'c' && selected.size) { trainClipboard = data.entries.filter(e => selected.has(e.id)).map(e => JSON.parse(JSON.stringify(e))); ev.preventDefault() }
  else if (k === 'x' && selected.size) { trainUndo.push(trainSnapshot()); trainRedo = []; trainClipboard = data.entries.filter(e => selected.has(e.id)).map(e => JSON.parse(JSON.stringify(e))); removeEntries(data.entries.filter(e => selected.has(e.id) && !e.locked)); selected.clear(); save(data); render(); ev.preventDefault() }
  else if (k === 'v' && trainClipboard.length) { trainUndo.push(trainSnapshot()); trainRedo = []; trainClipboard.forEach(e => { const c = JSON.parse(JSON.stringify(e)); c.id = 't' + Date.now() + Math.random().toString(36).slice(2, 7); c.title = (c.title || '') + ' copy'; if (c.payload && typeof c.payload === 'object' && !Array.isArray(c.payload)) c.payload.title = c.title; data.entries.push(c) }); ensureDrillSets(); save(data); render(); ev.preventDefault() }
  else if (k === 'z' && trainUndo.length) { trainRedo.push(trainSnapshot()); trainRestore(trainUndo.pop()); selected.clear(); save(data); render(); ev.preventDefault() }
  else if (k === 'y' && trainRedo.length) { trainUndo.push(trainSnapshot()); trainRestore(trainRedo.pop()); selected.clear(); save(data); render(); ev.preventDefault() }
});

/* Right-click context menu on cards */
document.querySelector('.train-columns').addEventListener('contextmenu', ev => {
  const row = ev.target.closest('.entry'); if (!row) return; ev.preventDefault();
  const e = data.entries.find(x => x.id === row.dataset.id); if (!e) return;
  /* Multi-selection: right-clicking a selected card acts on all selected;
     right-clicking an unselected card single-selects it first. */
  if (!selected.has(e.id)) { selected.clear(); selected.add(e.id); lastClickedId = e.id; render() }
  const targets = data.entries.filter(x => selected.has(x.id));
  const suffix = targets.length > 1 ? ' (' + targets.length + ')' : '';
  document.querySelector('.train-ctx')?.remove();
  const m = document.createElement('div'); m.className = 'train-ctx';
  const item = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = () => { m.remove(); fn() }; m.appendChild(b) };
  const allFav = targets.every(x => x.favorite), allLocked = targets.every(x => x.locked);
  item((allFav ? (lang === 'jp' ? 'お気に入り解除' : 'Unfavorite') : (lang === 'jp' ? 'お気に入り' : 'Favorite')) + suffix, () => { targets.forEach(x => x.favorite = !allFav); save(data); render() });
  item((allLocked ? (lang === 'jp' ? 'ロック解除' : 'Unlock') : (lang === 'jp' ? 'ロック' : 'Lock')) + suffix, () => { targets.forEach(x => x.locked = !allLocked); save(data); render() });
  item(t('exp') + suffix, () => { const drills = targets.filter(x => x.kind === 'drill'); targets.filter(x => x.kind === 'trial').forEach(x => download(x.filename || (x.char + '_' + x.kind + '.json'), x.payload || notationTrial(x), x.char, x)); if (drills.length) { const name = prompt(lang === 'jp' ? 'セット名（選択ドリルを書き出し）' : 'Set name (export selected drills)', lang === 'jp' ? 'ドリルセット' : 'drill_set'); if (name) exportDrillSet(drills, name) } });
  if (targets.some(x => x.kind === 'drill')) {
    const drillTargets = targets.filter(x => x.kind === 'drill'); const dsuffix = drillTargets.length > 1 ? ' (' + drillTargets.length + ')' : '';
    ensureDrillSets();
    item((lang === 'jp' ? 'ドリルセットを作成…' : 'Create drill set…') + dsuffix, () => { const name = prompt(lang === 'jp' ? 'セット名' : 'Set name'); if (!name || !name.trim()) return; pushUndo(); const set = findOrCreateDrillSet(name); const ids = new Set(drillTargets.map(x => x.id)); const moving = data.entries.filter(x => ids.has(x.id)); data.entries = [...data.entries.filter(x => !ids.has(x.id)), ...moving]; moving.forEach(x => x.setId = set.id); save(data); render() });
    data.drillSets.forEach(set => item((drillTargets.every(x => x.setId === set.id) ? '✓ ' : '') + (lang === 'jp' ? 'セットへ移動：' : 'Move to set: ') + drillSetName(set) + dsuffix, () => moveEntries(drillTargets.map(x => x.id), null, null, false, set.id)));
  }
  if (targets.some(x => x.kind === 'trial')) item(t('addCombo') + suffix, () => targets.filter(x => x.kind === 'trial').forEach(x => addToComboList(x)));
  if (targets.some(x => x.kind === 'trial')) { const trialTargets = targets.filter(x => x.kind === 'trial'); const cur = trialTargets.length === 1 ? opponentLabelOf(trialTargets[0]) : ''; item((lang === 'jp' ? '相手' : 'Opponent') + ': ' + cur + suffix, () => { charTarget = 'opponent'; opponentTargetIds = trialTargets.map(x => x.id); openCharSelect() }) }
  if (targets.some(x => x.kind === 'trial')) { const trialTargets = targets.filter(x => x.kind === 'trial'); const tsuffix = trialTargets.length > 1 ? ' (' + trialTargets.length + ')' : ''; (lang === 'jp' ? ['初級', '中級', '上級'] : ['Beginner', 'Intermediate', 'Advanced']).forEach((name, lv) => item((trialTargets.every(x => trialLevel(x) === lv) ? '✓ ' : '') + (lang === 'jp' ? '難易度：' : 'Difficulty: ') + name + tsuffix, () => moveEntries(trialTargets.map(x => x.id), lv, null, false))) }
  item(t('del') + suffix, () => { removeEntries(targets.filter(x => !x.locked)); save(data); render() });
  m.style.left = ev.clientX + 'px'; m.style.top = ev.clientY + 'px'; document.body.appendChild(m);
  const close = x => { if (!m.contains(x.target)) { m.remove(); document.removeEventListener('click', close) } };
  setTimeout(() => document.addEventListener('click', close), 0);
});

$('trial-import').onclick = importFromFolder; $('drill-import').onclick = importFromFolder;
$('trial-export').onclick = () => filteredTrials.filter(e => selected.has(e.id)).forEach(e => download(e.filename || (e.char + '_' + e.kind + '.json'), e.payload || notationTrial(e), e.char, e));
$('drill-export').onclick = () => { const drills = filteredDrills.filter(e => selected.has(e.id)); if (!drills.length) { showExportToast(lang === 'jp' ? 'ドリルを選択してください' : 'Select drills first', true); return } const name = prompt(lang === 'jp' ? 'セット名（選択ドリルを書き出し）' : 'Set name (export selected drills)', lang === 'jp' ? 'ドリルセット' : 'drill_set'); if (name) exportDrillSet(drills, name) };
/*Preload export deps so first export click is instant*/
loadDirHandle(); loadModsuiteLabels();

/*HELP / INFO (section helps; literal Replay help-modal pattern; separate Trials / Drills sets, short slides)*/
const HELP_SETS = {
  trials: {
    en: [
      ['Combo Trials', 'Tag a combo in the COMBO LIST with a Combo Trial tag and it will be added here. Drag to change difficulty; the vs chip sets the opponent.', 1],
      ['Tags and Trophy', 'Trial tags sync with the COMBO LIST. You can click the trophy mark to tag it as Mastered.', 3],
      ['Recorded trials (REC)', 'REC means it was captured in the STREET FIGHTER 6 OVERDRIVE EDITION Custom Combo and has recorded timing and spacing.', 4],
      ['Exporting to the game', 'Select trials and Export to the STREET FIGHTER 6 OVERDRIVE EDITION Custom Combo folder.', 5]
    ],
    jp: [
      ['コンボトライアル', 'COMBO LISTにあるコンボに「コンボトライアル」タグを付けるとこちらに追加されます。ドラッグで難易度、vsチップで相手を変更可能。', 1],
      ['タグと達成', 'タグはCOMBO LISTと同期します。トロフィーをクリックすると達成済みのタグが付きます。', 3],
      ['RECトライアル', 'RECはSTREET FIGHTER 6 OVERDRIVE EDITIONで収録したコンボに付きます。', 4],
      ['ゲームへの書き出し', '選択したトライアルを出力すると、STREET FIGHTER 6 OVERDRIVE EDITION Custom Comboフォルダへ書き出しされます。', 5]
    ]
  },
  drills: {
    en: [
      ['Drills', 'Drills are managed by character. One set can contain upto 30 drills for Whiffs / Gaps.', 2],
      ['Drill sets', 'Drills can be added from replays and managed here.', 2],
      ['Drill tags', 'Drill tags describe the training situation, separate from combo tags.', 2],
      ['Import / Export', 'Import a drill file from STREET FIGHTER 6 OVERDRIVE EDITION mod and exported back.', 5]
    ],
    jp: [
      ['ドリル', 'ドリルはキャラクターごとに管理されます。1つのセットには最大30個のドリルを含めることができます。', 2],
      ['ドリルセット', 'ドリルはリプレイから追加でき、ここで管理できます。', 2],
      ['ドリルのタグ', '練習状況を表すタグで、コンボのタグとは別です。', 2],
      ['読み込み／書き出し', 'ドリルファイルはSTREET FIGHTER 6 OVERDRIVE EDITIONモッドのものを読み込みし、出力もできます。', 5]
    ]
  }
};
let helpSet = 'trials', helpIndex = 0;
function helpSlides() { return HELP_SETS[helpSet][lang === 'jp' ? 'jp' : 'en']; }
function renderHelpSlide() {
  const jp = lang === 'jp';
  const slides = helpSlides();
  helpIndex = Math.max(0, Math.min(slides.length - 1, helpIndex));
  const [title, body, figure] = slides[helpIndex];
  $('help-title').textContent = title;
  $('help-step').textContent = (helpIndex + 1) + ' / ' + slides.length;
  $('help-body').textContent = body;
  $('help-prev').textContent = jp ? '戻る' : 'Prev';
  $('help-next').textContent = jp ? '次へ' : 'Next';
  $('help-full').textContent = jp ? 'ヘルプ' : 'Help';
  $('help-close2').textContent = jp ? '閉じる' : 'Close';
  $('help-prev').disabled = helpIndex <= 0;
  $('help-next').disabled = helpIndex >= slides.length - 1;
  const img = $('help-image'), fig = $('help-figure');
  if (!figure) { fig.hidden = true; img.removeAttribute('src'); return; }
  const hlang = jp ? 'jp' : 'en', halt = jp ? 'en' : 'jp';
  const candidates = [`assets/images/help/help-15-${figure}_${hlang}.png`, `assets/images/help/help-15-${figure}_${halt}.png`];
  let cursor = 0;
  fig.hidden = false;
  img.onerror = () => { cursor += 1; if (cursor < candidates.length) img.src = candidates[cursor]; else fig.hidden = true; };
  img.alt = title;
  img.src = candidates[0];
}
function openHelp(set) {
  helpSet = HELP_SETS[set] ? set : 'trials';
  helpIndex = 0;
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


