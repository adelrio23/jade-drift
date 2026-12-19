// ---------------------------------------------------------------------------
// Jade Drift Ads module — Capacitor 9 Google AdMob (@capacitor-community/admob ^9.1.0)
//  * Native iOS: real Google AdMob via window.Capacitor.Plugins.AdMob.
//    HTML placeholder cards are NEVER shown on native iOS; if an ad isn't ready it skips.
//  * Remove Ads IAP permanently disables interstitials while keeping opt-in rewarded ads.
//  * Browser / Playwright preview: lightweight placeholder card for local QA.
// ---------------------------------------------------------------------------

export const TEST_AD_UNITS = {
  interstitial: 'ca-app-pub-3940256099942544/4411468910',
  rewarded: 'ca-app-pub-3940256099942544/1712485313',
  isTesting: true,
};

export const LIVE_AD_UNITS = {
  interstitial: 'ca-app-pub-8642308061772821/6590205798',
  rewarded: 'ca-app-pub-8642308061772821/5277124129',
  isTesting: false,
};

const USE_LIVE_ADS = true;

export const ADMOB_IOS = {
  ...(USE_LIVE_ADS ? LIVE_AD_UNITS : TEST_AD_UNITS),
  maxAdContentRating: 'ParentalGuidance',
};

const CONFIG = {
  interstitialEveryNLevels: 3,
  minSecondsBetweenInterstitials: 45,
  interstitialSkipAfterSec: 1.5,
  rewardedDurationSec: 1.5,
  nativeLoadTimeoutMs: 15000,
  nativeShowTimeoutMs: 180000,
};

let completedLevels = 0;
let lastInterstitialAt = -1e9;
let busy = false;
let adsRemoved = false;
const busyListeners = [];
const readyListeners = [];
const setBusy = (b) => { busy = b; busyListeners.forEach((fn) => fn(b)); };

const cap = () => (typeof window !== 'undefined' ? window.Capacitor : undefined);
const isNative = () => {
  try {
    const c = cap();
    return !!(c && c.isNativePlatform && c.isNativePlatform());
  } catch {
    return false;
  }
};
const admob = () => {
  const c = cap();
  return c && c.Plugins && c.Plugins.AdMob;
};

const withTimeout = (p, ms, label) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(label + ' timed out')), ms);
  Promise.resolve(p).then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
});

const native = {
  initialized: false,
  interstitialReady: false,
  rewardedReady: false,
  loadingInterstitial: null,
  loadingRewarded: null,

  setRewardedReady(v) {
    if (this.rewardedReady === v) return;
    this.rewardedReady = v;
    readyListeners.forEach((fn) => fn(v));
  },

  async init() {
    if (this.initialized) return;
    const A = admob();
    if (!A) return;
    try {
      const consent = await A.requestConsentInfo().catch(() => null);
      if (consent && consent.isConsentFormAvailable && consent.status === 'REQUIRED') {
        await A.showConsentForm().catch(() => {});
      }
    } catch {}
    try {
      await A.requestTrackingAuthorization();
    } catch {}
    await A.initialize({
      initializeForTesting: ADMOB_IOS.isTesting,
      maxAdContentRating: ADMOB_IOS.maxAdContentRating,
    });
    this.initialized = true;
    this.preloadInterstitial();
    this.preloadRewarded();
  },

  preloadInterstitial() {
    if (!this.initialized || adsRemoved || this.interstitialReady || this.loadingInterstitial) return;
    const A = admob();
    if (!A) return;
    this.loadingInterstitial = withTimeout(
      A.prepareInterstitial({ adId: ADMOB_IOS.interstitial, isTesting: ADMOB_IOS.isTesting }),
      CONFIG.nativeLoadTimeoutMs,
      'prepareInterstitial'
    ).then(() => {
      this.interstitialReady = true;
    }).catch(() => {
      this.interstitialReady = false;
    }).finally(() => {
      this.loadingInterstitial = null;
    });
  },

  preloadRewarded() {
    if (!this.initialized || this.rewardedReady || this.loadingRewarded) return;
    const A = admob();
    if (!A) return;
    this.loadingRewarded = withTimeout(
      A.prepareRewardVideoAd({ adId: ADMOB_IOS.rewarded, isTesting: ADMOB_IOS.isTesting }),
      CONFIG.nativeLoadTimeoutMs,
      'prepareRewardVideoAd'
    ).then(() => {
      this.setRewardedReady(true);
    }).catch(() => {
      this.setRewardedReady(false);
    }).finally(() => {
      this.loadingRewarded = null;
    });
  },

  async showInterstitial() {
    if (adsRemoved) return false;
    const A = admob();
    if (!A || !this.initialized) return false;
    if (!this.interstitialReady) {
      this.preloadInterstitial();
      return false;
    }
    this.interstitialReady = false;
    try {
      await withTimeout(A.showInterstitial(), CONFIG.nativeShowTimeoutMs, 'showInterstitial');
      return true;
    } catch {
      return false;
    } finally {
      this.preloadInterstitial();
    }
  },

  async showRewarded() {
    const A = admob();
    if (!A || !this.initialized) return false;
    if (!this.rewardedReady) {
      this.preloadRewarded();
      return false;
    }
    this.setRewardedReady(false);
    let earned = false;
    let rewardHandle = null;
    try {
      if (A.addListener) {
        rewardHandle = await A.addListener('onRewardedVideoAdReward', () => { earned = true; });
      }
      const res = await withTimeout(A.showRewardVideoAd(), CONFIG.nativeShowTimeoutMs, 'showRewardVideoAd');
      if (res && (res.amount > 0 || res.type)) earned = true;
      return earned;
    } catch {
      return false;
    } finally {
      try { if (rewardHandle && rewardHandle.remove) await rewardHandle.remove(); } catch {}
      this.preloadRewarded();
    }
  },
};

