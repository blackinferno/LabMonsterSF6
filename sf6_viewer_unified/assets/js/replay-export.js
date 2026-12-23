  /*---------- ModSuite export (combo trial + opponent drill) ----------*/
  /*Port of the verified replay->ModSuite exporter (2026-12-21, proof files
    tested in game). Trial = sf6.custom-trial.v1 for
    reframework/data/SF6_CustomTrials_data/<Fighter>/; drill = 8-slot
    recording set for SF6_RecordingSlotManager_data/. skill_id/notation/
    strength/check come from ModSuite _labels+_actions, compacted into
    assets/data/modsuite_labels.json and fetched on first export; if the
    fetch fails (file://) skill_id falls back to 0, which ModSuite accepts.*/
  let modsuiteLabelsPromise = null;
  function loadModsuiteLabels() {
    if (!modsuiteLabelsPromise) modsuiteLabelsPromise = fetch('assets/data/modsuite_labels.json')
      .then(x => x.ok ? x.json() : null).catch(() => null);
    return modsuiteLabelsPromise;
  }
  const MODSUITE_CHAR_FILE = { 'A.K.I.': 'AKI', 'M. Bison': 'Bison', 'C. Viper': 'CViper', 'Chun-Li': 'ChunLi', 'Dee Jay': 'DeeJay', 'E. Honda': 'EHonda', 'C.Viper': 'CViper', 'Yasmin': 'Yasmine' };
  function modsuiteTables(labels, char) {
    if (!labels) return null;
    return labels[MODSUITE_CHAR_FILE[char] || char.replace(/[\s.]/g, '')] || null;
  }
  function saveToTrainingList(name, obj, opponentName, originMeta) {
    /*Save to Training list only (lm_training_queue_v1, absorbed by
      training.js); file download happens from the Training page.*/
    try {
      const isTrial = obj && obj.schema === 'sf6.custom-trial.v1';
      const isDrill = Array.isArray(obj) && obj[0] && obj[0].timeline;
      if (isTrial || isDrill) {
        const notes = isTrial ? (obj.notes || '') : ((obj[0].info || {}).description || '');
        const m = notes.match(/replay\s+(\S+).*?frame\s+(\d+)|replay\s+(\S+)\s+f(\d+)/i);
        const q = JSON.parse(localStorage.getItem('lm_training_queue_v1') || '[]');
        const origin = originMeta && originMeta.replay != null && Number.isFinite(originMeta.frame)
          ? { replay: originMeta.replay, frame: originMeta.frame } : (m ? { replay: m[1] || m[3], frame: Number(m[2] || m[4]) } : null);
        const kind = isTrial ? 'trial' : 'drill';
        if (origin && q.some(x => x && x.kind === kind && x.origin && String(x.origin.replay) === String(origin.replay) && Number(x.origin.frame) === origin.frame)) {
          toast(replayLang() === 'jp' ? 'すでにトレーニングリストにあります' : 'Already in Training list', 4000);
          return false;
        }
        q.push({ id: 't' + Date.now() + Math.random().toString(36).slice(2, 7), kind,
          char: isTrial ? obj.character : name.split('_')[0], opponent: opponentName || '', title: isTrial ? obj.title : notes.split(';')[0],
          notation: isTrial ? (obj.steps || []).map(s => s.notation).join(' > ') : (obj[0].timeline || []).join(' '),
          origin,
          source: 'replay', payload: obj, filename: name, satisfied: false });
        localStorage.setItem('lm_training_queue_v1', JSON.stringify(q));
        return true;
      }
    } catch (e) { }
  }
  /*Fallback notation from action motion name; _labels notation overrides it.*/
  function modsuiteMotionToken(name) {
    const n = name || '';
    if (n === 'ATK_CTA') return 'DI';
    if (n === 'ATK_CTA_4') return 'DRv';
    if (n.includes('ATK_CTA_RUSH')) return 'DRC';
    if (n.includes('ATK_CTA_DASH')) return 'RAW DR';
    let m = n.match(/^ATK_([1-9])(LP|MP|HP|LK|MK|HK)(?:[A-Z]*_|_|$)/);
    if (m) return '789'.includes(m[1]) ? 'j.' + m[2] : m[1] === '5' ? m[2] : m[1] + '+' + m[2];
    m = n.match(/(?:^|_)(\d{2,6})(LP|MP|HP|LK|MK|HK|PP|KK|P|K)(?:_(L|M|H|EX|OD))?(?:_|$)/);
    if (m) {
      let btn = m[2]; const st = m[3] || (n.match(/_(L|M|H|EX|OD)(?:_|$)/) || [])[1];
      if ((btn === 'P' || btn === 'K') && st) btn = (st === 'EX' || st === 'OD') ? btn + btn : st + btn;
      return m[1] + '+' + btn;
    }
    m = n.match(/^(?:SAA|CAA)_?0?([123])/);
    if (m) return 'SA' + m[1];
    return n;
  }
  /*Hit steps + rush/stance mid-steps for a combo sequence (same derivation
    as the offline exporter; labels supply the displayed notation).*/
  function modsuiteComboSteps(r, side, s) {
    const allSegs = actionSegments(r, side);
    const segs = allSegs.filter(x => x.end >= s.frame - 30 && x.frame <= s.endFrame
      && /^(ATK|SPA|SAA|CAA|THR|NGA|NGS|KK_|KILLSTEP|SP_|OICHO)/.test(x.name) && !/STD|WAIT/.test(x.name));
    const parts = []; let prevHf = null;
    for (const hf of (s.hitFrames && s.hitFrames.length ? s.hitFrames : [s.frame])) {
      let x = [...segs].reverse().find(g => g.frame <= hf && g.end >= hf - 45 && !/^(KK_|KILLSTEP_F)/.test(g.name));
      if (!x) x = segs.find(g => g.frame > hf && g.frame <= hf + 5);
      if (!x) continue;
      const last = parts[parts.length - 1];
      if (last && last.seg === x) { last.hitFrames.push(hf); prevHf = hf; continue; }
      const fromF = prevHf !== null ? prevHf : Math.max(0, x.frame - 75);
      for (const g of allSegs) {
        if (g.frame <= fromF || g.frame > hf || g.round !== s.round) continue;
        let tok = null;
        if (/ATK_CTA_RUSH|ATK_CTA_DASH/.test(g.name)) tok = modsuiteMotionToken(g.name);
        else if (/^(KK_|KILLSTEP_F)/.test(g.name)) tok = 'KK';
        else continue;
        if (parts.some(p => p.seg === g)) continue;
        if (!parts.length && g.end < x.frame - 30) continue;
        parts.push({ tok, seg: g, hitFrames: [] });
      }
      parts.push({ tok: modsuiteMotionToken(x.name), seg: x, hitFrames: [hf] });
      prevHf = hf;
    }
    return parts;
  }
  const MODSUITE_BTNS = [[16, 'LP'], [32, 'MP'], [64, 'HP'], [128, 'LK'], [256, 'MK'], [512, 'HK']];
  /*Facing-relative demo mask (fwd=4, back=1, down=2, up=8) + timeline token;
    mask bits match the ModSuite recorder sample.*/
  function modsuiteMaskToken(p) {
    const d = p.dir_raw || 0;
    const up = !!(d & 1), down = !!(d & 2), left = !!(d & 4), right = !!(d & 8);
    const fwd = p.facing_right ? right : left, back = p.facing_right ? left : right;
    let mask = (up ? 8 : 0) | (down ? 2 : 0) | (fwd ? 4 : 0) | (back ? 1 : 0);
    mask |= (p.btn_raw || 0) & 0x3F0;
    let n = '5';
    if (up && fwd) n = '9'; else if (up && back) n = '7'; else if (up) n = '8';
    else if (down && fwd) n = '3'; else if (down && back) n = '1'; else if (down) n = '2';
    else if (fwd) n = '6'; else if (back) n = '4';
    const btns = MODSUITE_BTNS.filter(([bit]) => mask & bit).map(([, b]) => b);
    return [mask, n + (btns.length ? '+' + btns.join('+') : '')];
  }
  function modsuiteStrength(notation) {
    const m = notation.match(/\+(LP|MP|HP|LK|MK|HK|PP|KK)$/);
    if (!m || !/^\d{3}/.test(notation)) return 0;
    return { LP: 1, LK: 1, MP: 2, MK: 2, HP: 3, HK: 3, PP: 4, KK: 4 }[m[1]];
  }
  const MODSUITE_ICON = { LP: '<ICON ls>L', MP: '<ICON ms>M', HP: '<ICON hs>H', LK: '<ICON lk>L', MK: '<ICON mk>M', HK: '<ICON hk>H' };
  function modsuiteText(notation) {
    if (notation === 'DRC') return '<ICON 6><ICON 6>';
    let m = notation.match(/^(\d)\+(LP|MP|HP|LK|MK|HK)$/);
    if (m) return `<ICON ${m[1]}><ICON +>${MODSUITE_ICON[m[2]]}`;
    m = notation.match(/^(\d{3,6})\+(LP|MP|HP|LK|MK|HK|PP|KK|P|K)$/);
    if (m) return `<CMD _${m[1]}><ICON +><ICON s>`;
    m = notation.match(/^(LP|MP|HP|LK|MK|HK)$/);
    if (m) return MODSUITE_ICON[m[1]];
    return notation;
  }
  async function exportModsuiteTrial(r, side, s) {
    const atk = side ? 'p2' : 'p1', vic = side ? 'p1' : 'p2';
    const char = r.players[side].name;
    const modern = r.players[side].commandType === 1;
    const parts = modsuiteComboSteps(r, side, s);
    if (!parts.length) { toast('No combo steps to export'); return; }
    /*Jump step: bundled trials judge the jump itself before a jump-in
      (9 > j.HP, DI > 8 > j.HK; action_id 36/37/38 = BAS_JUMP_N/F/B_AIR,
      check_type 1, judge = air-segment start). Without this a jump-in
      trial starts mid-air with a j. attack as first step. Insert before
      an air part (j. tok, ATK_7/8/9, _Air special) whose preceding
      segments lead back to a jump segment (opener or mid-combo juggle
      jump); later air actions in the same jump do not re-insert. Walk
      back up to 3 contiguous attack segments: air-special phases sit
      between jump and hit segment, and some air specials replace the
      jump-air segment, leaving only BAS_JUMP_*_START (synthesize the
      air step id/frame then).*/
    {
      const segsAll = actionSegments(r, side);
      const segPos = new Map(segsAll.map((g, i) => [g.frame + ':' + g.id, i]));
      const partKeys = new Set(parts.map(p => p.seg.frame + ':' + p.seg.id));
      for (let i = parts.length - 1; i >= 0; i--) {
        const part = parts[i], name = part.seg.name || '';
        const air = part.tok.startsWith('j.') || /^ATK_[789]/.test(name) || /_Air(_|$)/.test(name);
        const j = segPos.get(part.seg.frame + ':' + part.seg.id);
        if (!air || !j) continue;
        let cur = part.seg;
        for (let k = j - 1; k >= Math.max(0, j - 3); k--) {
          const g = segsAll[k];
          if (g.round !== s.round || g.end < cur.frame - 2) break;
          const m = (g.name || '').match(/^BAS_JUMP_([FNB])_(AIR|START)/);
          if (m) {
            const tok = { F: '9', N: '8', B: '7' }[m[1]];
            const seg = m[2] === 'AIR' ? g
              : { ...g, id: { 9: 37, 8: 36, 7: 38 }[tok], name: `BAS_JUMP_${m[1]}_AIR` };
            parts.splice(i, 0, { tok, seg, hitFrames: [] });
            break;
          }
          if (partKeys.has(g.frame + ':' + g.id) || !/^(ATK|SPA|SAA|CAA)/.test(g.name || '')) break;
          cur = g;
        }
      }
    }
    /*Blocked precursor: opener converted from a cancel rush out of a
      blocked move ([MK] > DRC > 2LP). Include precursor as bracketed
      first step, keep DRC; dummy blocks it, then opener hits. Guard
      encoding from recorder sample rec_20261221_114003.json (block
      count 1, no switching): dummy:{guard:5,state:0} = block first
      hit then open. unique:{timer,type} power-up not emitted yet.*/
    let precursor = false;
    if (!parts[0].hitFrames.length && (parts[0].tok === 'DRC' || parts[0].tok === 'RAW DR')) {
      const segs = actionSegments(r, side), rush = parts[0].seg;
      const idx = segs.findIndex(g => g.frame === rush.frame && g.id === rush.id);
      if (idx > 0) {
        const g = segs[idx - 1];
        let contact = -1;
        for (let f = g.frame; f <= g.end; f++) if ((r.rows[f][vic].blockstun || 0) > 0) { contact = f; break; }
        if (g.round === s.round && g.end >= rush.frame - 2 && contact >= 0
            && r.rows[g.frame][vic].hp === r.rows[g.end][vic].hp) {
          parts.unshift({ tok: modsuiteMotionToken(g.name), seg: g, hitFrames: [contact], bracket: true });
          precursor = true;
        }
      }
    }
    const tbl = modsuiteTables(await loadModsuiteLabels(), char);
    /*Hit-frame segment is often a move phase (throw/DI/SA cinematic/loop),
      not the input action ModSuite labels list (bundled trials use the
      input id, e.g. DI 855 not hit-phase 857). Walk back over contiguous
      segments to the labelled input segment; loop hits collapse into it.*/
    if (tbl) {
      const allSegs = actionSegments(r, side);
      const pos = new Map(allSegs.map((g, i) => [g.frame + ':' + g.id, i]));
      const resolved = [];
      for (const part of parts) {
        let seg = part.seg;
        const lab = tbl.a[String(seg.id)];
        if (!lab || !lab[0]) {
          let cur = seg;
          for (let j = (pos.get(seg.frame + ':' + seg.id) ?? 0) - 1; j >= 0; j--) {
            const g = allSegs[j];
            if (g.round !== seg.round || g.end < cur.frame - 2) break;
            const gl = tbl.a[String(g.id)];
            if (gl && gl[0]) { seg = g; break; }
            cur = g;
          }
        }
        const last = resolved[resolved.length - 1];
        if (last && last.seg.frame === seg.frame && last.seg.id === seg.id) { last.hitFrames.push(...part.hitFrames); continue; }
        resolved.push({ ...part, seg });
      }
      parts.length = 0; parts.push(...resolved);
    }
    const startF = Math.max(0, parts[0].seg.frame - 12);
    const endF = Math.min(r.rows.length - 1, s.endFrame + 55);
    const rle = [], timeline = [];
    let run = 1, prevPair = null;
    for (let f = startF; f <= endF + 1; f++) {
      const pair = f <= endF ? modsuiteMaskToken(r.rows[f][atk]) : null;
      if (prevPair && pair && pair[0] === prevPair[0] && pair[1] === prevPair[1]) { run++; continue; }
      if (prevPair) { rle.push([run, prevPair[0]]); timeline.push(`${run}f : ${prevPair[1]}`); run = 1; }
      prevPair = pair;
    }
    const steps = [], stepFrames = [], judgeFrames = [];
    for (const [idx, part] of parts.entries()) {
      const seg = part.seg;
      let notation = part.tok, check = part.hitFrames.length ? 0 : 1;
      let skillId = 0, strType = modsuiteStrength(notation);
      const lab = tbl && tbl.a[String(seg.id)];
      if (lab) { if (lab[0]) notation = lab[0]; skillId = lab[1]; strType = lab[2]; check = lab[3]; }
      if (modern && tbl) {
        let auto = false;
        for (let f = Math.max(0, seg.frame - 2); f <= Math.min(r.rows.length - 1, seg.frame + 2); f++)
          if ((r.rows[f][atk].btn_raw || 0) & 512) auto = true;
        const over = (auto && tbl.s[String(seg.id)]) || tbl.m[String(seg.id)];
        if (over) { skillId = over[0]; strType = over[1]; }
      }
      /*Pre-opener rush without blocked precursor: no move to cancel in
        standalone trial, captured DRC becomes RAW DR (bundled convention).
        With precursor the DRC stays DRC.*/
      let actionId = seg.id;
      if (idx === 0 && !precursor && !part.hitFrames.length && notation === 'DRC' && tbl) {
        const raw = Object.keys(tbl.a).find(i => tbl.a[i][0] === 'RAW DR');
        if (raw) {
          actionId = +raw; notation = 'RAW DR';
          skillId = tbl.a[raw][1]; strType = tbl.a[raw][2]; check = tbl.a[raw][3];
          if (modern && tbl.m[raw]) { skillId = tbl.m[raw][0]; strType = tbl.m[raw][1]; }
        }
      }
      /*Blocked precursor only: labels check_type 0 (hit) never counts a
        blocked precursor as success (takebe in-game 2026-12-21).
        check_type 1 = action detection, so performing it counts
        regardless of block/hit. Normal hits keep labels check_type.*/
      if (idx === 0 && precursor) check = 1;
      const group = tbl && tbl.g[notation];
      steps.push({
        action_id: actionId,
        action_ids: group && group.includes(actionId) ? group : [actionId],
        check_type: check, ex_action_type: 0, flags: 0, judge_type: 0,
        next_step: -1, notation, option1: 0, option2: 0, skill_id: skillId,
        strength_type: strType, style_no: 0, text: modsuiteText(notation), trigger_no: 0,
      });
      stepFrames.push(seg.frame - startF);
      /*Precursor (check_type 1) judges at segment start, like DRC.*/
      judgeFrames.push(((idx === 0 && precursor) || !part.hitFrames.length ? seg.frame : part.hitFrames[0]) - startF);
    }
    const route = steps.map((x, i) => i === 0 && precursor ? `[${x.notation}]` : x.notation).join(' > ');
    /*Burnout latch: Drive hitting 0 latches until refill to full
      (60000), per round (Replay page derivation). Recorder samples:
      dummy burnout rec_20261221_132048 recipe teams[1]
      {DGaugeBreak:1,DGaugeStock:0,SGaugeStock:0} dummy state:1;
      dummy 3 Drive rec_20261221_132307 teams[1]
      {DGaugeStock:3,SGaugeStock:0} state:1; jumping dummy
      rec_20261221_132629 state:2 (not emitted: setting not kept).
      Capture drive/super 10000/bar. Whole bars at trial start:
      executor CEIL (route stays affordable), dummy FLOOR (chip
      thresholds honest). Dummy stocks recipe teams[1]. Executor
      stocks gauges numeric dg_stock/sa_stock (rec_20261221_133918
      dg3/sa1; gauges max overrides teams[0] in game). HP
      VGaugePoint not emitted (takebe: not needed trial);
      HealType/refill auto kept.*/
    const burnoutAt = key => {
      let bo = false, f = s.frame;
      while (f > 0 && r.rows[f - 1].round === s.round - 1) f--; /*rows round 0-based, seq 1-based*/
      for (let i = f; i <= s.frame; i++) {
        if ((r.rows[i][key].drive || 0) <= 0) bo = true;
        if (bo && (r.rows[i][key].drive || 0) >= 60000) bo = false;
      }
      return bo;
    };
    const execBo = burnoutAt(atk), vicBo = burnoutAt(vic);
    const team = (key, bo, ceil) => {
      const row = r.rows[startF][key];
      const bar = (v, cap) => Math.min(cap, ceil ? Math.ceil((v || 0) / 10000) : Math.floor((v || 0) / 10000));
      const t = { DGaugeStock: bar(row.drive, 6), SGaugeStock: bar(row.super, 3) };
      if (bo) { t.DGaugeBreak = 1; t.DGaugeStock = 0; }
      return t;
    };
    const execTeam = team(atk, execBo, true), vicTeam = team(vic, vicBo, false);
    const gauges = { dg_heal: 'auto', dg_stock: execBo ? 0 : execTeam.DGaugeStock, sa_heal: 'auto', sa_stock: execTeam.SGaugeStock };
    const recipe = { teams: [execBo ? { DGaugeBreak: 1, DGaugeStock: 0 } : {}, vicTeam] };
    /*Juri Fuha stock: unique:{stock:3,type:1} in the sample. Captured
      segment names SPA_FUHA_S (store +1 cap 3) / SPA_FUHAJIN_*
      (release -1), counted at trial start per round. Other
      characters' unique mapping unknown: not emitted.*/
    let unique = null;
    if (/Juri/.test(char)) {
      let c = 0;
      for (const seg of actionSegments(r, side)) {
        if (seg.frame > startF) break;
        if (seg.round !== s.round) continue;
        if (/^SPA_FUHA_S$/.test(seg.name || '')) c = Math.min(3, c + 1);
        if (/^SPA_FUHAJIN/.test(seg.name || '')) c = Math.max(0, c - 1);
      }
      if (c) unique = { stock: c, type: 1 };
    }
    const sign = r.rows[startF][atk].facing_right ? 1 : -1; /*demo mirrored facing-right*/
    const now = new Date();
    const pad = v => String(v).padStart(2, '0');
    const trial = {
      character: char, control: modern ? 'modern' : 'classic',
      demo: { frames: endF - startF + 1, judge_frames: judgeFrames, rle, step_frames: stepFrames, timeline },
      end_delay: 0, fighter_id: r.players[side].fighterId,
      ...(r.players[1 - side] && r.players[1 - side].fighterId ? { opponent: r.players[1 - side].fighterId } : {}),
      gauges,
      level: 0,
      notes: `Generated by Lab Monster from replay ${r.id} round ${s.round} frame ${s.frame}` + (precursor ? `. ${route}; bracketed precursor was blocked; dummy guard blocks first hit then opens` : '') + (execBo ? '; executor in burnout (recipe.teams[0], inferred symmetry)' : '') + (vicBo ? '; opponent in burnout (recipe.teams[1])' : '') + `; stocks at start executor D${gauges.dg_stock}/SA${gauges.sa_stock} dummy D${vicTeam.DGaugeStock}/SA${vicTeam.SGaugeStock}`,
      order: 0,
      recorded: {
        at: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`,
        damage: s.damage, drive_bars: steps.reduce((n, x) => n + (x.notation === 'DRC' ? 3 : x.notation === 'RAW DR' ? 1 : 0), 0),
        frames: endF - startF + 1, hits: s.hits, recorder: 1,
        signature: (modern ? 'M:' : 'C:') + steps.map((x, i) => `${i === 0 && precursor ? `[${x.notation}]` : x.notation}/${x.check_type}`).join('>'),
        super_bars: 0,
      },
      schema: 'sf6.custom-trial.v1',
      start: {
        p1: Math.round(sign * (r.rows[startF][atk].x || 0) * 100),
        p2: Math.round(sign * (r.rows[startF][vic].x || 0) * 100),
      },
      steps,
      title: `${char} ${r.id} f${s.frame}` + (precursor ? ` ${route}` : ''),
    };
    /*dummy state observed: 0 default/precursor guard:5 proven,
      1 dummy recipe present (burnout + 3-Drive samples), 2 jumping
      (not emitted). Recipe now always present -> state:1 always;
      guard:5/state:1 precursor merge untested.*/
    trial.dummy = { guard: precursor ? 5 : 0, state: 1 };
    trial.recipe = recipe;
    if (unique) trial.unique = unique;
    if (s.punishCounter || s.counterFw) trial.dummy_counter = 'punish';
    else if (s.counter || s.counterDm) trial.dummy_counter = 'counter';
    if (saveToTrainingList(`${char.replace(/[\s.]/g, '')}_${r.id}_f${s.frame}_trial.json`, trial, r.players[1 - side] && r.players[1 - side].name, { replay: r.id, frame: s.frame }) !== false) toast(replayLang() === 'jp' ? 'トレーニングリストに保存しました' : (tbl ? 'Saved to Training list' : 'Saved to Training list (labels unavailable, skill_id 0)'), 4000);
  }
  /*Drill: drillSide's captured inputs over [start,end] as a 30-slot
    recording set, slot 1 filled. Used for whiff-punish (dummy whiffs)
    and blockstring-gap interrupt (dummy runs the pressure string).
    Spacing lead-in (2026-12-21): slot files carry inputs only, no
    position field (Terry training block / Ryu_CNQ checked). Community
    drills encode spacing as walk lead-in frames; we prepend computed
    walk frames so dummy arrives at captured spacing at keyFrame
    (whiff start / gap frame), assuming playback starts at standard
    midscreen spacing 3.00 (bundled midscreen -150/150) with player
    stationary. Captured movement start->key is accounted. Walk speed
    = median BAS_FORWARD/BACKWARD x-velocity for this character in
    this replay (TIRED only if dummy starts in burnout); fallback
    0.047 fwd / 0.032 back documented approximation. Exact spacing +
    corner distance in slot name; state+recording bundle (stocks/
    burnout/HP/positions/counter-guard context) in info.description.
    Training state bundle on slot 1 (zz_guide_drill structure,
    version 1): dummy guard/counter/defense/status + playback loop
    + cleared reversal rows. Whiff/interrupt GuardType 0 = NO_GUARD
    inferred from DLL enum order NO_GUARD/GAP/ALL/RANDOM/COUNT
    (Terry 2=ALL, zz 3=RANDOM fit); counter normal (no forced
    counter, PC/counter arises naturally); other values zz defaults.
    Stocks/burnout/HP/position have no training-block fields:
    manual from description. Training-carrying drills are 30-slot
    (zz_guide/Terry); 8-slot Ryu_CNQ is legacy recording-only and
    its training block was ignored in game 2026-12-21, so export
    30 slots, zz empty shape, no name key on slot 1. Applied on
    opening the drill unless config.json import_training_setup
    is false (ModSuite README 2.2).*/
  function modsuiteDrillBurnout(r, key, frame) {
    let bo = false, f = frame;
    while (f > 0 && r.rows[f - 1].round === r.rows[frame].round) f--;
    for (let i = f; i <= frame; i++) {
      if ((r.rows[i][key].drive || 0) <= 0) bo = true;
      if (bo && (r.rows[i][key].drive || 0) >= 60000) bo = false;
    }
    return bo;
  }
  function modsuiteWalkSpeed(r, side, forward, tired) {
    const k = side ? 'p2' : 'p1', want = forward ? 'BAS_FORWARD' : 'BAS_BACKWARD', vals = [];
    for (const g of actionSegments(r, side)) {
      const n = g.name || '';
      if (!n.startsWith(want) || /TIRED/i.test(n) !== tired) continue;
      const dur = g.end - g.frame;
      if (dur < 6) continue;
      const sign = r.rows[g.frame][k].facing_right ? 1 : -1;
      const v = sign * ((r.rows[g.end][k].x || 0) - (r.rows[g.frame][k].x || 0)) / dur;
      if (forward && v > 0.005 && v < 0.12) vals.push(v);      if (!forward && v < -0.005 && v > -0.12) vals.push(-v);
    }
    if (vals.length) {
      vals.sort((a, b) => a - b);
      return [vals[Math.floor(vals.length / 2)], `capture median n=${vals.length}`];
    }
    return [forward ? 0.047 : 0.032, 'fallback approximation'];
  }
  function exportModsuiteDrill(r, drillSide, start, end, label, keyFrame) {
    const k = drillSide ? 'p2' : 'p1', o = drillSide ? 'p1' : 'p2';
    const char = r.players[drillSide].name;
    const modern = r.players[drillSide].commandType === 1;
    end = Math.min(r.rows.length - 1, Math.max(0, end));
    start = Math.max(0, Math.min(start, end));
    while (start < end && r.rows[start].round !== r.rows[end].round) start++;
    const key = Math.max(start, Math.min(keyFrame ?? start, end));
    const d0 = r.rows[start][k], dk = r.rows[key][k], pk = r.rows[key][o];
    const spacingKey = Math.abs((dk.x || 0) - (pk.x || 0));
    const sign = d0.facing_right ? 1 : -1;
    const disp = sign * ((dk.x || 0) - (d0.x || 0)); /*toward player +*/
    const leadDisp = 3.0 - disp - spacingKey;
    const dummyBo = modsuiteDrillBurnout(r, k, start), playerBo = modsuiteDrillBurnout(r, o, start);
    const forward = leadDisp >= 0;
    const [speed, speedSrc] = modsuiteWalkSpeed(r, drillSide, forward, dummyBo);
    const leadFrames = Math.min(240, Math.round(Math.abs(leadDisp) / speed));
    const leadDir = forward ? '6' : '4';
    /*Slot timeline grammar = physical classic names both controls
      (Modern recorder demo: LP/MP/HP/LK/MK/HK; L/M/H/SP/DI/DR invalid,
      dummy only walks). btn_raw bits are physical slots.*/
    const btns = MODSUITE_BTNS;
    const tokens = Array(leadFrames).fill(leadDir);
    for (let f = start; f <= end; f++) {
      const p = r.rows[f][k], d = p.dir_raw || 0;
      const up = !!(d & 1), down = !!(d & 2), left = !!(d & 4), right = !!(d & 8);
      const fwd = p.facing_right ? right : left, back = p.facing_right ? left : right;
      let n = '5';
      if (up && fwd) n = '9'; else if (up && back) n = '7'; else if (up) n = '8';
      else if (down && fwd) n = '3'; else if (down && back) n = '1'; else if (down) n = '2';
      else if (fwd) n = '6'; else if (back) n = '4';
      const bs = btns.filter(([bit]) => (p.btn_raw || 0) & bit).map(([, b]) => b);
      tokens.push(n + (bs.length ? ' + ' + bs.join(' + ') : ''));
    }
    const timeline = []; let run = 1;
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i + 1] === tokens[i]) { run++; continue; }
      timeline.push(`${run}f : ${tokens[i]}`); run = 1;
    }
    const cornerD = 7.65 - Math.abs(dk.x || 0), cornerP = 7.65 - Math.abs(pk.x || 0);
    const who = (key2, bo) => {
      const row = r.rows[start][key2];
      return `D${((row.drive || 0) / 10000).toFixed(2)}/SA${((row.super || 0) / 10000).toFixed(2)}${bo ? ' BURNOUT' : ''} HP${row.hp}`;
    };
    const ctx = [];
    if ((pk.blockstun || 0) > 0) ctx.push(`player blockstun ${pk.blockstun}f at key`);
    if ((pk.hitstun || 0) > 0) ctx.push(`player hitstun ${pk.hitstun}f at key`);
    if (pk.counter_fw) ctx.push('punish-counter flag at key');
    else if (pk.counter_dm) ctx.push('counter flag at key');
    const name = `${char} ${label || 'drill'} ${r.id} sp${spacingKey.toFixed(2)} c${cornerD.toFixed(2)}`;
    const desc = `${name}; Lab Monster ${label || 'drill'} state+recording: replay ${r.id} f${start} key f${key}; dummy ${char} ${who(k, dummyBo)}; player ${r.players[1 - drillSide].name} ${who(o, playerBo)}; spacing at key ${spacingKey.toFixed(2)} (dummy x${(dk.x || 0).toFixed(2)} y${(dk.y || 0).toFixed(2)}, player x${(pk.x || 0).toFixed(2)} y${(pk.y || 0).toFixed(2)}; corner dist dummy ${cornerD.toFixed(2)} player ${cornerP.toFixed(2)}); lead-in ${leadFrames}f:${leadDir} walk ${speed.toFixed(4)}/f (${speedSrc}), assumes start spacing 3.00 + player stationary; training bundle saved on slot 1 (dummy/playback/reversal); set stocks/burnout/position manually to match${ctx.length ? '; ' + ctx.join('; ') : ''}`;
    const revRow = () => ({ Count: 1, Delay: 0, Frame: 0, IsActive: false, IsFrame: false, IsValid: false, Level: 0, SkillIndex: -1, Type: -1 });
    const training = {
      dummy: {
        counter: { NC_TYPE: 0, NC_Weight: 1, NH_Weight: 1, PC_TYPE: 0, PC_Weight: 1 },
        defense: { DP_Type: 0, DR_DelayCount: 0, DR_DelayFrame: 0, DR_Getup_Weight: 0, DR_Guard_Weight: 0, DR_No_Weight: 100, DR_Type: 0, GD_Type: 0, GD_Weight: 50, QS_Type: 1, QS_Weight: 50 },
        guard: { GuardCount: 0, GuardOnlyType: 0, GuardType: (label === 'whiff punish' || label === 'interrupt') ? 0 : 3, GuardWeight: 50, IsGuardSwitching: true },
        status: { DummyActionType: 0, JumpType: 0 },
      },
      playback: { InfoType: 2, LoopType: 2, PlayType: 0 },
      reversal: { damage: Array.from({ length: 10 }, revRow), down: Array.from({ length: 10 }, revRow), guard: Array.from({ length: 10 }, revRow) },
      version: 1,
    };
    const slots = [{ active: true, empty: false, id: 1, info: { author: 'Lab Monster', description: desc, source: 'lab-monster' }, timeline, training, weight: 1 }];
    for (let i = 2; i <= 30; i++) slots.push({ active: false, empty: true, id: i, weight: 1 });
    if (saveToTrainingList(`${char.replace(/[\s.]/g, '')}_${r.id}_f${start}-${end}_slots30.json`, slots, r.players[1 - drillSide] && r.players[1 - drillSide].name, { replay: r.id, frame: key }) !== false)
      toast(replayLang() === 'jp' ? 'トレーニングリストに保存しました' : 'Saved to Training list', 4000);
  }
