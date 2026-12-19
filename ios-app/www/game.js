// ---------------------------------------------------------------------------
// Jade Drift — Commercial Neon-Zen 3D Layered Triple-Tile Match Engine
//  * Carved Jade, Moonlit Ivory, Midnight Lacquer & Imperial Gold 3D tiles
//  * 12 custom illustrated botanical/ceramic emblems (ZERO system emojis)
//  * Exact Lantern Current Twist: clearing 3 highlighted Lantern tiles glides
//    the top tile layer one notch to uncover buried Gold Bonus tiles & build
//    the Zen Combo multiplier (x1 -> x5).
//  * Interactive Level 1 Guided Onboarding + Invalid-Tap Shake Feedback
//  * Full Hybrid Monetization (AdMob 9.1 + StoreKit 2 IAP + Revive + Boosters)
// ---------------------------------------------------------------------------

import {
  DOCK_CAPACITY,
  TILE_EMBLEMS,
  CHAPTERS,
  TOTAL_CAMPAIGN_LEVELS,
  isTileBlocked,
  getUnlockedTiles,
  applyLanternCurrentShift,
  insertIntoDock,
  findBestHintMove,
  generateLevel,
  generateDailyLevel,
  getTodayDateString,
  shuffleBoardEmblems,
} from './puzzle.js';
import { Audio } from './audio.js';
import { Ads } from './ads.js';
import { Economy, ECONOMY_COSTS, ECONOMY_REWARDS } from './iap.js';

const EMBLEM_MAP = new Map(TILE_EMBLEMS.map((e) => [e.id, e]));
const PROG_KEY = 'jadedrift_progress_v1';

// ---------------------------------------------------------------------------
// Persistent Campaign & Daily Progress
// ---------------------------------------------------------------------------
function loadProgress() {
  try {
    const raw = localStorage.getItem(PROG_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        currentLevel: Math.max(1, Math.min(TOTAL_CAMPAIGN_LEVELS, p.currentLevel || 1)),
        clearedLevels: Array.isArray(p.clearedLevels) ? p.clearedLevels : [],
        dailyCompletedDates: Array.isArray(p.dailyCompletedDates) ? p.dailyCompletedDates : [],
        dailyStreak: p.dailyStreak || 0,
        bestCombo: p.bestCombo || 1,
        onboardingDone: !!p.onboardingDone,
      };
    }
  } catch {}
  return {
    currentLevel: 1,
    clearedLevels: [],
    dailyCompletedDates: [],
    dailyStreak: 0,
    bestCombo: 1,
    onboardingDone: false,
  };
}

let progress = loadProgress();
function saveProgress() {
  try { localStorage.setItem(PROG_KEY, JSON.stringify(progress)); } catch {}
}

// ---------------------------------------------------------------------------
// DOM References
// ---------------------------------------------------------------------------
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

const screenHome = document.getElementById('screen-home');
const screenGame = document.getElementById('screen-game');
const modalWin = document.getElementById('modal-win');
const modalFail = document.getElementById('modal-fail');
const modalShop = document.getElementById('modal-shop');
const modalLevels = document.getElementById('modal-levels');
const modalHelp = document.getElementById('modal-help');

const homeCoinVal = document.getElementById('home-coin-val');
const hudCoinVal = document.getElementById('hud-coin-val');
const homeChapterLabel = document.getElementById('home-chapter-label');
const btnPlayLabel = document.getElementById('btn-play-label');
const dailySub = document.getElementById('daily-sub');
const statCleared = document.getElementById('stat-cleared');
const statStreak = document.getElementById('stat-streak');
const statBestCombo = document.getElementById('stat-best-combo');

const hudLevelTitle = document.getElementById('hud-level-title');
const hudTilesLeft = document.getElementById('hud-tiles-left');
const hudCurrentLabel = document.getElementById('hud-current-label');
const hudCurrentArrow = document.getElementById('hud-current-arrow');
const hudComboPill = document.getElementById('hud-combo-pill');
const hudComboVal = document.getElementById('hud-combo-val');
const hudTipBanner = document.getElementById('hud-tip-banner');
const shiftToast = document.getElementById('shift-toast');

const badgeUndo = document.getElementById('badge-undo');
const badgeHint = document.getElementById('badge-hint');
const badgeShuffle = document.getElementById('badge-shuffle');
const costUndo = document.getElementById('cost-undo');
const costHint = document.getElementById('cost-hint');
const costShuffle = document.getElementById('cost-shuffle');

const winTitle = document.getElementById('win-title');
const winSubtitle = document.getElementById('win-subtitle');
const winScoreEl = document.getElementById('win-score');
const winComboEl = document.getElementById('win-combo');
const winCoinsEl = document.getElementById('win-coins');
const btnWinDouble = document.getElementById('btn-win-double');
const winDoubleLbl = document.getElementById('win-double-lbl');
const btnWinNext = document.getElementById('btn-win-next');

const shopCoinsVal = document.getElementById('shop-coins-val');
const shopHintsVal = document.getElementById('shop-hints-val');
const shopShufflesVal = document.getElementById('shop-shuffles-val');
const shopListEl = document.getElementById('shop-list');
const shopStatusEl = document.getElementById('shop-status');
const levelsGridEl = document.getElementById('levels-grid');

// ---------------------------------------------------------------------------
// Live Runtime State
// ---------------------------------------------------------------------------
let mode = 'home'; // 'home' | 'game'
let activeLevel = null;
let boardTiles = [];
let dockTiles = [];
let undoHistory = [];
let score = 0;
let zenCombo = 1;
let maxZenComboThisLevel = 1;
let revivedThisLevel = false;
let goldTriosCleared = 0;
let movesMade = 0;
let winCoinsEarned = 0;
let winDoubleClaimed = false;
let levelEnded = false;
let toastTimer = null;
let lastMoveAt = performance.now();

// Visual animation objects
const flyingTiles = []; // { tile, sx, sy, ex, ey, startAt, dur }
const particles = [];   // { x, y, vx, vy, r, color, life, maxLife, kind }
const floatingTexts = []; // { x, y, text, color, life, maxLife }
const ripples = [];     // { x, y, r, maxR, alpha }
const ambientLanterns = [];
const currentWave = { active: false, startAt: 0, dur: 650, dir: 'right' };

// Layout geometry computed dynamically on resize / render
let viewW = 440;
let viewH = 956;
let dpr = 1;
let layout = {
  tileW: 62,
  tileH: 74,
  stepX: 62,
  stepY: 70,
  originX: 40,
  originY: 160,
  dockX: 16,
  dockY: 760,
  dockW: 408,
  dockH: 74,
  slotW: 52,
  slotH: 60,
};

// Seed ambient drifting river lanterns
for (let i = 0; i < 14; i++) {
  ambientLanterns.push({
    x: Math.random(),
    y: Math.random(),
    r: 10 + Math.random() * 18,
    vx: 0.008 + Math.random() * 0.012,
    vy: -0.003 + Math.random() * 0.006,
    phase: Math.random() * Math.PI * 2,
    hue: i % 3 === 0 ? 'jade' : 'amber',
  });
}

// ---------------------------------------------------------------------------
// Layout & Responsive Framing (6.9" iPhone & 13" iPad)
// ---------------------------------------------------------------------------
function resizeCanvas() {
  dpr = Math.min(window.devicePixelRatio || 1, 3);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  computeLayout();
}

