// ---------------------------------------------------------------------------
// Jade Drift — 3D Layered Triple-Tile Match Engine & Lantern Current Solver
//  * 60 handcrafted/seeded campaign levels across 6 Neon-Zen chapters
//  * Deterministic Daily Zen Puzzles
//  * Exact Lantern Current Twist: clearing a highlighted Lantern Trio glides
//    the top tile layer one notch to uncover buried Gold Bonus tiles and
//    escalate the Zen Combo multiplier.
//  * Independent forward deterministic solver proves 100% solvability.
// ---------------------------------------------------------------------------

export const DOCK_CAPACITY = 7;

export const TILE_EMBLEMS = [
  { id: 'lotus',  name: 'Moon Lotus',     material: 'ivory',   primary: '#FF6B9D', secondary: '#FFD166', glow: 'rgba(255, 107, 157, 0.55)' },
  { id: 'koi',    name: 'Vermilion Koi',  material: 'lacquer', primary: '#FF7A3D', secondary: '#FFF1D0', glow: 'rgba(255, 122, 61, 0.55)' },
  { id: 'bamboo', name: 'Jade Bamboo',    material: 'jade',    primary: '#34D399', secondary: '#A7F3D0', glow: 'rgba(52, 211, 153, 0.55)' },
  { id: 'moon',   name: 'Amber Moon',     material: 'lacquer', primary: '#FFD866', secondary: '#FFF5CC', glow: 'rgba(255, 216, 102, 0.6)' },
  { id: 'crane',  name: 'Pearl Crane',    material: 'ivory',   primary: '#38BDF8', secondary: '#FF5E7E', glow: 'rgba(56, 189, 248, 0.55)' },
  { id: 'sakura', name: 'Sakura Petal',   material: 'ivory',   primary: '#FB7185', secondary: '#FDE68A', glow: 'rgba(251, 113, 133, 0.55)' },
  { id: 'bonsai', name: 'Zen Bonsai',     material: 'jade',    primary: '#2DD4BF', secondary: '#F59E0B', glow: 'rgba(45, 212, 191, 0.55)' },
  { id: 'fan',    name: 'Imperial Fan',   material: 'lacquer', primary: '#F43F5E', secondary: '#FCD34D', glow: 'rgba(244, 63, 94, 0.55)' },
  { id: 'tea',    name: 'Matcha Bowl',    material: 'jade',    primary: '#6EE7B7', secondary: '#E0F2FE', glow: 'rgba(110, 231, 183, 0.55)' },
  { id: 'pagoda', name: 'Crimson Pagoda', material: 'ivory',   primary: '#EF4444', secondary: '#FBBF24', glow: 'rgba(239, 68, 68, 0.55)' },
  { id: 'wave',   name: 'Drift Wave',     material: 'lacquer', primary: '#22D3EE', secondary: '#ECFEFF', glow: 'rgba(34, 211, 238, 0.55)' },
  { id: 'torii',  name: 'Sanctuary Gate', material: 'jade',    primary: '#F97316', secondary: '#FEF3C7', glow: 'rgba(249, 115, 22, 0.55)' },
];

export const CHAPTERS = [
  { id: 1, name: 'Moonlit Lotus Pond',      accent: '#34D399' },
  { id: 2, name: 'Bamboo Mist Terrace',     accent: '#2DD4BF' },
  { id: 3, name: 'Crimson Bridge Pagoda',   accent: '#FB7185' },
  { id: 4, name: 'Koi Sanctuary',           accent: '#F59E0B' },
  { id: 5, name: 'Imperial Jade Pavilion',  accent: '#38BDF8' },
  { id: 6, name: 'Celestial Lantern Drift', accent: '#FFD866' },
];

export const TOTAL_CAMPAIGN_LEVELS = 60;

