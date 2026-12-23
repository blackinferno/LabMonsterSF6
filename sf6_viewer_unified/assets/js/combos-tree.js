/* Lab Monster combo list split 4/4: export/import/tags/tree/boot. Load order core>calc>ui>tree; shared global scope like replay split. */
  function onSearch() {
    state.filters.search = (ui.search && ui.search.value) || '';
    applyFilters();
    scrollComboTableToTop();
  }

  function onSearchInput() {
    if (state.searchDebounceTimer) {
      window.clearTimeout(state.searchDebounceTimer);
      state.searchDebounceTimer = null;
    }
    state.searchDebounceTimer = window.setTimeout(() => {
      state.searchDebounceTimer = null;
      onSearch();
    }, 140);
  }

  function setGroupRowDisplayVisibility(group, visible) {
    if (!group || !Array.isArray(group.rowList)) return false;
    const nextDisplay = visible ? '' : 'none';
    let changed = false;
    group.rowList.forEach((row) => {
      if (!row) return;
      if (row.style.display !== nextDisplay) {
        row.style.display = nextDisplay;
        changed = true;
      }
    });
    return changed;
  }

  function buildFilterContext() {
    const search = (state.filters.search || '').toLowerCase();
    const fieldQuery = (state.filters.fieldQuery || '').toLowerCase();
    const fieldFilters = state.filters.fieldFields || [];
    const headerFilterField = resolveHeaderOperationField(state.filters.headerField || '');
    const headerFilterQuery = String(state.filters.headerQuery || '').toLowerCase();
    const headerFilterValuesRaw = Array.isArray(state.filters.headerValues) ? state.filters.headerValues : [];
    const headerFilterValues = (headerFilterField === 'command' || headerFilterField === 'buttons')
      ? headerFilterValuesRaw.map((v) => canonicalizeCommandForStorage(normalizeDisplayCommandInput(String(v == null ? '' : v), { applyUnknownRules: false })))
      : headerFilterValuesRaw;
    const headerNumericFilter = state.filters && state.filters.headerNumeric && typeof state.filters.headerNumeric === 'object'
      ? state.filters.headerNumeric
      : { field: '', op: '', v1: '', v2: '' };
    const headerNumericField = resolveHeaderOperationField(headerNumericFilter.field || '');
    const hasHeaderValueFilter = !!(headerFilterField && headerFilterValuesRaw.length);
    const hasHeaderNumericFilter = !!(
      headerNumericField
      && isValidHeaderNumericFilter(headerNumericFilter.op, headerNumericFilter.v1, headerNumericFilter.v2)
    );
    const commandScopeFilters = state.filters.command_scope || [];
    const modeFilters = state.filters.mode || [];
    const positionFilters = state.filters.position || [];
    const distanceFilters = state.filters.distance || [];
    const counterFilters = state.filters.counter || [];
    const boFilters = state.filters.bo || [];
    const vsFilters = state.filters.vs || [];
    const interruptFilters = state.filters.interrupt || [];
    const saFilters = state.filters.sa || [];
    const specialFilters = state.filters.special || [];
    const versionFilters = state.filters.version || [];
    const safeJumpFilters = state.filters.safe_jump || [];
    const rangeFilters = state.filters.ranges || {};
    const searchExclude = new Set(['buttons', 'frame_meter']);
    const activeMode = state.controlMode === 'modern' ? 'modern' : 'classic';
    const hasComplexFilters = Boolean(
      search
      || fieldQuery
      || (headerFilterField && headerFilterQuery)
      || hasHeaderValueFilter
      || hasHeaderNumericFilter
      || modeFilters.length
      || positionFilters.length
      || distanceFilters.length
      || counterFilters.length
      || boFilters.length
      || vsFilters.length
      || interruptFilters.length
      || saFilters.length
      || specialFilters.length
      || versionFilters.length
      || safeJumpFilters.length
      || Object.keys(rangeFilters).length,
    );

    const commandQueryVariants = Array.from(new Set([
      fieldQuery,
      canonicalizeCommandForStorage(fieldQuery).toLowerCase(),
      localizeCommandForDisplay(canonicalizeCommandForStorage(fieldQuery), 'en').toLowerCase(),
    ].filter(Boolean)));

    const getFirstCommandPart = (command) =>
      String(command || '')
        .split(/\s*(?:>>|>)\s*/)
        .map((part) => part.trim())
        .find(Boolean) || '';

    const commandFieldMatches = (commandRaw) => {
      const rawCommand = String(commandRaw || '');
      if (!rawCommand || !commandQueryVariants.length) return false;
      const canonical = canonicalizeCommandForStorage(rawCommand);
      const localizedEn = localizeCommandForDisplay(canonical, 'en');
      const scope = new Set(commandScopeFilters);
      const useFirstHit = scope.has('first_hit');
      const useAny = scope.size === 0 || scope.has('any');
      const haystacks = [];

      if (useAny) {
        haystacks.push(rawCommand.toLowerCase(), canonical.toLowerCase(), localizedEn.toLowerCase());
      }
      if (useFirstHit) {
        const first = getFirstCommandPart(canonical);
        if (first) {
          haystacks.push(first.toLowerCase(), localizeCommandForDisplay(first, 'en').toLowerCase());
        }
      }
      return commandQueryVariants.some((query) => haystacks.some((hay) => hay.includes(query)));
    };

    const toNumber = (value) => {
      const raw = String(value == null ? '' : value).replace(/,/g, '').trim();
      if (!raw) return null;
      const num = Number(raw);
      return Number.isFinite(num) ? num : null;
    };

    return {
      search,
      fieldQuery,
      fieldFilters,
      headerFilterField,
      headerFilterQuery,
      headerFilterValues,
      hasHeaderValueFilter,
      headerNumericFilter,
      headerNumericField,
      hasHeaderNumericFilter,
      commandScopeFilters,
      modeFilters,
      positionFilters,
      distanceFilters,
      counterFilters,
      boFilters,
      vsFilters,
      interruptFilters,
      saFilters,
      specialFilters,
      versionFilters,
      safeJumpFilters,
      rangeFilters,
      searchExclude,
      activeMode,
      hasComplexFilters,
      commandFieldMatches,
      toNumber,
    };
  }

  function comboMatchesFilters(combo, ctx) {
    if (!ctx) return true;
    if (!ctx.hasComplexFilters) {
      return matchesComboMode(combo, ctx.activeMode);
    }

    let visible = true;
    if (ctx.search) {
      const hay = Object.entries(combo)
        .filter(([key]) => !ctx.searchExclude.has(key))
        .map(([, v]) => (Array.isArray(v) ? v.join(',') : v))
        .join(' ')
        .toLowerCase();
      visible = hay.includes(ctx.search);
    }
    if (visible && ctx.fieldQuery) {
      const fieldMap = {
        command: ['command'],
        notes: ['combo_notes'],
        oki: ['oki'],
      };
      if (ctx.fieldFilters.length) {
        const fields = ctx.fieldFilters.flatMap((key) => fieldMap[key] || []);
        visible = fields.some((field) => {
          if (field === 'command') return ctx.commandFieldMatches(combo.command);
          const value = combo[field];
          const text = Array.isArray(value) ? value.join(',') : String(value || '');
          return text.toLowerCase().includes(ctx.fieldQuery);
        });
      } else {
        const hay = Object.keys(combo)
          .filter((key) => !ctx.searchExclude.has(key))
          .map((field) => {
            if (field === 'command') {
              return [
                String(combo.command || ''),
                canonicalizeCommandForStorage(combo.command || ''),
                localizeCommandForDisplay(combo.command || '', 'en'),
              ].join(' ');
            }
            const value = combo[field];
            return Array.isArray(value) ? value.join(',') : value;
          })
          .join(' ')
          .toLowerCase();
        visible = hay.includes(ctx.fieldQuery) || ctx.commandFieldMatches(combo.command);
      }
    }
    if (visible && ctx.hasHeaderValueFilter) {
      const value = getHeaderFilterRawValue(combo, ctx.headerFilterField);
      visible = headerFilterValueMatches(value, ctx.headerFilterValues);
    }
    if (visible && ctx.hasHeaderNumericFilter) {
      visible = comboMatchesHeaderNumericFilter(combo, ctx.headerNumericField, ctx.headerNumericFilter);
    }
    if (visible && ctx.headerFilterField && ctx.headerFilterQuery) {
      visible = matchesHeaderTextFilter(combo, ctx.headerFilterField, ctx.headerFilterQuery);
    }
    if (visible && !matchesComboMode(combo, ctx.activeMode)) {
      visible = false;
    }
    if (visible && ctx.modeFilters.length) {
      const mode = getComboModeForMatch(combo);
      const matched = ctx.modeFilters.some((filter) => {
        const value = String(filter || '').trim().toLowerCase();
        if (!value) return false;
        if (mode === '両方') return ['both', 'classic', 'modern'].includes(value);
        if (!mode) return false;
        return mode === value;
      });
      visible = matched;
    }
    if (visible && ctx.positionFilters.length) {
      const pos = String(combo.position || '').trim();
      visible = ctx.positionFilters.includes(pos);
    }
    if (visible && ctx.distanceFilters.length) {
      const distance = String(combo.distance || '').trim();
      visible = ctx.distanceFilters.includes(distance);
    }
    if (visible && ctx.counterFilters.length) {
      const counter = String(combo.counter_type || '').trim();
      visible = ctx.counterFilters.includes(counter);
    }
    if (visible && ctx.boFilters.length) {
      const bo = String(combo.bo_state || '').trim();
      visible = ctx.boFilters.includes(bo);
    }
    if (visible && ctx.vsFilters.length) {
      const vs = normalizeVsCharacterValue(combo.vs_character);
      const normalizedFilters = ctx.vsFilters.map((value) => normalizeVsCharacterValue(value));
      visible = normalizedFilters.includes(vs);
    }
    if (visible && ctx.interruptFilters.length) {
      const interrupt = String(combo.interrupt || '').trim();
      visible = ctx.interruptFilters.includes(interrupt);
    }
    if (visible && ctx.safeJumpFilters.length) {
      const safeJump = String(combo.safe_jump || '').trim();
      visible = ctx.safeJumpFilters.includes(safeJump);
    }
    if (visible && ctx.saFilters.length) {
      visible = comboMatchesSaFilter(combo, ctx.saFilters);
    }
    if (visible && ctx.specialFilters.length) {
      const special = String(combo.special_condition || '').trim();
      visible = ctx.specialFilters.some((value) => special.includes(value));
    }
    if (visible && ctx.versionFilters.length) {
      const version = String(combo.game_version || '').trim();
      visible = ctx.versionFilters.includes(version);
    }
    if (visible && Object.keys(ctx.rangeFilters).length) {
      visible = Object.entries(ctx.rangeFilters).every(([field, range]) => {
        const value = ctx.toNumber(combo[field]);
        if (value == null) return false;
        if (range.exact !== '' && Number(range.exact) !== value) return false;
        if (range.min !== '' && value < Number(range.min)) return false;
        if (range.max !== '' && value > Number(range.max)) return false;
        return true;
      });
    }

    return visible;
  }

  let applyFiltersPrevHadComplex = null;

  function applyFilters() {
    const ctx = buildFilterContext();
    const prevHadComplex = applyFiltersPrevHadComplex;
    applyFiltersPrevHadComplex = ctx.hasComplexFilters;
    if (isVirtualScrollEnabled()) {
      const view = [];
      const total = getComboCount();
      for (let i = 0; i < total; i += 1) {
        const combo = state.combos[i] || defaultCombo();
        if (comboMatchesFilters(combo, ctx)) view.push(i);
      }
      state.viewIndexes = view;
      state.virtual.viewCount = view.length;
      state.virtual.viewIndexByCombo = new Map(view.map((idx, i) => [idx, i]));
      if (!Array.isArray(state.virtual.rowHeights)) state.virtual.rowHeights = [];
      if (state.virtual.rowHeights.length < total) {
        const fill = Number(state.virtual.avgHeight) || 72;
        while (state.virtual.rowHeights.length < total) state.virtual.rowHeights.push(fill);
      } else if (state.virtual.rowHeights.length > total) {
        state.virtual.rowHeights.length = total;
      }
      state.virtual.needsPrefixRebuild = true;
      updateVirtualPrefixSums();
      renderVirtualWindow({ force: true });
      requestTreeRebuild();
      return;
    }

    const search = ctx.search;
    const fieldQuery = ctx.fieldQuery;
    const fieldFilters = ctx.fieldFilters;
    const headerFilterField = ctx.headerFilterField;
    const headerFilterQuery = ctx.headerFilterQuery;
    const headerFilterValues = ctx.headerFilterValues;
    const hasHeaderValueFilter = ctx.hasHeaderValueFilter;
    const headerNumericFilter = ctx.headerNumericFilter;
    const headerNumericField = ctx.headerNumericField;
    const hasHeaderNumericFilter = ctx.hasHeaderNumericFilter;
    const commandScopeFilters = ctx.commandScopeFilters;
    const modeFilters = ctx.modeFilters;
    const positionFilters = ctx.positionFilters;
    const distanceFilters = ctx.distanceFilters;
    const counterFilters = ctx.counterFilters;
    const boFilters = ctx.boFilters;
    const vsFilters = ctx.vsFilters;
    const interruptFilters = ctx.interruptFilters;
    const saFilters = ctx.saFilters;
    const specialFilters = ctx.specialFilters;
    const versionFilters = ctx.versionFilters;
    const safeJumpFilters = ctx.safeJumpFilters;
    const rangeFilters = ctx.rangeFilters;
    const searchExclude = ctx.searchExclude;
    const activeMode = ctx.activeMode;
    const hasComplexFilters = ctx.hasComplexFilters;

    // Fast path for the common startup case (no text/range/value filters).
    // This avoids building large concatenated haystacks for every combo row.
    if (!hasComplexFilters) {
      let visibilityChanged = false;
      state.groups.forEach((group) => {
        const combo = state.combos[group.index] || defaultCombo();
        const visible = matchesComboMode(combo, activeMode);
        const hadState = Object.prototype.hasOwnProperty.call(group, '_filterVisible');
        if (!hadState || group._filterVisible !== visible) {
          group._filterVisible = visible;
          if (!hadState) visibilityChanged = true;
        }
        if (setGroupRowDisplayVisibility(group, visible)) visibilityChanged = true;
      });
      if (visibilityChanged) refreshVisibleGroupRowClasses();
      // Rebuild tree when list visibility changes, or when leaving complex filters (tree pair set
      // can widen even if loaded rows' visibility is unchanged). Skip redundant rebuilds — scheduling
      // doRebuildTree on every applyFilters stalls the tab and spikes memory on large sheets.
      if (visibilityChanged || prevHadComplex === true) requestTreeRebuild();
      return;
    }

    const toNumber = (value) => {
      const raw = String(value == null ? '' : value).replace(/,/g, '').trim();
      if (!raw) return null;
      const num = Number(raw);
      return Number.isFinite(num) ? num : null;
    };

    const commandQueryVariants = Array.from(new Set([
      fieldQuery,
      canonicalizeCommandForStorage(fieldQuery).toLowerCase(),
      localizeCommandForDisplay(canonicalizeCommandForStorage(fieldQuery), 'en').toLowerCase(),
    ].filter(Boolean)));

    const getFirstCommandPart = (command) =>
      String(command || '')
        .split(/\s*(?:>>|>)\s*/)
        .map((part) => part.trim())
        .find(Boolean) || '';

    const commandFieldMatches = (commandRaw) => {
      const rawCommand = String(commandRaw || '');
      if (!rawCommand || !commandQueryVariants.length) return false;
      const canonical = canonicalizeCommandForStorage(rawCommand);
      const localizedEn = localizeCommandForDisplay(canonical, 'en');
      const scope = new Set(commandScopeFilters);
      const useFirstHit = scope.has('first_hit');
      const useAny = scope.size === 0 || scope.has('any');
      const haystacks = [];

      if (useAny) {
        haystacks.push(rawCommand.toLowerCase(), canonical.toLowerCase(), localizedEn.toLowerCase());
      }
      if (useFirstHit) {
        const first = getFirstCommandPart(canonical);
        if (first) {
          haystacks.push(first.toLowerCase(), localizeCommandForDisplay(first, 'en').toLowerCase());
        }
      }
      return commandQueryVariants.some((query) => haystacks.some((hay) => hay.includes(query)));
    };

    let visibilityChanged = false;
    state.groups.forEach((group) => {
      const combo = state.combos[group.index] || defaultCombo();
      let visible = true;
      if (search) {
        const hay = Object.entries(combo)
          .filter(([key]) => !searchExclude.has(key))
          .map(([, v]) => (Array.isArray(v) ? v.join(',') : v))
          .join(' ')
          .toLowerCase();
        visible = hay.includes(search);
      }
      if (visible && fieldQuery) {
        const fieldMap = {
          command: ['command'],
          notes: ['combo_notes'],
          oki: ['oki'],
        };
        if (fieldFilters.length) {
          const fields = fieldFilters.flatMap((key) => fieldMap[key] || []);
          visible = fields.some((field) => {
            if (field === 'command') return commandFieldMatches(combo.command);
            const value = combo[field];
            const text = Array.isArray(value) ? value.join(',') : String(value || '');
            return text.toLowerCase().includes(fieldQuery);
          });
        } else {
          const hay = Object.keys(combo)
            .filter((key) => !searchExclude.has(key))
            .map((field) => {
              if (field === 'command') {
                return [
                  String(combo.command || ''),
                  canonicalizeCommandForStorage(combo.command || ''),
                  localizeCommandForDisplay(combo.command || '', 'en'),
                ].join(' ');
              }
              const value = combo[field];
              return Array.isArray(value) ? value.join(',') : value;
            })
            .join(' ')
            .toLowerCase();
          visible = hay.includes(fieldQuery) || commandFieldMatches(combo.command);
        }
      }
      if (visible && hasHeaderValueFilter) {
        const value = getHeaderFilterRawValue(combo, headerFilterField);
        visible = headerFilterValueMatches(value, headerFilterValues);
      }
      if (visible && hasHeaderNumericFilter) {
        visible = comboMatchesHeaderNumericFilter(combo, headerNumericField, headerNumericFilter);
      }
      if (visible && headerFilterField && headerFilterQuery) {
        visible = matchesHeaderTextFilter(combo, headerFilterField, headerFilterQuery);
      }
      if (visible && !matchesComboMode(combo, activeMode)) {
        visible = false;
      }
      if (visible && modeFilters.length) {
        const mode = getComboModeForMatch(combo);
        const matched = modeFilters.some((filter) => {
          const value = String(filter || '').trim().toLowerCase();
          if (!value) return false;
          if (mode === '両方') return ['both', 'classic', 'modern'].includes(value);
          if (!mode) return false;
          return mode === value;
        });
        visible = matched;
      }
      if (visible && positionFilters.length) {
        const pos = String(combo.position || '').trim();
        visible = positionFilters.includes(pos);
      }
      if (visible && distanceFilters.length) {
        const distance = String(combo.distance || '').trim();
        visible = distanceFilters.includes(distance);
      }
      if (visible && counterFilters.length) {
        const counter = String(combo.counter_type || '').trim();
        visible = counterFilters.includes(counter);
      }
      if (visible && boFilters.length) {
        const bo = String(combo.bo_state || '').trim();
        visible = boFilters.includes(bo);
      }
      if (visible && vsFilters.length) {
        const vs = normalizeVsCharacterValue(combo.vs_character);
        const normalizedFilters = vsFilters.map((value) => normalizeVsCharacterValue(value));
        visible = normalizedFilters.includes(vs);
      }
      if (visible && interruptFilters.length) {
        const interrupt = String(combo.interrupt || '').trim();
        visible = interruptFilters.includes(interrupt);
      }
      if (visible && safeJumpFilters.length) {
        const safeJump = String(combo.safe_jump || '').trim();
        visible = safeJumpFilters.includes(safeJump);
      }
      if (visible && saFilters.length) {
        visible = comboMatchesSaFilter(combo, saFilters);
      }
      if (visible && specialFilters.length) {
        const special = String(combo.special_condition || '').trim();
        visible = specialFilters.some((value) => special.includes(value));
      }
      if (visible && versionFilters.length) {
        const version = String(combo.game_version || '').trim();
        visible = versionFilters.includes(version);
      }
      if (visible && Object.keys(rangeFilters).length) {
        visible = Object.entries(rangeFilters).every(([field, range]) => {
          const value = toNumber(combo[field]);
          if (value == null) return false;
          if (range.exact !== '' && Number(range.exact) !== value) return false;
          if (range.min !== '' && value < Number(range.min)) return false;
          if (range.max !== '' && value > Number(range.max)) return false;
          return true;
        });
      }

      const hadState = Object.prototype.hasOwnProperty.call(group, '_filterVisible');
      if (!hadState || group._filterVisible !== visible) {
        group._filterVisible = visible;
        if (!hadState) visibilityChanged = true;
      }
      if (setGroupRowDisplayVisibility(group, visible)) visibilityChanged = true;
    });
    if (visibilityChanged) refreshVisibleGroupRowClasses();

    const totalCombos = Array.isArray(state.combos) ? state.combos.length : 0;
    const loadedGroups = Array.isArray(state.groups) ? state.groups.length : 0;
    const visibleCount = countDisplayedComboGroups();
    if (
      hasComplexFilters
      && loadedGroups < totalCombos
      && visibleCount === 0
      && !state.loadingMore
    ) {
      void loadMoreComboRows(Math.min(LOAD_MORE_CHUNK, totalCombos - loadedGroups));
    }
    requestTreeRebuild();
  }

  function getTableColSpan() {
    if (!ui.table) return 1;
    const headerRow = ui.table.querySelector('tr');
    if (!headerRow) return 1;
    return Array.from(headerRow.children).reduce(
      (sum, cell) => sum + Number(cell.getAttribute('colspan') || 1),
      0,
    );
  }

  function ensureVirtualSpacers() {
    if (!ui.table) return;
    if (state.virtual.topSpacer && state.virtual.bottomSpacer) return;
    const colSpan = getTableColSpan();
    const makeSpacer = (cls) => {
      const row = document.createElement('tr');
      row.className = `combo-virtual-spacer ${cls}`;
      const cell = document.createElement('td');
      cell.colSpan = colSpan;
      cell.style.padding = '0';
      cell.style.border = '0';
      cell.style.height = '0px';
      row.appendChild(cell);
      return row;
    };
    const topSpacer = makeSpacer('combo-virtual-spacer-top');
    const bottomSpacer = makeSpacer('combo-virtual-spacer-bottom');
    const rows = Array.from(ui.table.querySelectorAll('tr'));
    const headerRows = rows.filter((row) => row.querySelector('th'));
    const insertAfter = headerRows.length ? headerRows[headerRows.length - 1] : rows[0];
    if (insertAfter && insertAfter.parentNode) {
      insertAfter.parentNode.insertBefore(topSpacer, insertAfter.nextSibling);
    } else {
      ui.table.appendChild(topSpacer);
    }
    ui.table.appendChild(bottomSpacer);
    state.virtual.topSpacer = topSpacer;
    state.virtual.bottomSpacer = bottomSpacer;
  }

  function setSpacerHeight(spacer, height) {
    if (!spacer || !spacer.firstElementChild) return;
    const h = Math.max(0, Number(height) || 0);
    spacer.firstElementChild.style.height = `${h}px`;
  }

  function appendVirtualPoolGroup() {
    if (!ui.table || !state.groups.length) return null;
    const fallbackOrder = ['frame_meter', 'command', 'buttons', 'notes'];
    let template = null;
    for (let i = state.groups.length - 1; i >= 0; i -= 1) {
      const group = state.groups[i];
      if (
        group
        && group.rows
        && group.rows.frame_meter
        && group.rows.command
        && group.rows.buttons
        && group.rows.notes
      ) {
        template = group;
        break;
      }
    }
    if (!template) return null;
    const sourceRows = fallbackOrder.map((key) => template.rows[key]).filter(Boolean);
    if (sourceRows.length !== fallbackOrder.length) return null;
    const clonedRows = sourceRows.map((row) => row.cloneNode(true));

    clonedRows.forEach((row) => {
      row.classList.remove(
        'selected',
        'combo-group-even',
        'combo-group-odd',
        'combo-group-start',
        'combo-group-end',
        'combo-row-command',
        'combo-row-buttons',
        'combo-row-notes',
        'combo-row-frame',
        'combo-group-empty',
      );
      row.querySelectorAll('input, select, textarea').forEach((el) => el.remove());
      row.querySelectorAll('.cmd-input').forEach((el) => {
        el.textContent = '';
        el.innerHTML = '';
      });
      row.querySelectorAll('.btn-token').forEach((el) => el.remove());
    });

    const beforeNode = state.virtual.bottomSpacer || null;
    const targetBody = (beforeNode && beforeNode.parentNode)
      ? beforeNode.parentNode
      : ((ui.table.tBodies && ui.table.tBodies.length) ? ui.table.tBodies[0] : ui.table);
    const insertBeforeNode = (beforeNode && beforeNode.parentNode === targetBody) ? beforeNode : null;
    clonedRows.forEach((row) => targetBody.insertBefore(row, insertBeforeNode));

    const group = {
      index: -1,
      rows: {},
      inputs: {},
      rowList: clonedRows,
    };
    clonedRows.forEach((row, rowIdx) => {
      let label = (row.dataset.rowLabel || '').trim();
      if (!label) label = fallbackOrder[rowIdx % fallbackOrder.length] || '';
      row.dataset.rowLabel = label;
      if (label && !group.rows[label]) group.rows[label] = row;
    });
    clonedRows.forEach((row, rowIdx) => {
      const rowLabel = (row.dataset.rowLabel || fallbackOrder[rowIdx % fallbackOrder.length] || '');
      row.dataset.rowLabel = rowLabel || '';
      row.classList.add('combo-group-row');
      if (rowLabel === 'frame_meter') row.classList.add('combo-group-start', 'combo-row-frame');
      if (rowLabel === 'command') row.classList.add('combo-row-command');
      if (rowLabel === 'buttons') row.classList.add('combo-row-buttons');
      if (rowLabel === 'notes') row.classList.add('combo-row-notes');
      if (rowIdx === clonedRows.length - 1) row.classList.add('combo-group-end');
      if (rowLabel === 'frame_meter') ensureFrameMeterLabelBreak(row, 0);
    });

    state.groups.push(group);
    buildCommandRow(group);
    buildButtonsRow(group);
    buildNotesRow(group);
    buildFrameRow(group);
    return state.groups.length - 1;
  }

  function ensureVirtualPoolSize(targetCount) {
    const target = Math.max(VIRTUAL_MIN_POOL, Math.min(VIRTUAL_MAX_POOL, Number(targetCount) || 0));
    while (state.groups.length < target) {
      const idx = appendVirtualPoolGroup();
      if (idx == null) break;
    }
    while (state.groups.length > target) {
      const group = state.groups.pop();
      if (!group || !Array.isArray(group.rowList)) continue;
      group.rowList.forEach((row) => {
        if (row && row.parentNode) row.parentNode.removeChild(row);
      });
    }
    state.virtual.poolSize = state.groups.length;
  }

  function getVirtualPoolTarget() {
    const scroll = qs('comboTableScroll');
    const viewHeight = scroll ? Math.max(0, Number(scroll.clientHeight) || 0) : 600;
    const avg = Math.max(24, Number(state.virtual.avgHeight) || 72);
    const base = Math.ceil(viewHeight / avg);
    return Math.min(VIRTUAL_MAX_POOL, Math.max(VIRTUAL_MIN_POOL, base + (VIRTUAL_OVERSCAN * 2)));
  }

  function updateVirtualPrefixSums() {
    if (!isVirtualScrollEnabled()) return;
    if (!state.virtual.needsPrefixRebuild) return;
    const view = getViewIndexes();
    const avg = Math.max(24, Number(state.virtual.avgHeight) || 72);
    const prefix = new Array(view.length + 1);
    prefix[0] = 0;
    for (let i = 0; i < view.length; i += 1) {
      const comboIndex = view[i];
      const raw = Number(state.virtual.rowHeights[comboIndex]) || avg;
      const height = Math.max(56, Math.min(260, raw));
      prefix[i + 1] = prefix[i] + height;
    }
    state.virtual.prefixSums = prefix;
    state.virtual.needsPrefixRebuild = false;
  }

  function findViewIndexForOffset(offset) {
    const prefix = state.virtual.prefixSums || [];
    const total = prefix.length ? prefix[prefix.length - 1] : 0;
    const target = Math.max(0, Math.min(Number(offset) || 0, total));
    let low = 0;
    let high = Math.max(0, prefix.length - 1);
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (prefix[mid] <= target) {
        if (prefix[mid + 1] > target) return mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    return Math.max(0, Math.min(low, prefix.length - 2));
  }

  function updateVirtualSpacerHeights(start, end) {
    updateVirtualPrefixSums();
    const prefix = state.virtual.prefixSums || [];
    const viewCount = getViewIndexes().length;
    const totalHeight = prefix.length ? prefix[prefix.length - 1] : 0;
    const top = prefix[start] || 0;
    const bottom = totalHeight - (prefix[end] || 0);
    setSpacerHeight(state.virtual.topSpacer, top);
    setSpacerHeight(state.virtual.bottomSpacer, bottom);
    state.virtual.viewCount = viewCount;
  }

  function renderVirtualWindow(options = {}) {
    if (!isVirtualScrollEnabled()) return;
    ensureVirtualSpacers();
    const view = getViewIndexes();
    const viewCount = view.length;
    const scroll = qs('comboTableScroll');
    const scrollTop = scroll ? Math.max(0, Number(scroll.scrollTop) || 0) : 0;
    const poolTarget = getVirtualPoolTarget();
    ensureVirtualPoolSize(poolTarget);
    updateVirtualPrefixSums();
    const poolSize = state.groups.length;
    const maxStart = Math.max(0, viewCount - poolSize);
    const anchorIndex = findViewIndexForOffset(scrollTop);
    let start = Math.max(0, Math.min(maxStart, anchorIndex - VIRTUAL_OVERSCAN));
    if (viewCount <= poolSize) start = 0;
    const end = Math.min(viewCount, start + poolSize);
    const windowUnchanged = (!options.force && start === state.virtual.windowStart && state.virtual.lastViewCount === viewCount);
    if (windowUnchanged) {
      updateVirtualSpacerHeights(start, end);
      return;
    }
    if (!windowUnchanged) {
      state.virtual.windowStart = start;
      state.virtual.lastViewCount = viewCount;
      for (let i = 0; i < poolSize; i += 1) {
        const group = state.groups[i];
        const viewIndex = start + i;
        if (!group || !Array.isArray(group.rowList)) continue;
        if (viewIndex >= viewCount) {
          group.index = -1;
          group.rowList.forEach((row) => {
            row.style.display = 'none';
            row.classList.remove('combo-pool-first');
          });
          continue;
        }
        const comboIndex = view[viewIndex];
        group.index = comboIndex;
        group.rowList.forEach((row) => { row.style.display = ''; });
        const isPoolFirst = i === 0;
        const isEven = viewIndex % 2 === 0;
        group.rowList.forEach((row, rowIdx) => {
          row.classList.toggle('combo-pool-first', isPoolFirst);
          row.classList.toggle('combo-group-even', isEven);
          row.classList.toggle('combo-group-odd', !isEven);
          if (rowIdx === group.rowList.length - 1) {
            row.classList.add('combo-group-end');
          }
        });
      }
      applyStateToTable({ rangeStart: 0, rangeEnd: poolSize, finalize: true });
      // applyStateToTable may reset row classes; enforce first rendered group marker after finalize.
      for (let i = 0; i < poolSize; i += 1) {
        const group = state.groups[i];
        if (!group || !Array.isArray(group.rowList)) continue;
        const isPoolFirst = i === 0 && group.index != null && group.index >= 0;
        group.rowList.forEach((row) => {
          row.classList.toggle('combo-pool-first', isPoolFirst);
        });
      }
    }

    let measuredTotal = 0;
    let measuredCount = 0;
    let heightChanged = false;
    for (let i = 0; i < poolSize; i += 1) {
      const group = state.groups[i];
      if (!group || group.index == null || group.index < 0) continue;
      let height = 0;
      group.rowList.forEach((row) => {
        const rect = row.getBoundingClientRect();
        height += rect && rect.height ? rect.height : 0;
      });
      if (height > 0) {
        const clamped = Math.max(56, Math.min(260, height));
        const prev = Number(state.virtual.rowHeights[group.index]) || 0;
        if (Math.abs(prev - clamped) > 0.5) {
          state.virtual.rowHeights[group.index] = clamped;
          heightChanged = true;
        }
        measuredTotal += clamped;
        measuredCount += 1;
      }
    }
    if (measuredCount) {
      state.virtual.avgHeight = measuredTotal / measuredCount;
    }
    if (heightChanged) {
      state.virtual.needsPrefixRebuild = true;
      updateVirtualPrefixSums();
    }
    updateVirtualSpacerHeights(start, end);
    refreshSelectedGroupStyles();
    normalizeTagRowHeightFromFirstVisible();
  }

  function bindVirtualScroll() {
    if (!isVirtualScrollEnabled()) return;
    const scroll = qs('comboTableScroll');
    if (!scroll || state.virtual.scrollBound) return;
    state.virtual.scrollBound = true;
    scroll.addEventListener('scroll', () => {
      if (state.virtual.scrollRaf != null) return;
      state.virtual.scrollRaf = window.requestAnimationFrame(() => {
        state.virtual.scrollRaf = null;
        renderVirtualWindow();
      });
    }, { passive: true });
  }

  function setControlMode(mode) {
    const prevMode = state.controlMode === 'modern' ? 'modern' : 'classic';
    state.controlMode = (mode === 'modern') ? 'modern' : 'classic';
    const modeChanged = prevMode !== state.controlMode;
    const sampleChanged = syncFirstRowSampleForCurrentMode();
    const modeAutofilled = applyCurrentControlModeToBlankRows(state.controlMode);
    if (sampleChanged) {
      persist();
      if (isVirtualScrollEnabled()) {
        renderVirtualWindow({ force: true });
      } else {
        ensureGroupCount(state.combos.length);
        trimGroupCount(state.combos.length);
        applyStateToTable();
      }
    }
    if (modeAutofilled && !sampleChanged) {
      persist();
    }
    savePersistedComboControlMode(state.controlMode);
    if (ui.comboView) ui.comboView.setAttribute('data-control', state.controlMode);
    if (ui.tabClassic) ui.tabClassic.classList.toggle('active', state.controlMode === 'classic');
    if (ui.tabModern) ui.tabModern.classList.toggle('active', state.controlMode === 'modern');
    if (ui.tabClassicTree) ui.tabClassicTree.classList.toggle('active', state.controlMode === 'classic');
    if (ui.tabModernTree) ui.tabModernTree.classList.toggle('active', state.controlMode === 'modern');
    applyUiButtonLayout();
    applyKeymapToButtons();
    const modal = qs('comboKeymapModal');
    if (modal && !modal.classList.contains('hidden')) {
      renderKeymapGrid();
    }
    const selectedIndex = Number(state.selectedGroup);
    if (Number.isFinite(selectedIndex) && selectedIndex >= 0) {
      refreshCommandWarning(selectedIndex);
    } else if (getComboCount()) {
      refreshCommandWarning(0);
    }
    if (getPerfRowCount() <= WARNING_SWEEP_THRESHOLD) {
      queueCommandWarningSweep();
    }
    if (
      state.autoInputEnabled !== false
      && modeChanged
      && getPerfRowCount() <= DERIVED_AUTO_REFRESH_MAX_LOADED_ROWS
    ) {
      refreshDerivedDamageForAllRows();
    }
    applyFilters();
    saveUiPrefs();
    requestTreeRebuild();
  }

  function openCharSelect() {
    const overlay = qs('charSelectOverlay');
    if (!overlay) return;
    overlay.classList.remove('hidden');
  }

  function bindComboTabSizing() {
    document.querySelectorAll('[data-view-tab="combos"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setTimeout(() => {
          ensureTableScrollContainer();
          initComboDragScroll();
          layoutInputButtons();
          layoutHeaderActions();
        }, 50);
      });
    });
  }

  function initComboDragScroll() {
    const scroll = qs('comboTableScroll');
    if (!scroll || scroll.dataset.dragInit === 'true') return;
    if (typeof window.initDragScroll === 'function') {
      window.initDragScroll('#comboTableScroll');
    }
    scroll.style.cursor = 'grab';
    scroll.dataset.dragInit = 'true';
  }

  function initTreeDragScroll() {
    const scroll = qs('treeViewScroll');
    if (!scroll || scroll.dataset.dragInit === 'true') return;
    if (typeof window.initDragScroll === 'function') {
      window.initDragScroll('#treeViewScroll');
    }
    scroll.style.cursor = 'grab';
    scroll.dataset.dragInit = 'true';
  }

  function ensureTableScrollContainer() {
    if (!ui.comboView || !ui.table) return;
    let container = qs('comboTableScroll');
    const px = (val) => {
      if (!val) return 0;
      const num = Number(String(val).replace('px', '').trim());
      return Number.isFinite(num) ? num : 0;
    };
    const baseStyle = ui.table.dataset.baseStyle || '';
    const baseHeightStr = ui.table.dataset.baseHeight || '';
    const styleHeightMatch = baseStyle.match(/height:\s*(\d+)px/i);
    const styleWidthMatch = baseStyle.match(/width:\s*(\d+)px/i);
    const styleLeftMatch = baseStyle.match(/left:\s*(\d+)px/i);
    const styleTopMatch = baseStyle.match(/top:\s*(\d+)px/i);
    const baseLeft = px(ui.table.dataset.baseLeft) || (styleLeftMatch ? Number(styleLeftMatch[1]) : 0);
    const baseTop = px(ui.table.dataset.baseTop) || (styleTopMatch ? Number(styleTopMatch[1]) : 0);
    const baseWidth =
      px(ui.table.dataset.baseWidth) ||
      (styleWidthMatch ? Number(styleWidthMatch[1]) : 0) ||
      px(ui.table.style.width) ||
      ui.table.offsetWidth ||
      0;
    const baseHeight =
      px(baseHeightStr) ||
      (styleHeightMatch ? Number(styleHeightMatch[1]) : 0) ||
      px(ui.table.style.height) ||
      0;
    const fixedHeight = baseHeight || 754;

    let left = baseLeft;
    let top = baseTop;
    let width = baseWidth || 600;
    let height = fixedHeight;

    height = Math.max(120, height);

    if (!container) {
      container = document.createElement('div');
      container.id = 'comboTableScroll';
      container.style.position = 'absolute';
      container.style.overflow = 'auto';
      container.style.background = 'transparent';
      container.style.zIndex = '11';
      container.dataset.baseLeft = String(baseLeft);
      container.dataset.baseTop = String(baseTop);
      container.dataset.baseWidth = String(baseWidth);
      container.dataset.baseHeight = String(fixedHeight);
      ui.comboView.appendChild(container);
    }

    if (ui.table.parentElement !== container) {
      container.appendChild(ui.table);
    }
    ui.table.style.position = 'static';
    ui.table.style.left = '';
    ui.table.style.top = '';
    ui.table.style.margin = '0';
    ui.table.style.height = 'auto';

    const storedLeft = Number(container.dataset.baseLeft) || baseLeft;
    const storedTop = Number(container.dataset.baseTop) || baseTop;
    const storedWidth = Number(container.dataset.baseWidth) || baseWidth || 600;
    const finalLeft = Number.isFinite(left) ? left : storedLeft;
    const finalTop = Number.isFinite(top) ? top : storedTop;
    const finalWidth = Number.isFinite(width) ? width : storedWidth;
    const maxWidth = Math.max(200, ui.comboView.clientWidth - finalLeft - 10);
    const cappedWidth = maxWidth;

    container.style.left = `${finalLeft}px`;
    container.style.top = `${finalTop}px`;
    container.style.width = `${cappedWidth}px`;
    const finalHeight = `${fixedHeight}px`;
    container.style.height = finalHeight;
    container.style.maxHeight = finalHeight;

    container.dataset.bottomY = String(finalTop + fixedHeight);

    ensureComboHeaderTable();
    if (ui.hydrationStatus && !ui.hydrationStatus.classList.contains('hidden')) {
      positionHydrationStatusUi();
    }
  }

  function layoutInputButtons() {
    if (!ui.comboView) return;
    const table2 = qs('Table2');
    const table3 = qs('Table3');
    const table4 = qs('Table4');
    const table5 = qs('Table5');
    const crudBar = qs('comboCrudBar');
    const rowToggles = qs('comboRowToggles');
    if (!table2 || !table4 || !table5) return;

    const gap = 64;
    const tableScroll = qs('comboTableScroll');
    const viewHeight = ui.comboView.clientHeight || ui.comboView.getBoundingClientRect().height || 0;
    const baseLeft = Number.parseFloat(table2.dataset.baseLeft || table2.style.left) || table2.offsetLeft || 0;
    const t2w = table2.offsetWidth || Number.parseFloat(table2.style.width) || 0;
    const t2h = table2.offsetHeight || Number.parseFloat(table2.style.height) || 0;
    const t3w = table3 ? table3.offsetWidth || Number.parseFloat(table3.style.width) || 0 : 0;
    const t3h = table3 ? table3.offsetHeight || Number.parseFloat(table3.style.height) || 0 : 0;
    const t4w = table4.offsetWidth || Number.parseFloat(table4.style.width) || 0;
    const t4h = table4.offsetHeight || Number.parseFloat(table4.style.height) || 0;
    const t5w = table5.offsetWidth || Number.parseFloat(table5.style.width) || 0;
    const t5h = table5.offsetHeight || Number.parseFloat(table5.style.height) || 0;
    const uiHeight = Math.max(t2h, t3h, t4h, t5h);
    const targetUiHeight = viewHeight ? Math.floor(viewHeight * 0.32) : 0;
    const autoScaleRaw = ui.comboView
      ? getComputedStyle(ui.comboView).getPropertyValue('--ui-auto-scale').trim().toLowerCase()
      : '';
    const allowScale = autoScaleRaw ? !['0', 'false', 'off', 'no'].includes(autoScaleRaw) : true;
    const forceScale = Boolean(viewHeight && uiHeight && viewHeight < 720);
    const scale =
      (allowScale || forceScale) && uiHeight && targetUiHeight ? Math.min(1, targetUiHeight / uiHeight) : 1;
    const scaled = (val) => (Number.isFinite(val) ? val * scale : 0);
    const reservedUiHeight = uiHeight ? Math.round(uiHeight * (scale || 1.0)) : 0;
    const reserveRaw = ui.comboView
      ? getComputedStyle(ui.comboView).getPropertyValue('--combo-ui-reserve').trim()
      : '';
    let extraReserve = 0;
    if (reserveRaw) {
      if (reserveRaw.endsWith('%')) {
        const pct = Number.parseFloat(reserveRaw);
        extraReserve = Number.isFinite(pct) && viewHeight ? (viewHeight * pct) / 100 : 0;
      } else {
        const px = Number.parseFloat(reserveRaw);
        extraReserve = Number.isFinite(px) ? px : 0;
      }
    }
    const isBottomCollapsed = !!state.bottomCollapsed;
    const isShortView = Boolean(viewHeight && viewHeight < 720);
    const shouldScrollUi = !isBottomCollapsed && isShortView;
    const allowUiOverflow = isBottomCollapsed || isShortView;
    ui.comboView.style.overflowY = shouldScrollUi ? 'auto' : 'hidden';
    ui.comboView.style.overflowX = 'hidden';
    ui.comboView.style.paddingBottom = '0px';
    ui.comboView.style.scrollPaddingBottom = '0px';
    ui.comboView.dataset.shortView = shouldScrollUi ? '1' : '0';
    const reservedSpace = allowUiOverflow
      ? 0
      : Math.max(0, reservedUiHeight + (Number.isFinite(extraReserve) ? extraReserve : 0));
    const reservedSpaceForLayout = Number.isFinite(reservedSpace) ? reservedSpace : uiHeight;
    const crudHeight = crudBar ? (crudBar.offsetHeight || 22) : 0;
    const toggleHeight = rowToggles ? (rowToggles.offsetHeight || 22) : 0;
    const controlHeight = Math.max(crudHeight, toggleHeight);
    const crudGap = controlHeight ? 6 : 0;
    const tableTop =
      tableScroll ? tableScroll.offsetTop : Number.parseFloat(ui.table.dataset.baseTop || ui.table.style.top) || ui.table.offsetTop || 0;
    const gapBelowTable = 10;
    const tableHeight = viewHeight
      ? viewHeight - tableTop - reservedSpaceForLayout - gapBelowTable - controlHeight - crudGap
      : 0;
    let effectiveTableHeight = 0;
    if (tableScroll && Number.isFinite(tableHeight) && viewHeight) {
      const minTableHeight = Math.max(60, Math.floor(viewHeight * 0.2));
      effectiveTableHeight = Math.max(minTableHeight, tableHeight);
      tableScroll.style.height = `${effectiveTableHeight}px`;
      tableScroll.style.maxHeight = `${effectiveTableHeight}px`;
      tableScroll.dataset.bottomY = String(tableTop + effectiveTableHeight);
    }
    const baseTop = tableScroll && viewHeight
      ? tableTop + effectiveTableHeight + gapBelowTable
      : Number.parseFloat(table2.dataset.baseTop || table2.style.top) || table2.offsetTop || 0;
    const tableBottom = tableScroll ? tableScroll.offsetTop + tableScroll.offsetHeight : baseTop;
    if (crudBar && tableScroll) {
      crudBar.style.left = '';
      crudBar.style.right = '0px';
      crudBar.style.top = `${tableBottom + 6}px`;
      crudBar.style.zIndex = '20';
      crudBar.style.width = 'auto';
      crudBar.style.display = 'flex';
      crudBar.style.visibility = 'visible';
    }
    if (rowToggles && tableScroll) {
      rowToggles.style.left = '80px';
      rowToggles.style.right = '';
      rowToggles.style.top = `${tableBottom + 6}px`;
      rowToggles.style.zIndex = '20';
      rowToggles.style.display = 'flex';
      rowToggles.style.visibility = 'visible';
    }
    const uiSectionGap = 2;
    const uiTop = controlHeight
      ? baseTop + controlHeight + crudGap + uiSectionGap
      : baseTop + uiSectionGap;

    [table2, table3, table4, table5].forEach((el) => {
      if (!el) return;
      el.style.transformOrigin = 'top left';
      el.style.transform = scale < 1 ? `scale(${scale.toFixed(3)})` : '';
    });

    table2.style.left = `${baseLeft}px`;
    table2.style.top = `${uiTop}px`;
    table4.style.left = `${baseLeft + scaled(t2w) + gap}px`;
    table4.style.top = `${uiTop}px`;
    table5.style.left = `${baseLeft + scaled(t2w) + gap + scaled(t4w) + gap}px`;
    table5.style.top = `${uiTop}px`;
    positionQuickInputLabel(table5);
    const bottomToggle = ensureBottomSectionToggle();
    positionBottomToggle(bottomToggle, tableBottom + 6, isBottomCollapsed);

    if (table3) {
      const newLeft = baseLeft - scaled(t3w) - 20;
      const newTop = uiTop;
      table3.style.left = `${Math.max(0, newLeft)}px`;
      table3.style.top = `${Math.max(0, newTop)}px`;
    }

    updateBottomSectionVisibility({
      collapsed: isBottomCollapsed,
      rowToggles,
      crudBar,
      table2,
      table3,
      table4,
      table5,
      quickLabel: qs('comboQuickInputLabel'),
    });
    if (!isBottomCollapsed) {
      adjustUiSectionWithinView([rowToggles, crudBar, table2, table3, table4, table5]);
      updateCustomizeFrame(table3);
      ensureUiSectionBackdrop([rowToggles, crudBar, table2, table3, table4, table5]);
    }
    syncComboScrollSpacer(
      !isBottomCollapsed && isShortView,
      [rowToggles, crudBar, table2, table3, table4, table5, qs('comboQuickInputLabel')],
      4
    );
  }

  function layoutHeaderActions() {
    if (!ui.comboView) return;
    if (qs('comboSearchShell')) return;
    const viewWidth = ui.comboView.clientWidth || ui.comboView.getBoundingClientRect().width || 0;
    if (!viewWidth) return;
    const marginRight = 10;
    const gap = 6;
    const getWidth = (el) => {
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      if (rect.width) return rect.width;
      const width = Number.parseFloat(el.style.width);
      return Number.isFinite(width) ? width : el.offsetWidth || 0;
    };
    const setLeft = (el, left) => {
      if (!el) return;
      const safe = Math.max(0, Math.round(left));
      el.style.left = `${safe}px`;
    };

    let right = viewWidth - marginRight;
    const exportWidth = getWidth(ui.exportBtn);
    if (ui.exportBtn) {
      right -= exportWidth;
      setLeft(ui.exportBtn, right);
      right -= gap;
    }
    const filterWidth = getWidth(ui.filterBtn);
    if (ui.filterBtn) {
      right -= filterWidth;
      setLeft(ui.filterBtn, right);
      right -= gap;
    }
    const searchBtnWidth = getWidth(ui.searchBtn);
    if (ui.searchBtn) {
      right -= searchBtnWidth;
      setLeft(ui.searchBtn, right);
      right -= gap;
    }
    const searchWidth = getWidth(ui.search);
    if (ui.search) {
      right -= searchWidth;
      setLeft(ui.search, right);
    }

    if (ui.importBtn && ui.exportBtn) {
      const exportLeft = Number.parseFloat(ui.exportBtn.style.left) || (viewWidth - marginRight - exportWidth);
      ui.importBtn.style.left = `${Math.max(0, Math.round(exportLeft))}px`;
    }
  }

  function ensureCustomizeFrame() {
    let frame = qs('comboCustomizeFrame');
    if (!frame && ui.comboView) {
      frame = document.createElement('div');
      frame.id = 'comboCustomizeFrame';
      frame.className = 'combo-customize-frame';
      ui.comboView.appendChild(frame);
    }
    return frame;
  }

  function updateCustomizeFrame(table3) {
    if (!ui.comboView || !table3) return;
    const viewRect = ui.comboView.getBoundingClientRect();
    const t3Rect = table3.getBoundingClientRect();
    const t3Left = t3Rect.left - viewRect.left + ui.comboView.scrollLeft;
    const t3Top = t3Rect.top - viewRect.top + ui.comboView.scrollTop;
    const frame = ensureCustomizeFrame();
    const pad = 2;
    frame.style.left = `${t3Left - pad}px`;
    frame.style.top = `${t3Top - pad}px`;
    frame.style.width = `${t3Rect.width + pad * 2}px`;
    frame.style.height = `${t3Rect.height + pad * 2}px`;
  }

  function adjustUiSectionWithinView(elements) {
    if (!ui.comboView || !elements || !elements.length) return;
    if (ui.comboView.dataset.shortView === '1') {
      ui.comboView.style.overflowY = 'auto';
      return;
    }
    const viewRect = ui.comboView.getBoundingClientRect();
    const viewBottom = viewRect.top + ui.comboView.clientHeight;
    const rects = elements
      .filter(Boolean)
      .map((el) => el.getBoundingClientRect())
      .filter((rect) => rect.width && rect.height);
    if (!rects.length) return;
    const maxBottom = Math.max(...rects.map((r) => r.bottom));
    if (maxBottom <= viewBottom) {
      ui.comboView.style.overflowY = 'hidden';
      return;
    }
    ui.comboView.style.overflowY = 'auto';
  }

  function ensureBottomSectionToggle() {
    if (!ui.comboView) return null;
    let btn = qs('comboBottomToggle');
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'comboBottomToggle';
      btn.type = 'button';
      btn.className = 'combo-bottom-toggle';
      btn.addEventListener('click', () => {
        state.bottomCollapsed = !state.bottomCollapsed;
        updateBottomToggleState(btn);
        if (state.bottomCollapsed) {
          const top = Number.parseFloat(btn.dataset.baseTop || '0') || 0;
          positionBottomToggle(btn, top, true);
        }
        layoutInputButtons();
      });
      ui.comboView.addEventListener('scroll', () => {
        if (state.bottomCollapsed) {
          const baseTop = Number.parseFloat(btn.dataset.baseTop || '0') || 0;
          positionBottomToggle(btn, baseTop, true);
        }
      });
      ui.comboView.appendChild(btn);
    }
    updateBottomToggleState(btn);
    return btn;
  }

  function updateBottomToggleState(btn) {
    if (!btn) return;
    const collapsed = !!state.bottomCollapsed;
    btn.textContent = collapsed
      ? (comboT('ui.bottom_open') || '開く▲')
      : (comboT('ui.bottom_close') || '閉じる▼');
    btn.title = collapsed
      ? (comboT('ui.bottom_open_title') || '下部セクションを表示')
      : (comboT('ui.bottom_close_title') || '下部セクションを隠す');
    btn.setAttribute('aria-label', btn.title);
    btn.dataset.state = collapsed ? 'collapsed' : 'expanded';
  }

  function positionBottomToggle(btn, top, collapsed) {
    if (!ui.comboView || !btn) return;
    const left = 8;
    if (collapsed) {
      const leftPos = 8;
      const footerEl = document.querySelector('.site-footer');
      const footerInset = footerEl ? (footerEl.offsetHeight || 0) : 0;
      if (btn.parentElement !== document.body) {
        document.body.appendChild(btn);
      }
      btn.style.display = '';
      btn.style.position = 'fixed';
      btn.style.left = `${Math.round(leftPos)}px`;
      btn.style.top = '';
      btn.style.bottom = `${Math.max(6, footerInset + 6)}px`;
      btn.style.right = '';
      btn.style.zIndex = '9999';
    } else {
      const topPos = Math.max(0, top);
      if (btn.parentElement !== ui.comboView) {
        ui.comboView.appendChild(btn);
      }
      btn.style.display = '';
      btn.style.position = 'absolute';
      btn.style.left = `${Math.round(left)}px`;
      btn.style.top = `${Math.round(topPos)}px`;
      btn.style.right = '';
      btn.style.bottom = '';
      btn.style.zIndex = '';
    }
    btn.dataset.baseTop = `${Math.round(top)}`;
  }

  function updateBottomSectionVisibility({
    collapsed,
    rowToggles,
    crudBar,
    table2,
    table3,
    table4,
    table5,
    quickLabel,
  }) {
    const hide = (el) => {
      if (!el) return;
      el.style.display = 'none';
    };
    const show = (el) => {
      if (!el) return;
      el.style.display = '';
    };
    const customizeFrame = qs('comboCustomizeFrame');
    const backdrop = qs('comboUiBackdrop');
    if (ui.comboView) {
      ui.comboView.classList.toggle('combo-bottom-collapsed', collapsed);
    }
    if (collapsed) {
      hide(rowToggles);
      hide(crudBar);
      hide(table2);
      hide(table3);
      hide(table4);
      hide(table5);
      hide(quickLabel);
      hide(customizeFrame);
      hide(backdrop);
      return;
    }
    show(rowToggles);
    show(crudBar);
    show(table2);
    show(table3);
    show(table4);
    show(table5);
    show(quickLabel);
    show(customizeFrame);
    show(backdrop);
  }

  function positionQuickInputLabel(table5) {
    if (!ui.comboView || !table5) return;
    let label = qs('comboQuickInputLabel');
    if (!label) {
      label = document.createElement('div');
      label.id = 'comboQuickInputLabel';
      label.className = 'combo-quick-label';
      label.textContent = comboT('ui.quick_input') || 'クイック入力';
      ui.comboView.appendChild(label);
    }
    const left = Number.parseFloat(table5.style.left) || table5.offsetLeft || 0;
    const top = Number.parseFloat(table5.style.top) || table5.offsetTop || 0;
    const width = table5.offsetWidth || table5.getBoundingClientRect().width || 0;
    const center = width ? (left + width / 2) : left;
    label.style.left = `${center}px`;
    label.style.transform = width ? 'translateX(-50%)' : '';
    label.style.top = `${Math.max(0, top - 18)}px`;
  }

  function ensureUiSectionBackdrop(elements) {
    if (!ui.comboView || !elements || !elements.length) return;
    const viewRect = ui.comboView.getBoundingClientRect();
    const rects = elements
      .filter(Boolean)
      .map((el) => el.getBoundingClientRect())
      .filter((rect) => rect.width && rect.height);
    if (!rects.length) return;
    const tableScroll = qs('comboTableScroll');
    const tableRect = tableScroll ? tableScroll.getBoundingClientRect() : null;
    const uiBottom = Math.max(...rects.map((r) => r.bottom)) - viewRect.top + ui.comboView.scrollTop;
    const tableBottom = tableRect ? tableRect.bottom - viewRect.top + ui.comboView.scrollTop : 0;
    const left = 0;
    const right = ui.comboView.clientWidth;
    const top = Math.max(0, tableBottom + 2);
    const bottom = Math.max(uiBottom, top + 20);

    let backdrop = qs('comboUiBackdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'comboUiBackdrop';
      backdrop.className = 'combo-ui-backdrop';
      ui.comboView.appendChild(backdrop);
    }
    backdrop.style.left = `${left}px`;
    backdrop.style.top = `${top}px`;
    backdrop.style.width = `${right - left}px`;
    backdrop.style.height = `${bottom - top}px`;
  }

  function syncComboScrollSpacer(enabled, elements, extraBottom = 0) {
    if (!ui.comboView) return;
    let spacer = qs('comboScrollSpacer');
    if (!spacer) {
      spacer = document.createElement('div');
      spacer.id = 'comboScrollSpacer';
      spacer.setAttribute('aria-hidden', 'true');
      spacer.style.width = '1px';
      spacer.style.opacity = '0';
      spacer.style.pointerEvents = 'none';
      ui.comboView.appendChild(spacer);
    }
    if (!enabled || !elements || !elements.length) {
      spacer.style.height = '0px';
      return;
    }
    const viewRect = ui.comboView.getBoundingClientRect();
    const bottoms = elements
      .filter(Boolean)
      .map((el) => el.getBoundingClientRect())
      .filter((rect) => rect.width || rect.height)
      .map((rect) => rect.bottom - viewRect.top + (ui.comboView.scrollTop || 0));
    const contentBottom = Math.max(0, ...bottoms);
    const targetHeight = Math.ceil(contentBottom + Math.max(0, extraBottom));
    spacer.style.height = `${targetHeight}px`;
  }

  function ensureFilterPanel() {
    const panel = qs('comboFilterPanel');
    if (!panel || panel.dataset.bound === 'true') return;
    panel.dataset.bound = 'true';
    const wrapper = qs('comboAdvancedFilters');
    const applyBtn = panel.querySelector('#comboFilterApply');
    const clearBtn = panel.querySelector('#comboFilterClear');
    const buildCheckboxGroup = (containerId, name, options) => {
      const container = panel.querySelector(`#${containerId}`);
      if (!container || container.dataset.built === 'true') return;
      container.dataset.built = 'true';
      options.forEach((opt) => {
        const label = document.createElement('label');
        label.className = 'checkbox-item';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.name = `comboFilter-${name}`;
        input.value = opt.value;
        const span = document.createElement('span');
        span.textContent = opt.label;
        label.appendChild(input);
        label.appendChild(span);
        container.appendChild(label);
      });
    };
    const ensureCommandScopeGroup = () => {
      const container = panel.querySelector('#comboFilterFieldSearchGroup');
      if (!container) return;
      const commandInput = container.querySelector('input[name="comboFilter-field"][value="command"]');
      if (!commandInput) return;
      const commandLabel = commandInput.closest('label.checkbox-item');
      if (!commandLabel) return;
      let scope = commandLabel.querySelector('.field-command-scope');
      if (!scope) {
        scope = document.createElement('div');
        scope.className = 'checkbox-group field-command-scope hidden';
        const items = [
          { value: 'first_hit', text: comboT('filter.command_first_hit') || 'First Hit' },
          { value: 'any', text: comboT('filter.command_any') || 'Any' },
        ];
        items.forEach((item) => {
          const label = document.createElement('label');
          label.className = 'checkbox-item';
          const input = document.createElement('input');
          input.type = 'checkbox';
          input.name = 'comboFilter-command_scope';
          input.value = item.value;
          const span = document.createElement('span');
          span.textContent = item.text;
          label.appendChild(input);
          label.appendChild(span);
          scope.appendChild(label);
        });
        commandLabel.appendChild(scope);
      }
      const scopeInputs = Array.from(scope.querySelectorAll('input[name="comboFilter-command_scope"]'));
      const sync = () => {
        const active = !!commandInput.checked;
        scope.classList.toggle('hidden', !active);
        scopeInputs.forEach((input) => {
          input.disabled = !active;
          if (!active) input.checked = false;
        });
        if (active && !scopeInputs.some((input) => input.checked)) {
          const anyInput = scopeInputs.find((input) => input.value === 'any');
          if (anyInput) anyInput.checked = true;
        }
      };
      commandInput.addEventListener('change', sync);
      scopeInputs.forEach((input) => {
        input.addEventListener('change', () => {
          if (input.checked && !commandInput.checked) commandInput.checked = true;
          sync();
        });
      });
      sync();
    };
    const populateGroups = () => {
      buildCheckboxGroup('comboFilterModeGroup', 'mode', [
        { value: 'classic', label: comboValueLabel('classic', 'Classic') },
        { value: 'modern', label: comboValueLabel('modern', 'Modern') },
        { value: 'both', label: comboValueLabel('both', '両方') },
      ]);
      buildCheckboxGroup('comboFilterFieldSearchGroup', 'field', [
        { value: 'command', label: comboT('rows.command') || 'コマンド' },
        { value: 'notes', label: comboT('rows.notes') || '備考' },
        { value: 'oki', label: comboT('filter.oki') || '重ね' },
      ]);
      buildCheckboxGroup('comboFilterPositionGroup', 'position', [
        { value: '地上', label: comboValueLabel('ground', '地上') },
        { value: '空中', label: comboValueLabel('air', '空中') },
        { value: '壁', label: comboValueLabel('wall', '壁') },
        { value: '逆壁', label: comboValueLabel('reverse_wall', '逆壁') },
        { value: '壁付近', label: comboValueLabel('near_wall', '壁付近') },
        { value: '端端', label: comboValueLabel('far_wall', '端端') },
      ]);
      buildCheckboxGroup('comboFilterDistanceGroup', 'distance', [
        { value: '-', label: '-' },
        { value: '密着', label: comboValueLabel('close', '密着') },
        { value: 'å…ˆ端', label: comboValueLabel('tip', 'å…ˆ端') },
      ]);
      buildCheckboxGroup('comboFilterCounterGroup', 'counter', [
        { value: 'C', label: 'C' },
        { value: 'PC', label: 'PC' },
      ]);
      buildCheckboxGroup('comboFilterBoGroup', 'bo', [
        { value: 'BO', label: 'BO' },
        { value: 'スタン', label: comboValueLabel('stun', 'スタン') },
      ]);
      buildCheckboxGroup('comboFilterVsGroup', 'vs', [
        { value: '', label: '-' },
        { value: 'デカキャラ以外', label: comboValueLabel('no_big', 'デカキャラ以外') },
        { value: 'デカキャラのみ', label: comboValueLabel('big_only', 'デカキャラのみ') },
        { value: 'ザンギエフ', label: comboValueLabel('zangief', 'ザンギエフ') },
      ]);
      buildCheckboxGroup('comboFilterInterruptGroup', 'interrupt', [
        { value: '不可', label: comboValueLabel('no', '不可') },
        { value: '可', label: comboValueLabel('yes', '可') },
      ]);
      buildCheckboxGroup('comboFilterSafeJumpGroup', 'safe_jump', [
        { value: '不可', label: comboValueLabel('no', '不可') },
        { value: '準', label: comboValueLabel('semi', '準') },
        { value: '後転可', label: comboValueLabel('safe_jump_backrise', '後転可') },
        { value: 'その場のみ', label: comboValueLabel('safe_jump_neutral_only', 'その場のみ') },
        { value: '後転可+その場めくり', label: comboValueLabel('safe_jump_backrise_crossup', '後転可+その場めくり') },
      ]);
      refreshSaFilterGroup(panel);
      refreshSpecialConditionFilterGroup(panel);
      const versionOptions = getGameVersionOptions()
        .filter((opt) => opt.value && opt.value !== '-');
      buildCheckboxGroup('comboFilterVersionGroup', 'version', versionOptions);
    };
    const readChecks = (name) =>
      Array.from(panel.querySelectorAll(`input[name=\"comboFilter-${name}\"]:checked`)).map((input) => input.value);
    const readRanges = () => {
      const ranges = {};
      panel.querySelectorAll('.range-row').forEach((row) => {
        const field = row.dataset.field;
        if (!field) return;
        const exact = row.querySelector('.range-exact')?.value || '';
        const min = row.querySelector('.range-min')?.value || '';
        const max = row.querySelector('.range-max')?.value || '';
        if (exact || min || max) ranges[field] = { exact, min, max };
      });
      return ranges;
    };
    populateGroups();
    ensureCommandScopeGroup();
    ensureRangeCategoryLayout(panel);
    if (applyBtn) {
      applyBtn.addEventListener('click', () => {
        state.filters.fieldQuery = panel.querySelector('#comboFilterFieldQuery')?.value || '';
        state.filters.fieldFields = readChecks('field');
        state.filters.command_scope = readChecks('command_scope');
        state.filters.mode = readChecks('mode');
        state.filters.position = readChecks('position');
        state.filters.distance = readChecks('distance');
        state.filters.counter = readChecks('counter');
        state.filters.bo = readChecks('bo');
        state.filters.vs = readChecks('vs');
        state.filters.interrupt = readChecks('interrupt');
        state.filters.sa = readChecks('sa');
        state.filters.special = readChecks('special');
        state.filters.version = readChecks('version');
        state.filters.safe_jump = readChecks('safe_jump');
        state.filters.ranges = readRanges();
        applyFilters();
        scrollComboTableToTop();
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        panel.querySelectorAll('input[type=\"checkbox\"]').forEach((input) => {
          input.checked = false;
        });
        const fieldQuery = panel.querySelector('#comboFilterFieldQuery');
        if (fieldQuery) fieldQuery.value = '';
        panel.querySelectorAll('.range-row .range-min, .range-row .range-max').forEach((input) => {
          input.value = '';
        });
        panel.querySelectorAll('.range-row .range-exact').forEach((input) => {
          input.value = '';
        });
        restorePreFilterComboOrder();
        state.filters.fieldQuery = '';
        state.filters.fieldFields = [];
        state.filters.headerField = '';
        state.filters.headerQuery = '';
        state.filters.headerValues = [];
        state.filters.headerNumeric = { field: '', op: '', v1: '', v2: '' };
        state.filters.command_scope = [];
        state.filters.mode = [];
        state.filters.position = [];
        state.filters.distance = [];
        state.filters.counter = [];
        state.filters.bo = [];
        state.filters.vs = [];
        state.filters.interrupt = [];
        state.filters.sa = [];
        state.filters.special = [];
        state.filters.version = [];
        state.filters.safe_jump = [];
        state.filters.ranges = {};
        applyFilters();
      });
    }
    panel.addEventListener('click', (ev) => {
      const guideTrigger = ev.target && ev.target.closest ? ev.target.closest('[data-tutorial-flow]') : null;
      if (guideTrigger) {
        const flow = guideTrigger.getAttribute('data-tutorial-flow') || '';
        const parsedStart = Number.parseInt(guideTrigger.getAttribute('data-tutorial-start') || '0', 10);
        if (typeof window.openTutorialOverlay === 'function') {
          ev.preventDefault();
          ev.stopPropagation();
          window.openTutorialOverlay({
            flow,
            startIndex: Number.isFinite(parsedStart) ? parsedStart : 0,
          });
          return;
        }
        // Fallback: allow the global delegated tutorial click handler to run.
        return;
      }
      ev.stopPropagation();
    });
    document.addEventListener('click', (ev) => {
      if (panel.classList.contains('hidden')) return;
      if (ui.filterBtn && ui.filterBtn.contains(ev.target)) return;
      if (ev.target && ev.target.closest && ev.target.closest('[data-tutorial-flow]')) return;
      panel.classList.add('hidden');
      if (wrapper) wrapper.removeAttribute('open');
    });
  }

  function toggleFilterPanel() {
    const panel = qs('comboFilterPanel');
    if (!panel) return;
    const wrapper = qs('comboAdvancedFilters');
    const shouldOpen = panel.classList.contains('hidden');
    panel.classList.toggle('hidden');
    if (wrapper) {
      if (shouldOpen) wrapper.setAttribute('open', '');
      else wrapper.removeAttribute('open');
    }
  }

  function handleTokenClick(ev) {
    const cell = ev.target.closest('#Table2 td[data-token], #Table4 td[data-token], #Table5 td[data-token]');
    if (!cell) return;
    if (cell.dataset.shortcutAdd === 'true') {
      const val = window.prompt('Add shortcut (e.g., 236 > 236):');
      if (!val) return;
      state.customShortcuts.push(val);
      saveCustomShortcuts();
      applyCustomShortcuts();
      return;
    }
    const token = cell.dataset.token || '';
    if (!token) return;
    appendToken(token, { forceEnd: true });
  }

  function appendToken(token, opts = {}) {
    if (!token) return;
    let target = state.activeCell;
    if (!target || target.dataset.field !== 'command') {
      const firstGroup = state.groups && state.groups[0];
      target = firstGroup && firstGroup.inputs ? firstGroup.inputs.command : null;
    }
    if (!target || target.dataset.field !== 'command') return;
    const insertText = hotkeyToCommandText(token);
    insertCommandText(target, insertText, opts);
    target.focus();
    if (target.id === 'comboDetailsCommandEdit') {
      target.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function insertCommandText(target, text, opts = {}) {
    if (opts.forceEnd) {
      target.textContent = (target.textContent || '') + text;
      const range = document.createRange();
      range.selectNodeContents(target);
      range.collapse(false);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
      return;
    }
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) {
      target.textContent = (target.textContent || '') + text;
      return;
    }
    const range = sel.getRangeAt(0);
    if (!target.contains(range.startContainer)) {
      target.textContent = (target.textContent || '') + text;
      return;
    }

    const insertText = text;

    range.deleteContents();
    const node = document.createTextNode(insertText);
    range.insertNode(node);
    range.setStartAfter(node);
    range.setEndAfter(node);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function isRangeAtEnd(target, range) {
    const probe = document.createRange();
    probe.selectNodeContents(target);
    probe.setEnd(range.endContainer, range.endOffset);
    return probe.toString().length === (target.textContent || '').length;
  }

  function hotkeyToCommandText(token) {
    const modern = state.controlMode === 'modern';
    const modernMap = {
      y: 'L',
      u: 'M',
      i: 'H',
      LP: 'L',
      MP: 'M',
      HP: 'H',
      LK: 'SP',
      MK: 'Auto ',
      SP: 'SP',
      Auto: 'Auto ',
      AUTO: 'Auto ',
    };
    if (modern && Object.prototype.hasOwnProperty.call(modernMap, token)) {
      return modernMap[token];
    }
    const map = {
      q: localizeCommandForDisplay('4(タメ)', getComboLang()),
      w: localizeCommandForDisplay('2(タメ)', getComboLang()),
      e: '360',
      y: 'LP',
      u: 'MP',
      i: 'HP',
      o: 'P',
      h: 'LK',
      j: 'MK',
      k: 'HK',
      l: 'K',
      a: 'Any ',
      t: `${localizeCommandForDisplay('投げ', getComboLang())}`,
      J: 'Jump ',
      H: 'Hold ',
      O: ' or ',
      '-': ' - ',
      '>': ' > ',
      '<': ' >> ',
      D: ' [] ',
      F: 'F',
      G: 'Hit',
    };
    return map[token] || token;
  }

  function syncCommandButtons(row, sourceField) {
    if (state.syncing) return;
    const group = getVisibleGroupForCombo(row);
    if (!group) return;
    const combo = state.combos[row] || defaultCombo();
    state.syncing = true;
    if (sourceField === 'command') {
      const value = combo.command || '';
      combo.buttons = value;
      const buttonsInput = group.inputs.buttons;
      if (buttonsInput) renderButtonsInput(buttonsInput, value);
    }
    state.syncing = false;
  }

  function createButtonTokenNode(token) {
    if (!token) return null;
    const icon = getButtonIcon(token);
    const span = document.createElement('span');
    span.className = 'btn-token';
    span.dataset.token = token;
    if (icon) {
      span.dataset.icon = icon.src;
      span.innerHTML = `<img alt="" src="${icon.src}"><span class="btn-token-text">${token}</span>`;
    } else {
      span.textContent = token;
      span.classList.add('btn-token-fallback');
    }
    return span;
  }

  function insertButtonToken(target, token) {
    if (!target) return;
    const span = createButtonTokenNode(token);
    if (!span) return;
    target.appendChild(span);
  }

  const BUTTON_HTML_CACHE = new Map();
  const BUTTON_HTML_CACHE_KEY = 'lm_btn_html_cache_v5';
  const BUTTON_HTML_CACHE_LEGACY_KEYS = ['lm_btn_html_cache_v2', 'lm_btn_html_cache_v3', 'lm_btn_html_cache_v4'];
  const BUTTON_HTML_CACHE_LIMIT = 500;
  let buttonHtmlCacheLoaded = false;
  let buttonHtmlCacheTimer = null;

  function loadButtonHtmlCache() {
    if (buttonHtmlCacheLoaded) return;
    buttonHtmlCacheLoaded = true;
    try {
      BUTTON_HTML_CACHE_LEGACY_KEYS.forEach((legacyKey) => {
        try { localStorage.removeItem(legacyKey); } catch { }
      });
      const raw = localStorage.getItem(BUTTON_HTML_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      parsed.forEach((entry) => {
        if (!Array.isArray(entry) || entry.length < 2) return;
        const key = String(entry[0] || '');
        const html = String(entry[1] || '');
        if (!key || !html) return;
        if (BUTTON_HTML_CACHE.size >= BUTTON_HTML_CACHE_LIMIT) return;
        BUTTON_HTML_CACHE.set(key, html);
      });
    } catch { }
  }

  function scheduleButtonHtmlCacheSave() {
    if (buttonHtmlCacheTimer != null) return;
    buttonHtmlCacheTimer = window.setTimeout(() => {
      buttonHtmlCacheTimer = null;
      try {
        const payload = JSON.stringify(Array.from(BUTTON_HTML_CACHE.entries()));
        localStorage.setItem(BUTTON_HTML_CACHE_KEY, payload);
      } catch { }
    }, 250);
  }

  function getCachedButtonHtml(raw) {
    loadButtonHtmlCache();
    if (!BUTTON_HTML_CACHE.has(raw)) return '';
    const html = BUTTON_HTML_CACHE.get(raw);
    BUTTON_HTML_CACHE.delete(raw);
    BUTTON_HTML_CACHE.set(raw, html);
    return html || '';
  }

  function cacheButtonHtml(raw, html) {
    const key = String(raw || '');
    const value = String(html || '');
    if (!key || !value) return;
    loadButtonHtmlCache();
    if (BUTTON_HTML_CACHE.has(key)) BUTTON_HTML_CACHE.delete(key);
    BUTTON_HTML_CACHE.set(key, value);
    while (BUTTON_HTML_CACHE.size > BUTTON_HTML_CACHE_LIMIT) {
      const oldest = BUTTON_HTML_CACHE.keys().next();
      if (oldest.done) break;
      BUTTON_HTML_CACHE.delete(oldest.value);
    }
    scheduleButtonHtmlCacheSave();
  }

  function renderButtonsInput(target, value) {
    if (!target) return;
    const rawValue = String(value || '');
    if (target.dataset.renderedValue === rawValue) return;
    target.dataset.renderedValue = rawValue;
    if (!rawValue) {
      target.textContent = '';
      return;
    }
    // Avoid stale cached plain-text fallback for Any/ANY tokens.
    const disableCache = /(?:^|\s|>|\+|-|,|\/)ANY(?:\s|$|>|\+|-|,|\/)/i.test(rawValue);
    const cachedHtml = disableCache ? '' : getCachedButtonHtml(rawValue);
    if (cachedHtml) {
      target.innerHTML = cachedHtml;
      applyButtonFieldIconSizeOverrides(target);
      return;
    }
    target.innerHTML = '';
    const tokens = parseButtonsValue(rawValue);
    if (!tokens.length && rawValue) {
      target.textContent = rawValue;
      return;
    }
    const fragment = document.createDocumentFragment();
    tokens.forEach((token) => {
      const node = createButtonTokenNode(token);
      if (node) fragment.appendChild(node);
    });
    target.appendChild(fragment);
    if (tokens.length && !disableCache) cacheButtonHtml(rawValue, target.innerHTML);
    applyButtonFieldIconSizeOverrides(target);
  }

  function normalizeButtonTokenForSize(token) {
    const raw = String(token || '').trim();
    if (!raw) return '';
    const holdMatch = raw.match(/^hold\s*([23])$/i);
    if (holdMatch) return `Hold${holdMatch[1]}`;
    return raw;
  }

  function applyButtonFieldIconSizeOverrides(target) {
    if (!target || !target.matches || !target.matches('.cmd-input[data-field="buttons"]')) return;
    const tokenNodes = target.querySelectorAll('.btn-token');
    tokenNodes.forEach((node) => {
      const img = node.querySelector('img');
      if (!img) return;
      const normalized = normalizeButtonTokenForSize(node.dataset.token || '');
      const upper = normalized.toUpperCase();
      const size = BUTTON_ICON_SIZE_MAP[normalized]
        || BUTTON_ICON_SIZE_MAP[upper]
        || BUTTON_ICON_SIZE_MAP[normalized.toLowerCase()]
        || null;
      if (size && Number.isFinite(size.w) && Number.isFinite(size.h)) {
        img.style.width = `${Number(size.w)}px`;
        img.style.height = `${Number(size.h)}px`;
      } else {
        img.style.removeProperty('width');
        img.style.removeProperty('height');
      }
    });
  }

  function getButtonTokens(target, fallbackValue) {
    if (target) {
      const tokens = Array.from(target.querySelectorAll('.btn-token'))
        .map((el) => el.dataset.token)
        .filter(Boolean);
      if (tokens.length) return tokens;
      const raw = (target.textContent || '').trim();
      if (raw) return parseButtonsValue(raw);
    }
    return parseButtonsValue(fallbackValue || '');
  }

  function displayLabelForToken(token) {
    const rawToken = String(token || '');
    const trimmedToken = rawToken.trim();
    const holdMatch = trimmedToken.match(/^hold\s*([23])$/i);
    if (holdMatch) return `Hold${holdMatch[1]}`;
    if (typeof token === 'string' && /^\[\s*\]$/.test(trimmedToken)) {
      return '[ ]';
    }
    if (typeof token === 'string' && /^\[\d+F?\]$/i.test(trimmedToken)) {
      return trimmedToken;
    }
    if (typeof token === 'string' && /^\[\s*\d+\s*(?:H|HIT|HITS|ヒット|段)\s*\]$/i.test(trimmedToken)) {
      return normalizeBracketHitTokenLabel(trimmedToken);
    }
    const map = {
      q: localizeCommandForDisplay('4(タメ)', getComboLang()),
      w: localizeCommandForDisplay('2(タメ)', getComboLang()),
      e: '360',
      y: 'LP',
      u: 'MP',
      i: 'HP',
      o: 'P',
      h: 'LK',
      j: 'MK',
      k: 'HK',
      l: 'K',
      A: 'Auto ',
      S: 'SP',
      I: 'DI',
      R: 'DR',
      C: 'CR',
      B: 'B',
      t: localizeCommandForDisplay('投げ', getComboLang()),
      J: 'Jump ',
      H: 'Hold ',
      O: 'or',
      a: 'Any',
      '-': ' - ',
      '<': ' >> ',
      '>': ' > ',
      D: ' [] ',
      F: 'F',
      G: 'Hit',
    };
    return map[trimmedToken] || map[rawToken] || trimmedToken || rawToken;
  }

  function normalizeKeyLabel(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/\s+/g, '');
  }

  function findHotkeyForLabel(label, map) {
    if (!map) return '';
    const raw = String(label || '');
    if (!raw) return '';
    const target = normalizeKeyLabel(raw);
    const targetCanonical = normalizeKeyLabel(canonicalizeCommandForStorage(raw));
    if (!target && !targetCanonical) return '';
    const key = Object.keys(map).find((mapKey) => {
      const keyNorm = normalizeKeyLabel(mapKey);
      if (keyNorm === target || keyNorm === targetCanonical) return true;
      const keyCanonical = normalizeKeyLabel(canonicalizeCommandForStorage(mapKey));
      return keyCanonical === target || keyCanonical === targetCanonical;
    });
    return key ? map[key] : '';
  }

  function getDefaultHotkeyForToken(device, mode, token) {
    const resolvedDevice = resolveKeymapDevice(device || 'keyboard');
    const defaults = DEFAULT_KEYMAPS[resolvedDevice] || {};
    const modeKey = mode === 'modern' ? 'modern' : 'classic';
    const defaultMap = defaults[modeKey] || {};
    const raw = String(token || '').trim();
    if (!raw) return '';
    const upper = raw.toUpperCase();
    const keys = [raw];
    if (upper === 'AUTO') keys.push('Auto');
    if (upper === 'OR' || upper === 'O') keys.push(' or ', 'or');
    if (upper === 'JUMP' || upper === 'J') keys.push(' Jump ', 'jump');
    if (upper === 'HOLD' || upper === 'H') keys.push(' Hold ', 'hold');
    if (upper === 'ANY' || upper === 'A') keys.push(' Any ', 'any');
    if (upper === 'THROW' || raw === '投げ' || upper === 'T') keys.push(' 投げ ', '投げ', 'Throw');
    if (raw === '>') keys.push(' > ');
    if (raw === '>>') keys.push(' >> ');
    if (raw === '-') keys.push(' - ');
    if (raw === '[]') keys.push(' [] ');
    if (upper === 'BOMB' || upper === 'B') keys.push('BOMB', 'Bomb', ' bomb ');
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(defaultMap, key)) {
        const value = String(defaultMap[key] || '').trim();
        if (value) return value;
      }
    }
    return '';
  }

  function findHotkeyForToken(token, map, device = '') {
    if (!map) return '';
    const raw = String(token || '').trim();
    if (!raw) return '';
    const upper = raw.toUpperCase();
    const readMappedHotkey = (mapKey, fallbackToken = mapKey) => {
      if (!Object.prototype.hasOwnProperty.call(map, mapKey)) return '';
      const assigned = String(map[mapKey] || '').trim();
      if (!assigned || isPlaceholderHotkeyValue(fallbackToken, assigned)) {
        return getDefaultHotkeyForToken(device, state.controlMode, fallbackToken);
      }
      return assigned;
    };
    if (upper === 'SP') {
      return readMappedHotkey('SP', 'SP') || getDefaultHotkeyForToken(device, state.controlMode, 'SP');
    }
    if (upper === 'AUTO') {
      const auto = readMappedHotkey('Auto', 'Auto') || readMappedHotkey('AUTO', 'Auto');
      if (auto) return auto;
      return getDefaultHotkeyForToken(device, state.controlMode, 'Auto');
    }
    if (upper === 'DI' || upper === 'DR' || upper === 'CR' || upper === 'DP') {
      if (Object.prototype.hasOwnProperty.call(map, raw)) {
        const assigned = String(map[raw] || '').trim();
        if (assigned) return assigned;
      }
      const fallback = getDefaultHotkeyForToken(device, state.controlMode, raw);
      if (fallback) return fallback;
    }
    if (upper === 'OR') {
      const fallback = getDefaultHotkeyForToken(device, state.controlMode, 'or');
      if (fallback) return fallback;
    }
    if (upper === 'JUMP') {
      const fallback = getDefaultHotkeyForToken(device, state.controlMode, 'Jump');
      if (fallback) return fallback;
    }
    if (upper === 'HOLD') {
      const fallback = getDefaultHotkeyForToken(device, state.controlMode, 'Hold');
      if (fallback) return fallback;
    }
    if (upper === 'ANY') {
      const fallback = getDefaultHotkeyForToken(device, state.controlMode, 'Any');
      if (fallback) return fallback;
    }
    if (upper === 'BOMB' || upper === 'B') {
      const fallback = getDefaultHotkeyForToken(device, state.controlMode, 'BOMB');
      if (fallback) return fallback;
    }
    if (raw === '投げ') {
      const fallback = getDefaultHotkeyForToken(device, state.controlMode, '投げ');
      if (fallback) return fallback;
    }
    if (raw === '>' || raw === '>>' || raw === '-' || raw === '[]') {
      const fallback = getDefaultHotkeyForToken(device, state.controlMode, raw);
      if (fallback) return fallback;
    }
    if (Object.prototype.hasOwnProperty.call(map, raw)) {
      const assigned = readMappedHotkey(raw, raw);
      if (assigned) return assigned;
      return '';
    }
    if (Object.prototype.hasOwnProperty.call(map, upper)) {
      const assigned = readMappedHotkey(upper, upper);
      if (assigned) return assigned;
      return '';
    }
    const candidateKeys = [raw];
    if (upper === 'AUTO') candidateKeys.push('Auto');
    if (upper === 'O' || upper === 'OR') candidateKeys.push(' or ', 'or');
    if (upper === 'J' || upper === 'JUMP') candidateKeys.push(' Jump ', 'jump');
    if (upper === 'H' || upper === 'HOLD') candidateKeys.push(' Hold ', 'hold');
    if (upper === 'A' || upper === 'ANY') candidateKeys.push(' Any ', 'any');
    if (upper === 'B' || upper === 'BOMB') candidateKeys.push('BOMB', 'Bomb', ' bomb ');
    if (upper === 'T' || raw === '投げ' || upper === 'THROW') candidateKeys.push(' 投げ ', '投げ', 'Throw');
    if (raw === '>') candidateKeys.push(' > ');
    if (raw === '>>') candidateKeys.push(' >> ');
    if (raw === '-') candidateKeys.push(' - ');
    if (raw === '[]') candidateKeys.push(' [] ');
    const wanted = new Set(candidateKeys.map((key) => normalizeKeyLabel(key)).filter(Boolean));
    if (!wanted.size) return '';
    const mapKey = Object.keys(map).find((key) => wanted.has(normalizeKeyLabel(key)));
    if (mapKey) {
      const assigned = readMappedHotkey(mapKey, mapKey);
      if (assigned) return assigned;
    }
    return '';
  }

  function resolveTokenFromHotkey(hotkey, map) {
    const target = normalizeKeyLabel(hotkey);
    if (!target || !map) return '';
    const matches = Object.keys(map).filter((key) => normalizeKeyLabel(map[key]) === target);
    if (!matches.length) return '';
    const preferred = matches.find((key) => !/^\d+$/.test(String(key || '').trim()));
    return preferred || matches[0] || '';
  }

  function tokensToCommandString(tokens) {
    return (tokens || []).map((token) => displayLabelForToken(token)).join('');
  }


  function displayLabelForIcon(src) {
    if (!src) return '';
    const name = String(src).split('/').pop();
    return BUTTON_ICON_LABEL_MAP[name] || '';
  }

  function buttonsToCommandString(target, fallbackValue) {
    if (target) {
      const tokens = Array.from(target.querySelectorAll('.btn-token'));
      if (tokens.length) {
        return tokens
          .map((el) => {
            const img = el.querySelector('img');
            const labelFromIcon = img ? displayLabelForIcon(img.src) : '';
            if (labelFromIcon) return labelFromIcon;
            return displayLabelForToken(el.dataset.token || '');
          })
          .join('');
      }
    }
    const tokens = getButtonTokens(null, fallbackValue);
    return tokensToCommandString(tokens);
  }

  function getButtonsValue(target) {
    if (!target) return '';
    const tokens = Array.from(target.querySelectorAll('.btn-token'))
      .map((el) => el.dataset.token)
      .filter(Boolean);
    if (tokens.length) return tokens.join('');
    return (target.textContent || '').trim();
  }

  const BUTTON_PARSE_CACHE = new Map();
  const BUTTON_PARSE_CACHE_LIMIT = 1200;

  function getCachedButtonTokens(raw) {
    if (!BUTTON_PARSE_CACHE.has(raw)) return null;
    const hit = BUTTON_PARSE_CACHE.get(raw);
    // refresh recency in insertion-order Map
    BUTTON_PARSE_CACHE.delete(raw);
    BUTTON_PARSE_CACHE.set(raw, hit);
    return Array.isArray(hit) ? hit.slice() : null;
  }

  function cacheButtonTokens(raw, tokens) {
    if (BUTTON_PARSE_CACHE.size >= BUTTON_PARSE_CACHE_LIMIT) {
      const oldest = BUTTON_PARSE_CACHE.keys().next();
      if (!oldest.done) BUTTON_PARSE_CACHE.delete(oldest.value);
    }
    BUTTON_PARSE_CACHE.set(raw, Array.isArray(tokens) ? tokens.slice() : []);
  }

  function parseButtonsValue(value) {
    const raw = String(value || '').trim();
    if (!raw) return [];
    const cached = getCachedButtonTokens(raw);
    if (cached && !/[,+xX×+]/.test(raw)) return cached;

    const tokens = [];
    const source = raw;
    const tokenRegex = /(>>|>|-|360|\[\s*\]|\[\d+F?\]|\[\s*\d+\s*(?:H|HIT|HITS|ヒット|段)\s*\]|投げ|4\(タメ\)|2\(タメ\)|[0-9]|(?<![A-Za-z])(LP|MP|HP|LK|MK|HK|PP|KK|SP|DP|DI|DR|CR|Auto|Any|Bomb|Jump|Hold(?:\s*[23]|[23])?|or|xx|[LMH]{2,3}|L|M|H|P|K)(?![A-Za-z]))/gi;
    const appendUnknownChunk = (chunk) => {
      const text = String(chunk || '');
      if (!text.trim()) return;
      text
        .split(/\s+/)
        .map((part) => part.trim())
        .filter(Boolean)
        .forEach((part) => tokens.push(part));
    };
    let cursor = 0;
    let match;
    while ((match = tokenRegex.exec(source)) !== null) {
      if (match.index > cursor) {
        appendUnknownChunk(source.slice(cursor, match.index));
      }
      const rawToken = String(match[0] || '');
      let token = rawToken;
      if (/^\[\s*\]$/.test(token)) token = '[]';
      const upperToken = String(token || '').toUpperCase();
      const compactUpperToken = upperToken.replace(/\s+/g, '');
      if (upperToken === 'PP') {
        tokens.push('P', 'P');
      } else if (upperToken === 'KK') {
        tokens.push('K', 'K');
      } else if (compactUpperToken === 'HOLD2') {
        tokens.push('Hold2');
      } else if (compactUpperToken === 'HOLD3') {
        tokens.push('Hold3');
      } else if (/^[LMH]{2,3}$/.test(upperToken)) {
        upperToken.split('').forEach((part) => tokens.push(part));
      } else {
        tokens.push(token);
      }
      cursor = match.index + rawToken.length;
    }
    if (cursor < source.length) {
      appendUnknownChunk(source.slice(cursor));
    }
    if (tokens.length) {
      cacheButtonTokens(raw, tokens);
      return tokens;
    }

    const fallback = raw.split(/\s+/).filter(Boolean);
    cacheButtonTokens(raw, fallback);
    return fallback;
  }

  function collectPreviewSyntaxUnknowns(raw, canonical) {
    const out = [];
    const seen = new Set();
    const push = (value) => {
      const token = String(value || '').trim();
      if (!token) return;
      const key = token.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(token);
    };
    const rawText = String(raw || '');
    const canonicalText = String(canonical || '');
    if (/\bxx\b/i.test(rawText) || /\bxx\b/i.test(canonicalText)) push('xx');
    if (/\+/.test(rawText) || /\+/.test(canonicalText)) push('+');
    if (/\bplus\b/i.test(rawText)) push('plus');
    const bracketPattern = /(\([^()]+\)|\[[^\[\]]+\])/g;
    const scanBracketed = (text) => {
      String(text || '').replace(bracketPattern, (full) => {
        const token = String(full || '').trim();
        // Keep special unknown bracketed notes (e.g. "(bloom)") visible as-is.
        // Skip canonical delay token [].
        if (token && token !== '[]' && !isSupportedBracketMetaToken(token)) push(token);
        return full;
      });
    };
    scanBracketed(rawText);
    scanBracketed(canonicalText);
    return out;
  }

  function collectButtonParseUnknowns(text) {
    const out = [];
    const seen = new Set();
    parseButtonsValue(text).forEach((token) => {
      const term = String(token || '').trim();
      if (!term) return;
      if (getButtonIcon(term)) return;
      if (isSupportedBracketMetaToken(term)) return;
      if (/^[,;:]+$/.test(term)) return;
      const key = term.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(term);
    });
    return out;
  }

  function isPreviewSyntaxUnknownToken(value) {
    const token = String(value || '').trim();
    if (!token) return false;
    if (/^xx$/i.test(token)) return true;
    if (/^\+$/.test(token)) return true;
    if (/^plus$/i.test(token)) return true;
    if (/^[(){}\[\]()[]{}]+$/.test(token)) return true;
    if (/[(){}\[\]()[]{}]/.test(token) && !/^\([^()]+\)$/.test(token) && !/^\[[^\[\]]+\]$/.test(token)) return true;
    if (/^\([^()]+\)$/.test(token)) return true;
    if (isSupportedBracketMetaToken(token)) return false;
    if (/^\[[^\[\]]+\]$/.test(token) && token !== '[]') return true;
    return false;
  }

  function hasStandaloneUnknownTerm(text, term) {
    const source = String(text || '');
    const token = String(term || '').trim();
    if (!source || !token) return false;
    const escaped = escapeForRegex(token);
    if (!escaped) return false;
    const re = new RegExp(escaped, 'ig');
    let match = re.exec(source);
    while (match) {
      const start = Number(match.index);
      const end = start + String(match[0] || '').length;
      const prev = start > 0 ? source.charAt(start - 1) : '';
      const next = end < source.length ? source.charAt(end) : '';
      const tokenBoundary = !/[A-Za-z0-9_]/.test(prev) && !/[A-Za-z0-9_]/.test(next);
      const wrapped = (prev === '(' && next === ')') || (prev === '[' && next === ']');
      if (tokenBoundary && !wrapped) return true;
      match = re.exec(source);
    }
    return false;
  }

  function dedupeBracketUnknownTerms(terms, raw, canonical) {
    const source = Array.isArray(terms) ? terms : [];
    let out = source.slice();
    const hasExplicitBracketToken = out.some((item) => {
      const value = String(item || '').trim();
      return /^\([^()]+\)$/.test(value) || (/^\[[^\[\]]+\]$/.test(value) && value !== '[]');
    });
    if (hasExplicitBracketToken) {
      // Prefer full bracket tokens (e.g. "(2F)") and drop parser fragments ("(", "F)").
      out = out.filter((item) => {
        const value = String(item || '').trim();
        if (!value) return false;
        if (/^\([^()]+\)$/.test(value)) return true;
        if (/^\[[^\[\]]+\]$/.test(value) && value !== '[]') return true;
        if (/[()\[\]]/.test(value)) return false;
        return true;
      });
    }
    const lowerSet = new Set(out.map((item) => String(item || '').trim().toLowerCase()).filter(Boolean));
    const remove = new Set();
    out.forEach((item) => {
      const value = String(item || '').trim();
      if (!value) return;
      const round = value.match(/^\(([^()]+)\)$/);
      const square = value.match(/^\[([^\[\]]+)\]$/);
      const core = round ? String(round[1] || '').trim() : square ? String(square[1] || '').trim() : '';
      if (!core) return;
      const coreKey = core.toLowerCase();
      if (!lowerSet.has(coreKey)) return;
      const explicitStandalone = hasStandaloneUnknownTerm(raw, core) || hasStandaloneUnknownTerm(canonical, core);
      if (!explicitStandalone) remove.add(coreKey);
    });
    if (!remove.size) return out;
    return out.filter((item) => !remove.has(String(item || '').trim().toLowerCase()));
  }

  const BUTTON_ICON_MAP = {
    '7': 'assets/images/icons/key-ul.png',
    '8': 'assets/images/icons/key-u.png',
    '9': 'assets/images/icons/key-ur.png',
    '4': 'assets/images/icons/key-l.png',
    '5': 'assets/images/icons/key-nutral.png',
    '6': 'assets/images/icons/key-r.png',
    '1': 'assets/images/icons/key-dl.png',
    '2': 'assets/images/icons/key-d.png',
    '3': 'assets/images/icons/key-dr.png',
    '4(タメ)': 'assets/images/icons/key-lc.png',
    '2(タメ)': 'assets/images/icons/key-dc.png',
    '360': 'assets/images/icons/key-circle.png',
    '[]': 'assets/images/icons/delay.png',
    'F': 'assets/images/icons/f.png',
    'G': 'assets/images/icons/hit.png',
    'Hit': 'assets/images/icons/hit.png',
    '-': 'assets/images/icons/arrow_3.png',
    '>': 'assets/images/icons/arrow_single.png',
    '>>': 'assets/images/icons/arrow_double.png',
    'Jump': 'assets/images/icons/jump.png',
    'Hold': 'assets/images/icons/key-barrage.png',
    'Hold2': 'assets/images/icons/key-barrage2.png',
    'Hold3': 'assets/images/icons/key-barrage3.png',
    'DP': 'assets/images/icons/modern_dp.png',
    'DI': 'assets/images/icons/modern_dl.png',
    'DR': 'assets/images/icons/modern_dr.png',
    'CR': 'assets/images/icons/modern_cr.png',
    'Bomb': 'assets/images/icons/bomb.png',
    'BOMB': 'assets/images/icons/bomb.png',
    'or': 'assets/images/icons/key-or.png',
    '投げ': 'assets/images/icons/icon_throw.png',
    'Any': 'assets/images/icons/key-all.png',
    'ANY': 'assets/images/icons/key-all.png',
    'any': 'assets/images/icons/key-all.png',
    'LP': 'assets/images/icons/icon_punch_l.png',
    'MP': 'assets/images/icons/icon_punch_m.png',
    'HP': 'assets/images/icons/icon_punch_h.png',
    'P': 'assets/images/icons/icon_punch.png',
    'L': 'assets/images/icons/modern_l.png',
    'M': 'assets/images/icons/modern_m.png',
    'H': 'assets/images/icons/modern_h.png',
    'LK': 'assets/images/icons/icon_kick_l.png',
    'MK': 'assets/images/icons/icon_kick_m.png',
    'HK': 'assets/images/icons/icon_kick_h.png',
    'K': 'assets/images/icons/icon_kick.png',
    'SP': 'assets/images/icons/modern_sp.png',
    'Auto': 'assets/images/icons/modern_auto.png',
    'AUTO': 'assets/images/icons/modern_auto.png',
  };
  const BUTTON_ICON_SIZE_MAP = {
    Hold2: { w: 40.5, h: 18 },
    Hold3: { w: 40.5, h: 18 },
  };

  const BUTTON_ICON_LABEL_MAP = {
    'key-lc.png': '4(タメ)',
    'key-dc.png': '2(タメ)',
    'key-circle.png': '360',
    'delay.png': '[]',
    'f.png': 'F',
    'hit.png': 'Hit',
    'key-ul.png': '7',
    'key-u.png': '8',
    'key-ur.png': '9',
    'key-l.png': '4',
    'key-nutral.png': '5',
    'key-r.png': '6',
    'key-dl.png': '1',
    'key-d.png': '2',
    'key-dr.png': '3',
    'arrow_single.png': '>',
    'arrow_double.png': '>>',
    'arrow_3.png': '-',
    'jump.png': 'Jump',
    'key-barrage.png': 'Hold',
    'key-barrage2.png': 'Hold2',
    'key-barrage3.png': 'Hold3',
    'key-or.png': 'or',
    'icon_throw.png': '投げ',
    'key-all.png': 'Any',
    'icon_punch_l.png': 'LP',
    'icon_punch_m.png': 'MP',
    'icon_punch_h.png': 'HP',
    'icon_kick_l.png': 'LK',
    'icon_kick_m.png': 'MK',
    'icon_kick_h.png': 'HK',
    'icon_punch.png': 'P',
    'icon_kick.png': 'K',
    'modern_auto.png': 'Auto',
    'modern_l.png': 'L',
    'modern_m.png': 'M',
    'modern_h.png': 'H',
    'modern_sp.png': 'SP',
    'modern_dp.png': 'DP',
    'modern_dl.png': 'DI',
    'modern_dr.png': 'DR',
    'modern_cr.png': 'CR',
    'bomb.png': 'BOMB',
  };

  function getButtonIcon(token) {
    const raw = String(token || '').trim();
    const holdMatch = raw.match(/^hold\s*([23])$/i);
    const normalized = holdMatch ? `Hold${holdMatch[1]}` : raw;
    const src = BUTTON_ICON_MAP[normalized]
      || BUTTON_ICON_MAP[String(normalized).toUpperCase()]
      || BUTTON_ICON_MAP[String(normalized).toLowerCase()];
    if (!src) return null;
    const upper = String(normalized).toUpperCase();
    const size = BUTTON_ICON_SIZE_MAP[normalized]
      || BUTTON_ICON_SIZE_MAP[upper]
      || BUTTON_ICON_SIZE_MAP[String(normalized).toLowerCase()]
      || null;
    if (size && Number.isFinite(size.w) && Number.isFinite(size.h)) {
      return { src, w: size.w, h: size.h };
    }
    return { src };
  }

  function handleKeymapInput(ev) {
    const focused = document.activeElement;
    if (focused && focused.id === 'comboDetailsCommandEdit' && focused.dataset.field === 'command') {
      if (state.activeCell !== focused) setActiveCell(focused);
    }
    const target = state.activeCell;
    if (!target || target.dataset.field !== 'command') return;
    if (!focused || focused !== target) return;
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const token = keyEventToToken(ev);
    if (!token) return;
    ev.preventDefault();
    appendToken(token);
  }

  function keyEventToToken(ev) {
    if (!state.keymaps) loadKeymaps();
    const map = getActiveKeymap('keyboard', state.controlMode);
    const rawKey = ev.key || '';
    const exact = Object.keys(map).find((token) => (map[token] || '') === rawKey);
    if (exact) return exact;
    if (!/^[A-Za-z]$/.test(rawKey)) {
      const key = rawKey.toLowerCase();
      const direct = Object.keys(map).find((token) => {
        const hotkey = String(map[token] || '');
        if (!hotkey) return false;
        return hotkey.toLowerCase() === key;
      });
      if (direct) return direct;
    }
    if (/^[0-9]$/.test(ev.key)) return ev.key;
    if (ev.code && ev.code.startsWith('Numpad')) {
      const digit = ev.code.replace('Numpad', '');
      if (/^[0-9]$/.test(digit)) return digit;
      if (digit === 'Add') return '+';
      if (digit === 'Decimal') return '.';
      if (digit === 'Subtract') return '-';
    }
    return null;
  }

  function keyEventToHotkeyString(ev) {
    const key = String(ev.key || '');
    if (!key) return '';
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(key)) return '';

    // Preserve literal plain-key bindings (including uppercase) instead of
    // encoding them as Shift+key.
    if (!ev.ctrlKey && !ev.altKey && !ev.metaKey && key.length === 1) {
      return key;
    }

    const normalizeBaseKey = (raw) => {
      if (!raw) return '';
      if (raw === ' ') return 'Space';
      if (raw === 'Escape') return 'Esc';
      if (raw === 'ArrowUp') return 'Up';
      if (raw === 'ArrowDown') return 'Down';
      if (raw === 'ArrowLeft') return 'Left';
      if (raw === 'ArrowRight') return 'Right';
      if (raw.length === 1 && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
        return raw.toLowerCase();
      }
      return raw;
    };

    const parts = [];
    if (ev.ctrlKey) parts.push('Ctrl');
    if (ev.altKey) parts.push('Alt');
    if (ev.metaKey) parts.push('Meta');
    if (ev.shiftKey) parts.push('Shift');

    const base = normalizeBaseKey(key);
    if (!base) return '';
    parts.push(base);
    return parts.join('+');
  }

  function matchesComboMode(combo, mode) {
    const targetMode = mode === 'modern' ? 'modern' : 'classic';
    const comboMode = getComboModeForMatch(combo);
    if (!comboMode || comboMode === '両方') return true;
    return comboMode === targetMode;
  }

  function filterCombosByMode(combos, modeScope) {
    if (!Array.isArray(combos)) return [];
    if (modeScope !== 'current') return combos.slice();
    const mode = state.controlMode || 'classic';
    return combos.filter((combo) => matchesComboMode(combo, mode));
  }

  function getAllowedRowSet(combos, modeScope) {
    if (!Array.isArray(combos)) return null;
    if (modeScope !== 'current') return null;
    const mode = state.controlMode || 'classic';
    const allowed = new Set();
    combos.forEach((combo, idx) => {
      if (matchesComboMode(combo, mode)) allowed.add(idx);
    });
    return allowed;
  }

  function getAllCharacterSlugs() {
    return Array.from(document.querySelectorAll('.char-card[data-char]'))
      .map((card) => card.getAttribute('data-char'))
      .filter(Boolean);
  }

  function loadCombosForCharacter(slug) {
    try {
      migrateLegacyCombos(slug);
      const raw = localStorage.getItem(getStorageKey(slug));
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.combos)) {
        return parsed.combos.map((c) => {
          const combo = { ...defaultCombo(), ...c };
          mergeRemovedCounterFieldsIntoPunish(combo);
          stripRemovedComboFields(combo);
          return combo;
        });
      }
    } catch { }
    return [];
  }

  function exportCombosJson(options = {}) {
    const opts = { scope: 'current', mode: 'current', ...options };
    if (opts.scope === 'all') {
      const characters = [];
      getAllCharacterSlugs().forEach((slug) => {
        const combos = filterCombosByMode(loadCombosForCharacter(slug), opts.mode);
        if (combos.length) {
          characters.push({ character: slug, combos });
        }
      });
      const comboCount = characters.reduce((sum, entry) => sum + entry.combos.length, 0);
      const payload = {
        exported_at: new Date().toISOString(),
        scope: 'all',
        combo_count: comboCount,
        characters,
      };
      downloadFile(buildExportFilename('combo_list', 'json', 'all'), 'application/json', JSON.stringify(payload, null, 2));
      return true;
    }
    if (!Array.isArray(state.combos)) return false;
    const combos = filterCombosByMode(state.combos, opts.mode);
    const payload = {
      exported_at: new Date().toISOString(),
      combo_count: combos.length,
      combos,
    };
    downloadFile(buildExportFilename('combo_list', 'json'), 'application/json', JSON.stringify(payload, null, 2));
    return true;
  }

  async function withVirtualDisabledForExport(task) {
    if (!isVirtualScrollEnabled()) return task();
    const scroll = qs('comboTableScroll');
    const prevScrollTop = scroll ? scroll.scrollTop : 0;
    const prevVirtualEnabled = state.virtual.enabled;
    try {
      state.virtual.enabled = false;
      remapLoadedGroupIndices();
      resetRenderLimitForCurrentData({ keepCurrent: false });
      ensureGroupCount(state.combos.length);
      applyStateToTable({
        skipHeavyVisuals: true,
        skipDerivedCalc: true,
        skipFrameMeterRender: true,
      });
      updateEmptyGroups();
      applyFilters();
      return await task();
    } finally {
      state.virtual.enabled = prevVirtualEnabled;
      state.virtual.needsPrefixRebuild = true;
      state.virtual.enabled = false;
      trimGroupCount(getVirtualPoolTarget());
      state.virtual.enabled = prevVirtualEnabled;
      ensureVirtualSpacers();
      ensureVirtualPoolSize(getVirtualPoolTarget());
      applyFilters();
      renderVirtualWindow({ force: true });
      if (scroll) scroll.scrollTop = prevScrollTop;
    }
  }

  async function exportCombosHtml(options = {}) {
    if (!ui.table) return false;
    if (options.scope === 'all') {
      return exportAllCharactersHtml(options);
    }
    return withVirtualDisabledForExport(async () => {
      const allowedRows = getAllowedRowSet(state.combos, options.mode);
      const table = buildExportTable({
        forXlsx: false,
        includeHidden: options.includeHidden,
        allowedRows,
      });
      applyInlineStylesFromSource(table, ui.table, { includeHidden: options.includeHidden });
      await inlineExportImages(table);
      normalizeExportTableLayout(table);
      const currentSlug = resolveCharacterSlug(state.currentCharacter) || state.currentCharacter || '';
      const currentLabel = getCharacterLabel(currentSlug);
      const safeLabel = escapeHtml(currentLabel || currentSlug || 'Combo List');
      const html = `<!doctype html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <title>Combo List Export - ${safeLabel}</title>
  <style>
    html, body { height: auto; overflow: auto; }
    body { font-family: "Yu Gothic", "Noto Sans JP", sans-serif; background: #fff; color: #000; }
    table { border-collapse: separate; border-spacing: 0; font-size: 7px; height: auto !important; }
    table, table * {
      font-size: 11px !important;
      font-family: "Yu Gothic", "Noto Sans JP", sans-serif !important;
      font-weight: 400 !important;
    }
    th, td { border: 1px solid #444; padding: 4px 6px; vertical-align: middle; height: auto !important; max-height: none !important; }
    tr { height: auto !important; max-height: none !important; }
    tr.combo-row-frame td:nth-child(n+4),
    tr.combo-row-notes td:nth-child(n+4),
    tr.combo-row-buttons td:nth-child(n+4) { border-style: none !important; border-color: transparent !important; }
    tr.combo-row-frame td:nth-child(3),
    tr.combo-row-notes td:nth-child(3),
    tr.combo-row-buttons td:nth-child(3) { border-style: none !important; border-color: transparent !important; }
    tr.combo-row-command td:nth-child(n+4) { border-top: 1px solid #444 !important; }
    .combo-sep-right { border-right-width: 2px !important; border-right-style: solid !important; border-right-color: #555 !important; }
    .combo-hidden-col { display: none; }
    .btn-token { display: inline-flex; align-items: center; gap: 4px; margin-right: 4px; }
    .btn-token-text { display: none; }
    .btn-token img { width: 16px; height: 16px; object-fit: contain; }
    .export-btn-token-wrap { display: flex; flex-wrap: wrap; gap: 2px; align-items: center; white-space: normal !important; }
    .export-btn-token-wrap .btn-token { flex: 0 0 auto; margin-right: 0; }
    img { vertical-align: middle; }
  </style>
</head>
<body>
<h1>${safeLabel}</h1>
${table.outerHTML}
</body>
</html>`;
      downloadFile(buildExportFilename('combo_list', 'html'), 'text/html', html);
      return true;
    });
  }

  async function exportAllCharactersHtml(options = {}) {
    return withVirtualDisabledForExport(async () => {
      try {
        await ensureVendorLoaded({ zip: true });
      } catch { }
      if (!window.JSZip) {
        window.alert(comboMsg('export_jszip_missing'));
        return false;
      }
      const slugs = getAllCharacterSlugs();
      if (!slugs.length) {
        window.alert(comboMsg('export_character_missing'));
        return false;
      }
      const prevCombos = state.combos;
      const prevCharacter = state.currentCharacter;
      const prevSelected = state.selectedGroup;
      const pages = [];
      try {
        for (const slug of slugs) {
          const combos = filterCombosByMode(loadCombosForCharacter(slug), options.mode);
          if (!combos.length) continue;
          state.currentCharacter = slug;
          state.combos = combos;
          ensureGroupCount(combos.length);
          applyStateToTable({
            skipHeavyVisuals: true,
            skipDerivedCalc: true,
            skipFrameMeterRender: true,
          });
          updateEmptyGroups();
          applyFilters();
          const table = buildExportTable({
            forXlsx: false,
            includeHidden: options.includeHidden,
            allowedRows: null,
          });
          applyInlineStylesFromSource(table, ui.table, { includeHidden: options.includeHidden });
          // eslint-disable-next-line no-await-in-loop
          await inlineExportImages(table);
          normalizeExportTableLayout(table);
          const label = getCharacterLabel(slug);
          const safeLabel = label || slug;
          const fileName = buildExportFilename('combo_list', 'html', slug);
          const html = `<!doctype html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <title>Combo List Export - ${escapeHtml(safeLabel)}</title>
  <style>
    html, body { height: auto; overflow: auto; }
    body { font-family: "Yu Gothic", "Noto Sans JP", sans-serif; background: #fff; color: #000; }
    h1 { margin: 12px 0 12px; font-size: 16px; }
    table { border-collapse: separate; border-spacing: 0; font-size: 7px; height: auto !important; }
    table, table * {
      font-size: 7px !important;
      font-family: "Yu Gothic", "Noto Sans JP", sans-serif !important;
      font-weight: 400 !important;
    }
    th, td { border: 1px solid #444; padding: 4px 6px; vertical-align: middle; height: auto !important; max-height: none !important; }
    tr { height: auto !important; max-height: none !important; }
    tr.combo-row-frame td:nth-child(n+4),
    tr.combo-row-notes td:nth-child(n+4),
    tr.combo-row-buttons td:nth-child(n+4) { border-style: none !important; border-color: transparent !important; }
    tr.combo-row-frame td:nth-child(3),
    tr.combo-row-notes td:nth-child(3),
    tr.combo-row-buttons td:nth-child(3) { border-style: none !important; border-color: transparent !important; }
    tr.combo-row-command td:nth-child(n+4) { border-top: 1px solid #444 !important; }
    .combo-sep-right { border-right-width: 2px !important; border-right-style: solid !important; border-right-color: #555 !important; }
    .combo-hidden-col { display: none; }
    .btn-token { display: inline-flex; align-items: center; gap: 4px; margin-right: 4px; }
    .btn-token-text { display: none; }
    .btn-token img { width: 16px; height: 16px; object-fit: contain; }
    .export-btn-token-wrap { display: flex; flex-wrap: wrap; gap: 2px; align-items: center; white-space: normal !important; }
    .export-btn-token-wrap .btn-token { flex: 0 0 auto; margin-right: 0; }
    img { vertical-align: middle; }
  </style>
</head>
<body>
<h1>${escapeHtml(safeLabel)}</h1>
${table.outerHTML}
</body>
</html>`;
          pages.push({ slug, label: safeLabel, fileName, html });
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error(err);
        throw err;
      } finally {
        state.combos = prevCombos;
        state.currentCharacter = prevCharacter;
        applyStateToTable({
          skipHeavyVisuals: true,
          skipDerivedCalc: true,
          skipFrameMeterRender: true,
        });
        updateEmptyGroups();
        applyFilters();
        if (Number.isFinite(prevSelected)) setSelectedGroup(prevSelected, { scroll: false });
      }
      if (!pages.length) {
        window.alert(comboMsg('export_no_combos'));
        return false;
      }
      if (pages.length === 1) {
        const page = pages[0];
        downloadFile(page.fileName, 'text/html', page.html);
        return true;
      }
      const zip = new window.JSZip();
      pages.forEach((page) => {
        zip.file(page.fileName, page.html);
      });
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadFile(buildExportFilename('combo_list', 'zip', 'all'), 'application/zip', blob);
      return true;
    });
  }

  async function exportCombosXlsx(options = {}) {
    try {
      await ensureVendorLoaded({ excel: true });
    } catch { }
    if (!window.ExcelJS) {
      window.alert(comboMsg('export_exceljs_missing'));
      return false;
    }
    if (!ui.table) return;
    if (options.scope === 'all') {
      return exportAllCharactersXlsx(options);
    }
    return withVirtualDisabledForExport(async () => {
      const workbook = new window.ExcelJS.Workbook();
      const allowedRows = getAllowedRowSet(state.combos, options.mode);
      const currentSlug = resolveCharacterSlug(state.currentCharacter) || state.currentCharacter || '';
      const currentLabel = getCharacterLabel(currentSlug) || currentSlug || 'Combo List';
      const sheetName = sanitizeSheetName(currentLabel || 'Combo List');
      await addWorksheetFromTable(workbook, ui.table, sheetName, {
        includeHidden: options.includeHidden,
        allowedRows,
      });

      const output = await workbook.xlsx.writeBuffer();
      downloadFile(
        buildExportFilename('combo_list', 'xlsx'),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        output,
      );
      return true;
    });
  }

  async function exportAllCharactersXlsx(options = {}) {
    return withVirtualDisabledForExport(async () => {
      const slugs = getAllCharacterSlugs();
      if (!slugs.length) {
        window.alert(comboMsg('export_character_missing'));
        return false;
      }
      const workbook = new window.ExcelJS.Workbook();
      const prevCombos = state.combos;
      const prevCharacter = state.currentCharacter;
      const prevSelected = state.selectedGroup;
      let sheetCount = 0;
      try {
        for (const slug of slugs) {
          const combos = filterCombosByMode(loadCombosForCharacter(slug), options.mode);
          if (!combos.length) continue;
          state.currentCharacter = slug;
          state.combos = combos;
          ensureGroupCount(combos.length);
          applyStateToTable({
            skipHeavyVisuals: true,
            skipDerivedCalc: true,
            skipFrameMeterRender: true,
          });
          updateEmptyGroups();
          applyFilters();
          const label = getCharacterLabel(slug);
          const sheetName = sanitizeSheetName(label || slug || `Sheet${sheetCount + 1}`);
          sheetCount += 1;
          // eslint-disable-next-line no-await-in-loop
          await addWorksheetFromTable(workbook, ui.table, sheetName, {
            includeHidden: options.includeHidden,
            allowedRows: null,
          });
        }
      } finally {
        state.combos = prevCombos;
        state.currentCharacter = prevCharacter;
        applyStateToTable({
          skipHeavyVisuals: true,
          skipDerivedCalc: true,
          skipFrameMeterRender: true,
        });
        updateEmptyGroups();
        applyFilters();
        if (Number.isFinite(prevSelected)) setSelectedGroup(prevSelected, { scroll: false });
      }
      if (!sheetCount) {
        window.alert(comboMsg('export_no_combos'));
        return false;
      }
      const output = await workbook.xlsx.writeBuffer();
      downloadFile(
        buildExportFilename('combo_list', 'xlsx', 'all'),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        output,
      );
      return true;
    });
  }

  async function addWorksheetFromTable(workbook, table, sheetName, options = {}) {
    const worksheet = workbook.addWorksheet(sheetName);
    const allowedRows = options.allowedRows || null;
    const exportRows = Array.from(table.rows).filter((row) => {
      if (row.classList.contains('combo-group-empty')) return false;
      const rowIndex = row.dataset && row.dataset.row != null ? Number(row.dataset.row) : null;
      if (rowIndex != null && allowedRows && !allowedRows.has(rowIndex)) return false;
      return true;
    });
    const { cellPositions, colCount, rowHeightsPx, colWidthsPx } = buildCellMatrixFromRows(exportRows, {
      skipHidden: !options.includeHidden,
      table,
    });

    for (let col = 1; col <= colCount; col += 1) {
      const widthPx = colWidthsPx[col] || 80;
      worksheet.getColumn(col).width = Math.max(6, Math.round(widthPx / 7));
    }

    exportRows.forEach((row, idx) => {
      const rowIndex = idx + 1;
      const heightPx = rowHeightsPx[rowIndex];
      if (heightPx) {
        worksheet.getRow(rowIndex).height = Math.max(10, heightPx * 0.75);
      }
    });

    cellPositions.forEach((pos, cell) => {
      const { row, col, rowspan, colspan } = pos;
      if (rowspan > 1 || colspan > 1) {
        worksheet.mergeCells(row, col, row + rowspan - 1, col + colspan - 1);
      }
      const hasTokens = cell.querySelector('.btn-token');
      if (!hasTokens) {
        const value = getCellDisplayText(cell);
        if (value) worksheet.getCell(row, col).value = value;
      }
      applyExcelCellStyle(worksheet, row, col, rowspan, colspan, cell);
    });

    await addImagesToWorksheet(workbook, worksheet, cellPositions, rowHeightsPx, colWidthsPx);
    return worksheet;
  }

  function sanitizeSheetName(name) {
    const raw = String(name || '').trim() || 'Sheet';
    const cleaned = raw.replace(/[\[\]:*?/\\]/g, '').replace(/\s+/g, ' ');
    return cleaned.length > 31 ? cleaned.slice(0, 31) : cleaned;
  }

  function getCharacterLabel(slug) {
    const card = document.querySelector(`.char-card[data-char="${slug}"]`);
    if (!card) return slug;
    const label = card.querySelector('.char-card-label') || card.querySelector('span');
    const text = label ? label.textContent.trim() : '';
    return text || slug;
  }

  function buildExportSectionId(slug, label) {
    const base = String(label || slug || 'section').toLowerCase();
    const cleaned = base.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const suffix = String(slug || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (suffix && cleaned && !cleaned.endsWith(suffix)) return `${cleaned}-${suffix}`;
    return cleaned || suffix || 'section';
  }

  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function buildExportTable({ forXlsx, includeHidden = false, allowedRows = null }) {
    const source = ui.table;
    const table = source.cloneNode(true);
    table.removeAttribute('id');
    table.style.position = 'static';
    table.style.left = '';
    table.style.top = '';
    table.style.height = '';
    table.style.maxHeight = '';
    table.style.zIndex = '';
    table.style.borderCollapse = 'separate';
    table.style.borderSpacing = '0';
    table.removeAttribute('height');
    const forcedHiddenCols = getForcedHiddenColumns();
    const forcedHiddenCells = new Set();
    if (forcedHiddenCols.size) {
      const rows = Array.from(table.rows || []);
      const { cellPositions } = buildCellMatrixFromRows(rows, { table });
      rows.forEach((row) => {
        Array.from(row.children).forEach((cell) => {
          const pos = cellPositions.get(cell);
          if (!pos || pos.colspan !== 1) return;
          if (forcedHiddenCols.has(pos.col)) {
            forcedHiddenCells.add(cell);
          }
        });
      });
    }

    table.querySelectorAll('tr.combo-virtual-spacer').forEach((row) => row.remove());
    table.querySelectorAll('.combo-group-empty').forEach((row) => row.remove());
    if (includeHidden) {
      table.querySelectorAll('.combo-hidden-col').forEach((cell) => {
        if (forcedHiddenCells.has(cell)) return;
        cell.classList.remove('combo-hidden-col');
        cell.style.display = '';
      });
      const colgroup = table.querySelector('colgroup.combo-cols');
      if (colgroup) {
        Array.from(colgroup.children).forEach((col, idx) => {
          const colIndex = idx + 1;
          if (forcedHiddenCols.has(colIndex)) {
            col.style.display = 'none';
            return;
          }
          col.style.display = '';
        });
      }
    } else {
      table.querySelectorAll('.combo-hidden-col').forEach((cell) => cell.remove());
    }
    if (allowedRows && allowedRows.size) {
      Array.from(table.tBodies).forEach((tbody) => {
        Array.from(tbody.rows).forEach((row) => {
          const rowIndex = row.dataset && row.dataset.row != null ? Number(row.dataset.row) : null;
          if (rowIndex != null && !allowedRows.has(rowIndex)) {
            row.remove();
          }
        });
      });
    }
    const colgroup = table.querySelector('colgroup');
    const headerRow = table.tHead && table.tHead.rows.length ? table.tHead.rows[0] : table.rows[0];
    const firstHeader = headerRow && headerRow.cells ? headerRow.cells[0] : null;
    const secondHeader = headerRow && headerRow.cells ? headerRow.cells[1] : null;
    const firstText = normalizeHeaderLabel(firstHeader ? firstHeader.textContent : '');
    const secondText = normalizeHeaderLabel(secondHeader ? secondHeader.textContent : '');
    const hasLeadingBlank = firstHeader && !firstText && (secondText.includes('コンボ') || secondText.includes('combo'));
    if (hasLeadingBlank) {
      Array.from(table.rows).forEach((row) => {
        const cell = row.cells && row.cells[0];
        if (cell) cell.remove();
      });
      if (colgroup && colgroup.firstElementChild) {
        colgroup.removeChild(colgroup.firstElementChild);
      }
    }
    if (!forXlsx) {
      table.querySelectorAll('.btn-token-text').forEach((el) => el.remove());
    }

    table.querySelectorAll('input, select, textarea').forEach((el) => {
      let text = '';
      if (el.tagName === 'SELECT') {
        text = el.selectedOptions && el.selectedOptions[0]
          ? el.selectedOptions[0].textContent
          : '';
      } else {
        text = el.value ?? '';
      }
      const span = document.createElement('span');
      span.textContent = text;
      el.replaceWith(span);
    });

    table.querySelectorAll('.cmd-input').forEach((el) => {
      if (el.querySelector('.btn-token')) {
        const span = document.createElement('span');
        span.className = 'export-btn-token-wrap';
        span.innerHTML = el.innerHTML;
        el.replaceWith(span);
        return;
      }
      const span = document.createElement('span');
      span.textContent = el.textContent || '';
      el.replaceWith(span);
    });

    if (forXlsx) {
      table.querySelectorAll('.btn-token').forEach((el) => {
        const token = el.dataset.token || el.textContent || '';
        el.replaceWith(document.createTextNode(token));
      });
      table.querySelectorAll('img').forEach((img) => {
        img.replaceWith(document.createTextNode(img.alt || ''));
      });
    } else {
      table.querySelectorAll('.btn-token-text').forEach((el) => el.remove());
    }

    table.querySelectorAll('button').forEach((btn) => btn.remove());

    table.querySelectorAll('table, thead, tbody, tr, th, td').forEach((el) => {
      el.style.position = 'static';
      el.style.left = '';
      el.style.top = '';
      el.style.height = '';
      el.style.maxHeight = '';
      el.style.overflow = 'visible';
      el.removeAttribute('height');
    });

    return table;
  }

  function normalizeExportTableLayout(table) {
    if (!table) return;
    Array.from(table.attributes).forEach((attr) => {
      if (attr.name.startsWith('data-')) table.removeAttribute(attr.name);
    });
    table.style.position = 'static';
    table.style.left = '';
    table.style.top = '';
    table.style.margin = '0';
    table.style.height = 'auto';
    table.style.maxHeight = 'none';
    table.style.overflow = 'visible';
    table.style.borderCollapse = 'separate';
    table.style.borderSpacing = '0';
    table.style.tableLayout = 'fixed';
    table.style.width = 'auto';
    table.querySelectorAll('thead, tbody, tr').forEach((el) => {
      el.style.position = 'static';
      el.style.left = '';
      el.style.top = '';
      el.style.height = 'auto';
      el.style.maxHeight = 'none';
      el.style.overflow = 'visible';
    });
  }

  function applyInlineStylesFromSource(exportTable, sourceTable, options = {}) {
    if (!exportTable || !sourceTable) return;
    const includeHidden = Boolean(options.includeHidden);
    const sourceRows = Array.from(sourceTable.rows);
    const exportRows = Array.from(exportTable.rows);
    const sourceByKey = new Map();
    sourceRows.forEach((row, idx) => {
      const rowKey = row.dataset && row.dataset.row != null
        ? `${row.dataset.row}:${row.dataset.rowLabel || ''}`
        : null;
      if (rowKey && !sourceByKey.has(rowKey)) sourceByKey.set(rowKey, row);
      if (!rowKey && !sourceByKey.has(`idx:${idx}`)) sourceByKey.set(`idx:${idx}`, row);
    });
    const rowCount = exportRows.length;
    exportTable.style.width = `${sourceTable.offsetWidth}px`;
    exportTable.style.borderCollapse = 'separate';
    exportTable.style.borderSpacing = '0';
    exportTable.style.tableLayout = 'fixed';

    for (let i = 0; i < rowCount; i += 1) {
      const dstRow = exportRows[i];
      const key = dstRow && dstRow.dataset && dstRow.dataset.row != null
        ? `${dstRow.dataset.row}:${dstRow.dataset.rowLabel || ''}`
        : `idx:${i}`;
      const srcRow = sourceByKey.get(key) || sourceRows[i];
      if (!srcRow || !dstRow) continue;
      const rowWasSelected = srcRow.classList.contains('selected');
      if (rowWasSelected) srcRow.classList.remove('selected');
      const srcCells = includeHidden
        ? Array.from(srcRow.cells)
        : Array.from(srcRow.cells).filter((cell) => !cell.classList.contains('combo-hidden-col'));
      const dstCells = Array.from(dstRow.cells);
      const cellCount = Math.min(srcCells.length, dstCells.length);
      try {
        for (let j = 0; j < cellCount; j += 1) {
          const srcCell = srcCells[j];
          const dstCell = dstCells[j];
          if (!srcCell || !dstCell) continue;
          const style = window.getComputedStyle(srcCell);
          const isCommandCell = Boolean(srcCell.querySelector('.cmd-input[data-field="command"]'));
          const isButtonsCell = Boolean(srcCell.querySelector('.cmd-input[data-field="buttons"]'));
          dstCell.style.background = style.backgroundColor;
          dstCell.style.color = style.color;
          dstCell.style.fontFamily = '"Yu Gothic", "Noto Sans JP", sans-serif';
          dstCell.style.setProperty('font-size', isCommandCell ? '9px' : '7px', 'important');
          dstCell.style.fontWeight = style.fontWeight;
          dstCell.style.setProperty('text-align', isCommandCell ? 'left' : style.textAlign, 'important');
          dstCell.style.verticalAlign = style.verticalAlign;
          dstCell.style.borderTop = style.borderTop;
          dstCell.style.borderRight = style.borderRight;
          dstCell.style.borderBottom = style.borderBottom;
          dstCell.style.borderLeft = style.borderLeft;
          if (srcCell.classList.contains('combo-sep-right')) {
            dstCell.style.borderRightStyle = 'solid';
            dstCell.style.borderRightWidth = '2px';
          }
          dstCell.style.padding = style.padding;
          dstCell.style.width = style.width;
          dstCell.style.minWidth = style.minWidth;
          dstCell.style.maxWidth = style.maxWidth;
          dstCell.style.height = 'auto';
          dstCell.style.whiteSpace = isButtonsCell ? 'normal' : style.whiteSpace;
          dstCell.style.boxSizing = style.boxSizing;
        }
      } finally {
        if (rowWasSelected) srcRow.classList.add('selected');
      }
    }

    exportTable.querySelectorAll('img').forEach((img) => {
      const style = window.getComputedStyle(img);
      if (style.width) img.style.width = style.width;
      if (style.height) img.style.height = style.height;
    });
  }

  async function inlineExportImages(root) {
    const imgs = Array.from(root.querySelectorAll('img'));
    if (!imgs.length) return;
    const cache = new Map();
    await Promise.all(
      imgs.map(async (img) => {
        const src = img.getAttribute('src');
        if (!src || src.startsWith('data:')) return;
        if (!cache.has(src)) {
          const inlinePromise = inlineImageFromElement(img, src)
            .then((dataUrl) => dataUrl || fetchAsDataUrl(src));
          cache.set(src, inlinePromise);
        }
        const dataUrl = await cache.get(src);
        if (dataUrl) img.setAttribute('src', dataUrl);
      }),
    );
  }

  async function inlineImageFromElement(img, fallbackSrc) {
    try {
      if (!img.complete || !img.naturalWidth || !img.naturalHeight) return null;
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0);
      return canvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  async function fetchAsDataUrl(src) {
    const imageInline = await inlineImageFromSource(src);
    if (imageInline) return imageInline;
    try {
      const response = await fetch(src);
      if (!response.ok) return null;
      const blob = await response.blob();
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }

  async function inlineImageFromSource(src) {
    return await new Promise((resolve) => {
      try {
        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth || img.width || 0;
            canvas.height = img.naturalHeight || img.height || 0;
            if (!canvas.width || !canvas.height) {
              resolve(null);
              return;
            }
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(null);
              return;
            }
            ctx.drawImage(img, 0, 0);
            resolve(canvas.toDataURL('image/png'));
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = src;
      } catch {
        resolve(null);
      }
    });
  }

  function buildCellMatrixFromRows(rows, options = {}) {
    const skipHidden = options.skipHidden === true;
    const tableEl = options.table || ui.table;
    const matrix = [];
    const cellPositions = new Map();
    let colCount = 0;
    rows.forEach((row, rIndex) => {
      let col = 1;
      if (!matrix[rIndex]) matrix[rIndex] = [];
      Array.from(row.cells).forEach((cell) => {
        if (skipHidden && cell.classList.contains('combo-hidden-col')) return;
        const rowspan = Number(cell.rowSpan || 1);
        const colspan = Number(cell.colSpan || 1);
        while (matrix[rIndex][col]) col += 1;
        cellPositions.set(cell, {
          row: rIndex + 1,
          col,
          rowspan,
          colspan,
        });
        for (let r = 0; r < rowspan; r += 1) {
          if (!matrix[rIndex + r]) matrix[rIndex + r] = [];
          for (let c = 0; c < colspan; c += 1) {
            matrix[rIndex + r][col + c] = cell;
          }
        }
        col += colspan;
        colCount = Math.max(colCount, col - 1);
      });
    });

    const colgroup = tableEl ? tableEl.querySelector('colgroup.combo-cols') : null;
    const colWidthsPx = {};
    if (colgroup) {
      const cols = Array.from(colgroup.children);
      let visibleIndex = 1;
      cols.forEach((colEl) => {
        if (skipHidden && colEl.style.display === 'none') return;
        const width = parseFloat(colEl.style.width || '');
        if (Number.isFinite(width) && width > 0) {
          colWidthsPx[visibleIndex] = width;
        }
        visibleIndex += 1;
      });
    }

    const rowHeightsPx = {};
    rows.forEach((row, idx) => {
      const rect = row.getBoundingClientRect();
      if (rect.height) rowHeightsPx[idx + 1] = rect.height;
    });

    return { matrix, cellPositions, colCount, rowHeightsPx, colWidthsPx };
  }

  function getCellDisplayText(cell) {
    if (!cell) return '';
    const select = cell.querySelector('select');
    if (select) {
      const option = select.selectedOptions && select.selectedOptions[0];
      return option ? option.textContent.trim() : '';
    }
    const input = cell.querySelector('input, textarea');
    if (input) return String(input.value || '').trim();
    const editable = cell.querySelector('.cmd-input');
    if (editable) return String(editable.textContent || '').trim();
    if (cell.querySelector('.btn-token')) {
      const tokens = Array.from(cell.querySelectorAll('.btn-token'))
        .map((el) => el.dataset.token)
        .filter(Boolean);
      return tokens.join(' ');
    }
    return String(cell.innerText || cell.textContent || '').trim();
  }

  function applyExcelCellStyle(worksheet, row, col, rowspan, colspan, sourceCell) {
    if (!worksheet || !sourceCell) return;
    const style = window.getComputedStyle(sourceCell);
    const fill = cssColorToExcelFill(style.backgroundColor);
    const fontColor = cssColorToArgb(style.color);
    const isCommandCell = Boolean(sourceCell.querySelector('.cmd-input[data-field="command"]'));
    const fontSize = isCommandCell ? 9 : 7;
    const fontName = style.fontFamily ? style.fontFamily.split(',')[0].replace(/["']/g, '').trim() : undefined;
    const bold = Number.parseInt(style.fontWeight, 10) >= 600;
    const alignment = {
      horizontal: isCommandCell ? 'left' : mapExcelAlign(style.textAlign),
      vertical: mapExcelVertical(style.verticalAlign),
      wrapText: true,
    };
    const border = cssBorderToExcelBorder(style);
    const hasSeparatorRight = sourceCell.classList.contains('combo-sep-right');

    for (let r = row; r < row + rowspan; r += 1) {
      for (let c = col; c < col + colspan; c += 1) {
        const cell = worksheet.getCell(r, c);
        if (fill) cell.fill = fill;
        if (fontName || fontColor || fontSize || bold) {
          cell.font = {
            name: fontName || undefined,
            size: fontSize,
            color: fontColor ? { argb: fontColor } : undefined,
            bold,
          };
        }
        cell.alignment = alignment;
        if (border) {
          const nextBorder = { ...border };
          if (hasSeparatorRight) {
            const rightColor = cssColorToArgb(style.borderRightColor) || 'FF555555';
            nextBorder.right = { style: 'medium', color: { argb: rightColor } };
          }
          cell.border = nextBorder;
        }
      }
    }
  }

  function mapExcelAlign(value) {
    const v = String(value || '').toLowerCase();
    if (v.includes('center')) return 'center';
    if (v.includes('right') || v.includes('end')) return 'right';
    return 'left';
  }

  function mapExcelVertical(value) {
    const v = String(value || '').toLowerCase();
    if (v.includes('middle')) return 'middle';
    if (v.includes('bottom')) return 'bottom';
    return 'top';
  }

  function cssBorderToExcelBorder(style) {
    const topColor = cssColorToArgb(style.borderTopColor);
    const rightColor = cssColorToArgb(style.borderRightColor);
    const bottomColor = cssColorToArgb(style.borderBottomColor);
    const leftColor = cssColorToArgb(style.borderLeftColor);
    const hasBorder = (sideStyle, sideColor) =>
      String(sideStyle || '').toLowerCase() !== 'none' && !!sideColor;
    const hasTop = hasBorder(style.borderTopStyle, topColor);
    const hasRight = hasBorder(style.borderRightStyle, rightColor);
    const hasBottom = hasBorder(style.borderBottomStyle, bottomColor);
    const hasLeft = hasBorder(style.borderLeftStyle, leftColor);
    if (!hasTop && !hasRight && !hasBottom && !hasLeft) {
      return null;
    }
    const makeSide = (color) => ({
      style: 'thin',
      color: color ? { argb: color } : undefined,
    });
    return {
      top: hasTop ? makeSide(topColor) : undefined,
      right: hasRight ? makeSide(rightColor) : undefined,
      bottom: hasBottom ? makeSide(bottomColor) : undefined,
      left: hasLeft ? makeSide(leftColor) : undefined,
    };
  }

  function cssColorToExcelFill(color) {
    const argb = cssColorToArgb(color);
    if (!argb) return null;
    return {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb },
    };
  }

  function cssColorToArgb(color) {
    if (!color) return null;
    const normalized = color.trim().toLowerCase();
    if (normalized === 'transparent' || normalized === 'rgba(0, 0, 0, 0)') return null;
    const rgbMatch = normalized.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)$/);
    if (!rgbMatch) return null;
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    const a = rgbMatch[4] != null ? Math.round(Number(rgbMatch[4]) * 255) : 255;
    const toHex = (v) => v.toString(16).padStart(2, '0');
    return `${toHex(a)}${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
  }

  async function addImagesToWorksheet(workbook, worksheet, cellPositions, rowHeightsPx, colWidthsPx) {
    if (!workbook || !worksheet) return;
    const cache = new Map();
    const imageOffsetX = 0;
    const imageOffsetY = 0;
    const tokenPaddingX = 6;
    const tokenPaddingY = 2;
    const tokenRowHeightScale = 1.6;
    for (const [cell, pos] of cellPositions.entries()) {
      const imgs = Array.from(cell.querySelectorAll('img'));
      if (!imgs.length) continue;
      const cellRect = cell.getBoundingClientRect();
      const rowHeight = rowHeightsPx[pos.row] || cellRect.height || 16;
      const colWidth = colWidthsPx[pos.col] || cellRect.width || 80;
      const tokenImages = Array.from(cell.querySelectorAll('.btn-token img'));
      if (tokenImages.length) {
        const gap = 4;
        const sizes = tokenImages.map((img) => ({
          w: img.getBoundingClientRect().width || 16,
          h: img.getBoundingClientRect().height || 16,
          src: img.getAttribute('src') || '',
        }));
        const maxHeight = Math.max(...sizes.map((item) => item.h));
        const maxWidth = Math.max(10, colWidth - (tokenPaddingX * 2));
        const sprite = await buildTokenSprite(sizes, gap, maxHeight, cache, maxWidth);
        if (sprite) {
          const scale = sprite.width > maxWidth ? maxWidth / sprite.width : 1;
          const renderWidth = sprite.width * scale;
          const renderHeight = sprite.height * scale;
          const startX = Math.max(0, tokenPaddingX);
          const startY = Math.max(0, tokenPaddingY);
          const tlCol = Math.max(0, (pos.col - 1) + (startX / colWidth));
          const tlRow = Math.max(0, (pos.row - 1) + (startY / rowHeight));
          const contentHeight = (renderHeight + (tokenPaddingY * 2)) * 0.75 * tokenRowHeightScale;
          const scaledBaseHeight = rowHeight * 0.75 * tokenRowHeightScale;
          const excelHeight = Math.max(contentHeight, scaledBaseHeight);
          const worksheetRow = worksheet.getRow(pos.row);
          worksheetRow.height = Math.max(Number(worksheetRow.height) || 0, excelHeight);
          const imageId = workbook.addImage({ base64: sprite.base64, extension: 'png' });
          worksheet.addImage(imageId, {
            tl: {
              col: tlCol,
              row: tlRow,
            },
            ext: { width: renderWidth, height: renderHeight },
          });
        }
        continue;
      }
      for (const img of imgs) {
        const rect = img.getBoundingClientRect();
        const src = img.getAttribute('src');
        if (!src) continue;
        const cacheKey = src;
        if (!cache.has(cacheKey)) {
          cache.set(cacheKey, fetchAsDataUrl(src));
        }
        const dataUrl = await cache.get(cacheKey);
        if (!dataUrl) continue;
        const extension = src.toLowerCase().includes('.jpg') || src.toLowerCase().includes('.jpeg') ? 'jpeg' : 'png';
        const base64 = String(dataUrl).split(',')[1] || '';
        if (!base64) continue;
        const imageId = workbook.addImage({ base64, extension });
        const tlCol = Math.max(
          0,
          (pos.col - 1) + (((colWidth - (rect.width || 16)) / 2 + imageOffsetX) / colWidth),
        );
        const tlRow = Math.max(
          0,
          (pos.row - 1) + (((rowHeight - (rect.height || 16)) / 2 + imageOffsetY) / rowHeight),
        );
        worksheet.addImage(imageId, {
          tl: {
            col: tlCol,
            row: tlRow,
          },
          ext: { width: rect.width || 16, height: rect.height || 16 },
        });
      }
    }
  }

  async function buildTokenSprite(items, gap, height, cache, maxWidth = 0) {
    const sources = await Promise.all(items.map(async (item) => {
      if (!item.src) return null;
      if (!cache.has(item.src)) {
        cache.set(item.src, fetchAsDataUrl(item.src));
      }
      return cache.get(item.src);
    }));
    const dataUrls = await Promise.all(sources);
    const valid = items
      .map((item, idx) => ({ ...item, dataUrl: dataUrls[idx] }))
      .filter((item) => item.dataUrl);
    if (!valid.length) return null;

    const rowLimit = Math.max(0, Number(maxWidth) || 0);
    const rows = [];
    if (rowLimit > 0) {
      let current = [];
      let currentWidth = 0;
      valid.forEach((item) => {
        const itemWidth = item.w;
        const nextWidth = current.length ? (currentWidth + gap + itemWidth) : itemWidth;
        if (current.length && nextWidth > rowLimit) {
          rows.push(current);
          current = [item];
          currentWidth = itemWidth;
        } else {
          current.push(item);
          currentWidth = nextWidth;
        }
      });
      if (current.length) rows.push(current);
    } else {
      rows.push(valid);
    }

    const rowWidths = rows.map((row) => row.reduce((sum, item, idx) => sum + item.w + (idx ? gap : 0), 0));
    const spriteWidth = Math.max(1, Math.round(Math.max(...rowWidths)));
    const spriteHeight = Math.max(1, Math.round(rows.length * height + Math.max(0, rows.length - 1) * gap));
    const canvas = document.createElement('canvas');
    canvas.width = spriteWidth;
    canvas.height = spriteHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex];
      let offsetX = 0;
      const rowY = rowIndex * (height + gap);
      for (const item of row) {
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => {
          const img = new Image();
          img.onload = () => {
            const y = rowY + Math.max(0, (height - item.h) / 2);
            ctx.drawImage(img, offsetX, y, item.w, item.h);
            offsetX += item.w + gap;
            resolve();
          };
          img.onerror = () => {
            offsetX += item.w + gap;
            resolve();
          };
          img.src = item.dataUrl;
        });
      }
    }
    const dataUrl = canvas.toDataURL('image/png');
    const base64 = dataUrl.split(',')[1] || '';
    return { base64, width: canvas.width, height: canvas.height };
  }

  function hasSelectedCharacter() {
    const slug = resolveCharacterSlug(state.currentCharacter || getCharacterSlugFromUi()) || '';
    return !!String(slug).trim();
  }

  function ensureXlsxMapModal() {
    let modal = qs('comboXlsxMapModal');
    const ensureSavePresetPlacement = (root) => {
      if (!root) return;
      const groups = root.querySelector('#comboXlsxMapFieldColumns');
      if (!groups || !groups.parentNode) return;

      let row = root.querySelector('.combo-xlsx-map-preset-row');
      if (!row) {
        row = document.createElement('div');
        row.className = 'combo-xlsx-map-preset-row';
        groups.parentNode.insertBefore(row, groups);
      }

      let label = root.querySelector('.combo-xlsx-map-save-preset');
      if (!label || !label.querySelector('#comboXlsxMapSavePreset')) {
        const lang = getComboLang();
        label = document.createElement('label');
        label.className = 'combo-xlsx-map-save-preset';
        label.innerHTML = `<input type="checkbox" id="comboXlsxMapSavePreset" /> <span data-xlsx-label="xlsx_map_save_preset">${comboT('ui.xlsx_map_save_preset', lang) || 'Save this mapping'}</span>`;
      }
      row.appendChild(label);

      const actions = root.querySelector('.combo-xlsx-map-actions');
      if (actions) {
        Array.from(actions.querySelectorAll('.combo-xlsx-map-save-preset')).forEach((node) => {
          if (node !== label) node.remove();
        });
      }
    };
    if (modal) {
      ensureSavePresetPlacement(modal);
      return modal;
    }
    const lang = getComboLang();
    modal = document.createElement('div');
    modal.id = 'comboXlsxMapModal';
    modal.className = 'combo-keymap-modal combo-xlsx-map-modal hidden';
    modal.innerHTML = `
      <div class="combo-keymap-content combo-xlsx-map-content">
        <header>
          <button type="button" class="tutorial-flow-trigger tutorial-flow-trigger-modal combo-xlsx-help-trigger"
            data-tutorial-flow="import-flow" aria-label="Import guide"
            title="Import guide">?</button>
          <h3 data-xlsx-label="xlsx_map_title">${comboT('ui.xlsx_map_title', lang) || 'XLSX Column Mapping'}</h3>
        </header>
        <div class="combo-xlsx-map-meta-section">
          <p class="combo-xlsx-map-sheet">
            <span data-xlsx-label="xlsx_map_character">${comboT('ui.xlsx_map_character', lang) || 'Mapping Target'}</span>
            <strong id="comboXlsxMapSheetName">-</strong>
          </p>
          <p class="combo-xlsx-map-desc" data-xlsx-label="xlsx_map_desc">${comboT('ui.xlsx_map_desc', lang) || ''}</p>
          <div class="combo-xlsx-map-meta-row">
            <label class="combo-xlsx-map-header-label">
              <span data-xlsx-label="xlsx_map_header_row">${comboT('ui.xlsx_map_header_row', lang) || 'Header row'}</span>
              <select id="comboXlsxMapHeaderRow"></select>
            </label>
          </div>
        </div>
        <div class="combo-xlsx-map-preset-row">
          <label class="combo-xlsx-map-save-preset"><input type="checkbox" id="comboXlsxMapSavePreset" /> <span data-xlsx-label="xlsx_map_save_preset">${comboT('ui.xlsx_map_save_preset', lang) || 'Save this mapping'}</span></label>
        </div>
        <div class="combo-xlsx-map-groups" id="comboXlsxMapFieldColumns"></div>
        <div class="combo-xlsx-map-preview-wrap">
          <h4 data-xlsx-label="xlsx_map_preview">${comboT('ui.xlsx_map_preview', lang) || 'Preview (first 5 rows)'}</h4>
          <table class="combo-xlsx-map-preview-table">
            <thead>
              <tr>
                <th>#</th>
                <th data-xlsx-label="xlsx_map_raw_command">${comboT('ui.xlsx_map_raw_command', lang) || 'Raw command'}</th>
                <th data-xlsx-label="xlsx_map_norm_command">${comboT('ui.xlsx_map_norm_command', lang) || 'Normalized command'}</th>
                <th data-xlsx-label="xlsx_map_buttons">${comboT('ui.xlsx_map_buttons', lang) || 'Buttons'}</th>
                <th data-xlsx-label="xlsx_map_summary">${comboT('ui.xlsx_map_summary', lang) || 'Imported fields'}</th>
              </tr>
            </thead>
            <tbody id="comboXlsxMapPreviewBody"></tbody>
          </table>
        </div>
        <div class="combo-notation-unknown-manage">
          <h4 class="combo-notation-section-title" data-notation-label="notation_unknown_manage_title">${comboT('ui.notation_unknown_manage_title', lang) || 'Unknown Token Handling'}</h4>
          <p class="combo-notation-test-desc" data-notation-label="notation_unknown_manage_desc">${comboT('ui.notation_unknown_manage_desc', lang) || ''}</p>
          <div class="combo-notation-unknown-wrap">
            <div id="comboXlsxUnknownManageBody" class="combo-notation-unknown-grid"></div>
          </div>
          <div class="combo-notation-unknown-actions">
            <button type="button" data-action="unknown-apply" data-notation-label="notation_unknown_apply">${comboT('ui.notation_unknown_apply', lang) || 'Apply'}</button>
          </div>
        </div>
        <div class="combo-keymap-actions combo-xlsx-map-actions">
          <button type="button" data-action="apply">${comboT('ui.xlsx_map_apply', lang) || 'Import'}</button>
          <button type="button" data-action="cancel">${comboT('ui.xlsx_map_cancel', lang) || 'Close'}</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    ensureSavePresetPlacement(modal);

    modal.addEventListener('click', (ev) => {
      if (ev.target === modal) {
        closeXlsxMapModal(null);
        return;
      }
      const actionEl = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
      const action = actionEl && actionEl.dataset ? actionEl.dataset.action : '';
      if (!action) return;
      const ctx = modal._ctx || null;
      if (action === 'unknown-apply') {
        handleNotationUnknownApplyAll({}, modal);
        return;
      }
      if (action === 'cancel') {
        closeXlsxMapModal(null);
        return;
      }
      if (action === 'apply') {
        if (!ctx) {
          closeXlsxMapModal(null);
          return;
        }
        if (!ctx.mapping || !ctx.mapping.command) {
          window.alert(comboMsg('xlsx_map_required_command'));
          return;
        }
        closeXlsxMapModal({
          headerRow: ctx.headerRow,
          mapping: { ...ctx.mapping },
          savePreset: !!(modal.querySelector('#comboXlsxMapSavePreset') && modal.querySelector('#comboXlsxMapSavePreset').checked),
        });
      }
    });

    modal.addEventListener('change', (ev) => {
      const target = ev.target;
      if (!target) return;
      const ctx = modal._ctx || null;
      if (!ctx) return;
      if (target.id === 'comboXlsxMapHeaderRow') {
        const nextHeaderRow = Number(target.value) === 2 ? 2 : 1;
        ctx.headerRow = nextHeaderRow;
        applyBestMappingForHeaderRow(ctx, false);
        renderXlsxMapFieldTables(modal);
        renderXlsxMapPreview(modal);
        renderXlsxMapUnknownManage(modal);
        return;
      }
      if (target.classList.contains('combo-notation-unknown-check')) {
        handleNotationUnknownCheckboxToggle(target);
        return;
      }
      if (target.classList.contains('combo-xlsx-map-select')) {
        const field = target.dataset.field || '';
        if (!field) return;
        const value = String(target.value || '');
        if (value) ctx.mapping[field] = value;
        else delete ctx.mapping[field];
        renderXlsxMapPreview(modal);
        renderXlsxMapUnknownManage(modal);
        return;
      }
      if (target.classList.contains('combo-notation-unknown-input')) {
        handleNotationUnknownInputDraft(target);
      }
    });

    modal.addEventListener('input', (ev) => {
      const target = ev.target;
      if (!target || !target.classList) return;
      if (target.classList.contains('combo-notation-unknown-input')) {
        handleNotationUnknownInputDraft(target);
      }
    });

    window.addEventListener('resize', () => {
      const current = modal._ctx || null;
      if (!current || modal.classList.contains('hidden')) return;
      renderXlsxMapFieldTables(modal);
    });

    return modal;
  }

  function closeXlsxMapModal(result) {
    const modal = qs('comboXlsxMapModal');
    if (!modal) return;
    modal.classList.add('hidden');
    const resolve = modal._resolve;
    modal._resolve = null;
    modal._ctx = null;
    if (typeof resolve === 'function') resolve(result || null);
  }

  function getXlsxColumnOptionHtml(entries, selectedValue, lang) {
    const noneLabel = comboT('ui.xlsx_map_none', lang) || '-';
    const selected = String(selectedValue || '');
    const options = [`<option value="${XLSX_MAP_NONE_VALUE}"${selected ? '' : ' selected'}>${escapeHtml(noneLabel)}</option>`];
    (entries || []).forEach((entry) => {
      const isSelected = selected === String(entry.value) ? ' selected' : '';
      options.push(`<option value="${escapeHtml(entry.value)}"${isSelected}>${escapeHtml(entry.label)}</option>`);
    });
    return options.join('');
  }

  function normalizeImportSelectedTargets(targets, selected, options = null) {
    const allowEmpty = !!(options && options.allowEmpty);
    const allTargets = Array.isArray(targets)
      ? Array.from(new Set(targets.map((slug) => String(slug || '').trim()).filter(Boolean)))
      : [];
    if (!allTargets.length) return [];
    const source = Array.isArray(selected) ? selected : [];
    const cleaned = Array.from(new Set(
      source
        .map((slug) => String(slug || '').trim())
        .filter((slug) => slug && allTargets.includes(slug)),
    ));
    if (cleaned.length) return cleaned;
    if (allowEmpty) return [];
    return allTargets.slice();
  }

  function setXlsxImportTargetSelection(modal, ctx, selected) {
    const targets = Array.isArray(ctx.importTargets) ? ctx.importTargets : [];
    ctx.importSelected = normalizeImportSelectedTargets(targets, selected, { allowEmpty: true });
    const list = modal && modal.querySelector('#comboXlsxMapTargetList');
    if (!list) return;
    const selectedSet = new Set(ctx.importSelected);
    list.querySelectorAll('input.combo-xlsx-map-target-check').forEach((input) => {
      const value = String(input.value || '').trim();
      input.checked = !!value && selectedSet.has(value);
    });
  }

  function renderXlsxImportTargetChecklist(modal, ctx) {
    const panel = modal.querySelector('.combo-xlsx-map-target-panel');
    const actions = modal.querySelector('.combo-xlsx-map-target-actions');
    const wrap = modal.querySelector('#comboXlsxMapTargetWrap');
    const list = modal.querySelector('#comboXlsxMapTargetList');
    if (!wrap || !list) return;
    const targets = Array.isArray(ctx.importTargets) ? ctx.importTargets : [];
    if (!targets.length) {
      if (panel) panel.classList.add('hidden');
      if (actions) actions.classList.add('hidden');
      wrap.classList.add('hidden');
      list.innerHTML = '';
      ctx.importSelected = [];
      return;
    }
    if (panel) panel.classList.remove('hidden');
    if (actions) actions.classList.remove('hidden');
    wrap.classList.remove('hidden');
    ctx.importSelected = normalizeImportSelectedTargets(targets, ctx.importSelected, { allowEmpty: true });
    const selectedSet = new Set(ctx.importSelected);
    const rows = [];
    targets.forEach((slug) => {
      const label = getCharacterLabel(slug) || slug;
      const checked = selectedSet.has(slug) ? 'checked' : '';
      rows.push(`<label class="combo-xlsx-map-target-item">
        <input type="checkbox" class="combo-xlsx-map-target-check" value="${escapeHtml(slug)}" ${checked}>
        <span>${escapeHtml(label)}</span>
      </label>`);
    });
    list.innerHTML = rows.join('');
  }

  function updateXlsxImportTargetSelection(modal, ctx, changedInput) {
    void changedInput;
    const targets = Array.isArray(ctx.importTargets) ? ctx.importTargets : [];
    const list = modal.querySelector('#comboXlsxMapTargetList');
    if (!list || !targets.length) return;
    const selected = Array.from(list.querySelectorAll('input.combo-xlsx-map-target-check'))
      .filter((el) => el.checked)
      .map((el) => String(el.value || '').trim())
      .filter(Boolean);
    setXlsxImportTargetSelection(modal, ctx, selected);
  }

  function getXlsxMapFieldColumnCount(modal) {
    const content = modal.querySelector('.combo-xlsx-map-content');
    const width = content && content.clientWidth ? content.clientWidth : (window.innerWidth || 1200);
    if (width >= 1800) return 5;
    if (width >= 1450) return 4;
    if (width >= 1080) return 3;
    if (width >= 780) return 2;
    return 1;
  }

  function getXlsxMapSheetLabel(sheetName) {
    const raw = String(sheetName || '').trim();
    const slug = resolveCharacterSlug(raw) || '';
    const label = slug ? (getCharacterLabel(slug) || slug) : '';
    if (!label && !raw) return '-';
    if (label && raw && label !== raw) return `${label} (${raw})`;
    return label || raw;
  }

  function renderXlsxMapFieldTables(modal) {
    const ctx = modal && modal._ctx;
    if (!ctx) return;
    const lang = getComboLang();
    const entries = ctx.entriesByRow[ctx.headerRow] || [];
    const columnWrap = modal.querySelector('#comboXlsxMapFieldColumns');
    if (!columnWrap) return;
    const content = modal.querySelector('.combo-xlsx-map-content');
    const contentWidth = content && content.clientWidth ? content.clientWidth : (window.innerWidth || 1200);
    const estimatedCellWidth = Math.max(1, Math.floor(contentWidth / 9));
    const shouldStackPulldown = estimatedCellWidth < 165;
    const buildLayoutCell = (field, colspan = 1) => {
      if (!field) return `<td class="combo-xlsx-map-layout-empty" colspan="${Math.max(1, colspan)}"></td>`;
      const selected = ctx.mapping[field] || XLSX_MAP_NONE_VALUE;
      const required = field === 'command' ? ' <span class="req">*</span>' : '';
      const selectHtml = getXlsxColumnOptionHtml(entries, selected, lang);
      return `<td class="combo-xlsx-map-layout-cell" colspan="${Math.max(1, colspan)}" data-field="${escapeHtml(field)}">
        <div class="combo-xlsx-map-layout-cell-inner">
          <span class="combo-xlsx-map-layout-label">${escapeHtml(getXlsxFieldLabel(field, lang))}${required}</span>
          <select class="combo-xlsx-map-select" data-field="${escapeHtml(field)}">${selectHtml}</select>
        </div>
      </td>`;
    };
    const sectionLabel = (jp, en) => escapeHtml(lang === 'en' ? en : jp);
    columnWrap.innerHTML = `
      <table class="combo-xlsx-map-layout-table${shouldStackPulldown ? ' stack' : ''}">
        <tbody>
          <tr>
            ${buildLayoutCell('command', 2)}
            ${buildLayoutCell('combo_notes', 1)}
            ${buildLayoutCell(null, 6)}
          </tr>
          <tr class="combo-xlsx-map-layout-section">
            <th colspan="9">${sectionLabel('条件', 'Conditions')}</th>
          </tr>
          <tr>
            ${buildLayoutCell('control_mode')}
            ${buildLayoutCell('distance')}
            ${buildLayoutCell('position')}
            ${buildLayoutCell('counter_type')}
            ${buildLayoutCell('bo_state')}
            ${buildLayoutCell('drive_req')}
            ${buildLayoutCell('sa_req')}
            ${buildLayoutCell('vs_character')}
            ${buildLayoutCell('special_condition')}
          </tr>
          <tr class="combo-xlsx-map-layout-section split">
            <th colspan="5">${sectionLabel('ダメージ', 'Damage')}</th>
            <th colspan="3">${sectionLabel('ダメージ(CA)', 'Damage (CA)')}</th>
            <th class="empty"></th>
          </tr>
          <tr>
            ${buildLayoutCell('damage_jp')}
            ${buildLayoutCell('damage_bo_guard')}
            ${buildLayoutCell('damage_normal')}
            ${buildLayoutCell('damage_counter')}
            ${buildLayoutCell('damage_punish')}
            ${buildLayoutCell('damage_normal_ca')}
            ${buildLayoutCell('damage_counter_ca')}
            ${buildLayoutCell('damage_punish_ca')}
            ${buildLayoutCell(null)}
          </tr>
          <tr class="combo-xlsx-map-layout-section split">
            <th colspan="3">${sectionLabel('ダメージ(毒)', 'Damage (Poison)')}</th>
            <th colspan="3">${sectionLabel('ダメージ(毒/CA)', 'Damage (Poison/CA)')}</th>
            <th class="empty" colspan="3"></th>
          </tr>
          <tr>
            ${buildLayoutCell('damage_poison_normal')}
            ${buildLayoutCell('damage_poison_counter')}
            ${buildLayoutCell('damage_poison_punish')}
            ${buildLayoutCell('damage_poison_normal_ca')}
            ${buildLayoutCell('damage_poison_counter_ca')}
            ${buildLayoutCell('damage_poison_punish_ca')}
            ${buildLayoutCell(null)}
            ${buildLayoutCell(null)}
            ${buildLayoutCell(null)}
            ${buildLayoutCell(null)}
          </tr>
          <tr class="combo-xlsx-map-layout-section split">
            <th colspan="6">${sectionLabel('Dゲージ', 'D Gauge')}</th>
            <th colspan="2">${sectionLabel('SAゲージ', 'SA Gauge')}</th>
            <th class="empty"></th>
          </tr>
          <tr>
            ${buildLayoutCell('d_guard')}
            ${buildLayoutCell('d_normal')}
            ${buildLayoutCell('d_pc')}
            ${buildLayoutCell('drive_delta')}
            ${buildLayoutCell('drive_delta_opponent')}
            ${buildLayoutCell('drive_efficiency')}
            ${buildLayoutCell('sa_delta')}
            ${buildLayoutCell('sa_delta_opponent')}
            ${buildLayoutCell(null)}
          </tr>
          <tr class="combo-xlsx-map-layout-section">
            <th colspan="9">${sectionLabel('その他', 'Other')}</th>
          </tr>
          <tr>
            ${buildLayoutCell('carry_distance')}
            ${buildLayoutCell('end_distance')}
            ${buildLayoutCell('frame_adv')}
            ${buildLayoutCell('opponent_state')}
            ${buildLayoutCell('safe_jump')}
            ${buildLayoutCell('side_switch')}
            ${buildLayoutCell('interrupt')}
            ${buildLayoutCell('oki')}
            ${buildLayoutCell('game_version')}
          </tr>
        </tbody>
      </table>
    `;
  }

  function renderXlsxMapPreview(modal) {
    const ctx = modal && modal._ctx;
    if (!ctx) return;
    const body = modal.querySelector('#comboXlsxMapPreviewBody');
    if (!body) return;
    const { sheet, headerRow, mapping } = ctx;
    const previewRows = [];
    const maxRow = Number(sheet && sheet.rowCount) || 0;
    let added = 0;
    for (let rowNumber = headerRow + 1; rowNumber <= maxRow && added < 5; rowNumber += 1) {
      const row = sheet.getRow(rowNumber);
      if (!row) continue;
      const rawCommand = String(getMappedCellValue(row, mapping.command) || '').trim();
      if (!rawCommand) continue;
      const normalized = normalizeCommandForStorage(rawCommand).canonical;
      const normalizedCanonical = canonicalizeCommandForStorage(String(normalized || ''));
      if (!hasImportableCommandText(normalizedCanonical)) continue;
      const buttonsHtml = normalizedCanonical
        ? renderNotationButtonsFromCanonical(normalizedCanonical, getComboLang())
        : '-';
      const summaryParts = [];
      XLSX_MAP_ALL_FIELDS.forEach((field) => {
        if (field === 'command' || field === 'buttons') return;
        const mapValue = mapping[field];
        if (!mapValue) return;
        const raw = getMappedCellValue(row, mapValue);
        if (!raw) return;
        summaryParts.push(`${getXlsxFieldLabel(field)}: ${raw}`);
      });
      previewRows.push({
        rowNumber,
        rawCommand,
        normalized: normalizedCanonical,
        buttonsHtml,
        summary: summaryParts.join(' / '),
      });
      added += 1;
    }
    if (!previewRows.length) {
      body.innerHTML = '<tr><td colspan="5">-</td></tr>';
      return;
    }
    body.innerHTML = previewRows.map((item) => `<tr>
      <td>${item.rowNumber}</td>
      <td>${escapeHtml(item.rawCommand || '-')}</td>
      <td>${escapeHtml(item.normalized || '-')}</td>
      <td class="combo-notation-buttons"><div class="combo-notation-buttons-wrap">${item.buttonsHtml || '-'}</div></td>
      <td>${escapeHtml(item.summary || '-')}</td>
    </tr>`).join('');
  }

  function renderXlsxMapUnknownManage(modal) {
    const ctx = modal && modal._ctx ? modal._ctx : null;
    if (!ctx) return;
    buildNotationPreviewFromXlsxContext(ctx, 120);
    renderNotationUnknownManageRows(modal);
  }

  function buildNotationPreviewFromXlsxContext(ctx, maxRows = 120) {
    if (!ctx || !ctx.sheet || !ctx.mapping || !ctx.mapping.command) {
      resetNotationImportPreview();
      return { count: 0, unknown: new Set() };
    }
    resetNotationImportPreview();
    const unknown = new Set();
    const rowLimit = Math.max(1, Number(maxRows) || 120);
    const headerRow = Number(ctx.headerRow) === 2 ? 2 : 1;
    const maxRow = Number(ctx.sheet.rowCount) || 0;
    let added = 0;
    for (let rowNumber = headerRow + 1; rowNumber <= maxRow && added < rowLimit; rowNumber += 1) {
      const row = ctx.sheet.getRow(rowNumber);
      if (!row) continue;
      const rawCommand = String(getMappedCellValue(row, ctx.mapping.command) || '').trim();
      if (!rawCommand) continue;
      const normalized = normalizeCommandForStorage(rawCommand, unknown);
      if (!hasImportableCommandText(normalized && normalized.canonical ? normalized.canonical : '')) continue;
      recordNotationImportPreview(rawCommand, normalized);
      added += 1;
    }
    return { count: added, unknown };
  }

  async function openNotationManagerFromXlsxModal(modal) {
    const ctx = modal && modal._ctx ? modal._ctx : null;
    if (!ctx || !ctx.mapping || !ctx.mapping.command) {
      window.alert(comboMsg('xlsx_map_required_command'));
      return;
    }
    const loaded = await ensureNotationDictionaryLoaded();
    if (!loaded) {
      window.alert(comboMsg('notation_load_failed'));
      return;
    }
    const previewInfo = buildNotationPreviewFromXlsxContext(ctx, 120);
    await openNotationManager();
  }

  function applyBestMappingForHeaderRow(ctx, preserve = true) {
    if (!ctx) return;
    const entries = ctx.entriesByRow[ctx.headerRow] || [];
    const signature = ctx.signatureByRow[ctx.headerRow] || '';
    const preset = findXlsxPresetBySignature(signature);
    const suggested = preset
      ? sanitizeXlsxMapping(preset.map || {}, entries)
      : sanitizeXlsxMapping(suggestXlsxMapping(entries), entries);
    const current = preserve ? sanitizeXlsxMapping(ctx.mapping || {}, entries) : {};
    ctx.mapping = { ...suggested, ...current };
    ctx.activeSignature = signature;
    ctx.activePreset = preset || null;
  }

  async function openXlsxMapModal(context) {
    const modal = ensureXlsxMapModal();
    return await new Promise((resolve) => {
      const ctx = {
        sheet: context.sheet,
        sheetName: context.sheetName || '',
        entriesByRow: context.entriesByRow || {},
        signatureByRow: context.signatureByRow || {},
        headerRow: Number(context.headerRow) === 2 ? 2 : 1,
        mapping: sanitizeXlsxMapping(context.initialMap || {}, context.entriesByRow[Number(context.headerRow) === 2 ? 2 : 1] || []),
        activeSignature: '',
        activePreset: null,
      };
      modal._resolve = resolve;
      modal._ctx = ctx;
      const sheetNameEl = modal.querySelector('#comboXlsxMapSheetName');
      if (sheetNameEl) sheetNameEl.textContent = getXlsxMapSheetLabel(ctx.sheetName);
      const headerSelect = modal.querySelector('#comboXlsxMapHeaderRow');
      if (headerSelect) {
        const rowOptions = [1, 2]
          .filter((rowNum) => (ctx.entriesByRow[rowNum] || []).some((entry) => String(entry.header || '').trim()));
        const options = (rowOptions.length ? rowOptions : [1]).map((rowNum) =>
          `<option value="${rowNum}">${rowNum}</option>`);
        headerSelect.innerHTML = options.join('');
        headerSelect.value = rowOptions.includes(ctx.headerRow) ? String(ctx.headerRow) : String(rowOptions[0] || 1);
        ctx.headerRow = Number(headerSelect.value) === 2 ? 2 : 1;
      }
      const savePresetCheck = modal.querySelector('#comboXlsxMapSavePreset');
      if (savePresetCheck) savePresetCheck.checked = false;
      applyBestMappingForHeaderRow(ctx, true);
      renderXlsxMapFieldTables(modal);
      renderXlsxMapPreview(modal);
      renderXlsxMapUnknownManage(modal);
      applyComboUiLabels(getComboLang());
      modal.classList.remove('hidden');
    });
  }

  async function resolveSheetMapping(sheet, importSelection = null) {
    void importSelection;
    const maxCol = getSheetMaxColumn(sheet, [1, 2]);
    const entriesByRow = {
      1: buildSheetHeaderEntries(sheet, 1, maxCol),
      2: buildSheetHeaderEntries(sheet, 2, maxCol),
    };
    const signatureByRow = {
      1: buildHeaderSignatureFromEntries(entriesByRow[1]),
      2: buildHeaderSignatureFromEntries(entriesByRow[2]),
    };
    const preferredHeaderRow = chooseLikelyHeaderRow(entriesByRow);
    const rowOrder = preferredHeaderRow === 2 ? [2, 1] : [1, 2];
    for (let i = 0; i < rowOrder.length; i += 1) {
      const rowNum = rowOrder[i];
      const signature = signatureByRow[rowNum];
      const preset = findXlsxPresetBySignature(signature);
      if (!preset) continue;
      const mapping = sanitizeXlsxMapping(preset.map || {}, entriesByRow[rowNum]);
      if (!mapping.command) continue;
      return {
        headerRow: rowNum,
        mapping,
        signature,
        savePreset: false,
      };
    }

    const defaultEntries = entriesByRow[preferredHeaderRow] || [];
    const initialMap = sanitizeXlsxMapping(suggestXlsxMapping(defaultEntries), defaultEntries);
    const selected = await openXlsxMapModal({
      sheet,
      sheetName: sheet && sheet.name ? sheet.name : '',
      entriesByRow,
      signatureByRow,
      headerRow: preferredHeaderRow,
      initialMap,
    });
    if (!selected) return null;
    const headerRow = Number(selected.headerRow) === 2 ? 2 : 1;
    const entries = entriesByRow[headerRow] || [];
    const signature = signatureByRow[headerRow] || '';
    const mapping = sanitizeXlsxMapping(selected.mapping || {}, entries);
    if (!mapping.command) {
      window.alert(comboMsg('xlsx_map_required_command'));
      return null;
    }
    if (selected.savePreset) {
      upsertXlsxPreset({
        name: `Sheet ${sheet && sheet.name ? sheet.name : ''}`.trim() || 'Preset',
        headerSignature: signature,
        headerRow,
        map: mapping,
      });
    }
    return {
      headerRow,
      mapping,
      signature,
      savePreset: !!selected.savePreset,
    };
  }

  function handleImport(ev) {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    flushAutosaveNow();
    if (!hasSelectedCharacter()) {
      window.alert(comboMsg('import_select_character'));
      if (ui.importInput) ui.importInput.value = '';
      return;
    }
    const name = file.name.toLowerCase();
    resetNotationImportPreview();
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        state.notationUnknownTerms = new Set();
        const notationReady = await ensureNotationDictionaryLoaded();
        if (!notationReady) {
          showExportToast(comboMsg('notation_load_failed'), true, { dim: false });
        }
        if (name.endsWith('.json')) {
          const text = String(reader.result || '');
          await importJson(text);
        } else if (name.endsWith('.xlsx')) {
          const buffer = reader.result;
          await importXlsx(buffer);
        } else {
          window.alert(comboMsg('import_filetype_only'));
        }
        renderNotationImportPreviewRows();
      } finally {
        const shouldHydrateVisuals = state.pendingPostImportVisualHydration === true;
        state.pendingPostImportVisualHydration = false;
        if (shouldHydrateVisuals) queuePostImportVisualHydration();
        ui.importInput.value = '';
      }
    };
    if (name.endsWith('.xlsx')) {
      reader.readAsArrayBuffer(file);
    } else {
      reader.readAsText(file);
    }
  }

  async function importJson(text) {
    try {
      const data = JSON.parse(text);
      const normalize = (c) => {
        const combo = { ...defaultCombo(), ...c };
        mergeRemovedCounterFieldsIntoPunish(combo);
        stripRemovedComboFields(combo);
        return combo;
      };
      const currentSlug = state.currentCharacter || getCharacterSlugFromUi();
      const unknownCollector = state.notationUnknownTerms || null;
      const previewRecorder = recordNotationImportPreview;
      if (Array.isArray(data)) {
        snapshotImportBackup(currentSlug);
        await applyImportedCombos(normalizeImportedCombos(data.map((c) => normalize(c)), unknownCollector, previewRecorder));
      } else if (data && Array.isArray(data.combos)) {
        snapshotImportBackup(currentSlug);
        await applyImportedCombos(normalizeImportedCombos(data.combos.map((c) => normalize(c)), unknownCollector, previewRecorder));
      } else if (data && Array.isArray(data.characters)) {
        const detected = [];
        data.characters.forEach((entry) => {
          if (!entry || !entry.character || !Array.isArray(entry.combos) || !entry.combos.length) return;
          const slug = resolveCharacterSlug(entry.character) || entry.character;
          if (!slug) return;
          detected.push(slug);
        });
        const selectedTargetsList = await chooseImportTarget(detected);
        if (selectedTargetsList == null) return;
        const selectedTargets = new Set(
          Array.isArray(selectedTargetsList) ? selectedTargetsList : [],
        );
        if (!selectedTargets.size) return;
        const touched = new Set();
        for (const entry of data.characters) {
          if (!entry || !entry.character || !Array.isArray(entry.combos)) continue;
          const slug = resolveCharacterSlug(entry.character) || entry.character;
          if (!slug) continue;
          if (!selectedTargets.has(slug)) continue;
          if (!touched.has(slug)) {
            snapshotImportBackup(slug);
            touched.add(slug);
          }
          const normalized = normalizeImportedCombos(entry.combos.map((c) => normalize(c)), unknownCollector, previewRecorder);
          if (slug === currentSlug) {
            await appendImportedCombos(normalized);
          } else {
            appendCombosToStorage(slug, normalized);
          }
        }
      }
    } catch { }
  }

  async function importXlsx(buffer) {
    try {
      await ensureVendorLoaded({ excel: true });
    } catch { }
    if (!window.ExcelJS) {
      window.alert(comboMsg('import_exceljs_missing'));
      return;
    }
    try {
      const workbook = new window.ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      if (!workbook.worksheets.length) {
        window.alert(comboMsg('import_sheet_not_found'));
        return;
      }
      const detectedSlugs = Array.from(new Set(
        workbook.worksheets
          .map((sheet) => resolveCharacterSlug(sheet.name))
          .filter(Boolean),
      ));
      const selectedTargetsList = await chooseImportTarget(detectedSlugs);
      if (selectedTargetsList == null) return;
      const selectedTargets = new Set(
        Array.isArray(selectedTargetsList) ? selectedTargetsList : [],
      );
      if (!selectedTargets.size) return;
      const sheetCombos = new Map();
      const unknownSheetsDetected = [];
      let canceled = false;
      for (const sheet of workbook.worksheets) {
        const slug = resolveCharacterSlug(sheet.name);
        if (!slug) {
          unknownSheetsDetected.push(sheet.name || '(no name)');
          continue;
        }
        if (!selectedTargets.has(slug)) {
          continue;
        }
        const combos = await parseSheetToCombos(sheet, null);
        if (combos == null) {
          canceled = true;
          break;
        }
        if (!combos.length) continue;
        if (!sheetCombos.has(slug)) sheetCombos.set(slug, []);
        sheetCombos.get(slug).push(...combos);
      }
      if (canceled) return;
      if (unknownSheetsDetected.length && selectedTargets.size === detectedSlugs.length) {
        window.alert(comboMsg('import_unknown_sheets', { sheets: unknownSheetsDetected.join(', ') }));
        return;
      }
      if (!sheetCombos.size) {
        window.alert(comboMsg('import_no_importable'));
        return;
      }
      const currentSlug = state.currentCharacter || getCharacterSlugFromUi();
      const tasks = [];
      sheetCombos.forEach((combos, slug) => {
        snapshotImportBackup(slug);
      });
      sheetCombos.forEach((combos, slug) => {
        if (slug === currentSlug) {
          tasks.push(appendImportedCombos(combos));
        } else {
          appendCombosToStorage(slug, combos);
        }
      });
      if (tasks.length) {
        for (let i = 0; i < tasks.length; i += 1) {
          await tasks[i];
        }
      }
    } catch {
      window.alert(comboMsg('import_xlsx_failed'));
    }
  }

  async function applyImportedCombos(combos) {
    if (!Array.isArray(combos)) return;
    const sanitized = combos
      .map((c) => {
        const combo = { ...defaultCombo(), ...(c || {}) };
        mergeRemovedCounterFieldsIntoPunish(combo);
        stripRemovedComboFields(combo);
        return combo;
      })
      .filter((combo) => hasImportableCommandText(combo.command));
    if (!sanitized.length) return;
    await withImportApplyLoading(async () => {
      resetHydrationState();
      state.combos = sanitized;
      if (isVirtualScrollEnabled()) {
        const fill = Number(state.virtual.avgHeight) || 72;
        state.virtual.rowHeights = new Array(state.combos.length).fill(fill);
        state.virtual.needsPrefixRebuild = true;
      }
      resetRenderLimitForCurrentData({ keepCurrent: false });
      const renderTarget = getRenderTargetCount();
      trimGroupCount(renderTarget);
      if (renderTarget > CHUNKED_APPLY_THRESHOLD) {
        await ensureGroupCountChunked(renderTarget);
      } else {
        ensureGroupCount(renderTarget);
      }
      if (!isVirtualScrollEnabled() && state.combos.length < state.groups.length) {
        const missing = state.groups.length - state.combos.length;
        for (let i = 0; i < missing; i += 1) {
          state.combos.push(defaultCombo());
        }
      }
      persist();
      state.pendingPostImportVisualHydration = true;
      if (state.groups.length > CHUNKED_APPLY_THRESHOLD) {
        await applyStateToTableChunked(TABLE_APPLY_CHUNK, null, 0, state.groups.length, {
          skipHeavyVisuals: true,
          skipDerivedCalc: true,
        });
      } else {
        applyStateToTable({ skipHeavyVisuals: true, skipDerivedCalc: true });
      }
      updateEmptyGroups();
      applyFilters();
      updateLoadMoreControl();
      setSelectedGroup(0);
    });
  }

  async function appendImportedCombos(combos) {
    if (!Array.isArray(combos) || !combos.length) return;
    const sanitized = combos
      .map((c) => {
        const combo = { ...defaultCombo(), ...(c || {}) };
        mergeRemovedCounterFieldsIntoPunish(combo);
        stripRemovedComboFields(combo);
        return combo;
      })
      .filter((combo) => hasImportableCommandText(combo.command));
    if (!sanitized.length) return;
    await withImportApplyLoading(async () => {
      resetHydrationState();
      const next = sanitized.map((c) => ({ ...defaultCombo(), ...c, _manual: true }));
      const current = Array.isArray(state.combos) ? state.combos.slice() : [];
      while (current.length && isComboBlank(current[current.length - 1])) {
        current.pop();
      }
      state.combos = current.concat(next);
      if (isVirtualScrollEnabled()) {
        const fill = Number(state.virtual.avgHeight) || 72;
        if (!Array.isArray(state.virtual.rowHeights)) state.virtual.rowHeights = [];
        while (state.virtual.rowHeights.length < state.combos.length) {
          state.virtual.rowHeights.push(fill);
        }
        state.virtual.needsPrefixRebuild = true;
      }
      resetRenderLimitForCurrentData();
      const renderTarget = getRenderTargetCount();
      trimGroupCount(renderTarget);
      if (renderTarget > CHUNKED_APPLY_THRESHOLD) {
        await ensureGroupCountChunked(renderTarget);
      } else {
        ensureGroupCount(renderTarget);
      }
      persist();
      state.pendingPostImportVisualHydration = true;
      if (state.groups.length > CHUNKED_APPLY_THRESHOLD) {
        await applyStateToTableChunked(TABLE_APPLY_CHUNK, null, 0, state.groups.length, {
          skipHeavyVisuals: true,
          skipDerivedCalc: true,
        });
      } else {
        applyStateToTable({ skipHeavyVisuals: true, skipDerivedCalc: true });
      }
      updateEmptyGroups();
      applyFilters();
      updateLoadMoreControl();
      setSelectedGroup(0);
    });
  }

  function appendCombosToStorage(slug, combos) {
    if (!slug || !Array.isArray(combos) || !combos.length) return;
    const sanitized = combos
      .map((c) => ({ ...defaultCombo(), ...(c || {}) }))
      .filter((combo) => hasImportableCommandText(combo.command));
    if (!sanitized.length) return;
    try {
      const key = getStorageKey(slug);
      const raw = localStorage.getItem(key);
      let existing = [];
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.combos)) {
          existing = parsed.combos.map((c) => {
            const next = { ...defaultCombo(), ...c };
            mergeRemovedCounterFieldsIntoPunish(next);
            stripRemovedComboFields(next);
            return next;
          });
        }
      }
      while (existing.length && isComboBlank(existing[existing.length - 1])) {
        existing.pop();
      }
      const next = sanitized.map((c) => {
        const combo = { ...defaultCombo(), ...c, _manual: true };
        mergeRemovedCounterFieldsIntoPunish(combo);
        stripRemovedComboFields(combo);
        return combo;
      });
      localStorage.setItem(key, JSON.stringify({ combos: existing.concat(next) }));
    } catch { }
  }

  async function parseSheetToCombos(sheet, importSelection = null) {
    if (!sheet) return [];
    const headerRow = sheet.getRow(1);
    const subHeaderRow = sheet.getRow(2);
    const exportLike = rowHasText(subHeaderRow, ['操作方法', 'M/C', 'Control'])
      || (rowHasText(headerRow, ['コンボ', 'Combo']) && rowHasText(headerRow, ['条件', 'Conditions']));
    if (exportLike) {
      return parseExportSheetToCombos(sheet, headerRow, subHeaderRow);
    }
    const selected = await resolveSheetMapping(sheet, importSelection);
    if (!selected) return null;
    return parseMappedSheetToCombos(sheet, selected.headerRow, selected.mapping);
  }

  function parseMappedSheetToCombos(sheet, headerRow, mapping) {
    const combos = [];
    if (!sheet || !mapping || !mapping.command) return combos;
    const unknownCollector = state.notationUnknownTerms || null;
    const maxRow = Number(sheet.rowCount) || 0;
    for (let rowNumber = Number(headerRow || 1) + 1; rowNumber <= maxRow; rowNumber += 1) {
      const row = sheet.getRow(rowNumber);
      if (!row) continue;
      const combo = defaultCombo();
      let hasValue = false;
      XLSX_MAP_ALL_FIELDS.forEach((field) => {
        const mapValue = mapping[field];
        if (!mapValue) return;
        const rawValue = getMappedCellValue(row, mapValue);
        if (!rawValue) return;
        hasValue = true;
        if (field === 'command') {
          const normalized = normalizeCommandForStorage(rawValue, unknownCollector);
          if (!hasImportableCommandText(normalized && normalized.canonical ? normalized.canonical : '')) return;
          combo.command = normalized.canonical;
          recordNotationImportPreview(rawValue, normalized);
          return;
        }
        if (field === 'buttons') {
          combo.buttons = normalizeButtonsForStorage(rawValue, unknownCollector);
          return;
        }
        if (field === 'control_mode') {
          combo[field] = normalizeControlModeValue(rawValue);
          return;
        }
        if (NUMERIC_FIELDS.has(field)) {
          combo[field] = formatNumberText(rawValue);
          return;
        }
        combo[field] = String(rawValue).trim();
      });
      if (!hasValue) continue;
      if (!hasImportableCommandText(combo.command)) continue;
      if (!String(combo.buttons || '').trim()) combo.buttons = combo.command;
      ensureComboControlMode(combo);
      combo._manual = true;
      combos.push(combo);
    }
    return combos;
  }

  function parseExportSheetToCombos(sheet, headerRow, subHeaderRow) {
    const combos = [];
    const unknownCollector = state.notationUnknownTerms || null;
    const fieldStartCol = findColumnIndex(subHeaderRow, ['操作方法', 'M/C', 'Control']) || 3;
    const versionCol = findColumnIndex(headerRow, ['Ver', 'Ver.']);
    const dataStart = findFirstDataRow(sheet);
    let current = null;

    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber < dataStart) return;
      const label = normalizeLabel(getCellText(row.getCell(1)));
      if (!label) return;
      if (label.includes('コマンド') || label.includes('command')) {
        const command = getCellText(row.getCell(2));
        if (!command) return;
        current = defaultCombo();
        const normalized = normalizeCommandForStorage(command, unknownCollector);
        if (!hasImportableCommandText(normalized && normalized.canonical ? normalized.canonical : '')) {
          current = null;
          return;
        }
        current.command = normalized.canonical;
        current.buttons = normalized.canonical;
        recordNotationImportPreview(command, normalized);
        FIELD_ORDER.forEach((field, idx) => {
          const col = fieldStartCol + idx;
          const value = getCellText(row.getCell(col));
          if (!value) return;
          if (NUMERIC_FIELDS.has(field)) {
            current[field] = formatNumberText(value);
          } else {
            current[field] = value;
          }
        });
        if (versionCol) {
          const versionValue = getCellText(row.getCell(versionCol));
          if (versionValue) current.game_version = versionValue;
        }
        ensureComboControlMode(current);
        current._manual = true;
        combos.push(current);
        return;
      }
      if ((label.includes('備考') || label.includes('note')) && current) {
        const notes = getCellText(row.getCell(2));
        if (notes) current.combo_notes = notes;
      }
    });
    return combos;
  }

  function findFirstDataRow(sheet) {
    const max = sheet.rowCount || 0;
    for (let rowNumber = 3; rowNumber <= max; rowNumber += 1) {
      const row = sheet.getRow(rowNumber);
      const label = normalizeLabel(getCellText(row.getCell(1)));
      if (label && (label.includes('コマンド') || label.includes('フレーム') || label.includes('備考'))) {
        return rowNumber;
      }
    }
    return 3;
  }

  function getCellText(cell) {
    if (!cell) return '';
    const text = cell.text != null ? cell.text : cell.value;
    return String(text == null ? '' : text).trim();
  }

  function rowHasText(row, candidates) {
    if (!row) return false;
    const terms = (candidates || []).map((c) => String(c));
    let found = false;
    row.eachCell({ includeEmpty: false }, (cell) => {
      const value = getCellText(cell);
      if (!value) return;
      if (terms.some((term) => value.includes(term))) {
        found = true;
      }
    });
    return found;
  }

  function findColumnIndex(row, candidates) {
    if (!row) return null;
    const terms = (candidates || []).map((c) => normalizeLabel(c));
    let match = null;
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const value = normalizeLabel(getCellText(cell));
      if (!value) return;
      if (terms.some((term) => value.includes(term))) {
        if (match == null) match = colNumber;
      }
    });
    return match;
  }

  function normalizeLabel(value) {
    return String(value || '')
      .replace(/\s+/g, '')
      .replace(/\u00a0/g, '')
      .toLowerCase();
  }

  function resolveCharacterSlug(name) {
    const raw = String(name || '').trim();
    if (!raw) return '';
    const normalize = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const target = normalize(raw);
    const aliases = {
      viper: 'cviper',
      honda: 'ehonda',
      vega: 'vega_mbison',
      gouki: 'gouki_akuma',
      akuma: 'gouki_akuma',
      bison: 'vega_mbison',
    };
    if (aliases[target]) return aliases[target];
    const cards = Array.from(document.querySelectorAll('.char-card'));
    const direct = cards.find((card) => normalize(card.getAttribute('data-char')) === target);
    if (direct) return direct.getAttribute('data-char');
    const byLabel = cards.find((card) => {
      const label = card.querySelector('span')?.textContent || '';
      const alt = card.querySelector('img')?.getAttribute('alt') || '';
      return normalize(label) === target || normalize(alt) === target;
    });
    if (byLabel) return byLabel.getAttribute('data-char');
    const fallback = raw.toLowerCase();
    if (/^[a-z0-9_-]+$/.test(fallback) && !/select_character|selectchar/.test(fallback)) {
      return fallback;
    }
    return '';
  }


  function downloadFile(name, type, content) {
    const blob = content instanceof Blob ? content : new Blob([content], { type });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(link.href);
  }

  function buildExportFilename(base, ext, slugOverride) {
    const raw = slugOverride || state.currentCharacter || getCharacterSlugFromUi();
    const safe = String(raw || 'unknown')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_');
    return `${base}_${safe}.${ext}`;
  }

  function loadKeymaps() {
    if (state.keymaps) return;
    const raw = localStorage.getItem(KEYMAP_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          state.keymaps = {
            keyboard: normalizeDeviceKeymap('keyboard', parsed.keyboard),
            ps5: normalizeDeviceKeymap('ps5', parsed.ps5),
            xbox: normalizeDeviceKeymap('xbox', {
              ...(parsed.xinput || {}),
              ...(parsed.xbox || {}),
            }),
            dinput: normalizeDeviceKeymap('dinput', parsed.dinput),
          };
          return;
        }
      } catch { }
    }
    state.keymaps = {
      keyboard: normalizeDeviceKeymap('keyboard', null),
      ps5: normalizeDeviceKeymap('ps5', null),
      xbox: normalizeDeviceKeymap('xbox', null),
      dinput: normalizeDeviceKeymap('dinput', null),
    };
  }

  function saveKeymaps() {
    if (!state.keymaps) return;
    localStorage.setItem(KEYMAP_KEY, JSON.stringify(state.keymaps));
  }

  function openKeymapModal() {
    let modal = qs('comboKeymapModal');
    if (!modal) {
      const active = getComboLang();
      const title = comboT('ui.keymap_title', active) || 'Customize Input';
      const saveLabel = comboT('ui.keymap_save', active) || 'Save';
      const cancelLabel = comboT('ui.keymap_cancel', active) || 'Cancel';
      modal = document.createElement('div');
      modal.id = 'comboKeymapModal';
      modal.className = 'combo-keymap-modal hidden';
      modal.innerHTML = `
        <div class="combo-keymap-content">
          <header>
            <button type="button" class="tutorial-flow-trigger tutorial-flow-trigger-modal combo-keymap-help-trigger"
              data-tutorial-flow="hotkey-customize" aria-label="Hotkey customize guide"
              title="Hotkey customize guide">?</button>
            <h3>${title}</h3>
          </header>
          <div id="comboKeymapGrid" class="combo-keymap-grid"></div>
          <div class="combo-keymap-actions">
            <button type="button" data-action="save">${saveLabel}</button>
            <button type="button" data-action="close">${cancelLabel}</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
      modal.addEventListener('click', (ev) => {
        if (ev.target === modal) closeKeymapModal();
        const action = ev.target && ev.target.dataset && ev.target.dataset.action;
        if (action === 'close') closeKeymapModal();
        if (action === 'save') saveKeymapModal();
      });
    }
    modal.classList.remove('hidden');
    renderKeymapGrid();
  }

  function closeKeymapModal() {
    const modal = qs('comboKeymapModal');
    if (modal) modal.classList.add('hidden');
    if (state.keymapNoticeTimer) {
      window.clearTimeout(state.keymapNoticeTimer);
      state.keymapNoticeTimer = null;
    }
  }

  function renderKeymapGrid() {
    const grid = qs('comboKeymapGrid');
    if (!grid) return;
    if (state.keymapNoticeTimer) {
      window.clearTimeout(state.keymapNoticeTimer);
      state.keymapNoticeTimer = null;
    }
    loadKeymaps();
    const activeDevice = state.activeDevice || 'keyboard';
    const keymap = getActiveKeymap(activeDevice, state.controlMode);
    const { layout, iconMap, fallbackIcon, descRows, directionalTokens, mixedDescRow } = getUiButtonLayoutData(state.controlMode);
    const keyTokens = Object.keys({ ...DEFAULT_KEYMAP, ...DEFAULT_MODERN_KEYMAP });
    const normalize = (value) =>
      String(value || '')
        .toLowerCase()
        .replace(/\s+/g, '');
    const findTokenForLabel = (label, fallback) => {
      const desired = normalize(label);
      const desiredCanonical = normalize(canonicalizeCommandForStorage(
        normalizeDisplayCommandInput(String(label || ''), { applyUnknownRules: false }),
      ));
      if (!desired) return fallback || label;
      const matchByToken = keyTokens.find((token) => normalize(token) === desired);
      if (matchByToken) return matchByToken;
      if (desiredCanonical) {
        const matchByCanonicalToken = keyTokens.find((token) => normalize(token) === desiredCanonical);
        if (matchByCanonicalToken) return matchByCanonicalToken;
      }
      const matchByLabel = keyTokens.find((token) => normalize(displayLabelForToken(token)) === desired);
      if (matchByLabel) return matchByLabel;
      if (desiredCanonical) {
        const matchByCanonicalLabel = keyTokens.find((token) => (
          normalize(canonicalizeCommandForStorage(displayLabelForToken(token))) === desiredCanonical
        ));
        if (matchByCanonicalLabel) return matchByCanonicalLabel;
      }
      return fallback || label;
    };
    const getIconForToken = (token, fallbackValue) => {
      const label = displayLabelForToken(token);
      const cleaned = String(label || '').trim();
      // Keep directional/keymap sizing from the UI layout map first.
      const mapped = iconMap[cleaned] || iconMap[String(fallbackValue || '').trim()];
      return mapped || getButtonIcon(cleaned) || fallbackIcon;
    };

    const getFieldIconAttrs = (icon) => {
      const w = Number.isFinite(icon && icon.w) ? Number(icon.w) : 20;
      const h = Number.isFinite(icon && icon.h) ? Number(icon.h) : 20;
      return ` width="${w}" height="${h}" style="width:${w}px !important;height:${h}px !important;"`;
    };

    const buildTable = (startCol, colCount, opts = {}) => {
      const { descLogic = () => false, rowFilter = () => true, className = '', rowClassFn = () => '' } = opts;
      const rows = layout
        .map((row, rIdx) => {
          if (!rowFilter(row, rIdx)) return '';
          const rowClass = rowClassFn(rIdx);
          const cells = [];
          for (let c = 0; c < colCount; c += 1) {
            const value = row[startCol + c] || '';
            const isDesc = descLogic(rIdx, c);
            if (!value) {
              cells.push('<td></td>');
              continue;
            }
            if (isDesc) {
              const text = String(value || '').trim();
              const translated = translateUiLabel(text, getComboLang());
              const desc = directionalTokens.has(text) || text === 'ニュートラル' ? '' : translated;
              cells.push(`<td><div class="ui-btn-desc">${desc.replace(/\n/g, '<br/>')}</div></td>`);
              continue;
            }
            const tokenLabel = displayLabelForToken(String(value || '').trim());
            const token = findTokenForLabel(tokenLabel, tokenLabel);
            const icon = getIconForToken(tokenLabel, value);
            const hotkey = findHotkeyForToken(token, keymap, activeDevice) || '';
            const iconAttrs = getFieldIconAttrs(icon);
            cells.push(`
              <td class="combo-keymap-cell" data-token="${token}">
                <div class="ui-btn-keycell">
                  <img alt="" src="${icon.src}"${iconAttrs}>
                  <input type="text" class="combo-keymap-input" data-token="${token}" value="${hotkey}">
                </div>
              </td>
            `);
          }
          return `<tr class="${rowClass}">${cells.join('')}</tr>`;
        })
        .filter(Boolean)
        .join('');
      return `<table class="combo-keymap-table ${className}">${rows}</table>`;
    };

    const leftTable = buildTable(0, 3, {
      descLogic: () => false,
      rowFilter: (row) => row.slice(0, 3).some((val) => String(val || '').trim()),
      className: 'combo-keymap-table-left',
      rowClassFn: () => 'keymap-icon-row',
    });
    const rightTable = buildTable(4, 8, {
      descLogic: (rIdx) => descRows.has(rIdx) || rIdx === mixedDescRow,
      className: 'combo-keymap-table-right',
      rowClassFn: (rIdx) =>
        descRows.has(rIdx) || rIdx === mixedDescRow ? 'keymap-desc-row' : 'keymap-icon-row',
    });
    grid.innerHTML = `
      <div id="comboKeymapNotice" class="combo-keymap-notice"></div>
      <div class="combo-keymap-layout">${leftTable}${rightTable}</div>
    `;
    const keymapNotice = qs('comboKeymapNotice');
    const hideKeymapNotice = () => {
      if (!keymapNotice) return;
      keymapNotice.classList.remove('show');
      if (state.keymapNoticeTimer) {
        window.clearTimeout(state.keymapNoticeTimer);
        state.keymapNoticeTimer = null;
      }
    };
    const showKeymapNotice = (message) => {
      if (!keymapNotice || !message) return;
      keymapNotice.textContent = message;
      keymapNotice.classList.add('show');
      if (state.keymapNoticeTimer) window.clearTimeout(state.keymapNoticeTimer);
      state.keymapNoticeTimer = window.setTimeout(() => {
        keymapNotice.classList.remove('show');
        state.keymapNoticeTimer = null;
      }, 1800);
    };
    const formatText = (template, vars) =>
      String(template || '').replace(/\{(\w+)\}/g, (_, key) => (vars[key] != null ? vars[key] : ''));
    grid.querySelectorAll('.combo-keymap-cell').forEach((cell) => {
      cell.addEventListener('click', (ev) => {
        const input = cell.querySelector('.combo-keymap-input');
        if (input && ev.target !== input) input.focus();
      });
    });
    grid.querySelectorAll('.combo-keymap-input').forEach((input) => {
      const normalizeAssignedHotkey = (value) =>
        String(value || '')
          .trim()
          .replace(/\s+/g, '');
      const clearDuplicateHotkey = (currentInput, assignedHotkey) => {
        const target = normalizeAssignedHotkey(assignedHotkey);
        if (!target) return [];
        const duplicates = [];
        grid.querySelectorAll('.combo-keymap-input').forEach((other) => {
          if (other === currentInput) return;
          if (normalizeAssignedHotkey(other.value) === target) {
            duplicates.push(other.dataset.token || '');
            other.value = '';
          }
        });
        return duplicates;
      };
      input.addEventListener('focus', () => {
        input.select();
      });
      input.addEventListener('click', () => {
        input.select();
      });
      input.addEventListener('blur', () => {
        hideKeymapNotice();
      });
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Tab') return;
        ev.preventDefault();
        if (ev.key === 'Backspace' || ev.key === 'Delete') {
          input.value = '';
          return;
        }
        const hotkey = keyEventToHotkeyString(ev);
        if (!hotkey) return;
        const duplicateTokens = clearDuplicateHotkey(input, hotkey);
        input.value = hotkey;
        if (duplicateTokens.length) {
          const lang = getComboLang();
          const fromLabel = displayLabelForToken(duplicateTokens[0]);
          const toLabel = displayLabelForToken(input.dataset.token || '');
          const template = comboT('ui.keymap_reassigned', lang) || 'Moved {key} from {from} to {to}.';
          const message = formatText(template, {
            key: hotkey,
            from: fromLabel,
            to: toLabel,
          });
          showKeymapNotice(message);
        } else {
          hideKeymapNotice();
        }
      });
    });
  }

  function saveKeymapModal() {
    const grid = qs('comboKeymapGrid');
    if (!grid) return;
    loadKeymaps();
    const map = {};
    grid.querySelectorAll('input[data-token]').forEach((input) => {
      const token = input.dataset.token;
      map[token] = input.value.trim();
    });
    const activeDevice = state.activeDevice || 'keyboard';
    setActiveKeymap(activeDevice, state.controlMode, map);
    saveKeymaps();
    applyKeymapToButtons();
    closeKeymapModal();
  }

  function applyKeymapToButtons() {
    loadKeymaps();
    const activeDevice = state.activeDevice || 'keyboard';
    const map = getActiveKeymap(activeDevice, state.controlMode);
    document.querySelectorAll('#Table2 td[data-token], #Table4 td[data-token], #Table5 td[data-token]').forEach((cell) => {
      const token = cell.dataset.token;
      const label = displayLabelForToken(token);
      // Resolve by semantic label first (e.g. token "o" => label "P"), then
      // fall back to raw token lookup for explicit canonical tokens.
      const key = findHotkeyForLabel(label, map) || findHotkeyForToken(token, map, activeDevice);
      const keyLabel = key ? String(key) : '';
      const keyEl = cell.querySelector('.ui-btn-key');
      if (keyEl) {
        const hotkeyMarkup = buildDeviceHotkeyMarkup(keyLabel, activeDevice);
        if (hotkeyMarkup) {
          keyEl.innerHTML = hotkeyMarkup;
        } else {
          keyEl.textContent = keyLabel;
        }
      }
      cell.title = key ? `${token} (Key: ${keyLabel})` : token;
    });
  }

  const DEVICE_HOTKEY_ICONS = {
    ps5: {
      square: 'assets/images/icons/PS/Square.png',
      triangle: 'assets/images/icons/PS/Triangle.png',
      circle: 'assets/images/icons/PS/Circle.png',
      cross: 'assets/images/icons/PS/Cross.png',
      l1: 'assets/images/icons/PS/L1.png',
      l2: 'assets/images/icons/PS/L2.png',
      r1: 'assets/images/icons/PS/R1.png',
      r2: 'assets/images/icons/PS/R2.png',
      l3: 'assets/images/icons/PS/Left Stick Click.png',
      r3: 'assets/images/icons/PS/Right Stick Click.png',
      touchpad: 'assets/images/icons/PS/Touch Pad Press.png',
      touchpadpress: 'assets/images/icons/PS/Touch Pad Press.png',
      create: 'assets/images/icons/PS/Create.png',
      share: 'assets/images/icons/PS/Create.png',
      options: 'assets/images/icons/PS/Options.png',
      home: 'assets/images/icons/PS/Home.png',
      up: 'assets/images/icons/PS/D-Pad Up.png',
      down: 'assets/images/icons/PS/D-Pad Down.png',
      left: 'assets/images/icons/PS/D-Pad Left.png',
      right: 'assets/images/icons/PS/D-Pad Right.png',
      '↑': 'assets/images/icons/PS/D-Pad Up.png',
      '↓': 'assets/images/icons/PS/D-Pad Down.png',
      '←': 'assets/images/icons/PS/D-Pad Left.png',
      '→': 'assets/images/icons/PS/D-Pad Right.png',
      dpadup: 'assets/images/icons/PS/D-Pad Up.png',
      dpaddown: 'assets/images/icons/PS/D-Pad Down.png',
      dpadleft: 'assets/images/icons/PS/D-Pad Left.png',
      dpadright: 'assets/images/icons/PS/D-Pad Right.png',
    },
    xbox: {
      a: 'assets/images/icons/Xbox/A.png',
      b: 'assets/images/icons/Xbox/B.png',
      x: 'assets/images/icons/Xbox/X.png',
      y: 'assets/images/icons/Xbox/Y.png',
      lb: 'assets/images/icons/Xbox/Left Bumper.png',
      rb: 'assets/images/icons/Xbox/Right Bumper.png',
      lt: 'assets/images/icons/Xbox/Left Trigger.png',
      rt: 'assets/images/icons/Xbox/Right Trigger.png',
      ls: 'assets/images/icons/Xbox/Left Stick.png',
      rs: 'assets/images/icons/Xbox/Right Stick Click.png',
      view: 'assets/images/icons/Xbox/View.png',
      menu: 'assets/images/icons/Xbox/Menu.png',
      share: 'assets/images/icons/Xbox/Share.png',
      up: 'assets/images/icons/Xbox/D-Pad Up.png',
      down: 'assets/images/icons/Xbox/D-Pad Down.png',
      left: 'assets/images/icons/Xbox/D-Pad Left.png',
      right: 'assets/images/icons/Xbox/D-Pad Right.png',
      '↑': 'assets/images/icons/Xbox/D-Pad Up.png',
      '↓': 'assets/images/icons/Xbox/D-Pad Down.png',
      '←': 'assets/images/icons/Xbox/D-Pad Left.png',
      '→': 'assets/images/icons/Xbox/D-Pad Right.png',
      dpadup: 'assets/images/icons/Xbox/D-Pad Up.png',
      dpaddown: 'assets/images/icons/Xbox/D-Pad Down.png',
      dpadleft: 'assets/images/icons/Xbox/D-Pad Left.png',
      dpadright: 'assets/images/icons/Xbox/D-Pad Right.png',
    },
  };

  function normalizeHotkeyToken(token) {
    const raw = String(token || '').trim();
    if (!raw) return '';
    if (raw === '↑' || raw === '↓' || raw === '←' || raw === '→') return raw;
    return raw
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/d[-_]?pad/gi, 'dpad');
  }

  function buildDeviceHotkeyMarkup(label, device) {
    if (!label) return '';
    const map = DEVICE_HOTKEY_ICONS[device];
    if (!map) return '';
    const parts = String(label)
      .split('+')
      .map((part) => part.trim())
      .filter(Boolean);
    if (!parts.length) return '';
    const icons = parts.map((part) => map[normalizeHotkeyToken(part)] || '');
    if (icons.some((src) => !src)) return '';
    return icons
      .map((src, idx) => {
        const plus = idx > 0 ? '<span class="ui-btn-hotkey-plus">+</span>' : '';
        return `${plus}<img alt="" class="ui-btn-hotkey-icon" src="${src}">`;
      })
      .join('');
  }

  function loadCustomShortcuts() {
    const raw = localStorage.getItem(SHORTCUT_KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) state.customShortcuts = parsed;
    } catch { }
  }

  function saveCustomShortcuts() {
    localStorage.setItem(SHORTCUT_KEY, JSON.stringify(state.customShortcuts));
  }

  function applyCustomShortcuts() {
    const table5 = qs('Table5');
    if (!table5) return;
    const customSlots = Array.from(table5.querySelectorAll('td[data-shortcut-slot="true"]'));
    if (!customSlots.length) return;
    customSlots.forEach((cell) => {
      if (cell.dataset.shortcutAdd === 'true') return;
      if (cell.dataset.token && cell.dataset.token !== '') return;
      cell.dataset.token = '';
      const p = cell.querySelector('p') || cell;
      p.textContent = '';
    });
    (state.customShortcuts || []).slice(0, customSlots.length).forEach((shortcut, idx) => {
      const cell = customSlots[idx];
      if (!cell) return;
      cell.dataset.token = shortcut;
      cell.style.cursor = 'pointer';
    });
    renderTable5Tokens();
  }

  function decorateTokenTables() {
    applyUiButtonLayout();
    const table5 = qs('Table5');
    if (table5) {
      pruneShortcutTable(table5);
      const tokenLayout = [
        ['236', '41236', '236236'],
        ['214', '63214', '214214'],
        ['623', 'Any or DI or DP or 投げ', '4(タメ)646',],
      ];
      const rows = Array.from(table5.querySelectorAll('tr'));
      rows.forEach((row, rowIdx) => {
        const cells = Array.from(row.querySelectorAll('td'));
        cells.forEach((cell, colIdx) => {
          const token = tokenLayout[rowIdx] && tokenLayout[rowIdx][colIdx];
          const p = cell.querySelector('p') || cell;
          if (token) {
            cell.dataset.token = token;
            p.textContent = token;
          } else if (p) {
            p.textContent = '';
          }
        });
      });
    }

    ['Table2', 'Table4', 'Table5'].forEach((id) => {
      const table = qs(id);
      if (!table) return;
      table.querySelectorAll('td').forEach((cell) => {
        if (cell.dataset.token) return;
        const token = tokenFromCell(cell);
        if (token) cell.dataset.token = token;
      });
    });

    applyKeymapToButtons();
    applyCustomShortcuts();
    renderTable5Tokens();
  }

  function getUiButtonLayoutData(controlMode = 'classic') {
    const baseLayout = [
      ['7', '8', '9', '', 'y', 'u', 'i', 'o', 't', '-', 'D', 'F'],
      ['', '', '', '', 'LP', 'MP', 'HP', 'P', '投げ', 'タゲコン等', 'ディレイ', 'フレーム'],
      ['4', '5', '6', '', 'h', 'j', 'k', 'l', 'a', 'H', '>', 'Hit'],
      ['1', '2', '3', '', 'LK', 'MK', 'HK', 'K', 'Any', 'ホールド', 'キャンセル', 'ヒット'],
      ['q', 'w', 'e', '', 'J', 'O', 'DP', 'I', 'R', 'C', '<', 'BOMB'],
      ['', '', '', '', 'ジャンプ', 'Or', 'ドライブ\nパリィ', 'インパクト', 'ドライブ\nラッシュ', 'キャンセル\nラッシュ', '未キャンセル', '爆発'],
    ];
    const layout = baseLayout.map((row) => row.slice());
    if (controlMode === 'modern') {
      if (layout[0]) layout[0][7] = '';
      if (layout[1]) {
        layout[1][4] = 'L';
        layout[1][5] = 'M';
        layout[1][6] = 'H';
        layout[1][7] = '';
      }
      if (layout[2]) {
        layout[2][4] = 'SP';
        layout[2][5] = 'Auto';
        layout[2][6] = '';
        layout[2][7] = '';
      }
      if (layout[3]) {
        layout[3][4] = 'SP';
        layout[3][5] = 'AUTO';
        layout[3][6] = '';
        layout[3][7] = '';
      }
    }

    const iconMap = {
      '7': { src: 'assets/images/icons/key-ul.png', w: 24, h: 24 },
      '8': { src: 'assets/images/icons/key-u.png', w: 24, h: 24 },
      '9': { src: 'assets/images/icons/key-ur.png', w: 24, h: 24 },
      '4': { src: 'assets/images/icons/key-l.png', w: 24, h: 24 },
      '5': { src: 'assets/images/icons/key-nutral.png', w: 24, h: 24 },
      '6': { src: 'assets/images/icons/key-r.png', w: 24, h: 24 },
      '1': { src: 'assets/images/icons/key-dl.png', w: 24, h: 24 },
      '2': { src: 'assets/images/icons/key-d.png', w: 24, h: 24 },
      '3': { src: 'assets/images/icons/key-dr.png', w: 24, h: 24 },
      'q': { src: 'assets/images/icons/key-lc.png', w: 24, h: 24 },
      'w': { src: 'assets/images/icons/key-dc.png', w: 24, h: 24 },
      'e': { src: 'assets/images/icons/key-circle.png', w: 24, h: 24 },

      'y': { src: 'assets/images/icons/icon_punch_l.png', w: 24, h: 24 },
      'u': { src: 'assets/images/icons/icon_punch_m.png', w: 24, h: 24 },
      'i': { src: 'assets/images/icons/icon_punch_h.png', w: 24, h: 24 },
      'o': { src: 'assets/images/icons/icon_punch.png', w: 24, h: 24 },
      't': { src: 'assets/images/icons/icon_throw.png', w: 24, h: 24 },
      '-': { src: 'assets/images/icons/arrow_3.png', w: 24, h: 24 },
      'D': { src: 'assets/images/icons/delay.png', w: 33, h: 33 },

      'h': { src: 'assets/images/icons/icon_kick_l.png', w: 24, h: 24 },
      'j': { src: 'assets/images/icons/icon_kick_m.png', w: 24, h: 24 },
      'k': { src: 'assets/images/icons/icon_kick_h.png', w: 24, h: 24 },
      'l': { src: 'assets/images/icons/icon_kick.png', w: 24, h: 24 },
      'a': { src: 'assets/images/icons/key-all.png', w: 24, h: 24 },
      'H': { src: 'assets/images/icons/key-barrage.png', w: 24, h: 24 },
      '>': { src: 'assets/images/icons/arrow_single.png', w: 24, h: 24 },
      'F': { src: 'assets/images/icons/f.png', w: 24, h: 24 },
      'Hit': { src: 'assets/images/icons/hit.png', w: 24, h: 24 },

      'J': { src: 'assets/images/icons/jump.png', w: 24, h: 24 },
      'O': { src: 'assets/images/icons/key-or.png', w: 24, h: 24 },
      'DP': { src: 'assets/images/icons/modern_dp.png', w: 24, h: 24 },
      'I': { src: 'assets/images/icons/modern_dl.png', w: 24, h: 24 },
      'R': { src: 'assets/images/icons/modern_dr.png', w: 24, h: 24 },
      'C': { src: 'assets/images/icons/modern_cr.png', w: 24, h: 24 },
      'BOMB': { src: 'assets/images/icons/bomb.png', w: 24, h: 24 },
      '<': { src: 'assets/images/icons/arrow_double.png', w: 24, h: 24 },
    };

    if (controlMode === 'modern') {
      const modernL = { src: 'assets/images/icons/modern_l.png', w: 24, h: 24 };
      const modernM = { src: 'assets/images/icons/modern_m.png', w: 24, h: 24 };
      const modernH = { src: 'assets/images/icons/modern_h.png', w: 24, h: 24 };
      const modernSP = { src: 'assets/images/icons/modern_sp.png', w: 24, h: 24 };
      const modernAuto = { src: 'assets/images/icons/modern_auto.png', w: 24, h: 24 };
      iconMap.y = modernL;
      iconMap.u = modernM;
      iconMap.i = modernH;
      iconMap.LP = modernL;
      iconMap.MP = modernM;
      iconMap.HP = modernH;
      iconMap.L = modernL;
      iconMap.M = modernM;
      iconMap.SP = modernSP;
      iconMap.Auto = modernAuto;
      iconMap.AUTO = modernAuto;
    }

    const fallbackIcon = { src: 'assets/images/icons/key-all.png', w: 20, h: 20 };
    const descRows = new Set([1, 5]);
    const directionalTokens = new Set(['7', '8', '9', '4', '5', '6', '1', '2', '3']);
    const mixedDescRow = 3;

    return {
      layout,
      iconMap,
      fallbackIcon,
      descRows,
      directionalTokens,
      mixedDescRow,
    };
  }

  function pruneShortcutTable(table) {
    if (!table) return;
    const rows = Array.from(table.querySelectorAll('tr'));
    if (rows[3]) rows[3].remove();
    rows.forEach((row) => {
      const cells = Array.from(row.querySelectorAll('td'));
      [5, 4, 3].forEach((idx) => {
        const cell = cells[idx];
        if (cell) cell.remove();
      });
    });
  }

  function renderTable5Tokens() {
    const table5 = qs('Table5');
    if (!table5) return;
    table5.querySelectorAll('td').forEach((cell) => {
      if (cell.dataset.shortcutAdd === 'true') return;
      const token = cell.dataset.token;
      if (!token) return;
      renderShortcutSequence(cell, token);
    });
  }

  function renderShortcutSequence(cell, value) {
    if (!cell) return;
    const p = cell.querySelector('p') || cell;
    const tokens = parseButtonsValue(value);
    p.innerHTML = '';
    p.classList.add('shortcut-seq');
    if (!tokens.length) {
      p.classList.remove('shortcut-seq');
      p.textContent = value || '';
      return;
    }
    tokens.forEach((token, idx) => {
      if (idx > 0) {
        const spacer = document.createElement('span');
        spacer.className = 'shortcut-sep';
        spacer.textContent = ' ';
        p.appendChild(spacer);
      }
      const icon = getButtonIcon(token);
      if (icon) {
        const span = document.createElement('span');
        span.className = 'btn-token';
        span.dataset.token = token;
        const img = document.createElement('img');
        img.alt = '';
        img.src = icon.src;
        const width = Number.isFinite(icon.w) ? Number(icon.w) : 16;
        const height = Number.isFinite(icon.h) ? Number(icon.h) : 16;
        img.width = width;
        img.height = height;
        img.style.width = `${width}px`;
        img.style.height = `${height}px`;
        span.appendChild(img);
        p.appendChild(span);
      } else {
        const text = document.createElement('span');
        text.className = 'btn-token-fallback';
        text.textContent = token;
        p.appendChild(text);
      }
    });
  }

  function applyUiButtonLayout() {
    const table2 = qs('Table2');
    const table4 = qs('Table4');
    if (!table2 || !table4) return;

    const { layout, iconMap, fallbackIcon, descRows, directionalTokens, mixedDescRow } = getUiButtonLayoutData(state.controlMode);

    const setKeyCell = (cell, value) => {
      if (!cell) return;
      const p = cell.querySelector('p') || cell;
      cell.dataset.token = '';
      cell.dataset.shortcutAdd = '';
      if (!value) {
        p.textContent = '';
        return;
      }
      const text = String(value);
      const icon = iconMap[text] || fallbackIcon;
      const w = Number.isFinite(icon && icon.w) ? Number(icon.w) : 20;
      const h = Number.isFinite(icon && icon.h) ? Number(icon.h) : 20;
      p.innerHTML = `
        <div class="ui-btn-keycell">
          <img alt="" src="${icon.src}" width="${w}" height="${h}" style="width:${w}px !important;height:${h}px !important;">
          <span class="ui-btn-key">${text}</span>
        </div>`;
      if (!/[\u3040-\u30ff\u4e00-\u9fff]/.test(text)) {
        cell.dataset.token = text;
      }
    };

    const setDescCell = (cell, value) => {
      if (!cell) return;
      const p = cell.querySelector('p') || cell;
      cell.dataset.token = '';
      cell.dataset.shortcutAdd = '';
      const rawText = String(value || '').trim();
      const text = translateUiLabel(rawText, getComboLang());
      if (!text) {
        p.textContent = '';
        return;
      }
      p.innerHTML = `<div class="ui-btn-desc">${text.replace(/\n/g, '<br/>')}</div>`;
    };

    const rows2 = Array.from(table2.querySelectorAll('tr'));
    const rows4 = Array.from(table4.querySelectorAll('tr'));

    layout.forEach((row, rIdx) => {
      const row2 = rows2[rIdx];
      const row4 = rows4[rIdx];
      if (row2) {
        row2.classList.remove('ui-icon-row', 'ui-desc-row');
        if (descRows.has(rIdx)) row2.classList.add('ui-desc-row');
        else row2.classList.add('ui-icon-row');
      }
      if (row4) {
        row4.classList.remove('ui-icon-row', 'ui-desc-row');
        if (descRows.has(rIdx) || rIdx === mixedDescRow) row4.classList.add('ui-desc-row');
        else row4.classList.add('ui-icon-row');
      }
      if (row2) {
        const cells2 = Array.from(row2.querySelectorAll('td'));
        for (let c = 0; c < 4; c += 1) {
          const value = row[c] || '';
          const isDesc = descRows.has(rIdx) || (rIdx === mixedDescRow && c >= 3);
          if (isDesc) {
            if (directionalTokens.has(value) || value === 'ニュートラル') {
              setDescCell(cells2[c], '');
            } else {
              setDescCell(cells2[c], value);
            }
          } else {
            setKeyCell(cells2[c], value);
          }
        }
      }
      if (row4) {
        const cells4 = Array.from(row4.querySelectorAll('td'));
        for (let c = 0; c < 8; c += 1) {
          const value = row[c + 4] || '';
          const isDesc = descRows.has(rIdx) || rIdx === mixedDescRow;
          if (isDesc) {
            if (directionalTokens.has(value) || value === 'ニュートラル') {
              setDescCell(cells4[c], '');
            } else {
              setDescCell(cells4[c], value);
            }
          } else {
            setKeyCell(cells4[c], value);
          }
        }
      }
    });

    rows2.slice(layout.length).forEach((row) => {
      row.querySelectorAll('td').forEach((cell) => setDescCell(cell, ''));
    });
    rows4.slice(layout.length).forEach((row) => {
      row.querySelectorAll('td').forEach((cell) => setDescCell(cell, ''));
    });
  }

  function tokenFromCell(cell) {
    if (!cell) return null;
    const raw = (cell.textContent || '').replace(/\s+/g, '');
    if (!raw) return null;
    const upper = raw.toUpperCase();
    if (/^\d+$/.test(upper)) return upper;
    if (upper === 'LP') return 'LP';
    if (upper === 'MP') return 'MP';
    if (upper === 'HP') return 'HP';
    if (upper === 'P') return 'P';
    if (upper === 'T') return 'T';
    if (upper === '-') return ' - ';
    if (upper === 'LK') return 'LK';
    if (upper === 'MK') return 'MK';
    if (upper === 'HK') return 'HK';
    if (upper === 'K') return 'K';
    if (upper === 'HK') return 'HK';
    if (upper === 'DI') return 'DI';
    if (upper === 'DR') return 'DR';
    if (upper === 'CR') return 'CR';
    if (upper === 'T') return 'T';
    if (upper === 'JUMP') return 'Jump';
    if (upper === 'BOMB' || upper === 'B') return 'BOMB';
    if (upper === 'HOLD') return 'Hold';
    if (upper === 'HOLD2') return 'Hold2';
    if (upper === 'HOLD3') return 'Hold3';
    if (upper === 'OR') return 'Or';
    if (upper === '>') return '>';
    if (upper === '>>') return '>>';
    if (upper === '-') return '-';
    if (upper === '+') return '+';
    if (upper === '.') return '.';
    return null;
  }

  function getCharacterOptions() {
    const cards = Array.from(document.querySelectorAll('.char-card'));
    if (!cards.length) return [];
    return cards.map((card) => {
      const slug = card.getAttribute('data-char');
      const label = (card.querySelector('span') && card.querySelector('span').textContent) || slug;
      return { value: slug, label };
    });
  }

  const SPECIAL_CONDITION_DEFINITIONS = [
    { value: '-', key: 'none', fallback: '-' },
    { value: '毒', key: 'poison', fallback: '毒' },
    { value: '集中', key: 'focus', fallback: '集中' },
    { value: '肩屋入り', key: 'spirit', fallback: '肩屋入り' },
    { value: '酒1', key: 'drunk1', fallback: '酒1' },
    { value: '酒2', key: 'drunk2', fallback: '酒2' },
    { value: '酒3', key: 'drunk3', fallback: '酒3' },
    { value: '酒4', key: 'drunk4', fallback: '酒4' },
    { value: '焔1', key: 'flame1', fallback: '焔1' },
    { value: '焔2', key: 'flame2', fallback: '焔2' },
    { value: '焔3', key: 'flame3', fallback: '焔3' },
    { value: '焔4', key: 'flame4', fallback: '焔4' },
    { value: '焔5', key: 'flame5', fallback: '焔5' },
    { value: 'マイン', key: 'mine', fallback: 'マイン' },
    { value: 'SA1時', key: 'sa1', fallback: 'SA1時' },
    { value: 'SA2時', key: 'sa2', fallback: 'SA2時' },
    { value: 'SA3時', key: 'sa3', fallback: 'SA3時' },
    { value: '人形1', key: 'doll1', fallback: '人形1' },
    { value: '人形2', key: 'doll2', fallback: '人形2' },
    { value: '人形3', key: 'doll3', fallback: '人形3' },
    { value: '人形4', key: 'doll4', fallback: '人形4' },
    { value: '人形5', key: 'doll5', fallback: '人形5' },
    { value: '風1', key: 'wind1', fallback: '風1' },
    { value: '風2', key: 'wind2', fallback: '風2' },
    { value: '風3', key: 'wind3', fallback: '風3' },
    { value: 'スプレー1', key: 'spray1', fallback: 'スプレー1' },
    { value: 'スプレー2', key: 'spray2', fallback: 'スプレー2' },
    { value: 'スプレー3', key: 'spray3', fallback: 'スプレー3' },
    { value: 'メダル2', key: 'medal2', fallback: 'メダル2' },
    { value: 'メダル3', key: 'medal3', fallback: 'メダル3' },
    { value: 'メダル4', key: 'medal4', fallback: 'メダル4' },
    { value: 'メダル5', key: 'medal5', fallback: 'メダル5' },
    { value: '風破1', key: 'fuha1', fallback: '風破1' },
    { value: '風破2', key: 'fuha2', fallback: '風破2' },
    { value: '風破3', key: 'fuha3', fallback: '風破3' },
    { value: 'シンボル1', key: 'crest1', fallback: 'シンボル1' },
    { value: 'シンボル2', key: 'crest2', fallback: 'シンボル2' },
    { value: 'シンボル3', key: 'crest3', fallback: 'シンボル3' },
    { value: 'シンボル4', key: 'crest4', fallback: 'シンボル4' },
    { value: 'バヤニ', key: 'bayani', fallback: 'バヤニ' },
  ];

  const SPECIAL_CONDITION_BY_CHARACTER = {
    aki: ['none', 'poison'],
    blanka: ['none', 'sa2', 'doll1', 'doll2', 'doll3', 'doll4', 'doll5'],
    cviper: ['none', 'sa1'],
    ehonda: ['none', 'spirit'],
    guile: ['none', 'sa2'],
    jamie: ['none', 'drunk1', 'drunk2', 'drunk3', 'drunk4', 'sa2'],
    juri: ['none', 'sa2', 'fuha1', 'fuha2', 'fuha3'],
    kimberly: ['none', 'spray1', 'spray2', 'spray3', 'sa3'],
    lily: ['none', 'wind1', 'wind2', 'wind3'],
    mai: ['none', 'flame1', 'flame2', 'flame3', 'flame4', 'flame5'],
    manon: ['none', 'medal2', 'medal3', 'medal4', 'medal5'],
    ingrid: ['none', 'crest1', 'crest2', 'crest3', 'crest4'],
    vega_mbison: ['none', 'mine'],
    rashid: ['none', 'sa2'],
    ryu: ['none', 'focus'],
    yasmine: ['none', 'bayani', 'sa2'],

  };

  const SPECIAL_CONDITION_TABLE_MULTI_CHARACTERS = new Set(['blanka', 'juri', 'kimberly']);
  const SPECIAL_CONDITION_DEFAULT_KEYS = ['none'];

  // Tag suggestions (from docs/Tags.csv). Values are stored as EN keys for stability.
  const TAG_CATALOG = [
    { jp: 'C', en: 'C', auto: true },
    { jp: 'PC', en: 'PC', auto: true },
    { jp: 'スタン', en: 'Stun', auto: true },
    { jp: '壁', en: 'Corner', auto: true },
    { jp: '空中', en: 'Air', auto: true },
    { jp: 'BO', en: 'BO', auto: true },
    { jp: 'DI', en: 'DI', auto: true },
    { jp: 'SA1', en: 'SA1', auto: true },
    { jp: 'SA2', en: 'SA2', auto: true },
    { jp: 'SA3', en: 'SA3', auto: true },
    { jp: '昇竜反撃', en: 'DP Punish', auto: false },
    { jp: 'リーサル', en: 'Lethal', auto: false },
    { jp: '運び', en: 'Carry', auto: false },
    { jp: '入替', en: 'Side Switch', auto: true },
    { jp: 'ジャスパ', en: 'Just Parry', auto: false },
    { jp: 'デカキャラ', en: 'Big', auto: false },
    { jp: '詐欺飛び', en: 'Safe Jump', auto: true },
    { jp: '準詐欺', en: 'Semi-safe', auto: false },
    { jp: '起き攻め', en: 'Oki', auto: true },
    // "Top x ..." tags are auto-only. Stored values are "Top {1..5} {kind}" and localized at render time.
    { jp: '運びTop x', en: 'Top x carry', auto: true },
    { jp: '効率Top x', en: 'Top x efficiency', auto: true },
    { jp: 'ダメージTop x', en: 'Top x damage', auto: true },
    { jp: '定番', en: 'BnB', auto: false },
    { jp: '微歩き', en: 'Microwalk', auto: false },
    { jp: '要練習', en: 'Practicing', auto: false },
    { jp: '取得済', en: 'Mastered', auto: false },
    { jp: 'トライアル', en: 'Combo Trial', auto: false },
    { jp: '動画', en: 'Video', auto: true },
  ];

  function getTagOptions(lang) {
    const active = (lang || getComboLang() || 'jp').toLowerCase();
    return TAG_CATALOG
      // Auto-only "Top x ..." tags should not be selectable.
      .filter((t) => !/^Top x\s+(?:carry|efficiency|damage)$/i.test(String(t && (t.en || '')).trim()))
      .map((t) => {
        const value = String(t.en || t.jp || '').trim();
        const label = active === 'en' ? String(t.en || t.jp || '').trim() : String(t.jp || t.en || '').trim();
        return { value, label };
      }).filter((opt) => opt.value && opt.label);
  }

  function buildTagCatalogMap() {
    const map = new Map();
    TAG_CATALOG.forEach((t) => {
      const key = String(t && t.en ? t.en : '').trim();
      if (!key) return;
      map.set(key, t);
    });
    return map;
  }

  const TAG_CATALOG_MAP = buildTagCatalogMap();

  const TAG_COLOR_MOD = 16;

  function hashStringToMod(text, mod = TAG_COLOR_MOD) {
    const value = String(text || '');
    let hash = 0;
    for (let i = 0; i < value.length; i += 1) {
      hash = ((hash << 5) - hash) + value.charCodeAt(i);
      hash |= 0;
    }
    const m = Math.max(1, Number(mod) || 8);
    return Math.abs(hash) % m;
  }

  function renderTagChipsHtml(rawTags, lang) {
    const active = (lang || getComboLang() || 'jp').toLowerCase();
    const values = parseMultiValue(String(rawTags || ''));
    if (!values.length) return '';
    return values.map((value) => {
      const key = String(value || '').trim();
      if (!key) return '';
      const entry = TAG_CATALOG_MAP.get(key) || null;
      const dynamicTop = entry ? null : localizeAutoTopTag(key, active);
      const label = entry
        ? (active === 'en' ? (entry.en || entry.jp) : (entry.jp || entry.en))
        : (dynamicTop || key);
      const mod = hashStringToMod(key, TAG_COLOR_MOD);
      const slug = key.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      return `<span class="combo-tag-chip tagmod-${mod} tag-${escapeHtml(slug)}" data-tag="${escapeHtml(key)}"><span class="combo-tag-chip-label">${escapeHtml(label)}</span><button type="button" class="combo-tag-chip-del" data-tag="${escapeHtml(key)}" aria-label="Remove tag">×</button></span>`;
    }).filter(Boolean).join('');
  }

  function syncTagsChipsForRow(rowIndex) {
    const row = Number(rowIndex);
    if (!Number.isFinite(row) || row < 0) return;
    const group = getVisibleGroupForCombo(row);
    const combo = state.combos[row];
    if (!group || !group.tagsChips || !combo) return;
    const raw = String(combo.tags || '');
    group.tagsChips.innerHTML = renderTagChipsHtml(raw, getComboLang());
    if (group.tagsChips.dataset) group.tagsChips.dataset.renderedValue = raw;
  }

  /*Live tag sync from Training tab: it writes this character's combo table
    (sf6_combo_table_v3:<slug>) when trial tags change. Storage events do not
    fire in the writing tab. Apply tag changes only, matched by row command,
    so unsaved edits in this tab are not clobbered; updating state.combos
    also means a pending autosave here keeps the synced tags.*/
  let comboTagSyncTimer = 0;
  window.addEventListener('storage', (ev) => {
    if (!ev.key || !ev.key.startsWith(`${STORAGE_KEY_BASE}:`)) return;
    if (ev.key !== getStorageKey(getStorageSafeSlug())) return;
    window.clearTimeout(comboTagSyncTimer);
    comboTagSyncTimer = window.setTimeout(() => {
      const stored = parseStoredCombos(ev.newValue);
      if (!stored || !Array.isArray(state.combos)) return;
      stored.combos.forEach((sc, i) => {
        const combo = state.combos[i];
        if (!combo || !sc || String(combo.command || '') !== String(sc.command || '')) return;
        const next = String(sc.tags || '');
        if (String(combo.tags || '') === next) return;
        combo.tags = next;
        setComboFieldSource(combo, 'tags', next ? 'user' : '');
        const group = getVisibleGroupForCombo(i);
        const input = group && group.inputs ? group.inputs.tags : null;
        if (input && document.activeElement !== input) {
          input.dataset.rawValue = next;
          input.value = next;
        }
        syncTagsChipsForRow(i);
      });
    }, 150);
  });

  function getActiveCharacterSlug() {
    const current = resolveCharacterSlug(getCharacterSlugFromUi() || state.currentCharacter || '');
    if (current) return current;
    return '';
  }

  function getSpecialConditionOptions(lang, characterSlug = '') {
    const active = lang || getComboLang();
    const entryByKey = new Map(SPECIAL_CONDITION_DEFINITIONS.map((entry) => [entry.key, entry]));
    const activeSlug = resolveCharacterSlug(characterSlug || '') || getActiveCharacterSlug();
    const configured = Array.isArray(SPECIAL_CONDITION_BY_CHARACTER[activeSlug])
      ? SPECIAL_CONDITION_BY_CHARACTER[activeSlug]
      : null;
    const keys = (configured && configured.length
      ? configured
      : SPECIAL_CONDITION_DEFAULT_KEYS)
      .map((key) => String(key || '').trim())
      .filter((key, index, arr) => key && arr.indexOf(key) === index && entryByKey.has(key));
    return keys.map((key) => {
      const entry = entryByKey.get(key);
      return {
        value: entry.value,
        label: comboT(`special_conditions.${entry.key}`, active) || entry.fallback,
      };
    });
  }

  function shouldUseSpecialConditionTableMultiInput(characterSlug = '') {
    const slug = resolveCharacterSlug(characterSlug || '') || getActiveCharacterSlug();
    return SPECIAL_CONDITION_TABLE_MULTI_CHARACTERS.has(slug);
  }

  function normalizeSpecialConditionSingleValue(value, options) {
    const normalizedOptions = Array.isArray(options) ? options : [];
    const allowed = new Set(
      normalizedOptions
        .map((opt) => String((opt && opt.value) || '').trim())
        .filter(Boolean),
    );
    const raw = String(value || '').trim();
    if (raw && allowed.has(raw)) return raw;
    const tokens = parseMultiValue(raw);
    for (const token of tokens) {
      if (allowed.has(token)) return token;
    }
    if (allowed.has('-')) return '-';
    return '';
  }

  function setSpecialConditionSelectOptions(select, options, selectedValue = '') {
    if (!select) return;
    const normalized = Array.isArray(options) ? options : [];
    const nextValue = normalizeSpecialConditionSingleValue(selectedValue, normalized);
    select.innerHTML = '';
    normalized.forEach((opt) => {
      select.appendChild(new Option(String(opt.label || opt.value || ''), String(opt.value || '')));
    });
    if (nextValue && !normalized.some((opt) => String((opt && opt.value) || '').trim() === nextValue)) {
      select.appendChild(new Option(nextValue, nextValue));
    }
    select.value = nextValue;
  }

  function buildSpecialConditionTableControl(group, lang) {
    const active = lang || getComboLang();
    const options = getSpecialConditionOptions(active);
    if (shouldUseSpecialConditionTableMultiInput()) {
      return buildMultiInput('special_condition', group, options);
    }
    return buildSelect('special_condition', group, options);
  }

  function refreshSpecialConditionTableInputs(lang) {
    const active = lang || getComboLang();
    const options = getSpecialConditionOptions(active);
    const useMulti = shouldUseSpecialConditionTableMultiInput();
    state.groups.forEach((group) => {
      if (!group || !group.inputs) return;
      const current = group.inputs.special_condition;
      if (!current) return;
      const combo = state.combos[group.index] || defaultCombo();
      const raw = String(combo.special_condition || '').trim();
      const isMulti = current.classList && current.classList.contains('multi-input');
      const wantsMulti = !!useMulti;
      const keepType = wantsMulti ? isMulti : current.tagName === 'SELECT';
      if (keepType) {
        if (wantsMulti) {
          current.dataset.options = JSON.stringify(options);
          current.dataset.rawValue = raw;
          current.value = formatSpecialConditionDisplay(raw, active);
        } else {
          setSpecialConditionSelectOptions(current, options, raw);
        }
        return;
      }
      const hostCell = current.closest('td,th');
      if (!hostCell) return;
      const locked = isComboFieldLocked(combo, 'special_condition');
      let nextControl;
      if (wantsMulti) {
        nextControl = buildMultiInput('special_condition', group, options);
        nextControl.dataset.rawValue = raw;
        nextControl.value = formatSpecialConditionDisplay(raw, active);
      } else {
        nextControl = buildSelect('special_condition', group, options);
        setSpecialConditionSelectOptions(nextControl, options, raw);
      }
      placeControl(hostCell, nextControl);
      nextControl.classList.toggle('combo-input-locked', locked);
      setLockBadgeForCell(hostCell, locked);
    });
  }

  function refreshSpecialConditionFilterGroup(panel, lang) {
    const root = panel || qs('comboFilterPanel');
    if (!root) return false;
    const container = root.querySelector('#comboFilterSpecialGroup');
    if (!container) return false;
    const active = lang || getComboLang();
    const options = getSpecialConditionOptions(active)
      .filter((opt) => opt && opt.value && opt.value !== '-');
    const fromDom = Array.from(container.querySelectorAll('input[name="comboFilter-special"]:checked'))
      .map((input) => String(input.value || '').trim())
      .filter(Boolean);
    const fromState = Array.isArray(state.filters && state.filters.special) ? state.filters.special : [];
    const selected = new Set([...fromState, ...fromDom].map((value) => String(value || '').trim()).filter(Boolean));
    const allowed = new Set(options.map((opt) => String(opt.value || '').trim()).filter(Boolean));
    const nextSelected = Array.from(selected).filter((value) => allowed.has(value));
    const prevSelected = Array.isArray(state.filters && state.filters.special) ? state.filters.special.slice() : [];
    state.filters.special = nextSelected;
    container.innerHTML = '';
    options.forEach((opt) => {
      const value = String(opt.value || '').trim();
      const label = document.createElement('label');
      label.className = 'checkbox-item';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.name = 'comboFilter-special';
      input.value = value;
      input.checked = nextSelected.includes(value);
      const span = document.createElement('span');
      span.textContent = String(opt.label || value);
      label.appendChild(input);
      label.appendChild(span);
      container.appendChild(label);
    });
    container.dataset.built = 'true';
    if (prevSelected.length !== nextSelected.length) return true;
    return prevSelected.some((value, index) => String(value || '') !== String(nextSelected[index] || ''));
  }

  function getSaFilterOptions(lang, characterSlug) {
    const active = lang || getComboLang();
    const entryByKey = new Map(SA_FILTER_DEFINITIONS.map((entry) => [entry.key, entry]));
    const activeSlug = resolveCharacterSlug(characterSlug || '') || getComboSaFilterCharacterSlug();
    const configured = Array.isArray(SA_FILTER_BY_CHARACTER[activeSlug])
      ? SA_FILTER_BY_CHARACTER[activeSlug]
      : SA_FILTER_BY_CHARACTER.default;
    const keys = (configured && configured.length
      ? configured
      : SA_FILTER_BY_CHARACTER.default)
      .map((key) => String(key || '').trim())
      .filter((key, index, arr) => key && arr.indexOf(key) === index && entryByKey.has(key));
    return keys.map((key) => {
      const entry = entryByKey.get(key);
      return {
        value: entry.value,
        label: comboT(`sa_filters.${entry.key}`, active) || entry.fallback,
      };
    });
  }

  function refreshSaFilterGroup(panel, lang) {
    const root = panel || qs('comboFilterPanel');
    if (!root) return false;
    const container = root.querySelector('#comboFilterSaGroup');
    if (!container) return false;
    const active = lang || getComboLang();
    const options = getSaFilterOptions(active);
    const fromDom = Array.from(container.querySelectorAll('input[name="comboFilter-sa"]:checked'))
      .map((input) => String(input.value || '').trim())
      .filter(Boolean);
    const fromState = Array.isArray(state.filters && state.filters.sa) ? state.filters.sa : [];
    const selected = new Set([...fromState, ...fromDom].map((value) => String(value || '').trim()).filter(Boolean));
    const allowed = new Set(options.map((opt) => String(opt.value || '').trim()).filter(Boolean));
    const nextSelected = Array.from(selected).filter((value) => allowed.has(value));
    const prevSelected = Array.isArray(state.filters && state.filters.sa) ? state.filters.sa.slice() : [];
    state.filters.sa = nextSelected;
    container.innerHTML = '';
    options.forEach((opt) => {
      const value = String(opt.value || '').trim();
      const label = document.createElement('label');
      label.className = 'checkbox-item';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.name = 'comboFilter-sa';
      input.value = value;
      input.checked = nextSelected.includes(value);
      const span = document.createElement('span');
      span.textContent = String(opt.label || value);
      label.appendChild(input);
      label.appendChild(span);
      container.appendChild(label);
    });
    container.dataset.built = 'true';
    if (prevSelected.length !== nextSelected.length) return true;
    return prevSelected.some((value, index) => String(value || '') !== String(nextSelected[index] || ''));
  }

  function getComboSaFilterCharacterSlug() {
    return resolveCharacterSlug(state.currentCharacter || getCharacterSlugFromUi()) || '';
  }

  function matchesAnyRegex(text, patterns) {
    const source = String(text || '');
    if (!source) return false;
    const list = Array.isArray(patterns) ? patterns : [];
    return list.some((pattern) => {
      if (!(pattern instanceof RegExp)) return false;
      const flags = pattern.flags.replace(/g/g, '');
      const re = new RegExp(pattern.source, flags);
      return re.test(source);
    });
  }

  function getComboSaTags(combo, characterSlug) {
    const slug = resolveCharacterSlug(characterSlug || getComboSaFilterCharacterSlug()) || '';
    const raw = String(combo && combo.command ? combo.command : '').trim();
    if (!raw) return new Set();
    const canonical = canonicalizeCommandForStorage(raw);
    const cacheKey = `${slug}::${canonical}`;
    if (saFilterTagCache.has(cacheKey)) {
      return new Set(saFilterTagCache.get(cacheKey));
    }
    const tags = new Set();
    const configured = Array.isArray(SA_FILTER_BY_CHARACTER[slug])
      ? SA_FILTER_BY_CHARACTER[slug]
      : SA_FILTER_BY_CHARACTER.default;
    const optionKeys = (configured && configured.length ? configured : SA_FILTER_BY_CHARACTER.default)
      .map((key) => String(key || '').trim())
      .filter(Boolean);
    optionKeys.forEach((key) => {
      const patterns = SA_COMMAND_PATTERNS[key];
      if (!Array.isArray(patterns) || !patterns.length) return;
      if (matchesAnyRegex(canonical, patterns)) {
        tags.add(key);
      }
    });
    const frozen = Object.freeze(Array.from(tags));
    saFilterTagCache.set(cacheKey, frozen);
    return new Set(frozen);
  }

  function comboMatchesSaFilter(combo, selectedValues) {
    const filters = Array.isArray(selectedValues) ? selectedValues : [];
    if (!filters.length) return true;
    const activeFilters = filters
      .map((value) => String(value || '').trim())
      .filter(Boolean);
    if (!activeFilters.length) return true;
    const tags = getComboSaTags(combo, getComboSaFilterCharacterSlug());
    return activeFilters.some((value) => tags.has(value));
  }

  function getGameVersionOptions(lang) {
    const active = lang || getComboLang();
    const currentVersion = getCurrentFrameVersionForCombo();
    const comboVersions = Array.isArray(state && state.combos)
      ? state.combos.map((combo) => String(combo && combo.game_version ? combo.game_version : '').trim()).filter(Boolean)
      : [];
    const versionValues = ['2026.03.17', '2026.05.28', currentVersion, ...comboVersions]
      .map((v) => String(v || '').trim())
      .filter(Boolean);
    const uniqueVersions = [...new Set(versionValues)];
    const options = [
      { value: '', label: '-' },
      ...uniqueVersions.map((value) => ({ value, label: value })),
      { value: 'Other', label: comboValueLabel('other', 'Other', active) },
    ];
    return options;
  }

  let multiSelectOutsideHandler = null;
  function installMultiSelectOutsideHandler(panel, input) {
    if (multiSelectOutsideHandler) {
      document.removeEventListener('mousedown', multiSelectOutsideHandler, true);
      multiSelectOutsideHandler = null;
    }
    multiSelectOutsideHandler = (ev) => {
      const activePanel = qs('comboMultiPanel');
      if (!activePanel || !activePanel.classList.contains('active')) return;
      if (activePanel.contains(ev.target) || ev.target === input) return;
      closeMultiSelect();
    };
    document.addEventListener('mousedown', multiSelectOutsideHandler, true);
  }

  function openMultiSelect(input) {
    if (!input || !input.classList.contains('multi-input')) return;
    let panel = qs('comboMultiPanel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'comboMultiPanel';
      panel.className = 'combo-multi-panel';
      document.body.appendChild(panel);
    }
    const rect = input.getBoundingClientRect();
    panel.style.left = `${rect.left + window.scrollX}px`;
    panel.style.top = `${rect.bottom + window.scrollY + 4}px`;
    panel.dataset.targetRow = input.dataset.row;
    panel.dataset.field = input.dataset.field;

    const activeLang = getComboLang();
    let options = [];
    try {
      options = JSON.parse(input.dataset.options || '[]');
    } catch { }
    if (input.dataset.field === 'special_condition') {
      options = getSpecialConditionOptions(activeLang);
      input.dataset.options = JSON.stringify(options);
    }
    if (input.dataset.field === 'tags') {
      options = getTagOptions(activeLang);
      input.dataset.options = JSON.stringify(options);
    }
    const rawValue = getMultiInputRawValue(input);
    const selected = new Set(parseMultiValue(rawValue));
    const applyLabel = comboT('ui.multi_apply', activeLang) || 'Apply';
    const clearLabel = comboT('ui.multi_clear', activeLang) || 'Clear';
    if (input.dataset.field === 'tags') {
      panel.innerHTML = `
        <div class="combo-multi-body combo-tag-picker">
          ${options
          .map((opt) => {
            const isSelected = selected.has(opt.value);
            const selectedClass = isSelected ? 'is-selected' : '';
            const mod = hashStringToMod(opt.value, TAG_COLOR_MOD);
            return `<button type="button" class="combo-tag-opt tagmod-${mod} ${selectedClass}" data-value="${escapeHtml(opt.value)}">${escapeHtml(opt.label)}</button>`;
          })
          .join('')}
        </div>
        <div class="combo-multi-actions">
          <button type="button" data-action="clear">${clearLabel}</button>
        </div>
      `;
    } else {
      panel.innerHTML = `
        <div class="combo-multi-body">
          ${options
          .map((opt) => {
            const checked = selected.has(opt.value) ? 'checked' : '';
            return `<label><input type="checkbox" value="${opt.value}" ${checked}/> ${opt.label}</label>`;
          })
          .join('')}
        </div>
        <div class="combo-multi-actions">
          <button type="button" data-action="apply">${applyLabel}</button>
          <button type="button" data-action="clear">${clearLabel}</button>
        </div>
      `;
    }
    panel.classList.add('active');

    panel.onclick = (ev) => {
      const target = ev.target;
      const action = target && target.dataset ? target.dataset.action : '';
      if (input.dataset.field === 'tags') {
        const btn = target && target.closest ? target.closest('button.combo-tag-opt[data-value]') : null;
        if (btn && btn.dataset && btn.dataset.value) {
          const value = String(btn.dataset.value || '').trim();
          if (!value) return;
          const values = new Set(parseMultiValue(getMultiInputRawValue(input)));
          const rowIdx = Number(input.dataset.row);
          const combo = Number.isFinite(rowIdx) && rowIdx >= 0 && rowIdx < state.combos.length ? state.combos[rowIdx] : null;
          const had = values.has(value);
          if (had) {
            values.delete(value);
            // If user removed an auto tag, keep it removed by suppressing it.
            if (combo && isCatalogAutoTag(value)) noteTagSuppressed(combo, value);
          } else {
            values.add(value);
            if (combo) noteTagUnsuppressed(combo, value);
          }
          const raw = Array.from(values).join(', ');
          input.dataset.rawValue = raw;
          input.value = raw;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          btn.classList.toggle('is-selected', values.has(value));
          return;
        }
        if (action === 'clear') {
          input.dataset.rawValue = '';
          input.value = '';
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          // Auto tags should still apply after clearing manual tags.
          const row = Number(input.dataset.row);
          if (Number.isFinite(row)) applyAutoTagsForRow(row);
          refreshMultiSelectPanel(getComboLang());
        }
        return;
      }

      if (action === 'apply') {
        const values = Array.from(panel.querySelectorAll('input[type="checkbox"]'))
          .filter((chk) => chk.checked)
          .map((chk) => chk.value);
        const raw = values.join(', ');
        input.dataset.rawValue = raw;
        if (input.dataset.field === 'special_condition') {
          input.value = formatSpecialConditionDisplay(raw, getComboLang());
        } else {
          input.value = raw;
        }
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        closeMultiSelect();
      }
      if (action === 'clear') {
        input.dataset.rawValue = '';
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        closeMultiSelect();
      }
    };
    installMultiSelectOutsideHandler(panel, input);
  }

  function refreshMultiSelectPanel(lang) {
    const panel = qs('comboMultiPanel');
    if (!panel || !panel.classList.contains('active')) return;
    const field = panel.dataset.field || '';
    const row = panel.dataset.targetRow || '';
    const input = ui.table
      ? ui.table.querySelector(`input.multi-input[data-field="${field}"][data-row="${row}"]`)
      : null;
    if (!input) return;
    const active = lang || getComboLang();
    let options = [];
    try {
      options = JSON.parse(input.dataset.options || '[]');
    } catch { }
    if (field === 'special_condition') {
      options = getSpecialConditionOptions(active);
      input.dataset.options = JSON.stringify(options);
    }
    if (field === 'tags') {
      options = getTagOptions(active);
      input.dataset.options = JSON.stringify(options);
    }
    const rawValue = getMultiInputRawValue(input);
    const selected = new Set(parseMultiValue(rawValue));
    const body = panel.querySelector('.combo-multi-body');
    if (body) {
      if (field === 'tags') {
        body.classList.add('combo-tag-picker');
        body.innerHTML = options
          .map((opt) => {
            const isSelected = selected.has(opt.value);
            const selectedClass = isSelected ? 'is-selected' : '';
            const mod = hashStringToMod(opt.value, TAG_COLOR_MOD);
            return `<button type="button" class="combo-tag-opt tagmod-${mod} ${selectedClass}" data-value="${escapeHtml(opt.value)}">${escapeHtml(opt.label)}</button>`;
          })
          .join('');
      } else {
        body.classList.remove('combo-tag-picker');
        body.innerHTML = options
          .map((opt) => {
            const checked = selected.has(opt.value) ? 'checked' : '';
            return `<label><input type="checkbox" value="${opt.value}" ${checked}/> ${opt.label}</label>`;
          })
          .join('');
      }
    }
  }

  function closeMultiSelect() {
    const panel = qs('comboMultiPanel');
    if (!panel) return;
    panel.classList.remove('active');
    if (multiSelectOutsideHandler) {
      document.removeEventListener('mousedown', multiSelectOutsideHandler, true);
      multiSelectOutsideHandler = null;
    }
  }

  function parseMultiValue(value) {
    if (!value) return [];
    return String(value)
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
  }

  function getSelectedComboReportContext() {
    const index = Number.isFinite(state.selectedGroup) ? state.selectedGroup : -1;
    const combo = index >= 0 ? (state.combos[index] || null) : null;
    if (!combo) return null;
    const snippet = {
      command: String(combo.command || ''),
      notes: String(combo.combo_notes || ''),
      mode: String(state.controlMode || 'classic'),
      authoredVersion: String(combo.game_version || ''),
    };
    return { row: index + 1, snippet };
  }

  window.applyComboLanguage = applyComboLanguage;
  window.getComboReportContext = getSelectedComboReportContext;
  window.debugCommandSteps = (commandText = '') => commandToCalcStepTokens(String(commandText || ''));
  window.debugComboDamage = (characterSlug, mode, command, specialCondition = '') =>
    buildComboDamageTraceFor(characterSlug, mode, command, specialCondition);
  window.debugComboFrameAdv = (characterSlug, mode, command, specialCondition = '', distance = '') =>
    buildComboFrameAdvTraceFor(characterSlug, mode, command, specialCondition, distance);
  window.getComboDamageTrace = (rowIndex = null) => {
    if (!Number.isFinite(Number(rowIndex))) {
      const selected = Number.isFinite(state.selectedGroup) ? state.selectedGroup : -1;
      if (selected >= 0) {
        const combo = state.combos[selected];
        return combo ? buildComboDamageTrace(combo) : null;
      }
      return null;
    }
    const idx = Math.max(0, Math.trunc(Number(rowIndex)));
    const combo = state.combos[idx];
    return combo ? buildComboDamageTrace(combo) : null;
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.addEventListener('resize', () => {
    if (ui.comboView && ui.table) {
      ensureTableScrollContainer();
      layoutInputButtons();
      layoutHeaderActions();
      applyComboColumnWidths();
      if (ui.hydrationStatus && !ui.hydrationStatus.classList.contains('hidden')) {
        positionHydrationStatusUi();
      }
    }
  });

  async function switchCharacterCombos(slug) {
    if (!slug) return;
    const current = state.currentCharacter || getCharacterSlugFromUi();
    if (slug === current) return;
    persist({ immediate: true, dirty: false });
    state.currentCharacter = slug;
    persistComboCharacter(slug);
    if (ui.comboView) ui.comboView.dataset.character = slug;
    resetHydrationState();
    loadState({ resetIfMissing: true });
    ensureSampleCombo();
    syncFirstRowSampleForCurrentMode();
    resetRenderLimitForCurrentData({ keepCurrent: false });
    const fullTarget = getRenderTargetCount();
    const initialTarget = getFastBootTarget(fullTarget);
    trimGroupCount(initialTarget);
    if (initialTarget > CHUNKED_APPLY_THRESHOLD) {
      await ensureGroupCountChunked(initialTarget);
    } else {
      ensureGroupCount(initialTarget);
    }
    if (state.groups.length > CHUNKED_APPLY_THRESHOLD) {
      await applyStateToTableChunked();
    } else {
      applyStateToTable();
    }
    syncAkiPoisonVariantColumns();
    if (state.autoInputEnabled !== false && getPerfRowCount() <= DERIVED_AUTO_REFRESH_MAX_LOADED_ROWS) {
      refreshDerivedDamageForAllRows();
    }
    refreshSpecialConditionTableInputs(getComboLang());
    applyComboFilterLabels(getComboLang());
    updateEmptyGroups();
    applyFilters();
    updateLoadMoreControl();
    setSelectedGroup(0);
    normalizeStoredCompareComboIds();
    refreshCompareTrayUi();
    requestTreeRebuild();
  }

  // ── COMBO TREE VIEW ──────────────────────────────────────────────────────────

  const treeTokenCache = new Map(); // combo._id → string[]
  let treeRebuildTimer = null;
  let treeRebuildRafId = null;
  const comboTreeState = { expandedNodes: new Set() };
  const TREE_NODE_ID_SEP = '\u241E';
  const TREE_DRIVE_STEP_CACHE_MAX = 6000;
  const treeDriveStepResolveCache = new Map();
  const TREE_RAIL_MODE_KEY = 'lm_tree_rail_mode_v1';
  const treeRailState = { mode: 'drive', lastRoot: null };
  const treeDetailState = { comboIndex: -1, selectedNodeId: '', pendingReturnFocusEl: null };
  const TREE_DETAIL_FIELDS = [...FIELD_ORDER];
  const TREE_DETAIL_EDITABLE_FIELDS = ['command', 'tags', 'combo_notes', 'oki', 'extra_notes', 'combo_url'];
  const TREE_PILL_FILTER_FIELD_MAP = {
    distance: 'distance',
    position: 'position',
    counter: 'counter',
    bo: 'bo',
    special: 'special',
  };
  const TREE_DETAIL_SECTIONS = [
    { key: 'conditions', fields: ['control_mode', 'distance', 'position', 'counter_type', 'bo_state', 'drive_req', 'sa_req', 'vs_character', 'special_condition'] },
    { key: 'damage', fields: ['damage_jp', 'damage_bo_guard', 'damage_normal', 'damage_counter', 'damage_punish', 'damage_normal_ca', 'damage_counter_ca', 'damage_punish_ca', 'damage_poison_normal', 'damage_poison_counter', 'damage_poison_punish', 'damage_poison_normal_ca', 'damage_poison_counter_ca', 'damage_poison_punish_ca'] },
    { key: 'drive', fields: ['d_guard', 'd_normal', 'd_pc', 'drive_delta', 'drive_delta_opponent', 'drive_efficiency'] },
    { key: 'sa', fields: ['sa_delta', 'sa_delta_opponent'] },
    { key: 'other', fields: ['carry_distance', 'end_distance', 'frame_adv', 'opponent_state', 'safe_jump', 'side_switch', 'interrupt', 'oki'] },
  ];
  let treeFlowRenderOptions = {};
  let treePillFilterOutsideHandler = null;
  let treeNodeMenuOutsideHandler = null;
  let treeNodeContextNodeId = '';
  let treeNodeContextComboIdx = -1;
  let treeThemeObserver = null;
  let treeBootRenderScheduled = false;

  function getTreeRailStoredMode() {
    try {
      const v = localStorage.getItem(TREE_RAIL_MODE_KEY);
      if (v === 'damage' || v === 'drive') return v;
    } catch (_) { }
    return 'drive';
  }

  function setTreeRailStoredMode(mode) {
    try { localStorage.setItem(TREE_RAIL_MODE_KEY, mode); } catch (_) { }
  }

  function getTreeNodeById(root, nodeId) {
    if (!root || !nodeId) return null;
    const stack = [root];
    while (stack.length) {
      const n = stack.pop();
      if (!n) continue;
      if (String(n.id || '') === String(nodeId)) return n;
      if (Array.isArray(n.children) && n.children.length) {
        for (let i = n.children.length - 1; i >= 0; i -= 1) stack.push(n.children[i]);
      }
    }
    return null;
  }

  function findTreeNodeOwningComboIndex(node, idx) {
    const want = Number(idx);
    if (!node || !Number.isFinite(want)) return null;
    if (Array.isArray(node.comboGlobalIndexes) && node.comboGlobalIndexes.some((g) => Number(g) === want)) {
      return node;
    }
    const children = Array.isArray(node.children) ? node.children : [];
    for (let i = 0; i < children.length; i += 1) {
      const hit = findTreeNodeOwningComboIndex(children[i], want);
      if (hit) return hit;
    }
    return null;
  }

  function comboIndexPlacedInCurrentTree(idx) {
    const want = Number(idx);
    const root = treeRailState.lastRoot;
    if (!root || !Number.isFinite(want) || want < 0) return false;
    return findTreeNodeOwningComboIndex(root, want) != null;
  }

  function expandTreeSubtree(node) {
    if (!node) return;
    comboTreeState.expandedNodes.add(node.id);
    if (Array.isArray(node.children) && node.children.length) {
      node.children.forEach((child) => expandTreeSubtree(child));
    }
  }

  function collapseTreeSubtree(node) {
    if (!node) return;
    comboTreeState.expandedNodes.delete(node.id);
    if (Array.isArray(node.children) && node.children.length) {
      node.children.forEach((child) => collapseTreeSubtree(child));
    }
  }

  function collectDescendantComboIndexes(node, out = []) {
    if (!node || !Array.isArray(node.children) || !node.children.length) return out;
    node.children.forEach((child) => {
      if (Array.isArray(child.comboGlobalIndexes) && child.comboGlobalIndexes.length) {
        child.comboGlobalIndexes.forEach((idx) => {
          if (Number.isFinite(Number(idx))) out.push(Number(idx));
        });
      }
      collectDescendantComboIndexes(child, out);
    });
    return out;
  }

  function focusComboDetailsCommandAtEnd() {
    const cmdEl = qs('comboDetailsCommandEdit');
    if (!cmdEl || typeof cmdEl.focus !== 'function') return;
    cmdEl.focus({ preventScroll: true });
    setActiveCell(cmdEl);
    const sel = window.getSelection();
    if (sel) {
      const range = document.createRange();
      range.selectNodeContents(cmdEl);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    cmdEl.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function createComboFromTreeNodePath(node) {
    if (!node || !node.id) return;
    const tokens = String(node.id)
      .split(TREE_NODE_ID_SEP)
      .map((t) => String(t || '').trim())
      .filter(Boolean);
    if (!tokens.length) return;
    const combo = defaultCombo();
    combo.command = tokens.join(' > ');
    combo.control_mode = String(state.controlMode || combo.control_mode || 'modern').toLowerCase();
    combo._manual = true;
    setComboFieldSource(combo, 'command', 'user');
    const inserted = insertComboAt(state.combos.length, combo, { scrollToRow: false });
    const onTreePage = document.body && document.body.getAttribute('data-view') === 'tree';
    if (Number.isFinite(inserted) && inserted >= 0) {
      setSelectedGroup(inserted, { scroll: false });
      if (onTreePage) setTreeDetailSelectedCombo(inserted);
    }
    doRebuildTree();
    if (onTreePage && Number.isFinite(inserted) && inserted >= 0) {
      window.requestAnimationFrame(() => window.requestAnimationFrame(focusComboDetailsCommandAtEnd));
    }
  }

  function deleteTreeNodeChildrenCombos(node) {
    if (!node) return;
    const indexes = Array.from(new Set(collectDescendantComboIndexes(node, [])))
      .filter((idx) => Number.isFinite(idx) && idx >= 0 && idx < state.combos.length)
      .sort((a, b) => a - b);
    if (!indexes.length) return;
    const lang = getComboLang();
    const msg = comboMsg('tree_delete_children_confirm', { n: indexes.length }, lang)
      || (lang === 'en'
        ? `Delete ${indexes.length} child combos under this node?`
        : `このノード配下の子コンボ ${indexes.length} 件を削除しますか？`);
    if (!window.confirm(msg)) return;
    pushUndoHistory('delete-combo');
    const restoreScroll = preserveTableScrollPosition();
    indexes.forEach((idx) => {
      state.combos[idx] = defaultCombo();
      if (idx === 0 && shouldUseSampleComboForFirstRow()) {
        setSampleSuppressedForMode(state.combos[idx], state.controlMode, true);
      }
    });
    persist();
    if (isVirtualScrollEnabled()) {
      applyFilters();
      renderVirtualWindow({ force: true });
    } else {
      const min = indexes[0];
      const max = indexes[indexes.length - 1];
      applyStateToTable({
        rangeStart: min,
        rangeEnd: max + 1,
        skipHeavyVisuals: true,
        skipFrameMeterRender: true,
      });
      updateEmptyGroups();
      if (hasActiveComplexComboFilters()) applyFilters();
      else {
        applyVisibilityForGroupRange(min, max + 1);
        queueLoadMoreVisibleClassRefresh();
      }
    }
    restoreScroll();
    doRebuildTree();
  }

  function closeTreeNodeContextMenu() {
    const menu = qs('treeNodeContextMenu');
    if (menu) {
      menu.classList.add('hidden');
      menu.setAttribute('aria-hidden', 'true');
      menu.style.visibility = '';
    }
    treeNodeContextNodeId = '';
    treeNodeContextComboIdx = -1;
    if (treeNodeMenuOutsideHandler) {
      document.removeEventListener('mousedown', treeNodeMenuOutsideHandler, true);
      treeNodeMenuOutsideHandler = null;
    }
  }

  function ensureTreeNodeContextMenu() {
    let menu = qs('treeNodeContextMenu');
    const needsMarkup = !menu
      || !menu.querySelector('[data-action="add-combo-compare"].tree-ctx-compare-last');
    if (!menu) {
      menu = document.createElement('div');
      menu.id = 'treeNodeContextMenu';
      document.body.appendChild(menu);
    } else if (menu.parentNode !== document.body) {
      document.body.appendChild(menu);
    }
    if (needsMarkup) {
      menu.className = 'combo-row-context-menu tree-node-context-menu hidden';
      menu.removeAttribute('hidden');
      menu.setAttribute('role', 'menu');
      menu.setAttribute('aria-hidden', 'true');
      menu.innerHTML = `
      <button type="button" class="combo-row-context-item" role="menuitem" data-action="expand-subtree"></button>
      <button type="button" class="combo-row-context-item" role="menuitem" data-action="collapse-subtree"></button>
      <div class="combo-row-context-sep"></div>
      <button type="button" class="combo-row-context-item" role="menuitem" data-action="add-from-node"></button>
      <button type="button" class="combo-row-context-item" role="menuitem" data-action="delete-children"></button>
      <div class="combo-row-context-sep tree-ctx-leaf-compare-sep hidden" role="separator"></div>
      <button type="button" class="combo-row-context-item tree-ctx-leaf-compare tree-ctx-compare-last hidden" role="menuitem" data-action="add-combo-compare"></button>
    `;
    }
    if (!menu.dataset.lmTreeCtxClickBound) {
      menu.dataset.lmTreeCtxClickBound = '1';
      menu.addEventListener('click', (ev) => {
        const item = ev.target && ev.target.closest ? ev.target.closest('.combo-row-context-item[data-action]') : null;
        if (!item || item.disabled) return;
        const action = String(item.dataset.action || '');
        if (action === 'add-combo-compare') {
          const idx = Number(treeNodeContextComboIdx);
          if (Number.isFinite(idx) && idx >= 0) addComboIndexesToCompare([idx]);
          closeTreeNodeContextMenu();
          return;
        }
        const root = treeRailState.lastRoot;
        const node = getTreeNodeById(root, treeNodeContextNodeId);
        if (!node) {
          closeTreeNodeContextMenu();
          return;
        }
        if (action === 'expand-subtree') {
          expandTreeSubtree(node);
          doRebuildTree();
        } else if (action === 'collapse-subtree') {
          collapseTreeSubtree(node);
          doRebuildTree();
        } else if (action === 'add-from-node') {
          createComboFromTreeNodePath(node);
        } else if (action === 'delete-children') {
          deleteTreeNodeChildrenCombos(node);
        }
        closeTreeNodeContextMenu();
      });
    }
    return menu;
  }

  function openTreeNodeContextMenu(anchorEl, node, options = {}) {
    if (!anchorEl || !node) return;
    const menu = ensureTreeNodeContextMenu();
    const lang = getComboLang();
    const comboIdxOpt = options && options.comboIndex;
    const comboIdx = Number.isFinite(Number(comboIdxOpt)) ? Number(comboIdxOpt) : -1;
    treeNodeContextComboIdx = comboIdx;
    const hasChildren = !!(Array.isArray(node.children) && node.children.length);
    const addCompareBtn = menu.querySelector('[data-action="add-combo-compare"]');
    const addCompareSep = menu.querySelector('.tree-ctx-leaf-compare-sep');
    if (addCompareBtn) {
      addCompareBtn.textContent = comboT('ui.context_add_to_compare', lang) || 'Add to compare';
      const showLeaf = comboIdx >= 0;
      addCompareBtn.classList.toggle('hidden', !showLeaf);
      addCompareBtn.disabled = !showLeaf;
      if (addCompareSep) addCompareSep.classList.toggle('hidden', !showLeaf);
    }
    const expandBtn = menu.querySelector('[data-action="expand-subtree"]');
    const collapseBtn = menu.querySelector('[data-action="collapse-subtree"]');
    const addBtn = menu.querySelector('[data-action="add-from-node"]');
    const delBtn = menu.querySelector('[data-action="delete-children"]');
    if (expandBtn) {
      expandBtn.textContent = comboT('ui.tree_ctx_expand', lang) || (lang === 'en' ? 'Expand subtree' : 'このノード配下を展開');
      expandBtn.disabled = !hasChildren;
    }
    if (collapseBtn) {
      collapseBtn.textContent = comboT('ui.tree_ctx_collapse', lang) || (lang === 'en' ? 'Collapse subtree' : 'このノード配下を折りたたみ');
      collapseBtn.disabled = !hasChildren;
    }
    if (addBtn) {
      addBtn.textContent = comboT('ui.tree_ctx_add_path', lang) || (lang === 'en' ? 'Add combo from this path' : 'この経路でコンボを追加');
      addBtn.disabled = false;
    }
    if (delBtn) {
      delBtn.textContent = comboT('ui.tree_ctx_delete_children', lang) || (lang === 'en' ? 'Delete child combos' : '子コンボを削除');
      delBtn.disabled = !hasChildren;
    }
    treeNodeContextNodeId = String(node.id || '');
    menu.style.left = '0px';
    menu.style.top = '0px';
    menu.removeAttribute('hidden');
    menu.classList.remove('hidden');
    menu.setAttribute('aria-hidden', 'false');
    menu.style.visibility = 'hidden';
    const rect = menu.getBoundingClientRect();
    const anchorRect = anchorEl.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
    const vh = window.innerHeight || document.documentElement.clientHeight || 720;
    let x = anchorRect.left;
    let y = anchorRect.bottom + 4;
    x = Math.max(6, Math.min(x, vw - rect.width - 6));
    y = Math.max(6, Math.min(y, vh - rect.height - 6));
    menu.style.left = `${Math.round(x)}px`;
    menu.style.top = `${Math.round(y)}px`;
    menu.style.visibility = '';
    if (treeNodeMenuOutsideHandler) {
      document.removeEventListener('mousedown', treeNodeMenuOutsideHandler, true);
      treeNodeMenuOutsideHandler = null;
    }
    treeNodeMenuOutsideHandler = (ev) => {
      const m = qs('treeNodeContextMenu');
      if (!m || m.classList.contains('hidden')) return;
      if (m.contains(ev.target)) return;
      if (anchorEl.contains(ev.target)) return;
      closeTreeNodeContextMenu();
    };
    document.addEventListener('mousedown', treeNodeMenuOutsideHandler, true);
  }

  function getTreePillFilterOptions(key) {
    const lang = getComboLang();
    if (key === 'distance') {
      return [
        { value: '-', label: '-' },
        { value: '密着', label: comboValueLabel('close', '密着', lang) || '密着' },
        { value: '先端', label: comboValueLabel('tip', '先端', lang) || '先端' },
      ];
    }
    if (key === 'position') {
      return [
        { value: '地上', label: comboValueLabel('ground', '地上', lang) || '地上' },
        { value: '空中', label: comboValueLabel('air', '空中', lang) || '空中' },
        { value: '壁', label: comboValueLabel('wall', '壁', lang) || '壁' },
        { value: '逆壁', label: comboValueLabel('reverse_wall', '逆壁', lang) || '逆壁' },
        { value: '壁付近', label: comboValueLabel('near_wall', '壁付近', lang) || '壁付近' },
        { value: '端端', label: comboValueLabel('far_wall', '端端', lang) || '端端' },
      ];
    }
    if (key === 'counter') {
      return [
        { value: 'C', label: 'C' },
        { value: 'PC', label: 'PC' },
      ];
    }
    if (key === 'bo') {
      return [
        { value: 'BO', label: 'BO' },
        { value: 'スタン', label: comboValueLabel('stun', 'スタン', lang) || 'スタン' },
      ];
    }
    if (key === 'special') {
      const options = getSpecialConditionOptions(lang)
        .filter((opt) => String(opt && opt.value ? opt.value : '').trim())
        .map((opt) => ({ value: String(opt.value), label: String(opt.label || opt.value) }));
      return options;
    }
    return [];
  }

  function refreshTreePillFilterButtons() {
    const pills = Array.from(document.querySelectorAll('#treeView .tree-chart-pill[data-tree-filter]'));
    pills.forEach((pill) => {
      const key = String(pill.dataset.treeFilter || '').trim();
      const stateKey = TREE_PILL_FILTER_FIELD_MAP[key];
      const selected = stateKey && Array.isArray(state.filters[stateKey]) ? state.filters[stateKey] : [];
      const count = selected.length;
      pill.classList.toggle('is-active', count > 0);
      pill.title = count > 0
        ? `${pill.textContent || ''} (${count})`
        : `${pill.textContent || ''}`;
    });
  }

  function renderTreeInlineFilterGroups() {
    const host = qs('treeInlineFilterGroups');
    if (!host) return;
    const defs = [
      { key: 'distance', label: comboT('filter.distance') || 'Distance' },
      { key: 'position', label: comboT('filter.position') || 'Position' },
      { key: 'counter', label: comboT('filter.counter') || 'Counter' },
      { key: 'bo', label: comboT('filter.bo') || 'BO/Stun' },
      { key: 'special', label: comboT('filter.special') || 'Special Conditions' },
    ];
    host.innerHTML = defs.map((def) => {
      const stateKey = TREE_PILL_FILTER_FIELD_MAP[def.key];
      const selected = new Set(Array.isArray(state.filters[stateKey]) ? state.filters[stateKey].map((v) => String(v)) : []);
      const options = getTreePillFilterOptions(def.key);
      const items = options.map((opt) => {
        const value = String(opt.value || '');
        const checked = selected.has(value) ? 'checked' : '';
        return `<label class="tree-inline-filter-item"><input type="checkbox" data-tree-inline-filter="${escapeHtml(def.key)}" value="${escapeHtml(value)}" ${checked}><span>${escapeHtml(String(opt.label || value))}</span></label>`;
      }).join('');
      return `<div class="tree-inline-filter-group"><div class="tree-inline-filter-title">${escapeHtml(def.label)}</div><div class="tree-inline-filter-list">${items}</div></div>`;
    }).join('');
    host.querySelectorAll('input[data-tree-inline-filter]').forEach((input) => {
      input.addEventListener('change', () => {
        const key = String(input.getAttribute('data-tree-inline-filter') || '').trim();
        const stateKey = TREE_PILL_FILTER_FIELD_MAP[key];
        if (!stateKey) return;
        const values = Array.from(host.querySelectorAll(`input[data-tree-inline-filter="${key}"]:checked`))
          .map((el) => String(el.value || '').trim())
          .filter(Boolean);
        state.filters[stateKey] = values;
        applyFilters();
        refreshTreePillFilterButtons();
      });
    });
  }

  function closeTreePillFilterPanel() {
    const panel = qs('treePillFilterPopover');
    if (panel) {
      panel.classList.add('hidden');
      panel.style.display = 'none';
    }
    if (treePillFilterOutsideHandler) {
      document.removeEventListener('mousedown', treePillFilterOutsideHandler, true);
      treePillFilterOutsideHandler = null;
    }
  }

  function ensureTreePillFilterPanel() {
    let panel = qs('treePillFilterPopover');
    if (panel) return panel;
    panel = document.createElement('div');
    panel.id = 'treePillFilterPopover';
    panel.className = 'tree-pill-filter-panel hidden';
    panel.innerHTML = `
      <div class="tree-pill-filter-head" id="treePillFilterHead"></div>
      <div class="tree-pill-filter-body" id="treePillFilterBody"></div>
      <div class="tree-pill-filter-actions">
        <button type="button" class="tree-pill-filter-btn" data-action="clear">${escapeHtml(comboT('filter.clear') || 'Clear')}</button>
        <button type="button" class="tree-pill-filter-btn" data-action="apply">${escapeHtml(comboT('filter.apply') || 'Apply')}</button>
      </div>
    `;
    document.body.appendChild(panel);
    panel.style.display = 'none';
    panel.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const btn = ev.target && ev.target.closest ? ev.target.closest('.tree-pill-filter-btn[data-action]') : null;
      if (!btn) return;
      const action = String(btn.dataset.action || '');
      const key = String(panel.dataset.filterKey || '');
      const stateKey = TREE_PILL_FILTER_FIELD_MAP[key];
      if (!stateKey) return;
      if (action === 'clear') {
        state.filters[stateKey] = [];
        applyFilters();
        refreshTreePillFilterButtons();
        closeTreePillFilterPanel();
        return;
      }
      if (action === 'apply') {
        const selected = Array.from(panel.querySelectorAll('input[name="treePillFilterValue"]:checked'))
          .map((input) => String(input.value || '').trim())
          .filter(Boolean);
        state.filters[stateKey] = selected;
        applyFilters();
        refreshTreePillFilterButtons();
        closeTreePillFilterPanel();
      }
    });
    return panel;
  }

  function openTreePillFilterPanel(anchorEl, key) {
    const stateKey = TREE_PILL_FILTER_FIELD_MAP[key];
    if (!stateKey || !anchorEl) return;
    const panel = ensureTreePillFilterPanel();
    const head = panel.querySelector('#treePillFilterHead');
    const body = panel.querySelector('#treePillFilterBody');
    if (!head || !body) return;
    const options = getTreePillFilterOptions(key);
    const selected = new Set(Array.isArray(state.filters[stateKey]) ? state.filters[stateKey].map((v) => String(v)) : []);
    head.textContent = String(anchorEl.textContent || '').trim();
    body.innerHTML = options.length
      ? options.map((opt) => {
        const value = String(opt.value || '');
        const label = String(opt.label || value);
        const checked = selected.has(value) ? 'checked' : '';
        return `<label class="tree-pill-filter-item"><input type="checkbox" name="treePillFilterValue" value="${escapeHtml(value)}" ${checked}><span>${escapeHtml(label)}</span></label>`;
      }).join('')
      : `<div class="tree-pill-filter-item">${escapeHtml(comboT('filter.no_options') || 'No options')}</div>`;
    panel.dataset.filterKey = key;
    panel.classList.remove('hidden');
    panel.style.display = 'flex';
    panel.style.left = '0px';
    panel.style.top = '0px';
    const rect = anchorEl.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
    const vh = window.innerHeight || document.documentElement.clientHeight || 720;
    const left = Math.max(8, Math.min(rect.left, vw - panelRect.width - 8));
    const top = Math.max(8, Math.min(rect.bottom + 6, vh - panelRect.height - 8));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    if (treePillFilterOutsideHandler) {
      document.removeEventListener('mousedown', treePillFilterOutsideHandler, true);
      treePillFilterOutsideHandler = null;
    }
    treePillFilterOutsideHandler = (ev) => {
      if (!panel || panel.classList.contains('hidden')) return;
      if (panel.contains(ev.target)) return;
      if (anchorEl.contains(ev.target)) return;
      closeTreePillFilterPanel();
    };
    document.addEventListener('mousedown', treePillFilterOutsideHandler, true);
  }

  function getTreeCalcContextForDrive() {
    if (!comboCalcIndexData || typeof comboCalcIndexData !== 'object') return null;
    const character = getComboCalcCharacterSlug();
    if (!character) return null;
    const mode = canonicalControlMode(state.controlMode || 'classic') || 'classic';
    const tokenMap = comboCalcIndexData.characters
      && comboCalcIndexData.characters[character]
      && comboCalcIndexData.characters[character][mode];
    if (!tokenMap || typeof tokenMap !== 'object') return null;
    return { tokenMap, character, mode };
  }

  /** Resolve one tree-node label to a calc row (same path as drive-gauge timeline, no prev-chain context). */
  function resolveTreeLabelToDriveStep(rawLabel) {
    const raw = String(rawLabel || '').trim();
    if (!raw) return null;
    const ctx = getTreeCalcContextForDrive();
    if (!ctx) return null;
    const cacheKey = `${ctx.character}\u241E${ctx.mode}\u241E${raw}`;
    if (treeDriveStepResolveCache.has(cacheKey)) return treeDriveStepResolveCache.get(cacheKey);
    // Labels are one tree step (e.g. 2AUTOSP). Prefer the same tokenization as combo commands
    // so drive rail / spend stays in sync; fall back only when lookup fails.
    const steps = commandToCalcStepTokens(raw);
    const fromTokenize = steps.length ? steps[0] : '';
    const fromSegment = normalizeCommandSegmentForCalc(raw);
    const fromKey = normalizeCalcTokenKey(raw);
    const candidates = [];
    if (fromTokenize) candidates.push(fromTokenize);
    if (fromSegment && fromSegment !== fromTokenize) candidates.push(fromSegment);
    if (fromKey && !candidates.includes(fromKey)) candidates.push(fromKey);
    if (raw && !candidates.includes(raw)) candidates.push(raw);
    let entry = null;
    let stepToken = '';
    for (let ci = 0; ci < candidates.length; ci += 1) {
      const cand = candidates[ci];
      if (!cand) continue;
      const hit = resolveCalcStepEntry(cand, ctx.tokenMap, {
        preferSa3: true,
        characterSlug: ctx.character,
        mode: ctx.mode,
      });
      if (hit) {
        entry = hit;
        stepToken = cand;
        break;
      }
    }
    const payload = entry ? { entry, stepToken, raw } : null;
    if (treeDriveStepResolveCache.size >= TREE_DRIVE_STEP_CACHE_MAX) treeDriveStepResolveCache.clear();
    treeDriveStepResolveCache.set(cacheKey, payload);
    return payload;
  }

  /** Integer tiers for tree drive rail (same scale as legacy: CR=3, OD=2, DR/DI=1). */
  function treeDriveRailCostFromCalc(entry, stepToken) {
    if (!entry) return 0;
    const isCDR = isDriveRushCancelStepToken(stepToken);
    const isDR = !isCDR && isDriveRushEntry(entry, stepToken);
    const isDI = isFrameMeterDriveImpactEntry(entry, { stepToken });
    const isOD = !isDI && !isDR && !isCDR
      && isCalcOdEntryForStep(entry, stepToken) && getCalcEntryActionClass(entry) === 'special';
    if (isCDR) return 3;
    if (isOD) return 2;
    if (isDR || isDI) return 1;
    return 0;
  }

  function matchSaFlavorForTreeToken(tokenText) {
    const raw = String(tokenText || '');
    if (!raw) return '';
    for (let i = 0; i < SA_FILTER_DEFINITIONS.length; i += 1) {
      const def = SA_FILTER_DEFINITIONS[i];
      const pats = SA_COMMAND_PATTERNS[def.value];
      if (!pats) continue;
      for (let j = 0; j < pats.length; j += 1) {
        if (pats[j].test(raw)) return def.value;
      }
    }
    return '';
  }

  function classifyTreeBoxDriveBorder(label) {
    const raw = String(label || '');
    const k = normalizeCalcTokenKey(raw);
    // Literal CR / DR / DI tokens (same fast path as before).
    if (k === 'CR') return 'cr';
    if (k === 'DR') return 'dr';
    if (k === 'DI') return 'di';
    const saNum = k.match(/^SA([123])$/);
    if (saNum) return `sa${saNum[1]}`;

    const resolved = resolveTreeLabelToDriveStep(raw);
    if (resolved && resolved.entry) {
      const { entry, stepToken } = resolved;
      const superLevel = getCalcEntrySuperLevel(entry);
      if (isCalcCaEntry(entry) || superLevel === 3) return 'sa3';
      if (superLevel === 2) return 'sa2';
      if (superLevel === 1) return 'sa1';

      const isCDR = isDriveRushCancelStepToken(stepToken);
      const isDR = !isCDR && isDriveRushEntry(entry, stepToken);
      const isDI = isFrameMeterDriveImpactEntry(entry, { stepToken });
      const isOD = !isDI && !isDR && !isCDR
        && isCalcOdEntryForStep(entry, stepToken) && getCalcEntryActionClass(entry) === 'special';

      if (isCDR) return 'cr';
      if (isDR) return 'dr';
      if (isDI) return 'di';
      if (isOD) return 'od';
    }

    const flav = matchSaFlavorForTreeToken(raw);
    if (flav) return flav.replace(/_/g, '-');
    return '';
  }

  /** Per-step drive spend estimate for tree rail (calc-backed; CR/DR token fallback when DB missing). */
  function estimateSingleTokenDriveCost(rawToken) {
    const raw = String(rawToken || '');
    const k = normalizeCalcTokenKey(raw);
    if (k === 'CR') return 3;
    if (k === 'DR') return 1;

    const resolved = resolveTreeLabelToDriveStep(raw);
    if (resolved && resolved.entry) {
      return treeDriveRailCostFromCalc(resolved.entry, resolved.stepToken);
    }
    return 0;
  }

  function estimateDriveSpentFromTokens(tokens) {
    if (!Array.isArray(tokens)) return 0;
    let sum = 0;
    tokens.forEach((t) => { sum += estimateSingleTokenDriveCost(t); });
    return sum;
  }

  function getComboDamageRailMax(combo) {
    if (!combo || typeof combo !== 'object') return 0;
    const fields = ['damage_normal', 'damage_counter', 'damage_normal_ca', 'damage_counter_ca'];
    let max = 0;
    fields.forEach((f) => {
      const n = parseNumericText(combo[f]);
      if (n != null && n > max) max = n;
    });
    return max;
  }

  function syncTreeRailModeButtons() {
    const d = qs('treeRailModeDrive');
    const g = qs('treeRailModeDamage');
    if (d) d.classList.toggle('is-active', treeRailState.mode === 'drive');
    if (g) g.classList.toggle('is-active', treeRailState.mode === 'damage');
  }

  function setTreeRailMode(mode) {
    if (mode !== 'damage' && mode !== 'drive') return;
    treeRailState.mode = mode;
    setTreeRailStoredMode(mode);
    syncTreeRailModeButtons();
    doRebuildTree();
  }

  function isTreeNodeFlowExpanded(node, opt = treeFlowRenderOptions) {
    if (opt.expandAll === true) return true;
    if (opt.collapseAll === true) return false;
    return comboTreeState.expandedNodes.has(node.id);
  }

  function getTreeRepresentativeComboIndex(node) {
    if (!node) return -1;
    const terminal = treeNodeTerminalComboPairs(node);
    if (terminal.length) {
      const sorted = terminal.map((p) => p.gIdx).sort((a, b) => a - b);
      return sorted[0];
    }
    const children = Array.isArray(node.children) ? node.children : [];
    const fromChildren = [];
    for (let i = 0; i < children.length; i += 1) {
      const r = getTreeRepresentativeComboIndex(children[i]);
      if (r >= 0) fromChildren.push(r);
    }
    if (!fromChildren.length) return -1;
    fromChildren.sort((a, b) => a - b);
    return fromChildren[0];
  }

  function setTreeDetailSelectedCombo(index, options = {}) {
    const n = Number(index);
    const idx = Number.isFinite(n) && n >= 0 ? n : -1;
    treeDetailState.comboIndex = idx;
    if (options && options.returnFocusEl) treeDetailState.pendingReturnFocusEl = options.returnFocusEl;
    else treeDetailState.pendingReturnFocusEl = null;
    if (Object.prototype.hasOwnProperty.call(options, 'nodeId')) {
      treeDetailState.selectedNodeId = options.nodeId ? String(options.nodeId) : '';
    } else if (idx >= 0 && treeRailState.lastRoot) {
      const p = findTreeNodeIdsPathToComboIndex(treeRailState.lastRoot, idx, []);
      if (p && p.length) treeDetailState.selectedNodeId = p[p.length - 1];
    } else if (idx < 0) {
      treeDetailState.selectedNodeId = '';
    }
    renderTreeDetailPane();
    if (!isVirtualScrollEnabled() && idx >= 0 && idx >= state.groups.length) {
      requestBottomJumpSelection(idx);
    }
  }

  function treeDetailLabelForField(field, lang) {
    const active = lang || getComboLang();
    if (field === 'tags') return comboT('ui.combo_details_tags', active) || (active === 'en' ? 'Tags' : 'タグ');
    if (field === 'extra_notes') return comboT('ui.combo_details_extra_notes', active) || (active === 'en' ? 'Extra Notes' : '追加メモ');
    if (field === 'combo_url') return comboT('ui.combo_details_url', active) || 'URL';
    const labelEntry = XLSX_FIELD_LABELS[field];
    if (!labelEntry) return field;
    return String((labelEntry[active] != null ? labelEntry[active] : labelEntry.en) || field);
  }

  function treeDetailSectionTitle(sectionKey, lang) {
    const active = lang || getComboLang();
    if (sectionKey === 'conditions') return comboT('filter.range_group_conditions', active) || (active === 'en' ? 'Conditions' : '条件');
    if (sectionKey === 'damage') return comboT('filter.range_group_damage', active) || (active === 'en' ? 'Damage' : 'ダメージ');
    if (sectionKey === 'drive') return comboT('filter.range_group_d_gauge', active) || (active === 'en' ? 'D Gauge' : 'Dゲージ');
    if (sectionKey === 'sa') return comboT('filter.range_group_sa_gauge', active) || (active === 'en' ? 'SA Gauge' : 'SAゲージ');
    return comboT('filter.range_group_other', active) || (active === 'en' ? 'Other' : 'その他');
  }

  function normalizeTreeDetailValue(combo, field) {
    const raw = combo && combo[field];
    const text = raw == null ? '' : String(raw).trim();
    if (!text) return '-';
    return text;
  }

  function getTreeDetailVideoThumbnail(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    try {
      const u = new URL(raw);
      const host = String(u.hostname || '').toLowerCase();
      if (host.includes('youtube.com')) {
        const id = u.searchParams.get('v');
        if (id) return `https://img.youtube.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
      }
      if (host.includes('youtu.be')) {
        const id = String(u.pathname || '').replace(/^\//, '').trim();
        if (id) return `https://img.youtube.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
      }
    } catch (_) { }
    return '';
  }

  function readTreeDetailEditableValues() {
    const values = {};
    const commandInput = qs('treeDetailCommandInput');
    const tagsInput = qs('treeDetailTagsInput');
    const notesInput = qs('treeDetailNotesInput');
    const okiInput = qs('treeDetailOkiInput');
    const extraInput = qs('treeDetailExtraNotesInput');
    const urlInput = qs('treeDetailUrlInput');
    values.command = commandInput ? String(commandInput.value || '').trim() : '';
    values.tags = tagsInput ? String(tagsInput.value || '').trim() : '';
    values.combo_notes = notesInput ? String(notesInput.value || '').trim() : '';
    values.oki = okiInput ? String(okiInput.value || '').trim() : '';
    values.extra_notes = extraInput ? String(extraInput.value || '').trim() : '';
    values.combo_url = urlInput ? String(urlInput.value || '').trim() : '';
    document.querySelectorAll('#treeDetailGrid .tree-detail-value-input[data-field]').forEach((input) => {
      if (!input || !input.dataset) return;
      const field = String(input.dataset.field || '').trim();
      if (!field) return;
      values[field] = String(input.value || '').trim();
    });
    return values;
  }

  function saveTreeDetailPaneEdits() {
    const idx = Number(treeDetailState.comboIndex);
    if (!Number.isFinite(idx) || idx < 0 || idx >= state.combos.length) return;
    const combo = state.combos[idx];
    if (!combo || typeof combo !== 'object') return;
    const values = readTreeDetailEditableValues();
    const prevCommand = String(combo.command || '').trim();
    const prevTags = String(combo.tags || '').trim();
    const prevNotes = String(combo.combo_notes || '').trim();
    const prevOki = String(combo.oki || '').trim();
    const prevExtra = String(combo.extra_notes || '').trim();
    const prevUrl = String(combo.combo_url || '').trim();
    const prevByField = {};
    FIELD_ORDER.forEach((field) => {
      prevByField[field] = String(combo[field] == null ? '' : combo[field]).trim();
    });

    combo.command = values.command;
    combo.tags = values.tags;
    combo.combo_notes = values.combo_notes;
    combo.oki = values.oki;
    combo.extra_notes = values.extra_notes;
    combo.combo_url = values.combo_url;

    TREE_DETAIL_EDITABLE_FIELDS.forEach((field) => {
      if (field === 'tags') setComboFieldSource(combo, field, values[field] ? 'user' : '');
      else if (field !== 'command') setComboFieldSource(combo, field, values[field] ? 'user' : '');
    });

    if (values.command !== prevCommand) {
      setComboFieldSource(combo, 'command', values.command ? 'user' : '');
      setComboFieldSource(combo, 'frame_meter', '');
    }
    if (values.tags !== prevTags) setComboFieldSource(combo, 'tags', values.tags ? 'user' : '');
    if (values.combo_notes !== prevNotes) setComboFieldSource(combo, 'combo_notes', values.combo_notes ? 'user' : '');
    if (values.oki !== prevOki) setComboFieldSource(combo, 'oki', values.oki ? 'user' : '');
    if (values.extra_notes !== prevExtra) setComboFieldSource(combo, 'extra_notes', values.extra_notes ? 'user' : '');
    if (values.combo_url !== prevUrl) setComboFieldSource(combo, 'combo_url', values.combo_url ? 'user' : '');
    FIELD_ORDER.forEach((field) => {
      if (!Object.prototype.hasOwnProperty.call(values, field)) return;
      const next = String(values[field] || '').trim();
      combo[field] = next;
      if (next !== prevByField[field]) setComboFieldSource(combo, field, next ? 'user' : '');
    });

    combo._derivedDirty = true;
    syncDerivedComboFieldsForRow(idx, { forceSync: true, forceDamage: true, renderFrameMeter: false });
    persist();
    if (isVirtualScrollEnabled()) renderVirtualWindow({ force: true });
    else {
      applyStateToTable({
        rangeStart: idx,
        rangeEnd: idx + 1,
        skipFrameMeterRender: true,
      });
    }
    doRebuildTree();
    setTreeDetailSelectedCombo(idx);
  }

  function deleteTreeDetailSelectedCombo() {
    const idx = Number(treeDetailState.comboIndex);
    if (!Number.isFinite(idx) || idx < 0 || idx >= state.combos.length) return;
    if (!window.confirm(comboMsg('context_delete_confirm'))) return;
    deleteComboAtIndex(idx);
    doRebuildTree();
    setTreeDetailSelectedCombo(idx);
  }

  function renderTreeDetailPane() {
    const pane = qs('treeDetailPane');
    const headTextEl = qs('treeDetailHeadText');
    const openModalBtn = qs('treeDetailOpenModalBtn');
    const emptyEl = qs('treeDetailEmpty');
    const modalHost = qs('treeDetailModalHost');
    if (!pane || !emptyEl || !modalHost) return;
    const onTreePage = document.body && document.body.getAttribute('data-view') === 'tree';
    const activeLang = getComboLang();
    if (headTextEl) headTextEl.textContent = comboT('ui.tree_detail_head', activeLang) || (activeLang === 'en' ? 'Selected Combo' : '選択中コンボ');
    if (openModalBtn) {
      openModalBtn.textContent = comboT('ui.context_frame_meter_details', activeLang) || (activeLang === 'en' ? 'Combo Details' : 'コンボ詳細');
      openModalBtn.title = comboT('ui.context_frame_meter_details', activeLang) || (activeLang === 'en' ? 'Combo Details' : 'コンボ詳細');
    }
    emptyEl.textContent = comboT('ui.tree_detail_empty', activeLang) || (activeLang === 'en' ? 'Select a branch to show details.' : '枝を選択すると詳細を表示します。');
    const idx = Number(treeDetailState.comboIndex);
    const combo = Number.isFinite(idx) && idx >= 0 ? state.combos[idx] : null;
    if (!combo) {
      treeDetailState.pendingReturnFocusEl = null;
      emptyEl.hidden = false;
      if (openModalBtn) openModalBtn.disabled = true;
      if (modalHost) modalHost.style.display = 'none';
      if (onTreePage) closeFrameMeterDetailsModal({ restoreFocus: false });
      if (onTreePage) syncTreeSelectionHighlight();
      return;
    }
    if (!onTreePage) return;
    if (!comboIndexPlacedInCurrentTree(idx)) {
      treeDetailState.pendingReturnFocusEl = null;
      emptyEl.textContent = comboT('ui.tree_detail_not_in_tree', activeLang)
        || (activeLang === 'en'
          ? 'This combo is not on the current tree (filters, empty command, or notation the tree cannot parse).'
          : 'このコンボは現在のツリーに表示されていません（フィルター、空のコマンド、ツリーが解釈できない表記など）。');
      emptyEl.hidden = false;
      if (openModalBtn) openModalBtn.disabled = true;
      if (modalHost) modalHost.style.display = 'none';
      closeFrameMeterDetailsModal({ restoreFocus: false });
      treeDetailState.comboIndex = -1;
      treeDetailState.selectedNodeId = '';
      syncTreeSelectionHighlight();
      return;
    }
    const returnFocusEl = treeDetailState.pendingReturnFocusEl;
    treeDetailState.pendingReturnFocusEl = null;
    emptyEl.hidden = true;
    if (openModalBtn) openModalBtn.disabled = false;
    // Reuse combo detail modal as the right pane in tree view.
    if (modalHost) modalHost.style.display = 'flex';
    openFrameMeterDetailsModal(idx, { treeDocked: true, returnFocusEl: returnFocusEl || null });
    syncTreeSelectionHighlight();
    return;

    /* Legacy custom tree detail pane (kept for fallback only). */
    const gridEl = qs('treeDetailGrid');
    if (gridEl) gridEl.innerHTML = '';
    const commandInput = qs('treeDetailCommandInput');
    const tagsInput = qs('treeDetailTagsInput');
    const notesInput = qs('treeDetailNotesInput');
    const okiInput = qs('treeDetailOkiInput');
    const extraInput = qs('treeDetailExtraNotesInput');
    const urlInput = qs('treeDetailUrlInput');
    if (commandInput) commandInput.value = String(combo.command || '');
    if (tagsInput) tagsInput.value = String(combo.tags || '');
    if (notesInput) notesInput.value = String(combo.combo_notes || '');
    if (okiInput) okiInput.value = String(combo.oki || '');
    if (extraInput) extraInput.value = String(combo.extra_notes || '');
    if (urlInput) urlInput.value = String(combo.combo_url || '');
    const mediaEl = qs('treeDetailMedia');
    const urlLinkEl = qs('treeDetailUrlLink');
    const thumbEl = qs('treeDetailVideoThumb');
    const comboUrl = String(combo.combo_url || '').trim();
    if (mediaEl) mediaEl.hidden = !comboUrl;
    if (urlLinkEl) {
      urlLinkEl.href = comboUrl || '#';
      urlLinkEl.textContent = comboUrl
        ? (comboT('ui.tree_open_url', getComboLang()) || (getComboLang() === 'en' ? 'Open URL' : 'URLを開く'))
        : (comboT('ui.tree_open_url', getComboLang()) || (getComboLang() === 'en' ? 'Open URL' : 'URLを開く'));
    }
    if (thumbEl) {
      const thumb = getTreeDetailVideoThumbnail(comboUrl);
      if (thumb) {
        thumb.src = thumb;
        thumb.hidden = false;
        thumb.onclick = () => {
          if (!comboUrl) return;
          window.open(comboUrl, '_blank', 'noopener,noreferrer');
        };
      } else {
        thumb.removeAttribute('src');
        thumb.hidden = true;
        thumb.onclick = null;
      }
    }
    const btnEl = qs('treeDetailButtons');
    if (btnEl) {
      const canonicalButtons = String(combo.buttons || '').trim() || String(combo.command || '').trim();
      const iconsOnly = canonicalButtons ? renderNotationIconsOnlyFromCanonical(canonicalButtons, getComboLang()) : '';
      btnEl.innerHTML = iconsOnly || escapeHtml(canonicalButtons || '-');
    }
    if (!gridEl) return;
    const lang = getComboLang();
    {
      const summaryEl = document.createElement('div');
      summaryEl.className = 'tree-detail-section';
      const titleEl = document.createElement('div');
      titleEl.className = 'tree-detail-section-title';
      titleEl.textContent = lang === 'en' ? 'Combo Summary' : 'コンボ概要';
      summaryEl.appendChild(titleEl);
      const summaryRows = [
        ['damage_normal', getComboEffectiveDamage(combo)],
        ['d_normal', getComboEffectiveDriveDamage(combo)],
        ['drive_delta', combo.drive_delta],
        ['drive_efficiency', combo.drive_efficiency],
        ['sa_delta', combo.sa_delta],
        ['carry_distance', combo.carry_distance],
        ['frame_adv', combo.frame_adv],
      ];
      summaryRows.forEach(([field, rawValue]) => {
        const rowEl = document.createElement('div');
        rowEl.className = 'tree-detail-row';
        const labelEl = document.createElement('div');
        labelEl.className = 'tree-detail-label';
        labelEl.textContent = treeDetailLabelForField(field, lang);
        const valueEl = document.createElement('div');
        valueEl.className = 'tree-detail-value';
        valueEl.textContent = (rawValue == null || String(rawValue).trim() === '') ? '-' : String(rawValue);
        rowEl.appendChild(labelEl);
        rowEl.appendChild(valueEl);
        summaryEl.appendChild(rowEl);
      });
      gridEl.appendChild(summaryEl);
    }
    TREE_DETAIL_SECTIONS.forEach((section) => {
      const secEl = document.createElement('div');
      secEl.className = 'tree-detail-section';
      const titleEl = document.createElement('div');
      titleEl.className = 'tree-detail-section-title';
      titleEl.textContent = treeDetailSectionTitle(section.key, lang);
      secEl.appendChild(titleEl);
      section.fields.forEach((field) => {
        if (REMOVED_COMBO_FIELDS.includes(field)) return;
        if (!TREE_DETAIL_FIELDS.includes(field)) return;
        const rowEl = document.createElement('div');
        rowEl.className = 'tree-detail-row';
        const labelEl = document.createElement('div');
        labelEl.className = 'tree-detail-label';
        labelEl.textContent = treeDetailLabelForField(field, lang);
        const valueEl = document.createElement('div');
        const valueInput = document.createElement('input');
        valueInput.className = 'tree-detail-value-input';
        valueInput.type = 'text';
        valueInput.dataset.field = field;
        valueInput.value = String(combo[field] == null ? '' : combo[field]);
        valueEl.className = 'tree-detail-value';
        valueEl.appendChild(valueInput);
        rowEl.appendChild(labelEl);
        rowEl.appendChild(valueEl);
        secEl.appendChild(rowEl);
      });
      gridEl.appendChild(secEl);
    });
    {
      const miscEl = document.createElement('div');
      miscEl.className = 'tree-detail-section';
      const titleEl = document.createElement('div');
      titleEl.className = 'tree-detail-section-title';
      titleEl.textContent = lang === 'en' ? 'Text Fields' : 'テキスト項目';
      miscEl.appendChild(titleEl);
      ['tags', 'combo_notes', 'extra_notes', 'combo_url'].forEach((field) => {
        const rowEl = document.createElement('div');
        rowEl.className = 'tree-detail-row';
        const labelEl = document.createElement('div');
        labelEl.className = 'tree-detail-label';
        labelEl.textContent = treeDetailLabelForField(field, lang);
        const valueEl = document.createElement('div');
        const valueInput = document.createElement('input');
        valueInput.className = 'tree-detail-value-input';
        valueInput.type = 'text';
        valueInput.dataset.field = field;
        valueInput.value = String(combo[field] == null ? '' : combo[field]);
        valueEl.className = 'tree-detail-value';
        valueEl.appendChild(valueInput);
        rowEl.appendChild(labelEl);
        rowEl.appendChild(valueEl);
        miscEl.appendChild(rowEl);
      });
      gridEl.appendChild(miscEl);
    }
  }

  /** Damage axis: tiers from damage_normal only (0-based k = floor(d/1000)). */
  function comboDamageNormalTier(combo) {
    if (!combo || typeof combo !== 'object') return 0;
    const n = parseNumericText(combo.damage_normal);
    if (n == null || n < 0) return 0;
    return Math.floor(n / 1000);
  }

  /** Per-node min/max normal-damage tier over descendant leaves (not counter/CA totals). */
  function computeFlowLeafDamageTiers(node) {
    let tMin = Infinity;
    let tMax = -1;
    if (node.comboGlobalIndexes && node._combos && node.comboGlobalIndexes.length) {
      treeNodeTerminalComboPairs(node).forEach(({ combo }) => {
        const tier = comboDamageNormalTier(combo);
        tMin = Math.min(tMin, tier);
        tMax = Math.max(tMax, tier);
      });
    }
    if (node.children && node.children.length) {
      node.children.forEach((ch) => {
        computeFlowLeafDamageTiers(ch);
        tMin = Math.min(tMin, ch._flowTierMin);
        tMax = Math.max(tMax, ch._flowTierMax);
      });
    }
    if (!Number.isFinite(tMin)) tMin = 0;
    if (tMax < 0) tMax = tMin;
    node._flowTierMin = tMin;
    node._flowTierMax = tMax;
    return { min: tMin, max: tMax };
  }

  function collectVisibleFlowNodesBand(topNode) {
    const out = [];
    function dfs(n, parent, relDepth) {
      out.push({ node: n, parent, relDepth });
      if (!isTreeNodeFlowExpanded(n)) return;
      if (!n.children || !n.children.length) return;
      n.children.forEach((ch) => dfs(ch, n, relDepth + 1));
    }
    dfs(topNode, null, 0);
    return out;
  }

  function buildCumDriveForBand(topNode) {
    const map = new Map();
    const starterCost = Math.max(0, estimateDriveSpentFromTokens([topNode.label]));
    map.set(topNode.id, starterCost);
    function walk(n) {
      const base = map.get(n.id);
      if (base == null) return;
      if (!isTreeNodeFlowExpanded(n)) return;
      if (!n.children || !n.children.length) return;
      n.children.forEach((ch) => {
        map.set(ch.id, base + estimateDriveSpentFromTokens([ch.label]));
        walk(ch);
      });
    }
    walk(topNode);
    return map;
  }

  const TREE_FLOW_COL_W = 300;
  const TREE_FLOW_TOP_PAD = 20;
  const TREE_FLOW_STAGGER_X = 0;
  const TREE_FLOW_ROW_PAIR_MIN = 76;
  const TREE_FLOW_SLOT_STACK_GAP = 22;
  const TREE_FLOW_SLOT_TOP_INSET = 12;

  function stackFlowRowSlotsVertically(rowEl, pair) {
    const slots = [...rowEl.querySelectorAll('.tree-flow-slot')];
    slots.sort((a, b) => {
      const la = parseFloat(String(a.style.left || '0')) || 0;
      const lb = parseFloat(String(b.style.left || '0')) || 0;
      if (la !== lb) return la - lb;
      const ia = Math.max(0, Number(a.dataset.incomingDepth || 0));
      const ib = Math.max(0, Number(b.dataset.incomingDepth || 0));
      if (ia !== ib) return ib - ia;
      const pa = Number(a.dataset.parentOrder || Number.MAX_SAFE_INTEGER);
      const pb = Number(b.dataset.parentOrder || Number.MAX_SAFE_INTEGER);
      if (pa !== pb) return pa - pb;
      const sa = Number(a.dataset.sequence || 0);
      const sb = Number(b.dataset.sequence || 0);
      if (sa !== sb) return sa - sb;
      return String(a.dataset.nodeId || '').localeCompare(String(b.dataset.nodeId || ''));
    });
    let y = TREE_FLOW_SLOT_TOP_INSET;
    slots.forEach((slot) => {
      slot.style.top = `${y}px`;
      y += slot.offsetHeight + TREE_FLOW_SLOT_STACK_GAP;
    });
    pair.style.minHeight = `${Math.max(TREE_FLOW_ROW_PAIR_MIN, Math.ceil(y + TREE_FLOW_SLOT_STACK_GAP))}px`;
  }

  function buildFlowBranchBox(node, options = {}) {
    const collapseAll = options.collapseAll === true;
    const expandAll = options.expandAll === true;

    const boxEl = document.createElement('div');
    boxEl.className = 'htree-box tree-flow-box';
    boxEl.dataset.nodeId = String(node.id || '');
    boxEl.tabIndex = 0;
    boxEl.setAttribute('role', 'button');

    const iconEl = document.createElement('span');
    iconEl.className = 'htree-box-icons cmd-input';
    iconEl.dataset.field = 'buttons';
    const normalizedLabel = normalizeTreeButtonInput(node.label);
    renderButtonsInput(iconEl, normalizedLabel);
    boxEl.appendChild(iconEl);

    const labelEl = document.createElement('span');
    labelEl.className = 'htree-box-label';
    labelEl.textContent = node.label;
    boxEl.appendChild(labelEl);

    const countEl = document.createElement('span');
    countEl.className = 'htree-box-count';
    countEl.textContent = String(countNodeCombos(node));
    boxEl.appendChild(countEl);
    if (treeNodeTerminalComboPairs(node).length > 0) {
      const storeMark = document.createElement('span');
      storeMark.className = 'htree-box-store-mark';
      storeMark.title = getComboLang() === 'en' ? 'Node has saved combos' : 'このノードにコンボが保存されています';
      storeMark.setAttribute('aria-label', storeMark.title);
      storeMark.textContent = '●';
      boxEl.appendChild(storeMark);
    }

    const driveBorder = classifyTreeBoxDriveBorder(node.label);
    if (driveBorder) boxEl.classList.add(`htree-box--${driveBorder}`);

    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    if (hasChildren) {
      const isExpanded = expandAll || (!collapseAll && isTreeNodeFlowExpanded(node, options));
      boxEl.dataset.expanded = isExpanded ? '1' : '0';
      if (!isExpanded) boxEl.classList.add('htree-collapsed');

      const toggle = (ev) => {
        if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
        setTreeDetailSelectedCombo(-1, { nodeId: node.id });
        const expanded = boxEl.dataset.expanded === '1';
        const next = !expanded;
        boxEl.dataset.expanded = next ? '1' : '0';
        boxEl.classList.toggle('htree-collapsed', !next);
        if (next) comboTreeState.expandedNodes.add(node.id);
        else comboTreeState.expandedNodes.delete(node.id);
        doRebuildTree();
      };
      boxEl.addEventListener('click', toggle);
      boxEl.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(ev); }
      });
    } else {
      const pickOnly = (ev) => {
        if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
        const repIdx = getTreeRepresentativeComboIndex(node);
        if (repIdx >= 0) setTreeDetailSelectedCombo(repIdx);
        else setTreeDetailSelectedCombo(-1, { nodeId: node.id });
      };
      boxEl.addEventListener('click', pickOnly);
      boxEl.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pickOnly(ev); }
      });
    }

    return boxEl;
  }

  function renderMockupComboTree(root, targetEl, options = {}) {
    if (!targetEl) return;
    treeFlowRenderOptions = options || {};
    targetEl.className = 'htree-root htree-root--mockup';
    while (targetEl.firstChild) targetEl.removeChild(targetEl.firstChild);
    if (!root || !root.children.length) {
      const empty = document.createElement('div');
      empty.className = 'htree-empty';
      empty.textContent = getComboLang() === 'en' ? 'No combos to display' : '表示するコンボがありません';
      targetEl.appendChild(empty);
      return;
    }

    root.children.forEach((topNode) => {
      computeFlowLeafDamageTiers(topNode);
      const entries = collectVisibleFlowNodesBand(topNode);
      const cumDrive = buildCumDriveForBand(topNode);

      let driveMin = Infinity;
      let driveMax = -1;
      let damageMin = Infinity;
      let damageMax = -1;
      entries.forEach((e) => {
        const c = Number(cumDrive.get(e.node.id));
        if (Number.isFinite(c)) {
          driveMin = Math.min(driveMin, c);
          driveMax = Math.max(driveMax, c);
        }
      });
      if (!Number.isFinite(driveMin)) driveMin = 0;
      if (driveMax < driveMin) driveMax = driveMin;

      entries.forEach((e) => {
        const n = e.node;
        if (treeRailState.mode === 'drive') {
          e.row = Math.max(0, Math.floor(Number(cumDrive.get(n.id)) || 0));
          e.visualRow = e.row - driveMin;
        } else {
          e.row = Math.max(0, Number(n._flowTierMin) || 0);
          damageMin = Math.min(damageMin, e.row);
          damageMax = Math.max(damageMax, e.row);
          e.visualRow = e.row;
        }
      });
      if (treeRailState.mode === 'damage') {
        entries.forEach((e) => {
          e.visualRow = e.row - damageMin;
        });
      }

      if (!Number.isFinite(damageMin)) damageMin = 0;
      if (damageMax < damageMin) damageMax = damageMin;
      const orderedVisualRows = treeRailState.mode === 'drive'
        ? Array.from({ length: Math.max(1, driveMax - driveMin + 1) }, (_, i) => i)
        : Array.from({ length: Math.max(1, damageMax - damageMin + 1) }, (_, i) => i);

      const band = document.createElement('div');
      band.className = 'tree-starter-band';

      let maxRelDepth = 0;
      entries.forEach((e) => { if (e.relDepth > maxRelDepth) maxRelDepth = e.relDepth; });
      const colMinW = `${TREE_FLOW_TOP_PAD + (maxRelDepth + 2) * TREE_FLOW_COL_W + 280}px`;

      const mainCol = document.createElement('div');
      mainCol.className = 'tree-band-main-col';
      mainCol.style.minWidth = colMinW;

      const svgHost = document.createElement('div');
      svgHost.className = 'tree-flow-canvas-host';
      svgHost.style.minWidth = colMinW;
      svgHost.appendChild(mainCol);

      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.classList.add('tree-flow-svg');

      const idToWrap = new Map();
      const entryIndexMap = new Map();
      entries.forEach((entry, idx) => {
        entryIndexMap.set(entry.node.id, idx);
      });

      const buildLeafStackEl = (n) => {
        const stack = document.createElement('div');
        stack.className = 'tree-flow-leaf-stack';
        const driveGroups = new Map();
        treeNodeTerminalComboPairs(n).forEach(({ gIdx, combo }) => {
          const key = getTreeDriveReqKey(combo);
          if (!driveGroups.has(key)) driveGroups.set(key, []);
          driveGroups.get(key).push({ combo, index: gIdx });
        });
        const sortedKeys = Array.from(driveGroups.keys()).sort((a, b) => {
          const na = parseNumericText(a);
          const nb = parseNumericText(b);
          if (na == null && nb == null) return String(a).localeCompare(String(b));
          if (na == null) return 1;
          if (nb == null) return -1;
          return na - nb;
        });
        sortedKeys.forEach((key) => {
          const items = driveGroups.get(key) || [];
          items.forEach(({ combo, index }) => {
            stack.appendChild(buildHTreeLeafEl(combo, index));
          });
        });
        return stack;
      };

      orderedVisualRows.forEach((vr) => {
        const pair = document.createElement('div');
        pair.className = 'tree-band-row-pair';

        const tickSide = document.createElement('div');
        tickSide.className = 'tree-band-tick-side';
        const tick = document.createElement('span');
        tick.className = 'tree-band-tick';
        tick.textContent = treeRailState.mode === 'drive'
          ? String(driveMin + vr)
          : String((damageMin + vr) * 1000);
        tickSide.appendChild(tick);

        const rowEl = document.createElement('div');
        rowEl.className = 'tree-flow-row';
        rowEl.dataset.visualRow = String(vr);

        const rowEntries = entries.filter((e) => e.visualRow === vr);
        rowEntries.forEach((e, idx) => {
          const slot = document.createElement('div');
          slot.className = 'tree-flow-slot';
          slot.dataset.nodeId = e.node.id;
          slot.dataset.sequence = String(idx);
          slot.dataset.parentOrder = e.parent ? String(entryIndexMap.get(e.parent.id) ?? Number.MAX_SAFE_INTEGER) : '-1';
          if (e.parent && Number.isFinite(e.parent.visualRow)) {
            slot.dataset.incomingDepth = String(Math.max(0, Number(vr) - Number(e.parent.visualRow)));
          } else {
            slot.dataset.incomingDepth = '0';
          }
          slot.style.left = `${TREE_FLOW_TOP_PAD + e.relDepth * TREE_FLOW_COL_W}px`;
          slot.appendChild(buildFlowBranchBox(e.node, options));
          rowEl.appendChild(slot);
          idToWrap.set(e.node.id, slot);
        });

        pair.appendChild(tickSide);
        pair.appendChild(rowEl);
        mainCol.appendChild(pair);
      });

      const anchorBox = (slot) => {
        const b = slot.querySelector('.htree-box');
        return b || slot;
      };

      const drawEdges = () => {
        const cRect = svgHost.getBoundingClientRect();
        if (!cRect.width || !cRect.height) return;
        while (svg.firstChild) svg.removeChild(svg.firstChild);
        const layoutW = Math.max(Math.ceil(cRect.width), Math.ceil(svgHost.scrollWidth || 0));
        const layoutH = Math.max(Math.ceil(cRect.height), Math.ceil(svgHost.scrollHeight || 0));
        svg.setAttribute('width', String(layoutW));
        svg.setAttribute('height', String(layoutH));
        svg.setAttribute('viewBox', `0 0 ${layoutW} ${layoutH}`);
        const addPath = (d) => {
          const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          path.setAttribute('d', d);
          path.classList.add('tree-flow-edge');
          path.setAttribute('stroke-linecap', 'round');
          path.setAttribute('stroke-linejoin', 'round');
          path.setAttribute('fill', 'none');
          svg.appendChild(path);
        };
        const edgesByParent = new Map();
        const parentGeom = new Map();
        const parentDepth = new Map();
        entries.forEach((entry) => {
          if (!entry.parent) return;
          const key = String(entry.parent.id || '');
          if (!edgesByParent.has(key)) edgesByParent.set(key, []);
          edgesByParent.get(key).push(entry);
          if (!parentDepth.has(key)) parentDepth.set(key, Math.max(0, Number(entry.parent.relDepth) || 0));
        });
        edgesByParent.forEach((children, parentId) => {
          const parentWrap = idToWrap.get(parentId);
          if (!parentWrap) return;
          const pr = anchorBox(parentWrap).getBoundingClientRect();
          parentGeom.set(parentId, {
            x: pr.right - cRect.left + 2,
            y: pr.top - cRect.top + pr.height / 2,
          });
        });
        const orderedParents = [...parentGeom.entries()]
          .sort((a, b) => {
            if (a[1].x !== b[1].x) return a[1].x - b[1].x;
            return a[1].y - b[1].y;
          })
          .map(([id]) => id);
        const parentOrder = new Map();
        orderedParents.forEach((id, i) => parentOrder.set(id, i));
        const depthBuckets = new Map();
        orderedParents.forEach((id) => {
          const d = parentDepth.get(id) || 0;
          if (!depthBuckets.has(d)) depthBuckets.set(d, []);
          depthBuckets.get(d).push(id);
        });
        const depthLocalOrder = new Map();
        depthBuckets.forEach((ids) => {
          ids.forEach((id, i) => depthLocalOrder.set(id, i));
        });

        edgesByParent.forEach((children, parentId) => {
          if (!children || !children.length) return;
          const geom = parentGeom.get(parentId);
          if (!geom) return;
          const x1 = geom.x;
          const y1 = geom.y;
          const pLocal = Number(depthLocalOrder.get(parentId) || 0);
          const sorted = children
            .map((entry) => {
              const childWrap = idToWrap.get(entry.node.id);
              if (!childWrap) return null;
              const childRect = anchorBox(childWrap).getBoundingClientRect();
              return {
                // Stop connector before the box edge so it stays visible with store markers
                // and never runs under the child mask.
                x2: childRect.left - cRect.left - 12,
                y2: childRect.top - cRect.top + childRect.height / 2,
              };
            })
            .filter(Boolean)
            .sort((a, b) => a.y2 - b.y2);
          const n = sorted.length;
          if (!n) return;
          // Place the vertical lane at the midpoint of the gap, offset per parent so
          // siblings of different parents get clearly distinct vertical buses.
          // 6 lanes, 6 px apart → ±15 px around midpoint; stays within 48 px clear zone
          // (COL_W 300 − max-box 220 − two 16 px masks = 48 px).
          const minX2 = Math.min(...sorted.map((s) => s.x2));
          const midGap = (x1 + minX2) / 2;
          const laneOffset = ((pLocal % 6) - 2.5) * 6; // −15, −9, −3, +3, +9, +15 px
          const laneX = Math.max(x1 + 8, Math.min((minX2 - 10 - ((pLocal % 4) * 3)), minX2 - 4));
          if (!Number.isFinite(laneX)) return;
          if (n === 1) {
            // Single child: one elbow — no need for a separate bus.
            const { x2, y2 } = sorted[0];
            if (!Number.isFinite(x2) || !Number.isFinite(y2)) return;
            addPath(`M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${laneX.toFixed(1)} ${y1.toFixed(1)} L ${laneX.toFixed(1)} ${y2.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`);
          } else {
            // Multiple children: T-bar — one spine from parent to last child,
            // then one horizontal arm per child.  Replaces N overlapping elbows.
            const yBot = sorted[n - 1].y2;
            addPath(`M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${laneX.toFixed(1)} ${y1.toFixed(1)} L ${laneX.toFixed(1)} ${yBot.toFixed(1)}`);
            sorted.forEach(({ x2, y2 }) => {
              if (!Number.isFinite(x2) || !Number.isFinite(y2)) return;
              addPath(`M ${laneX.toFixed(1)} ${y2.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`);
            });
          }
        });

        // Hard mask under each node to prevent connector bleed-through under long boxes.
        // Use the actual rendered background color (not only a theme flag) so light-mode
        // toggles and custom palettes cannot leave stale dark masks behind.
        const resolveMaskFillColor = () => {
          const isTransparent = (v) => {
            const s = String(v || '').trim().toLowerCase();
            return !s || s === 'transparent' || s === 'rgba(0, 0, 0, 0)';
          };
          const pick = (el) => {
            if (!el || typeof window.getComputedStyle !== 'function') return '';
            const bg = window.getComputedStyle(el).backgroundColor;
            return isTransparent(bg) ? '' : bg;
          };
          return (
            pick(svgHost)
            || pick(band)
            || pick(targetEl)
            || pick(document.getElementById('treeView'))
            || pick(document.body)
            || '#0f0f0f'
          );
        };
        const resolvedMaskFill = resolveMaskFillColor();
        // Keep masks tight to the box so branch lines beside the box stay visible,
        // especially after store-marker width changes.
        const maskPadLeft = 4;
        const maskPadRight = 0;
        const maskPadY = 4;
        idToWrap.forEach((slot) => {
          const box = anchorBox(slot);
          if (!box) return;
          const r = box.getBoundingClientRect();
          const x = r.left - cRect.left - maskPadLeft;
          const y = r.top - cRect.top - maskPadY;
          const w = r.width + maskPadLeft + maskPadRight;
          const h = r.height + (maskPadY * 2);
          if (!(w > 0 && h > 0)) return;
          const mask = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          mask.setAttribute('x', String(x));
          mask.setAttribute('y', String(y));
          mask.setAttribute('width', String(w));
          mask.setAttribute('height', String(h));
          mask.setAttribute('rx', '8');
          mask.setAttribute('ry', '8');
          mask.setAttribute('fill', resolvedMaskFill);
          svg.appendChild(mask);
        });
      };

      svgHost.appendChild(svg);
      band.appendChild(svgHost);
      targetEl.appendChild(band);

      const measureBandHeight = () => {
        const pairs = [...svgHost.querySelectorAll('.tree-band-row-pair')];
        pairs.forEach((pair) => {
          const rowEl = pair.querySelector('.tree-flow-row');
          if (!rowEl) return;
          stackFlowRowSlotsVertically(rowEl, pair);
        });
        // Force synchronous reflow so offsetHeight is stable for the second pass.
        void svgHost.offsetHeight;
        pairs.forEach((pair) => {
          const rowEl = pair.querySelector('.tree-flow-row');
          if (!rowEl) return;
          stackFlowRowSlotsVertically(rowEl, pair);
        });
        // Force reflow again so getBoundingClientRect in drawEdges reads post-layout positions.
        void svgHost.offsetHeight;
        drawEdges();
      };

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          measureBandHeight();
          window.setTimeout(measureBandHeight, 120);
        });
      });
    });
  }

  function findTreeNodeIdsPathToComboIndex(node, idx, ancestorIds) {
    if (!node) return null;
    const nextIds = node.id === '__root__' ? ancestorIds.slice() : ancestorIds.concat(node.id);
    if (Array.isArray(node.comboGlobalIndexes) && node.comboGlobalIndexes.some((g) => Number(g) === Number(idx))) {
      return nextIds;
    }
    const children = Array.isArray(node.children) ? node.children : [];
    for (let i = 0; i < children.length; i += 1) {
      const hit = findTreeNodeIdsPathToComboIndex(children[i], idx, nextIds);
      if (hit) return hit;
    }
    return null;
  }

  function findTreeNodeIdsPathToNodeId(node, targetId, ancestorIds) {
    if (!node || targetId == null || targetId === '') return null;
    const want = String(targetId);
    const nextIds = node.id === '__root__' ? ancestorIds.slice() : ancestorIds.concat(node.id);
    if (node.id === want) return nextIds;
    const children = Array.isArray(node.children) ? node.children : [];
    for (let i = 0; i < children.length; i += 1) {
      const hit = findTreeNodeIdsPathToNodeId(children[i], want, nextIds);
      if (hit) return hit;
    }
    return null;
  }

  function forEachTreeFlowBoxByNodeId(rootEl, nodeId, fn) {
    const want = String(nodeId || '');
    if (!want || !rootEl || typeof fn !== 'function') return;
    rootEl.querySelectorAll('.htree-box.tree-flow-box[data-node-id]').forEach((box) => {
      if (String(box.dataset.nodeId || '') === want) fn(box);
    });
  }

  /** Scroll the tree panel so the given combo row's node or leaf is visible (flow layout). */
  function scrollTreeViewToComboIndex(globalIdx) {
    const scrollEl = qs('treeViewScroll');
    const rootEl = qs('treeViewRoot');
    const idx = Number(globalIdx);
    if (!scrollEl || !rootEl || !Number.isFinite(idx) || idx < 0) return;
    let target = rootEl.querySelector(`.htree-leaf[data-combo-idx="${idx}"]`);
    if (!target) {
      const tr = treeRailState.lastRoot;
      const pathIds = tr ? findTreeNodeIdsPathToComboIndex(tr, idx, []) : null;
      const lastId = pathIds && pathIds.length ? pathIds[pathIds.length - 1] : '';
      if (lastId) {
        forEachTreeFlowBoxByNodeId(rootEl, lastId, (box) => { if (!target) target = box; });
      }
    }
    if (!target) {
      target = rootEl.querySelector('.htree-box.tree-flow-box-selected');
    }
    if (!target || typeof target.scrollIntoView !== 'function') return;
    try {
      target.scrollIntoView({ block: 'center', inline: 'center', behavior: 'auto' });
    } catch (_) {
      target.scrollIntoView(true);
    }
  }

  function syncTreeSelectionHighlight() {
    if (document.body && document.body.dataset.view !== 'tree') return;
    const root = qs('treeViewRoot');
    if (!root) return;
    root.querySelectorAll('.htree-leaf.is-active').forEach((el) => el.classList.remove('is-active'));
    root.querySelectorAll('.htree-box.tree-flow-box-selected').forEach((el) => el.classList.remove('tree-flow-box-selected'));
    root.querySelectorAll('.htree-box.tree-flow-box-path').forEach((el) => el.classList.remove('tree-flow-box-path'));
    const idx = Number(treeDetailState.comboIndex);
    const selNodeId = String(treeDetailState.selectedNodeId || '');
    const treeRoot = treeRailState.lastRoot;
    let pathIds = null;
    if (Number.isFinite(idx) && idx >= 0 && treeRoot) {
      pathIds = findTreeNodeIdsPathToComboIndex(treeRoot, idx, []);
    }
    if ((!pathIds || !pathIds.length) && selNodeId && treeRoot) {
      pathIds = findTreeNodeIdsPathToNodeId(treeRoot, selNodeId, []);
    }
    if (pathIds && pathIds.length) {
      pathIds.slice(0, -1).forEach((nodeId) => {
        forEachTreeFlowBoxByNodeId(root, nodeId, (box) => box.classList.add('tree-flow-box-path'));
      });
      const lastId = pathIds[pathIds.length - 1];
      forEachTreeFlowBoxByNodeId(root, lastId, (box) => box.classList.add('tree-flow-box-selected'));
    }
    if (Number.isFinite(idx) && idx >= 0) {
      root.querySelectorAll(`.htree-leaf[data-combo-idx="${idx}"]`).forEach((el) => el.classList.add('is-active'));
    }
  }

  function getTreeComboStepTokens(combo) {
    if (!combo) return [];
    const cmd = String(combo.command || '');
    const id = combo._id;
    const cacheKey = id ? `${id}\u241E${cmd}` : cmd;
    if (cacheKey) {
      const cached = treeTokenCache.get(cacheKey);
      if (cached) return cached;
    }
    const tokens = commandToCalcStepTokens(cmd);
    if (cacheKey) treeTokenCache.set(cacheKey, tokens);
    return tokens;
  }

  function treeNodeNormalizedPathId(node) {
    if (!node || !node.id || node.id === '__root__') return '';
    return String(node.id)
      .split(TREE_NODE_ID_SEP)
      .map((seg) => normalizeCalcTokenKey(String(seg || '')))
      .filter(Boolean)
      .join(TREE_NODE_ID_SEP);
  }

  function treeComboNormalizedTerminalPathKey(combo) {
    const tokens = getTreeComboStepTokens(combo);
    if (!Array.isArray(tokens) || !tokens.length) return '';
    let pathKey = '';
    tokens.forEach((token, depth) => {
      const seg = normalizeCalcTokenKey(String(token || ''));
      if (!seg) return;
      pathKey += (depth === 0 ? '' : TREE_NODE_ID_SEP) + seg;
    });
    return pathKey;
  }

  /** Drop rows attached to a node when the command no longer ends exactly there. */
  function scrubTreeNodeInvalidCombos(node) {
    if (!node) return;
    (node.children || []).forEach(scrubTreeNodeInvalidCombos);
    if (node.id === '__root__') return;
    const keys = node.comboGlobalIndexes || [];
    const combos = node._combos || [];
    const want = treeNodeNormalizedPathId(node);
    const nk = [];
    const nc = [];
    const hasKids = (node.children || []).length > 0;
    for (let i = 0; i < keys.length; i += 1) {
      const g = Number(keys[i]);
      const c = combos[i];
      if (!Number.isFinite(g) || g < 0 || !c) continue;
      if (treeComboNormalizedTerminalPathKey(c) !== want) continue;
      if (
        hasKids
        && !String(want).includes(TREE_NODE_ID_SEP)
        && /(?:>>|>|-)/.test(String(c.command || '').trim())
      ) {
        const toks = getTreeComboStepTokens(c);
        if (toks.length === 1) continue;
      }
      nk.push(g);
      nc.push(c);
    }
    node.comboGlobalIndexes = nk;
    node._combos = nc;
  }

  /** Indexed rows on this node (each ends exactly here after scrub). */
  function treeNodeTerminalComboPairs(node) {
    if (!node || node.id === '__root__') return [];
    const keys = node.comboGlobalIndexes || [];
    const combos = node._combos || [];
    const out = [];
    for (let i = 0; i < keys.length; i += 1) {
      const gIdx = Number(keys[i]);
      const combo = combos[i]
        || (Number.isFinite(gIdx) && gIdx >= 0 ? state.combos[gIdx] : null);
      if (!Number.isFinite(gIdx) || gIdx < 0 || !combo) continue;
      out.push({ gIdx, combo, i });
    }
    return out;
  }

  function getTreeFilteredPairs() {
    const combos = Array.isArray(state.combos) ? state.combos : [];
    const ctx = buildFilterContext();
    const pairs = [];
    for (let i = 0; i < combos.length; i += 1) {
      const combo = combos[i] || defaultCombo();
      if (!combo) continue;
      if (comboMatchesFilters(combo, ctx)) {
        pairs.push({ combo, globalIndex: i });
      }
    }
    return pairs;
  }

  function buildComboTree(pairs) {
    const root = { id: '__root__', label: '', children: [], comboGlobalIndexes: [], _combos: [] };
    const nodeMap = new Map();
    let treePlacedRowCount = 0;
    pairs.forEach(({ combo, globalIndex }) => {
      const tokens = getTreeComboStepTokens(combo);
      const normTokens = tokens
        .map((t) => normalizeCalcTokenKey(String(t || '')))
        .filter(Boolean);
      if (!normTokens.length) return;
      treePlacedRowCount += 1;
      let parent = root;
      let pathKey = '';
      normTokens.forEach((seg, depth) => {
        pathKey += (depth === 0 ? '' : TREE_NODE_ID_SEP) + seg;
        let node = nodeMap.get(pathKey);
        if (!node) {
          node = { id: pathKey, label: seg, depth, children: [], comboGlobalIndexes: [], _combos: [] };
          nodeMap.set(pathKey, node);
          parent.children.push(node);
        }
        parent = node;
      });
      parent.comboGlobalIndexes.push(globalIndex);
      parent._combos.push(combo);
    });
    scrubTreeNodeInvalidCombos(root);
    return { root, treePlacedRowCount };
  }

  /** Subtree total: terminal combos on this node plus all deeper branches (same as historical tree badge). */
  function countNodeCombos(node) {
    let n = treeNodeTerminalComboPairs(node).length;
    (node.children || []).forEach((c) => { n += countNodeCombos(c); });
    return n;
  }

  function getComboTreeMetricsSummary(combo) {
    const parts = [];
    const dmg = String(combo.damage_normal || combo.damage_counter || '').trim();
    const drive = String(combo.drive_delta || '').trim();
    const sa = String(combo.sa_delta || '').trim();
    if (dmg) parts.push(dmg);
    if (drive) parts.push(`D:${drive}`);
    if (sa) parts.push(`SA:${sa}`);
    return parts.join(' ');
  }

  function getTreeDriveReqKey(combo) {
    const raw = String(combo && combo.drive_req != null ? combo.drive_req : '').trim();
    return raw || '-';
  }

  function formatTreeDriveReqLabel(key) {
    const lang = getComboLang();
    if (!key || key === '-') return lang === 'en' ? 'D: -' : 'D: -';
    return lang === 'en' ? `D: ${key}` : `D: ${key}`;
  }

  function normalizeTreeButtonInput(value) {
    const normalized = normalizeDisplayCommandInput(String(value || ''), { applyUnknownRules: false });
    return normalized
      .replace(/JUMP(?=(?:LP|MP|HP|LK|MK|HK|P|K|L|M|H|SP|AUTO|ANY))/gi, 'JUMP ')
      .replace(/ANYANY/gi, 'ANY ANY')
      .replace(/(\d)(AUTO)/g, '$1 $2')
      .replace(/(\d)([A-Z])/g, '$1 $2')
      .replace(/AUTO([A-Z])/g, 'AUTO $1')
      .replace(/([A-Z])(\d)/g, '$1 $2')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Navigate to combo list and select the given index
  function treeSelectCombo(globalIndex) {
    if (typeof window.setMainView === 'function') window.setMainView('combos');
    window.setTimeout(() => setSelectedGroup(globalIndex, { scroll: true }), 0);
  }

  // Build a horizontal tree leaf card
  function buildHTreeLeafEl(combo, globalIndex) {
    const el = document.createElement('div');
    el.className = 'htree-leaf';
    el.dataset.comboIdx = String(globalIndex);
    if (Number(treeDetailState.comboIndex) === globalIndex) el.classList.add('is-active');
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.title = combo.command || '';

    const inner = document.createElement('div');
    inner.className = 'htree-leaf-inner';

    const buttonsEl = document.createElement('div');
    buttonsEl.className = 'htree-leaf-buttons cmd-input';
    buttonsEl.dataset.field = 'buttons';
    const buttonSource = combo.buttons || combo.command || '';
    const normalizedButtons = normalizeTreeButtonInput(buttonSource);
    renderButtonsInput(buttonsEl, normalizedButtons);
    inner.appendChild(buttonsEl);

    const cmdEl = document.createElement('div');
    cmdEl.className = 'htree-leaf-cmd';
    cmdEl.textContent = combo.command || '(empty)';
    inner.appendChild(cmdEl);

    const meta = getComboTreeMetricsSummary(combo);
    if (meta) {
      const metaEl = document.createElement('div');
      metaEl.className = 'htree-leaf-meta';
      metaEl.textContent = meta;
      inner.appendChild(metaEl);
    }
    el.appendChild(inner);

    const activate = (ev) => {
      if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
      if (document.body && document.body.getAttribute('data-view') === 'tree') {
        setTreeDetailSelectedCombo(globalIndex);
        return;
      }
      treeSelectCombo(globalIndex);
    };
    el.addEventListener('click', activate);
    el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); activate(ev); }
    });
    return el;
  }

  // Build a horizontal branch node (box + children to the right)
  function buildHTreeNodeEl(node, options = {}) {
    const collapseAll = options.collapseAll === true;
    const expandAll = options.expandAll === true;

    const branchEl = document.createElement('div');
    branchEl.className = 'htree-branch';
    branchEl.dataset.nodeId = node.id;
    if (node.depth === 0) branchEl.classList.add('htree-top');

    // The node box (clickable to expand/collapse children)
    const boxWrap = document.createElement('div');
    boxWrap.className = 'htree-box-wrap';

    const boxEl = document.createElement('div');
    boxEl.className = 'htree-box';
    boxEl.tabIndex = 0;
    boxEl.setAttribute('role', 'button');

    const iconEl = document.createElement('span');
    iconEl.className = 'htree-box-icons cmd-input';
    iconEl.dataset.field = 'buttons';
    const normalizedLabel = normalizeTreeButtonInput(node.label);
    renderButtonsInput(iconEl, normalizedLabel);
    boxEl.appendChild(iconEl);

    const labelEl = document.createElement('span');
    labelEl.className = 'htree-box-label';
    labelEl.textContent = node.label;
    boxEl.appendChild(labelEl);

    const countEl = document.createElement('span');
    countEl.className = 'htree-box-count';
    countEl.textContent = String(countNodeCombos(node));
    boxEl.appendChild(countEl);

    const driveBorder = classifyTreeBoxDriveBorder(node.label);
    if (driveBorder) boxEl.classList.add(`htree-box--${driveBorder}`);

    boxWrap.appendChild(boxEl);
    branchEl.appendChild(boxWrap);

    // Children container (leaves + sub-branches)
    const terminalPairs = treeNodeTerminalComboPairs(node);
    const hasChildren = node.children.length > 0 || terminalPairs.length > 0;
    if (hasChildren) {
      const childrenEl = document.createElement('div');
      childrenEl.className = 'htree-children';

      const isExpanded = expandAll || (!collapseAll && comboTreeState.expandedNodes.has(node.id));
      childrenEl.dataset.expanded = isExpanded ? '1' : '0';
      if (!isExpanded) childrenEl.classList.add('htree-collapsed');

      boxEl.dataset.expanded = isExpanded ? '1' : '0';
      if (!isExpanded) boxEl.classList.add('htree-collapsed');

      // Leaf combos at this node (grouped by drive gauge requirement)
      if (terminalPairs.length) {
        const driveGroups = new Map();
        terminalPairs.forEach(({ gIdx, combo }) => {
          const key = getTreeDriveReqKey(combo);
          if (!driveGroups.has(key)) driveGroups.set(key, []);
          driveGroups.get(key).push({ combo, index: gIdx });
        });
        const sortedKeys = Array.from(driveGroups.keys()).sort((a, b) => {
          const na = parseNumericText(a);
          const nb = parseNumericText(b);
          if (na == null && nb == null) return String(a).localeCompare(String(b));
          if (na == null) return 1;
          if (nb == null) return -1;
          return na - nb;
        });
        sortedKeys.forEach((key) => {
          const items = driveGroups.get(key) || [];
          const sep = document.createElement('div');
          sep.className = 'htree-leaf-sep';
          const sepLabel = document.createElement('span');
          sepLabel.className = 'htree-leaf-sep-label';
          sepLabel.textContent = formatTreeDriveReqLabel(key);
          const sepCount = document.createElement('span');
          sepCount.className = 'htree-leaf-sep-count';
          sepCount.textContent = String(items.length);
          sep.appendChild(sepLabel);
          sep.appendChild(sepCount);
          childrenEl.appendChild(sep);
          items.forEach(({ combo, index }) => {
            const leafEl = buildHTreeLeafEl(combo, index);
            childrenEl.appendChild(leafEl);
          });
        });
      }

      // Sub-branches
      node.children.forEach((child) => {
        childrenEl.appendChild(buildHTreeNodeEl(child, options));
      });

      branchEl.appendChild(childrenEl);

      // Toggle expand/collapse
      const collapseDescendantState = (subNode) => {
        if (!subNode || !Array.isArray(subNode.children)) return;
        subNode.children.forEach((childNode) => {
          comboTreeState.expandedNodes.delete(childNode.id);
          collapseDescendantState(childNode);
        });
      };

      const collapseDescendantDom = (rootEl) => {
        if (!rootEl || !rootEl.querySelectorAll) return;
        rootEl.querySelectorAll('.htree-children').forEach((childEl) => {
          childEl.dataset.expanded = '0';
          childEl.classList.add('htree-collapsed');
        });
        rootEl.querySelectorAll('.htree-box').forEach((childBoxEl) => {
          childBoxEl.dataset.expanded = '0';
          childBoxEl.classList.add('htree-collapsed');
        });
      };

      const toggle = () => {
        const expanded = childrenEl.dataset.expanded === '1';
        const next = !expanded;
        childrenEl.dataset.expanded = next ? '1' : '0';
        boxEl.dataset.expanded = next ? '1' : '0';
        childrenEl.classList.toggle('htree-collapsed', !next);
        boxEl.classList.toggle('htree-collapsed', !next);
        if (next) comboTreeState.expandedNodes.add(node.id);
        else {
          comboTreeState.expandedNodes.delete(node.id);
          collapseDescendantState(node);
          collapseDescendantDom(childrenEl);
        }
      };
      boxEl.addEventListener('click', toggle);
      boxEl.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(); }
      });
    }

    return branchEl;
  }

  function renderHComboTree(root, targetEl, options = {}) {
    renderMockupComboTree(root, targetEl, options);
  }

  function cancelPendingComboTreeRebuild() {
    if (treeRebuildTimer != null) {
      window.clearTimeout(treeRebuildTimer);
      treeRebuildTimer = null;
    }
    if (treeRebuildRafId != null) {
      if (typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(treeRebuildRafId);
      }
      treeRebuildRafId = null;
    }
  }

  /** Drop per-node _combos arrays after DOM render; pairs still resolve via state.combos[gIdx]. */
  function shrinkTreeModelComboArrays(node) {
    if (!node) return;
    if (Array.isArray(node._combos)) node._combos.length = 0;
    const kids = node.children || [];
    for (let i = 0; i < kids.length; i += 1) shrinkTreeModelComboArrays(kids[i]);
  }

  function disposeComboTreeVisual() {
    cancelPendingComboTreeRebuild();
    const targetEl = qs('treeViewRoot');
    if (targetEl) {
      while (targetEl.firstChild) targetEl.removeChild(targetEl.firstChild);
    }
    treeRailState.lastRoot = null;
    treeDriveStepResolveCache.clear();
    treeTokenCache.clear();
  }

  function doRebuildTree(options = {}) {
    treeRebuildTimer = null;
    treeRebuildRafId = null;
    treeDriveStepResolveCache.clear();
    treeTokenCache.clear();
    if (!document.body || document.body.getAttribute('data-view') !== 'tree') {
      return;
    }
    const targetEl = qs('treeViewRoot');
    if (!targetEl) return;
    const pairs = getTreeFilteredPairs();
    const { root, treePlacedRowCount } = buildComboTree(pairs);
    treeTokenCache.clear();
    closeTreeNodeContextMenu();
    treeRailState.lastRoot = root;
    const keepIdx = Number(treeDetailState.comboIndex);
    if (Number.isFinite(keepIdx) && keepIdx >= 0) {
      const stillInTree = findTreeNodeIdsPathToComboIndex(root, keepIdx, []);
      if (!stillInTree) treeDetailState.comboIndex = -1;
    }
    const keepNode = String(treeDetailState.selectedNodeId || '');
    if (keepNode) {
      const stillNode = findTreeNodeIdsPathToNodeId(root, keepNode, []);
      if (!stillNode) treeDetailState.selectedNodeId = '';
    }
    const syncComboIdx = Number(treeDetailState.comboIndex);
    if (Number.isFinite(syncComboIdx) && syncComboIdx >= 0) {
      const pCombo = findTreeNodeIdsPathToComboIndex(root, syncComboIdx, []);
      if (pCombo && pCombo.length) treeDetailState.selectedNodeId = pCombo[pCombo.length - 1];
    }
    const treeScrollEl = qs('treeViewScroll');
    const prevScrollTop = treeScrollEl ? treeScrollEl.scrollTop : 0;
    const prevScrollLeft = treeScrollEl ? treeScrollEl.scrollLeft : 0;
    const restoreTreeScroll = () => {
      if (!treeScrollEl) return;
      treeScrollEl.scrollTop = prevScrollTop;
      treeScrollEl.scrollLeft = prevScrollLeft;
    };
    const focusComboIdx = Number(options.focusComboIndex);
    const scrollToOpenCombo = Number.isFinite(focusComboIdx) && focusComboIdx >= 0;
    renderMockupComboTree(root, targetEl, options);
    shrinkTreeModelComboArrays(root);
    if (!scrollToOpenCombo) {
      restoreTreeScroll();
      requestAnimationFrame(() => {
        restoreTreeScroll();
        requestAnimationFrame(restoreTreeScroll);
      });
      window.setTimeout(restoreTreeScroll, 130);
    }
    syncTreeSelectionHighlight();
    renderTreeDetailPane();
    if (scrollToOpenCombo) {
      const runScroll = () => scrollTreeViewToComboIndex(focusComboIdx);
      requestAnimationFrame(() => {
        runScroll();
        requestAnimationFrame(runScroll);
      });
      window.setTimeout(runScroll, 140);
    }
    renderTreeInlineFilterGroups();
    refreshTreePillFilterButtons();
    // Badge: rows with a non-empty tree token path (excludes blank template rows). Counted in buildComboTree — no extra tree walk or re-parse.
    const countEl = qs('treeViewCount');
    const total = Number(treePlacedRowCount) || 0;
    state.treeViewPlacedRowCount = total;
    if (countEl) {
      const lang = getComboLang();
      countEl.textContent = total ? comboMsg('tree_combo_count', { n: total }, lang) : '';
    }
  }

  function requestTreeRebuild() {
    if (document.body && document.body.getAttribute('data-view') !== 'tree') return;
    if (treeRebuildRafId != null || treeRebuildTimer != null) return;
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      treeRebuildRafId = window.requestIdleCallback(() => doRebuildTree(), { timeout: 500 });
    } else {
      treeRebuildTimer = window.setTimeout(() => doRebuildTree(), 80);
    }
  }

  function bindTreeThemeObserver() {
    if (treeThemeObserver || typeof MutationObserver === 'undefined' || !document.body) return;
    const isTreeViewVisible = () => {
      const treeView = qs('treeView');
      if (!treeView) return false;
      if (treeView.classList && treeView.classList.contains('active')) return true;
      const style = window.getComputedStyle ? window.getComputedStyle(treeView) : null;
      return !!(style && style.display !== 'none' && style.visibility !== 'hidden');
    };
    treeThemeObserver = new MutationObserver((mutations) => {
      let themeChanged = false;
      for (const m of mutations) {
        if (
          m
          && m.type === 'attributes'
          && (m.attributeName === 'data-theme' || m.attributeName === 'class')
        ) {
          themeChanged = true;
          break;
        }
      }
      if (!themeChanged) return;
      if (isTreeViewVisible()) {
        window.requestAnimationFrame(() => {
          doRebuildTree();
        });
      }
    });
    treeThemeObserver.observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  }

  function installSetMainViewTreeWrapOnce() {
    if (window.__lmWrapSetMainViewForTree) return false;
    if (typeof window.setMainView !== 'function') return false;
    window.__lmWrapSetMainViewForTree = true;
    const origSetMainView = window.setMainView;
    window.setMainView = function wrappedSetMainView(viewKey, opts) {
      const before = document.body && document.body.getAttribute('data-view');
      const ret = origSetMainView.apply(this, arguments);
      const after = document.body && document.body.getAttribute('data-view');
      if (after === 'frame') {
        closeComboCompareModal();
      }
      if (before !== after) {
        refreshCompareTrayUi();
      }
      if (before === 'tree' && after !== 'tree') {
        const pendingIdx = Number(treeDetailState.comboIndex);
        treeDetailState.comboIndex = -1;
        treeDetailState.selectedNodeId = '';
        closeFrameMeterDetailsModal({ restoreFocus: false });
        disposeComboTreeVisual();
        if (
          !isVirtualScrollEnabled()
          && Number.isFinite(pendingIdx)
          && pendingIdx >= 0
          && pendingIdx < state.combos.length
        ) {
          requestBottomJumpSelection(pendingIdx);
          if (hasActiveComplexComboFilters()) applyFilters();
        }
      } else if (before !== 'tree' && after === 'tree') {
        renderTreeDetailPane();
        cancelPendingComboTreeRebuild();
        const runTreeWhenVisible = () => {
          if (document.body && document.body.getAttribute('data-view') === 'tree') doRebuildTree();
        };
        window.requestAnimationFrame(() => window.requestAnimationFrame(runTreeWhenVisible));
      }
      return ret;
    };
    return true;
  }

  /**
   * init() can resume from await before DOMContentLoaded runs initMainTabs(), so
   * setMainView may not exist yet. Retry until wrap installs; rebuild if already on tree.
   */
  function ensureSetMainViewTreeWrap() {
    const afterInstallIfOnTree = () => {
      if (!document.body || document.body.getAttribute('data-view') !== 'tree') return;
      renderTreeDetailPane();
      cancelPendingComboTreeRebuild();
      const runTreeWhenVisible = () => {
        if (document.body && document.body.getAttribute('data-view') === 'tree') doRebuildTree();
      };
      window.requestAnimationFrame(() => window.requestAnimationFrame(runTreeWhenVisible));
    };
    const tick = () => {
      if (!installSetMainViewTreeWrapOnce()) return;
      afterInstallIfOnTree();
    };
    tick();
    document.addEventListener('DOMContentLoaded', tick, { once: true });
    window.requestAnimationFrame(() => window.requestAnimationFrame(tick));
    window.setTimeout(tick, 0);
  }

  function initComboTreePanel() {
    ensureSetMainViewTreeWrap();
    treeRailState.mode = getTreeRailStoredMode();
    treeDetailState.comboIndex = -1;
    treeDetailState.selectedNodeId = '';
    syncTreeRailModeButtons();
    const railDriveBtn = qs('treeRailModeDrive');
    const railDamageBtn = qs('treeRailModeDamage');
    if (railDriveBtn) railDriveBtn.addEventListener('click', () => setTreeRailMode('drive'));
    if (railDamageBtn) railDamageBtn.addEventListener('click', () => setTreeRailMode('damage'));

    const refreshBtn = qs('treeViewRefreshBtn');
    const expandAllBtn = qs('treeViewExpandAllBtn');
    const collapseAllBtn = qs('treeViewCollapseAllBtn');
    const detailOpenModalBtn = qs('treeDetailOpenModalBtn');
    const treeFilterPills = Array.from(document.querySelectorAll('#treeView .tree-chart-pill[data-tree-filter]'));
    const treeViewRoot = qs('treeViewRoot');
    if (treeViewRoot && treeViewRoot.dataset.lmTreeCtxCapture !== '1') {
      treeViewRoot.dataset.lmTreeCtxCapture = '1';
      treeViewRoot.addEventListener('contextmenu', (ev) => {
        if (document.body.getAttribute('data-view') !== 'tree') return;
        const flowBox = ev.target && ev.target.closest ? ev.target.closest('.htree-box.tree-flow-box') : null;
        if (flowBox) {
          const nodeId = flowBox.dataset.nodeId;
          const treeRoot = treeRailState.lastRoot;
          const node = getTreeNodeById(treeRoot, nodeId);
          if (node) {
            ev.preventDefault();
            ev.stopPropagation();
            openTreeNodeContextMenu(flowBox, node, {});
          }
          return;
        }
        const leaf = ev.target && ev.target.closest ? ev.target.closest('.htree-leaf') : null;
        if (leaf) {
          const idx = Number(leaf.dataset.comboIdx);
          const treeRoot = treeRailState.lastRoot;
          const node = Number.isFinite(idx) && treeRoot ? findTreeNodeOwningComboIndex(treeRoot, idx) : null;
          if (node) {
            ev.preventDefault();
            ev.stopPropagation();
            openTreeNodeContextMenu(leaf, node, { comboIndex: idx });
          }
        }
      }, true);
    }

    if (refreshBtn) refreshBtn.addEventListener('click', () => doRebuildTree());
    if (expandAllBtn) expandAllBtn.addEventListener('click', () => {
      comboTreeState.expandedNodes.clear();
      doRebuildTree({ expandAll: true });
    });
    if (collapseAllBtn) collapseAllBtn.addEventListener('click', () => {
      comboTreeState.expandedNodes.clear();
      doRebuildTree({ collapseAll: true });
    });
    if (detailOpenModalBtn) detailOpenModalBtn.addEventListener('click', () => {
      const idx = Number(treeDetailState.comboIndex);
      if (!Number.isFinite(idx) || idx < 0 || idx >= state.combos.length) return;
      openFrameMeterDetailsModal(idx, { forceStandalone: true, returnFocusEl: detailOpenModalBtn });
    });
    treeFilterPills.forEach((pill) => {
      pill.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
      });
    });

    ['treeDetailCommandInput', 'treeDetailTagsInput', 'treeDetailNotesInput', 'treeDetailOkiInput', 'treeDetailExtraNotesInput', 'treeDetailUrlInput'].forEach((id) => {
      const input = qs(id);
      if (!input) return;
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          saveTreeDetailPaneEdits();
        }
      });
    });
    const detailGrid = qs('treeDetailGrid');
    if (detailGrid) {
      detailGrid.addEventListener('keydown', (ev) => {
        if (!ev || ev.key !== 'Enter') return;
        const target = ev.target;
        if (!target || !target.classList || !target.classList.contains('tree-detail-value-input')) return;
        ev.preventDefault();
        saveTreeDetailPaneEdits();
      });
    }
    renderTreeDetailPane();
    renderTreeInlineFilterGroups();
    refreshTreePillFilterButtons();
    const treeScrollClear = qs('treeViewScroll');
    if (treeScrollClear && treeScrollClear.dataset.lmTreeClearSel !== '1') {
      treeScrollClear.dataset.lmTreeClearSel = '1';
      treeScrollClear.addEventListener('mousedown', (ev) => {
        if (document.body.getAttribute('data-view') !== 'tree') return;
        if (ev.button !== 0) return;
        const t = ev.target;
        if (!t || typeof t.closest !== 'function') return;
        if (t.closest('.htree-box') || t.closest('.htree-leaf')) return;
        setTreeDetailSelectedCombo(-1);
      });
    }
    initTreeDragScroll();
    const hoistTreeColheadToStickyHost = () => {
      const host = qs('treeStickyStripHost');
      const colhead = document.querySelector('#treeView .tree-mockup-colhead');
      if (!host || !colhead) return;
      if (colhead.parentElement !== host) host.appendChild(colhead);
    };
    hoistTreeColheadToStickyHost();
    bindTreeThemeObserver();
    // Tree init runs before state hydration. Force a retrying first render so
    // refresh/load on tree view does not stay blank until tab-switch.
    const scheduleTreeBootRender = () => {
      if (treeBootRenderScheduled) return;
      treeBootRenderScheduled = true;
      const maxAttempts = 30;
      let attempts = 0;
      const tick = () => {
        attempts += 1;
        const hasData = Array.isArray(state.combos) && state.combos.length > 0;
        const treeRoot = qs('treeViewRoot');
        if (hasData && treeRoot) {
          doRebuildTree();
          treeBootRenderScheduled = false;
          return;
        }
        if (attempts >= maxAttempts) {
          treeBootRenderScheduled = false;
          return;
        }
        window.setTimeout(tick, 100);
      };
      window.setTimeout(tick, 0);
    };
    scheduleTreeBootRender();
    window.rebuildComboTree = () => doRebuildTree();
    window.selectComboByIndex = (idx) => setSelectedGroup(idx, { scroll: true });
  }

  // ── END COMBO TREE VIEW ──────────────────────────────────────────────────────

  window.switchComboCharacter = (slug) => {
    const resolved = resolveCharacterSlug(slug) || '';
    if (!resolved) return;
    applyComboPortrait(resolved);
    void switchCharacterCombos(resolved);
  };