function computeLayout() {
  const isWide = viewW >= 720;
  const maxHudW = isWide ? 760 : Math.min(viewW - 24, 520);

  // Dock sits right above the bottom booster bar
  const bottomSafe = isWide ? 118 : 104;
  const dockH = isWide ? 92 : 74;
  const dockW = Math.min(maxHudW, isWide ? 620 : viewW - 22);
  const dockX = (viewW - dockW) / 2;
  const dockY = viewH - bottomSafe - dockH;
  const slotPad = 8;
  const slotW = (dockW - slotPad * 8) / DOCK_CAPACITY;
  const slotH = dockH - 14;

  // Board playable region between top HUD bars and tip banner above dock
  const topBound = isWide ? 156 : 158;
  const botBound = dockY - (isWide ? 48 : 42);
  const availW = Math.min(viewW - 34, isWide ? 680 : 480);
  const availH = Math.max(220, botBound - topBound);

  // Compute bounding box of current board tiles (or default 5.5 x 5.5)
  let minX = 0, maxX = 5, minY = 0, maxY = 5;
  if (boardTiles.length > 0) {
    minX = Infinity; maxX = -Infinity; minY = Infinity; maxY = -Infinity;
    for (const t of boardTiles) {
      if (t.x < minX) minX = t.x;
      if (t.x > maxX) maxX = t.x;
      if (t.y < minY) minY = t.y;
      if (t.y > maxY) maxY = t.y;
    }
    // Keep stable framing span so Lantern Current shifts don't jump the camera
    minX = Math.min(minX, 0.5);
    maxX = Math.max(maxX, 4.5);
    minY = Math.min(minY, 0.5);
    maxY = Math.max(maxY, 4.5);
  }

  const cols = (maxX - minX) + 1.4;
  const rows = (maxY - minY) + 1.4;

  const rawTileW = Math.min(availW / cols, (availH / rows) / 1.14);
  const tileW = Math.max(46, Math.min(isWide ? 94 : 74, rawTileW));
  const tileH = tileW * 1.16;
  const stepX = tileW * 0.98;
  const stepY = tileH * 0.92;

  const boardPixelW = (maxX - minX) * stepX + tileW;
  const boardPixelH = (maxY - minY) * stepY + tileH;
  const originX = (viewW - boardPixelW) / 2 - minX * stepX;
  const originY = topBound + (availH - boardPixelH) / 2 - minY * stepY + 8;

  layout = { tileW, tileH, stepX, stepY, originX, originY, dockX, dockY, dockW, dockH, slotW, slotH };
}

function tileScreenPos(t) {
  const rx = t.animX !== undefined ? t.animX : t.x;
  const ry = t.animY !== undefined ? t.animY : t.y;
  const liftX = -t.z * (layout.tileW * 0.065);
  const liftY = -t.z * (layout.tileH * 0.085);
  const shakeX = t.shakeUntil && performance.now() < t.shakeUntil
    ? Math.sin((t.shakeUntil - performance.now()) * 0.055) * 7
    : 0;
  return {
    x: layout.originX + rx * layout.stepX + liftX + shakeX,
    y: layout.originY + ry * layout.stepY + liftY,
  };
}

function dockSlotPos(idx) {
  const pad = 8;
  return {
    x: layout.dockX + pad + idx * (layout.slotW + pad),
    y: layout.dockY + 7,
  };
}

// ---------------------------------------------------------------------------
// Toast & Floating Text Helpers
// ---------------------------------------------------------------------------
function showShiftToast(text, duration = 2200) {
  shiftToast.textContent = text;
  shiftToast.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => shiftToast.classList.remove('show'), duration);
}

function spawnBurst(x, y, color, count = 18) {
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
    const spd = 1.6 + Math.random() * 4.4;
    particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 1.2,
      r: 2.5 + Math.random() * 4.2,
      color,
      life: 0,
      maxLife: 36 + Math.random() * 22,
      kind: i % 3 === 0 ? 'petal' : 'spark',
    });
  }
}

function spawnFloatingText(x, y, text, color = '#FFD866') {
  floatingTexts.push({ x, y, text, color, life: 0, maxLife: 58 });
}

function spawnRipple(x, y, maxR = 110) {
  ripples.push({ x, y, r: 8, maxR, alpha: 0.42 });
}

// ---------------------------------------------------------------------------
// UI Sync
// ---------------------------------------------------------------------------
function syncSoundUI() {
  document.body.classList.toggle('is-muted', Audio.isMuted());
}

function syncEconomyUI() {
  const econ = Economy.getState();
  homeCoinVal.textContent = String(econ.coins);
  hudCoinVal.textContent = String(econ.coins);
  shopCoinsVal.textContent = String(econ.coins);
  shopHintsVal.textContent = String(econ.hints);
  shopShufflesVal.textContent = String(econ.shuffles);

  badgeUndo.textContent = String(econ.undos);
  badgeHint.textContent = String(econ.hints);
  badgeShuffle.textContent = String(econ.shuffles);

  costUndo.textContent = econ.undos > 0 ? 'Stock' : `${ECONOMY_COSTS.undo} Coins`;
  costHint.textContent = econ.hints > 0 ? 'Stock' : `${ECONOMY_COSTS.hint} Coins`;
  costShuffle.textContent = econ.shuffles > 0 ? 'Stock' : `${ECONOMY_COSTS.shuffle} Coins`;
}

function syncHomeUI() {
  const chIdx = Math.min(CHAPTERS.length - 1, Math.floor((progress.currentLevel - 1) / 10));
  const ch = CHAPTERS[chIdx];
  homeChapterLabel.textContent = `Chapter ${ch.id} · ${ch.name}`;
  btnPlayLabel.textContent = `PLAY LEVEL ${progress.currentLevel}`;

  const today = getTodayDateString();
  const doneToday = progress.dailyCompletedDates.includes(today);
  dailySub.textContent = doneToday ? 'Completed!' : '+50 Coins';

  statCleared.textContent = `${progress.clearedLevels.length} / ${TOTAL_CAMPAIGN_LEVELS}`;
  statStreak.textContent = `${progress.dailyStreak} ${progress.dailyStreak === 1 ? 'Day' : 'Days'}`;
  statBestCombo.textContent = `x${progress.bestCombo}`;
}

function syncGameHUD() {
  if (!activeLevel) return;
  hudLevelTitle.textContent = activeLevel.isDaily ? 'DAILY ZEN' : `LEVEL ${activeLevel.id}`;
  const left = boardTiles.length + dockTiles.length;
  hudTilesLeft.textContent = left === 1 ? '1 Tile Left' : `${left} Tiles Left`;

  const dirNames = { right: 'Drift Right', left: 'Drift Left', down: 'Drift Down' };
  const dirArrows = { right: '→', left: '←', down: '↓' };
  const dir = activeLevel.currentDirection || 'right';
  hudCurrentLabel.textContent = `Lantern Current: ${dirNames[dir] || 'Drift Right'}`;
  hudCurrentArrow.textContent = dirArrows[dir] || '→';

  hudComboVal.textContent = `x${zenCombo}`;
  hudComboPill.classList.toggle('hot', zenCombo >= 2);

  // Onboarding concise cue vs normal subtle cue
  if (isOnboardingActive()) {
    hudTipBanner.textContent = 'Tap 3 glowing Lantern tiles!';
  } else if (!activeLevel.isDaily && activeLevel.id === 2) {
    hudTipBanner.textContent = 'Clear Lantern trios to uncover Gold!';
  } else if (!activeLevel.isDaily && activeLevel.id === 3) {
    hudTipBanner.textContent = 'Match Gold tiles for +15 bonus coins!';
  } else {
    const lanternLeft = boardTiles.some((t) => t.lantern);
    hudTipBanner.textContent = lanternLeft
      ? 'Match 3 Lantern tiles to shift & uncover Gold!'
      : 'Clear remaining trios to finish the pond.';
  }
}

function isOnboardingActive() {
  return mode === 'game' && activeLevel && !activeLevel.isDaily && activeLevel.id === 1 && !progress.onboardingDone && movesMade < 2;
}

function getGuidedOnboardingTile() {
  if (!isOnboardingActive()) return null;
  const unlocked = getUnlockedTiles(boardTiles);
  if (unlocked.length === 0) return null;
  // Prefer a Lantern-blessed tile matching anything already in dock, or any unlocked Lantern tile
  if (dockTiles.length > 0) {
    const inDock = dockTiles[0].emblem;
    const match = unlocked.find((t) => t.emblem === inDock);
    if (match) return match;
  }
  const lantern = unlocked.find((t) => t.lantern);
  return lantern || findBestHintMove(boardTiles, dockTiles, activeLevel.currentDirection);
}

// ---------------------------------------------------------------------------
// Level Lifecycle
// ---------------------------------------------------------------------------
function startLevel(levelNum, isDaily = false) {
  activeLevel = isDaily ? generateDailyLevel(getTodayDateString()) : generateLevel(levelNum);
  boardTiles = activeLevel.tiles.map((t) => ({
    ...t,
    animX: t.x,
    animY: t.y,
    fromX: t.x,
    fromY: t.y,
    glideStart: 0,
    glideDur: 0,
    goldRevealUntil: 0,
    shakeUntil: 0,
    hintGlowUntil: 0,
  }));
  dockTiles = [];
  undoHistory = [];
  flyingTiles.length = 0;
  score = 0;
  zenCombo = 1;
  maxZenComboThisLevel = 1;
  revivedThisLevel = false;
  goldTriosCleared = 0;
  movesMade = 0;
  winDoubleClaimed = false;
  levelEnded = false;
  lastMoveAt = performance.now();

  mode = 'game';
  screenHome.classList.remove('active');
  screenGame.classList.add('active');
  closeAllModals();
  computeLayout();
  syncGameHUD();
  syncEconomyUI();
}

