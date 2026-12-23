/*Lab Monster Replay page (board design is source of truth).*/
  // Capture decoding + derivation + Replay page UI.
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
    /*viaDR/saLabel per sequence*/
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