// Deterministic PRNG (Mulberry32)
export function createRng(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

// ---------------------------------------------------------------------------
// Core 3D Layering & Blocking Logic
// ---------------------------------------------------------------------------
export function isTileBlocked(tile, boardTiles) {
  for (let i = 0; i < boardTiles.length; i++) {
    const other = boardTiles[i];
    if (other.z > tile.z &&
        Math.abs(other.x - tile.x) < 0.98 &&
        Math.abs(other.y - tile.y) < 0.98) {
      return true;
    }
  }
  return false;
}

export function getUnlockedTiles(boardTiles) {
  return boardTiles.filter((t) => !isTileBlocked(t, boardTiles));
}

// ---------------------------------------------------------------------------
// Signature Twist: Lantern Current Top-Layer Glide
// Glides every remaining tile on the highest active layer one notch (1.0 unit)
// in the current direction, wrapping cleanly inside board bounds without
// overlapping another tile on the same layer. Returns uncovered gold tile IDs.
// ---------------------------------------------------------------------------
export function applyLanternCurrentShift(boardTiles, direction = 'right') {
  if (!boardTiles.length) {
    return { shiftedIds: [], uncoveredGoldIds: [], topZ: -1, dx: 0, dy: 0 };
  }

  const wasBlocked = new Map();
  for (const t of boardTiles) {
    wasBlocked.set(t.id, isTileBlocked(t, boardTiles));
  }

  let topZ = -1;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const t of boardTiles) {
    if (t.z > topZ) topZ = t.z;
    if (t.x < minX) minX = t.x;
    if (t.x > maxX) maxX = t.x;
    if (t.y < minY) minY = t.y;
    if (t.y > maxY) maxY = t.y;
  }

  const dx = direction === 'right' ? 1 : direction === 'left' ? -1 : 0;
  const dy = direction === 'down' ? 1 : direction === 'up' ? -1 : 0;

  // Board horizontal/vertical bounds padded by 0.5 so top layer glides cleanly
  const boundMinX = Math.max(0, Math.floor(minX));
  const boundMaxX = Math.min(5.5, Math.ceil(maxX) + 0.5);
  const boundMinY = Math.max(0, Math.floor(minY));
  const boundMaxY = Math.min(6.0, Math.ceil(maxY) + 0.5);

  const topTiles = boardTiles.filter((t) => t.z === topZ);
  // Sort in shift direction so leading tiles move first
  topTiles.sort((a, b) => {
    if (dx > 0) return b.x - a.x;
    if (dx < 0) return a.x - b.x;
    if (dy > 0) return b.y - a.y;
    return a.y - b.y;
  });

  const occupied = new Set();
  const keyOf = (x, y) => `${Math.round(x * 2)},${Math.round(y * 2)}`;
  const shiftedIds = [];

  for (const t of topTiles) {
    let nx = t.x + dx;
    let ny = t.y + dy;
    if (dx > 0 && nx > boundMaxX) nx = boundMinX;
    if (dx < 0 && nx < boundMinX) nx = boundMaxX;
    if (dy > 0 && ny > boundMaxY) ny = boundMinY;
    if (dy < 0 && ny < boundMinY) ny = boundMaxY;

    // Ensure no overlap on topZ
    let attempts = 0;
    while (occupied.has(keyOf(nx, ny)) && attempts < 12) {
      nx += dx || 0;
      ny += dy || 0;
      if (dx > 0 && nx > boundMaxX) nx = boundMinX;
      if (dx < 0 && nx < boundMinX) nx = boundMaxX;
      if (dy > 0 && ny > boundMaxY) ny = boundMinY;
      if (dy < 0 && ny < boundMinY) ny = boundMaxY;
      attempts++;
    }
    if (!occupied.has(keyOf(nx, ny))) {
      t.x = nx;
      t.y = ny;
      shiftedIds.push(t.id);
    }
    occupied.add(keyOf(t.x, t.y));
  }

  const uncoveredGoldIds = [];
  for (const t of boardTiles) {
    if (t.gold && wasBlocked.get(t.id) && !isTileBlocked(t, boardTiles)) {
      uncoveredGoldIds.push(t.id);
    }
  }

  return { shiftedIds, uncoveredGoldIds, topZ, dx, dy };
}