function goHome() {
  mode = 'home';
  closeAllModals();
  screenGame.classList.remove('active');
  screenHome.classList.add('active');
  syncHomeUI();
  syncEconomyUI();
}

function closeAllModals() {
  modalWin.classList.remove('open');
  modalFail.classList.remove('open');
  modalShop.classList.remove('open');
  modalLevels.classList.remove('open');
  modalHelp.classList.remove('open');
}

// ---------------------------------------------------------------------------
// Core Tile Tap & Lantern Current Resolution
// ---------------------------------------------------------------------------
function tapBoardTile(tile) {
  if (levelEnded || mode !== 'game') return;

  if (isTileBlocked(tile, boardTiles)) {
    // Mandatory §8 invalid-tap feedback: shake + sound + crisp 4-word cue
    tile.shakeUntil = performance.now() + 280;
    Audio.blocked();
    const p = tileScreenPos(tile);
    spawnFloatingText(p.x + layout.tileW / 2, p.y - 6, 'Clear top tile first!', '#FB7185');
    showShiftToast('Clear top tile first!', 1300);
    return;
  }

  if (dockTiles.length >= DOCK_CAPACITY) return;

  Audio.tileTap();
  const startPos = tileScreenPos(tile);
  spawnRipple(startPos.x + layout.tileW / 2, startPos.y + layout.tileH / 2, 75);

  // Save undo snapshot (only if this move won't immediately clear a trio)
  undoHistory.push({
    tile: { ...tile },
    prevDockIds: dockTiles.map((d) => d.id),
  });
  if (undoHistory.length > 20) undoHistory.shift();

  // Remove from board
  boardTiles = boardTiles.filter((b) => b.id !== tile.id);
  movesMade += 1;
  lastMoveAt = performance.now();
  if (movesMade >= 2 && activeLevel.id === 1 && !progress.onboardingDone) {
    progress.onboardingDone = true;
    saveProgress();
  }

  const res = insertIntoDock(dockTiles, tile);
  const targetSlot = dockSlotPos(Math.min(DOCK_CAPACITY - 1, res.insertIdx));

  flyingTiles.push({
    tile,
    sx: startPos.x,
    sy: startPos.y,
    ex: targetSlot.x,
    ey: targetSlot.y,
    startAt: performance.now(),
    dur: 170,
  });

  dockTiles = res.dock;

  if (res.matched) {
    // Clear undo history on match so players don't un-clear resolved trios
    undoHistory.length = 0;

    const matchX = targetSlot.x + layout.slotW / 2;
    const matchY = targetSlot.y + layout.slotH / 2;
    const emb = EMBLEM_MAP.get(tile.emblem);

    let pts = 120 * zenCombo;
    if (res.isGoldTrio) {
      pts *= 2;
      goldTriosCleared += 1;
      Economy.addCoins(ECONOMY_REWARDS.goldTrioBonus);
      spawnBurst(matchX, matchY, '#FFD866', 28);
      spawnFloatingText(matchX, matchY - 22, `GOLD TRIO! +${ECONOMY_REWARDS.goldTrioBonus} COINS`, '#FFD866');
    } else {
      spawnBurst(matchX, matchY, emb ? emb.primary : '#34D399', 20);
      spawnFloatingText(matchX, matchY - 18, `+${pts}`, '#A7F3D0');
    }
    score += pts;
    Audio.match(zenCombo);

    // SIGNATURE TWIST: Lantern Trio clears -> Lantern Current top-layer glide!
    if (res.isLanternTrio) {
      zenCombo = Math.min(5, zenCombo + 1);
      if (zenCombo > maxZenComboThisLevel) maxZenComboThisLevel = zenCombo;
      if (zenCombo > progress.bestCombo) {
        progress.bestCombo = zenCombo;
        saveProgress();
      }
      triggerLanternCurrentShift();
    }
  }

  syncGameHUD();

  // Check Win
  if (boardTiles.length === 0 && dockTiles.length === 0) {
    handleWin();
    return;
  }

  // Check Dock Full Fail
  if (dockTiles.length >= DOCK_CAPACITY) {
    handleFail();
  }
}

function triggerLanternCurrentShift() {
  const dir = activeLevel.currentDirection || 'right';
  const prevCoords = new Map(boardTiles.map((t) => [t.id, { x: t.x, y: t.y }]));
  const shiftRes = applyLanternCurrentShift(boardTiles, dir);

  const now = performance.now();
  currentWave.active = true;
  currentWave.startAt = now;
  currentWave.dir = dir;

  for (const t of boardTiles) {
    const prev = prevCoords.get(t.id);
    if (prev && (prev.x !== t.x || prev.y !== t.y)) {
      t.fromX = prev.x;
      t.fromY = prev.y;
      t.animX = prev.x;
      t.animY = prev.y;
      t.glideStart = now;
      t.glideDur = 380;
    }
  }

  Audio.lanternCurrent();

  if (shiftRes.uncoveredGoldIds.length > 0) {
    Audio.goldReveal();
    for (const gid of shiftRes.uncoveredGoldIds) {
      const gt = boardTiles.find((b) => b.id === gid);
      if (gt) {
        gt.goldRevealUntil = now + 1500;
        const gp = tileScreenPos(gt);
        spawnBurst(gp.x + layout.tileW / 2, gp.y + layout.tileH / 2, '#FFD866', 24);
        spawnFloatingText(gp.x + layout.tileW / 2, gp.y - 10, 'GOLD UNCOVERED!', '#FFD866');
      }
    }
    showShiftToast(`LANTERN CURRENT · GOLD UNCOVERED! ZEN x${zenCombo}`, 2500);
  } else {
    showShiftToast(`LANTERN CURRENT SHIFT! ZEN COMBO x${zenCombo}`, 2200);
  }
}

function handleWin() {
  levelEnded = true;
  Audio.win();

  const base = activeLevel.isDaily ? ECONOMY_REWARDS.dailyWin : ECONOMY_REWARDS.levelWin;
  const flawless = revivedThisLevel ? 0 : ECONOMY_REWARDS.flawlessBonus;
  const comboBonus = (maxZenComboThisLevel - 1) * 5;
  winCoinsEarned = base + flawless + comboBonus;
  Economy.addCoins(winCoinsEarned);

  if (activeLevel.isDaily) {
    const today = getTodayDateString();
    if (!progress.dailyCompletedDates.includes(today)) {
      progress.dailyCompletedDates.push(today);
      progress.dailyStreak += 1;
    }
  } else {
    if (!progress.clearedLevels.includes(activeLevel.id)) {
      progress.clearedLevels.push(activeLevel.id);
    }
    if (activeLevel.id >= progress.currentLevel && activeLevel.id < TOTAL_CAMPAIGN_LEVELS) {
      progress.currentLevel = activeLevel.id + 1;
    }
  }
  saveProgress();

  winTitle.textContent = activeLevel.isDaily ? 'DAILY ZEN MASTERED!' : 'SERENE CLEAR!';
  winSubtitle.textContent = activeLevel.isDaily
    ? `Daily Streak: ${progress.dailyStreak} ${progress.dailyStreak === 1 ? 'Day' : 'Days'}`
    : `Level ${activeLevel.id} Complete`;
  winScoreEl.textContent = score.toLocaleString();
  winComboEl.textContent = `x${maxZenComboThisLevel}`;
  winCoinsEl.textContent = `+${winCoinsEarned}`;
  winDoubleLbl.textContent = `WATCH AD FOR +${winCoinsEarned} BONUS COINS`;
  btnWinDouble.disabled = false;
  btnWinDouble.style.opacity = '1';
  btnWinNext.querySelector('span').textContent = activeLevel.isDaily ? 'BACK TO SANCTUARY' : `LEVEL ${Math.min(TOTAL_CAMPAIGN_LEVELS, activeLevel.id + 1)}`;

  spawnBurst(viewW * 0.5, viewH * 0.36, '#34D399', 36);
  spawnBurst(viewW * 0.5, viewH * 0.36, '#FFD866', 28);

  setTimeout(() => {
    modalWin.classList.add('open');
    Ads.onLevelComplete().catch(() => {});
  }, 360);
}

