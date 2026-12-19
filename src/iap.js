// ---------------------------------------------------------------------------
// Jade Drift — Hybrid Economy & Native Swift StoreKit 2 IAP Bridge
//  * Native iOS: window.Capacitor.Plugins.StoreKit (StoreKitPlugin.swift)
//  * Browser / Playwright QA: clean local mock fallback
//  * All 5 product IDs namespaced under com.riverdevelopment.jadedrift.*
// ---------------------------------------------------------------------------

import { Ads } from './ads.js';

export const BUNDLE_ID = 'com.riverdevelopment.jadedrift';

export const IAP_PRODUCTS = {
  STARTER_PACK: `${BUNDLE_ID}.starter_pack`,
  REMOVE_ADS: `${BUNDLE_ID}.remove_ads`,
  COINS_SMALL: `${BUNDLE_ID}.coins_small`,
  COINS_MEDIUM: `${BUNDLE_ID}.coins_medium`,
  COINS_LARGE: `${BUNDLE_ID}.coins_large`,
};

export const IAP_CATALOG = [
  {
    id: IAP_PRODUCTS.STARTER_PACK,
    type: 'non_consumable',
    title: 'Zen Starter Bundle',
    subtitle: '600 Coins + 5 Hints + 3 Shuffles',
    badge: 'BEST VALUE',
    fallbackPrice: '$2.99',
    grant: { coins: 600, hints: 5, shuffles: 3 },
  },
  {
    id: IAP_PRODUCTS.REMOVE_ADS,
    type: 'non_consumable',
    title: 'Remove Interstitial Ads',
    subtitle: 'Uninterrupted zen play forever',
    badge: 'NO ADS',
    fallbackPrice: '$3.99',
    grant: { removeAds: true },
  },
  {
    id: IAP_PRODUCTS.COINS_SMALL,
    type: 'consumable',
    title: 'Jade Coin Pouch',
    subtitle: '250 Jade Coins',
    badge: null,
    fallbackPrice: '$0.99',
    grant: { coins: 250 },
  },
  {
    id: IAP_PRODUCTS.COINS_MEDIUM,
    type: 'consumable',
    title: 'Lantern Coin Chest',
    subtitle: '900 Coins + 2 Hints',
    badge: 'POPULAR',
    fallbackPrice: '$2.99',
    grant: { coins: 900, hints: 2 },
  },
  {
    id: IAP_PRODUCTS.COINS_LARGE,
    type: 'consumable',
    title: 'Imperial Jade Vault',
    subtitle: '2,500 Coins + 6 Hints + 4 Shuffles',
    badge: 'VAULT',
    fallbackPrice: '$6.99',
    grant: { coins: 2500, hints: 6, shuffles: 4 },
  },
];

export const ECONOMY_COSTS = {
  undo: 40,
  hint: 60,
  shuffle: 100,
  revive: 80,
};

export const ECONOMY_REWARDS = {
  levelWin: 25,
  flawlessBonus: 10,
  goldTrioBonus: 15,
  streakBonus: 15,
  dailyWin: 50,
};

const STORAGE_KEY = 'jadedrift_economy_v1';

const defaultState = () => ({
  coins: 150,
  undos: 3,
  hints: 2,
  shuffles: 1,
  adsRemoved: false,
  purchasedNonConsumables: [],
});

let state = loadState();
const listeners = [];
const liveProducts = new Map();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    return {
      ...defaultState(),
      ...parsed,
      purchasedNonConsumables: Array.isArray(parsed.purchasedNonConsumables)
        ? parsed.purchasedNonConsumables
        : [],
    };
  } catch {
    return defaultState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
  Ads.setAdsRemoved(state.adsRemoved);
  listeners.forEach((fn) => fn(getSnapshot()));
}

function getSnapshot() {
  return {
    ...state,
    purchasedNonConsumables: [...state.purchasedNonConsumables],
  };
}

function nativeStoreKit() {
  try {
    const c = window.Capacitor;
    if (c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.StoreKit) {
      return c.Plugins.StoreKit;
    }
  } catch {}
  return null;
}

function isOwned(productId) {
  return state.purchasedNonConsumables.includes(productId);
}

function applyProductGrant(productId, isRestore = false) {
  const item = IAP_CATALOG.find((p) => p.id === productId);
  if (!item) return false;

  if (item.type === 'non_consumable') {
    const already = isOwned(productId);
    if (!already) state.purchasedNonConsumables.push(productId);
    if (item.grant.removeAds) state.adsRemoved = true;
    if (!already && !isRestore) {
      if (item.grant.coins) state.coins += item.grant.coins;
      if (item.grant.hints) state.hints += item.grant.hints;
      if (item.grant.shuffles) state.shuffles += item.grant.shuffles;
    }
    saveState();
    return true;
  }

  if (!isRestore) {
    if (item.grant.coins) state.coins += item.grant.coins;
    if (item.grant.hints) state.hints += item.grant.hints;
    if (item.grant.shuffles) state.shuffles += item.grant.shuffles;
    saveState();
    return true;
  }
  return false;
}

