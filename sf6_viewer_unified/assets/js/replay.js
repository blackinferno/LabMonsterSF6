/*Lab Monster Replay page (board design is source of truth).*/
(() => {
  'use strict';
  // Lab Monster replay import prototype — capture decoding + derivation.
  // Pure module: usable from the browser (app.js) and Node (test/verify.mjs).
  // Capture format: LabMonsterCapture.lua v1, compact columns v2
  // (frames.cols / frames.shapes / frames.json; dashboard decodes).

  const AI_ANNOTATION_CATEGORIES = ['anti-air', 'combo', 'defense', 'drive', 'neutral', 'offense', 'punish', 'resource', 'whiff'];
  const isAiAnnotation = a => AI_ANNOTATION_CATEGORIES.includes(a?.category);
  const isTimelineAnnotation = a => !a?.category || isAiAnnotation(a);
  const isCommentAnnotation = a => isTimelineAnnotation(a) || a?.category === 'Suggested combo';
  const WIN_BADGES = { 1: 'V', 2: 'C', 3: 'T', 4: 'D', 5: 'OD', 6: 'SA', 7: 'CA', 8: 'P' };
  const WINCOND_NAME = { OD: 'Overdrive finish', D: 'Draw', T: 'Timeout', P: 'Perfect', C: 'Chip finish', V: 'Victory (normal KO)', SA: 'Super Art finish', CA: 'Critical Art finish' };

  function expand(text) {
    const out = [];
    if (!text) return out;
    for (const tok of String(text).split(',')) {
      const star = tok.lastIndexOf('*');
      if (star > 0) {
        const v = tok.slice(0, star), k = Number(tok.slice(star + 1));
        for (let i = 0; i < k; i++) out.push(v);
      } else out.push(tok);
    }
    return out;
  }

  function column(col, scale) {
    const sep = col.indexOf(':');
    const t = col.slice(0, sep), body = col.slice(sep + 1);
    const conv = {
      i: s => parseInt(s, 10),
      x: s => parseInt(s, 10) / scale,
      g: s => parseFloat(s),
      b: s => s === '1',
    }[t];
    if (!conv) throw new Error(`unknown compact column type "${t}"`);
    return expand(body).map(tok => (tok === 'n' ? null : conv(tok)));
  }

  /** Decode compact-columns-v2 frames into row objects {round, fight_st, play_timer, p1:{}, p2:{}, proj?}.*/
  function decodeCompact(enc) {
    if (!enc || typeof enc !== 'object' || !enc.cols) throw new Error('frames: missing compact columns');
    const n = enc.n, scale = enc.scale;
    const rows = Array.from({ length: n }, () => ({ p1: {}, p2: {} }));
    const put = (path, i, v) => {
      const dot = path.indexOf('.');
      if (dot < 0) rows[i][path] = v;
      else rows[i][path.slice(0, dot)][path.slice(dot + 1)] = v;
    };
    const cols = {};
    for (const [path, c] of Object.entries(enc.cols)) {
      cols[path] = column(c, scale);
      if (cols[path].length !== n) throw new Error(`column ${path}: ${cols[path].length} values, expected ${n}`);
    }
    const shapes = enc.shapes || {};
    const inShape = path => Object.keys(shapes).some(s => path.startsWith(s + '.'));
    for (const [path, values] of Object.entries(cols)) {
      if (inShape(path)) continue;
      for (let i = 0; i < n; i++) if (values[i] !== null) put(path, i, values[i]);
    }
    const indexes = dims => {
      if (!dims.length) return [[]];
      const rest = indexes(dims.slice(1)), out = [];
      for (let i = 1; i <= dims[0]; i++) for (const r of rest) out.push([i, ...r]);
      return out;
    };
    for (const [path, dims] of Object.entries(shapes)) {
      const leaf = new Map(indexes(dims).map(ix => [ix.join('.'), cols[`${path}.${ix.join('.')}`]]));
      const build = (d, prefix, f) => d.length === 1
        ? Array.from({ length: d[0] }, (_, j) => leaf.get([...prefix, j + 1].join('.'))[f])
        : Array.from({ length: d[0] }, (_, j) => build(d.slice(1), [...prefix, j + 1], f));
      const first = leaf.get(indexes(dims)[0].join('.'));
      for (let f = 0; f < n; f++) if (first[f] !== null) put(path, f, build(dims, [], f));
    }
    for (const [path, e] of Object.entries(enc.json || {})) {
      const idx = expand(e.i);
      const vals = Array.isArray(e.v) ? e.v : Object.values(e.v || {});
      idx.forEach((i, k) => put(path, Number(i), JSON.parse(vals[k])));
    }
    return rows;
  }

  const LEAGUES = ['Rookie', 'Iron', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond'];
  function rankLabel(player) {
    if (!player) return '';
    const { league_rank: lr, master_league: ml, master_rating: mr, master_rating_ranking: ranking } = player;
    if (lr === 39) return 'New Challenger';
    if (lr >= 1 && lr <= 35) {
      const league = LEAGUES[Math.floor((lr - 1) / 5)], star = ((lr - 1) % 5) + 1;
      return `${league} ${star}`;
    }
    if (lr === 36) {
      let tier = 'Master';
      if (ml === 37) tier = 'LEGEND';
      else if (mr >= 1800) tier = 'Ultimate Master';
      else if (mr >= 1700) tier = 'Grand Master';
      else if (mr >= 1600) tier = 'High Master';
      const parts = [tier];
      if (ml === 37 && ranking) parts.push(`${ranking}${ordinal(ranking)}`); /*ranking number only for Legend*/
      if (mr) parts.push(`${mr} MR`);
      return parts.join(' · ');
    }
    return '';
  }
  function ordinal(n) {
    const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return s[(v - 20) % 10] || s[v] || s[0];
  }

  /** Round-end call from win code (+ both-HP-0 override), matching the board.*/
  function roundEndLabel(code, bothHpZero) {
    if (bothHpZero) return 'DOUBLE KO';
    if (code === 8) return 'PERFECT';
    if (code === 3) return 'TIME OVER';
    if (code === 4) return 'DRAW';
    return 'KO';
  }

  /*Facing-relative numpad+buttons from dir_raw/btn_raw (btn low bits side-relative).*/
  function inputNotation(p, modern) {
    const d = p.dir_raw || 0;
    const up = !!(d & 1), down = !!(d & 2), left = !!(d & 4), right = !!(d & 8);
    const fwd = p.facing_right ? right : left, back = p.facing_right ? left : right;
    let n = '5';
    if (up && fwd) n = '9'; else if (up && back) n = '7'; else if (up) n = '8';
    else if (down && fwd) n = '3'; else if (down && back) n = '1'; else if (down) n = '2';
    else if (fwd) n = '6'; else if (back) n = '4';
    const btns = (modern
      ? [[16, 'L'], [128, 'M'], [256, 'H'], [32, 'SP'], [64, 'DI'], [512, 'DR']]
      : [[16, 'LP'], [32, 'MP'], [64, 'HP'], [128, 'LK'], [256, 'MK'], [512, 'HK']])
      .filter(([bit]) => (p.btn_raw || 0) & bit).map(([, name]) => name);
    return n === '5' && !btns.length ? 'N' : n + (btns.length ? btns.join('+') : '');
  }

  function actionName(actions, side, actionId) {
    const entry = actions?.[side]?.names?.[String(actionId)];
    if (!entry) return `act_${actionId}`;
    return entry.motion || entry.enum || `act_${actionId}`;
  }

  /** Parse + derive one LabMonsterCapture replay file (already JSON-parsed).*/
  function parseReplay(data, fileName = '') {
    if (!data || typeof data !== 'object') throw new Error('not a JSON object');
    if (!data.replay_id || !data.meta || !data.frames) throw new Error('missing replay_id/meta/frames — not a Lab Monster capture');
    const rows = Array.isArray(data.frames) ? data.frames : decodeCompact(data.frames);
    if (data.frame_count && rows.length !== data.frame_count)
      throw new Error(`frame count mismatch: decoded ${rows.length}, header ${data.frame_count}`);
    const meta = data.meta;
    const fighters = meta.fighters || [];
    const players = (meta.players || []).map((pl, i) => ({
      ...pl,
      name: fighters[i]?.name || `Character ${pl.playing_character_id ?? pl.character_id ?? '?'}`,
      fighterId: fighters[i]?.fighter_id ?? pl.playing_character_id,
      commandType: fighters[i]?.command_type,
      isRandom: pl.character_id === 254,
      rank: rankLabel(pl),
      wins: (pl.round_results || []).filter(c => c > 0).length,
    }));
    const actions = [data.actions?.[0], data.actions?.[1]];

    // Round segments. `round` is 0-based in the capture, but some
    // captures carry a flat/missing round column while round_results
    // (and the fight_st cycle) show multiple rounds — the prototype
    // import split those by fight_st, so do the same instead of
    // collapsing the match to Round 1 only.
    let roundNums = [...new Set(rows.map(r => r.round ?? 0))].sort((a, b) => a - b);
    const expectedRounds = Math.max(0, ...players.map(pl => (pl.round_results || []).length));
    if (roundNums.length < expectedRounds) {
      const bounds = [0];
      let sawFight = false, sawEnd = false;
      for (let i = 1; i < rows.length && bounds.length < expectedRounds; i++) {
        const st = rows[i].fight_st, pst = rows[i - 1].fight_st;
        if (st === 4) sawFight = true;
        if (sawFight && (st === 5 || st === 6 || st === 7)) sawEnd = true;
        // Next round intro/demo after the previous round ended, or a
        // full HP + 99-clock reset entering fight again.
        const introStart = sawEnd && st >= 1 && st <= 3 && pst >= 4;
        const resetStart = sawEnd && st === 4 && pst !== 4 &&
          rows[i].play_timer >= 99 && rows[i].p1.hp >= rows[i].p1.vital_max && rows[i].p2.hp >= rows[i].p2.vital_max;
        if (introStart || resetStart) { bounds.push(i); sawFight = st === 4; sawEnd = false; }
      }
      if (bounds.length > roundNums.length) {
        bounds.forEach((start, rn) => {
          const end = rn + 1 < bounds.length ? bounds[rn + 1] : rows.length;
          for (let i = start; i < end; i++) rows[i].round = rn;
        });
        roundNums = bounds.map((_, rn) => rn);
      }
    }
    const rounds = roundNums.map(rn => {
      const idx = rows.map((r, i) => (r.round === rn ? i : -1)).filter(i => i >= 0);
      const start = idx[0], segEnd = idx[idx.length - 1];
      const fightStart = idx.find(i => rows[i].fight_st === 4) ?? start;
      // Fight-end trigger: HP-0 frame, else clock-0, else last fight frame.
      let trigger = idx.find(i => rows[i].fight_st === 4 && (rows[i].p1.hp <= 0 || rows[i].p2.hp <= 0));
      if (trigger === undefined) trigger = idx.find(i => rows[i].fight_st === 4 && rows[i].play_timer <= 0);
      if (trigger === undefined) trigger = [...idx].reverse().find(i => rows[i].fight_st === 4) ?? segEnd;
      const codes = players.map(pl => pl.round_results?.[rn] ?? 0);
      const winner = codes[0] > 0 ? 0 : codes[1] > 0 ? 1 : -1;
      const bothZero = rows[trigger].p1.hp <= 0 && rows[trigger].p2.hp <= 0;
      return {
        n: rn + 1, start, fightStart, trigger,
        end: Math.min(segEnd, trigger + 120),
        codes, winner, bothZero,
        label: roundEndLabel(winner >= 0 ? codes[winner] : 4, bothZero),
        endClock: rows[trigger].play_timer,
      };
    });

    /*Board clock: play_timer - elapsed/60 within each integer second; >75f same-value runs (cinematics) hold, KO tail holds trigger clock.*/
    const clockArr = new Array(rows.length).fill(99),
      wasteClockArr = new Array(rows.length).fill(99), freezeSpans = {};
    for (const rd of rounds) {
      freezeSpans[rd.n] = []; let runStart = rd.fightStart;
      for (let f = rd.fightStart + 1; f <= rd.trigger + 1; f++) {
        if (f > rd.trigger || rows[f].play_timer !== rows[runStart].play_timer) {
          if (f - runStart > 75) freezeSpans[rd.n].push([runStart, f - 1]);
          runStart = f;
        }
      }
      let since = 1;
      for (let f = rd.fightStart; f <= rd.end && f < rows.length; f++) {
        if (f > rd.fightStart && rows[f].play_timer !== rows[f - 1].play_timer) since = 0;
        clockArr[f] = Math.max(0, (rows[f].play_timer ?? 99) - Math.min(0.99, since / 60));
        /*Gauge-waste clock: play_timer interpolation WITHOUT freeze hold below; cinematic holding timer >75f still falls to timer-0.99 (~1s max per held second), not whole span at 0.*/
        wasteClockArr[f] = clockArr[f]; since++;
      }
      for (const [a, b] of freezeSpans[rd.n]) for (let f = a; f <= b; f++)clockArr[f] = clockArr[a];
      for (let f = rd.trigger + 1; f <= rd.end && f < rows.length; f++) { clockArr[f] = clockArr[rd.trigger]; wasteClockArr[f] = wasteClockArr[rd.trigger]; }
      rd.endClock = clockArr[rd.trigger];
    }
    const replay = {
      clock: clockArr, wasteClock: wasteClockArr, freezeSpans,
      id: data.replay_id, fileName, version: data.version,
      endedReason: data.ended_reason, complete: !!meta.complete,
      uploadedAt: meta.uploaded_at ? new Date(meta.uploaded_at * 1000) : null,
      capturedAt: meta.captured_at || '',
      battleType: meta.replay_battle_type, battleSubType: meta.replay_battle_sub_type,
      players, rows, rounds, actions,
      annotations: Array.isArray(data.annotations) ? data.annotations : [],
      favorite: !!data.favorite, review: data.review || null, video: data.video || null, _raw: data, _fileHandle: null,
      score: players.map(p => p.wins),
    };
    replay.sequences = deriveSequences(replay);
    replay.keyMoments = deriveKeyMoments(replay);
    replay.inputs = [deriveInputs(rows, 'p1', players[0].commandType === 1), deriveInputs(rows, 'p2', players[1].commandType === 1)];
    replay.attempts = deriveAttempts(replay);
    replay.events = deriveEvents(replay);
    return replay;
  }

  function deriveInputs(rows, side, modern) {
    const out = [];
    let prev = null, start = 0;
    for (let i = 0; i <= rows.length; i++) {
      const nt = i < rows.length ? inputNotation(rows[i][side], modern) : null;
      if (nt !== prev) {
        if (prev !== null && prev !== 'N') out.push({ frame: start, end: i - 1, hold: i - start, notation: prev });
        prev = nt; start = i;
      }
    }
    return out;
  }

  /** Damage sequences credited to the attacker: combo_cnt segments (true * combos + throw sequences) plus standalone HP drops (single hits).*/
  const RP_MOVE_NAMES = {
    SPA_FUHA: "Fuha store", SPA_FUHA_S: "Fuha store",
    SPA_FUHAJIN_L: "Fuha release", SPA_FUHAJIN_M: "Fuha release",
    SPA_FUHAJIN_H: "Fuha release", SPA_FUHAJIN_H_1_2: "Enhanced Fuha release",
    SPA_FUHAJIN_H_1_2_3: "Enhanced Fuha release",
    SPA_SHIKKUSEN: "Saihasho", SPA_TENSENRIN: "Tensenrin",
    SPA_BOMB: "Blanka-chan Bomb", SPA_THUNDER: "Electric Thunder",
    SPA_ROLLING: "Rolling Attack", SPA_AERIAL: "Aerial Rolling"
  };
  function rpDisplayName(motion) {
    if (!motion) return null;
    if (motion === "ATK_CTA") return "Drive Impact";
    if (motion === "ATK_CTA_4") return "Drive Reversal";
    if (motion === "ATK_CTA_RUSH" || motion === "ATK_CTA_DASH" || motion === "DRIVE_RUSH")
      return "Drive Rush";
    if (/^DPA_[HML]$/.test(motion)) return "Perfect Parry";
    if (/^DPA_/.test(motion)) return "Drive Parry";
    if (motion === "NGS" || motion === "NGA_6" || motion === "NGA_4" || motion === "NGF") return "Throw";
    if (/^NGE(_|$)/.test(motion)) return "Throw Escape"; /*NGD_* = landed-throw victim phase, not escape*/
    let m = motion.match(/^ATK_([789])(LP|MP|HP|LK|MK|HK)(?:_|$)/);
    if (m) return "j." + m[2];
    m = motion.match(/^ATK_([1-9])(LP|MP|HP|LK|MK|HK)(?:_|$)/);
    if (m) return m[1] + m[2];
    m = motion.match(/^ATK_([1-9]{2})(LP|MP|HP|LK|MK|HK)(?:_|$)/);
    if (m) return m[1] + m[2];
    if (/^(SAA|CAA)_/.test(motion)) return "SA";
    if (/^SPA_ROLLING_8/.test(motion)) return "Vertical Rolling";
    if (/^SPA_ROLLING/.test(motion)) return "Rolling Attack";
    if (/^ATK_2MPK/.test(motion)) return "2MP+MK";
    if (/^SPA_/.test(motion)) {
      let base = motion.replace(/_(START|END|Loop|LOOP|LAND|AIR|CR|GUARD|HOLD|CHARGE|WTM)$/i, "")
        .replace(/_(START|END|Loop|LOOP|LAND|AIR|CR|GUARD|WTM)$/i, "")
        .replace(/_(F|B)_Loop$/i, "");
      if (RP_MOVE_NAMES[base]) return RP_MOVE_NAMES[base];
      if (RP_MOVE_NAMES[motion]) return RP_MOVE_NAMES[motion];
      const od = /_EX$/i.test(base);
      base = base.replace(/^SPA_/, "").replace(/_EX$/i, "")
        .replace(/_(L|M|H|F|B|8|2|1|3)$/, "");
      if (RP_MOVE_NAMES["SPA_" + base]) return (od ? "OD " : "") + RP_MOVE_NAMES["SPA_" + base];
      const pretty = base.split("_").filter(Boolean)
        .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");
      return pretty ? (od ? "OD " : "") + pretty : null;
    }
    if (/^ATK_/.test(motion)) {
      const pretty = motion.replace(/^ATK_/, "").split("_").filter(Boolean)
        .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");
      return pretty || null;
    }
    return null;
  }
  function deriveSequences(replay) {
    const { rows, actions } = replay;
    const seqs = [];
    const segsBySide = [0, 1].map(side => {
      const k = side ? 'p2' : 'p1', out = []; let st = 0;
      for (let i = 1; i <= rows.length; i++)if (i === rows.length || rows[i][k].action_id !== rows[st][k].action_id || rows[i].round !== rows[st].round) {
        const motion = actionName(actions, side, rows[st][k].action_id);
        out.push({ a: st, b: i - 1, motion, name: rpDisplayName(motion) }); st = i;
      } return out;
    });
    const nameAt = (side, f) => {
      const segs = segsBySide[side]; let lo = 0, hi = segs.length - 1, at = null;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (segs[mid].a <= f) { at = segs[mid]; lo = mid + 1; } else hi = mid - 1; }
      if (at && at.name) return at.name;
      for (let i = segs.indexOf(at) - 1; i >= 0; i--) { if (f - segs[i].b > 120) break; if (segs[i].name) return segs[i].name; }
      return null;
    };
    /*Board via tags, derived once per sequence (mkSeq): viaDR = a Drive Rush segment ending within 120f before the first hit and starting no later than it; saLabel = first SA spend in [firstHit-90, endFrame].*/
    const saSpends = [0, 1].map(side => {
      const k = side ? 'p2' : 'p1', out = [];
      for (let f = 1; f < rows.length; f++) {
        const drop = rows[f - 1][k].super - rows[f][k].super;
        if (drop >= 9000 && rows[f].fight_st >= 4) out.push({
          f, level: Math.max(1, Math.round(drop / 10000)),
          ca: drop >= 29000 && rows[f][k].hp <= 0.25 * (rows[f][k].vital_max || 10000)
        });
      }
      return out;
    });
    const tagSeq = (side, firstHit, endFrame) => {
      const spend = saSpends[side].find(sp => sp.f >= firstHit - 90 && sp.f <= endFrame);
      return {
        viaDR: segsBySide[side].some(g => g.name === 'Drive Rush' && g.b >= firstHit - 120 && g.a <= firstHit),
        saLabel: spend ? ('SA' + spend.level + (spend.ca ? ' (CA)' : '')) : null
      };
    };
    for (const [atk, vic] of [['p1', 'p2'], ['p2', 'p1']]) {
      const side = atk === 'p1' ? 0 : 1;
      const inCombo = new Array(rows.length).fill(false);
      const claimedHit = new Set();
      let i = 0;
      while (i < rows.length) {
        if ((rows[i][atk].combo_cnt || 0) > 0) {
          const s = i; let maxc = 0;
          while (i < rows.length && (rows[i][atk].combo_cnt || 0) > 0) {
            maxc = Math.max(maxc, rows[i][atk].combo_cnt); inCombo[i] = true; i++;
          }
          const e = i - 1;
          const from = Math.max(0, s - 2);
          let dmg = 0, firstHit = s, lastHit = s; const hitFrames = [], hitList = [];
          /*Final tick drop on e+1 belongs here; hit-frame marking stops standalone recount.*/
          const eTick = (e + 1 < rows.length && rows[e + 1].round === rows[s].round) ? e + 1 : e;
          for (let j = Math.max(1, from); j <= eTick; j++) {
            if (claimedHit.has(j)) continue;
            const drop = rows[j - 1][vic].hp - rows[j][vic].hp;
            if (drop > 0) { claimedHit.add(j); if (!dmg) firstHit = j; lastHit = j; dmg += drop; hitFrames.push(j); hitList.push({ f: j, dmg: drop, name: nameAt(side, j) || 'Hit' }); }
          }
          /*True combo=2+ distinct moves; contiguous same-family phases merge, non-contiguous repeat counts again.*/
          const famOf = m => (m || '').replace(/_(START|END|Loop|LOOP|LAND|AIR|HIT|GUARD|MISS|DAGEKI|WTM|TURNEND|Stock\d+|SP_Attack|Attack|Faint|Tama|Idle|Parry|turn|Landing)$/i, '').replace(/_(START|END|Loop|LOOP|LAND|AIR|HIT|Stock\d+)$/i, '');
          let moveCount = 0, prevSeg = null, prevFam = '';
          for (const hf of hitFrames) {
            const seg = [...segsBySide[side]].reverse().find(g => g.a <= hf && g.b >= hf - 45 && /^(ATK|SPA|SAA|CAA)/.test(g.motion || '') && !/ATK_CTA_(RUSH|DASH)|DPA_/.test(g.motion || '')); /*DI/DRv (ATK_CTA/ATK_CTA_4) count as moves*/
            if (!seg) continue;
            const fam = famOf(seg.motion);
            if (prevSeg && fam === prevFam && seg.a <= prevSeg.b + 30 && (seg === prevSeg || seg.motion !== prevSeg.motion)) { prevSeg = seg; continue; } /*30f phase merge only for phase variants (SAA_01 -> _Stock0); exact same move repeated (5MP > 5MP) counts again*/
            moveCount++; prevSeg = seg; prevFam = fam;
          }
          let isThrow = false;
          for (let j = s; j <= e; j++) if (/^(NGS|NGA)(_|$)|THR|THROW/.test(actionName(actions, side, rows[j][atk].action_id))) { isThrow = true; break; }
          if (dmg > 0) seqs.push({
            side, round: (rows[s].round ?? 0) + 1, frame: firstHit, endFrame: e, lastHitFrame: lastHit, hitFrames, hitList,
            hits: maxc, damage: dmg, moveCount, combo: maxc >= 2 && moveCount >= 2 && !isThrow, isThrow,
            starter: actionName(actions, side, rows[firstHit][atk].action_id),
            counter: !!rows[firstHit][vic].counter_dm,
            punishCounter: !!rows[firstHit][vic].counter_fw,
            ko: rows[lastHit][vic].hp <= 0, ...tagSeq(side, firstHit, e),
          });
          for (const hf of hitFrames) inCombo[hf] = true;
        } else i++;
      }
      // Standalone drops outside combo segments (single hits, chip, poison DOT
      // ticks coalesced by proximity so DOT does not flood the list).
      let pending = null;
      const flush = () => { if (pending) { Object.assign(pending, tagSeq(side, pending.frame, pending.endFrame)); seqs.push(pending); } pending = null; };
      for (let j = 1; j < rows.length; j++) {
        if (rows[j].round !== rows[j - 1].round) { flush(); continue; }
        const drop = rows[j - 1][vic].hp - rows[j][vic].hp;
        if (drop <= 0 || inCombo[j]) continue;
        if (pending && j - pending.endFrame <= 90 && drop <= 2 && j - pending.frame <= 300) {
          /*poison DOT ticks: coalesce damage, never inflate hit count, cap span so ticks cannot chain forever*/
          pending.damage += drop; pending.endFrame = j; pending.lastHitFrame = j; pending.hitFrames.push(j); pending.hitList.push({ f: j, dmg: drop, name: nameAt(side, j) || 'Hit' });
        } else {
          flush();
          pending = {
            side, round: (rows[j].round ?? 0) + 1, frame: j, endFrame: j, lastHitFrame: j, hitFrames: [j], hitList: [{ f: j, dmg: drop, name: nameAt(side, j) || 'Hit' }],
            hits: 1, damage: drop, combo: false,
            starter: actionName(actions, side, rows[j][atk].action_id),
            counter: !!rows[j][vic].counter_dm,
            punishCounter: !!rows[j][vic].counter_fw,
            ko: rows[j][vic].hp <= 0,
          };
        }
      }
      flush();
    }
    return seqs.sort((a, b) => a.frame - b.frame);
  }

  function momentColor(m) {
    if (m.end) return m.label === 'PERFECT' ? '#ffd21f' : m.label === 'TIME OVER' ? '#4f9be0' : m.label === 'DRAW' ? '#9aa0a8' : '#ff5a4d';
    if (m.color) return m.color;
    return popupColors(m.label)[0];
  }
  /*Light timeline: pale tag colors (TE white, C/SA1/PERFECT yellow, PP/SA2/SA3 pale purple, DRv pale green, FA pale cyan) vanish on the light chart — darken the line only; capsule keeps the tag color.*/
  function momentLineColor(m) {
    const col = momentColor(m);
    if (!isLightTheme() || !/^#[0-9a-f]{6}$/i.test(col)) return col;
    let rgb = [1, 3, 5].map(i => parseInt(col.slice(i, i + 2), 16));
    const lum = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
    if (lum <= 0.45) return col;
    rgb = rgb.map(v => Math.round(v * 0.45 / lum));
    return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
  }
  function deriveKeyMoments(replay) {
    const { rows, rounds, sequences } = replay;
    const out = [];
    const nm = side => replay.players[side].name;
    for (const rd of rounds) {
      const first = sequences.find(s => s.round === rd.n);
      if (first) out.push({ frame: first.frame, round: rd.n, side: first.side, tag: 'FA', label: 'First Attack', color: '#4fd2f2', detail: `${({ DI: 'Drive Impact', DRv: 'Drive Reversal', DR: 'Drive Rush', CR: 'Cancel Drive Rush', DP: 'Drive Parry', JP: 'Perfect Parry' })[openerName(replay, first.side, first.frame, first.starter)] || openerName(replay, first.side, first.frame, first.starter) || 'First hit'} lands — first attack of Round ${rd.n}` });
      const isLast = rd.n === rounds.length;
      out.push({
        frame: rd.trigger, round: rd.n, side: rd.winner, tag: rd.label === 'KO' ? 'KO' : rd.label, label: rd.label, end: true,
        detail: rd.winner >= 0 ? (isLast ? `${nm(rd.winner)} wins the match ${replay.score[0]}–${replay.score[1]}` : `${nm(rd.winner)} takes Round ${rd.n}`)
          : `Round ${rd.n} is a draw`
      });
    }
    for (const s of sequences) {
      if (s.punishCounter) out.push({
        frame: s.frame, round: s.round, side: s.side, tag: 'PC', label: 'Punish Counter', color: '#ff6a3d',
        detail: `Punish counter${s.combo ? ' combo' : ''} — ${s.hits} hit${s.hits === 1 ? '' : 's'}, ${s.damage.toLocaleString()} dmg`
      });
      else if (s.counter && s.combo) out.push({
        frame: s.frame, round: s.round, side: s.side, tag: 'C', label: 'Counter Hit', color: '#ffd21f',
        detail: `Counter-hit combo — ${s.hits} hits, ${s.damage.toLocaleString()} dmg`
      });
    }
    for (const [side, p] of [[0, 'p1'], [1, 'p2']]) {
      for (const rd of rounds) {
        let start = null;
        for (let i = rd.fightStart; i <= rd.trigger; i++) {
          if (start === null && rows[i][p].drive <= 0) start = i;
          if (start !== null && (rows[i][p].drive >= 60000 || i === rd.trigger)) {
            out.push({ frame: start, round: rd.n, side, tag: 'BO', label: 'Burnout', color: '#9aa0a8', detail: `${nm(side)} burns out — Drive empty` });
            start = null;
          }
        }
      }
      for (let i = 1; i < rows.length; i++) {
        if (rows[i].round !== rows[i - 1].round) continue;
        const drop = rows[i - 1][p].super - rows[i][p].super;
        if (drop >= 9000 && rows[i].fight_st >= 4) {
          const level = Math.max(1, Math.min(3, Math.round(drop / 10000)));
          const ca = drop >= 29000 && rows[i][p].hp <= 0.25 * (rows[i][p].vital_max || 10000);
          /*Board: install SA band lasts the install (until), not 75f.*/
          let until;
          for (let f = Math.max(0, i - 30); f < Math.min(rows.length, i + 301); f++) {
            const q = rows[f][p];
            if ((q.style_timer || 0) > 0 && INSTALL_STYLE[replay.players[side].name] === (q.style_no || 0)) {
              let e = f; while (e + 1 < rows.length && (rows[e + 1][p].style_timer || 0) > 0 &&
                INSTALL_STYLE[replay.players[side].name] === (rows[e + 1][p].style_no || 0)) e++;
              if (e - f >= 90) until = e;
              break;
            }
          }
          out.push({
            frame: i, round: (rows[i].round ?? 0) + 1, side, tag: 'SA' + level, until,
            label: 'SA' + level + (ca ? ' (CA)' : ''), color: level === 1 ? '#ffd21f' : '#c9a7ff', detail: `${level} stock${level === 1 ? '' : 's'} spent`
          });
        }
      }
      const segs = mergedActionSegments(replay, side);
      for (let gi = 0; gi < segs.length; gi++) {
        const g = segs[gi], vic = side ? 'p1' : 'p2';
        if (g.name === 'ATK_CTA') {
          const seq = sequences.find(q => q.side === side && q.frame >= g.frame && q.frame <= g.end + 45);
          const blocked = !seq && rows.slice(g.frame, Math.min(rows.length, g.end + 46)).some(r => (r[vic].blockstun || 0) > 0);
          let armor = 0; const armorEnd = seq ? seq.frame : g.end;
          for (let f = Math.max(1, g.frame); f <= armorEnd; f++)
            if (rows[f - 1][p].hp - rows[f][p].hp >= 10) armor++;
          const outcome = seq ? (seq.punishCounter ? 'punish counter' : 'connects') : blocked ? 'is blocked' : 'whiffs';
          out.push({
            frame: g.frame, round: g.round, side, tag: 'DI', label: 'Drive Impact', color: '#ff6a3d', whiff: !seq && !blocked,
            detail: 'Drive Impact ' + (armor ? `armors through ${armor} hit${armor === 1 ? '' : 's'} — ${outcome}` : outcome)
          });
        } else if (/^NGE(_|$)/.test(g.name)) {
          if (!out.some(m => m.tag === 'TE' && Math.abs(m.frame - g.frame) < 120))
            out.push({ frame: g.frame, round: g.round, side, tag: 'TE', label: 'Throw Escape', color: '#ffffff', detail: `Escapes ${nm(1 - side)}'s throw` });
        } else if (isJustParrySeg(segs, gi, replay, side)) {
          if (!out.some(m => m.tag === 'PP' && Math.abs(m.frame - g.frame) < 60))
            out.push({ frame: g.frame, round: g.round, side, tag: 'PP', label: 'Perfect Parry', color: '#c9a7ff', detail: 'Perfect-parry succeeds' });
        } else if (g.name === 'ATK_CTA_4') {
          if (out.some(m => m.tag === 'DRv' && m.side === side && Math.abs(m.frame - g.frame) < 90)) continue;
          const hit = sequences.some(q => q.side === side && q.frame >= g.frame && q.frame <= g.end + 90);
          out.push({
            frame: g.frame, round: g.round, side, tag: 'DRv', label: 'Drive Reversal', color: '#7ee08a',
            detail: 'Drive Reversal ' + (hit ? 'connects' : 'whiffs')
          });
        }
      }
    }
    return out.sort((a, b) => a.frame - b.frame);
  }
  /*DI/DRv phases merge; NGA/PP gating per board.*/
  function mergedActionSegments(r, side) {
    const out = [];
    for (const g of actionSegments(r, side)) {
      const prev = out[out.length - 1];
      if (prev && prev.name === g.name && (g.name === 'ATK_CTA' || g.name === 'ATK_CTA_4') && prev.round === g.round) prev.end = g.end;
      else out.push({ ...g });
    }
    return out;
  }
  function isJustParrySeg(segs, i, r, side) {
    const g = segs[i]; if (!/^DPA_[HML]$/.test(g.name)) return false;
    /*483-485 PARRY_HIT, 486-488 PARRY_JUST. DI PP uses PARRY_HIT; Drive net +8000 (-5000+13000) vs normal +5000. Capped/full ambiguous.*/
    if (g.id >= 486 && g.id <= 488) return true;
    if (r && g.frame > 0 && (g.id == null || (g.id >= 483 && g.id <= 485))) {
      const k = side ? 'p2' : 'p1', v = side ? 'p1' : 'p2', pre = r.rows[g.frame - 1]?.[k]?.drive, post = r.rows[g.frame]?.[k]?.drive;
      const di = [-2, -1, 0, 1, 2].some(d => { const row = r.rows[g.frame + d]; return row && row.round === r.rows[g.frame].round && actionName(r.actions, 1 - side, row[v].action_id) === 'ATK_CTA'; });
      if (di && pre > 0 && post != null && (post - pre > 6000 || (post >= 60000 && post - pre > 5200))) return true;
    }
    if (g.id != null) return false;
    const prev = segs[i - 1]; return !!prev && /^DPA_/.test(prev.name) && g.frame - prev.frame <= 3;
  }
  const ATK_RE = /^(ATK|SPA|SAA|THR)/;
  const NON_ATK_RE = /(STORE|CHARGE|REFILL|DRINK|BOMB(?!_)|TELEPORT|APPEAL|_IN$|_OUT$|STD|WAIT|WALK|DASH|JUMP|GUARD|DAMAGE|DOWN|RISE|THROW_ESCAPE)/i;
  /*Movement/utility specials (no attack box): not attempts/whiffs; attack follow-ups stay attempts.*/
  const MOVE_ONLY_RE = /^SPA_(ASURA_[FB]|VEGA_WARP|KKK_START|SUMOSTEP($|_END)|YOGATELEPORT|Hayagake_(Start|Jump)|SpraySmoke|S_STEP|FC_(START|HOLD)|HYAKKI(_CANCEL)?$|Scutum_(START|Loop|Step)|Armor_Start|PSYCHO_FIELD|KIAITAME|CondorWind|ASSAULT_ROLE|WING_STROKE|BACKUP|5_Joschool($|_[45]_)|3_L_FakeRollingstep|SDN_feint|Seismo_feint|1_Airslasher_L_fake|22K_(Start|Move|Idle|turn|Parry|End)|03_MOVE|04_(START|CAN)|Akidako$|FUHA_S)/i;
  function isMoveOnlySeg(r, side, seg) {
    const name = typeof seg === 'string' ? seg : seg.name;
    const ch = r.players[side].name;
    const candidate = MOVE_ONLY_RE.test(name)
      || ((ch === 'Ryu' || ch === 'Jamie') && /^SPA_22P($|_)/.test(name)) /*Denjin charge / drink install*/
      || (ch === 'Elena' && /^SPA_236K(_START|_END|_LAND)?$/.test(name)) /*Lynx stance parent*/
      || ((ch === 'Yasmine' || ch === 'Yasmin') && /^SPA_(236K|214P_L)($|_)/.test(name)) /*stance parents, M/H/OD hit*/
      || ((ch === 'A.K.I.' || ch === 'AKI') && /^SPA_Jakeiko_(MH|EX)/.test(name)) /*Serpent Lash M/OD movement*/
      || (ch === 'Blanka' && /^ATK_[46]HK$/.test(name)); /*Surprise Forward/Back Hop: movement, no attack box (frame row has no active/damage)*/
    if (!candidate) return false;
    /*Active-frame criteria wins over name list for movement specials (action ID decides).*/
    if (seg && seg.frame != null && r.rows[seg.frame]) {
      const rec = frameRec(r, side, r.rows[seg.frame][side ? 'p2' : 'p1'].action_id);
      if (rec && (rec.hitStart != null || rec.active > 0
        || Number(rec.entry && (rec.entry.mmdk_damage_sum ?? rec.entry.damage)) > 0)) return false;
    }
    return true;
  }
  function actionSegments(r, side) {
    const k = side ? 'p2' : 'p1', out = []; let start = 0;
    for (let i = 1; i <= r.rows.length; i++) { if (i === r.rows.length || r.rows[i][k].action_id !== r.rows[start][k].action_id || r.rows[i].round !== r.rows[start].round) { out.push({ side, frame: start, end: i - 1, round: (r.rows[start].round ?? 0) + 1, id: r.rows[start][k].action_id, name: actionName(r.actions, side, r.rows[start][k].action_id) }); start = i; } } return out;
  }

  /*Shared derivation classifiers (stats + events + attempts use the same universes/windows so surfaces cannot disagree).*/
  function segAtFrame(segs, f) {
    let lo = 0, hi = segs.length - 1, at = null;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (segs[mid].frame <= f) { at = segs[mid]; lo = mid + 1; } else hi = mid - 1; } return at;
  }
  /*Parry activations only; DRD=parry blockstun, DPA_[HML]=PP success.*/
  function parrySegsOf(r, side) {
    const out = []; let prevSeg = null;
    for (const g of actionSegments(r, side)) {
      /*Immediate contact can skip *_START, entering DPA_[HML] directly: still an activation.*/
      const direct = /^DPA_[HML]$/.test(g.name) && !(prevSeg && /^DPA_/.test(prevSeg.name) && g.frame <= prevSeg.end + 2);
      if (/^DPA_.*_START$/.test(g.name) || direct) {
        const prev = out[out.length - 1];
        if (prev && prev.round === g.round && g.frame <= prev.end + 2) prev.end = Math.max(prev.end, g.end);
        else out.push({ ...g });
      }
      prevSeg = g;
    }
    return out;
  }
  function justParrySegsOf(r, side) {
    const segs = mergedActionSegments(r, side);
    return segs.filter((g, i) => isJustParrySeg(segs, i, r, side));
  }
  /*Throw attempts are the NGS start variants (NGS, NGS_4, NGS_2, NGS_MexicanTyphoon, ...). NGA_* is the landed/victim phase on both sides, never a separate attempt.*/
  function throwSegsOf(r, side) {
    return actionSegments(r, side)
      .filter(g => /^NGS(_|$)/.test(g.name));
  }
  function throwLanded(r, side, g) {
    const v = side ? 'p1' : 'p2';
    /*Escape is victim NGE / attacker NGF. NGD_* is the victim phase of a landed throw (proof R1 f2476 NGD_4 + attacker NGA_4, HP drop f2537) — never an escape. A tech wins over any later sequence in the wide damage window.*/
    const escaped = actionSegments(r, 1 - side).some(x => /^NGE(_|$)/.test(x.name) &&
      x.round === g.round && x.frame >= g.frame && x.frame <= g.end + 30)
      || actionSegments(r, side).some(x => /^NGF(_|$)/.test(x.name) &&
        x.round === g.round && x.frame >= g.frame && x.frame <= g.end + 30);
    if (escaped) return null;
    const landedSeg = actionSegments(r, side).find(x => /^NGA(_|$)/.test(x.name) &&
      x.round === g.round && x.frame >= g.frame && x.frame <= g.end + 30);
    const seq = r.sequences.find(q => q.side === side && q.round === g.round && q.isThrow &&
      q.frame >= g.frame - 5 && q.frame <= g.end + 120 &&
      (!landedSeg || (q.frame >= landedSeg.frame - 5 && q.frame <= landedSeg.end + 30)));
    if (seq) return seq;
    if (!landedSeg) return null;
    for (let f = g.frame; f <= Math.min(r.rows.length - 1, g.end + 120); f++)
      if (r.rows[f].round + 1 === g.round && r.rows[f][v].hp < r.rows[g.frame][v].hp)
        return { frame: f, damage: r.rows[g.frame][v].hp - r.rows[f][v].hp };
    return null;
  }
  /*DI attempts are every merged ATK_CTA segment in the fight, including DI into blockstun/hitstun (attempts derivation used to drop those, undercounting the universe).*/
  function diSegsOf(r, side) {
    return mergedActionSegments(r, side)
      .filter(g => g.name === 'ATK_CTA' && r.rounds.some(rd => rd.n === g.round &&
        g.frame >= rd.fightStart && g.frame <= rd.trigger));
  }
  function diOutcomeOf(r, side, g) {
    const v = side ? 'p1' : 'p2';
    const seq = r.sequences.find(q => q.side === side && q.round === g.round &&
      q.frame >= g.frame && q.frame <= g.end + 45);
    if (seq) return { outcome: 'hit', seq, damage: seq.damage };
    const blocked = r.rows.slice(g.frame, Math.min(r.rows.length, g.end + 46))
      .some(row => (row[v].blockstun || 0) > 0);
    return { outcome: blocked ? 'block' : 'whiff', seq: null, damage: 0 };
  }
  /*Cancel Rush = rush out of an attack segment; Drive Rush = raw or out of Drive Parry. One classifier for stats and event bands (the old stats version guessed from opponent stun).*/
  function rushKindOf(r, side, g, segs) {
    const list = segs || actionSegments(r, side);
    const i = list.findIndex(x => x.frame === g.frame && x.name === g.name);
    const prev = i > 0 ? list[i - 1] : null;
    if (prev && prev.round === g.round && /^(ATK|SPA)/.test(prev.name) &&
      !/^ATK_CTA/.test(prev.name)) return 'Cancel Rush';
    return 'Drive Rush';
  }
  function rushSegsOf(r, side) {
    const segs = actionSegments(r, side);
    return segs.filter(g => /ATK_CTA_RUSH|ATK_CTA_DASH/.test(g.name))
      .map(g => ({ ...g, kind: rushKindOf(r, side, g, segs) }));
  }
  /*Clock weight of one frame in seconds: play-clock elapsed, so cinematic/hitstop freeze frames (clock held) weigh ~0.*/
  function clockWeight(r, f) {
    if (f <= 0 || f >= r.rows.length) return 0;
    return Math.max(0, (r.clock?.[f - 1] ?? 0) - (r.clock?.[f] ?? 0));
  }
  /*Gauge-at-max waste weight: play_timer interpolation without the cinematic freeze hold (see wasteClock in parseReplay).*/
  function gaugeWeight(r, f) {
    if (f <= 0 || f >= r.rows.length) return 0;
    const c = r.wasteClock || r.clock;
    return Math.max(0, (c?.[f - 1] ?? 0) - (c?.[f] ?? 0));
  }
  /*Opponent forward-jump episodes until landing/round end; AA success once per episode.*/
  function jumpEpisodesOf(r, side) {
    const k = side ? 'p2' : 'p1', out = [];
    const segs = actionSegments(r, side);
    for (const g of segs) {
      if (!/^BAS_JUMP_F_START$/.test(g.name)) continue; /*Hi Jump cancels are not jump-ins*/
      const rd = r.rounds.find(x => x.n === g.round);
      if (!rd || g.frame < rd.fightStart || g.frame > rd.trigger) continue;
      let end = Math.min(rd.trigger, g.frame + 90);
      for (let f = g.frame + 5; f <= end; f++) {
        if (/LAND/.test(actionName(r.actions, side, r.rows[f][k].action_id))) { end = f; break; }
        if (f > g.frame + 15 && (r.rows[f][k].y || 0) <= 0.05) { end = f; break; }
      }
      out.push({ frame: g.frame, end, round: g.round });
    }
    return out;
  }
  /*Invincible reversal: per-character DP table. OD-gated where invincibility is OD-only.*/
  const DP_TABLE = {
    'Ryu': [/^SPA_SYORYU_START$/], 'Ken': [/^SPA_SYORYU_START$/],
    'Akuma': [/^SPA_SYORYU(_H)?_START$/], 'Luke': [/^SPA_(SYORYU_START|RisingUpper)/],
    'Juri': [/^SPA_TENSENRIN$/, [990]], 'Guile': [/^SPA_SOMERSAULT_Start/],
    'Cammy': [/^SPA_REVEDGE$/], 'Dee Jay': [/^SPA_2_JackKnife/],
    'Chun-Li': [/^SPA_SPIN_START$/], 'Mai': [/^SPA_623K/],
    'Yasmin': [/^SPA_623K_START$/], 'Yasmine': [/^SPA_623K_START$/],
    'Arjun': [/^SPA_623P_[LMH]$/], 'Terry': [/^SPA_SP[45]/],
    'Sagat': [/^SPA_Tiger(Upper|Knee)/], 'C.Viper': [/^SPA_THN_/],
    'C. Viper': [/^SPA_THN_/], 'Ed': [/^SPA_SP5_START$/],
    'Kimberly': [/^SPA_BushinSenpu/], 'Lily': [/^SPA_TomahawkBuster/],
    'Jamie': [/^SPA[0-9]*_.*(Upper|DP)/], 'Elena': [/^SPA_02_WHEEL/],
    'Ingrid': [/^SPA_236K/], 'Alex': [/^SPA_SP0/]
  };
  function invReversalsOf(r, side) {
    const name = r.players[side].name;
    const cfg = DP_TABLE[name]; if (!cfg) return [];
    const [re, odIds] = cfg, k = side ? 'p2' : 'p1', out = [];
    const segs = actionSegments(r, side);
    segs.forEach((g, i) => {
      if (!re.test(g.name)) return;
      /*continuation phase of the same attempt (e.g. Tensenrin 988-start -> 990) is not a new attempt*/
      const prevSeg = segs[i - 1];
      if (prevSeg && prevSeg.name === g.name && g.frame <= prevSeg.end + 2) return;
      const rd = r.rounds.find(x => x.n === g.round);
      if (!rd || g.frame < rd.fightStart || g.frame > rd.trigger) return;
      const prev = out[out.length - 1];
      if (prev && g.frame - prev.frame <= 90) return;
      let drop = 0;
      for (let f = Math.max(1, g.frame - 2); f <= Math.min(r.rows.length - 1, g.frame + 15); f++)
        drop += Math.max(0, r.rows[f - 1][k].drive - r.rows[f][k].drive);
      const od = odIds ? odIds.includes(r.rows[g.frame][k].action_id) : drop >= 15000;
      if (!od) return;
      const att = r.attempts.find(a => a.side === side && Math.abs(a.frame - g.frame) <= 3);
      out.push({
        frame: g.frame, end: g.end, round: g.round, name: g.name,
        outcome: att ? att.outcome : (r.sequences.some(q => q.side === side && q.frame >= g.frame && q.frame <= g.end + 60) ? 'hit' : 'whiff')
      });
    });
    return out;
  }

  /*Short vs usual Modern input classification.*/
  function inputMethodOf(r, side, seg) {
    if (r.players[side].commandType !== 1) return null;
    const n = seg.name || '';
    if (!/^SPA_/.test(n)) return null;
    if (/(_(END|LAND|DAGEKI|LOOP|Loop)(_|$)|_(6P|4P|2P|8P|6K|4K|2K|8K)(_|$)|FOLLOW|PsychoShoot)/i.test(n)) return 'unknown';
    if (/(CHARGE|SONIC|FLASH|SOMERSAULT|HEADPRESS|PSYCHO_CRUSHER|KIKOUKEN|YOGAFIRE|ROLLING|THUNDER|BLANKA)/i.test(n)) return 'unknown';
    const me = side ? 'p2' : 'p1';
    let sp = false, btn = false;
    for (let f = Math.max(1, seg.frame - 12); f <= Math.min(r.rows.length - 1, seg.frame + 1); f++) {
      if (r.rows[f].round !== seg.round - 1) continue; /*row round 0-based, seg round 1-based*/
      const bits = (r.rows[f][me].btn_raw || 0) & ~(r.rows[f - 1][me].btn_raw || 0);
      if (bits & 32) sp = true;
      if (bits & (16 | 128 | 256)) btn = true;
    }
    if (sp && btn) return 'unknown';
    return sp ? 'short' : btn ? 'usual' : 'unknown';
  }
  function deriveAttempts(r) {
    const out = [];
    for (const side of [0, 1]) {
      const vic = side ? 'p1' : 'p2', me = side ? 'p2' : 'p1'; let last = null; const claimedSeq = new Set();
      /*display: motion notation, corrected by action-ID join for command normals.*/
      const allSegs = mergedActionSegments(r, side).map(g => {
        const disp = rpDisplayName(g.name);
        const cn = /^[1-9](LP|MP|HP|LK|MK|HK)$/.test(disp || '')
          ? commandNormalToken(r, side, r.rows[g.frame][me].action_id) : null;
        return { ...g, display: cn || disp };
      });
      /*Charge/hold parent + release are one attempt (Akuma GOHADO Full/OD -> Half, Arjun 623P hold -> SP_Attack, Ed SP5 hold -> 5HP): parent alone is not a whiff.*/
      const segs2 = [];
      for (let i = 0; i < allSegs.length; i++) {
        const g = allSegs[i], n = allSegs[i + 1], ch = r.players[side].name;
        const pair = n && n.frame - g.end <= 2 && ((/^SPA_GOHADO_(Full|OD)$/.test(g.name) && n.name === 'SPA_GOHADO_Half')
          || (ch === 'Arjun' && /^SPA_623P_[LMH]$/.test(g.name) && n.name === 'SPA_623P_SP_Attack')
          || (ch === 'Ed' && g.name === 'SPA_SP5_START' && n.name === 'ATK_5HP'));
        if (pair) { segs2.push({ ...n, frame: g.frame, display: /_OD$/.test(g.name) ? g.display : n.display }); i++; }
        else segs2.push(g);
      }
      const segAt = f => { let at = null; for (const g of segs2) { if (g.frame > f) break; at = g; } return at; };
      for (const seg of segs2) {
        const disp = seg.display;
        if (!disp || ['Drive Rush', 'Drive Parry', 'Perfect Parry', 'Throw Escape', 'SA', 'Fuha store'].includes(disp)) continue;
        const isThrowSeg = /^NGS(_|$)/.test(seg.name), isDI = seg.name === 'ATK_CTA';
        if (/^NGA(_|$)/.test(seg.name)) continue; /*landed/victim phase*/
        if (!ATK_RE.test(seg.name) && !isThrowSeg) continue;
        if (NON_ATK_RE.test(seg.name) && !isThrowSeg) continue;
        if (!isThrowSeg && !isDI && isMoveOnlySeg(r, side, seg)) continue; /*movement/utility: no attack box, never a whiff*/
        if (/ATK_CTA_RUSH|ATK_CTA_DASH|^DPA|^DRD/.test(seg.name)) continue;
        if (/^(SAA|CAA|SA[123]_)/.test(seg.name)) continue;
        const rd = r.rounds.find(x => seg.frame >= x.fightStart && seg.frame <= x.trigger); if (!rd) continue;
        if (last && last.name === disp && seg.frame - last.end <= 10) { last.end = seg.end; continue; }
        const at = r.rows[seg.frame];
        if ((at[me].hitstun || 0) > 0 && !isDI && !isThrowSeg) continue;
        if (!isDI && !isThrowSeg && ((at[vic].combo_cnt || 0) > 0 || (at[vic].hitstun || 0) > 0 || (at[vic].blockstun || 0) > 0)) continue;
        const belongsHere = f => {
          const a2 = segAt(f);
          return !(a2 && a2.frame > seg.frame && a2.display && a2.display !== disp &&
            !['Drive Rush', 'Drive Parry', 'Perfect Parry', 'Throw Escape', 'SA', 'Fuha store'].includes(a2.display));
        };
        /*Outcome windows aligned with sideStats; a sequence is claimed by exactly one attempt.*/
        let seq = isThrowSeg ? throwLanded(r, side, seg)
          : isDI ? diOutcomeOf(r, side, seg).seq
            : r.sequences.find(x => x.side === side && x.round === seg.round && x.frame >= seg.frame - 5 && x.frame <= seg.end + 45 && belongsHere(x.frame));
        if (seq && seq.frame !== undefined) {
          const claimKey = seq.round + ':' + seq.frame;
          if (claimedSeq.has(claimKey)) seq = null; else claimedSeq.add(claimKey);
        }
        let blocked = false;
        if (!seq && isDI) blocked = diOutcomeOf(r, side, seg).outcome === 'block';
        if (!seq && !isThrowSeg && !isDI) for (let f = seg.frame; f < Math.min(r.rows.length, seg.end + 30); f++)
          if ((r.rows[f][vic].blockstun || 0) > 0 && (f === 0 || !(r.rows[f - 1][vic].blockstun > 0))) {
            if (belongsHere(f)) blocked = true; break;
          }
        const note = seq ? (seq.punishCounter ? 'PC' : seq.counter ? 'Counter' : '') : '';
        const att = {
          ...seg, name: seg.name, display: disp, outcome: seq ? 'hit' : blocked ? 'block' : 'whiff',
          damage: seq ? seq.damage : 0, seqFrame: seq ? seq.frame : seg.frame, note,
          inputMethod: inputMethodOf(r, side, seg)
        };
        out.push(att); last = { name: disp, end: seg.end };
      }
    }
    /*Projectile originator inherits extension hit/block outcome; damage stays with extension.*/
    out.sort((a, b) => a.frame - b.frame);
    for (let i = 0; i < out.length - 1; i++) {
      const a = out[i], b = out[i + 1];
      if (a.outcome !== 'whiff' || b.outcome === 'whiff' || a.side !== b.side || a.round !== b.round || b.frame - a.end > 3) continue;
      const ch = r.players[a.side].name;
      if ((ch === 'Arjun' && a.name === 'SPA_236K' && /^SPA_236K_(LP|MP|HP)$/.test(b.name))
        || (ch === 'Ed' && a.name === 'SPA_PsychoSpark' && b.name === 'SPA_PsychoShoot')
        || (ch === 'JP' && a.name === 'SPA_SP2_START' && b.name === 'SPA_SP1')) { a.outcome = b.outcome; a.seqFrame = b.seqFrame; }
    }
    return out;
  }
  function deriveEvents(r) {
    const out = [...r.keyMoments.filter(m => !m.end).map(m => ({ ...m, kind: m.label }))];
    for (const side of [0, 1]) {
      /*Drive Parry bands: one per activation segment (contiguous DPA phases deduped), never per DRD blockstun segment.*/
      for (const g of parrySegsOf(r, side))
        out.push({ frame: g.frame, round: g.round, side, tag: 'Drive Parry', label: 'Drive Parry', kind: 'Drive Parry' });
      for (const g of rushSegsOf(r, side))
        out.push({ frame: g.frame, round: g.round, side, tag: g.kind, label: g.kind, kind: g.kind });
      for (const seg of mergedActionSegments(r, side))
        if (/WALL_HIT|WALL_BND/.test(seg.name))
          out.push({ frame: seg.frame, round: seg.round, side, tag: 'Wall Splat', label: 'Wall Splat', kind: 'Wall Splat' });
    }
    for (const s of r.sequences) { if (s.counter && !s.combo && !s.punishCounter) out.push({ frame: s.frame, round: s.round, side: s.side, label: 'Counter Hit', kind: 'c' }); }
    const seen = new Set();
    return out.sort((a, b) => a.frame - b.frame).filter(e => {
      const k = `${e.side}|${e.frame}|${e.label}`;
      if (seen.has(k)) return false; seen.add(k); return true;
    });
  }
  function inScopeRound(round, scope = state.scope) { return scope === 'full' || round === scope; }
  function clockAt(r, f) { return Math.max(0, r.clock?.[Math.round(f)] ?? r.rows[Math.round(f)]?.play_timer ?? 0); }
  const $ = id => document.getElementById(id);
  const state = {
    library: new Map(), // replay_id -> replay
    selectedId: null,
    scope: 1,           // round number, or 'full' — board opens Round 1
    frame: 0,
    playing: false,
    speed: 1,
    tabs: { 0: 'dealt', 1: 'dealt' }, expanded: {}, anaOpen: {}, occ: null, commentEdit: null, selMoment: null, selComment: null, sampleTrashed: false, // session only: SAMPLE returns on reload
    favorites: new Set(JSON.parse(localStorage.getItem('lm-replay-favorites') || '[]')),
    restoreSelectedId: (() => { try { return localStorage.getItem('lm-replay-selected'); } catch { return null; } })(),
    restorePending: true, // until remembered-folder auto-scan settles
  };
  const replay = () => state.library.get(state.selectedId) || null;

  /*---------- import ----------*/
  /*Folder handles keyed by relative path.*/
  async function importFiles(fileList, handles, opts = {}) {
    const entries = [...fileList]
      .map(item => item?.file ? item : { file: item, relPath: item.webkitRelativePath || item.name })
      .filter(({ file }) => (opts.replayOnly ? /^replay_.*\.json$/i : /\.json$/i).test(file.name));
    if (!entries.length) return toast(opts.replayOnly ? 'No replay_*.json files in that selection.' : 'No .json files in that selection.');
    let added = 0, merged = 0; const errors = []; let firstImported = null;
    for (const { file, relPath } of entries) {
      try {
        const data = JSON.parse(await file.text());
        const parsed = parseReplay(data, file.name);
        parsed._fileHandle = handles?.get(relPath) || null;
        const existing = state.library.get(parsed.id);
        if (existing && existing.isSample) {
          // Real replay replacing the SAMPLE entry: never inherit the
          // sample's session annotations/favorite/review or loaded flags.
          state.favorites.delete(parsed.id);
          state.sampleTrashed = true;
          try { localStorage.removeItem('lm-replay-sample-deleted'); localStorage.removeItem('lm-replay-sample-favorite'); } catch { }
          state.library.set(parsed.id, parsed);
          if (parsed.favorite) state.favorites.add(parsed.id);
          if (!firstImported) firstImported = parsed.id;
          added++;
        } else if (existing) {
          // Same replay_id: merge annotations by id, favorite OR-merge (settled design).
          const byId = new Map(existing.annotations.map(a => [a.id, a]));
          let fresh = 0;
          for (const a of parsed.annotations) {
            if (!a.id) continue; const old = byId.get(a.id);
            if (!old) { byId.set(a.id, a); fresh++; }
            else if ((a.updated_at || '') > (old.updated_at || '')) byId.set(a.id, a);
          }
          parsed.annotations = [...byId.values()];
          if (!parsed.review && existing.review) parsed.review = existing.review;
          if (!parsed._fileHandle && existing._fileHandle) { parsed._fileHandle = existing._fileHandle; }
          parsed._commentsLoaded = existing._commentsLoaded;
          state.library.set(parsed.id, parsed);
          if (parsed.favorite || existing.favorite) state.favorites.add(parsed.id);
          if (!firstImported) firstImported = parsed.id;
          merged++;
          if (fresh) toast(`${parsed.id}: ${fresh} new comment(s) merged.`);
        } else {
          if (parsed.favorite) state.favorites.add(parsed.id);
          state.library.set(parsed.id, parsed);
          if (!firstImported) firstImported = parsed.id;
          added++;
        }
      } catch (err) {
        errors.push(`${file.name}: ${err.message}`);
      }
    }
    saveFavorites();
    $('import-status').textContent = replayLang() === 'jp'
      ? (opts.restored
        ? `記憶したフォルダ${opts.folderName ? `「${opts.folderName}」` : ''}からリプレイ ${added + merged} 件を読み込みました。` + (errors.length ? ` · ${errors.length} 件失敗` : '')
        : `リプレイ ${state.library.size} 件を読込済み` + (added ? ` · +${added} 新規` : '') + (merged ? ` · ${merged} 統合` : '') + (errors.length ? ` · ${errors.length} 件失敗` : ''))
      : opts.restored
        ? `${added + merged} replay(s) restored from remembered folder${opts.folderName ? ` “${opts.folderName}”` : ''}` +
        (errors.length ? ` · ${errors.length} failed` : '')
        : `${state.library.size} replay(s) loaded` +
        (added ? ` · +${added} new` : '') + (merged ? ` · ${merged} merged` : '') +
        (errors.length ? ` · ${errors.length} failed` : '');
    if (errors.length) toast(errors.slice(0, 3).join('  |  '), 6000);
    if ((added || merged) && !opts.restored) toast(`Imported ${added + merged} replay(s)${merged ? ` (${merged} merged)` : ''}.`);
    renderLibrary();
    const restoreId = opts.restoreSelectedId;
    if (restoreId && state.library.has(restoreId) && !state.library.get(restoreId).isSample
      && (!state.selectedId || state.library.get(state.selectedId)?.isSample)) selectReplay(restoreId);
    else if (firstImported && !opts.keepSelection) selectReplay(firstImported);
    else if (!opts.keepSelection && !state.selectedId && state.library.size) selectReplay(sortedLibrary()[0].id);
    else if (replay()) renderAll();
    if (!state.sampleTrashed) loadSampleReplay();
  }

  /*SAMPLE edits persist in localStorage under sample-specific keys (its replay_id matches the real proof replay, so id-keyed storage would leak sample comments into that replay if imported).*/
  const commentsKey = r => r.isSample ? 'lm-replay-sample-comments' : 'lm-replay-comments-' + r.id;
  const reviewKey = r => r.isSample ? 'lm-replay-sample-review' : 'lm-replay-review-' + r.id;
  function saveFavorites() {
    try {
      localStorage.setItem('lm-replay-favorites', JSON.stringify([...state.favorites].filter(id => !state.library.get(id)?.isSample)));
      const sample = [...state.library.values()].find(r => r.isSample);
      if (sample) {
        if (state.favorites.has(sample.id)) localStorage.setItem('lm-replay-sample-favorite', '1');
        else localStorage.removeItem('lm-replay-sample-favorite');
      }
    } catch { }
  }

  $('btn-load').onclick = () => $('file-input').click();
  /*Remembered folder: IndexedDB handle, scan replay_*.json, write annotations back into the file. webkitdirectory fallback.*/
  const idbKV = (mode, fn) => new Promise((res, rej) => {
    const rq = indexedDB.open('lm-replay', 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
    rq.onsuccess = () => {
      const tx = rq.result.transaction('kv', mode); const st = tx.objectStore('kv');
      const r = fn(st); tx.oncomplete = () => res(r?.result); tx.onerror = () => rej(tx.error);
    };
    rq.onerror = () => rej(rq.error);
  });
  async function scanFolder(dir, opts = {}) {
    const entries = [], handles = new Map(); // relPath from folder root -> file handle
    const walk = async (d, prefix = '') => {
      for await (const e of d.values()) {
        const relPath = prefix ? `${prefix}/${e.name}` : e.name;
        if (e.kind === 'directory') await walk(e, relPath);
        else if (e.kind === 'file' && /^replay_.*\.json$/i.test(e.name)) {
          handles.set(relPath, e);
          entries.push({ file: await e.getFile(), relPath });
        }
      }
    };
    await walk(dir);
    if (!entries.length) { if (!opts.restored) toast('No replay_*.json captures in that folder.'); return false; }
    await importFiles(entries, handles, opts);
    return true;
  }
  $('btn-load-folder').onclick = async () => {
    if (!window.showDirectoryPicker) return $('folder-input').click();
    try {
      const dir = await showDirectoryPicker({ id: 'lm-replay-folder' });
      try { await idbKV('readwrite', st => st.put(dir, 'folder')); } catch { }
      await scanFolder(dir);
    } catch (e) { if (e.name !== 'AbortError') toast('Folder open failed: ' + e.message, 6000); }
  };
  async function rescanRememberedFolder() {
    try {
      const dir = await idbKV('readonly', st => st.get('folder')); if (!dir) return false;
      if (await dir.queryPermission({ mode: 'readwrite' }) !== 'granted'
        && await dir.requestPermission({ mode: 'readwrite' }) !== 'granted') {
        toast('Folder permission denied \u2014 use Load folder to pick it again.', 6000);
        return false;
      }
      await scanFolder(dir, { keepSelection: true, restored: true, folderName: dir.name, restoreSelectedId: state.restoreSelectedId });
      state.restorePending = false;
      return true;
    } catch { return false; }
  }
  /*Auto-restore: silent only when permission already granted.*/
  async function autoScanRememberedFolder() {
    try {
      const dir = await idbKV('readonly', st => st.get('folder'));
      if (!dir) { state.restorePending = false; return; }
      if (await dir.queryPermission({ mode: 'read' }) !== 'granted') {
        $('import-status').textContent = replayLang() === 'jp'
          ? `記憶したフォルダ「${dir.name}」— 再読込 (\u21bb) をクリックして許可し、リプレイを読み込んでください。`
          : `Remembered folder \u201c${dir.name}\u201d \u2014 click Reload (\u21bb) to grant access and load your replays.`;
        return;
      }
      await scanFolder(dir, { keepSelection: true, restored: true, folderName: dir.name, restoreSelectedId: state.restoreSelectedId });
      state.restorePending = false;
    } catch { state.restorePending = false; /*remembered folder unavailable; manual load still works*/ }
  }
  const persistQueues = new WeakMap();
  function persistReplay(r) {
    if (!r) return Promise.resolve();
    const run = () => persistReplayNow(r);
    const q = (persistQueues.get(r) || Promise.resolve()).then(run, run);
    persistQueues.set(r, q);
    return q;
  }
  async function persistReplayNow(r) {
    try {
      localStorage.setItem(commentsKey(r), JSON.stringify(r.annotations));
      if (r.review) localStorage.setItem(reviewKey(r), JSON.stringify(r.review));
      else localStorage.removeItem(reviewKey(r));
    } catch { }
    if (r.isSample) return; // no file to write back into
    if (!r._fileHandle || !r._raw) return;
    try {
      if (await r._fileHandle.queryPermission({ mode: 'readwrite' }) !== 'granted'
        && await r._fileHandle.requestPermission({ mode: 'readwrite' }) !== 'granted') return;
      const out = { ...r._raw, annotations: r.annotations, favorite: state.favorites.has(r.id), review: r.review || null, video: r.video || null };
      const w = await r._fileHandle.createWritable(); await w.write(JSON.stringify(out)); await w.close();
      r._raw = out;
    } catch (e) { toast('Write-back failed: ' + e.message, 6000); }
  }
  $('file-input').onchange = e => { importFiles(e.target.files); e.target.value = ''; };
  $('folder-input').onchange = e => { importFiles(e.target.files, null, { replayOnly: true }); e.target.value = ''; };
  $('btn-reload').onclick = async () => {
    const btn = $('btn-reload'); btn.classList.add('spin');
    try { if (await rescanRememberedFolder()) return; renderLibrary(); if (replay()) renderAll(); }
    finally { btn.classList.remove('spin'); }
  };
  // Drop import is library-panel only; elsewhere just stop the browser opening the file.
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => e.preventDefault());
  let dragDepth = 0;
  const libraryPanel = $('library');
  libraryPanel.addEventListener('dragenter', e => { e.preventDefault(); dragDepth++; $('drop-overlay').hidden = false; });
  libraryPanel.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop-overlay').hidden = true; } });
  libraryPanel.addEventListener('dragover', e => e.preventDefault());
  libraryPanel.addEventListener('drop', e => {
    e.preventDefault(); dragDepth = 0; $('drop-overlay').hidden = true;
    importFiles(e.dataTransfer.files);
  });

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
      const saPct = Math.min(100, p.super / 300); // super max 30000 = 3 stocks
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
    if (/Juri/i.test(name)) return { icon: 'powerup_juri_fuha.png', count: countPat(/FUHA.*STORE|STORE.*FUHA/i, /FUHA.*(RELEASE|ATK|SPA)/i, 0, 3), label: 'Fuha stock' };
    if (/Blanka/i.test(name)) return { icon: 'powerup_blanka_doll.png', count: countPat(/APPEAL_03/i, /SPA_BOMB/i, 3, 5), label: 'Dolls' };
    if (/Kimberly/i.test(name)) return { icon: 'powerup_kimberly_spray.png', count: countPat(/SprayBomb_R/i, /SprayBomb(?!_R)/i, 1, 2), label: 'Spray cans' };
    if (/Manon/i.test(name)) return { icon: 'powerup_manon_medal.png', count: Math.min(5, countPat(/SPA_Lv\d/i, /$^/, 0, 5)), label: 'Medals' };
    if (/Ryu/i.test(name)) return { icon: 'powerup_ryu_focus.png', count: countPat(/KIAITAME/i, /1052|DENJIN/i, 0, 1), label: 'Focus' };
    if (/Lily/i.test(name)) return { icon: 'powerup_lily_wind.png', count: countPat(/CONDOR.*WIND|WIND.*CHARGE/i, /TOMAHAWK.*WIND/i, 0, 3), label: 'Wind' };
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
          return `<div class="seq-row usage whiffrow${open ? ' open' : ''}${cmt.cls}"${cmt.style} data-expand="${escapeHtml(key)}" data-ranges="${g.list.map(a => `${a.frame}-${a.end}`).join(',')}">${cmt.icon}<span class="dchev">▸</span><span class="starter">${bottomMoveHtml(r, side, g.list[0].frame, g.name)}</span><span class="dmg">${g.list.length}<span class="dim">${Math.round(g.list.length / g.uses * 100)}%${replayLang() === 'jp' ? ' / ' + g.uses + ' 回' : ' of ' + g.uses}</span></span><span class="share${g.punished ? '' : ' zero'}">${g.punished || '—'}</span><span class="ubarwrap"><span class="ubar"><i class="uw" style="width:${g.list.length / g.uses * 100}%"></i></span><span class="ucounts"><b class="whiff">${g.list.length}</b> ${replayLang() === 'jp' ? '空振り' : 'whiff'}${g.punished ? ` · <b class="hit">${g.punished}</b> ${replayLang() === 'jp' ? '確定反撃を受けた' : 'punished'}` : ''}</span></span>${open ? `<span class="instance">${g.list.map(a => { const q = punishOf(a); return `<button class="dinst" data-frame="${a.frame}" data-ranges="${a.frame}-${a.end}" title="${replayLang() === 'jp' ? '該当箇所にジャンプ' : 'Jump to whiffed move at'} ${state.scope === 'full' ? 'R' + a.round + ' ' : ''}${clockAt(r, a.frame).toFixed(1)}${q ? (replayLang() === 'jp' ? ' · 確定反撃 ' : ' · punished for ') + q.damage.toLocaleString() : ''}"><span class="dtime">${state.scope === 'full' ? 'R' + a.round + ' ' : ''}${clockAt(r, a.frame).toFixed(1)}</span><span class="otag whiff">${replayLang() === 'jp' ? '空振り' : 'Whiff'}</span><span class="dnotation">${(() => { const wr = whiffReasonOf(r, side, a); return (wr ? '<span class="unote">' + whiffReasonLabel(wr) + '</span>' : '') + (q ? '<span class="unote">' + (replayLang() === 'jp' ? '確定反撃を受けた' : 'punished') + '</span>' : ''); })()}</span><span class="didmg${q ? '' : ' zero'}">${q ? q.damage.toLocaleString() : '—'}</span></button>`; }).join('')}</span>` : ''}</div>`;
        }).join('') || `<div class="cempty">${replayLang() === 'jp' ? 'この範囲に空振りがありません' : 'No whiffs in this scope'}</div>`;
      } else if (tab === 'dealt') {
        const groups = new Map(); for (const s of seqs) { const k0 = (s.hitList && s.hitList[0] && s.hitList[0].name) || ''; const k = (!k0 || systemTokenForName(k0) || /^(SA|Throw|Back Throw)$/.test(k0) || /^((JUMP|j\.)?[1-9]?(LP|MP|HP|LK|MK|HK))$/.test(k0)) ? openerName(r, side, s.frame, s.starter) : k0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
        const total = seqs.reduce((a, s) => a + s.damage, 0);
        const rows = [...groups.entries()].map(([name, list]) => ({ name, list, dmg: list.reduce((a, s) => a + s.damage, 0) })).sort((a, b) => b.dmg - a.dmg || a.list[0].frame - b.list[0].frame);
        body = rows.map(g => {
          const key = `d${side}:${g.name}`, open = state.expanded[key];
          const pcN = g.list.filter(s => s.punishCounter).length, ctrN = g.list.filter(s => s.counter).length;
          /*Board exact: viaDR/saLabel derived per sequence in deriveSequences; notation fallback for cancel-rush combos.*/
          const viaDR = g.list.filter(s => s.viaDR || (s.combo && /(^|[\s>])(CR|DR)([\s>]|$)/.test(comboNotation(r, side, s)))).length;
          const saTags = [...new Set(g.list.map(s => s.saLabel).filter(Boolean))].flatMap(x => g.name.trim() === x.slice(0, 3) ? (x.includes('(CA)') ? ['CA'] : []) : [x]); /*starter already shows SA1/2/3: no duplicate tag*/
          const big = g.list.reduce((a, b) => b.damage > a.damage ? b : a);
          const cmt = bottomCmtIcon(r, `dmg:p${side + 1}:dealt:${g.name}`, `${g.name} · ${r.players[side].name} dealt`);
          return `<div class="seq-row dealt${open ? ' open' : ''}${cmt.cls}"${cmt.style} data-expand="${escapeHtml(key)}" data-ranges="${g.list.map(x => `${x.frame}-${x.endFrame}`).join(',')}">${cmt.icon}<span class="starter"><span class="dchev">▸</span>${viaDR ? `<span class="dvia" title="Converted with Drive Rush">${notationHtml('DR', 1)}<span class="notation-icons sep-icon"><img src="${ICON}arrow_single.png" alt=">"></span>${viaDR < g.list.length ? '×' + viaDR : ''}</span>` : ''}${bottomMoveHtml(r, side, big.frame, g.name)} ${g.list.length > 1 ? `<span class="dim">×${g.list.length}</span>` : ''}${pcN ? `<span class="tag pc" title="Punish Counter">PC${pcN === g.list.length ? '' : ' ×' + pcN}</span>` : ''}${ctrN ? `<span class="tag c">${(replayLang() === 'jp' ? 'カウンター' : 'Counter') + (ctrN === g.list.length ? '' : ' ×' + ctrN)}</span>` : ''}${saTags.map(x => `<span class="tag sa">${x}</span>`).join('')}</span><span class="dmg">${g.dmg.toLocaleString()}</span><span class="share">${total ? Math.round(g.dmg / total * 100) : 0}%</span><span class="seq-bar"><i style="width:${rows[0] ? Math.max(2, g.dmg / rows[0].dmg * 100) : 0}%"></i></span>${open ? `<span class="instance">${g.list.map(s => { const cost = seqCost(r, side, s); const last = (s.hitList || [])[(s.hitList || []).length - 1]; const notation = s.combo ? comboNotationHtml(r, side, s) : bottomMoveHtml(r, side, s.frame, g.name); const costTxt = cost.drive ? 'D ' + cost.drive.toFixed(1) : ''; /*SA cost never shown here: notation/starter already carries SA1/2/3*/ return `<button class="dinst" data-frame="${s.frame}" data-ranges="${s.frame}-${s.endFrame}"><span class="dtime">${state.scope === 'full' ? 'R' + s.round + ' ' : ''}${clockAt(r, s.frame).toFixed(1)}</span>${s.punishCounter ? '<span class="tag pc">PC</span>' : s.counter ? '<span class="tag c">' + (replayLang() === 'jp' ? 'カウンター' : 'Counter') + '</span>' : ''}<span class="dnotation">${notation}</span>${costTxt ? `<span class="dcost">${costTxt}</span>` : ''}<span class="dhits">${s.hits} ${replayLang() === 'jp' ? 'ヒット' : 'hit' + (s.hits === 1 ? '' : 's')}</span><span class="didmg">${s.damage.toLocaleString()}</span></button>`; }).join('')}</span>` : ''}</div>`;
        }).join('') || `<div class="cempty">${replayLang() === 'jp' ? 'この範囲に与ダメージがありません' : 'No damage dealt in this scope'}</div>`;
      } else {
        const combos = seqs.filter(s => s.combo), total = combos.reduce((a, s) => a + s.damage, 0);
        body = combos.map(s => {
          const sugg = r.annotations.find(a => !a.deleted && a.category === 'Suggested combo' && a.frame === s.frame && a.side === side); const notation = comboNotation(r, side, s), reg = comboRegistered(r, side, notation), cost = seqCost(r, side, s);
          const chips = [cost.drive ? `<span class="chip drive">Drive ${cost.drive.toFixed(1)}</span>` : '',
          sugg ? `<span class="chip suggest">Suggestion${sugg.author ? ' · ' + escapeHtml(sugg.author) : ''}</span>` : ''].filter(Boolean).join('');
          return `<div class="seq-row combo" data-frame="${s.frame}" data-ranges="${Math.max(0, s.frame - 239)}-${s.frame + 239}"><span class="starter combo-notation"><span class="combo-meta">${state.scope === 'full' ? 'R' + s.round + ' ' : ''}${clockAt(r, s.frame).toFixed(1)}${s.punishCounter ? (replayLang() === 'jp' ? ' · パニッシュカウンター' : ' · Punish Counter') : s.counter ? (replayLang() === 'jp' ? ' · カウンター' : ' · Counter') : ''} · ${s.hits} ${replayLang() === 'jp' ? 'ヒット' : 'hits'}</span> ${comboNotationHtml(r, side, s)}</span><span class="dmg">${s.damage.toLocaleString()}</span><span class="share"></span><span class="combo-actions"><button class="suggestbtn${sugg ? ' has' : ''}" data-suggest="${s.frame}" title="${sugg ? 'View suggested combo' : 'Suggest a combo'}" aria-label="${sugg ? 'View suggested combo' : 'Suggest a combo'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.8.7 1 1.5 1 2.5h6c0-1 .2-1.8 1-2.5A6 6 0 0 0 12 3z"/></svg></button>${reg ? '<button class="addbtn in" disabled title="In combo list" aria-label="In combo list">✓</button>' : `<button class="addbtn" data-add-combo="${s.frame}" title="Add to combo list" aria-label="Add to combo list">+</button>`}</span>${chips ? `<span class="cchips">${chips}</span>` : ''}</div>`;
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
            : (jpB ? `<span>コンボ</span><span class="ctotal"><b>${comboDmg.toLocaleString()}</b> · ${comboCount} コンボ</span>` : `<span>True combos</span><span class="ctotal"><b>${comboDmg.toLocaleString()}</b> · ${comboCount} combo${comboCount === 1 ? '' : 's'}</span>`);
      el.innerHTML = `<div class="bp-head"><h3 class="p${side + 1}">${escapeHtml(locCharU(r.players[side].name))}</h3><div class="bp-tabs" role="tablist">${['dealt', 'usage', 'whiffs', 'combos'].map(t => `<button data-tab="${t}" role="tab" aria-selected="${tab === t}" aria-label="${charName} ${t === 'dealt' ? 'damage dealt' : t === 'usage' ? 'move usage' : t === 'whiffs' ? 'whiffed moves' : 'combos'}" title="${t === 'dealt' ? `Damage ${charName} dealt, by opening move` : t === 'usage' ? `${charName} move attempts and outcomes` : t === 'whiffs' ? `${charName} whiffed moves and punishes taken` : `${charName} true combos`}" class="${tab === t ? 'active' : ''}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div></div><div class="bp-summary">${summary}</div><div class="bp-list" role="tabpanel" aria-label="${charName} ${tab}">${body}</div>`;
      { const list = el.querySelector('.bp-list'); if (list) list.scrollTop = state._bpReset === side ? 0 : savedScroll; if (state._bpReset === side) state._bpReset = null; }
      updateBottomCurrent();
      el.querySelectorAll('[data-tab]').forEach(b => {
        b.onclick = () => { state.tabs[side] = b.dataset.tab; state._bpReset = side; renderBottom(r); };
        b.onkeydown = e => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault();
          const tabs = ['dealt', 'usage', 'whiffs', 'combos'], i = tabs.indexOf(state.tabs[side]);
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
      el.querySelectorAll('[data-frame]').forEach(b => b.onclick = e => { if (e.target.closest('[data-add-combo],[data-suggest]')) return; e.stopPropagation(); setFrame(Number(b.dataset.frame)); });
      el.querySelectorAll('[data-add-combo]').forEach(b => b.onclick = e => {
        e.stopPropagation();
        const s = r.sequences.find(x => x.side === side && x.frame === Number(b.dataset.addCombo));
        if (s && registerCombo(r, side, s)) toast('Combo added to Lab Monster list'); renderBottom(r);
      });
      el.querySelectorAll('[data-suggest]').forEach(b => b.onclick = e => { e.stopPropagation(); const s = r.sequences.find(x => x.side === side && x.frame === Number(b.dataset.suggest)); if (s) openSuggestModal(r, side, s); });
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
              ['Suggest combo', () => openSuggestModal(r, side, s)]]); return;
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
  function comboNotation(r, side, s) {
    const segs = actionSegments(r, side).filter(x => x.end >= s.frame - 30 && x.frame <= s.endFrame && /^(ATK|SPA|SAA|CAA|THR|NGA|NGS)/.test(x.name) && !/STD|WAIT/.test(x.name));
    const hits = (s.hitList && s.hitList.length ? s.hitList.map(h => h.f) : s.hitFrames || [s.frame]);
    const parts = []; let prev = null;
    const tokFor = x => {
      const id = r.rows[x.frame][side ? 'p2' : 'p1'].action_id;
      let tok = moveToken(r, side, id, x.name, true) || displayName(x.name);
      /*SA token may be bare direction: use SA1/2/3 label.*/
      if (/^(SAA|CAA)/.test(x.name) && (!tok || /^(SA[123]|P|K|ANY|AUTO|[1-9])$/i.test(tok))) {
        const lv = saLevelAt(r, side, x.frame, x.name);
        tok = lv ? 'SA' + lv : null;
      }
      if (/^[1-9]$/.test(tok || '')) return null; // bare direction is never notation
      if (tok) tok = systemTokenForName(tok) || normalTokenForName(tok) || tok.replace(/^(SA[123]|CA)(\s.*)?$/, (w, g) => g === 'CA' ? 'SA3' : g);
      if (/^(LP|MP|HP|LK|MK|HK)$/.test(tok || '')) tok = '5' + tok; /*index bare-button token (Juri FUHAJIN_L = LK)*/
      if (/ATK_CTA_RUSH|ATK_CTA_DASH/.test(x.name) && parts.length) tok = 'CR';
      if (/FUHA.*STORE|STORE.*FUHA/i.test(x.name)) return null;
      return tok;
    };
    /*Extension/target/auto-combo steps take '-' (follow-up input in succession), not '>' cancel.*/
    const extStep = (x, tok) => /_TC\d*(?:_|$)|Second|Third|Fourth|TUIKA|AUTO.*COMBO/i.test(x.name)
      || (/^SPA_/.test(x.name) && /^[1-9]?(LP|MP|HP|LK|MK|HK|L|M|H|P|K|ANY)$/i.test(tok));
    for (const hf of hits) {
      let x = [...segs].reverse().find(g => g.frame <= hf && g.end >= hf - 45);
      if (!x) x = segs.find(g => g.frame > hf && g.frame <= hf + 5);
      if (!x) continue;
      const tok = tokFor(x); if (!tok) continue;
      if (parts.length && parts[parts.length - 1].tok === tok && (hf - parts[parts.length - 1].hf < 30 || /^SA[123]$/.test(tok))) continue;
      const vic = r.rows[Math.min(r.rows.length - 1, hf)][side ? 'p1' : 'p2'];
      const gap = prev ? hf - prev.hf : 0;
      const sep = !parts.length ? '' : extStep(x, tok) ? ' - ' : (gap > 45 || (vic.y > 0.2 && gap > 25)) ? ' >> ' : ' > ';
      parts.push({ tok, hf, sep }); prev = { hf };
      if (parts.length >= 8) break;
    }
    if (!parts.length) { // fallback: segment scan (starter-only sequences)
      for (const x of segs) {
        const tok = tokFor(x); if (!tok) continue;
        if (parts.length && parts[parts.length - 1].tok === tok) continue;
        parts.push({ tok, hf: x.frame, sep: !parts.length ? '' : extStep(x, tok) ? ' - ' : ' > ' });
        if (parts.length >= 8) break;
      }
    }
    return parts.length ? parts.map(p => p.sep + p.tok).join('') : (systemTokenForName(displayName(s.starter)) || displayName(s.starter) || '');
  }
  function comboNotationHtml(r, side, s) { return comboNotation(r, side, s).split(/( >> | > | - )/).map(t => t.trim() === '-' ? `<span class="notation-icons sep-icon ext-sep"><img src="${ICON}arrow_3.png" alt="-" title="extension / target / auto combo"></span>` : />>|>/.test(t) ? `<span class="notation-icons sep-icon"><img src="${ICON}${t.trim() === '>>' ? 'arrow_double' : 'arrow_single'}.png" alt="${t.trim()}" title="${t.trim() === '>>' ? 'juggle / wait' : 'cancel'}"></span>` : notationHtml(t, r.players[side].commandType) || escapeHtml(locMoveName(t.trim(), r))).join(' '); }
  /*Drive/SA per sequence: each drop claimed once; neutral parry excluded, mid-combo parry included.*/
  const seqCostCache = new WeakMap();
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
        if (me.drive >= 60000) gaugeWaste += gaugeWeight(r, f);
        if (me.super >= 30000) saWaste += gaugeWeight(r, f);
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
        gapList.push({ frame: gapStart, gap, taken, slow, trapped, tryMove: tryAtt ? (tryAtt.display || tryAtt.name) : null, move: oppAtt.display || oppAtt.name });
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
      missedPunish: missedPunishList.length, slowPunish: slowPunishList.length, slowPunishFrames: slowPunishList.map(a => ({ frame: a.frame, note: nm + (a._tryPunished ? ' punish attempt counterhit: ' : ' punish too slow/wrong: ') + (a._punishTry.display || a._punishTry.name) + ' vs blocked ' + (a.display || a.name) + ' (' + a._missedOb + ' on block)' })), gapsMissed: gapList.filter(g => !g.taken && !g.slow).length, gapsTaken: gapList.filter(g => g.taken).length, gapsSlow: gapList.filter(g => g.slow).length, gapFrames: gapList.filter(g => !g.taken).map(g => ({ frame: g.frame, note: g.slow ? nm + (g.trapped ? ' frame-trapped in the ' : ' too slow in the ') + g.gap + 'f gap: ' + g.tryMove + ' vs ' + g.move : nm + ' does not take the ' + g.gap + 'f gap before ' + g.move })), missedPunishFrames: missedPunishList.map(a => ({ frame: a.frame, note: nm + ' misses punish on blocked ' + (a.display || a.name) + ' (' + a._missedOb + ' on block)' })),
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
          if (r.rows[f][k].sp_armor && !r.rows[f - 1][k].sp_armor) edge = true;
        }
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
        const combos = st.combos.filter(q => uses.some(u => r.rows[u.frame].round + 1 === q.round && q.frame >= u.frame - 30 && q.frame <= u.frame + 900));
        rows.push(['SA2 COMBOS', [['SA2 activations', uses.length, uses.map(x => x.frame)],
        ['SA2 combos', combos.length, combos.map(q => q.frame)],
        ['SA2 combo damage', combos.reduce((a, q) => a + q.damage, 0).toLocaleString(), combos.map(q => q.frame)],
        ['Max SA2 combo', combos.length ? Math.max(...combos.map(q => q.damage)).toLocaleString() : '—', combos.map(q => q.frame)]]]);
      }
      if (t === 'sa2-pressure') {
        const uses = saSpends.filter(x => x.level === 2);
        let dmg = 0, drive = 0; const powered = [];
        const seenF = new Set();
        for (const u of uses) {
          for (let f = u.frame; f <= Math.min(r.rows.length - 1, u.frame + 540); f++) {
            if (r.rows[f].round !== r.rows[u.frame].round || seenF.has(f)) continue; seenF.add(f);
            if (f > u.frame) {
              dmg += Math.max(0, r.rows[f - 1][v].hp - r.rows[f][v].hp);
              if ((r.rows[f][v].hitstun || 0) > 0 || (r.rows[f][v].blockstun || 0) > 0)
                drive += Math.max(0, r.rows[f - 1][v].drive - r.rows[f][v].drive) / 10000;
            }
          }
        }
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
    const occObj = (arr, side, noteFn) => arr.map(x => typeof x === 'object' ? x : { frame: x, note: noteFn ? noteFn(x) : undefined });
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
      chip.hidden = true;
      $('ctl-prev-moment').title = 'Previous key moment'; $('ctl-next-moment').title = 'Next key moment'; return;
    }
    chip.hidden = false;
    const scope = state.occ.sideScope === 'both' ? 'Both' : 'P' + (state.occ.sideScope + 1);
    const scopeLab = state.scope === 'full' ? 'Full Match' : 'Round ' + state.scope;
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
    'DI parried': 'DIパリィ', 'DI perfect parried': 'DIジャストパリィ', 'DI counter': 'DIカウンター', 'Overheads blocked': '中段ガード', 'Whiffs': '空振り', 'Missed punishes': '確定反撃ミス', 'Slow punishes': '確定反撃が遅い', 'Gaps missed': '割り込みミス', 'Gaps slow': '割り込みが遅い', 'Gaps taken': '割り込み成功', 'HELP': 'ヘルプ', 'INFO': '情報', 'Cornered time': '端に追い詰められた時間', 'Timeline': 'タイムライン', 'Replay page guide': 'リプレイページガイド', 'Match Analysis': 'マッチ分析', 'Comments & suggestions': 'コメントと提案', 'Panels': 'パネル', 'Punish': '確定反撃', 'Pressure': '攻め', 'Drive Impact': 'ドライブインパクト', 'Damage': 'ダメージ', 'Corner': '画面端', 'Air defense': '対空', 'Parry': 'パリィ', 'Blockstring': '連携', 'Escape': '脱出',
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
    $('review-body').querySelectorAll('[data-cite-round]').forEach(a => a.onclick = () => {
      const rd = r.rounds[Math.max(0, Math.min(r.rounds.length - 1, Number(a.dataset.citeRound) - 1))]; if (!rd) return; state.occ = null; updateOccChip(); setScope(rd.n);
      let best = Number(a.dataset.citeFrame); if (!(best >= rd.fightStart && best <= rd.end)) { best = rd.fightStart; let bd = 1e9; for (let f = rd.fightStart; f <= rd.trigger; f++) { const d = Math.abs(clockAt(r, f) - Number(a.dataset.citeClock)); if (d < bd) { bd = d; best = f; } } }
      setFrame(best, { pause: true }); closeReview();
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
        gauge_at_max_waste: 'clock-weighted seconds gauge sat full (play_timer interpolation without the cinematic freeze hold, so a held timer counts at most ~1s per held second value; fight-start frame included)',
        note: 'combo damage sums need not equal total damage (singles/chip/DOT outside combos)'
      },
      key_moments: r.keyMoments.map(m => ({ round: m.round, clock: +clockAt(r, m.frame).toFixed(2), character: r.players[m.side]?.name || null, frame: m.frame, side: m.side, label: m.label })),
      occurrences: occurrenceList(r),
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
      '- PNGs are coarse: do not over-read shapes beyond evidence.json numbers.',
      '',
      '## Review shape',
      '- review.md: 800-1200 words (Japanese: ~1600-2400 characters). Coach, do not audit or transcribe tables/stats.',
      '- Structure: verdict; focus player (each if no focus): what worked, max three leaks, one drill each; opponent for key context only. End with key takeaways.',
      '- Numbers only where they support advice. Cite as [R<round> <clock> #<frame>], all copied from one event.',
      '',
      '## Annotations',
      '- annotations.json: array of 12-20 total incl. suggestions, every round covered, mostly focus player + key opponent notes (both if no focus).',
      '- Each: {id, frame, round, clock, side, category, text, author:"AI"}, notation only for "Suggested combo". id ai-01, ai-02... in order. No updated_at.',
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
        if (!a.updated_at || Number.isNaN(Date.parse(a.updated_at))) a.updated_at = importNow;
        const old = byId.get(String(a.id));
        if (!old) { r.annotations.push(a); byId.set(String(a.id), a); fresh++; }
        else if ((a.updated_at || '') > (old.updated_at || '')) { Object.assign(old, a, { author: a.author || old.author }); byId.set(String(a.id), old); fresh++; }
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

})();






