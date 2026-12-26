'use strict';

(() => {
  const S = window.SudokuEngine;
  const el = id => document.getElementById(id);

  const LANG_KEY = 'sudoku-zen.language';
  const STATE_KEY = 'sudoku-zen.state.v1';
  const PREFS_KEY = 'sudoku-zen.prefs.v1';
  const SCHEMA_VERSION = 1;
  const BETA_TAG = '';

  const DEFAULT_PREFS = {
    schemaVersion: SCHEMA_VERSION,
    theme: 'paper',
    fontSize: 'normal',
    sameDigit: true,
    autoEraseNotes: true,
    checkErrors: true
  };

  function safeGet(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function safeSet(key, value) {
    try { localStorage.setItem(key, value); return true; } catch { return false; }
  }
  function safeRemove(key) {
    try { localStorage.removeItem(key); } catch {}
  }

  function showRecovery() {
    const bar = el('recoveryBar');
    if (bar) bar.hidden = false;
  }

  window.addEventListener('error', showRecovery);
  window.addEventListener('unhandledrejection', showRecovery);

  function loadPrefs() {
    try {
      const raw = safeGet(PREFS_KEY);
      if (!raw) return { ...DEFAULT_PREFS };
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_PREFS };
      return {
        schemaVersion: SCHEMA_VERSION,
        theme: parsed.theme === 'ink' ? 'ink' : 'paper',
        fontSize: parsed.fontSize === 'large' ? 'large' : 'normal',
        sameDigit: parsed.sameDigit !== false,
        autoEraseNotes: parsed.autoEraseNotes !== false,
        checkErrors: parsed.checkErrors !== false
      };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  function savePrefs() {
    safeSet(PREFS_KEY, JSON.stringify(prefs));
  }

  function makeGameState(puzzleStr, solutionStr, difficulty = 'easy') {
    const givens = S.parseGrid(puzzleStr);
    const solution = S.parseGrid(solutionStr);
    if (!givens || !solution) throw Error('Invalid puzzle');
    return {
      schemaVersion: SCHEMA_VERSION,
      difficulty: S.DIFFICULTY_SPEC[difficulty] ? difficulty : 'easy',
      puzzle: puzzleStr,
      solution: solutionStr,
      grid: Array.from(givens),
      notes: Array(81).fill(0),
      undoStack: [],
      elapsedSeconds: 0,
      solved: false,
      usedNewPuzzle: false
    };
  }

  function loadState() {
    try {
      const raw = safeGet(STATE_KEY);
      if (!raw) return makeGameState(S.DEFAULT_PUZZLE, S.DEFAULT_SOLUTION, 'easy');
      const data = JSON.parse(raw);
      if (!data || data.schemaVersion !== SCHEMA_VERSION) {
        return makeGameState(S.DEFAULT_PUZZLE, S.DEFAULT_SOLUTION, 'easy');
      }
      const givens = S.parseGrid(data.puzzle);
      const solution = S.parseGrid(data.solution);
      if (!givens || !solution || !Array.isArray(data.grid) || data.grid.length !== 81) {
        return makeGameState(S.DEFAULT_PUZZLE, S.DEFAULT_SOLUTION, 'easy');
      }
      const grid = data.grid.map((v, i) => {
        if (givens[i] !== 0) return givens[i];
        return Number.isInteger(v) && v >= 0 && v <= 9 ? v : 0;
      });
      const notes = Array.isArray(data.notes) && data.notes.length === 81
        ? data.notes.map(m => (Number.isInteger(m) && m >= 0 && m <= 0x3fe ? m : 0))
        : Array(81).fill(0);
      const undoStack = Array.isArray(data.undoStack)
        ? data.undoStack.slice(-200).filter(u => u && Number.isInteger(u.idx) && u.idx >= 0 && u.idx < 81)
        : [];
      return {
        schemaVersion: SCHEMA_VERSION,
        difficulty: S.DIFFICULTY_SPEC[data.difficulty] ? data.difficulty : 'easy',
        puzzle: data.puzzle,
        solution: data.solution,
        grid,
        notes,
        undoStack,
        elapsedSeconds: Number.isFinite(data.elapsedSeconds) && data.elapsedSeconds >= 0 ? Math.floor(data.elapsedSeconds) : 0,
        solved: Boolean(data.solved),
        usedNewPuzzle: Boolean(data.usedNewPuzzle)
      };
    } catch {
      return makeGameState(S.DEFAULT_PUZZLE, S.DEFAULT_SOLUTION, 'easy');
    }
  }

  function saveState() {
    safeSet(STATE_KEY, JSON.stringify(state));
  }

  let prefs = loadPrefs();
  let state = loadState();
  let givens = S.parseGrid(state.puzzle);
  let solution = S.parseGrid(state.solution);
  let selectedCell = findFirstEmptyCell();
  let highlightDigit = 0;
  let notesMode = false;
  let paused = false;
  let activeHint = null; // { step, stage: 1|2, elimDone?: boolean }
  let pendingConfirm = null; // 'new' | 'restart'
  let pendingShared = null; // { puzzle, solution, difficulty }
  let toastTimer = null;
  let timerHandle = null;

  // Exposed for site.js manual update guard so work in progress is preserved.
  window.hasUnsavedSudokuProgress = () => {
    if (state.solved) return false;
    return state.grid.some((v, i) => givens[i] === 0 && v !== 0);
  };

  function currentLang() {
    return choice || detectLanguage(navigator.languages, navigator.language);
  }

  function t(key, vars = null) {
    const lang = currentLang();
    const dict = messages[lang] || messages.en;
    let str = dict[key] ?? messages.en[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replaceAll('{' + k + '}', String(v));
      }
    }
    return str;
  }

  function renderRichText(node, text) {
    node.replaceChildren();
    const parts = String(text).split(/\*\*([^*]+)\*\*/g);
    parts.forEach((part, idx) => {
      if (idx % 2 === 1) {
        const strong = document.createElement('strong');
        strong.textContent = part;
        node.append(strong);
      } else if (part) {
        node.append(document.createTextNode(part));
      }
    });
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    const h = Math.floor(m / 60);
    if (h > 0) return `${h}:${String(m % 60).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function findFirstEmptyCell() {
    const idx = state.grid.indexOf(0);
    return idx >= 0 ? idx : 0;
  }

  function showToast(msg) {
    const node = el('toast');
    if (!node) return;
    node.textContent = msg;
    node.hidden = false;
    if (typeof node.showPopover === 'function') {
      try { if (!node.matches(':popover-open')) node.showPopover(); } catch {}
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (typeof node.hidePopover === 'function') {
        try { if (node.matches(':popover-open')) node.hidePopover(); } catch {}
      }
      node.hidden = true;
    }, 1800);
  }

  function applyPrefsToDOM() {
    document.documentElement.dataset.theme = prefs.theme;
    document.documentElement.dataset.size = prefs.fontSize;
    const meta = el('themeColorMeta');
    if (meta) meta.setAttribute('content', prefs.theme === 'ink' ? '#171c19' : '#f4f1ea');
    el('prefTheme').value = prefs.theme;
    el('prefFontSize').value = prefs.fontSize;
    el('prefCheckErrors').checked = prefs.checkErrors;
    el('prefSameDigit').checked = prefs.sameDigit;
    el('prefAutoEraseNotes').checked = prefs.autoEraseNotes;
  }

  // Language setup (mirrors webapp-kit contract)
  const languageSelect = el('language');
  let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
  if (!choice) choice = matchLanguage(safeGet(LANG_KEY));
  el('version').textContent = BETA_TAG ? `${RELEASE} · ${BETA_TAG}` : RELEASE;
  languageSelect.add(new Option('', 'auto'));
  for (const [code, pack] of Object.entries(messages)) {
    languageSelect.add(new Option(pack.name, code));
  }

  function translate() {
    const code = currentLang();
    document.documentElement.lang = code;
    document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    document.title = t('appTitle');
    languageSelect.options[0].textContent = t('auto');
    languageSelect.value = choice || 'auto';
    el('language').setAttribute('aria-label', t('language'));
    el('help').setAttribute('aria-label', t('help'));
    el('close').setAttribute('aria-label', t('close'));
    el('difficulty').setAttribute('aria-label', t('difficulty'));
    el('board').setAttribute('aria-label', t('boardAria'));
    el('moreAppsLink').setAttribute('aria-label', t('moreAppsAria'));
    for (const node of document.querySelectorAll('[data-text]')) {
      node.textContent = t(node.dataset.text);
    }
    for (const node of document.querySelectorAll('[data-rich]')) {
      renderRichText(node, t(node.dataset.rich));
    }
    el('notesState').textContent = notesMode ? t('prefOn') : t('prefOff');
    if (pendingShared) {
      el('sharedBannerText').textContent = t('sharedBanner', { diff: t(pendingShared.difficulty) });
    }
    if (pendingConfirm) {
      el('confirmText').textContent = t(pendingConfirm === 'restart' ? 'confirmRestart' : 'confirmNew');
      el('confirmYesBtn').textContent = t(pendingConfirm === 'restart' ? 'restart' : 'confirmYes');
    }
    renderCoach();
    renderBoard();
    renderNumpad();
    renderStatus();
  }

  languageSelect.onchange = () => {
    choice = matchLanguage(languageSelect.value);
    if (choice) safeSet(LANG_KEY, choice);
    else safeRemove(LANG_KEY);
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
    translate();
  };
  window.addEventListener('languagechange', () => { if (!choice) translate(); });

  // Build 81 board cells once for zero-jitter updates.
  const boardEl = el('board');
  const cellNodes = [];
  for (let i = 0; i < 81; i++) {
    const r = Math.floor(i / 9);
    const c = i % 9;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cell';
    btn.dataset.idx = String(i);
    btn.dataset.row = String(r);
    btn.dataset.col = String(c);
    btn.setAttribute('role', 'gridcell');
    btn.onclick = () => selectCell(i);
    boardEl.append(btn);
    cellNodes.push(btn);
  }

  // Build 9 numpad buttons once.
  const numpadEl = el('numpad');
  const numKeys = [];
  for (let d = 1; d <= 9; d++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'num-key';
    btn.dataset.digit = String(d);
    const digitSpan = document.createElement('span');
    digitSpan.className = 'digit';
    digitSpan.textContent = String(d);
    const countSpan = document.createElement('span');
    countSpan.className = 'left-count';
    countSpan.dir = 'ltr';
    btn.append(digitSpan, countSpan);
    btn.onclick = () => inputDigit(d);
    numpadEl.append(btn);
    numKeys.push({ btn, countSpan, digit: d });
  }

  function unitLabel(type, index) {
    if (type === 'box') return t('unitBox', { n: index + 1 });
    if (type === 'row') return t('unitRow', { n: index + 1 });
    return t('unitCol', { n: index + 1 });
  }

  function renderCoach() {
    const card = el('coachCard');
    const stageEl = el('coachStage');
    const textEl = el('coachText');
    const actionsEl = el('coachActions');
    const nextBtn = el('coachNextBtn');
    const applyBtn = el('coachApplyBtn');

    card.classList.remove('is-error', 'is-idle');
    if (state.solved) {
      card.classList.add('is-idle');
      stageEl.hidden = true;
      actionsEl.hidden = true;
      textEl.textContent = t('coachSolved');
      return;
    }
    if (!activeHint) {
      card.classList.add('is-idle');
      stageEl.hidden = true;
      actionsEl.hidden = true;
      textEl.textContent = t('coachIdle');
      return;
    }
    const { step, stage } = activeHint;
    if (step.kind === 'conflict' || step.kind === 'wrong-cell') {
      card.classList.add('is-error');
      stageEl.hidden = false;
      stageEl.textContent = t('coachErrorTitle');
      const r = S.ROW_OF[step.cell] + 1;
      const c = S.COL_OF[step.cell] + 1;
      textEl.textContent = t(step.kind === 'conflict' ? 'coachConflict' : 'coachWrong', { r, c, d: step.digit });
      actionsEl.hidden = false;
      nextBtn.hidden = true;
      applyBtn.hidden = true;
      return;
    }
    if (step.kind === 'none' || step.kind === 'solved') {
      stageEl.hidden = true;
      actionsEl.hidden = true;
      textEl.textContent = step.kind === 'solved' ? t('coachSolved') : t('coachNoHint');
      return;
    }

    stageEl.hidden = false;
    stageEl.textContent = stage === 1 ? '1 / 2' : '2 / 2';
    actionsEl.hidden = false;
    nextBtn.hidden = stage >= 2;
    applyBtn.hidden = stage < 2;

    const r = step.cell !== undefined ? S.ROW_OF[step.cell] + 1 : 0;
    const c = step.cell !== undefined ? S.COL_OF[step.cell] + 1 : 0;
    const b = step.cell !== undefined ? S.BOX_OF[step.cell] + 1 : (step.unitIndex ?? 0) + 1;

    switch (step.kind) {
      case 'hidden-single-box':
        textEl.textContent = stage === 1
          ? t('coachHiddenBoxLead', { b, d: step.digit })
          : t('coachHiddenBoxExplain', { b, d: step.digit, r, c });
        break;
      case 'hidden-single-row':
        textEl.textContent = stage === 1
          ? t('coachHiddenRowLead', { r, d: step.digit })
          : t('coachHiddenRowExplain', { r, c, d: step.digit });
        break;
      case 'hidden-single-col':
        textEl.textContent = stage === 1
          ? t('coachHiddenColLead', { c, d: step.digit })
          : t('coachHiddenColExplain', { r, c, d: step.digit });
        break;
      case 'naked-single':
        textEl.textContent = stage === 1
          ? t('coachNakedSingleLead', { r, c })
          : t('coachNakedSingleExplain', { r, c, d: step.digit });
        break;
      case 'pointing-pair': {
        const line = unitLabel(step.lineType, step.lineIndex);
        textEl.textContent = stage === 1
          ? t('coachPointingLead', { b: step.unitIndex + 1, d: step.digit })
          : t('coachPointingExplain', { b: step.unitIndex + 1, d: step.digit, line });
        break;
      }
      case 'naked-pair': {
        const unit = unitLabel(step.unitType, step.unitIndex);
        const pair = step.digits.join(', ');
        textEl.textContent = stage === 1
          ? t('coachNakedPairLead', { unit })
          : t('coachNakedPairExplain', { unit, pair });
        break;
      }
      case 'fallback-cell':
        textEl.textContent = stage === 1
          ? t('coachFallbackLead', { r, c, cands: step.candidates.join(', ') })
          : t('coachFallbackExplain', { r, c, cands: step.candidates.join(', '), d: step.digit });
        break;
      default:
        textEl.textContent = t('coachNoHint');
    }
  }

  function renderBoard() {
    const conflicts = prefs.checkErrors ? S.getConflicts(state.grid) : new Set();
    const selVal = highlightDigit || (selectedCell >= 0 ? state.grid[selectedCell] : 0);
    const selR = selectedCell >= 0 ? S.ROW_OF[selectedCell] : -1;
    const selC = selectedCell >= 0 ? S.COL_OF[selectedCell] : -1;
    const selB = selectedCell >= 0 ? S.BOX_OF[selectedCell] : -1;
    const focusIdx = selectedCell >= 0 ? selectedCell : 0;

    const hintUnit = new Set();
    const hintBlockers = new Set();
    const hintTargets = new Set();
    const hintElimCells = new Set();
    let hintElimMask = 0;
    let rawCandsForPreview = null;

    if (activeHint && activeHint.step && activeHint.step.action !== 'none') {
      const st = activeHint.step;
      if (st.unitCells) for (const idx of st.unitCells) hintUnit.add(idx);
      if (st.blockers) for (const idx of st.blockers) hintBlockers.add(idx);
      if (st.sourceCells) for (const idx of st.sourceCells) hintBlockers.add(idx);
      if (st.kind === 'conflict' || st.kind === 'wrong-cell') {
        hintTargets.add(st.cell);
      } else if (activeHint.stage >= 2 || st.kind === 'naked-single' || st.kind === 'fallback-cell') {
        if (st.cell !== undefined) hintTargets.add(st.cell);
      }
      if (st.elimCells && activeHint.stage >= 2) {
        for (const idx of st.elimCells) hintElimCells.add(idx);
        hintElimMask = (st.digits || []).reduce((m, d) => m | (1 << d), 0);
        rawCandsForPreview = S.getCandidates(state.grid);
      }
    }

    for (let i = 0; i < 81; i++) {
      const node = cellNodes[i];
      const val = state.grid[i];
      const isGiven = givens[i] !== 0;
      const isSelected = i === selectedCell;
      const isPeer = selectedCell >= 0 && !isSelected &&
        (S.ROW_OF[i] === selR || S.COL_OF[i] === selC || S.BOX_OF[i] === selB);
      const isSame = (prefs.sameDigit || highlightDigit !== 0) && selVal !== 0 && val === selVal && !isSelected;
      const isConflict = prefs.checkErrors && conflicts.has(i);
      const isWrong = prefs.checkErrors && !isGiven && val !== 0 && val !== solution[i];

      node.className = 'cell';
      if (isGiven) node.classList.add('given');
      else if (val !== 0) node.classList.add('user');
      if (isPeer) node.classList.add('peer');
      if (isSame) node.classList.add('same');
      if (hintUnit.has(i)) node.classList.add('hint-unit');
      if (hintBlockers.has(i)) node.classList.add('hint-blocker');
      if (hintTargets.has(i)) node.classList.add('hint-target');
      if (isSelected) node.classList.add('selected');
      if (isConflict) node.classList.add('conflict');
      else if (isWrong) node.classList.add('wrong');
      node.tabIndex = i === focusIdx ? 0 : -1;

      const r = S.ROW_OF[i] + 1;
      const c = S.COL_OF[i] + 1;
      let label = t('cellAria', { r, c });
      const previewMask = val === 0 && !state.notes[i] && hintElimCells.has(i) && rawCandsForPreview
        ? rawCandsForPreview[i]
        : 0;
      const displayMask = state.notes[i] || previewMask;
      if (val !== 0) {
        node.textContent = String(val);
        label += `, ${val}`;
        if (isGiven) label += `, ${t('givenSuffix')}`;
        if (isConflict || isWrong) label += `, ${t('conflictSuffix')}`;
      } else if (displayMask) {
        const grid = document.createElement('div');
        grid.className = 'notes-grid';
        const listed = [];
        for (let d = 1; d <= 9; d++) {
          const sp = document.createElement('span');
          if (displayMask & (1 << d)) {
            sp.textContent = String(d);
            listed.push(d);
            if ((prefs.sameDigit || highlightDigit !== 0) && selVal === d) sp.classList.add('match-note');
            if (hintElimCells.has(i) && (hintElimMask & (1 << d))) sp.classList.add('elim-note');
          }
          grid.append(sp);
        }
        node.replaceChildren(grid);
        label += `, ${t('notesSuffix', { n: listed.join(' ') })}`;
      } else {
        node.textContent = '';
        label += `, ${t('emptySuffix')}`;
      }
      node.setAttribute('aria-label', label);
      node.setAttribute('aria-selected', String(isSelected));
    }
  }

  function renderNumpad() {
    const counts = Array(10).fill(0);
    for (let i = 0; i < 81; i++) if (state.grid[i]) counts[state.grid[i]]++;
    const selVal = highlightDigit || (selectedCell >= 0 ? state.grid[selectedCell] : 0);
    for (const item of numKeys) {
      const left = Math.max(0, 9 - counts[item.digit]);
      item.countSpan.textContent = String(left);
      item.btn.classList.toggle('done', left === 0);
      item.btn.classList.toggle('active-digit', (prefs.sameDigit || highlightDigit !== 0) && selVal === item.digit);
      item.btn.setAttribute('aria-label', t('digitCountAria', { d: item.digit, n: left }));
    }
  }

  function renderStatus() {
    let empty = 0;
    for (let i = 0; i < 81; i++) if (state.grid[i] === 0) empty++;
    el('remainingCount').textContent = String(empty);
    el('difficulty').value = state.difficulty;
    const undoLen = state.undoStack.length;
    el('undoBtn').disabled = undoLen === 0 || paused;
    el('undoCount').textContent = undoLen > 0 ? String(undoLen) : '';
    el('notesBtn').setAttribute('aria-pressed', String(notesMode));
    el('notesState').textContent = notesMode ? t('prefOn') : t('prefOff');
    const formatted = formatTime(state.elapsedSeconds);
    el('timerText').textContent = formatted;
    el('pauseBtn').setAttribute('aria-label', `${paused ? t('resume') : t('pause')} (${t('timerAria', { time: formatted })})`);
    el('pauseBtn').setAttribute('aria-pressed', String(paused));
    el('pauseIcon').textContent = paused ? '▶' : '❚❚';
    el('pausedOverlay').hidden = !paused;
  }

  function selectCell(idx) {
    if (paused) return;
    selectedCell = idx;
    highlightDigit = 0;
    renderBoard();
    renderNumpad();
  }

  function pushUndo(entries) {
    if (!entries.length) return;
    if (entries.length === 1) {
      state.undoStack.push(entries[0]);
    } else {
      state.undoStack.push({ idx: entries[0].idx, batch: entries });
    }
  }

  function applyPlaceDigit(idx, digit) {
    if (givens[idx] !== 0 || state.solved || paused) return;
    const prevVal = state.grid[idx];
    const prevNotes = state.notes[idx];
    const nextVal = prevVal === digit ? 0 : digit;
    const batch = [{ idx, prevVal, nextVal, prevNotes, nextNotes: 0 }];

    state.grid[idx] = nextVal;
    state.notes[idx] = 0;

    if (nextVal !== 0 && prefs.autoEraseNotes) {
      const bit = 1 << nextVal;
      for (const peer of S.PEERS[idx]) {
        if (state.grid[peer] === 0 && (state.notes[peer] & bit)) {
          const oldN = state.notes[peer];
          const newN = oldN & ~bit;
          state.notes[peer] = newN;
          batch.push({ idx: peer, prevVal: 0, nextVal: 0, prevNotes: oldN, nextNotes: newN });
        }
      }
    }

    pushUndo(batch);
    activeHint = null;
    checkSolved();
    saveState();
    renderCoach();
    renderBoard();
    renderNumpad();
    renderStatus();
  }

  function toggleNoteDigit(idx, digit) {
    if (givens[idx] !== 0 || state.grid[idx] !== 0 || state.solved || paused) return;
    const prevNotes = state.notes[idx];
    const nextNotes = prevNotes ^ (1 << digit);
    state.notes[idx] = nextNotes;
    pushUndo([{ idx, prevVal: 0, nextVal: 0, prevNotes, nextNotes }]);
    saveState();
    renderBoard();
    renderStatus();
  }

  function inputDigit(digit) {
    if (paused || state.solved) return;
    if (selectedCell < 0) selectedCell = findFirstEmptyCell();
    if (givens[selectedCell] !== 0) {
      highlightDigit = highlightDigit === digit ? 0 : digit;
      renderBoard();
      renderNumpad();
      if (highlightDigit) showToast(t('givenCellHighlight', { d: digit }));
      return;
    }
    highlightDigit = 0;
    if (notesMode) {
      toggleNoteDigit(selectedCell, digit);
    } else {
      applyPlaceDigit(selectedCell, digit);
    }
  }

  function eraseCell() {
    if (paused || state.solved || selectedCell < 0 || givens[selectedCell] !== 0) return;
    const idx = selectedCell;
    if (state.grid[idx] === 0 && state.notes[idx] === 0) return;
    pushUndo([{
      idx,
      prevVal: state.grid[idx],
      nextVal: 0,
      prevNotes: state.notes[idx],
      nextNotes: 0
    }]);
    state.grid[idx] = 0;
    state.notes[idx] = 0;
    highlightDigit = 0;
    activeHint = null;
    saveState();
    renderCoach();
    renderBoard();
    renderNumpad();
    renderStatus();
  }

  function undo() {
    if (paused || state.undoStack.length === 0) return;
    const entry = state.undoStack.pop();
    const list = entry.batch || [entry];
    for (let i = list.length - 1; i >= 0; i--) {
      const item = list[i];
      if (givens[item.idx] === 0) {
        state.grid[item.idx] = item.prevVal;
        state.notes[item.idx] = item.prevNotes;
      }
    }
    state.solved = false;
    highlightDigit = 0;
    activeHint = null;
    saveState();
    renderCoach();
    renderBoard();
    renderNumpad();
    renderStatus();
  }

  function checkSolved() {
    if (state.grid.indexOf(0) !== -1) return;
    if (!S.isValidBoard(state.grid)) return;
    const matchesSolution = state.grid.every((v, i) => v === solution[i]);
    if (!matchesSolution) return;
    state.solved = true;
    saveState();
    el('solvedBody').textContent = t('solvedBody', {
      diff: t(state.difficulty),
      time: formatTime(state.elapsedSeconds)
    });
    const dlg = el('solvedDialog');
    if (dlg && !dlg.open) dlg.showModal();
  }

  function requestHint() {
    if (paused || state.solved) return;
    if (activeHint && activeHint.stage === 1 && activeHint.step.action !== 'fix' && activeHint.step.action !== 'none') {
      activeHint.stage = 2;
      if (activeHint.step.cell !== undefined) selectedCell = activeHint.step.cell;
    } else {
      const step = S.findHumanHint(state.grid, solution, state.notes);
      activeHint = { step, stage: 1 };
      if (step.action === 'fix' && step.cell !== undefined) selectedCell = step.cell;
    }
    renderCoach();
    renderBoard();
    renderNumpad();
  }

  function applyHint() {
    if (!activeHint || !activeHint.step || paused || state.solved) return;
    const step = activeHint.step;
    if (step.action === 'place') {
      selectedCell = step.cell;
      applyPlaceDigit(step.cell, step.digit);
      showToast(t('coachApplied'));
    } else if (step.action === 'eliminate') {
      const mask = step.digits.reduce((m, d) => m | (1 << d), 0);
      const rawCands = S.getCandidates(state.grid);
      const batch = [];
      let autoFilled = false;
      for (const idx of step.elimCells) {
        if (state.grid[idx] !== 0) continue;
        const prevNotes = state.notes[idx];
        const baseNotes = prevNotes || rawCands[idx];
        const nextNotes = baseNotes & ~mask;
        if (nextNotes && nextNotes !== prevNotes) {
          if (!prevNotes) autoFilled = true;
          state.notes[idx] = nextNotes;
          batch.push({ idx, prevVal: 0, nextVal: 0, prevNotes, nextNotes });
        }
      }
      if (batch.length) {
        pushUndo(batch);
        saveState();
        showToast(t(autoFilled ? 'coachElimAutoNotes' : 'coachElimApplied'));
      } else {
        showToast(t('coachAppliedNoNotes'));
      }
      activeHint = null;
      renderCoach();
      renderBoard();
      renderStatus();
    }
  }

  function startNewGame(difficulty = state.difficulty) {
    const generated = S.generatePuzzle(difficulty);
    state = makeGameState(generated.puzzle, generated.solution, generated.difficulty);
    state.usedNewPuzzle = true;
    givens = S.parseGrid(state.puzzle);
    solution = S.parseGrid(state.solution);
    selectedCell = findFirstEmptyCell();
    highlightDigit = 0;
    paused = false;
    activeHint = null;
    pendingConfirm = null;
    el('confirmBar').hidden = true;
    clearShareHash();
    saveState();
    translate();
  }

  function restartCurrentGame() {
    state = makeGameState(state.puzzle, state.solution, state.difficulty);
    selectedCell = findFirstEmptyCell();
    highlightDigit = 0;
    paused = false;
    activeHint = null;
    pendingConfirm = null;
    el('confirmBar').hidden = true;
    saveState();
    translate();
  }

  function showConfirmBar(action) {
    pendingConfirm = action;
    el('confirmText').textContent = t(action === 'restart' ? 'confirmRestart' : 'confirmNew');
    el('confirmYesBtn').textContent = t(action === 'restart' ? 'restart' : 'confirmYes');
    const bar = el('confirmBar');
    bar.hidden = false;
    if (typeof bar.scrollIntoView === 'function') {
      try { bar.scrollIntoView({ block: 'nearest' }); } catch {}
    }
    el('confirmCancelBtn').focus();
  }

  function askOrRun(action) {
    const hasProgress = window.hasUnsavedSudokuProgress() || state.undoStack.length > 0;
    if (!hasProgress && !state.solved) {
      if (action === 'new') startNewGame(el('difficulty').value);
      else restartCurrentGame();
      return;
    }
    showConfirmBar(action);
  }

  function buildShareUrl() {
    const base = location.origin && location.origin !== 'null'
      ? location.origin + location.pathname
      : 'https://peterkuo.github.io/sudoku-zen/';
    const lang = currentLang();
    const qs = lang === 'en' ? '' : `?lang=${encodeURIComponent(lang)}`;
    return `${base}${qs}#p=${state.puzzle}&d=${state.difficulty}`;
  }

  async function shareCurrentPuzzle(withResult = false) {
    const url = buildShareUrl();
    const title = t('appTitle');
    const includeResult = Boolean(withResult && state.solved);
    const text = includeResult
      ? t('shareSolvedText', { diff: t(state.difficulty), time: formatTime(state.elapsedSeconds) })
      : `${title} · ${t(state.difficulty)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    const payload = includeResult ? `${text}\n${url}` : url;
    const copiedMsg = t(includeResult ? 'shareResultCopied' : 'shareCopied');
    try {
      await navigator.clipboard.writeText(payload);
      showToast(copiedMsg);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = payload;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.append(ta);
      ta.select();
      let copied = false;
      try { copied = document.execCommand('copy'); } catch {}
      ta.remove();
      showToast(copied ? copiedMsg : t('shareFailed'));
    }
  }

  function clearShareHash() {
    if (location.protocol !== 'file:' && location.hash) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  function inspectShareHash() {
    if (!location.hash || location.hash.length < 10) return;
    const params = new URLSearchParams(location.hash.slice(1));
    const p = params.get('p');
    const d = params.get('d') || 'easy';
    if (!p || !/^[0-9]{81}$/.test(p)) return;
    if (p === state.puzzle) return;
    const parsed = S.parseGrid(p);
    if (!parsed || S.countSolutions(parsed, 2) !== 1) return;
    const sol = S.solve(parsed);
    if (!sol) return;
    const diff = S.DIFFICULTY_SPEC[d] ? d : 'easy';
    const hasProgress = window.hasUnsavedSudokuProgress();
    if (!hasProgress && state.puzzle === S.DEFAULT_PUZZLE) {
      state = makeGameState(p, S.gridToString(sol), diff);
      givens = parsed;
      solution = sol;
      selectedCell = findFirstEmptyCell();
      saveState();
      return;
    }
    pendingShared = { puzzle: p, solution: S.gridToString(sol), difficulty: diff };
    el('sharedBannerText').textContent = t('sharedBanner', { diff: t(diff) });
    el('sharedBanner').hidden = false;
  }

  // Event wiring
  el('difficulty').onchange = () => {
    const nextDiff = el('difficulty').value;
    if (nextDiff === state.difficulty) return;
    const hasProgress = window.hasUnsavedSudokuProgress();
    if (!hasProgress && !state.solved) {
      startNewGame(nextDiff);
    } else {
      showConfirmBar('new');
    }
  };

  el('pauseBtn').onclick = () => {
    if (state.solved) return;
    paused = !paused;
    renderStatus();
  };
  el('resumeBtn').onclick = () => {
    paused = false;
    renderStatus();
  };
  el('undoBtn').onclick = undo;
  el('eraseBtn').onclick = eraseCell;
  el('notesBtn').onclick = () => {
    notesMode = !notesMode;
    renderStatus();
  };
  el('hintBtn').onclick = requestHint;
  el('coachNextBtn').onclick = () => {
    if (!activeHint) return;
    activeHint.stage = 2;
    if (activeHint.step.cell !== undefined) selectedCell = activeHint.step.cell;
    renderCoach();
    renderBoard();
    renderNumpad();
  };
  el('coachApplyBtn').onclick = applyHint;
  el('coachDismissBtn').onclick = () => {
    activeHint = null;
    renderCoach();
    renderBoard();
  };
  el('newGameBtn').onclick = () => askOrRun('new');
  el('restartBtn').onclick = () => askOrRun('restart');
  el('shareBtn').onclick = () => shareCurrentPuzzle(false);
  el('confirmYesBtn').onclick = () => {
    if (pendingConfirm === 'restart') restartCurrentGame();
    else startNewGame(el('difficulty').value);
  };
  el('confirmCancelBtn').onclick = () => {
    pendingConfirm = null;
    el('confirmBar').hidden = true;
    el('difficulty').value = state.difficulty;
  };
  el('sharedLoadBtn').onclick = () => {
    if (!pendingShared) return;
    state = makeGameState(pendingShared.puzzle, pendingShared.solution, pendingShared.difficulty);
    givens = S.parseGrid(state.puzzle);
    solution = S.parseGrid(state.solution);
    selectedCell = findFirstEmptyCell();
    highlightDigit = 0;
    pendingShared = null;
    el('sharedBanner').hidden = true;
    activeHint = null;
    paused = false;
    saveState();
    translate();
  };
  el('sharedKeepBtn').onclick = () => {
    pendingShared = null;
    el('sharedBanner').hidden = true;
    clearShareHash();
  };

  el('help').onclick = () => el('helpDialog').showModal();
  el('solvedShareBtn').onclick = () => shareCurrentPuzzle(true);
  el('solvedNewBtn').onclick = () => {
    el('solvedDialog').close();
    startNewGame(state.difficulty);
  };
  el('solvedCloseBtn').onclick = () => el('solvedDialog').close();

  el('prefTheme').onchange = () => {
    prefs.theme = el('prefTheme').value === 'ink' ? 'ink' : 'paper';
    savePrefs();
    applyPrefsToDOM();
  };
  el('prefFontSize').onchange = () => {
    prefs.fontSize = el('prefFontSize').value === 'large' ? 'large' : 'normal';
    savePrefs();
    applyPrefsToDOM();
  };
  el('prefCheckErrors').onchange = () => {
    prefs.checkErrors = el('prefCheckErrors').checked;
    savePrefs();
    renderBoard();
  };
  el('prefSameDigit').onchange = () => {
    prefs.sameDigit = el('prefSameDigit').checked;
    savePrefs();
    renderBoard();
    renderNumpad();
  };
  el('prefAutoEraseNotes').onchange = () => {
    prefs.autoEraseNotes = el('prefAutoEraseNotes').checked;
    savePrefs();
  };

  el('recoveryBtn').onclick = () => {
    safeRemove(STATE_KEY);
    safeRemove(PREFS_KEY);
    prefs = { ...DEFAULT_PREFS };
    state = makeGameState(S.DEFAULT_PUZZLE, S.DEFAULT_SOLUTION, 'easy');
    givens = S.parseGrid(state.puzzle);
    solution = S.parseGrid(state.solution);
    selectedCell = findFirstEmptyCell();
    highlightDigit = 0;
    notesMode = false;
    paused = false;
    activeHint = null;
    pendingConfirm = null;
    pendingShared = null;
    el('recoveryBar').hidden = true;
    applyPrefsToDOM();
    translate();
  };

  // Keyboard navigation & shortcuts
  document.addEventListener('keydown', event => {
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const helpOpen = el('helpDialog').open;
    const solvedOpen = el('solvedDialog').open;

    if (event.key === 'Escape') {
      if (!helpOpen && !solvedOpen) {
        if (pendingConfirm) {
          pendingConfirm = null;
          el('confirmBar').hidden = true;
          el('difficulty').value = state.difficulty;
        } else if (activeHint) {
          activeHint = null;
          renderCoach();
          renderBoard();
        }
      }
      return;
    }
    if (helpOpen || solvedOpen) return;

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey) {
      event.preventDefault();
      undo();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const k = event.key;
    if (k === '?') {
      event.preventDefault();
      el('helpDialog').showModal();
      return;
    }
    if (k.toLowerCase() === 'p') {
      if (!state.solved) {
        event.preventDefault();
        paused = !paused;
        renderStatus();
      }
      return;
    }
    if (paused) return;

    const inBoard = boardEl.contains(document.activeElement);
    if (k >= '1' && k <= '9') {
      event.preventDefault();
      inputDigit(Number(k));
    } else if (k === '0' || k === 'Backspace' || k === 'Delete') {
      event.preventDefault();
      eraseCell();
    } else if (k.toLowerCase() === 'n') {
      event.preventDefault();
      notesMode = !notesMode;
      renderStatus();
    } else if (k.toLowerCase() === 'h') {
      event.preventDefault();
      requestHint();
    } else if (k === 'ArrowUp' && selectedCell >= 9) {
      event.preventDefault();
      selectCell(selectedCell - 9);
      if (inBoard) cellNodes[selectedCell].focus();
    } else if (k === 'ArrowDown' && selectedCell < 72) {
      event.preventDefault();
      selectCell(selectedCell + 9);
      if (inBoard) cellNodes[selectedCell].focus();
    } else if (k === 'ArrowLeft' && selectedCell % 9 > 0) {
      event.preventDefault();
      selectCell(selectedCell - 1);
      if (inBoard) cellNodes[selectedCell].focus();
    } else if (k === 'ArrowRight' && selectedCell % 9 < 8) {
      event.preventDefault();
      selectCell(selectedCell + 1);
      if (inBoard) cellNodes[selectedCell].focus();
    }
  });

  // Gentle 1-second timer (only ticks while tab is visible and unpaused)
  function startTimer() {
    clearInterval(timerHandle);
    timerHandle = setInterval(() => {
      if (paused || state.solved || document.visibilityState !== 'visible') return;
      state.elapsedSeconds++;
      const formatted = formatTime(state.elapsedSeconds);
      el('timerText').textContent = formatted;
      if (state.elapsedSeconds % 5 === 0) saveState();
    }, 1000);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveState();
  });
  window.addEventListener('beforeunload', saveState);

  // Initialize
  applyPrefsToDOM();
  inspectShareHash();
  window.addEventListener('hashchange', inspectShareHash);
  translate();
  startTimer();
})();