export const Economy = {
  getState: getSnapshot,
  onChange(fn) {
    listeners.push(fn);
    return () => {
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    };
  },
  addCoins(n) {
    if (!n || n <= 0) return;
    state.coins += n;
    saveState();
  },
  spendCoins(n) {
    if (state.coins < n) return false;
    state.coins -= n;
    saveState();
    return true;
  },
  useUndo() {
    if (state.undos > 0) {
      state.undos -= 1;
      saveState();
      return { ok: true, usedStock: true };
    }
    if (state.coins >= ECONOMY_COSTS.undo) {
      state.coins -= ECONOMY_COSTS.undo;
      saveState();
      return { ok: true, usedStock: false, cost: ECONOMY_COSTS.undo };
    }
    return { ok: false, needCoins: ECONOMY_COSTS.undo };
  },
  useHint() {
    if (state.hints > 0) {
      state.hints -= 1;
      saveState();
      return { ok: true, usedStock: true };
    }
    if (state.coins >= ECONOMY_COSTS.hint) {
      state.coins -= ECONOMY_COSTS.hint;
      saveState();
      return { ok: true, usedStock: false, cost: ECONOMY_COSTS.hint };
    }
    return { ok: false, needCoins: ECONOMY_COSTS.hint };
  },
  useShuffle() {
    if (state.shuffles > 0) {
      state.shuffles -= 1;
      saveState();
      return { ok: true, usedStock: true };
    }
    if (state.coins >= ECONOMY_COSTS.shuffle) {
      state.coins -= ECONOMY_COSTS.shuffle;
      saveState();
      return { ok: true, usedStock: false, cost: ECONOMY_COSTS.shuffle };
    }
    return { ok: false, needCoins: ECONOMY_COSTS.shuffle };
  },
  payRevive() {
    if (state.coins >= ECONOMY_COSTS.revive) {
      state.coins -= ECONOMY_COSTS.revive;
      saveState();
      return true;
    }
    return false;
  },
  grantFreeBooster(kind, amount = 1) {
    if (kind === 'hint') state.hints += amount;
    if (kind === 'shuffle') state.shuffles += amount;
    if (kind === 'undo') state.undos += amount;
    saveState();
  },
  isOwned,
  getCatalog() {
    return IAP_CATALOG.map((item) => {
      const live = liveProducts.get(item.id);
      return {
        ...item,
        displayPrice: live?.displayPrice || item.fallbackPrice,
        owned: item.type === 'non_consumable' && isOwned(item.id),
      };
    });
  },
  async init() {
    Ads.setAdsRemoved(state.adsRemoved);
    const sk = nativeStoreKit();
    if (!sk) return;
    try {
      if (sk.addListener) {
        sk.addListener('transactionUpdate', (ev) => {
          if (ev && ev.productId) applyProductGrant(ev.productId, false);
        });
      }
      const [prodRes, entRes] = await Promise.all([
        sk.getProducts({ productIds: IAP_CATALOG.map((p) => p.id) }).catch(() => null),
        sk.getEntitlements().catch(() => null),
      ]);
      if (prodRes && Array.isArray(prodRes.products)) {
        for (const p of prodRes.products) liveProducts.set(p.id, p);
      }
      if (entRes && Array.isArray(entRes.productIds)) {
        for (const pid of entRes.productIds) applyProductGrant(pid, true);
      }
      listeners.forEach((fn) => fn(getSnapshot()));
    } catch {}
  },
  async purchase(productId) {
    const item = IAP_CATALOG.find((p) => p.id === productId);
    if (!item) return { status: 'error', message: 'Unknown product' };
    if (item.type === 'non_consumable' && isOwned(productId)) {
      return { status: 'already_owned', productId };
    }
    const sk = nativeStoreKit();
    if (sk) {
      try {
        const res = await sk.purchase({ productId });
        if (res && res.status === 'purchased') {
          applyProductGrant(productId, false);
          return { status: 'purchased', productId };
        }
        return res || { status: 'cancelled' };
      } catch (e) {
        return { status: 'error', message: e?.message || 'Purchase failed' };
      }
    }
    applyProductGrant(productId, false);
    return { status: 'purchased', productId, mock: true };
  },
  async restorePurchases() {
    const sk = nativeStoreKit();
    if (sk) {
      try {
        const res = await sk.restorePurchases();
        const ids = (res && Array.isArray(res.productIds)) ? res.productIds : [];
        for (const pid of ids) applyProductGrant(pid, true);
        return { status: 'restored', productIds: ids };
      } catch (e) {
        return { status: 'error', message: e?.message || 'Restore failed' };
      }
    }
    saveState();
    return { status: 'restored', productIds: [...state.purchasedNonConsumables], mock: true };
  },
};