function handleFail() {
  levelEnded = true;
  Audio.fail();
  setTimeout(() => {
    modalFail.classList.add('open');
  }, 260);
}

function performRevive() {
  if (dockTiles.length === 0) return;
  revivedThisLevel = true;
  levelEnded = false;
  modalFail.classList.remove('open');

  // Return up to 3 dock tiles safely back onto the top of the board
  const toReturn = dockTiles.splice(-3);
  const maxZ = boardTiles.reduce((m, t) => Math.max(m, t.z), 0);
  toReturn.forEach((t, idx) => {
    t.x = 1.0 + idx * 1.5;
    t.y = 0.0;
    t.z = maxZ + 1;
    t.animX = t.x;
    t.animY = t.y;
    boardTiles.push(t);
  });

  Audio.booster();
  showShiftToast('REVIVED! 3 tiles lifted back to pond', 1900);
  syncGameHUD();
}

// ---------------------------------------------------------------------------
// Boosters: Undo, Hint / Magnet, Lantern Shuffle, Free Ad Hint
// ---------------------------------------------------------------------------
function onUndo() {
  if (levelEnded || undoHistory.length === 0) {
    showShiftToast('Nothing to undo', 1100);
    return;
  }
  const spend = Economy.useUndo();
  if (!spend.ok) {
    openShop('Not enough coins for Undo');
    return;
  }
  const last = undoHistory.pop();
  const idx = dockTiles.findIndex((d) => d.id === last.tile.id);
  if (idx >= 0) {
    dockTiles.splice(idx, 1);
    boardTiles.push({ ...last.tile, animX: last.tile.x, animY: last.tile.y });
    Audio.booster();
    syncGameHUD();
  }
}

function onHint() {
  if (levelEnded || boardTiles.length === 0) return;
  const best = findBestHintMove(boardTiles, dockTiles, activeLevel.currentDirection);
  if (!best) return;
  const spend = Economy.useHint();
  if (!spend.ok) {
    openShop('Not enough coins for Hint');
    return;
  }
  best.hintGlowUntil = performance.now() + 900;
  Audio.booster();
  tapBoardTile(best);
}

function onShuffle() {
  if (levelEnded || boardTiles.length < 3) return;
  const spend = Economy.useShuffle();
  if (!spend.ok) {
    openShop('Not enough coins for Shuffle');
    return;
  }
  boardTiles = shuffleBoardEmblems(boardTiles, dockTiles, activeLevel.currentDirection).map((t) => ({
    ...t,
    animX: t.x,
    animY: t.y,
    hintGlowUntil: performance.now() + 500,
  }));
  Audio.booster();
  spawnBurst(viewW * 0.5, viewH * 0.45, '#5EEAD4', 28);
  showShiftToast('LANTERN SHUFFLE COMPLETE!', 1600);
  syncGameHUD();
}

async function onFreeHintAd() {
  if (levelEnded) return;
  const ok = await Ads.showRewarded('Watch a short ad for +1 Free Hint');
  if (ok) {
    Economy.grantFreeBooster('hint', 1);
    Audio.booster();
    showShiftToast('+1 FREE HINT ADDED!', 1600);
  }
}

// ---------------------------------------------------------------------------
// Shop & Levels Modals
// ---------------------------------------------------------------------------
function renderShop() {
  const items = Economy.getCatalog();
  shopListEl.innerHTML = '';
  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'shop-item' + (item.badge === 'BEST VALUE' || item.badge === 'POPULAR' ? ' featured' : '');

    if (item.badge) {
      const rib = document.createElement('span');
      rib.className = 'shop-ribbon';
      rib.textContent = item.badge;
      row.appendChild(rib);
    }

    const info = document.createElement('div');
    info.className = 'shop-info';
    const name = document.createElement('span');
    name.className = 'shop-name';
    name.textContent = item.title;
    const desc = document.createElement('span');
    desc.className = 'shop-desc';
    desc.textContent = item.subtitle;
    info.append(name, desc);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shop-buy-btn' + (item.owned ? ' owned' : '');
    btn.textContent = item.owned ? 'OWNED' : item.displayPrice;
    btn.disabled = item.owned;
    btn.onclick = async () => {
      Audio.uiClick();
      shopStatusEl.textContent = 'Processing...';
      const res = await Economy.purchase(item.id);
      if (res.status === 'purchased') {
        Audio.win();
        shopStatusEl.textContent = `Unlocked ${item.title}!`;
        renderShop();
      } else if (res.status === 'cancelled') {
        shopStatusEl.textContent = 'Purchase cancelled.';
      } else {
        shopStatusEl.textContent = res.message || 'Purchase unavailable.';
      }
    };

    row.append(info, btn);
    shopListEl.appendChild(row);
  }
}

function openShop(note = '') {
  shopStatusEl.textContent = note;
  renderShop();
  syncEconomyUI();
  modalShop.classList.add('open');
}

function openLevelsModal() {
  levelsGridEl.innerHTML = '';
  for (let i = 1; i <= TOTAL_CAMPAIGN_LEVELS; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lvl-btn';
    if (progress.clearedLevels.includes(i)) btn.classList.add('cleared');
    if (i === progress.currentLevel) btn.classList.add('current');
    btn.textContent = String(i);
    btn.onclick = () => {
      Audio.uiClick();
      startLevel(i, false);
    };
    levelsGridEl.appendChild(btn);
  }
  modalLevels.classList.add('open');
}

