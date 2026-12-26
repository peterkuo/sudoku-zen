'use strict';

// Pure front-end Sudoku engine & human-logic hint coach.
// Zero external dependencies; works identically in browsers and Node.js tests.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SudokuEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const ALL_MASK = 0x3fe; // bits 1..9

  // Precomputed peer tables for fast constraint propagation.
  const ROW_OF = new Uint8Array(81);
  const COL_OF = new Uint8Array(81);
  const BOX_OF = new Uint8Array(81);
  const ROW_CELLS = Array.from({ length: 9 }, () => []);
  const COL_CELLS = Array.from({ length: 9 }, () => []);
  const BOX_CELLS = Array.from({ length: 9 }, () => []);
  const UNITS = []; // 27 units: 9 boxes, 9 rows, 9 cols (boxes first for friendly hints)
  const PEERS = Array.from({ length: 81 }, () => []);

  for (let i = 0; i < 81; i++) {
    const r = Math.floor(i / 9);
    const c = i % 9;
    const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    ROW_OF[i] = r;
    COL_OF[i] = c;
    BOX_OF[i] = b;
    ROW_CELLS[r].push(i);
    COL_CELLS[c].push(i);
    BOX_CELLS[b].push(i);
  }
  for (let b = 0; b < 9; b++) UNITS.push({ type: 'box', index: b, cells: BOX_CELLS[b] });
  for (let r = 0; r < 9; r++) UNITS.push({ type: 'row', index: r, cells: ROW_CELLS[r] });
  for (let c = 0; c < 9; c++) UNITS.push({ type: 'col', index: c, cells: COL_CELLS[c] });
  for (let i = 0; i < 81; i++) {
    const set = new Set([
      ...ROW_CELLS[ROW_OF[i]],
      ...COL_CELLS[COL_OF[i]],
      ...BOX_CELLS[BOX_OF[i]]
    ]);
    set.delete(i);
    PEERS[i] = [...set];
  }

  // Deterministic, verified unique-solution starter puzzle (easy, solvable purely
  // with Hidden Singles and Naked Singles) so opening the app is instant.
  const DEFAULT_PUZZLE =
    '530070000' +
    '600195000' +
    '098000060' +
    '800060003' +
    '400803001' +
    '700020006' +
    '060000280' +
    '000419005' +
    '000080079';

  const DEFAULT_SOLUTION =
    '534678912' +
    '672195348' +
    '198342567' +
    '859761423' +
    '426853791' +
    '713924856' +
    '961537284' +
    '287419635' +
    '345286179';

  function parseGrid(str) {
    if (typeof str !== 'string' || !/^[0-9.]{81}$/.test(str)) return null;
    const g = new Uint8Array(81);
    for (let i = 0; i < 81; i++) {
      const ch = str[i];
      g[i] = ch === '.' ? 0 : ch.charCodeAt(0) - 48;
    }
    return g;
  }

  function gridToString(grid) {
    let out = '';
    for (let i = 0; i < 81; i++) out += grid[i] || 0;
    return out;
  }

  function popcount(mask) {
    let n = 0;
    while (mask) {
      mask &= mask - 1;
      n++;
    }
    return n;
  }

  function bitsToDigits(mask) {
    const out = [];
    for (let d = 1; d <= 9; d++) if (mask & (1 << d)) out.push(d);
    return out;
  }

  function firstDigit(mask) {
    for (let d = 1; d <= 9; d++) if (mask & (1 << d)) return d;
    return 0;
  }

  function shuffle(arr, rng = Math.random) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function isValidBoard(grid) {
    const rows = new Uint16Array(9);
    const cols = new Uint16Array(9);
    const boxes = new Uint16Array(9);
    for (let i = 0; i < 81; i++) {
      const v = grid[i];
      if (v === 0) continue;
      if (v < 1 || v > 9) return false;
      const bit = 1 << v;
      const r = ROW_OF[i], c = COL_OF[i], b = BOX_OF[i];
      if ((rows[r] & bit) || (cols[c] & bit) || (boxes[b] & bit)) return false;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
    }
    return true;
  }

  function getConflicts(grid) {
    const conflicts = new Set();
    for (const unit of UNITS) {
      const seen = new Map();
      for (const idx of unit.cells) {
        const v = grid[idx];
        if (!v) continue;
        if (seen.has(v)) {
          conflicts.add(idx);
          conflicts.add(seen.get(v));
        } else {
          seen.set(v, idx);
        }
      }
    }
    return conflicts;
  }

  function getCandidates(grid) {
    const rows = new Uint16Array(9);
    const cols = new Uint16Array(9);
    const boxes = new Uint16Array(9);
    for (let i = 0; i < 81; i++) {
      const v = grid[i];
      if (v) {
        const bit = 1 << v;
        rows[ROW_OF[i]] |= bit;
        cols[COL_OF[i]] |= bit;
        boxes[BOX_OF[i]] |= bit;
      }
    }
    const cands = new Uint16Array(81);
    for (let i = 0; i < 81; i++) {
      if (grid[i] === 0) {
        cands[i] = ALL_MASK & ~(rows[ROW_OF[i]] | cols[COL_OF[i]] | boxes[BOX_OF[i]]);
      }
    }
    return cands;
  }

  // Fast MRV backtracking solver with optional randomized digit order.
  function solveWithMasks(initial, options = {}) {
    const limit = options.limit ?? 1;
    const randomize = Boolean(options.randomize);
    const rng = options.rng ?? Math.random;
    const grid = new Uint8Array(initial);
    const rows = new Uint16Array(9);
    const cols = new Uint16Array(9);
    const boxes = new Uint16Array(9);

    for (let i = 0; i < 81; i++) {
      const v = grid[i];
      if (v < 0 || v > 9) return { count: 0, solution: null };
      if (v) {
        const bit = 1 << v;
        const r = ROW_OF[i], c = COL_OF[i], b = BOX_OF[i];
        if ((rows[r] & bit) || (cols[c] & bit) || (boxes[b] & bit)) {
          return { count: 0, solution: null };
        }
        rows[r] |= bit;
        cols[c] |= bit;
        boxes[b] |= bit;
      }
    }

    let count = 0;
    let firstSolution = null;

    function backtrack() {
      let bestIdx = -1;
      let bestMask = 0;
      let bestCount = 10;
      for (let i = 0; i < 81; i++) {
        if (grid[i] !== 0) continue;
        const mask = ALL_MASK & ~(rows[ROW_OF[i]] | cols[COL_OF[i]] | boxes[BOX_OF[i]]);
        const n = popcount(mask);
        if (n === 0) return;
        if (n < bestCount) {
          bestCount = n;
          bestIdx = i;
          bestMask = mask;
          if (n === 1) break;
        }
      }
      if (bestIdx === -1) {
        count++;
        if (!firstSolution) firstSolution = new Uint8Array(grid);
        return;
      }
      const digits = bitsToDigits(bestMask);
      if (randomize && digits.length > 1) shuffle(digits, rng);
      const r = ROW_OF[bestIdx], c = COL_OF[bestIdx], b = BOX_OF[bestIdx];
      for (const d of digits) {
        const bit = 1 << d;
        grid[bestIdx] = d;
        rows[r] |= bit;
        cols[c] |= bit;
        boxes[b] |= bit;
        backtrack();
        if (count >= limit) return;
        grid[bestIdx] = 0;
        rows[r] ^= bit;
        cols[c] ^= bit;
        boxes[b] ^= bit;
      }
    }

    backtrack();
    return { count, solution: firstSolution };
  }

  function solve(grid) {
    return solveWithMasks(grid, { limit: 1 }).solution;
  }

  function countSolutions(grid, limit = 2) {
    return solveWithMasks(grid, { limit }).count;
  }

  function generateSolvedGrid(rng = Math.random) {
    const grid = new Uint8Array(81);
    // Fill the three independent diagonal boxes first for fast, uniform randomness.
    for (let k = 0; k < 3; k++) {
      const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
      const cells = BOX_CELLS[k * 4];
      for (let i = 0; i < 9; i++) grid[cells[i]] = digits[i];
    }
    return solveWithMasks(grid, { limit: 1, randomize: true, rng }).solution;
  }

  // Compute why a digit cannot sit in the other empty cells of a unit (for coaching).
  function findBlockingCells(unit, targetCell, digit, grid) {
    const blockers = new Set();
    for (const idx of unit.cells) {
      if (idx === targetCell || grid[idx] !== 0) continue;
      for (const peer of PEERS[idx]) {
        if (grid[peer] === digit) {
          // Prefer reporting one clean blocker per eliminated cell, prioritizing row/col alignment.
          if (ROW_OF[peer] === ROW_OF[idx] || COL_OF[peer] === COL_OF[idx]) {
            blockers.add(peer);
            break;
          }
        }
      }
      // Fallback: if no row/col blocker matched, add a box blocker.
      let covered = false;
      for (const b of blockers) {
        if (ROW_OF[b] === ROW_OF[idx] || COL_OF[b] === COL_OF[idx] || BOX_OF[b] === BOX_OF[idx]) {
          covered = true;
          break;
        }
      }
      if (!covered) {
        for (const peer of PEERS[idx]) {
          if (grid[peer] === digit) {
            blockers.add(peer);
            break;
          }
        }
      }
    }
    return [...blockers];
  }

  // Build candidate masks taking user-eliminated notes into account only when helpful
  // (never lets stale or erroneous user notes hide the true solution during solving).
  function applyNoteMasks(baseCands, userNotes, solution = null) {
    const cands = new Uint16Array(baseCands);
    if (!userNotes) return cands;
    for (let i = 0; i < 81; i++) {
      if (cands[i] && userNotes[i]) {
        if (solution && (userNotes[i] & (1 << solution[i])) === 0) continue;
        const masked = cands[i] & userNotes[i];
        if (masked) cands[i] = masked;
      }
    }
    return cands;
  }

  function findNextLogicalStep(grid, cands, options = {}) {
    // 1. Hidden Single in Box (most intuitive for humans & seniors!)
    // 2. Hidden Single in Row / Column
    for (const unit of UNITS) {
      for (let d = 1; d <= 9; d++) {
        const bit = 1 << d;
        let alreadyPlaced = false;
        const spots = [];
        for (const idx of unit.cells) {
          if (grid[idx] === d) {
            alreadyPlaced = true;
            break;
          }
          if (grid[idx] === 0 && (cands[idx] & bit)) spots.push(idx);
        }
        if (!alreadyPlaced && spots.length === 1) {
          const cell = spots[0];
          return {
            kind: unit.type === 'box' ? 'hidden-single-box' :
              unit.type === 'row' ? 'hidden-single-row' : 'hidden-single-col',
            action: 'place',
            cell,
            digit: d,
            unitType: unit.type,
            unitIndex: unit.index,
            unitCells: [...unit.cells],
            blockers: findBlockingCells(unit, cell, d, grid)
          };
        }
      }
    }

    // 3. Naked Single (only one candidate left in the cell)
    for (let i = 0; i < 81; i++) {
      if (grid[i] === 0 && popcount(cands[i]) === 1) {
        const digit = firstDigit(cands[i]);
        const seenDigits = new Set();
        const blockers = [];
        for (const peer of PEERS[i]) {
          const v = grid[peer];
          if (v && !seenDigits.has(v)) {
            seenDigits.add(v);
            blockers.push(peer);
          }
        }
        return {
          kind: 'naked-single',
          action: 'place',
          cell: i,
          digit,
          unitType: 'cell',
          unitIndex: i,
          unitCells: [...new Set([...ROW_CELLS[ROW_OF[i]], ...COL_CELLS[COL_OF[i]], ...BOX_CELLS[BOX_OF[i]]])],
          blockers
        };
      }
    }

    if (options.singlesOnly) return null;

    // 4. Pointing Pair / Triple (box-line reduction)
    for (let b = 0; b < 9; b++) {
      const cells = BOX_CELLS[b];
      for (let d = 1; d <= 9; d++) {
        const bit = 1 << d;
        const spots = cells.filter(idx => grid[idx] === 0 && (cands[idx] & bit));
        if (spots.length < 2 || spots.length > 3) continue;
        const r = ROW_OF[spots[0]];
        const c = COL_OF[spots[0]];
        if (spots.every(idx => ROW_OF[idx] === r)) {
          const elims = ROW_CELLS[r].filter(
            idx => BOX_OF[idx] !== b && grid[idx] === 0 && (cands[idx] & bit)
          );
          if (elims.length) {
            return {
              kind: 'pointing-pair',
              action: 'eliminate',
              digit: d,
              digits: [d],
              lineType: 'row',
              lineIndex: r,
              unitType: 'box',
              unitIndex: b,
              unitCells: [...ROW_CELLS[r]],
              sourceCells: spots,
              elimCells: elims
            };
          }
        }
        if (spots.every(idx => COL_OF[idx] === c)) {
          const elims = COL_CELLS[c].filter(
            idx => BOX_OF[idx] !== b && grid[idx] === 0 && (cands[idx] & bit)
          );
          if (elims.length) {
            return {
              kind: 'pointing-pair',
              action: 'eliminate',
              digit: d,
              digits: [d],
              lineType: 'col',
              lineIndex: c,
              unitType: 'box',
              unitIndex: b,
              unitCells: [...COL_CELLS[c]],
              sourceCells: spots,
              elimCells: elims
            };
          }
        }
      }
    }

    // 5. Naked Pair in Box / Row / Column
    for (const unit of UNITS) {
      const pairs = unit.cells.filter(idx => grid[idx] === 0 && popcount(cands[idx]) === 2);
      for (let i = 0; i < pairs.length; i++) {
        for (let j = i + 1; j < pairs.length; j++) {
          const a = pairs[i], b = pairs[j];
          if (cands[a] !== cands[b]) continue;
          const pairMask = cands[a];
          const elims = unit.cells.filter(
            idx => idx !== a && idx !== b && grid[idx] === 0 && (cands[idx] & pairMask)
          );
          if (elims.length) {
            return {
              kind: 'naked-pair',
              action: 'eliminate',
              digits: bitsToDigits(pairMask),
              unitType: unit.type,
              unitIndex: unit.index,
              unitCells: [...unit.cells],
              sourceCells: [a, b],
              elimCells: elims
            };
          }
        }
      }
    }

    return null;
  }

  // Evaluate human difficulty of a puzzle by simulating logical solving.
  // Returns { level: 1|2|3|4, score, clues, solvedLogically, counts }
  function ratePuzzle(puzzle) {
    const grid = new Uint8Array(puzzle);
    const cands = getCandidates(grid);
    let clues = 0;
    for (let i = 0; i < 81; i++) if (grid[i]) clues++;
    const counts = {
      hiddenBox: 0,
      hiddenLine: 0,
      nakedSingle: 0,
      pointing: 0,
      nakedPair: 0
    };
    let steps = 0;
    while (steps < 300) {
      steps++;
      const empty = grid.indexOf(0);
      if (empty === -1) break;
      const step = findNextLogicalStep(grid, cands);
      if (!step) {
        return { level: 4, score: 400 + (81 - clues) * 4, clues, solvedLogically: false, counts };
      }
      if (step.action === 'place') {
        grid[step.cell] = step.digit;
        cands[step.cell] = 0;
        const bit = 1 << step.digit;
        for (const p of PEERS[step.cell]) cands[p] &= ~bit;
        if (step.kind === 'hidden-single-box') counts.hiddenBox++;
        else if (step.kind === 'naked-single') counts.nakedSingle++;
        else counts.hiddenLine++;
      } else {
        let changed = false;
        const mask = step.digits.reduce((m, d) => m | (1 << d), 0);
        for (const idx of step.elimCells) {
          const next = cands[idx] & ~mask;
          if (next !== cands[idx]) {
            cands[idx] = next;
            changed = true;
          }
        }
        if (!changed) break;
        if (step.kind === 'pointing-pair') counts.pointing++;
        else counts.nakedPair++;
      }
    }
    const solvedLogically = grid.indexOf(0) === -1;
    let level = 1;
    if (!solvedLogically) level = 4;
    else if (counts.pointing > 0 || counts.nakedPair > 0) level = 3;
    else if (clues <= 35 || counts.hiddenLine >= 4) level = 2;
    const score =
      counts.hiddenBox * 1 +
      counts.nakedSingle * 2 +
      counts.hiddenLine * 3 +
      counts.pointing * 12 +
      counts.nakedPair * 16 +
      (81 - clues) * 2;
    return { level, score, clues, solvedLogically, counts };
  }

  const DIFFICULTY_SPEC = {
    easy:   { targetClues: 40, minClues: 37, maxClues: 44, targetLevel: 1 },
    medium: { targetClues: 33, minClues: 31, maxClues: 36, targetLevel: 2 },
    hard:   { targetClues: 28, minClues: 26, maxClues: 31, targetLevel: 3 },
    expert: { targetClues: 24, minClues: 22, maxClues: 27, targetLevel: 4 }
  };

  function carvePuzzle(solved, targetClues, rng) {
    const grid = new Uint8Array(solved);
    // 180-degree symmetric pairs create classic, balanced boards.
    const pairs = [];
    for (let i = 0; i < 40; i++) pairs.push([i, 80 - i]);
    shuffle(pairs, rng);
    pairs.push([40]);
    let clues = 81;

    for (const pair of pairs) {
      if (clues <= targetClues) break;
      const saved = pair.map(idx => grid[idx]);
      for (const idx of pair) grid[idx] = 0;
      if (countSolutions(grid, 2) === 1) {
        clues -= pair.length;
      } else {
        pair.forEach((idx, k) => { grid[idx] = saved[k]; });
      }
    }
    return { grid, clues };
  }

  function generatePuzzle(difficulty = 'easy', rng = Math.random) {
    const spec = DIFFICULTY_SPEC[difficulty] || DIFFICULTY_SPEC.easy;
    const maxAttempts = difficulty === 'expert' ? 14 : difficulty === 'hard' ? 10 : 6;
    const deadline = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 280;
    let best = null;
    let bestFit = Infinity;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const solution = generateSolvedGrid(rng);
      const jitter = Math.floor((rng() - 0.5) * 3);
      const target = Math.max(spec.minClues, Math.min(spec.maxClues, spec.targetClues + jitter));
      const { grid, clues } = carvePuzzle(solution, target, rng);
      const rating = ratePuzzle(grid);

      const levelDiff = Math.abs(rating.level - spec.targetLevel);
      const clueDiff = Math.abs(clues - spec.targetClues);
      const fit = levelDiff * 25 + clueDiff;
      if (fit < bestFit) {
        bestFit = fit;
        best = {
          difficulty: DIFFICULTY_SPEC[difficulty] ? difficulty : 'easy',
          puzzle: gridToString(grid),
          solution: gridToString(solution),
          clues,
          rating
        };
      }
      if (rating.level === spec.targetLevel && clues >= spec.minClues && clues <= spec.maxClues) {
        break;
      }
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now >= deadline) break;
    }
    return best;
  }

  // Produce a human-friendly hint for the current board state.
  // Always checks conflicts/wrong entries first before suggesting a logical deduction.
  function findHumanHint(grid, solution, userNotes = null) {
    const conflicts = getConflicts(grid);
    if (conflicts.size > 0) {
      const cell = [...conflicts][0];
      return {
        kind: 'conflict',
        action: 'fix',
        cell,
        digit: grid[cell],
        unitType: 'cell',
        unitIndex: cell,
        unitCells: [...conflicts],
        blockers: [...conflicts].filter(i => i !== cell)
      };
    }

    if (solution) {
      for (let i = 0; i < 81; i++) {
        if (grid[i] !== 0 && grid[i] !== solution[i]) {
          return {
            kind: 'wrong-cell',
            action: 'fix',
            cell: i,
            digit: grid[i],
            unitType: 'cell',
            unitIndex: i,
            unitCells: [i],
            blockers: []
          };
        }
      }
    }

    if (grid.indexOf(0) === -1) return { kind: 'solved', action: 'none' };

    const rawCands = getCandidates(grid);
    // 1. Always prefer an immediate single deducible directly from the board.
    const rawSingle = findNextLogicalStep(grid, rawCands, { singlesOnly: true });
    if (rawSingle) return rawSingle;

    // 2. Respect valid user note eliminations so already-applied pointing/naked pairs
    //    advance cleanly to the unlocked single, next elimination, or expert fallback.
    const effective = userNotes ? applyNoteMasks(rawCands, userNotes, solution) : rawCands;
    const step = findNextLogicalStep(grid, effective);
    if (step) return step;

    // Fallback for deep expert boards beyond singles/pointing/naked pairs:
    // guide the player to the tightest cell rather than spoiling immediately.
    let bestIdx = -1;
    let bestCount = 10;
    for (let i = 0; i < 81; i++) {
      if (grid[i] === 0) {
        const n = popcount(rawCands[i]);
        if (n > 0 && n < bestCount) {
          bestCount = n;
          bestIdx = i;
        }
      }
    }
    if (bestIdx === -1 || !solution) return { kind: 'none', action: 'none' };
    return {
      kind: 'fallback-cell',
      action: 'place',
      cell: bestIdx,
      digit: solution[bestIdx],
      candidates: bitsToDigits(rawCands[bestIdx]),
      unitType: 'cell',
      unitIndex: bestIdx,
      unitCells: [...ROW_CELLS[ROW_OF[bestIdx]], ...COL_CELLS[COL_OF[bestIdx]]],
      blockers: []
    };
  }

  return {
    ROW_OF, COL_OF, BOX_OF, ROW_CELLS, COL_CELLS, BOX_CELLS, PEERS, UNITS,
    DEFAULT_PUZZLE, DEFAULT_SOLUTION, DIFFICULTY_SPEC,
    parseGrid, gridToString, popcount, bitsToDigits,
    isValidBoard, getConflicts, getCandidates,
    solve, countSolutions, generateSolvedGrid,
    ratePuzzle, generatePuzzle, findHumanHint
  };
});