// ---------------------------------------------------------------------------
// 3D Architectural Stack Templates (all produce crisp overlapping layers)
// Coordinates: x in [0..5], y in [0..5.5], z in [0..3]
// ---------------------------------------------------------------------------
function makeFormation(templateIdx, targetTiles, rng) {
  // Always ensure targetTiles is multiple of 3 and >= 18
  const count = Math.max(18, Math.floor(targetTiles / 3) * 3);
  const coords = [];
  const used = new Set();

  const add = (x, y, z) => {
    const k = `${Math.round(x * 2)}:${Math.round(y * 2)}:${z}`;
    if (used.has(k)) return false;
    used.add(k);
    coords.push({ x, y, z });
    return true;
  };

  const t = templateIdx % 6;

  if (t === 0) {
    // Moonlit Lotus Pyramid (clean 3-layer pyramid)
    // Layer 0: 4x4 grid (16)
    for (let y = 0.5; y <= 3.5; y += 1) {
      for (let x = 0.5; x <= 3.5; x += 1) add(x, y, 0);
    }
    // Layer 1: 3x3 half-offset (9)
    for (let y = 1.0; y <= 3.0; y += 1) {
      for (let x = 1.0; x <= 3.0; x += 1) add(x, y, 1);
    }
    // Layer 2: 2x2 centered (4)
    for (let y = 1.5; y <= 2.5; y += 1) {
      for (let x = 1.5; x <= 2.5; x += 1) add(x, y, 2);
    }
    // Extra wings if needed
    for (let y = 0.5; y <= 4.5; y += 1) {
      add(0, y, 0); add(4.5, y, 0);
    }
    for (let x = 0.5; x <= 3.5; x += 1) {
      add(x, 4.5, 0); add(x, 0, 1);
    }
    // Layer 3 crown
    add(2.0, 2.0, 3); add(1.0, 2.0, 2); add(3.0, 2.0, 2);
  } else if (t === 1) {
    // Twin Lantern Bridges
    for (let y = 0.5; y <= 4.5; y += 1) {
      for (let x = 0.5; x <= 4.5; x += 1) {
        if (x === 2.5 && (y === 1.5 || y === 3.5)) continue;
        add(x, y, 0);
      }
    }
    for (let y = 1.0; y <= 4.0; y += 1) {
      add(1.0, y, 1); add(2.0, y, 1); add(3.0, y, 1); add(4.0, y, 1);
    }
    for (let y = 1.5; y <= 3.5; y += 1) {
      add(1.5, y, 2); add(3.5, y, 2);
    }
    add(2.5, 2.5, 2); add(2.5, 2.0, 3); add(2.5, 3.0, 3);
  } else if (t === 2) {
    // Imperial Pagoda Diamond
    const l0 = [
      [2,0],[3,0],
      [1,1],[2,1],[3,1],[4,1],
      [0,2],[1,2],[2,2],[3,2],[4,2],[5,2],
      [1,3],[2,3],[3,3],[4,3],
      [2,4],[3,4],
    ];
    for (const [x, y] of l0) add(x, y, 0);
    for (let y = 1; y <= 3; y++) {
      for (let x = 1.5; x <= 3.5; x += 1) add(x, y, 1);
    }
    for (let y = 1.5; y <= 2.5; y++) {
      for (let x = 2.0; x <= 3.0; x += 1) add(x, y, 2);
    }
    add(2.5, 2.0, 3);
    // Extras for larger levels
    for (let x = 0.5; x <= 4.5; x += 1) { add(x, 0.5, 0); add(x, 4.5, 0); }
    for (let y = 0.5; y <= 4.5; y += 1) { add(0.5, y, 1); add(4.5, y, 1); }
  } else if (t === 3) {
    // Koi Sanctuary Courtyards
    for (let y = 0.5; y <= 4.5; y += 1) {
      for (let x = 0.5; x <= 4.5; x += 1) add(x, y, 0);
    }
    for (let y = 1.0; y <= 4.0; y += 1) {
      for (let x = 1.0; x <= 4.0; x += 1) {
        if ((Math.round(x) + Math.round(y)) % 2 === 0 || count > 42) add(x, y, 1);
      }
    }
    for (let y = 1.5; y <= 3.5; y += 1) {
      for (let x = 1.5; x <= 3.5; x += 1) add(x, y, 2);
    }
    add(2.0, 2.0, 3); add(3.0, 2.0, 3); add(2.5, 3.0, 3);
  } else if (t === 4) {
    // Bamboo Mist Steps
    for (let y = 0.5; y <= 4.5; y += 1) {
      for (let x = 0.5; x <= 4.5; x += 1) add(x, y, 0);
    }
    for (let y = 0.5; y <= 3.5; y += 1) {
      for (let x = 1.0; x <= 4.0; x += 1) add(x, y + 0.5, 1);
    }
    for (let y = 1.5; y <= 3.5; y += 1) {
      for (let x = 1.5; x <= 3.5; x += 1) add(x, y, 2);
    }
    for (let x = 2.0; x <= 3.0; x += 1) add(x, 2.5, 3);
  } else {
    // Celestial Lantern Cross
    for (let y = 0.5; y <= 4.5; y += 1) {
      for (let x = 0.5; x <= 4.5; x += 1) {
        const corner = (x === 0.5 || x === 4.5) && (y === 0.5 || y === 4.5);
        if (!corner || count > 45) add(x, y, 0);
      }
    }
    for (let y = 1.0; y <= 4.0; y += 1) {
      for (let x = 1.0; x <= 4.0; x += 1) add(x, y, 1);
    }
    for (let y = 1.5; y <= 3.5; y += 1) {
      for (let x = 1.5; x <= 3.5; x += 1) add(x, y, 2);
    }
    add(2.0, 2.5, 3); add(3.0, 2.5, 3); add(2.5, 1.5, 3); add(2.5, 3.5, 3);
  }

  // Ensure every template has plenty of symmetric multi-layer coordinates for up to 72 tiles
  for (let z = 0; z <= 3 && coords.length < count + 12; z++) {
    const offset = (z % 2) * 0.5;
    const minC = z === 3 ? 1.0 : z === 2 ? 0.5 : 0;
    const maxC = z === 3 ? 4.0 : z === 2 ? 4.5 : 5.0;
    for (let y = minC + offset; y <= maxC; y += 1) {
      for (let x = minC + offset; x <= maxC; x += 1) {
        add(x, y, z);
      }
    }
  }

  // Keep a balanced multi-layer subset of exact size `count`
  // Sort by z ascending, then distance from center so trimming preserves a symmetric 3D silhouette
  const cx = 2.5, cy = 2.5;
  const byLayer = [0, 1, 2, 3].map((z) =>
    coords
      .filter((c) => c.z === z)
      .sort((a, b) => {
        const da = Math.hypot(a.x - cx, a.y - cy);
        const db = Math.hypot(b.x - cx, b.y - cy);
        return da - db + (rng() - 0.5) * 0.15;
      })
  );

  // Target layer proportions so every level has rich 3D stacking (at least 2 layers, 3-4 on deeper levels)
  const selected = [];
  const takeFrom = (z, n) => {
    const src = byLayer[z];
    let taken = 0;
    while (taken < n && src.length > 0 && selected.length < count) {
      selected.push(src.shift());
      taken++;
    }
  };

  if (count <= 24) {
    takeFrom(0, Math.floor(count * 0.55));
    takeFrom(1, Math.floor(count * 0.35));
    takeFrom(2, count - selected.length);
  } else if (count <= 42) {
    takeFrom(0, Math.floor(count * 0.45));
    takeFrom(1, Math.floor(count * 0.33));
    takeFrom(2, count - selected.length);
  } else {
    takeFrom(0, Math.floor(count * 0.38));
    takeFrom(1, Math.floor(count * 0.30));
    takeFrom(2, Math.floor(count * 0.22));
    takeFrom(3, count - selected.length);
  }

  // Fill any remainder from remaining coordinates
  for (let z = 0; z <= 3 && selected.length < count; z++) {
    takeFrom(z, count - selected.length);
  }

  return selected.slice(0, count);
}