// ---------------------------------------------------------------------------
// Custom Canvas Botanical & Ceramic Emblem Illustrations (ZERO Emojis!)
// ---------------------------------------------------------------------------
function drawEmblem(c, id, cx, cy, r) {
  c.save();
  c.translate(cx, cy);
  c.lineCap = 'round';
  c.lineJoin = 'round';

  if (id === 'lotus') {
    // Luminous multi-petal Moon Lotus
    const petals = [-0.85, -0.42, 0, 0.42, 0.85];
    for (const a of petals) {
      c.save();
      c.rotate(a);
      const g = c.createLinearGradient(0, -r, 0, r * 0.5);
      g.addColorStop(0, '#FFE4EE');
      g.addColorStop(0.5, '#FF6B9D');
      g.addColorStop(1, '#BE185D');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(0, r * 0.48);
      c.quadraticCurveTo(-r * 0.42, -r * 0.12, 0, -r * 0.92);
      c.quadraticCurveTo(r * 0.42, -r * 0.12, 0, r * 0.48);
      c.fill();
      c.restore();
    }
    c.fillStyle = '#FFD166';
    c.beginPath();
    c.arc(0, r * 0.25, r * 0.22, 0, Math.PI * 2);
    c.fill();
  } else if (id === 'koi') {
    // Vermilion Koi fish curve
    const g = c.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, '#FF9E64');
    g.addColorStop(0.6, '#FF5722');
    g.addColorStop(1, '#C2410C');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(-r * 0.72, r * 0.25);
    c.quadraticCurveTo(-r * 0.1, -r * 0.95, r * 0.75, -r * 0.25);
    c.quadraticCurveTo(r * 0.25, r * 0.35, -r * 0.25, r * 0.35);
    c.lineTo(-r * 0.82, r * 0.78);
    c.lineTo(-r * 0.52, r * 0.28);
    c.closePath();
    c.fill();
    // Pearl fin accent & eye
    c.fillStyle = '#FFF7ED';
    c.beginPath();
    c.ellipse(r * 0.12, -r * 0.22, r * 0.22, r * 0.12, -0.4, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#0F172A';
    c.beginPath();
    c.arc(r * 0.42, -r * 0.24, r * 0.08, 0, Math.PI * 2);
    c.fill();
  } else if (id === 'bamboo') {
    // Segmented Emerald Bamboo stalks + leaves
    const stalks = [-r * 0.26, r * 0.22];
    for (const sx of stalks) {
      const g = c.createLinearGradient(sx - 6, 0, sx + 6, 0);
      g.addColorStop(0, '#A7F3D0');
      g.addColorStop(0.5, '#34D399');
      g.addColorStop(1, '#047857');
      c.fillStyle = g;
      c.fillRect(sx - r * 0.12, -r * 0.82, r * 0.24, r * 1.64);
      c.strokeStyle = '#ECFDF5';
      c.lineWidth = Math.max(1.5, r * 0.08);
      for (const ny of [-r * 0.28, r * 0.28]) {
        c.beginPath();
        c.moveTo(sx - r * 0.16, ny);
        c.lineTo(sx + r * 0.16, ny);
        c.stroke();
      }
    }
    // Leaves
    c.fillStyle = '#6EE7B7';
    c.beginPath();
    c.ellipse(r * 0.56, -r * 0.35, r * 0.34, r * 0.11, -0.5, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.ellipse(-r * 0.58, r * 0.15, r * 0.32, r * 0.1, 0.55, 0, Math.PI * 2);
    c.fill();
  } else if (id === 'moon') {
    // Amber Crescent Moon + Starlight
    const g = c.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, '#FFFBEB');
    g.addColorStop(0.5, '#FFD866');
    g.addColorStop(1, '#D97706');
    c.fillStyle = g;
    c.beginPath();
    c.arc(-r * 0.06, 0, r * 0.78, 0.42, Math.PI * 2 - 0.42);
    c.quadraticCurveTo(-r * 0.05, 0, -r * 0.06 + Math.cos(0.42) * r * 0.78, Math.sin(0.42) * r * 0.78);
    c.fill();
    // 4-point star
    c.fillStyle = '#FFF7CC';
    c.beginPath();
    const sx = r * 0.48, sy = -r * 0.32, sr = r * 0.24;
    c.moveTo(sx, sy - sr);
    c.quadraticCurveTo(sx, sy, sx + sr, sy);
    c.quadraticCurveTo(sx, sy, sx, sy + sr);
    c.quadraticCurveTo(sx, sy, sx - sr, sy);
    c.quadraticCurveTo(sx, sy, sx, sy - sr);
    c.fill();
  } else if (id === 'crane') {
    // Origami Pearl-Cyan Crane
    const g = c.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, '#E0F2FE');
    g.addColorStop(0.55, '#38BDF8');
    g.addColorStop(1, '#0369A1');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(-r * 0.85, -r * 0.1);
    c.lineTo(0, -r * 0.82);
    c.lineTo(r * 0.88, -r * 0.22);
    c.lineTo(r * 0.18, r * 0.22);
    c.lineTo(r * 0.05, r * 0.78);
    c.lineTo(-r * 0.26, r * 0.18);
    c.closePath();
    c.fill();
    // Crimson crown dot
    c.fillStyle = '#FF5E7E';
    c.beginPath();
    c.arc(r * 0.52, -r * 0.42, r * 0.14, 0, Math.PI * 2);
    c.fill();
  } else if (id === 'sakura') {
    // 5-Petal Coral Sakura Blossom
    for (let i = 0; i < 5; i++) {
      c.save();
      c.rotate((i * Math.PI * 2) / 5);
      const g = c.createLinearGradient(0, -r * 0.85, 0, 0);
      g.addColorStop(0, '#FFE4E6');
      g.addColorStop(0.6, '#FB7185');
      g.addColorStop(1, '#E11D48');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(-r * 0.34, -r * 0.45, -r * 0.12, -r * 0.82);
      c.lineTo(0, -r * 0.68);
      c.lineTo(r * 0.12, -r * 0.82);
      c.quadraticCurveTo(r * 0.34, -r * 0.45, 0, 0);
      c.fill();
      c.restore();
    }
    c.fillStyle = '#FDE68A';
    c.beginPath();
    c.arc(0, 0, r * 0.18, 0, Math.PI * 2);
    c.fill();
  } else if (id === 'bonsai') {
    c.fillStyle = '#D97706';
    c.beginPath();
    c.roundRect(-r * 0.52, r * 0.42, r * 1.04, r * 0.34, r * 0.1);
    c.fill();
    c.strokeStyle = '#78350F';
    c.lineWidth = r * 0.18;
    c.beginPath();
    c.moveTo(0, r * 0.44);
    c.quadraticCurveTo(-r * 0.25, r * 0.05, r * 0.1, -r * 0.22);
    c.stroke();
    c.fillStyle = '#2DD4BF';
    c.beginPath();
    c.arc(-r * 0.3, -r * 0.12, r * 0.34, 0, Math.PI * 2);
    c.arc(r * 0.26, -r * 0.22, r * 0.38, 0, Math.PI * 2);
    c.arc(0, -r * 0.5, r * 0.36, 0, Math.PI * 2);
    c.fill();
  } else if (id === 'fan') {
    const g = c.createRadialGradient(0, r * 0.55, r * 0.1, 0, r * 0.55, r * 1.15);
    g.addColorStop(0, '#FCD34D');
    g.addColorStop(0.55, '#F43F5E');
    g.addColorStop(1, '#9F1239');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, r * 0.55);
    c.arc(0, r * 0.55, r * 0.96, -Math.PI * 0.86, -Math.PI * 0.14);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(254, 240, 138, 0.7)';
    c.lineWidth = Math.max(1.2, r * 0.06);
    for (let i = -2; i <= 2; i++) {
      const ang = -Math.PI / 2 + i * 0.28;
      c.beginPath();
      c.moveTo(0, r * 0.55);
      c.lineTo(Math.cos(ang) * r * 0.94, r * 0.55 + Math.sin(ang) * r * 0.94);
      c.stroke();
    }
  } else if (id === 'tea') {
    const g = c.createLinearGradient(-r * 0.7, 0, r * 0.7, r * 0.7);
    g.addColorStop(0, '#A7F3D0');
    g.addColorStop(0.5, '#10B981');
    g.addColorStop(1, '#065F46');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, r * 0.04, r * 0.72, 0, Math.PI);
    c.closePath();
    c.fill();
    c.fillStyle = '#ECFDF5';
    c.beginPath();
    c.ellipse(0, r * 0.04, r * 0.72, r * 0.18, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#E0F2FE';
    c.lineWidth = Math.max(1.8, r * 0.09);
    for (const sx of [-r * 0.24, r * 0.18]) {
      c.beginPath();
      c.moveTo(sx, -r * 0.24);
      c.quadraticCurveTo(sx - r * 0.14, -r * 0.5, sx + r * 0.06, -r * 0.78);
      c.stroke();
    }
  } else if (id === 'pagoda') {
    c.fillStyle = '#EF4444';
    const tiers = [
      { y: -r * 0.52, w: r * 0.56, h: r * 0.24 },
      { y: -r * 0.12, w: r * 0.78, h: r * 0.28 },
      { y: r * 0.34,  w: r * 0.96, h: r * 0.32 },
    ];
    for (const tr of tiers) {
      c.beginPath();
      c.moveTo(-tr.w, tr.y);
      c.quadraticCurveTo(0, tr.y - tr.h * 0.75, tr.w, tr.y);
      c.lineTo(tr.w * 0.72, tr.y + tr.h);
      c.lineTo(-tr.w * 0.72, tr.y + tr.h);
      c.closePath();
      c.fill();
    }
    c.fillStyle = '#FBBF24';
    c.fillRect(-r * 0.08, -r * 0.88, r * 0.16, r * 0.36);
  } else if (id === 'wave') {
    const g = c.createLinearGradient(0, -r * 0.8, 0, r * 0.8);
    g.addColorStop(0, '#ECFEFF');
    g.addColorStop(0.4, '#22D3EE');
    g.addColorStop(1, '#0E7490');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, r * 0.12, r * 0.74, Math.PI * 0.95, Math.PI * 2.05);
    c.quadraticCurveTo(r * 0.2, r * 0.55, -r * 0.28, r * 0.12);
    c.quadraticCurveTo(-r * 0.1, -r * 0.22, r * 0.22, -r * 0.02);
    c.quadraticCurveTo(r * 0.05, r * 0.65, -r * 0.74, r * 0.52);
    c.closePath();
    c.fill();
  } else {
    c.fillStyle = '#F97316';
    c.fillRect(-r * 0.52, -r * 0.5, r * 0.18, r * 1.25);
    c.fillRect(r * 0.34, -r * 0.5, r * 0.18, r * 1.25);
    c.fillRect(-r * 0.68, -r * 0.28, r * 1.36, r * 0.16);
    c.beginPath();
    c.moveTo(-r * 0.86, -r * 0.66);
    c.quadraticCurveTo(0, -r * 0.48, r * 0.86, -r * 0.66);
    c.lineTo(r * 0.78, -r * 0.44);
    c.quadraticCurveTo(0, -r * 0.32, -r * 0.78, -r * 0.44);
    c.closePath();
    c.fill();
  }

  c.restore();
}