function showBrowserPreviewAd({ kind, label }) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(3,14,18,0.88);display:flex;align-items:center;justify-content:center;padding:24px;backdrop-filter:blur(8px);';
    const card = document.createElement('div');
    card.style.cssText = 'width:min(360px,92vw);background:linear-gradient(160deg,#0e333c,#071c22);border:2px solid rgba(94,234,212,0.45);border-radius:22px;padding:24px;text-align:center;color:#e6fff9;box-shadow:0 20px 60px rgba(0,0,0,0.65);font-family:inherit;';
    const title = document.createElement('div');
    title.textContent = kind === 'rewarded' ? 'Rewarded Ad Preview' : 'Interstitial Preview';
    title.style.cssText = 'font-size:18px;font-weight:800;margin-bottom:8px;color:#ffd875;';
    const sub = document.createElement('div');
    sub.textContent = label || 'Web preview only (native iOS uses live AdMob).';
    sub.style.cssText = 'font-size:13px;opacity:0.85;margin-bottom:16px;';
    const btn = document.createElement('button');
    btn.textContent = 'Continue';
    btn.style.cssText = 'padding:10px 22px;border-radius:14px;border:none;background:linear-gradient(180deg,#34d399,#059669);color:#03221a;font-weight:800;font-size:14px;cursor:pointer;';
    btn.onclick = () => { overlay.remove(); resolve(true); };
    card.append(title, sub, btn);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
  });
}

export const Ads = {
  init() {
    if (isNative()) {
      native.init().catch(() => {});
    }
  },
  isNativePlatform() {
    return isNative();
  },
  setAdsRemoved(flag) {
    adsRemoved = !!flag;
  },
  isAdsRemoved() {
    return adsRemoved;
  },
  isBusy() {
    return busy;
  },
  onBusyChange(fn) {
    busyListeners.push(fn);
  },
  onRewardedReadyChange(fn) {
    readyListeners.push(fn);
  },
  isRewardedAvailable() {
    return isNative() ? native.rewardedReady : true;
  },
  async onLevelComplete() {
    completedLevels += 1;
    if (adsRemoved || busy) return false;
    const nowSec = Date.now() / 1000;
    if (completedLevels % CONFIG.interstitialEveryNLevels !== 0) return false;
    if (nowSec - lastInterstitialAt < CONFIG.minSecondsBetweenInterstitials) return false;
    setBusy(true);
    try {
      let shown = false;
      if (isNative()) {
        shown = await native.showInterstitial();
      } else {
        shown = false; // Do not interrupt browser QA unless explicitly requested
      }
      if (shown) lastInterstitialAt = Date.now() / 1000;
      return shown;
    } finally {
      setBusy(false);
    }
  },
  async showRewarded(label = 'Earn Bonus') {
    if (busy) return false;
    setBusy(true);
    try {
      let ok = false;
      if (isNative()) {
        ok = await native.showRewarded();
      } else {
        ok = await showBrowserPreviewAd({ kind: 'rewarded', label });
      }
      if (ok) lastInterstitialAt = Date.now() / 1000;
      return ok;
    } finally {
      setBusy(false);
    }
  },
};
