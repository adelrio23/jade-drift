// ---------------------------------------------------------------------------
// Jade Drift — Procedural Neon-Zen WebAudio SFX (Bamboo, Jade Chimes, Water)
// & @capacitor/haptics tactile feedback
// ---------------------------------------------------------------------------

let ctx = null;
let muted = false;
let adMuted = false;

try {
  muted = localStorage.getItem('jadedrift_muted') === '1';
} catch {}

function getCtx() {
  if (muted || adMuted) return null;
  if (!ctx && typeof window !== 'undefined') {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) ctx = new AC();
  }
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function hapticsPlugin() {
  try {
    const c = window.Capacitor;
    return c && c.Plugins && c.Plugins.Haptics;
  } catch {
    return null;
  }
}

function hapticImpact(style = 'LIGHT') {
  const H = hapticsPlugin();
  if (H && H.impact) H.impact({ style }).catch(() => {});
}

function hapticNotify(type = 'SUCCESS') {
  const H = hapticsPlugin();
  if (H && H.notification) H.notification({ type }).catch(() => {});
}

function playTone({ freq, endFreq, type = 'sine', duration = 0.2, gain = 0.14, delay = 0, attack = 0.008 }) {
  const ac = getCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + duration);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(g);
  g.connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

// Pentatonic D-major zen scale frequencies
const PENTATONIC = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66, 1318.51, 1479.98];

export const Audio = {
  isMuted() { return muted; },
  setAdMuted(flag) { adMuted = !!flag; },
  toggleMute() {
    muted = !muted;
    try { localStorage.setItem('jadedrift_muted', muted ? '1' : '0'); } catch {}
    return muted;
  },
  unlock() { getCtx(); },

  // Crisp carved-jade / bamboo tile tap
  tileTap() {
    hapticImpact('LIGHT');
    playTone({ freq: 520, endFreq: 310, type: 'triangle', duration: 0.075, gain: 0.14, attack: 0.003 });
    playTone({ freq: 1180, endFreq: 860, type: 'sine', duration: 0.05, gain: 0.06, attack: 0.002 });
  },

  // Blocked tile dull woodblock knock
  blocked() {
    hapticImpact('LIGHT');
    playTone({ freq: 190, endFreq: 130, type: 'triangle', duration: 0.09, gain: 0.12, attack: 0.004 });
  },

  // Triple match jade chime ascending with combo
  match(combo = 1) {
    hapticImpact('MEDIUM');
    const baseIdx = Math.min(PENTATONIC.length - 3, Math.max(0, combo - 1));
    playTone({ freq: PENTATONIC[baseIdx], type: 'sine', duration: 0.34, gain: 0.14, delay: 0 });
    playTone({ freq: PENTATONIC[baseIdx + 1], type: 'sine', duration: 0.36, gain: 0.13, delay: 0.06 });
    playTone({ freq: PENTATONIC[baseIdx + 2], type: 'triangle', duration: 0.44, gain: 0.11, delay: 0.12 });
  },

  // Signature Lantern Current water-glide + warm temple bell sweep
  lanternCurrent() {
    hapticNotify('SUCCESS');
    playTone({ freq: 392, endFreq: 587.33, type: 'sine', duration: 0.48, gain: 0.15, delay: 0 });
    playTone({ freq: 784, endFreq: 1174.66, type: 'triangle', duration: 0.52, gain: 0.10, delay: 0.08 });
    playTone({ freq: 1479.98, type: 'sine', duration: 0.65, gain: 0.09, delay: 0.16 });
  },

  // Buried Gold Bonus tile uncovered shimmer
  goldReveal() {
    playTone({ freq: 1046.5, type: 'sine', duration: 0.32, gain: 0.11, delay: 0.05 });
    playTone({ freq: 1567.98, type: 'sine', duration: 0.45, gain: 0.10, delay: 0.14 });
  },

  // Booster swoosh / undo / shuffle
  booster() {
    hapticImpact('MEDIUM');
    playTone({ freq: 440, endFreq: 880, type: 'sine', duration: 0.22, gain: 0.12 });
    playTone({ freq: 659.25, endFreq: 1318.5, type: 'triangle', duration: 0.24, gain: 0.08, delay: 0.05 });
  },

  // Level win serene harp arpeggio
  win() {
    hapticNotify('SUCCESS');
    const notes = [587.33, 739.99, 880.0, 1174.66, 1479.98];
    notes.forEach((f, i) => {
      playTone({ freq: f, type: 'sine', duration: 0.55, gain: 0.13, delay: i * 0.08 });
      playTone({ freq: f * 2, type: 'triangle', duration: 0.35, gain: 0.04, delay: i * 0.08 + 0.02 });
    });
  },

  // Dock full soft gong
  fail() {
    hapticNotify('ERROR');
    playTone({ freq: 246.94, endFreq: 185.0, type: 'triangle', duration: 0.42, gain: 0.15 });
    playTone({ freq: 196.0, endFreq: 146.83, type: 'sine', duration: 0.55, gain: 0.12, delay: 0.1 });
  },

  uiClick() {
    hapticImpact('LIGHT');
    playTone({ freq: 680, endFreq: 520, type: 'sine', duration: 0.045, gain: 0.08, attack: 0.002 });
  },
};