function draw3DTile(c, tile, x, y, w, h, opts = {}) {
  const { blocked = false, inDock = false, isGuided = false, now = performance.now() } = opts;
  const emb = EMBLEM_MAP.get(tile.emblem) || TILE_EMBLEMS[0];
  const mat = tile.gold ? 'gold' : emb.material;
  const depth = inDock ? Math.max(5, h * 0.09) : Math.max(8, h * 0.14);
  const rad = Math.max(9, w * 0.17);

  c.save();

  if (!inDock) {
    c.save();
    c.fillStyle = 'rgba(1, 10, 14, 0.54)';
    c.shadowColor = 'rgba(0, 0, 0, 0.65)';
    c.shadowBlur = 14 + tile.z * 4;
    c.shadowOffsetX = 4 + tile.z * 2;
    c.shadowOffsetY = 9 + tile.z * 3;
    c.beginPath();
    c.roundRect(x, y + depth * 0.4, w, h, rad);
    c.fill();
    c.restore();
  }

  if (tile.lantern && !blocked) {
    const pulse = 0.55 + 0.45 * Math.sin(now * 0.0055 + tile.id);
    c.save();
    c.shadowColor = `rgba(255, 190, 64, ${0.55 + pulse * 0.35})`;
    c.shadowBlur = 18 + pulse * 10;
    c.strokeStyle = `rgba(255, 224, 120, ${0.75 + pulse * 0.25})`;
    c.lineWidth = 2.6;
    c.beginPath();
    c.roundRect(x - 2, y - 2, w + 4, h + depth + 2, rad + 2);
    c.stroke();
    c.restore();
  }

  const wallGrad = c.createLinearGradient(x, y + h * 0.5, x, y + h + depth);
  if (mat === 'gold') {
    wallGrad.addColorStop(0, '#B45309');
    wallGrad.addColorStop(1, '#582504');
  } else if (mat === 'jade') {
    wallGrad.addColorStop(0, '#0D5C4B');
    wallGrad.addColorStop(1, '#042A23');
  } else if (mat === 'ivory') {
    wallGrad.addColorStop(0, '#9FB8AD');
    wallGrad.addColorStop(1, '#4C6B63');
  } else {
    wallGrad.addColorStop(0, '#1E3A4C');
    wallGrad.addColorStop(1, '#07131B');
  }
  c.fillStyle = wallGrad;
  c.beginPath();
  c.roundRect(x, y + depth, w, h, rad);
  c.fill();

  const faceGrad = c.createLinearGradient(x, y, x + w * 0.85, y + h);
  if (mat === 'gold') {
    faceGrad.addColorStop(0, '#FFF8CC');
    faceGrad.addColorStop(0.45, '#FACC15');
    faceGrad.addColorStop(1, '#B45309');
  } else if (mat === 'jade') {
    faceGrad.addColorStop(0, '#2C8C73');
    faceGrad.addColorStop(0.55, '#11584A');
    faceGrad.addColorStop(1, '#08342C');
  } else if (mat === 'ivory') {
    faceGrad.addColorStop(0, '#FFFFFF');
    faceGrad.addColorStop(0.58, '#F3EDE0');
    faceGrad.addColorStop(1, '#D9CEB8');
  } else {
    faceGrad.addColorStop(0, '#224758');
    faceGrad.addColorStop(0.55, '#102733');
    faceGrad.addColorStop(1, '#07151D');
  }
  c.fillStyle = faceGrad;
  c.beginPath();
  c.roundRect(x, y, w, h, rad);
  c.fill();

  c.strokeStyle = mat === 'gold'
    ? 'rgba(255, 251, 214, 0.92)'
    : mat === 'ivory'
      ? 'rgba(255, 255, 255, 0.9)'
      : 'rgba(167, 243, 208, 0.55)';
  c.lineWidth = 1.6;
  c.beginPath();
  c.roundRect(x + 0.8, y + 0.8, w - 1.6, h - 1.6, rad - 0.5);
  c.stroke();

  c.strokeStyle = tile.lantern
    ? 'rgba(255, 216, 102, 0.72)'
    : mat === 'ivory'
      ? 'rgba(14, 70, 59, 0.16)'
      : 'rgba(255, 255, 255, 0.14)';
  c.lineWidth = 1.1;
  c.beginPath();
  c.roundRect(x + 4.5, y + 4.5, w - 9, h - 9, Math.max(5, rad - 4));
  c.stroke();

  drawEmblem(c, tile.emblem, x + w * 0.5, y + h * 0.51, Math.min(w, h) * 0.33);

  if (tile.gold && !blocked) {
    const sweep = ((now * 0.0012 + tile.id * 0.2) % 1.8) - 0.4;
    c.save();
    c.beginPath();
    c.roundRect(x + 2, y + 2, w - 4, h - 4, rad - 2);
    c.clip();
    const sg = c.createLinearGradient(x + w * sweep - 20, y, x + w * sweep + 20, y + h);
    sg.addColorStop(0, 'rgba(255,255,255,0)');
    sg.addColorStop(0.5, 'rgba(255,255,255,0.42)');
    sg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = sg;
    c.fillRect(x, y, w, h);
    c.restore();
  }

  if (tile.lantern) {
    const lx = x + w - 11;
    const ly = y + 11;
    c.fillStyle = '#FF9F43';
    c.beginPath();
    c.ellipse(lx, ly, 5.5, 6.5, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#FFF7CC';
    c.lineWidth = 1.2;
    c.stroke();
    c.fillStyle = '#FFFBEB';
    c.beginPath();
    c.arc(lx - 1.5, ly - 1.5, 1.8, 0, Math.PI * 2);
    c.fill();
  }

  if (blocked) {
    c.fillStyle = 'rgba(2, 14, 20, 0.56)';
    c.beginPath();
    c.roundRect(x, y, w, h + depth, rad);
    c.fill();
  }

  if (tile.shakeUntil && now < tile.shakeUntil) {
    c.strokeStyle = 'rgba(251, 113, 133, 0.95)';
    c.lineWidth = 3;
    c.beginPath();
    c.roundRect(x, y, w, h, rad);
    c.stroke();
  }

  if (isGuided && !blocked) {
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);
    c.save();
    c.strokeStyle = `rgba(94, 234, 212, ${0.7 + pulse * 0.3})`;
    c.lineWidth = 3.5;
    c.shadowColor = '#34D399';
    c.shadowBlur = 18;
    c.beginPath();
    c.roundRect(x - 4 - pulse * 3, y - 4 - pulse * 3, w + 8 + pulse * 6, h + 8 + pulse * 6, rad + 4);
    c.stroke();

    const bounce = Math.sin(now * 0.009) * 5;
    const px = x + w * 0.5;
    const py = y - 14 + bounce;
    c.fillStyle = '#FFD866';
    c.shadowColor = '#F59E0B';
    c.shadowBlur = 12;
    c.beginPath();
    c.moveTo(px, py + 9);
    c.lineTo(px - 10, py - 4);
    c.lineTo(px + 10, py - 4);
    c.closePath();
    c.fill();
    c.restore();
  }

  c.restore();
}

