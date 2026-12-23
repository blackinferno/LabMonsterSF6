/* Lab Monster combo list split 3/4: interactions/context menu/search. Load order core>calc>ui>tree; shared global scope like replay split. */
  function schedulePostImportVisualHydrationTick(token) {
    clearPostImportVisualHydrationTimer();
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      postImportVisualHydrationIdleId = window.requestIdleCallback(() => {
        postImportVisualHydrationIdleId = null;
        runPostImportVisualHydrationTick(token);
      }, { timeout: 80 });
      return;
    }
    postImportVisualHydrationTimeoutId = window.setTimeout(() => {
      postImportVisualHydrationTimeoutId = null;
      runPostImportVisualHydrationTick(token);
    }, 0);
  }

  function runPostImportVisualHydrationTick(token) {
    if (token !== postImportVisualHydrationToken) return;
    const total = state.groups.length;
    if (!total || postImportVisualHydrationCursor >= total) {
      flushFrameMeterRenderQueue();
      return;
    }
    const start = (typeof performance !== 'undefined' && performance.now)
      ? performance.now()
      : Date.now();
    let processed = 0;
    while (postImportVisualHydrationCursor < total) {
      const i = postImportVisualHydrationCursor;
      postImportVisualHydrationCursor += 1;
      const group = state.groups[i];
      if (!group) continue;
      syncDerivedComboFieldsForRow(i, { renderFrameMeter: false });
      const combo = state.combos[group.index] || defaultCombo();
      const buttonsInput = group.inputs && group.inputs.buttons ? group.inputs.buttons : null;
      if (buttonsInput) renderButtonsInput(buttonsInput, combo.buttons || '');
      if (FRAME_METER_RENDER_IN_TABLE_ROWS) {
        renderFrameMeterVisual(group, combo, { defer: true });
      } else if (group.frameMeterVisual) {
        clearFrameMeterVisualHost(group.frameMeterVisual);
      }
      processed += 1;
      const now = (typeof performance !== 'undefined' && performance.now)
        ? performance.now()
        : Date.now();
      if (
        processed >= POST_IMPORT_HYDRATE_MAX_ROWS_PER_TICK
        || (now - start) >= POST_IMPORT_HYDRATE_BUDGET_MS
      ) {
        break;
      }
    }
    if (postImportVisualHydrationCursor < total) {
      schedulePostImportVisualHydrationTick(token);
      return;
    }
    flushFrameMeterRenderQueue();
  }

  function queuePostImportVisualHydration() {
    clearPostImportVisualHydrationTimer();
    postImportVisualHydrationToken += 1;
    postImportVisualHydrationCursor = 0;
    schedulePostImportVisualHydrationTick(postImportVisualHydrationToken);
  }

  async function withImportApplyLoading(task) {
    importApplyLoadingDepth += 1;
    if (importApplyLoadingDepth === 1) {
      setImportLoadingUi(true);
      await yieldToBrowser();
    }
    try {
      return await task();
    } finally {
      importApplyLoadingDepth = Math.max(0, importApplyLoadingDepth - 1);
      if (importApplyLoadingDepth === 0) setImportLoadingUi(false);
    }
  }

  function applyCommandFontSize() {
    if (!ui.comboView || !ui.table) return;
    const rawSize = getComputedStyle(ui.comboView).getPropertyValue('--command-font-size').trim();
    const size = rawSize || '12px';
    const commandCount = state.groups.length;
    if (state._commandFontSize === size && state._commandFontCount === commandCount) return;
    // CSS already applies the command font size through variables.
    // Avoid sweeping thousands of cells with inline styles.
    state._commandFontSize = size;
    state._commandFontCount = commandCount;
  }

  function ensureLoadMoreControl() {
    if (isVirtualScrollEnabled()) {
      const existingWrap = qs('comboLoadMoreWrap');
      if (existingWrap) existingWrap.classList.add('hidden');
      ui.loadMoreWrap = existingWrap || null;
      ui.loadMoreInfo = qs('comboLoadMoreInfo');
      ui.loadMoreBtn = qs('comboLoadMoreBtn');
      return;
    }
    if (AUTO_BACKGROUND_LOAD_MORE) {
      const existingWrap = qs('comboLoadMoreWrap');
      if (existingWrap) existingWrap.classList.add('hidden');
      ui.loadMoreWrap = existingWrap || null;
      ui.loadMoreInfo = qs('comboLoadMoreInfo');
      ui.loadMoreBtn = qs('comboLoadMoreBtn');
      return;
    }
    let wrap = qs('comboLoadMoreWrap');
    if (!wrap && ui.comboView) {
      wrap = document.createElement('div');
      wrap.id = 'comboLoadMoreWrap';
      wrap.className = 'combo-load-more-wrap hidden';
      wrap.innerHTML = `
        <span id="comboLoadMoreInfo" class="combo-load-more-info"></span>
        <button id="comboLoadMoreBtn" type="button" class="combo-load-more-btn">Load More</button>
      `;
      ui.comboView.appendChild(wrap);
    }
    ui.loadMoreWrap = wrap || null;
    ui.loadMoreInfo = qs('comboLoadMoreInfo');
    ui.loadMoreBtn = qs('comboLoadMoreBtn');
    if (ui.loadMoreBtn && ui.loadMoreBtn.dataset.bound !== '1') {
      ui.loadMoreBtn.dataset.bound = '1';
      ui.loadMoreBtn.addEventListener('click', () => {
        void loadMoreComboRows();
      });
    }
  }

  let loadMoreVisibleClassRefreshTimer = null;

  function queueLoadMoreVisibleClassRefresh() {
    if (loadMoreVisibleClassRefreshTimer != null) {
      window.clearTimeout(loadMoreVisibleClassRefreshTimer);
      loadMoreVisibleClassRefreshTimer = null;
    }
    loadMoreVisibleClassRefreshTimer = window.setTimeout(() => {
      loadMoreVisibleClassRefreshTimer = null;
      refreshVisibleGroupRowClasses();
    }, 140);
  }

  function applyVisibilityForGroupRange(start, end) {
    const rangeStart = Math.max(0, Number(start) || 0);
    const rangeEnd = Math.min(state.groups.length, Number(end) || 0);
    const activeMode = state.controlMode === 'modern' ? 'modern' : 'classic';
    for (let i = rangeStart; i < rangeEnd; i += 1) {
      const group = state.groups[i];
      if (!group) continue;
      const combo = state.combos[group.index] || defaultCombo();
      const visible = matchesComboMode(combo, activeMode);
      group.rowList.forEach((row) => {
        row.style.display = visible ? '' : 'none';
      });
    }
  }

  async function loadMoreComboRows(step = LOAD_MORE_CHUNK) {
    if (isVirtualScrollEnabled()) return;
    const total = Array.isArray(state.combos) ? state.combos.length : 0;
    if (!total || state.loadingMore) return;
    const start = state.groups.length;
    if (start >= total) return;
    const nextTarget = Math.min(total, start + Math.max(1, Number(step) || LOAD_MORE_CHUNK));
    const crossedStickyBodyThreshold = (
      start <= STICKY_BODY_DISABLE_THRESHOLD
      && nextTarget > STICKY_BODY_DISABLE_THRESHOLD
    );
    state.loadingMore = true;
    updateLoadMoreControl();
    state.renderLimit = nextTarget;
    try {
      await ensureGroupCountChunked(nextTarget, BACKGROUND_GROUP_BUILD_CHUNK);
      const jumpPending = isBottomJumpPending();
      if (nextTarget > start) {
        const applyOptions = {
          disableWarningRefresh: true,
          skipHeavyVisuals: true,
          skipDerivedCalc: true,
          skipFrameMeterRender: true,
          // Bind row data even during bottom jump so command text/numbers appear immediately.
          skipRowDataBinding: false,
          skipTagsRender: jumpPending,
        };
        if (nextTarget > CHUNKED_APPLY_THRESHOLD) {
          await applyStateToTableChunked(
            BACKGROUND_APPLY_CHUNK,
            null,
            start,
            nextTarget,
            applyOptions,
          );
        } else {
          applyStateToTable({
            rangeStart: start,
            rangeEnd: nextTarget,
            ...applyOptions,
          });
        }
      }
    } finally {
      state.loadingMore = false;
      updateLoadMoreControl();
    }
    if (state.autoInputEnabled !== false && nextTarget > start && !isBottomJumpPending()) {
      for (let i = start; i < nextTarget; i += 1) {
        const combo = state.combos[i];
        if (combo && typeof combo === 'object') combo._derivedDirty = true;
      }
      refreshDerivedDamageForAllRows({ maxLoadedRows: nextTarget });
    }
    if (isBottomJumpPending()) {
      if (crossedStickyBodyThreshold) {
        applyComboStickyColumns(ui.table);
        if (ui.headerTable) applyComboStickyColumns(ui.headerTable);
      }
      resolvePendingBottomJumpSelection();
      return;
    }
    if (hasActiveComplexComboFilters()) {
      applyFilters();
      if (crossedStickyBodyThreshold) {
        applyComboStickyColumns(ui.table);
        if (ui.headerTable) applyComboStickyColumns(ui.headerTable);
      }
      scheduleVisualHydrationOrdered();
      resolvePendingBottomJumpSelection();
      queueAutoLoadMoreIfNeeded();
      return;
    }
    applyVisibilityForGroupRange(start, nextTarget);
    if (crossedStickyBodyThreshold) {
      applyComboStickyColumns(ui.table);
      if (ui.headerTable) applyComboStickyColumns(ui.headerTable);
    }
    queueLoadMoreVisibleClassRefresh();
    scheduleVisualHydrationOrdered();
    resolvePendingBottomJumpSelection();
    queueAutoLoadMoreIfNeeded();
  }

  function updateLoadMoreControl() {
    if (isVirtualScrollEnabled()) {
      if (ui.loadMoreWrap) ui.loadMoreWrap.classList.add('hidden');
      return;
    }
    if (AUTO_BACKGROUND_LOAD_MORE) {
      if (ui.loadMoreWrap) ui.loadMoreWrap.classList.add('hidden');
      const total = Array.isArray(state.combos) ? state.combos.length : 0;
      const loaded = state.groups.length;
      const remaining = Math.max(0, total - loaded);
      if (remaining > 0 && !state.loadingMore) {
        queueAutoLoadMoreIfNeeded();
      }
      return;
    }
    if (!ui.loadMoreWrap || !ui.loadMoreBtn || !ui.loadMoreInfo) return;
    const total = Array.isArray(state.combos) ? state.combos.length : 0;
    const loaded = state.groups.length;
    const remaining = Math.max(0, total - loaded);
    if (!remaining) {
      ui.loadMoreWrap.classList.add('hidden');
      ui.loadMoreInfo.textContent = '';
      ui.loadMoreBtn.disabled = false;
      ui.loadMoreBtn.textContent = 'Load More';
      return;
    }
    ui.loadMoreWrap.classList.remove('hidden');
    ui.loadMoreInfo.textContent = `${loaded} / ${total}`;
    if (state.loadingMore) {
      ui.loadMoreBtn.disabled = true;
      ui.loadMoreBtn.textContent = 'Loading...';
    } else {
      ui.loadMoreBtn.disabled = false;
      ui.loadMoreBtn.textContent = `Load +${Math.min(remaining, LOAD_MORE_CHUNK)}`;
    }
  }

  let autoLoadMoreTimer = null;
  let pendingBottomJumpTimer = null;
  const AUTO_LOAD_MORE_BOTTOM_THRESHOLD_PX = 1200;
  const AUTO_LOAD_MORE_RESUME_SCROLL_DELTA_PX = 24;

  function setAutoLoadMorePaused(paused) {
    state.autoLoadMorePaused = !!paused;
    if (state.autoLoadMorePaused) {
      const scroll = qs('comboTableScroll');
      state.autoLoadMorePauseScrollTop = scroll
        ? Math.max(0, Number(scroll.scrollTop) || 0)
        : null;
      return;
    }
    state.autoLoadMorePauseScrollTop = null;
  }

  function noteAutoLoadMoreUserScrollIntent() {
    if (!state.autoLoadMorePaused) return;
    const scroll = qs('comboTableScroll');
    if (!scroll) return;
    const top = Math.max(0, Number(scroll.scrollTop) || 0);
    const anchor = Number(state.autoLoadMorePauseScrollTop);
    if (!Number.isFinite(anchor)) {
      state.autoLoadMorePauseScrollTop = top;
      return;
    }
    if (Math.abs(top - anchor) >= AUTO_LOAD_MORE_RESUME_SCROLL_DELTA_PX) {
      setAutoLoadMorePaused(false);
    }
  }

  function cancelPendingBottomJumpOnUserScroll() {
    if (state.suppressBottomJumpCancel) return;
    if (!isBottomJumpPending()) return;
    state.pendingBottomJumpIndex = -1;
    clearPendingBottomJumpTimer();
    scheduleVisualHydrationOrdered();
  }

  function isNearComboScrollBottom() {
    const scroll = qs('comboTableScroll');
    if (!scroll) return true;
    const scrollTop = Math.max(0, Number(scroll.scrollTop) || 0);
    const clientHeight = Math.max(0, Number(scroll.clientHeight) || 0);
    const scrollHeight = Math.max(0, Number(scroll.scrollHeight) || 0);
    const remaining = Math.max(0, scrollHeight - (scrollTop + clientHeight));
    return remaining <= AUTO_LOAD_MORE_BOTTOM_THRESHOLD_PX;
  }

  function queueAutoLoadMoreIfNeeded() {
    if (isVirtualScrollEnabled()) return;
    if (!AUTO_BACKGROUND_LOAD_MORE) return;
    if (autoLoadMoreTimer != null) {
      window.clearTimeout(autoLoadMoreTimer);
      autoLoadMoreTimer = null;
    }
    autoLoadMoreTimer = window.setTimeout(() => {
      autoLoadMoreTimer = null;
      if (state.loadingMore) return;
      if (state.autoLoadMorePaused) return;
      const total = Array.isArray(state.combos) ? state.combos.length : 0;
      const loaded = state.groups.length;
      if (!total || loaded >= total) return;
      if (!isNearComboScrollBottom()) return;
      // Load only one chunk per auto cycle; require a new user scroll movement
      // before loading another chunk.
      setAutoLoadMorePaused(true);
      void loadMoreComboRows();
    }, 90);
  }

  function isBottomJumpPending() {
    const pending = Number(state.pendingBottomJumpIndex);
    return Number.isFinite(pending) && pending >= 0;
  }

  function cancelScheduledVisualHydration() {
    if (visibleButtonsHydrationRaf != null) {
      if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(visibleButtonsHydrationRaf);
      } else {
        window.clearTimeout(visibleButtonsHydrationRaf);
      }
      visibleButtonsHydrationRaf = null;
    }
    if (visibleTagsHydrationRaf != null) {
      if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(visibleTagsHydrationRaf);
      } else {
        window.clearTimeout(visibleTagsHydrationRaf);
      }
      visibleTagsHydrationRaf = null;
    }
    if (visibleFrameMeterHydrationRaf != null) {
      if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(visibleFrameMeterHydrationRaf);
      } else {
        window.clearTimeout(visibleFrameMeterHydrationRaf);
      }
      visibleFrameMeterHydrationRaf = null;
    }
    pendingFrameHydrationAfterButtons = false;
  }

  function suspendVisualHydrationForBottomJump() {
    cancelScheduledVisualHydration();
    frameMeterRenderQueue.clear();
  }

  function clearPendingBottomJumpTimer() {
    if (pendingBottomJumpTimer != null) {
      window.clearTimeout(pendingBottomJumpTimer);
      pendingBottomJumpTimer = null;
    }
  }

  function schedulePendingBottomJumpAdvance(delay = 0) {
    clearPendingBottomJumpTimer();
    pendingBottomJumpTimer = window.setTimeout(() => {
      pendingBottomJumpTimer = null;
      const pending = Number(state.pendingBottomJumpIndex);
      if (!Number.isFinite(pending) || pending < 0) return;
      const total = Array.isArray(state.combos) ? state.combos.length : 0;
      if (!total || pending >= total) {
        state.pendingBottomJumpIndex = -1;
        setAutoLoadMorePaused(true);
        scheduleVisualHydrationOrdered();
        return;
      }
      if (pending < state.groups.length) {
        state.pendingBottomJumpIndex = -1;
        setAutoLoadMorePaused(true);
        warpComboScrollToBottom();
        setSelectedGroup(pending, { scroll: false });
        window.setTimeout(() => {
          if (isBottomJumpPending()) return;
          const total = Math.max(0, Number(state.groups.length) || 0);
          if (!total) return;
          void applyStateToTableChunked(
            BACKGROUND_APPLY_CHUNK,
            null,
            0,
            total,
            {
              disableWarningRefresh: true,
              skipHeavyVisuals: true,
              skipDerivedCalc: true,
              skipFrameMeterRender: true,
              skipTagsRender: true,
            },
          );
          scheduleVisualHydrationOrdered();
        }, 0);
        return;
      }
      suspendVisualHydrationForBottomJump();
      state.renderLimit = Math.min(total, Math.max(Number(state.renderLimit) || 0, pending + 1));
      warpComboScrollToBottom({ suppressCancel: true });
      if (!state.loadingMore) {
        void loadMoreComboRows(Math.max(LOAD_MORE_CHUNK, BACKGROUND_HYDRATE_STEP));
      }
      schedulePendingBottomJumpAdvance(state.loadingMore ? 80 : 0);
    }, Math.max(0, Number(delay) || 0));
  }

  function warpComboScrollToBottom({ suppressCancel = false } = {}) {
    const scroll = qs('comboTableScroll');
    if (!scroll) return;
    if (suppressCancel) state.suppressBottomJumpCancel = true;
    const prevBehavior = scroll.style.scrollBehavior;
    scroll.style.scrollBehavior = 'auto';
    const bottom = Math.max(0, Number(scroll.scrollHeight) || 0);
    scroll.scrollTop = bottom;
    if (typeof scroll.scrollTo === 'function') {
      scroll.scrollTo({ top: bottom, left: scroll.scrollLeft || 0, behavior: 'auto' });
    }
    window.requestAnimationFrame(() => {
      scroll.style.scrollBehavior = prevBehavior || '';
      if (suppressCancel) state.suppressBottomJumpCancel = false;
    });
  }

  function resolvePendingBottomJumpSelection() {
    const pending = Number(state.pendingBottomJumpIndex);
    if (!Number.isFinite(pending) || pending < 0) return;
    if (pending < state.groups.length) {
      state.pendingBottomJumpIndex = -1;
      setAutoLoadMorePaused(true);
      clearPendingBottomJumpTimer();
      warpComboScrollToBottom({ suppressCancel: true });
      setSelectedGroup(pending, { scroll: false });
      // Rows loaded during a bottom-jump are applied with skipRowDataBinding to keep the jump snappy.
      // Ensure the bottom region gets a final binding pass so command text / values are visible.
      window.setTimeout(() => {
        if (isBottomJumpPending()) return;
        const total = Math.max(0, Number(state.groups.length) || 0);
        if (!total) return;
        const start = Math.max(0, total - Math.max(LOAD_MORE_CHUNK, BACKGROUND_HYDRATE_STEP) * 3);
        if (total > CHUNKED_APPLY_THRESHOLD) {
          void applyStateToTableChunked(
            BACKGROUND_APPLY_CHUNK,
            null,
            start,
            total,
            {
              disableWarningRefresh: true,
              skipHeavyVisuals: true,
              skipDerivedCalc: true,
              skipFrameMeterRender: true,
              skipRowDataBinding: false,
              skipTagsRender: true,
            },
          );
        } else {
          applyStateToTable({
            rangeStart: start,
            rangeEnd: total,
            disableWarningRefresh: true,
            skipHeavyVisuals: true,
            skipDerivedCalc: true,
            skipFrameMeterRender: true,
            skipRowDataBinding: false,
            skipTagsRender: true,
          });
        }
        scheduleVisualHydrationOrdered();
      }, 0);
      return;
    }
    schedulePendingBottomJumpAdvance(0);
  }

  function requestBottomJumpSelection(targetIndex) {
    if (isVirtualScrollEnabled()) {
      const target = Number(targetIndex);
      if (Number.isFinite(target) && target >= 0) {
        scrollComboIndexIntoView(target);
      }
      return;
    }
    const target = Number(targetIndex);
    if (!Number.isFinite(target) || target < 0) return;
    if (target < state.groups.length) {
      state.pendingBottomJumpIndex = -1;
      setSelectedGroup(target, { scroll: false });
      warpComboScrollToBottom();
      return;
    }
    const active = document.activeElement;
    if (active && typeof active.blur === 'function') active.blur();
    const total = Array.isArray(state.combos) ? state.combos.length : 0;
    if (!total) return;
    state.pendingBottomJumpIndex = target;
    setAutoLoadMorePaused(false);
    suspendVisualHydrationForBottomJump();
    const nextLimit = Math.min(
      total,
      Math.max(
        Number(state.renderLimit) || 0,
        state.groups.length + Math.max(LOAD_MORE_CHUNK, BACKGROUND_HYDRATE_STEP),
        target + 1,
      ),
    );
    state.renderLimit = nextLimit;
    warpComboScrollToBottom({ suppressCancel: true });
    schedulePendingBottomJumpAdvance(0);
  }

  let visibleFrameMeterHydrationRaf = null;
  let visibleButtonsHydrationRaf = null;
  let visibleTagsHydrationRaf = null;
  let pendingFrameHydrationAfterButtons = false;
  const VISIBLE_FRAME_METER_HYDRATE_MARGIN_PX = 240;
  const VISIBLE_FRAME_METER_HYDRATE_MAX_PER_TICK = 4;
  const VISIBLE_BUTTONS_HYDRATE_MARGIN_PX = 240;
  const VISIBLE_BUTTONS_HYDRATE_MAX_PER_TICK = 8;
  const VISIBLE_TAGS_HYDRATE_MARGIN_PX = 240;
  const VISIBLE_TAGS_HYDRATE_MAX_PER_TICK = 12;

  function scheduleVisualHydrationOrdered() {
    if (isBottomJumpPending()) return;
    const canHydrateFrame = !(state.rowVisibility && state.rowVisibility.frame === false) && !FRAME_METER_DISABLED;
    const canHydrateButtons = !(state.rowVisibility && state.rowVisibility.buttons === false);
    if (canHydrateButtons) {
      pendingFrameHydrationAfterButtons = canHydrateFrame;
      scheduleVisibleButtonsHydration();
    } else {
      pendingFrameHydrationAfterButtons = false;
      if (canHydrateFrame) scheduleVisibleFrameMeterHydration();
    }
    scheduleVisibleTagsHydration();
  }

  function hostNeedsButtonsRender(group, combo) {
    if (!group || !group.inputs) return false;
    const host = group.inputs.buttons;
    if (!host) return false;
    const raw = String((combo && (combo.buttons || combo.command)) || '');
    if (!raw.trim()) return false;
    if (host.dataset.renderedValue !== raw) return true;
    if (!host.querySelector || !host.querySelector('.btn-token')) return true;
    return false;
  }

  function hostNeedsTagsRender(group, combo) {
    if (!group || !group.tagsChips) return false;
    const host = group.tagsChips;
    const raw = String((combo && combo.tags) || '');
    if (!host.dataset || host.dataset.renderedValue !== raw) return true;
    if (!raw.trim() && host.innerHTML) return true;
    return false;
  }

  function getVisibleGroupBounds(group) {
    if (!group || !Array.isArray(group.rowList) || !group.rowList.length) return null;
    const visibleRows = group.rowList.filter((row) => (
      row
      && row.style.display !== 'none'
      && isRowVisibleByToggleState(row)
    ));
    if (!visibleRows.length) return null;
    const firstRow = visibleRows[0];
    const lastRow = visibleRows[visibleRows.length - 1] || firstRow;
    const top = firstRow.offsetTop || 0;
    const bottom = (lastRow.offsetTop || top) + (lastRow.offsetHeight || 0);
    return { top, bottom, firstRow, lastRow };
  }

  function scheduleVisibleTagsHydration() {
    if (isBottomJumpPending()) return;
    if (visibleTagsHydrationRaf != null) return;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      visibleTagsHydrationRaf = window.requestAnimationFrame(() => {
        visibleTagsHydrationRaf = null;
        hydrateVisibleTags();
      });
      return;
    }
    visibleTagsHydrationRaf = window.setTimeout(() => {
      visibleTagsHydrationRaf = null;
      hydrateVisibleTags();
    }, 0);
  }

  function hydrateVisibleTags() {
    const container = qs('comboTableScroll') || ui.comboView;
    if (!container || !state.groups || !state.groups.length) return;
    const margin = Math.max(0, Number(VISIBLE_TAGS_HYDRATE_MARGIN_PX) || 0);
    const top = Math.max(0, (container.scrollTop || 0) - margin);
    const bottom = (container.scrollTop || 0) + (container.clientHeight || 0) + margin;
    let rendered = 0;
    for (let i = 0; i < state.groups.length; i += 1) {
      const group = state.groups[i];
      const bounds = getVisibleGroupBounds(group);
      if (!bounds) continue;
      if (bounds.bottom < top) continue;
      if (bounds.top > bottom) break;
      const combo = state.combos[group.index] || defaultCombo();
      if (!hostNeedsTagsRender(group, combo)) continue;
      syncTagsChipsForRow(group.index);
      rendered += 1;
      if (rendered >= VISIBLE_TAGS_HYDRATE_MAX_PER_TICK) {
        scheduleVisibleTagsHydration();
        break;
      }
    }
    if (rendered > 0) normalizeTagRowHeightFromFirstVisible();
  }

  function scheduleVisibleButtonsHydration() {
    if (isBottomJumpPending()) return;
    if (state.rowVisibility && state.rowVisibility.buttons === false) return;
    if (visibleButtonsHydrationRaf != null) return;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      visibleButtonsHydrationRaf = window.requestAnimationFrame(() => {
        visibleButtonsHydrationRaf = null;
        hydrateVisibleButtons();
      });
      return;
    }
    visibleButtonsHydrationRaf = window.setTimeout(() => {
      visibleButtonsHydrationRaf = null;
      hydrateVisibleButtons();
    }, 0);
  }

  function hydrateVisibleButtons() {
    if (state.rowVisibility && state.rowVisibility.buttons === false) return;
    const container = qs('comboTableScroll') || ui.comboView;
    if (!container || !state.groups || !state.groups.length) return;
    const margin = Math.max(0, Number(VISIBLE_BUTTONS_HYDRATE_MARGIN_PX) || 0);
    const top = Math.max(0, (container.scrollTop || 0) - margin);
    const bottom = (container.scrollTop || 0) + (container.clientHeight || 0) + margin;
    let rendered = 0;
    for (let i = 0; i < state.groups.length; i += 1) {
      const group = state.groups[i];
      const bounds = getVisibleGroupBounds(group);
      if (!bounds) continue;
      if (bounds.bottom < top) continue;
      if (bounds.top > bottom) break;
      const combo = state.combos[group.index] || defaultCombo();
      if (isCommandEditorActiveForRow(group.index)) continue;
      if (!hostNeedsButtonsRender(group, combo)) continue;
      const input = group.inputs && group.inputs.buttons ? group.inputs.buttons : null;
      if (!input) continue;
      renderButtonsInput(input, combo.buttons || combo.command || '');
      rendered += 1;
      if (rendered >= VISIBLE_BUTTONS_HYDRATE_MAX_PER_TICK) {
        scheduleVisibleButtonsHydration();
        break;
      }
    }
    if (pendingFrameHydrationAfterButtons) {
      pendingFrameHydrationAfterButtons = false;
      scheduleVisibleFrameMeterHydration();
    }
  }

  function scheduleVisibleFrameMeterHydration() {
    if (isBottomJumpPending()) return;
    if (FRAME_METER_DISABLED) return;
    if (state.rowVisibility && state.rowVisibility.frame === false) return;
    if (visibleFrameMeterHydrationRaf != null) return;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      visibleFrameMeterHydrationRaf = window.requestAnimationFrame(() => {
        visibleFrameMeterHydrationRaf = null;
        hydrateVisibleFrameMeters();
      });
      return;
    }
    visibleFrameMeterHydrationRaf = window.setTimeout(() => {
      visibleFrameMeterHydrationRaf = null;
      hydrateVisibleFrameMeters();
    }, 0);
  }

  function hydrateVisibleFrameMeters() {
    if (FRAME_METER_DISABLED || !FRAME_METER_RENDER_IN_TABLE_ROWS) return;
    const container = qs('comboTableScroll') || ui.comboView;
    if (!container || !state.groups || !state.groups.length) return;
    const margin = Math.max(0, Number(VISIBLE_FRAME_METER_HYDRATE_MARGIN_PX) || 0);
    const top = Math.max(0, (container.scrollTop || 0) - margin);
    const bottom = (container.scrollTop || 0) + (container.clientHeight || 0) + margin;
    let queued = 0;
    for (let i = 0; i < state.groups.length; i += 1) {
      const group = state.groups[i];
      const bounds = getVisibleGroupBounds(group);
      if (!bounds) continue;
      if (bounds.bottom < top) continue;
      if (bounds.top > bottom) break;
      const combo = state.combos[group.index] || defaultCombo();
      if (isCommandEditorActiveForRow(group.index)) continue;
      if (!String(combo.command || '').trim()) continue;
      if (!hostNeedsFrameMeterRender(group, combo)) continue;
      const host = group.frameMeterVisual;
      if (!host) continue;
      queueFrameMeterVisual(host, group.index);
      queued += 1;
      if (queued >= VISIBLE_FRAME_METER_HYDRATE_MAX_PER_TICK) {
        scheduleVisibleFrameMeterHydration();
        break;
      }
    }
  }

  function bindEvents() {
    const requestFrameMeterQueueFlush = () => {
      scheduleVisualHydrationOrdered();
      if (state.rowVisibility && state.rowVisibility.frame === false) return;
      if (!FRAME_METER_RENDER_IN_TABLE_ROWS || FRAME_METER_ACTIVE_ROW_ONLY) return;
      if (!frameMeterRenderQueue || frameMeterRenderQueue.size <= 0) return;
      scheduleFrameMeterRenderQueue();
    };
    const tableScroll = qs('comboTableScroll');
    if (ui.search) ui.search.addEventListener('input', onSearchInput);
    if (ui.searchBtn) ui.searchBtn.addEventListener('click', onSearch);
    if (ui.filterBtn) ui.filterBtn.addEventListener('click', toggleFilterPanel);
    if (ui.exportBtn) {
      ui.exportBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        toggleExportMenu();
      });
    }
    if (ui.exportMenu) {
      ui.exportMenu.addEventListener('click', (ev) => {
        const btn = ev.target.closest('button[data-export]');
        if (!btn) return;
        ev.preventDefault();
        ev.stopPropagation();
        const type = btn.dataset.export;
        const options = getExportOptions();
        closeExportMenu();
        handleExport(type, options);
      });
    }
    document.addEventListener('click', handleExportMenuOutside);
    if (ui.importBtn) ui.importBtn.addEventListener('click', () => ui.importInput && ui.importInput.click());
    if (ui.notationBtn) ui.notationBtn.addEventListener('click', openNotationManager);
    if (ui.tabClassic) ui.tabClassic.addEventListener('click', () => setControlMode('classic'));
    if (ui.tabModern) ui.tabModern.addEventListener('click', () => setControlMode('modern'));
    if (ui.tabClassicTree) ui.tabClassicTree.addEventListener('click', () => setControlMode('classic'));
    if (ui.tabModernTree) ui.tabModernTree.addEventListener('click', () => setControlMode('modern'));
    if (ui.charBtn) ui.charBtn.addEventListener('click', openCharSelect);
    if (ui.charBtnTree) ui.charBtnTree.addEventListener('click', openCharSelect);

    if (!ui.importInput) {
      ui.importInput = document.createElement('input');
      ui.importInput.type = 'file';
      ui.importInput.accept = '.json,.xlsx';
      ui.importInput.style.position = 'absolute';
      ui.importInput.style.left = '-9999px';
      document.body.appendChild(ui.importInput);
    }
    ui.importInput.addEventListener('change', handleImport);

    ui.table.addEventListener('mousedown', (ev) => {
      if (!ev.shiftKey) return;
      const target = ev.target;
      if (!target || !target.closest) return;
      const row = target.closest('tr');
      if (!row || getGroupIndexFromRow(row) < 0) return;
      const editable = target.closest('input, textarea, select, [contenteditable="true"], .cmd-input');
      if (editable) return;
      ev.preventDefault();
      const selection = window.getSelection ? window.getSelection() : null;
      if (selection && typeof selection.removeAllRanges === 'function') selection.removeAllRanges();
    });

    ui.table.addEventListener('input', handleInputChange);
    ui.table.addEventListener('change', handleInputChange);
    ui.table.addEventListener('click', (ev) => {
      const target = ev.target;
      const inHeader = target && target.closest ? target.closest('.combo-sortable[data-sort-field]') : null;
      if (!inHeader && getSelectedColumnIndexes().length) {
        setSelectedColumns([], { anchorIndex: -1 });
      }
      const tagAdd = target && target.closest ? target.closest('.combo-tags-add-btn[data-row][data-field="tags"]') : null;
      if (tagAdd) {
        const row = Number(tagAdd.dataset.row);
        if (Number.isFinite(row) && row >= 0 && ui.table) {
          const input = ui.table.querySelector(`input.multi-input.combo-tags-input[data-field="tags"][data-row="${row}"]`);
          if (input) openMultiSelect(input);
        }
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }
      const tagDel = target && target.closest ? target.closest('.combo-tag-chip-del[data-tag]') : null;
      if (tagDel) {
        const tagValue = String(tagDel.dataset.tag || '').trim();
        const chips = tagDel.closest('.combo-tags-chips');
        const row = chips ? Number(chips.dataset.row) : NaN;
        if (tagValue && Number.isFinite(row) && row >= 0 && row < state.combos.length) {
          const group = getVisibleGroupForCombo(row);
          const input = group && group.inputs ? group.inputs.tags : null;
          const combo = state.combos[row];
          if (input && input.classList && input.classList.contains('multi-input')) {
            const prev = new Set(parseMultiValue(getMultiInputRawValue(input) || input.value));
            if (prev.has(tagValue)) {
              prev.delete(tagValue);
              if (combo && isCatalogAutoTag(tagValue)) noteTagSuppressed(combo, tagValue);
              const nextRaw = Array.from(prev).join(', ');
              input.dataset.rawValue = nextRaw;
              input.value = nextRaw;
              input.dispatchEvent(new Event('input', { bubbles: true }));
              input.dispatchEvent(new Event('change', { bubbles: true }));
              // Auto-only tags may be re-applied later by the refresh scheduler.
              scheduleTopTagRefresh();
            }
          }
        }
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }
      if (target && target.classList && target.classList.contains('cmd-input') && target.dataset.field === 'command') {
        setActiveCell(target);
      }
      if (target && target.classList && target.classList.contains('multi-input')) {
        openMultiSelect(target);
      }
      const row = target && target.closest ? target.closest('tr') : null;
      if (row) {
        const groupIndex = getGroupIndexFromRow(row);
        if (groupIndex >= 0) handleRowSelectionRequest(groupIndex, ev, { scroll: false });
      }
    });
    ui.table.addEventListener('dblclick', (ev) => {
      const target = ev.target;
      if (!target || !target.closest) return;
      const urlInput = target.closest('input[data-field="combo_url"]');
      if (urlInput) {
        const raw = String(urlInput.value || '').trim();
        if (openComboUrl(raw)) {
          ev.preventDefault();
          ev.stopPropagation();
        }
        return;
      }
      const editable = target.closest('input, textarea, select, [contenteditable="true"], .cmd-input');
      if (editable) return;
      const row = target.closest('tr');
      if (!row) return;
      const groupIndex = getGroupIndexFromRow(row);
      if (groupIndex < 0) return;
      openFrameMeterDetailsModal(groupIndex, { returnFocusEl: target });
    });
    ui.table.addEventListener('focusin', (ev) => {
      const target = ev.target;
      if (target && target.classList && target.classList.contains('cmd-input') && target.dataset.field === 'command') {
        setActiveCell(target);
      }
      if (target && target.classList && target.classList.contains('multi-input')) {
        openMultiSelect(target);
      }
    });
    ui.table.addEventListener('keydown', handleCommandInputKeydown, true);
    ui.table.addEventListener('paste', handleCommandPaste);
    ui.table.addEventListener('blur', handleContentEditableBlur, true);
    ui.table.addEventListener('focusout', handleComboRowFocusOut, true);

    if (ui.comboView) {
      ui.comboView.addEventListener('click', handleTokenClick);
      if (ui.comboView.dataset.scrollBound !== '1') {
        ui.comboView.dataset.scrollBound = '1';
        ui.comboView.addEventListener('scroll', () => {
          cancelPendingBottomJumpOnUserScroll();
          requestFrameMeterQueueFlush();
          noteAutoLoadMoreUserScrollIntent();
          queueAutoLoadMoreIfNeeded();
        }, { passive: true });
      }
      ui.comboView.addEventListener('click', (ev) => {
        const inTableRow = ev.target && ev.target.closest
          ? ev.target.closest('tr')
          : null;
        const inGroup = getGroupIndexFromRow(inTableRow) >= 0;
        if (!inGroup) setSelectedRows([], { scroll: false });
        const inHeader = ev.target && ev.target.closest
          ? ev.target.closest('.combo-sortable[data-sort-field]')
          : null;
        if (!inHeader && getSelectedColumnIndexes().length) {
          setSelectedColumns([], { anchorIndex: -1 });
        }
      });
    }
    if (tableScroll) {
      tableScroll.addEventListener('scroll', () => {
        cancelPendingBottomJumpOnUserScroll();
        requestFrameMeterQueueFlush();
        noteAutoLoadMoreUserScrollIntent();
        queueAutoLoadMoreIfNeeded();
      }, { passive: true });
    }
    window.addEventListener('resize', requestFrameMeterQueueFlush);
    document.addEventListener('keydown', handleKeymapInput);
    if (!comboGlobalShortcutsBound) {
      comboGlobalShortcutsBound = true;
      document.addEventListener('keydown', handleComboGlobalShortcuts, true);
    }
    if (!comboGridPasteBound) {
      comboGridPasteBound = true;
      document.addEventListener('paste', handleComboGridPaste, true);
    }
    bindRowContextMenu();
    initComboCompareUi();

    ensureFilterPanel();
    applyUiButtonLayout();
    decorateTokenTables();
    queueAutoLoadMoreIfNeeded();
    scheduleVisualHydrationOrdered();
  }

  function toggleExportMenu(force) {
    if (!ui.exportMenu) return;
    if (typeof force === 'boolean') {
      ui.exportMenu.classList.toggle('hidden', !force);
      return;
    }
    ui.exportMenu.classList.toggle('hidden');
  }

  function closeExportMenu() {
    toggleExportMenu(false);
  }

  function handleExportMenuOutside(ev) {
    if (!ui.exportMenu || ui.exportMenu.classList.contains('hidden')) return;
    if (ui.exportWrapper && ui.exportWrapper.contains(ev.target)) return;
    closeExportMenu();
  }

  async function handleExport(type, options = {}) {
    const opts = { scope: 'current', mode: 'current', includeHidden: false, ...options };
    flushAutosaveNow();
    try {
      const shouldShow = type === 'html' || type === 'xlsx' || (type === 'json' && opts.scope === 'all');
      if (shouldShow) showExportToast(comboMsg('exporting'), false, { sticky: true, dim: true });
      let ok = false;
      if (type === 'html') {
        ok = await exportCombosHtml(opts);
        if (ok) showExportToast(comboMsg('export_html_complete'), false, { dim: true });
        else showExportToast(comboMsg('export_html_failed'), true, { dim: true });
        return;
      }
      if (type === 'xlsx') {
        ok = await exportCombosXlsx(opts);
        if (ok) showExportToast(comboMsg('export_xlsx_complete'), false, { dim: true });
        else showExportToast(comboMsg('export_xlsx_failed'), true, { dim: true });
        return;
      }
      ok = exportCombosJson(opts);
      if (ok) showExportToast(comboMsg('export_json_complete'), false, { dim: true });
      else showExportToast(comboMsg('export_json_failed'), true, { dim: true });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error(err);
      const reason = err && err.message ? err.message : String(err || '');
      showExportToast(`${comboMsg('export_failed')}${reason ? ` ${reason}` : ''}`, true, { dim: true });
    }
  }

  function cleanupStorageBuckets() {
    try {
      const prefix = `${STORAGE_KEY_BASE}:`;
      const keys = Object.keys(localStorage).filter((key) => key.startsWith(prefix));
      if (!keys.length) return;
      const known = new Set(getAllCharacterSlugs());
      const buckets = new Map();
      let requiresMigration = false;

      keys.forEach((key) => {
        const rawSlug = key.slice(prefix.length);
        if (!rawSlug) return;
        const canonical = known.has(rawSlug) ? rawSlug : (resolveCharacterSlug(rawSlug) || rawSlug);
        if (!buckets.has(canonical)) {
          buckets.set(canonical, []);
        }
        buckets.get(canonical).push(key);
        if (canonical !== rawSlug) requiresMigration = true;
      });

      const targets = [];
      buckets.forEach((bucketKeys, canonical) => {
        const targetKey = `${prefix}${canonical}`;
        const shouldMerge = bucketKeys.length > 1 || bucketKeys[0] !== targetKey;
        if (shouldMerge) {
          requiresMigration = true;
          targets.push({ canonical, keys: bucketKeys, targetKey });
        }
      });
      if (!requiresMigration || !targets.length) return;

      targets.forEach((target) => {
        const seen = new Set();
        const merged = [];
        target.keys.forEach((key) => {
          const raw = localStorage.getItem(key);
          if (!raw) return;
          try {
            const parsed = JSON.parse(raw);
            if (!parsed || !Array.isArray(parsed.combos)) return;
            parsed.combos.forEach((combo) => {
              const normalized = { ...defaultCombo(), ...(combo || {}) };
              const { _manual, ...rest } = normalized;
              const signature = JSON.stringify(rest);
              if (seen.has(signature)) return;
              seen.add(signature);
              merged.push(normalized);
            });
          } catch { }
        });
        localStorage.setItem(target.targetKey, JSON.stringify({ combos: merged }));
        target.keys.forEach((key) => {
          if (key !== target.targetKey) localStorage.removeItem(key);
        });
      });
    } catch { }
  }

  function getExportOptions() {
    const scope = (qs('comboExportScope') && qs('comboExportScope').value) || 'current';
    const mode = (qs('comboExportMode') && qs('comboExportMode').value) || 'current';
    const columns = (qs('comboExportColumns') && qs('comboExportColumns').value) || 'current';
    return {
      scope,
      mode,
      includeHidden: columns === 'full',
    };
  }

  function showExportToast(message, isError = false, options = {}) {
    const existing = document.getElementById('comboExportToast');
    if (existing) existing.remove();
    const overlayId = 'comboExportOverlay';
    const existingOverlay = document.getElementById(overlayId);
    if (existingOverlay) existingOverlay.remove();
    if (options.dim) {
      let overlay = document.getElementById(overlayId);
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = overlayId;
        overlay.className = 'combo-export-overlay';
        document.body.appendChild(overlay);
      }
    }
    const toast = document.createElement('div');
    toast.id = 'comboExportToast';
    toast.className = `combo-export-toast${isError ? ' error' : ''}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('show'));
    if (options.sticky) return;
    window.setTimeout(() => {
      toast.classList.remove('show');
      window.setTimeout(() => toast.remove(), 300);
      const overlay = document.getElementById(overlayId);
      if (overlay) overlay.remove();
    }, 1800);
  }

  function mergeRemovedCounterFieldsIntoPunish(combo) {
    // Reserved for legacy migrations; currently no-op.
    void combo;
    return false;
  }

  function stripRemovedComboFields(combo) {
    if (!combo || typeof combo !== 'object') return false;
    let changed = false;
    REMOVED_COMBO_FIELDS.forEach((field) => {
      if (!Object.prototype.hasOwnProperty.call(combo, field)) return;
      delete combo[field];
      changed = true;
    });
    return changed;
  }

  function migrateCounterDamageToMergedPc() {
    if (!Array.isArray(state.combos) || !state.combos.length) return false;
    let changed = false;
    state.combos.forEach((combo) => {
      if (!combo || typeof combo !== 'object') return;
      if (mergeRemovedCounterFieldsIntoPunish(combo)) changed = true;
      if (stripRemovedComboFields(combo)) changed = true;
    });
    return changed;
  }

  const DERIVED_REFRESH_BUDGET_MS = 3;
  const DERIVED_REFRESH_MAX_PER_TICK = 3;
  let derivedRefreshToken = 0;
  let derivedRefreshCursor = 0;
  let derivedRefreshHadChanges = false;
  let derivedRefreshOptions = null;
  let derivedRefreshTotalRows = 0;
  let derivedRefreshRowList = null;
  let derivedRefreshTimeoutId = null;
  let derivedRefreshIdleId = null;

  function clearDerivedRefreshScheduler() {
    if (derivedRefreshTimeoutId != null) {
      window.clearTimeout(derivedRefreshTimeoutId);
      derivedRefreshTimeoutId = null;
    }
    if (
      derivedRefreshIdleId != null
      && typeof window !== 'undefined'
      && typeof window.cancelIdleCallback === 'function'
    ) {
      window.cancelIdleCallback(derivedRefreshIdleId);
      derivedRefreshIdleId = null;
    }
  }

  function scheduleDerivedRefreshTick(token) {
    clearDerivedRefreshScheduler();
    if (isAnyCommandEditorActive()) {
      derivedRefreshTimeoutId = window.setTimeout(() => {
        derivedRefreshTimeoutId = null;
        runDerivedRefreshTick(token);
      }, 120);
      return;
    }
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      derivedRefreshIdleId = window.requestIdleCallback(() => {
        derivedRefreshIdleId = null;
        runDerivedRefreshTick(token);
      }, { timeout: 80 });
      return;
    }
    derivedRefreshTimeoutId = window.setTimeout(() => {
      derivedRefreshTimeoutId = null;
      runDerivedRefreshTick(token);
    }, 0);
  }

  function runDerivedRefreshTick(token) {
    if (token !== derivedRefreshToken) return;
    if (isAnyCommandEditorActive()) {
      scheduleDerivedRefreshTick(token);
      return;
    }
    const total = Math.max(0, Number(derivedRefreshTotalRows) || 0);
    if (!total || derivedRefreshCursor >= total) {
      if (derivedRefreshHadChanges) {
        updateEmptyGroups();
        applyFilters();
      }
      return;
    }
    const tickStart = (typeof performance !== 'undefined' && performance.now)
      ? performance.now()
      : Date.now();
    let processed = 0;
    while (derivedRefreshCursor < total) {
      const row = Array.isArray(derivedRefreshRowList)
        ? Number(derivedRefreshRowList[derivedRefreshCursor])
        : derivedRefreshCursor;
      derivedRefreshCursor += 1;
      if (!Number.isFinite(row) || row < 0) continue;
      let changed = false;
      const group = getVisibleGroupForCombo(row);
      if (group) {
        changed = syncDerivedComboFieldsForRow(row, {
          ...(derivedRefreshOptions || {}),
          renderFrameMeter: false,
        });
        if (changed && FRAME_METER_RENDER_IN_TABLE_ROWS) {
          const combo = state.combos[row];
          if (group && combo) renderFrameMeterVisual(group, combo, { defer: true });
        }
      } else {
        const combo = state.combos[row];
        if (combo && typeof combo === 'object') {
          changed = syncDerivedComboFields(combo, derivedRefreshOptions || {});
        }
        refreshOpenComboDetailsModalAfterDerivedSync(row, changed);
      }
      if (changed) derivedRefreshHadChanges = true;
      processed += 1;
      const now = (typeof performance !== 'undefined' && performance.now)
        ? performance.now()
        : Date.now();
      if (processed >= DERIVED_REFRESH_MAX_PER_TICK || (now - tickStart) >= DERIVED_REFRESH_BUDGET_MS) {
        break;
      }
    }
    if (derivedRefreshCursor < total) {
      scheduleDerivedRefreshTick(token);
      return;
    }
    if (derivedRefreshHadChanges) {
      updateEmptyGroups();
      applyFilters();
      // Auto-input derived values changed combo data; persist once per refresh pass.
      persist({ immediate: false });
    }
    flushFrameMeterRenderQueue();
  }

  function refreshDerivedDamageForAllRows(options = {}) {
    if (!Array.isArray(state.combos) || !state.combos.length) return;
    clearQueuedDerivedRowVisualSync();
    clearDerivedRefreshScheduler();
    const opts = options && typeof options === 'object' ? { ...options } : {};
    const forceAll = opts.forceAll === true;
    const scopeAll = opts.scope === 'all';
    const maxLoaded = Number.isFinite(Number(opts.maxLoadedRows))
      ? Math.max(1, Number(opts.maxLoadedRows))
      : Number.POSITIVE_INFINITY;
    delete opts.forceAll;
    delete opts.scope;
    delete opts.maxLoadedRows;
    const loadedCount = isVirtualScrollEnabled()
      ? Math.max(0, Number(state.combos.length) || 0)
      : Math.max(0, Number(state.groups.length) || 0);
    const comboCount = state.combos.length;
    const loadedScope = Math.min(loadedCount || comboCount, maxLoaded);
    const rowTotal = scopeAll
      ? comboCount
      : Math.min(comboCount, loadedScope || comboCount);
    if (!forceAll) {
      const dirtyRows = [];
      for (let i = 0; i < rowTotal; i += 1) {
        const combo = state.combos[i];
        if (combo && combo._derivedDirty === true) dirtyRows.push(i);
      }
      if (!dirtyRows.length) return;
      derivedRefreshRowList = dirtyRows;
      derivedRefreshTotalRows = dirtyRows.length;
    } else {
      derivedRefreshRowList = null;
      derivedRefreshTotalRows = rowTotal;
    }
    derivedRefreshToken += 1;
    derivedRefreshCursor = 0;
    derivedRefreshHadChanges = false;
    derivedRefreshOptions = opts;
    scheduleDerivedRefreshTick(derivedRefreshToken);
  }

  function isAkiPoisonDotToggleSupported() {
    return getComboCalcCharacterSlug() === 'aki';
  }

  function updateAutoInputToggleUi(lang) {
    const langActive = lang || getComboLang();
    const isEnabled = state.autoInputEnabled !== false;
    const overwriteEnabled = state.autoInputOverwriteManual === true;

    const wrap = qs('autoInputToggleWrap');
    const toggleOn = qs('toggleAutoInputOn');
    const toggleOff = qs('toggleAutoInputOff');
    const label = qs('toggleAutoInputLabel');
    const overwriteToggleOn = qs('toggleAutoInputOverwriteOn');
    const overwriteToggleOff = qs('toggleAutoInputOverwriteOff');
    const overwriteLabel = qs('toggleAutoInputOverwriteLabel');
    if (wrap && (toggleOn || toggleOff)) {
      wrap.style.display = '';
      if (toggleOn) {
        toggleOn.classList.toggle('active', isEnabled);
        toggleOn.setAttribute('aria-pressed', isEnabled ? 'true' : 'false');
      }
      if (toggleOff) {
        toggleOff.classList.toggle('active', !isEnabled);
        toggleOff.setAttribute('aria-pressed', !isEnabled ? 'true' : 'false');
      }
      if (label) label.textContent = comboT('ui.auto_input_toggle', langActive) || label.textContent || 'Auto Input';
      if (overwriteToggleOn) {
        overwriteToggleOn.classList.toggle('active', overwriteEnabled);
        overwriteToggleOn.setAttribute('aria-pressed', overwriteEnabled ? 'true' : 'false');
        overwriteToggleOn.disabled = !isEnabled;
        overwriteToggleOn.classList.toggle('is-disabled', !isEnabled);
      }
      if (overwriteToggleOff) {
        overwriteToggleOff.classList.toggle('active', !overwriteEnabled);
        overwriteToggleOff.setAttribute('aria-pressed', !overwriteEnabled ? 'true' : 'false');
        overwriteToggleOff.disabled = !isEnabled;
        overwriteToggleOff.classList.toggle('is-disabled', !isEnabled);
      }
      if (overwriteLabel) {
        overwriteLabel.textContent = comboT('ui.auto_input_overwrite_toggle', langActive)
          || overwriteLabel.textContent
          || 'Overwrite';
      }
    }

    const modalWrap = qs('comboDetailsAutoToggleWrap');
    const modalOn = qs('comboDetailsToggleAutoInputOn');
    const modalOff = qs('comboDetailsToggleAutoInputOff');
    const modalLabel = qs('comboDetailsToggleAutoInputLabel');
    const modalOverwriteOn = qs('comboDetailsToggleAutoInputOverwriteOn');
    const modalOverwriteOff = qs('comboDetailsToggleAutoInputOverwriteOff');
    const modalOverwriteLabel = qs('comboDetailsToggleAutoInputOverwriteLabel');
    if (modalWrap && (modalOn || modalOff)) {
      modalWrap.style.display = '';
      if (modalOn) {
        modalOn.classList.toggle('active', isEnabled);
        modalOn.setAttribute('aria-pressed', isEnabled ? 'true' : 'false');
      }
      if (modalOff) {
        modalOff.classList.toggle('active', !isEnabled);
        modalOff.setAttribute('aria-pressed', !isEnabled ? 'true' : 'false');
      }
      if (modalLabel) modalLabel.textContent = comboT('ui.auto_input_toggle', langActive) || modalLabel.textContent || 'Auto Input';
      if (modalOverwriteOn) {
        modalOverwriteOn.classList.toggle('active', overwriteEnabled);
        modalOverwriteOn.setAttribute('aria-pressed', overwriteEnabled ? 'true' : 'false');
        modalOverwriteOn.disabled = !isEnabled;
        modalOverwriteOn.classList.toggle('is-disabled', !isEnabled);
      }
      if (modalOverwriteOff) {
        modalOverwriteOff.classList.toggle('active', !overwriteEnabled);
        modalOverwriteOff.setAttribute('aria-pressed', !overwriteEnabled ? 'true' : 'false');
        modalOverwriteOff.disabled = !isEnabled;
        modalOverwriteOff.classList.toggle('is-disabled', !isEnabled);
      }
      if (modalOverwriteLabel) {
        modalOverwriteLabel.textContent = comboT('ui.auto_input_overwrite_toggle', langActive)
          || modalOverwriteLabel.textContent
          || 'Overwrite';
      }
    }

    const treeWrap = qs('treeAutoInputToggleWrap');
    const treeOn = qs('treeToggleAutoInputOn');
    const treeOff = qs('treeToggleAutoInputOff');
    const treeLabel = qs('treeToggleAutoInputLabel');
    const treeOverwriteOn = qs('treeToggleAutoInputOverwriteOn');
    const treeOverwriteOff = qs('treeToggleAutoInputOverwriteOff');
    const treeOverwriteLabel = qs('treeToggleAutoInputOverwriteLabel');
    if (treeWrap && (treeOn || treeOff)) {
      treeWrap.style.display = '';
      if (treeOn) {
        treeOn.classList.toggle('active', isEnabled);
        treeOn.setAttribute('aria-pressed', isEnabled ? 'true' : 'false');
      }
      if (treeOff) {
        treeOff.classList.toggle('active', !isEnabled);
        treeOff.setAttribute('aria-pressed', !isEnabled ? 'true' : 'false');
      }
      if (treeLabel) treeLabel.textContent = comboT('ui.auto_input_toggle', langActive) || treeLabel.textContent || 'Auto Input';
      if (treeOverwriteOn) {
        treeOverwriteOn.classList.toggle('active', overwriteEnabled);
        treeOverwriteOn.setAttribute('aria-pressed', overwriteEnabled ? 'true' : 'false');
        treeOverwriteOn.disabled = !isEnabled;
        treeOverwriteOn.classList.toggle('is-disabled', !isEnabled);
      }
      if (treeOverwriteOff) {
        treeOverwriteOff.classList.toggle('active', !overwriteEnabled);
        treeOverwriteOff.setAttribute('aria-pressed', !overwriteEnabled ? 'true' : 'false');
        treeOverwriteOff.disabled = !isEnabled;
        treeOverwriteOff.classList.toggle('is-disabled', !isEnabled);
      }
      if (treeOverwriteLabel) {
        treeOverwriteLabel.textContent = comboT('ui.auto_input_overwrite_toggle', langActive)
          || treeOverwriteLabel.textContent
          || 'Overwrite';
      }
    }
  }

  function setAutoInputEnabledGlobal(enabled) {
    const nextEnabled = enabled !== false;
    const currentEnabled = state.autoInputEnabled !== false;
    if (nextEnabled === currentEnabled) return;
    state.autoInputEnabled = nextEnabled;
    updateAutoInputToggleUi(getComboLang());
    saveUiPrefs();
    if (nextEnabled) {
      refreshDerivedDamageForAllRows({ forceDamage: true, forceAll: true });
    }
  }

  function setAutoInputOverwriteGlobal(enabled) {
    const nextEnabled = enabled === true;
    const currentEnabled = state.autoInputOverwriteManual === true;
    if (nextEnabled === currentEnabled) return;
    if (state.autoInputEnabled === false) return;
    state.autoInputOverwriteManual = nextEnabled;
    updateAutoInputToggleUi(getComboLang());
    saveUiPrefs();
    if (nextEnabled) {
      refreshDerivedDamageForAllRows({ forceDamage: true, forceAll: true });
    }
  }

  function bindRowToggles() {
    const frameToggle = qs('toggleFrameRows');
    const buttonToggle = qs('toggleButtonsRows');
    const notesToggle = qs('toggleNotesRows');
    const autoInputToggleOn = qs('toggleAutoInputOn');
    const autoInputToggleOff = qs('toggleAutoInputOff');
    const autoInputOverwriteToggleOn = qs('toggleAutoInputOverwriteOn');
    const autoInputOverwriteToggleOff = qs('toggleAutoInputOverwriteOff');
    const modalAutoInputToggleOn = qs('comboDetailsToggleAutoInputOn');
    const modalAutoInputToggleOff = qs('comboDetailsToggleAutoInputOff');
    const modalAutoInputOverwriteToggleOn = qs('comboDetailsToggleAutoInputOverwriteOn');
    const modalAutoInputOverwriteToggleOff = qs('comboDetailsToggleAutoInputOverwriteOff');
    const treeAutoInputToggleOn = qs('treeToggleAutoInputOn');
    const treeAutoInputToggleOff = qs('treeToggleAutoInputOff');
    const treeAutoInputOverwriteToggleOn = qs('treeToggleAutoInputOverwriteOn');
    const treeAutoInputOverwriteToggleOff = qs('treeToggleAutoInputOverwriteOff');
    const allToggle = qs('toggleAllRowsBtn');
    if (!ui.comboView) return;
    if (frameToggle) frameToggle.checked = !!(state.rowVisibility && state.rowVisibility.frame);
    if (buttonToggle) buttonToggle.checked = !!(state.rowVisibility && state.rowVisibility.buttons);
    if (notesToggle) notesToggle.checked = !!(state.rowVisibility && state.rowVisibility.notes);
    updateAutoInputToggleUi(getComboLang());
    const update = () => {
      if (frameToggle) ui.comboView.classList.toggle('hide-frame-meter', !frameToggle.checked);
      if (buttonToggle) ui.comboView.classList.toggle('hide-buttons', !buttonToggle.checked);
      if (notesToggle) ui.comboView.classList.toggle('hide-notes', !notesToggle.checked);
      state.rowVisibility = {
        frame: frameToggle ? !!frameToggle.checked : false,
        buttons: buttonToggle ? !!buttonToggle.checked : true,
        notes: notesToggle ? !!notesToggle.checked : true,
      };
      if (!buttonToggle || buttonToggle.checked) {
        scheduleVisualHydrationOrdered();
      }
      refreshVisibleGroupRowClasses();
      if (isVirtualScrollEnabled()) {
        state.virtual.needsPrefixRebuild = true;
        renderVirtualWindow({ force: true });
      }
      saveUiPrefs();
      updateAllRowsToggleLabel(frameToggle, buttonToggle, notesToggle, allToggle);
    };
    [frameToggle, buttonToggle, notesToggle].forEach((toggle) => {
      if (!toggle) return;
      toggle.addEventListener('change', update);
    });
    if (autoInputToggleOn) {
      autoInputToggleOn.addEventListener('click', () => {
        setAutoInputEnabledGlobal(true);
      });
    }
    if (autoInputToggleOff) {
      autoInputToggleOff.addEventListener('click', () => {
        setAutoInputEnabledGlobal(false);
      });
    }
    if (autoInputOverwriteToggleOn) {
      autoInputOverwriteToggleOn.addEventListener('click', () => {
        setAutoInputOverwriteGlobal(true);
      });
    }
    if (autoInputOverwriteToggleOff) {
      autoInputOverwriteToggleOff.addEventListener('click', () => {
        setAutoInputOverwriteGlobal(false);
      });
    }
    if (modalAutoInputToggleOn) {
      modalAutoInputToggleOn.addEventListener('click', () => {
        setAutoInputEnabledGlobal(true);
      });
    }
    if (modalAutoInputToggleOff) {
      modalAutoInputToggleOff.addEventListener('click', () => {
        setAutoInputEnabledGlobal(false);
      });
    }
    if (modalAutoInputOverwriteToggleOn) {
      modalAutoInputOverwriteToggleOn.addEventListener('click', () => {
        setAutoInputOverwriteGlobal(true);
      });
    }
    if (modalAutoInputOverwriteToggleOff) {
      modalAutoInputOverwriteToggleOff.addEventListener('click', () => {
        setAutoInputOverwriteGlobal(false);
      });
    }
    if (treeAutoInputToggleOn) {
      treeAutoInputToggleOn.addEventListener('click', () => {
        setAutoInputEnabledGlobal(true);
      });
    }
    if (treeAutoInputToggleOff) {
      treeAutoInputToggleOff.addEventListener('click', () => {
        setAutoInputEnabledGlobal(false);
      });
    }
    if (treeAutoInputOverwriteToggleOn) {
      treeAutoInputOverwriteToggleOn.addEventListener('click', () => {
        setAutoInputOverwriteGlobal(true);
      });
    }
    if (treeAutoInputOverwriteToggleOff) {
      treeAutoInputOverwriteToggleOff.addEventListener('click', () => {
        setAutoInputOverwriteGlobal(false);
      });
    }
    if (allToggle) {
      allToggle.addEventListener('click', () => {
        const toggles = [frameToggle, buttonToggle, notesToggle].filter(Boolean);
        const shouldCheck = toggles.some((t) => !t.checked);
        toggles.forEach((t) => {
          t.checked = shouldCheck;
        });
        update();
      });
    }
    update();
  }

  function updateAllRowsToggleLabel(frameToggle, buttonToggle, notesToggle, allToggle, lang) {
    if (!allToggle) return;
    const active = lang || getComboLang();
    const toggles = [frameToggle, buttonToggle, notesToggle].filter(Boolean);
    const anyUnchecked = toggles.some((t) => !t.checked);
    allToggle.textContent = anyUnchecked
      ? (comboT('ui.rows_show_all', active) || '全表示')
      : (comboT('ui.rows_hide_all', active) || '全非表示');
  }

  function isRowVisibleByToggleState(row) {
    if (!row || row.classList.contains('combo-group-empty')) return false;
    if (row.classList.contains('combo-row-frame')) return !!(state.rowVisibility && state.rowVisibility.frame);
    if (row.classList.contains('combo-row-buttons')) return !!(state.rowVisibility && state.rowVisibility.buttons);
    if (row.classList.contains('combo-row-notes')) return !!(state.rowVisibility && state.rowVisibility.notes);
    return true;
  }

  function refreshVisibleGroupRowClasses() {
    if (!state.groups || !state.groups.length) return;
    let visibleGroupIndex = 0;
    state.groups.forEach((group) => {
      if (!group || !Array.isArray(group.rowList)) return;
      group.rowList.forEach((row) => {
        row.classList.remove(
          'combo-row-visible',
          'combo-row-visible-start',
          'combo-row-visible-end',
          'combo-group-visible-even',
          'combo-group-visible-odd',
        );
      });
      const visibleRows = group.rowList.filter((row) => (
        isRowVisibleByToggleState(row)
        && row.style.display !== 'none'
      ));
      if (!visibleRows.length) return;
      const isVisibleEven = visibleGroupIndex % 2 === 0;
      visibleGroupIndex += 1;
      visibleRows.forEach((row, idx) => {
        row.classList.add('combo-row-visible');
        row.classList.add(isVisibleEven ? 'combo-group-visible-even' : 'combo-group-visible-odd');
        if (idx === 0) row.classList.add('combo-row-visible-start');
        if (idx === visibleRows.length - 1) row.classList.add('combo-row-visible-end');
      });
    });
  }

  function normalizeTagRowHeightFromFirstVisible() {
    if (!ui.table) return;
    const root = (ui.table.tBodies && ui.table.tBodies.length) ? ui.table.tBodies[0] : ui.table;
    if (!root || !root.querySelectorAll) return;
    const rows = Array.from(root.querySelectorAll('tr.combo-row-frame')).filter((row) => (
      row && row.style.display !== 'none'
    ));
    if (!rows.length) return;
    ui.table.style.setProperty('--combo-tag-row-height', `${COMBO_TAG_ROW_HEIGHT_PX}px`);
    const baseHeight = COMBO_TAG_ROW_HEIGHT_PX;
    const innerHeight = Math.max(COMBO_TAG_ROW_INNER_MIN_PX, baseHeight - 8);
    rows.forEach((row) => {
      row.style.setProperty('height', `${baseHeight}px`, 'important');
      row.style.setProperty('min-height', `${baseHeight}px`, 'important');
      row.style.setProperty('max-height', `${baseHeight}px`, 'important');
      Array.from(row.cells || []).forEach((td) => {
        td.style.setProperty('height', `${baseHeight}px`, 'important');
        td.style.setProperty('min-height', `${baseHeight}px`, 'important');
        td.style.setProperty('max-height', `${baseHeight}px`, 'important');
        td.style.setProperty('padding-top', '0px', 'important');
        td.style.setProperty('padding-bottom', '0px', 'important');
        td.style.setProperty('vertical-align', 'middle', 'important');
      });
      row.querySelectorAll('p, .combo-tags-wrap, .combo-tags-chips').forEach((el) => {
        el.style.setProperty('min-height', `${innerHeight}px`, 'important');
        el.style.setProperty('height', `${innerHeight}px`, 'important');
        el.style.setProperty('max-height', `${innerHeight}px`, 'important');
      });
    });
  }

  function updateEmptyGroups() {
    if (!state.groups.length) return;
    state.groups.forEach((group) => {
      const comboIndex = Number(group && group.index);
      if (!Number.isFinite(comboIndex) || comboIndex < 0) return;
      const combo = state.combos[comboIndex] || defaultCombo();
      const isEmpty = isComboBlank(combo);
      group.rowList.forEach((row) => {
        row.classList.toggle('combo-group-empty', isEmpty);
      });
    });
    refreshVisibleGroupRowClasses();
  }

  function updateEmptyGroupForRow(rowIndex) {
    const idx = Number(rowIndex);
    if (!Number.isFinite(idx) || idx < 0) return;
    const group = getVisibleGroupForCombo(idx);
    if (!group || !Array.isArray(group.rowList)) return;
    const combo = state.combos[idx] || defaultCombo();
    const isEmpty = isComboBlank(combo);
    group.rowList.forEach((row) => {
      row.classList.toggle('combo-group-empty', isEmpty);
    });
  }

  function bindCrudButtons() {
    const createBtn = qs('comboCreateBtn');
    const duplicateBtn = qs('comboDuplicateBtn');
    const deleteBtn = qs('comboDeleteBtn');
    const dedupeBtn = qs('comboDedupeBtn');
    const restoreBtn = qs('comboRestoreBtn');
    const bind = (el, handler) => {
      if (!el) return;
      el.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        handler();
      });
    };
    bind(createBtn, handleCreateCombo);
    bind(duplicateBtn, handleDuplicateCombo);
    bind(deleteBtn, handleDeleteCombo);
    bind(dedupeBtn, handleDedupeCombos);
    bind(restoreBtn, handleRestoreCombos);
  }

  function getActiveGroupIndex() {
    const rowIndex = Number(state.activeCell && state.activeCell.dataset ? state.activeCell.dataset.row : NaN);
    if (Number.isFinite(rowIndex)) return rowIndex;
    const selected = getPrimarySelectedRowIndex();
    if (Number.isFinite(selected) && selected >= 0) return selected;
    return -1;
  }

  function isComboBlank(combo) {
    if (!combo) return true;
    if (combo._manual) return false;
    const fields = [
      'command',
      'buttons',
      'combo_notes',
      'frame_meter',
      'game_version',
      ...FIELD_ORDER,
    ].filter((field) => field !== 'control_mode');
    return fields.every((field) => {
      const value = String(combo[field] || '').trim();
      if (!value) return true;
      return false;
    });
  }

  function findEmptyGroupIndex() {
    const total = getComboCount();
    for (let i = 0; i < total; i += 1) {
      const combo = state.combos[i];
      if (isComboBlank(combo)) return i;
    }
    return null;
  }

  function appendEmptyGroup() {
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
    const newIndex = state.groups.length;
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

    const targetBody = (ui.table.tBodies && ui.table.tBodies.length)
      ? ui.table.tBodies[0]
      : ui.table;
    clonedRows.forEach((row) => targetBody.appendChild(row));

    const group = {
      index: newIndex,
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

    const isEven = newIndex % 2 === 0;
    clonedRows.forEach((row, rowIdx) => {
      const rowLabel = (row.dataset.rowLabel || fallbackOrder[rowIdx % fallbackOrder.length] || '');
      row.dataset.row = String(newIndex);
      row.dataset.rowLabel = rowLabel || '';
      row.classList.add('combo-group-row');
      row.classList.add(isEven ? 'combo-group-even' : 'combo-group-odd');
      if (rowLabel === 'frame_meter') row.classList.add('combo-group-start', 'combo-row-frame');
      if (rowLabel === 'command') row.classList.add('combo-row-command');
      if (rowLabel === 'buttons') row.classList.add('combo-row-buttons');
      if (rowLabel === 'notes') row.classList.add('combo-row-notes');
      if (rowIdx === clonedRows.length - 1) row.classList.add('combo-group-end');
      if (rowLabel === 'frame_meter') ensureFrameMeterLabelBreak(row, newIndex);
    });

    state.groups.push(group);
    if (newIndex >= state.combos.length) {
      state.combos.push(defaultCombo());
    } else if (!state.combos[newIndex]) {
      state.combos[newIndex] = defaultCombo();
    }

    buildCommandRow(group);
    buildButtonsRow(group);
    buildNotesRow(group);
    buildFrameRow(group);

    return newIndex;
  }

  function ensureEmptyGroupIndex() {
    const existing = findEmptyGroupIndex();
    if (existing != null) return existing;
    if (isVirtualScrollEnabled()) return null;
    return appendEmptyGroup();
  }

  function ensureGroupCount(targetCount) {
    if (isVirtualScrollEnabled()) {
      ensureVirtualPoolSize(getVirtualPoolTarget());
      return;
    }
    const count = Math.max(0, Number(targetCount) || 0);
    while (state.groups.length < count) {
      const idx = appendEmptyGroup();
      if (idx == null) break;
    }
  }

  function trimGroupCount(targetCount) {
    if (isVirtualScrollEnabled()) return;
    const count = Math.max(0, Number(targetCount) || 0);
    while (state.groups.length > count) {
      const group = state.groups.pop();
      if (!group || !Array.isArray(group.rowList)) continue;
      group.rowList.forEach((row) => {
        if (row && row.parentNode) row.parentNode.removeChild(row);
      });
    }
  }

  function preserveTableScrollPosition() {
    const scroll = qs('comboTableScroll');
    if (!scroll) return () => { };
    const top = scroll.scrollTop;
    const left = scroll.scrollLeft;
    return () => {
      scroll.scrollTop = top;
      scroll.scrollLeft = left;
    };
  }

  function insertComboAt(index, comboData, options = {}) {
    if (options && options.skipHistory !== true) pushUndoHistory('insert-combo');
    const insertAt = Math.max(0, Math.min(Number(index) || 0, state.combos.length));
    const scrollToRow = options && options.scrollToRow === true;
    const nextCombo = { ...defaultCombo(), ...(comboData || {}) };
    nextCombo._id = '';
    ensureComboIdentity(nextCombo);

    if (isVirtualScrollEnabled()) {
      state.combos.splice(insertAt, 0, nextCombo);
      if (Array.isArray(state.virtual && state.virtual.rowHeights)) {
        state.virtual.rowHeights.splice(insertAt, 0, Number(state.virtual.avgHeight) || 72);
        state.virtual.needsPrefixRebuild = true;
      }
      persist();
      applyFilters();
      updateLoadMoreControl();
      if (scrollToRow) scrollComboIndexIntoView(insertAt);
      return insertAt;
    }

    // Fast path: appending a row at the end should not re-apply/filter every loaded row.
    // It also avoids forcing a "jump to bottom" hydration when the dataset is large.
    if (insertAt === state.combos.length) {
      state.combos.push(nextCombo);
      persist();
      updateLoadMoreControl();
      if (insertAt < state.groups.length) {
        // Already loaded (rare), just update the row.
        applyStateToTable({ rangeStart: insertAt, rangeEnd: insertAt + 1 });
        updateEmptyGroupForRow(insertAt);
      } else if (insertAt === state.groups.length) {
        // Fully loaded table: append one more group to DOM.
        const appended = appendEmptyGroup();
        if (appended != null) {
          applyStateToTable({
            rangeStart: appended,
            rangeEnd: appended + 1,
            disableWarningRefresh: true,
            skipHeavyVisuals: true,
            skipDerivedCalc: true,
            skipFrameMeterRender: true,
          });
          updateEmptyGroupForRow(appended);
          if (hasActiveComplexComboFilters()) {
            applyFilters();
          } else {
            applyVisibilityForGroupRange(appended, appended + 1);
            queueLoadMoreVisibleClassRefresh();
          }
        }
      }
      if (scrollToRow) {
        if (insertAt < state.groups.length) setSelectedGroup(insertAt, { scroll: true });
        else requestBottomJumpSelection(insertAt);
      }
      return insertAt;
    }

    state.combos.splice(insertAt, 0, nextCombo);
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
    const needsHydrateForSelection = scrollToRow && insertAt >= state.groups.length;
    if (!needsHydrateForSelection) {
      setSelectedGroup(insertAt, { scroll: scrollToRow });
    } else {
      requestBottomJumpSelection(insertAt);
    }
    return insertAt;
  }

  function duplicateComboFromIndex(sourceIndex) {
    const idx = Number(sourceIndex);
    if (!Number.isFinite(idx) || idx < 0 || idx >= state.combos.length) return null;
    const source = state.combos[idx] || defaultCombo();
    const insertAt = Math.min(state.combos.length, idx + 1);
    return insertComboAt(insertAt, { ...source, _manual: true }, { scrollToRow: false });
  }

  function deleteComboAtIndex(index, options = {}) {
    const idx = Number(index);
    if (!Number.isFinite(idx) || idx < 0 || idx >= state.combos.length) return false;
    if (!options || options.skipHistory !== true) pushUndoHistory('delete-combo');
    const restoreScroll = options && options.preserveScroll !== false
      ? preserveTableScrollPosition()
      : () => { };
    state.combos[idx] = defaultCombo();
    if (idx === 0 && shouldUseSampleComboForFirstRow()) {
      setSampleSuppressedForMode(state.combos[idx], state.controlMode, true);
    }
    persist();
    if (isVirtualScrollEnabled()) {
      applyFilters();
      renderVirtualWindow({ force: true });
      setSelectedGroup(idx, { scroll: false });
      restoreScroll();
      if (document.body && document.body.getAttribute('data-view') === 'tree') doRebuildTree();
      return true;
    }
    applyStateToTable({
      rangeStart: idx,
      rangeEnd: idx + 1,
      skipHeavyVisuals: true,
      skipFrameMeterRender: true,
    });
    updateEmptyGroupForRow(idx);
    if (hasActiveComplexComboFilters()) {
      applyFilters();
    } else {
      applyVisibilityForGroupRange(idx, idx + 1);
      queueLoadMoreVisibleClassRefresh();
    }
    setSelectedGroup(idx, { scroll: false });
    restoreScroll();
    if (document.body && document.body.getAttribute('data-view') === 'tree') doRebuildTree();
    return true;
  }

  function normalizeRowIndexes(indexes) {
    const max = isVirtualScrollEnabled() ? getComboCount() : state.groups.length;
    return Array.from(new Set((indexes || [])
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value >= 0 && value < max)))
      .sort((a, b) => a - b);
  }

  function getSelectedRowIndexes(fallbackIndex = null) {
    const fromSet = normalizeRowIndexes(Array.from(state.selectedRows || []));
    if (fromSet.length) return fromSet;
    const idx = fallbackIndex == null ? Number(state.selectedGroup) : Number(fallbackIndex);
    const max = isVirtualScrollEnabled() ? getComboCount() : state.groups.length;
    if (Number.isFinite(idx) && idx >= 0 && idx < max) return [idx];
    return [];
  }

  function refreshSelectedGroupStyles(prevSelected = null, nextSelected = null) {
    const nextSet = nextSelected instanceof Set
      ? nextSelected
      : new Set(getSelectedRowIndexes());
    if (!state.groups || !state.groups.length) return;
    state.groups.forEach((group) => {
      if (!group || !Array.isArray(group.rowList)) return;
      const on = nextSet.has(Number(group.index));
      group.rowList.forEach((row) => {
        row.classList.toggle('selected', on);
      });
    });
  }

  function scrollComboIndexIntoView(comboIndex) {
    const idx = Number(comboIndex);
    if (!Number.isFinite(idx) || idx < 0) return;
    const scroll = qs('comboTableScroll');
    if (!scroll) return;
    if (isVirtualScrollEnabled()) {
      const viewIndex = getViewIndexForCombo(idx);
      if (!Number.isFinite(viewIndex) || viewIndex < 0) return;
      updateVirtualPrefixSums();
      const prefix = state.virtual.prefixSums || [];
      const top = prefix[viewIndex] || 0;
      scroll.scrollTop = Math.max(0, Math.round(top));
      renderVirtualWindow({ force: true });
      return;
    }
    const firstRow = state.groups[idx] && state.groups[idx].rowList[0];
    if (firstRow) {
      const rowStyle = window.getComputedStyle(firstRow);
      if (rowStyle && rowStyle.display === 'none') return;
      const scrollRect = scroll.getBoundingClientRect();
      const rowRect = firstRow.getBoundingClientRect();
      const offset = scrollRect && rowRect && scrollRect.height > 0
        ? (rowRect.top - scrollRect.top + scroll.scrollTop - 6)
        : (firstRow.offsetTop - 6);
      scroll.scrollTop = offset > 0 ? Math.round(offset) : 0;
    }
  }

  function setSelectedRows(indexes, options = {}) {
    if (!state.groups.length && !isVirtualScrollEnabled()) return;
    const perfStart = (PERF_ENABLED && typeof performance !== 'undefined')
      ? performance.now()
      : 0;
    const prevSelected = new Set(getSelectedRowIndexes());
    const prevActive = Number(state.selectedGroup);
    const normalized = normalizeRowIndexes(indexes);
    const activeIndex = Number(options.activeIndex);
    const hasActive = Number.isFinite(activeIndex) && normalized.includes(activeIndex);
    const nextActive = hasActive
      ? activeIndex
      : (normalized.length ? normalized[normalized.length - 1] : -1);
    const sameSelection = (
      normalized.length === prevSelected.size
      && normalized.every((idx) => prevSelected.has(idx))
      && prevActive === nextActive
    );
    if (sameSelection) return;
    if (state.rowContextMenu && state.rowContextMenu.open && !normalized.includes(state.rowContextMenu.rowIndex)) {
      closeRowContextMenu();
    }
    state.selectedRows = new Set(normalized);
    state.selectedGroup = nextActive;
    if (normalized.length) {
      state.rowSelectAnchor = Number.isFinite(Number(options.anchorIndex))
        ? Number(options.anchorIndex)
        : nextActive;
    } else {
      state.rowSelectAnchor = -1;
    }
    if (!state.groups.length && !isVirtualScrollEnabled()) return;
    updateComboGameVersionInfo(getComboLang());
    refreshSelectedGroupStyles(prevSelected, state.selectedRows);
    syncTreeSelectionHighlight();
    if (nextActive >= 0 && !(state.rowVisibility && state.rowVisibility.frame === false)) {
      const group = getVisibleGroupForCombo(nextActive);
      const combo = state.combos[nextActive];
      if (group && combo) {
        const buttonsInput = group.inputs && group.inputs.buttons ? group.inputs.buttons : null;
        if (buttonsInput) renderButtonsInput(buttonsInput, combo.buttons || '');
        scheduleActiveFrameMeterRender(nextActive);
      }
    }
    const shouldScroll = options && Object.prototype.hasOwnProperty.call(options, 'scroll')
      ? Boolean(options.scroll)
      : true;
    if (nextActive < 0 || !shouldScroll) return;
    scrollComboIndexIntoView(nextActive);
    logSlowPath('set-selected-rows', perfStart, 20, `(groups=${state.groups.length}, selected=${normalized.length})`);
  }

  function setSelectedGroup(index, options = {}) {
    const idx = Number(index);
    if (!Number.isFinite(idx) || idx < 0) {
      setSelectedRows([], options);
      return;
    }
    setSelectedRows([idx], { ...options, activeIndex: idx, anchorIndex: idx });
  }

  function handleRowSelectionRequest(index, ev, options = {}) {
    const idx = Number(index);
    const max = isVirtualScrollEnabled() ? getComboCount() : state.groups.length;
    if (!Number.isFinite(idx) || idx < 0 || idx >= max) return;
    const keepScroll = options && options.scroll === false ? false : true;
    const shift = !!(ev && ev.shiftKey);
    const toggle = !!(ev && (ev.ctrlKey || ev.metaKey));
    if (shift && state.rowSelectAnchor >= 0) {
      const start = Math.min(state.rowSelectAnchor, idx);
      const end = Math.max(state.rowSelectAnchor, idx);
      const range = [];
      for (let i = start; i <= end; i += 1) range.push(i);
      setSelectedRows(range, { scroll: keepScroll, activeIndex: idx, anchorIndex: state.rowSelectAnchor });
      return;
    }
    if (toggle) {
      const next = new Set(getSelectedRowIndexes());
      if (next.has(idx) && next.size > 1) next.delete(idx);
      else next.add(idx);
      setSelectedRows(Array.from(next), { scroll: false, activeIndex: idx, anchorIndex: idx });
      return;
    }
    setSelectedGroup(idx, { scroll: keepScroll });
  }

  function handleCreateCombo() {
    const newIndex = insertComboAt(state.combos.length, { _manual: true }, { scrollToRow: true });
    if (newIndex == null) {
      window.alert(comboMsg('no_empty_rows'));
    }
  }

  function handleDuplicateCombo() {
    const sourceIndex = getActiveGroupIndex();
    const inserted = duplicateComboFromIndex(sourceIndex);
    if (inserted == null) {
      window.alert(comboMsg('no_empty_rows'));
    }
  }

  function ensureRowActionConfirmModal() {
    let modal = qs('comboRowActionConfirmModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'comboRowActionConfirmModal';
    modal.className = 'combo-keymap-modal hidden';
    modal.innerHTML = `
      <div class="combo-keymap-content combo-row-action-confirm-content">
        <header>
          <h3 id="comboRowActionConfirmTitle">Confirm</h3>
          <button type="button" class="close" data-action="close" aria-label="close">&times;</button>
        </header>
        <div class="combo-keymap-body">
          <p id="comboRowActionConfirmMessage" class="combo-import-target-desc"></p>
        </div>
        <div class="combo-keymap-actions">
          <button type="button" data-action="cancel">Cancel</button>
          <button type="button" data-action="confirm">OK</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener('click', (ev) => {
      const actionEl = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
      if (!actionEl) {
        if (ev.target === modal) closeRowActionConfirmModal(false);
        return;
      }
      const action = String(actionEl.dataset.action || '');
      if (action === 'confirm') {
        closeRowActionConfirmModal(true);
        return;
      }
      closeRowActionConfirmModal(false);
    });
    modal.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeRowActionConfirmModal(false);
        return;
      }
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        ev.preventDefault();
        closeRowActionConfirmModal(true);
      }
    });
    return modal;
  }

  function closeRowActionConfirmModal(confirmed) {
    const modal = qs('comboRowActionConfirmModal');
    if (!modal) return;
    modal.classList.add('hidden');
    const resolve = modal._resolve;
    modal._resolve = null;
    if (typeof resolve === 'function') resolve(!!confirmed);
  }

  function openRowActionConfirmModal(options = {}) {
    const modal = ensureRowActionConfirmModal();
    if (typeof modal._resolve === 'function') {
      const prevResolve = modal._resolve;
      modal._resolve = null;
      prevResolve(false);
    }
    const lang = getComboLang();
    const title = comboT(`ui.${options.titleKey || 'context_delete_rows'}`, lang)
      || comboT('ui.context_delete_rows', lang)
      || 'Delete Rows';
    const message = String(options.message || '');
    const cancelText = comboT('ui.cancel', lang) || 'Cancel';
    const confirmText = comboT(`ui.${options.confirmLabelKey || 'delete'}`, lang)
      || comboT('ui.delete', lang)
      || 'Delete';
    const titleEl = modal.querySelector('#comboRowActionConfirmTitle');
    const messageEl = modal.querySelector('#comboRowActionConfirmMessage');
    const cancelBtn = modal.querySelector('[data-action="cancel"]');
    const confirmBtn = modal.querySelector('[data-action="confirm"]');
    if (titleEl) titleEl.textContent = title;
    if (messageEl) messageEl.textContent = message;
    if (cancelBtn) cancelBtn.textContent = cancelText;
    if (confirmBtn) confirmBtn.textContent = confirmText;
    modal.classList.remove('hidden');
    if (confirmBtn && typeof confirmBtn.focus === 'function') {
      confirmBtn.focus({ preventScroll: true });
    }
    return new Promise((resolve) => {
      modal._resolve = resolve;
    });
  }

  async function handleDeleteCombo() {
    const rows = getSelectedRowIndexes();
    if (rows.length > 1) {
      const ok = await openRowActionConfirmModal({
        titleKey: 'context_delete_rows',
        message: comboMsg('context_delete_rows_confirm', { count: rows.length }),
        confirmLabelKey: 'context_delete_rows',
      });
      if (ok) clearRowsByIndexes(rows);
      return;
    }
    let targetIndex = getPrimarySelectedRowIndex();
    if (!Number.isFinite(targetIndex) || targetIndex < 0) {
      targetIndex = getActiveGroupIndex();
    }
    if (!Number.isFinite(targetIndex) || targetIndex < 0) return;
    deleteComboAtIndex(targetIndex, { preserveScroll: true });
  }

  function insertRowsAfterIndexes(indexes) {
    const selected = normalizeRowIndexes(indexes);
    const count = selected.length || 1;
    pushUndoHistory('insert-rows');
    const insertAt = selected.length ? selected[selected.length - 1] + 1 : state.combos.length;
    const rows = [];
    for (let i = 0; i < count; i += 1) {
      const combo = { ...defaultCombo(), _manual: true };
      ensureComboIdentity(combo);
      rows.push(combo);
    }
    state.combos.splice(insertAt, 0, ...rows);
    if (isVirtualScrollEnabled()) {
      const fill = Number(state.virtual.avgHeight) || 72;
      if (!Array.isArray(state.virtual.rowHeights)) state.virtual.rowHeights = [];
      const inserts = Array.from({ length: count }, () => fill);
      state.virtual.rowHeights.splice(insertAt, 0, ...inserts);
      state.virtual.needsPrefixRebuild = true;
    }
    resetRenderLimitForCurrentData();
    const renderTarget = getRenderTargetCount();
    trimGroupCount(renderTarget);
    ensureGroupCount(renderTarget);
    if (!isVirtualScrollEnabled()) {
      while (state.combos.length < state.groups.length) {
        state.combos.push(defaultCombo());
      }
    }
    persist();
    applyStateToTable();
    updateEmptyGroups();
    applyFilters();
    updateLoadMoreControl();
    const nextSelection = [];
    for (let i = 0; i < count; i += 1) nextSelection.push(insertAt + i);
    setSelectedRows(nextSelection, { scroll: true, activeIndex: insertAt + count - 1, anchorIndex: insertAt });
    return true;
  }

  function deleteRowsByIndexes(indexes) {
    const selected = normalizeRowIndexes(indexes);
    if (!selected.length) return false;
    pushUndoHistory('delete-rows');
    const restoreScroll = preserveTableScrollPosition();
    for (let i = selected.length - 1; i >= 0; i -= 1) {
      const idx = selected[i];
      if (idx >= 0 && idx < state.combos.length) {
        state.combos.splice(idx, 1);
      }
    }
    if (isVirtualScrollEnabled() && Array.isArray(state.virtual.rowHeights)) {
      for (let i = selected.length - 1; i >= 0; i -= 1) {
        const idx = selected[i];
        if (idx >= 0 && idx < state.virtual.rowHeights.length) {
          state.virtual.rowHeights.splice(idx, 1);
        }
      }
      state.virtual.needsPrefixRebuild = true;
    }
    if (!state.combos.length) {
      state.combos.push(defaultCombo());
      if (isVirtualScrollEnabled()) {
        const fill = Number(state.virtual.avgHeight) || 72;
        if (!Array.isArray(state.virtual.rowHeights)) state.virtual.rowHeights = [];
        if (!state.virtual.rowHeights.length) state.virtual.rowHeights.push(fill);
        state.virtual.needsPrefixRebuild = true;
      }
    }
    resetRenderLimitForCurrentData();
    const renderTarget = getRenderTargetCount();
    trimGroupCount(renderTarget);
    ensureGroupCount(renderTarget);
    if (!isVirtualScrollEnabled()) {
      while (state.combos.length < state.groups.length) {
        state.combos.push(defaultCombo());
      }
    }
    persist();
    applyStateToTable();
    updateEmptyGroups();
    applyFilters();
    updateLoadMoreControl();
    const nextIndex = Math.max(0, Math.min(selected[0], state.combos.length - 1));
    setSelectedGroup(nextIndex, { scroll: false });
    restoreScroll();
    return true;
  }

  function clearRowsByIndexes(indexes) {
    const selected = normalizeRowIndexes(indexes);
    if (!selected.length) return false;
    pushUndoHistory('clear-rows');
    const restoreScroll = preserveTableScrollPosition();
    selected.forEach((idx) => {
      if (idx >= 0 && idx < state.combos.length) {
        state.combos[idx] = defaultCombo();
        if (idx === 0 && shouldUseSampleComboForFirstRow()) {
          setSampleSuppressedForMode(state.combos[idx], state.controlMode, true);
        }
      }
    });
    persist();
    applyStateToTable();
    updateEmptyGroups();
    applyFilters();
    setSelectedRows(selected, { scroll: false, activeIndex: selected[selected.length - 1] });
    restoreScroll();
    return true;
  }

  function isEditableTargetElement(target) {
    if (!target || !(target instanceof Element)) return false;
    if (target.closest('input, textarea, select')) return true;
    if (target.closest('[contenteditable="true"], [contenteditable=""], .cmd-input')) return true;
    return false;
  }

  function isComboModalOpen() {
    return !!document.querySelector('.combo-keymap-modal:not(.hidden)');
  }

  function getPrimarySelectedRowIndex() {
    const selected = getSelectedRowIndexes();
    if (!selected.length) return -1;
    const active = Number(state.selectedGroup);
    if (Number.isFinite(active) && selected.includes(active)) return active;
    return selected[0];
  }

  function cloneComboForClipboard(combo) {
    const base = { ...defaultCombo(), ...(combo || {}) };
    const cloned = cloneCombosForHistory([base])[0] || base;
    cloned._id = '';
    return cloned;
  }

  function copySelectedCombo(options = {}) {
    const rows = getSelectedRowIndexes();
    if (!rows.length) return false;
    const validRows = rows.filter((idx) => idx >= 0 && idx < state.combos.length);
    if (!validRows.length) return false;
    const combos = validRows.map((idx) => cloneComboForClipboard(state.combos[idx] || defaultCombo()));
    state.comboClipboard = {
      combos,
      cut: options && options.cut === true,
      sourceIndexes: validRows.slice(),
      slug: state.currentCharacter || getCharacterSlugFromUi(),
      copiedAt: Date.now(),
    };
    return true;
  }

  function cutSelectedCombo() {
    const rows = getSelectedRowIndexes();
    if (!rows.length) return false;
    if (!copySelectedCombo({ cut: true })) return false;
    return clearRowsByIndexes(rows);
  }

  function pasteComboClipboardToSelection() {
    const clip = state.comboClipboard;
    const clipCombos = Array.isArray(clip && clip.combos) ? clip.combos : [];
    if (!clipCombos.length) return false;
    const rows = getSelectedRowIndexes();
    if (!rows.length) return false;
    const targetRows = rows.slice().sort((a, b) => a - b);
    const pasteRows = (() => {
      if (targetRows.length === 1 && clipCombos.length > 1) {
        const start = targetRows[0];
        const out = [];
        for (let i = 0; i < clipCombos.length; i += 1) {
          out.push(start + i);
        }
        return out;
      }
      return targetRows;
    })();
    const maxRow = pasteRows.length ? pasteRows[pasteRows.length - 1] : -1;
    while (maxRow >= state.combos.length) {
      state.combos.push(defaultCombo());
    }
    pushUndoHistory('paste-combo');
    pasteRows.forEach((row, idx) => {
      if (row < 0 || row >= state.combos.length) return;
      const source = clipCombos[idx % clipCombos.length];
      const next = cloneComboForClipboard(source);
      ensureComboIdentity(next);
      state.combos[row] = next;
      syncDerivedComboFields(state.combos[row]);
    });
    resetRenderLimitForCurrentData();
    const renderTarget = getRenderTargetCount();
    trimGroupCount(renderTarget);
    ensureGroupCount(renderTarget);
    if (!isVirtualScrollEnabled()) {
      while (state.combos.length < state.groups.length) {
        state.combos.push(defaultCombo());
      }
    }
    persist();
    applyStateToTable();
    updateEmptyGroups();
    applyFilters();
    setSelectedRows(pasteRows, {
      scroll: false,
      activeIndex: pasteRows[pasteRows.length - 1],
      anchorIndex: pasteRows[pasteRows.length - 1],
    });
    if (clip.cut) state.comboClipboard = null;
    return true;
  }

  function insertClipboardCombosBelowSelection() {
    const clip = state.comboClipboard;
    const clipCombos = Array.isArray(clip && clip.combos) ? clip.combos : [];
    if (!clipCombos.length) return false;
    const rows = getSelectedRowIndexes();
    if (!rows.length) return false;
    const active = Number(state.selectedGroup);
    const anchor = Number.isFinite(active) && rows.includes(active)
      ? active
      : rows[rows.length - 1];
    const insertAt = Math.max(0, Math.min(state.combos.length, anchor + 1));
    const insertItems = clipCombos.map((source) => {
      const next = cloneComboForClipboard(source);
      ensureComboIdentity(next);
      syncDerivedComboFields(next);
      return next;
    });
    if (!insertItems.length) return false;
    pushUndoHistory('insert-copied-below');
    state.combos.splice(insertAt, 0, ...insertItems);
    if (isVirtualScrollEnabled()) {
      const fill = Number(state.virtual.avgHeight) || 72;
      if (!Array.isArray(state.virtual.rowHeights)) state.virtual.rowHeights = [];
      const inserts = Array.from({ length: insertItems.length }, () => fill);
      state.virtual.rowHeights.splice(insertAt, 0, ...inserts);
      state.virtual.needsPrefixRebuild = true;
    }
    resetRenderLimitForCurrentData();
    const renderTarget = getRenderTargetCount();
    trimGroupCount(renderTarget);
    ensureGroupCount(renderTarget);
    if (!isVirtualScrollEnabled()) {
      while (state.combos.length < state.groups.length) {
        state.combos.push(defaultCombo());
      }
    }
    persist();
    applyStateToTable();
    updateEmptyGroups();
    applyFilters();
    updateLoadMoreControl();
    const selection = Array.from({ length: insertItems.length }, (_, i) => insertAt + i);
    setSelectedRows(selection, {
      scroll: false,
      activeIndex: selection[selection.length - 1],
      anchorIndex: selection[selection.length - 1],
    });
    if (clip.cut) state.comboClipboard = null;
    return true;
  }

  function deleteSelectedComboRows() {
    const rows = getSelectedRowIndexes();
    if (!rows.length) return false;
    if (rows.length === 1) return deleteComboAtIndex(rows[0], { preserveScroll: true });
    return clearRowsByIndexes(rows);
  }

  function toggleAutoLockForSelectedRows() {
    const rows = getSelectedRowIndexes();
    if (!rows.length) return false;
    const allLocked = rows.every((row) => {
      const combo = state.combos[row];
      if (!combo) return false;
      return AUTO_LOCK_FIELD_KEYS.every((field) => isComboFieldLocked(combo, field));
    });
    return setAllAutoLocksForRows(rows, !allLocked);
  }

  function openSimpleSearch() {
    if (!ui.search) return;
    const panel = qs('comboFilterPanel');
    if (panel && !panel.classList.contains('hidden')) {
      panel.classList.add('hidden');
      const wrapper = qs('comboAdvancedFilters');
      if (wrapper) wrapper.removeAttribute('open');
    }
    ui.search.focus({ preventScroll: true });
    if (typeof ui.search.select === 'function') ui.search.select();
  }

  function replaceAllInScope(findText, replaceText, scope) {
    const needle = String(findText || '');
    if (!needle) return 0;
    const replacement = String(replaceText || '');
    const selectedRows = getSelectedRowIndexes();
    const targets = scope === 'selected' && selectedRows.length
      ? selectedRows
      : Array.from({ length: state.combos.length }, (_, i) => i);
    const hitRows = targets.filter((row) => {
      if (row < 0 || row >= state.combos.length) return false;
      const combo = state.combos[row] || defaultCombo();
      return String(combo.command || '').includes(needle);
    });
    if (!hitRows.length) return 0;
    pushUndoHistory('replace');
    let changed = 0;
    hitRows.forEach((row) => {
      if (row < 0 || row >= state.combos.length) return;
      const combo = state.combos[row] || defaultCombo();
      const current = String(combo.command || '');
      if (!current.includes(needle)) return;
      const nextRaw = current.split(needle).join(replacement);
      const normalized = normalizeCommandForStorage(nextRaw).canonical;
      if (normalized === current) return;
      combo.command = normalized;
      syncCommandButtons(row, 'command');
      syncDerivedComboFields(combo);
      changed += 1;
    });
    if (!changed) return 0;
    persist();
    applyStateToTable();
    updateEmptyGroups();
    applyFilters();
    return changed;
  }

  function openReplaceWindow() {
    let modal = qs('comboReplaceModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'comboReplaceModal';
      modal.className = 'combo-keymap-modal hidden';
      modal.innerHTML = `
        <div class="combo-keymap-content combo-replace-content">
          <header>
            <h3 data-replace-label="replace_title">Replace</h3>
            <button type="button" class="close" data-action="close" aria-label="close">&times;</button>
          </header>
          <div class="combo-keymap-body">
            <label class="combo-keymap-item">
              <span data-replace-label="replace_find">Find</span>
              <input id="comboReplaceFind" type="text" autocomplete="off" />
            </label>
            <label class="combo-keymap-item">
              <span data-replace-label="replace_with">Replace with</span>
              <input id="comboReplaceWith" type="text" autocomplete="off" />
            </label>
            <label class="combo-keymap-item">
              <span data-replace-label="replace_scope">Scope</span>
              <select id="comboReplaceScope">
                <option value="selected" data-replace-label="replace_scope_selected">Selected rows</option>
                <option value="all" data-replace-label="replace_scope_all">All combos</option>
              </select>
            </label>
          </div>
          <div class="combo-keymap-actions">
            <button type="button" data-action="to-advanced" data-replace-label="replace_to_advanced">Advanced Search</button>
            <button type="button" data-action="apply" data-replace-label="replace_apply">Replace</button>
            <button type="button" data-action="close" data-replace-label="replace_close">Close</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
      modal.addEventListener('click', (ev) => {
        const actionEl = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
        if (!actionEl) {
          if (ev.target === modal) modal.classList.add('hidden');
          return;
        }
        const action = String(actionEl.dataset.action || '');
        if (action === 'close') {
          modal.classList.add('hidden');
          return;
        }
        if (action === 'to-advanced') {
          modal.classList.add('hidden');
          const details = qs('comboAdvancedFilters');
          if (details) details.setAttribute('open', 'open');
          const panel = qs('comboFilterPanel');
          if (panel) panel.classList.remove('hidden');
          return;
        }
        if (action === 'apply') {
          const findInput = modal.querySelector('#comboReplaceFind');
          const replaceInput = modal.querySelector('#comboReplaceWith');
          const scopeSelect = modal.querySelector('#comboReplaceScope');
          const findValue = findInput ? String(findInput.value || '') : '';
          const replaceValue = replaceInput ? String(replaceInput.value || '') : '';
          const scopeValue = scopeSelect ? String(scopeSelect.value || 'selected') : 'selected';
          if (!findValue) return;
          replaceAllInScope(findValue, replaceValue, scopeValue);
        }
      });
      modal.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          modal.classList.add('hidden');
          return;
        }
        if (ev.key === 'Enter' && !ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
          ev.preventDefault();
          const applyBtn = modal.querySelector('[data-action="apply"]');
          if (applyBtn) applyBtn.click();
        }
      });
    }
    const lang = getComboLang();
    modal.querySelectorAll('[data-replace-label]').forEach((el) => {
      const key = String(el.dataset.replaceLabel || '');
      const text = comboT(`ui.${key}`, lang) || el.textContent || key;
      if (el.tagName === 'OPTION' || el.tagName === 'BUTTON' || el.tagName === 'SPAN' || el.tagName === 'H3') {
        el.textContent = text;
      }
    });
    const scopeSelect = modal.querySelector('#comboReplaceScope');
    if (scopeSelect) {
      scopeSelect.value = getSelectedRowIndexes().length ? 'selected' : 'all';
    }
    modal.classList.remove('hidden');
    const findInput = modal.querySelector('#comboReplaceFind');
    if (findInput) {
      findInput.focus({ preventScroll: true });
      if (typeof findInput.select === 'function') findInput.select();
    }
  }

  function handleComboGlobalShortcuts(ev) {
    if (ev.defaultPrevented) return;
    if (!ui.comboView || !document.body.contains(ui.comboView)) return;
    const key = String(ev.key || '');
    const ctrlOrMeta = !!(ev.ctrlKey || ev.metaKey);
    const editable = isEditableTargetElement(ev.target);
    if (isComboModalOpen()) return;
    if (state.rowContextMenu && state.rowContextMenu.open) return;
    if (state.headerContextMenu && state.headerContextMenu.open) return;

    if (ctrlOrMeta) {
      const lower = key.toLowerCase();
      if (lower === 'f') {
        ev.preventDefault();
        openSimpleSearch();
        return;
      }
      if (lower === 'h') {
        ev.preventDefault();
        openReplaceWindow();
        return;
      }
      if (lower === 'n') {
        ev.preventDefault();
        if (!editable) handleCreateCombo();
        return;
      }
      if (key === '+' || (ev.code === 'Equal' && ev.shiftKey) || ev.code === 'NumpadAdd') {
        ev.preventDefault();
        if (!editable) insertClipboardCombosBelowSelection();
        return;
      }
      if (editable) return;
      if (lower === 'c') {
        if (copySelectedCombo()) ev.preventDefault();
        return;
      }
      if (lower === 'x') {
        if (cutSelectedCombo()) ev.preventDefault();
        return;
      }
      if (lower === 'v') {
        if (pasteComboClipboardToSelection()) ev.preventDefault();
        return;
      }
      if (lower === 'z' && !ev.shiftKey) {
        if (undoComboHistory()) ev.preventDefault();
        return;
      }
      if (lower === 'y' || (lower === 'z' && ev.shiftKey)) {
        if (redoComboHistory()) ev.preventDefault();
        return;
      }
      if (lower === 'l') {
        ev.preventDefault();
        toggleAutoLockForSelectedRows();
      }
      return;
    }

    if (!editable && key === 'Delete') {
      if (deleteSelectedComboRows()) {
        ev.preventDefault();
      }
    }
  }

  function getRowContextMenuCombo(groupIndex) {
    if (!Number.isFinite(groupIndex) || groupIndex < 0 || groupIndex >= state.combos.length) return null;
    const combo = state.combos[groupIndex] || null;
    if (!combo) return null;
    ensureComboIdentity(combo);
    return combo;
  }

  function getRowContextTargetRow(groupIndex, preferredRow = null) {
    if (preferredRow && preferredRow.classList && preferredRow.classList.contains('combo-group-row')) {
      return preferredRow;
    }
    const group = getVisibleGroupForCombo(groupIndex);
    if (!group || !Array.isArray(group.rowList) || !group.rowList.length) return null;
    return group.rowList.find((row) => row.classList.contains('combo-row-command'))
      || group.rowList[0]
      || null;
  }

  function copyTextToClipboard(text) {
    const value = String(text || '');
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(value);
    }
    return new Promise((resolve, reject) => {
      try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.setAttribute('readonly', 'true');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        if (ok) resolve();
        else reject(new Error('copy-failed'));
      } catch (err) {
        reject(err);
      }
    });
  }

  let frameMeterDetailsModalBound = false;
  let frameMeterOverlayHomeParent = null;
  let frameMeterOverlayHomeNextSibling = null;
  let comboDetailsOpenTreeBtnHomeParent = null;
  let comboDetailsOpenTreeBtnHomeNextSibling = null;

  function bindFrameMeterModalButton(id, fn) {
    const btn = qs(id);
    if (!btn || btn.dataset.bound === '1') return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', fn);
  }

  function openComboTreeFromDetailsModal() {
    if (!(document.body && document.body.dataset.view === 'tree')) {
      const next = (state.frameMeterModal && Number.isFinite(state.frameMeterModal.rowIndex))
        ? Number(state.frameMeterModal.rowIndex)
        : Number(state.selection.activeGroup);
      if (Number.isFinite(next)) {
        const safeIndex = Math.max(0, Math.min(state.combos.length - 1, next));
        setTreeDetailSelectedCombo(safeIndex);
      }
    }
    if (typeof window.setMainView === 'function') window.setMainView('tree');
  }

  function isFrameMeterDetailsModalOpen() {
    const overlay = qs('frameMeterOverlay');
    return !!(overlay && !overlay.classList.contains('hidden'));
  }

  function dockFrameMeterOverlayToTreePane() {
    const overlay = qs('frameMeterOverlay');
    const host = qs('treeDetailModalHost');
    if (!overlay || !host) return false;
    if (!frameMeterOverlayHomeParent) {
      frameMeterOverlayHomeParent = overlay.parentElement;
      frameMeterOverlayHomeNextSibling = overlay.nextSibling;
    }
    if (overlay.parentElement !== host) host.appendChild(overlay);
    // Keep the button in DOM; tree-docked view hides it via CSS only.
    const treeBtn = qs('comboDetailsOpenTreeBtn');
    if (treeBtn && !comboDetailsOpenTreeBtnHomeParent) {
      comboDetailsOpenTreeBtnHomeParent = treeBtn.parentElement;
      comboDetailsOpenTreeBtnHomeNextSibling = treeBtn.nextSibling;
    }
    overlay.classList.add('tree-docked');
    overlay.classList.remove('hidden');
    overlay.setAttribute('aria-hidden', 'false');
    host.style.display = 'flex';
    return true;
  }

  function undockFrameMeterOverlayFromTreePane() {
    const overlay = qs('frameMeterOverlay');
    if (!overlay) return;
    const host = qs('treeDetailModalHost');
    if (host) host.style.display = 'none';
    if (overlay.classList.contains('tree-docked')) overlay.classList.remove('tree-docked');
    if (frameMeterOverlayHomeParent && overlay.parentElement !== frameMeterOverlayHomeParent) {
      if (frameMeterOverlayHomeNextSibling && frameMeterOverlayHomeNextSibling.parentElement === frameMeterOverlayHomeParent) {
        frameMeterOverlayHomeParent.insertBefore(overlay, frameMeterOverlayHomeNextSibling);
      } else {
        frameMeterOverlayHomeParent.appendChild(overlay);
      }
    } else if (overlay.parentElement === host && document.body) {
      // Fallback: ensure standalone modal is never left inside the tree pane host.
      document.body.appendChild(overlay);
    }
    let treeBtn = qs('comboDetailsOpenTreeBtn');
    if (!treeBtn && comboDetailsOpenTreeBtnHomeParent) {
      const insertBeforeNode = (
        comboDetailsOpenTreeBtnHomeNextSibling
        && comboDetailsOpenTreeBtnHomeNextSibling.parentElement === comboDetailsOpenTreeBtnHomeParent
      ) ? comboDetailsOpenTreeBtnHomeNextSibling : null;
      const restoredBtn = document.createElement('button');
      restoredBtn.type = 'button';
      restoredBtn.id = 'comboDetailsOpenTreeBtn';
      restoredBtn.className = 'header-help-btn combo-details-open-tree-btn';
      restoredBtn.setAttribute('data-combo-details-label', 'open_tree');
      restoredBtn.textContent = 'Combo Tree';
      if (insertBeforeNode) comboDetailsOpenTreeBtnHomeParent.insertBefore(restoredBtn, insertBeforeNode);
      else comboDetailsOpenTreeBtnHomeParent.appendChild(restoredBtn);
      bindFrameMeterModalButton('comboDetailsOpenTreeBtn', openComboTreeFromDetailsModal);
      if (typeof refreshComboDetailsLabels === 'function') refreshComboDetailsLabels();
      treeBtn = restoredBtn;
    }
    // Safety net: if the saved parent pointer is unavailable, rebuild into the default action slot.
    if (!treeBtn) {
      const actionsTree = document.querySelector('#frameMeterOverlay .combo-details-actions-tree');
      if (actionsTree) {
        const rebuiltBtn = document.createElement('button');
        rebuiltBtn.type = 'button';
        rebuiltBtn.id = 'comboDetailsOpenTreeBtn';
        rebuiltBtn.className = 'header-help-btn combo-details-open-tree-btn';
        rebuiltBtn.setAttribute('data-combo-details-label', 'open_tree');
        rebuiltBtn.textContent = 'Combo Tree';
        actionsTree.appendChild(rebuiltBtn);
        bindFrameMeterModalButton('comboDetailsOpenTreeBtn', openComboTreeFromDetailsModal);
        if (typeof refreshComboDetailsLabels === 'function') refreshComboDetailsLabels();
      }
    }
  }

  function closeFrameMeterDetailsModal(options = {}) {
    undockFrameMeterOverlayFromTreePane();
    const overlay = qs('frameMeterOverlay');
    if (overlay) {
      overlay.classList.add('hidden');
      overlay.setAttribute('aria-hidden', 'true');
    }
    const restoreFocus = options && options.restoreFocus !== false;
    const focusTarget = state.frameMeterModal.returnFocusEl;
    state.frameMeterModal.open = false;
    state.frameMeterModal.rowIndex = -1;
    state.frameMeterModal.returnFocusEl = null;
    state.frameMeterModal.forceStandalone = false;
    state.frameMeterModal.renderAsTreeDocked = false;
    state.frameMeterModal.restoreTreeDockedOnClose = false;
    state.frameMeterModal.treeDockedRowIndex = -1;
    if (restoreFocus && focusTarget && typeof focusTarget.focus === 'function') {
      focusTarget.focus({ preventScroll: true });
    }
  }

  function bindFrameMeterDetailsModal() {
    if (frameMeterDetailsModalBound) return;
    frameMeterDetailsModalBound = true;
    const overlay = qs('frameMeterOverlay');
    if (!overlay) return;

    const backdrop = overlay.querySelector('.modal-backdrop');
    if (backdrop && backdrop.dataset.bound !== '1') {
      backdrop.dataset.bound = '1';
      backdrop.addEventListener('click', () => closeFrameMeterDetailsModal({ restoreFocus: true }));
    }
    window.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape') return;
      if (!isFrameMeterDetailsModalOpen()) return;
      ev.preventDefault();
      ev.stopPropagation();
      closeFrameMeterDetailsModal({ restoreFocus: true });
    }, true);

    if (overlay.dataset.boundInputs !== '1') {
      overlay.dataset.boundInputs = '1';
      overlay.addEventListener('input', handleInputChange);
      overlay.addEventListener('change', handleInputChange);
    }
    if (overlay.dataset.boundTags !== '1') {
      overlay.dataset.boundTags = '1';
      overlay.addEventListener('click', (ev) => {
        const btn = ev.target && ev.target.closest ? ev.target.closest('.combo-tag-chip-del[data-tag]') : null;
        if (!btn) return;
        const tagValue = String(btn.dataset.tag || '').trim();
        const row = Number(state.frameMeterModal && state.frameMeterModal.open ? state.frameMeterModal.rowIndex : -1);
        if (!tagValue || !Number.isFinite(row) || row < 0 || row >= state.combos.length) return;
        const combo = state.combos[row];
        if (!combo || typeof combo !== 'object') return;
        const current = new Set(parseMultiValue(String(combo.tags || '')));
        if (!current.has(tagValue)) return;
        current.delete(tagValue);
        if (isCatalogAutoTag(tagValue)) noteTagSuppressed(combo, tagValue);
        combo.tags = Array.from(current).join(', ');
        setComboFieldSource(combo, 'tags', 'user');
        const group = getVisibleGroupForCombo(row);
        const input = group && group.inputs ? group.inputs.tags : null;
        if (input && input.classList && input.classList.contains('multi-input')) {
          input.dataset.rawValue = combo.tags;
          input.value = combo.tags;
        }
        syncTagsChipsForRow(row);
        persist();
        scheduleTopTagRefresh();
        renderComboDetailsModal(row);
        ev.preventDefault();
        ev.stopPropagation();
      });
    }

    const cmdEdit = qs('comboDetailsCommandEdit');
    const buttonsWrap = qs('comboDetailsButtonsIcons');
    const getSelectionOffsets = (root) => {
      if (!root || document.activeElement !== root) return null;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount < 1) return null;
      const range = sel.getRangeAt(0);
      if (!range) return null;
      if (!(root.contains(range.startContainer) && root.contains(range.endContainer))) return null;
      const preStart = range.cloneRange();
      preStart.selectNodeContents(root);
      preStart.setEnd(range.startContainer, range.startOffset);
      const preEnd = range.cloneRange();
      preEnd.selectNodeContents(root);
      preEnd.setEnd(range.endContainer, range.endOffset);
      return { start: preStart.toString().length, end: preEnd.toString().length };
    };
    const setSelectionOffsets = (root, start, end) => {
      if (!root || document.activeElement !== root) return;
      const sel = window.getSelection();
      if (!sel) return;
      const clamp = (n, max) => Math.max(0, Math.min(max, n));
      const fullText = root.textContent || '';
      const s = clamp(Number(start) || 0, fullText.length);
      const e = clamp(Number(end) || s, fullText.length);
      let charIndex = 0;
      let startNode = null;
      let startOffset = 0;
      let endNode = null;
      let endOffset = 0;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      let node = walker.nextNode();
      while (node) {
        const text = node.nodeValue || '';
        const nextCharIndex = charIndex + text.length;
        if (!startNode && s <= nextCharIndex) {
          startNode = node;
          startOffset = s - charIndex;
        }
        if (!endNode && e <= nextCharIndex) {
          endNode = node;
          endOffset = e - charIndex;
          break;
        }
        charIndex = nextCharIndex;
        node = walker.nextNode();
      }
      if (!startNode) {
        startNode = root;
        startOffset = root.childNodes.length;
      }
      if (!endNode) {
        endNode = startNode;
        endOffset = startOffset;
      }
      const range = document.createRange();
      try {
        range.setStart(startNode, startOffset);
        range.setEnd(endNode, endOffset);
      } catch {
        range.selectNodeContents(root);
        range.collapse(false);
      }
      sel.removeAllRanges();
      sel.addRange(range);
    };
    const rehighlightCommandEditor = () => {
      if (!cmdEdit) return;
      if (cmdEdit.dataset.rehighlighting === '1') return;
      cmdEdit.dataset.rehighlighting = '1';
      const offsets = getSelectionOffsets(cmdEdit);
      const rawText = String(cmdEdit.textContent || '');
      cmdEdit.innerHTML = buildModalCommandHighlightHtml(rawText);
      if (offsets) setSelectionOffsets(cmdEdit, offsets.start, offsets.end);
      cmdEdit.dataset.rehighlighting = '0';
      if (buttonsWrap) {
        const lang = getComboLang();
        const canonicalButtons = rawText.trim() || '';
        const iconsOnly = canonicalButtons ? renderNotationIconsOnlyFromCanonical(canonicalButtons, lang) : '';
        buttonsWrap.innerHTML = iconsOnly || '-';
      }
    };
    if (cmdEdit && cmdEdit.dataset.boundHighlight !== '1') {
      cmdEdit.dataset.boundHighlight = '1';
      cmdEdit.addEventListener('input', () => rehighlightCommandEditor());
      cmdEdit.addEventListener('paste', () => window.setTimeout(rehighlightCommandEditor, 0));
      cmdEdit.addEventListener('focus', () => rehighlightCommandEditor());
    }
    if (overlay.dataset.boundCmdActiveCell !== '1') {
      overlay.dataset.boundCmdActiveCell = '1';
      overlay.addEventListener('focusin', (ev) => {
        const t = ev.target;
        if (!t || t.id !== 'comboDetailsCommandEdit') return;
        if (!t.classList || !t.classList.contains('cmd-input')) return;
        if (t.dataset.field !== 'command') return;
        setActiveCell(t);
      });
    }

    if (overlay.dataset.boundJumpLinks !== '1') {
      overlay.dataset.boundJumpLinks = '1';
      overlay.addEventListener('click', (ev) => {
        const target = ev.target instanceof Element ? ev.target.closest('.combo-details-jump') : null;
        if (!target) return;
        const idx = Number(target.dataset.jumpRow);
        if (!Number.isFinite(idx) || idx < 0 || idx >= state.combos.length) return;
        ev.preventDefault();
        ev.stopPropagation();
        openFrameMeterDetailsModal(idx, { returnFocusEl: target });
      });
      overlay.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        const target = ev.target instanceof Element ? ev.target.closest('.combo-details-jump') : null;
        if (!target) return;
        const idx = Number(target.dataset.jumpRow);
        if (!Number.isFinite(idx) || idx < 0 || idx >= state.combos.length) return;
        ev.preventDefault();
        ev.stopPropagation();
        openFrameMeterDetailsModal(idx, { returnFocusEl: target });
      });
    }

    bindFrameMeterModalButton('comboDetailsOpenTreeBtn', openComboTreeFromDetailsModal);

    bindFrameMeterModalButton('comboDetailsBtnDuplicate', () => {
      const idx = Number(state.frameMeterModal && state.frameMeterModal.open ? state.frameMeterModal.rowIndex : -1);
      if (!Number.isFinite(idx) || idx < 0) return;
      const inserted = duplicateComboFromIndex(idx);
      if (!Number.isFinite(inserted) || inserted < 0) return;
      openFrameMeterDetailsModal(inserted, { returnFocusEl: qs('comboDetailsBtnDuplicate') });
      if (document.body && document.body.getAttribute('data-view') === 'tree') doRebuildTree();
    });

    bindFrameMeterModalButton('comboDetailsBtnDelete', () => {
      const idx = Number(state.frameMeterModal && state.frameMeterModal.open ? state.frameMeterModal.rowIndex : -1);
      if (!Number.isFinite(idx) || idx < 0) return;
      deleteComboAtIndex(idx, { preserveScroll: true });
      closeFrameMeterDetailsModal({ restoreFocus: true });
    });

    bindFrameMeterModalButton('comboDetailsBtnSave', () => {
      const idx = Number(state.frameMeterModal && state.frameMeterModal.open ? state.frameMeterModal.rowIndex : -1);
      if (!Number.isFinite(idx) || idx < 0 || idx >= state.combos.length) return;
      const combo = state.combos[idx];
      if (!combo || typeof combo !== 'object') return;
      let undoPushed = false;
      const pushUndoOnce = () => {
        if (undoPushed) return;
        pushUndoHistory('edit-command');
        undoPushed = true;
      };

      const notesEl = qs('comboDetailsNotes');
      const okiEl = qs('comboDetailsOki');
      const extraEl = qs('comboDetailsExtraNotes');
      const urlEl = qs('comboDetailsUrl');
      const nextNotes = notesEl ? String(notesEl.value || '').trim() : String(combo.combo_notes || '').trim();
      const nextOki = okiEl ? String(okiEl.value || '').trim() : String(combo.oki || '').trim();
      const nextExtra = extraEl ? String(extraEl.value || '').trim() : String(combo.extra_notes || '').trim();
      const nextUrl = urlEl ? String(urlEl.value || '').trim() : String(combo.combo_url || '').trim();
      let changed = false;
      if (String(combo.combo_notes || '').trim() !== nextNotes) {
        pushUndoOnce();
        combo.combo_notes = nextNotes;
        setComboFieldSource(combo, 'combo_notes', nextNotes ? 'user' : '');
        changed = true;
      }
      if (String(combo.oki || '').trim() !== nextOki) {
        pushUndoOnce();
        combo.oki = nextOki;
        setComboFieldSource(combo, 'oki', nextOki ? 'user' : '');
        changed = true;
      }
      if (String(combo.extra_notes || '').trim() !== nextExtra) {
        pushUndoOnce();
        combo.extra_notes = nextExtra;
        setComboFieldSource(combo, 'extra_notes', nextExtra ? 'user' : '');
        changed = true;
      }
      if (String(combo.combo_url || '').trim() !== nextUrl) {
        pushUndoOnce();
        combo.combo_url = nextUrl;
        setComboFieldSource(combo, 'combo_url', nextUrl ? 'user' : '');
        changed = true;
      }

      const allFieldEdits = readComboDetailsAllFieldEdits();
      Object.keys(allFieldEdits).forEach((field) => {
        if (!field) return;
        const prev = String(combo[field] == null ? '' : combo[field]).trim();
        const next = String(allFieldEdits[field] || '').trim();
        if (prev === next) return;
        pushUndoOnce();
        combo[field] = next;
        setComboFieldSource(combo, field, next ? 'user' : '');
        changed = true;
      });

      const cmdEl = qs('comboDetailsCommandEdit');
      const rawText = cmdEl ? String(cmdEl.textContent || '') : '';
      const raw = normalizeDisplayCommandInput(sanitizeCommandEditableText(rawText));
      const normalized = normalizeCommandForStorage(raw);
      const canonical = String(normalized && normalized.canonical ? normalized.canonical : '').trim();
      const prev = String(combo.command || '').trim();
      if (prev !== canonical) {
        pushUndoOnce();
        combo.command = canonical;
        setComboFieldSource(combo, 'command', 'user');
        setComboFieldSource(combo, 'frame_meter', '');
        markComboDerivedDirty(combo);
        syncDerivedComboFieldsForRow(idx, {
          forceSync: true,
          forceDamage: true,
          deferDomWrites: false,
          renderFrameMeter: true,
        });
        syncCommandButtons(idx, 'command');
        if (canonical) {
          combo._manual = false;
          ensureComboControlMode(combo, state.controlMode);
          ensureComboAuthoredVersion(combo);
          syncAuthoredVersionInput(idx);
        }
        changed = true;
      }
      if (changed) {
        persist({ immediate: true });
        if (isVirtualScrollEnabled()) {
          renderVirtualWindow({ force: true });
        } else {
          applyStateToTable({ rangeStart: idx, rangeEnd: idx + 1, finalize: true });
        }
      }
      applyAutoTagsForRow(idx);
      // Refresh the modal view from current state (meter + stats + formatted command).
      renderComboDetailsModal(idx);
      if (changed && document.body && document.body.getAttribute('data-view') === 'tree') doRebuildTree();
      showExportToast(comboMsg('save_status_saved') || 'Saved', false, { dim: false });
    });
  }

  function setTextById(id, text) {
    const el = qs(id);
    if (!el) return;
    el.textContent = text != null ? String(text) : '';
  }

  function formatSummaryLine(items) {
    const parts = (Array.isArray(items) ? items : [])
      .map((v) => String(v || '').trim())
      .filter(Boolean);
    return parts.join('  |  ');
  }

  function buildModalCommandHighlightHtml(rawCommand) {
    const raw = sanitizeCommandEditableText(String(rawCommand || ''));
    if (!raw) return '-';
    const descriptors = commandToCalcStepDescriptors(raw);
    if (!Array.isArray(descriptors) || !descriptors.length) return escapeHtml(raw);
    const parts = [];
    for (let i = 0; i < descriptors.length; i += 1) {
      const d = descriptors[i] || {};
      const label = String(d.displayText || d.stepToken || '').trim() || '-';
      const mod = i % 8;
      parts.push(`<span class="frame-meter-command-step frame-meter-stepmod-${mod}" data-step="${i}">${escapeHtml(label)}</span>`);
      const sep = String(d.separatorToNext || '').trim();
      if (sep) parts.push(` ${escapeHtml(sep)} `);
      else if (i < descriptors.length - 1) parts.push(' - ');
    }
    return parts.join('');
  }

  function parseVideoEmbedSpec(rawUrl) {
    const raw = String(rawUrl || '').trim();
    if (!raw) return null;
    let url = null;
    try {
      url = new URL(raw);
    } catch {
      return null;
    }
    const host = String(url.hostname || '').toLowerCase().replace(/^www\./, '');
    const path = String(url.pathname || '');
    const ext = path.split('.').pop().toLowerCase();
    if (['mp4', 'webm', 'ogg'].includes(ext)) {
      return { kind: 'file', src: raw };
    }
    if (host === 'youtu.be') {
      const id = path.replace(/^\/+/, '').split('/')[0] || '';
      if (id) return { kind: 'youtube', id };
    }
    if (host.endsWith('youtube.com')) {
      const v = url.searchParams.get('v');
      if (v) return { kind: 'youtube', id: v };
      const m = path.match(/^\/(embed|shorts)\/([^/?#]+)/i);
      if (m && m[2]) return { kind: 'youtube', id: m[2] };
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const m = path.match(/\/video\/(\d+)/) || path.match(/^\/(\d+)/);
      if (m && m[1]) return { kind: 'vimeo', id: m[1] };
    }
    return null;
  }

  function normalizeNavigableUrl(rawUrl) {
    const raw = String(rawUrl || '').trim();
    if (!raw) return '';
    try {
      const parsed = new URL(raw);
      if (!/^https?:$/i.test(String(parsed.protocol || ''))) return '';
      return parsed.href;
    } catch {
      // Allow bare domains/paths by assuming https.
      try {
        const parsed = new URL(`https://${raw}`);
        if (!/^https?:$/i.test(String(parsed.protocol || ''))) return '';
        return parsed.href;
      } catch {
        return '';
      }
    }
  }

  function openComboUrl(rawUrl) {
    const href = normalizeNavigableUrl(rawUrl);
    if (!href) return false;
    window.open(href, '_blank', 'noopener,noreferrer');
    return true;
  }

  function renderComboDetailsVideoEmbed(rawUrl) {
    const wrap = qs('comboDetailsVideoWrap');
    const embed = qs('comboDetailsVideoEmbed');
    if (!wrap || !embed) return;
    const spec = parseVideoEmbedSpec(rawUrl);
    if (!spec) {
      wrap.hidden = true;
      embed.innerHTML = '';
      return;
    }
    if (spec.kind === 'file') {
      wrap.hidden = false;
      embed.innerHTML = `<video controls preload="metadata" src="${escapeHtml(spec.src)}"></video>`;
      return;
    }
    if (spec.kind === 'youtube') {
      const src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(spec.id)}?rel=0&modestbranding=1`;
      wrap.hidden = false;
      embed.innerHTML = `<iframe src="${escapeHtml(src)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="origin-when-cross-origin"></iframe>`;
      return;
    }
    if (spec.kind === 'vimeo') {
      const src = `https://player.vimeo.com/video/${encodeURIComponent(spec.id)}`;
      wrap.hidden = false;
      embed.innerHTML = `<iframe src="${escapeHtml(src)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="origin-when-cross-origin"></iframe>`;
      return;
    }
    wrap.hidden = true;
    embed.innerHTML = '';
  }

  function computeAutoTagsForCombo(combo) {
    const out = new Set();
    if (!combo || typeof combo !== 'object') return out;
    const pick = (v) => String(v == null ? '' : v).trim();

    const counter = normalizeCounterTypeForCalc(combo.counter_type || '');
    if (counter === 'C') out.add('C');
    if (counter === 'PC') out.add('PC');

    const blob = [
      pick(combo.special_condition),
      pick(combo.position),
      pick(combo.distance),
      pick(combo.bo_state),
      pick(combo.opponent_state),
    ].filter(Boolean).join(' ');

    if (/スタン|stun/i.test(blob)) out.add('Stun');
    if (/空中|air/i.test(blob)) out.add('Air');
    if (/BO/i.test(blob) || pick(combo.bo_state)) out.add('BO');

    const posBucket = normalizePositionDistanceBucket(combo.position);
    if (posBucket !== 'default' || /壁|corner|wall|端|画面端/i.test(blob)) out.add('Corner');

    const starter = getComboStarterKey(combo);
    if (starter === 'DI') out.add('DI');

    const cmd = pick(combo.command);
    const spec = pick(combo.special_condition).toLowerCase();
    if (/SA1/i.test(cmd) || /\bsa1\b/i.test(spec) || /SA1/i.test(blob)) out.add('SA1');
    if (/SA2/i.test(cmd) || /\bsa2\b/i.test(spec) || /SA2/i.test(blob)) out.add('SA2');
    if (/SA3/i.test(cmd) || /\bsa3\b/i.test(spec) || /SA3/i.test(blob)) out.add('SA3');

    const side = pick(combo.side_switch);
    if (/^(?:yes|可)$/i.test(side)) out.add('Side Switch');

    const safe = normalizeSafeJumpValue(combo.safe_jump || '');
    // "Safe Jump" should not apply for explicit No/不可 or Semi/準.
    if (safe && safe !== '準' && safe !== '不可') out.add('Safe Jump');

    if (pick(combo.oki)) out.add('Oki');

    if (parseVideoEmbedSpec(combo.combo_url || '')) out.add('Video');
    return out;
  }

  const TOP_TAG_LIMIT = 5;
  const TOP_TAG_PATTERN = /^top\s*(\d+)\s*(carry|efficiency|damage)$/i;

  function isAutoTopTag(value) {
    return TOP_TAG_PATTERN.test(String(value || '').trim());
  }

  function parseAutoTopTag(value) {
    const raw = String(value || '').trim();
    const m = TOP_TAG_PATTERN.exec(raw);
    if (!m) return null;
    const rank = Number.parseInt(m[1], 10);
    const kind = String(m[2] || '').toLowerCase();
    if (!Number.isFinite(rank) || rank <= 0) return null;
    if (kind !== 'carry' && kind !== 'efficiency' && kind !== 'damage') return null;
    return { rank, kind };
  }

  function formatAutoTopTag(rank, kind) {
    const safeRank = Math.max(1, Math.trunc(Number(rank) || 1));
    const safeKind = (kind === 'carry' || kind === 'efficiency' || kind === 'damage') ? kind : 'damage';
    return `Top ${safeRank} ${safeKind}`;
  }

  function localizeAutoTopTag(tagValue, lang) {
    const active = (lang || getComboLang() || 'jp').toLowerCase();
    const parsed = parseAutoTopTag(tagValue);
    if (!parsed) return null;
    if (active === 'en') return formatAutoTopTag(parsed.rank, parsed.kind);
    const prefix = parsed.kind === 'carry'
      ? '運びTop'
      : (parsed.kind === 'efficiency' ? '効率Top' : 'ダメージTop');
    return `${prefix} ${parsed.rank}`;
  }

  let topTagRefreshTimer = null;
  function scheduleTopTagRefresh() {
    if (topTagRefreshTimer != null) {
      window.clearTimeout(topTagRefreshTimer);
      topTagRefreshTimer = null;
    }
    topTagRefreshTimer = window.setTimeout(() => {
      topTagRefreshTimer = null;
      refreshAutoTopTagsForAllCombos();
    }, 260);
  }

  function refreshAutoTopTagsForAllCombos() {
    // Tags follow the "overwrite" toggle: if overwrite is OFF, do not auto-apply tags.
    if (state.autoInputEnabled === false) return false;
    if (state.autoInputOverwriteManual !== true) return false;
    const all = Array.isArray(state && state.combos) ? state.combos : [];
    if (!all.length) return false;

    const bucketDamage = new Map();
    const bucketCarry = new Map();
    const bucketEff = new Map();

    const ensureArr = (map, key) => {
      const prev = map.get(key);
      if (prev) return prev;
      const next = [];
      map.set(key, next);
      return next;
    };

    for (let i = 0; i < all.length; i += 1) {
      const combo = all[i];
      if (!combo || typeof combo !== 'object') continue;
      const starter = getComboStarterKey(combo);
      const condStarter = getComboConditionKey(combo, { includeDriveReq: false, includeSaReq: false });
      const condSpent = getComboConditionKey(combo, { includeDriveReq: true, includeSaReq: false });
      const spent = getComboDriveSpentKey(combo);

      const dmg = getComboEffectiveDamage(combo);
      const carry = parseNumericText(combo.carry_distance);
      const effRaw = parseNumericText(combo.drive_efficiency);
      const eff = effRaw != null ? effRaw : parseNumericText(computeDriveEfficiencyValue(combo));

      if (Number.isFinite(dmg)) {
        const key = `${starter}|${condStarter}`;
        ensureArr(bucketDamage, key).push({ i, v: dmg });
      }
      if (Number.isFinite(carry) && Number.isFinite(spent)) {
        // Do not assign Top x carry for corner/near-corner stun routes.
        const blob = [
          String(combo.special_condition || '').trim(),
          String(combo.position || '').trim(),
          String(combo.distance || '').trim(),
          String(combo.bo_state || '').trim(),
          String(combo.opponent_state || '').trim(),
        ].filter(Boolean).join(' ');
        const posBucket = normalizePositionDistanceBucket(combo.position);
        const distBucket = normalizePositionDistanceBucket(combo.distance);
        const isCornerLike = posBucket === 'wall'
          || posBucket === 'near_wall'
          || distBucket === 'wall'
          || distBucket === 'near_wall'
          || /壁付近|壁|corner|wall|端|画面端/i.test(blob);
        const isStun = /スタン|stun/i.test(blob);
        if (!(isCornerLike && isStun)) {
          const key = `${starter}|spent=${spent}|${condSpent}`;
          ensureArr(bucketCarry, key).push({ i, v: carry });
        }
      }
      if (Number.isFinite(eff) && Number.isFinite(spent)) {
        const key = `spent=${spent}|${condSpent}`;
        ensureArr(bucketEff, key).push({ i, v: eff });
      }
    }

    const nextTopByRow = new Map();
    const assignTop = (bucket, kind) => {
      bucket.forEach((rows) => {
        if (!rows || !rows.length) return;
        rows.sort((a, b) => {
          if (b.v !== a.v) return b.v - a.v;
          return a.i - b.i;
        });
        const take = Math.min(TOP_TAG_LIMIT, rows.length);
        for (let r = 0; r < take; r += 1) {
          const rowIndex = rows[r].i;
          const tag = formatAutoTopTag(r + 1, kind);
          const list = nextTopByRow.get(rowIndex) || [];
          list.push(tag);
          nextTopByRow.set(rowIndex, list);
        }
      });
    };

    assignTop(bucketDamage, 'damage');
    assignTop(bucketCarry, 'carry');
    assignTop(bucketEff, 'efficiency');

    let anyChanged = false;
    for (let i = 0; i < all.length; i += 1) {
      const combo = all[i];
      if (!combo || typeof combo !== 'object') continue;
      const suppressed = new Set(parseMultiValue(String(combo._tag_suppress || '')));
      const current = parseMultiValue(String(combo.tags || ''));
      const kept = current.filter((t) => !isAutoTopTag(t));
      const next = kept.slice();
      const toAdd = nextTopByRow.get(i) || [];
      toAdd.forEach((tag) => {
        if (suppressed.has(tag)) return;
        if (!next.includes(tag)) next.push(tag);
      });
      const nextRaw = next.join(', ');
      const prevRaw = String(combo.tags || '').trim();
      if (String(nextRaw).trim() === prevRaw) continue;
      combo.tags = nextRaw;
      setComboFieldSource(combo, 'tags', 'auto');
      const group = state.groups[i];
      const input = group && group.inputs ? group.inputs.tags : null;
      if (input && input.classList && input.classList.contains('multi-input')) {
        input.dataset.rawValue = combo.tags;
        input.value = combo.tags;
      }
      syncTagsChipsForRow(i);
      anyChanged = true;
    }
    return anyChanged;
  }

  function applyAutoTagsForRow(rowIndex, options = {}) {
    // Tags follow the "overwrite" toggle: if overwrite is OFF, do not auto-apply tags.
    if (state.autoInputEnabled === false) return false;
    if (state.autoInputOverwriteManual !== true) return false;
    const row = Number(rowIndex);
    if (!Number.isFinite(row) || row < 0 || row >= state.combos.length) return false;
    const combo = state.combos[row];
    if (!combo || typeof combo !== 'object') return false;
    const suppressed = new Set(parseMultiValue(String(combo._tag_suppress || '')));
    const auto = computeAutoTagsForCombo(combo);
    suppressed.forEach((tag) => auto.delete(tag));
    if (!auto.size) return false;
    const current = new Set(parseMultiValue(String(combo.tags || '')));
    let changed = false;
    auto.forEach((tag) => {
      if (!current.has(tag)) {
        current.add(tag);
        changed = true;
      }
    });
    if (!changed) return false;
    combo.tags = Array.from(current).join(', ');
    setComboFieldSource(combo, 'tags', 'auto');
    const group = getVisibleGroupForCombo(row);
    const input = group && group.inputs ? group.inputs.tags : null;
    if (input && input.classList && input.classList.contains('multi-input')) {
      input.dataset.rawValue = combo.tags;
      input.value = combo.tags;
    }
    syncTagsChipsForRow(row);
    return true;
  }

  function isCatalogAutoTag(tagValue) {
    const key = String(tagValue || '').trim();
    if (!key) return false;
    if (isAutoTopTag(key)) return true;
    const entry = TAG_CATALOG_MAP.get(key);
    return !!(entry && entry.auto === true);
  }

  function noteTagSuppressed(combo, tagValue) {
    if (!combo || typeof combo !== 'object') return false;
    const key = String(tagValue || '').trim();
    if (!key) return false;
    const current = new Set(parseMultiValue(String(combo._tag_suppress || '')));
    if (current.has(key)) return false;
    current.add(key);
    combo._tag_suppress = Array.from(current).join(', ');
    return true;
  }

  function noteTagUnsuppressed(combo, tagValue) {
    if (!combo || typeof combo !== 'object') return false;
    const key = String(tagValue || '').trim();
    if (!key) return false;
    const current = new Set(parseMultiValue(String(combo._tag_suppress || '')));
    if (!current.has(key)) return false;
    current.delete(key);
    combo._tag_suppress = Array.from(current).join(', ');
    return true;
  }

  function applyAutoTagsForLoadedRows() {
    const total = isVirtualScrollEnabled()
      ? getComboCount()
      : (Array.isArray(state && state.groups) ? state.groups.length : 0);
    if (!total) return false;
    let changed = false;
    for (let i = 0; i < total; i += 1) {
      changed = applyAutoTagsForRow(i, { skipPersist: true }) || changed;
    }
    return changed;
  }

  function computeSaGainFromTimeline(timeline) {
    if (!timeline || !Array.isArray(timeline.resolvedSteps)) return '';
    let total = 0;
    timeline.resolvedSteps.forEach((step) => {
      const entry = step && step.entry ? step.entry : null;
      if (!entry) return;
      total += Number(entry.sa_gain) || 0;
      total += Number(entry.mmdk_sa_gain_tgt_sum) || 0;
    });
    if (!Number.isFinite(total) || total <= 0) return '';
    // Display as a small integer by default; SA gain data is typically in whole units.
    return formatNumberText(String(Math.round(total)));
  }

  function getComboStarterKey(combo) {
    const command = String(combo && combo.command ? combo.command : '').trim();
    if (!command) return '';
    const descriptors = commandToCalcStepDescriptors(command);
    if (!descriptors.length) return '';
    const token = descriptors[0] && descriptors[0].stepToken ? descriptors[0].stepToken : '';
    return normalizeCalcTokenKey(token);
  }

  function getComboConditionKey(combo, options = {}) {
    const pick = (field) => String(combo && combo[field] != null ? combo[field] : '').trim();
    const includeDriveReq = options && options.includeDriveReq !== false;
    const includeSaReq = options && options.includeSaReq !== false;
    // "Same conditions" bucket: include the major start-condition knobs that materially change outcomes.
    // Keep stable string ordering to allow exact grouping.
    const parts = [
      `cm=${pick('control_mode')}`,
      `ct=${pick('counter_type')}`,
      `pos=${pick('position')}`,
      `dist=${pick('distance')}`,
      `bo=${pick('bo_state')}`,
      `spec=${pick('special_condition')}`,
      `vs=${pick('vs_character')}`,
    ];
    if (includeDriveReq) parts.push(`dr=${pick('drive_req')}`);
    if (includeSaReq) parts.push(`sa=${pick('sa_req')}`);
    return parts.join('|');
  }

  function getComboEffectiveDamage(combo) {
    if (!combo || typeof combo !== 'object') return null;
    const counter = normalizeCounterTypeForCalc(combo.counter_type || '');
    const pick = (field) => parseNumericText(combo[field]);
    let value = null;
    if (counter === 'PC') value = pick('damage_punish');
    else if (counter === 'C') value = pick('damage_counter');
    else value = pick('damage_normal');
    if (value == null) {
      value = pick('damage_normal') ?? pick('damage_counter') ?? pick('damage_punish');
    }
    return Number.isFinite(value) ? value : null;
  }

  function getComboEffectiveDriveDamage(combo) {
    if (!combo || typeof combo !== 'object') return null;
    const counter = normalizeCounterTypeForCalc(combo.counter_type || '');
    const pick = (field) => parseNumericText(combo[field]);
    let value = null;
    if (counter === 'PC') value = pick('d_pc');
    else value = pick('d_normal');
    if (value == null) {
      value = pick('d_normal') ?? pick('d_pc') ?? pick('d_guard');
    }
    return Number.isFinite(value) ? value : null;
  }

  function formatEffectiveNumeric(value) {
    if (value == null) return '-';
    const num = Number(value);
    if (!Number.isFinite(num)) return '-';
    return formatNumberText(String(Math.round(num)));
  }

  function formatMaybeNumberText(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return '-';
    const num = parseNumericText(raw);
    if (num == null) return raw;
    const rounded = Number.isFinite(num) ? (Math.round(num * 100) / 100) : null;
    if (rounded == null) return raw;
    const compact = String(rounded).replace(/\.0+$/, '');
    return formatNumberText(compact);
  }

  function getComboDriveSpentKey(combo) {
    const delta = parseNumericText(combo && combo.drive_delta != null ? combo.drive_delta : null);
    if (delta == null) return null;
    const spent = Math.max(0, -delta);
    const quant = Math.round(spent * 100) / 100;
    return Number.isFinite(quant) ? quant : null;
  }

  /** Numeric efficiency for stats only: respects cell value, else damage ÷ |drive_delta| when delta is negative (same effective damage as the Damage row). */
  function getComboNumericDriveEfficiencyForStats(combo) {
    if (!combo || typeof combo !== 'object') return null;
    const fromCell = parseNumericText(combo.drive_efficiency);
    if (fromCell != null) return fromCell;
    const damage = getComboEffectiveDamage(combo);
    const driveDelta = parseNumericText(combo.drive_delta);
    if (damage == null || driveDelta == null) return null;
    if (driveDelta >= 0) return null;
    const eff = damage / Math.abs(driveDelta);
    return Number.isFinite(eff) ? eff : null;
  }

  function getComboDriveEfficiencyDisplayForModal(combo) {
    if (!combo || typeof combo !== 'object') return '-';
    const cell = String(combo.drive_efficiency || '').trim();
    if (cell) return formatMaybeNumberText(cell);
    const derived = computeDriveEfficiencyValue(combo);
    const s = derived == null ? '' : String(derived).trim();
    return s || '-';
  }

  function computeRankAmong(values, currentValue) {
    const sorted = Array.from(new Set(values.filter((v) => Number.isFinite(v)))).sort((a, b) => b - a);
    const idx = sorted.findIndex((v) => v === currentValue);
    return idx >= 0 ? (idx + 1) : null;
  }

  function formatRank(rank, total) {
    if (!Number.isFinite(rank) || !Number.isFinite(total) || total <= 0) return '-';
    return `${rank}/${total}`;
  }

  function formatAvg(values) {
    const nums = values.filter((v) => Number.isFinite(v));
    if (!nums.length) return '-';
    const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
    if (!Number.isFinite(avg)) return '-';
    return formatNumberText(String(Math.round(avg)));
  }

  function buildModalMetricIndex() {
    const all = Array.isArray(state && state.combos) ? state.combos : [];
    return all.map((c, index) => {
      if (!c || typeof c !== 'object') return null;
      const starter = getComboStarterKey(c);
      const condStarter = getComboConditionKey(c, { includeDriveReq: false, includeSaReq: false });
      const condSpent = getComboConditionKey(c, { includeDriveReq: true, includeSaReq: false });
      const spent = getComboDriveSpentKey(c);
      const dmg = getComboEffectiveDamage(c);
      const driveDmg = getComboEffectiveDriveDamage(c);
      const driveDelta = parseNumericText(c.drive_delta);
      const eff = getComboNumericDriveEfficiencyForStats(c);
      const sa = parseNumericText(c.sa_delta);
      const carry = parseNumericText(c.carry_distance);
      const fa = parseNumericText(c.frame_adv);
      return {
        combo: c,
        index,
        starter,
        condStarter,
        condSpent,
        spent,
        m: {
          dmg,
          driveDmg,
          driveDelta,
          eff,
          sa,
          carry,
          fa,
        },
      };
    }).filter(Boolean);
  }

  function metricValuesEqualForRank(a, b) {
    if (a === b) return true;
    if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
    const scale = Math.max(1, Math.abs(a), Math.abs(b));
    return Math.abs(a - b) <= 1e-9 * scale;
  }

  function computeGroupMetricStats(indexRows, currentRow, metricKey, options = {}) {
    const rows = Array.isArray(indexRows) ? indexRows : [];
    const metric = (r) => (r && r.m ? r.m[metricKey] : null);
    const currentVal = currentRow ? metric(currentRow) : null;
    const preferLower = options && options.preferLower === true;
    const cmp = preferLower
      ? (a, b) => (a - b)
      : (a, b) => (b - a);

    const vals = rows.map((r) => metric(r)).filter((v) => Number.isFinite(v));
    const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    const sorted = vals.slice().sort(cmp);
    let rank = null;
    if (currentVal != null && Number.isFinite(currentVal) && sorted.length) {
      const rankIdx = sorted.findIndex((v) => metricValuesEqualForRank(v, currentVal));
      if (rankIdx >= 0) rank = rankIdx + 1;
    }
    const totalCount = Number.isFinite(Number(options.totalCount))
      ? Math.max(0, Number(options.totalCount))
      : rows.length;

    let topRow = null;
    rows.forEach((r) => {
      const v = metric(r);
      if (!Number.isFinite(v)) return;
      if (!topRow) {
        topRow = r;
        return;
      }
      const tv = metric(topRow);
      if (!Number.isFinite(tv)) {
        topRow = r;
        return;
      }
      if (preferLower ? v < tv : v > tv) topRow = r;
    });

    return {
      avgText: avg != null && Number.isFinite(avg) ? formatMaybeNumberText(avg) : '-',
      rankText: (rank != null && totalCount) ? formatRank(rank, totalCount) : '-',
      topValText: topRow && Number.isFinite(metric(topRow))
        ? (formatMaybeNumberText(metric(topRow)) || '-')
        : '-',
      topCmdText: topRow ? String(topRow.combo && topRow.combo.command ? topRow.combo.command : '').trim() || '-' : '-',
      topIndex: topRow && Number.isFinite(topRow.index) ? Number(topRow.index) : -1,
    };
  }

  function setComboDetailsJumpLink(elId, cmdText, jumpIndex, lang) {
    const el = qs(elId);
    if (!el) return;
    const idx = Number(jumpIndex);
    const canJump = Number.isFinite(idx) && idx >= 0 && idx < (state.combos ? state.combos.length : 0);
    const raw = String(cmdText || '').trim();
    const display = raw ? formatCommandForDisplay(raw, lang || getComboLang(), 'default') : '-';
    el.textContent = display || '-';
    if (canJump && raw && raw !== '-') {
      el.dataset.jumpRow = String(idx);
      el.classList.add('combo-details-jump');
      el.setAttribute('role', 'button');
      el.tabIndex = 0;
      el.title = 'Open combo details';
    } else {
      delete el.dataset.jumpRow;
      el.classList.remove('combo-details-jump');
      el.removeAttribute('role');
      el.removeAttribute('title');
      el.tabIndex = -1;
    }
  }

  function fillMetricRow(ids, starterStats, spentStats, lang) {
    setTextById(ids.starterAvg, starterStats.avgText);
    setTextById(ids.starterRank, starterStats.rankText);
    setTextById(ids.starterTopVal, starterStats.topValText);
    setComboDetailsJumpLink(ids.starterTopCmd, starterStats.topCmdText, starterStats.topIndex, lang);
    setTextById(ids.spentAvg, spentStats.avgText);
    setTextById(ids.spentRank, spentStats.rankText);
    setTextById(ids.spentTopVal, spentStats.topValText);
    setComboDetailsJumpLink(ids.spentTopCmd, spentStats.topCmdText, spentStats.topIndex, lang);
  }

  function computeStarterAndDriveStats(combo) {
    const starterKey = getComboStarterKey(combo);
    const starterCondKey = getComboConditionKey(combo, { includeDriveReq: false, includeSaReq: false });
    const spentCondKey = getComboConditionKey(combo, { includeDriveReq: true, includeSaReq: false });
    const spentKey = getComboDriveSpentKey(combo);

    const rows = buildModalMetricIndex();

    const currentRow = rows.find((r) => r.combo === combo) || null;
    const starterRows = starterKey ? rows.filter((r) => r.starter === starterKey && r.condStarter === starterCondKey) : [];
    const starterStats = computeGroupMetricStats(starterRows, currentRow, 'dmg', { preferLower: false });

    const spentRows = spentKey != null ? rows.filter((r) => r.spent != null && r.spent === spentKey && r.condSpent === spentCondKey) : [];
    const spentStarterRows = (spentRows.length && starterKey) ? spentRows.filter((r) => r.starter === starterKey) : [];
    // Same cohort as renderComboDetailsModal spent columns (spentFor(..., true)): starter ∩ D-gauge spent,
    // not all combos with this spent value across every starter (avoids mismatched RANK totals vs rows below).
    const spentCohortForDamage = spentStarterRows.length ? spentStarterRows : spentRows;
    const spentStats = computeGroupMetricStats(spentCohortForDamage, currentRow, 'dmg', { preferLower: false });

    return {
      starter: {
        avg: starterStats.avgText,
        rankText: starterStats.rankText,
        topCommand: starterStats.topCmdText,
        topIndex: starterStats.topIndex,
        topDamage: starterStats.topValText,
      },
      spent: {
        avg: spentStats.avgText,
        rankText: spentStats.rankText,
        // "Top" under D gauge spent on the Damage row = top damage in that cohort (not top efficiency).
        topSpentDamageVal: spentStats.topValText,
        topCommand: spentStats.topCmdText,
        topIndex: spentStats.topIndex,
      },
    };
  }

  function getEntryDisplayName(entry, lang) {
    if (!entry || typeof entry !== 'object') return '';
    const active = lang || getComboLang();
    const jp = String(entry.move_name_jp || entry.move_name || '').trim();
    const en = String(entry.move_name_en || entry.move_name || '').trim();
    if (active === 'jp') return jp || en;
    return en || jp;
  }

  function buildFrameMeterDetailsHtml(combo) {
    const timeline = buildComboTimelineFromCommand(combo, { preferSa3: true });
    const summary = computeFrameMeterFromTimeline(timeline);
    const segments = buildFrameMeterVisualSegmentsFromTimeline(timeline);
    if (!segments.length) {
      return {
        summary,
        totalFrames: 0,
        html: '<span class="frame-meter-empty">-</span>',
        commandHtml: escapeHtml(String(combo && combo.command ? combo.command : '').trim() || '-'),
        timeline: null,
      };
    }

    const stepLabels = Array.isArray(timeline && timeline.resolvedSteps)
      ? timeline.resolvedSteps.map((step) => String(step && step.displayToken ? step.displayToken : (step && step.stepToken ? step.stepToken : '')).trim())
      : [];
    const stepDescriptors = commandToCalcStepDescriptors(combo && combo.command ? combo.command : '');
    const commandParts = [];
    const maxSteps = Math.min(stepLabels.length, stepDescriptors.length || stepLabels.length);
    for (let i = 0; i < maxSteps; i += 1) {
      const label = stepLabels[i] || (stepDescriptors[i] && stepDescriptors[i].displayText ? stepDescriptors[i].displayText : '');
      const mod = i % 8;
      commandParts.push(`<span class="frame-meter-command-step frame-meter-stepmod-${mod}" data-step="${i}">${escapeHtml(label || '-')}</span>`);
      const sep = String(stepDescriptors[i] && stepDescriptors[i].separatorToNext ? stepDescriptors[i].separatorToNext : '').trim();
      if (sep) commandParts.push(` ${escapeHtml(sep)} `);
      else if (i < maxSteps - 1) commandParts.push(' - ');
    }
    const commandHtml = commandParts.join('');

    const stateRangesBySegment = new WeakMap();
    const htmlParts = [];
    let unitCursor = 0;
    let prevStepIndex = null;
    segments.forEach((segment) => {
      const count = Math.max(0, Number(segment.count) || 0);
      if (!count) return;
      const segText = String(count);
      const segDigits = segText.length;
      const segDigitStartIndex = Math.max(0, count - segDigits);
      for (let sourceIndex = 0; sourceIndex < count; sourceIndex += 1) {
        unitCursor += 1;
        const classNames = ['frame-meter-block', `frame-meter-${segment.type}`];
        const stepIndex = segment && Number.isFinite(segment.stepIndex) ? segment.stepIndex : -1;
        const stepMod = stepIndex >= 0 ? (stepIndex % 8) : -1;
        const isStepStart = stepIndex >= 0 && stepIndex !== prevStepIndex;
        if (stepMod >= 0) classNames.push(`frame-meter-stepmod-${stepMod}`);
        if (isStepStart) classNames.push('frame-meter-step-start');

        let stateKind = String(segment.stateKind || '').trim();
        if (!stateKind) {
          const frameInMove = Math.max(1, Number(segment.frameStartInMove) || 1) + sourceIndex;
          let precomputedRanges = stateRangesBySegment.get(segment);
          if (!precomputedRanges) {
            precomputedRanges = getEntryFrameMeterStateRanges(segment.entry, segment);
            stateRangesBySegment.set(segment, precomputedRanges);
          }
          stateKind = resolveFrameMeterStateKind(
            segment.entry,
            frameInMove,
            segment,
            precomputedRanges,
          );
        }
        const isActiveSegment = segment.type === 'active';
        const shouldApplyState = !!stateKind && !(isActiveSegment && FRAME_METER_SUPPRESS_ON_ACTIVE_STATES.has(stateKind));
        if (shouldApplyState) classNames.push(`frame-meter-state-${stateKind}`);
        let text = '';
        if (sourceIndex >= segDigitStartIndex) {
          const digitIndex = sourceIndex - segDigitStartIndex;
          text = segText[digitIndex] || '';
          classNames.push('frame-meter-segment-end');
        }
        const stepLabel = isStepStart ? (stepLabels[stepIndex] || '') : '';
        const stepAttr = stepIndex >= 0 ? ` data-step="${stepIndex}"` : '';
        htmlParts.push(`<span class="${classNames.join(' ')}"${stepAttr}>${text}</span>`);
        prevStepIndex = stepIndex >= 0 ? stepIndex : prevStepIndex;
      }
    });
    return {
      summary,
      totalFrames: unitCursor,
      html: htmlParts.join(''),
      commandHtml,
      timeline,
    };
  }

  function isComboDetailsTreeDocked() {
    const overlay = qs('frameMeterOverlay');
    const dockHost = qs('treeDetailModalHost');
    return !!(
      overlay
      && dockHost
      && overlay.classList.contains('tree-docked')
      && overlay.parentElement === dockHost
    );
  }

  function renderComboDetailsAllFields(combo, timeline, options = {}) {
    const container = qs('comboDetailsAllFields');
    if (!container) return;
    const forcedStandalone = !!(state.frameMeterModal && state.frameMeterModal.forceStandalone === true);
    const actualDocked = isComboDetailsTreeDocked();
    const isTreeDocked = forcedStandalone
      ? false
      : (typeof options.treeDocked === 'boolean')
        ? options.treeDocked
        : !!actualDocked;
    const lang = getComboLang();
    const rows = [...FIELD_ORDER.filter((f) => f !== 'oki'), 'game_version'];
    const labelFor = (field) => {
      if (field === 'command') return lang === 'en' ? 'Command' : 'コマンド';
      if (field === 'buttons') return lang === 'en' ? 'Buttons' : 'ボタン';
      if (field === 'tags') return lang === 'en' ? 'Tags' : 'タグ';
      if (field === 'combo_notes') return lang === 'en' ? 'Notes' : 'メモ';
      if (field === 'oki') return lang === 'en' ? 'Oki' : '起き攻め';
      if (field === 'extra_notes') return lang === 'en' ? 'Extra Notes' : '追加メモ';
      if (field === 'combo_url') return 'URL';
      if (field === 'game_version') return lang === 'en' ? 'Game Version' : 'ゲームVer';
      const entry = XLSX_FIELD_LABELS[field];
      if (!entry) return field;
      return String((entry[lang] != null ? entry[lang] : entry.en) || field);
    };
    const valueFor = (field) => {
      if (field === 'command') return formatCommandForDisplay(String(combo.command || ''), lang) || '-';
      if (field === 'buttons') return String(combo.buttons || combo.command || '').trim() || '-';
      if (field === 'combo_url') return String(combo.combo_url || '').trim() || '-';
      if (field === 'tags') return String(combo.tags || '').trim() || '-';
      if (field === 'combo_notes') return String(combo.combo_notes || '').trim() || '-';
      if (field === 'oki') return String(combo.oki || '').trim() || '-';
      if (field === 'extra_notes') return String(combo.extra_notes || '').trim() || '-';
      if (field === 'game_version') return String(combo.game_version || '').trim() || '-';
      if (field === 'sa_delta') {
        return formatMaybeNumberText(String(combo.sa_delta || '').trim() || computeSaGainFromTimeline(timeline));
      }
      return formatMaybeNumberText(combo[field]);
    };
    const getTableSelectOptions = (field) => {
      const groups = Array.isArray(state.groups) ? state.groups : [];
      for (let i = 0; i < groups.length; i += 1) {
        const input = groups[i] && groups[i].inputs ? groups[i].inputs[field] : null;
        if (!input || String(input.tagName || '').toUpperCase() !== 'SELECT') continue;
        return Array.from(input.options || []).map((opt) => ({
          value: String(opt.value || ''),
          label: String(opt.textContent || opt.label || opt.value || ''),
        }));
      }
      return [];
    };
    const getFallbackSelectOptions = (field) => {
      const by = comboValueLabel;
      if (field === 'control_mode') {
        return [
          { value: '', label: '-' },
          { value: 'classic', label: by('classic', 'Classic') },
          { value: 'modern', label: by('modern', 'Modern') },
          { value: '両方', label: by('both', '両方') },
        ];
      }
      if (field === 'distance') {
        return [
          { value: '', label: '-' },
          { value: '密着', label: by('close', '密着') },
          { value: '先端', label: by('tip', '先端') },
        ];
      }
      if (field === 'position') {
        return [
          { value: '地上', label: by('ground', '地上') },
          { value: '空中', label: by('air', '空中') },
          { value: '壁', label: by('wall', '壁') },
          { value: '逆壁', label: by('reverse_wall', '逆壁') },
          { value: '壁付近', label: by('near_wall', '壁付近') },
          { value: '端端', label: by('far_wall', '端端') },
        ];
      }
      if (field === 'counter_type') return [{ value: '', label: '-' }, { value: 'C', label: 'C' }, { value: 'PC', label: 'PC' }];
      if (field === 'bo_state') return [{ value: '', label: '-' }, { value: 'BO', label: 'BO' }, { value: 'スタン', label: by('stun', 'スタン') }];
      if (field === 'vs_character') {
        return [
          { value: '', label: '-' },
          { value: 'デカキャラ以外', label: by('no_big', 'デカキャラ以外') },
          { value: 'デカキャラのみ', label: by('big_only', 'デカキャラのみ') },
          { value: 'ザンギエフ', label: by('zangief', 'ザンギエフ') },
        ];
      }
      if (field === 'safe_jump') {
        return [
          { value: '不可', label: by('no', '不可') },
          { value: '準', label: by('semi', '準') },
          { value: '後転可', label: by('safe_jump_backrise', '後転可') },
          { value: 'その場のみ', label: by('safe_jump_neutral_only', 'その場のみ') },
          { value: '後転可+その場めくり', label: by('safe_jump_backrise_crossup', '後転可+その場めくり') },
        ];
      }
      if (field === 'opponent_state') {
        return [
          { value: '', label: '-' },
          { value: 'KD', label: by('kd', 'KD') },
          { value: 'HKD', label: by('hkd', 'HKD') },
          { value: 'Crumple', label: by('crumple', 'Crumple') },
          { value: 'Wall Bounce', label: by('wall_bounce', 'Wall Bounce') },
          { value: 'Wall Splat', label: by('wall_splat', 'Wall Splat') },
          { value: 'Launch', label: by('launch', 'Launch') },
        ];
      }
      if (field === 'side_switch') return [{ value: '', label: '-' }, { value: 'Yes', label: by('yes', 'Yes') }, { value: 'No', label: by('no', 'No') }];
      if (field === 'interrupt') return [{ value: '不可', label: by('no', '不可') }, { value: '可', label: by('yes', '可') }];
      return [];
    };
    const ensureOptionValue = (options, value) => {
      const current = String(value == null ? '' : value).trim();
      if (!current) return options;
      if (options.some((opt) => String((opt && opt.value) || '').trim() === current)) return options;
      return [...options, { value: current, label: current }];
    };
    const buildSelectEditor = (field, rawValue, options) => {
      const value = String(rawValue == null ? '' : rawValue);
      const normalized = ensureOptionValue(
        (Array.isArray(options) ? options : []).map((opt) => ({
          value: String((opt && opt.value) || ''),
          label: String((opt && (opt.label || opt.value)) || ''),
        })),
        value,
      );
      const optionHtml = normalized
        .map((opt) => {
          const optVal = String(opt.value || '');
          const selected = optVal === value ? ' selected' : '';
          return `<option value="${escapeHtml(optVal)}"${selected}>${escapeHtml(String(opt.label || optVal))}</option>`;
        })
        .join('');
      return `<select class="combo-details-allfields-input" data-field="${escapeHtml(field)}">${optionHtml}</select>`;
    };
    const buildEditor = (field) => {
      const rawValue = valueFor(field);
      const plainValue = rawValue === '-' ? '' : String(rawValue || '');
      if (field === 'special_condition') {
        const specialOptions = getSpecialConditionOptions(lang);
        if (shouldUseSpecialConditionTableMultiInput(getActiveCharacterSlug())) {
          const display = formatSpecialConditionDisplay(String(combo.special_condition || ''), lang);
          return `<input class="combo-details-allfields-input multi-input" data-field="${escapeHtml(field)}" data-options="${escapeHtml(JSON.stringify(specialOptions))}" data-raw-value="${escapeHtml(String(combo.special_condition || ''))}" type="text" value="${escapeHtml(display)}" autocomplete="off" spellcheck="false">`;
        }
        return buildSelectEditor(field, combo.special_condition || '', specialOptions);
      }
      if (field === 'game_version') {
        return buildSelectEditor(field, combo.game_version || '', getGameVersionOptions(lang));
      }
      const tableSelectOptions = getTableSelectOptions(field);
      if (tableSelectOptions.length) {
        return buildSelectEditor(field, combo[field] || '', tableSelectOptions);
      }
      const fallbackSelectOptions = getFallbackSelectOptions(field);
      if (fallbackSelectOptions.length) {
        return buildSelectEditor(field, combo[field] || '', fallbackSelectOptions);
      }
      const numeric = NUMERIC_FIELDS.has(field);
      const inputMode = numeric ? ' inputmode="numeric" data-numeric="true"' : '';
      const isUrlField = field === 'combo_url';
      const urlClass = isUrlField ? ' combo-url-input' : '';
      const urlTitle = isUrlField
        ? ` title="${escapeHtml(lang === 'en' ? 'Double-click to open URL' : 'ダブルクリックでURLを開く')}"`
        : '';
      return `<input class="combo-details-allfields-input${urlClass}" data-field="${escapeHtml(field)}" type="text"${inputMode} value="${escapeHtml(plainValue)}" autocomplete="off" spellcheck="false"${urlTitle}>`;
    };
    const headerLabel = (key, fallback) => {
      return comboT(`ui.${key}`, lang)
        || comboT(`filter.${key}`, lang)
        || fallback
        || key;
    };
    const rowSet = new Set(rows);
    const hasField = (field) => rowSet.has(field);
    const buildCell = (field, colspan = 1) => {
      if (!field || !hasField(field)) return `<td class="combo-details-layout-empty" colspan="${Math.max(1, colspan)}"></td>`;
      return `<td class="combo-details-layout-cell" colspan="${Math.max(1, colspan)}" data-field="${escapeHtml(field)}">
        <div class="combo-details-layout-cell-inner">
          <span class="combo-details-layout-label">${escapeHtml(labelFor(field))}</span>
          ${buildEditor(field)}
        </div>
      </td>`;
    };
    const buildCompactField = (field) => {
      if (!field || !hasField(field)) return '';
      return `<div class="combo-details-layout-compact-cell" data-field="${escapeHtml(field)}">
        <div class="combo-details-layout-compact-label">${escapeHtml(labelFor(field))}</div>
        <div class="combo-details-layout-compact-control">${buildEditor(field)}</div>
      </div>`;
    };
    const buildCompactSection = (title, fields) => `
      <div class="combo-details-layout-compact-section">
        <div class="combo-details-layout-compact-section-title">${escapeHtml(title)}</div>
        <div class="combo-details-layout-compact-grid">
          ${fields.map((field) => buildCompactField(field)).filter(Boolean).join('')}
        </div>
      </div>
    `;
    if (isTreeDocked) {
      container.innerHTML = `
        <div class="combo-details-layout-compact">
          ${buildCompactSection(
        headerLabel('range_group_conditions', lang === 'en' ? 'Conditions' : '条件'),
        ['control_mode', 'distance', 'position', 'counter_type', 'bo_state', 'drive_req', 'sa_req', 'vs_character', 'special_condition'],
      )}
          ${buildCompactSection(
        headerLabel('range_group_damage', lang === 'en' ? 'Damage' : 'ダメージ'),
        ['damage_jp', 'damage_bo_guard', 'damage_normal', 'damage_counter', 'damage_punish'],
      )}
          ${buildCompactSection(
        headerLabel('range_group_damage_ca', lang === 'en' ? 'CA Damage' : 'CAãƒ€ãƒ¡ãƒ¼ã‚¸'),
        ['damage_normal_ca', 'damage_counter_ca', 'damage_punish_ca'],
      )}
          ${buildCompactSection(
        headerLabel('range_group_damage_poison', lang === 'en' ? 'Damage (Poison)' : 'ãƒ€ãƒ¡ãƒ¼ã‚¸(æ¯’)'),
        ['damage_poison_normal', 'damage_poison_counter', 'damage_poison_punish'],
      )}
          ${buildCompactSection(
        headerLabel('range_group_damage_poison_ca', lang === 'en' ? 'Damage (Poison/CA)' : 'ãƒ€ãƒ¡ãƒ¼ã‚¸(æ¯’/CA)'),
        ['damage_poison_normal_ca', 'damage_poison_counter_ca', 'damage_poison_punish_ca'],
      )}
          ${buildCompactSection(
        headerLabel('range_group_d_gauge', lang === 'en' ? 'D Gauge' : 'Dゲージ'),
        ['d_guard', 'd_normal', 'd_pc', 'drive_delta', 'drive_delta_opponent', 'drive_efficiency'],
      )}
          ${buildCompactSection(
        headerLabel('range_group_sa_gauge', lang === 'en' ? 'SA Gauge' : 'SAã‚²ãƒ¼ã‚¸'),
        ['sa_delta', 'sa_delta_opponent'],
      )}
          ${buildCompactSection(
        headerLabel('range_group_other', lang === 'en' ? 'Other' : 'その他'),
        ['carry_distance', 'end_distance', 'frame_adv', 'opponent_state', 'safe_jump', 'side_switch', 'interrupt', 'game_version'],
      )}
        </div>
      `;
      return;
    }
    container.innerHTML = `
      <table class="combo-details-layout-table combo-range-layout-table">
        <tbody>
          <tr class="combo-details-layout-section split">
            <th colspan="9">${escapeHtml(headerLabel('range_group_conditions', lang === 'en' ? 'Conditions' : '条件'))}</th>
          </tr>
          <tr>
            ${buildCell('control_mode')}
            ${buildCell('distance')}
            ${buildCell('position')}
            ${buildCell('counter_type')}
            ${buildCell('bo_state')}
            ${buildCell('drive_req')}
            ${buildCell('sa_req')}
            ${buildCell('vs_character')}
            ${buildCell('special_condition')}
          </tr>
          <tr class="combo-details-layout-section split">
            <th colspan="5">${escapeHtml(headerLabel('range_group_damage', lang === 'en' ? 'Damage' : 'ダメージ'))}</th>
            <th colspan="3">${escapeHtml(headerLabel('range_group_damage_ca', lang === 'en' ? 'CA Damage' : 'CAダメージ'))}</th>
            <th class="empty"></th>
          </tr>
          <tr>
            ${buildCell('damage_jp')}
            ${buildCell('damage_bo_guard')}
            ${buildCell('damage_normal')}
            ${buildCell('damage_counter')}
            ${buildCell('damage_punish')}
            ${buildCell('damage_normal_ca')}
            ${buildCell('damage_counter_ca')}
            ${buildCell('damage_punish_ca')}
            ${buildCell(null)}
          </tr>
          <tr class="combo-details-layout-section split">
            <th colspan="3">${escapeHtml(headerLabel('range_group_damage_poison', lang === 'en' ? 'Damage (Poison)' : 'ダメージ(毒)'))}</th>
            <th colspan="3">${escapeHtml(headerLabel('range_group_damage_poison_ca', lang === 'en' ? 'Damage (Poison/CA)' : 'ダメージ(毒/CA)'))}</th>
            <th class="empty" colspan="3"></th>
          </tr>
          <tr>
            ${buildCell('damage_poison_normal')}
            ${buildCell('damage_poison_counter')}
            ${buildCell('damage_poison_punish')}
            ${buildCell('damage_poison_normal_ca')}
            ${buildCell('damage_poison_counter_ca')}
            ${buildCell('damage_poison_punish_ca')}
            ${buildCell(null)}
            ${buildCell(null)}
            ${buildCell(null)}
          </tr>
          <tr class="combo-details-layout-section split">
            <th colspan="6">${escapeHtml(headerLabel('range_group_d_gauge', lang === 'en' ? 'D Gauge' : 'Dゲージ'))}</th>
            <th colspan="2">${escapeHtml(headerLabel('range_group_sa_gauge', lang === 'en' ? 'SA Gauge' : 'SAゲージ'))}</th>
            <th class="empty"></th>
          </tr>
          <tr>
            ${buildCell('d_guard')}
            ${buildCell('d_normal')}
            ${buildCell('d_pc')}
            ${buildCell('drive_delta')}
            ${buildCell('drive_delta_opponent')}
            ${buildCell('drive_efficiency')}
            ${buildCell('sa_delta')}
            ${buildCell('sa_delta_opponent')}
            ${buildCell(null)}
          </tr>
          <tr class="combo-details-layout-section split">
            <th colspan="8">${escapeHtml(headerLabel('range_group_other', lang === 'en' ? 'Other' : 'その他'))}</th>
            <th class="empty"></th>
          </tr>
          <tr>
            ${buildCell('carry_distance')}
            ${buildCell('end_distance')}
            ${buildCell('frame_adv')}
            ${buildCell('opponent_state')}
            ${buildCell('safe_jump')}
            ${buildCell('side_switch')}
            ${buildCell('interrupt')}
            ${buildCell('game_version')}
            ${buildCell(null)}
          </tr>
        </tbody>
      </table>
    `;
  }

  function readComboDetailsAllFieldEdits() {
    const out = {};
    document.querySelectorAll('#comboDetailsAllFields .combo-details-allfields-input[data-field]').forEach((el) => {
      const field = String(el.dataset.field || '').trim();
      if (!field) return;
      if (el.classList && el.classList.contains('multi-input')) {
        out[field] = String(getMultiInputRawValue(el) || '').trim();
        return;
      }
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
        out[field] = String(el.value || '').trim();
      }
    });
    return out;
  }

  function updateComboDetailsModalStatsAndMetrics(combo, timeline, lang) {
    const effectiveDamage = getComboEffectiveDamage(combo);
    setTextById('comboDetailsStatDamage', effectiveDamage != null ? formatEffectiveNumeric(effectiveDamage) : '-');
    const effDriveDamage = getComboEffectiveDriveDamage(combo);
    setTextById('comboDetailsStatDriveDamage', effDriveDamage != null ? formatEffectiveNumeric(effDriveDamage) : '-');
    setTextById('comboDetailsStatDriveDelta', formatMaybeNumberText(combo.drive_delta));
    setTextById('comboDetailsStatDriveEff', getComboDriveEfficiencyDisplayForModal(combo));
    setTextById('comboDetailsStatSaGain', formatMaybeNumberText(String(combo.sa_delta || '').trim() || computeSaGainFromTimeline(timeline)));
    setTextById('comboDetailsStatCarry', formatMaybeNumberText(combo.carry_distance));
    setTextById('comboDetailsStatFrameAdv', formatMaybeNumberText(combo.frame_adv));

    const computed = computeStarterAndDriveStats(combo);
    setTextById('comboDetailsStatStarterAvg', computed.starter.avg);
    setTextById('comboDetailsStatStarterRank', computed.starter.rankText);
    setTextById('comboDetailsStatStarterTopDamage', computed.starter.topDamage || '-');
    setComboDetailsJumpLink('comboDetailsStatStarterTop', computed.starter.topCommand || '-', computed.starter.topIndex, lang);
    setTextById('comboDetailsStatDmgPerDrive', computed.spent.avg);
    setTextById('comboDetailsStatDriveRank', computed.spent.rankText);
    setTextById('comboDetailsStatDriveTopEff', computed.spent.topSpentDamageVal || '-');
    setComboDetailsJumpLink('comboDetailsStatDriveTop', computed.spent.topCommand || '-', computed.spent.topIndex, lang);

    const indexRows = buildModalMetricIndex();
    const currentRow = indexRows.find((r) => r.combo === combo) || null;
    const starterKey = getComboStarterKey(combo);
    const starterCondKey = getComboConditionKey(combo, { includeDriveReq: false, includeSaReq: false });
    const spentCondKey = getComboConditionKey(combo, { includeDriveReq: true, includeSaReq: false });
    const spentKey = getComboDriveSpentKey(combo);
    const starterRows = starterKey ? indexRows.filter((r) => r.starter === starterKey && r.condStarter === starterCondKey) : [];
    const spentRows = spentKey != null ? indexRows.filter((r) => r.spent != null && r.spent === spentKey && r.condSpent === spentCondKey) : [];
    const spentStarterRows = (spentRows.length && starterKey) ? spentRows.filter((r) => r.starter === starterKey) : [];

    const starterFor = (metricKey, opt = {}) => computeGroupMetricStats(starterRows, currentRow, metricKey, opt);
    const spentFor = (metricKey, opt = {}, withStarter = false) => computeGroupMetricStats(withStarter ? spentStarterRows : spentRows, currentRow, metricKey, opt);

    fillMetricRow({
      starterAvg: 'comboDetailsStatDriveDamageStarterAvg',
      starterRank: 'comboDetailsStatDriveDamageStarterRank',
      starterTopVal: 'comboDetailsStatDriveDamageStarterTopVal',
      starterTopCmd: 'comboDetailsStatDriveDamageStarterTopCmd',
      spentAvg: 'comboDetailsStatDriveDamageSpentAvg',
      spentRank: 'comboDetailsStatDriveDamageSpentRank',
      spentTopVal: 'comboDetailsStatDriveDamageSpentTopVal',
      spentTopCmd: 'comboDetailsStatDriveDamageSpentTopCmd',
    }, starterFor('driveDmg'), spentFor('driveDmg', {}, true), lang);

    fillMetricRow({
      starterAvg: 'comboDetailsStatDriveDeltaStarterAvg',
      starterRank: 'comboDetailsStatDriveDeltaStarterRank',
      starterTopVal: 'comboDetailsStatDriveDeltaStarterTopVal',
      starterTopCmd: 'comboDetailsStatDriveDeltaStarterTopCmd',
      spentAvg: 'comboDetailsStatDriveDeltaSpentAvg',
      spentRank: 'comboDetailsStatDriveDeltaSpentRank',
      spentTopVal: 'comboDetailsStatDriveDeltaSpentTopVal',
      spentTopCmd: 'comboDetailsStatDriveDeltaSpentTopCmd',
    }, starterFor('driveDelta'), spentFor('driveDelta', {}, true), lang);

    fillMetricRow({
      starterAvg: 'comboDetailsStatDriveEffStarterAvg',
      starterRank: 'comboDetailsStatDriveEffStarterRank',
      starterTopVal: 'comboDetailsStatDriveEffStarterTopVal',
      starterTopCmd: 'comboDetailsStatDriveEffStarterTopCmd',
      spentAvg: 'comboDetailsStatDriveEffSpentAvg',
      spentRank: 'comboDetailsStatDriveEffSpentRank',
      spentTopVal: 'comboDetailsStatDriveEffSpentTopVal',
      spentTopCmd: 'comboDetailsStatDriveEffSpentTopCmd',
    }, starterFor('eff'), spentFor('eff', {}, true), lang);

    fillMetricRow({
      starterAvg: 'comboDetailsStatSaGainStarterAvg',
      starterRank: 'comboDetailsStatSaGainStarterRank',
      starterTopVal: 'comboDetailsStatSaGainStarterTopVal',
      starterTopCmd: 'comboDetailsStatSaGainStarterTopCmd',
      spentAvg: 'comboDetailsStatSaGainSpentAvg',
      spentRank: 'comboDetailsStatSaGainSpentRank',
      spentTopVal: 'comboDetailsStatSaGainSpentTopVal',
      spentTopCmd: 'comboDetailsStatSaGainSpentTopCmd',
    }, starterFor('sa'), spentFor('sa', {}, true), lang);

    fillMetricRow({
      starterAvg: 'comboDetailsStatCarryStarterAvg',
      starterRank: 'comboDetailsStatCarryStarterRank',
      starterTopVal: 'comboDetailsStatCarryStarterTopVal',
      starterTopCmd: 'comboDetailsStatCarryStarterTopCmd',
      spentAvg: 'comboDetailsStatCarrySpentAvg',
      spentRank: 'comboDetailsStatCarrySpentRank',
      spentTopVal: 'comboDetailsStatCarrySpentTopVal',
      spentTopCmd: 'comboDetailsStatCarrySpentTopCmd',
    }, starterFor('carry'), spentFor('carry', {}, true), lang);

    fillMetricRow({
      starterAvg: 'comboDetailsStatFrameAdvStarterAvg',
      starterRank: 'comboDetailsStatFrameAdvStarterRank',
      starterTopVal: 'comboDetailsStatFrameAdvStarterTopVal',
      starterTopCmd: 'comboDetailsStatFrameAdvStarterTopCmd',
      spentAvg: 'comboDetailsStatFrameAdvSpentAvg',
      spentRank: 'comboDetailsStatFrameAdvSpentRank',
      spentTopVal: 'comboDetailsStatFrameAdvSpentTopVal',
      spentTopCmd: 'comboDetailsStatFrameAdvSpentTopCmd',
    }, starterFor('fa'), spentFor('fa', {}, true), lang);
  }

  function applyDerivedModalDetailsVisualSync(rowIndex) {
    const row = Number(rowIndex);
    if (!Number.isFinite(row) || row < 0) return;
    if (!state.frameMeterModal || !state.frameMeterModal.open || state.frameMeterModal.rowIndex !== row) return;
    const combo = state.combos[row];
    if (!combo) return;
    const root = qs('comboDetailsAllFields');
    if (!root) return;
    DERIVED_ROW_SYNC_FIELDS.forEach((field) => {
      const input = root.querySelector('.combo-details-allfields-input[data-field="' + field + '"]');
      if (!input || !('value' in input)) return;
      input.value = combo[field] || '';
      updateDerivedFieldSourceVisual(input, combo, field);
    });
  }

  function refreshOpenComboDetailsModalAfterDerivedSync(rowIndex, dataChanged) {
    const row = Number(rowIndex);
    if (!Number.isFinite(row) || row < 0) return;
    if (!state.frameMeterModal || !state.frameMeterModal.open || state.frameMeterModal.rowIndex !== row) return;
    applyDerivedModalDetailsVisualSync(row);
    if (!dataChanged) return;
    const modalCmdActive = isCommandEditorActiveForRow(row);
    if (modalCmdActive) {
      const combo = state.combos[row];
      if (!combo) return;
      const lang = getComboLang();
      const { html, timeline } = buildFrameMeterDetailsHtml(combo);
      const visualEl = qs('frameMeterModalVisual');
      if (visualEl) visualEl.innerHTML = html;
      const btnIconsEl = qs('comboDetailsButtonsIcons');
      if (btnIconsEl) {
        const canonicalButtons = String(combo.buttons || '').trim() || String(combo.command || '').trim();
        const iconsOnly = canonicalButtons ? renderNotationIconsOnlyFromCanonical(canonicalButtons, lang) : '';
        btnIconsEl.innerHTML = iconsOnly || '-';
      }
      const tagsBar = qs('comboDetailsTags');
      if (tagsBar) {
        const rawTags = String(combo.tags || '').trim();
        const tagHtml = renderTagChipsHtml(rawTags, lang) || '';
        tagsBar.innerHTML = tagHtml;
        tagsBar.toggleAttribute('hidden', !tagHtml);
      }
      renderComboDetailsVideoEmbed(combo.combo_url || '');
      updateComboDetailsModalStatsAndMetrics(combo, timeline, lang);
      updateAutoInputToggleUi(lang);
      return;
    }
    renderComboDetailsModal(row, { treeDocked: isComboDetailsTreeDocked() });
  }

  function renderComboDetailsModal(rowIndex, options = {}) {
    const idx = Number(rowIndex);
    if (!Number.isFinite(idx) || idx < 0 || idx >= state.combos.length) return;
    const combo = state.combos[idx];
    if (!combo) return;

    const { html, timeline } = buildFrameMeterDetailsHtml(combo);
    const visualEl = qs('frameMeterModalVisual');
    if (visualEl) visualEl.innerHTML = html;

    const lang = getComboLang();
    const btnIconsEl = qs('comboDetailsButtonsIcons');
    if (btnIconsEl) {
      const canonicalButtons = String(combo.buttons || '').trim() || String(combo.command || '').trim();
      const iconsOnly = canonicalButtons ? renderNotationIconsOnlyFromCanonical(canonicalButtons, lang) : '';
      btnIconsEl.innerHTML = iconsOnly || '-';
    }
    const tagsBar = qs('comboDetailsTags');
    if (tagsBar) {
      const rawTags = String(combo.tags || '').trim();
      const tagHtml = renderTagChipsHtml(rawTags, lang) || '';
      tagsBar.innerHTML = tagHtml;
      tagsBar.toggleAttribute('hidden', !tagHtml);
    }
    const cmdEl = qs('comboDetailsCommandEdit');
    if (cmdEl) {
      cmdEl.classList.add('cmd-input');
      cmdEl.dataset.field = 'command';
      cmdEl.dataset.row = String(idx);
      const displayText = formatCommandForDisplay(String(combo.command || ''), lang);
      cmdEl.innerHTML = buildModalCommandHighlightHtml(displayText);
    }

    const notesEl = qs('comboDetailsNotes');
    if (notesEl) {
      notesEl.dataset.row = String(idx);
      notesEl.dataset.field = 'combo_notes';
      notesEl.value = String(combo.combo_notes || '');
    }
    const okiEl = qs('comboDetailsOki');
    if (okiEl) {
      okiEl.dataset.row = String(idx);
      okiEl.dataset.field = 'oki';
      okiEl.value = String(combo.oki || '');
    }
    const extraEl = qs('comboDetailsExtraNotes');
    if (extraEl) {
      extraEl.dataset.row = String(idx);
      extraEl.dataset.field = 'extra_notes';
      extraEl.value = String(combo.extra_notes || '');
    }
    const urlEl = qs('comboDetailsUrl');
    if (urlEl) {
      urlEl.dataset.row = String(idx);
      urlEl.dataset.field = 'combo_url';
      urlEl.value = String(combo.combo_url || '');
      urlEl.classList.add('combo-url-input');
      urlEl.title = lang === 'en' ? 'Double-click to open URL' : 'ダブルクリックでURLを開く';
    }
    renderComboDetailsVideoEmbed(combo.combo_url || '');
    const forcedStandalone = !!(state.frameMeterModal && state.frameMeterModal.forceStandalone === true);
    const actualDocked = isComboDetailsTreeDocked();
    const treeDocked = forcedStandalone
      ? false
      : (typeof options.treeDocked === 'boolean')
        ? options.treeDocked
        : !!actualDocked;
    if (state.frameMeterModal) state.frameMeterModal.renderAsTreeDocked = !!treeDocked;
    renderComboDetailsAllFields(combo, timeline, { treeDocked });
    updateAutoInputToggleUi(lang);

    updateComboDetailsModalStatsAndMetrics(combo, timeline, lang);
  }

  function openFrameMeterDetailsModal(rowIndex, options = {}) {
    bindFrameMeterDetailsModal();
    const overlay = qs('frameMeterOverlay');
    if (!overlay) return;
    const forceStandalone = !!(options && options.forceStandalone === true);
    const dockInTree = (!forceStandalone) && !!(options && options.treeDocked === true);
    const idx = Number(rowIndex);
    if (!Number.isFinite(idx) || idx < 0 || idx >= state.combos.length) return;
    const combo = state.combos[idx];
    if (!combo) return;

    if (
      dockInTree
      && document.body
      && document.body.getAttribute('data-view') === 'tree'
      && !comboIndexPlacedInCurrentTree(idx)
    ) {
      return;
    }

    if (state.autoInputEnabled !== false) {
      syncDerivedComboFieldsForRow(idx, {
        forceDamage: true,
        deferDomWrites: false,
        renderFrameMeter: false,
      });
    } else if (combo._derivedDirty === true) {
      syncDerivedComboFieldsForRow(idx, {
        deferDomWrites: false,
        renderFrameMeter: false,
      });
    }

    if (dockInTree) dockFrameMeterOverlayToTreePane();
    else undockFrameMeterOverlayFromTreePane();
    state.frameMeterModal.renderAsTreeDocked = !!isComboDetailsTreeDocked();
    if (forceStandalone && overlay.classList.contains('tree-docked')) {
      overlay.classList.remove('tree-docked');
    }

    // Set modal state first so any re-entrant render paths cannot reopen as tree-docked.
    state.frameMeterModal.open = true;
    state.frameMeterModal.rowIndex = idx;
    state.frameMeterModal.returnFocusEl = options && options.returnFocusEl ? options.returnFocusEl : document.activeElement;
    state.frameMeterModal.restoreTreeDockedOnClose = !!(options && options.restoreTreeDockedOnClose === true);
    state.frameMeterModal.treeDockedRowIndex = state.frameMeterModal.restoreTreeDockedOnClose ? idx : -1;
    state.frameMeterModal.renderAsTreeDocked = !!isComboDetailsTreeDocked();
    state.frameMeterModal.forceStandalone = forceStandalone;

    renderComboDetailsModal(idx, { treeDocked: dockInTree });

    const metaEl = qs('frameMeterMeta');
    if (metaEl) {
      // Intentionally blank: the modal already provides enough context, and the frame count can be huge.
      metaEl.textContent = '';
    }

    state.frameMeterModal.open = true;
    state.frameMeterModal.rowIndex = idx;
    state.frameMeterModal.returnFocusEl = options && options.returnFocusEl ? options.returnFocusEl : document.activeElement;

    overlay.classList.remove('hidden');
    overlay.setAttribute('aria-hidden', 'false');
    if (!dockInTree) {
      const helpBtn = qs('comboDetailsHelpBtn');
      if (helpBtn && typeof helpBtn.focus === 'function') helpBtn.focus({ preventScroll: true });
    }
  }

  function setAllAutoLocksForComboById(comboId, locked) {
    const index = getComboIndexById(comboId);
    if (index < 0) return false;
    const combo = state.combos[index];
    if (!combo) return false;
    ensureComboIdentity(combo);
    combo._autoLocks = normalizeComboAutoLocks(combo._autoLocks);
    let changed = false;
    AUTO_LOCK_FIELD_KEYS.forEach((field) => {
      const next = !!locked;
      if (combo._autoLocks[field] !== next) {
        combo._autoLocks[field] = next;
        changed = true;
      }
    });
    if (!changed) return false;
    pushUndoHistory('toggle-auto-lock');
    persist();
    if (isVirtualScrollEnabled()) {
      renderVirtualWindow({ force: true });
    } else {
      applyStateToTable({ rangeStart: index, rangeEnd: index + 1 });
    }
    if (state.autoInputEnabled !== false) {
      refreshDerivedDamageForAllRows({ forceDamage: true, forceAll: true });
    }
    return true;
  }

  function setAllAutoLocksForRows(indexes, locked) {
    const rows = normalizeRowIndexes(indexes);
    if (!rows.length) return false;
    let changed = false;
    rows.forEach((row) => {
      const combo = state.combos[row];
      if (!combo) return;
      ensureComboIdentity(combo);
      combo._autoLocks = normalizeComboAutoLocks(combo._autoLocks);
      AUTO_LOCK_FIELD_KEYS.forEach((field) => {
        const next = !!locked;
        if (combo._autoLocks[field] !== next) {
          combo._autoLocks[field] = next;
          changed = true;
        }
      });
    });
    if (!changed) return false;
    pushUndoHistory('toggle-auto-lock');
    const min = rows[0];
    const max = rows[rows.length - 1];
    persist();
    if (isVirtualScrollEnabled()) {
      renderVirtualWindow({ force: true });
    } else {
      applyStateToTable({ rangeStart: min, rangeEnd: max + 1 });
    }
    if (state.autoInputEnabled !== false) {
      refreshDerivedDamageForAllRows({ forceDamage: true, forceAll: true });
    }
    return true;
  }

  function isComboFieldLocked(combo, field) {
    if (!combo || typeof combo !== 'object') return false;
    const key = String(field || '').trim();
    if (!key) return false;
    const locks = combo._autoLocks && typeof combo._autoLocks === 'object' ? combo._autoLocks : null;
    if (!locks) return false;
    return locks[key] === true;
  }

  function setLockBadgeForCell(cell, locked) {
    if (!cell) return;
    const current = cell.querySelector('.combo-lock-badge');
    if (!locked) {
      if (current) current.remove();
      cell.classList.remove('combo-cell-locked');
      return;
    }
    cell.classList.add('combo-cell-locked');
    if (current) return;
    const badge = document.createElement('span');
    badge.className = 'combo-lock-badge';
    badge.textContent = '🔒';
    badge.setAttribute('aria-hidden', 'true');
    cell.appendChild(badge);
  }

  function ensureRowContextMenu() {
    let menu = qs('comboRowContextMenu');
    if (menu) return menu;
    menu = document.createElement('div');
    menu.id = 'comboRowContextMenu';
    menu.className = 'combo-row-context-menu hidden';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-hidden', 'true');

    let currentGroup = '';
    const parts = [];
    // Action map for row-scoped operations. Add new items in ROW_CONTEXT_MENU_ITEMS.
    ROW_CONTEXT_MENU_ITEMS.forEach((item) => {
      if (currentGroup && currentGroup !== item.group) {
        parts.push('<div class="combo-row-context-sep" role="separator"></div>');
      }
      currentGroup = item.group;
      parts.push(`<button type="button" class="combo-row-context-item" role="menuitem" tabindex="-1" data-action="${item.action}" data-label-key="${item.labelKey}"></button>`);
    });
    menu.innerHTML = parts.join('');
    document.body.appendChild(menu);

    menu.addEventListener('click', (ev) => {
      const item = ev.target && ev.target.closest ? ev.target.closest('.combo-row-context-item[data-action]') : null;
      if (!item || item.disabled) return;
      ev.preventDefault();
      handleRowContextAction(String(item.dataset.action || ''));
    });

    menu.addEventListener('keydown', (ev) => {
      const items = Array.from(menu.querySelectorAll('.combo-row-context-item:not([disabled])'));
      if (!items.length) return;
      const currentIndex = Math.max(0, items.indexOf(document.activeElement));
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') {
        ev.preventDefault();
        const next = (currentIndex + 1) % items.length;
        items[next].focus();
        return;
      }
      if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') {
        ev.preventDefault();
        const next = (currentIndex - 1 + items.length) % items.length;
        items[next].focus();
        return;
      }
      if (ev.key === 'Home') {
        ev.preventDefault();
        items[0].focus();
        return;
      }
      if (ev.key === 'End') {
        ev.preventDefault();
        items[items.length - 1].focus();
        return;
      }
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        const active = document.activeElement && document.activeElement.classList
          ? document.activeElement
          : items[currentIndex];
        if (active && !active.disabled) active.click();
        return;
      }
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeRowContextMenu({ restoreFocus: true });
      }
    });
    return menu;
  }

  function refreshRowContextMenuLabels() {
    const menu = qs('comboRowContextMenu');
    if (!menu) return;
    const lang = getComboLang();
    menu.querySelectorAll('.combo-row-context-item[data-label-key]').forEach((item) => {
      const labelKey = String(item.dataset.labelKey || '').trim();
      item.textContent = comboT(`ui.${labelKey}`, lang) || labelKey;
    });
  }

  function getRowContextEnabledItems(menu) {
    return Array.from(menu.querySelectorAll('.combo-row-context-item')).filter((item) => !item.disabled);
  }

  function positionRowContextMenu(menu, clientX, clientY) {
    if (!menu) return;
    const margin = 6;
    menu.style.left = '0px';
    menu.style.top = '0px';
    menu.classList.remove('hidden');
    menu.setAttribute('aria-hidden', 'false');
    menu.style.visibility = 'hidden';
    const rect = menu.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    const maxX = Math.max(margin, vw - rect.width - margin);
    const maxY = Math.max(margin, vh - rect.height - margin);
    const x = Math.min(Math.max(margin, Math.round(clientX || margin)), maxX);
    const y = Math.min(Math.max(margin, Math.round(clientY || margin)), maxY);
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    menu.style.visibility = '';
  }

  function openRowContextMenuForGroup(groupIndex, options = {}) {
    const index = Number(groupIndex);
    if (!Number.isFinite(index) || index < 0 || index >= state.combos.length) return;
    if (state.headerContextMenu && state.headerContextMenu.open) {
      closeHeaderContextMenu();
    }
    const combo = getRowContextMenuCombo(index);
    if (!combo) return;
    const menu = ensureRowContextMenu();
    const rowEl = getRowContextTargetRow(index, options.rowEl || null);
    if (!rowEl) return;
    const selectedRows = getSelectedRowIndexes(index);
    if (!selectedRows.includes(index)) {
      setSelectedGroup(index, { scroll: false });
    } else {
      refreshSelectedGroupStyles();
    }
    rowEl.focus({ preventScroll: true });

    const comboId = String(combo._id || '');
    const targetRows = getSelectedRowIndexes(index);
    const hasClipboard = !!(state.comboClipboard && Array.isArray(state.comboClipboard.combos) && state.comboClipboard.combos.length);
    refreshRowContextMenuLabels();
    const trialItem = menu.querySelector('.combo-row-context-item[data-action="toggle-combo-trial"]');
    if (trialItem) {
      const allTagged = targetRows.length > 0 && targetRows.every((i) => parseMultiValue(state.combos[i] && state.combos[i].tags).includes('Combo Trial'));
      trialItem.textContent = comboT(allTagged ? 'ui.context_remove_from_trial' : 'ui.context_add_to_trial', getComboLang()) || trialItem.textContent;
    }
    menu.querySelectorAll('.combo-row-context-item').forEach((item) => {
      const action = String(item.dataset.action || '');
      if (action === 'open-in-tree' || action === 'frame-meter-details') {
        item.disabled = !(Number.isFinite(index) && index >= 0 && index < state.combos.length);
      } else if (action === 'paste-rows' || action === 'insert-copied-below') {
        item.disabled = !targetRows.length || !hasClipboard;
      } else {
        item.disabled = !targetRows.length;
      }
    });

    state.rowContextMenu.open = true;
    state.rowContextMenu.comboId = comboId;
    state.rowContextMenu.rowIndex = index;
    state.rowContextMenu.rowEl = rowEl;
    state.rowContextMenu.returnFocusEl = options.returnFocusEl || rowEl;

    let anchorX = Number(options.clientX);
    let anchorY = Number(options.clientY);
    if (!Number.isFinite(anchorX) || !Number.isFinite(anchorY)) {
      const rect = rowEl.getBoundingClientRect();
      anchorX = rect.left + Math.min(24, Math.max(12, rect.width * 0.15));
      anchorY = rect.top + Math.max(10, rect.height * 0.5);
    }

    positionRowContextMenu(menu, anchorX, anchorY);
    if (options.focusMenu) {
      const items = getRowContextEnabledItems(menu);
      if (items.length) items[0].focus();
    }
  }

  function closeRowContextMenu(options = {}) {
    const menu = qs('comboRowContextMenu');
    if (menu) {
      menu.classList.add('hidden');
      menu.setAttribute('aria-hidden', 'true');
      menu.style.visibility = '';
    }
    const restoreFocus = options && options.restoreFocus === true;
    const focusTarget = state.rowContextMenu.returnFocusEl;
    state.rowContextMenu.open = false;
    state.rowContextMenu.comboId = '';
    state.rowContextMenu.rowIndex = -1;
    state.rowContextMenu.rowEl = null;
    state.rowContextMenu.returnFocusEl = null;
    if (restoreFocus && focusTarget && typeof focusTarget.focus === 'function') {
      focusTarget.focus({ preventScroll: true });
    }
  }

  async function handleRowContextAction(action) {
    const rowIndex = Number(state.rowContextMenu && state.rowContextMenu.rowIndex);
    if (action === 'open-in-tree') {
      const focusTarget = state.rowContextMenu.returnFocusEl;
      if (!Number.isFinite(rowIndex) || rowIndex < 0 || rowIndex >= state.combos.length) {
        closeRowContextMenu({ restoreFocus: true });
        return;
      }
      closeRowContextMenu({ restoreFocus: false });
      if (typeof window.setMainView === 'function') window.setMainView('tree');
      const idxOpen = rowIndex;
      const afterTreeShown = () => {
        doRebuildTree();
        const tr = treeRailState.lastRoot;
        const pathIds = tr ? findTreeNodeIdsPathToComboIndex(tr, idxOpen, []) : null;
        if (pathIds && pathIds.length) {
          pathIds.forEach((id) => {
            if (id && id !== '__root__') comboTreeState.expandedNodes.add(id);
          });
        }
        setTreeDetailSelectedCombo(idxOpen, { returnFocusEl: focusTarget });
        doRebuildTree({ focusComboIndex: idxOpen });
      };
      window.requestAnimationFrame(() => window.requestAnimationFrame(afterTreeShown));
      return;
    }
    if (action === 'add-to-compare') {
      const selectedRows = getSelectedRowIndexes(rowIndex);
      closeRowContextMenu({ restoreFocus: true });
      addComboIndexesToCompare(selectedRows);
      return;
    }
    if (action === 'toggle-combo-trial') {
      const selectedRows = getSelectedRowIndexes(rowIndex);
      closeRowContextMenu({ restoreFocus: true });
      const allTagged = selectedRows.length > 0 && selectedRows.every((i) => parseMultiValue(state.combos[i] && state.combos[i].tags).includes('Combo Trial'));
      selectedRows.forEach((i) => {
        const combo = state.combos[i];
        if (!combo) return;
        let tags = parseMultiValue(combo.tags).filter((t) => t !== 'Practising');
        if (allTagged) {
          tags = tags.filter((t) => t !== 'Combo Trial' && t !== 'Practicing');
        } else {
          if (!tags.includes('Combo Trial')) tags.push('Combo Trial');
          if (!tags.includes('Mastered') && !tags.includes('Practicing')) tags.push('Practicing');
        }
        combo.tags = tags.join(',');
        syncTagsChipsForRow(i);
      });
      markDirty();
      return;
    }

    const comboId = String(state.rowContextMenu.comboId || '').trim();
    if (!comboId) {
      closeRowContextMenu();
      return;
    }
    const selectedRows = getSelectedRowIndexes(rowIndex);
    if (!selectedRows.length) {
      closeRowContextMenu({ restoreFocus: true });
      return;
    }
    if (action === 'insert-rows') {
      insertRowsAfterIndexes(selectedRows);
      closeRowContextMenu({ restoreFocus: true });
      return;
    }
    if (action === 'copy-rows') {
      copySelectedCombo();
      closeRowContextMenu({ restoreFocus: true });
      return;
    }
    if (action === 'paste-rows') {
      pasteComboClipboardToSelection();
      closeRowContextMenu({ restoreFocus: true });
      return;
    }
    if (action === 'insert-copied-below') {
      insertClipboardCombosBelowSelection();
      closeRowContextMenu({ restoreFocus: true });
      return;
    }
    if (action === 'delete-rows') {
      const ok = await openRowActionConfirmModal({
        titleKey: 'context_delete_rows',
        message: comboMsg('context_delete_rows_confirm', { count: selectedRows.length }),
        confirmLabelKey: 'context_delete_rows',
      });
      if (ok) deleteRowsByIndexes(selectedRows);
      closeRowContextMenu({ restoreFocus: true });
      return;
    }
    if (action === 'clear-rows') {
      const ok = await openRowActionConfirmModal({
        titleKey: 'context_clear_rows',
        message: comboMsg('context_clear_rows_confirm', { count: selectedRows.length }),
        confirmLabelKey: 'context_clear_rows',
      });
      if (ok) clearRowsByIndexes(selectedRows);
      closeRowContextMenu({ restoreFocus: true });
      return;
    }
    if (action === 'frame-meter-details') {
      const focusTarget = state.rowContextMenu.returnFocusEl;
      closeRowContextMenu({ restoreFocus: false });
      openFrameMeterDetailsModal(rowIndex, { returnFocusEl: focusTarget });
      return;
    }
    closeRowContextMenu({ restoreFocus: true });
  }

  function handleRowContextMenuRequest(ev) {
    const row = ev.target && ev.target.closest ? ev.target.closest('tr') : null;
    if (!row) return;
    ev.preventDefault();
    const groupIndex = getGroupIndexFromRow(row);
    if (groupIndex < 0) return;
    if (ev.shiftKey || ev.ctrlKey || ev.metaKey) {
      handleRowSelectionRequest(groupIndex, ev, { scroll: false });
    } else {
      const selectedRows = getSelectedRowIndexes(groupIndex);
      if (!selectedRows.includes(groupIndex) || selectedRows.length <= 1) {
        setSelectedGroup(groupIndex, { scroll: false });
      }
    }
    openRowContextMenuForGroup(groupIndex, {
      rowEl: row,
      clientX: ev.clientX,
      clientY: ev.clientY,
      returnFocusEl: row,
      focusMenu: false,
    });
  }

  function handleRowContextMenuKeyboardOpen(ev) {
    if (isEditableTargetElement(ev.target)) return;
    const isShiftF10 = ev.shiftKey && ev.key === 'F10';
    const isContextKey = ev.key === 'ContextMenu' || ev.key === 'Apps';
    if (!isShiftF10 && !isContextKey) return;
    const fromRow = ev.target && ev.target.closest ? ev.target.closest('tr') : null;
    const selectedIndex = Number.isFinite(state.selectedGroup) ? state.selectedGroup : -1;
    const selectedRow = selectedIndex >= 0 ? getRowContextTargetRow(selectedIndex, null) : null;
    const row = fromRow || selectedRow;
    if (!row) return;
    const groupIndex = getGroupIndexFromRow(row);
    if (groupIndex < 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    openRowContextMenuForGroup(groupIndex, {
      rowEl: row,
      returnFocusEl: row,
      focusMenu: true,
    });
  }

  function handleRowContextMenuOutsideClick(ev) {
    if (!state.rowContextMenu.open) return;
    const menu = qs('comboRowContextMenu');
    if (menu && menu.contains(ev.target)) return;
    if (menu && Number.isFinite(Number(ev.clientX)) && Number.isFinite(Number(ev.clientY))) {
      const rect = menu.getBoundingClientRect();
      if (rect
        && ev.clientX >= rect.left
        && ev.clientX <= rect.right
        && ev.clientY >= rect.top
        && ev.clientY <= rect.bottom) {
        return;
      }
    }
    closeRowContextMenu();
  }

  function handleRowContextMenuGlobalKeydown(ev) {
    if (!state.rowContextMenu.open) return;
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    closeRowContextMenu({ restoreFocus: true });
  }

  function bindRowContextMenu() {
    if (rowContextMenuBound || !ui.table) return;
    rowContextMenuBound = true;
    ui.table.addEventListener('contextmenu', handleRowContextMenuRequest);
    ui.table.addEventListener('keydown', handleRowContextMenuKeyboardOpen);
    document.addEventListener('pointerdown', handleRowContextMenuOutsideClick, true);
    document.addEventListener('keydown', handleRowContextMenuGlobalKeydown, true);
    window.addEventListener('resize', () => closeRowContextMenu());
    window.addEventListener('scroll', () => closeRowContextMenu(), true);
    const tableScroll = qs('comboTableScroll');
    if (tableScroll) {
      tableScroll.addEventListener('scroll', () => closeRowContextMenu(), { passive: true });
    }
  }

  function ensureHeaderContextMenu() {
    let menu = qs('comboHeaderContextMenu');
    if (menu) return menu;
    menu = document.createElement('div');
    menu.id = 'comboHeaderContextMenu';
    menu.className = 'combo-header-context-menu hidden';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-hidden', 'true');

    const actionsHtml = HEADER_CONTEXT_MENU_ITEMS
      .map((item) => `<button type="button" class="combo-header-context-item" role="menuitem" tabindex="-1" data-action="${item.action}" data-label-key="${item.labelKey}"></button>`)
      .join('');
    menu.innerHTML = `
      <div class="combo-header-context-actions">${actionsHtml}</div>
      <div class="combo-header-context-divider" role="separator"></div>
      <div class="combo-header-filter-wrap">
        <label class="combo-header-filter-search-label" for="comboHeaderFilterSearch" data-label-key="context_filter_search"></label>
        <input id="comboHeaderFilterSearch" class="combo-header-filter-search" type="text" autocomplete="off" />
        <div id="comboHeaderFilterOptions" class="combo-header-filter-options"></div>
        <div class="combo-header-filter-actions">
          <button type="button" class="combo-header-filter-btn" data-action="apply-filter" data-label-key="context_filter_ok"></button>
          <button type="button" class="combo-header-filter-btn" data-action="cancel-filter" data-label-key="context_filter_cancel"></button>
        </div>
      </div>
    `;
    document.body.appendChild(menu);

    menu.addEventListener('click', (ev) => {
      const item = ev.target && ev.target.closest ? ev.target.closest('.combo-header-context-item[data-action]') : null;
      if (item && !item.disabled) {
        ev.preventDefault();
        handleHeaderContextAction(String(item.dataset.action || ''));
        return;
      }
      const filterAction = ev.target && ev.target.closest ? ev.target.closest('.combo-header-filter-btn[data-action]') : null;
      if (!filterAction || filterAction.disabled) return;
      ev.preventDefault();
      const action = String(filterAction.dataset.action || '');
      if (action === 'apply-filter') {
        applyHeaderContextFilterSelection();
      } else if (action === 'cancel-filter') {
        closeHeaderContextMenu({ restoreFocus: true });
      }
    });

    menu.addEventListener('change', (ev) => {
      const input = ev.target;
      if (!input || input.tagName !== 'INPUT' || input.type !== 'checkbox') return;
      const role = String(input.dataset.role || '');
      if (role === 'select-all') {
        toggleHeaderContextSelectAll(!!input.checked);
        return;
      }
      if (role !== 'value') return;
      const value = String(input.dataset.value || '');
      const current = new Set(Array.isArray(state.headerContextMenu.selectedValues) ? state.headerContextMenu.selectedValues : []);
      if (input.checked) current.add(value);
      else current.delete(value);
      state.headerContextMenu.selectedValues = Array.from(current);
      renderHeaderContextFilterOptions();
    });

    const searchInput = menu.querySelector('#comboHeaderFilterSearch');
    if (searchInput) {
      searchInput.addEventListener('input', (ev) => {
        state.headerContextMenu.searchText = String(ev.target.value || '');
        renderHeaderContextFilterOptions();
      });
    }

    menu.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeHeaderContextMenu({ restoreFocus: true });
        return;
      }
      if (ev.key === 'Enter' && ev.target && ev.target.id === 'comboHeaderFilterSearch') {
        ev.preventDefault();
        applyHeaderContextFilterSelection();
      }
    });
    ensureHeaderFilterFlyout();
    return menu;
  }

  function refreshHeaderContextMenuLabels() {
    const menu = qs('comboHeaderContextMenu');
    const lang = getComboLang();
    if (menu) {
      menu.querySelectorAll('.combo-header-context-item[data-label-key]').forEach((item) => {
        const labelKey = String(item.dataset.labelKey || '').trim();
        item.textContent = comboT(`ui.${labelKey}`, lang) || labelKey;
      });
      menu.querySelectorAll('[data-label-key].combo-header-filter-btn, [data-label-key].combo-header-filter-search-label').forEach((item) => {
        const labelKey = String(item.dataset.labelKey || '').trim();
        item.textContent = comboT(`ui.${labelKey}`, lang) || labelKey;
      });
      const searchInput = menu.querySelector('#comboHeaderFilterSearch');
      if (searchInput) {
        searchInput.setAttribute('placeholder', comboT('ui.context_filter_search', lang) || 'Search');
      }
    }
    const flyout = qs('comboHeaderFilterFlyout');
    if (flyout) {
      flyout.querySelectorAll('[data-label-key]').forEach((item) => {
        const labelKey = String(item.dataset.labelKey || '').trim();
        item.textContent = comboT(`ui.${labelKey}`, lang) || labelKey;
      });
    }
  }

  function getHeaderContextEnabledItems(menu) {
    return Array.from(menu.querySelectorAll('.combo-header-context-item')).filter((item) => !item.disabled);
  }

  function getHeaderFilterRawValue(combo, field) {
    const normalizedField = resolveHeaderOperationField(field);
    if (!normalizedField) return '';
    if (normalizedField === 'command' || normalizedField === 'buttons') {
      return String(combo && combo[normalizedField] ? combo[normalizedField] : '').trim();
    }
    const raw = combo && Object.prototype.hasOwnProperty.call(combo, normalizedField)
      ? combo[normalizedField]
      : '';
    return String(Array.isArray(raw) ? raw.join(',') : (raw == null ? '' : raw)).trim();
  }

  function normalizeHeaderFilterSearchToken(value) {
    return String(value == null ? '' : value)
      .replace(/\u00a0/g, ' ')
      .replace(/[,\uFF0C]/g, '')
      .replace(/\s+/g, '')
      .toLowerCase()
      .trim();
  }

  function parseHeaderFilterNumber(value) {
    const raw = String(value == null ? '' : value).replace(/,/g, '').trim();
    if (!raw) return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  }

  function headerFilterValueMatches(rawValue, selectedValues) {
    const raw = String(rawValue == null ? '' : rawValue).trim();
    if (!Array.isArray(selectedValues) || !selectedValues.length) return false;
    if (selectedValues.includes(raw)) return true;

    const rawNumber = parseHeaderFilterNumber(raw);
    if (rawNumber != null) {
      for (let i = 0; i < selectedValues.length; i += 1) {
        const selectedNumber = parseHeaderFilterNumber(selectedValues[i]);
        if (selectedNumber != null && selectedNumber === rawNumber) return true;
      }
    }

    const rawToken = normalizeHeaderFilterSearchToken(raw);
    if (rawToken) {
      for (let i = 0; i < selectedValues.length; i += 1) {
        if (normalizeHeaderFilterSearchToken(selectedValues[i]) === rawToken) return true;
      }
    }
    return false;
  }

  function isSpreadsheetErrorToken(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return false;
    return /^#(?:DIV\/0!|VALUE!|N\/A|NUM!|NAME\?|REF!|NULL!)$/i.test(raw);
  }

  function getHeaderNumericMeta(field) {
    const normalizedField = resolveHeaderOperationField(field);
    if (!normalizedField) return { enabled: false, count: 0, min: null, max: null };
    let count = 0;
    let min = null;
    let max = null;
    for (let i = 0; i < state.combos.length; i += 1) {
      const combo = state.combos[i];
      if (!combo || typeof combo !== 'object') continue;
      const raw = getHeaderFilterRawValue(combo, normalizedField);
      if (!raw) continue;
      const num = parseHeaderFilterNumber(raw);
      if (num == null) {
        if (isSpreadsheetErrorToken(raw)) continue;
        return { enabled: false, count: 0, min: null, max: null };
      }
      count += 1;
      if (min == null || num < min) min = num;
      if (max == null || num > max) max = num;
    }
    return { enabled: count > 0, count, min, max };
  }

  function isValidHeaderNumericFilter(op, v1, v2) {
    const key = String(op || '').trim().toLowerCase();
    const n1 = parseHeaderFilterNumber(v1);
    const n2 = parseHeaderFilterNumber(v2);
    if (!key) return false;
    if (key === 'between') {
      return n1 != null && n2 != null;
    }
    return n1 != null;
  }

  function ensureHeaderFilterFlyout() {
    let flyout = qs('comboHeaderFilterFlyout');
    if (flyout) return flyout;
    flyout = document.createElement('div');
    flyout.id = 'comboHeaderFilterFlyout';
    flyout.className = 'combo-header-filter-flyout hidden';
    flyout.innerHTML = `
      <div class="combo-header-filter-numeric">
        <div class="combo-header-filter-numeric-title" data-label-key="context_filter_numeric"></div>
        <div class="combo-header-filter-numeric-row">
          <select id="comboHeaderFlyoutNumericOp" class="combo-header-filter-numeric-op"></select>
          <input id="comboHeaderFlyoutNumericV1" class="combo-header-filter-numeric-input" type="text" inputmode="decimal" autocomplete="off" />
          <input id="comboHeaderFlyoutNumericV2" class="combo-header-filter-numeric-input" type="text" inputmode="decimal" autocomplete="off" />
        </div>
      </div>
      <div class="combo-header-filter-actions">
        <button type="button" class="combo-header-filter-btn" data-action="apply-numeric-filter" data-label-key="context_filter_ok"></button>
        <button type="button" class="combo-header-filter-btn" data-action="cancel-numeric-filter" data-label-key="context_filter_cancel"></button>
      </div>
    `;
    document.body.appendChild(flyout);

    flyout.addEventListener('click', (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest('.combo-header-filter-btn[data-action]') : null;
      if (!btn || btn.disabled) return;
      ev.preventDefault();
      const action = String(btn.dataset.action || '');
      if (action === 'apply-numeric-filter') {
        applyHeaderNumericFilterSelection();
      } else if (action === 'cancel-numeric-filter') {
        closeHeaderFilterFlyout();
      }
    });
    flyout.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeHeaderFilterFlyout();
        return;
      }
      if (ev.key === 'Enter') {
        ev.preventDefault();
        applyHeaderNumericFilterSelection();
      }
    });

    const op = flyout.querySelector('#comboHeaderFlyoutNumericOp');
    if (op) {
      op.addEventListener('change', (ev) => {
        state.headerContextMenu.numericOp = String(ev.target.value || 'eq');
        renderHeaderNumericFilterControls();
      });
    }
    const v1 = flyout.querySelector('#comboHeaderFlyoutNumericV1');
    if (v1) {
      v1.addEventListener('input', (ev) => {
        state.headerContextMenu.numericV1 = String(ev.target.value || '');
        updateHeaderNumericFlyoutApplyButtonState();
      });
    }
    const v2 = flyout.querySelector('#comboHeaderFlyoutNumericV2');
    if (v2) {
      v2.addEventListener('input', (ev) => {
        state.headerContextMenu.numericV2 = String(ev.target.value || '');
        updateHeaderNumericFlyoutApplyButtonState();
      });
    }
    return flyout;
  }

  function positionHeaderFilterFlyout(flyout, anchorEl) {
    if (!flyout) return;
    const menu = qs('comboHeaderContextMenu');
    const anchorRect = anchorEl && anchorEl.getBoundingClientRect
      ? anchorEl.getBoundingClientRect()
      : (menu ? menu.getBoundingClientRect() : null);
    if (!anchorRect) return;
    const margin = 6;
    flyout.classList.remove('hidden');
    flyout.style.visibility = 'hidden';
    flyout.style.left = '0px';
    flyout.style.top = '0px';
    const rect = flyout.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    let x = anchorRect.right + 4;
    let y = anchorRect.top - 4;
    if (x + rect.width > vw - margin) {
      x = anchorRect.left - rect.width - 4;
    }
    x = Math.max(margin, Math.min(x, vw - rect.width - margin));
    y = Math.max(margin, Math.min(y, vh - rect.height - margin));
    flyout.style.left = `${Math.round(x)}px`;
    flyout.style.top = `${Math.round(y)}px`;
    flyout.style.visibility = '';
  }

  function closeHeaderFilterFlyout() {
    const flyout = qs('comboHeaderFilterFlyout');
    if (!flyout) return;
    flyout.classList.add('hidden');
    flyout.style.visibility = '';
  }

  function updateHeaderNumericFlyoutApplyButtonState() {
    const flyout = qs('comboHeaderFilterFlyout');
    if (!flyout) return;
    const applyBtn = flyout.querySelector('.combo-header-filter-btn[data-action="apply-numeric-filter"]');
    if (!applyBtn) return;
    const valid = state.headerContextMenu.numericEnabled
      && isValidHeaderNumericFilter(
        state.headerContextMenu.numericOp,
        state.headerContextMenu.numericV1,
        state.headerContextMenu.numericV2,
      );
    applyBtn.disabled = !valid;
  }

  function renderHeaderNumericFilterControls() {
    const flyout = ensureHeaderFilterFlyout();
    const opSelect = flyout.querySelector('#comboHeaderFlyoutNumericOp');
    const v1Input = flyout.querySelector('#comboHeaderFlyoutNumericV1');
    const v2Input = flyout.querySelector('#comboHeaderFlyoutNumericV2');
    if (!opSelect || !v1Input || !v2Input) return;
    const lang = getComboLang();
    const options = [
      { value: 'eq', key: 'context_filter_num_eq' },
      { value: 'ne', key: 'context_filter_num_ne' },
      { value: 'gt', key: 'context_filter_num_gt' },
      { value: 'gte', key: 'context_filter_num_gte' },
      { value: 'lt', key: 'context_filter_num_lt' },
      { value: 'lte', key: 'context_filter_num_lte' },
      { value: 'between', key: 'context_filter_num_between' },
    ];
    const selectedOp = String(state.headerContextMenu.numericOp || 'eq');
    opSelect.innerHTML = options
      .map((opt) => `<option value="${opt.value}" ${opt.value === selectedOp ? 'selected' : ''}>${escapeHtml(comboT(`ui.${opt.key}`, lang) || opt.value)}</option>`)
      .join('');
    v1Input.value = String(state.headerContextMenu.numericV1 || '');
    v2Input.value = String(state.headerContextMenu.numericV2 || '');
    v1Input.placeholder = comboT('ui.context_filter_num_v1', lang) || 'Value 1';
    v2Input.placeholder = comboT('ui.context_filter_num_v2', lang) || 'Value 2';
    const between = String(opSelect.value || '') === 'between';
    v2Input.classList.toggle('hidden', !between);
    v2Input.disabled = !between;
    updateHeaderNumericFlyoutApplyButtonState();
    refreshHeaderContextMenuLabels();
  }

  function openHeaderNumericFilterFlyout(anchorEl) {
    if (!state.headerContextMenu.open || !state.headerContextMenu.numericEnabled) return;
    renderHeaderNumericFilterControls();
    const flyout = ensureHeaderFilterFlyout();
    positionHeaderFilterFlyout(flyout, anchorEl);
    const firstInput = flyout.querySelector('#comboHeaderFlyoutNumericV1');
    if (firstInput) firstInput.focus({ preventScroll: true });
  }

  function applyHeaderNumericFilterSelection() {
    const field = resolveHeaderOperationField(state.headerContextMenu.filterField || '');
    const op = String(state.headerContextMenu.numericOp || '').trim();
    const v1 = String(state.headerContextMenu.numericV1 || '').trim();
    const v2 = String(state.headerContextMenu.numericV2 || '').trim();
    if (!field || !state.headerContextMenu.numericEnabled || !isValidHeaderNumericFilter(op, v1, v2)) {
      return;
    }
    restorePreFilterComboOrder();
    state.filters.headerField = field;
    state.filters.headerValues = [];
    state.filters.headerQuery = '';
    state.filters.headerNumeric = {
      field,
      op,
      v1,
      v2,
    };
    applyFilters();
    closeHeaderContextMenu({ restoreFocus: true });
  }

  function updateHeaderContextApplyButtonState() {
    const menu = qs('comboHeaderContextMenu');
    if (!menu) return;
    const applyBtn = menu.querySelector('.combo-header-filter-btn[data-action="apply-filter"]');
    if (!applyBtn) return;
    const selected = new Set(Array.isArray(state.headerContextMenu.selectedValues) ? state.headerContextMenu.selectedValues : []);
    applyBtn.disabled = selected.size === 0;
  }

  function comboMatchesHeaderNumericFilter(combo, filterField, numericFilter) {
    const field = resolveHeaderOperationField(filterField);
    if (!field) return true;
    if (!numericFilter || typeof numericFilter !== 'object') return true;
    const op = String(numericFilter.op || '').trim().toLowerCase();
    const v1 = parseHeaderFilterNumber(numericFilter.v1);
    const v2 = parseHeaderFilterNumber(numericFilter.v2);
    if (!isValidHeaderNumericFilter(op, v1, v2)) return true;
    const value = parseHeaderFilterNumber(getHeaderFilterRawValue(combo, field));
    if (value == null) return false;
    if (op === 'eq') return value === Number(v1);
    if (op === 'ne') return value !== Number(v1);
    if (op === 'gt') return value > Number(v1);
    if (op === 'gte') return value >= Number(v1);
    if (op === 'lt') return value < Number(v1);
    if (op === 'lte') return value <= Number(v1);
    if (op === 'between') {
      const min = Math.min(Number(v1), Number(v2));
      const max = Math.max(Number(v1), Number(v2));
      return value >= min && value <= max;
    }
    return true;
  }

  function getHeaderFilterOptions(field) {
    const lang = getComboLang();
    const blankLabel = comboT('ui.context_filter_blank', lang) || '(Blank)';
    const valueSet = new Set();
    state.combos.forEach((combo) => {
      if (!combo || typeof combo !== 'object') return;
      valueSet.add(getHeaderFilterRawValue(combo, field));
    });
    const options = Array.from(valueSet).map((value) => ({
      value,
      label: value || blankLabel,
      isBlank: !value,
    }));
    options.sort((a, b) => {
      if (a.isBlank && !b.isBlank) return -1;
      if (!a.isBlank && b.isBlank) return 1;
      return String(a.label || '').localeCompare(String(b.label || ''), 'ja', { numeric: true, sensitivity: 'base' });
    });
    return options;
  }

  function getHeaderContextFilteredOptions() {
    const options = Array.isArray(state.headerContextMenu.filterOptions) ? state.headerContextMenu.filterOptions : [];
    const query = String(state.headerContextMenu.searchText || '').trim().toLowerCase();
    if (!query) return options;
    const normalizedQuery = normalizeHeaderFilterSearchToken(query);
    return options.filter((opt) => {
      const label = String(opt.label || '').toLowerCase();
      const value = String(opt.value || '').toLowerCase();
      if (label.includes(query) || value.includes(query)) return true;
      if (!normalizedQuery) return false;
      return normalizeHeaderFilterSearchToken(opt.label).includes(normalizedQuery)
        || normalizeHeaderFilterSearchToken(opt.value).includes(normalizedQuery);
    });
  }

  function toggleHeaderContextSelectAll(checked) {
    const visibleOptions = getHeaderContextFilteredOptions();
    const current = new Set(Array.isArray(state.headerContextMenu.selectedValues) ? state.headerContextMenu.selectedValues : []);
    visibleOptions.forEach((opt) => {
      if (checked) current.add(opt.value);
      else current.delete(opt.value);
    });
    state.headerContextMenu.selectedValues = Array.from(current);
    renderHeaderContextFilterOptions();
  }

  function renderHeaderContextFilterOptions() {
    const menu = qs('comboHeaderContextMenu');
    if (!menu) return;
    const optionsWrap = menu.querySelector('#comboHeaderFilterOptions');
    if (!optionsWrap) return;
    const visibleOptions = getHeaderContextFilteredOptions();
    const selected = new Set(Array.isArray(state.headerContextMenu.selectedValues) ? state.headerContextMenu.selectedValues : []);
    const lang = getComboLang();
    optionsWrap.innerHTML = '';

    const selectAllRow = document.createElement('label');
    selectAllRow.className = 'combo-header-filter-option combo-header-filter-option-all';
    const selectAllInput = document.createElement('input');
    selectAllInput.type = 'checkbox';
    selectAllInput.dataset.role = 'select-all';
    const visibleCount = visibleOptions.length;
    const selectedVisibleCount = visibleOptions.reduce((sum, opt) => sum + (selected.has(opt.value) ? 1 : 0), 0);
    selectAllInput.checked = visibleCount > 0 && selectedVisibleCount === visibleCount;
    selectAllInput.indeterminate = selectedVisibleCount > 0 && selectedVisibleCount < visibleCount;
    const selectAllText = document.createElement('span');
    selectAllText.textContent = comboT('ui.context_filter_select_all', lang) || '(Select All)';
    selectAllRow.appendChild(selectAllInput);
    selectAllRow.appendChild(selectAllText);
    optionsWrap.appendChild(selectAllRow);

    visibleOptions.forEach((opt) => {
      const row = document.createElement('label');
      row.className = 'combo-header-filter-option';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.dataset.role = 'value';
      input.dataset.value = opt.value;
      input.checked = selected.has(opt.value);
      const text = document.createElement('span');
      text.textContent = opt.label;
      row.appendChild(input);
      row.appendChild(text);
      optionsWrap.appendChild(row);
    });

    updateHeaderContextApplyButtonState();
  }

  function countVisibleComboGroups() {
    let count = 0;
    state.groups.forEach((group) => {
      if (!group) return;
      if (group._filterVisible === false) return;
      count += 1;
    });
    return count;
  }

  function countDisplayedComboGroups() {
    let count = 0;
    state.groups.forEach((group) => {
      if (!group || !Array.isArray(group.rowList)) return;
      const commandRow = group.rowList.find((row) => (
        row
        && row.dataset
        && String(row.dataset.rowLabel || '').trim() === 'command'
      ));
      if (!commandRow) return;
      if (commandRow.style.display === 'none') return;
      count += 1;
    });
    return count;
  }

  function applyHeaderContextFilterSelection() {
    restorePreFilterComboOrder();
    const field = resolveHeaderOperationField(state.headerContextMenu.filterField || '');
    const options = Array.isArray(state.headerContextMenu.filterOptions) ? state.headerContextMenu.filterOptions : [];
    const selected = Array.isArray(state.headerContextMenu.selectedValues) ? state.headerContextMenu.selectedValues.slice() : [];
    const query = String(state.headerContextMenu.searchText || '').trim();
    if (!field) {
      closeHeaderContextMenu({ restoreFocus: true });
      return;
    }
    const hasExplicitValueSubset = selected.length > 0 && selected.length < options.length;
    if (hasExplicitValueSubset) {
      state.filters.headerField = field;
      state.filters.headerValues = selected;
      state.filters.headerQuery = '';
      state.filters.headerNumeric = { field: '', op: '', v1: '', v2: '' };
    } else if (query) {
      // Query inside context menu should filter by matched option values.
      // This matches the option list behavior and avoids mismatches with display labels.
      const filteredOptions = getHeaderContextFilteredOptions();
      const filteredValues = filteredOptions.map((opt) => opt.value);
      if (filteredValues.length > 0 && filteredValues.length < options.length) {
        state.filters.headerField = field;
        state.filters.headerValues = filteredValues;
        state.filters.headerQuery = '';
        state.filters.headerNumeric = { field: '', op: '', v1: '', v2: '' };
      } else if (filteredValues.length === 0) {
        state.filters.headerField = field;
        state.filters.headerValues = [];
        state.filters.headerQuery = query;
        state.filters.headerNumeric = { field: '', op: '', v1: '', v2: '' };
      } else {
        state.filters.headerField = '';
        state.filters.headerValues = [];
        state.filters.headerQuery = '';
        state.filters.headerNumeric = { field: '', op: '', v1: '', v2: '' };
      }
    } else {
      state.filters.headerField = '';
      state.filters.headerValues = [];
      state.filters.headerQuery = '';
      state.filters.headerNumeric = { field: '', op: '', v1: '', v2: '' };
    }
    applyHeaderFilterSort();
    applyFilters();
    const total = Array.isArray(state.combos) ? state.combos.length : 0;
    const loaded = state.groups.length;
    const hasHeaderFilterApplied = (
      String(state.filters.headerField || '').trim() === field
      && (
        (Array.isArray(state.filters.headerValues) && state.filters.headerValues.length > 0)
        || String(state.filters.headerQuery || '').trim().length > 0
      )
    );
    if (
      hasHeaderFilterApplied
      && total > loaded
      && countDisplayedComboGroups() === 0
      && !state.loadingMore
    ) {
      void loadMoreComboRows(Math.min(LOAD_MORE_CHUNK, total - loaded));
    }
    scrollComboTableToTop();
    closeHeaderContextMenu({ restoreFocus: true });
  }

  function positionHeaderContextMenu(menu, clientX, clientY) {
    if (!menu) return;
    const margin = 6;
    menu.style.left = '0px';
    menu.style.top = '0px';
    menu.classList.remove('hidden');
    menu.setAttribute('aria-hidden', 'false');
    menu.style.visibility = 'hidden';
    const rect = menu.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    const maxX = Math.max(margin, vw - rect.width - margin);
    const maxY = Math.max(margin, vh - rect.height - margin);
    const x = Math.min(Math.max(margin, Math.round(clientX || margin)), maxX);
    const y = Math.min(Math.max(margin, Math.round(clientY || margin)), maxY);
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    menu.style.visibility = '';
  }

  function getHeaderContextColumns(field, headerCell) {
    // Prefer stable base column metadata so hidden/compacted columns do not shift mapping.
    if (headerCell && headerCell.dataset) {
      const baseStart = Number.parseInt(headerCell.dataset.baseColStart || '', 10);
      const baseSpan = Math.max(1, Number.parseInt(headerCell.dataset.baseColspan || '', 10) || 1);
      if (Number.isFinite(baseStart) && baseStart > 0) {
        const columns = [];
        for (let col = baseStart; col < baseStart + baseSpan; col += 1) {
          if (col > 1) columns.push(col);
        }
        if (columns.length) return columns;
      }
    }

    // Fallback to matrix position when base metadata is unavailable.
    const table = headerCell && headerCell.closest ? headerCell.closest('table') : null;
    if (table && headerCell) {
      const rows = Array.from(table.rows || []);
      if (rows.length) {
        const { cellPositions } = buildCellMatrixFromRows(rows, { table });
        const pos = cellPositions.get(headerCell);
        if (pos) {
          const columns = [];
          const start = Number(pos.col) || 0;
          const span = Math.max(1, Number(pos.colspan) || 1);
          for (let col = start; col < start + span; col += 1) {
            if (col > 1) columns.push(col);
          }
          if (columns.length) return columns;
        }
      }
    }

    const fieldMap = getFieldColumnMap();
    const mappedCol = Number(fieldMap.get(field) || 0);
    if (mappedCol > 1) return [mappedCol];
    return [];
  }

  function normalizeColumnIndexes(columns) {
    return Array.from(new Set((columns || [])
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > 1)))
      .sort((a, b) => a - b);
  }

  function getSelectedColumnIndexes(fallbackColumns = []) {
    const selected = normalizeColumnIndexes(Array.from(state.selectedColumns || []));
    if (selected.length) return selected;
    return normalizeColumnIndexes(fallbackColumns);
  }

  function refreshSelectedHeaderColumns() {
    const getStableColumnRange = (cell, pos) => {
      const baseStart = Number.parseInt(cell && cell.dataset ? cell.dataset.baseColStart || '' : '', 10);
      const baseSpan = Math.max(1, Number.parseInt(cell && cell.dataset ? cell.dataset.baseColspan || '' : '', 10) || 1);
      if (Number.isFinite(baseStart) && baseStart > 0) {
        return { start: baseStart, span: baseSpan };
      }
      if (!pos) return null;
      const start = Number(pos.col) || 0;
      const span = Math.max(1, Number(pos.colspan) || 1);
      if (start <= 0) return null;
      return { start, span };
    };

    const selected = new Set(getSelectedColumnIndexes());
    const tables = [ui.table, ui.headerTable].filter(Boolean);
    tables.forEach((table) => {
      table.querySelectorAll('.combo-sortable[data-sort-field]').forEach((cell) => {
        const field = String(cell.dataset ? cell.dataset.sortField || '' : '').trim();
        const columns = getHeaderContextColumns(field, cell);
        const on = columns.some((col) => selected.has(col));
        cell.classList.toggle('combo-header-selected', on);
      });
      table.querySelectorAll('.combo-column-selected').forEach((cell) => {
        cell.classList.remove('combo-column-selected');
      });
      if (!selected.size) return;
      const rows = Array.from(table.rows || []);
      if (!rows.length) return;
      const { cellPositions } = buildCellMatrixFromRows(rows, { table });
      rows.forEach((row) => {
        Array.from(row.children || []).forEach((cell) => {
          const pos = cellPositions.get(cell);
          const range = getStableColumnRange(cell, pos);
          if (!range) return;
          let hit = false;
          for (let col = range.start; col < range.start + range.span; col += 1) {
            if (selected.has(col)) {
              hit = true;
              break;
            }
          }
          if (hit) cell.classList.add('combo-column-selected');
        });
      });
    });
  }

  function setSelectedColumns(columns, options = {}) {
    const normalized = normalizeColumnIndexes(columns);
    state.selectedColumns = new Set(normalized);
    if (normalized.length) {
      state.colSelectAnchor = Number.isFinite(Number(options.anchorIndex))
        ? Number(options.anchorIndex)
        : normalized[normalized.length - 1];
    } else {
      state.colSelectAnchor = -1;
    }
    refreshSelectedHeaderColumns();
  }

  function handleColumnSelectionRequest(cell, ev) {
    if (!cell) return;
    const field = String(cell.dataset ? cell.dataset.sortField || '' : '').trim();
    const currentCols = normalizeColumnIndexes(getHeaderContextColumns(field, cell));
    if (!currentCols.length) return;
    const pivot = currentCols[0];
    const shift = !!(ev && ev.shiftKey);
    const toggle = !!(ev && (ev.ctrlKey || ev.metaKey));
    if (shift && state.colSelectAnchor > 1) {
      const min = Math.min(state.colSelectAnchor, pivot);
      const max = Math.max(state.colSelectAnchor, pivot);
      const range = [];
      for (let c = min; c <= max; c += 1) range.push(c);
      setSelectedColumns(range, { anchorIndex: state.colSelectAnchor });
      return;
    }
    if (toggle) {
      const next = new Set(getSelectedColumnIndexes(currentCols));
      currentCols.forEach((col) => {
        if (next.has(col) && next.size > 1) next.delete(col);
        else next.add(col);
      });
      setSelectedColumns(Array.from(next), { anchorIndex: pivot });
      return;
    }
    setSelectedColumns(currentCols, { anchorIndex: pivot });
  }

  function getColumnSelectionRange(columns) {
    const normalized = normalizeColumnIndexes(columns);
    if (!normalized.length) return [];
    const min = normalized[0];
    const max = normalized[normalized.length - 1];
    const out = [];
    for (let c = min; c <= max; c += 1) out.push(c);
    return out;
  }

  function clearComboFieldsByColumns(columns) {
    const normalizedCols = normalizeColumnIndexes(columns);
    if (!normalizedCols.length) return false;
    pushUndoHistory('clear-columns');
    const colSet = new Set(normalizedCols);
    const fields = [];
    const fieldMap = getFieldColumnMap();
    fieldMap.forEach((colIndex, field) => {
      if (colSet.has(colIndex)) fields.push(field);
    });
    const uniqueFields = Array.from(new Set(fields));
    if (!uniqueFields.length) return false;
    let changed = false;
    state.combos.forEach((combo) => {
      if (!combo || typeof combo !== 'object') return;
      uniqueFields.forEach((field) => {
        if (field === 'command') {
          if (String(combo.command || '') !== '') {
            combo.command = '';
            changed = true;
          }
          if (String(combo.buttons || '') !== '') {
            combo.buttons = '';
            changed = true;
          }
          return;
        }
        if (String(combo[field] || '') !== '') {
          combo[field] = '';
          changed = true;
        }
      });
    });
    if (!changed) return false;
    persist();
    applyStateToTable();
    updateEmptyGroups();
    applyFilters();
    return true;
  }

  function getConvertibleNegativeFieldsByColumns(columns) {
    const normalizedCols = normalizeColumnIndexes(columns);
    if (!normalizedCols.length) return [];
    const fields = normalizedCols
      .map((col) => getFieldByColumnIndex(col))
      .filter((field) => NEGATIVE_CONVERT_FIELDS.has(String(field || '')));
    return Array.from(new Set(fields));
  }

  function convertComboFieldsToNegativeByColumns(columns) {
    const targetFields = getConvertibleNegativeFieldsByColumns(columns);
    if (!targetFields.length) return false;
    let historyPushed = false;
    let changed = false;
    state.combos.forEach((combo) => {
      if (!combo || typeof combo !== 'object') return;
      targetFields.forEach((field) => {
        const currentRaw = String(combo[field] == null ? '' : combo[field]).trim();
        if (!currentRaw) return;
        const num = parseNumericText(currentRaw);
        if (num == null) return;
        const nextValue = formatNumberText(String(-Math.abs(num)));
        if (nextValue === currentRaw) return;
        if (!historyPushed) {
          pushUndoHistory('to-negative');
          historyPushed = true;
        }
        combo[field] = nextValue;
        changed = true;
      });
    });
    if (!changed) return false;
    const restoreScroll = preserveTableScrollPosition();
    persist();
    applyStateToTable();
    updateEmptyGroups();
    applyFilters();
    restoreScroll();
    return true;
  }

  function getFieldByColumnIndex(columnIndex) {
    const target = Number(columnIndex);
    if (!Number.isFinite(target) || target <= 0) return '';
    const fieldMap = getFieldColumnMap();
    for (const [field, col] of fieldMap.entries()) {
      if (Number(col) === target) return String(field || '');
    }
    return '';
  }

  function resolveHeaderOperationField(field) {
    const raw = String(field || '').trim();
    if (!raw) return '';
    if (raw === '__combo_first__') return 'command';
    return raw;
  }

  function getHeaderContextLabel(headerEl, field) {
    const fromData = headerEl && headerEl.dataset
      ? String(headerEl.dataset.baseLabel || '').trim()
      : '';
    if (fromData) return fromData;
    const fromText = normalizeHeaderLabel(headerEl && headerEl.textContent ? headerEl.textContent : '');
    if (fromText) return fromText;
    return resolveHeaderOperationField(field) || '-';
  }

  function isHeaderFieldEditable(field) {
    const normalized = resolveHeaderOperationField(field);
    if (!normalized) return false;
    if (normalized === 'frame_meter' || normalized === 'command' || normalized === 'buttons' || normalized === 'combo_notes') {
      return true;
    }
    return FIELD_ORDER.includes(normalized);
  }

  function matchesHeaderTextFilter(combo, field, query) {
    const normalizedField = resolveHeaderOperationField(field);
    const queryText = String(query || '').toLowerCase();
    const normalizedQueryToken = normalizeHeaderFilterSearchToken(query);
    if (!normalizedField || !queryText) return true;
    if (normalizedField === 'command' || normalizedField === 'buttons') {
      const raw = String(combo && combo[normalizedField] ? combo[normalizedField] : '');
      if (!raw) return false;
      const canonical = canonicalizeCommandForStorage(raw);
      const localizedJp = localizeCommandForDisplay(canonical, 'jp');
      const localizedEn = localizeCommandForDisplay(canonical, 'en');
      const values = [raw, canonical, localizedJp, localizedEn];
      if (values.some((text) => String(text || '').toLowerCase().includes(queryText))) return true;
      if (!normalizedQueryToken) return false;
      return values.some((text) => normalizeHeaderFilterSearchToken(text).includes(normalizedQueryToken));
    }
    const value = combo && Object.prototype.hasOwnProperty.call(combo, normalizedField) ? combo[normalizedField] : '';
    const text = Array.isArray(value) ? value.join(',') : String(value || '');
    if (text.toLowerCase().includes(queryText)) return true;
    if (!normalizedQueryToken) return false;
    return normalizeHeaderFilterSearchToken(text).includes(normalizedQueryToken);
  }

  function clearComboFieldValuesByHeader(field) {
    const normalizedField = resolveHeaderOperationField(field);
    if (!isHeaderFieldEditable(normalizedField)) return false;
    pushUndoHistory('clear-header-field');
    let changed = false;
    state.combos.forEach((combo) => {
      if (!combo || typeof combo !== 'object') return;
      if (normalizedField === 'command') {
        if (String(combo.command || '') !== '') {
          combo.command = '';
          changed = true;
        }
        if (String(combo.buttons || '') !== '') {
          combo.buttons = '';
          changed = true;
        }
        return;
      }
      if (normalizedField === 'buttons') {
        if (String(combo.buttons || '') !== '') {
          combo.buttons = '';
          changed = true;
        }
        return;
      }
      if (String(combo[normalizedField] || '') !== '') {
        combo[normalizedField] = '';
        changed = true;
      }
    });
    if (!changed) return false;
    const restoreScroll = preserveTableScrollPosition();
    persist();
    applyStateToTable();
    updateEmptyGroups();
    applyFilters();
    restoreScroll();
    return true;
  }

  function getHeaderContextCellFromEvent(ev, table) {
    if (!table || !ev || !ev.target || !ev.target.closest) return null;
    const cell = ev.target.closest('.combo-sortable[data-sort-field], th[data-sort-field], td[data-sort-field]');
    if (!cell || !table.contains(cell)) return null;
    return cell;
  }

  function openHeaderContextMenu(options = {}) {
    const headerEl = options.headerEl || null;
    if (!headerEl) return;
    const field = String((headerEl.dataset && headerEl.dataset.sortField) || '').trim();
    if (!field) return;
    if (state.rowContextMenu && state.rowContextMenu.open) {
      closeRowContextMenu();
    }
    const fallbackColumns = getHeaderContextColumns(field, headerEl);
    const columns = getSelectedColumnIndexes(fallbackColumns);
    const operationField = resolveHeaderOperationField(field);
    const filterField = columns.length === 1
      ? resolveHeaderOperationField(getFieldByColumnIndex(columns[0]))
      : '';
    const headerLabel = getHeaderContextLabel(headerEl, field);
    const menu = ensureHeaderContextMenu();
    refreshHeaderContextMenuLabels();
    const isComboColumnContext = field === '__combo_first__';
    const hasHideTarget = columns.length > 0;
    const alreadyHidden = hasHideTarget && columns.every((col) => state.hiddenColumns.has(col));
    const canClearValues = columns.length > 0;
    const selectedFieldsForNegative = columns
      .map((col) => getFieldByColumnIndex(col))
      .filter((field) => String(field || '').trim().length > 0);
    const canConvertNegative = selectedFieldsForNegative.length > 0
      && selectedFieldsForNegative.every((field) => NEGATIVE_CONVERT_FIELDS.has(field));
    const multiColumn = columns.length > 1;
    const canUseTextFilter = !!filterField;
    const numericMeta = canUseTextFilter ? getHeaderNumericMeta(filterField) : { enabled: false };
    const rangeColumns = getColumnSelectionRange(columns);
    const hasHiddenInRange = rangeColumns.some((col) => state.hiddenColumns.has(col));
    const currentNumeric = state.filters && state.filters.headerNumeric && typeof state.filters.headerNumeric === 'object'
      ? state.filters.headerNumeric
      : {};
    const hasValueFilter = canUseTextFilter
      && String(state.filters.headerField || '') === filterField
      && Array.isArray(state.filters.headerValues)
      && state.filters.headerValues.length > 0;
    const hasTextFilter = canUseTextFilter
      && String(state.filters.headerField || '') === filterField
      && String(state.filters.headerQuery || '').trim().length > 0;
    const hasNumericFilter = canUseTextFilter
      && numericMeta.enabled
      && String(currentNumeric.field || '') === filterField
      && isValidHeaderNumericFilter(currentNumeric.op, currentNumeric.v1, currentNumeric.v2);
    menu.querySelectorAll('.combo-header-context-item').forEach((item) => {
      const action = String(item.dataset.action || '');
      item.classList.toggle('has-submenu', action === 'open-numeric-filter');
      if (action === 'hide-column') {
        item.style.display = isComboColumnContext ? 'none' : '';
        item.disabled = !hasHideTarget || alreadyHidden;
      } else if (action === 'show-column') {
        item.style.display = '';
        item.disabled = !hasHideTarget || !hasHiddenInRange;
      } else if (action === 'sort-asc' || action === 'sort-desc') {
        item.style.display = multiColumn ? 'none' : '';
        item.disabled = !field || multiColumn;
      } else if (action === 'clear-values') {
        item.style.display = '';
        item.disabled = !canClearValues;
      } else if (action === 'to-negative') {
        item.style.display = '';
        item.disabled = !canConvertNegative;
      } else if (action === 'clear-filter') {
        item.style.display = canUseTextFilter ? '' : 'none';
        item.disabled = !(hasValueFilter || hasTextFilter || hasNumericFilter);
        item.classList.toggle('is-active', hasValueFilter || hasTextFilter || hasNumericFilter);
      } else if (action === 'open-numeric-filter') {
        item.style.display = canUseTextFilter && numericMeta.enabled ? '' : 'none';
        item.disabled = !numericMeta.enabled;
        item.classList.toggle('is-active', hasNumericFilter);
      } else {
        item.style.display = '';
        item.disabled = false;
      }
    });

    const filterOptions = getHeaderFilterOptions(filterField);
    const selectedValues = (() => {
      const all = filterOptions.map((item) => item.value);
      if (!filterField) return [];
      const activeField = String(state.filters.headerField || '');
      const activeValues = Array.isArray(state.filters.headerValues) ? state.filters.headerValues : [];
      if (activeField !== filterField || !activeValues.length) {
        return all.slice();
      }
      const allowed = new Set(all);
      const selected = activeValues.filter((value) => allowed.has(String(value)));
      return selected.length ? selected : all.slice();
    })();

    state.headerContextMenu.open = true;
    state.headerContextMenu.field = field;
    state.headerContextMenu.filterField = filterField;
    state.headerContextMenu.label = headerLabel;
    state.headerContextMenu.columns = columns.slice();
    state.headerContextMenu.filterOptions = filterOptions;
    state.headerContextMenu.selectedValues = selectedValues;
    state.headerContextMenu.searchText = '';
    state.headerContextMenu.numericEnabled = !!numericMeta.enabled;
    state.headerContextMenu.numericOp = hasNumericFilter ? String(currentNumeric.op || 'eq') : 'eq';
    state.headerContextMenu.numericV1 = hasNumericFilter ? String(currentNumeric.v1 || '') : '';
    state.headerContextMenu.numericV2 = hasNumericFilter ? String(currentNumeric.v2 || '') : '';
    state.headerContextMenu.headerEl = headerEl;
    state.headerContextMenu.tableEl = options.tableEl || null;
    state.headerContextMenu.returnFocusEl = options.returnFocusEl || headerEl;

    let anchorX = Number(options.clientX);
    let anchorY = Number(options.clientY);
    if (!Number.isFinite(anchorX) || !Number.isFinite(anchorY)) {
      const rect = headerEl.getBoundingClientRect();
      anchorX = rect.left + Math.min(24, Math.max(12, rect.width * 0.2));
      anchorY = rect.top + Math.max(10, rect.height * 0.5);
    }
    positionHeaderContextMenu(menu, anchorX, anchorY);
    const filterWrap = menu.querySelector('.combo-header-filter-wrap');
    if (filterWrap) filterWrap.style.display = canUseTextFilter ? '' : 'none';
    const divider = menu.querySelector('.combo-header-context-divider');
    if (divider) divider.style.display = canUseTextFilter ? '' : 'none';
    const searchInput = menu.querySelector('#comboHeaderFilterSearch');
    if (searchInput) searchInput.value = '';
    closeHeaderFilterFlyout();
    if (canUseTextFilter) {
      renderHeaderContextFilterOptions();
    }
    if (options.focusMenu) {
      const items = getHeaderContextEnabledItems(menu);
      if (items.length) items[0].focus();
      else if (canUseTextFilter && searchInput) searchInput.focus();
    }
  }

  function closeHeaderContextMenu(options = {}) {
    const menu = qs('comboHeaderContextMenu');
    if (menu) {
      menu.classList.add('hidden');
      menu.setAttribute('aria-hidden', 'true');
      menu.style.visibility = '';
    }
    closeHeaderFilterFlyout();
    const restoreFocus = options && options.restoreFocus === true;
    const focusTarget = state.headerContextMenu.returnFocusEl;
    state.headerContextMenu.open = false;
    state.headerContextMenu.field = '';
    state.headerContextMenu.filterField = '';
    state.headerContextMenu.label = '';
    state.headerContextMenu.columns = [];
    state.headerContextMenu.filterOptions = [];
    state.headerContextMenu.selectedValues = [];
    state.headerContextMenu.searchText = '';
    state.headerContextMenu.numericEnabled = false;
    state.headerContextMenu.numericOp = 'eq';
    state.headerContextMenu.numericV1 = '';
    state.headerContextMenu.numericV2 = '';
    state.headerContextMenu.headerEl = null;
    state.headerContextMenu.tableEl = null;
    state.headerContextMenu.returnFocusEl = null;
    if (restoreFocus && focusTarget && typeof focusTarget.focus === 'function') {
      focusTarget.focus({ preventScroll: true });
    }
  }

  function handleHeaderContextAction(action) {
    const field = String(state.headerContextMenu.field || '').trim();
    if (!field) {
      closeHeaderContextMenu();
      return;
    }
    const opField = resolveHeaderOperationField(field);
    const headerLabel = String(state.headerContextMenu.label || opField || '-');
    const selectedColumns = normalizeColumnIndexes(state.headerContextMenu.columns);
    if (action === 'sort-asc' || action === 'sort-desc') {
      applySort(field, action === 'sort-asc' ? 1 : -1);
      closeHeaderContextMenu({ restoreFocus: true });
      return;
    }
    if (action === 'show-column') {
      const rangeColumns = getColumnSelectionRange(selectedColumns);
      if (rangeColumns.length) {
        setComboColumnsHidden(rangeColumns, false);
      }
      closeHeaderContextMenu({ restoreFocus: true });
      return;
    }
    if (action === 'clear-values') {
      if (!selectedColumns.length) {
        closeHeaderContextMenu({ restoreFocus: true });
        return;
      }
      const lang = getComboLang();
      const clearLabel = selectedColumns.length > 1
        ? (lang === 'jp' ? `${selectedColumns.length}列` : `${selectedColumns.length} columns`)
        : headerLabel;
      const ok = window.confirm(comboMsg('context_clear_values_confirm', { field: clearLabel }));
      if (ok) {
        clearComboFieldsByColumns(selectedColumns);
      }
      closeHeaderContextMenu({ restoreFocus: true });
      return;
    }
    if (action === 'to-negative') {
      if (selectedColumns.length) {
        convertComboFieldsToNegativeByColumns(selectedColumns);
      }
      closeHeaderContextMenu({ restoreFocus: true });
      return;
    }
    if (action === 'clear-filter') {
      const filterField = resolveHeaderOperationField(state.headerContextMenu.filterField || '');
      const numeric = state.filters && state.filters.headerNumeric && typeof state.filters.headerNumeric === 'object'
        ? state.filters.headerNumeric
        : {};
      const hasValue = filterField && String(state.filters.headerField || '') === filterField;
      const hasText = hasValue && String(state.filters.headerQuery || '').trim().length > 0;
      const hasNumeric = filterField && String(numeric.field || '') === filterField;
      if (hasValue || hasText || hasNumeric) {
        restorePreFilterComboOrder();
        state.filters.headerField = '';
        state.filters.headerValues = [];
        state.filters.headerQuery = '';
        state.filters.headerNumeric = { field: '', op: '', v1: '', v2: '' };
        applyFilters();
      }
      closeHeaderContextMenu({ restoreFocus: true });
      return;
    }
    if (action === 'open-numeric-filter') {
      const menu = qs('comboHeaderContextMenu');
      const trigger = menu
        ? menu.querySelector('.combo-header-context-item[data-action="open-numeric-filter"]')
        : null;
      openHeaderNumericFilterFlyout(trigger || menu);
      return;
    }
    if (action === 'hide-column') {
      const columns = Array.isArray(state.headerContextMenu.columns)
        ? state.headerContextMenu.columns.filter((col) => Number.isFinite(Number(col)))
        : [];
      if (columns.length) {
        if (state.columnPreset !== 'custom') {
          state.columnPreset = 'custom';
        }
        setComboColumnsHidden(columns, true);
      }
      closeHeaderContextMenu({ restoreFocus: true });
      return;
    }
    closeHeaderContextMenu({ restoreFocus: true });
  }

  function handleHeaderContextMenuRequest(ev) {
    const table = ev.currentTarget;
    const cell = getHeaderContextCellFromEvent(ev, table);
    if (!cell) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.shiftKey || ev.ctrlKey || ev.metaKey) {
      handleColumnSelectionRequest(cell, ev);
    } else {
      const field = String(cell.dataset ? cell.dataset.sortField || '' : '').trim();
      const cellCols = normalizeColumnIndexes(getHeaderContextColumns(field, cell));
      const selectedCols = getSelectedColumnIndexes(cellCols);
      const allInSelection = cellCols.length && cellCols.every((col) => selectedCols.includes(col));
      if (!allInSelection || selectedCols.length <= 1) {
        setSelectedColumns(cellCols, { anchorIndex: cellCols[0] || -1 });
      }
    }
    openHeaderContextMenu({
      headerEl: cell,
      tableEl: table,
      clientX: ev.clientX,
      clientY: ev.clientY,
      returnFocusEl: cell,
      focusMenu: false,
    });
  }

  function handleHeaderContextMenuKeyboardOpen(ev) {
    if (isEditableTargetElement(ev.target)) return;
    const isShiftF10 = ev.shiftKey && ev.key === 'F10';
    const isContextKey = ev.key === 'ContextMenu' || ev.key === 'Apps';
    if (!isShiftF10 && !isContextKey) return;
    const table = ev.currentTarget;
    const target = ev.target && ev.target.closest
      ? ev.target.closest('.combo-sortable[data-sort-field]')
      : null;
    if (!target || !table || !table.contains(target)) return;
    const row = target.closest('tr');
    if (!row || !row.parentElement || row.parentElement.tagName !== 'THEAD') return;
    ev.preventDefault();
    ev.stopPropagation();
    const field = String(target.dataset ? target.dataset.sortField || '' : '').trim();
    const targetCols = normalizeColumnIndexes(getHeaderContextColumns(field, target));
    const selectedCols = getSelectedColumnIndexes(targetCols);
    const allInSelection = targetCols.length && targetCols.every((col) => selectedCols.includes(col));
    if (!allInSelection || selectedCols.length <= 1) {
      setSelectedColumns(targetCols, { anchorIndex: targetCols[0] || -1 });
    }
    openHeaderContextMenu({
      headerEl: target,
      tableEl: table,
      returnFocusEl: target,
      focusMenu: true,
    });
  }

  function handleHeaderContextMenuOutsideClick(ev) {
    if (!state.headerContextMenu.open) return;
    const menu = qs('comboHeaderContextMenu');
    if (menu && menu.contains(ev.target)) return;
    const flyout = qs('comboHeaderFilterFlyout');
    if (flyout && flyout.contains(ev.target)) return;
    if (menu && Number.isFinite(Number(ev.clientX)) && Number.isFinite(Number(ev.clientY))) {
      const rect = menu.getBoundingClientRect();
      if (rect
        && ev.clientX >= rect.left
        && ev.clientX <= rect.right
        && ev.clientY >= rect.top
        && ev.clientY <= rect.bottom) {
        return;
      }
    }
    if (flyout && Number.isFinite(Number(ev.clientX)) && Number.isFinite(Number(ev.clientY))) {
      const flyRect = flyout.getBoundingClientRect();
      if (flyRect
        && ev.clientX >= flyRect.left
        && ev.clientX <= flyRect.right
        && ev.clientY >= flyRect.top
        && ev.clientY <= flyRect.bottom) {
        return;
      }
    }
    closeHeaderContextMenu();
  }

  function handleHeaderContextMenuGlobalKeydown(ev) {
    if (!state.headerContextMenu.open) return;
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    closeHeaderContextMenu({ restoreFocus: true });
  }

  function bindHeaderContextGlobalEvents() {
    if (headerContextMenuBound) return;
    headerContextMenuBound = true;
    document.addEventListener('pointerdown', handleHeaderContextMenuOutsideClick, true);
    document.addEventListener('keydown', handleHeaderContextMenuGlobalKeydown, true);
    window.addEventListener('resize', () => closeHeaderContextMenu());
    window.addEventListener('scroll', (ev) => {
      const menu = qs('comboHeaderContextMenu');
      const flyout = qs('comboHeaderFilterFlyout');
      if (menu && menu.contains(ev.target)) return;
      if (flyout && flyout.contains(ev.target)) return;
      closeHeaderContextMenu();
    }, true);
  }

  function bindComboHeaderContextMenu(table) {
    if (!table) return;
    bindHeaderContextGlobalEvents();
    const tableScroll = qs('comboTableScroll');
    if (tableScroll && tableScroll.dataset.headerContextBound !== 'true') {
      tableScroll.addEventListener('scroll', () => closeHeaderContextMenu(), { passive: true });
      tableScroll.dataset.headerContextBound = 'true';
    }
    if (table.dataset.headerContextBound === 'true') return;
    table.addEventListener('contextmenu', handleHeaderContextMenuRequest);
    table.addEventListener('keydown', handleHeaderContextMenuKeyboardOpen);
    table.dataset.headerContextBound = 'true';
  }

  function handleDedupeCombos() {
    const seen = new Set();
    const filtered = [];
    let dupes = 0;
    const makeKey = (combo) => {
      const fields = [
        'command',
        'buttons',
        'combo_notes',
        'frame_meter',
        'game_version',
        ...FIELD_ORDER,
      ];
      return fields.map((field) => String(combo[field] || '').trim()).join('||');
    };
    state.combos.forEach((combo) => {
      const normalized = { ...defaultCombo(), ...combo };
      if (isComboBlank(normalized)) {
        filtered.push(normalized);
        return;
      }
      const key = makeKey(normalized);
      if (seen.has(key)) {
        dupes += 1;
        return;
      }
      seen.add(key);
      filtered.push(normalized);
    });
    if (dupes === 0) {
      window.alert(comboMsg('dedupe_none'));
      return;
    }
    const ok = window.confirm(comboMsg('dedupe_confirm', { count: dupes }));
    if (!ok) return;
    state.combos = filtered;
    if (isVirtualScrollEnabled()) {
      const fill = Number(state.virtual.avgHeight) || 72;
      state.virtual.rowHeights = new Array(state.combos.length).fill(fill);
      state.virtual.needsPrefixRebuild = true;
    }
    resetRenderLimitForCurrentData();
    const renderTarget = getRenderTargetCount();
    trimGroupCount(renderTarget);
    ensureGroupCount(renderTarget);
    if (!isVirtualScrollEnabled()) {
      while (state.combos.length < state.groups.length) {
        state.combos.push(defaultCombo());
      }
    }
    persist();
    applyStateToTable();
    updateEmptyGroups();
    applyFilters();
    updateLoadMoreControl();
    setSelectedGroup(0);
    if (document.body && document.body.getAttribute('data-view') === 'tree') doRebuildTree();
  }

  function renderRestoreModalList(modal) {
    if (!modal) return;
    const list = modal.querySelector('#comboRestoreList');
    if (!list) return;
    const lang = getComboLang();
    const candidates = Array.isArray(modal._candidates) ? modal._candidates : [];
    const selected = Number.parseInt(modal.dataset.selectedIndex || '0', 10);
    list.innerHTML = candidates.map((item, idx) => {
      const sourceLabel = getRestoreSourceLabel(item.source, lang);
      const when = formatRestoreSavedAt(item.savedAt, lang);
      const activeClass = idx === selected ? ' active' : '';
      return `<button type="button" class="combo-restore-option${activeClass}" data-index="${idx}">
        <span class="source">${sourceLabel}</span>
        <span class="time">${when}</span>
      </button>`;
    }).join('');
    const applyBtn = modal.querySelector('button[data-action="apply"]');
    if (applyBtn) applyBtn.disabled = !candidates.length;
  }

  function openRestoreModal(candidates) {
    return new Promise((resolve) => {
      let modal = qs('comboRestoreModal');
      if (!modal) {
        const lang = getComboLang();
        const title = comboT('ui.restore_title', lang) || 'Choose Restore Source';
        const applyLabel = comboT('ui.restore_apply', lang) || 'Restore';
        const cancelLabel = comboT('ui.restore_cancel', lang) || 'Cancel';
        const noticeText = comboT('ui.restore_notice', lang) || '';
        modal = document.createElement('div');
        modal.id = 'comboRestoreModal';
        modal.className = 'combo-keymap-modal combo-restore-modal hidden';
        modal.innerHTML = `
          <div class="combo-keymap-content combo-restore-content">
            <header>
              <h3>${title}</h3>
            </header>
            <div id="comboRestoreList" class="combo-restore-list"></div>
            <p class="combo-restore-notice">${noticeText}</p>
            <div class="combo-keymap-actions combo-restore-actions">
              <button type="button" data-action="apply">${applyLabel}</button>
              <button type="button" data-action="close">${cancelLabel}</button>
            </div>
          </div>
        `;
        document.body.appendChild(modal);
        modal.addEventListener('click', (ev) => {
          if (ev.target === modal) {
            closeRestoreModal(null);
            return;
          }
          const optionBtn = ev.target.closest('.combo-restore-option');
          if (optionBtn) {
            modal.dataset.selectedIndex = optionBtn.dataset.index || '0';
            renderRestoreModalList(modal);
            return;
          }
          const action = ev.target && ev.target.dataset && ev.target.dataset.action;
          if (action === 'close') {
            closeRestoreModal(null);
            return;
          }
          if (action === 'apply') {
            const idx = Number.parseInt(modal.dataset.selectedIndex || '0', 10);
            const list = Array.isArray(modal._candidates) ? modal._candidates : [];
            const selected = Number.isFinite(idx) && idx >= 0 && idx < list.length ? list[idx] : null;
            closeRestoreModal(selected);
          }
        });
      }
      modal._resolve = resolve;
      modal._candidates = Array.isArray(candidates) ? candidates : [];
      modal.dataset.selectedIndex = '0';
      applyComboUiLabels(getComboLang());
      renderRestoreModalList(modal);
      modal.classList.remove('hidden');
    });
  }

  function closeRestoreModal(selected) {
    const modal = qs('comboRestoreModal');
    if (!modal) return;
    modal.classList.add('hidden');
    const resolve = modal._resolve;
    modal._resolve = null;
    modal._candidates = [];
    if (typeof resolve === 'function') {
      resolve(selected || null);
    }
  }

  function ensureImportTargetModal() {
    let modal = qs('comboImportTargetModal');
    if (modal) return modal;
    const lang = getComboLang();
    modal = document.createElement('div');
    modal.id = 'comboImportTargetModal';
    modal.className = 'combo-keymap-modal combo-import-target-modal hidden';
    modal.innerHTML = `
      <div class="combo-keymap-content combo-import-target-content">
        <header>
          <h3 data-import-target-label="import_target_title">${comboT('ui.import_target_title', lang) || 'Select Import Target'}</h3>
        </header>
        <p class="combo-import-target-desc" data-import-target-label="import_target_desc">${comboT('ui.import_target_desc', lang) || ''}</p>
        <div class="combo-xlsx-map-target-section">
          <div class="combo-xlsx-map-target-heading" data-import-target-label="import_target_label">${comboT('ui.import_target_label', lang) || 'Target Character'}</div>
          <div class="combo-xlsx-map-target-panel">
            <div class="combo-xlsx-map-target">
              <div id="comboImportTargetList" class="combo-xlsx-map-target-list"></div>
            </div>
          </div>
          <div class="combo-xlsx-map-target-actions">
            <button type="button" data-action="target-select-all" data-xlsx-label="xlsx_map_select_all">${comboT('ui.xlsx_map_select_all', lang) || 'Select all'}</button>
            <button type="button" data-action="target-unselect-all" data-xlsx-label="xlsx_map_unselect_all">${comboT('ui.xlsx_map_unselect_all', lang) || 'Unselect all'}</button>
          </div>
        </div>
        <div class="combo-keymap-actions combo-import-target-actions">
          <button type="button" data-action="apply">${comboT('ui.import_target_apply', lang) || 'Import'}</button>
          <button type="button" data-action="cancel">${comboT('ui.import_target_cancel', lang) || 'Close'}</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.addEventListener('click', (ev) => {
      if (ev.target === modal) {
        closeImportTargetModal(null);
        return;
      }
      const actionEl = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
      const action = actionEl && actionEl.dataset ? actionEl.dataset.action : '';
      if (!action) return;
      if (action === 'cancel') {
        closeImportTargetModal(null);
        return;
      }
      if (action === 'target-select-all' || action === 'target-unselect-all') {
        const list = modal.querySelector('#comboImportTargetList');
        if (!list) return;
        const checked = action === 'target-select-all';
        list.querySelectorAll('input.combo-xlsx-map-target-check').forEach((el) => {
          el.checked = checked;
        });
        return;
      }
      if (action === 'apply') {
        const list = modal.querySelector('#comboImportTargetList');
        const values = list
          ? Array.from(list.querySelectorAll('input.combo-xlsx-map-target-check'))
            .filter((el) => el.checked)
            .map((el) => String(el.value || '').trim())
            .filter(Boolean)
          : [];
        if (!values.length) {
          window.alert(comboMsg('xlsx_map_required_target'));
          return;
        }
        closeImportTargetModal(values);
      }
    });
    return modal;
  }

  function closeImportTargetModal(selectedValue) {
    const modal = qs('comboImportTargetModal');
    if (!modal) return;
    modal.classList.add('hidden');
    const resolve = modal._resolve;
    modal._resolve = null;
    modal._options = [];
    if (typeof resolve === 'function') {
      resolve(selectedValue);
    }
  }

  async function chooseImportTarget(slugs) {
    const candidates = Array.isArray(slugs)
      ? slugs.map((slug) => String(slug || '').trim()).filter(Boolean)
      : [];
    const unique = Array.from(new Set(candidates));
    if (!unique.length) return [];
    const modal = ensureImportTargetModal();
    const list = modal.querySelector('#comboImportTargetList');
    if (!list) return unique;
    const currentSlug = resolveCharacterSlug(state.currentCharacter || getCharacterSlugFromUi()) || '';
    const selectedSet = new Set(currentSlug && unique.includes(currentSlug) ? [currentSlug] : unique);
    const rows = unique.map((slug) => {
      const label = getCharacterLabel(slug) || slug;
      const checked = selectedSet.has(slug) ? 'checked' : '';
      return `<label class="combo-xlsx-map-target-item">
        <input type="checkbox" class="combo-xlsx-map-target-check" value="${escapeHtml(slug)}" ${checked}>
        <span>${escapeHtml(label)}</span>
      </label>`;
    });
    list.innerHTML = rows.join('');
    return await new Promise((resolve) => {
      modal._resolve = resolve;
      applyComboUiLabels(getComboLang());
      modal.classList.remove('hidden');
      const first = list.querySelector('input.combo-xlsx-map-target-check');
      if (first) first.focus();
    });
  }

  function getNotationManagerRows(lang) {
    const api = getNotationDictApi();
    if (!api || typeof api.getNotationManagerRows !== 'function') return [];
    return api.getNotationManagerRows(lang || getComboLang());
  }

  function getNotationCanonicalRows(lang) {
    const api = getNotationDictApi();
    if (!api || typeof api.getCanonicalNotationRows !== 'function') return [];
    try {
      const rows = api.getCanonicalNotationRows(lang || getComboLang());
      return Array.isArray(rows) ? rows : [];
    } catch {
      return [];
    }
  }

  function getNotationCustomDisplayRows() {
    const api = getNotationDictApi();
    if (!api || typeof api.getCustomDisplayRows !== 'function') return [];
    try {
      const rows = api.getCustomDisplayRows();
      return Array.isArray(rows) ? rows : [];
    } catch {
      return [];
    }
  }

  function decodeNotationDataValue(value) {
    const raw = String(value || '');
    if (!raw) return '';
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }

  function normalizeDisplayLmTokenInput(rawValue) {
    const raw = String(rawValue || '').replace(/\u00a0/g, ' ').trim();
    if (!raw) return '';
    return canonicalizeCommandForStorage(normalizeDisplayCommandInput(raw, { applyUnknownRules: false })).trim();
  }

  function fillNotationDisplayInputs(lmToken) {
    const modal = qs('comboNotationModal');
    if (!modal) return;
    const api = getNotationDictApi();
    const lmInput = modal.querySelector('#comboNotationDisplayLmInput');
    const jpInput = modal.querySelector('#comboNotationDisplayJpInput');
    const enInput = modal.querySelector('#comboNotationDisplayEnInput');
    const token = normalizeDisplayLmTokenInput(lmToken);
    if (lmInput) lmInput.value = token;
    if (jpInput) jpInput.value = '';
    if (enInput) enInput.value = '';
    if (!token || !api || typeof api.getCustomDisplayForLM !== 'function') return;
    try {
      if (jpInput) jpInput.value = String(api.getCustomDisplayForLM(token, 'jp') || '');
      if (enInput) enInput.value = String(api.getCustomDisplayForLM(token, 'en') || '');
    } catch {
      if (jpInput) jpInput.value = '';
      if (enInput) enInput.value = '';
    }
  }

  function ensureNotationManagerModal() {
    const ensurePreviewActionPlacement = (root) => {
      if (!root) return;
      const section = root.querySelector('.combo-notation-import-preview');
      if (!section) return;
      const wrap = section.querySelector('.combo-notation-import-preview-wrap');
      const actions = section.querySelector('.combo-notation-import-preview-actions');
      if (!wrap || !actions) return;
      if (actions.previousElementSibling === wrap) return;
      section.insertBefore(actions, wrap.nextSibling);
    };
    let modal = qs('comboNotationModal');
    if (modal) {
      ensurePreviewActionPlacement(modal);
      return modal;
    }
    const lang = getComboLang();
    const title = comboT('ui.notation_title', lang) || 'Notation Dictionary (Import)';
    const closeLabel = comboT('ui.notation_close', lang) || 'Close';

    modal = document.createElement('div');
    modal.id = 'comboNotationModal';
    modal.className = 'combo-keymap-modal combo-notation-modal hidden';
    modal.innerHTML = `
      <div class="combo-keymap-content combo-notation-content">
        <header>
          <button type="button" class="tutorial-flow-trigger tutorial-flow-trigger-modal combo-notation-help-trigger"
            data-tutorial-flow="import-notation" aria-label="Notation dictionary guide"
            title="Notation dictionary guide">?</button>
          <h3>${title}</h3>
        </header>
        <div class="combo-notation-import-preview">
          <h4 class="combo-notation-section-title" data-notation-label="notation_import_preview_title">${comboT('ui.notation_import_preview_title', lang) || 'Import Notation Preview'}</h4>
          <p class="combo-notation-test-desc" data-notation-label="notation_import_preview_desc">${comboT('ui.notation_import_preview_desc', lang) || ''}</p>
          <div class="combo-notation-import-preview-wrap">
            <table class="combo-notation-import-preview-table">
              <thead>
                <tr>
                  <th data-notation-label="notation_import_preview_idx">${comboT('ui.notation_import_preview_idx', lang) || '#'}</th>
                  <th data-notation-label="notation_import_preview_input">${comboT('ui.notation_import_preview_input', lang) || 'Input'}</th>
                  <th data-notation-label="notation_import_preview_canonical">${comboT('ui.notation_import_preview_canonical', lang) || 'LM Canonical'}</th>
                  <th data-notation-label="notation_import_preview_buttons">${comboT('ui.notation_import_preview_buttons', lang) || 'Buttons'}</th>
                  <th data-notation-label="notation_import_preview_unknown">${comboT('ui.notation_import_preview_unknown', lang) || 'Unknown'}</th>
                </tr>
              </thead>
              <tbody id="comboNotationImportPreviewBody"></tbody>
            </table>
          </div>
          <div class="combo-notation-import-preview-actions">
            <button type="button" data-action="preview-existing" data-notation-label="notation_preview_existing">${comboT('ui.notation_preview_existing', lang) || 'Reload'}</button>
          </div>
        </div>
        <div class="combo-notation-unknown-manage">
          <h4 class="combo-notation-section-title" data-notation-label="notation_unknown_manage_title">${comboT('ui.notation_unknown_manage_title', lang) || 'Unknown Token Handling'}</h4>
          <p class="combo-notation-test-desc" data-notation-label="notation_unknown_manage_desc">${comboT('ui.notation_unknown_manage_desc', lang) || ''}</p>
          <div class="combo-notation-unknown-wrap">
            <div id="comboNotationUnknownManageBody" class="combo-notation-unknown-grid"></div>
          </div>
          <div class="combo-notation-unknown-actions">
            <button type="button" data-action="unknown-apply" data-notation-label="notation_unknown_apply_existing">${comboT('ui.notation_unknown_apply_existing', lang) || 'Apply'}</button>
          </div>
        </div>
        <div class="combo-keymap-actions">
          <button type="button" data-action="close">${closeLabel}</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.addEventListener('click', (ev) => {
      if (ev.target === modal) {
        closeNotationManager();
        return;
      }
      const action = ev.target && ev.target.dataset && ev.target.dataset.action;
      if (!action) return;
      if (action === 'close') {
        closeNotationManager();
        return;
      }
      if (action === 'add') {
        handleNotationAdd();
        return;
      }
      if (action === 'set-display') {
        handleNotationDisplaySet();
        return;
      }
      if (action === 'clear-display') {
        handleNotationDisplayClear(ev.target.dataset.lm || '');
        return;
      }
      if (action === 'reset') {
        handleNotationReset();
        return;
      }
      if (action === 'export') {
        handleNotationExport();
        return;
      }
      if (action === 'import') {
        const input = qs('comboNotationImportInput');
        if (input) input.click();
        return;
      }
      if (action === 'edit') {
        handleNotationEdit(ev.target.dataset.alias || '');
        return;
      }
      if (action === 'display-edit') {
        handleNotationDisplayEdit(ev.target.dataset.lm || '');
        return;
      }
      if (action === 'delete') {
        handleNotationDelete(ev.target.dataset.alias || '');
        return;
      }
      if (action === 'toggle-default') {
        handleNotationToggleDefault(ev.target.dataset.alias || '', ev.target.checked);
        return;
      }
      if (action === 'unknown-apply') {
        handleNotationUnknownApplyAll({ applyExisting: true }, modal);
        return;
      }
      if (action === 'preview-existing') {
        buildNotationPreviewFromExistingCombos();
        renderNotationImportPreviewRows();
      }
    });

    modal.addEventListener('change', (ev) => {
      const target = ev.target;
      if (!target || !target.classList) return;
      if (target.classList.contains('combo-notation-unknown-check')) {
        handleNotationUnknownCheckboxToggle(target);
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

    const importInput = modal.querySelector('#comboNotationImportInput');
    if (importInput) {
      importInput.addEventListener('change', handleNotationImportFile);
    }

    const testInput = modal.querySelector('#comboNotationTestInput');
    if (testInput) {
      testInput.addEventListener('input', runNotationTestPreview);
    }

    return modal;
  }

  function renderNotationManagerRows() {
    const modal = qs('comboNotationModal');
    if (!modal || modal.classList.contains('hidden')) return;
    const body = modal.querySelector('#comboNotationTableBody');
    if (!body) return;
    const lang = getComboLang();
    const rows = getNotationManagerRows(lang).filter((row) => row.source === 'user');
    state.notationManagerRows = rows.slice();
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="4">-</td></tr>';
      return;
    }
    body.innerHTML = rows.map((row) => {
      const aliasEsc = escapeHtml(row.alias);
      const lmLabel = formatCommandForDisplay(row.lmToken, lang, 'default');
      const lmEsc = escapeHtml(lmLabel);
      const displayHtml = renderNotationButtonsFromCanonical(row.lmToken, lang);
      const lmData = escapeHtml(encodeURIComponent(String(row.lmToken || '')));
      const displayEditBtn = `<button type="button" data-action="display-edit" data-lm="${lmData}">${comboT('ui.notation_display_edit', lang) || 'Edit Display'}</button>`;
      const actions = `${displayEditBtn}
           <button type="button" data-action="edit" data-alias="${aliasEsc}">${comboT('ui.notation_action_edit', lang) || 'Edit'}</button>
           <button type="button" data-action="delete" data-alias="${aliasEsc}">${comboT('ui.notation_action_delete', lang) || 'Delete'}</button>`;
      return `<tr>
        <td>${aliasEsc}</td>
        <td>${lmEsc}</td>
        <td class="combo-notation-buttons"><div class="combo-notation-buttons-wrap">${displayHtml}</div></td>
        <td>${actions}</td>
      </tr>`;
    }).join('');
  }

  function collectDetectedNotationAliasMap() {
    const out = new Map();
    const preview = state.notationImportPreview && typeof state.notationImportPreview === 'object'
      ? state.notationImportPreview
      : null;
    const rows = preview && Array.isArray(preview.rows) ? preview.rows : [];
    rows.forEach((row) => {
      const list = Array.isArray(row && row.replacementSummary) ? row.replacementSummary : [];
      list.forEach((item) => {
        const text = String(item || '').trim();
        const match = text.match(/^(.*?)\s*->\s*(.+)$/);
        if (!match) return;
        const alias = String(match[1] || '').trim();
        const lmToken = canonicalizeCommandForStorage(String(match[2] || '').trim());
        if (!alias || !lmToken) return;
        if (!out.has(lmToken)) out.set(lmToken, new Set());
        out.get(lmToken).add(alias);
      });
    });
    return out;
  }

  function collectUserNotationAliases(lang) {
    return getNotationManagerRows(lang)
      .filter((row) => row.source === 'user')
      .map((row) => String(row && row.alias ? row.alias : '').trim())
      .filter(Boolean);
  }

  function collectDetectedNotationAliases() {
    const out = [];
    const seen = new Set();
    const push = (value) => {
      const alias = String(value || '').trim();
      if (!alias) return;
      const key = alias.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(alias);
    };

    const detectedMap = collectDetectedNotationAliasMap();
    detectedMap.forEach((aliasSet) => {
      Array.from(aliasSet || []).forEach((alias) => push(alias));
    });

    const preview = state.notationImportPreview && typeof state.notationImportPreview === 'object'
      ? state.notationImportPreview
      : null;
    const rows = preview && Array.isArray(preview.rows) ? preview.rows : [];
    rows.forEach((row) => {
      const raw = String(row && row.raw ? row.raw : '');
      if (!raw) return;
      raw
        .split(/[>\n\r,++//||→⇒]+/g)
        .map((part) => String(part || '').trim())
        .filter(Boolean)
        .forEach((part) => {
          const resolved = canonicalizeCommandForStorage(String(normalizeCommandForStorage(part).canonical || ''));
          const direct = canonicalizeCommandForStorage(part);
          const looksJp = /[\u3040-\u30ff\u3400-\u9fff]/.test(part);
          const looksStCr = /\b(?:st|cr|j|jump|f|b)\s*[.,]/i.test(part);
          if (!resolved) return;
          if (resolved !== direct || looksJp || looksStCr) push(part);
        });
    });
    return out;
  }

  function resolveNotationAliasToLmToken(aliasText) {
    const alias = String(aliasText || '').trim();
    if (!alias) return '';
    const normalized = normalizeCommandForStorage(alias);
    return canonicalizeCommandForStorage(String(normalized && normalized.canonical ? normalized.canonical : '')).trim();
  }

  function getNotationInputIconRows(lang) {
    const aliases = [];
    const seen = new Set();
    const pushAlias = (value) => {
      const alias = String(value || '').trim();
      if (!alias) return;
      const key = alias.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      aliases.push(alias);
    };

    collectDetectedNotationAliases().forEach(pushAlias);
    collectUserNotationAliases(lang).forEach(pushAlias);

    const rows = aliases.map((alias) => {
      const lmToken = resolveNotationAliasToLmToken(alias);
      return {
        alias,
        lmToken,
        label: lmToken ? localizeCommandForDisplay(lmToken, lang) : '-',
      };
    });

    const MIN_EDITABLE_ROWS = 12;
    while (rows.length < MIN_EDITABLE_ROWS) {
      rows.push({ alias: '', lmToken: '', label: '-' });
    }

    const notationMapPreferredOrder = [
      // Directional
      '7', '8', '9', '4', '5', '6', '1', '2', '3', '4(タメ)', '2(タメ)', '360',
      // Attack
      'LP', 'MP', 'HP', 'LK', 'MK', 'HK', 'L', 'M', 'H', 'P', 'K', 'SP', 'Auto', '投げ', 'Any',
      // Utility
      'Jump', 'Hold', 'Hold2', 'Hold3', 'BOMB', 'or', '-', '>', '>>', 'DP', 'DI', 'DR', 'CR', '[]',
    ];
    const orderMap = new Map(notationMapPreferredOrder.map((token, idx) => [String(token), idx]));
    const sectionRank = { directional: 0, attack: 1, utility: 2, unmapped: 3 };
    rows.sort((a, b) => {
      const aToken = String(a && a.lmToken ? a.lmToken : '');
      const bToken = String(b && b.lmToken ? b.lmToken : '');
      const aSection = getNotationMapSectionKey(aToken);
      const bSection = getNotationMapSectionKey(bToken);
      const aRank = Object.prototype.hasOwnProperty.call(sectionRank, aSection) ? sectionRank[aSection] : 9;
      const bRank = Object.prototype.hasOwnProperty.call(sectionRank, bSection) ? sectionRank[bSection] : 9;
      if (aRank !== bRank) return aRank - bRank;
      const aIdx = orderMap.has(aToken) ? orderMap.get(aToken) : Number.MAX_SAFE_INTEGER;
      const bIdx = orderMap.has(bToken) ? orderMap.get(bToken) : Number.MAX_SAFE_INTEGER;
      if (aIdx !== bIdx) return aIdx - bIdx;
      const aAlias = String(a && a.alias ? a.alias : '');
      const bAlias = String(b && b.alias ? b.alias : '');
      return aAlias.localeCompare(bAlias, 'en');
    });

    return rows;
  }

  function getNotationMapSectionKey(lmToken) {
    const raw = String(lmToken || '').trim();
    if (!raw) return 'unmapped';
    const token = raw.toUpperCase();
    if (/^[1-9]$/.test(raw) || raw === '4(タメ)' || raw === '2(タメ)' || raw === '360') {
      return 'directional';
    }
    if (
      ['LP', 'MP', 'HP', 'LK', 'MK', 'HK', 'P', 'K', 'L', 'M', 'H', 'SP', 'AUTO', 'PP', 'KK', 'ANY', 'THROW'].includes(token)
      || raw === '投げ'
    ) {
      return 'attack';
    }
    return 'utility';
  }

  function getNotationMapSectionLabel(sectionKey, lang) {
    const active = String(lang || getComboLang() || 'jp').toLowerCase();
    if (active === 'en') {
      if (sectionKey === 'directional') return 'Directional';
      if (sectionKey === 'attack') return 'Attack';
      if (sectionKey === 'unmapped') return 'Unmapped';
      return 'Utility';
    }
    if (sectionKey === 'directional') return '方向';
    if (sectionKey === 'attack') return '攻撃';
    if (sectionKey === 'unmapped') return '未割り当て';
    return 'ユーティリティ';
  }

  function renderNotationMappingRows() {
    const modal = qs('comboNotationModal');
    if (!modal || modal.classList.contains('hidden')) return;
    const body = modal.querySelector('#comboNotationMappingBody');
    if (!body) return;
    const lang = getComboLang();
    const iconRows = getNotationInputIconRows(lang);
    const setsPerRow = 6;
    const colCount = setsPerRow * 3;
    if (!iconRows.length) {
      body.innerHTML = `<tr><td colspan="${colCount}">-</td></tr>`;
      return;
    }
    const userPlaceholder = '-';
    const sectionOrder = ['directional', 'attack', 'utility', 'unmapped'];
    const grouped = new Map(sectionOrder.map((key) => [key, []]));
    iconRows.forEach((row) => {
      const lmToken = canonicalizeCommandForStorage(String(row && row.lmToken ? row.lmToken : ''));
      const section = getNotationMapSectionKey(lmToken);
      if (!grouped.has(section)) grouped.set(section, []);
      grouped.get(section).push(row);
    });
    const rowsHtml = [];
    let mapCounter = 0;
    sectionOrder.forEach((sectionKey) => {
      const sectionRows = grouped.get(sectionKey) || [];
      if (!sectionRows.length) return;
      const sectionLabel = escapeHtml(getNotationMapSectionLabel(sectionKey, lang));
      rowsHtml.push(`<tr class="combo-notation-map-section"><td colspan="${colCount}">${sectionLabel}</td></tr>`);
      for (let i = 0; i < sectionRows.length; i += setsPerRow) {
        const chunk = sectionRows.slice(i, i + setsPerRow);
        const cells = [];
        for (let c = 0; c < setsPerRow; c += 1) {
          const row = chunk[c];
          if (!row) {
            cells.push('<td class="combo-notation-map-cell empty"></td><td class="combo-notation-map-cell empty"></td><td class="combo-notation-map-cell empty"></td>');
            continue;
          }
          const aliasValue = String(row && row.alias ? row.alias : '').trim();
          const lmToken = resolveNotationAliasToLmToken(aliasValue);
          const buttonHtml = lmToken ? renderSingleNotationIconFromCanonical(lmToken, lang) : '-';
          const lmLabel = escapeHtml(lmToken ? formatCommandForDisplay(lmToken, lang, 'default') : '-');
          const mapId = `nmap-${mapCounter++}`;
          cells.push(`
          <td class="combo-notation-map-cell combo-notation-map-cell-buttons combo-notation-buttons" data-map-id="${mapId}"><div class="combo-notation-buttons-wrap">${buttonHtml}</div></td>
          <td class="combo-notation-map-cell combo-notation-map-cell-lm" data-map-id="${mapId}">${lmLabel}</td>
          <td class="combo-notation-map-cell combo-notation-map-cell-user"><input type="text" class="combo-notation-map-input" data-map-id="${mapId}" value="${escapeHtml(aliasValue)}" placeholder="${userPlaceholder}"></td>
        `);
        }
        rowsHtml.push(`<tr>${cells.join('')}</tr>`);
      }
    });
    body.innerHTML = rowsHtml.join('');
  }

  function renderNotationButtonsFromCanonical(canonicalCommand, lang) {
    const canonical = canonicalizeCommandForStorage(String(canonicalCommand || ''));
    const tokens = parseButtonsValue(canonical);
    if (!tokens.length) {
      return escapeHtml(formatCommandForDisplay(canonical, lang, 'default'));
    }
    return tokens.map((token) => {
      const icon = getButtonIcon(token);
      const label = localizeCommandForDisplay(displayLabelForToken(token), lang);
      if (!icon) {
        return `<span class="btn-token btn-token-fallback">${escapeHtml(label)}</span>`;
      }
      return `<span class="btn-token" data-token="${escapeHtml(token)}" title="${escapeHtml(label)}"><img alt="${escapeHtml(label)}" src="${icon.src}"><span class="btn-token-text">${escapeHtml(label)}</span></span>`;
    }).join('');
  }

  function renderNotationIconsOnlyFromCanonical(canonicalCommand, lang) {
    const canonical = canonicalizeCommandForStorage(String(canonicalCommand || ''));
    const tokens = parseButtonsValue(canonical);
    if (!tokens.length) return '';
    const parts = [];
    tokens.forEach((token) => {
      const icon = getButtonIcon(token);
      if (!icon) return;
      const label = localizeCommandForDisplay(displayLabelForToken(token), lang);
      parts.push(`<span class="btn-token" data-token="${escapeHtml(token)}" title="${escapeHtml(label)}"><img alt="${escapeHtml(label)}" src="${icon.src}"><span class="btn-token-text">${escapeHtml(label)}</span></span>`);
    });
    return parts.join('');
  }

  function pickSingleNotationIconToken(canonicalCommand) {
    const canonical = canonicalizeCommandForStorage(String(canonicalCommand || ''));
    if (!canonical) return '';
    if (getButtonIcon(canonical)) return canonical;
    const tokens = parseButtonsValue(canonical);
    if (!tokens.length) return '';
    const withIcon = tokens.filter((token) => !!getButtonIcon(token));
    if (!withIcon.length) return '';
    const nonDirectional = withIcon.filter((token) => !/^[1-9]$/.test(String(token || '')));
    if (nonDirectional.length) return String(nonDirectional[nonDirectional.length - 1] || '');
    return String(withIcon[withIcon.length - 1] || '');
  }

  function renderSingleNotationIconFromCanonical(canonicalCommand, lang) {
    const token = pickSingleNotationIconToken(canonicalCommand);
    if (!token) {
      return escapeHtml(formatCommandForDisplay(canonicalCommand, lang, 'default') || '-');
    }
    const icon = getButtonIcon(token);
    const label = localizeCommandForDisplay(displayLabelForToken(token), lang);
    if (!icon) {
      return `<span class="btn-token btn-token-fallback">${escapeHtml(label)}</span>`;
    }
    return `<span class="btn-token" data-token="${escapeHtml(token)}" title="${escapeHtml(label)}"><img alt="${escapeHtml(label)}" src="${icon.src}"><span class="btn-token-text">${escapeHtml(label)}</span></span>`;
  }

  function updateNotationMappingPreviewForInput(input) {
    const modal = qs('comboNotationModal');
    if (!modal || !input) return;
    const mapId = String(input.dataset.mapId || '').trim();
    if (!mapId) return;
    const row = input.closest('tr');
    if (!row) return;
    const buttonsCell = row.querySelector(`td.combo-notation-map-cell-buttons[data-map-id="${mapId}"]`);
    const lmCell = row.querySelector(`td.combo-notation-map-cell-lm[data-map-id="${mapId}"]`);
    if (!buttonsCell || !lmCell) return;
    const alias = String(input.value || '').trim();
    const lmToken = resolveNotationAliasToLmToken(alias);
    const lang = getComboLang();
    lmCell.textContent = lmToken ? formatCommandForDisplay(lmToken, lang, 'default') : '-';
    const wrap = buttonsCell.querySelector('.combo-notation-buttons-wrap');
    if (wrap) {
      wrap.innerHTML = lmToken ? renderSingleNotationIconFromCanonical(lmToken, lang) : '-';
    }
  }

  function renderNotationImportPreviewRows() {
    const modal = qs('comboNotationModal');
    if (!modal || modal.classList.contains('hidden')) return;
    const body = modal.querySelector('#comboNotationImportPreviewBody');
    if (!body) return;
    const preview = state.notationImportPreview && typeof state.notationImportPreview === 'object'
      ? state.notationImportPreview
      : null;
    const rows = preview && Array.isArray(preview.rows) ? preview.rows : [];
    const lang = getComboLang();
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="5">-</td></tr>';
      renderNotationUnknownManageRows();
      return;
    }
    body.innerHTML = rows.map((row) => {
      const rowInfo = getNotationImportPreviewRowInfo(row, lang);
      const unknownHtml = rowInfo.unknown.length
        ? rowInfo.unknown.map((item) => `<span class="chip unknown">${escapeHtml(item)}</span>`).join(' <span class="chip-sep">|</span> ')
        : '-';
      return `<tr>
        <td>${Number(row && row.index ? row.index : 0) || '-'}</td>
        <td>${escapeHtml(rowInfo.raw || '-')}</td>
        <td>${escapeHtml(rowInfo.canonical || '-')}</td>
        <td class="combo-notation-buttons"><div class="combo-notation-buttons-wrap">${rowInfo.buttonsHtml}</div></td>
        <td>${unknownHtml}</td>
      </tr>`;
    }).join('');
    renderNotationUnknownManageRows();
  }

  function getNotationImportPreviewRowInfo(row, lang, options = {}) {
    const raw = String(row && row.raw ? row.raw : '').trim();
    const liveNormalized = raw ? normalizeCommandForStorage(raw) : null;
    const canonical = canonicalizeCommandForStorage(String(
      (liveNormalized && liveNormalized.canonical)
      || (row && row.canonical)
      || '',
    ));
    const display = formatCommandForDisplay(canonical, lang);
    const buttonsHtml = renderNotationButtonsFromCanonical(canonical, lang);
    const unknownFromNormalize = Array.isArray(liveNormalized && liveNormalized.unknown)
      ? liveNormalized.unknown
      : [];
    const includeSuppressed = options && options.includeSuppressed === true;
    let unknown = Array.from(new Set([
      ...unknownFromNormalize.map((item) => String(item || '').trim()).filter(Boolean),
      ...collectPreviewSyntaxUnknowns(raw, canonical),
      ...collectButtonParseUnknowns(canonical),
    ])).filter((term) => (
      includeSuppressed
      || !shouldSuppressUnknownNotationTerm(term)
    ));
    unknown = dedupeBracketUnknownTerms(unknown, raw, canonical);
    return {
      raw,
      canonical,
      display,
      buttonsHtml,
      unknown,
    };
  }

  function collectNotationImportUnknownTerms() {
    const preview = state.notationImportPreview && typeof state.notationImportPreview === 'object'
      ? state.notationImportPreview
      : null;
    const rows = preview && Array.isArray(preview.rows) ? preview.rows : [];
    if (!rows.length) return [];
    const lang = getComboLang();
    const terms = [];
    const seen = new Set();
    const push = (value) => {
      const term = String(value || '').trim();
      if (!term) return;
      const key = normalizeNotationUnknownRuleKey(term);
      if (!key || seen.has(key)) return;
      seen.add(key);
      terms.push(term);
    };
    rows.forEach((row) => {
      const info = getNotationImportPreviewRowInfo(row, lang, { includeSuppressed: false });
      info.unknown.forEach((term) => push(term));
    });
    return terms;
  }

  function getNotationUnknownDraftMode(row) {
    if (!row) return '';
    const selected = row.querySelector('.combo-notation-unknown-check:checked');
    return selected ? String(selected.dataset.mode || '').trim() : '';
  }

  function resolveNotationUnknownTestValue(term, mode, replaceInput) {
    const text = String(term || '').trim();
    if (!text) return '';
    const action = normalizeNotationUnknownRuleAction(mode);
    if (action === 'delete') return '';
    if (action === 'replace') {
      return canonicalizeCommandForStorage(String(replaceInput || '').trim());
    }
    return text;
  }

  function buildNotationUnknownTestPreviewHtml(term, mode, replaceInput, lang) {
    const testValue = resolveNotationUnknownTestValue(term, mode, replaceInput);
    if (!testValue) return '';
    const action = normalizeNotationUnknownRuleAction(mode);
    if (action === 'replace') {
      const canonical = canonicalizeCommandForStorage(testValue);
      const buttonsHtml = renderNotationButtonsFromCanonical(canonical, lang);
      if (buttonsHtml && buttonsHtml !== '-') {
        return `<div class="combo-notation-buttons-wrap">${buttonsHtml}</div>`;
      }
      return escapeHtml(canonical);
    }
    return escapeHtml(testValue);
  }

  function updateNotationUnknownDraftRow(row) {
    if (!row) return;
    const mode = getNotationUnknownDraftMode(row);
    const input = row.querySelector('.combo-notation-unknown-input');
    const out = row.querySelector('.combo-notation-unknown-test');
    if (input) input.disabled = false;
    if (!out) return;
    const term = decodeNotationDataValue(String(out.dataset.term || ''));
    const replaceInput = input ? String(input.value || '').trim() : '';
    const previewHtml = buildNotationUnknownTestPreviewHtml(term, mode, replaceInput, getComboLang());
    out.innerHTML = previewHtml;
  }

  function renderNotationUnknownManageRows(modalRoot = null) {
    const modal = modalRoot || qs('comboNotationModal');
    if (!modal) return;
    if (!modalRoot && modal.classList.contains('hidden')) return;
    const body = modal.querySelector('#comboNotationUnknownManageBody')
      || modal.querySelector('#comboXlsxUnknownManageBody');
    if (!body) return;
    const lang = getComboLang();
    const terms = collectNotationImportUnknownTerms();
    if (!terms.length) {
      body.innerHTML = '<div class="combo-notation-unknown-empty">-</div>';
      return;
    }
    const buildRowsHtml = (subset) => subset.map((term) => {
      const rule = getNotationUnknownRule(term);
      const action = normalizeNotationUnknownRuleAction(rule && rule.action) || '';
      const replaceTo = canonicalizeCommandForStorage(String(rule && rule.replaceTo ? rule.replaceTo : '').trim());
      const termData = escapeHtml(encodeURIComponent(term));
      const testHtml = buildNotationUnknownTestPreviewHtml(term, action, replaceTo, lang);
      return `<tr>
        <td data-term-row="1"><span class="chip unknown">${escapeHtml(term)}</span></td>
        <td class="combo-notation-unknown-check-cell" data-term-row="1">
          <input type="checkbox" class="combo-notation-unknown-check" data-mode="ignore" data-term="${termData}"${action === 'ignore' ? ' checked' : ''}>
        </td>
        <td class="combo-notation-unknown-check-cell" data-term-row="1">
          <input type="checkbox" class="combo-notation-unknown-check" data-mode="delete" data-term="${termData}"${action === 'delete' ? ' checked' : ''}>
        </td>
        <td class="combo-notation-unknown-check-cell" data-term-row="1">
          <input type="checkbox" class="combo-notation-unknown-check" data-mode="replace" data-term="${termData}"${action === 'replace' ? ' checked' : ''}>
        </td>
        <td data-term-row="1">
          <input type="text" class="combo-notation-unknown-input" data-term="${termData}" value="${escapeHtml(replaceTo)}" placeholder="e.g. 2LP">
        </td>
        <td class="combo-notation-unknown-test" data-term="${termData}" data-term-row="1">${testHtml}</td>
      </tr>`;
    }).join('');

    const buildTableHtml = (subset) => `
      <table class="combo-notation-unknown-table">
        <thead>
          <tr>
            <th data-notation-label="notation_unknown_term">${comboT('ui.notation_unknown_term', lang) || 'Unknown'}</th>
            <th data-notation-label="notation_unknown_ignore">${comboT('ui.notation_unknown_ignore', lang) || 'Ignore'}</th>
            <th data-notation-label="notation_unknown_delete">${comboT('ui.notation_unknown_delete', lang) || 'Delete'}</th>
            <th data-notation-label="notation_unknown_replace">${comboT('ui.notation_unknown_replace', lang) || 'Replace'}</th>
            <th data-notation-label="notation_unknown_input">${comboT('ui.notation_unknown_input', lang) || 'Input (LM)'}</th>
            <th data-notation-label="notation_unknown_test">${comboT('ui.notation_unknown_test', lang) || 'Test'}</th>
          </tr>
        </thead>
        <tbody>${buildRowsHtml(subset)}</tbody>
      </table>
    `;

    const splitAt = Math.ceil(terms.length / 2);
    const left = terms.slice(0, splitAt);
    const right = terms.slice(splitAt);
    const tables = [left];
    if (right.length) tables.push(right);
    body.innerHTML = tables.map((subset) => buildTableHtml(subset)).join('');
  }

  function setNotationUnknownDraftMode(row, mode, checked) {
    if (!row) return;
    const checks = Array.from(row.querySelectorAll('.combo-notation-unknown-check'));
    if (checked) {
      checks.forEach((cb) => {
        cb.checked = cb.dataset.mode === mode;
      });
    } else {
      checks.forEach((cb) => {
        if (cb.dataset.mode === mode) cb.checked = false;
      });
    }
    updateNotationUnknownDraftRow(row);
  }

  function handleNotationUnknownCheckboxToggle(inputEl) {
    if (!inputEl) return;
    const row = inputEl.closest('tr');
    if (!row) return;
    const mode = String(inputEl.dataset.mode || '').trim();
    if (!mode) return;
    setNotationUnknownDraftMode(row, mode, !!inputEl.checked);
  }

  function handleNotationUnknownInputDraft(inputEl) {
    if (!inputEl) return;
    const row = inputEl.closest('tr');
    if (!row) return;
    if (String(inputEl.value || '').trim()) {
      const replaceCheck = row.querySelector('.combo-notation-unknown-check[data-mode="replace"]');
      if (replaceCheck && !replaceCheck.checked) {
        setNotationUnknownDraftMode(row, 'replace', true);
      }
    }
    updateNotationUnknownDraftRow(row);
  }

  function applyNotationRulesToExistingCombos() {
    const combos = Array.isArray(state.combos) ? state.combos : [];
    if (!combos.length) {
      resetNotationImportPreview();
      return { total: 0, updated: 0 };
    }
    resetNotationImportPreview();
    const lang = getComboLang();
    let total = 0;
    let updated = 0;
    combos.forEach((combo, row) => {
      const rawCommand = String(combo && combo.command ? combo.command : '').trim();
      if (!rawCommand) return;
      const normalized = normalizeCommandForStorage(rawCommand);
      const canonical = canonicalizeCommandForStorage(String(normalized && normalized.canonical ? normalized.canonical : ''));
      recordNotationImportPreview(rawCommand, { ...normalized, canonical });
      total += 1;
      if (canonical !== rawCommand) updated += 1;
      combo.command = canonical;
      combo.buttons = canonical;
      const group = getVisibleGroupForCombo(row);
      if (group && group.inputs) {
        const commandInput = group.inputs.command;
        if (commandInput && commandInput.classList && commandInput.classList.contains('cmd-input')) {
          commandInput.textContent = formatCommandForDisplay(canonical, lang);
        }
        const buttonsInput = group.inputs.buttons;
        if (buttonsInput) renderButtonsInput(buttonsInput, canonical);
      }
      if (canonical.trim()) {
        combo._manual = false;
        ensureComboControlMode(combo, state.controlMode);
        ensureComboAuthoredVersion(combo);
        syncAuthoredVersionInput(row);
      }
      refreshCommandWarning(row);
    });
    if (total > 0) {
      persist();
      updateEmptyGroups();
      applyFilters();
    }
    return { total, updated };
  }

  function handleNotationUnknownApplyAll(options = {}, modalRoot = null) {
    const opts = options || {};
    const applyExisting = opts.applyExisting === true;
    const modal = modalRoot || qs('comboNotationModal');
    if (!modal || modal.classList.contains('hidden')) return;
    const body = modal.querySelector('#comboNotationUnknownManageBody')
      || modal.querySelector('#comboXlsxUnknownManageBody');
    if (!body) return;
    const api = getNotationDictApi();
    const rows = Array.from(body.querySelectorAll('.combo-notation-unknown-table tbody tr'));
    rows.forEach((row) => {
      const checkboxes = Array.from(row.querySelectorAll('.combo-notation-unknown-check'));
      if (!checkboxes.length) return;
      const selected = checkboxes.find((cb) => cb.checked);
      const term = decodeNotationDataValue(String((selected || checkboxes[0]).dataset.term || ''));
      if (!term) return;
      const mode = selected ? String(selected.dataset.mode || '').trim() : '';
      if (!mode) {
        setNotationUnknownRule(term, '');
        return;
      }
      if (mode === 'ignore' || mode === 'delete') {
        setNotationUnknownRule(term, mode, '');
        return;
      }
      if (mode === 'replace') {
        const replaceInput = row.querySelector('.combo-notation-unknown-input');
        const lmToken = canonicalizeCommandForStorage(String(replaceInput && replaceInput.value ? replaceInput.value : '').trim());
        if (!lmToken) {
          setNotationUnknownRule(term, '');
          return;
        }
        setNotationUnknownRule(term, 'replace', lmToken);
        if (api && typeof api.addOrUpdateUserAlias === 'function') {
          try {
            api.addOrUpdateUserAlias(term, lmToken);
          } catch { }
        }
      }
    });
    if (applyExisting) {
      const result = applyNotationRulesToExistingCombos();
      if (!result.total) {
        showExportToast(comboMsg('notation_apply_existing_none'), false, { dim: false });
      } else {
        showExportToast(comboMsg('notation_apply_existing_done', {
          updated: result.updated,
          total: result.total,
        }), false, { dim: false });
      }
    }
    // Preview rows are derived from normalization rules, so refresh after applying.
    renderNotationImportPreviewRows();
    if (modalRoot && modalRoot.id === 'comboXlsxMapModal') {
      renderXlsxMapPreview(modalRoot);
      renderXlsxMapUnknownManage(modalRoot);
    }
  }

  function renderNotationDisplayRows() {
    const modal = qs('comboNotationModal');
    if (!modal || modal.classList.contains('hidden')) return;
    const body = modal.querySelector('#comboNotationDisplayTableBody');
    if (!body) return;
    const rows = getNotationCustomDisplayRows();
    const lang = getComboLang();
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="4">-</td></tr>';
      return;
    }
    body.innerHTML = rows.map((row) => {
      const lmToken = normalizeDisplayLmTokenInput(row && row.lmToken ? row.lmToken : '');
      const lmValue = lmToken || String((row && row.lmToken) || '').trim();
      const jp = String((row && row.jp) || '').trim();
      const en = String((row && row.en) || '').trim();
      const lmEsc = escapeHtml(formatCommandForDisplay(lmValue, lang, 'default'));
      const jpEsc = escapeHtml(jp || '-');
      const enEsc = escapeHtml(en || '-');
      const lmData = escapeHtml(encodeURIComponent(lmValue));
      const editLabel = comboT('ui.notation_display_edit', lang) || 'Edit Display';
      const clearLabel = comboT('ui.notation_display_clear', lang) || 'Clear Display';
      return `<tr>
        <td>${lmEsc}</td>
        <td>${jpEsc}</td>
        <td>${enEsc}</td>
        <td>
          <button type="button" data-action="display-edit" data-lm="${lmData}">${escapeHtml(editLabel)}</button>
          <button type="button" data-action="clear-display" data-lm="${lmData}">${escapeHtml(clearLabel)}</button>
        </td>
      </tr>`;
    }).join('');
  }

  function runNotationTestPreview() {
    const modal = qs('comboNotationModal');
    if (!modal || modal.classList.contains('hidden')) return;
    const input = modal.querySelector('#comboNotationTestInput');
    const outNormalized = modal.querySelector('#comboNotationPreviewNormalized');
    const outReplacements = modal.querySelector('#comboNotationPreviewReplacements');
    const outUnknown = modal.querySelector('#comboNotationPreviewUnknown');
    if (!input || !outNormalized || !outReplacements || !outUnknown) return;
    const raw = String(input.value || '');
    const result = normalizeCommandForStorage(raw);
    const normalizedText = String((result && result.canonical) || '');
    outNormalized.textContent = formatCommandForDisplay(normalizedText, getComboLang());
    const replacements = Array.isArray(result && result.replacements) ? result.replacements : [];
    outReplacements.innerHTML = replacements.length
      ? replacements.map((pair) => `<span class="chip">${escapeHtml(pair.from)} -> ${escapeHtml(formatCommandForDisplay(pair.to, getComboLang()))}</span>`).join(' ')
      : '-';
    const unknown = Array.isArray(result && result.unknown) ? result.unknown : [];
    outUnknown.innerHTML = unknown.length
      ? unknown.map((term) => `<span class="chip unknown">${escapeHtml(term)}</span>`).join(' ')
      : '-';
  }

  function handleNotationDisplaySet() {
    const api = getNotationDictApi();
    if (!api || typeof api.setCustomDisplay !== 'function') return;
    const lmInput = qs('comboNotationDisplayLmInput');
    const jpInput = qs('comboNotationDisplayJpInput');
    const enInput = qs('comboNotationDisplayEnInput');
    const lmToken = normalizeDisplayLmTokenInput(lmInput ? lmInput.value : '');
    const jpLabel = String((jpInput && jpInput.value) || '').trim();
    const enLabel = String((enInput && enInput.value) || '').trim();
    if (!lmToken) {
      window.alert(comboMsg('notation_display_failed'));
      return;
    }
    api.setCustomDisplay(lmToken, jpLabel, enLabel);
    if (lmInput) lmInput.value = lmToken;
    refreshCommandDisplayOnly();
    renderNotationManagerRows();
    renderNotationDisplayRows();
    renderNotationImportPreviewRows();
    runNotationTestPreview();
    showExportToast(comboMsg('notation_display_saved'), false, { dim: false });
  }

  function handleNotationDisplayClear(fromActionValue = '') {
    const api = getNotationDictApi();
    if (!api || typeof api.clearCustomDisplay !== 'function') return;
    const actionToken = normalizeDisplayLmTokenInput(decodeNotationDataValue(fromActionValue));
    const lmInput = qs('comboNotationDisplayLmInput');
    const jpInput = qs('comboNotationDisplayJpInput');
    const enInput = qs('comboNotationDisplayEnInput');
    const inputToken = normalizeDisplayLmTokenInput(lmInput ? lmInput.value : '');
    const lmToken = actionToken || inputToken;
    if (!lmToken) {
      window.alert(comboMsg('notation_display_failed'));
      return;
    }
    api.clearCustomDisplay(lmToken);
    if (lmInput) lmInput.value = lmToken;
    if (jpInput) jpInput.value = '';
    if (enInput) enInput.value = '';
    refreshCommandDisplayOnly();
    renderNotationManagerRows();
    renderNotationDisplayRows();
    renderNotationImportPreviewRows();
    runNotationTestPreview();
    showExportToast(comboMsg('notation_display_cleared'), false, { dim: false });
  }

  function handleNotationDisplayEdit(encodedLmValue) {
    const lmToken = normalizeDisplayLmTokenInput(decodeNotationDataValue(encodedLmValue));
    if (!lmToken) return;
    fillNotationDisplayInputs(lmToken);
    const lmInput = qs('comboNotationDisplayLmInput');
    if (lmInput) lmInput.focus();
  }

  function handleNotationMappingApply() {
    const api = getNotationDictApi();
    if (!api || typeof api.addOrUpdateUserAlias !== 'function') return;
    const modal = qs('comboNotationModal');
    if (!modal) return;
    const inputs = Array.from(modal.querySelectorAll('#comboNotationMappingBody input.combo-notation-map-input'));
    let updated = false;
    inputs.forEach((input) => {
      const alias = String(input && input.value ? input.value : '')
        .split(/[\n,;、]+/)[0];
      const singleAlias = String(alias || '').trim();
      if (!singleAlias) return;
      const lmToken = resolveNotationAliasToLmToken(singleAlias);
      if (!lmToken) return;
      const result = api.addOrUpdateUserAlias(singleAlias, lmToken);
      if (result && result.ok) updated = true;
    });
    if (!updated) return;
    renderNotationMappingRows();
    renderNotationManagerRows();
    runNotationTestPreview();
    showExportToast(comboMsg('notation_add_done'), false, { dim: false });
  }

  function handleNotationAdd() {
    const api = getNotationDictApi();
    if (!api || typeof api.addOrUpdateUserAlias !== 'function') return;
    const aliasInput = qs('comboNotationAliasInput');
    const lmInput = qs('comboNotationLmInput');
    const alias = aliasInput ? aliasInput.value : '';
    const lmToken = lmInput ? lmInput.value : '';
    const result = api.addOrUpdateUserAlias(alias, lmToken);
    if (!result || !result.ok) {
      window.alert(comboMsg('notation_add_failed'));
      return;
    }
    if (aliasInput) aliasInput.value = '';
    if (lmInput) lmInput.value = '';
    renderNotationMappingRows();
    renderNotationManagerRows();
    runNotationTestPreview();
    if (result.warnings && result.warnings.length) {
      showExportToast(comboMsg('notation_add_warning', { warnings: result.warnings.join(', ') }), false, { dim: false });
    } else {
      showExportToast(comboMsg('notation_add_done'), false, { dim: false });
    }
  }

  function handleNotationEdit(alias) {
    const row = state.notationManagerRows.find((item) => item.source === 'user' && item.alias === alias);
    if (!row) return;
    const aliasInput = qs('comboNotationAliasInput');
    const lmInput = qs('comboNotationLmInput');
    if (aliasInput) aliasInput.value = row.alias;
    if (lmInput) lmInput.value = row.lmToken;
    if (aliasInput) aliasInput.focus();
  }

  function handleNotationDelete(alias) {
    const api = getNotationDictApi();
    if (!api || typeof api.removeUserAlias !== 'function') return;
    const ok = window.confirm(comboMsg('notation_delete_confirm'));
    if (!ok) return;
    api.removeUserAlias(alias);
    renderNotationMappingRows();
    renderNotationManagerRows();
    runNotationTestPreview();
  }

  function handleNotationToggleDefault(alias, enabled) {
    const api = getNotationDictApi();
    if (!api) return;
    if (enabled && typeof api.enableDefaultAlias === 'function') {
      api.enableDefaultAlias(alias);
    } else if (!enabled && typeof api.disableDefaultAlias === 'function') {
      api.disableDefaultAlias(alias);
    }
    renderNotationManagerRows();
    runNotationTestPreview();
  }

  function handleNotationReset() {
    const api = getNotationDictApi();
    if (!api || typeof api.resetUserAliases !== 'function') return;
    const ok = window.confirm(comboMsg('notation_reset_confirm'));
    if (!ok) return;
    api.resetUserAliases();
    refreshCommandDisplayOnly();
    fillNotationDisplayInputs('');
    renderNotationMappingRows();
    renderNotationManagerRows();
    renderNotationDisplayRows();
    renderNotationImportPreviewRows();
    runNotationTestPreview();
  }

  function handleNotationExport() {
    const api = getNotationDictApi();
    if (!api || typeof api.exportUserAliasesJSON !== 'function') return;
    const text = api.exportUserAliasesJSON();
    downloadFile('notation_user_overrides.json', 'application/json;charset=utf-8', text);
  }

  async function handleNotationImportFile(ev) {
    const file = ev.target && ev.target.files ? ev.target.files[0] : null;
    if (!file) return;
    try {
      const text = await file.text();
      const api = getNotationDictApi();
      if (!api || typeof api.importUserAliasesJSON !== 'function') return;
      api.importUserAliasesJSON(text);
      refreshCommandDisplayOnly();
      renderNotationMappingRows();
      renderNotationManagerRows();
      renderNotationDisplayRows();
      fillNotationDisplayInputs('');
      renderNotationImportPreviewRows();
      runNotationTestPreview();
      showExportToast(comboMsg('notation_import_done'), false, { dim: false });
    } catch {
      window.alert(comboMsg('notation_import_failed'));
    } finally {
      ev.target.value = '';
    }
  }

  async function openNotationManager() {
    const loaded = await ensureNotationDictionaryLoaded();
    if (!loaded) {
      window.alert(comboMsg('notation_load_failed'));
      return;
    }
    loadNotationUnknownRules();
    const modal = ensureNotationManagerModal();
    if (!modal) return;
    modal.classList.remove('hidden');
    applyComboUiLabels(getComboLang());
    const preview = state.notationImportPreview && typeof state.notationImportPreview === 'object'
      ? state.notationImportPreview
      : null;
    const hasRows = preview && Array.isArray(preview.rows) && preview.rows.length > 0;
    const needsModeRefresh = !!(hasRows
      && preview
      && preview.source === 'existing'
      && String(preview.mode || '') !== String(state.controlMode || 'classic'));
    if (!hasRows || needsModeRefresh) {
      buildNotationPreviewFromExistingCombos();
    }
    renderNotationImportPreviewRows();
    runNotationTestPreview();
  }

  function closeNotationManager() {
    const modal = qs('comboNotationModal');
    if (!modal) return;
    modal.classList.add('hidden');
  }

  async function handleRestoreCombos() {
    try {
      const slug = state.currentCharacter || getCharacterSlugFromUi();
      const candidates = getRestoreCandidates(slug);
      if (!candidates.length) {
        window.alert(comboMsg('restore_no_backup'));
        return;
      }
      const lang = getComboLang();
      const chosen = await openRestoreModal(candidates);
      if (!chosen) return;
      const sourceLabel = getRestoreSourceLabel(chosen.source, lang);
      const ok = window.confirm(comboMsg('restore_confirm', { source: sourceLabel }, lang));
      if (!ok) return;
      snapshotImportBackup(slug);
      state.combos = normalizeStoredCombos(chosen.parsed.combos, {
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
      if (!isVirtualScrollEnabled()) {
        while (state.combos.length < state.groups.length) {
          state.combos.push(defaultCombo());
        }
      }
      state.isDirty = false;
      state.recoverySource = '';
      commitSaveNow(slug);
      applyStateToTable();
      updateEmptyGroups();
      applyFilters();
      updateLoadMoreControl();
      setSelectedGroup(0);
      window.alert(comboMsg('restore_done'));
    } catch {
      window.alert(comboMsg('restore_failed'));
    }
  }

  let comboPostEditRefreshTimer = null;
  let comboPostEditApplyFiltersTimer = null;
  const comboPostEditRefreshRows = new Set();
  const comboPostEditRefreshFields = new Set();

  function hasActiveComplexComboFilters() {
    const search = String(state.filters.search || '').trim().toLowerCase();
    const fieldQuery = String(state.filters.fieldQuery || '').trim().toLowerCase();
    const fieldFilters = state.filters.fieldFields || [];
    const headerFilterField = resolveHeaderOperationField(state.filters.headerField || '');
    const headerFilterQuery = String(state.filters.headerQuery || '').toLowerCase();
    const headerFilterValues = Array.isArray(state.filters.headerValues) ? state.filters.headerValues : [];
    const headerNumericFilter = state.filters && state.filters.headerNumeric && typeof state.filters.headerNumeric === 'object'
      ? state.filters.headerNumeric
      : { field: '', op: '', v1: '', v2: '' };
    const headerNumericField = resolveHeaderOperationField(headerNumericFilter.field || '');
    const hasHeaderValueFilter = !!(headerFilterField && headerFilterValues.length);
    const hasHeaderNumericFilter = !!(
      headerNumericField
      && isValidHeaderNumericFilter(headerNumericFilter.op, headerNumericFilter.v1, headerNumericFilter.v2)
    );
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
    return Boolean(
      search
      || fieldQuery
      || fieldFilters.length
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
      || Object.keys(rangeFilters).length
    );
  }

  function flushComboPostEditRefresh() {
    comboPostEditRefreshTimer = null;
    const rows = Array.from(comboPostEditRefreshRows)
      .map((value) => Number(value))
      .filter((row) => Number.isFinite(row) && row >= 0);
    const touchedFields = Array.from(comboPostEditRefreshFields);
    comboPostEditRefreshRows.clear();
    comboPostEditRefreshFields.clear();
    const needsWarningRefresh = touchedFields.some((field) => (
      field === 'command'
      || field === 'control_mode'
      || field === 'counter_type'
      || field === 'special_condition'
    ));
    if (needsWarningRefresh) {
      rows.forEach((row) => refreshCommandWarning(row));
    }
    if (rows.length && rows.length <= 8) {
      rows.forEach((row) => updateEmptyGroupForRow(row));
    } else if (!rows.length) {
      // no-op
    } else {
      updateEmptyGroups();
    }
    if (hasActiveComplexComboFilters() || touchedFields.includes('control_mode')) {
      if (comboPostEditApplyFiltersTimer != null) {
        window.clearTimeout(comboPostEditApplyFiltersTimer);
        comboPostEditApplyFiltersTimer = null;
      }
      comboPostEditApplyFiltersTimer = window.setTimeout(() => {
        comboPostEditApplyFiltersTimer = null;
        applyFilters();
      }, 0);
    }
    updateComboGameVersionInfo(getComboLang());
  }

  function queueComboPostEditRefresh(row, delayMs = 80, field = '') {
    const rowNumber = Number(row);
    if (Number.isFinite(rowNumber) && rowNumber >= 0) {
      comboPostEditRefreshRows.add(rowNumber);
    }
    const touchedField = String(field || '').trim();
    if (touchedField) comboPostEditRefreshFields.add(touchedField);
    const delay = Math.max(0, Number(delayMs) || 0);
    if (comboPostEditRefreshTimer != null) {
      window.clearTimeout(comboPostEditRefreshTimer);
      comboPostEditRefreshTimer = null;
    }
    comboPostEditRefreshTimer = window.setTimeout(flushComboPostEditRefresh, delay);
  }

  function handleInputChange(ev) {
    const el = ev.target;
    if (!el || !el.dataset || el.dataset.row == null || !el.dataset.field) return;
    if (ev.type === 'change') pushUndoHistory('edit-field');
    const row = Number(el.dataset.row);
    if (!Number.isFinite(row) || row < 0) return;
    const fieldName = String(el.dataset.field || '').trim();
    if (REMOVED_COMBO_FIELDS.includes(fieldName)) return;
    if (!state.combos[row]) state.combos[row] = defaultCombo();
    if (el.classList && el.classList.contains('cmd-input')) {
      if (fieldName !== 'command') return;
      if (ev.type !== 'input') return;
      const sanitized = sanitizeCommandEditableText(el.textContent || '');
      const normalized = normalizeCommandForStorage(normalizeDisplayCommandInput(sanitized));
      const canonical = normalized.canonical;
      state.combos[row].command = canonical;
      setComboFieldSource(state.combos[row], 'command', 'user');
      setComboFieldSource(state.combos[row], 'frame_meter', '');
      markComboDerivedDirty(state.combos[row]);
      syncCommandButtons(row, 'command');
      queueComboPostEditRefresh(row, 220, 'command');
      scheduleCommandInputDerivedSync(row);
      return;
    }
    if (el.tagName === 'SELECT') {
      state.combos[row][el.dataset.field] = el.value;
    } else {
      const field = el.dataset.field;
      if (field === 'special_condition' && el.classList.contains('multi-input')) {
        const raw = getMultiInputRawValue(el) || el.value;
        el.dataset.rawValue = raw;
        el.value = formatSpecialConditionDisplay(raw, getComboLang());
        state.combos[row][field] = raw;
      } else if (NUMERIC_FIELDS.has(field) && ev.type === 'change') {
        const formatted = formatNumberText(el.value);
        el.value = formatted;
        state.combos[row][field] = formatted;
      } else {
        state.combos[row][field] = el.value;
      }
    }
    const sourceField = String(el.dataset.field || '').trim();
    const sourceValue = String(state.combos[row][sourceField] || '').trim();
    if (AUTO_SOURCE_DERIVED_FIELDS.has(sourceField)) {
      if (!sourceValue) setComboFieldSource(state.combos[row], sourceField, '');
      else setComboFieldSource(state.combos[row], sourceField, 'user');
    } else {
      setComboFieldSource(state.combos[row], sourceField, 'user');
    }
    if (el.dataset.field === 'combo_notes' && el.tagName === 'TEXTAREA') {
      autoResizeNotesInput(el);
    }
    if (String(state.combos[row][el.dataset.field] || '').trim()) {
      state.combos[row]._manual = false;
      if (el.dataset.field !== 'game_version') {
        ensureComboAuthoredVersion(state.combos[row]);
        syncAuthoredVersionInput(row);
      }
    }
    if (row === 0 && shouldUseSampleComboForFirstRow()) {
      const firstCombo = state.combos[row];
      if (isBlankComboRowForSample(firstCombo)) {
        setSampleSuppressedForMode(firstCombo, state.controlMode, true);
      }
    }
    const isCommitEvent = ev.type === 'change';
    if (isCommitEvent && (
      el.dataset.field === 'control_mode'
      || el.dataset.field === 'counter_type'
      || el.dataset.field === 'special_condition'
      || el.dataset.field === 'position'
      || AUTO_SOURCE_DERIVED_FIELDS.has(el.dataset.field)
    )) {
      markComboDerivedDirty(state.combos[row]);
      syncDerivedComboFieldsForRow(row, { forceDamage: true, forceSync: true, deferDomWrites: true });
    } else if (isCommitEvent && el.dataset.field !== 'combo_notes') {
      markComboDerivedDirty(state.combos[row]);
    }
    persist();
    queueComboPostEditRefresh(row, isCommitEvent ? 0 : 220, fieldName);
    if (fieldName === 'tags') {
      syncTagsChipsForRow(row);
    } else if (
      fieldName === 'command'
      || fieldName === 'counter_type'
      || fieldName === 'position'
      || fieldName === 'distance'
      || fieldName === 'bo_state'
      || fieldName === 'special_condition'
      || fieldName === 'side_switch'
      || fieldName === 'safe_jump'
      || fieldName === 'oki'
      || fieldName === 'sa_req'
      || fieldName === 'combo_url'
    ) {
      applyAutoTagsForRow(row);
    }
    if (
      fieldName === 'command'
      || fieldName === 'counter_type'
      || fieldName === 'position'
      || fieldName === 'distance'
      || fieldName === 'bo_state'
      || fieldName === 'special_condition'
      || fieldName === 'drive_delta'
      || fieldName === 'drive_req'
      || fieldName === 'sa_req'
      || fieldName === 'drive_efficiency'
      || fieldName === 'carry_distance'
      || String(fieldName || '').startsWith('damage_')
    ) {
      scheduleTopTagRefresh();
    }

    if (fieldName === 'combo_url' && state.frameMeterModal && state.frameMeterModal.open && state.frameMeterModal.rowIndex === row) {
      renderComboDetailsVideoEmbed(state.combos[row] && state.combos[row].combo_url ? state.combos[row].combo_url : '');
    }
  }

  function isComboViewPasteScopeActive(target) {
    if (!ui.comboView || !ui.table) return false;
    if (!ui.comboView.isConnected || !ui.table.isConnected) return false;
    const viewVisible = !!(ui.comboView.getClientRects && ui.comboView.getClientRects().length);
    if (!viewVisible) return false;
    if (target instanceof Element && ui.comboView.contains(target)) return true;
    const activeEl = document.activeElement;
    if (activeEl instanceof Element && ui.comboView.contains(activeEl)) return true;
    if (getSelectedRowIndexes().length || getSelectedColumnIndexes().length) return true;
    return false;
  }

  function readClipboardTextFromPasteEvent(ev) {
    const dt = ev && ev.clipboardData ? ev.clipboardData : null;
    if (!dt || typeof dt.getData !== 'function') return '';
    const text = dt.getData('text/plain');
    return String(text || '');
  }

  function parseClipboardGridText(text) {
    const normalized = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const lines = normalized.split('\n');
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    const rows = lines.map((line) => line.split('\t'));
    const colCount = rows.reduce((max, row) => Math.max(max, row.length), 0);
    return {
      rows,
      rowCount: rows.length,
      colCount,
      hasTab: /\t/.test(normalized),
    };
  }

  function getGridPasteAnchor(target) {
    const selectedRows = getSelectedRowIndexes().slice().sort((a, b) => a - b);
    const selectedColumns = getSelectedColumnIndexes().slice().sort((a, b) => a - b);
    const fieldMap = getFieldColumnMap();
    const anchorEl = target instanceof Element
      ? target.closest('[data-row][data-field]')
      : null;
    const anchorRow = anchorEl ? Number(anchorEl.dataset.row) : NaN;
    const anchorField = anchorEl ? String(anchorEl.dataset.field || '').trim() : '';
    let row = Number.isFinite(anchorRow) && anchorRow >= 0 ? anchorRow : -1;
    let col = anchorField ? Number(fieldMap.get(anchorField) || 0) : 0;
    if (row < 0) {
      const selectedGroup = Number(state.selectedGroup);
      if (selectedRows.length) row = selectedRows[0];
      else if (Number.isFinite(selectedGroup) && selectedGroup >= 0) row = selectedGroup;
      else row = 0;
    }
    if (!col || col <= 0) {
      if (selectedColumns.length) col = selectedColumns[0];
      else col = Number(fieldMap.get('command') || 0);
    }
    if (!col || col <= 0) return null;
    const explicitRows = !anchorEl && selectedRows.length > 1 ? selectedRows : [];
    const explicitColumns = !anchorEl && selectedColumns.length > 1 ? selectedColumns : [];
    return {
      anchorRow: row,
      anchorCol: col,
      explicitRows,
      explicitColumns,
    };
  }

  function resolvePastedSelectValue(field, rawValue) {
    const value = String(rawValue == null ? '' : rawValue).trim();
    if (!value) return '';
    if (field === 'control_mode') {
      const canonical = canonicalControlMode(value);
      if (canonical) return canonical;
    }
    const firstGroup = state.groups && state.groups[0];
    const input = firstGroup && firstGroup.inputs ? firstGroup.inputs[field] : null;
    if (!input || input.tagName !== 'SELECT') return value;
    const normValue = normalizeLabel(value);
    const options = Array.from(input.options || []);
    for (let i = 0; i < options.length; i += 1) {
      const option = options[i];
      if (!option) continue;
      const optionValue = String(option.value || '').trim();
      if (value === optionValue) return optionValue;
      const optionText = String(option.textContent || '').trim();
      if (value === optionText) return optionValue;
      if (normValue && (normalizeLabel(optionValue) === normValue || normalizeLabel(optionText) === normValue)) {
        return optionValue;
      }
    }
    return value;
  }

  function resolvePastedFieldValue(field, rawValue) {
    const text = String(rawValue == null ? '' : rawValue).replace(/\u00a0/g, ' ');
    if (field === 'command') {
      const normalized = normalizeCommandForStorage(text);
      return normalized.canonical;
    }
    if (field === 'buttons') return null;
    if (field === 'special_condition') return text.trim();
    if (NUMERIC_FIELDS.has(field)) return formatNumberText(text.trim());
    return resolvePastedSelectValue(field, text);
  }

  async function applyGridClipboardPaste(rawText, target) {
    const parsed = parseClipboardGridText(rawText);
    if (!parsed.rowCount || !parsed.colCount) return false;
    const matrixLooksGrid = parsed.hasTab || parsed.rowCount > 1;
    if (!matrixLooksGrid) return false;
    const anchor = getGridPasteAnchor(target);
    if (!anchor) return false;
    await ensureNotationDictionaryLoaded();
    const touchedRows = new Set();
    let historyPushed = false;
    let changed = false;
    for (let r = 0; r < parsed.rowCount; r += 1) {
      const rowData = Array.isArray(parsed.rows[r]) ? parsed.rows[r] : [];
      const targetRow = Number.isFinite(anchor.explicitRows[r])
        ? anchor.explicitRows[r]
        : (anchor.anchorRow + r);
      if (!Number.isFinite(targetRow) || targetRow < 0) continue;
      let combo = state.combos[targetRow] || defaultCombo();
      let needsAttach = targetRow >= state.combos.length || !state.combos[targetRow];
      let rowChanged = false;
      for (let c = 0; c < rowData.length; c += 1) {
        const targetCol = Number.isFinite(anchor.explicitColumns[c])
          ? anchor.explicitColumns[c]
          : (anchor.anchorCol + c);
        if (!Number.isFinite(targetCol) || targetCol <= 0) continue;
        const field = getFieldByColumnIndex(targetCol);
        if (!field || field === 'buttons') continue;
        const nextValue = resolvePastedFieldValue(field, rowData[c]);
        if (nextValue == null) continue;
        if (field === 'command') {
          const prevCommand = String(combo.command || '');
          if (prevCommand !== nextValue) {
            if (!historyPushed) {
              pushUndoHistory('paste-grid');
              historyPushed = true;
            }
            if (needsAttach) {
              while (targetRow >= state.combos.length) state.combos.push(defaultCombo());
              combo = state.combos[targetRow] || defaultCombo();
              state.combos[targetRow] = combo;
              needsAttach = false;
            }
            combo.command = nextValue;
            combo.buttons = nextValue;
            rowChanged = true;
          }
          if (String(nextValue || '').trim()) {
            combo._manual = false;
            ensureComboControlMode(combo, state.controlMode);
            ensureComboAuthoredVersion(combo);
          }
          continue;
        }
        const prevValue = String(combo[field] || '');
        if (prevValue !== String(nextValue || '')) {
          if (!historyPushed) {
            pushUndoHistory('paste-grid');
            historyPushed = true;
          }
          if (needsAttach) {
            while (targetRow >= state.combos.length) state.combos.push(defaultCombo());
            combo = state.combos[targetRow] || defaultCombo();
            state.combos[targetRow] = combo;
            needsAttach = false;
          }
          combo[field] = nextValue;
          rowChanged = true;
        }
        if (String(nextValue || '').trim()) {
          combo._manual = false;
          if (field !== 'game_version') ensureComboAuthoredVersion(combo);
        }
      }
      if (rowChanged) {
        markComboDerivedDirty(combo);
        syncDerivedComboFields(combo, { forceDamage: true });
        touchedRows.add(targetRow);
        changed = true;
      }
    }
    if (!changed) return false;
    const touched = Array.from(touchedRows).sort((a, b) => a - b);
    const rangeStart = touched.length ? touched[0] : 0;
    const rangeEnd = touched.length ? (touched[touched.length - 1] + 1) : state.groups.length;
    if (isVirtualScrollEnabled()) {
      persist();
      updateEmptyGroups();
      applyFilters();
      renderVirtualWindow({ force: true });
      updateLoadMoreControl();
    } else {
      resetRenderLimitForCurrentData();
      const renderTarget = getRenderTargetCount();
      trimGroupCount(renderTarget);
      ensureGroupCount(renderTarget);
      while (!isVirtualScrollEnabled() && state.combos.length < state.groups.length) {
        state.combos.push(defaultCombo());
      }
      persist();
      applyStateToTable({ rangeStart, rangeEnd });
      updateEmptyGroups();
      applyFilters();
      updateLoadMoreControl();
    }
    if (touched.length) {
      const active = touched[touched.length - 1];
      setSelectedRows(touched, { scroll: false, activeIndex: active, anchorIndex: active });
    }
    return true;
  }

  function handleComboGridPaste(ev) {
    if (ev.defaultPrevented) return;
    if (!isComboViewPasteScopeActive(ev.target)) return;
    if (isComboModalOpen()) return;
    const text = readClipboardTextFromPasteEvent(ev);
    if (!text) return;
    const parsed = parseClipboardGridText(text);
    const targetEditable = isEditableTargetElement(ev.target);
    const matrixLooksGrid = parsed.hasTab || (parsed.rowCount > 1 && !targetEditable);
    if (!matrixLooksGrid) return;
    ev.preventDefault();
    void applyGridClipboardPaste(text, ev.target);
  }

  function sanitizeCommandEditableText(rawText) {
    return String(rawText || '')
      .replace(/\u00a0/g, ' ')
      .replace(/[\r\n]+/g, ' ');
  }

  function isCommandEditorActiveForRow(rowIndex) {
    const row = Number(rowIndex);
    if (!Number.isFinite(row) || row < 0) return false;
    const active = document.activeElement;
    if (!active || !active.classList || !active.classList.contains('cmd-input')) return false;
    if (String(active.dataset && active.dataset.field ? active.dataset.field : '') !== 'command') return false;
    const activeRow = Number(active.dataset && active.dataset.row != null ? active.dataset.row : NaN);
    return Number.isFinite(activeRow) && activeRow === row;
  }

  function isAnyCommandEditorActive() {
    const active = document.activeElement;
    if (!active || !active.classList || !active.classList.contains('cmd-input')) return false;
    if (String(active.dataset && active.dataset.field ? active.dataset.field : '') !== 'command') return false;
    // Modal / tree-docked command editor uses .cmd-input for hotkeys; when the overlay is
    // closed (display:none) it must not block background table hydration — focus can linger
    // incorrectly in some browsers right after close.
    if (active.id === 'comboDetailsCommandEdit') {
      const overlay = qs('frameMeterOverlay');
      if (!overlay || overlay.classList.contains('hidden')) return false;
    }
    return true;
  }

  function setEditableTextAndKeepCaret(target, text) {
    if (!target) return;
    const next = String(text || '');
    if (target.textContent === next) return;
    target.textContent = next;
    if (document.activeElement !== target) return;
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.selectNodeContents(target);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function focusNextCommandRow(currentRow) {
    const start = Number(currentRow);
    if (!Number.isFinite(start)) return false;
    for (let i = start + 1; i < state.groups.length; i += 1) {
      const group = state.groups[i];
      const input = group && group.inputs ? group.inputs.command : null;
      if (!input || !(input.classList && input.classList.contains('cmd-input'))) continue;
      input.focus();
      setActiveCell(input);
      return true;
    }
    return false;
  }

  function handleCommandInputKeydown(ev) {
    const rawTarget = ev.target;
    if (!rawTarget) return;
    const target = rawTarget.closest ? rawTarget.closest('.cmd-input') : rawTarget;
    if (target && target.classList && target.classList.contains('cmd-input')) {
      if (target.dataset.field !== 'command') return;
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      target.blur();
      const row = Number(target.dataset.row);
      window.setTimeout(() => {
        if (!focusNextCommandRow(row)) {
          target.blur();
        }
      }, 0);
      return;
    }
    if (ev.key !== 'Enter' || ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (!rawTarget.matches || !rawTarget.matches('input[data-field], select[data-field]')) return;
    ev.preventDefault();
    rawTarget.blur();
  }

  function handleComboRowFocusOut(ev) {
    const target = ev.target;
    if (!target || !target.dataset || target.dataset.row == null) return;
    if (target.closest && target.closest('.cmd-input')) {
      handleContentEditableBlur({ target });
    } else if (
      (target.matches && target.matches('input[data-field], select[data-field]'))
      || (target.closest && target.closest('input[data-field], select[data-field]'))
    ) {
      handleInputChange({ target, type: 'change' });
    }
    const row = Number(target.dataset.row);
    if (!Number.isFinite(row) || row < 0) return;
    const next = ev.relatedTarget;
    if (next && next.dataset && next.dataset.row != null) {
      const nextRow = Number(next.dataset.row);
      if (Number.isFinite(nextRow) && nextRow === row) return;
    }
    // Commit handlers (`blur`/`change`/`paste`) already sync derived fields.
    // Keep focusout lightweight to avoid duplicate heavy recomputation.
  }

  function handleCommandPaste(ev) {
    if (ev.defaultPrevented) return;
    const target = ev.target;
    if (!target || !target.classList || !target.classList.contains('cmd-input')) return;
    if (target.dataset.field !== 'command') return;
    const row = Number(target.dataset.row);
    if (!Number.isFinite(row) || row < 0) return;
    window.setTimeout(async () => {
      await ensureNotationDictionaryLoaded();
      const currentTextRaw = target.textContent || '';
      const currentText = sanitizeCommandEditableText(currentTextRaw);
      setEditableTextAndKeepCaret(target, currentText);
      const unknownSet = new Set();
      const normalized = normalizeCommandForStorage(currentText, unknownSet);
      const localized = formatCommandForDisplay(normalized.canonical, getComboLang());
      if (localized !== currentText) {
        target.textContent = localized;
      }
      if (!state.combos[row]) state.combos[row] = defaultCombo();
      const prevCommand = String(state.combos[row].command || '');
      if (prevCommand !== normalized.canonical) {
        pushUndoHistory('paste-command');
      }
      state.combos[row].command = normalized.canonical;
      setComboFieldSource(state.combos[row], 'command', 'user');
      setComboFieldSource(state.combos[row], 'frame_meter', '');
      markComboDerivedDirty(state.combos[row]);
      syncCommandButtons(row, 'command');
      if (normalized.canonical.trim()) {
        state.combos[row]._manual = false;
        ensureComboControlMode(state.combos[row], state.controlMode);
        ensureComboAuthoredVersion(state.combos[row]);
        syncAuthoredVersionInput(row);
      }
      syncDerivedComboFieldsForRow(row, { forceSync: true, forceDamage: true, deferDomWrites: false, renderFrameMeter: false });
      persist();
      queueComboPostEditRefresh(row, 0, 'command');
      notifyNotationUnknown(unknownSet);
    }, 0);
  }

  function handleContentEditableBlur(ev) {
    const rawTarget = ev.target;
    const el = rawTarget && rawTarget.closest ? rawTarget.closest('.cmd-input') : rawTarget;
    if (!el || !el.dataset || el.dataset.row == null || !el.dataset.field) return;
    if (!el.classList.contains('cmd-input')) return;
    const row = Number(el.dataset.row);
    if (!Number.isFinite(row) || row < 0) return;
    if (!state.combos[row]) state.combos[row] = defaultCombo();
    let shouldSyncDerivedForRow = false;
    let didCommitChange = false;
    if (el.dataset.field === 'buttons') {
      return;
    } else {
      const sanitized = sanitizeCommandEditableText(el.textContent || '');
      setEditableTextAndKeepCaret(el, sanitized);
      const raw = normalizeDisplayCommandInput(sanitized);
      if (el.dataset.field === 'command') {
        const normalized = normalizeCommandForStorage(raw);
        const canonical = normalized.canonical;
        const prevValue = String(state.combos[row][el.dataset.field] || '');
        if (prevValue !== canonical) {
          pushUndoHistory('edit-command');
          didCommitChange = true;
        }
        state.combos[row][el.dataset.field] = canonical;
        setComboFieldSource(state.combos[row], el.dataset.field, 'user');
        setComboFieldSource(state.combos[row], 'frame_meter', '');
        if (prevValue !== canonical) {
          markComboDerivedDirty(state.combos[row]);
          shouldSyncDerivedForRow = true;
        }
        const localized = formatCommandForDisplay(canonical, getComboLang());
        if (el.textContent !== localized) {
          el.textContent = localized;
        }
        if (document.activeElement === el) {
          const sel = window.getSelection();
          if (sel) {
            const range = document.createRange();
            range.selectNodeContents(el);
            range.collapse(false);
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }
        syncCommandButtons(row, 'command');
        if (canonical.trim()) {
          state.combos[row]._manual = false;
          ensureComboControlMode(state.combos[row], state.controlMode);
          ensureComboAuthoredVersion(state.combos[row]);
          syncAuthoredVersionInput(row);
        }
      } else {
        const prevValue = String(state.combos[row][el.dataset.field] || '');
        if (prevValue !== raw) {
          pushUndoHistory('edit-field');
          didCommitChange = true;
          if (el.dataset.field !== 'combo_notes') {
            markComboDerivedDirty(state.combos[row]);
            shouldSyncDerivedForRow = true;
          }
        }
        state.combos[row][el.dataset.field] = raw;
        const sourceField = String(el.dataset.field || '').trim();
        const sourceValue = String(state.combos[row][sourceField] || '').trim();
        if (AUTO_SOURCE_DERIVED_FIELDS.has(sourceField)) {
          if (!sourceValue) setComboFieldSource(state.combos[row], sourceField, '');
          else setComboFieldSource(state.combos[row], sourceField, 'user');
        } else {
          setComboFieldSource(state.combos[row], sourceField, 'user');
        }
        if (raw.trim()) {
          state.combos[row]._manual = false;
          ensureComboAuthoredVersion(state.combos[row]);
          syncAuthoredVersionInput(row);
        }
      }
    }
    if (el.dataset.field === 'command') {
      if (shouldSyncDerivedForRow || state.combos[row]._derivedDirty === true) {
        const changed = syncDerivedComboFieldsForRow(row, {
          forceSync: true,
          forceDamage: true,
          deferDomWrites: false,
          renderFrameMeter: false,
        });
        if (changed) didCommitChange = true;
      }
    }
    if (didCommitChange) {
      persist();
      queueComboPostEditRefresh(row, 0, el.dataset.field);
    }
  }

  function setActiveCell(el) {
    if (state.activeCell) state.activeCell.classList.remove('cmd-active');
    state.activeCell = el;
    if (state.activeCell) state.activeCell.classList.add('cmd-active');
    const rowIndex = Number(state.activeCell && state.activeCell.dataset ? state.activeCell.dataset.row : NaN);
    if (Number.isFinite(rowIndex)) setSelectedGroup(rowIndex, { scroll: false });
  }

  function autoResizeNotesInput(el) {
    if (!el || el.tagName !== 'TEXTAREA') return;
    el.style.height = 'auto';
    const next = Math.max(el.scrollHeight || 0, 18);
    el.style.height = `${next}px`;
  }

  function setupCustomizeControls() {
    if (ui.deviceSelect) {
      ui.deviceSelect.value = state.activeDevice || 'keyboard';
      ui.deviceSelect.addEventListener('change', (ev) => {
        state.activeDevice = ev.target.value || 'keyboard';
        applyKeymapToButtons();
        updateGamepadPolling();
        const modal = qs('comboKeymapModal');
        if (modal && !modal.classList.contains('hidden')) {
          renderKeymapGrid();
        }
      });
    }
    if (ui.customizeBtn) {
      ui.customizeBtn.addEventListener('click', () => {
        openKeymapModal();
      });
    }
  }

  function resolveKeymapDevice(device) {
    if (device === 'controller') {
      const active = state.activeDevice && state.activeDevice !== 'keyboard' ? state.activeDevice : 'xbox';
      return active === 'xinput' ? 'xbox' : active;
    }
    if (device === 'keyboard' || device === 'ps5' || device === 'xbox' || device === 'dinput') {
      return device;
    }
    return 'keyboard';
  }

  function normalizeKeymapTokenName(value) {
    const trimmed = String(value || '').trim();
    if (!trimmed) return '';
    if (trimmed === '投げ') return 'THROW';
    return trimmed.replace(/\s+/g, '').toUpperCase();
  }

  function isPlaceholderHotkeyValue(token, hotkey) {
    const tokenName = normalizeKeymapTokenName(token);
    const hotkeyName = normalizeKeymapTokenName(hotkey);
    if (!tokenName || !hotkeyName) return false;
    if (tokenName === 'THROW') return hotkeyName === 'THROW';
    return hotkeyName === tokenName;
  }

  function sanitizeKeymapOverrides(map) {
    if (!map || typeof map !== 'object') return {};
    const out = {};
    Object.entries(map).forEach(([token, hotkey]) => {
      if (hotkey == null) return;
      const value = String(hotkey).trim();
      if (!value) return;
      if (isPlaceholderHotkeyValue(token, value)) return;
      out[token] = value;
    });
    return out;
  }

  function normalizeDeviceKeymap(deviceKey, raw) {
    const defaults = DEFAULT_KEYMAPS[deviceKey] || { classic: {}, modern: {} };
    const classicDefaults = defaults.classic || {};
    const modernDefaults = defaults.modern || {};
    if (raw && (raw.classic || raw.modern)) {
      const classicOverrides = sanitizeKeymapOverrides(raw.classic || {});
      const modernOverrides = sanitizeKeymapOverrides(raw.modern || {});
      return {
        classic: { ...classicDefaults, ...classicOverrides },
        modern: { ...modernDefaults, ...modernOverrides },
      };
    }
    const rawMap = sanitizeKeymapOverrides(raw || {});
    const classicMap = { ...classicDefaults, ...rawMap };
    return {
      classic: classicMap,
      modern: { ...modernDefaults, ...buildModernMap(rawMap) },
    };
  }

  function getActiveKeymap(device, mode) {
    if (!state.keymaps) loadKeymaps();
    const resolvedDevice = resolveKeymapDevice(device || 'keyboard');
    const deviceMaps = state.keymaps[resolvedDevice] || {};
    if (deviceMaps.classic || deviceMaps.modern) {
      if (mode === 'modern') return deviceMaps.modern || deviceMaps.classic || {};
      return deviceMaps.classic || deviceMaps.modern || {};
    }
    return deviceMaps || {};
  }

  function setActiveKeymap(device, mode, map) {
    const resolvedDevice = resolveKeymapDevice(device || 'keyboard');
    const deviceMaps = state.keymaps[resolvedDevice] || {};
    if (deviceMaps.classic || deviceMaps.modern) {
      if (mode === 'modern') deviceMaps.modern = map;
      else deviceMaps.classic = map;
      state.keymaps[resolvedDevice] = deviceMaps;
    } else {
      state.keymaps[resolvedDevice] = {
        classic: mode === 'modern' ? { ...(deviceMaps || {}) } : map,
        modern: mode === 'modern' ? map : { ...(deviceMaps || {}) },
      };
    }
  }

  const GAMEPAD_DEVICES = new Set(['ps5', 'xbox', 'dinput']);

  function updateGamepadPolling() {
    if (!GAMEPAD_DEVICES.has(state.activeDevice)) {
      stopGamepadPolling();
      return;
    }
    startGamepadPolling();
  }

  function startGamepadPolling() {
    if (state.gamepad.raf) return;
    const tick = () => {
      if (!GAMEPAD_DEVICES.has(state.activeDevice)) {
        stopGamepadPolling();
        return;
      }
      pollGamepadForDevice(state.activeDevice);
      state.gamepad.raf = window.requestAnimationFrame(tick);
    };
    state.gamepad.raf = window.requestAnimationFrame(tick);
  }

  function stopGamepadPolling() {
    if (state.gamepad.raf) {
      window.cancelAnimationFrame(state.gamepad.raf);
      state.gamepad.raf = null;
    }
    state.gamepad.lastButtons = {};
    state.gamepad.lastDir = '';
  }

  function pollGamepadForDevice(device) {
    const gp = getGamepadForDevice(device);
    if (!gp) return;

    loadKeymaps();
    const map = getActiveKeymap(device, state.controlMode);

    const {
      buttonLabels,
      modifierLabel,
      modifierButtonIndex,
      aliasMap,
      skipDpadRange,
      skipDpadIndices,
      altDpad,
    } = getGamepadConfig(device, gp);

    const modifierButton = typeof modifierButtonIndex === 'number' ? gp.buttons[modifierButtonIndex] : null;
    const modifierHeld = !!(
      modifierButton
      && (modifierButton.pressed || (typeof modifierButton.value === 'number' && modifierButton.value > 0.2))
    );

    const getHotkeyCandidates = (label) => {
      const extras = aliasMap[label] || [];
      return Array.from(new Set([label, ...extras]));
    };

    gp.buttons.forEach((btn, idx) => {
      const pressed = !!(btn && btn.pressed);
      const last = !!state.gamepad.lastButtons[idx];
      if (pressed && !last) {
        let label = buttonLabels[idx];
        if (!label && device === 'dinput') {
          label = `B${idx + 1}`;
        }
        label = label || `Button${idx}`;
        if ((skipDpadRange && idx >= 12 && idx <= 15) || (skipDpadIndices && skipDpadIndices.includes(idx))) {
          state.gamepad.lastButtons[idx] = pressed;
          return;
        }
        let token = '';
        const candidates = getHotkeyCandidates(label);
        if (modifierLabel && modifierHeld) {
          for (const candidate of candidates) {
            token = resolveTokenFromHotkey(`${modifierLabel}+${candidate}`, map);
            if (token) break;
          }
        }
        if (!token) {
          for (const candidate of candidates) {
            token = resolveTokenFromHotkey(candidate, map);
            if (token) break;
          }
        }
        if (token) appendToken(token, { forceEnd: true });
      }
      state.gamepad.lastButtons[idx] = pressed;
    });

    const dirInput = getDirectionInput(gp, { altDpad });
    if (dirInput) {
      const dirKey = modifierLabel && modifierHeld ? `${modifierLabel}+${dirInput.label}` : dirInput.label;
      if (dirKey !== state.gamepad.lastDir) {
        let token = '';
        if (modifierLabel && modifierHeld) {
          token = resolveTokenFromHotkey(`${modifierLabel}+${dirInput.label}`, map);
        }
        if (!token) {
          token = resolveTokenFromHotkey(dirInput.label, map);
        }
        if (!token) {
          token = dirInput.token;
        }
        if (token) appendToken(token, { forceEnd: true });
        state.gamepad.lastDir = dirKey;
      }
    } else {
      state.gamepad.lastDir = '';
    }
  }

  function getGamepadForDevice(device) {
    const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pads = Array.from(gamepads || []).filter(Boolean);
    if (!pads.length) return null;
    const hasId = (pad, tokens) => {
      const id = String(pad.id || '').toLowerCase();
      return tokens.some((token) => id.includes(token));
    };
    const isPs = (pad) => hasId(pad, ['dualsense', 'dualshock', 'ps5', 'ps4']);
    const isXbox = (pad) => hasId(pad, ['xbox', 'xinput', 'microsoft']);
    const isDinput = (pad) => hasId(pad, ['directinput', 'dinput']);

    if (device === 'ps5') {
      return pads.find(isPs)
        || pads.find((pad) => pad.mapping === 'standard' && !isXbox(pad))
        || pads[0];
    }
    if (device === 'xbox') {
      return pads.find(isXbox)
        || pads.find((pad) => pad.mapping === 'standard' && !isPs(pad))
        || pads[0];
    }
    if (device === 'dinput') {
      return pads.find(isDinput)
        || pads.find((pad) => pad.mapping !== 'standard')
        || pads[0];
    }
    return pads[0];
  }

  function getGamepadConfig(device, gp) {
    if (device === 'ps5') {
      return {
        buttonLabels: [
          'Cross', 'Circle', 'Square', 'Triangle',
          'L1', 'R1', 'L2', 'R2',
          'Share', 'Options', 'L3', 'R3',
          'DpadUp', 'DpadDown', 'DpadLeft', 'DpadRight',
          'PS', 'Touchpad',
        ],
        modifierLabel: 'L2',
        modifierButtonIndex: 6,
        skipDpadRange: true,
        aliasMap: {
          Square: ['â–¡'],
          Triangle: ['â–³'],
          Cross: ['✕', 'X'],
          Circle: ['â—‹', 'O'],
          Touchpad: ['Touch Pad', 'TP'],
          Share: ['Create'],
          Options: ['Menu', 'Start'],
          L1: ['LB'],
          R1: ['RB'],
          L2: ['LT'],
          R2: ['RT'],
          L3: ['LS'],
          R3: ['RS'],
          DpadUp: ['Up', '↑'],
          DpadDown: ['Down', '↓'],
          DpadLeft: ['Left', '←'],
          DpadRight: ['Right', '→'],
        },
      };
    }
    if (device === 'xbox') {
      return {
        buttonLabels: [
          'A', 'B', 'X', 'Y',
          'LB', 'RB', 'LT', 'RT',
          'View', 'Menu', 'LS', 'RS',
          'DpadUp', 'DpadDown', 'DpadLeft', 'DpadRight',
          'Xbox',
        ],
        modifierLabel: 'LT',
        modifierButtonIndex: 6,
        skipDpadRange: true,
        aliasMap: {
          A: ['Cross', '✕', 'X'],
          B: ['Circle', 'â—‹', 'O'],
          X: ['Square', 'â–¡'],
          Y: ['Triangle', 'â–³'],
          View: ['Back', 'Select'],
          Menu: ['Start', 'Options'],
          LB: ['L1'],
          RB: ['R1'],
          LT: ['L2'],
          RT: ['R2'],
          LS: ['L3'],
          RS: ['R3'],
          DpadUp: ['Up', '↑'],
          DpadDown: ['Down', '↓'],
          DpadLeft: ['Left', '←'],
          DpadRight: ['Right', '→'],
        },
      };
    }
    return {
      buttonLabels: [
        'B1', 'B2', 'B3', 'B4',
        'B5', 'B6', 'B7', 'B8',
        'B9', 'B10', 'B11', 'B12',
        'DpadUp', 'DpadDown', 'DpadLeft', 'DpadRight',
        'B13',
      ],
      modifierLabel: 'B6',
      modifierButtonIndex: 5,
      skipDpadIndices: [16, 17, 18, 19],
      altDpad: { up: 16, down: 17, left: 18, right: 19 },
      skipDpadRange: true,
      aliasMap: {
        B1: ['Button1'],
        B2: ['Button2'],
        B3: ['Button3'],
        B4: ['Button4'],
        B5: ['Button5'],
        B6: ['Button6'],
        B7: ['Button7'],
        B8: ['Button8'],
        B9: ['Button9'],
        B10: ['Button10'],
        B11: ['Button11'],
        B12: ['Button12'],
        B13: ['Button13'],
        DpadUp: ['Up', '↑'],
        DpadDown: ['Down', '↓'],
        DpadLeft: ['Left', '←'],
        DpadRight: ['Right', '→'],
      },
    };
  }

  function getDirectionInput(gp, opts = {}) {
    if (!gp) return null;
    const alt = opts.altDpad;
    const isPressed = (idx) => gp.buttons[idx] && gp.buttons[idx].pressed;
    const up = isPressed(12) || (alt && isPressed(alt.up));
    const down = isPressed(13) || (alt && isPressed(alt.down));
    const left = isPressed(14) || (alt && isPressed(alt.left));
    const right = isPressed(15) || (alt && isPressed(alt.right));
    if (up || down || left || right) {
      if (up && left) return { token: '7', label: '↑+←' };
      if (up && right) return { token: '9', label: '↑+→' };
      if (down && left) return { token: '1', label: '↓+←' };
      if (down && right) return { token: '3', label: '↓+→' };
      if (up) return { token: '8', label: '↑' };
      if (down) return { token: '2', label: '↓' };
      if (left) return { token: '4', label: '←' };
      if (right) return { token: '6', label: '→' };
      return null;
    }
    const x = gp.axes && gp.axes.length > 0 ? gp.axes[0] : 0;
    const y = gp.axes && gp.axes.length > 1 ? gp.axes[1] : 0;
    const dead = 0.5;
    if (Math.abs(x) < dead && Math.abs(y) < dead) return null;
    const upAxis = y < -dead;
    const downAxis = y > dead;
    const leftAxis = x < -dead;
    const rightAxis = x > dead;
    if (upAxis && leftAxis) return { token: '7', label: '↑+←' };
    if (upAxis && rightAxis) return { token: '9', label: '↑+→' };
    if (downAxis && leftAxis) return { token: '1', label: '↓+←' };
    if (downAxis && rightAxis) return { token: '3', label: '↓+→' };
    if (upAxis) return { token: '8', label: '↑' };
    if (downAxis) return { token: '2', label: '↓' };
    if (leftAxis) return { token: '4', label: '←' };
    if (rightAxis) return { token: '6', label: '→' };
    return null;
  }

  function scrollComboTableToTop() {
    const scroll = qs('comboTableScroll');
    if (scroll) scroll.scrollTop = 0;
  }

