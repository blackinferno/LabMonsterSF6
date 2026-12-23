/* Lab Monster combo list split 2/4: damage/frame-meter calc. Load order core>calc>ui>tree; shared global scope like replay split. */
  function getDistanceCapMetricsForCombo(combo, timeline = null) {
    const self = getSelfCharacterWidthProfile();
    const vsBucket = normalizeVsCharacterBucket(combo && combo.vs_character);
    const positionBucket = normalizePositionDistanceBucket(combo && combo.position);
    const opponentFront = Number(VS_CHARACTER_FRONT_WIDTH_MAP[vsBucket]);
    const closeDistance = self.frontVs + (Number.isFinite(opponentFront) ? opponentFront : 35);
    const nearWallCarryRoom = Math.max(0, Math.round((EFFECTIVE_WALL_CONTACT_X_ABS - NEAR_WALL_X_ABS) * 100));
    let postCap = VS_STAGE_WIDTH_UNITS - closeDistance;
    if (!Number.isFinite(postCap) || postCap <= 0) postCap = POST_DISTANCE_SCREEN_CAP;
    if (positionBucket === 'far_wall') postCap = FAR_WALL_START_VS;
    const startVs = resolveStartVsDistanceForCombo(combo, timeline, closeDistance, postCap, positionBucket);
    let selfForwardCap = CARRY_STAGE_CAP_VS;
    if (!Number.isFinite(selfForwardCap) || selfForwardCap <= 0) {
      selfForwardCap = postCap;
    }
    let carryCap = CARRY_STAGE_CAP_VS;
    if (!Number.isFinite(carryCap) || carryCap <= 0) {
      carryCap = CARRY_DISTANCE_WALL_TO_WALL_CAP;
    }
    let targetForwardCap = CARRY_STAGE_CAP_VS;
    if (positionBucket === 'wall') {
      targetForwardCap = 0;
    } else if (positionBucket === 'near_wall') {
      targetForwardCap = Math.max(0, NEAR_WALL_OPPONENT_START_FROM_WALL_VS - (Number.isFinite(opponentFront) ? opponentFront : 35));
    }

    if (positionBucket === 'wall') {
      carryCap = 0;
    } else if (positionBucket === 'near_wall') {
      carryCap = Math.min(carryCap, Math.max(nearWallCarryRoom, targetForwardCap));
    } else if (positionBucket === 'far_wall') {
      carryCap = Math.min(carryCap, Math.max(0, CARRY_STAGE_CAP_VS - FAR_WALL_START_VS));
    } else {
      carryCap = Math.min(carryCap, Math.max(0, CARRY_STAGE_CAP_VS - startVs));
    }
    return {
      postCap,
      minVs: Math.max(0, closeDistance),
      startVs,
      selfForwardCap: Math.max(0, selfForwardCap),
      carryCap: Math.max(0, carryCap),
      targetForwardCap: Math.max(0, targetForwardCap),
    };
  }

  function getComboCalcMode(combo) {
    const explicit = canonicalControlMode(combo && combo.control_mode ? combo.control_mode : '');
    const inferred = inferControlModeFromCombo(combo);
    if ((explicit === 'modern' || explicit === 'classic') && (inferred === 'modern' || inferred === 'classic')) {
      return inferred;
    }
    if (explicit === 'modern') return 'modern';
    if (explicit === 'classic') return 'classic';
    if (inferred === 'modern') return 'modern';
    if (inferred === 'classic') return 'classic';
    const active = canonicalControlMode(state.controlMode || '');
    return active === 'modern' ? 'modern' : 'classic';
  }

  function isCalcSa3Entry(entry) {
    const name = String(entry && entry.move_name_jp ? entry.move_name_jp : '');
    const source = String(entry && (entry.mmdk_source_key || entry.mmdk_action_name || ''))
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '');
    if (/^SAA_03/.test(source) && !/\(\d+\)$/.test(source)) return true;
    return /SA3|SA3/i.test(name);
  }

  function isCalcSa2Entry(entry) {
    const name = String(entry && entry.move_name_jp ? entry.move_name_jp : '');
    const source = String(entry && (entry.mmdk_source_key || entry.mmdk_action_name || ''))
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '');
    if (/^SAA_02/.test(source) && !/\(\d+\)$/.test(source)) return true;
    return /SA2|SA2/i.test(name);
  }

  function isCalcSa1Entry(entry) {
    const name = String(entry && entry.move_name_jp ? entry.move_name_jp : '');
    const source = String(entry && (entry.mmdk_source_key || entry.mmdk_action_name || ''))
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '');
    if (/^SAA_01/.test(source) && !/\(\d+\)$/.test(source)) return true;
    return /SA1|SA1/i.test(name);
  }

  function isCalcCaEntry(entry) {
    const name = String(entry && entry.move_name_jp ? entry.move_name_jp : '');
    const source = String(entry && (entry.mmdk_source_key || entry.mmdk_action_name || ''))
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '');
    if (/^CAA_/.test(source)) return true;
    if (/^SAA_03.*\(\d+\)$/.test(source)) return true;
    const upperName = name.toUpperCase();
    return /(?:^|[^A-Z])CA(?:[^A-Z]|$)/.test(upperName);
  }

  function getCalcEntrySuperLevel(entry) {
    const source = String(entry && (entry.mmdk_source_key || entry.mmdk_action_name || ''))
      .toUpperCase()
      .replace(/\s+/g, '');
    if (/^SAA_03/.test(source)) return 3;
    if (/^SAA_02/.test(source)) return 2;
    if (/^SAA_01/.test(source)) return 1;
    if (isCalcCaEntry(entry) || isCalcSa3Entry(entry)) return 3;
    if (isCalcSa2Entry(entry)) return 2;
    if (isCalcSa1Entry(entry)) return 1;
    if (/^SAA/.test(source)) return 1;
    return 0;
  }

  function getCalcEntryActionClass(entry) {
    if (!entry || typeof entry !== 'object') return '';
    if (getCalcEntrySuperLevel(entry) > 0) return 'super';
    const source = String(entry.mmdk_source_key || entry.mmdk_action_name || '').toUpperCase();
    if (isDriveRushSourceKey(source)) return 'drive';
    if (/^SPA/.test(source)) return 'special';
    if (/^ATK/.test(source)) return 'normal';
    const name = String(entry.move_name_jp || '');
    if (/ドライブラッシュ|ドライブリバーサル|ドライブパリィ/.test(name)) return 'drive';
    return '';
  }

  function shouldFrameMeterFreezeOnFirstHit(entry) {
    if (!entry || typeof entry !== 'object') return false;
    if (getCalcEntrySuperLevel(entry) < 3) return false;
    // Explicit exception: Ryu SA3 can partial-hit and should keep the tail.
    const sourceKey = String(entry.mmdk_source_key || entry.mmdk_action_name || '')
      .trim()
      .toUpperCase();
    if (sourceKey === 'SAA_SHINSYORYU_START') return false;
    return true;
  }

  function isCalcFocusConsumerEntry(entry) {
    if (!entry || typeof entry !== 'object') return false;
    const nameBlob = [
      entry.move_name_jp,
      entry.move_name_en,
      entry.move_name,
      entry.command_name_jp,
      entry.command_name_en,
    ]
      .map((value) => String(value || ''))
      .join(' ');
    if (/電刃錬気|DENJIN/i.test(nameBlob)) return true;
    const source = String(entry.mmdk_source_key || entry.mmdk_action_name || '').toUpperCase();
    if (/^SPA_HADO\((?:4|5)\)$/.test(source)) return true;
    return false;
  }

  function resolveCalcTokenAliasForRuntimeState(stepKey, tokenMap, options = {}) {
    const key = normalizeCalcTokenKey(stepKey);
    if (!key || !tokenMap || typeof tokenMap !== 'object') return '';
    const activeSet = options && options.activeSpecialStateSet instanceof Set
      ? options.activeSpecialStateSet
      : null;
    if (!(activeSet && activeSet.has('focus'))) return '';
    const character = resolveCharacterSlug(options && options.characterSlug ? options.characterSlug : '');
    if (character !== 'ryu') return '';
    const mode = canonicalControlMode(options && options.mode ? options.mode : '');
    if (mode === 'modern') {
      const modernAlias = Object.freeze({
        '236L': '236ANY',
        '236M': '236ANY',
        '236H': '236ANY',
        '236KK': '236ANYANY',
      });
      const alias = modernAlias[key] || '';
      if (alias && Array.isArray(tokenMap[alias]) && tokenMap[alias].length) return alias;
      return '';
    }
    const classicAlias = Object.freeze({
      '236LP': '236P',
      '236MP': '236P',
      '236HP': '236P',
      '236P': '236P',
    });
    const alias = classicAlias[key] || '';
    if (alias && Array.isArray(tokenMap[alias]) && tokenMap[alias].length) return alias;
    return '';
  }

  function isCalcOdEntry(entry) {
    if (!entry || typeof entry !== 'object') return false;
    const nameBlob = [
      entry.move_name_jp,
      entry.move_name_en,
      entry.move_name,
      entry.command_name_jp,
      entry.command_name_en,
    ]
      .map((value) => String(value || ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .toUpperCase();
    if (/(?:^|[^A-Z])OD(?:[^A-Z]|$)|OD/.test(nameBlob)) return true;
    const source = String(entry.mmdk_source_key || entry.mmdk_action_name || '')
      .toUpperCase()
      .replace(/\s+/g, '');
    if (/(?:^|_)EX(?:$|[_(])/.test(source)) return true;
    return false;
  }

  /**
   * Command tokens that actually spend OD gauge (parallel to literal CR / DR step tokens):
   * double-button motions (PP/KK, modern ANYANY) and numpad+Auto+SP modern OD specials.
   */
  function treeStepTokenImpliesOdDriveSpend(stepToken) {
    const k = normalizeCalcTokenKey(stepToken);
    if (!k) return false;
    if (/^[1-9]AUTOSP$/.test(k)) return true;
    if (/(?:PP|KK|ANYANY)$/.test(k)) return true;
    return false;
  }

  /** OD classification for a resolved calc row when the command step token is known (tree rail, frame meter). */
  function isCalcOdEntryForStep(entry, stepToken) {
    if (!entry || typeof entry !== 'object') return false;
    if (!treeStepTokenImpliesOdDriveSpend(stepToken)) return false;
    if (isCalcOdEntry(entry)) return true;
    if (getCalcEntryActionClass(entry) !== 'special') return false;
    if (!/^[1-9]AUTOSP$/.test(normalizeCalcTokenKey(stepToken))) return false;
    const source = String(entry.mmdk_source_key || entry.mmdk_action_name || '')
      .toUpperCase()
      .replace(/\s+/g, '');
    if (!/^SPA_/.test(source)) return false;
    const guard = Number(entry.drive_loss_guard);
    const punish = Number(entry.drive_loss_punish);
    const worst = Math.min(
      Number.isFinite(guard) ? guard : 0,
      Number.isFinite(punish) ? punish : 0,
    );
    return worst <= -3000;
  }

  function canCancelIntoNextStep(entry, nextEntry, options = {}) {
    if (!entry || !nextEntry) return false;
    if (isCalcExplicitFollowupParentMatch(entry, nextEntry)) return true;
    const cancelText = String(entry.cancel || '').replace(/\s+/g, '').toUpperCase();
    const currentChainKey = getCalcEntryChainKey(entry);
    const nextChainKey = getCalcEntryChainKey(nextEntry);
    const currentStepToken = normalizeCalcTokenKey(options && options.currentStepToken ? options.currentStepToken : '');
    const nextStepToken = normalizeCalcTokenKey(options && options.nextStepToken ? options.nextStepToken : '');
    const repeatedStepToken = !!currentStepToken && !!nextStepToken && currentStepToken === nextStepToken;
    const nextIsTcFollowup = isCalcTcFollowupTransition(entry, nextEntry, {
      currentStepToken,
      nextStepToken,
    });
    // TC/chain transitions should not depend on generic cancel text fields,
    // which are often empty/inconsistent on normal starters.
    if (
      nextIsTcFollowup
      && (
        repeatedStepToken
        || isSameCalcActionIdentity(entry, nextEntry)
      )
    ) {
      return true;
    }
    if (!cancelText) return false;

    const hasGenericCancel = /C/.test(cancelText);
    const hasSpecificCancel = hasFrameFootnoteAsterisk(cancelText);
    const nextActionClass = getCalcEntryActionClass(nextEntry);
    const nextSuperLevel = getCalcEntrySuperLevel(nextEntry);
    const followupStartFrame = resolveEntryFollowupStartFrame(entry, nextEntry);
    const namedFollowupByName = isCalcNamedFollowupByName(entry, nextEntry);
    const linkedFollowupByName = (
      followupStartFrame != null
      && namedFollowupByName
    );

    if (
      currentChainKey
      && nextChainKey
      && currentChainKey === nextChainKey
      && nextIsTcFollowup
      && (hasGenericCancel || hasSpecificCancel)
    ) {
      return true;
    }

    if (nextIsTcFollowup && hasGenericCancel && repeatedStepToken) {
      return true;
    }

    if (hasSpecificCancel && namedFollowupByName) return true;
    if (linkedFollowupByName) return true;

    if (nextSuperLevel > 0) {
      if (nextSuperLevel >= 3 && /SA3/.test(cancelText)) return true;
      if (nextSuperLevel === 2 && /SA2/.test(cancelText)) return true;
      if (nextSuperLevel === 1 && /SA1/.test(cancelText)) return true;
      if (/SA/.test(cancelText)) return true;
      if (hasGenericCancel) return true;
      return false;
    }

    if (nextActionClass === 'special' || nextActionClass === 'drive') {
      if (hasGenericCancel) return true;
      if (/必/.test(cancelText)) return true;
      return false;
    }

    return false;
  }

  function isCalcTcFollowupEntry(entry) {
    if (!entry || typeof entry !== 'object') return false;
    const name = String(entry.move_name_jp || '');
    if (/(?:連撃|段目|2段|3段|3段)/.test(name)) return true;
    const source = String(entry.mmdk_source_key || entry.mmdk_action_name || '')
      .toUpperCase()
      .replace(/\s+/g, '');
    if (/_(?:B|TC)(?:\(\d+\))?$/.test(source)) return true;
    // Some target-combo followups are keyed like ATK_5LPTC (no underscore before TC).
    if (/TC(?:\(\d+\))?$/.test(source) && /^ATK_/.test(source)) return true;
    return false;
  }

  function getCalcEntryChainKey(entry) {
    if (!entry || typeof entry !== 'object') return '';
    const raw = String(entry.mmdk_source_key || entry.mmdk_action_name || '').trim().toUpperCase();
    if (!raw) {
      const baseName = String(entry.move_name_jp || '')
        .split(/[((]/)[0]
        .replace(/\s+/g, '')
        .trim()
        .toUpperCase();
      return baseName || '';
    }
    return raw
      .replace(/\s+PROJ$/i, '')
      .replace(/_(?:B|TC)$/i, '');
  }

  function normalizeFollowupMoveName(value) {
    return String(value || '')
      .replace(/\s+/g, '')
      .replace(/[((].*?[))]/g, '')
      .replace(/^(?:OD|EX|EX|\[OD\]|\[強化版\])\s*/i, '')
      .trim()
      .toUpperCase();
  }

  function normalizeFollowupVariantKey(value) {
    return String(value || '')
      .replace(/\s+/g, '')
      .trim()
      .toLowerCase();
  }

  function parseFollowupWindowToken(rawToken) {
    const token = String(rawToken || '').trim();
    if (!token) return null;
    const range = token.match(/(\d+)\s*-\s*(\d+)/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (Number.isFinite(start) && Number.isFinite(end) && start > 0 && end > 0) {
        return {
          start: Math.min(start, end),
          end: Math.max(start, end),
        };
      }
    }
    const single = token.match(/(\d+)/);
    if (!single) return null;
    const value = Number(single[1]);
    if (!Number.isFinite(value) || value <= 0) return null;
    return { start: value, end: value };
  }

  function splitFollowupList(value) {
    return String(value || '')
      .split(/[|,,\/]/g)
      .map((part) => String(part || '').trim())
      .filter(Boolean);
  }

  function parseFollowupVariantList(value) {
    return splitFollowupList(value)
      .map((part) => normalizeFollowupVariantKey(part))
      .filter(Boolean);
  }

  function hasCalcTcLikeFollowupVariant(entry) {
    if (!entry || typeof entry !== 'object') return false;
    const variants = parseFollowupVariantList(entry.followup_child_variant || '');
    if (!variants.length) return false;
    return variants.some((variant) => /(?:^|[_-])tc(?:\d+)?$|tc(?:\d+)?$|(?:^|[_-])b$/.test(String(variant || '')));
  }

  function isCalcBorrowedCrossModeEntry(entry) {
    return !!(entry && typeof entry === 'object' && entry.__borrowed_cross_mode === true);
  }

  function areCalcEntriesEquivalentForBorrow(a, b) {
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    const aId = Number(a.mmdk_action_id);
    const bId = Number(b.mmdk_action_id);
    if (Number.isFinite(aId) && Number.isFinite(bId) && aId >= 0 && bId >= 0) {
      return Math.trunc(aId) === Math.trunc(bId);
    }
    // Fallback only when IDs are unavailable.
    const aSource = String(a.mmdk_source_key || a.mmdk_action_name || '').trim().toUpperCase();
    const bSource = String(b.mmdk_source_key || b.mmdk_action_name || '').trim().toUpperCase();
    if (aSource && bSource) return aSource === bSource;
    return false;
  }

  function getCalcEntryActionId(entry) {
    const id = Number(entry && entry.mmdk_action_id);
    if (!Number.isFinite(id) || id < 0) return null;
    return Math.trunc(id);
  }

  function isSameCalcActionIdentity(a, b) {
    const aId = getCalcEntryActionId(a);
    const bId = getCalcEntryActionId(b);
    if (aId != null && bId != null) return aId === bId;
    const aChain = getCalcEntryChainKey(a);
    const bChain = getCalcEntryChainKey(b);
    return !!(aChain && bChain && aChain === bChain);
  }

  const CALC_CROSS_MODE_TC_CACHE = new Map();

  function hasCalcActionIdentityInModeTokenMap(tokenMap, referenceEntry) {
    if (!tokenMap || typeof tokenMap !== 'object' || !referenceEntry) return false;
    const values = Object.values(tokenMap);
    for (let i = 0; i < values.length; i += 1) {
      const rows = values[i];
      if (!Array.isArray(rows)) continue;
      for (let j = 0; j < rows.length; j += 1) {
        const candidate = rows[j];
        if (areCalcEntriesEquivalentForBorrow(candidate, referenceEntry)) return true;
      }
    }
    return false;
  }

  function getCalcCrossModeTcCandidates(characterSlug, mode, prevEntry, chainKey, nextTokenKey, tokenMap) {
    const character = resolveCharacterSlug(characterSlug || '');
    const currentMode = canonicalControlMode(mode || '');
    const nextChainKey = String(chainKey || '').trim().toUpperCase();
    const prevActionId = getCalcEntryActionId(prevEntry);
    const nextKey = normalizeCalcTokenKey(nextTokenKey || '');
    if (!character || !currentMode || !nextKey) return [];
    if (prevActionId == null && !nextChainKey) return [];
    const cacheKey = `${character}|${currentMode}|${nextChainKey}|${nextKey}|${String(prevActionId == null ? '' : prevActionId)}`;
    if (CALC_CROSS_MODE_TC_CACHE.has(cacheKey)) {
      const cached = CALC_CROSS_MODE_TC_CACHE.get(cacheKey);
      return Array.isArray(cached) ? cached.map((item) => ({ ...item })) : [];
    }
    const characters = comboCalcIndexData && comboCalcIndexData.characters
      ? comboCalcIndexData.characters
      : null;
    const characterData = characters && characters[character] ? characters[character] : null;
    if (!characterData || typeof characterData !== 'object') {
      CALC_CROSS_MODE_TC_CACHE.set(cacheKey, []);
      return [];
    }
    const altMode = currentMode === 'classic' ? 'modern' : 'classic';
    const altTokenMap = characterData[altMode];
    if (!altTokenMap || typeof altTokenMap !== 'object') {
      CALC_CROSS_MODE_TC_CACHE.set(cacheKey, []);
      return [];
    }

    const out = [];
    const seen = new Set();
    Object.values(altTokenMap).forEach((rows) => {
      if (!Array.isArray(rows)) return;
      rows.forEach((entry) => {
        if (!entry || typeof entry !== 'object') return;
        if (!isCalcTcFollowupEntry(entry)) return;
        if (prevActionId != null) {
          if (getCalcEntryActionId(entry) !== prevActionId) return;
        } else if (getCalcEntryChainKey(entry) !== nextChainKey) {
          return;
        }
        const signature = `${String(entry.mmdk_source_key || entry.mmdk_action_name || '')}|${String(entry.move_name_jp || '')}|${String(entry.startup || '')}|${String(entry.active || '')}`;
        if (seen.has(signature)) return;
        seen.add(signature);
        const hasManualTokenCoverage = hasCalcActionIdentityInModeTokenMap(tokenMap, entry);
        out.push({
          ...entry,
          __borrowed_cross_mode: true,
          __tc_manual_supported: hasManualTokenCoverage,
        });
      });
    });
    CALC_CROSS_MODE_TC_CACHE.set(cacheKey, out.map((item) => ({ ...item })));
    return out;
  }

  function parseFollowupWindowSeries(rawWindow) {
    const starts = splitFollowupList(rawWindow);
    if (!starts.length) return [];
    const out = [];
    starts.forEach((startToken, idx) => {
      const startWindow = parseFollowupWindowToken(startToken);
      if (!startWindow) return;
      // Range token in start slot owns both bounds.
      if (/(\d+)\s*-\s*(\d+)/.test(startToken)) {
        out.push(startWindow);
        return;
      }
      out.push(startWindow);
    });
    return out;
  }

  function getFollowupWindowStartValue(rawWindow) {
    const windows = parseFollowupWindowSeries(rawWindow);
    if (!windows.length) return null;
    const first = windows[0];
    const start = Number(first && first.start);
    if (!Number.isFinite(start) || start <= 0) return null;
    return start;
  }

  function parseParentFollowupVariantWindows(entry) {
    if (!entry || typeof entry !== 'object') return [];
    const rawVariant = String(entry.followup_child_variant || '').trim();
    if (!rawVariant) return [];

    const variants = parseFollowupVariantList(rawVariant);
    const windows = parseFollowupWindowSeries(entry.followup_window);
    if (variants.length) {
      const out = [];
      if (windows.length >= variants.length) {
        for (let i = 0; i < variants.length; i += 1) {
          out.push({
            variant: variants[i],
            start: windows[i].start,
            end: windows[i].end,
          });
        }
        return out;
      }
      if (windows.length === 1 && variants.length > 1) {
        variants.forEach((variant) => {
          out.push({
            variant,
            start: windows[0].start,
            end: windows[0].end,
          });
        });
        return out;
      }
      // Variant mapping without explicit timing still acts as authoritative map.
      variants.forEach((variant) => {
        out.push({
          variant,
          start: null,
          end: null,
        });
      });
      return out;
    }
    return [];
  }

  function getFollowupVariantCandidates(entry) {
    if (!entry || typeof entry !== 'object') return [];
    const seen = new Set();
    const out = [];
    const push = (value) => {
      const key = normalizeFollowupVariantKey(value);
      if (!key || seen.has(key)) return;
      seen.add(key);
      out.push(key);
    };

    parseFollowupVariantList(entry.followup_child_variant || '').forEach((variant) => push(variant));

    const fullName = String(entry.move_name_jp || '').replace(/\s+/g, '').trim();
    if (fullName) {
      push(fullName);
      const base = fullName.replace(/[((].*?[))]/g, '').trim();
      if (base) push(base);
      const inside = [];
      const re = /[((]([^()()]+)[))]/g;
      let match = re.exec(fullName);
      while (match) {
        inside.push(match[1]);
        match = re.exec(fullName);
      }
      inside.forEach((value) => push(value));
    }

    // Stable technical identifiers (preferred for enrichment maps).
    const sourceKey = String(entry.mmdk_source_key || entry.mmdk_action_name || '').trim();
    if (sourceKey) {
      push(sourceKey);
      const sourceBase = sourceKey.replace(/\(.*?\)\s*$/g, '').trim();
      if (sourceBase) push(sourceBase);
    }
    const chainKey = getCalcEntryChainKey(entry);
    if (chainKey) push(chainKey);
    const actionId = Number(entry.mmdk_action_id);
    if (Number.isFinite(actionId) && actionId >= 0) {
      push(`id:${Math.trunc(actionId)}`);
      push(`#${Math.trunc(actionId)}`);
    }
    return out;
  }

  function matchParentFollowupVariantWindow(parentEntry, childEntry) {
    const windows = parseParentFollowupVariantWindows(parentEntry);
    if (!windows.length) return null;
    const candidates = getFollowupVariantCandidates(childEntry);
    if (!candidates.length) return null;
    for (const item of windows) {
      const key = normalizeFollowupVariantKey(item.variant);
      if (!key) continue;
      if (candidates.some((candidate) => candidate === key || candidate.includes(key) || key.includes(candidate))) {
        return item;
      }
    }
    return null;
  }

  function hasParentFollowupVariantMap(entry) {
    return parseParentFollowupVariantWindows(entry).length > 0;
  }

  function getFollowupParentNameCandidates(entry) {
    const raw = String(entry && entry.followup_parent_move_name_jp ? entry.followup_parent_move_name_jp : '').trim();
    if (!raw) return [];
    const parts = raw.split(/[|,/]/g).map((part) => normalizeFollowupMoveName(part)).filter(Boolean);
    return [...new Set(parts)];
  }

  function isCalcExplicitFollowupParentMatch(currentEntry, nextEntry) {
    if (!currentEntry || !nextEntry || typeof nextEntry !== 'object') return false;
    const parentVariantWindow = matchParentFollowupVariantWindow(currentEntry, nextEntry);
    if (parentVariantWindow) return true;
    const parentNames = getFollowupParentNameCandidates(nextEntry);
    if (!parentNames.length) return false;
    const currentCandidates = getCalcEntryBaseNameVariants(currentEntry)
      .map((name) => normalizeFollowupMoveName(name))
      .filter(Boolean);
    if (!currentCandidates.length) return false;
    return parentNames.some((parentName) => currentCandidates.includes(parentName));
  }

  function isCalcTcFollowupTransition(currentEntry, nextEntry, options = {}) {
    if (!nextEntry || typeof nextEntry !== 'object') return false;
    if (isCalcBorrowedCrossModeEntry(nextEntry) && nextEntry.__tc_manual_supported !== true) {
      return false;
    }
    if (isCalcTcFollowupEntry(nextEntry)) return true;
    if (!currentEntry || typeof currentEntry !== 'object') return false;
    if (getCalcEntryActionClass(currentEntry) !== 'normal') return false;
    if (getCalcEntryActionClass(nextEntry) !== 'normal') return false;
    const currentStepToken = normalizeCalcTokenKey(options && options.currentStepToken ? options.currentStepToken : '');
    const nextStepToken = normalizeCalcTokenKey(options && options.nextStepToken ? options.nextStepToken : '');
    if (!(currentStepToken && nextStepToken && currentStepToken === nextStepToken)) return false;
    if (currentEntry === nextEntry) return false;
    // Data practical fallback:
    // repeated-token normals often encode TC child only in the next-entry naming
    // (e.g. "2段目"), while parent row carries followup map.
    if (
      isCalcTcFollowupEntry(nextEntry)
      && hasParentFollowupVariantMap(currentEntry)
      && isSameCalcActionIdentity(currentEntry, nextEntry)
    ) {
      return true;
    }
    if (!isCalcExplicitFollowupParentMatch(currentEntry, nextEntry)) return false;
    if (!hasCalcTcLikeFollowupVariant(currentEntry) && !hasCalcTcLikeFollowupVariant(nextEntry)) return false;

    return isSameCalcActionIdentity(currentEntry, nextEntry);
  }

  function getCalcEntryBaseName(entry) {
    if (!entry || typeof entry !== 'object') return '';
    return String(entry.move_name_jp || '')
      .split(/[((]/)[0]
      .replace(/\s+/g, '')
      .trim();
  }

  function getCalcEntryBaseNameVariants(entry) {
    const base = getCalcEntryBaseName(entry);
    if (!base) return [];
    const variants = [];
    const seen = new Set();
    const push = (value) => {
      const next = String(value || '').trim();
      if (!next || seen.has(next)) return;
      seen.add(next);
      variants.push(next);
    };
    push(base);
    const withoutStrength = base.replace(/(?:弱|中|強|L|M|H|LP|MP|HP|LK|MK|HK)$/i, '').trim();
    push(withoutStrength);
    const withoutLeadVariant = withoutStrength.replace(/^(?:OD|EX|EX)/i, '').trim();
    push(withoutLeadVariant);
    return variants;
  }

  function isCalcNamedFollowupByName(currentEntry, nextEntry) {
    if (!currentEntry || !nextEntry) return false;
    if (isCalcExplicitFollowupParentMatch(currentEntry, nextEntry)) return true;
    if (hasParentFollowupVariantMap(currentEntry)) return false;
    const nextName = String(nextEntry && nextEntry.move_name_jp ? nextEntry.move_name_jp : '').replace(/\s+/g, '');
    if (!/中に/.test(nextName)) return false;
    const variants = getCalcEntryBaseNameVariants(currentEntry);
    if (!variants.length) return false;
    return variants.some((base) => !!base && nextName.includes(base));
  }

  function isCalcNamedFollowupEntry(currentEntry, nextEntry) {
    if (!currentEntry || !nextEntry) return false;
    const followupStartFrame = resolveEntryFollowupStartFrame(currentEntry, nextEntry);
    if (followupStartFrame == null) return false;
    return isCalcNamedFollowupByName(currentEntry, nextEntry);
  }

  function resolveEntryFollowupStartFrame(entry, nextEntry = null) {
    if (!entry || typeof entry !== 'object') return null;
    const parentVariantWindow = nextEntry ? matchParentFollowupVariantWindow(entry, nextEntry) : null;
    if (parentVariantWindow && Number.isFinite(parentVariantWindow.start) && parentVariantWindow.start > 0) {
      return Number(parentVariantWindow.start);
    }
    const explicitChild = (
      nextEntry && isCalcExplicitFollowupParentMatch(entry, nextEntry)
        ? getFollowupWindowStartValue(nextEntry.followup_window)
        : null
    );
    if (Number.isFinite(explicitChild) && explicitChild > 0) return explicitChild;
    const explicit = getFollowupWindowStartValue(entry.followup_window);
    if (Number.isFinite(explicit) && explicit > 0) return explicit;
    const note = String(entry.note || '');
    if (!note) return null;
    const direct = note.match(/(\d+)\s*-\s*\d+\s*F[^。\n]*(?:派生可|キャンセル可|専用技(?:へ|で)派生可|専用技でキャンセル可)/i);
    if (direct) {
      const parsed = Number(direct[1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    const single = note.match(/(\d+)\s*F[^。\n]*(?:派生可|キャンセル可|専用技(?:へ|で)派生可|専用技でキャンセル可)/i);
    if (single) {
      const parsed = Number(single[1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    return null;
  }

  function getCalcStepCandidates(stepToken, tokenMap) {
    if (!tokenMap || typeof tokenMap !== 'object') return { key: '', wantsJump: false, candidates: [] };
    const key = normalizeCalcTokenKey(stepToken);
    if (!key) return { key: '', wantsJump: false, candidates: [] };

    const variantMatch = key.match(/^(.*?)-([1-9](?:HOLD[23])?)$/i);
    const variantBaseKey = variantMatch ? normalizeCalcTokenKey(variantMatch[1]) : '';
    const variantSuffix = variantMatch ? String(variantMatch[2] || '').toUpperCase() : '';

    let resolvedKey = key;
    let candidates = Array.isArray(tokenMap[key]) ? tokenMap[key] : [];
    if (!candidates.length && variantBaseKey) {
      const fromBase = Array.isArray(tokenMap[variantBaseKey]) ? tokenMap[variantBaseKey] : [];
      if (fromBase.length) {
        candidates = fromBase;
        resolvedKey = variantBaseKey;
      }
    }
    if (!candidates.length) {
      const fallbackKeys = [];
      const pushFallbackKey = (nextKey) => {
        const normalized = normalizeCalcTokenKey(nextKey);
        if (!normalized || normalized === resolvedKey || fallbackKeys.includes(normalized)) return;
        fallbackKeys.push(normalized);
      };

      // SA shorthand should resolve by super level from mapped entries, not by
      // a hardcoded motion guess (e.g. SA2 is not universally 236236*).
      const saShorthandMatch = resolvedKey.match(/^SA([123])$/);
      if (saShorthandMatch) {
        const targetLevel = Number(saShorthandMatch[1]);
        const byLevel = [];
        const seenByLevel = new Set();
        Object.values(tokenMap).forEach((rows) => {
          if (!Array.isArray(rows)) return;
          rows.forEach((entry) => {
            if (!entry || typeof entry !== 'object') return;
            const level = getCalcEntrySuperLevel(entry);
            if (level !== targetLevel) return;
            const sig = [
              String(entry.mmdk_action_id == null ? '' : entry.mmdk_action_id),
              String(entry.mmdk_source_key || entry.mmdk_action_name || ''),
              String(entry.move_name_jp || ''),
            ].join('|');
            if (seenByLevel.has(sig)) return;
            seenByLevel.add(sig);
            byLevel.push(entry);
          });
        });
        if (byLevel.length) {
          candidates = byLevel;
        }
      }

      // Motion-input supers/specials are often stored as P/K keys in calc index.
      // Accept H/M/L user notation as aliases when exact token is absent.
      const motionButtonMatch = resolvedKey.match(/^(\d{3,})(LP|MP|HP|LK|MK|HK|L|M|H|P|K|ANY)$/);
      if (!candidates.length && motionButtonMatch) {
        const motion = motionButtonMatch[1];
        const suffix = motionButtonMatch[2];
        // Prefer concrete strength-specific keys before generic P/K to avoid
        // misrouting (e.g. 236H -> 236HK when 236HP exists).
        if (/^(L|M|H)$/.test(suffix)) {
          pushFallbackKey(`${motion}${suffix}P`);
          pushFallbackKey(`${motion}${suffix}K`);
        }
        if (/^(LP|MP|HP)$/.test(suffix)) {
          pushFallbackKey(`${motion}${suffix}`);
          pushFallbackKey(`${motion}${suffix.slice(0, -1)}`);
        }
        if (/^(LK|MK|HK)$/.test(suffix)) {
          pushFallbackKey(`${motion}${suffix}`);
          pushFallbackKey(`${motion}${suffix.slice(0, -1)}`);
        }
        if (/(?:L|M|H|LP|MP|HP|P|ANY)$/.test(suffix)) pushFallbackKey(`${motion}P`);
        if (/(?:L|M|H|LK|MK|HK|K|ANY)$/.test(suffix)) pushFallbackKey(`${motion}K`);
        pushFallbackKey(`${motion}ANY`);
      }

      // Directional normals may be entered as 3H/2M, while data keys are
      // sometimes 3HP/3HK etc. Add a narrow fallback only when exact key is missing.
      const directionalStrengthMatch = resolvedKey.match(/^([1-9])(L|M|H)$/);
      if (!candidates.length && directionalStrengthMatch) {
        const dir = directionalStrengthMatch[1];
        const strength = directionalStrengthMatch[2];
        pushFallbackKey(`${dir}${strength}P`);
        pushFallbackKey(`${dir}${strength}K`);
      }

      // Directional + ANY (e.g. "6 Any" followup extensions): fall back to the
      // P/K variants so prevEntry followup matching can select the correct action.
      const directionalAnyMatch = !candidates.length && resolvedKey.match(/^([1-9])ANY$/i);
      if (directionalAnyMatch) {
        const dir = directionalAnyMatch[1];
        pushFallbackKey(`${dir}P`);
        pushFallbackKey(`${dir}K`);
        pushFallbackKey(`${dir}LP`);
        pushFallbackKey(`${dir}MP`);
        pushFallbackKey(`${dir}HP`);
        pushFallbackKey(`${dir}LK`);
        pushFallbackKey(`${dir}MK`);
        pushFallbackKey(`${dir}HK`);
      }

      // Last-resort SA fallback for legacy data with missing super-level tags.
      if (!candidates.length && /^SA[123]$/.test(resolvedKey)) {
        pushFallbackKey('236236P');
        pushFallbackKey('236236K');
      }

      const aggregated = [];
      const seenSig = new Set();
      for (let i = 0; i < fallbackKeys.length; i += 1) {
        const fallbackKey = fallbackKeys[i];
        const rows = Array.isArray(tokenMap[fallbackKey]) ? tokenMap[fallbackKey] : [];
        if (!rows.length) continue;
        rows.forEach((entry) => {
          if (!entry || typeof entry !== 'object') return;
          const sig = [
            String(entry.mmdk_action_id == null ? '' : entry.mmdk_action_id),
            String(entry.mmdk_source_key || entry.mmdk_action_name || ''),
            String(entry.move_name_jp || ''),
          ].join('|');
          if (seenSig.has(sig)) return;
          seenSig.add(sig);
          aggregated.push(entry);
        });
      }
      if (aggregated.length) candidates = aggregated;
    }
    const wantsJump = resolvedKey.startsWith('JUMP');
    if (!candidates.length && wantsJump) {
      const withoutJump = resolvedKey.slice(4);
      candidates = Array.isArray(tokenMap[withoutJump]) ? tokenMap[withoutJump] : [];
    }
    return {
      key: resolvedKey,
      rawKey: key,
      variantBaseKey,
      variantSuffix,
      wantsJump,
      candidates: Array.isArray(candidates) ? candidates.slice() : [],
    };
  }

  function normalizeSpecialConditionKeys(values) {
    if (!Array.isArray(values)) return [];
    const out = [];
    const seen = new Set();
    values.forEach((value) => {
      const key = String(value || '').trim().toLowerCase();
      if (!key || key === 'none' || seen.has(key)) return;
      seen.add(key);
      out.push(key);
    });
    return out;
  }

  function getCalcSpecialConditionKeys(options = {}) {
    const hasRuntimeSet = options && options.activeSpecialStateSet instanceof Set;
    if (hasRuntimeSet) {
      return normalizeSpecialConditionKeys(Array.from(options.activeSpecialStateSet));
    }

    const explicit = normalizeSpecialConditionKeys(options && options.specialConditionKeys);
    if (explicit.length) return explicit;

    const combo = options && options.combo && typeof options.combo === 'object'
      ? options.combo
      : null;
    const raw = combo ? String(combo.special_condition || '').trim() : '';
    if (!raw) return [];
    const tokens = parseMultiValue(raw);
    if (!tokens.length) return [];
    const keys = [];
    tokens.forEach((token) => {
      const normalized = normalizeSpecialConditionLabel(token);
      const key = SPECIAL_CONDITION_KEY_MAP.get(normalized);
      if (key) keys.push(key);
    });
    return normalizeSpecialConditionKeys(keys);
  }

  function createCalcRuntimeSpecialState(options = {}) {
    return new Set(getCalcSpecialConditionKeys(options));
  }

  const CALC_STACKABLE_SPECIAL_STATES = Object.freeze({
    fuha: 3,
    flame: 5,
    wind: 3,
    crest: 4,
    medal: 5,
    drunk: 4,
    doll: 5,
    spray: 3,
  });

  function getCalcStackableSpecialLevel(activeSet, prefix, maxLevel) {
    if (!(activeSet instanceof Set) || !prefix || !maxLevel) return 0;
    for (let level = maxLevel; level >= 1; level -= 1) {
      if (activeSet.has(`${prefix}${level}`)) return level;
    }
    return 0;
  }

  function setCalcStackableSpecialLevel(activeSet, prefix, maxLevel, nextLevel) {
    if (!(activeSet instanceof Set) || !prefix || !maxLevel) return;
    for (let level = 1; level <= maxLevel; level += 1) {
      activeSet.delete(`${prefix}${level}`);
    }
    if (nextLevel > 0) activeSet.add(`${prefix}${nextLevel}`);
  }

  function consumeCalcStackableSpecial(activeSet, prefix, maxLevel) {
    const current = getCalcStackableSpecialLevel(activeSet, prefix, maxLevel);
    if (current <= 0) return false;
    setCalcStackableSpecialLevel(activeSet, prefix, maxLevel, current - 1);
    return true;
  }

  function getEntrySpecialKeyList(entry, fieldName) {
    if (!entry || typeof entry !== 'object' || !Array.isArray(entry[fieldName])) return [];
    return normalizeSpecialConditionKeys(entry[fieldName]);
  }

  function consumeCalcRuntimeSpecialStateWithEntry(activeSet, entry) {
    if (!(activeSet instanceof Set) || !activeSet.size) return;
    if (!entry || typeof entry !== 'object') return;
    const consumeKeys = getEntryConsumeSpecialKeys(entry);
    const hadPoison = activeSet.has('poison');
    const triggersPoisonBloom = hadPoison && entryTriggersPoisonBloom(entry);
    const appliesPoisonOnHit = entry.applies_poison_on_hit === true;

    if (consumeKeys.includes('focus')) {
      activeSet.delete('focus');
      return;
    }
    if (!consumeKeys.length && activeSet.has('focus') && isCalcFocusConsumerEntry(entry)) {
      activeSet.delete('focus');
      return;
    }

    if (consumeKeys.includes('spirit') && activeSet.has('spirit')) {
      activeSet.delete('spirit');
      return;
    }

    // Poison is consumable at runtime:
    // - bloom consumes existing poison
    // - consume_special_keys may explicitly consume poison
    // - apply-on-hit re-applies poison only when not consumed by same-hit bloom
    if ((consumeKeys.includes('poison') || triggersPoisonBloom) && activeSet.has('poison')) {
      activeSet.delete('poison');
    }
    if (appliesPoisonOnHit && !triggersPoisonBloom) {
      activeSet.add('poison');
    }

    for (const [prefix, maxLevel] of Object.entries(CALC_STACKABLE_SPECIAL_STATES)) {
      if (consumeKeys.some((key) => key === prefix || key.startsWith(prefix))) {
        if (consumeCalcStackableSpecial(activeSet, prefix, maxLevel)) return;
      }
    }

    // Legacy fallback for rows that only define requirements.
    const requiredKeys = getEntryRequiredSpecialKeys(entry);
    if (!requiredKeys.length) return;

    if (requiredKeys.includes('spirit') && activeSet.has('spirit')) {
      activeSet.delete('spirit');
      return;
    }
    for (const [prefix, maxLevel] of Object.entries(CALC_STACKABLE_SPECIAL_STATES)) {
      if (prefix === 'crest') continue;
      if (requiredKeys.some((key) => key.startsWith(prefix))) {
        if (consumeCalcStackableSpecial(activeSet, prefix, maxLevel)) return;
      }
    }
  }

  function getEntryRequiredSpecialKeys(entry) {
    return getEntrySpecialKeyList(entry, 'required_special_keys');
  }

  function getEntryConsumeSpecialKeys(entry) {
    return getEntrySpecialKeyList(entry, 'consume_special_keys');
  }

  function gainCalcRuntimeSpecialStateWithEntry(activeSet, entry) {
    if (!(activeSet instanceof Set)) return;
    if (!entry || typeof entry !== 'object') return;
    const gainKeys = getEntrySpecialKeyList(entry, 'gain_special_keys');
    if (!gainKeys.length) return;
    for (const key of gainKeys) {
      let handled = false;
      for (const [prefix, maxLevel] of Object.entries(CALC_STACKABLE_SPECIAL_STATES)) {
        const deltaMatch = key.match(new RegExp(`^${prefix}\\+(\\d+)$`));
        if (deltaMatch) {
          const delta = parseInt(deltaMatch[1], 10) || 1;
          const current = getCalcStackableSpecialLevel(activeSet, prefix, maxLevel);
          setCalcStackableSpecialLevel(activeSet, prefix, maxLevel, Math.min(current + delta, maxLevel));
          handled = true;
          break;
        }
        if (key === prefix) {
          const current = getCalcStackableSpecialLevel(activeSet, prefix, maxLevel);
          setCalcStackableSpecialLevel(activeSet, prefix, maxLevel, Math.min(current + 1, maxLevel));
          handled = true;
          break;
        }
      }
      if (!handled) activeSet.add(key);
    }
  }

  function filterCalcCandidatesBySpecialState(candidates, options = {}) {
    const list = Array.isArray(candidates) ? candidates.slice() : [];
    if (!list.length) return [];

    const selectedKeys = getCalcSpecialConditionKeys(options);
    const selectedSet = new Set(selectedKeys);
    const annotated = list.map((entry) => ({
      entry,
      requiredKeys: getEntryRequiredSpecialKeys(entry),
    }));
    const hasRequiredRows = annotated.some((item) => item.requiredKeys.length > 0);
    if (!hasRequiredRows) return list;

    const matchedRequired = annotated
      .filter((item) => item.requiredKeys.length > 0 && item.requiredKeys.some((key) => selectedSet.has(key)))
      .map((item) => item.entry);
    if (matchedRequired.length) return matchedRequired;

    const nonRequired = annotated
      .filter((item) => item.requiredKeys.length === 0)
      .map((item) => item.entry);
    if (!selectedKeys.length) {
      // No special condition selected: avoid install/drink/fuha-only rows.
      return nonRequired.length ? nonRequired : list;
    }
    // Special condition selected but no row requires that exact state:
    // fall back to baseline rows if they exist.
    return nonRequired.length ? nonRequired : list;
  }

  function resolveCalcStepEntry(stepToken, tokenMap, options = {}) {
    const step = getCalcStepCandidates(stepToken, tokenMap);
    const key = step.key;
    const wantsJump = step.wantsJump;
    let candidates = step.candidates;
    const runtimeAliasKey = resolveCalcTokenAliasForRuntimeState(key, tokenMap, options);
    if (runtimeAliasKey && runtimeAliasKey !== key) {
      const aliasStep = getCalcStepCandidates(runtimeAliasKey, tokenMap);
      if (aliasStep && Array.isArray(aliasStep.candidates) && aliasStep.candidates.length) {
        candidates = aliasStep.candidates.slice();
      }
    }
    if (!key || !candidates.length) return null;
    const preferCa = options && options.preferCa === true;
    const preferSa3 = options && options.preferSa3 === true;

    const jumpFiltered = candidates.filter((entry) => !!(entry && entry.is_jump) === wantsJump);
    if (jumpFiltered.length) candidates = jumpFiltered;

    if (preferCa) {
      const caFiltered = candidates.filter((entry) => isCalcCaEntry(entry));
      if (caFiltered.length) candidates = caFiltered;
    } else if (preferSa3) {
      const sa3Filtered = candidates.filter((entry) => isCalcSa3Entry(entry));
      if (sa3Filtered.length) {
        candidates = sa3Filtered;
      } else {
        const nonCa = candidates.filter((entry) => !isCalcCaEntry(entry));
        if (nonCa.length) candidates = nonCa;
      }
    }
    candidates = filterCalcCandidatesBySpecialState(candidates, options);
    if (!candidates.length) return null;

    const prevEntry = options && options.prevEntry && typeof options.prevEntry === 'object'
      ? options.prevEntry
      : null;
    const activeSpecialStateSet = options && options.activeSpecialStateSet instanceof Set
      ? options.activeSpecialStateSet
      : null;
    const focusActive = !!(activeSpecialStateSet && activeSpecialStateSet.has('focus'));
    const prevTokenKey = normalizeCalcTokenKey(options && options.prevTokenKey ? options.prevTokenKey : '');
    const nextTokenKey = normalizeCalcTokenKey(options && options.nextTokenKey ? options.nextTokenKey : '');
    const isRepeatedToken = !!prevTokenKey && prevTokenKey === key;
    const prevChainKey = getCalcEntryChainKey(prevEntry);
    if (!prevEntry && nextTokenKey && nextTokenKey === key && candidates.length > 1) {
      const nonTcHeadCandidates = candidates.filter((entry) => !isCalcTcFollowupEntry(entry));
      if (nonTcHeadCandidates.length === 1) return nonTcHeadCandidates[0];
      if (nonTcHeadCandidates.length > 1) candidates = nonTcHeadCandidates;
    }
    if (prevChainKey) {
      const tcChainMatches = candidates.filter((entry) =>
        isCalcTcFollowupTransition(prevEntry, entry, {
          currentStepToken: prevTokenKey,
          nextStepToken: key,
        })
        && (isSameCalcActionIdentity(prevEntry, entry)
          || (isCalcTcFollowupEntry(entry) && getCalcEntryChainKey(entry) === prevChainKey)));
      if (tcChainMatches.length) {
        const explicitTcMatches = tcChainMatches.filter((entry) => isCalcTcFollowupEntry(entry));
        candidates = explicitTcMatches.length ? explicitTcMatches : tcChainMatches;
      }
    }
    if (
      prevEntry
      && hasParentFollowupVariantMap(prevEntry)
      && candidates.length > 1
    ) {
      const followupMatches = candidates.filter((entry) => isCalcExplicitFollowupParentMatch(prevEntry, entry));
      if (followupMatches.length) {
        const childPreferred = followupMatches.filter((entry) => {
          if (!entry || typeof entry !== 'object') return false;
          if (entry === prevEntry) return false;
          if (isCalcTcFollowupEntry(entry)) return true;
          if (getFollowupParentNameCandidates(entry).length > 0) return true;
          return !hasParentFollowupVariantMap(entry);
        });
        if (childPreferred.length) {
          candidates = childPreferred;
        } else {
          candidates = followupMatches;
        }
      }
    }
    if (
      prevEntry
      && isRepeatedToken
      && prevChainKey
      && hasCalcTcLikeFollowupVariant(prevEntry)
      && !candidates.some((entry) => isCalcTcFollowupEntry(entry))
    ) {
      const crossModeTc = getCalcCrossModeTcCandidates(
        options && options.characterSlug ? options.characterSlug : '',
        options && options.mode ? options.mode : '',
        prevEntry,
        prevChainKey,
        key,
        tokenMap,
      );
      if (crossModeTc.length) candidates = crossModeTc;
    }
    if (candidates.length === 1) return candidates[0];
    if (prevEntry && candidates.length > 1) {
      const explicitParentCandidates = candidates.filter((entry) => isCalcExplicitFollowupParentMatch(prevEntry, entry));
      if (explicitParentCandidates.length === 1) {
        candidates = explicitParentCandidates;
      } else if (explicitParentCandidates.length > 1) {
        candidates = explicitParentCandidates;
      }
    }
    if (prevEntry && candidates.length > 1) {
      const namedFollowupCandidates = candidates.filter((entry) => isCalcNamedFollowupByName(prevEntry, entry));
      if (namedFollowupCandidates.length === 1) {
        candidates = namedFollowupCandidates;
      } else if (namedFollowupCandidates.length > 1) {
        const prevIsOd = isCalcOdEntry(prevEntry);
        const odMatched = namedFollowupCandidates.filter((entry) => isCalcOdEntry(entry) === prevIsOd);
        const odOpposite = namedFollowupCandidates.filter((entry) => isCalcOdEntry(entry) !== prevIsOd);
        if (odMatched.length && odOpposite.length) {
          candidates = odMatched;
        } else {
          candidates = namedFollowupCandidates;
        }
      }
    }
    if (!candidates.length) return null;
    if (candidates.length === 1) return candidates[0];

    const isCrouchToken = /^2(?:LP|MP|HP|LK|MK|HK|P|K|L|M|H|AUTO(?:L|M|H)?)?$/.test(key);
    const isStandingBasicToken = /^(?:LP|MP|HP|LK|MK|HK|P|K|L|M|H|AUTO(?:L|M|H)?|ANY)$/.test(key);
    const score = (entry) => {
      const name = String(entry && entry.move_name_jp ? entry.move_name_jp : '');
      const entryIsTcFollowup = isCalcTcFollowupEntry(entry);
      const entryHasFollowupMap = hasParentFollowupVariantMap(entry);
      const isTcFollowup = isCalcTcFollowupTransition(prevEntry, entry, {
        currentStepToken: prevTokenKey,
        nextStepToken: key,
      });
      const isRepeatedTokenFromPrev = !!prevEntry && !!prevTokenKey && prevTokenKey === key;
      let value = 0;
      if (!prevEntry) {
        // Starter step: prefer parent rows, avoid accidentally selecting child rows.
        if (entryHasFollowupMap) value += 24;
        if (entryIsTcFollowup) value -= 24;
      }
      if (wantsJump && /ジャンプ/.test(name)) value += 20;
      if (!wantsJump && /ジャンプ/.test(name)) value -= 8;
      if (isCrouchToken && /しゃがみ/.test(name)) value += 12;
      if (isCrouchToken && /立ち/.test(name)) value -= 4;
      if (isStandingBasicToken && /立ち/.test(name)) value += 10;
      if (isStandingBasicToken && /しゃがみ/.test(name)) value -= 4;
      if (isTcFollowup) {
        if (prevChainKey && getCalcEntryChainKey(entry) === prevChainKey) value += 16;
        else if (isRepeatedToken) value += 20;
        else value -= 4;
      }
      if (isRepeatedTokenFromPrev) {
        if (entryIsTcFollowup) value += 24;
        else value -= 12;
      }
      if (focusActive) {
        const requiredKeys = getEntryRequiredSpecialKeys(entry);
        if (requiredKeys.includes('focus')) value += 24;
        if (isCalcFocusConsumerEntry(entry)) value += 16;
      }
      if (prevEntry && !isTcFollowup && /(?:連撃|段目)/.test(name)) {
        value -= 3;
      }
      return value;
    };
    candidates.sort((a, b) => score(b) - score(a));
    return candidates[0];
  }

  function getFilteredCalcCandidates(stepToken, tokenMap, options = {}) {
    const step = getCalcStepCandidates(stepToken, tokenMap);
    const key = step.key;
    const wantsJump = step.wantsJump;
    let candidates = step.candidates;
    if (!key || !candidates.length) return [];
    const preferCa = options && options.preferCa === true;
    const preferSa3 = options && options.preferSa3 === true;

    const jumpFiltered = candidates.filter((entry) => !!(entry && entry.is_jump) === wantsJump);
    if (jumpFiltered.length) candidates = jumpFiltered;

    if (preferCa) {
      const caFiltered = candidates.filter((entry) => isCalcCaEntry(entry));
      if (caFiltered.length) candidates = caFiltered;
    } else if (preferSa3) {
      const sa3Filtered = candidates.filter((entry) => isCalcSa3Entry(entry));
      if (sa3Filtered.length) {
        candidates = sa3Filtered;
      } else {
        const nonCa = candidates.filter((entry) => !isCalcCaEntry(entry));
        if (nonCa.length) candidates = nonCa;
      }
    }
    candidates = filterCalcCandidatesBySpecialState(candidates, options);
    return Array.isArray(candidates) ? candidates.slice() : [];
  }

  function entryTriggersPoisonBloom(entry) {
    if (!entry || typeof entry !== 'object') return false;
    if (entry.triggers_poison_bloom_on_hit === true) return true;
    const note = String(entry.note || '');
    if (/毒破裂/.test(note) || /bloom/i.test(note)) return true;
    const name = String(entry.move_name_jp || '');
    return /bloom/i.test(name);
  }

  function getEntryPoisonBloomDamage(entry) {
    if (!entry || typeof entry !== 'object') return 0;
    const explicit = parseNumericText(entry.poison_bloom_damage);
    if (explicit != null && explicit > 0) return explicit;
    const note = String(entry.note || '');
    const match = note.match(/毒破裂時ダメージ\s*([0-9]+(?:\.[0-9]+)?)/);
    if (!match) return 0;
    const parsed = Number(match[1]);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }

  function isComboStartingPoisoned(combo) {
    const raw = String(combo && combo.special_condition ? combo.special_condition : '').trim();
    if (!raw) return false;
    const values = parseMultiValue(raw);
    const tokens = values.length ? values : [raw];
    return tokens.some((token) => {
      const label = String(token || '').trim();
      if (!label) return false;
      if (/毒/.test(label) || /poison/i.test(label)) return true;
      const key = SPECIAL_CONDITION_KEY_MAP.get(normalizeSpecialConditionLabel(label));
      return key === 'poison';
    });
  }

  function getAkiPoisonStepInfo(stepToken, tokenMap, options = {}) {
    const candidates = getFilteredCalcCandidates(stepToken, tokenMap, options);
    const entry = resolveCalcStepEntry(stepToken, tokenMap, options);
    const source = entry && typeof entry === 'object'
      ? [entry, ...candidates]
      : candidates;

    let applies = false;
    let blooms = false;
    let bloomDamage = 0;
    source.forEach((candidate) => {
      if (!candidate || typeof candidate !== 'object') return;
      if (candidate.applies_poison_on_hit === true) applies = true;
      if (entryTriggersPoisonBloom(candidate)) {
        blooms = true;
        bloomDamage = Math.max(bloomDamage, getEntryPoisonBloomDamage(candidate));
      }
    });
    return { entry, applies, blooms, bloomDamage };
  }

  function stepDealsDamage(entry) {
    if (!entry || typeof entry !== 'object') return false;
    const dmg = parseNumericText(entry.damage);
    return dmg != null && dmg > 0;
  }

  function shouldStepTriggerAkiBloom(stepInfo, poisonedBeforeStep) {
    if (!stepInfo || !stepInfo.blooms) return false;
    // Toxic bloom should only occur when the target is already poisoned
    // before this step resolves.
    return !!poisonedBeforeStep;
  }

  function stepHasPoisonCandidate(stepToken, tokenMap, options = {}) {
    const candidates = getFilteredCalcCandidates(stepToken, tokenMap, options);
    return candidates.some((entry) => entry && entry.applies_poison_on_hit === true);
  }

  function getAkiPoisonMoveOverride(stepToken) {
    const key = normalizeCalcTokenKey(stepToken);
    if (!key) return null;
    return AKI_POISON_MOVE_OVERRIDES[key] || null;
  }

  async function ensureComboCalcIndexLoaded() {
    if (comboCalcIndexData && typeof comboCalcIndexData === 'object') return comboCalcIndexData;
    if (comboCalcIndexPromise) return comboCalcIndexPromise;
    const isComboCalcIndexSupported = (data) => {
      if (!data || typeof data !== 'object') return false;
      const version = Number(data.version);
      return Number.isFinite(version) && version >= COMBO_CALC_INDEX_MIN_VERSION;
    };
    comboCalcIndexPromise = (async () => {
      let bundledFallback = null;
      try {
        const bundle = (typeof window !== 'undefined' && window.OFFLINE_DATA_BUNDLE && typeof window.OFFLINE_DATA_BUNDLE === 'object')
          ? window.OFFLINE_DATA_BUNDLE
          : null;
        if (bundle && Object.prototype.hasOwnProperty.call(bundle, COMBO_CALC_INDEX_PATH)) {
          const raw = bundle[COMBO_CALC_INDEX_PATH];
          const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (isComboCalcIndexSupported(parsed)) {
            comboCalcIndexData = parsed;
            return comboCalcIndexData;
          }
          if (parsed && typeof parsed === 'object') bundledFallback = parsed;
        }
        const res = await fetch(COMBO_CALC_INDEX_PATH, { cache: 'no-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (isComboCalcIndexSupported(data)) {
          comboCalcIndexData = data;
        } else if (isComboCalcIndexSupported(bundledFallback)) {
          comboCalcIndexData = bundledFallback;
        } else {
          comboCalcIndexData = null;
        }
      } catch (err) {
        console.warn('Failed to load combo calc index:', err);
        if (isComboCalcIndexSupported(bundledFallback)) {
          comboCalcIndexData = bundledFallback;
        } else {
          comboCalcIndexData = null;
        }
      }
      return comboCalcIndexData;
    })();
    return comboCalcIndexPromise;
  }

  function normalizeCounterTypeForCalc(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return '';
    const upper = raw.toUpperCase();
    if (upper === 'PC' || /PC/.test(raw) || /パニ/.test(raw) || /PUNISH/i.test(raw)) return 'PC';
    if (upper === 'C' || /カウンター/.test(raw) || /COUNTER/i.test(raw)) return 'C';
    return '';
  }

  function getCounterTypeDamageMask(combo) {
    const counter = normalizeCounterTypeForCalc(combo && combo.counter_type ? combo.counter_type : '');
    if (counter === 'C') return { normal: false, counter: true, punish: false };
    if (counter === 'PC') return { normal: false, counter: false, punish: true };
    return { normal: true, counter: true, punish: true };
  }

  function formatCalcTotal(total, resolvedHits, extraDamage = 0) {
    const base = Number.isFinite(total) ? total : 0;
    const extra = Number.isFinite(extraDamage) ? extraDamage : 0;
    const combined = base + extra;
    if ((!resolvedHits || resolvedHits <= 0) && extra <= 0) return '';
    if (!Number.isFinite(combined) || combined <= 0) return '';
    return formatNumberText(String(Math.round(combined)));
  }

  function clampScalingValue(value, minValue = COMBO_SCALING_DEFAULT_MIN) {
    if (!Number.isFinite(value)) return minValue;
    if (value < minValue) return minValue;
    if (value > 1) return 1;
    return value;
  }

  function quantizeComboScalingForHit(value) {
    if (!Number.isFinite(value)) return value;
    // SF6 combo scaling resolves in 1% buckets per hit.
    return Math.floor((value * 100) + 1e-9) / 100;
  }

  function parseMmdkScalingPercent(value) {
    const parsed = parseNumericText(value);
    if (parsed == null || parsed < 0) return null;
    if (parsed > 100) return 1;
    return parsed / 100;
  }

  function parseComboScaleRule(comboScaleText) {
    const source = String(comboScaleText || '').trim();
    if (!source) {
      return { initial: null, combo: null, immediate: null, multiplier: null };
    }
    if (comboScaleRuleCache.has(source)) return comboScaleRuleCache.get(source);

    const parseMaxPercent = (regex) => {
      let maxValue = null;
      let match = regex.exec(source);
      while (match) {
        const parsed = Number.parseFloat(match[1]);
        if (Number.isFinite(parsed)) {
          const normalized = Math.min(Math.max(parsed / 100, 0), 1);
          if (maxValue == null || normalized > maxValue) maxValue = normalized;
        }
        match = regex.exec(source);
      }
      return maxValue;
    };

    const rule = {
      initial: parseMaxPercent(/始動補正\s*([0-9]+(?:\.[0-9]+)?)\s*[%%]/gi),
      combo: parseMaxPercent(/コンボ補正\s*([0-9]+(?:\.[0-9]+)?)\s*[%%]/gi),
      immediate: parseMaxPercent(/即時補正\s*([0-9]+(?:\.[0-9]+)?)\s*[%%]/gi),
      multiplier: parseMaxPercent(/乗算補正\s*([0-9]+(?:\.[0-9]+)?)\s*[%%]/gi),
      minimum: parseMaxPercent(/(?:最低(?:保証)?補正|下限)\s*([0-9]+(?:\.[0-9]+)?)\s*[%%]/gi),
    };
    comboScaleRuleCache.set(source, rule);
    return rule;
  }

  function getEntryComboScaleRule(entry) {
    const baseRule = parseComboScaleRule(entry && entry.combo_scale ? entry.combo_scale : '');
    if (!entry || typeof entry !== 'object') return baseRule;

    const mmdkInitial = parseMmdkScalingPercent(entry.mmdk_scaling_start);
    const mmdkCombo = parseMmdkScalingPercent(entry.mmdk_scaling_combo);
    const mmdkImmediate = parseMmdkScalingPercent(entry.mmdk_scaling_inst);
    if (mmdkInitial == null && mmdkCombo == null && mmdkImmediate == null) return baseRule;

    return {
      initial: mmdkInitial != null ? mmdkInitial : baseRule.initial,
      combo: mmdkCombo != null ? mmdkCombo : baseRule.combo,
      immediate: mmdkImmediate != null ? mmdkImmediate : baseRule.immediate,
      multiplier: baseRule.multiplier,
      minimum: baseRule.minimum,
    };
  }

  function getEntryBaseDamageForCalc(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const frameDamage = parseNumericText(entry.damage);
    const inputTokenVariant = String(entry.input_token_variant || '').toLowerCase();
    const isModernVariant = inputTokenVariant === 'modern_short' || inputTokenVariant === 'modern_full';
    if (isModernVariant && frameDamage != null && frameDamage > 0) {
      // Modern rows in combo_calc_index already carry the correct shortcut/full-command damage.
      // Prefer explicit row damage to avoid re-deriving from MMDK and overcounting variants.
      return frameDamage;
    }
    const actionClass = getCalcEntryActionClass(entry);
    const sourceKey = String(entry.mmdk_source_key || entry.mmdk_action_name || '').toUpperCase();
    const hasFollowupMetrics = Array.isArray(entry.mmdk_hit_followup_source_keys)
      && entry.mmdk_hit_followup_source_keys.length > 0;
    const allowCombinedMetrics = !!(
      hasFollowupMetrics
      && (
        /_START/.test(sourceKey)
        || getCalcEntryActionClass(entry) === 'super'
      )
    );
    const mmdkCombinedDamage = allowCombinedMetrics
      ? parseNumericText(entry.mmdk_combined_damage_sum)
      : null;
    const mmdkDamage = parseNumericText(entry.mmdk_damage_sum);
    const mmdkEffectiveDamage = (
      mmdkCombinedDamage != null && mmdkCombinedDamage > 0
        ? mmdkCombinedDamage
        : mmdkDamage
    );
    const mmdkHitCount = parseNumericText(entry.mmdk_hit_count);
    const hasMultiHitMmdk = mmdkHitCount != null && mmdkHitCount >= 2;
    const mmdkHits = Array.isArray(entry.mmdk_hits) ? entry.mmdk_hits : [];
    const hasPerHitDamage = mmdkHits.some((hit) => {
      if (!hit || typeof hit !== 'object') return false;
      const hitDamage = parseNumericText(hit.damage);
      return hitDamage != null && hitDamage > 0;
    });
    const hasLargeFrameToMmdkGap = !!(
      frameDamage != null
      && frameDamage > 0
      && mmdkEffectiveDamage != null
      && mmdkEffectiveDamage > 0
      && frameDamage >= (mmdkEffectiveDamage * 2)
    );
    // Cinematic supers often expose only opener/partial payloads in MMDK.
    // Prefer FAT/frame total damage whenever MMDK total is lower.
    if (
      actionClass === 'super'
      && frameDamage != null
      && frameDamage > 0
      && mmdkEffectiveDamage != null
      && mmdkEffectiveDamage > 0
      && mmdkEffectiveDamage < frameDamage
    ) {
      return frameDamage;
    }
    // Some multi-hit rows expose partial mmdk_damage_sum (e.g. opener-only).
    // When per-hit damage data is unavailable and frame/FAT total is clearly larger,
    // prefer frame/FAT total to avoid undercounting.
    if (
      frameDamage != null
      && frameDamage > 0
      && hasMultiHitMmdk
      && !hasPerHitDamage
      && mmdkEffectiveDamage != null
      && mmdkEffectiveDamage > 0
      && mmdkEffectiveDamage < frameDamage
    ) {
      return frameDamage;
    }
    // Some entries expose only a partial per-hit value in MMDK while
    // frame/FAT damage contains the correct total resolved hit damage
    // (e.g. AKI chained followups such as 2MH-Any).
    if (
      hasLargeFrameToMmdkGap
      && (
        actionClass === 'special'
        || actionClass === 'super'
        || hasFollowupMetrics
        || hasMultiHitMmdk
      )
    ) {
      return frameDamage;
    }
    // MMDK-first: frame-table damage is fallback only.
    if (mmdkEffectiveDamage != null && mmdkEffectiveDamage > 0) return mmdkEffectiveDamage;
    return frameDamage;
  }

  function shouldApplyModernShortDamagePenalty(mode, entry) {
    if (mode !== 'modern') return false;
    if (!entry || typeof entry !== 'object') return false;
    if (String(entry.input_token_variant || '').toLowerCase() !== 'modern_short') return false;
    // When the row already provides explicit modern-short adjusted damage,
    // don't apply an additional 0.8 multiplier.
    const explicit = parseNumericText(entry.damage);
    return !(explicit != null && explicit > 0);
  }

  function resolveEntryAirHitVariantDamage(entry, mode) {
    if (!entry || typeof entry !== 'object') return null;
    const note = String(entry.note || '');
    if (!/空中ヒット時/.test(note)) return null;
    const match = note.match(/空中ヒット時[^。\n]*?ダメージ\s*([0-9]+(?:\.[0-9]+)?)/);
    if (!match) return null;
    const parsed = Number(match[1]);
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    const isModernShort = mode === 'modern'
      && String(entry.input_token_variant || '').toLowerCase() === 'modern_short';
    return isModernShort ? (parsed * MODERN_SHORT_DAMAGE_MULTIPLIER) : parsed;
  }

  function getEntryMmdkFirstHit(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const hits = Array.isArray(entry.mmdk_hits) ? entry.mmdk_hits : [];
    if (!hits.length) return null;

    let best = null;
    let bestStart = Number.POSITIVE_INFINITY;
    hits.forEach((hit) => {
      if (!hit || typeof hit !== 'object') return;
      const start = parseNumericText(hit.start_frame);
      if (start == null || start < 0) return;
      if (start < bestStart) {
        bestStart = start;
        best = hit;
      }
    });
    return best || hits[0];
  }

  function shouldUseExportedFirstActiveForSource(entry) {
    if (!entry || typeof entry !== 'object') return false;
    const source = String(entry.mmdk_source_key || entry.mmdk_action_name || '')
      .trim()
      .toUpperCase();
    // Cinematic supers can report late collision windows in mmdk_hits.
    // For these sources, avoid using mmdk hit start as first-active timing.
    return /^SAA_03_START(?:\(\d+\))?$/.test(source);
  }

  function resolveEntryFirstActiveFrame(entry) {
    if (!entry || typeof entry !== 'object') return 1;
    const exported = parseNumericText(entry.first_active_frame);
    const preferExportedTiming = shouldUseExportedFirstActiveForSource(entry);
    if (preferExportedTiming && exported != null && exported > 0) {
      return exported;
    }
    if (exported != null && exported > 0) return exported;
    const startup = parseFirstPositiveFrameCountFromText(entry.startup);
    const actionClass = getCalcEntryActionClass(entry);
    const firstMmdkHit = getEntryMmdkFirstHit(entry);
    if (!preferExportedTiming && firstMmdkHit && typeof firstMmdkHit === 'object') {
      const mmdkStart = parseNumericText(firstMmdkHit.start_frame);
      if (mmdkStart != null && mmdkStart > 0) {
        // Supers can include cinematic freeze where mmdk hit windows start very late.
        // Keep frame/FAT startup timing when available.
        if (
          actionClass === 'super'
          && startup != null
          && startup > 0
          && mmdkStart >= (startup + 20)
        ) {
          return startup;
        }
        return mmdkStart;
      }
    }
    if (startup != null && startup > 0) return startup;
    const active = parseFirstPositiveFrameCountFromText(entry.active);
    if (active != null && active > 0) return active;
    return 1;
  }

  function resolveEntryTotalFrames(entry, firstActiveFrame) {
    if (!entry || typeof entry !== 'object') return firstActiveFrame;
    const minTotal = Math.max(1, Number(firstActiveFrame) || 1);


    const exported = parseNumericText(entry.total_frames);
    if (exported != null && exported > 0) {
      // For projectile-proxy entries (e.g. AKI SA2), the CSV total_frames is the base-move
      // total (startup + recovery = 7 + 65 = 72) and does not account for the projectile's
      // travel and hit windows. Use max(exported, lastHitEnd + recovery) so the meter
      // shows the full projectile phase rather than cutting off too early.
      if (entry.mmdk_projectile_proxy) {
        const projHits = Array.isArray(entry.mmdk_hits) ? entry.mmdk_hits : [];
        let lastProjHitEnd = 0;
        projHits.forEach((h) => {
          const end = parseNumericText(h && h.end_frame);
          if (end != null && end > lastProjHitEnd) lastProjHitEnd = end;
        });
        if (lastProjHitEnd > exported) {
          const projRecoveryText = String(entry.recovery || '');
          const projRecovery = parseFirstPositiveFrameCountFromText(projRecoveryText);
          const recoveryFrames = (projRecovery != null && projRecovery > 0) ? projRecovery : 65;
          return Math.max(minTotal, lastProjHitEnd + recoveryFrames);
        }
      }
      return Math.max(minTotal, exported);
    }
    const runtimePostSelf = parseNumericText(entry.rt_post_frames_self_median);
    if (runtimePostSelf != null && runtimePostSelf > 0) {
      const safeFirstActive = firstActiveFrame != null && firstActiveFrame > 0 ? firstActiveFrame : 1;
      const runtimeTotal = safeFirstActive + Math.round(runtimePostSelf) - 1;
      return Math.max(minTotal, runtimeTotal);
    }
    // Projectile-proxy entries (e.g. AKI SA2 214214M): the base action has no total_frames
    // or recovery text because active = ※ (projectile-variable). The standard startup+recovery
    // formula would collapse the meter to ~7 frames, losing the long travel phase entirely.
    // Instead, compute total = lastHitEnd + recovery, where recovery comes from the entry text
    // if populated (future-proof) or falls back to 65 (AKI SA2 recovery from frame CSV).
    if (entry.mmdk_projectile_proxy) {
      const projHits = Array.isArray(entry.mmdk_hits) ? entry.mmdk_hits : [];
      let lastProjHitEnd = 0;
      projHits.forEach((h) => {
        const end = parseNumericText(h && h.end_frame);
        if (end != null && end > lastProjHitEnd) lastProjHitEnd = end;
      });
      if (lastProjHitEnd > 0) {
        const projRecoveryText = String(entry.recovery || '');
        const projRecovery = parseFirstPositiveFrameCountFromText(projRecoveryText);
        // 65 = SA2 紫煙裂爪 recovery (frame CSV); used only when entry.recovery is blank.
        const recoveryFrames = (projRecovery != null && projRecovery > 0) ? projRecovery : 65;
        return Math.max(minTotal, lastProjHitEnd + recoveryFrames);
      }
    }
    const recoveryText = String(entry.recovery || '');
    const startup = parseFirstPositiveFrameCountFromText(entry.startup);
    const recovery = parseFirstPositiveFrameCountFromText(recoveryText);
    if (recovery != null && /全体/.test(recoveryText)) return Math.max(minTotal, recovery);
    if (startup != null && recovery != null) return Math.max(minTotal, startup + recovery);
    if (recovery != null) return Math.max(minTotal, recovery);
    if (startup != null) {
      const hits = Array.isArray(entry.mmdk_hits) ? entry.mmdk_hits : [];
      if (hits.length) {
        let totalHitFrames = 0;
        hits.forEach((hit) => {
          if (!hit || typeof hit !== 'object') return;
          const start = parseNumericText(hit.start_frame);
          const end = parseNumericText(hit.end_frame);
          if (start == null || end == null || end < start) return;
          totalHitFrames += Math.max(1, end - start + 1);
        });
        if (totalHitFrames > 0) return Math.max(minTotal, startup + totalHitFrames);
      }
      return Math.max(minTotal, startup);
    }
    return minTotal;
  }

  function resolveEntryOpponentRecoveryFrames(entry, totalFrames, firstActiveFrame) {
    if (!entry || typeof entry !== 'object') return totalFrames;
    const safeFirstActive = firstActiveFrame != null && firstActiveFrame > 0 ? firstActiveFrame : null;
    const remainingAfterHit = (
      safeFirstActive != null
      && totalFrames != null
      && totalFrames > 0
    )
      ? Math.max(0, totalFrames - safeFirstActive + 1)
      : null;

    const exported = parseNumericText(entry.opponent_recovery_frame);
    if (exported != null && exported > 0) return exported;
    const runtimePostOpp = parseNumericText(entry.rt_post_frames_opp_median);
    if (runtimePostOpp != null && runtimePostOpp > 0) {
      if (safeFirstActive != null) {
        return Math.max(1, Math.round(runtimePostOpp) + safeFirstActive - 1);
      }
      return Math.max(1, Math.round(runtimePostOpp));
    }

    const onHit = parseFirstSignedNumberFromText(entry.on_hit);
    if (onHit != null && remainingAfterHit != null) {
      const derived = remainingAfterHit + onHit;
      return derived > 0 ? derived : remainingAfterHit;
    }

    const mmdkOnHitAdv = parseNumericText(entry.mmdk_on_hit_adv);
    if (mmdkOnHitAdv != null && mmdkOnHitAdv > 0) {
      if (remainingAfterHit != null && remainingAfterHit > 0) {
        const derived = remainingAfterHit + mmdkOnHitAdv;
        if (derived > 0) return derived;
      }
      return mmdkOnHitAdv;
    }

    const mmdkHitstun = parseNumericText(entry.mmdk_hitstun_first);
    if (mmdkHitstun != null && mmdkHitstun > 0) {
      const start = firstActiveFrame != null && firstActiveFrame > 0 ? firstActiveFrame : 1;
      const inclusive = entry.mmdk_hitstun_inclusive === true;
      if (inclusive && remainingAfterHit != null && remainingAfterHit > 0) {
        const mmdkOnHit = start + mmdkHitstun;
        const derivedFromKdAdv = remainingAfterHit + mmdkOnHit;
        if (derivedFromKdAdv > 0) return derivedFromKdAdv;
      }
      return mmdkHitstun;
    }
    if (remainingAfterHit != null) return remainingAfterHit;
    if (totalFrames == null || totalFrames <= 0) return null;
    if (onHit == null) return totalFrames;
    const fallback = totalFrames + onHit;
    return fallback > 0 ? fallback : totalFrames;
  }

  function parseActiveFrameCountFromText(raw) {
    const text = String(raw == null ? '' : raw).trim();
    if (!text || hasFrameFootnoteAsterisk(text)) return null;

    const windows = parseActiveFrameWindowsFromText(text);
    if (windows.length) {
      const total = windows.reduce((sum, range) => sum + Math.max(1, range.end - range.start + 1), 0);
      return total > 0 ? total : null;
    }

    const parts = text
      .split(/[,+/]/)
      .map((part) => String(part || '').trim())
      .filter(Boolean);

    const source = parts.length ? parts : [text];
    let total = 0;
    let matched = false;
    source.forEach((part) => {
      const range = part.match(/(\d+)\s*-\s*(\d+)/);
      if (range) {
        const start = Number(range[1]);
        const end = Number(range[2]);
        if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
          total += Math.max(1, end - start + 1);
          matched = true;
        }
        return;
      }
      const single = parseNumericText(part);
      if (single != null && single > 0) {
        total += single;
        matched = true;
      }
    });

    if (!matched || total <= 0) return null;
    return total;
  }

  function resolveEntryActiveWindows(entry, firstActiveFrame, totalFrames, activeFramesHint) {
    const total = Math.max(1, Number(totalFrames) || 1);
    const fromText = parseActiveFrameWindowsFromText(entry && entry.active);
    const normalizeWindows = (source) => {
      if (!Array.isArray(source) || !source.length) return [];
      const out = [];
      source.forEach((item) => {
        if (!item || typeof item !== 'object') return;
        const start = Math.max(1, Number(item.start) || 0);
        const end = Math.min(total, Math.max(start, Number(item.end) || start));
        if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return;
        out.push({ start, end });
      });
      out.sort((a, b) => (a.start - b.start) || (a.end - b.end));
      return out;
    };
    const mergeFollowupWindows = (baseWindows) => {
      if (!entry || typeof entry !== 'object') return Array.isArray(baseWindows) ? baseWindows : [];
      const sourceKey = String(entry.mmdk_source_key || entry.mmdk_action_name || '')
        .toUpperCase()
        .replace(/\s+/g, '');
      const followupTemplates = FRAME_METER_FOLLOWUP_ACTIVE_WINDOW_BY_SOURCE_KEY[sourceKey];
      if (!Array.isArray(followupTemplates) || !followupTemplates.length) {
        return Array.isArray(baseWindows) ? baseWindows : [];
      }
      const followupSources = Array.isArray(entry.mmdk_hit_followup_source_keys)
        ? entry.mmdk_hit_followup_source_keys.filter(Boolean)
        : [];
      const followupHitCount = parseNumericText(entry.mmdk_hit_followup_hit_count);
      const combinedHitCount = parseNumericText(entry.mmdk_combined_hit_count);
      const baseHitCount = parseNumericText(entry.mmdk_hit_count);
      const hasFollowupSignals = followupSources.length > 0
        && (
          (followupHitCount != null && followupHitCount > 0)
          || (combinedHitCount != null && baseHitCount != null && combinedHitCount > baseHitCount)
        );
      if (!hasFollowupSignals) return Array.isArray(baseWindows) ? baseWindows : [];
      const followupWindows = normalizeWindows(followupTemplates);
      if (!followupWindows.length) return Array.isArray(baseWindows) ? baseWindows : [];
      return normalizeWindows([...(Array.isArray(baseWindows) ? baseWindows : []), ...followupWindows]);
    };

    const hits = Array.isArray(entry && entry.mmdk_hits) ? entry.mmdk_hits : [];
    let normalizedHitWindows = [];
    if (hits.length) {
      const windows = hits
        .map((hit) => ({
          start: parseNumericText(hit && hit.start_frame),
          end: parseNumericText(hit && hit.end_frame),
        }))
        .filter((range) => (
          range.start != null
          && range.end != null
          && range.start > 0
          && range.end >= range.start
        ));
      normalizedHitWindows = normalizeWindows(windows);

      if (normalizedHitWindows.length) {
        const exportedFirstActive = Math.max(1, Number(firstActiveFrame) || 1);
        const observedFirstActive = Math.max(1, Number(normalizedHitWindows[0] && normalizedHitWindows[0].start) || 1);
        const shift = observedFirstActive - exportedFirstActive;
        const hasLargeOffset = shift >= 20;
        // Data-driven alignment: if hits start much later than the resolved first-active,
        // shift hit windows to preserve frame-table startup without source-specific overrides.
        if (hasLargeOffset) {
          normalizedHitWindows = normalizeWindows(normalizedHitWindows.map((window) => ({
            start: Number(window.start) - shift,
            end: Number(window.end) - shift,
          })));
        }
      }
    }

    if (fromText.length) {
      const normalizedTextWindows = normalizeWindows(fromText);
      // Global multi-hit rule:
      // if mmdk exposes more hit windows than frame-table text, prefer mmdk windows
      // so cancel timing uses the last actual hit window instead of the first.
      if (normalizedHitWindows.length > normalizedTextWindows.length) {
        return mergeFollowupWindows(normalizedHitWindows);
      }
      return mergeFollowupWindows(normalizedTextWindows);
    }

    if (normalizedHitWindows.length) return mergeFollowupWindows(normalizedHitWindows);

    const first = Math.max(1, Number(firstActiveFrame) || 1);
    const active = Math.max(1, Number(activeFramesHint) || 1);
    const end = Math.min(total, first + active - 1);
    return mergeFollowupWindows([{ start: first, end }]);
  }

  function resolveEntryActiveFrames(entry, firstActiveFrame, totalFrames) {
    if (!entry || typeof entry !== 'object') return null;
    const fromText = parseActiveFrameCountFromText(entry.active);
    if (fromText != null && fromText > 0) return fromText;

    // Projectile-proxy entries: active span = launch frame → last projectile hit (inclusive).
    // This is the "total - startup - recovery" model from PsychoDrive: the entire window from
    // when the character fires (firstActiveFrame) to the last hit landing is treated as active,
    // preserving the long travel phase instead of only summing individual hit-box durations.
    if (entry.mmdk_projectile_proxy) {
      const projHits = Array.isArray(entry.mmdk_hits) ? entry.mmdk_hits : [];
      let lastProjHitEnd = 0;
      projHits.forEach((h) => {
        const end = parseNumericText(h && h.end_frame);
        if (end != null && end > lastProjHitEnd) lastProjHitEnd = end;
      });
      const safeFirstActive = (firstActiveFrame != null && firstActiveFrame > 0) ? firstActiveFrame : 1;
      if (lastProjHitEnd >= safeFirstActive) {
        return lastProjHitEnd - safeFirstActive + 1;
      }
    }

    const hits = Array.isArray(entry.mmdk_hits) ? entry.mmdk_hits : [];
    if (hits.length) {
      let totalHitFrames = 0;
      hits.forEach((hit) => {
        if (!hit || typeof hit !== 'object') return;
        const start = parseNumericText(hit.start_frame);
        const end = parseNumericText(hit.end_frame);
        if (start == null || end == null || end < start) return;
        totalHitFrames += Math.max(1, end - start + 1);
      });
      if (totalHitFrames > 0) return totalHitFrames;
    }

    if (fromText != null && fromText > 0) return fromText;

    if (totalFrames != null && firstActiveFrame != null) {
      const startup = Math.max(0, firstActiveFrame - 1);
      const rest = Math.max(1, totalFrames - startup);
      return rest;
    }
    return null;
  }

  function entryHasUsableActiveData(entry) {
    if (!entry || typeof entry !== 'object') return false;
    const hits = Array.isArray(entry.mmdk_hits) ? entry.mmdk_hits : [];
    const hasHitData = hits.some((hit) => {
      if (!hit || typeof hit !== 'object') return false;
      const start = parseNumericText(hit.start_frame);
      const end = parseNumericText(hit.end_frame);
      return start != null && end != null && start > 0 && end >= start;
    });
    if (hasHitData) return true;
    const fromText = parseActiveFrameCountFromText(entry.active);
    if (fromText != null && fromText > 0) return true;
    const exportedFirst = parseNumericText(entry.first_active_frame);
    return exportedFirst != null && exportedFirst > 0;
  }

  function getEntryMinScaling(entry, rule = null) {
    const name = String(entry && entry.move_name_jp ? entry.move_name_jp : '');
    if (!name) return COMBO_SCALING_DEFAULT_MIN;
    let min = COMBO_SCALING_DEFAULT_MIN;
    if (isCalcCaEntry(entry) || isCalcSa3Entry(entry)) min = SA3_CA_MIN_SCALING;
    else if (/SA2|SA2/i.test(name)) min = SA2_MIN_SCALING;
    else if (/SA1|SA1/i.test(name)) min = SA1_MIN_SCALING;
    const ruleMinimum = (rule && Number.isFinite(rule.minimum))
      ? Number(rule.minimum)
      : null;
    if (ruleMinimum != null && ruleMinimum > 0) min = Math.max(min, ruleMinimum);
    return min;
  }

  function computeScaledDamageVariant(steps, tokenMap, options = {}) {
    const preferCa = options && options.preferCa === true;
    const combo = options && options.combo && typeof options.combo === 'object' ? options.combo : null;
    const characterSlug = resolveCharacterSlug(options && options.characterSlug ? options.characterSlug : getComboCalcCharacterSlug());
    const mode = canonicalControlMode(options && options.mode
      ? options.mode
      : (combo ? getComboCalcMode(combo) : state.controlMode || 'classic'));
    const activeSpecialStateSet = createCalcRuntimeSpecialState({
      ...(combo ? { combo } : {}),
      ...(options && Array.isArray(options.specialConditionKeys)
        ? { specialConditionKeys: options.specialConditionKeys }
        : {}),
    });
    const firstHitMultiplierRaw = options && Number.isFinite(options.firstHitMultiplier)
      ? Number(options.firstHitMultiplier)
      : 1;
    const firstHitMultiplier = firstHitMultiplierRaw > 0 ? firstHitMultiplierRaw : 1;
    const trace = options && Array.isArray(options.trace) ? options.trace : null;

    let total = 0;
    let hits = 0;
    const initialComboScaling = (options && Number.isFinite(options.initialComboScaling) && options.initialComboScaling > 0)
      ? Math.min(options.initialComboScaling, 1)
      : 1;
    let comboScaling = initialComboScaling;
    let comboScalingStepPenalty = COMBO_SCALING_STEP_PENALTY;
    let firstDamagingHitConsumed = false;
    let appliesPoisonOnHit = false;
    let bloomResolved = false;
    let driveRushMultiplierApplied = false;
    let prevEntryForChain = null;

    steps.forEach((stepToken, idx) => {
      const isLastStep = idx === steps.length - 1;
      let entry = resolveCalcStepEntry(stepToken, tokenMap, {
        ...(preferCa ? { preferCa: true } : { preferSa3: true }),
        ...(combo ? { combo } : {}),
        ...(characterSlug ? { characterSlug } : {}),
        ...(mode ? { mode } : {}),
        activeSpecialStateSet,
        prevEntry: prevEntryForChain,
        prevTokenKey: idx > 0 ? steps[idx - 1] : '',
        nextTokenKey: idx < steps.length - 1 ? steps[idx + 1] : '',
      });
      if (!entry) {
        if (trace) {
          trace.push({
            stepToken,
            resolved: false,
          });
        }
        if (isLastStep && stepHasPoisonCandidate(
          stepToken,
          tokenMap,
          preferCa
            ? { preferCa: true, ...(combo ? { combo } : {}) }
            : { preferSa3: true, ...(combo ? { combo } : {}) },
        )) {
          appliesPoisonOnHit = true;
        }
        prevEntryForChain = null;
        return;
      }
      const poisonedBeforeStep = activeSpecialStateSet.has('poison');
      const bloomsThisStep = poisonedBeforeStep && entryTriggersPoisonBloom(entry);
      const bloomDamageThisStep = bloomsThisStep ? getEntryPoisonBloomDamage(entry) : 0;
      if (entry.applies_poison_on_hit === true) {
        appliesPoisonOnHit = true;
      } else if (isLastStep && stepHasPoisonCandidate(
        stepToken,
        tokenMap,
        preferCa
          ? { preferCa: true, ...(combo ? { combo } : {}) }
          : { preferSa3: true, ...(combo ? { combo } : {}) },
      )) {
        appliesPoisonOnHit = true;
      }
      gainCalcRuntimeSpecialStateWithEntry(activeSpecialStateSet, entry);
      consumeCalcRuntimeSpecialStateWithEntry(activeSpecialStateSet, entry);

      let rule = getEntryComboScaleRule(entry);
      const baseDamage = getEntryBaseDamageForCalc(entry);

      if (baseDamage != null && baseDamage > 0) {
        const hitIndex = hits + 1;
        let scalingBeforeHit = comboScaling;
        if (hitIndex > 2) {
          scalingBeforeHit = clampScalingValue(
            scalingBeforeHit - comboScalingStepPenalty,
            COMBO_SCALING_DEFAULT_MIN,
          );
        }
        if (hitIndex > 1 && rule.immediate != null) {
          scalingBeforeHit = clampScalingValue(
            scalingBeforeHit - rule.immediate,
            COMBO_SCALING_DEFAULT_MIN,
          );
        }

        let effectiveBase = baseDamage;
        const airHitVariantDamage = resolveEntryAirHitVariantDamage(entry, mode);
        const usedAirHitVariant = !!(airHitVariantDamage != null && airHitVariantDamage > 0 && hitIndex > 1);
        if (usedAirHitVariant) {
          effectiveBase = airHitVariantDamage;
        }
        if (bloomsThisStep && bloomDamageThisStep > 0) {
          effectiveBase = bloomDamageThisStep;
          bloomResolved = true;
        }
        if (!usedAirHitVariant && shouldApplyModernShortDamagePenalty(mode, entry)) {
          effectiveBase *= MODERN_SHORT_DAMAGE_MULTIPLIER;
        }
        const scalingForHit = usedAirHitVariant
          ? scalingBeforeHit
          : quantizeComboScalingForHit(scalingBeforeHit);
        const minScalingForHit = getEntryMinScaling(entry, rule);
        const appliedScaling = clampScalingValue(scalingForHit, minScalingForHit);
        let hitBase = effectiveBase;
        if (!firstDamagingHitConsumed) {
          firstDamagingHitConsumed = true;
          hitBase *= firstHitMultiplier;
        }
        const added = hitBase * appliedScaling;
        total += added;
        hits += 1;
        if (trace) {
          trace.push({
            stepToken,
            resolved: true,
            hitIndex,
            sourceKey: String(entry.mmdk_source_key || entry.mmdk_action_name || ''),
            moveName: String(entry.move_name_jp || entry.move_name_en || entry.move_name || ''),
            baseDamage,
            effectiveBase: hitBase,
            airHitVariantDamage: usedAirHitVariant ? airHitVariantDamage : null,
            comboScalingBeforeStep: comboScaling,
            scalingBeforeHit,
            scalingForHit,
            appliedScaling,
            bloomsThisStep,
            bloomDamageThisStep,
            added,
            totalAfter: total,
          });
        }

        let nextScaling = scalingBeforeHit;
        if (hitIndex === 1 && rule.initial != null) {
          nextScaling = Math.min(nextScaling, 1 - rule.initial);
        }
        if (hitIndex > 1 && rule.combo != null) {
          nextScaling = Math.min(nextScaling, 1 - rule.combo);
        }
        if (rule.multiplier != null) {
          nextScaling *= (1 - rule.multiplier);
          comboScalingStepPenalty *= (1 - rule.multiplier);
        }
        comboScaling = clampScalingValue(nextScaling, COMBO_SCALING_DEFAULT_MIN);
        prevEntryForChain = entry;
        return;
      }

      // Some utility steps (e.g. Drive Rush) have 0 damage but still alter subsequent scaling.
      if (rule.multiplier != null) {
        const sourceKey = String(entry.mmdk_source_key || entry.mmdk_action_name || '').toUpperCase();
        const isDriveRushMultiplier = isDriveRushSourceKey(sourceKey);
        if (isDriveRushMultiplier && driveRushMultiplierApplied) {
          if (trace) {
            trace.push({
              stepToken,
              resolved: true,
              hitIndex: hits,
              sourceKey: String(entry.mmdk_source_key || entry.mmdk_action_name || ''),
              moveName: String(entry.move_name_jp || entry.move_name_en || entry.move_name || ''),
              baseDamage: 0,
              comboScalingBeforeStep: comboScaling,
              multiplier: rule.multiplier,
              comboScalingAfterStep: comboScaling,
              utilityStep: true,
              multiplierSkipped: 'drive_rush_already_applied',
            });
          }
          prevEntryForChain = entry;
          return;
        }
        const prevScaling = comboScaling;
        const scaled = comboScaling * (1 - rule.multiplier);
        comboScaling = clampScalingValue(
          scaled,
          COMBO_SCALING_DEFAULT_MIN,
        );
        comboScalingStepPenalty *= (1 - rule.multiplier);
        if (isDriveRushMultiplier) driveRushMultiplierApplied = true;
        if (trace) {
          trace.push({
            stepToken,
            resolved: true,
            hitIndex: hits,
            sourceKey: String(entry.mmdk_source_key || entry.mmdk_action_name || ''),
            moveName: String(entry.move_name_jp || entry.move_name_en || entry.move_name || ''),
            baseDamage: 0,
            comboScalingBeforeStep: prevScaling,
            multiplier: rule.multiplier,
            stepPenaltyAfterStep: comboScalingStepPenalty,
            comboScalingAfterStep: comboScaling,
            utilityStep: true,
          });
        }
      }
      prevEntryForChain = entry;
    });

    return { total, hits, appliesPoisonOnHit, bloomResolved };
  }

  function computeAkiPoisonDotBonus(combo, options = {}) {
    if (!isAkiPoisonDotToggleSupported()) return 0;

    const parseEntryFirstActiveFrame = (entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const resolved = resolveEntryFirstActiveFrame(entry);
      return resolved != null && resolved > 0 ? resolved : null;
    };

    const parseEntryTotalFrames = (entry, firstActiveFrame) => {
      return resolveEntryTotalFrames(entry, firstActiveFrame);
    };

    const parseEntryOpponentRecoveryFrame = (entry, totalFrames, firstActiveFrame) => {
      if (!entry || typeof entry !== 'object') return totalFrames;
      const safeFirstActive = firstActiveFrame != null && firstActiveFrame > 0 ? firstActiveFrame : null;
      const remainingAfterHit = (
        safeFirstActive != null
        && totalFrames != null
        && totalFrames > 0
      )
        ? Math.max(0, totalFrames - safeFirstActive + 1)
        : null;

      const exported = parseNumericText(entry.opponent_recovery_frame);
      if (exported != null && exported > 0) return exported;
      const runtimePostOpp = parseNumericText(entry.rt_post_frames_opp_median);
      if (runtimePostOpp != null && runtimePostOpp > 0) {
        if (safeFirstActive != null) {
          return Math.max(1, Math.round(runtimePostOpp) + safeFirstActive - 1);
        }
        return Math.max(1, Math.round(runtimePostOpp));
      }

      const onHit = parseFirstSignedNumberFromText(entry.on_hit);
      if (onHit != null && remainingAfterHit != null) {
        const derived = remainingAfterHit + onHit;
        return derived > 0 ? derived : remainingAfterHit;
      }

      const mmdkOnHitAdv = parseNumericText(entry.mmdk_on_hit_adv);
      if (mmdkOnHitAdv != null && mmdkOnHitAdv > 0) {
        if (remainingAfterHit != null && remainingAfterHit > 0) {
          const derived = remainingAfterHit + mmdkOnHitAdv;
          if (derived > 0) return derived;
        }
        return mmdkOnHitAdv;
      }

      const mmdkHitstun = parseNumericText(entry.mmdk_hitstun_first);
      if (mmdkHitstun != null && mmdkHitstun > 0) {
        const start = firstActiveFrame != null && firstActiveFrame > 0 ? firstActiveFrame : 1;
        const inclusive = entry.mmdk_hitstun_inclusive === true;
        if (inclusive && remainingAfterHit != null && remainingAfterHit > 0) {
          const mmdkOnHit = start + mmdkHitstun;
          const derivedFromKdAdv = remainingAfterHit + mmdkOnHit;
          if (derivedFromKdAdv > 0) return derivedFromKdAdv;
        }
        return mmdkHitstun;
      }
      if (remainingAfterHit != null) return remainingAfterHit;
      if (totalFrames == null || totalFrames <= 0) return null;
      if (onHit == null) return totalFrames;
      const fallback = totalFrames + onHit;
      return fallback > 0 ? fallback : totalFrames;
    };

    const getMoveOverrideNumber = (stepToken, key) => {
      const override = getAkiPoisonMoveOverride(stepToken);
      if (!override || typeof override !== 'object') return null;
      const parsed = parseNumericText(override[key]);
      return parsed != null && parsed >= 0 ? parsed : null;
    };

    const preferCa = options && options.preferCa === true;
    const preferSa3 = options && options.preferSa3 === true;
    const tokenMap = options && options.tokenMap;
    const steps = options && Array.isArray(options.steps)
      ? options.steps
      : [];
    if (!tokenMap || !steps.length) return 0;
    const resolveOptions = {
      ...(preferCa ? { preferCa: true } : (preferSa3 ? { preferSa3: true } : {})),
      combo,
    };
    const activeSpecialStateSet = createCalcRuntimeSpecialState({ combo });

    const startedPoisoned = isComboStartingPoisoned(combo);
    let elapsed = 0;
    let poisoned = startedPoisoned;
    let poisonResumeFrame = startedPoisoned ? 0 : null;
    let poisonDotFrames = 0;
    let sawPoisonContext = startedPoisoned;
    let lastOpponentRecoveryRelative = null;
    let lastStepToken = '';
    let lastPoisonApplyStepToken = '';
    let sawDamagingHit = false;
    let prevEntryForChain = null;
    let prevStepToken = '';

    steps.forEach((stepToken, idx) => {
      const stepInfo = getAkiPoisonStepInfo(stepToken, tokenMap, {
        ...resolveOptions,
        activeSpecialStateSet,
        prevEntry: prevEntryForChain,
        prevTokenKey: idx > 0 ? steps[idx - 1] : '',
        nextTokenKey: idx < steps.length - 1 ? steps[idx + 1] : '',
      });
      const entry = stepInfo.entry;
      if (!entry) {
        prevEntryForChain = null;
        return;
      }
      gainCalcRuntimeSpecialStateWithEntry(activeSpecialStateSet, entry);
      consumeCalcRuntimeSpecialStateWithEntry(activeSpecialStateSet, entry);

      const firstActiveRelativeRaw = parseEntryFirstActiveFrame(entry);
      const firstActiveRelative = firstActiveRelativeRaw != null && firstActiveRelativeRaw > 0
        ? firstActiveRelativeRaw
        : 1;
      const firstActiveAbsolute = elapsed + firstActiveRelative - 1;

      const totalFrames = parseEntryTotalFrames(entry, firstActiveRelative);
      const safeTotalFrames = totalFrames != null && totalFrames > 0 ? totalFrames : firstActiveRelative;
      const opponentRecoveryRelativeRaw = parseEntryOpponentRecoveryFrame(entry, safeTotalFrames, firstActiveRelative);
      const opponentRecoveryRelative = opponentRecoveryRelativeRaw != null && opponentRecoveryRelativeRaw > 0
        ? opponentRecoveryRelativeRaw
        : safeTotalFrames;
      lastOpponentRecoveryRelative = opponentRecoveryRelative;
      lastStepToken = stepToken;

      const poisonedBeforeStep = poisoned;
      const blooms = shouldStepTriggerAkiBloom(stepInfo, poisonedBeforeStep);
      if (poisonedBeforeStep && poisonResumeFrame != null) {
        const prevGapOverride = getMoveOverrideNumber(prevStepToken, 'flat_bonus');
        const gapFrames = prevGapOverride != null
          ? prevGapOverride
          : Math.max(0, firstActiveAbsolute - poisonResumeFrame);
        if (gapFrames > 0) {
          poisonDotFrames += gapFrames;
          sawPoisonContext = true;
        }
      }
      if (poisonedBeforeStep && blooms) {
        poisoned = false;
        poisonResumeFrame = null;
        sawPoisonContext = true;
      }

      if (stepInfo.applies) {
        const blockedBySameHitBloom = poisonedBeforeStep && blooms;
        if (!blockedBySameHitBloom) {
          poisoned = true;
          // DOT starts after the poison-application hit frame.
          poisonResumeFrame = firstActiveAbsolute + 1;
          lastPoisonApplyStepToken = stepToken;
          sawPoisonContext = true;
        }
      }

      // Poison does not tick during cinematic/attack playback; resume after the
      // move's full timeline when poison remains unresolved.
      if (poisoned && !blooms) {
        const resumeAfterStep = elapsed + Math.max(1, safeTotalFrames);
        if (poisonResumeFrame == null || resumeAfterStep > poisonResumeFrame) {
          poisonResumeFrame = resumeAfterStep;
        }
      }

      elapsed += Math.max(0, opponentRecoveryRelative || 0);
      if (stepDealsDamage(entry)) sawDamagingHit = true;
      prevEntryForChain = entry;
      prevStepToken = stepToken;
    });

    if (poisoned && poisonResumeFrame != null) {
      const overridePostRecovery = getMoveOverrideNumber(lastStepToken, 'post_combo_poison_recovery_frames');
      const recoveryFrames = overridePostRecovery != null
        ? overridePostRecovery
        : Math.max(0, Number(lastOpponentRecoveryRelative) || 0);
      const startupFramesOverride = getMoveOverrideNumber(lastPoisonApplyStepToken, 'post_combo_startup_frames');
      const startupFrames = startupFramesOverride != null
        ? startupFramesOverride
        : AKI_POISON_DOT_POST_COMBO_STARTUP_FRAMES;
      const tailFrames = Math.max(0, recoveryFrames) + Math.max(0, startupFrames || 0);
      if (tailFrames > 0) poisonDotFrames += tailFrames;
      sawPoisonContext = true;
    }

    const totalPoisonBonus = poisonDotFrames * AKI_POISON_DOT_DAMAGE_PER_FRAME;
    if (!sawPoisonContext || totalPoisonBonus <= 0) return 0;
    return totalPoisonBonus;
  }

  function computeAkiPoisonBloomBonus(combo, options = {}) {
    if (!isAkiPoisonDotToggleSupported()) return { bonus: 0, firstHitBonus: 0 };
    const preferCa = options && options.preferCa === true;
    const preferSa3 = options && options.preferSa3 === true;
    const tokenMap = options && options.tokenMap;
    const steps = options && Array.isArray(options.steps)
      ? options.steps
      : [];
    if (!tokenMap || !steps.length) return { bonus: 0, firstHitBonus: 0 };

    const resolveOptions = preferCa ? { preferCa: true } : (preferSa3 ? { preferSa3: true } : {});
    const activeSpecialStateSet = createCalcRuntimeSpecialState({ combo });
    let poisoned = isComboStartingPoisoned(combo);
    let bonus = 0;
    let firstHitBonus = 0;
    let sawDamagingHit = false;
    let prevEntryForChain = null;

    steps.forEach((stepToken, idx) => {
      const stepInfo = getAkiPoisonStepInfo(stepToken, tokenMap, {
        ...resolveOptions,
        activeSpecialStateSet,
        prevEntry: prevEntryForChain,
        prevTokenKey: idx > 0 ? steps[idx - 1] : '',
        nextTokenKey: idx < steps.length - 1 ? steps[idx + 1] : '',
      });
      const poisonedBeforeStep = poisoned;
      const blooms = shouldStepTriggerAkiBloom(stepInfo, poisonedBeforeStep);
      if (blooms && stepInfo.bloomDamage > 0) {
        let stepBloomBonus = stepInfo.bloomDamage * AKI_POISON_BLOOM_COMBO_MULTIPLIER;
        if (poisonedBeforeStep) {
          stepBloomBonus += stepInfo.bloomDamage * AKI_POISON_BLOOM_PREPOISON_EXTRA_MULTIPLIER;
          if (!sawDamagingHit) stepBloomBonus += AKI_POISON_BLOOM_FIRST_HIT_PREPOISON_BONUS;
        }
        bonus += stepBloomBonus;
        if (!sawDamagingHit) firstHitBonus += stepBloomBonus;
        poisoned = false;
      }
      if (stepInfo.applies) {
        const blockedByBloom = poisonedBeforeStep && blooms;
        if (!blockedByBloom) poisoned = true;
      }
      if (stepDealsDamage(stepInfo.entry)) sawDamagingHit = true;
      if (stepInfo.entry) gainCalcRuntimeSpecialStateWithEntry(activeSpecialStateSet, stepInfo.entry);
      if (stepInfo.entry) consumeCalcRuntimeSpecialStateWithEntry(activeSpecialStateSet, stepInfo.entry);
      prevEntryForChain = stepInfo.entry || null;
    });

    return { bonus, firstHitBonus };
  }

  function getSingleStepNonBloomPoisonHitTypeBonus(combo, steps, tokenMap, options = {}) {
    if (!Array.isArray(steps) || steps.length !== 1 || !tokenMap) {
      return { counter: 0, punish: 0 };
    }
    const override = getAkiPoisonMoveOverride(steps[0]);
    if (override && override.skip_single_step_hit_type_bonus === true) {
      return { counter: 0, punish: 0 };
    }
    const startedPoisoned = isComboStartingPoisoned(combo);
    const stepInfo = getAkiPoisonStepInfo(steps[0], tokenMap, options);
    const blooms = shouldStepTriggerAkiBloom(stepInfo, startedPoisoned);
    if (!stepInfo.applies || blooms) return { counter: 0, punish: 0 };
    const defaultBonus = startedPoisoned ? { counter: 2, punish: 4 } : { counter: 2, punish: 2 };
    if (override && typeof override === 'object') {
      const normalRecovery = parseNumericText(override.raw_recovery_frames);
      const counterRecovery = parseNumericText(override.raw_recovery_frames_counter);
      const punishRecovery = parseNumericText(override.raw_recovery_frames_punish);
      const counterExtra = parseNumericText(override.single_step_counter_extra_bonus);
      const punishExtra = parseNumericText(override.single_step_punish_extra_bonus);
      if (normalRecovery != null && (counterRecovery != null || punishRecovery != null)) {
        const counterDelta = (
          counterRecovery != null
            ? Math.max(0, counterRecovery - normalRecovery)
            : defaultBonus.counter
        ) + (counterExtra != null ? counterExtra : 0);
        const punishDelta = (
          punishRecovery != null
            ? Math.max(0, punishRecovery - normalRecovery)
            : defaultBonus.punish
        ) + (punishExtra != null ? punishExtra : 0);
        return {
          counter: counterDelta,
          punish: punishDelta,
        };
      }
    }
    return defaultBonus;
  }

  function getMultiStepAkiPoisonHitTypeBonus(combo, steps, tokenMap, options = {}) {
    if (!Array.isArray(steps) || steps.length < 2 || !tokenMap) {
      return { counter: 0, punish: 0 };
    }
    if (isComboStartingPoisoned(combo)) return { counter: 0, punish: 0 };

    const firstOverride = getAkiPoisonMoveOverride(steps[0]);
    if (!firstOverride || typeof firstOverride !== 'object') return { counter: 0, punish: 0 };
    const counterExtra = parseNumericText(firstOverride.single_step_counter_extra_bonus);
    const punishExtra = parseNumericText(firstOverride.single_step_punish_extra_bonus);
    if (counterExtra == null && punishExtra == null) return { counter: 0, punish: 0 };

    const activeSpecialStateSet = createCalcRuntimeSpecialState({ combo });
    const firstInfo = getAkiPoisonStepInfo(steps[0], tokenMap, {
      ...options,
      activeSpecialStateSet,
    });
    if (!firstInfo || !firstInfo.applies) return { counter: 0, punish: 0 };
    if (shouldStepTriggerAkiBloom(firstInfo, false)) return { counter: 0, punish: 0 };
    if (firstInfo.entry) gainCalcRuntimeSpecialStateWithEntry(activeSpecialStateSet, firstInfo.entry);
    if (firstInfo.entry) consumeCalcRuntimeSpecialStateWithEntry(activeSpecialStateSet, firstInfo.entry);

    let prevEntry = firstInfo.entry || null;
    let hasSa3OrCaFollowup = false;
    for (let idx = 1; idx < steps.length; idx += 1) {
      const info = getAkiPoisonStepInfo(steps[idx], tokenMap, {
        ...options,
        activeSpecialStateSet,
        prevEntry,
        prevTokenKey: steps[idx - 1] || '',
      });
      if (info && info.entry && (isCalcSa3Entry(info.entry) || isCalcCaEntry(info.entry))) {
        hasSa3OrCaFollowup = true;
      }
      if (info && info.entry) gainCalcRuntimeSpecialStateWithEntry(activeSpecialStateSet, info.entry);
      if (info && info.entry) consumeCalcRuntimeSpecialStateWithEntry(activeSpecialStateSet, info.entry);
      prevEntry = (info && info.entry) || null;
    }
    if (!hasSa3OrCaFollowup) return { counter: 0, punish: 0 };

    return {
      counter: counterExtra != null ? counterExtra : 0,
      punish: punishExtra != null ? punishExtra : 0,
    };
  }

  function getComboDamageStateMultiplier(character, combo) {
    const slug = resolveCharacterSlug(character || '');
    if (!slug || !combo || typeof combo !== 'object') return 1;
    const specialKeys = getCalcSpecialConditionKeys({ combo });
    if (!specialKeys.length) return 1;
    if (slug === 'kimberly' && specialKeys.includes('sa3')) {
      return KIMBERLY_SA3_INSTALL_DAMAGE_MULTIPLIER;
    }
    return 1;
  }

  function scaleComboDamageByState(value, multiplier) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || !Number.isFinite(multiplier) || multiplier <= 0) {
      return numeric;
    }
    if (Math.abs(multiplier - 1) < 0.000001) return numeric;
    return numeric * multiplier;
  }

  function cloneComboWithoutPoisonCondition(combo) {
    if (!combo || typeof combo !== 'object') return combo;
    const raw = String(combo.special_condition || '').trim();
    if (!raw) return combo;
    const values = parseMultiValue(raw);
    const source = values.length ? values : [raw];
    const kept = source.filter((token) => {
      const label = String(token || '').trim();
      if (!label) return false;
      const key = SPECIAL_CONDITION_KEY_MAP.get(normalizeSpecialConditionLabel(label));
      return key !== 'poison';
    });
    if (kept.length === source.length) return combo;
    return {
      ...combo,
      special_condition: kept.length ? kept.join('/') : '',
    };
  }

  function computeDamageTotalsFromCommand(combo) {
    const blank = {
      normal: '',
      counter: '',
      punish: '',
      jp: '',
      poison_normal: '',
      poison_counter: '',
      poison_punish: '',
      normal_ca: '',
      counter_ca: '',
      punish_ca: '',
      poison_normal_ca: '',
      poison_counter_ca: '',
      poison_punish_ca: '',
      hasSa3: false,
    };
    if (!combo || typeof combo !== 'object') return blank;
    if (!comboCalcIndexData || typeof comboCalcIndexData !== 'object') return blank;
    const character = getComboCalcCharacterSlug();
    if (!character) return blank;
    const mode = getComboCalcMode(combo);
    const tokenMap = comboCalcIndexData
      && comboCalcIndexData.characters
      && comboCalcIndexData.characters[character]
      && comboCalcIndexData.characters[character][mode];
    if (!tokenMap || typeof tokenMap !== 'object') return blank;

    const steps = commandToCalcStepTokens(combo.command || '');
    if (!steps.length) return blank;

    const stepMeta = steps.map((stepToken) => ({
      stepToken,
      step: getCalcStepCandidates(stepToken, tokenMap),
    }));
    const hasSa3 = stepMeta.some(({ stepToken }) => {
      const filtered = getFilteredCalcCandidates(stepToken, tokenMap, { combo, preferSa3: true });
      return Array.isArray(filtered) && filtered.some((entry) => isCalcSa3Entry(entry) || isCalcCaEntry(entry));
    });
    const damageStateMultiplier = getComboDamageStateMultiplier(character, combo);
    const comboForNormal = combo;

    const normalResult = computeScaledDamageVariant(steps, tokenMap, { combo: comboForNormal, firstHitMultiplier: 1 });
    const counterResult = computeScaledDamageVariant(steps, tokenMap, {
      combo: comboForNormal,
      firstHitMultiplier: COUNTER_FIRST_HIT_DAMAGE_MULTIPLIER,
    });
    const punishResult = computeScaledDamageVariant(steps, tokenMap, {
      combo: comboForNormal,
      firstHitMultiplier: PUNISH_FIRST_HIT_DAMAGE_MULTIPLIER,
    });

    const baseBloomMeta = computeAkiPoisonBloomBonus(comboForNormal, {
      tokenMap,
      steps,
      combo: comboForNormal,
      preferSa3: true,
    });
    const baseBloomBonus = Number(baseBloomMeta && baseBloomMeta.bonus) || 0;
    const baseBloomFirstHitBonus = Number(baseBloomMeta && baseBloomMeta.firstHitBonus) || 0;
    const startsPoisoned = isComboStartingPoisoned(comboForNormal);
    const poisonStartsPoisoned = isComboStartingPoisoned(combo);
    const singleStepBloomReplacement = (() => {
      if (character !== 'aki' || !startsPoisoned || steps.length !== 1) return null;
      const stepInfo = getAkiPoisonStepInfo(steps[0], tokenMap, { combo: comboForNormal, preferSa3: true });
      const blooms = shouldStepTriggerAkiBloom(stepInfo, true);
      const bloomDamage = Number(stepInfo && stepInfo.bloomDamage) || 0;
      const baseDamage = getEntryBaseDamageForCalc(stepInfo && stepInfo.entry);
      if (!blooms || bloomDamage <= 0 || baseDamage == null || baseDamage <= 0) return null;
      return {
        ratio: bloomDamage / baseDamage,
      };
    })();
    const singleStepBloomFromPoisonStart = (() => {
      if (!startsPoisoned || steps.length !== 1) return false;
      const stepInfo = getAkiPoisonStepInfo(steps[0], tokenMap, { combo: comboForNormal, preferSa3: true });
      return shouldStepTriggerAkiBloom(stepInfo, true);
    })();
    const poisonSingleStepBloomReplacement = (() => {
      if (character !== 'aki' || !poisonStartsPoisoned || steps.length !== 1) return null;
      const stepInfo = getAkiPoisonStepInfo(steps[0], tokenMap, { combo, preferSa3: true });
      const blooms = shouldStepTriggerAkiBloom(stepInfo, true);
      const bloomDamage = Number(stepInfo && stepInfo.bloomDamage) || 0;
      const baseDamage = getEntryBaseDamageForCalc(stepInfo && stepInfo.entry);
      if (!blooms || bloomDamage <= 0 || baseDamage == null || baseDamage <= 0) return null;
      return {
        ratio: bloomDamage / baseDamage,
      };
    })();
    const poisonSingleStepBloomFromPoisonStart = (() => {
      if (!poisonStartsPoisoned || steps.length !== 1) return false;
      const stepInfo = getAkiPoisonStepInfo(steps[0], tokenMap, { combo, preferSa3: true });
      return shouldStepTriggerAkiBloom(stepInfo, true);
    })();

    const poisonNormalResult = isAkiPoisonDotToggleSupported()
      ? computeScaledDamageVariant(steps, tokenMap, { combo, firstHitMultiplier: 1 })
      : normalResult;
    const poisonCounterResult = isAkiPoisonDotToggleSupported()
      ? computeScaledDamageVariant(steps, tokenMap, {
        combo,
        firstHitMultiplier: COUNTER_FIRST_HIT_DAMAGE_MULTIPLIER,
      })
      : counterResult;
    const poisonPunishResult = isAkiPoisonDotToggleSupported()
      ? computeScaledDamageVariant(steps, tokenMap, {
        combo,
        firstHitMultiplier: PUNISH_FIRST_HIT_DAMAGE_MULTIPLIER,
      })
      : punishResult;
    const poisonBloomMeta = isAkiPoisonDotToggleSupported()
      ? computeAkiPoisonBloomBonus(combo, {
        tokenMap,
        steps,
        combo,
        preferSa3: true,
      })
      : null;
    const poisonBloomBonus = Number(poisonBloomMeta && poisonBloomMeta.bonus) || 0;
    const poisonBloomFirstHitBonus = Number(poisonBloomMeta && poisonBloomMeta.firstHitBonus) || 0;

    let basePoisonBonus = computeAkiPoisonDotBonus(combo, {
      tokenMap,
      steps,
      combo,
      preferSa3: true,
    });
    if (poisonSingleStepBloomFromPoisonStart) basePoisonBonus = 0;
    let baseCounterPoisonBonus = basePoisonBonus;
    let basePunishPoisonBonus = basePoisonBonus;
    const singleStepPoisonBonus = poisonSingleStepBloomFromPoisonStart
      ? { counter: 0, punish: 0 }
      : getSingleStepNonBloomPoisonHitTypeBonus(
        combo,
        steps,
        tokenMap,
        { combo, preferSa3: true },
      );
    const multiStepPoisonBonus = poisonSingleStepBloomFromPoisonStart
      ? { counter: 0, punish: 0 }
      : getMultiStepAkiPoisonHitTypeBonus(
        combo,
        steps,
        tokenMap,
        { combo, preferSa3: true },
      );
    baseCounterPoisonBonus += singleStepPoisonBonus.counter;
    basePunishPoisonBonus += singleStepPoisonBonus.punish;
    baseCounterPoisonBonus += multiStepPoisonBonus.counter;
    basePunishPoisonBonus += multiStepPoisonBonus.punish;
    const mask = getCounterTypeDamageMask(combo);

    const normalBloomExtra = normalResult.bloomResolved ? 0 : baseBloomBonus;
    const counterBloomExtra = counterResult.bloomResolved
      ? 0
      : baseBloomBonus + (COUNTER_FIRST_HIT_DAMAGE_MULTIPLIER - 1) * baseBloomFirstHitBonus;
    const punishBloomExtra = punishResult.bloomResolved
      ? 0
      : baseBloomBonus + (PUNISH_FIRST_HIT_DAMAGE_MULTIPLIER - 1) * baseBloomFirstHitBonus;
    const poisonNormalBloomExtra = poisonNormalResult.bloomResolved ? 0 : poisonBloomBonus;
    const poisonCounterBloomExtra = poisonCounterResult.bloomResolved
      ? 0
      : poisonBloomBonus + (COUNTER_FIRST_HIT_DAMAGE_MULTIPLIER - 1) * poisonBloomFirstHitBonus;
    const poisonPunishBloomExtra = poisonPunishResult.bloomResolved
      ? 0
      : poisonBloomBonus + (PUNISH_FIRST_HIT_DAMAGE_MULTIPLIER - 1) * poisonBloomFirstHitBonus;
    const normalValue = (singleStepBloomReplacement && !normalResult.bloomResolved)
      ? formatCalcTotal(
        scaleComboDamageByState(normalResult.total * singleStepBloomReplacement.ratio, damageStateMultiplier),
        normalResult.hits,
        0,
      )
      : formatCalcTotal(
        scaleComboDamageByState(normalResult.total, damageStateMultiplier),
        normalResult.hits,
        normalBloomExtra,
      );
    const counterValue = (singleStepBloomReplacement && !counterResult.bloomResolved)
      ? formatCalcTotal(
        scaleComboDamageByState(counterResult.total * singleStepBloomReplacement.ratio, damageStateMultiplier),
        counterResult.hits,
        0,
      )
      : formatCalcTotal(
        scaleComboDamageByState(counterResult.total, damageStateMultiplier),
        counterResult.hits,
        counterBloomExtra,
      );
    const punishValue = (singleStepBloomReplacement && !punishResult.bloomResolved)
      ? formatCalcTotal(
        scaleComboDamageByState(punishResult.total * singleStepBloomReplacement.ratio, damageStateMultiplier),
        punishResult.hits,
        0,
      )
      : formatCalcTotal(
        scaleComboDamageByState(punishResult.total, damageStateMultiplier),
        punishResult.hits,
        punishBloomExtra,
      );
    let normalCaValue = '';
    let counterCaValue = '';
    let punishCaValue = '';
    let poisonNormalCaValue = '';
    let poisonCounterCaValue = '';
    let poisonPunishCaValue = '';
    if (hasSa3) {
      const normalCaResult = computeScaledDamageVariant(steps, tokenMap, { combo: comboForNormal, preferCa: true, firstHitMultiplier: 1 });
      const counterCaResult = computeScaledDamageVariant(steps, tokenMap, {
        combo: comboForNormal,
        preferCa: true,
        firstHitMultiplier: COUNTER_FIRST_HIT_DAMAGE_MULTIPLIER,
      });
      const punishCaResult = computeScaledDamageVariant(steps, tokenMap, {
        combo: comboForNormal,
        preferCa: true,
        firstHitMultiplier: PUNISH_FIRST_HIT_DAMAGE_MULTIPLIER,
      });
      const poisonNormalCaResult = isAkiPoisonDotToggleSupported()
        ? computeScaledDamageVariant(steps, tokenMap, { combo, preferCa: true, firstHitMultiplier: 1 })
        : normalCaResult;
      const poisonCounterCaResult = isAkiPoisonDotToggleSupported()
        ? computeScaledDamageVariant(steps, tokenMap, {
          combo,
          preferCa: true,
          firstHitMultiplier: COUNTER_FIRST_HIT_DAMAGE_MULTIPLIER,
        })
        : counterCaResult;
      const poisonPunishCaResult = isAkiPoisonDotToggleSupported()
        ? computeScaledDamageVariant(steps, tokenMap, {
          combo,
          preferCa: true,
          firstHitMultiplier: PUNISH_FIRST_HIT_DAMAGE_MULTIPLIER,
        })
        : punishCaResult;
      const caSingleStepBloomFromPoisonStart = (() => {
        if (!poisonStartsPoisoned || steps.length !== 1) return false;
        const stepInfo = getAkiPoisonStepInfo(steps[0], tokenMap, { combo, preferCa: true });
        return shouldStepTriggerAkiBloom(stepInfo, true);
      })();
      const caSingleStepBloomReplacement = (() => {
        if (character !== 'aki' || !poisonStartsPoisoned || steps.length !== 1) return null;
        const stepInfo = getAkiPoisonStepInfo(steps[0], tokenMap, { combo, preferCa: true });
        const blooms = shouldStepTriggerAkiBloom(stepInfo, true);
        const bloomDamage = Number(stepInfo && stepInfo.bloomDamage) || 0;
        const baseDamage = getEntryBaseDamageForCalc(stepInfo && stepInfo.entry);
        if (!blooms || bloomDamage <= 0 || baseDamage == null || baseDamage <= 0) return null;
        return { ratio: bloomDamage / baseDamage };
      })();
      let caPoisonBonus = computeAkiPoisonDotBonus(combo, {
        tokenMap,
        steps,
        combo,
        preferCa: true,
      });
      if (caSingleStepBloomFromPoisonStart) caPoisonBonus = 0;
      let caCounterPoisonBonus = caPoisonBonus;
      let caPunishPoisonBonus = caPoisonBonus;
      const caSingleStepPoisonBonus = caSingleStepBloomFromPoisonStart
        ? { counter: 0, punish: 0 }
        : getSingleStepNonBloomPoisonHitTypeBonus(
          combo,
          steps,
          tokenMap,
          { combo, preferCa: true },
        );
      const caMultiStepPoisonBonus = caSingleStepBloomFromPoisonStart
        ? { counter: 0, punish: 0 }
        : getMultiStepAkiPoisonHitTypeBonus(
          combo,
          steps,
          tokenMap,
          { combo, preferCa: true },
        );
      caCounterPoisonBonus += caSingleStepPoisonBonus.counter;
      caPunishPoisonBonus += caSingleStepPoisonBonus.punish;
      caCounterPoisonBonus += caMultiStepPoisonBonus.counter;
      caPunishPoisonBonus += caMultiStepPoisonBonus.punish;
      const caBloomMeta = computeAkiPoisonBloomBonus(combo, {
        tokenMap,
        steps,
        combo,
        preferCa: true,
      });
      const caBloomBonus = Number(caBloomMeta && caBloomMeta.bonus) || 0;
      const caBloomFirstHitBonus = Number(caBloomMeta && caBloomMeta.firstHitBonus) || 0;
      const caNormalBloomExtra = normalCaResult.bloomResolved ? 0 : caBloomBonus;
      const caCounterBloomExtra = counterCaResult.bloomResolved
        ? 0
        : caBloomBonus + (COUNTER_FIRST_HIT_DAMAGE_MULTIPLIER - 1) * caBloomFirstHitBonus;
      const caPunishBloomExtra = punishCaResult.bloomResolved
        ? 0
        : caBloomBonus + (PUNISH_FIRST_HIT_DAMAGE_MULTIPLIER - 1) * caBloomFirstHitBonus;
      if (caSingleStepBloomReplacement && !normalCaResult.bloomResolved) {
        const ratio = caSingleStepBloomReplacement.ratio;
        normalCaValue = formatCalcTotal(
          scaleComboDamageByState(normalCaResult.total * ratio, damageStateMultiplier),
          normalCaResult.hits,
          0,
        );
        counterCaValue = formatCalcTotal(
          scaleComboDamageByState(counterCaResult.total * ratio, damageStateMultiplier),
          counterCaResult.hits,
          0,
        );
        punishCaValue = formatCalcTotal(
          scaleComboDamageByState(punishCaResult.total * ratio, damageStateMultiplier),
          punishCaResult.hits,
          0,
        );
      } else {
        normalCaValue = formatCalcTotal(
          scaleComboDamageByState(normalCaResult.total, damageStateMultiplier),
          normalCaResult.hits,
          caNormalBloomExtra,
        );
        counterCaValue = formatCalcTotal(
          scaleComboDamageByState(counterCaResult.total, damageStateMultiplier),
          counterCaResult.hits,
          caCounterBloomExtra,
        );
        punishCaValue = formatCalcTotal(
          scaleComboDamageByState(punishCaResult.total, damageStateMultiplier),
          punishCaResult.hits,
          caPunishBloomExtra,
        );
      }
      if (isAkiPoisonDotToggleSupported()) {
        if (caSingleStepBloomReplacement && !poisonNormalCaResult.bloomResolved) {
          const ratio = caSingleStepBloomReplacement.ratio;
          poisonNormalCaValue = formatCalcTotal(
            scaleComboDamageByState(poisonNormalCaResult.total * ratio, damageStateMultiplier),
            poisonNormalCaResult.hits,
            0,
          );
          poisonCounterCaValue = formatCalcTotal(
            scaleComboDamageByState(poisonCounterCaResult.total * ratio, damageStateMultiplier),
            poisonCounterCaResult.hits,
            0,
          );
          poisonPunishCaValue = formatCalcTotal(
            scaleComboDamageByState(poisonPunishCaResult.total * ratio, damageStateMultiplier),
            poisonPunishCaResult.hits,
            0,
          );
        } else {
          const caPoisonNormalBloomExtra = poisonNormalCaResult.bloomResolved ? 0 : caBloomBonus;
          const caPoisonCounterBloomExtra = poisonCounterCaResult.bloomResolved
            ? 0
            : caBloomBonus + (COUNTER_FIRST_HIT_DAMAGE_MULTIPLIER - 1) * caBloomFirstHitBonus;
          const caPoisonPunishBloomExtra = poisonPunishCaResult.bloomResolved
            ? 0
            : caBloomBonus + (PUNISH_FIRST_HIT_DAMAGE_MULTIPLIER - 1) * caBloomFirstHitBonus;
          poisonNormalCaValue = formatCalcTotal(
            scaleComboDamageByState(poisonNormalCaResult.total, damageStateMultiplier),
            poisonNormalCaResult.hits,
            caPoisonNormalBloomExtra + caPoisonBonus,
          );
          poisonCounterCaValue = formatCalcTotal(
            scaleComboDamageByState(poisonCounterCaResult.total, damageStateMultiplier),
            poisonCounterCaResult.hits,
            caPoisonCounterBloomExtra + caCounterPoisonBonus,
          );
          poisonPunishCaValue = formatCalcTotal(
            scaleComboDamageByState(poisonPunishCaResult.total, damageStateMultiplier),
            poisonPunishCaResult.hits,
            caPoisonPunishBloomExtra + caPunishPoisonBonus,
          );
        }
      }
    }

    const mapBase = (enabled, value) => (enabled ? value : '-');
    const normal = mapBase(mask.normal, normalValue);
    const counter = mapBase(mask.counter, counterValue);
    const punish = mapBase(mask.punish, punishValue);
    const jpIsExcluded = combo.bo_state === 'スタン';
    const jpResult = jpIsExcluded ? null : computeScaledDamageVariant(steps, tokenMap, {
      combo: comboForNormal,
      firstHitMultiplier: PUNISH_FIRST_HIT_DAMAGE_MULTIPLIER,
      initialComboScaling: 0.5,
    });
    const jpBloomExtra = jpResult && !jpResult.bloomResolved
      ? baseBloomBonus + (PUNISH_FIRST_HIT_DAMAGE_MULTIPLIER - 1) * baseBloomFirstHitBonus
      : 0;
    const jp = jpIsExcluded
      ? '-'
      : formatCalcTotal(scaleComboDamageByState(jpResult.total, damageStateMultiplier), jpResult.hits, jpBloomExtra);
    let poisonNormalValue = '';
    let poisonCounterValue = '';
    let poisonPunishValue = '';
    if (isAkiPoisonDotToggleSupported()) {
      if (poisonSingleStepBloomReplacement && !poisonNormalResult.bloomResolved) {
        const ratio = poisonSingleStepBloomReplacement.ratio;
        poisonNormalValue = formatCalcTotal(
          scaleComboDamageByState(poisonNormalResult.total * ratio, damageStateMultiplier),
          poisonNormalResult.hits,
          0,
        );
        poisonCounterValue = formatCalcTotal(
          scaleComboDamageByState(poisonCounterResult.total * ratio, damageStateMultiplier),
          poisonCounterResult.hits,
          0,
        );
        poisonPunishValue = formatCalcTotal(
          scaleComboDamageByState(poisonPunishResult.total * ratio, damageStateMultiplier),
          poisonPunishResult.hits,
          0,
        );
      } else {
        poisonNormalValue = formatCalcTotal(
          scaleComboDamageByState(poisonNormalResult.total, damageStateMultiplier),
          poisonNormalResult.hits,
          poisonNormalBloomExtra + basePoisonBonus,
        );
        poisonCounterValue = formatCalcTotal(
          scaleComboDamageByState(poisonCounterResult.total, damageStateMultiplier),
          poisonCounterResult.hits,
          poisonCounterBloomExtra + baseCounterPoisonBonus,
        );
        poisonPunishValue = formatCalcTotal(
          scaleComboDamageByState(poisonPunishResult.total, damageStateMultiplier),
          poisonPunishResult.hits,
          poisonPunishBloomExtra + basePunishPoisonBonus,
        );
      }
    }
    const poisonNormal = mapBase(mask.normal, poisonNormalValue);
    const poisonCounter = mapBase(mask.counter, poisonCounterValue);
    const poisonPunish = mapBase(mask.punish, poisonPunishValue);

    const normalCa = hasSa3 ? mapBase(mask.normal, normalCaValue) : '-';
    const counterCa = hasSa3 ? mapBase(mask.counter, counterCaValue) : '-';
    const punishCa = hasSa3 ? mapBase(mask.punish, punishCaValue) : '-';
    const poisonNormalCa = hasSa3 ? mapBase(mask.normal, poisonNormalCaValue) : '-';
    const poisonCounterCa = hasSa3 ? mapBase(mask.counter, poisonCounterCaValue) : '-';
    const poisonPunishCa = hasSa3 ? mapBase(mask.punish, poisonPunishCaValue) : '-';

    return {
      normal,
      counter,
      punish,
      jp,
      poison_normal: poisonNormal,
      poison_counter: poisonCounter,
      poison_punish: poisonPunish,
      normal_ca: normalCa,
      counter_ca: counterCa,
      punish_ca: punishCa,
      poison_normal_ca: poisonNormalCa,
      poison_counter_ca: poisonCounterCa,
      poison_punish_ca: poisonPunishCa,
      hasSa3,
    };
  }

  function buildComboDamageTrace(combo) {
    if (!combo || typeof combo !== 'object') return null;
    if (!comboCalcIndexData || typeof comboCalcIndexData !== 'object') return null;
    const character = getComboCalcCharacterSlug();
    if (!character) return null;
    const mode = getComboCalcMode(combo);
    const tokenMap = comboCalcIndexData
      && comboCalcIndexData.characters
      && comboCalcIndexData.characters[character]
      && comboCalcIndexData.characters[character][mode];
    if (!tokenMap || typeof tokenMap !== 'object') return null;
    const steps = commandToCalcStepTokens(combo.command || '');
    if (!steps.length) return null;
    const trace = [];
    const normalResult = computeScaledDamageVariant(steps, tokenMap, {
      combo,
      firstHitMultiplier: 1,
      trace,
    });
    const timeline = buildComboTimelineFromCommand(combo, { preferSa3: true });
    const timelineLast = timeline && Array.isArray(timeline.resolvedSteps) && timeline.resolvedSteps.length
      ? timeline.resolvedSteps[timeline.resolvedSteps.length - 1]
      : null;
    return {
      character,
      mode,
      command: String(combo.command || ''),
      steps,
      normalTotal: normalResult && Number.isFinite(normalResult.total) ? Math.round(normalResult.total) : null,
      normalRawTotal: normalResult ? normalResult.total : null,
      hits: normalResult ? normalResult.hits : 0,
      frameMeterSummary: timeline ? computeFrameMeterFromTimeline(timeline) : '',
      timelineLastStep: timelineLast ? {
        stepToken: timelineLast.stepToken,
        sourceKey: String(timelineLast.entry && (timelineLast.entry.mmdk_source_key || timelineLast.entry.mmdk_action_name || '')),
        firstActiveFrame: timelineLast.firstActiveFrame,
        totalFrames: timelineLast.totalFrames,
        activeFrames: timelineLast.activeFrames,
        visualFirstActiveFrame: timelineLast.visualFirstActiveFrame,
        visualDurationFrames: timelineLast.visualDurationFrames,
        visualActiveFrames: timelineLast.visualActiveFrames,
        visualPostActiveStartupFrames: timelineLast.visualPostActiveStartupFrames,
      } : null,
      trace,
    };
  }

  function buildComboDamageTraceFor(characterSlug, mode, command, specialCondition = '') {
    if (!comboCalcIndexData || typeof comboCalcIndexData !== 'object') return null;
    const character = resolveCharacterSlug(characterSlug || getComboCalcCharacterSlug());
    if (!character) return null;
    const normalizedMode = canonicalControlMode(mode || 'modern') || 'modern';
    const tokenMap = comboCalcIndexData
      && comboCalcIndexData.characters
      && comboCalcIndexData.characters[character]
      && comboCalcIndexData.characters[character][normalizedMode];
    if (!tokenMap || typeof tokenMap !== 'object') return null;
    const combo = {
      ...defaultCombo(),
      command: String(command || ''),
      control_mode: normalizedMode,
      special_condition: String(specialCondition || ''),
    };
    const steps = commandToCalcStepTokens(combo.command || '');
    const trace = [];
    const normalResult = computeScaledDamageVariant(steps, tokenMap, {
      combo,
      characterSlug: character,
      mode: normalizedMode,
      firstHitMultiplier: 1,
      trace,
    });
    const timeline = buildComboTimelineFromCommand(combo, { preferSa3: true });
    const timelineLast = timeline && Array.isArray(timeline.resolvedSteps) && timeline.resolvedSteps.length
      ? timeline.resolvedSteps[timeline.resolvedSteps.length - 1]
      : null;
    return {
      character,
      mode: normalizedMode,
      command: combo.command,
      special_condition: combo.special_condition,
      steps,
      normalTotal: Math.round(normalResult.total || 0),
      normalRawTotal: normalResult.total || 0,
      hits: normalResult.hits || 0,
      frameMeterSummary: timeline ? computeFrameMeterFromTimeline(timeline) : '',
      timelineLastStep: timelineLast ? {
        stepToken: timelineLast.stepToken,
        sourceKey: String(timelineLast.entry && (timelineLast.entry.mmdk_source_key || timelineLast.entry.mmdk_action_name || '')),
        firstActiveFrame: timelineLast.firstActiveFrame,
        totalFrames: timelineLast.totalFrames,
        activeFrames: timelineLast.activeFrames,
        visualFirstActiveFrame: timelineLast.visualFirstActiveFrame,
        visualDurationFrames: timelineLast.visualDurationFrames,
        visualActiveFrames: timelineLast.visualActiveFrames,
        visualPostActiveStartupFrames: timelineLast.visualPostActiveStartupFrames,
      } : null,
      timelineSteps: timeline && Array.isArray(timeline.resolvedSteps)
        ? timeline.resolvedSteps.map((step) => ({
          stepToken: step.stepToken,
          sourceKey: String(step.entry && (step.entry.mmdk_source_key || step.entry.mmdk_action_name || '')),
          firstActiveFrame: step.firstActiveFrame,
          activeFrames: step.activeFrames,
          totalFrames: step.totalFrames,
          visualFirstActiveFrame: step.visualFirstActiveFrame,
          visualActiveFrames: step.visualActiveFrames,
          visualDurationFrames: step.visualDurationFrames,
          visualPostActiveStartupFrames: step.visualPostActiveStartupFrames,
          isCanceledForVisual: !!step.isCanceledForVisual,
          cancelHitCount: Number(step.cancelHitCount || 0),
          hasMultipleHitWindows: entryHasMultipleHitWindows(step.entry),
          mmdkHitsLen: Array.isArray(step.entry && step.entry.mmdk_hits) ? step.entry.mmdk_hits.length : 0,
          activeText: String(step.entry && step.entry.active ? step.entry.active : ''),
        }))
        : [], trace,
    };
  }

  function buildComboFrameAdvTraceFor(characterSlug, mode, command, specialCondition = '', distance = '') {
    if (!comboCalcIndexData || typeof comboCalcIndexData !== 'object') return null;
    const character = resolveCharacterSlug(characterSlug || getComboCalcCharacterSlug());
    if (!character) return null;
    const normalizedMode = canonicalControlMode(mode || 'modern') || 'modern';
    const combo = {
      ...defaultCombo(),
      command: String(command || ''),
      control_mode: normalizedMode,
      special_condition: String(specialCondition || ''),
      distance: String(distance || ''),
    };
    const timeline = buildComboTimelineFromCommand(combo, { preferSa3: true });
    const lastStep = timeline && Array.isArray(timeline.resolvedSteps) && timeline.resolvedSteps.length
      ? timeline.resolvedSteps[timeline.resolvedSteps.length - 1]
      : null;
    return {
      character,
      mode: normalizedMode,
      command: combo.command,
      special_condition: combo.special_condition,
      distance: combo.distance,
      frameAdv: computeFrameAdvantageFromCommand(combo, { timeline }),
      opponentState: computeOpponentStateFromCommand(combo, { timeline }),
      lastStep: lastStep ? {
        stepToken: lastStep.stepToken,
        sourceKey: String(lastStep.entry && (lastStep.entry.mmdk_source_key || lastStep.entry.mmdk_action_name || '')),
        onHit: String(lastStep.entry && lastStep.entry.on_hit != null ? lastStep.entry.on_hit : ''),
        firstActiveFrame: lastStep.firstActiveFrame,
        totalFrames: lastStep.totalFrames,
        activeFrames: lastStep.activeFrames,
        opponentRecoveryFrames: lastStep.opponentRecoveryFrames,
      } : null,
    };
  }

  function buildComboTimelineFromCommand(combo, options = {}) {
    if (!combo || typeof combo !== 'object') return null;
    if (!comboCalcIndexData || typeof comboCalcIndexData !== 'object') return null;

    const character = getComboCalcCharacterSlug();
    if (!character) return null;
    const mode = getComboCalcMode(combo);
    const tokenMap = comboCalcIndexData
      && comboCalcIndexData.characters
      && comboCalcIndexData.characters[character]
      && comboCalcIndexData.characters[character][mode];
    if (!tokenMap || typeof tokenMap !== 'object') return null;

    const stepDescriptors = commandToCalcStepDescriptors(combo.command || '');
    if (!stepDescriptors.length) return null;
    const stepTokens = stepDescriptors.map((step) => step.stepToken);

    const preferCa = options && options.preferCa === true;
    const preferSa3 = options && options.preferSa3 === true;
    const resolveOptions = preferCa ? { preferCa: true } : (preferSa3 ? { preferSa3: true } : {});
    const activeSpecialStateSet = createCalcRuntimeSpecialState({ combo });

    const resolvedSteps = [];
    let elapsed = 0;
    let prevEntryForChain = null;
    const isSpecialLikeStepToken = (token) => /^(?:JUMP)?(?:236236|214214|41236|63214|623|421|236|214|22|44|66|360)/.test(normalizeCalcTokenKey(token));
    const isFrameMeterHitAssumptionEntry = (entry) => {
      const actionClass = getCalcEntryActionClass(entry);
      return actionClass === 'special' || actionClass === 'super';
    };
    const isFrameMeterFreezeOnHitEntry = (entry) => shouldFrameMeterFreezeOnFirstHit(entry);

    stepDescriptors.forEach((stepDescriptor, idx) => {
      const stepToken = stepDescriptor && stepDescriptor.stepToken ? stepDescriptor.stepToken : '';
      const entry = resolveCalcStepEntry(stepToken, tokenMap, {
        ...resolveOptions,
        characterSlug: character,
        mode,
        activeSpecialStateSet,
        prevEntry: prevEntryForChain,
        prevTokenKey: idx > 0 ? stepTokens[idx - 1] : '',
        nextTokenKey: idx < stepTokens.length - 1 ? stepTokens[idx + 1] : '',
      });
      if (!entry) {
        prevEntryForChain = null;
        return;
      }
      gainCalcRuntimeSpecialStateWithEntry(activeSpecialStateSet, entry);
      consumeCalcRuntimeSpecialStateWithEntry(activeSpecialStateSet, entry);

      const firstActiveFrame = resolveEntryFirstActiveFrame(entry);
      const totalFramesRaw = resolveEntryTotalFrames(entry, firstActiveFrame);
      const totalFrames = totalFramesRaw != null && totalFramesRaw > 0 ? totalFramesRaw : firstActiveFrame;
      const activeFramesRaw = resolveEntryActiveFrames(entry, firstActiveFrame, totalFrames);
      const startupFrames = Math.max(0, firstActiveFrame - 1);
      const activeFrames = Math.max(1, Math.min(totalFrames - startupFrames, Number(activeFramesRaw) || 1));
      const opponentRecoveryRaw = resolveEntryOpponentRecoveryFrames(entry, totalFrames, firstActiveFrame);
      const opponentRecoveryFrames = opponentRecoveryRaw != null && opponentRecoveryRaw > 0
        ? opponentRecoveryRaw
        : totalFrames;
      const recoveryProfile = resolveEntryRecoveryProfile(entry, firstActiveFrame, activeFrames);
      const recoveryOnHitFrames = recoveryProfile && recoveryProfile.hit != null
        ? Number(recoveryProfile.hit)
        : null;
      const recoveryOnBlockFrames = recoveryProfile && recoveryProfile.block != null
        ? Number(recoveryProfile.block)
        : null;
      const recoveryIsTotal = !!(recoveryProfile && recoveryProfile.isTotal);

      const startFrameAbs = elapsed;
      const firstActiveFrameAbs = startFrameAbs + Math.max(1, firstActiveFrame) - 1;
      const totalEndFrameAbs = startFrameAbs + Math.max(1, totalFrames) - 1;
      const recoveryEndFrameAbs = startFrameAbs + Math.max(1, opponentRecoveryFrames) - 1;
      const remainingAfterHitFrames = Math.max(0, totalFrames - firstActiveFrame + 1);

      resolvedSteps.push({
        index: idx,
        stepToken,
        displayToken: String(stepDescriptor && stepDescriptor.displayText ? stepDescriptor.displayText : stepToken),
        entry,
        actionClass: getCalcEntryActionClass(entry),
        isCanceledForVisual: false,
        cancelDelayFrames: Math.max(0, Number(stepDescriptor && stepDescriptor.cancelDelayFrames) || 0),
        cancelHitCount: Math.max(0, Number(stepDescriptor && stepDescriptor.cancelHitCount) || 0),
        linkDelayFrames: Math.max(0, Number(stepDescriptor && stepDescriptor.linkDelayFrames) || 0),
        firstActiveFrame,
        visualFirstActiveFrame: firstActiveFrame,
        activeFrames,
        visualActiveFrames: activeFrames,
        visualPostActiveStartupFrames: 0,
        totalFrames,
        visualDurationFrames: totalFrames,
        opponentRecoveryFrames,
        recoveryOnHitFrames,
        recoveryOnBlockFrames,
        recoveryIsTotal,
        remainingAfterHitFrames,
        startFrameAbs,
        firstActiveFrameAbs,
        totalEndFrameAbs,
        recoveryEndFrameAbs,
        cancelIntoNonHitRoute: false,
        visualFoldedFromParent: false,
      });

      elapsed += Math.max(0, opponentRecoveryFrames || 0);
      prevEntryForChain = entry;
    });

    if (!resolvedSteps.length) return null;
    const counterType = normalizeCounterTypeForCalc(combo && combo.counter_type ? combo.counter_type : '');
    if (counterType === 'PC') {
      const firstStep = resolvedSteps[0];
      if (firstStep && isFrameMeterDriveImpactEntry(firstStep.entry, { stepToken: firstStep.stepToken })) {
        firstStep.frameMeterDiPcFirstHit = true;
      }
    }
    const canceledStepFlags = resolvedSteps.map(() => false);
    for (let idx = 0; idx < resolvedSteps.length - 1; idx += 1) {
      const current = resolvedSteps[idx];
      const next = resolvedSteps[idx + 1];
      if (!current || !next || !current.entry || !next.entry) continue;
      const linkType = String(stepDescriptors[idx] && stepDescriptors[idx].separatorToNext ? stepDescriptors[idx].separatorToNext : '').trim();
      if (linkType === '>>') continue;
      const currentStepToken = stepTokens[idx];
      const nextStepToken = stepTokens[idx + 1];
      if (isAki2MhAnyNonCancelTransition(current, next, currentStepToken, nextStepToken)) {
        continue;
      }
      const nextTokenKey = normalizeCalcTokenKey(nextStepToken);
      const nextIsDriveRushCancel = isDriveRushCancelStepToken(nextStepToken);
      const nextIsDriveRushOnly = nextTokenKey === 'DR';
      const routeSeparator = linkType === '-';
      const forceFollowupCancelByNote = (
        String(current.actionClass || '').toLowerCase() === 'special'
        && !stepDealsDamage(current.entry)
        && isCalcNamedFollowupEntry(current.entry, next.entry)
      );
      const isDriveRushCurrent = isDriveRushEntry(current.entry, currentStepToken);
      if (isDriveRushCurrent) {
        const totalFramesForVisual = Math.max(1, Number(current.totalFrames) || 1);
        const delayFrames = Math.max(0, Number(current.cancelDelayFrames) || 0);
        const earliestCancelPoint = resolveDriveRushEarliestCancelFrame(current.entry, currentStepToken);
        const cancelPoint = Math.max(
          1,
          Math.min(totalFramesForVisual, earliestCancelPoint + delayFrames),
        );
        canceledStepFlags[idx] = true;
        current.isCanceledForVisual = true;
        current.visualFirstActiveFrame = 1;
        current.cancelIntoNonHitRoute = false;
        if (isDriveRushCancelStepToken(currentStepToken)) {
          current.frameMeterDriveRushKind = 'cr';
          current.visualDurationFrames = cancelPoint;
          current.visualActiveFrames = 0;
          current.visualPostActiveStartupFrames = 0;
        } else {
          current.frameMeterDriveRushKind = 'dr';
          const parryFrames = Math.max(0, Math.min(FRAME_METER_DRIVE_RUSH_PARRY_FRAMES, totalFramesForVisual));
          const totalWithParry = Math.max(1, Math.min(totalFramesForVisual, cancelPoint + parryFrames));
          current.visualDurationFrames = totalWithParry;
          current.visualActiveFrames = parryFrames;
          current.visualPostActiveStartupFrames = Math.max(0, totalWithParry - parryFrames);
        }
        continue;
      }
      // DR itself is not a cancel target for the previous move.
      if (nextIsDriveRushOnly) continue;
      if (
        !nextIsDriveRushCancel
        && !forceFollowupCancelByNote
        && !canCancelIntoNextStep(current.entry, next.entry, {
          currentStepToken,
          nextStepToken,
        })
      ) continue;
      canceledStepFlags[idx] = true;
      current.isCanceledForVisual = true;
      current.cancelIntoNonHitRoute = (
        routeSeparator
        || (
          !!next
          && next.actionClass === 'special'
          && !stepDealsDamage(next.entry)
        )
      );
      const totalFramesForVisual = Math.max(1, Number(current.totalFrames) || 1);
      const firstActiveForVisual = Math.max(1, Number(current.firstActiveFrame) || 1);
      const activeForVisual = Math.max(1, Number(current.activeFrames) || 1);
      const delayFrames = Math.max(0, Number(current.cancelDelayFrames) || 0);
      const repeatedToken = normalizeCalcTokenKey(currentStepToken) === normalizeCalcTokenKey(nextStepToken);
      const nextIsTcFollowup = isCalcTcFollowupTransition(current.entry, next.entry, {
        currentStepToken,
        nextStepToken,
      });
      const nextIsDriveRush = nextIsDriveRushCancel;
      const nonHitFollowupRoute = (
        routeSeparator
        || (
          current.actionClass === 'special'
          && !stepDealsDamage(current.entry)
        )
      );
      const normalIntoSpecialLikeCancel = (
        current.actionClass === 'normal'
        && (next.actionClass === 'special' || next.actionClass === 'super')
        && stepDealsDamage(next.entry)
      );
      const normalIntoNonHitSpecialCancel = (
        current.actionClass === 'normal'
        && next.actionClass === 'special'
        && !stepDealsDamage(next.entry)
      );
      const hitAssumption = (
        !nonHitFollowupRoute
        && (
          isFrameMeterHitAssumptionEntry(current.entry)
          || isSpecialLikeStepToken(currentStepToken)
          || normalIntoSpecialLikeCancel
          || normalIntoNonHitSpecialCancel
        )
        && !isAkiAkidakoRouteFollowupStep(current)
        && !entryHasMultipleHitWindows(current.entry)
      );
      const followupStartFrame = resolveEntryFollowupStartFrame(current.entry, next.entry);
      const hasExplicitFollowupCancel = (
        Number.isFinite(followupStartFrame)
        && Number(followupStartFrame) > firstActiveForVisual
      );
      const currentSourceKey = String(
        current.entry && (current.entry.mmdk_source_key || current.entry.mmdk_action_name || '')
          ? (current.entry.mmdk_source_key || current.entry.mmdk_action_name)
          : '',
      ).toUpperCase();
      const isAki2hIntoSuper = (
        getComboCalcCharacterSlug() === 'aki'
        && normalizeCalcTokenKey(currentStepToken) === '2H'
        && /^ATK_2HK(?:\(\d+\))?$/.test(currentSourceKey)
        && next.actionClass === 'super'
      );
      const nextSourceKey = String(
        next.entry && (next.entry.mmdk_source_key || next.entry.mmdk_action_name || '')
          ? (next.entry.mmdk_source_key || next.entry.mmdk_action_name)
          : '',
      ).toUpperCase();
      const isAkiAutoMInto2Mh = (
        getComboCalcCharacterSlug() === 'aki'
        && normalizeCalcTokenKey(currentStepToken) === 'AUTOM'
        && normalizeCalcTokenKey(nextStepToken) === '2MH'
        && /^ATK_5MP(?:\(\d+\))?$/.test(currentSourceKey)
        && /^SPA_AKIDAKO_END(?:\(\d+\))?$/.test(nextSourceKey)
      );
      const hitAssumptionCancelStartOffset = (
        hitAssumption
        && isAki2hIntoSuper
        && !hasExplicitFollowupCancel
      )
        ? Math.min(1, Math.max(0, activeForVisual - 1))
        : (
          hitAssumption
            && isAkiAutoMInto2Mh
            ? Math.min(1, Math.max(0, activeForVisual - 1))
            : 0
        );
      const postHitStartupFrames = (
        hitAssumption
        && !normalIntoSpecialLikeCancel
        && !isFrameMeterFreezeOnHitEntry(current.entry)
      )
        ? Math.max(0, activeForVisual - 1)
        : 0;
      // When there's an explicit followup variant window, the next step's startup is
      // absorbed into the current step's recovery — cancel visually at the next hit frame.
      const nextFirstActiveForFold = (
        hasExplicitFollowupCancel && nonHitFollowupRoute
          ? Math.max(1, Number(next.firstActiveFrame) || 1)
          : 1
      );
      const followupStartForCancel = (
        nonHitFollowupRoute && followupStartFrame != null
          ? (
            hasExplicitFollowupCancel && nextFirstActiveForFold > 1
              ? Math.max(1, Number(followupStartFrame) + nextFirstActiveForFold - 1)
              : Math.max(1, Number(followupStartFrame) - 1)
          )
          : null
      );
      const driveRushCancelPoint = nextIsDriveRush
        ? Math.max(
          firstActiveForVisual,
          firstActiveForVisual + Math.min(1, Math.max(0, activeForVisual - 1)),
        )
        : null;
      const nonHitEarliestCancelPoint = firstActiveForVisual + Math.min(1, Math.max(0, activeForVisual - 1));
      const rawHitWindows = Array.isArray(current.entry && current.entry.mmdk_hits)
        ? current.entry.mmdk_hits
          .map((hit) => ({
            start: parseNumericText(hit && hit.start_frame),
            end: parseNumericText(hit && hit.end_frame),
          }))
          .filter((range) => (
            range.start != null
            && range.end != null
            && range.start > 0
            && range.end >= range.start
          ))
          .map((range) => ({
            start: Math.max(1, Number(range.start) || 1),
            end: Math.min(totalFramesForVisual, Math.max(1, Number(range.end) || 1)),
          }))
        : [];
      const hasMultipleHitWindowsCurrent = entryHasMultipleHitWindows(current.entry) || rawHitWindows.length > 1;
      const requestedHitCount = Math.max(0, Number(current.cancelHitCount) || 0);
      const hasExplicitRequestedHitCount = requestedHitCount > 0;
      let multiHitFallbackCancelPoint = null;
      if (hasMultipleHitWindowsCurrent) {
        let activeWindows = resolveEntryActiveWindows(
          current.entry,
          firstActiveForVisual,
          totalFramesForVisual,
          activeForVisual,
        );
        if ((!Array.isArray(activeWindows) || activeWindows.length <= 1) && rawHitWindows.length > 1) {
          activeWindows = rawHitWindows;
        }
        if (Array.isArray(activeWindows) && activeWindows.length) {
          if (requestedHitCount > 0) {
            const targetIndex = Math.min(activeWindows.length, requestedHitCount) - 1;
            const targetWindow = targetIndex >= 0 ? activeWindows[targetIndex] : null;
            const targetStart = targetWindow ? Number(targetWindow.start) : null;
            if (Number.isFinite(targetStart) && targetStart > 0) {
              multiHitFallbackCancelPoint = targetStart;
            }
          }
          activeWindows.forEach((window) => {
            if (multiHitFallbackCancelPoint != null) return;
            if (!window || typeof window !== 'object') return;
            const start = Number(window.start);
            if (!Number.isFinite(start) || start <= 0) return;
            if (multiHitFallbackCancelPoint == null || start > multiHitFallbackCancelPoint) {
              // Default cancel timing for multi-hit routes:
              // first active frame of the last active window.
              multiHitFallbackCancelPoint = start;
            }
          });
        }
        if (multiHitFallbackCancelPoint == null) {
          multiHitFallbackCancelPoint = firstActiveForVisual;
        }
      }
      const resolvedFollowupCancelPoint = (
        followupStartForCancel != null
          ? (
            hasMultipleHitWindowsCurrent
              && !hasExplicitRequestedHitCount
              && multiHitFallbackCancelPoint != null
              ? Math.max(followupStartForCancel, multiHitFallbackCancelPoint)
              : followupStartForCancel
          )
          : null
      );
      const earliestCancelPoint = (nextIsTcFollowup && repeatedToken)
        ? (firstActiveForVisual + activeForVisual)
        : (
          driveRushCancelPoint != null
            ? driveRushCancelPoint
            : (
              resolvedFollowupCancelPoint != null
                ? resolvedFollowupCancelPoint
                : (
                  hitAssumption
                    ? (firstActiveForVisual + hitAssumptionCancelStartOffset)
                    : (multiHitFallbackCancelPoint != null ? multiHitFallbackCancelPoint : nonHitEarliestCancelPoint)
                )
            )
        );
      const effectiveTotalFramesForVisual = (
        resolvedFollowupCancelPoint != null
          ? Math.max(totalFramesForVisual, Number(resolvedFollowupCancelPoint) || 0)
          : totalFramesForVisual
      );
      const guardedEarliestCancelPoint = (
        hasMultipleHitWindowsCurrent
        && !hasExplicitRequestedHitCount
        && multiHitFallbackCancelPoint != null
      )
        ? Math.max(earliestCancelPoint, multiHitFallbackCancelPoint)
        : earliestCancelPoint;
      const cancelPoint = Math.max(
        1,
        Math.min(effectiveTotalFramesForVisual, guardedEarliestCancelPoint + delayFrames),
      );
      const resolvedPostHitStartupFrames = Math.max(
        0,
        Math.min(postHitStartupFrames, cancelPoint - firstActiveForVisual),
      );
      current.visualDurationFrames = cancelPoint;
      current.visualFirstActiveFrame = firstActiveForVisual;
      current.visualPostActiveStartupFrames = resolvedPostHitStartupFrames;
      // When a named followup fold absorbs the next step's startup into the current
      // step's recovery (e.g. AKI 214PP - 6P), mark the next step so its startup
      // can be stripped from its visual display in a subsequent pass.
      if (hasExplicitFollowupCancel && nonHitFollowupRoute && followupStartForCancel != null) {
        next.visualFoldedFromParent = true;
      }
      if (hitAssumption) {
        current.visualActiveFrames = Math.max(
          1,
          Math.min(activeForVisual, 1 + hitAssumptionCancelStartOffset),
        );
      } else if (hasMultipleHitWindowsCurrent && multiHitFallbackCancelPoint != null) {
        // For multi-window attacks, keep the visual active span until the selected
        // cancel point (default: first active frame of last hit window).
        const activeSpanUntilCancel = Math.max(1, cancelPoint - (firstActiveForVisual - 1));
        current.visualActiveFrames = Math.max(
          1,
          activeSpanUntilCancel,
        );
      } else {
        // For projectile-proxy entries canceling into an explicit followup (e.g. AKI 214L -> 6 Any):
        // show only the spawn/bite frame (1F active), not the full projectile hit window.
        const proxyFollowupActiveCap = (
          current.entry && current.entry.mmdk_projectile_proxy
            && hasExplicitFollowupCancel && nonHitFollowupRoute
            ? 1
            : (Number(current.visualActiveFrames) || activeForVisual)
        );
        current.visualActiveFrames = Math.max(
          1,
          Math.min(proxyFollowupActiveCap, cancelPoint - (firstActiveForVisual - 1)),
        );
      }
    }

    // For intermediate canceled steps where the previous step absorbed their startup
    // into its recovery (e.g. 6P in 214PP - 6P > SA2), strip the startup from the
    // visual display so the segment starts at the active frame.
    for (let idx = 1; idx < resolvedSteps.length - 1; idx += 1) {
      if (!canceledStepFlags[idx]) continue;
      const step = resolvedSteps[idx];
      if (!step || !step.visualFoldedFromParent) continue;
      if (step.visualFirstActiveFrame != null && step.visualFirstActiveFrame > 1) {
        const startupToFold = step.visualFirstActiveFrame - 1;
        step.visualDurationFrames = Math.max(1, (step.visualDurationFrames || 1) - startupToFold);
        step.visualFirstActiveFrame = 1;
      }
      step.visualActiveFrames = 1;
    }

    for (let idx = 0; idx < resolvedSteps.length; idx += 1) {
      if (canceledStepFlags[idx]) continue;
      const step = resolvedSteps[idx];
      if (!step) continue;
      if (idx === resolvedSteps.length - 1) {
        const firstRaw = Math.max(1, Number(step.visualFirstActiveFrame || step.firstActiveFrame) || 1);
        const prevStep = idx > 0 ? resolvedSteps[idx - 1] : null;
        const prevIsCanceledNonHitRoute = !!(
          prevStep
          && prevStep.isCanceledForVisual
          && String(prevStep.actionClass || '').toLowerCase() === 'special'
          && !stepDealsDamage(prevStep.entry)
        );
        const prevIsNamedNonHitRoute = !!(
          prevStep
          && String(prevStep.actionClass || '').toLowerCase() === 'special'
          && !stepDealsDamage(prevStep.entry)
          && isCalcNamedFollowupByName(prevStep.entry, step.entry)
        );
        const prevSeparator = idx > 0
          ? String(stepDescriptors[idx - 1] && stepDescriptors[idx - 1].separatorToNext
            ? stepDescriptors[idx - 1].separatorToNext
            : '').trim()
          : '';
        // When the previous step folded this step's startup into its own recovery via an explicit
        // followup variant window (e.g. AKI 214L -> 6 Any), hit assumption is allowed even through
        // a '-' separator, and the startup will be stripped from this step's visual display.
        // Require window.start != null: a variant map with no timing (e.g. TC followups where
        // followup_child_variant names the TC child but followup_window is empty) must NOT fold
        // the child's startup — that's a normal TC cancel, not an absorbed-startup named route.
        const _prevFollowupWindow = (prevStep && prevStep.isCanceledForVisual && prevStep.entry && step.entry)
          ? matchParentFollowupVariantWindow(prevStep.entry, step.entry)
          : null;
        const prevHadExplicitFollowupFold = !!(
          _prevFollowupWindow != null
          && _prevFollowupWindow.start != null
          && Number(_prevFollowupWindow.start) > 0
        );
        // Keep full active windows when coming from non-hit route transitions
        // (e.g. Akidako follow-ups), based on move data rather than input separator.
        const isHitAssumption = (
          (isFrameMeterHitAssumptionEntry(step.entry) || isSpecialLikeStepToken(step.stepToken))
          && !prevIsCanceledNonHitRoute
          && !prevIsNamedNonHitRoute
          && (prevSeparator !== '-' || prevHadExplicitFollowupFold)
          && !isAkiAkidakoRouteFollowupStep(step)
        );
        const isMultiHitEntry = entryHasMultipleHitWindows(step.entry);
        const shouldCollapseHitAssumption = isHitAssumption && !isMultiHitEntry;
        const activeRaw = Math.max(1, Number(step.visualActiveFrames || step.activeFrames) || 1);
        const freezeOnHit = isFrameMeterFreezeOnHitEntry(step.entry);
        let assumedFirstActiveFrame = firstRaw;
        let postHitStartupFrames = 0;
        if (shouldCollapseHitAssumption && !freezeOnHit) {
          if (isMultiHitEntry) {
            const totalRaw = Math.max(1, Number(step.totalFrames) || 1);
            const windows = resolveEntryActiveWindows(step.entry, firstRaw, totalRaw, activeRaw);
            const lastWindow = Array.isArray(windows) && windows.length ? windows[windows.length - 1] : null;
            if (lastWindow) {
              const lastStart = Math.max(1, Number(lastWindow.start) || firstRaw);
              const lastEnd = Math.max(lastStart, Number(lastWindow.end) || lastStart);
              assumedFirstActiveFrame = Math.max(1, Math.min(totalRaw, lastStart));
              postHitStartupFrames = Math.max(0, lastEnd - lastStart);
            } else {
              postHitStartupFrames = Math.max(0, activeRaw - 1);
            }
          } else {
            postHitStartupFrames = Math.max(0, activeRaw - 1);
          }
        }
        const startupRaw = Math.max(0, assumedFirstActiveFrame - 1);
        const recoveryHitRaw = Number(step.recoveryOnHitFrames);
        const hasRecoveryHit = Number.isFinite(recoveryHitRaw) && recoveryHitRaw >= 0;

        if (shouldCollapseHitAssumption) {
          const isProjectileLike = /弾/.test(String(step.entry && step.entry.attribute ? step.entry.attribute : ''));
          const distanceLabel = String(combo && combo.distance ? combo.distance : '').trim();
          const allowProjectileTotalCollapse = (
            isProjectileLike
            && prevSeparator !== '>>'
            && distanceLabel !== 'å…ˆ端'
          );
          if (step.recoveryIsTotal) {
            if (allowProjectileTotalCollapse) {
              step.visualDurationFrames = Math.max(1, Number(step.totalFrames) || 1);
              step.visualFirstActiveFrame = Math.min(step.visualDurationFrames, assumedFirstActiveFrame);
              step.visualActiveFrames = 1;
              step.visualPostActiveStartupFrames = 0;
            }
          } else if (hasRecoveryHit) {
            step.visualDurationFrames = Math.max(1, startupRaw + 1 + postHitStartupFrames + recoveryHitRaw);
            step.visualFirstActiveFrame = Math.min(step.visualDurationFrames, assumedFirstActiveFrame);
            step.visualActiveFrames = 1;
            step.visualPostActiveStartupFrames = postHitStartupFrames;
          } else if (!isProjectileLike) {
            step.visualDurationFrames = Math.max(1, Number(step.totalFrames) || 1);
            step.visualFirstActiveFrame = Math.min(step.visualDurationFrames, assumedFirstActiveFrame);
            step.visualActiveFrames = 1;
            step.visualPostActiveStartupFrames = 0;
          }
        } else {
          step.visualFirstActiveFrame = firstRaw;
          step.visualActiveFrames = activeRaw;
          step.visualPostActiveStartupFrames = 0;
        }
        // When the previous step folded this step's startup into its own recovery,
        // shift the display to start at the active frame (no startup shown here),
        // and collapse active to 1 (hit on first active frame, like hit assumption).
        if (prevHadExplicitFollowupFold) {
          if (step.visualFirstActiveFrame != null && step.visualFirstActiveFrame > 1) {
            const startupToFold = step.visualFirstActiveFrame - 1;
            step.visualDurationFrames = Math.max(1, (step.visualDurationFrames || 1) - startupToFold);
            step.visualFirstActiveFrame = 1;
          }
          step.visualActiveFrames = 1;
        }
      } else {
        const nextStep = resolvedSteps[idx + 1];
        if (!nextStep || !nextStep.entry) continue;
        const linkType = String(
          stepDescriptors[idx] && stepDescriptors[idx].separatorToNext
            ? stepDescriptors[idx].separatorToNext
            : '',
        ).trim();
        const isHitAssumptionMid = (
          stepDealsDamage(step.entry)
          && (isFrameMeterHitAssumptionEntry(step.entry) || isSpecialLikeStepToken(step.stepToken))
          && linkType !== '-'
          && linkType !== '>>'
          && !isAkiAkidakoRouteFollowupStep(step)
          && !entryHasMultipleHitWindows(step.entry)
          && !hasParentFollowupVariantMap(step.entry)
        );
        if (!isHitAssumptionMid) continue;
        const firstRaw = Math.max(1, Number(step.visualFirstActiveFrame || step.firstActiveFrame) || 1);
        const startupRaw = Math.max(0, firstRaw - 1);
        const activeRaw = Math.max(1, Number(step.visualActiveFrames || step.activeFrames) || 1);
        const freezeOnHit = isFrameMeterFreezeOnHitEntry(step.entry);
        const postHitStartupFrames = freezeOnHit ? 0 : Math.max(0, activeRaw - 1);
        const recoveryHitRaw = Number(step.recoveryOnHitFrames);
        const hasRecoveryHit = Number.isFinite(recoveryHitRaw) && recoveryHitRaw >= 0;

        if (!step.recoveryIsTotal && hasRecoveryHit) {
          step.visualDurationFrames = Math.max(1, startupRaw + 1 + postHitStartupFrames + recoveryHitRaw);
        } else {
          step.visualDurationFrames = Math.max(1, Number(step.totalFrames) || 1);
        }
        step.visualFirstActiveFrame = Math.min(step.visualDurationFrames, firstRaw);
        step.visualActiveFrames = 1;
        step.visualPostActiveStartupFrames = postHitStartupFrames;
      }
    }
    // Global multi-hit cancel rule:
    // For canceled multi-hit steps, default cancel timing is the first active frame
    // of the last hit window, unless explicitly overridden via [n hit].
    for (let idx = 0; idx < resolvedSteps.length; idx += 1) {
      const step = resolvedSteps[idx];
      if (!step || !step.entry) continue;
      if (!step.isCanceledForVisual) continue;
      const windows = resolveEntryActiveWindows(
        step.entry,
        Math.max(1, Number(step.visualFirstActiveFrame || step.firstActiveFrame) || 1),
        Math.max(1, Number(step.totalFrames) || 1),
        Math.max(1, Number(step.visualActiveFrames || step.activeFrames) || 1),
      );
      if (!Array.isArray(windows) || windows.length <= 1) continue;
      const requestedHitCount = Math.max(0, Number(step.cancelHitCount) || 0);
      const targetIndex = requestedHitCount > 0
        ? Math.min(windows.length, requestedHitCount) - 1
        : (windows.length - 1);
      const targetWindow = windows[targetIndex] || windows[windows.length - 1];
      if (!targetWindow) continue;
      const targetStart = Math.max(1, Number(targetWindow.start) || 1);
      const firstActive = Math.max(1, Number(step.visualFirstActiveFrame || step.firstActiveFrame) || 1);
      const currentVisualDuration = Math.max(1, Number(step.visualDurationFrames || step.totalFrames) || 1);
      const enforcedVisualDuration = Math.max(currentVisualDuration, targetStart);
      step.visualDurationFrames = enforcedVisualDuration;
      step.visualFirstActiveFrame = firstActive;
      step.visualActiveFrames = Math.max(
        1,
        Number(step.visualActiveFrames) || 1,
        targetStart - (firstActive - 1),
      );
    }
    const lastStep = resolvedSteps[resolvedSteps.length - 1];
    const totalTimelineFrames = Math.max(0, elapsed);
    return {
      character,
      mode,
      comboRef: combo,
      tokenMap,
      stepTokens,
      resolvedSteps,
      totalTimelineFrames,
      finalRecoveryEndFrameAbs: lastStep.recoveryEndFrameAbs,
    };
  }

  const FRAME_METER_SUMMARY_V2_PREFIX = 'FM39|';
  const FRAME_METER_SEGMENT_TYPE_TO_TOKEN = Object.freeze({
    startup: 'S',
    active: 'A',
    recovery: 'R',
    delay: 'D',
  });
  const FRAME_METER_SEGMENT_TOKEN_TO_TYPE = Object.freeze({
    S: 'startup',
    A: 'active',
    R: 'recovery',
    D: 'delay',
  });
  const FRAME_METER_STATE_TO_STORAGE_TOKEN = Object.freeze({
    'complete-invincible': 'CI',
    'atk-projectile-invincible': 'AP',
    'atk-throw-invincible': 'AT',
    'projectile-invincible': 'PI',
    parry: 'PA',
    projectile: 'PR',
  });
  const FRAME_METER_STORAGE_TOKEN_TO_STATE = Object.freeze({
    CI: 'complete-invincible',
    AP: 'atk-projectile-invincible',
    AT: 'atk-throw-invincible',
    PI: 'projectile-invincible',
    PA: 'parry',
    PR: 'projectile',
  });

  function resolveFrameMeterStateKindForStorage(segment, sourceIndex, precomputedRanges = null) {
    if (!segment || typeof segment !== 'object') return '';
    const explicit = String(segment.stateKind || '').trim();
    if (explicit) {
      if (segment.type === 'active' && FRAME_METER_SUPPRESS_ON_ACTIVE_STATES.has(explicit)) return '';
      return explicit;
    }
    const count = Math.max(0, Number(segment.count) || 0);
    const idx = Math.max(0, Math.min(count - 1, Number(sourceIndex) || 0));
    const frameInMove = Math.max(1, Number(segment.frameStartInMove) || 1) + idx;
    const kind = resolveFrameMeterStateKind(
      segment.entry,
      frameInMove,
      segment,
      precomputedRanges,
    );
    if (!kind) return '';
    if (segment.type === 'active' && FRAME_METER_SUPPRESS_ON_ACTIVE_STATES.has(kind)) return '';
    return kind;
  }

  function normalizeFrameMeterSegmentsForStorage(segments) {
    if (!Array.isArray(segments) || !segments.length) return [];
    const out = [];
    segments.forEach((segment) => {
      if (!segment || typeof segment !== 'object') return;
      const type = String(segment.type || '').trim().toLowerCase();
      const count = Math.max(0, Number(segment.count) || 0);
      if (!FRAME_METER_SEGMENT_TYPE_TO_TOKEN[type] || !count) return;
      const ranges = segment.entry ? getEntryFrameMeterStateRanges(segment.entry, segment) : null;
      let runType = type;
      let runState = null;
      let runCount = 0;
      const flushRun = () => {
        if (!runType || runCount <= 0) return;
        const stateKind = runState || '';
        const prev = out.length ? out[out.length - 1] : null;
        if (prev && prev.type === runType && String(prev.stateKind || '') === stateKind) {
          prev.count += runCount;
        } else {
          out.push({ type: runType, count: runCount, stateKind });
        }
      };
      for (let idx = 0; idx < count; idx += 1) {
        const stateKind = resolveFrameMeterStateKindForStorage(segment, idx, ranges);
        if (runState == null) {
          runState = stateKind;
          runCount = 1;
          continue;
        }
        if (runState === stateKind) {
          runCount += 1;
        } else {
          flushRun();
          runState = stateKind;
          runCount = 1;
        }
      }
      flushRun();
    });
    return out;
  }

  function serializeFrameMeterSegmentsForStorage(segments) {
    const normalized = normalizeFrameMeterSegmentsForStorage(segments);
    if (!normalized.length) return '';
    const body = normalized.map((segment) => {
      const token = FRAME_METER_SEGMENT_TYPE_TO_TOKEN[segment.type];
      const stateToken = FRAME_METER_STATE_TO_STORAGE_TOKEN[String(segment.stateKind || '')] || '';
      if (stateToken) return `${token}${segment.count}~${stateToken}`;
      return `${token}${segment.count}`;
    }).join('|');
    return `${FRAME_METER_SUMMARY_V2_PREFIX}${body}`;
  }

  function parseFrameMeterSummaryV2(frameMeterText) {
    const raw = String(frameMeterText == null ? '' : frameMeterText).trim();
    if (!raw || !raw.startsWith(FRAME_METER_SUMMARY_V2_PREFIX)) return null;
    const body = raw.slice(FRAME_METER_SUMMARY_V2_PREFIX.length).trim();
    if (!body) return [];
    const parts = body.split('|').map((part) => String(part || '').trim()).filter(Boolean);
    if (!parts.length) return [];
    const segments = [];
    parts.forEach((part) => {
      const match = part.match(/^([SARD])(\d+)(?:~([A-Z]{2}))?$/);
      if (!match) return;
      const type = FRAME_METER_SEGMENT_TOKEN_TO_TYPE[match[1]] || '';
      const count = Math.max(0, Number(match[2]) || 0);
      const stateKind = FRAME_METER_STORAGE_TOKEN_TO_STATE[String(match[3] || '')] || '';
      if (!type || !count) return;
      const activeFrames = type === 'active' ? count : 0;
      segments.push({
        type,
        count,
        stateKind,
        entry: null,
        stepToken: '[FM2]',
        totalFrames: count,
        firstActiveFrame: type === 'active' ? 1 : 0,
        activeFrames,
        frameStartInMove: 1,
      });
    });
    return segments;
  }

  function computeFrameMeterFromTimeline(timeline) {
    if (!timeline || !Array.isArray(timeline.resolvedSteps) || !timeline.resolvedSteps.length) return '';
    const segments = buildFrameMeterVisualSegmentsFromTimeline(timeline);
    return serializeFrameMeterSegmentsForStorage(segments);
  }

  function buildFrameMeterVisualSegmentsFromSummary(frameMeterText) {
    const v2 = parseFrameMeterSummaryV2(frameMeterText);
    return Array.isArray(v2) ? v2 : [];
  }

  function isAkiSa1FrameMeterProfileStep(step) {
    if (!step || !step.entry || getComboCalcCharacterSlug() !== 'aki') return false;
    const token = normalizeCalcTokenKey(step.stepToken || '');
    if (token === '236236K' || token === '236236L' || token === 'HSP' || token === '6HSP') return true;
    const source = String(step.entry.mmdk_source_key || step.entry.mmdk_action_name || '').toUpperCase();
    return /^SAA_01_START(?:\(\d+\))?$/.test(source);
  }

  function isAki236AnyAnyFrameMeterProfileStep(step) {
    if (!step || !step.entry || getComboCalcCharacterSlug() !== 'aki') return false;
    const token = normalizeCalcTokenKey(step.stepToken || '');
    if (token === '236ANYANY') return true;
    const source = String(step.entry.mmdk_source_key || step.entry.mmdk_action_name || '').toUpperCase();
    return /^SPA_JATOBEN_EX_START(?:\(\d+\))?$/.test(source);
  }

  function isAki2MhAnyFrameMeterProfileStep(timeline, stepIndex) {
    if (!timeline || !Array.isArray(timeline.resolvedSteps) || getComboCalcCharacterSlug() !== 'aki') return false;
    const step = timeline.resolvedSteps[stepIndex];
    if (!step || !step.entry) return false;
    if (normalizeCalcTokenKey(step.stepToken || '') !== '2MH') return false;

    const source = String(step.entry.mmdk_source_key || step.entry.mmdk_action_name || '')
      .toUpperCase()
      .replace(/\s+/g, '');

    const next = timeline.resolvedSteps[stepIndex + 1];
    if (!next || !next.entry) return false;
    const nextToken = normalizeCalcTokenKey(next.stepToken || '');
    const nextSource = String(next.entry.mmdk_source_key || next.entry.mmdk_action_name || '')
      .toUpperCase()
      .replace(/\s+/g, '');

    const currentLooksAkidakoEnd = /^SPA_AKIDAKO_END(?:\(\d+\))?$/.test(source);
    const nextLooksAkidakoRoute = /^SPA_AKIDAKO_/.test(nextSource);
    const nextIsAnyRoute = nextToken === 'ANY' || nextToken === '2ANY' || nextToken === '4ANY' || nextToken === '6ANY';

    return (currentLooksAkidakoEnd || nextLooksAkidakoRoute) && nextIsAnyRoute;
  }

  function isAki2MhAnyNonCancelTransition(currentStep, nextStep, currentStepToken, nextStepToken) {
    if (getComboCalcCharacterSlug() !== 'aki') return false;
    if (!currentStep || !nextStep || !currentStep.entry || !nextStep.entry) return false;
    if (normalizeCalcTokenKey(currentStepToken || '') !== '2MH') return false;
    const nextKey = normalizeCalcTokenKey(nextStepToken || '');
    if (nextKey !== 'ANY' && nextKey !== '2ANY' && nextKey !== '4ANY' && nextKey !== '6ANY') return false;
    const currentSource = String(
      currentStep.entry.mmdk_source_key || currentStep.entry.mmdk_action_name || '',
    ).toUpperCase().replace(/\s+/g, '');
    const nextSource = String(
      nextStep.entry.mmdk_source_key || nextStep.entry.mmdk_action_name || '',
    ).toUpperCase().replace(/\s+/g, '');
    return (
      /^SPA_AKIDAKO_END(?:\(\d+\))?$/.test(currentSource)
      && /^SPA_AKIDAKO_/.test(nextSource)
    );
  }

  function isAkiAkidakoRouteFollowupStep(step) {
    if (!step || !step.entry) return false;
    const token = normalizeCalcTokenKey(step.stepToken || '');
    if (token === 'ANY' || token === '2ANY' || token === '4ANY' || token === '6ANY') return true;
    const source = String(step.entry.mmdk_source_key || step.entry.mmdk_action_name || '')
      .toUpperCase()
      .replace(/\s+/g, '');
    return /^SPA_AKIDAKO_/.test(source);
  }

  function isAkiPoisonedBeforeTimelineStep(timeline, stepIndex) {
    if (!timeline || !Array.isArray(timeline.resolvedSteps)) return false;
    if (getComboCalcCharacterSlug() !== 'aki') return false;
    const combo = timeline.comboRef && typeof timeline.comboRef === 'object'
      ? timeline.comboRef
      : null;
    let poisoned = isComboStartingPoisoned(combo);
    const capped = Math.max(0, Math.min(Number(stepIndex) || 0, timeline.resolvedSteps.length));
    for (let i = 0; i < capped; i += 1) {
      const prev = timeline.resolvedSteps[i];
      const entry = prev && prev.entry ? prev.entry : null;
      if (!entry) continue;
      const applies = entry.applies_poison_on_hit === true;
      const blooms = entryTriggersPoisonBloom(entry);
      const bloomTriggers = shouldStepTriggerAkiBloom({ blooms }, poisoned);
      if (bloomTriggers) poisoned = false;
      if (applies && !bloomTriggers) poisoned = true;
    }
    return poisoned;
  }

  function buildFrameMeterVisualSegmentsFromTimeline(timeline) {
    if (!timeline || !Array.isArray(timeline.resolvedSteps)) return [];
    const segments = [];
    const skippedStepIndices = new Set();
    timeline.resolvedSteps.forEach((step, stepIndex) => {
      if (skippedStepIndices.has(stepIndex)) return;
      if (!step || !step.entry) return;

      const pushSeg = (segment) => {
        if (!segment || typeof segment !== 'object') return;
        if (segment.stepIndex == null) segment.stepIndex = stepIndex;
        segments.push(segment);
      };

      if (step.frameMeterDiPcFirstHit === true) {
        const profile = FRAME_METER_DI_PC_FIRST_HIT_PROFILE;
        const totalFrames = Math.max(
          1,
          profile.startup + profile.active1 + profile.invincibleGap + profile.active2 + profile.invincibleRecovery,
        );
        const invGapStart = profile.startup + profile.active1 + 1;
        const secondActiveStart = invGapStart + profile.invincibleGap;
        const invRecoveryStart = secondActiveStart + profile.active2;

        if (profile.startup > 0) {
          pushSeg({
            type: 'startup',
            startupRole: 'pre',
            count: profile.startup,
            entry: step.entry,
            stepToken: step.stepToken,
            totalFrames,
            firstActiveFrame: profile.startup + 1,
            activeFrames: profile.active1,
            frameStartInMove: 1,
          });
        }
        if (profile.active1 > 0) {
          pushSeg({
            type: 'active',
            count: profile.active1,
            entry: step.entry,
            stepToken: step.stepToken,
            totalFrames,
            firstActiveFrame: profile.startup + 1,
            activeFrames: profile.active1,
            frameStartInMove: profile.startup + 1,
          });
        }
        if (profile.invincibleGap > 0) {
          pushSeg({
            type: 'recovery',
            count: profile.invincibleGap,
            entry: step.entry,
            stepToken: step.stepToken,
            totalFrames,
            firstActiveFrame: secondActiveStart,
            activeFrames: profile.active2,
            frameStartInMove: invGapStart,
            customStateRanges: [{ kind: 'complete-invincible', start: invGapStart, end: invGapStart + profile.invincibleGap - 1 }],
          });
        }
        if (profile.active2 > 0) {
          pushSeg({
            type: 'active',
            count: profile.active2,
            entry: step.entry,
            stepToken: step.stepToken,
            totalFrames,
            firstActiveFrame: secondActiveStart,
            activeFrames: profile.active2,
            frameStartInMove: secondActiveStart,
          });
        }
        if (profile.invincibleRecovery > 0) {
          pushSeg({
            type: 'recovery',
            count: profile.invincibleRecovery,
            entry: step.entry,
            stepToken: step.stepToken,
            totalFrames,
            firstActiveFrame: secondActiveStart,
            activeFrames: profile.active2,
            frameStartInMove: invRecoveryStart,
            customStateRanges: [{
              kind: 'complete-invincible',
              start: invRecoveryStart,
              end: invRecoveryStart + profile.invincibleRecovery - 1,
            }],
          });
        }
        return;
      }
      if (isAkiSa1FrameMeterProfileStep(step)) {
        const profile = FRAME_METER_AKI_SA1_HIT_PROFILE;
        const totalFrames = Math.max(
          1,
          profile.startup
          + profile.active1
          + profile.invincible1
          + profile.projectile1
          + profile.invincible2
          + profile.projectile2
          + profile.invincible3,
        );
        let cursor = 1;
        const pushSegment = (segment) => {
          if (!segment || !segment.count || segment.count <= 0) return;
          pushSeg(segment);
          cursor += segment.count;
        };
        pushSegment({
          type: 'startup',
          startupRole: 'pre',
          count: profile.startup,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: profile.startup + 1,
          activeFrames: profile.active1,
          frameStartInMove: cursor,
        });
        pushSegment({
          type: 'active',
          count: profile.active1,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: profile.startup + 1,
          activeFrames: profile.active1,
          frameStartInMove: cursor,
        });
        const inv1Start = cursor;
        pushSegment({
          type: 'recovery',
          count: profile.invincible1,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: profile.startup + 1,
          activeFrames: profile.active1,
          frameStartInMove: inv1Start,
          customStateRanges: [{ kind: 'complete-invincible', start: inv1Start, end: inv1Start + profile.invincible1 - 1 }],
        });
        const proj1Start = cursor;
        pushSegment({
          type: 'active',
          count: profile.projectile1,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: proj1Start,
          activeFrames: profile.projectile1,
          frameStartInMove: proj1Start,
          customStateRanges: [{ kind: 'projectile', start: proj1Start, end: proj1Start }],
        });
        const inv2Start = cursor;
        pushSegment({
          type: 'recovery',
          count: profile.invincible2,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: proj1Start,
          activeFrames: profile.projectile1,
          frameStartInMove: inv2Start,
          customStateRanges: [{ kind: 'complete-invincible', start: inv2Start, end: inv2Start + profile.invincible2 - 1 }],
        });
        const proj2Start = cursor;
        pushSegment({
          type: 'active',
          count: profile.projectile2,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: proj2Start,
          activeFrames: profile.projectile2,
          frameStartInMove: proj2Start,
          customStateRanges: [{ kind: 'projectile', start: proj2Start, end: proj2Start }],
        });
        const inv3Start = cursor;
        pushSegment({
          type: 'recovery',
          count: profile.invincible3,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: proj2Start,
          activeFrames: profile.projectile2,
          frameStartInMove: inv3Start,
          customStateRanges: [{ kind: 'complete-invincible', start: inv3Start, end: inv3Start + profile.invincible3 - 1 }],
        });
        return;
      }
      // Generic handler for mmdk_projectile_proxy entries (e.g. any multi-phase projectile super).
      // Derives phase structure from mmdk_hits: each hit entry = one projectile burst phase.
      // Phase durations are proportional to DB hit-window spans; timing anchors from entry metadata.
      // Multi-phase projectile proxy: mmdk_projectile_spawn_start is well beyond first_active_frame,
      // meaning the projectile spawns late (e.g. SA2 purple mist — hit windows start at DB frame 95
      // while first_active_frame is 7). Regular projectile moves have their hit window right at
      // first_active_frame and should fall through to the generic path instead.
      const _projSpawnStart = Number(step.entry && step.entry.mmdk_projectile_spawn_start) || 0;
      const _projFirstActive = Math.max(1, Number(step.visualFirstActiveFrame || step.firstActiveFrame) || 1);
      // Use the original (unmodified) first active frame for the spawn-delay check, not the visual one.
      // visualFirstActiveFrame may be set to 1 by a followup-fold startup strip, which would
      // falsely trigger this handler for moves like SPA_ShienTui (spawn=12, orig firstActive=13).
      const _projFirstActiveOrig = Math.max(1, Number(step.firstActiveFrame) || 1);
      if (
        step.entry.mmdk_projectile_proxy
        && Array.isArray(step.entry.mmdk_hits)
        && step.entry.mmdk_hits.length
        && _projSpawnStart > _projFirstActiveOrig * 3
        && !step.entry.mmdk_projectile_chain_hits
      ) {
        const totalFrames = Math.max(1, Number(step.visualDurationFrames || step.totalFrames) || 1);
        const firstActive = _projFirstActive;
        const startupCount = Math.max(0, firstActive - 1);
        const recovText = String(step.entry.recovery || '');
        const recovParsed = parseFirstPositiveFrameCountFromText(recovText);
        const finalRecovery = (recovParsed != null && recovParsed > 0)
          ? recovParsed
          : Math.max(1, Math.round(totalFrames * 0.35));
        const middleSpan = Math.max(1, totalFrames - startupCount - finalRecovery);
        const sortedHits = step.entry.mmdk_hits
          .filter((h) => h && parseNumericText(h.start_frame) != null)
          .sort((a, b) => (parseNumericText(a.start_frame) || 0) - (parseNumericText(b.start_frame) || 0));
        const dbDurations = sortedHits.map((h) => {
          const s = parseNumericText(h.start_frame) || 0;
          const e = parseNumericText(h.end_frame) || s;
          return Math.max(1, e - s);
        });
        const totalDbDuration = dbDurations.reduce((a, b) => a + b, 0) || 1;
        let cursor = 1;
        const pushLocal = (seg) => {
          if (!seg || !seg.count || seg.count <= 0) return;
          pushSeg(seg);
          cursor += seg.count;
        };
        const totalActiveFrames = middleSpan;
        if (startupCount > 0) {
          pushLocal({
            type: 'startup', startupRole: 'pre', count: startupCount,
            entry: step.entry, stepToken: step.stepToken,
            totalFrames, firstActiveFrame: firstActive, activeFrames: totalActiveFrames,
            frameStartInMove: cursor,
          });
        }
        let remaining = middleSpan;
        for (let i = 0; i < sortedHits.length; i++) {
          const isLast = i === sortedHits.length - 1;
          const phFrames = isLast
            ? remaining
            : Math.max(1, Math.round(middleSpan * dbDurations[i] / totalDbDuration));
          remaining -= phFrames;
          if (phFrames > 0) {
            const phStart = cursor;
            pushLocal({
              type: 'active', count: phFrames,
              entry: step.entry, stepToken: step.stepToken,
              totalFrames, firstActiveFrame: firstActive, activeFrames: totalActiveFrames,
              frameStartInMove: phStart,
              customStateRanges: [{ kind: 'projectile', start: phStart, end: phStart + phFrames - 1 }],
            });
          }
        }
        if (finalRecovery > 0) {
          pushLocal({
            type: 'recovery', count: finalRecovery,
            entry: step.entry, stepToken: step.stepToken,
            totalFrames, firstActiveFrame: firstActive, activeFrames: totalActiveFrames,
            frameStartInMove: cursor,
          });
        }
        return;
      }
      if (!step.isCanceledForVisual && isAki236AnyAnyFrameMeterProfileStep(step)) {
        const poisonedBeforeStep = isAkiPoisonedBeforeTimelineStep(timeline, stepIndex);
        const profile = poisonedBeforeStep
          ? FRAME_METER_AKI_236_ANY_ANY_PROFILE.bloom
          : FRAME_METER_AKI_236_ANY_ANY_PROFILE.normal;
        const totalFrames = Math.max(
          1,
          profile.startup
          + profile.active1
          + profile.invincible1
          + profile.active2
          + profile.invincible2
          + (profile.active3 || 0)
          + (profile.invincible3 || 0),
        );
        let cursor = 1;
        const pushSegment = (segment) => {
          if (!segment || !segment.count || segment.count <= 0) return;
          pushSeg(segment);
          cursor += segment.count;
        };
        pushSegment({
          type: 'startup',
          startupRole: 'pre',
          count: profile.startup,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: profile.startup + 1,
          activeFrames: profile.active1,
          frameStartInMove: cursor,
        });
        pushSegment({
          type: 'active',
          count: profile.active1,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: profile.startup + 1,
          activeFrames: profile.active1,
          frameStartInMove: cursor,
        });
        const inv1Start = cursor;
        pushSegment({
          type: 'recovery',
          count: profile.invincible1,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: profile.startup + 1,
          activeFrames: profile.active1,
          frameStartInMove: inv1Start,
          customStateRanges: [{ kind: 'complete-invincible', start: inv1Start, end: inv1Start + profile.invincible1 - 1 }],
        });
        const active2Start = cursor;
        pushSegment({
          type: 'active',
          count: profile.active2,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: active2Start,
          activeFrames: profile.active2,
          frameStartInMove: active2Start,
        });
        const inv2Start = cursor;
        pushSegment({
          type: 'recovery',
          count: profile.invincible2,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: active2Start,
          activeFrames: profile.active2,
          frameStartInMove: inv2Start,
          customStateRanges: [{ kind: 'complete-invincible', start: inv2Start, end: inv2Start + profile.invincible2 - 1 }],
        });
        if ((profile.active3 || 0) > 0) {
          const active3Start = cursor;
          pushSegment({
            type: 'active',
            count: profile.active3,
            entry: step.entry,
            stepToken: step.stepToken,
            totalFrames,
            firstActiveFrame: active3Start,
            activeFrames: profile.active3,
            frameStartInMove: active3Start,
          });
          if ((profile.invincible3 || 0) > 0) {
            const inv3Start = cursor;
            pushSegment({
              type: 'recovery',
              count: profile.invincible3,
              entry: step.entry,
              stepToken: step.stepToken,
              totalFrames,
              firstActiveFrame: active3Start,
              activeFrames: profile.active3,
              frameStartInMove: inv3Start,
              customStateRanges: [{
                kind: 'complete-invincible',
                start: inv3Start,
                end: inv3Start + profile.invincible3 - 1,
              }],
            });
          }
        }
        return;
      }
      if (isAki2MhAnyFrameMeterProfileStep(timeline, stepIndex)) {
        const profile = FRAME_METER_AKI_2MH_ANY_PROFILE;
        const totalFrames = Math.max(
          1,
          profile.startup + profile.active1 + profile.recovery1 + profile.active2 + profile.recovery2,
        );
        let cursor = 1;
        const pushSegment = (segment) => {
          if (!segment || !segment.count || segment.count <= 0) return;
          pushSeg(segment);
          cursor += segment.count;
        };
        pushSegment({
          type: 'startup',
          startupRole: 'pre',
          count: profile.startup,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: profile.startup + 1,
          activeFrames: profile.active1,
          frameStartInMove: cursor,
        });
        pushSegment({
          type: 'active',
          count: profile.active1,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: profile.startup + 1,
          activeFrames: profile.active1,
          frameStartInMove: cursor,
        });
        pushSegment({
          type: 'recovery',
          count: profile.recovery1,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: profile.startup + 1,
          activeFrames: profile.active1,
          frameStartInMove: cursor,
        });
        pushSegment({
          type: 'active',
          count: profile.active2,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: profile.startup + profile.active1 + profile.recovery1 + 1,
          activeFrames: profile.active2,
          frameStartInMove: cursor,
        });
        pushSegment({
          type: 'recovery',
          count: profile.recovery2,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: profile.startup + profile.active1 + profile.recovery1 + 1,
          activeFrames: profile.active2,
          frameStartInMove: cursor,
        });
        skippedStepIndices.add(stepIndex + 1);
        return;
      }
      const totalFrames = Math.max(1, Number(step.visualDurationFrames || step.totalFrames) || 0);
      const driveRushKind = String(step.frameMeterDriveRushKind || '').toLowerCase();
      if (driveRushKind === 'cr') {
        pushSeg({
          type: 'startup',
          startupRole: 'cr',
          count: totalFrames,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: Math.max(1, totalFrames + 1),
          activeFrames: 0,
          frameStartInMove: 1,
        });
        return;
      }
      if (driveRushKind === 'dr') {
        const parryFrames = Math.max(0, Math.min(FRAME_METER_DRIVE_RUSH_PARRY_FRAMES, totalFrames));
        if (parryFrames > 0) {
          pushSeg({
            type: 'startup',
            startupRole: 'dr-parry',
            stateKind: 'parry',
            count: parryFrames,
            entry: step.entry,
            stepToken: step.stepToken,
            totalFrames,
            firstActiveFrame: 1,
            activeFrames: parryFrames,
            frameStartInMove: 1,
          });
        }
        const startupFrames = Math.max(0, totalFrames - parryFrames);
        if (startupFrames > 0) {
          pushSeg({
            type: 'startup',
            startupRole: 'dr',
            count: startupFrames,
            entry: step.entry,
            stepToken: step.stepToken,
            totalFrames,
            firstActiveFrame: Math.max(1, parryFrames + 1),
            activeFrames: Math.max(1, parryFrames),
            frameStartInMove: Math.max(1, parryFrames + 1),
          });
        }
        return;
      }
      const hasActiveData = entryHasUsableActiveData(step.entry);
      const startupOnlyNonHitRoute = (
        !hasActiveData
        && (
          !!step.isCanceledForVisual
          || String(step.actionClass || '').toLowerCase() === 'special'
        )
        && !stepDealsDamage(step.entry)
      );
      if (startupOnlyNonHitRoute) {
        pushSeg({
          type: 'startup',
          startupRole: 'route',
          count: totalFrames,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame: Math.max(1, totalFrames + 1),
          activeFrames: 0,
          frameStartInMove: 1,
        });
        return;
      }
      const firstActiveFrame = Math.max(1, Number(step.visualFirstActiveFrame || step.firstActiveFrame) || 1);
      const startupFrames = Math.max(0, firstActiveFrame - 1);
      let postActiveStartupFrames = Math.max(0, Number(step.visualPostActiveStartupFrames) || 0);
      let activeRaw = step.visualActiveFrames != null
        ? step.visualActiveFrames
        : (step.activeFrames != null
          ? step.activeFrames
          : (hasActiveData ? resolveEntryActiveFrames(step.entry, firstActiveFrame, totalFrames) : 1));
      // Do not apply additional first-hit fallback here.
      // Timeline construction already resolves hit-assumption / route logic.
      const activeBudget = Math.max(1, totalFrames - startupFrames - postActiveStartupFrames);
      const activeFrames = Math.max(1, Math.min(activeBudget, Number(activeRaw) || 1));
      const activeWindows = resolveEntryActiveWindows(step.entry, firstActiveFrame, totalFrames, activeFrames);
      const canUseDisjointWindows = postActiveStartupFrames === 0 && activeWindows.length > 1;

      // Multi-hit chained projectile: show 1A per discrete bite with gap frames between them.
      // Triggered for moves where hits come from BranchKey SHOT_HIT_COUNT_0 chains (e.g. AKI 214PP).
      if (
        step.entry && step.entry.mmdk_projectile_proxy
        && step.entry.mmdk_projectile_chain_hits
        && Array.isArray(step.entry.mmdk_hits)
        && step.entry.mmdk_hits.length >= 2
      ) {
        const chainHits = step.entry.mmdk_hits
          .filter((h) => h && parseNumericText(h.start_frame) != null)
          .sort((a, b) => (parseNumericText(a.start_frame) || 0) - (parseNumericText(b.start_frame) || 0));
        if (chainHits.length >= 2) {
          let cursor = 1;
          const pushLocal = (seg) => {
            if (seg && seg.count > 0) {
              pushSeg(seg);
              cursor += seg.count;
            }
          };
          for (let i = 0; i < chainHits.length; i++) {
            const hitStart = (parseNumericText(chainHits[i].start_frame) || 0) + 1; // 0-indexed → 1-indexed
            const hitEndRaw = parseNumericText(chainHits[i].end_frame);
            const hitEnd = hitEndRaw != null ? hitEndRaw + 1 : hitStart; // 0-indexed → 1-indexed
            const activeCount = Math.max(1, hitEnd - hitStart + 1);
            if (hitStart > cursor) {
              pushLocal({
                type: i === 0 ? 'startup' : 'recovery',
                ...(i === 0 ? { startupRole: 'pre' } : {}),
                count: hitStart - cursor,
                entry: step.entry,
                stepToken: step.stepToken,
                totalFrames,
                firstActiveFrame: hitStart,
                activeFrames: activeCount,
                frameStartInMove: cursor,
              });
            }
            pushLocal({
              type: 'active',
              count: activeCount,
              entry: step.entry,
              stepToken: step.stepToken,
              totalFrames,
              firstActiveFrame: hitStart,
              activeFrames: activeCount,
              frameStartInMove: hitStart,
              customStateRanges: [{ kind: 'projectile', start: hitStart, end: hitEnd }],
            });
          }
          if (cursor <= totalFrames) {
            pushLocal({
              type: 'recovery',
              count: totalFrames - cursor + 1,
              entry: step.entry,
              stepToken: step.stepToken,
              totalFrames,
              firstActiveFrame: cursor,
              activeFrames: 1,
              frameStartInMove: cursor,
            });
          }
          return;
        }
      }

      if (canUseDisjointWindows) {
        let cursor = 1;
        let seenActiveWindow = false;
        activeWindows.forEach((window) => {
          const windowStart = Math.max(cursor, Math.max(1, Number(window.start) || 1));
          const windowEnd = Math.min(totalFrames, Math.max(windowStart, Number(window.end) || windowStart));
          if (windowStart > cursor) {
            const gapType = seenActiveWindow ? 'recovery' : 'startup';
            pushSeg({
              type: gapType,
              ...(gapType === 'startup' ? { startupRole: 'pre' } : {}),
              count: windowStart - cursor,
              entry: step.entry,
              stepToken: step.stepToken,
              totalFrames,
              firstActiveFrame: windowStart,
              activeFrames: Math.max(1, windowEnd - windowStart + 1),
              frameStartInMove: cursor,
            });
          }
          pushSeg({
            type: 'active',
            count: Math.max(1, windowEnd - windowStart + 1),
            entry: step.entry,
            stepToken: step.stepToken,
            totalFrames,
            firstActiveFrame: windowStart,
            activeFrames: Math.max(1, windowEnd - windowStart + 1),
            frameStartInMove: windowStart,
          });
          seenActiveWindow = true;
          cursor = windowEnd + 1;
        });

        if (cursor <= totalFrames) {
          pushSeg({
            type: 'recovery',
            count: totalFrames - cursor + 1,
            entry: step.entry,
            stepToken: step.stepToken,
            totalFrames,
            firstActiveFrame,
            activeFrames,
            frameStartInMove: cursor,
          });
        }
        return;
      }

      const recoveryFrames = Math.max(0, totalFrames - startupFrames - activeFrames - postActiveStartupFrames);

      if (startupFrames > 0) {
        pushSeg({
          type: 'startup',
          startupRole: 'pre',
          count: startupFrames,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame,
          activeFrames,
          frameStartInMove: 1,
        });
      }
      if (activeFrames > 0) {
        const activeSegStart = startupFrames + 1;
        const isProxyActive = !!(step.entry && step.entry.mmdk_projectile_proxy);
        pushSeg({
          type: 'active',
          count: activeFrames,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame,
          activeFrames,
          frameStartInMove: activeSegStart,
          ...(isProxyActive ? {
            customStateRanges: [{ kind: 'projectile', start: activeSegStart, end: activeSegStart + activeFrames - 1 }],
          } : {}),
        });
      }
      if (postActiveStartupFrames > 0) {
        pushSeg({
          type: 'startup',
          startupRole: 'post',
          count: postActiveStartupFrames,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame,
          activeFrames,
          frameStartInMove: startupFrames + activeFrames + 1,
        });
      }
      if (recoveryFrames > 0) {
        pushSeg({
          type: 'recovery',
          count: recoveryFrames,
          entry: step.entry,
          stepToken: step.stepToken,
          totalFrames,
          firstActiveFrame,
          activeFrames,
          frameStartInMove: startupFrames + activeFrames + postActiveStartupFrames + 1,
        });
      }
      const linkDelayFrames = Math.max(0, Number(step.linkDelayFrames) || 0);
      if (linkDelayFrames > 0 && stepIndex < timeline.resolvedSteps.length - 1) {
        pushSeg({
          type: 'delay',
          count: linkDelayFrames,
          entry: null,
          stepToken: '[DELAY]',
          totalFrames: linkDelayFrames,
          firstActiveFrame: 1,
          activeFrames: 0,
          frameStartInMove: 1,
        });
      }
    });
    return segments;
  }

  const frameMeterEntryStateCache = new WeakMap();
  const FRAME_METER_HTML_CACHE = new Map();
  const FRAME_METER_HTML_CACHE_LIMIT = 160;
  const FRAME_METER_ROW_HTML_CACHE = new Map();
  const FRAME_METER_ROW_HTML_CACHE_LIMIT = 400;
  const frameMeterRenderQueue = new Set();
  let frameMeterRenderQueueRaf = null;
  let frameMeterVisibilityObserver = null;
  let comboLayoutStabilizeTimer = null;
  let activeFrameMeterRenderToken = 0;
  let activeFrameMeterRenderTimer = null;
  const FRAME_METER_STATE_PRIORITY = [
    'complete-invincible',
    'atk-projectile-invincible',
    'atk-throw-invincible',
    'projectile-invincible',
    'parry',
    'projectile',
  ];
  const FRAME_METER_INVINCIBILITY_STATES = new Set([
    'complete-invincible',
    'atk-projectile-invincible',
    'atk-throw-invincible',
    'projectile-invincible',
  ]);
  const FRAME_METER_SUPPRESS_ON_ACTIVE_STATES = new Set([
    ...FRAME_METER_INVINCIBILITY_STATES,
  ]);

  function addFrameMeterStateRange(ranges, kind, start, end) {
    if (!Array.isArray(ranges) || !kind) return;
    const from = Math.max(1, Number(start) || 0);
    const to = Math.max(from, Number(end) || from);
    if (!Number.isFinite(from) || !Number.isFinite(to)) return;
    ranges.push({ kind, start: from, end: to });
  }

  function parseFrameMeterStateRangesFromNote(noteText) {
    const note = String(noteText == null ? '' : noteText).replace(/\s+/g, '');
    if (!note) return [];
    const ranges = [];
    const rangeRe = /(\d{1,3})\s*[-~〜~]\s*(\d{1,3})\s*F/g;
    let match = null;
    while ((match = rangeRe.exec(note)) !== null) {
      const start = Number(match[1]);
      const end = Number(match[2]);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) continue;
      const context = note.slice(match.index, Math.min(note.length, match.index + 80));
      const hasInvincible = context.includes('無敵');
      if (context.includes('完全無敵')) {
        addFrameMeterStateRange(ranges, 'complete-invincible', start, end);
      }
      if (
        hasInvincible
        && (
          /(?:打撃|打投).{0,14}(?:飛び道具|空弾)/.test(context)
          || /(?:飛び道具|空弾).{0,14}(?:打撃|打投)/.test(context)
        )
      ) {
        addFrameMeterStateRange(ranges, 'atk-projectile-invincible', start, end);
      }
      if (
        hasInvincible
        && (
          /(?:打撃|打投).{0,14}投げ/.test(context)
          || /投げ.{0,14}(?:打撃|打投)/.test(context)
        )
      ) {
        addFrameMeterStateRange(ranges, 'atk-throw-invincible', start, end);
      }
      if (hasInvincible && /(?:飛び道具|空弾)/.test(context)) {
        addFrameMeterStateRange(ranges, 'projectile-invincible', start, end);
      }
      if (/パリィ/.test(context)) {
        addFrameMeterStateRange(ranges, 'parry', start, end);
      }
      if (/(?:アーマー|ARMOR)/i.test(context)) {
        addFrameMeterStateRange(ranges, 'parry', start, end);
      }
    }

    const singleRe = /(\d{1,3})\s*F(?!\s*[-~〜~]\s*\d)/g;
    while ((match = singleRe.exec(note)) !== null) {
      const value = Number(match[1]);
      if (!Number.isFinite(value) || value <= 0) continue;
      const context = note.slice(match.index, Math.min(note.length, match.index + 60));
      if (context.includes('完全無敵')) addFrameMeterStateRange(ranges, 'complete-invincible', value, value);
      if (
        context.includes('無敵')
        && (
          /(?:打撃|打投).{0,14}(?:飛び道具|空弾)/.test(context)
          || /(?:飛び道具|空弾).{0,14}(?:打撃|打投)/.test(context)
        )
      ) {
        addFrameMeterStateRange(ranges, 'atk-projectile-invincible', value, value);
      }
      if (
        context.includes('無敵')
        && (
          /(?:打撃|打投).{0,14}投げ/.test(context)
          || /投げ.{0,14}(?:打撃|打投)/.test(context)
        )
      ) {
        addFrameMeterStateRange(ranges, 'atk-throw-invincible', value, value);
      }
      if (context.includes('無敵') && /(?:飛び道具|空弾)/.test(context)) {
        addFrameMeterStateRange(ranges, 'projectile-invincible', value, value);
      }
      if (/(?:アーマー|ARMOR)/i.test(context)) {
        addFrameMeterStateRange(ranges, 'parry', value, value);
      }
    }
    return ranges;
  }

  function getEntryFrameMeterStateRanges(entry, segmentMeta) {
    if (!entry || typeof entry !== 'object') return [];
    const totalFrames = Math.max(1, Number(segmentMeta && segmentMeta.totalFrames) || 1);
    const firstActiveFrame = Math.max(1, Number(segmentMeta && segmentMeta.firstActiveFrame) || 1);
    const activeFrames = Math.max(1, Number(segmentMeta && segmentMeta.activeFrames) || 1);
    const activeEndFrame = Math.min(totalFrames, firstActiveFrame + activeFrames - 1);
    const segmentType = String(segmentMeta && segmentMeta.type ? segmentMeta.type : '');
    const segmentStart = Math.max(1, Number(segmentMeta && segmentMeta.frameStartInMove) || 1);
    const segmentCount = Math.max(0, Number(segmentMeta && segmentMeta.count) || 0);
    const segmentEnd = Math.min(totalFrames, segmentStart + segmentCount - 1);

    let cached = frameMeterEntryStateCache.get(entry);
    if (!cached) {
      cached = parseFrameMeterStateRangesFromNote(entry.note);
      frameMeterEntryStateCache.set(entry, cached);
    }
    let ranges = Array.isArray(cached) ? cached.slice() : [];
    const customStateRanges = Array.isArray(segmentMeta && segmentMeta.customStateRanges)
      ? segmentMeta.customStateRanges
      : [];
    customStateRanges.forEach((item) => {
      if (!item || typeof item !== 'object') return;
      addFrameMeterStateRange(ranges, String(item.kind || ''), item.start, item.end);
    });

    const isParryMove = entry.is_parry_move === true || /パリィ/.test(String(entry.move_name_jp || ''));
    if (
      segmentType === 'active'
      && segmentEnd >= segmentStart
      && isParryMove
      && !ranges.some((item) => item && item.kind === 'parry')
    ) {
      addFrameMeterStateRange(ranges, 'parry', segmentStart, segmentEnd);
    }

    const attribute = String(entry.attribute || '');
    if (segmentType === 'active' && segmentEnd >= segmentStart && /弾/.test(attribute)) {
      addFrameMeterStateRange(ranges, 'projectile', segmentStart, segmentEnd);
    }

    const moveName = String(entry.move_name_jp || '');
    const token = normalizeCalcTokenKey(segmentMeta && segmentMeta.stepToken ? segmentMeta.stepToken : '');
    const sourceKey = String(entry.mmdk_source_key || entry.mmdk_action_name || '')
      .toUpperCase()
      .replace(/\s+/g, '');
    const isAki236HSource = /(?:^|_)JAKEIKO_(?:M?H)(?:$|[_(])/.test(sourceKey);
    const isAki236HMove = getComboCalcCharacterSlug() === 'aki'
      && (
        token === '236H'
        || token === '236HP'
        || isAki236HSource
      );
    if (isAki236HMove) {
      // Keep 236H visual as the base frame colors (green startup in practice).
      ranges = ranges.filter((item) => !item || (
        item.kind !== 'complete-invincible'
        && item.kind !== 'atk-projectile-invincible'
        && item.kind !== 'atk-throw-invincible'
        && item.kind !== 'projectile-invincible'
        && item.kind !== 'parry'
      ));
    }
    const isDriveImpactMove = isFrameMeterDriveImpactEntry(entry, segmentMeta);
    if (isDriveImpactMove) {
      const startupEnd = Math.max(0, firstActiveFrame - 1);
      if (startupEnd > 0) {
        // DI should display startup as parry/armor, but keep active frames pink.
        ranges = ranges.flatMap((item) => {
          if (!item || item.kind !== 'parry') return item ? [item] : [];
          const start = Math.max(1, Number(item.start) || 1);
          const end = Math.min(startupEnd, Number(item.end) || start);
          if (end < start) return [];
          return [{ ...item, start, end }];
        });
        addFrameMeterStateRange(ranges, 'parry', 1, startupEnd);
      } else {
        ranges = ranges.filter((item) => item && item.kind !== 'parry');
      }
    }
    if (
      segmentType === 'recovery'
      && /睚眦/.test(moveName)
      && (token === '236236H' || token === '236236P')
    ) {
      if (segmentCount > 0 && segmentEnd >= segmentStart) {
        addFrameMeterStateRange(ranges, 'complete-invincible', segmentStart, segmentEnd);
      }
    }

    return ranges;
  }

  function isFrameMeterDriveImpactEntry(entry, segmentMeta) {
    if (!entry || typeof entry !== 'object') return false;
    const token = normalizeCalcTokenKey(segmentMeta && segmentMeta.stepToken ? segmentMeta.stepToken : '');
    if (token === 'DI') return true;

    const sourceKey = String(entry.mmdk_source_key || entry.mmdk_action_name || '')
      .toUpperCase()
      .replace(/\s+/g, '');
    // DI should match ATK_CTA only (optionally with "(n)" suffix).
    // Do not match ATK_CTA_DASH / ATK_CTA_4 etc. (DR/CR variants).
    if (/^ATK_CTA(?:\(\d+\))?$/.test(sourceKey)) return true;

    const nameBlob = [
      entry.move_name_jp,
      entry.move_name_en,
      entry.move_name,
      entry.command_name_jp,
      entry.command_name_en,
    ]
      .map((value) => String(value || ''))
      .join(' ')
      .replace(/\s+/g, '')
      .toUpperCase();

    if (/ドライブインパクト|DRIVEIMPACT/.test(nameBlob)) return true;
    return false;
  }

  function resolveFrameMeterStateKind(entry, frameInMove, segmentMeta, precomputedRanges = null) {
    const frame = Number(frameInMove);
    if (!entry || !Number.isFinite(frame) || frame <= 0) return '';
    const ranges = Array.isArray(precomputedRanges)
      ? precomputedRanges
      : getEntryFrameMeterStateRanges(entry, segmentMeta);
    if (!ranges.length) return '';
    for (let i = 0; i < FRAME_METER_STATE_PRIORITY.length; i += 1) {
      const kind = FRAME_METER_STATE_PRIORITY[i];
      if (ranges.some((item) => item && item.kind === kind && frame >= item.start && frame <= item.end)) {
        return kind;
      }
    }
    return '';
  }

  function buildFrameMeterVisualCells(segmentCount) {
    const count = Math.max(0, Number(segmentCount) || 0);
    if (!count) return [];
    const threshold = 10;
    const head = 4;
    const tail = 4;
    if (count <= threshold) {
      return Array.from({ length: count }, (_, idx) => ({
        kind: 'block',
        sourceIndex: idx,
        isEnd: idx === count - 1,
      }));
    }
    const cells = [];
    for (let i = 0; i < head; i += 1) {
      cells.push({ kind: 'block', sourceIndex: i, isEnd: false });
    }
    cells.push({ kind: 'gap' });
    for (let i = 0; i < tail; i += 1) {
      const sourceIndex = count - tail + i;
      cells.push({ kind: 'block', sourceIndex, isEnd: sourceIndex === count - 1 });
    }
    return cells;
  }

  function mergeConsecutiveStartupSegmentsForDisplay(segments) {
    if (!Array.isArray(segments) || !segments.length) return [];
    const out = [];
    let pending = null;
    const nonMergeStartupStateCache = new WeakMap();
    const isInvincibleStateKind = (kind) => /invincible/i.test(String(kind || ''));
    const hasNonMergeStartupState = (segment) => {
      if (!segment || typeof segment !== 'object' || segment.type !== 'startup') return false;
      if (nonMergeStartupStateCache.has(segment)) return nonMergeStartupStateCache.get(segment) === true;
      const count = Math.max(0, Number(segment.count) || 0);
      if (!count) {
        nonMergeStartupStateCache.set(segment, false);
        return false;
      }
      const frameStart = Math.max(1, Number(segment.frameStartInMove) || 1);
      const frameEnd = frameStart + count - 1;
      const ranges = getEntryFrameMeterStateRanges(segment.entry, segment);
      const blocked = Array.isArray(ranges) && ranges.some((item) => (
        item
        && isInvincibleStateKind(item.kind)
        && Number(item.end) >= frameStart
        && Number(item.start) <= frameEnd
      ));
      nonMergeStartupStateCache.set(segment, blocked);
      return blocked;
    };
    const getStartupMergeSignature = (segment) => {
      const customRanges = Array.isArray(segment && segment.customStateRanges)
        ? segment.customStateRanges
        : [];
      const customSignature = customRanges.length
        ? JSON.stringify(customRanges.map((item) => ({
          kind: String(item && item.kind ? item.kind : ''),
          start: Number(item && item.start ? item.start : 0),
          end: Number(item && item.end ? item.end : 0),
        })))
        : '';
      return `${customSignature}|${String(segment && segment.stateKind ? segment.stateKind : '')}`;
    };
    const flushPending = () => {
      if (!pending) return;
      out.push(pending);
      pending = null;
    };
    segments.forEach((segment) => {
      if (!segment || typeof segment !== 'object') return;
      if (segment.type !== 'startup') {
        flushPending();
        out.push(segment);
        return;
      }
      const count = Math.max(0, Number(segment.count) || 0);
      if (!count) return;
      const samePropertySignature = !!(
        pending
        && pending.type === 'startup'
        && !hasNonMergeStartupState(pending)
        && !hasNonMergeStartupState(segment)
        && pending.mergeSignature === getStartupMergeSignature(segment)
      );
      if (!pending) {
        pending = {
          ...segment,
          count,
          mergedStartupParts: [segment],
          mergeSignature: getStartupMergeSignature(segment),
        };
        return;
      }
      if (!samePropertySignature) {
        flushPending();
        pending = {
          ...segment,
          count,
          mergedStartupParts: [segment],
          mergeSignature: getStartupMergeSignature(segment),
        };
        return;
      }
      pending.count += count;
      pending.mergedStartupParts.push(segment);
    });
    flushPending();
    return out;
  }

  function resolveMergedStartupFrameContext(segment, sourceIndex) {
    const parts = Array.isArray(segment && segment.mergedStartupParts)
      ? segment.mergedStartupParts
      : null;
    if (!parts || !parts.length) return null;
    let idx = Math.max(0, Number(sourceIndex) || 0);
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      const partCount = Math.max(0, Number(part && part.count) || 0);
      if (!partCount) continue;
      if (idx < partCount) {
        const partStart = Math.max(1, Number(part.frameStartInMove) || 1);
        return {
          segment: part,
          frameInMove: partStart + idx,
        };
      }
      idx -= partCount;
    }
    const last = parts[parts.length - 1];
    const lastCount = Math.max(0, Number(last && last.count) || 0);
    const lastStart = Math.max(1, Number(last && last.frameStartInMove) || 1);
    return {
      segment: last,
      frameInMove: lastStart + Math.max(0, lastCount - 1),
    };
  }

  function getFrameMeterRenderKey(combo) {
    const character = getComboCalcCharacterSlug();
    const mode = getComboCalcMode(combo);
    const command = String(combo && combo.command ? combo.command : '').trim();
    if (!command) return '';
    const special = String(combo && combo.special_condition ? combo.special_condition : '').trim();
    const distance = String(combo && combo.distance ? combo.distance : '').trim();
    const counter = normalizeCounterTypeForCalc(combo && combo.counter_type ? combo.counter_type : '');
    return [character, mode, command, special, distance, counter].join('||');
  }

  function getCachedFrameMeterHtml(renderKey) {
    if (!renderKey || !FRAME_METER_HTML_CACHE.has(renderKey)) return '';
    const html = FRAME_METER_HTML_CACHE.get(renderKey) || '';
    FRAME_METER_HTML_CACHE.delete(renderKey);
    FRAME_METER_HTML_CACHE.set(renderKey, html);
    return html;
  }

  function cacheFrameMeterHtml(renderKey, html) {
    const key = String(renderKey || '').trim();
    const value = String(html || '');
    if (!key || !value) return;
    if (FRAME_METER_HTML_CACHE.has(key)) FRAME_METER_HTML_CACHE.delete(key);
    FRAME_METER_HTML_CACHE.set(key, value);
    while (FRAME_METER_HTML_CACHE.size > FRAME_METER_HTML_CACHE_LIMIT) {
      const oldest = FRAME_METER_HTML_CACHE.keys().next();
      if (oldest.done) break;
      FRAME_METER_HTML_CACHE.delete(oldest.value);
    }
  }

  function isFrameMeterVisualNearViewport(host, marginPx = 600) {
    if (!host || !host.getBoundingClientRect) return true;
    const container = qs('comboTableScroll');
    if (!container || !container.getBoundingClientRect) return true;
    const containerRect = container.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    const topBound = containerRect.top - marginPx;
    const bottomBound = containerRect.bottom + marginPx;
    return !(hostRect.bottom < topBound || hostRect.top > bottomBound);
  }

  function getFrameMeterRowCacheKey(combo, rowIndex) {
    const comboId = String(combo && combo._id ? combo._id : '').trim();
    if (comboId) return comboId;
    const row = Number(rowIndex);
    if (Number.isFinite(row) && row >= 0) return `row:${row}`;
    return '';
  }

  function getCachedFrameMeterRowHtml(combo, rowIndex, renderKey, liteMode) {
    const rowKey = getFrameMeterRowCacheKey(combo, rowIndex);
    if (!rowKey || !renderKey) return '';
    const entry = FRAME_METER_ROW_HTML_CACHE.get(rowKey);
    if (!entry || entry.renderKey !== renderKey) return '';
    const modeKey = liteMode ? 'liteHtml' : 'fullHtml';
    const html = String(entry[modeKey] || '');
    if (!html) return '';
    FRAME_METER_ROW_HTML_CACHE.delete(rowKey);
    FRAME_METER_ROW_HTML_CACHE.set(rowKey, entry);
    return html;
  }

  function cacheFrameMeterRowHtml(combo, rowIndex, renderKey, liteMode, html) {
    const rowKey = getFrameMeterRowCacheKey(combo, rowIndex);
    const key = String(renderKey || '').trim();
    const value = String(html || '');
    if (!rowKey || !key || !value) return;
    const modeKey = liteMode ? 'liteHtml' : 'fullHtml';
    const prev = FRAME_METER_ROW_HTML_CACHE.get(rowKey);
    const next = prev && prev.renderKey === key
      ? { ...prev, [modeKey]: value }
      : { renderKey: key, fullHtml: '', liteHtml: '', [modeKey]: value };
    if (FRAME_METER_ROW_HTML_CACHE.has(rowKey)) FRAME_METER_ROW_HTML_CACHE.delete(rowKey);
    FRAME_METER_ROW_HTML_CACHE.set(rowKey, next);
    while (FRAME_METER_ROW_HTML_CACHE.size > FRAME_METER_ROW_HTML_CACHE_LIMIT) {
      const oldest = FRAME_METER_ROW_HTML_CACHE.keys().next();
      if (oldest.done) break;
      FRAME_METER_ROW_HTML_CACHE.delete(oldest.value);
    }
  }

  function clearFrameMeterRowHtmlCache() {
    if (FRAME_METER_ROW_HTML_CACHE.size > 0) {
      FRAME_METER_ROW_HTML_CACHE.clear();
    }
  }

  function canUseFrameMeterVisibilityObserver() {
    return typeof window !== 'undefined' && typeof window.IntersectionObserver === 'function';
  }

  function getFrameMeterVisibilityObserver() {
    if (!canUseFrameMeterVisibilityObserver()) return null;
    if (frameMeterVisibilityObserver) return frameMeterVisibilityObserver;
    frameMeterVisibilityObserver = new window.IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry || !entry.target) return;
        const host = entry.target;
        if (!host.isConnected) {
          if (frameMeterVisibilityObserver) {
            try { frameMeterVisibilityObserver.unobserve(host); } catch { }
          }
          return;
        }
        if (!(entry.isIntersecting || entry.intersectionRatio > 0)) return;
        const row = Number(host.dataset && host.dataset.row ? host.dataset.row : NaN);
        if (!Number.isFinite(row) || row < 0 || row >= state.combos.length) return;
        if (FRAME_METER_RENDER_IN_TABLE_ROWS && FRAME_METER_ACTIVE_ROW_ONLY) {
          const selected = Number(state.selectedGroup);
          if (!Number.isFinite(selected) || selected < 0 || row !== selected) {
            if (frameMeterVisibilityObserver) {
              try { frameMeterVisibilityObserver.unobserve(host); } catch { }
            }
            return;
          }
        }
        const group = getVisibleGroupForCombo(row);
        const combo = state.combos[row];
        if (!group || !combo) return;
        const renderKey = getFrameMeterRenderKey(combo);
        if (!renderKey) {
          clearFrameMeterVisualHost(host);
          return;
        }
        if (host.dataset.frameMeterRenderedKey === renderKey) {
          if (frameMeterVisibilityObserver) {
            try { frameMeterVisibilityObserver.unobserve(host); } catch { }
          }
          return;
        }
        host.dataset.frameMeterPendingKey = renderKey;
        queueFrameMeterVisual(host);
      });
    }, {
      root: null,
      rootMargin: '300px 0px 300px 0px',
      threshold: 0.01,
    });
    return frameMeterVisibilityObserver;
  }

  function observeFrameMeterVisibility(host) {
    if (!host) return;
    if (!FRAME_METER_RENDER_IN_TABLE_ROWS) return;
    if (FRAME_METER_ACTIVE_ROW_ONLY) {
      const selected = Number(state.selectedGroup);
      const row = Number(host.dataset && host.dataset.row ? host.dataset.row : NaN);
      if (!Number.isFinite(selected) || selected < 0) return;
      if (!Number.isFinite(row) || row !== selected) return;
    }
    const observer = getFrameMeterVisibilityObserver();
    if (!observer) return;
    try { observer.observe(host); } catch { }
  }

  function scheduleFrameMeterRenderQueue() {
    if (FRAME_METER_DISABLED) return;
    if (frameMeterRenderQueueRaf != null) return;
    frameMeterRenderQueueRaf = window.requestAnimationFrame(() => {
      frameMeterRenderQueueRaf = null;
      flushFrameMeterRenderQueue();
    });
  }

  function flushFrameMeterRenderQueue(forceAll = false) {
    if (FRAME_METER_DISABLED) {
      frameMeterRenderQueue.clear();
      return;
    }
    if (!FRAME_METER_RENDER_IN_TABLE_ROWS) {
      frameMeterRenderQueue.clear();
      return;
    }
    if (!frameMeterRenderQueue.size) return;
    const start = (typeof performance !== 'undefined' && performance.now)
      ? performance.now()
      : Date.now();
    const budgetMs = forceAll ? 9999 : FRAME_METER_QUEUE_BUDGET_MS;
    const maxItems = forceAll ? Number.MAX_SAFE_INTEGER : FRAME_METER_QUEUE_MAX_PER_TICK;
    const maxScans = forceAll ? Number.MAX_SAFE_INTEGER : FRAME_METER_QUEUE_MAX_SCAN_PER_TICK;
    let processed = 0;
    let scanned = 0;
    const finalizeLayout = () => {
      if (processed > 0) scheduleComboLayoutStabilize();
    };
    const queueItems = Array.from(frameMeterRenderQueue);
    for (let idx = 0; idx < queueItems.length; idx += 1) {
      const host = queueItems[idx];
      scanned += 1;
      const loopNow = (typeof performance !== 'undefined' && performance.now)
        ? performance.now()
        : Date.now();
      if (!forceAll && (scanned >= maxScans || (loopNow - start) >= budgetMs)) {
        finalizeLayout();
        if (processed > 0) scheduleFrameMeterRenderQueue();
        return;
      }
      if (!host || !host.isConnected) {
        frameMeterRenderQueue.delete(host);
        continue;
      }
      if (!forceAll && !isFrameMeterVisualNearViewport(host)) {
        // Rotate offscreen hosts to the back so nearby rows get a chance
        // without repeatedly scanning the same offscreen head.
        frameMeterRenderQueue.delete(host);
        frameMeterRenderQueue.add(host);
        continue;
      }
      const row = Number(host.dataset && host.dataset.row ? host.dataset.row : NaN);
      if (!Number.isFinite(row) || row < 0 || row >= state.combos.length) {
        frameMeterRenderQueue.delete(host);
        continue;
      }
      const group = getVisibleGroupForCombo(row);
      const combo = state.combos[row];
      if (!group || !combo) {
        frameMeterRenderQueue.delete(host);
        continue;
      }
      if (!forceAll && isCommandEditorActiveForRow(row)) {
        // Defer only the actively edited command row.
        frameMeterRenderQueue.delete(host);
        frameMeterRenderQueue.add(host);
        continue;
      }
      renderFrameMeterVisual(group, combo, { defer: false });
      frameMeterRenderQueue.delete(host);
      processed += 1;
      const now = (typeof performance !== 'undefined' && performance.now)
        ? performance.now()
        : Date.now();
      if (processed >= maxItems || (now - start) >= budgetMs) {
        finalizeLayout();
        scheduleFrameMeterRenderQueue();
        return;
      }
    }
    finalizeLayout();
  }

  function queueFrameMeterVisual(host, rowIndex = null) {
    if (!host) return;
    if (FRAME_METER_DISABLED) return;
    if (!FRAME_METER_RENDER_IN_TABLE_ROWS) return;
    if (host.dataset) {
      if (Number.isFinite(Number(rowIndex)) && Number(rowIndex) >= 0) {
        host.dataset.row = String(Number(rowIndex));
      } else if (!host.dataset.row) {
        const rowEl = host.closest ? host.closest('tr') : null;
        const inferred = Number(rowEl && rowEl.dataset ? rowEl.dataset.row : NaN);
        if (Number.isFinite(inferred) && inferred >= 0) {
          host.dataset.row = String(inferred);
        }
      }
    }
    if (FRAME_METER_ACTIVE_ROW_ONLY) {
      const selected = Number(state.selectedGroup);
      const row = Number(host.dataset && host.dataset.row ? host.dataset.row : NaN);
      if (!Number.isFinite(selected) || selected < 0) return;
      if (!Number.isFinite(row) || row !== selected) return;
    }
    frameMeterRenderQueue.add(host);
    scheduleFrameMeterRenderQueue();
  }

  function clearFrameMeterVisualHost(host) {
    if (!host) return;
    host.textContent = '';
    host.classList.add('is-empty');
    host.dataset.frameMeterRenderedKey = '';
    delete host.dataset.frameMeterPendingKey;
    frameMeterRenderQueue.delete(host);
    if (frameMeterVisibilityObserver) {
      try { frameMeterVisibilityObserver.unobserve(host); } catch { }
    }
  }

  function cancelActiveFrameMeterRender() {
    if (activeFrameMeterRenderTimer != null) {
      window.clearTimeout(activeFrameMeterRenderTimer);
      activeFrameMeterRenderTimer = null;
    }
    activeFrameMeterRenderToken += 1;
  }

  function scheduleActiveFrameMeterRender(rowIndex) {
    if (FRAME_METER_DISABLED || !FRAME_METER_RENDER_IN_TABLE_ROWS) return;
    const row = Number(rowIndex);
    if (!Number.isFinite(row) || row < 0 || row >= state.combos.length) return;
    cancelActiveFrameMeterRender();
    const token = activeFrameMeterRenderToken;
    const run = () => {
      if (token !== activeFrameMeterRenderToken) return;
      const group = getVisibleGroupForCombo(row);
      const combo = state.combos[row];
      if (!group || !combo) return;
      renderFrameMeterVisual(group, combo, { defer: false });
    };
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(run, { timeout: 120 });
      return;
    }
    activeFrameMeterRenderTimer = window.setTimeout(() => {
      activeFrameMeterRenderTimer = null;
      run();
    }, 0);
  }

  function shouldRenderFrameMeterForRow(rowIndex, options = {}) {
    if (FRAME_METER_DISABLED) return false;
    if (!FRAME_METER_RENDER_IN_TABLE_ROWS) return false;
    if (options && (options.force === true || options.forceAll === true)) return true;
    if (!FRAME_METER_ACTIVE_ROW_ONLY) return true;
    const selected = Number(state.selectedGroup);
    const row = Number(rowIndex);
    if (!Number.isFinite(selected) || selected < 0) return false;
    if (!Number.isFinite(row) || row < 0) return false;
    return selected === row;
  }

  function renderFrameMeterVisual(group, combo, options = {}) {
    if (!group || !group.frameMeterVisual) return;
    const perfStart = (PERF_ENABLED && typeof performance !== 'undefined')
      ? performance.now()
      : 0;
    const host = group.frameMeterVisual;
    if (FRAME_METER_DISABLED) {
      clearFrameMeterVisualHost(host);
      return;
    }
    const liteMode = shouldUseFrameMeterLiteMode();
    host.classList.toggle('frame-meter-lite', liteMode);
    host.dataset.row = String(group.index);
    if (!shouldRenderFrameMeterForRow(group.index, options)) {
      clearFrameMeterVisualHost(host);
      return;
    }
    if (!(options && options.force === true) && isCommandEditorActiveForRow(group.index)) {
      return;
    }
    const renderKey = getFrameMeterRenderKey(combo);
    if (!renderKey) {
      clearFrameMeterVisualHost(host);
      return;
    }
    if (host.dataset.frameMeterRenderedKey === renderKey) return;
    const cachedRowHtml = getCachedFrameMeterRowHtml(combo, group.index, renderKey, liteMode);
    if (cachedRowHtml) {
      host.innerHTML = cachedRowHtml;
      host.classList.toggle('is-empty', /frame-meter-empty/.test(cachedRowHtml));
      host.dataset.frameMeterRenderedKey = renderKey;
      delete host.dataset.frameMeterPendingKey;
      return;
    }
    const allowHtmlCache = true;
    if (allowHtmlCache) {
      const cachedHtml = getCachedFrameMeterHtml(renderKey);
      if (cachedHtml) {
        host.innerHTML = cachedHtml;
        host.classList.toggle('is-empty', /frame-meter-empty/.test(cachedHtml));
        host.dataset.frameMeterRenderedKey = renderKey;
        delete host.dataset.frameMeterPendingKey;
        cacheFrameMeterRowHtml(combo, group.index, renderKey, liteMode, cachedHtml);
        return;
      }
    }
    if (options.defer !== false && !isFrameMeterVisualNearViewport(host)) {
      host.dataset.frameMeterPendingKey = renderKey;
      if (canUseFrameMeterVisibilityObserver()) {
        observeFrameMeterVisibility(host);
      } else {
        queueFrameMeterVisual(host);
      }
      return;
    }
    const timeline = buildComboTimelineFromCommand(combo, { preferSa3: true });
    const nextSummary = computeFrameMeterFromTimeline(timeline);
    if (combo && typeof combo === 'object') {
      combo.frame_meter = nextSummary || '';
    }
    let segments = buildFrameMeterVisualSegmentsFromTimeline(timeline);
    host.textContent = '';
    if (!segments.length) {
      host.classList.add('is-empty');
      const emptyHtml = '<span class="frame-meter-empty">-</span>';
      host.innerHTML = emptyHtml;
      host.dataset.frameMeterRenderedKey = renderKey;
      delete host.dataset.frameMeterPendingKey;
      if (frameMeterVisibilityObserver) {
        try { frameMeterVisibilityObserver.unobserve(host); } catch { }
      }
      if (allowHtmlCache) cacheFrameMeterHtml(renderKey, emptyHtml);
      cacheFrameMeterRowHtml(combo, group.index, renderKey, liteMode, emptyHtml);
      return;
    }
    host.classList.remove('is-empty');

    const renderSegments = mergeConsecutiveStartupSegmentsForDisplay(segments);
    const stateRangesBySegment = new WeakMap();
    const htmlParts = [];
    if (liteMode) {
      renderSegments.forEach((segment) => {
        const count = Math.max(0, Number(segment.count) || 0);
        if (!count) return;
        const classNames = ['frame-meter-block', 'frame-meter-lite-segment', `frame-meter-${segment.type}`];
        htmlParts.push(`<span class="${classNames.join(' ')} frame-meter-segment-end">${String(count)}</span>`);
      });
    } else {
      renderSegments.forEach((segment) => {
        const count = Math.max(0, Number(segment.count) || 0);
        if (!count) return;
        const displayCells = buildFrameMeterVisualCells(count);
        displayCells.forEach((cell) => {
          if (cell.kind === 'gap') {
            htmlParts.push('<span class="frame-meter-gap">≀≀</span>');
            return;
          }
          const classNames = ['frame-meter-block', `frame-meter-${segment.type}`];
          const sourceIndex = Math.max(0, Number(cell.sourceIndex) || 0);
          const mergedFrameContext = resolveMergedStartupFrameContext(segment, sourceIndex);
          const stateSourceSegment = mergedFrameContext && mergedFrameContext.segment
            ? mergedFrameContext.segment
            : segment;
          let stateKind = String(stateSourceSegment.stateKind || '').trim();
          if (!stateKind) {
            const frameInMove = mergedFrameContext && Number.isFinite(mergedFrameContext.frameInMove)
              ? mergedFrameContext.frameInMove
              : (Math.max(1, Number(segment.frameStartInMove) || 1) + sourceIndex);
            let precomputedRanges = stateRangesBySegment.get(stateSourceSegment);
            if (!precomputedRanges) {
              precomputedRanges = getEntryFrameMeterStateRanges(stateSourceSegment.entry, stateSourceSegment);
              stateRangesBySegment.set(stateSourceSegment, precomputedRanges);
            }
            stateKind = resolveFrameMeterStateKind(
              stateSourceSegment.entry,
              frameInMove,
              stateSourceSegment,
              precomputedRanges,
            );
          }
          const isActiveSegment = segment.type === 'active';
          const shouldApplyState = !!stateKind && !(isActiveSegment && FRAME_METER_SUPPRESS_ON_ACTIVE_STATES.has(stateKind));
          if (shouldApplyState) classNames.push(`frame-meter-state-${stateKind}`);
          let text = '';
          if (cell.isEnd === true) {
            classNames.push('frame-meter-segment-end');
            text = String(count);
          }
          htmlParts.push(`<span class="${classNames.join(' ')}">${text}</span>`);
        });
      });
    }
    const html = htmlParts.join('');
    host.innerHTML = html;
    host.dataset.frameMeterRenderedKey = renderKey;
    delete host.dataset.frameMeterPendingKey;
    if (frameMeterVisibilityObserver) {
      try { frameMeterVisibilityObserver.unobserve(host); } catch { }
    }
    if (allowHtmlCache) cacheFrameMeterHtml(renderKey, html);
    cacheFrameMeterRowHtml(combo, group.index, renderKey, liteMode, html);
    logSlowPath('frame-meter-render', perfStart, 8, `(row=${group.index}, segments=${renderSegments.length})`);
  }

  function clearFrameMeterHtmlCacheIfActiveOnly() {
    if (!FRAME_METER_RENDER_IN_TABLE_ROWS) return;
    if (!FRAME_METER_ACTIVE_ROW_ONLY) return;
    if (FRAME_METER_HTML_CACHE.size > 0) {
      FRAME_METER_HTML_CACHE.clear();
    }
  }

  function computeFrameMeterFromCommand(combo, options = {}) {
    const timeline = options && options.timeline
      ? options.timeline
      : buildComboTimelineFromCommand(combo, { preferSa3: true });
    return computeFrameMeterFromTimeline(timeline);
  }

  function resolveEntryFrameAdvantageOnHit(entry, options = {}) {
    if (!entry || typeof entry !== 'object') return null;
    const runtimeEntry = resolveRuntimeProxyEntry(entry, options && options.tokenMap);
    const rtDerivedAdv = parseFirstSignedNumberFromText(String(runtimeEntry && runtimeEntry.rt_frame_advantage_on_hit_median == null ? '' : runtimeEntry && runtimeEntry.rt_frame_advantage_on_hit_median));
    if (rtDerivedAdv != null && Math.abs(rtDerivedAdv) >= 1) return rtDerivedAdv;
    const rtOppPost = parseNumericText(runtimeEntry && runtimeEntry.rt_post_frames_opp_median);
    const rtSelfPost = parseNumericText(runtimeEntry && runtimeEntry.rt_post_frames_self_median);
    if (rtOppPost != null && rtSelfPost != null) {
      const rtDeltaAdv = rtOppPost - rtSelfPost;
      if (Number.isFinite(rtDeltaAdv) && rtDeltaAdv >= -20 && rtDeltaAdv <= 80) {
        return rtDeltaAdv;
      }
    }
    const mmdkExplicit = parseFirstSignedNumberFromText(String(entry.mmdk_on_hit_adv == null ? '' : entry.mmdk_on_hit_adv));
    if (mmdkExplicit != null) return mmdkExplicit;

    const fatExplicit = parseFirstSignedNumberFromText(String(entry.frame_adv_on_hit == null ? '' : entry.frame_adv_on_hit));
    if (fatExplicit != null) return fatExplicit;

    const onHitText = String(entry.on_hit == null ? '' : entry.on_hit).trim();
    const explicit = parseFirstSignedNumberFromText(onHitText);
    if (explicit != null) return explicit;

    return null;
  }

  function resolveEntryPoisonBloomFrameAdvantageOnHit(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const raw = entry.poison_bloom_on_hit;
    const text = String(raw == null ? '' : raw).trim();
    const numeric = parseFirstSignedNumberFromText(text);
    if (numeric != null) return numeric;
    return null;
  }

  const RUNTIME_PROXY_INDEX_CACHE = new WeakMap();

  function normalizeRuntimeSourceKeyFromEntry(entry) {
    if (!entry || typeof entry !== 'object') return '';
    return String(entry.mmdk_source_key || entry.mmdk_action_name || '')
      .toUpperCase()
      .replace(/\s+/g, '');
  }

  function toRuntimeBaseSourceKey(sourceKey) {
    return String(sourceKey || '').replace(/\(\d+\)$/, '');
  }

  function toRuntimeHitSourceCandidates(sourceKey) {
    const src = toRuntimeBaseSourceKey(sourceKey);
    if (!src) return [];
    const out = [];
    if (/_START(?:_Y2)?$/.test(src)) {
      out.push(src.replace(/_START(?:_Y2)?$/, '_HIT'));
    }
    if (/_START$/.test(src)) {
      out.push(src.replace(/_START$/, '_HIT'));
    }
    return Array.from(new Set(out.filter(Boolean)));
  }

  function getRuntimeProxyIndex(tokenMap) {
    if (!tokenMap || typeof tokenMap !== 'object') return null;
    if (RUNTIME_PROXY_INDEX_CACHE.has(tokenMap)) return RUNTIME_PROXY_INDEX_CACHE.get(tokenMap);
    const idx = new Map();
    const score = (entry) => {
      const conf = String(entry && entry.rt_confidence || '').toLowerCase();
      const confRank = conf === 'high' ? 3 : (conf === 'medium' ? 2 : (conf === 'low' ? 1 : 0));
      const hitCount = parseNumericText(entry && entry.rt_hit_count) || 0;
      return (confRank * 100000) + hitCount;
    };
    Object.values(tokenMap).forEach((arr) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((entry) => {
        if (!entry || typeof entry !== 'object') return;
        const key = normalizeRuntimeSourceKeyFromEntry(entry);
        if (!key) return;
        const prev = idx.get(key);
        if (!prev || score(entry) > score(prev)) idx.set(key, entry);
        const base = toRuntimeBaseSourceKey(key);
        if (base && base !== key) {
          const prevBase = idx.get(base);
          if (!prevBase || score(entry) > score(prevBase)) idx.set(base, entry);
        }
      });
    });
    RUNTIME_PROXY_INDEX_CACHE.set(tokenMap, idx);
    return idx;
  }

  function resolveRuntimeProxyEntry(entry, tokenMap) {
    if (!entry || typeof entry !== 'object' || !tokenMap || typeof tokenMap !== 'object') return entry;
    const sourceKey = normalizeRuntimeSourceKeyFromEntry(entry);
    if (!sourceKey) return entry;
    const idx = getRuntimeProxyIndex(tokenMap);
    if (!idx) return entry;
    const candidates = toRuntimeHitSourceCandidates(sourceKey);
    for (let i = 0; i < candidates.length; i += 1) {
      const hitEntry = idx.get(candidates[i]);
      if (hitEntry && typeof hitEntry === 'object') return hitEntry;
    }
    return entry;
  }

  function normalizeOpponentStateValue(value) {
    const text = String(value == null ? '' : value).trim();
    if (!text) return '';
    const upper = text.toUpperCase();
    if (upper === 'KD' || text === 'ダウン' || text === 'D') return 'KD';
    if (upper === 'HKD' || text === 'ハードダウン') return 'HKD';
    if (upper === 'CRUMPLE' || text === 'よろけ') return 'Crumple';
    if (upper === 'WALL BOUNCE' || upper === 'WALLBOUNCE' || text === '壁バウンド') return 'Wall Bounce';
    if (upper === 'WALL SPLAT' || upper === 'WALLSPLAT' || text === '壁張り付き') return 'Wall Splat';
    if (upper === 'LAUNCH' || text === '打ち上げ') return 'Launch';
    return text;
  }

  function normalizeSafeJumpValue(value) {
    const text = String(value == null ? '' : value).trim();
    if (!text || text === '-') return '';
    const normalized = text.replace(/\s+/g, '');
    if (normalized === '後転可、その場のみ' || normalized === '後転可,その場のみ' || normalized === '後転可その場のみ') return '準';
    if (normalized === '後転可') return '後転可';
    if (normalized === 'その場のみ') return 'その場のみ';
    if (normalized === '後転可+その場めくり') return '後転可+その場めくり';
    if (/^(?:不可|no)$/i.test(text)) return '不可';
    if (/^(?:準|semi)$/i.test(text)) return '準';
    if (/^(?:可|yes)$/i.test(text)) return '後転可';
    if (/^back\s*rise$/i.test(text)) return '後転可';
    if (/^neutral\s*only$/i.test(text)) return 'その場のみ';
    if (/^back\s*rise\s*\+\s*neutral\s*cross-?up$/i.test(text)) return '後転可+その場めくり';
    return text;
  }

  function resolveEntryOpponentStateOnHit(entry, options = {}) {
    if (!entry || typeof entry !== 'object') return '';
    const useBloom = !!(options && options.usePoisonBloom);
    const raw = useBloom ? entry.poison_bloom_on_hit : entry.on_hit;
    const text = String(raw == null ? '' : raw).trim();
    if (!text) return '';
    const upper = text.toUpperCase();
    if (/HKD/.test(upper) || /ハードダウン/.test(text)) return 'HKD';
    if (/CRUMPLE/.test(upper) || /よろけ|膝崩れ/.test(text)) return 'Crumple';
    if (/WALL\s*BOUNCE/.test(upper) || /壁バウンド/.test(text)) return 'Wall Bounce';
    if (/WALL\s*SPLAT/.test(upper) || /壁張り付き|壁貼り付き/.test(text)) return 'Wall Splat';
    if (/LAUNCH/.test(upper) || /打ち上げ|吹き飛び|浮か/.test(text)) return 'Launch';
    if (/(?:^|[^A-Z])KD(?:[^A-Z]|$)/.test(upper)) return 'KD';
    if (/(?:^|[^A-Z0-9])D(?:[^A-Z0-9]|$)/.test(upper) || /ダウン/.test(text)) return 'KD';
    return '';
  }

  function resolveAkiBloomLastStepEntry(combo, steps, tokenMap) {
    if (!combo || typeof combo !== 'object') return null;
    if (!Array.isArray(steps) || !steps.length) return null;
    if (!tokenMap || typeof tokenMap !== 'object') return null;
    if (getComboCalcCharacterSlug() !== 'aki') return null;

    const resolveOptions = { preferSa3: true, combo };
    let poisoned = isComboStartingPoisoned(combo);
    let prevEntryForChain = null;

    for (let i = 0; i < steps.length; i += 1) {
      const stepInfo = getAkiPoisonStepInfo(steps[i], tokenMap, {
        ...resolveOptions,
        prevEntry: prevEntryForChain,
        prevTokenKey: i > 0 ? steps[i - 1] : '',
      });
      const poisonedBeforeStep = poisoned;
      const blooms = shouldStepTriggerAkiBloom(stepInfo, poisonedBeforeStep);
      const isLastStep = i === steps.length - 1;
      if (isLastStep && blooms) return stepInfo.entry || null;

      if (blooms) poisoned = false;
      if (stepInfo.applies) {
        const blockedByBloom = poisonedBeforeStep && blooms;
        if (!blockedByBloom) poisoned = true;
      }
      prevEntryForChain = stepInfo.entry || null;
    }
    return null;
  }

  function resolveAkiBloomFrameAdvantageFromCommand(combo, steps, tokenMap) {
    const bloomEntry = resolveAkiBloomLastStepEntry(combo, steps, tokenMap);
    if (!bloomEntry) return null;
    const explicit = resolveEntryPoisonBloomFrameAdvantageOnHit(bloomEntry);
    if (explicit != null) return explicit;
    const sourceKey = String(bloomEntry.mmdk_source_key || bloomEntry.mmdk_action_name || '')
      .toUpperCase()
      .replace(/\s+/g, '');
    const mapped = Number(AKI_BLOOM_FRAME_ADV_BY_SOURCE_KEY[sourceKey]);
    if (Number.isFinite(mapped)) return mapped;
    return null;
  }

  function resolveAkiBloomOpponentStateFromCommand(combo, steps, tokenMap) {
    const bloomEntry = resolveAkiBloomLastStepEntry(combo, steps, tokenMap);
    if (!bloomEntry) return '';
    return resolveEntryOpponentStateOnHit(bloomEntry, { usePoisonBloom: true });
  }

  function formatFrameAdvantageValue(value) {
    if (value == null) return '';
    if (typeof value === 'number' && Number.isFinite(value)) {
      return formatNumberText(String(Math.round(value)));
    }
    const numeric = parseFirstSignedNumberFromText(value);
    if (numeric != null) return formatNumberText(String(Math.round(numeric)));
    return '';
  }

  function computeDerivedFrameAdvantageForTimelineLastStep(timeline, combo) {
    if (!timeline || !Array.isArray(timeline.resolvedSteps) || !timeline.resolvedSteps.length) return null;
    const lastStep = timeline.resolvedSteps[timeline.resolvedSteps.length - 1];
    if (!lastStep || !(lastStep.opponentRecoveryFrames > 0)) return null;

    let hitFrame = Math.max(1, Number(lastStep.firstActiveFrame) || 1);
    const totalFrames = Math.max(1, Number(lastStep.totalFrames) || hitFrame);
    const activeFrames = Math.max(1, Number(lastStep.activeFrames) || 1);
    const entry = lastStep.entry;

    if (entry && stepDealsDamage(entry)) {
      let damagingHitIndex = 0;
      for (let i = 0; i < timeline.resolvedSteps.length; i += 1) {
        const step = timeline.resolvedSteps[i];
        if (step && stepDealsDamage(step.entry)) damagingHitIndex += 1;
      }

      const mode = getComboCalcMode(combo || {});
      const airHitVariantDamage = resolveEntryAirHitVariantDamage(entry, mode);
      const usesAirHitVariant = !!(airHitVariantDamage != null && airHitVariantDamage > 0 && damagingHitIndex > 1);
      if (usesAirHitVariant) {
        const sourceKey = String(entry.mmdk_source_key || entry.mmdk_action_name || '')
          .toUpperCase()
          .replace(/\s+/g, '');
        const explicitAirHitAdv = Number(AIR_HIT_FRAME_ADV_BY_SOURCE_KEY[sourceKey]);
        if (Number.isFinite(explicitAirHitAdv)) return explicitAirHitAdv;
        const windows = resolveEntryActiveWindows(entry, hitFrame, totalFrames, activeFrames);
        if (Array.isArray(windows) && windows.length) {
          const lastWindow = windows[windows.length - 1];
          const lastWindowStart = Math.max(1, Number(lastWindow && lastWindow.start) || hitFrame);
          hitFrame = Math.min(totalFrames, lastWindowStart);
        }
      }
    }

    const remainingAfterHit = Math.max(0, totalFrames - hitFrame + 1);
    return Number(lastStep.opponentRecoveryFrames) - remainingAfterHit;
  }

  function computeKnockdownFrameAdvantageFallback(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const opponentState = resolveEntryOpponentStateOnHit(entry);
    if (opponentState !== 'KD' && opponentState !== 'HKD' && opponentState !== 'Wall Splat') return null;
    const onHitText = String(entry.on_hit == null ? '' : entry.on_hit).trim();
    if (parseFirstSignedNumberFromText(onHitText) != null) return null;
    const firstActiveFrame = resolveEntryFirstActiveFrame(entry);
    const totalFrames = resolveEntryTotalFrames(entry, firstActiveFrame);
    if (!(firstActiveFrame > 0) || !(totalFrames > 0)) return null;
    return Math.max(0, Number(totalFrames) - Number(firstActiveFrame) + 1);
  }

  function resolveLastDamagingEntryFromTimeline(combo, timeline) {
    if (!combo || typeof combo !== 'object' || !timeline || typeof timeline !== 'object') return null;
    const tokenMap = timeline && timeline.tokenMap && typeof timeline.tokenMap === 'object'
      ? timeline.tokenMap
      : null;
    const character = resolveCharacterSlug(timeline && timeline.character ? timeline.character : getComboCalcCharacterSlug());
    const mode = canonicalControlMode(timeline && timeline.mode ? timeline.mode : getComboCalcMode(combo));
    const steps = Array.isArray(timeline && timeline.stepTokens) ? timeline.stepTokens.slice() : [];
    if (!tokenMap || !character || !steps.length) return null;

    const trace = [];
    computeScaledDamageVariant(steps, tokenMap, {
      combo,
      characterSlug: character,
      mode,
      firstHitMultiplier: 1,
      trace,
    });

    for (let i = trace.length - 1; i >= 0; i -= 1) {
      const step = trace[i];
      if (!step || step.resolved !== true || !step.sourceKey) continue;
      const entry = findCalcEntryBySourceKey(tokenMap, step.sourceKey);
      if (entry) return entry;
    }
    return null;
  }

  function findCalcEntryBySourceKey(tokenMap, sourceKey) {
    if (!tokenMap || typeof tokenMap !== 'object' || !sourceKey) return null;
    const normalizedTarget = String(sourceKey).toUpperCase().replace(/\s+/g, '');
    if (!normalizedTarget) return null;
    for (const rows of Object.values(tokenMap)) {
      if (!Array.isArray(rows)) continue;
      for (const entry of rows) {
        const entrySource = String(entry && (entry.mmdk_source_key || entry.mmdk_action_name || ''))
          .toUpperCase()
          .replace(/\s+/g, '');
        if (entrySource === normalizedTarget) return entry;
      }
    }
    return null;
  }

  function computeFrameAdvantageFromCommand(combo, options = {}) {
    const timeline = options && options.timeline
      ? options.timeline
      : buildComboTimelineFromCommand(combo, { preferSa3: true });
    if (!timeline || !Array.isArray(timeline.resolvedSteps) || !timeline.resolvedSteps.length) return '';

    const entry = timeline.resolvedSteps[timeline.resolvedSteps.length - 1].entry;
    if (!entry) return '';

    const bloomAdv = resolveAkiBloomFrameAdvantageFromCommand(combo, timeline.stepTokens, timeline.tokenMap);
    const formattedBloomAdv = formatFrameAdvantageValue(bloomAdv);
    if (formattedBloomAdv) return formattedBloomAdv;

    const lastStep = timeline.resolvedSteps[timeline.resolvedSteps.length - 1];
    const sourceKeyForAdv = String(entry.mmdk_source_key || entry.mmdk_action_name || '')
      .toUpperCase()
      .replace(/\s+/g, '');
    const stepTokenForAdv = normalizeCalcTokenKey(lastStep && lastStep.stepToken ? lastStep.stepToken : '');
    const isSuperLikeStep = (
      String(getCalcEntryActionClass(entry) || '').toLowerCase() === 'super'
      || /^SAA_/.test(sourceKeyForAdv)
      || /^CAA_/.test(sourceKeyForAdv)
      || /^(?:SA[123]|(?:JUMP)?(?:236236|214214))/.test(stepTokenForAdv)
    );
    const stepTokens = Array.isArray(timeline.stepTokens) ? timeline.stepTokens : [];
    let lastRequestedToken = normalizeCalcTokenKey(stepTokens.length ? stepTokens[stepTokens.length - 1] : '');
    const tokenLooksSuper = (token) => /^(?:SA[123]|(?:JUMP)?(?:236236|214214)(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|AUTO|ANY)?)$/.test(token);
    if (!tokenLooksSuper(lastRequestedToken) && stepTokens.length >= 2) {
      const prevToken = normalizeCalcTokenKey(stepTokens[stepTokens.length - 2]);
      const attackTail = normalizeCalcTokenKey(stepTokens[stepTokens.length - 1]);
      const motionOnly = /^(?:236236|214214|41236|63214|623|421|236|214|22|44|66|360)$/.test(prevToken);
      const attackOnly = /^(?:LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|AUTO|ANY)$/.test(attackTail);
      if (motionOnly && attackOnly) {
        const combined = `${prevToken}${attackTail}`;
        if (tokenLooksSuper(combined)) lastRequestedToken = combined;
      }
    }

    const ambiguousDirectionalStrengthToken = /^[1-9](?:L|M|H)$/.test(lastRequestedToken);
    const directCandidates = timeline.tokenMap && typeof timeline.tokenMap === 'object'
      ? getFilteredCalcCandidates(lastRequestedToken, timeline.tokenMap, {
        preferSa3: true,
        combo,
      })
      : [];
    const knockdownFallback = computeKnockdownFrameAdvantageFallback(entry);
    const directKnockdownCandidate = ambiguousDirectionalStrengthToken && directCandidates.length
      ? directCandidates.find((candidate) => computeKnockdownFrameAdvantageFallback(candidate) != null) || null
      : null;
    const directKnockdownFallback = computeKnockdownFrameAdvantageFallback(directKnockdownCandidate);
    const damageTraceResolvedEntry = (
      ambiguousDirectionalStrengthToken
      && directKnockdownFallback == null
    )
      ? resolveLastDamagingEntryFromTimeline(combo, timeline)
      : null;
    const damageResolvedKnockdownFallback = computeKnockdownFrameAdvantageFallback(damageTraceResolvedEntry);
    const effectiveKnockdownFallback = knockdownFallback != null
      ? knockdownFallback
      : (directKnockdownFallback != null ? directKnockdownFallback : damageResolvedKnockdownFallback);

    const derivedAdv = computeDerivedFrameAdvantageForTimelineLastStep(timeline, combo);
    const formattedDerived = formatFrameAdvantageValue(derivedAdv) || '';
    if (formattedDerived && !isSuperLikeStep) {
      if (effectiveKnockdownFallback != null && Number(derivedAdv) <= 0) {
        return formatFrameAdvantageValue(effectiveKnockdownFallback);
      }
      return formattedDerived;
    }

    const onHitText = String(entry && entry.on_hit != null ? entry.on_hit : '').trim();
    const hasKdOnlyMarker = (
      parseFirstSignedNumberFromText(onHitText) == null
      && (
        /(?:^|[^A-Z0-9])(?:D|KD|HKD)(?:[^A-Z0-9]|$)/i.test(onHitText)
        || /ダウン|ハードダウン/.test(onHitText)
      )
    );

    if (isSuperLikeStep && hasKdOnlyMarker) {
      const mapped = Number(CINEMATIC_SUPER_FRAME_ADV_BY_SOURCE_KEY[sourceKeyForAdv]);
      if (Number.isFinite(mapped)) return formatFrameAdvantageValue(mapped);
      if (formattedDerived && derivedAdv >= 0) return formattedDerived;
    }

    if (effectiveKnockdownFallback != null && (!formattedDerived || Number(derivedAdv) < 0)) {
      return formatFrameAdvantageValue(effectiveKnockdownFallback);
    }

    if (lastStep && lastStep.opponentRecoveryFrames > 0 && !hasKdOnlyMarker) {
      return formatFrameAdvantageValue(lastStep.opponentRecoveryFrames);
    }

    const adv = resolveEntryFrameAdvantageOnHit(entry, { tokenMap: timeline && timeline.tokenMap });
    const formattedAdv = formatFrameAdvantageValue(adv);
    if (formattedAdv && !(isSuperLikeStep && Number(adv) < 0)) return formattedAdv;

    if (formattedDerived) return formattedDerived;

    const lastTokenLooksSuper = tokenLooksSuper(lastRequestedToken);
    if (lastTokenLooksSuper && timeline.tokenMap && typeof timeline.tokenMap === 'object') {
      const directSuperCandidates = directCandidates.filter((candidate) => getCalcEntrySuperLevel(candidate) > 0);
      if (directSuperCandidates.length) {
        const directAdv = resolveEntryFrameAdvantageOnHit(directSuperCandidates[0], { tokenMap: timeline && timeline.tokenMap });
        const formattedDirectAdv = formatFrameAdvantageValue(directAdv);
        if (formattedDirectAdv) return formattedDirectAdv;
      }
    }

    return '';
  }

  function computeOpponentStateFromCommand(combo, options = {}) {
    const timeline = options && options.timeline
      ? options.timeline
      : buildComboTimelineFromCommand(combo, { preferSa3: true });
    if (!timeline || !Array.isArray(timeline.resolvedSteps) || !timeline.resolvedSteps.length) return '';

    const bloomState = resolveAkiBloomOpponentStateFromCommand(combo, timeline.stepTokens, timeline.tokenMap);
    if (bloomState) return normalizeOpponentStateValue(bloomState);

    const lastStep = timeline.resolvedSteps[timeline.resolvedSteps.length - 1];
    const entry = lastStep.entry;
    const directState = resolveEntryOpponentStateOnHit(entry);
    if (directState) return normalizeOpponentStateValue(directState);

    const stepTokens = Array.isArray(timeline.stepTokens) ? timeline.stepTokens : [];
    const lastRequestedToken = normalizeCalcTokenKey(stepTokens.length ? stepTokens[stepTokens.length - 1] : '');
    const ambiguousDirectionalStrengthToken = /^[1-9](?:L|M|H)$/.test(lastRequestedToken);
    if (ambiguousDirectionalStrengthToken) {
      const damageResolvedEntry = resolveLastDamagingEntryFromTimeline(combo, timeline);
      const damageResolvedState = resolveEntryOpponentStateOnHit(damageResolvedEntry);
      if (damageResolvedState) return normalizeOpponentStateValue(damageResolvedState);
    }
    return '';
  }

  function resolveTimelineStepSelfMoveX(step, isLastStep) {
    const entry = step && step.entry ? step.entry : null;
    if (!entry) return { value: 0, known: false };
    const sourceKey = String(entry.mmdk_source_key || entry.mmdk_action_name || '').toUpperCase();
    const useCombined = !!(
      Array.isArray(entry.mmdk_hit_followup_source_keys)
      && entry.mmdk_hit_followup_source_keys.length > 0
      && (
        /_START/.test(sourceKey)
        || getCalcEntryActionClass(entry) === 'super'
      )
    );
    const total = parseNumericText(
      entry.mmdk_distance_self_move_x_total != null
        ? entry.mmdk_distance_self_move_x_total
        : (
          useCombined && entry.mmdk_combined_self_move_x_total != null
            ? entry.mmdk_combined_self_move_x_total
            : entry.mmdk_self_move_x_total
        ),
    );
    const firstHit = parseNumericText(
      entry.mmdk_distance_self_move_x_first_hit != null
        ? entry.mmdk_distance_self_move_x_first_hit
        : entry.mmdk_self_move_x_first_hit,
    );
    const runtimePostSelfDxWorld = parseNumericText(entry.rt_self_dx_post_median);
    const runtimePostSelfDxVs = runtimePostSelfDxWorld != null
      ? runtimePostSelfDxWorld * 100
      : null;
    const isCanceled = !!(step && step.isCanceledForVisual);
    const cancelIntoNonHitRoute = !!(step && step.cancelIntoNonHitRoute);
    const isMultiHit = entryHasMultipleHitWindows(entry);
    const isNonHitFollowupRoute = (
      isCanceled
      && step
      && step.actionClass === 'special'
      && !stepDealsDamage(entry)
    );
    const distanceSourceKey = String(
      entry.mmdk_distance_source_key
      || entry.mmdk_source_key
      || entry.mmdk_action_name
      || '',
    ).toUpperCase();
    const totalFrames = Math.max(0, Number(step && step.totalFrames) || 0);
    const visualDuration = Math.max(0, Number(step && step.visualDurationFrames) || 0);
    const runtimeRatio = (
      isCanceled && totalFrames > 0 && visualDuration > 0
    ) ? Math.max(0, Math.min(1, visualDuration / totalFrames)) : 1;
    const runtimePostSelfDxVsScaled = runtimePostSelfDxVs != null
      ? runtimePostSelfDxVs * runtimeRatio
      : null;

    if (isLastStep) {
      if (total != null && firstHit != null && stepDealsDamage(entry)) {
        const actionClass = String((step && step.actionClass) || getCalcEntryActionClass(entry) || '').toLowerCase();
        const suspiciousTotal = Math.abs(total) > Math.max(140, Math.abs(firstHit) * 2.5);
        if ((actionClass === 'special' || actionClass === 'super') && suspiciousTotal) {
          return { value: firstHit, known: true };
        }
      }
      if (total != null) return { value: total, known: true };
      if (firstHit != null) return { value: firstHit, known: true };
      if (runtimePostSelfDxVsScaled != null && Math.abs(runtimePostSelfDxVsScaled) > 0) {
        return { value: runtimePostSelfDxVsScaled, known: true };
      }
      return { value: 0, known: false };
    }

    if (!isCanceled) {
      if (total != null) return { value: total, known: true };
      if (firstHit != null) return { value: firstHit, known: true };
      if (runtimePostSelfDxVsScaled != null && Math.abs(runtimePostSelfDxVsScaled) > 0) {
        return { value: runtimePostSelfDxVsScaled, known: true };
      }
      return { value: 0, known: false };
    }
    if (isNonHitFollowupRoute) {
      // AKI Akidako route: canceled follow-up should not drift spacing.
      if (/AKIDAKO_END/.test(distanceSourceKey)) return { value: 0, known: true };
      if (firstHit != null) return { value: firstHit, known: true };
      if (total != null && totalFrames > 0 && visualDuration > 0) {
        const ratio = Math.max(0, Math.min(1, visualDuration / totalFrames));
        return { value: total * ratio, known: true };
      }
      if (total != null) return { value: total, known: true };
      return { value: 0, known: false };
    }
    if (isMultiHit) {
      if (isCanceled) {
        if (isCanceled && cancelIntoNonHitRoute && firstHit != null) {
          return { value: firstHit, known: true };
        }
        if (total != null && totalFrames > 0 && visualDuration > 0) {
          const ratio = Math.max(0, Math.min(1, visualDuration / totalFrames));
          return { value: total * ratio, known: true };
        }
        if (firstHit != null) return { value: firstHit, known: true };
      }
      if (total != null) return { value: total, known: true };
      if (firstHit != null) return { value: firstHit, known: true };
      return { value: 0, known: false };
    }

    if (isCanceled && cancelIntoNonHitRoute && firstHit != null) {
      return { value: firstHit, known: true };
    }

    if (total != null && totalFrames > 0 && visualDuration > 0) {
      const ratio = Math.max(0, Math.min(1, visualDuration / totalFrames));
      return { value: total * ratio, known: true };
    }
    if (firstHit != null) return { value: firstHit, known: true };
    if (total != null) return { value: total, known: true };
    return { value: 0, known: false };
  }

  function resolveTimelineStepTargetMoveX(step, isLastStep) {
    const entry = step && step.entry ? step.entry : null;
    if (!entry) return { value: 0, known: false };
    const sourceKey = String(entry.mmdk_source_key || entry.mmdk_action_name || '').toUpperCase();
    const useCombined = !!(
      Array.isArray(entry.mmdk_hit_followup_source_keys)
      && entry.mmdk_hit_followup_source_keys.length > 0
      && (
        /_START/.test(sourceKey)
        || getCalcEntryActionClass(entry) === 'super'
      )
    );
    const total = parseNumericText(
      entry.mmdk_distance_target_move_x_sum != null
        ? entry.mmdk_distance_target_move_x_sum
        : (
          useCombined && entry.mmdk_combined_target_move_x_sum != null
            ? entry.mmdk_combined_target_move_x_sum
            : entry.mmdk_target_move_x_sum
        ),
    );
    const firstHit = parseNumericText(
      entry.mmdk_distance_target_move_x_first != null
        ? entry.mmdk_distance_target_move_x_first
        : entry.mmdk_target_move_x_first,
    );
    const isCanceled = !!(step && step.isCanceledForVisual);
    const isMultiHit = entryHasMultipleHitWindows(entry);
    const runtimePostOppDxWorld = parseNumericText(entry.rt_opp_dx_post_median);
    const runtimePostOppDxVs = runtimePostOppDxWorld != null
      ? Math.abs(runtimePostOppDxWorld) * 100
      : null;
    const totalFrames = Math.max(0, Number(step && step.totalFrames) || 0);
    const visualDuration = Math.max(0, Number(step && step.visualDurationFrames) || 0);
    const runtimeRatio = (
      isCanceled && totalFrames > 0 && visualDuration > 0
    ) ? Math.max(0, Math.min(1, visualDuration / totalFrames)) : 1;
    const runtimePostOppDxVsScaled = runtimePostOppDxVs != null
      ? runtimePostOppDxVs * runtimeRatio
      : null;
    const isNonHitFollowupRoute = (
      isCanceled
      && step
      && step.actionClass === 'special'
      && !stepDealsDamage(entry)
    );
    const distanceSourceKey = String(
      entry.mmdk_distance_source_key
      || entry.mmdk_source_key
      || entry.mmdk_action_name
      || '',
    ).toUpperCase();

    if (isLastStep) {
      if (runtimePostOppDxVsScaled != null && runtimePostOppDxVsScaled > 0) {
        const bestStatic = Math.max(Math.abs(total || 0), Math.abs(firstHit || 0));
        if (bestStatic <= 0 || runtimePostOppDxVsScaled > (bestStatic * 1.15)) {
          return { value: runtimePostOppDxVsScaled, known: true };
        }
      }
      if (total != null) return { value: total, known: true };
      if (firstHit != null) return { value: firstHit, known: true };
      if (runtimePostOppDxVsScaled != null && runtimePostOppDxVsScaled > 0) {
        return { value: runtimePostOppDxVsScaled, known: true };
      }
      return { value: 0, known: false };
    }

    if (!isCanceled) {
      // Use step telemetry when static displacement fields are missing.
      if (total != null) return { value: total, known: true };
      if (firstHit != null) return { value: firstHit, known: true };
      if (runtimePostOppDxVsScaled != null && runtimePostOppDxVsScaled > 0) {
        return { value: runtimePostOppDxVsScaled, known: true };
      }
      return { value: 0, known: false };
    }
    if (isNonHitFollowupRoute) {
      // AKI Akidako route: canceled follow-up should not drift spacing.
      if (/AKIDAKO_END/.test(distanceSourceKey)) return { value: 0, known: true };
      if (firstHit != null) return { value: firstHit, known: true };
      if (total != null && totalFrames > 0 && visualDuration > 0) {
        const ratio = Math.max(0, Math.min(1, visualDuration / totalFrames));
        return { value: total * ratio, known: true };
      }
      if (total != null) return { value: total, known: true };
      return { value: 0, known: false };
    }
    if (isMultiHit) {
      if (isCanceled) {
        if (firstHit != null) return { value: firstHit, known: true };
        if (total != null && totalFrames > 0 && visualDuration > 0) {
          const ratio = Math.max(0, Math.min(1, visualDuration / totalFrames));
          return { value: total * ratio, known: true };
        }
      }
      if (total != null) return { value: total, known: true };
      if (firstHit != null) return { value: firstHit, known: true };
      return { value: 0, known: false };
    }

    if (firstHit != null) return { value: firstHit, known: true };
    if (total != null) return { value: total, known: true };
    return { value: 0, known: false };
  }

  function isWallConstrainedPositionLabel(value) {
    const text = String(value == null ? '' : value).trim();
    if (!text) return false;
    return (
      /壁/.test(text)
      || /wall/i.test(text)
      || /near[_\s-]?wall/i.test(text)
      || /reverse[_\s-]?wall/i.test(text)
      || /far[_\s-]?wall/i.test(text)
    );
  }

  function classifySafeJumpFromMetrics(frameAdvValue, endDistanceUnits) {
    const adv = parseNumericText(frameAdvValue) ?? parseFirstSignedNumberFromText(frameAdvValue);
    if (adv == null) return '';

    // Step 1: strict frame-adv gate.
    if (adv < 38) return '不可';

    // Step 2: distance windows (roughly separating 8-jump and 9-jump routes).
    if (!Number.isFinite(endDistanceUnits)) {
      if (adv >= 44) return '後転可+その場めくり';
      if (adv >= 42) return '後転可';
      if (adv >= 40) return 'その場のみ';
      return '不可';
    }

    const distance = Math.max(0, endDistanceUnits);
    const inJump8Window = distance >= 25 && distance <= 95;
    const inJump9Window = distance >= 115 && distance <= 220;
    const inGapWindow = distance > 95 && distance < 115;

    if (inJump8Window || inJump9Window) {
      if (adv >= 44) return '後転可+その場めくり';
      if (adv >= 42) return '後転可';
      if (adv >= 40) return 'その場のみ';
      return '不可';
    }
    if (inGapWindow) {
      if (adv >= 47) return '準';
      return '不可';
    }
    if (distance < 25) {
      if (adv >= 44) return '後転可+その場めくり';
      if (adv >= 42) return '後転可';
      if (adv >= 40) return 'その場のみ';
      return '不可';
    }
    return '不可';
  }

  function isAkiSa1DistanceOverrideTimeline(timeline) {
    if (getComboCalcCharacterSlug() !== 'aki') return false;
    if (!timeline || !Array.isArray(timeline.resolvedSteps) || !timeline.resolvedSteps.length) return false;
    const last = timeline.resolvedSteps[timeline.resolvedSteps.length - 1];
    if (!last || !last.entry) return false;
    const name = String(last.entry.move_name_jp || '');
    if (/SA1/.test(name) && /死屍累々/.test(name)) return true;
    const source = String(last.entry.mmdk_source_key || last.entry.mmdk_action_name || '').toUpperCase();
    if (/^SAA_01_START(?:\(\d+\))?$/.test(source)) return true;
    const token = normalizeCalcTokenKey(last.stepToken || '');
    return token === '236236K' || token === '236236L' || token === 'HSP' || token === '6HSP';
  }

  function isCinematicDistanceFallbackStep(step) {
    if (!step || typeof step !== 'object' || !step.entry || typeof step.entry !== 'object') return false;
    const actionClass = String(step.actionClass || getCalcEntryActionClass(step.entry) || '').toLowerCase();
    const sourceKey = String(step.entry.mmdk_source_key || step.entry.mmdk_action_name || '')
      .toUpperCase()
      .replace(/\s+/g, '');
    const stepToken = normalizeCalcTokenKey(step.stepToken || '');
    const superLike = (
      actionClass === 'super'
      || /^SAA_/.test(sourceKey)
      || /^CAA_/.test(sourceKey)
      || /^(?:SA[123]|(?:JUMP)?(?:236236|214214))/.test(stepToken)
    );
    if (!superLike) return false;
    const allowCombined = !!(
      Array.isArray(step.entry.mmdk_hit_followup_source_keys)
      && step.entry.mmdk_hit_followup_source_keys.length > 0
      && (
        /_START/.test(String(step.entry.mmdk_source_key || step.entry.mmdk_action_name || '').toUpperCase())
        || getCalcEntryActionClass(step.entry) === 'super'
      )
    );
    const targetTotal = parseNumericText(
      step.entry.mmdk_distance_target_move_x_sum != null
        ? step.entry.mmdk_distance_target_move_x_sum
        : (
          allowCombined && step.entry.mmdk_combined_target_move_x_sum != null
            ? step.entry.mmdk_combined_target_move_x_sum
            : step.entry.mmdk_target_move_x_sum
        ),
    );
    const targetFirst = parseNumericText(
      step.entry.mmdk_distance_target_move_x_first != null
        ? step.entry.mmdk_distance_target_move_x_first
        : step.entry.mmdk_target_move_x_first,
    );
    const hasTarget = (
      (targetTotal != null && Math.abs(targetTotal) > 0.0001)
      || (targetFirst != null && Math.abs(targetFirst) > 0.0001)
    );
    const oppRecovery = Number(step.opponentRecoveryFrames) || 0;
    if (hasTarget) return false;
    return oppRecovery > 0;
  }

  function resolveCinematicFallbackTargetMove(step, options = {}) {
    if (!isCinematicDistanceFallbackStep(step)) return null;
    const caps = (options && options.distanceCaps) || getDistanceCapMetricsForCombo(options && options.combo, options && options.timeline);
    const postCap = Number(caps && caps.postCap);
    const oppRecovery = Math.max(0, Number(step.opponentRecoveryFrames) || 0);
    const remainingAfterHit = Math.max(0, Number(step.remainingAfterHitFrames) || 0);
    const advantageFrames = Math.max(0, oppRecovery - remainingAfterHit);
    let fallback = Math.max(oppRecovery, advantageFrames);
    const isLastStep = !!(options && options.isLastStep);
    if (isLastStep) {
      // Cinematic super enders (e.g., SA3) often omit target displacement
      // in source data but still resolve to full-screen post-hit spacing.
      fallback = Math.max(fallback, Number.isFinite(postCap) ? postCap : POST_DISTANCE_SCREEN_CAP);
    }
    return fallback;
  }

  function resolveTimelineLastStepRuntimePostDistancePeak(timeline) {
    if (!timeline || !Array.isArray(timeline.resolvedSteps) || !timeline.resolvedSteps.length) return null;
    const last = timeline.resolvedSteps[timeline.resolvedSteps.length - 1];
    if (!last || !last.entry) return null;
    const runtimeEntry = resolveRuntimeProxyEntry(last.entry, timeline && timeline.tokenMap);
    const settleDist = parseNumericText(runtimeEntry && runtimeEntry.rt_post_settle_distance_median);
    if (settleDist != null && settleDist > 0) return settleDist;
    const peakMax = parseNumericText(runtimeEntry && runtimeEntry.rt_post_distance_peak_max);
    if (peakMax != null && peakMax > 0) return peakMax;
    const peakMedian = parseNumericText(runtimeEntry && runtimeEntry.rt_post_distance_peak_median);
    if (peakMedian != null && peakMedian > 0) return peakMedian;
    return null;
  }

  function computePdResolvedWallPush(overflowVs) {
    const overflow = Math.max(0, Number(overflowVs) || 0);
    if (overflow <= 0) return 0;
    // PsychoDrive-style push flow: overflow first enters a no-push offset band,
    // then resolves into screen push until it reaches the push-range cap.
    const shifted = Math.max(
      PD_PUSH_CORNER_VS,
      Math.min(PD_PUSH_CAP_VS, overflow + PD_PUSH_OFFSET_VS),
    );
    return Math.max(0, Math.min(PD_PUSH_RANGE_VS, shifted - PD_PUSH_CORNER_VS));
  }

  function stepLikelyAllowsAutoSideSwitch(step) {
    const entry = step && step.entry ? step.entry : null;
    if (!entry || typeof entry !== 'object') return false;
    const actionClass = String(step.actionClass || getCalcEntryActionClass(entry) || '').toLowerCase();
    if (actionClass === 'jump') return true;
    const hits = Array.isArray(entry.mmdk_hits) ? entry.mmdk_hits : [];
    if (hits.some((hit) => Math.abs(Number(hit && hit.move_dest_y) || 0) > 0)) return true;
    const opponentState = String(resolveEntryOpponentStateOnHit(entry) || '').toUpperCase();
    if (opponentState === 'WALL BOUNCE' || opponentState === 'WALL SPLAT') return true;
    return false;
  }

  function simulatePdDistanceFlow(combo, timeline, distanceCaps) {
    const positionBucket = normalizePositionDistanceBucket(combo && combo.position);
    const wallConstrained = positionBucket === 'wall' || positionBucket === 'near_wall';
    const minVs = Number.isFinite(distanceCaps && distanceCaps.minVs) ? distanceCaps.minVs : 0;
    const startVs = Number.isFinite(distanceCaps && distanceCaps.startVs) ? distanceCaps.startVs : 0;
    const postCap = Number.isFinite(distanceCaps && distanceCaps.postCap) ? distanceCaps.postCap : POST_DISTANCE_SCREEN_CAP;
    const targetForwardCap = Number.isFinite(distanceCaps && distanceCaps.targetForwardCap)
      ? Math.max(0, distanceCaps.targetForwardCap)
      : Number.POSITIVE_INFINITY;

    let signedSpacing = startVs;
    let carryForward = 0;
    let carryForwardRaw = 0;
    let sideSwitchCount = 0;
    let hasMoveData = false;
    let targetWallRoom = wallConstrained ? targetForwardCap : Number.POSITIVE_INFINITY;
    let totalWallOverflow = 0;
    let resolvedWallPush = 0;

    timeline.resolvedSteps.forEach((step, idx) => {
      const isLastStep = idx === timeline.resolvedSteps.length - 1;
      const self = resolveTimelineStepSelfMoveX(step, isLastStep);
      const target = resolveTimelineStepTargetMoveX(step, isLastStep);
      let selfValue = Number(self.value) || 0;
      let targetValue = Number(target.value) || 0;
      let selfKnown = !!self.known;
      let targetKnown = !!target.known;
      const isCinematicFallback = isCinematicDistanceFallbackStep(step);

      if (isCinematicFallback) {
        const fallbackTarget = resolveCinematicFallbackTargetMove(step, {
          isLastStep,
          distanceCaps,
          combo,
          timeline,
        });
        if (fallbackTarget != null && fallbackTarget > 0) {
          targetValue = fallbackTarget;
          targetKnown = true;
        }
        selfValue = 0;
        selfKnown = false;
      }

      if (selfKnown || targetKnown) hasMoveData = true;
      const prevResolvedSpacing = signedSpacing;

      let appliedTarget = targetValue;
      if (wallConstrained) {
        if (targetValue > 0) {
          const room = Number.isFinite(targetWallRoom) ? Math.max(0, targetWallRoom) : targetValue;
          const beforeWall = Math.min(targetValue, room);
          const overflow = Math.max(0, targetValue - beforeWall);
          appliedTarget = beforeWall;
          carryForward += Math.max(0, beforeWall);
          carryForwardRaw += Math.max(0, targetValue);
          if (Number.isFinite(targetWallRoom)) {
            targetWallRoom = Math.max(0, targetWallRoom - beforeWall);
          }
          if (overflow > 0) {
            totalWallOverflow += overflow;
          }
        } else if (targetValue < 0 && Number.isFinite(targetWallRoom)) {
          targetWallRoom = Math.min(CARRY_STAGE_CAP_VS, targetWallRoom + Math.abs(targetValue));
        }

        const nextWallPush = computePdResolvedWallPush(totalWallOverflow);
        const wallPushDelta = Math.max(0, nextWallPush - resolvedWallPush);
        resolvedWallPush = nextWallPush;
        signedSpacing += appliedTarget - selfValue + wallPushDelta;
      } else {
        if (targetValue > 0) {
          carryForward += targetValue;
          carryForwardRaw += targetValue;
        }
        signedSpacing += appliedTarget - selfValue;
      }

      if (!Number.isFinite(signedSpacing)) signedSpacing = 0;
      const wallContactActive = (
        positionBucket === 'wall'
        || (wallConstrained && Number.isFinite(targetWallRoom) && targetWallRoom <= 0)
        || totalWallOverflow > 0
      );
      if (wallContactActive) {
        if (signedSpacing < minVs) signedSpacing = minVs;
      } else if (Math.abs(signedSpacing) < minVs) {
        signedSpacing = signedSpacing < 0 ? -minVs : minVs;
      }
      if (Math.abs(signedSpacing) > postCap) {
        signedSpacing = signedSpacing < 0 ? -postCap : postCap;
      }
      if (
        (prevResolvedSpacing > 0 && signedSpacing < 0)
        || (prevResolvedSpacing < 0 && signedSpacing > 0)
      ) {
        if (stepLikelyAllowsAutoSideSwitch(step)) {
          sideSwitchCount += 1;
        } else if (signedSpacing < 0) {
          signedSpacing = minVs;
        } else {
          signedSpacing = -minVs;
        }
      }
    });

    return {
      endRaw: Math.abs(signedSpacing),
      carryRaw: Math.max(0, carryForward),
      carryRawUncapped: Math.max(0, carryForwardRaw),
      sideSwitchCount,
      hasMoveData,
      hasDistanceEstimate: hasMoveData || Number.isFinite(startVs),
    };
  }

  function computeDistanceMetricsFromTimeline(combo, timeline, frameAdvValue) {
    if (!timeline || !Array.isArray(timeline.resolvedSteps) || !timeline.resolvedSteps.length) {
      return {
        carryDistance: '',
        endDistance: '',
        sideSwitch: '',
        safeJump: classifySafeJumpFromMetrics(frameAdvValue, Number.NaN),
      };
    }

    const distanceCaps = getDistanceCapMetricsForCombo(combo, timeline);
    const postCap = Number.isFinite(distanceCaps.postCap) ? distanceCaps.postCap : POST_DISTANCE_SCREEN_CAP;
    const minVs = Number.isFinite(distanceCaps.minVs) ? distanceCaps.minVs : 0;
    const startVs = Number.isFinite(distanceCaps.startVs) ? distanceCaps.startVs : 0;
    const carryCap = Number.isFinite(distanceCaps.carryCap) ? distanceCaps.carryCap : CARRY_DISTANCE_WALL_TO_WALL_CAP;
    const pdDistance = simulatePdDistanceFlow(combo, timeline, distanceCaps);
    let hasMoveData = pdDistance.hasMoveData === true;
    const hasDistanceEstimate = pdDistance.hasDistanceEstimate === true;
    let endRaw = Number(pdDistance.endRaw) || 0;
    if (!Number.isFinite(endRaw)) endRaw = 0;
    const sideSwitchCount = Number(pdDistance.sideSwitchCount) || 0;

    const lastStepForTelemetry = timeline.resolvedSteps[timeline.resolvedSteps.length - 1];
    const lastEntry = lastStepForTelemetry && lastStepForTelemetry.entry ? lastStepForTelemetry.entry : null;
    const lastRuntimeEntry = resolveRuntimeProxyEntry(lastEntry, timeline && timeline.tokenMap);
    const settleDistanceTelemetry = (
      parseNumericText(lastRuntimeEntry && lastRuntimeEntry.rt_post_settle_distance_median)
      ?? parseNumericText(lastEntry && lastEntry.rt_post_settle_distance_median)
    );
    const lastActionClass = String((lastStepForTelemetry && lastStepForTelemetry.actionClass) || getCalcEntryActionClass(lastEntry) || '').toLowerCase();
    const lastSourceKey = String(lastEntry && (lastEntry.mmdk_source_key || lastEntry.mmdk_action_name || '') || '').toUpperCase();
    const lastManualDistanceOverride = !!(
      lastEntry
      && (
        lastEntry.mmdk_distance_manual_override === true
        || String(lastEntry.mmdk_distance_manual_override || '').toLowerCase() === 'true'
      )
    );
    const lastIsSuperLikeDistanceStep = !!(
      lastActionClass === 'super'
      || /^SAA_/.test(lastSourceKey)
      || /^CAA_/.test(lastSourceKey)
    );

    const runtimePostPeak = resolveTimelineLastStepRuntimePostDistancePeak(timeline);
    if (runtimePostPeak != null && runtimePostPeak > endRaw) {
      endRaw = Math.max(endRaw, runtimePostPeak * 0.9);
      hasMoveData = true;
    }
    if (Number.isFinite(settleDistanceTelemetry) && settleDistanceTelemetry > 0) {
      // Use settle as a correction signal, not a hard override.
      const diff = Math.abs(endRaw - settleDistanceTelemetry);
      const settleWeight = lastIsSuperLikeDistanceStep
        ? (diff > 120 ? 0.22 : 0.25)
        : (diff > 120 ? 0.25 : 0.35);
      endRaw = (endRaw * (1 - settleWeight)) + (settleDistanceTelemetry * settleWeight);
      hasMoveData = true;
    }
    if (endRaw < minVs) endRaw = minVs;
    if (endRaw > postCap) endRaw = postCap;

    let carryRaw = Math.max(0, Number(pdDistance.carryRaw) || 0);
    if (isAkiSa1DistanceOverrideTimeline(timeline)) {
      endRaw = postCap;
      carryRaw = Math.max(0, postCap - startVs);
      hasMoveData = true;
    }

    if (lastIsSuperLikeDistanceStep && Number.isFinite(startVs) && Number.isFinite(endRaw)) {
      // Keep carry consistent with corrected post spacing on super-like enders.
      const carryFromEndDistance = Math.max(0, endRaw - startVs);
      if (carryFromEndDistance > carryRaw) {
        carryRaw = carryFromEndDistance;
        hasMoveData = true;
      }
    }

    const lastStepForCarry = timeline.resolvedSteps[timeline.resolvedSteps.length - 1];
    if (carryRaw <= 0 && isCinematicDistanceFallbackStep(lastStepForCarry) && Number.isFinite(endRaw) && endRaw > 0) {
      // Cinematic enders can miss target movement fields; fall back to resolved post distance.
      carryRaw = endRaw;
      if (Number.isFinite(settleDistanceTelemetry) && settleDistanceTelemetry > 0 && Number.isFinite(startVs)) {
        carryRaw = Math.max(carryRaw, settleDistanceTelemetry - startVs);
      }
      hasMoveData = true;
    }

    if (Number.isFinite(settleDistanceTelemetry) && settleDistanceTelemetry > 0 && Number.isFinite(startVs)) {
      // When per-step target movement is under-reported, recover carry baseline
      // from settle telemetry (opponent start-to-end displacement proxy).
      const carryFromSettle = Math.max(0, settleDistanceTelemetry - startVs);
      if (
        carryFromSettle > carryRaw
        && (
          carryRaw <= 0
          || carryFromSettle > (carryRaw * 1.4)
        )
      ) {
        carryRaw = carryFromSettle;
        hasMoveData = true;
      }
    }
    // Do not derive carry from post-spacing delta here.
    // End distance can increase from attacker retreat, which should not count as carry.

    if (carryRaw > carryCap) {
      carryRaw = carryCap;
    }
    if (!Number.isFinite(carryRaw) || carryRaw < 0) carryRaw = 0;

    return {
      carryDistance: hasMoveData ? formatNumberText(String(Math.round(carryRaw))) : '',
      endDistance: hasDistanceEstimate ? formatNumberText(String(Math.round(endRaw))) : '',
      sideSwitch: hasMoveData ? (sideSwitchCount > 0 ? 'Yes' : 'No') : '',
      safeJump: classifySafeJumpFromMetrics(
        frameAdvValue,
        hasDistanceEstimate ? endRaw : Number.NaN,
      ),
    };
  }

  const DRIVE_UNIT_COST_OD = 20000;
  const DRIVE_UNIT_COST_DI = 10000;
  const DRIVE_UNIT_COST_CDR = 30000;
  const DRIVE_UNIT_COST_DR = 10000;
  const DRIVE_REQ_POSITIVE_UNITS = 100;
  const DRIVE_UNIT_REGEN_PER_FRAME_NORMAL = 20;
  const DRIVE_UNIT_REGEN_PER_FRAME_BURNOUT = 25;
  const DRIVE_UNIT_REGEN_DELAY_FRAMES = 90;
  const SA_UNIT_COST_SA1 = 10000;
  const SA_UNIT_COST_SA2 = 20000;
  const SA_UNIT_COST_SA3_CA = 30000;
  const DRIVE_UNIT_LOSS_SA1 = 5000;
  const DRIVE_UNIT_LOSS_SA2 = 10000;
  const DRIVE_UNIT_LOSS_SA3 = 15000;
  const DRIVE_UNIT_LOSS_CA = 20000;
  /** Opponent drive loss on DI hit (normal hit, not PC) — SF6systems.md: 1 bar. */
  const DRIVE_UNIT_OPPONENT_LOSS_DI_HIT = 10000;
  const BURNOUT_CHIP_RATE = 0.25;
  const BURNOUT_BLOCK_ADV_BONUS = 4;

  /**
   * Opponent drive regen only on timeline frames where they are not in our combo hitstun
   * (merged [firstActiveFrameAbs, recoveryEndFrameAbs] per damaging step), after the same
   * global delay as self regen. Replaces flat (totalFrames - delay) * rate which ignored hitstun.
   */
  function computeOpponentTimelineRegen(resolvedSteps, totalFrames, regenRate, delayFrames) {
    if (!Array.isArray(resolvedSteps) || !resolvedSteps.length) return 0;
    const T = Math.max(0, Math.floor(Number(totalFrames) || 0));
    if (T <= 0 || regenRate <= 0) return 0;
    const delay = Math.max(0, Math.floor(Number(delayFrames) || 0));
    const intervals = [];
    for (const step of resolvedSteps) {
      if (!step || !step.entry) continue;
      const entry = step.entry;
      const isHitStep = (Number(entry.mmdk_damage_sum) || 0) > 0 || stepDealsDamage(entry);
      if (!isHitStep) continue;
      const startRaw = Number(step.firstActiveFrameAbs);
      const endRaw = Number(step.recoveryEndFrameAbs);
      if (!Number.isFinite(startRaw) || !Number.isFinite(endRaw)) continue;
      const start = Math.max(1, Math.floor(startRaw));
      const end = Math.max(start, Math.floor(endRaw));
      intervals.push({ start, end });
    }
    intervals.sort((a, b) => a.start - b.start);
    const merged = [];
    for (const iv of intervals) {
      if (!merged.length) {
        merged.push({ start: iv.start, end: iv.end });
        continue;
      }
      const last = merged[merged.length - 1];
      if (iv.start <= last.end + 1) {
        last.end = Math.max(last.end, iv.end);
      } else {
        merged.push({ start: iv.start, end: iv.end });
      }
    }
    const inHurt = (f) => merged.some((m) => f >= m.start && f <= m.end);
    let regen = 0;
    for (let f = 1; f <= T; f += 1) {
      if (f <= delay) continue;
      if (inHurt(f)) continue;
      regen += regenRate;
    }
    return regen;
  }

  function computeDriveGaugeTotalsFromCommand(combo, options = {}) {
    const blank = {
      selfDelta: '',
      guardLoss: '',
      normalLoss: '',
      pcLoss: '',
      opponentDelta: '',
      driveReq: '',
      saDelta: '',
      saDeltaOpponent: '',
      saReq: '',
      boChipDamage: '',
      interrupt: '',
    };
    if (!combo || typeof combo !== 'object') return blank;
    const timeline = options && options.timeline
      ? options.timeline
      : buildComboTimelineFromCommand(combo, { preferSa3: true });
    if (!timeline || !Array.isArray(timeline.resolvedSteps) || !timeline.resolvedSteps.length) return blank;
    const { resolvedSteps, totalTimelineFrames } = timeline;

    let selfGain = 0;
    let selfCost = 0;
    let guardLoss = 0;
    let normalLoss = 0;
    let pcLoss = 0;
    let guardGapReached = false;
    let boChipDamage = 0;
    let boChipGapReached = false;
    let hasBoGuardFrameData = false;
    const reqSteps = [];
    let saGain = 0;
    let saGainTgt = 0;
    let saCost = 0;
    let saGainScale = 1;
    const saReqSteps = [];
    let lastSuperStepIndex = -1;
    let lastSa3CostIndex = -1;
    let saGainAtLastSa3 = 0;

    const counterType = normalizeCounterTypeForCalc(combo.counter_type || '');
    let pcApplied = false;
    /** Counter-hit only: summed opponent drive for drive_delta_opponent (generic hits use min guard/punish). */
    let counterOpponentDeltaLoss = 0;
    for (let i = 0; i < resolvedSteps.length; i += 1) {
      const step = resolvedSteps[i];
      const entry = step.entry;
      if (!entry) continue;
      const driveGain = Number(entry.drive_gain) || 0;
      const dgNum = Number(entry.drive_loss_guard);
      const dpNum = Number(entry.drive_loss_punish);
      const driveGuard = Number.isFinite(dgNum) ? dgNum : 0;
      const drivePunish = Number.isFinite(dpNum) ? dpNum : 0;
      const gFin = Number.isFinite(dgNum);
      const pFin = Number.isFinite(dpNum);
      const saGainVal = Number(entry.sa_gain) || 0;
      const saGainTgtVal = Number(entry.mmdk_sa_gain_tgt_sum) || 0;
      const isCDR = isDriveRushCancelStepToken(step.stepToken);
      const isDR = !isCDR && isDriveRushEntry(entry, step.stepToken);
      const isDI = isFrameMeterDriveImpactEntry(entry, { stepToken: step.stepToken });
      const isOD = !isDI && !isDR && !isCDR
        && isCalcOdEntryForStep(entry, step.stepToken) && getCalcEntryActionClass(entry) === 'special';

      let stepCost = 0;
      if (isCDR) stepCost = DRIVE_UNIT_COST_CDR;
      else if (isDR) stepCost = DRIVE_UNIT_COST_DR;
      else if (isDI) stepCost = DRIVE_UNIT_COST_DI;
      else if (isOD) stepCost = DRIVE_UNIT_COST_OD;

      const superLevel = getCalcEntrySuperLevel(entry);
      let saStepCost = 0;
      if (isCalcCaEntry(entry) || superLevel === 3) saStepCost = SA_UNIT_COST_SA3_CA;
      else if (superLevel === 2) saStepCost = SA_UNIT_COST_SA2;
      else if (superLevel === 1) saStepCost = SA_UNIT_COST_SA1;

      selfGain += driveGain;
      selfCost += stepCost;

      const effectiveSaGainVal = Math.round(saGainVal * saGainScale);
      saGain += effectiveSaGainVal;
      saGainTgt += saGainTgtVal;
      saCost += saStepCost;
      if (saStepCost > 0) lastSuperStepIndex = i;
      if (superLevel === 3 || isCalcCaEntry(entry)) {
        lastSa3CostIndex = i;
        saGainAtLastSa3 = saGain;
      }
      reqSteps.push({ gain: driveGain, cost: stepCost });
      saReqSteps.push({ gain: effectiveSaGainVal, cost: saStepCost });

      // After an SA fires with combo_sp_gain, apply its scale to all subsequent SA gains.
      if (saStepCost > 0 && entry.combo_sp_gain != null && entry.combo_sp_gain < 100) {
        saGainScale = Math.min(saGainScale, entry.combo_sp_gain / 100);
      }

      const onBlockNum = parseFirstSignedNumberFromText(String(entry.on_block || '').trim());
      if (onBlockNum != null) hasBoGuardFrameData = true;
      if (!guardGapReached) {
        guardLoss += driveGuard;
        if (onBlockNum != null && onBlockNum <= 0) guardGapReached = true;
      }
      if (!boChipGapReached) {
        boChipDamage += Math.floor((getEntryBaseDamageForCalc(entry) || 0) * BURNOUT_CHIP_RATE);
        if (onBlockNum != null && onBlockNum + BURNOUT_BLOCK_ADV_BONUS <= 0) boChipGapReached = true;
      }

      const isHitStep = (Number(entry.mmdk_damage_sum) || 0) > 0 || stepDealsDamage(entry);
      if (!pcApplied && isHitStep) {
        if (isDI) {
          pcLoss += drivePunish;
        } else if (superLevel > 0) {
          if (isCalcCaEntry(entry)) pcLoss -= DRIVE_UNIT_LOSS_CA;
          else if (superLevel === 3) pcLoss -= DRIVE_UNIT_LOSS_SA3;
          else if (superLevel === 2) pcLoss -= DRIVE_UNIT_LOSS_SA2;
          else if (superLevel === 1) pcLoss -= DRIVE_UNIT_LOSS_SA1;
        } else {
          pcLoss += drivePunish;
        }
        pcApplied = true;
      } else if (pcApplied) {
        if (isDI) {
          pcLoss += drivePunish;
        } else if (superLevel > 0) {
          if (isCalcCaEntry(entry)) pcLoss -= DRIVE_UNIT_LOSS_CA;
          else if (superLevel === 3) pcLoss -= DRIVE_UNIT_LOSS_SA3;
          else if (superLevel === 2) pcLoss -= DRIVE_UNIT_LOSS_SA2;
          else if (superLevel === 1) pcLoss -= DRIVE_UNIT_LOSS_SA1;
        }
      }

      // Normal-hit opponent drive: only DI and SA/CA (not generic normals).
      if (isHitStep) {
        if (isDI) {
          if (drivePunish !== 0) normalLoss += drivePunish;
          else normalLoss -= DRIVE_UNIT_OPPONENT_LOSS_DI_HIT;
        } else if (superLevel > 0) {
          if (isCalcCaEntry(entry)) normalLoss -= DRIVE_UNIT_LOSS_CA;
          else if (superLevel === 3) normalLoss -= DRIVE_UNIT_LOSS_SA3;
          else if (superLevel === 2) normalLoss -= DRIVE_UNIT_LOSS_SA2;
          else if (superLevel === 1) normalLoss -= DRIVE_UNIT_LOSS_SA1;
        }
      }

      // drive_delta_opponent: normal = same as d_normal (DI/SA only, no generic route chip). Counter = sum generics + DI/SA.
      if (counterType === 'C' && isHitStep) {
        if (isDI) {
          if (drivePunish !== 0) counterOpponentDeltaLoss += drivePunish;
          else counterOpponentDeltaLoss -= DRIVE_UNIT_OPPONENT_LOSS_DI_HIT;
        } else if (superLevel > 0) {
          if (isCalcCaEntry(entry)) counterOpponentDeltaLoss -= DRIVE_UNIT_LOSS_CA;
          else if (superLevel === 3) counterOpponentDeltaLoss -= DRIVE_UNIT_LOSS_SA3;
          else if (superLevel === 2) counterOpponentDeltaLoss -= DRIVE_UNIT_LOSS_SA2;
          else if (superLevel === 1) counterOpponentDeltaLoss -= DRIVE_UNIT_LOSS_SA1;
        } else {
          let chip = 0;
          if (gFin && pFin) chip = Math.min(dgNum, dpNum);
          else if (pFin) chip = dpNum;
          else if (gFin) chip = dgNum;
          if (chip !== 0) counterOpponentDeltaLoss += chip;
        }
      }

    }

    // Minimum drive requirement: simulate forward, find highest deficit at any cost step.
    // Pass 1: optimistic (all gains count).
    // Pass 2: if pass-1 minimum would cause burnout at an earlier step, zero gains after
    //         that burnout point and recompute.
    // Need balance > 0 BEFORE each spend (SF6 allows any drive move with > 0 gauge).
    // Gain from a hit happens AFTER the spend, so it only offsets future cost steps.
    const calcMinReq = (steps) => {
      if (!Array.isArray(steps) || !steps.length) return 0;
      const hasLaterCost = new Array(steps.length).fill(false);
      let seenCost = false;
      for (let i = steps.length - 1; i >= 0; i -= 1) {
        hasLaterCost[i] = seenCost;
        const step = steps[i];
        if (step && step.cost > 0) seenCost = true;
      }
      let minReq = 0;
      let cumGain = 0;
      let cumCost = 0;
      for (let i = 0; i < steps.length; i += 1) {
        const s = steps[i];
        if (s.cost > 0) {
          // balance before spend = start + cumGain - cumCost; need > 0
          const neededBefore = cumCost - cumGain + DRIVE_REQ_POSITIVE_UNITS;
          const neededAfter = hasLaterCost[i]
            ? (cumCost + s.cost - cumGain + DRIVE_REQ_POSITIVE_UNITS)
            : neededBefore;
          minReq = Math.max(minReq, neededBefore, neededAfter);
          cumCost += s.cost;
        }
        cumGain += s.gain;
      }
      return Math.max(0, minReq);
    };
    let driveReqUnits = calcMinReq(reqSteps);

    // SA req: must have exact amount before spending (balance >= cost, no burnout concept).
    // Gain happens after spend, so it only offsets later cost steps.
    const calcSaMinReq = (steps) => {
      let minReq = 0;
      let cumGain = 0;
      let cumCost = 0;
      for (const s of steps) {
        if (s.cost > 0) {
          const needed = s.cost + cumCost - cumGain;
          if (needed > minReq) minReq = needed;
          cumCost += s.cost;
        }
        cumGain += s.gain;
      }
      return minReq;
    };
    const saReqUnits = calcSaMinReq(saReqSteps);

    let saDelta = saGain - saCost;
    if (lastSa3CostIndex >= 0) {
      // SA3/CA resets gauge; ignore gains before the SA3, count gains after.
      saDelta = (saGain - saGainAtLastSa3) - saCost;
      if (lastSuperStepIndex === resolvedSteps.length - 1) {
        saDelta = -saCost;
      }
    }
    const boState = String(combo.bo_state || '').trim();
    const regenRate = boState === 'BO'
      ? DRIVE_UNIT_REGEN_PER_FRAME_BURNOUT
      : DRIVE_UNIT_REGEN_PER_FRAME_NORMAL;
    const regenFrames = Math.max(0, (totalTimelineFrames || 0) - DRIVE_UNIT_REGEN_DELAY_FRAMES);
    const selfRegen = regenFrames * regenRate;
    const selfDelta = selfGain - selfCost + selfRegen;
    const opponentRegen = computeOpponentTimelineRegen(
      resolvedSteps,
      totalTimelineFrames || 0,
      regenRate,
      DRIVE_UNIT_REGEN_DELAY_FRAMES,
    );
    const opponentLossForDelta = counterType === 'PC'
      ? pcLoss
      : counterType === 'C'
        ? counterOpponentDeltaLoss
        : normalLoss;
    const opponentDelta = opponentLossForDelta + opponentRegen;

    const hasDriveCost = reqSteps.some((s) => s.cost > 0);
    const hasSaCost = saReqSteps.some((s) => s.cost > 0);
    const fmtBars = (val, options = {}) => {
      if (val === 0) return '';
      const raw = (val / 10000).toFixed(2).replace(/\.?0+$/, '');
      if (options.showPlus && val > 0) return `+${raw}`;
      return raw;
    };
    const driveReqFmt = hasDriveCost
      ? Math.max(DRIVE_REQ_POSITIVE_UNITS / 10000, driveReqUnits / 10000).toFixed(2).replace(/\.?0+$/, '')
      : '-';
    const saReqFmt = (hasSaCost && saReqUnits > 0)
      ? (saReqUnits / 10000).toFixed(2).replace(/\.?0+$/, '')
      : '-';
    const interruptState = hasBoGuardFrameData
      ? (boChipGapReached ? '可' : '不可')
      : '';
    return {
      selfDelta: fmtBars(selfDelta),
      guardLoss: fmtBars(guardLoss),
      normalLoss: normalLoss !== 0 ? fmtBars(normalLoss) : '-',
      pcLoss: fmtBars(pcLoss),
      opponentDelta: opponentDelta === 0 ? '-' : fmtBars(opponentDelta),
      driveReq: driveReqFmt,
      saDelta: fmtBars(saDelta),
      saDeltaOpponent: fmtBars(saGainTgt),
      saReq: saReqFmt,
      boChipDamage: boChipDamage > 0 ? String(boChipDamage) : '-',
      interrupt: interruptState,
    };
  }

  function computeDriveEfficiencyValue(combo) {
    if (!combo || typeof combo !== 'object') return '';
    const damage = parseNumericText(combo.damage_normal)
      ?? parseNumericText(combo.damage_counter)
      ?? parseNumericText(combo.damage_punish);
    const driveDelta = parseNumericText(combo.drive_delta);
    if (damage == null) return '';
    if (driveDelta == null) return '-';
    if (driveDelta >= 0) return '+';
    const efficiency = damage / Math.abs(driveDelta);
    if (!Number.isFinite(efficiency)) return '-';
    const compact = efficiency.toFixed(2).replace(/\.?0+$/, '');
    return formatNumberText(compact);
  }

  function markComboDerivedDirty(combo) {
    if (!combo || typeof combo !== 'object') return;
    combo._derivedDirty = true;
  }

  function shouldUpdateDerivedDamageField(prevValue, nextValue, forceDamage) {
    const prev = String(prevValue == null ? '' : prevValue).trim();
    const next = String(nextValue == null ? '' : nextValue).trim();
    if (prev === next) return false;
    if (next === '-') return true;
    if (forceDamage) return true;
    if (!prev || prev === '-') return true;
    return false;
  }

  function shouldUpdateDerivedField(prevValue, nextValue, forceDerived) {
    return shouldUpdateDerivedDamageField(prevValue, nextValue, forceDerived);
  }

  function syncDerivedComboFields(combo, options = {}) {
    if (!combo || typeof combo !== 'object') return false;
    let changed = false;
    const forceDamage = options && options.forceDamage === true;
    const normalizedVs = normalizeVsCharacterValue(combo.vs_character);
    if (String(combo.vs_character || '') !== normalizedVs) {
      combo.vs_character = normalizedVs;
      changed = true;
    }
    const normalizedOpponentState = normalizeOpponentStateValue(combo.opponent_state || '');
    if (String(combo.opponent_state || '') !== normalizedOpponentState) {
      combo.opponent_state = normalizedOpponentState;
      changed = true;
    }
    const normalizedSafeJump = normalizeSafeJumpValue(combo.safe_jump || '');
    if (String(combo.safe_jump || '') !== normalizedSafeJump) {
      combo.safe_jump = normalizedSafeJump;
      changed = true;
    }
    const sideSwitchRaw = String(combo.side_switch || '').trim();
    let normalizedSideSwitch = '';
    if (/^(?:yes|可)$/i.test(sideSwitchRaw)) normalizedSideSwitch = 'Yes';
    else if (/^(?:no|不可)$/i.test(sideSwitchRaw)) normalizedSideSwitch = 'No';
    if (sideSwitchRaw !== normalizedSideSwitch) {
      combo.side_switch = normalizedSideSwitch;
      changed = true;
    }
    const allowAuto = state.autoInputEnabled !== false
      || (options && options.forceSync === true);
    if (!allowAuto) {
      combo._derivedDirty = false;
      return changed;
    }

    const totals = computeDamageTotalsFromCommand(combo);
    const nextFields = {
      damage_normal: totals.normal,
      damage_counter: totals.counter,
      damage_punish: totals.punish,
      damage_jp: totals.jp,
      damage_poison_normal: totals.poison_normal,
      damage_poison_counter: totals.poison_counter,
      damage_poison_punish: totals.poison_punish,
      damage_normal_ca: totals.normal_ca,
      damage_counter_ca: totals.counter_ca,
      damage_punish_ca: totals.punish_ca,
      damage_poison_normal_ca: totals.poison_normal_ca,
      damage_poison_counter_ca: totals.poison_counter_ca,
      damage_poison_punish_ca: totals.poison_punish_ca,
    };
    Object.entries(nextFields).forEach(([field, nextValue]) => {
      const prevValue = combo[field];
      const forceForField = forceDamage || field.startsWith('damage_poison_');
      if (!shouldUpdateDerivedDamageField(prevValue, nextValue, forceForField)) return;
      if (!canAutoOverwriteComboField(combo, field)) return;
      combo[field] = nextValue;
      setComboFieldSource(combo, field, 'auto');
      changed = true;
    });

    const timeline = buildComboTimelineFromCommand(combo, { preferSa3: true });
    const nextFrameAdv = computeFrameAdvantageFromCommand(combo, { timeline });
    const prevFrameAdv = String(combo.frame_adv == null ? '' : combo.frame_adv).trim();
    const nextFrameAdvText = String(nextFrameAdv || '').trim();
    if (
      prevFrameAdv !== nextFrameAdvText
      && shouldUpdateDerivedField(prevFrameAdv, nextFrameAdvText, forceDamage)
      && canAutoOverwriteComboField(combo, 'frame_adv')
    ) {
      combo.frame_adv = nextFrameAdv;
      setComboFieldSource(combo, 'frame_adv', 'auto');
      changed = true;
    }

    const distanceMetrics = computeDistanceMetricsFromTimeline(combo, timeline, nextFrameAdv);
    [
      ['carry_distance', distanceMetrics.carryDistance],
      ['end_distance', distanceMetrics.endDistance],
      ['safe_jump', distanceMetrics.safeJump],
      ['side_switch', distanceMetrics.sideSwitch],
    ].forEach(([field, value]) => {
      const prev = String(combo[field] == null ? '' : combo[field]).trim();
      const next = String(value == null ? '' : value).trim();
      if (prev === next) return;
      if (!shouldUpdateDerivedField(prev, next, forceDamage)) return;
      if (!next && String(combo.command || '').trim()) return;
      if (!canAutoOverwriteComboField(combo, field)) return;
      combo[field] = next;
      setComboFieldSource(combo, field, 'auto');
      changed = true;
    });

    const nextOpponentState = computeOpponentStateFromCommand(combo, { timeline });
    const prevOpponentState = normalizeOpponentStateValue(combo.opponent_state || '');
    const normalizedDerivedOpponentState = normalizeOpponentStateValue(nextOpponentState);
    if (
      normalizedDerivedOpponentState
      && prevOpponentState !== normalizedDerivedOpponentState
      && shouldUpdateDerivedField(prevOpponentState, normalizedDerivedOpponentState, forceDamage)
      && canAutoOverwriteComboField(combo, 'opponent_state')
    ) {
      combo.opponent_state = normalizedDerivedOpponentState;
      setComboFieldSource(combo, 'opponent_state', 'auto');
      changed = true;
    } else if (
      !normalizedDerivedOpponentState
      && !String(combo.command || '').trim()
      && prevOpponentState
      && shouldUpdateDerivedField(prevOpponentState, '', forceDamage)
      && canAutoOverwriteComboField(combo, 'opponent_state')
    ) {
      combo.opponent_state = '';
      setComboFieldSource(combo, 'opponent_state', 'auto');
      changed = true;
    }

    const nextFrameMeter = computeFrameMeterFromCommand(combo, { timeline });
    const prevFrameMeter = String(combo.frame_meter == null ? '' : combo.frame_meter).trim();
    const nextFrameMeterText = String(nextFrameMeter || '').trim();
    if (
      prevFrameMeter !== nextFrameMeterText
      && shouldUpdateDerivedField(prevFrameMeter, nextFrameMeterText, forceDamage)
      && canAutoOverwriteComboField(combo, 'frame_meter')
    ) {
      combo.frame_meter = nextFrameMeter;
      setComboFieldSource(combo, 'frame_meter', 'auto');
      changed = true;
    }

    const nextEff = computeDriveEfficiencyValue(combo);
    const prevEff = String(combo.drive_efficiency || '').trim();
    if (
      prevEff !== nextEff
      && shouldUpdateDerivedField(prevEff, nextEff, forceDamage)
      && canAutoOverwriteComboField(combo, 'drive_efficiency')
    ) {
      combo.drive_efficiency = nextEff;
      setComboFieldSource(combo, 'drive_efficiency', 'auto');
      changed = true;
    }

    const driveTotals = computeDriveGaugeTotalsFromCommand(combo, { timeline });
    [
      ['drive_delta', driveTotals.selfDelta],
      ['d_guard', driveTotals.guardLoss],
      ['d_normal', driveTotals.normalLoss],
      ['d_pc', driveTotals.pcLoss],
      ['drive_delta_opponent', driveTotals.opponentDelta],
      ['drive_req', driveTotals.driveReq],
      ['damage_bo_guard', driveTotals.boChipDamage],
      ['sa_delta', driveTotals.saDelta],
      ['sa_delta_opponent', driveTotals.saDeltaOpponent],
      ['sa_req', driveTotals.saReq],
      ['interrupt', driveTotals.interrupt],
    ].forEach(([field, nextValue]) => {
      const prev = String(combo[field] == null ? '' : combo[field]).trim();
      const next = String(nextValue == null ? '' : nextValue).trim();
      if (prev === next) return;
      if (!shouldUpdateDerivedField(prev, next, forceDamage)) return;
      if (!canAutoOverwriteComboField(combo, field)) return;
      combo[field] = next;
      setComboFieldSource(combo, field, 'auto');
      changed = true;
    });

    combo._derivedDirty = false;
    return changed;
  }

  const DERIVED_ROW_SYNC_FIELDS = [
    'damage_normal',
    'damage_counter',
    'damage_punish',
    'damage_jp',
    'damage_poison_normal',
    'damage_poison_counter',
    'damage_poison_punish',
    'damage_normal_ca',
    'damage_counter_ca',
    'damage_punish_ca',
    'damage_poison_normal_ca',
    'damage_poison_counter_ca',
    'damage_poison_punish_ca',
    'carry_distance',
    'end_distance',
    'frame_adv',
    'opponent_state',
    'side_switch',
    'safe_jump',
    'interrupt',
    'frame_meter',
    'drive_efficiency',
    'drive_delta',
    'd_guard',
    'd_normal',
    'd_pc',
    'drive_delta_opponent',
    'drive_req',
    'damage_bo_guard',
    'sa_delta',
    'sa_delta_opponent',
    'sa_req',
  ];
  const derivedRowVisualSyncQueue = new Map();
  let derivedRowVisualSyncRaf = null;
  const commandInputSyncTimers = new Map();

  function updateDerivedFieldSourceVisual(input, combo, field) {
    if (!input) return;
    const key = String(field || '').trim();
    const tracked = AUTO_SOURCE_DERIVED_FIELDS.has(key);
    const cell = input.closest ? input.closest('td,th') : null;
    if (!tracked) {
      delete input.dataset.autoSource;
      input.classList.remove('combo-auto-source-user', 'combo-auto-source-auto');
      if (cell) {
        cell.classList.remove('combo-auto-source-marker', 'combo-cell-auto-source-user', 'combo-cell-auto-source-auto');
        delete cell.dataset.autoSource;
      }
      return;
    }
    const source = getComboFieldSource(combo, key);
    input.dataset.autoSource = source || '';
    input.classList.toggle('combo-auto-source-user', source === 'user');
    input.classList.toggle('combo-auto-source-auto', source === 'auto');
    if (cell) {
      cell.dataset.autoSource = source || '';
      cell.classList.toggle('combo-auto-source-marker', source === 'auto');
      cell.classList.toggle('combo-cell-auto-source-user', source === 'user');
      cell.classList.toggle('combo-cell-auto-source-auto', source === 'auto');
    }
  }

  function applyDerivedRowVisualSync(rowIndex, options = {}) {
    const row = Number(rowIndex);
    if (!Number.isFinite(row) || row < 0) return;
    const group = getVisibleGroupForCombo(row);
    const combo = state.combos[row];
    if (!group || !combo) return;
    DERIVED_ROW_SYNC_FIELDS.forEach((field) => {
      const input = group && group.inputs ? group.inputs[field] : null;
      if (!input || !('value' in input)) return;
      input.value = combo[field] || '';
      updateDerivedFieldSourceVisual(input, combo, field);
    });
    if (options && options.renderFrameMeter && FRAME_METER_RENDER_IN_TABLE_ROWS) {
      renderFrameMeterVisual(group, combo, {});
    }
  }

  function flushDerivedRowVisualSyncQueue() {
    derivedRowVisualSyncRaf = null;
    if (!derivedRowVisualSyncQueue.size) return;
    const entries = Array.from(derivedRowVisualSyncQueue.values());
    derivedRowVisualSyncQueue.clear();
    entries.forEach((entry) => {
      const row = Number(entry && entry.row);
      if (!Number.isFinite(row) || row < 0) return;
      applyDerivedRowVisualSync(row, {
        renderFrameMeter: !!(entry && entry.renderFrameMeter),
      });
    });
  }

  function queueDerivedRowVisualSync(rowIndex, options = {}) {
    const row = Number(rowIndex);
    if (!Number.isFinite(row) || row < 0) return;
    const prev = derivedRowVisualSyncQueue.get(row) || { row, renderFrameMeter: false };
    if (options && options.renderFrameMeter) prev.renderFrameMeter = true;
    derivedRowVisualSyncQueue.set(row, prev);
    if (derivedRowVisualSyncRaf != null) return;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      derivedRowVisualSyncRaf = window.requestAnimationFrame(flushDerivedRowVisualSyncQueue);
      return;
    }
    derivedRowVisualSyncRaf = window.setTimeout(flushDerivedRowVisualSyncQueue, 0);
  }

  function clearQueuedDerivedRowVisualSync() {
    if (derivedRowVisualSyncRaf != null) {
      if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(derivedRowVisualSyncRaf);
      }
      window.clearTimeout(derivedRowVisualSyncRaf);
      derivedRowVisualSyncRaf = null;
    }
    derivedRowVisualSyncQueue.clear();
  }

  function scheduleCommandInputDerivedSync(rowIndex, delayMs = 180) {
    const row = Number(rowIndex);
    if (!Number.isFinite(row) || row < 0) return;
    const prev = commandInputSyncTimers.get(row);
    if (prev) window.clearTimeout(prev);
    const timer = window.setTimeout(() => {
      commandInputSyncTimers.delete(row);
      syncDerivedComboFieldsForRow(row, {
        forceSync: true,
        forceDamage: true,
        deferDomWrites: true,
        renderFrameMeter: true,
      });
    }, Math.max(0, Number(delayMs) || 0));
    commandInputSyncTimers.set(row, timer);
  }

  function syncDerivedComboFieldsForRow(rowIndex, options = {}) {
    const row = Number(rowIndex);
    if (!Number.isFinite(row) || row < 0) return false;
    const combo = state.combos[row];
    if (!combo) return false;
    const perfStart = (PERF_ENABLED && typeof performance !== 'undefined')
      ? performance.now()
      : 0;
    try {
      const forceSync = !!(options && (options.forceSync === true || options.forceDamage === true));
      const needsSync = forceSync || combo._derivedDirty === true;
      const nextOptions = (options && typeof options === 'object') ? { ...options } : {};
      if (forceSync && state.autoInputEnabled === false) {
        nextOptions.forceSync = true;
      }
      const changed = needsSync ? syncDerivedComboFields(combo, nextOptions) : false;
      applyAutoTagsForRow(row);
      if (changed) scheduleTopTagRefresh();
      refreshOpenComboDetailsModalAfterDerivedSync(row, changed);
      const group = getVisibleGroupForCombo(row);
      if (!group) {
        logSlowPath(
          'row-derived-sync',
          perfStart,
          10,
          '(row=' + row + ', changed=' + (changed ? 1 : 0) + ', needsSync=' + (needsSync ? 1 : 0) + ', dom=no-group)',
        );
        return changed;
      }
      const shouldRenderFrameMeter = !(options && options.renderFrameMeter === false)
        && (changed || hostNeedsFrameMeterRender(group, combo));
      const deferDomWrites = !!(options && options.deferDomWrites === true);
      if (deferDomWrites) {
        queueDerivedRowVisualSync(row, {
          renderFrameMeter: shouldRenderFrameMeter,
        });
        logSlowPath(
          'row-derived-sync',
          perfStart,
          10,
          '(row=' + row + ', changed=' + (changed ? 1 : 0) + ', needsSync=' + (needsSync ? 1 : 0) + ', dom=deferred)',
        );
        return changed;
      }
      applyDerivedRowVisualSync(row, { renderFrameMeter: shouldRenderFrameMeter });
      logSlowPath(
        'row-derived-sync',
        perfStart,
        10,
        '(row=' + row + ', changed=' + (changed ? 1 : 0) + ', needsSync=' + (needsSync ? 1 : 0) + ', dom=sync)',
      );
      return changed;
    } catch (error) {
      if (typeof console !== 'undefined' && console && typeof console.warn === 'function') {
        console.warn('[LM] derived sync failed', { row, command: combo && combo.command, error });
      }
      return false;
    }
  }

  function hostNeedsFrameMeterRender(group, combo) {
    const host = group && group.frameMeterVisual;
    if (!host) return false;
    const renderKey = getFrameMeterRenderKey(combo);
    if (!renderKey) return host.dataset.frameMeterRenderedKey !== '';
    return host.dataset.frameMeterRenderedKey !== renderKey;
  }

  function ensureSampleCombo() {
    if (!state.combos.length) {
      state.combos = [buildDefaultFirstCombo()];
      persist();
      return;
    }
    if (!isVirtualScrollEnabled() && state.combos.length < state.groups.length) {
      const missing = state.groups.length - state.combos.length;
      for (let i = 0; i < missing; i += 1) {
        state.combos.push(defaultCombo());
      }
    }
    const first = state.combos[0] || defaultCombo();
    const sampleSuppressed = isSampleSuppressedForMode(first, state.controlMode);
    const isBlank = !String(first.combo_notes || '').trim()
      && !String(first.command || '').trim()
      && !String(first.buttons || '').trim();
    if (isBlank && !sampleSuppressed) {
      state.combos[0] = { ...defaultCombo(), ...buildDefaultFirstCombo() };
      persist();
    }
  }

  function getCharacterSlugFromUi() {
    if (ui.comboView && ui.comboView.dataset && Object.prototype.hasOwnProperty.call(ui.comboView.dataset, 'character')) {
      return (ui.comboView.dataset.character || '').trim();
    }
    const img = ui.charImg;
    const src = img ? (img.getAttribute('src') || '') : '';
    const match = src.match(/characters\/([^/]+)\.png/i);
    if (match) {
      const slug = String(match[1] || '').trim().toLowerCase();
      if (!slug) return '';
      if (slug === 'selectchar' || /select_character/i.test(slug)) return '';
      return slug;
    }
    if (/select_character|selectchar/i.test(src)) return '';
    return '';
  }

  function getPersistedComboCharacter() {
    try {
      const raw = localStorage.getItem(COMBO_CHARACTER_KEY);
      const resolved = resolveCharacterSlug(raw);
      if (resolved) return resolved;
      const fallback = String(raw || '').trim().toLowerCase();
      if (!fallback) return '';
      if (/select_character|selectchar/i.test(fallback)) return '';
      return fallback;
    } catch {
      return '';
    }
  }

  function loadPersistedComboControlMode() {
    try {
      const direct = String(localStorage.getItem(COMBO_CONTROL_MODE_KEY) || '').trim().toLowerCase();
      if (direct === 'classic' || direct === 'modern') return direct;
    } catch { }
    // Legacy fallback (migration from combined UI prefs).
    try {
      const raw = localStorage.getItem(UI_PREFS_KEY);
      if (!raw) return '';
      const parsed = JSON.parse(raw);
      const legacy = String(parsed && parsed.controlMode ? parsed.controlMode : '').trim().toLowerCase();
      if (legacy === 'classic' || legacy === 'modern') return legacy;
    } catch { }
    return '';
  }

  function savePersistedComboControlMode(mode) {
    try {
      localStorage.setItem(COMBO_CONTROL_MODE_KEY, mode === 'modern' ? 'modern' : 'classic');
    } catch { }
  }

  function persistComboCharacter(slug) {
    try {
      const resolved = resolveCharacterSlug(slug) || '';
      if (resolved) {
        localStorage.setItem(COMBO_CHARACTER_KEY, resolved);
      } else {
        localStorage.removeItem(COMBO_CHARACTER_KEY);
      }
    } catch { }
  }

  function applyComboPortrait(slug) {
    const resolved = resolveCharacterSlug(slug) || '';
    const applyImg = (img) => {
      if (!img) return;
      if (!resolved) {
        img.src = 'assets/images/characters/select_character_random_over.png';
        img.alt = 'Select Character';
        return;
      }
      const thumb = typeof window.getSelectThumbForSlug === 'function'
        ? window.getSelectThumbForSlug(resolved, getComboLang())
        : '';
      const src = thumb || `assets/images/characters/${resolved}.png`;
      img.src = src;
    };
    applyImg(ui.charImg);
    applyImg(ui.charImgTree);
  }

  function getStorageSafeSlug(slug) {
    return slug || state.currentCharacter || getCharacterSlugFromUi() || UNSELECTED_STORAGE_SLUG;
  }

  function getSampleSuppressKey(mode, slug) {
    const activeMode = getEffectiveControlModeForSample(mode);
    return `${SAMPLE_SUPPRESS_KEY_BASE}:${getStorageSafeSlug(slug)}:${activeMode}`;
  }

  function getSampleSuppressedFlag(mode, slug) {
    try {
      return localStorage.getItem(getSampleSuppressKey(mode, slug)) === '1';
    } catch {
      return false;
    }
  }

  function getSampleSuppressedGlobalFlag() {
    try {
      return localStorage.getItem(SAMPLE_SUPPRESS_GLOBAL_KEY) === '1';
    } catch {
      return false;
    }
  }

  function setSampleSuppressedGlobalFlag(suppressed) {
    try {
      if (suppressed) localStorage.setItem(SAMPLE_SUPPRESS_GLOBAL_KEY, '1');
      else localStorage.removeItem(SAMPLE_SUPPRESS_GLOBAL_KEY);
    } catch { }
  }

  function setSampleSuppressedFlag(mode, slug, suppressed) {
    try {
      const key = getSampleSuppressKey(mode, slug);
      if (suppressed) localStorage.setItem(key, '1');
      else localStorage.removeItem(key);
    } catch { }
  }

  function getStorageKey(slug) {
    return `${STORAGE_KEY_BASE}:${getStorageSafeSlug(slug)}`;
  }

  function getDraftStorageKey(slug) {
    return `${STORAGE_DRAFT_KEY_BASE}:${getStorageSafeSlug(slug)}`;
  }

  function getBackupStorageKey(slug) {
    return `${STORAGE_BACKUP_KEY_BASE}:${getStorageSafeSlug(slug)}`;
  }

  function getLongBackupStorageKey(slug) {
    return `${STORAGE_BACKUP_LONG_KEY_BASE}:${getStorageSafeSlug(slug)}`;
  }

  function getImportBackupStorageKey(slug) {
    return `${STORAGE_BACKUP_IMPORT_KEY_BASE}:${getStorageSafeSlug(slug)}`;
  }

  function getMetaStorageKey(slug) {
    return `${STORAGE_META_KEY_BASE}:${getStorageSafeSlug(slug)}`;
  }

  function exportCombosState() {
    const defaults = defaultCombo();
    const combos = (Array.isArray(state.combos) ? state.combos : []).map((combo) => {
      const source = combo && typeof combo === 'object' ? combo : {};
      const out = {};
      Object.keys(source).forEach((key) => {
        if (key === '_derivedDirty') return;
        if (key === 'frame_meter') return; // derived; skip to keep autosave payload light
        const value = source[key];
        if (key === 'buttons' && String(value || '') === String(source.command || '')) return;
        const defaultValue = defaults[key];
        if (typeof value === 'string' && typeof defaultValue === 'string' && value === defaultValue) return;
        if (typeof value === 'number' && typeof defaultValue === 'number' && value === defaultValue) return;
        if (typeof value === 'boolean' && typeof defaultValue === 'boolean' && value === defaultValue) return;
        if (value == null && defaultValue == null) return;
        out[key] = value;
      });
      mergeRemovedCounterFieldsIntoPunish(out);
      stripRemovedComboFields(out);
      return out;
    });
    return { combos };
  }

  function parseStoredCombos(raw) {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.combos)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function normalizeStoredCombos(combos, options = {}) {
    if (!Array.isArray(combos)) return [];
    const fallbackMode = canonicalControlMode(options && options.fallbackMode ? options.fallbackMode : '') || '';
    const normalized = combos.map((c) => {
      const merged = { ...defaultCombo(), ...(c || {}) };
      mergeRemovedCounterFieldsIntoPunish(merged);
      stripRemovedComboFields(merged);
      ensureComboIdentity(merged);
      merged.command = canonicalizeCommandForStorage(normalizeDisplayCommandInput(merged.command || '', { applyUnknownRules: false }));
      if (merged.buttons) merged.buttons = canonicalizeCommandForStorage(normalizeDisplayCommandInput(merged.buttons, { applyUnknownRules: false }));
      ensureComboControlMode(merged, fallbackMode);
      merged.vs_character = normalizeVsCharacterValue(merged.vs_character);
      merged._derivedDirty = false;
      return merged;
    });
    const hasComboData = (combo) => {
      if (!combo) return false;
      if (!shouldUseSampleComboForFirstRow() && isDefaultSampleCombo(combo)) return false;
      if (combo._manual) return true;
      const fields = [
        'command',
        'buttons',
        'combo_notes',
        'frame_meter',
        'game_version',
        ...FIELD_ORDER,
      ];
      return fields.some((field) => String(combo[field] || '').trim().length > 0);
    };
    let lastDataIndex = -1;
    for (let i = normalized.length - 1; i >= 0; i -= 1) {
      if (hasComboData(normalized[i])) {
        lastDataIndex = i;
        break;
      }
    }
    if (lastDataIndex < 0) {
      if (options && options.preserveEmpty === true) {
        return [{ ...defaultCombo(), _sample_disabled: true }];
      }
      return [buildDefaultFirstCombo()];
    }
    const keepCount = Math.max(1, lastDataIndex + 2); // keep one trailing blank row for quick entry
    return normalized.slice(0, Math.min(keepCount, normalized.length));
  }

  function getPreferredControlModeForMigration() {
    const persisted = canonicalControlMode(loadPersistedComboControlMode());
    if (persisted === 'modern' || persisted === 'classic') return persisted;
    if (state.controlMode === 'modern') return 'modern';
    if (state.controlMode === 'classic') return 'classic';
    try {
      const raw = localStorage.getItem(UI_PREFS_KEY);
      if (!raw) return 'classic';
      const parsed = JSON.parse(raw);
      const pref = String(parsed && parsed.controlMode ? parsed.controlMode : '').trim().toLowerCase();
      if (pref === 'modern') return 'modern';
      if (pref === 'classic') return 'classic';
    } catch { }
    return 'classic';
  }

  function loadXlsxMapPresets() {
    if (Array.isArray(state.xlsxMapPresets)) return state.xlsxMapPresets;
    state.xlsxMapPresets = [];
    try {
      const raw = localStorage.getItem(XLSX_IMPORT_MAPS_KEY);
      if (!raw) return state.xlsxMapPresets;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.presets)) return state.xlsxMapPresets;
      state.xlsxMapPresets = parsed.presets
        .map((entry) => {
          if (!entry || typeof entry !== 'object') return null;
          const map = entry.map && typeof entry.map === 'object' ? { ...entry.map } : {};
          return {
            name: String(entry.name || '').trim(),
            headerSignature: String(entry.headerSignature || '').trim(),
            headerRow: Number(entry.headerRow) === 2 ? 2 : 1,
            map,
          };
        })
        .filter(Boolean);
    } catch {
      state.xlsxMapPresets = [];
    }
    return state.xlsxMapPresets;
  }

  function saveXlsxMapPresets() {
    try {
      const payload = {
        version: 1,
        presets: Array.isArray(state.xlsxMapPresets) ? state.xlsxMapPresets : [],
      };
      localStorage.setItem(XLSX_IMPORT_MAPS_KEY, JSON.stringify(payload));
    } catch { }
  }

  function buildHeaderSignature(headers) {
    return (headers || [])
      .map((value) => normalizeLabel(value || ''))
      .join('|');
  }

  function findXlsxPresetBySignature(signature) {
    if (!signature) return null;
    const presets = loadXlsxMapPresets();
    return presets.find((entry) => String(entry.headerSignature || '') === signature) || null;
  }

  function upsertXlsxPreset(entry) {
    if (!entry || typeof entry !== 'object') return;
    const signature = String(entry.headerSignature || '').trim();
    if (!signature) return;
    const presets = loadXlsxMapPresets();
    const next = {
      name: String(entry.name || '').trim() || 'Preset',
      headerSignature: signature,
      headerRow: Number(entry.headerRow) === 2 ? 2 : 1,
      map: entry.map && typeof entry.map === 'object' ? { ...entry.map } : {},
    };
    const index = presets.findIndex((item) => String(item.headerSignature || '') === signature);
    if (index >= 0) presets[index] = next;
    else presets.push(next);
    state.xlsxMapPresets = presets;
    saveXlsxMapPresets();
  }

  function columnIndexToName(index) {
    let value = Number(index) || 1;
    let out = '';
    while (value > 0) {
      const rem = (value - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      value = Math.floor((value - 1) / 26);
    }
    return out || 'A';
  }

  function getXlsxFieldLabel(field, lang) {
    const active = lang || getComboLang();
    const entry = XLSX_FIELD_LABELS[field];
    if (!entry) return field;
    return active === 'en' ? (entry.en || entry.jp || field) : (entry.jp || entry.en || field);
  }

  function getSheetMaxColumn(sheet, rowNumbers = [1, 2]) {
    if (!sheet) return 1;
    let maxCol = 1;
    rowNumbers.forEach((rowNumber) => {
      const row = sheet.getRow(Number(rowNumber) || 1);
      if (!row) return;
      const valueLength = Array.isArray(row.values) ? Math.max(0, row.values.length - 1) : 0;
      maxCol = Math.max(maxCol, Number(row.actualCellCount) || 0, Number(row.cellCount) || 0, valueLength);
    });
    return maxCol || 1;
  }

  function buildSheetHeaderEntries(sheet, rowNumber, maxColHint = 0) {
    const row = sheet ? sheet.getRow(Number(rowNumber) || 1) : null;
    const maxCol = Math.max(1, maxColHint || 0, row ? getSheetMaxColumn(sheet, [rowNumber]) : 1);
    const entries = [];
    for (let col = 1; col <= maxCol; col += 1) {
      const header = row ? getCellText(row.getCell(col)) : '';
      entries.push({
        col,
        value: `col:${col}`,
        header,
        lower: String(header || '').toLowerCase(),
        compact: normalizeLabel(header || ''),
        label: header || `Column ${columnIndexToName(col)}`,
      });
    }
    return entries;
  }

  function headerEntriesScore(entries) {
    return (entries || []).reduce((score, entry) => {
      const header = String(entry && entry.header ? entry.header : '').trim();
      if (!header) return score;
      let next = score + 1;
      if (/[A-Za-z\u3040-\u30FF\u3400-\u9FFF]/.test(header)) next += 0.6;
      if (!/^\d+(\.\d+)?$/.test(header)) next += 0.4;
      return next;
    }, 0);
  }

  function chooseLikelyHeaderRow(entriesByRow) {
    const row1 = entriesByRow[1] || [];
    const row2 = entriesByRow[2] || [];
    const score1 = headerEntriesScore(row1);
    const score2 = headerEntriesScore(row2);
    const hasRow2 = row2.some((entry) => String(entry.header || '').trim());
    if (!score1 && hasRow2) return 2;
    if (hasRow2 && score2 > score1 * 1.2) return 2;
    return 1;
  }

  function buildHeaderSignatureFromEntries(entries) {
    return buildHeaderSignature((entries || []).map((entry) => String(entry && entry.header ? entry.header : '')));
  }

  function headerIncludesKeyword(entry, keyword) {
    const token = String(keyword || '').trim().toLowerCase();
    if (!token) return false;
    const compactToken = token.replace(/\s+/g, '');
    return String(entry.lower || '').includes(token) || String(entry.compact || '').includes(compactToken);
  }

  function entryMatchesAnyKeyword(entry, keywords) {
    return (keywords || []).some((keyword) => headerIncludesKeyword(entry, keyword));
  }

  function suggestXlsxMapping(entries) {
    const map = {};
    const used = new Set();
    const rows = Array.isArray(entries) ? entries : [];

    const pick = (field, predicate, allowReuse = false) => {
      if (map[field]) return true;
      const hit = rows.find((entry) => {
        if (!entry || !String(entry.header || '').trim()) return false;
        if (!allowReuse && used.has(entry.value)) return false;
        return predicate(entry);
      });
      if (!hit) return false;
      map[field] = hit.value;
      if (!allowReuse) used.add(hit.value);
      return true;
    };

    const pickByKeywords = (field, keywords, options = {}) => pick(field, (entry) => {
      if (!entryMatchesAnyKeyword(entry, keywords)) return false;
      if (options.exclude && entryMatchesAnyKeyword(entry, options.exclude)) return false;
      return true;
    }, options.allowReuse === true);

    pickByKeywords('command', XLSX_HEADER_KEYWORDS.command);
    pickByKeywords('combo_notes', XLSX_HEADER_KEYWORDS.combo_notes);
    pickByKeywords('control_mode', XLSX_HEADER_KEYWORDS.control_mode);
    pickByKeywords('position', XLSX_HEADER_KEYWORDS.position);
    pickByKeywords('distance', XLSX_HEADER_KEYWORDS.distance);
    pickByKeywords('special_condition', XLSX_HEADER_KEYWORDS.special_condition);
    pickByKeywords('buttons', XLSX_HEADER_KEYWORDS.buttons);
    pickByKeywords('frame_meter', XLSX_HEADER_KEYWORDS.frame_meter);
    pickByKeywords('game_version', XLSX_HEADER_KEYWORDS.game_version);

    pickByKeywords('frame_adv', XLSX_HEADER_KEYWORDS.frame_adv, {
      exclude: ['メーター', 'meter'],
    });
    pickByKeywords('opponent_state', XLSX_HEADER_KEYWORDS.opponent_state);
    pickByKeywords('side_switch', XLSX_HEADER_KEYWORDS.side_switch);

    pickByKeywords('damage_normal', XLSX_HEADER_KEYWORDS.damage_normal, {
      exclude: ['ca', '(ca)', 'just parry', 'ジャスパ'],
    });

    pick('drive_delta', (entry) =>
      entryMatchesAnyKeyword(entry, XLSX_DRIVE_KEYWORDS) && entryMatchesAnyKeyword(entry, XLSX_DELTA_KEYWORDS));
    pick('drive_req', (entry) =>
      entryMatchesAnyKeyword(entry, XLSX_DRIVE_KEYWORDS) && entryMatchesAnyKeyword(entry, XLSX_REQ_KEYWORDS));
    if (!map.drive_delta && !map.drive_req) {
      pick('drive_req', (entry) => entryMatchesAnyKeyword(entry, XLSX_DRIVE_KEYWORDS));
    }

    pick('sa_delta', (entry) =>
      entryMatchesAnyKeyword(entry, XLSX_SA_KEYWORDS) && entryMatchesAnyKeyword(entry, XLSX_DELTA_KEYWORDS));
    pick('sa_req', (entry) =>
      entryMatchesAnyKeyword(entry, XLSX_SA_KEYWORDS) && entryMatchesAnyKeyword(entry, XLSX_REQ_KEYWORDS));
    if (!map.sa_delta && !map.sa_req) {
      pick('sa_req', (entry) => entryMatchesAnyKeyword(entry, XLSX_SA_KEYWORDS));
    }

    return map;
  }

  function sanitizeXlsxMapping(mapping, entries) {
    const out = {};
    const valid = new Set((entries || []).map((entry) => entry.value));
    XLSX_MAP_ALL_FIELDS.forEach((field) => {
      const value = String(mapping && mapping[field] ? mapping[field] : '');
      if (value && valid.has(value)) out[field] = value;
    });
    return out;
  }

  function getMappedCellValue(row, mapValue) {
    const token = String(mapValue || '');
    if (!token.startsWith('col:')) return '';
    const col = Number(token.slice(4));
    if (!Number.isFinite(col) || col <= 0) return '';
    return getCellText(row.getCell(col));
  }

  function canonicalControlMode(raw) {
    const value = normalizeLabel(raw);
    if (!value) return '';
    if (value === 'classic' || value === 'クラシック' || value === 'c') return 'classic';
    if (value === 'modern' || value === 'モダン' || value === 'm') return 'modern';
    if (value === 'both' || value === '両方' || value === 'common' || value === 'all' || value === 'shared') return '両方';
    return '';
  }

  function inferControlModeFromCombo(combo) {
    const command = canonicalizeCommandForStorage(combo && combo.command ? combo.command : '');
    const buttons = canonicalizeCommandForStorage(combo && combo.buttons ? combo.buttons : '');
    const route = `${command} ${buttons}`.trim();
    if (!route) return '';
    const hasClassicTokens = CLASSIC_ONLY_TOKEN_REGEX.test(route);
    const hasModernTokens = MODERN_ONLY_TOKEN_REGEX.test(route);
    if (hasClassicTokens && !hasModernTokens) return 'classic';
    if (hasModernTokens && !hasClassicTokens) return 'modern';
    if (hasClassicTokens && hasModernTokens) return '両方';
    return '';
  }

  function getComboModeForMatch(combo) {
    const isBlank = !String(combo && combo.command ? combo.command : '').trim()
      && !String(combo && combo.buttons ? combo.buttons : '').trim()
      && !String(combo && combo.combo_notes ? combo.combo_notes : '').trim();
    if (isBlank) return '';
    const mode = canonicalControlMode(combo && combo.control_mode ? combo.control_mode : '');
    const inferred = inferControlModeFromCombo(combo);
    if (mode === 'classic' || mode === 'modern') {
      // Compatibility: some older datasets were auto-tagged with the wrong
      // explicit control mode. When command tokens clearly indicate the other
      // mode, trust inferred mode for filtering.
      if (inferred === 'classic' || inferred === 'modern') {
        return inferred;
      }
      return mode;
    }
    if (mode) return mode;
    return inferred || '';
  }

  function ensureComboControlMode(combo, fallbackMode = '') {
    if (!combo || typeof combo !== 'object') return '';
    const explicit = canonicalControlMode(combo.control_mode);
    const inferred = inferControlModeFromCombo(combo);
    if (
      (explicit === 'classic' || explicit === 'modern')
      && (inferred === 'classic' || inferred === 'modern')
      && explicit !== inferred
    ) {
      combo.control_mode = inferred;
      return inferred;
    }
    if (explicit) {
      combo.control_mode = explicit;
      return explicit;
    }
    if (inferred) {
      combo.control_mode = inferred;
      return inferred;
    }
    const command = canonicalizeCommandForStorage(combo.command || '');
    const buttons = canonicalizeCommandForStorage(combo.buttons || '');
    if (!command && !buttons) return '';
    const fallback = canonicalControlMode(fallbackMode);
    combo.control_mode = fallback || '両方';
    return combo.control_mode;
  }

  function normalizeControlModeValue(raw) {
    const canonical = canonicalControlMode(raw);
    if (canonical) return canonical;
    return String(raw || '').trim();
  }

  function hasImportableCommandText(value) {
    const canonical = normalizeCanonicalTokenCase(canonicalizeCommandForStorage(String(value || '').trim()));
    if (!canonical) return false;
    const compact = canonical
      .replace(/[\s\u00a0\u3000]/g, '')
      .replace(/[-‐‑‒–—―ー_~〜~・・,,.。/\\|]/g, '');
    if (!compact) return false;
    if (/^(?:n\/?a|none|null)$/i.test(compact)) return false;
    // Require at least one meaningful command token. This avoids importing
    // separator-only/noise rows as blank combos.
    return /(236236|214214|41236|63214|623|421|236|214|66|44|22|360|4\(タメ\)|2\(タメ\)|[1-9](?:LP|MP|HP|LK|MK|HK|PP|KK|P|K)?|LP|MP|HP|LK|MK|HK|PP|KK|P|K|L|M|H|SP|AUTO|DP|DI|DR|CR|投げ)/i.test(canonical);
  }

  function normalizeImportedCombos(combos, unknownCollector = null, previewRecorder = null) {
    if (!Array.isArray(combos)) return [];
    const normalized = [];
    combos.forEach((combo) => {
      const merged = { ...defaultCombo(), ...(combo || {}) };
      ensureComboIdentity(merged);
      const rawCommand = String(merged.command || '');
      const normalizedCommand = normalizeCommandForStorage(merged.command || '', unknownCollector);
      merged.command = normalizedCommand.canonical;
      if (!hasImportableCommandText(merged.command)) return;
      if (typeof previewRecorder === 'function') {
        previewRecorder(rawCommand, normalizedCommand);
      }
      if (String(merged.buttons || '').trim()) {
        merged.buttons = normalizeButtonsForStorage(merged.buttons || '', unknownCollector);
      } else {
        merged.buttons = merged.command;
      }
      merged.opponent_state = normalizeOpponentStateValue(merged.opponent_state || '');
      merged.safe_jump = normalizeSafeJumpValue(merged.safe_jump || '');
      const sideSwitchRaw = String(merged.side_switch || '').trim();
      if (/^(?:yes|可)$/i.test(sideSwitchRaw)) merged.side_switch = 'Yes';
      else if (/^(?:no|不可)$/i.test(sideSwitchRaw)) merged.side_switch = 'No';
      else if (!sideSwitchRaw || sideSwitchRaw === '-') merged.side_switch = '';
      ensureComboControlMode(merged);
      normalized.push(merged);
    });
    return normalized;
  }

  function persistMeta(slug, dirty) {
    try {
      const payload = {
        dirty: !!dirty,
        draftSavedAt: Number(state.draftSavedAt) || 0,
        lastSavedAt: Number(state.lastSavedAt) || 0,
        lastShortBackupAt: Number(state.lastShortBackupAt) || 0,
        lastLongBackupAt: Number(state.lastLongBackupAt) || 0,
        importBackupAt: Number(state.importBackupAt) || 0,
      };
      localStorage.setItem(getMetaStorageKey(slug), JSON.stringify(payload));
    } catch { }
  }

  function snapshotImportBackup(slugOverride) {
    try {
      const slug = getStorageSafeSlug(slugOverride);
      const mainRaw = localStorage.getItem(getStorageKey(slug));
      if (!mainRaw) return;
      localStorage.setItem(getImportBackupStorageKey(slug), mainRaw);
      state.importBackupAt = Date.now();
      persistMeta(slug, state.isDirty);
    } catch { }
  }

  function getRestoreCandidates(slugOverride) {
    const slug = getStorageSafeSlug(slugOverride);
    const candidates = [
      {
        source: 'import',
        raw: localStorage.getItem(getImportBackupStorageKey(slug)),
        savedAt: Number(state.importBackupAt) || 0,
      },
      {
        source: 'short',
        raw: localStorage.getItem(getBackupStorageKey(slug)),
        savedAt: Number(state.lastShortBackupAt) || 0,
      },
      {
        source: 'long',
        raw: localStorage.getItem(getLongBackupStorageKey(slug)),
        savedAt: Number(state.lastLongBackupAt) || 0,
      },
      {
        source: 'draft',
        raw: localStorage.getItem(getDraftStorageKey(slug)),
        savedAt: Number(state.draftSavedAt) || 0,
      },
    ];
    return candidates
      .map((item) => ({ ...item, parsed: parseStoredCombos(item.raw) }))
      .filter((item) => item.parsed && Array.isArray(item.parsed.combos));
  }

  function getRestoreSourceLabel(source, lang) {
    return comboT(`restore_sources.${source}`, lang) || source;
  }

  function formatRestoreSavedAt(savedAt, lang) {
    const ts = Number(savedAt) || 0;
    if (!ts) return comboMsg('restore_time_unknown', null, lang);
    const locale = (lang || getComboLang()) === 'en' ? 'en-US' : 'ja-JP';
    try {
      return new Date(ts).toLocaleString(locale);
    } catch {
      return comboMsg('restore_time_unknown', null, lang);
    }
  }

  function markDirty() {
    state.isDirty = true;
    state.recoverySource = '';
    updateSaveStatusUI(true);
    const autosaveDelay = isHeavyAutosaveMode()
      ? AUTOSAVE_HEAVY_DELAY_MS
      : AUTOSAVE_DELAY_MS;
    queueAutosaveDraft(autosaveDelay);
  }

  function isHeavyAutosaveMode() {
    const comboCount = Array.isArray(state.combos) ? state.combos.length : 0;
    return comboCount >= AUTOSAVE_HEAVY_COMBO_THRESHOLD;
  }

  function isQuotaError(err) {
    if (!err) return false;
    if (err.name === 'QuotaExceededError') return true;
    const msg = String(err && err.message ? err.message : err);
    return /quota|storage/i.test(msg);
  }

  function clearQuotaStorageCaches() {
    try { localStorage.removeItem('lm_btn_html_cache_v5'); } catch { }
    try { localStorage.removeItem('lm_btn_html_cache_v4'); } catch { }
    try { localStorage.removeItem('lm_btn_html_cache_v3'); } catch { }
    try { localStorage.removeItem('lm_btn_html_cache_v2'); } catch { }
  }

  function autosaveDraftNow(slugOverride, serializedState = null) {
    const slug = getStorageSafeSlug(slugOverride);
    const raw = (typeof serializedState === 'string' && serializedState)
      ? serializedState
      : JSON.stringify(exportCombosState());
    try {
      localStorage.setItem(getDraftStorageKey(slug), raw);
      state.autosaveQuotaBlocked = false;
      state.draftSavedAt = Date.now();
      persistMeta(slug, true);
      return true;
    } catch (err) {
      if (isQuotaError(err)) {
        clearQuotaStorageCaches();
        try {
          localStorage.setItem(getDraftStorageKey(slug), raw);
          state.autosaveQuotaBlocked = false;
          state.draftSavedAt = Date.now();
          persistMeta(slug, true);
          return true;
        } catch (retryErr) {
          state.autosaveQuotaBlocked = true;
          console.error('Combo autosave draft failed:', retryErr);
          setSaveError(retryErr);
          return false;
        }
      }
      // Draft is best-effort. If it fails, still allow main commit to proceed.
      console.error('Combo autosave draft failed:', err);
      setSaveError(err);
      return false;
    }
  }

  function commitSaveNow(slugOverride, serializedState = null) {
    const slug = getStorageSafeSlug(slugOverride);
    const nextRaw = (typeof serializedState === 'string' && serializedState)
      ? serializedState
      : JSON.stringify(exportCombosState());
    const mainKey = getStorageKey(slug);
    const backupKey = getBackupStorageKey(slug);
    const longBackupKey = getLongBackupStorageKey(slug);
    const importBackupKey = getImportBackupStorageKey(slug);
    const draftKey = getDraftStorageKey(slug);
    const prevRaw = localStorage.getItem(mainKey);
    const now = Date.now();
    const trySetItem = (key, value) => {
      try {
        localStorage.setItem(key, value);
        return true;
      } catch {
        return false;
      }
    };
    if (prevRaw && prevRaw !== nextRaw) {
      const shouldWriteShort = !state.lastShortBackupAt || (now - state.lastShortBackupAt) >= SHORT_BACKUP_INTERVAL_MS;
      const shouldWriteLong = !state.lastLongBackupAt || (now - state.lastLongBackupAt) >= LONG_BACKUP_INTERVAL_MS;
      if (shouldWriteShort) {
        if (trySetItem(backupKey, prevRaw)) {
          state.lastShortBackupAt = now;
        }
      }
      if (shouldWriteLong) {
        if (trySetItem(longBackupKey, prevRaw)) {
          state.lastLongBackupAt = now;
        }
      }
    }
    let mainSaved = trySetItem(mainKey, nextRaw);
    if (!mainSaved) {
      // Backups are best-effort; free space and retry main save.
      try { localStorage.removeItem(longBackupKey); } catch { }
      try { localStorage.removeItem(backupKey); } catch { }
      try { localStorage.removeItem(importBackupKey); } catch { }
      mainSaved = trySetItem(mainKey, nextRaw);
    }
    if (!mainSaved) {
      clearQuotaStorageCaches();
      mainSaved = trySetItem(mainKey, nextRaw);
    }
    if (!mainSaved) {
      throw new Error('localStorage quota exceeded (main save failed)');
    }
    // Draft mirror is best-effort. Main save above is canonical.
    trySetItem(draftKey, nextRaw);
    state.lastSavedAt = now;
    state.draftSavedAt = now;
    state.isDirty = false;
    state.recoverySource = '';
    state.lastSaveError = '';
    state.autosaveQuotaBlocked = false;
    persistMeta(slug, false);
    updateSaveStatusUI(false);
  }

  function buildSerializedCombosState() {
    return JSON.stringify(exportCombosState());
  }

  function cancelQueuedAutosaveWork({ includeTimer = true } = {}) {
    if (includeTimer && state.autosaveTimer) {
      window.clearTimeout(state.autosaveTimer);
      state.autosaveTimer = null;
    }
    if (
      state.autosaveIdleId != null
      && typeof window !== 'undefined'
      && typeof window.cancelIdleCallback === 'function'
    ) {
      window.cancelIdleCallback(state.autosaveIdleId);
    }
    state.autosaveIdleId = null;
    if (state.autosaveDeferredId != null) {
      window.clearTimeout(state.autosaveDeferredId);
      state.autosaveDeferredId = null;
    }
  }

  function queueAutosaveDraft(delayMs = AUTOSAVE_DELAY_MS) {
    if (state.autosaveQuotaBlocked) return;
    cancelQueuedAutosaveWork({ includeTimer: true });
    state.autosaveToken = (Number(state.autosaveToken) || 0) + 1;
    const token = state.autosaveToken;
    state.autosaveTimer = window.setTimeout(() => {
      state.autosaveTimer = null;
      const runAutosave = () => {
        const perfAutosaveTotal = (PERF_ENABLED && typeof performance !== 'undefined')
          ? performance.now()
          : 0;
        state.autosaveIdleId = null;
        state.autosaveDeferredId = null;
        if (token !== state.autosaveToken) return;
        try {
          const raw = buildSerializedCombosState();
          const heavyMode = isHeavyAutosaveMode();
          autosaveDraftNow(undefined, raw);
          if (!heavyMode) {
            commitSaveNow(undefined, raw);
            logSlowPath('autosave-total', perfAutosaveTotal, 20, '(mode=normal)');
            return;
          }
          const now = Date.now();
          const shouldCommit = !state.lastSavedAt
            || (now - Number(state.lastSavedAt || 0)) >= AUTOSAVE_HEAVY_COMMIT_INTERVAL_MS;
          if (!shouldCommit) {
            logSlowPath('autosave-total', perfAutosaveTotal, 20, '(mode=heavy, commit=skip)');
            return;
          }
          const commit = () => {
            try {
              commitSaveNow(undefined, raw);
            } catch (err) {
              console.error('Combo autosave commit failed:', err);
              setSaveError(err);
            }
          };
          if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(commit, { timeout: 2000 });
          } else {
            window.setTimeout(commit, 0);
          }
          logSlowPath('autosave-total', perfAutosaveTotal, 20, '(mode=heavy, commit=deferred)');
        } catch (err) {
          console.error('Combo autosave failed:', err);
          setSaveError(err);
        }
      };
      if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
        state.autosaveIdleId = window.requestIdleCallback(
          runAutosave,
          { timeout: isHeavyAutosaveMode() ? 8000 : 2500 },
        );
      } else {
        state.autosaveDeferredId = window.setTimeout(runAutosave, 0);
      }
    }, delayMs);
  }

  function flushAutosaveNow() {
    state.autosaveToken = (Number(state.autosaveToken) || 0) + 1;
    cancelQueuedAutosaveWork({ includeTimer: true });
    if (!state.isDirty) return;
    const raw = buildSerializedCombosState();
    autosaveDraftNow(undefined, raw);
    try {
      commitSaveNow(undefined, raw);
    } catch (err) {
      console.error('Combo save flush failed:', err);
      setSaveError(err);
    }
  }

  function setSaveError(err) {
    const msg = err ? String(err && err.message ? err.message : err) : '';
    state.lastSaveError = msg;
    if (!ui.saveStatus) return;
    if (msg) {
      updateSaveStatusUI(true);
      return;
    }
    ui.saveStatus.classList.remove('save-failed');
  }

  function migrateLegacyCombos(slug) {
    try {
      const targetKey = getStorageKey(slug);
      if (localStorage.getItem(targetKey)) return;
      const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!legacy) return;
      localStorage.setItem(targetKey, legacy);
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch { }
  }

  function loadState({ resetIfMissing = false } = {}) {
    loadKeymaps();
    loadCustomShortcuts();
    try {
      const slug = state.currentCharacter || getCharacterSlugFromUi();
      if (!state.currentCharacter) state.currentCharacter = slug;
      migrateLegacyCombos(slug);
      const mainRaw = localStorage.getItem(getStorageKey(slug));
      const mainParsed = parseStoredCombos(mainRaw);
      const draftParsed = parseStoredCombos(localStorage.getItem(getDraftStorageKey(slug)));
      const backupParsed = parseStoredCombos(localStorage.getItem(getBackupStorageKey(slug)));
      const backupLongParsed = parseStoredCombos(localStorage.getItem(getLongBackupStorageKey(slug)));
      const backupImportParsed = parseStoredCombos(localStorage.getItem(getImportBackupStorageKey(slug)));
      const metaRaw = localStorage.getItem(getMetaStorageKey(slug));
      if (metaRaw) {
        try {
          const meta = JSON.parse(metaRaw);
          state.lastSavedAt = Number(meta && meta.lastSavedAt) || 0;
          state.draftSavedAt = Number(meta && meta.draftSavedAt) || 0;
          state.lastShortBackupAt = Number(meta && meta.lastShortBackupAt) || 0;
          state.lastLongBackupAt = Number(meta && meta.lastLongBackupAt) || 0;
          state.importBackupAt = Number(meta && meta.importBackupAt) || 0;
        } catch { }
      }

      let source = '';
      let parsed = null;
      if (mainParsed) {
        parsed = mainParsed;
        source = 'main';
      } else if (!resetIfMissing && draftParsed) {
        parsed = draftParsed;
        source = 'draft';
      } else if (!resetIfMissing && backupParsed) {
        parsed = backupParsed;
        source = 'backup_short';
      } else if (!resetIfMissing && backupLongParsed) {
        parsed = backupLongParsed;
        source = 'backup_long';
      } else if (!resetIfMissing && backupImportParsed) {
        parsed = backupImportParsed;
        source = 'backup_import';
      }

      if (!parsed) {
        if (resetIfMissing) {
          state.combos = state.groups.map((_, idx) => (idx === 0 ? buildDefaultFirstCombo() : defaultCombo()));
          persist({ immediate: true });
        }
        state.isDirty = false;
        state.recoverySource = '';
        updateSaveStatusUI(false);
        return;
      }
      const migrationMode = getPreferredControlModeForMigration();
      state.combos = normalizeStoredCombos(parsed.combos, {
        fallbackMode: migrationMode,
        preserveEmpty: true,
      });
      if (isVirtualScrollEnabled()) {
        const fill = Number(state.virtual.avgHeight) || 72;
        state.virtual.rowHeights = new Array(state.combos.length).fill(fill);
        state.virtual.needsPrefixRebuild = true;
      }
      migrateCounterDamageToMergedPc();
      if (source === 'draft') {
        // Promote a valid draft to main storage so the session starts in a saved state.
        try {
          commitSaveNow(slug);
          source = 'main';
        } catch { }
      }
      if (source === 'main') {
        const normalizedRaw = buildSerializedCombosState();
        const shouldPersistNormalized = normalizedRaw !== String(mainRaw || '');
        if (shouldPersistNormalized) {
          try {
            commitSaveNow(slug);
          } catch { }
        }
      }
      state.recoverySource = source === 'main' ? '' : source;
      state.isDirty = source !== 'main';
      updateSaveStatusUI(state.isDirty, source !== 'main');
    } catch { }
  }

  function loadUiPrefs() {
    try {
      const raw = localStorage.getItem(UI_PREFS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;

      const preset = String(parsed.columnPreset || '').trim();
      if (preset && COLUMN_PRESETS.some((item) => item.key === preset)) {
        state.columnPreset = preset;
      }

      const customCols = Array.isArray(parsed.customHiddenColumns)
        ? parsed.customHiddenColumns
          .map((v) => Number.parseInt(v, 10))
          .filter((v) => Number.isFinite(v) && v > 1)
        : [];
      if (customCols.length) {
        state.customHiddenColumns = new Set(customCols);
      }

      if (parsed.rowVisibility && typeof parsed.rowVisibility === 'object') {
        state.rowVisibility = {
          frame: parsed.rowVisibility.frame !== false,
          buttons: parsed.rowVisibility.buttons !== false,
          notes: parsed.rowVisibility.notes !== false,
        };
      }
      state.autoInputEnabled = parsed.autoInputEnabled !== false;
      state.autoInputOverwriteManual = parsed.autoInputOverwriteManual === true;

      if (parsed.sort && typeof parsed.sort === 'object') {
        const sortField = String(parsed.sort.field || '').trim();
        const sortDirection = Number(parsed.sort.direction);
        state.sort.field = sortField || null;
        state.sort.direction = sortDirection === -1 ? -1 : 1;
      }

      state.notationDisplayStyle = normalizeNotationDisplayStyle(parsed.notationDisplayStyle);
      // Keep legacy layout as default until desktop/classic UI switching is reintroduced.
      state.uiLayout = 'legacy';

      if (Array.isArray(parsed.compareComboIds)) {
        state.compareComboIds = parsed.compareComboIds
          .map((id) => String(id || '').trim())
          .filter(Boolean)
          .slice(0, COMBO_COMPARE_MAX);
      }

    } catch { }
    const persistedMode = loadPersistedComboControlMode();
    if (persistedMode === 'classic' || persistedMode === 'modern') {
      state.controlMode = persistedMode;
    }
  }

  function saveUiPrefs() {
    try {
      const payload = {
        columnPreset: state.columnPreset || 'basic',
        customHiddenColumns: Array.from(state.customHiddenColumns || [])
          .map((v) => Number.parseInt(v, 10))
          .filter((v) => Number.isFinite(v) && v > 1),
        rowVisibility: {
          frame: !!(state.rowVisibility && state.rowVisibility.frame),
          buttons: !!(state.rowVisibility && state.rowVisibility.buttons),
          notes: !!(state.rowVisibility && state.rowVisibility.notes),
        },
        autoInputEnabled: state.autoInputEnabled !== false,
        autoInputOverwriteManual: state.autoInputOverwriteManual === true,
        sort: {
          field: state.sort && state.sort.field ? String(state.sort.field) : '',
          direction: state.sort && state.sort.direction === -1 ? -1 : 1,
        },
        notationDisplayStyle: normalizeNotationDisplayStyle(state.notationDisplayStyle),
        uiLayout: normalizeUiLayoutMode(state.uiLayout),
        compareComboIds: Array.isArray(state.compareComboIds)
          ? state.compareComboIds.map((id) => String(id || '').trim()).filter(Boolean).slice(0, COMBO_COMPARE_MAX)
          : [],
      };
      localStorage.setItem(UI_PREFS_KEY, JSON.stringify(payload));
    } catch { }
  }

  function persist(options = {}) {
    const opts = options || {};
    const immediate = opts.immediate === true;
    const dirty = opts.dirty !== false;
    try {
      if (opts.syncDerived === 'all' && Array.isArray(state.combos) && state.combos.length) {
        state.combos.forEach((combo) => {
          if (!combo || typeof combo !== 'object') return;
          syncDerivedComboFields(combo);
          mergeRemovedCounterFieldsIntoPunish(combo);
          stripRemovedComboFields(combo);
        });
      } else if (Number.isFinite(Number(opts.row))) {
        const row = Number(opts.row);
        const combo = state.combos[row];
        if (combo && typeof combo === 'object') {
          syncDerivedComboFields(combo, opts.derivedOptions || {});
          mergeRemovedCounterFieldsIntoPunish(combo);
          stripRemovedComboFields(combo);
        }
      }
      const slug = state.currentCharacter || getCharacterSlugFromUi();
      if (!state.currentCharacter) state.currentCharacter = slug;
      if (dirty) {
        markDirty();
      }
      if (immediate) {
        flushAutosaveNow();
      }
    } catch { }
  }

  function cloneCombosForHistory(combos) {
    try {
      return JSON.parse(JSON.stringify(Array.isArray(combos) ? combos : []));
    } catch {
      return (Array.isArray(combos) ? combos : []).map((combo) => ({ ...defaultCombo(), ...(combo || {}) }));
    }
  }

  function captureComboHistorySnapshot() {
    return {
      slug: state.currentCharacter || getCharacterSlugFromUi(),
      combos: cloneCombosForHistory(state.combos),
      selectedGroup: Number.isFinite(state.selectedGroup) ? Number(state.selectedGroup) : -1,
      selectedRows: getSelectedRowIndexes(),
    };
  }

  function sameHistorySnapshot(a, b) {
    if (!a || !b) return false;
    if (String(a.slug || '') !== String(b.slug || '')) return false;
    if (Number(a.selectedGroup) !== Number(b.selectedGroup)) return false;
    const rowsA = Array.isArray(a.selectedRows) ? a.selectedRows : [];
    const rowsB = Array.isArray(b.selectedRows) ? b.selectedRows : [];
    if (rowsA.length !== rowsB.length) return false;
    for (let i = 0; i < rowsA.length; i += 1) {
      if (Number(rowsA[i]) !== Number(rowsB[i])) return false;
    }
    try {
      return JSON.stringify(a.combos || []) === JSON.stringify(b.combos || []);
    } catch {
      return false;
    }
  }

  function getEffectiveHistoryLimit() {
    const configured = Math.max(1, Number(COMBO_HISTORY_LIMIT) || 1);
    const comboCount = Math.max(0, Number(Array.isArray(state.combos) ? state.combos.length : 0) || 0);
    if (comboCount >= 1200) return Math.min(configured, 20);
    if (comboCount >= 800) return Math.min(configured, 28);
    if (comboCount >= 500) return Math.min(configured, 40);
    return configured;
  }

  function trimHistoryStackToLimit(stack, limit) {
    if (!Array.isArray(stack) || !stack.length) return;
    const cap = Math.max(1, Number(limit) || 1);
    if (stack.length <= cap) return;
    stack.splice(0, stack.length - cap);
  }

  function pushUndoHistory(reason = 'edit') {
    const reasonKey = String(reason || '').trim();
    if (UNDO_SKIP_REASONS_ON_HEAVY.has(reasonKey)) {
      return;
    }
    if (state.historyApplying) return;
    const snapshot = captureComboHistorySnapshot();
    const top = state.undoStack.length ? state.undoStack[state.undoStack.length - 1] : null;
    if (top && sameHistorySnapshot(top, snapshot)) return;
    state.undoStack.push(snapshot);
    trimHistoryStackToLimit(state.undoStack, getEffectiveHistoryLimit());
    state.redoStack = [];
  }

  function applyComboHistorySnapshot(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.combos)) return false;
    const slug = state.currentCharacter || getCharacterSlugFromUi();
    if (String(snapshot.slug || '') !== String(slug || '')) return false;
    state.historyApplying = true;
    try {
      state.combos = normalizeStoredCombos(cloneCombosForHistory(snapshot.combos), {
        fallbackMode: state.controlMode,
        preserveEmpty: true,
      });
      if (isVirtualScrollEnabled()) {
        const fill = Number(state.virtual.avgHeight) || 72;
        state.virtual.rowHeights = new Array(state.combos.length).fill(fill);
        state.virtual.needsPrefixRebuild = true;
      }
      resetRenderLimitForCurrentData();
      const renderTarget = getRenderTargetCount();
      trimGroupCount(renderTarget);
      ensureGroupCount(renderTarget);
      while (!isVirtualScrollEnabled() && state.combos.length < state.groups.length) {
        state.combos.push(defaultCombo());
      }
      persist();
      applyStateToTable();
      updateEmptyGroups();
      applyFilters();
      updateLoadMoreControl();
      const rows = normalizeRowIndexes(Array.isArray(snapshot.selectedRows) ? snapshot.selectedRows : []);
      if (rows.length) {
        const active = rows.includes(Number(snapshot.selectedGroup))
          ? Number(snapshot.selectedGroup)
          : rows[rows.length - 1];
        setSelectedRows(rows, { scroll: false, activeIndex: active, anchorIndex: active });
      } else {
        const idx = Number(snapshot.selectedGroup);
        if (Number.isFinite(idx) && idx >= 0) setSelectedGroup(idx, { scroll: false });
        else setSelectedRows([], { scroll: false });
      }
      return true;
    } finally {
      state.historyApplying = false;
    }
  }

  function popHistorySnapshotForCurrentSlug(stack) {
    const slug = String(state.currentCharacter || getCharacterSlugFromUi() || '');
    if (!Array.isArray(stack) || !stack.length) return null;
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      const item = stack[i];
      if (String(item && item.slug ? item.slug : '') !== slug) continue;
      stack.splice(i, 1);
      return item;
    }
    return null;
  }

  function undoComboHistory() {
    const target = popHistorySnapshotForCurrentSlug(state.undoStack);
    if (!target) return false;
    const current = captureComboHistorySnapshot();
    state.redoStack.push(current);
    trimHistoryStackToLimit(state.redoStack, getEffectiveHistoryLimit());
    return applyComboHistorySnapshot(target);
  }

  function redoComboHistory() {
    const target = popHistorySnapshotForCurrentSlug(state.redoStack);
    if (!target) return false;
    const current = captureComboHistorySnapshot();
    state.undoStack.push(current);
    trimHistoryStackToLimit(state.undoStack, getEffectiveHistoryLimit());
    return applyComboHistorySnapshot(target);
  }

  function finalizeApplyStateToTable(skipWarningSweep) {
    if (skipWarningSweep && !state.importLoading) {
      const idx = Number(state.selectedGroup);
      if (Number.isFinite(idx) && idx >= 0) refreshCommandWarning(idx);
      else if (state.groups.length) refreshCommandWarning(0);
      if (getPerfRowCount() <= WARNING_SWEEP_THRESHOLD) {
        queueCommandWarningSweep();
      }
    }
    flushFrameMeterRenderQueue();
    if (!state.loadingMore) updateEmptyGroups();
    normalizeTagRowHeightFromFirstVisible();
    applyCommandFontSize();
    scheduleVisualHydrationOrdered();
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        normalizeTagRowHeightFromFirstVisible();
      });
    }
  }

  function applyStateToTable(options = {}) {
    const opts = options || {};
    const start = Math.max(0, Number(opts.rangeStart) || 0);
    const end = Math.min(
      state.groups.length,
      Number.isFinite(Number(opts.rangeEnd)) ? Number(opts.rangeEnd) : state.groups.length,
    );
    const finalize = opts.finalize !== false;
    const skipDerivedCalc = opts.skipDerivedCalc === true;
    const disableWarningRefresh = opts.disableWarningRefresh === true;
    const skipHeavyVisuals = opts.skipHeavyVisuals === true || state.importLoading === true;
    const skipFrameMeterRender = opts.skipFrameMeterRender === true;
    const skipRowDataBinding = opts.skipRowDataBinding === true;
    const skipTagsRender = opts.skipTagsRender === true;
    const scheduleWarningSweep = !disableWarningRefresh && getPerfRowCount() > WARNING_SWEEP_THRESHOLD;
    for (let i = start; i < end; i += 1) {
      const group = state.groups[i];
      if (!group || !Number.isFinite(Number(group.index)) || Number(group.index) < 0) continue;
      const combo = state.combos[group.index] || defaultCombo();
      const comboId = ensureComboIdentity(combo);
      state.combos[group.index] = combo;
      // Row-scoped actions use this stable identifier so operations target the
      // correct combo even after sort/filter/re-render.
      group.rowList.forEach((rowEl) => {
        if (!rowEl || !rowEl.dataset) return;
        rowEl.dataset.comboId = comboId;
        rowEl.dataset.row = String(group.index);
        rowEl.tabIndex = -1;
      });
      if (!skipDerivedCalc && combo && combo._derivedDirty === true) syncDerivedComboFields(combo);
      if (!skipRowDataBinding) {
        if (combo && typeof combo.command === 'string') {
          const canonical = canonicalizeCommandForStorage(normalizeDisplayCommandInput(combo.command, { applyUnknownRules: false }));
          if (canonical !== combo.command) {
            combo.command = canonical;
            if (!combo.buttons || canonicalizeCommandForStorage(normalizeDisplayCommandInput(combo.buttons, { applyUnknownRules: false })) === combo.command) {
              combo.buttons = canonical;
            }
          }
          if (!String(combo.buttons || '').trim() && String(combo.command || '').trim()) {
            combo.buttons = combo.command;
          }
        }
        Object.keys(group.inputs).forEach((field) => {
          const input = group.inputs[field];
          if (!input) return;
          // Keep control row binding authoritative after any sort/insert/hydration.
          // Stale data-row causes edits/derived sync to apply to the wrong combo row.
          if (input.dataset) input.dataset.row = String(group.index);
          if (input.tagName === 'SELECT') {
            if (field === 'special_condition') {
              setSpecialConditionSelectOptions(input, getSpecialConditionOptions(getComboLang()), combo[field] || '');
            } else {
              input.value = combo[field] || '';
            }
          } else if (input.classList.contains('cmd-input')) {
            if (field === 'buttons') {
              if (skipHeavyVisuals) {
                // Keep button row lightweight during initial/chunk apply.
                // Icons are hydrated later; avoid inserting raw text payload here.
                input.textContent = '';
                input.dataset.renderedValue = '';
              } else {
                renderButtonsInput(input, combo[field] || '');
              }
            } else {
              if (field === 'command') {
                input.textContent = formatCommandForDisplay(combo[field] || '', getComboLang());
              } else {
                input.textContent = combo[field] || '';
              }
            }
          } else if (NUMERIC_FIELDS.has(field)) {
            input.value = formatNumberText(combo[field]);
          } else {
            if (field === 'special_condition' && input.classList.contains('multi-input')) {
              const raw = combo[field] || '';
              input.dataset.rawValue = raw;
              input.value = formatSpecialConditionDisplay(raw, getComboLang());
            } else if (field === 'tags' && input.classList.contains('multi-input')) {
              const raw = combo[field] || '';
              input.dataset.rawValue = raw;
              input.value = raw;
            } else {
              input.value = combo[field] || '';
            }
          }
          if (field === 'combo_notes' && input.tagName === 'TEXTAREA') {
            const noteText = String(combo[field] || '');
            if (noteText.includes('\n') || noteText.length > 48) {
              autoResizeNotesInput(input);
            } else {
              input.style.height = '18px';
            }
          }
          updateDerivedFieldSourceVisual(input, combo, field);
          const locked = isComboFieldLocked(combo, field);
          input.classList.toggle('combo-input-locked', locked);
          const cell = input.closest('td,th');
          setLockBadgeForCell(cell, locked);
        });
      }
      if (!skipTagsRender) syncTagsChipsForRow(group.index);
      if (skipHeavyVisuals || skipFrameMeterRender) {
        if (group && group.frameMeterVisual) {
          group.frameMeterVisual.textContent = '';
          group.frameMeterVisual.classList.add('is-empty');
          group.frameMeterVisual.dataset.frameMeterRenderedKey = '';
          delete group.frameMeterVisual.dataset.frameMeterPendingKey;
        }
      } else if (FRAME_METER_RENDER_IN_TABLE_ROWS) {
        queueFrameMeterVisual(group.frameMeterVisual, group.index);
      } else if (group && group.frameMeterVisual) {
        clearFrameMeterVisualHost(group.frameMeterVisual);
      }
      if (!scheduleWarningSweep && !disableWarningRefresh && !state.importLoading) refreshCommandWarning(group.index);
    }
    if (finalize) finalizeApplyStateToTable(scheduleWarningSweep);
  }

  async function ensureGroupCountChunked(targetCount, chunkSize = GROUP_BUILD_CHUNK, perfMark = null) {
    if (isVirtualScrollEnabled()) {
      ensureVirtualPoolSize(getVirtualPoolTarget());
      return;
    }
    const count = Math.max(0, Number(targetCount) || 0);
    while (state.groups.length < count) {
      const limit = Math.min(count, state.groups.length + Math.max(1, Number(chunkSize) || GROUP_BUILD_CHUNK));
      while (state.groups.length < limit) {
        const idx = appendEmptyGroup();
        if (idx == null) break;
      }
      if (typeof perfMark === 'function') perfMark(`ensureGroupCount chunk (${state.groups.length}/${count})`);
      if (state.groups.length < count) await yieldToBrowser();
    }
  }

  async function applyStateToTableChunked(chunkSize = TABLE_APPLY_CHUNK, perfMark = null, rangeStart = 0, rangeEnd = null, applyOptions = null) {
    const total = state.groups.length;
    const startAt = Math.max(0, Number(rangeStart) || 0);
    const endAt = Math.min(total, rangeEnd == null ? total : Number(rangeEnd));
    const size = Math.max(1, Number(chunkSize) || TABLE_APPLY_CHUNK);
    const extraOptions = applyOptions && typeof applyOptions === 'object' ? applyOptions : {};
    for (let start = startAt; start < endAt; start += size) {
      const end = Math.min(endAt, start + size);
      applyStateToTable({ ...extraOptions, rangeStart: start, rangeEnd: end, finalize: false });
      if (typeof perfMark === 'function') perfMark(`applyState chunk (${end}/${endAt})`);
      if (end < endAt) await yieldToBrowser();
    }
    const shouldQueueWarningSweep = !extraOptions.disableWarningRefresh && getPerfRowCount() > WARNING_SWEEP_THRESHOLD;
    finalizeApplyStateToTable(shouldQueueWarningSweep);
  }

  const POST_IMPORT_HYDRATE_BUDGET_MS = 6;
  const POST_IMPORT_HYDRATE_MAX_ROWS_PER_TICK = 8;
  let postImportVisualHydrationToken = 0;
  let postImportVisualHydrationCursor = 0;
  let postImportVisualHydrationTimeoutId = null;
  let postImportVisualHydrationIdleId = null;
  let importApplyLoadingDepth = 0;

  function clearPostImportVisualHydrationTimer() {
    if (postImportVisualHydrationTimeoutId != null) {
      window.clearTimeout(postImportVisualHydrationTimeoutId);
      postImportVisualHydrationTimeoutId = null;
    }
    if (
      postImportVisualHydrationIdleId != null
      && typeof window !== 'undefined'
      && typeof window.cancelIdleCallback === 'function'
    ) {
      window.cancelIdleCallback(postImportVisualHydrationIdleId);
      postImportVisualHydrationIdleId = null;
    }
  }