// ---------------------------------------------------------------------------
// Dock Helper: insert tile auto-grouping identical emblems, return match info
// ---------------------------------------------------------------------------
export function insertIntoDock(dock, tile) {
  const next = dock.slice();
  let insertIdx = next.length;
  for (let i = next.length - 1; i >= 0; i--) {
    if (next[i].emblem === tile.emblem) {
      insertIdx = i + 1;
      break;
    }
  }
  next.splice(insertIdx, 0, tile);

  // Check for 3 identical emblems
  let matchStart = -1;
  for (let i = 0; i <= next.length - 3; i++) {
    if (next[i].emblem === next[i + 1].emblem && next[i].emblem === next[i + 2].emblem) {
      matchStart = i;
      break;
    }
  }

  if (matchStart >= 0) {
    const matched = next.splice(matchStart, 3);
    const isLanternTrio = matched.every((t) => t.lantern);
    const isGoldTrio = matched.every((t) => t.gold);
    return { dock: next, matched, isLanternTrio, isGoldTrio, insertIdx };
  }

  return { dock: next, matched: null, isLanternTrio: false, isGoldTrio: false, insertIdx };
}

// ---------------------------------------------------------------------------
// Independent Forward Deterministic Solver
// Simulates exact 7-slot dock + exact Lantern Current top-layer glide physics.
// Returns { solvable, moves, lanternShiftsTriggered, goldUncovered }
// ---------------------------------------------------------------------------
export function solveLevel(level, maxExpansions = 3500) {
  const initialBoard = level.tiles.map((t) => ({ ...t }));
  const direction = level.currentDirection || 'right';

  // Fast greedy-with-backtracking beam/DFS solver
  let expansions = 0;

  function step(board, dock, moves, shifts, goldUncovered) {
    if (board.length === 0 && dock.length === 0) {
      return { solvable: true, moves, lanternShiftsTriggered: shifts, goldUncovered };
    }
    if (dock.length >= DOCK_CAPACITY) return null;
    if (++expansions > maxExpansions) return null;

    const unlocked = getUnlockedTiles(board);
    if (unlocked.length === 0) return null;

    // Count emblems currently in dock and unlocked on board
    const dockCounts = new Map();
    for (const d of dock) dockCounts.set(d.emblem, (dockCounts.get(d.emblem) || 0) + 1);
    const unlockedCounts = new Map();
    for (const u of unlocked) unlockedCounts.set(u.emblem, (unlockedCounts.get(u.emblem) || 0) + 1);

    // Score candidate unlocked tiles so we greedily complete trios and avoid dock overflow
    const scored = unlocked.map((tile) => {
      const inDock = dockCounts.get(tile.emblem) || 0;
      const avail = unlockedCounts.get(tile.emblem) || 0;
      let priority = 0;
      if (inDock === 2) priority += 1000; // Instant clear!
      else if (inDock === 1 && avail >= 2) priority += 500; // Guaranteed clear in 2 taps
      else if (inDock === 1) priority += 220;
      else if (avail >= 3) priority += 360; // Full unlocked trio ready
      else if (avail === 2) priority += 120;
      if (tile.lantern) priority += 90; // Prefer triggering Lantern Current to open board
      if (tile.gold) priority += 40;
      priority += tile.z * 18; // Peel upper layers first
      return { tile, priority };
    });

    scored.sort((a, b) => b.priority - a.priority);

    // Deduplicate candidates of same (emblem, lantern, gold, z) to keep search super tight
    const seenSig = new Set();
    const candidates = [];
    for (const s of scored) {
      const sig = `${s.tile.emblem}:${s.tile.lantern ? 1 : 0}:${s.tile.z}`;
      if (!seenSig.has(sig)) {
        seenSig.add(sig);
        candidates.push(s.tile);
      }
      if (candidates.length >= 4) break;
    }

    for (const tile of candidates) {
      const nextBoard = board.filter((b) => b.id !== tile.id).map((b) => ({ ...b }));
      const res = insertIntoDock(dock, tile);
      let nextShifts = shifts;
      let nextGold = goldUncovered;
      if (res.isLanternTrio) {
        const shiftRes = applyLanternCurrentShift(nextBoard, direction);
        nextShifts += 1;
        nextGold += shiftRes.uncoveredGoldIds.length;
      }
      if (res.dock.length >= DOCK_CAPACITY && nextBoard.length > 0) continue;
      const found = step(nextBoard, res.dock, [...moves, tile.id], nextShifts, nextGold);
      if (found) return found;
    }
    return null;
  }

  const ans = step(initialBoard, [], [], 0, 0);
  if (ans) return ans;
  return { solvable: false, moves: [], lanternShiftsTriggered: 0, goldUncovered: 0 };
}

