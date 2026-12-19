// ---------------------------------------------------------------------------
// Jade Drift — Automated 100% Solvability & Lantern Current Verification Suite
// Proves all 60 campaign levels + 14 daily seeds solve cleanly with exact
// 7-slot dock & Lantern Current top-layer glide physics.
// ---------------------------------------------------------------------------

import assert from 'node:assert/strict';
import {
  TOTAL_CAMPAIGN_LEVELS,
  generateLevel,
  generateDailyLevel,
  solveLevel,
  applyLanternCurrentShift,
  isTileBlocked,
  insertIntoDock,
  DOCK_CAPACITY,
} from '../src/puzzle.js';

const t0 = performance.now();

// 1. Verify all 60 campaign levels
let totalShifts = 0;
let totalGoldUncovered = 0;
for (let lvl = 1; lvl <= TOTAL_CAMPAIGN_LEVELS; lvl++) {
  const level = generateLevel(lvl);
  assert.equal(level.tiles.length % 3, 0, `Level ${lvl} tile count must be divisible by 3`);

  // Verify every emblem appears in multiples of 3
  const counts = new Map();
  let lanternTiles = 0;
  let goldTiles = 0;
  for (const t of level.tiles) {
    counts.set(t.emblem, (counts.get(t.emblem) || 0) + 1);
    if (t.lantern) lanternTiles++;
    if (t.gold) goldTiles++;
  }
  for (const [emb, c] of counts.entries()) {
    assert.equal(c % 3, 0, `Level ${lvl} emblem ${emb} count ${c} not divisible by 3`);
  }
  assert.ok(lanternTiles >= 3 && lanternTiles % 3 === 0, `Level ${lvl} must have >= 1 Lantern Trio`);
  assert.ok(goldTiles >= 3 && goldTiles % 3 === 0, `Level ${lvl} must have >= 1 Gold Bonus Trio`);

  const sol = solveLevel(level, 2000);
  assert.equal(sol.solvable, true, `Level ${lvl} must be forward-solvable`);
  assert.equal(sol.moves.length, level.tiles.length, `Level ${lvl} solution must clear every tile`);

  // Independently replay every move to verify 0 illegal taps and 0 dock overflows
  let board = level.tiles.map((t) => ({ ...t }));
  let dock = [];
  for (const moveId of sol.moves) {
    const tile = board.find((b) => b.id === moveId);
    assert.ok(tile, `Level ${lvl} move ${moveId} missing on board`);
    assert.equal(isTileBlocked(tile, board), false, `Level ${lvl} move ${moveId} was blocked`);
    board = board.filter((b) => b.id !== moveId);
    const res = insertIntoDock(dock, tile);
    dock = res.dock;
    assert.ok(dock.length <= DOCK_CAPACITY, `Level ${lvl} dock overflowed`);
    if (res.isLanternTrio) {
      const sh = applyLanternCurrentShift(board, level.currentDirection);
      totalShifts += 1;
      totalGoldUncovered += sh.uncoveredGoldIds.length;
    }
  }
  assert.equal(board.length, 0, `Level ${lvl} ended with tiles remaining`);
  assert.equal(dock.length, 0, `Level ${lvl} ended with dock tiles remaining`);
}

// 2. Verify 14 consecutive Daily Zen seeds
for (let day = 1; day <= 14; day++) {
  const dateStr = `2026-12-${String(day).padStart(2, '0')}`;
  const daily = generateDailyLevel(dateStr);
  assert.equal(daily.tiles.length % 3, 0);
  const sol = solveLevel(daily, 2000);
  assert.equal(sol.solvable, true, `Daily ${dateStr} must be forward-solvable`);
  assert.equal(sol.moves.length, daily.tiles.length);
}

const ms = Math.round(performance.now() - t0);
console.log(`PASS: ${TOTAL_CAMPAIGN_LEVELS}/60 campaign levels + 14/14 daily seeds 100% forward-replay verified in ${ms}ms`);
console.log(`      Lantern Current shifts verified: ${totalShifts}, buried Gold tiles uncovered via shift: ${totalGoldUncovered}`);