function drawBackdrop(now) {
  const bg = ctx.createRadialGradient(viewW * 0.5, viewH * 0.36, 30, viewW * 0.5, viewH * 0.5, Math.max(viewW, viewH) * 0.85);
  bg.addColorStop(0, '#0D3F4A');
  bg.addColorStop(0.45, '#06232C');
  bg.addColorStop(1, '#020C11');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, viewW, viewH);

  const glowA = ctx.createRadialGradient(viewW * 0.16, viewH * 0.24, 10, viewW * 0.16, viewH * 0.24, viewW * 0.58);
  glowA.addColorStop(0, 'rgba(52, 211, 153, 0.15)');
  glowA.addColorStop(1, 'rgba(52, 211, 153, 0)');
  ctx.fillStyle = glowA;
  ctx.fillRect(0, 0, viewW, viewH);

  const glowB = ctx.createRadialGradient(viewW * 0.84, viewH * 0.72, 10, viewW * 0.84, viewH * 0.72, viewW * 0.56);
  glowB.addColorStop(0, 'rgba(255, 174, 66, 0.14)');
  glowB.addColorStop(1, 'rgba(255, 174, 66, 0)');
  ctx.fillStyle = glowB;
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.save();
  ctx.fillStyle = 'rgba(8, 52, 54, 0.45)';
  const pads = [
    { x: viewW * 0.08, y: viewH * 0.84, r: 58, a: 0.4 },
    { x: viewW * 0.92, y: viewH * 0.18, r: 52, a: 2.3 },
    { x: viewW * 0.88, y: viewH * 0.86, r: 46, a: 4.1 },
  ];
  for (const p of pads) {
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.arc(p.x, p.y, p.r, p.a, p.a + Math.PI * 1.82);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  if (mode === 'game' && activeLevel) {
    const dir = activeLevel.currentDirection || 'right';
    ctx.save();
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.09)';
    ctx.lineWidth = 2;
    const speed = now * 0.035;
    for (let i = 0; i < 5; i++) {
      const bandY = viewH * (0.24 + i * 0.11);
      ctx.beginPath();
      for (let x = -20; x <= viewW + 20; x += 28) {
        const shift = dir === 'left' ? -speed : speed;
        const wy = bandY + Math.sin((x - shift) * 0.015 + i * 1.3) * 10;
        if (x === -20) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  for (const l of ambientLanterns) {
    l.x = (l.x + l.vx * 0.004 + 1) % 1;
    l.y = (l.y + l.vy * 0.004 + 1) % 1;
    const lx = l.x * viewW;
    const ly = l.y * viewH + Math.sin(now * 0.0014 + l.phase) * 8;
    const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, l.r * 2.1);
    if (l.hue === 'amber') {
      g.addColorStop(0, 'rgba(255, 224, 130, 0.45)');
      g.addColorStop(0.4, 'rgba(255, 159, 67, 0.16)');
      g.addColorStop(1, 'rgba(255, 159, 67, 0)');
    } else {
      g.addColorStop(0, 'rgba(110, 231, 183, 0.36)');
      g.addColorStop(0.5, 'rgba(45, 212, 191, 0.12)');
      g.addColorStop(1, 'rgba(45, 212, 191, 0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lx, ly, l.r * 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = ripples.length - 1; i >= 0; i--) {
    const rp = ripples[i];
    rp.r += 1.6;
    rp.alpha *= 0.96;
    if (rp.r >= rp.maxR || rp.alpha < 0.01) {
      ripples.splice(i, 1);
      continue;
    }
    ctx.strokeStyle = `rgba(94, 234, 212, ${rp.alpha.toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (currentWave.active) {
    const t = (now - currentWave.startAt) / currentWave.dur;
    if (t >= 1) {
      currentWave.active = false;
    } else {
      const sweepX = currentWave.dir === 'left' ? viewW * (1 - t) : viewW * t;
      const wg = ctx.createLinearGradient(sweepX - 110, 0, sweepX + 110, 0);
      wg.addColorStop(0, 'rgba(255, 216, 102, 0)');
      wg.addColorStop(0.5, `rgba(255, 216, 102, ${(0.32 * (1 - t)).toFixed(3)})`);
      wg.addColorStop(1, 'rgba(52, 211, 153, 0)');
      ctx.fillStyle = wg;
      ctx.fillRect(0, 0, viewW, viewH);
    }
  }
}

const HOME_SHOWCASE = [
  { id: 901, emblem: 'bamboo', lantern: false, gold: false, ox: -1.18, oy: 0.14, z: 0 },
  { id: 902, emblem: 'koi',    lantern: false, gold: false, ox: 1.18,  oy: 0.14, z: 0 },
  { id: 903, emblem: 'lotus',  lantern: true,  gold: false, ox: -0.58, oy: -0.06, z: 1 },
  { id: 904, emblem: 'moon',   lantern: false, gold: true,  ox: 0.58,  oy: -0.06, z: 1 },
  { id: 905, emblem: 'crane',  lantern: true,  gold: false, ox: 0,     oy: -0.26, z: 2 },
];

function drawHomeShowcase(now) {
  const isWide = viewW >= 720;
  const tw = isWide ? 96 : Math.min(74, viewW * 0.165);
  const th = tw * 1.16;
  const cx = viewW * 0.5;
  const cy = viewH * (isWide ? 0.57 : 0.56);

  for (const s of HOME_SHOWCASE) {
    const bob = Math.sin(now * 0.0022 + s.id) * 5;
    const tx = cx + s.ox * tw * 0.96 - tw * 0.5;
    const ty = cy + s.oy * th * 0.72 - th * 0.5 + bob;
    draw3DTile(ctx, s, tx, ty, tw, th, { blocked: false, inDock: false, now });
  }
}

function drawDock(now) {
  const { dockX, dockY, dockW, dockH, slotW, slotH } = layout;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;

  const trayGrad = ctx.createLinearGradient(dockX, dockY, dockX, dockY + dockH);
  trayGrad.addColorStop(0, '#133742');
  trayGrad.addColorStop(0.5, '#092129');
  trayGrad.addColorStop(1, '#041217');
  ctx.fillStyle = trayGrad;
  ctx.beginPath();
  ctx.roundRect(dockX, dockY, dockW, dockH, 20);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = dockTiles.length >= 6 ? 'rgba(251, 113, 133, 0.85)' : 'rgba(255, 216, 102, 0.52)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(dockX + 1, dockY + 1, dockW - 2, dockH - 2, 19);
  ctx.stroke();

  for (let i = 0; i < DOCK_CAPACITY; i++) {
    const sp = dockSlotPos(i);
    ctx.fillStyle = 'rgba(2, 13, 18, 0.68)';
    ctx.beginPath();
    ctx.roundRect(sp.x, sp.y, slotW, slotH, 11);
    ctx.fill();
    ctx.strokeStyle = 'rgba(110, 231, 183, 0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  for (let i = 0; i < dockTiles.length; i++) {
    const dt = dockTiles[i];
    const flying = flyingTiles.some((f) => f.tile.id === dt.id);
    if (flying) continue;
    const sp = dockSlotPos(i);
    draw3DTile(ctx, dt, sp.x + 1, sp.y + 1, slotW - 2, slotH - 6, { inDock: true, now });
  }
}

function render(now) {
  ctx.save();
  ctx.scale(dpr, dpr);

  drawBackdrop(now);

  if (mode === 'home') {
    drawHomeShowcase(now);
  } else if (mode === 'game') {
    for (const t of boardTiles) {
      if (t.glideDur > 0) {
        const p = Math.min(1, (now - t.glideStart) / t.glideDur);
        const ease = 1 - Math.pow(1 - p, 3);
        t.animX = t.fromX + (t.x - t.fromX) * ease;
        t.animY = t.fromY + (t.y - t.fromY) * ease;
        if (p >= 1) {
          t.animX = t.x;
          t.animY = t.y;
          t.glideDur = 0;
        }
      } else {
        t.animX = t.x;
        t.animY = t.y;
      }
    }

    const sorted = boardTiles.slice().sort((a, b) => (a.z - b.z) || (a.y - b.y) || (a.x - b.x));
    const idleNudge = !levelEnded && (now - lastMoveAt > 7000) ? findBestHintMove(boardTiles, dockTiles, activeLevel?.currentDirection || 'right') : null;
    const guidedTile = getGuidedOnboardingTile() || idleNudge;

    for (const t of sorted) {
      const pos = tileScreenPos(t);
      const blocked = isTileBlocked(t, boardTiles);
      const isGuided = guidedTile && guidedTile.id === t.id;
      draw3DTile(ctx, t, pos.x, pos.y, layout.tileW, layout.tileH, { blocked, isGuided, now });
    }

    drawDock(now);

    for (let i = flyingTiles.length - 1; i >= 0; i--) {
      const f = flyingTiles[i];
      const p = Math.min(1, (now - f.startAt) / f.dur);
      const ease = 1 - Math.pow(1 - p, 3);
      const x = f.sx + (f.ex - f.sx) * ease;
      const y = f.sy + (f.ey - f.sy) * ease - Math.sin(p * Math.PI) * 42;
      const w = layout.tileW + (layout.slotW - layout.tileW) * ease;
      const h = layout.tileH + (layout.slotH - 6 - layout.tileH) * ease;
      draw3DTile(ctx, f.tile, x, y, w, h, { inDock: p > 0.6, now });
      if (p >= 1) flyingTiles.splice(i, 1);
    }
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life += 1;
    if (pt.life >= pt.maxLife) { particles.splice(i, 1); continue; }
    pt.x += pt.vx;
    pt.y += pt.vy;
    pt.vy += 0.12;
    const alpha = 1 - pt.life / pt.maxLife;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    if (pt.kind === 'petal') {
      ctx.ellipse(pt.x, pt.y, pt.r * 1.4, pt.r * 0.7, pt.life * 0.15, 0, Math.PI * 2);
    } else {
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.restore();
  }

  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.life += 1;
    if (ft.life >= ft.maxLife) { floatingTexts.splice(i, 1); continue; }
    const p = ft.life / ft.maxLife;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (1 - p) * 1.4);
    ctx.font = '700 17px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(2, 12, 16, 0.85)';
    ctx.fillText(ft.text, ft.x, ft.y - p * 44 + 2);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y - p * 44);
    ctx.restore();
  }

  ctx.restore();
  requestAnimationFrame(render);
}

canvas.addEventListener("pointerdown", (ev) => {
  Audio.unlock();
  if (mode !== "game" || levelEnded) return;
  const rect = canvas.getBoundingClientRect();
  const px = ev.clientX - rect.left;
  const py = ev.clientY - rect.top;

  const hitOrder = boardTiles.slice().sort((a, b) => (b.z - a.z) || (b.y - a.y) || (b.x - a.x));
  for (const t of hitOrder) {
    const pos = tileScreenPos(t);
    if (px >= pos.x && px <= pos.x + layout.tileW && py >= pos.y && py <= pos.y + layout.tileH + 8) {
      tapBoardTile(t);
      return;
    }
  }
});

document.getElementById("btn-play").onclick = () => { Audio.unlock(); Audio.uiClick(); startLevel(progress.currentLevel, false); };
document.getElementById("btn-daily").onclick = () => { Audio.unlock(); Audio.uiClick(); startLevel(0, true); };
document.getElementById("btn-levels").onclick = () => { Audio.unlock(); Audio.uiClick(); openLevelsModal(); };
document.getElementById("btn-home-shop").onclick = () => { Audio.unlock(); Audio.uiClick(); openShop(); };
document.getElementById("btn-home-coins").onclick = () => { Audio.unlock(); Audio.uiClick(); openShop(); };
document.getElementById("btn-hud-coins").onclick = () => { Audio.unlock(); Audio.uiClick(); openShop(); };

const toggleSound = () => { Audio.toggleMute(); syncSoundUI(); Audio.uiClick(); };
document.getElementById("btn-home-sound").onclick = toggleSound;
document.getElementById("btn-hud-sound").onclick = toggleSound;

document.getElementById("btn-back-home").onclick = () => { Audio.uiClick(); goHome(); };
document.getElementById("btn-restart").onclick = () => { Audio.uiClick(); startLevel(activeLevel.id, activeLevel.isDaily); };
document.getElementById("btn-help").onclick = () => { Audio.uiClick(); modalHelp.classList.add("open"); };
document.getElementById("btn-help-close").onclick = () => { Audio.uiClick(); modalHelp.classList.remove("open"); };
document.getElementById("btn-help-gotit").onclick = () => { Audio.uiClick(); modalHelp.classList.remove("open"); };

document.getElementById("btn-undo").onclick = () => { Audio.unlock(); onUndo(); };
document.getElementById("btn-hint").onclick = () => { Audio.unlock(); onHint(); };
document.getElementById("btn-shuffle").onclick = () => { Audio.unlock(); onShuffle(); };
document.getElementById("btn-free-hint-ad").onclick = () => { Audio.unlock(); onFreeHintAd(); };

btnWinDouble.onclick = async () => {
  if (winDoubleClaimed) return;
  Audio.uiClick();
  const ok = await Ads.showRewarded("Double your " + winCoinsEarned + " coins");
  if (ok) {
    winDoubleClaimed = true;
    Economy.addCoins(winCoinsEarned);
    winCoinsEl.textContent = "+" + (winCoinsEarned * 2);
    winDoubleLbl.textContent = "2X COINS CLAIMED!";
    btnWinDouble.disabled = true;
    btnWinDouble.style.opacity = "0.6";
    Audio.win();
  }
};

btnWinNext.onclick = () => {
  Audio.uiClick();
  if (activeLevel.isDaily) {
    goHome();
  } else {
    const next = Math.min(TOTAL_CAMPAIGN_LEVELS, activeLevel.id + 1);
    startLevel(next, false);
  }
};

document.getElementById("btn-revive-coins").onclick = () => {
  Audio.uiClick();
  if (Economy.payRevive()) {
    performRevive();
  } else {
    modalFail.classList.remove("open");
    openShop("Need 80 coins to revive");
  }
};

document.getElementById("btn-revive-ad").onclick = async () => {
  Audio.uiClick();
  const ok = await Ads.showRewarded("Watch ad for a Free Revive");
  if (ok) performRevive();
};

document.getElementById("btn-fail-shop").onclick = () => { Audio.uiClick(); modalFail.classList.remove("open"); openShop(); };
document.getElementById("btn-fail-restart").onclick = () => { Audio.uiClick(); startLevel(activeLevel.id, activeLevel.isDaily); };

document.getElementById("btn-shop-close").onclick = () => { Audio.uiClick(); modalShop.classList.remove("open"); };
document.getElementById("btn-levels-close").onclick = () => { Audio.uiClick(); modalLevels.classList.remove("open"); };

document.getElementById("btn-restore-iap").onclick = async () => {
  Audio.uiClick();
  shopStatusEl.textContent = "Restoring purchases...";
  const res = await Economy.restorePurchases();
  if (res.status === "restored") {
    shopStatusEl.textContent = res.productIds.length > 0
      ? "Restored " + res.productIds.length + " purchase(s)."
      : "No prior non-consumable purchases found.";
    renderShop();
  } else {
    shopStatusEl.textContent = res.message || "Restore failed.";
  }
};

window.__JADE_DRIFT_QA__ = {
  getState: () => ({
    mode,
    levelId: activeLevel?.id || 0,
    isDaily: !!activeLevel?.isDaily,
    boardCount: boardTiles.length,
    dockCount: dockTiles.length,
    zenCombo,
    movesMade,
    onboardingActive: isOnboardingActive(),
    coins: Economy.getState().coins,
    currentLevelProgress: progress.currentLevel,
  }),
  getBlockedTileScreenCenter: () => {
    const blocked = boardTiles.find((t) => isTileBlocked(t, boardTiles));
    if (!blocked) return null;
    const pos = tileScreenPos(blocked);
    const higher = boardTiles.filter((b) => b.z > blocked.z);
    const samples = [
      [pos.x + 8, pos.y + 8],
      [pos.x + layout.tileW - 8, pos.y + 8],
      [pos.x + 8, pos.y + layout.tileH - 8],
      [pos.x + layout.tileW - 8, pos.y + layout.tileH - 8],
      [pos.x + layout.tileW * 0.5, pos.y + 6],
      [pos.x + layout.tileW * 0.5, pos.y + layout.tileH - 6],
    ];
    for (const [sx, sy] of samples) {
      const covered = higher.some((h) => {
        const hp = tileScreenPos(h);
        return sx >= hp.x && sx <= hp.x + layout.tileW && sy >= hp.y && sy <= hp.y + layout.tileH + 8;
      });
      if (!covered) return { x: sx, y: sy, id: blocked.id };
    }
    return null;
  },
  getNextBestTileScreenCenter: () => {
    const best = findBestHintMove(boardTiles, dockTiles, activeLevel?.currentDirection || "right");
    if (!best) return null;
    const pos = tileScreenPos(best);
    return { x: pos.x + layout.tileW * 0.5, y: pos.y + layout.tileH * 0.5, id: best.id, lantern: best.lantern, emblem: best.emblem };
  },
};

window.addEventListener("resize", resizeCanvas);
Economy.onChange(syncEconomyUI);
Ads.onBusyChange((b) => Audio.setAdMuted(b));

resizeCanvas();
syncSoundUI();
syncHomeUI();
syncEconomyUI();
Ads.init();
Economy.init();
requestAnimationFrame(render);