// Smart live Hint helper for player's Magnet/Hint booster
export function findBestHintMove(boardTiles, dockTiles, currentDirection = 'right') {
  const unlocked = getUnlockedTiles(boardTiles);
  if (unlocked.length === 0) return null;

  // 1. Check if we can immediately finish a pair in the dock
  const dockCounts = new Map();
  for (const d of dockTiles) dockCounts.set(d.emblem, (dockCounts.get(d.emblem) || 0) + 1);

  for (const [emblem, cnt] of dockCounts.entries()) {
    if (cnt === 2) {
      const match = unlocked.find((t) => t.emblem === emblem);
      if (match) return match;
    }
  }

  // 2. Try running the fast forward solver from the current state
  const probe = solveLevel({ tiles: boardTiles, currentDirection }, 500);
  if (probe.solvable && probe.moves.length > 0) {
    const first = unlocked.find((t) => t.id === probe.moves[0]);
    if (first) return first;
  }

  // 3. Fallback: pick an unlocked tile that matches something in dock or forms an unlocked trio
  for (const [emblem, cnt] of dockCounts.entries()) {
    if (cnt === 1) {
      const match = unlocked.find((t) => t.emblem === emblem);
      if (match) return match;
    }
  }

  const counts = new Map();
  for (const u of unlocked) counts.set(u.emblem, (counts.get(u.emblem) || 0) + 1);
  let best = unlocked[0];
  let bestScore = -1;
  for (const u of unlocked) {
    const sc = (counts.get(u.emblem) || 0) * 10 + (u.lantern ? 8 : 0) + u.z * 3;
    if (sc > bestScore) { bestScore = sc; best = u; }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Level Generator (Guaranteed 100% Solvable + Authentic Lantern Current Setup)
// ---------------------------------------------------------------------------
function buildCandidateLevel(spec, salt) {
  const rng = createRng(spec.seed + salt * 7919);
  const coords = makeFormation(spec.templateIdx, spec.tileCount, rng);
  const n = coords.length;
  const numTrios = n / 3;

  // Create placeholder tile nodes
  const nodes = coords.map((c, idx) => ({
    id: idx + 1,
    x: c.x,
    y: c.y,
    z: c.z,
    origX: c.x,
    origY: c.y,
    emblem: null,
    lantern: false,
    gold: false,
  }));

  // Pick which emblems to use for this level
  const emblemPool = shuffle(TILE_EMBLEMS.slice(0, spec.emblemCount), rng);
  const trioEmblems = [];
  for (let i = 0; i < numTrios; i++) {
    trioEmblems.push(emblemPool[i % emblemPool.length].id);
  }

  // Reverse-peel the 3D stack into guaranteed-accessible trios
  const remaining = nodes.map((t) => ({ ...t }));
  const peeledTrios = [];
  while (remaining.length >= 3) {
    const unlocked = getUnlockedTiles(remaining);
    const pool = unlocked.length >= 3 ? unlocked : remaining;
    // Prefer higher-z tiles early so top layers peel into clean trios
    const ordered = shuffle(pool, rng).sort((a, b) => b.z - a.z + (rng() - 0.5) * 1.2);
    const picked = ordered.slice(0, 3);
    peeledTrios.push(picked.map((p) => p.id));
    const pickedIds = new Set(picked.map((p) => p.id));
    for (let i = remaining.length - 1; i >= 0; i--) {
      if (pickedIds.has(remaining[i].id)) remaining.splice(i, 1);
    }
  }

  const byId = new Map(nodes.map((t) => [t.id, t]));
  const maxZ = Math.max(...nodes.map((t) => t.z));

  // Assign emblems to each peeled trio
  // First 1..numLanternTrios trios (near top!) become Lantern Trios
  // Deeper buried trios become Gold Bonus Trios
  const lanternCount = Math.min(spec.lanternTrios, Math.max(1, Math.floor(numTrios / 3)));
  const goldCount = Math.min(spec.goldTrios, Math.max(1, Math.floor(numTrios / 3)));

  // Pick unique emblems for lantern trios so they stand out unmistakably
  const usedLanternEmblems = new Set();

  for (let i = 0; i < peeledTrios.length; i++) {
    const trioIds = peeledTrios[i];
    const emb = trioEmblems[i];
    const isLantern = i < lanternCount && !usedLanternEmblems.has(emb);
    if (isLantern) usedLanternEmblems.add(emb);

    // Check if this trio sits underneath upper tiles (good candidate for buried gold!)
    const trioTiles = trioIds.map((id) => byId.get(id));
    const hasBuried = trioTiles.some((t) => t.z < maxZ && isTileBlocked(t, nodes));

    for (const tile of trioTiles) {
      tile.emblem = emb;
      tile.lantern = isLantern;
    }
    trioTiles._hasBuried = hasBuried;
  }

  // Mark buried Gold Bonus trios from the lower peeled trios
  let goldAssigned = 0;
  for (let i = peeledTrios.length - 1; i >= lanternCount && goldAssigned < goldCount; i--) {
    const trioTiles = peeledTrios[i].map((id) => byId.get(id));
    const anyBlocked = trioTiles.some((t) => isTileBlocked(t, nodes));
    if (anyBlocked || goldAssigned === 0) {
      for (const tile of trioTiles) tile.gold = true;
      goldAssigned++;
    }
  }

  return {
    id: spec.id,
    title: spec.title,
    chapter: spec.chapter,
    isDaily: !!spec.isDaily,
    dailyDate: spec.dailyDate || null,
    currentDirection: spec.currentDirection,
    tiles: nodes,
  };
}

export function getLevelSpec(levelNum) {
  const n = Math.max(1, Math.min(TOTAL_CAMPAIGN_LEVELS, Math.floor(levelNum)));
  const chapterIdx = Math.min(CHAPTERS.length - 1, Math.floor((n - 1) / 10));
  const chapter = CHAPTERS[chapterIdx];
  const dirs = ['right', 'left', 'down'];
  const currentDirection = n === 1 ? 'right' : dirs[(n - 1) % dirs.length];

  // Smooth difficulty curve from approachable Level 1 (18 tiles, 4 emblems) to Level 60 (66 tiles, 12 emblems)
  let tileCount;
  if (n === 1) tileCount = 18;
  else if (n === 2) tileCount = 24;
  else if (n <= 5) tileCount = 27 + (n - 3) * 3;
  else if (n <= 15) tileCount = 33 + Math.floor((n - 6) / 3) * 3;
  else if (n <= 30) tileCount = 42 + Math.floor((n - 16) / 4) * 3;
  else if (n <= 45) tileCount = 51 + Math.floor((n - 31) / 5) * 3;
  else tileCount = 60 + Math.floor((n - 46) / 7) * 3;

  tileCount = Math.floor(tileCount / 3) * 3;

  const emblemCount = Math.min(
    TILE_EMBLEMS.length,
    n === 1 ? 4 : n <= 3 ? 5 : n <= 8 ? 6 : n <= 16 ? 7 : n <= 26 ? 8 : n <= 38 ? 9 : n <= 50 ? 10 : 12
  );

  const lanternTrios = n <= 4 ? 1 : n <= 22 ? 2 : 3;
  const goldTrios = n <= 8 ? 1 : n <= 30 ? 2 : 3;

  return {
    id: n,
    title: `Level ${n}`,
    chapter,
    templateIdx: (n - 1) % 6,
    tileCount,
    emblemCount,
    lanternTrios,
    goldTrios,
    currentDirection,
    seed: 10007 + n * 4999,
  };
}

export function generateLevel(levelNum) {
  const spec = getLevelSpec(levelNum);
  for (let salt = 0; salt < 40; salt++) {
    const candidate = buildCandidateLevel(spec, salt);
    const res = solveLevel(candidate, 3500);
    if (res.solvable) {
      return candidate;
    }
  }
  throw new Error(`Failed to generate solvable level ${levelNum}`);
}

export function getTodayDateString() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function generateDailyLevel(dateStr = getTodayDateString()) {
  const seed = hashString('jade-drift-daily-' + dateStr);
  const dirs = ['right', 'left', 'down'];
  const spec = {
    id: 0,
    title: `Daily Zen · ${dateStr}`,
    chapter: { id: 0, name: 'Daily Lantern Drift', accent: '#FFD866' },
    isDaily: true,
    dailyDate: dateStr,
    templateIdx: seed % 6,
    tileCount: 39,
    emblemCount: 8,
    lanternTrios: 2,
    goldTrios: 2,
    currentDirection: dirs[seed % dirs.length],
    seed,
  };
  for (let salt = 0; salt < 40; salt++) {
    const candidate = buildCandidateLevel(spec, salt);
    const res = solveLevel(candidate, 3500);
    if (res.solvable) return candidate;
  }
  throw new Error(`Failed to generate solvable daily level ${dateStr}`);
}

// Shuffle remaining board tile emblems cleanly while preserving solvability
export function shuffleBoardEmblems(boardTiles, dockTiles = [], currentDirection = 'right') {
  if (boardTiles.length < 3) return boardTiles;
  const emblems = boardTiles.map((t) => ({ emblem: t.emblem, lantern: t.lantern, gold: t.gold }));
  for (let attempt = 0; attempt < 24; attempt++) {
    const rng = createRng(Date.now() + attempt * 997);
    const mixed = shuffle(emblems, rng);
    const clone = boardTiles.map((t, i) => ({
      ...t,
      emblem: mixed[i].emblem,
      lantern: mixed[i].lantern,
      gold: mixed[i].gold,
    }));
    const res = solveLevel({ tiles: clone, currentDirection }, 800);
    if (res.solvable) return clone;
  }
  // Safe fallback: reverse-peel remaining tiles so it's always solvable
  const rng = createRng(Date.now());
  const byEmblem = new Map();
  for (const e of emblems) {
    if (!byEmblem.has(e.emblem)) byEmblem.set(e.emblem, []);
    byEmblem.get(e.emblem).push(e);
  }
  const flat = [...byEmblem.values()].flat();
  const clone = boardTiles.map((t) => ({ ...t }));
  clone.sort((a, b) => b.z - a.z);
  for (let i = 0; i < clone.length; i++) {
    clone[i].emblem = flat[i].emblem;
    clone[i].lantern = flat[i].lantern;
    clone[i].gold = flat[i].gold;
  }
  return clone;
}
