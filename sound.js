// Small synthesized effects: no audio files.
window.Sound = (() => {
  let ctx = null, out = null, muted = false;
  try { muted = localStorage.getItem('pd-muted') === '1'; } catch {}
  // [start seconds, length, from Hz, to Hz, wave, loudness]
  const FX = {
    pin: [[0, .16, 620, 210, 'sine', .5]],
    lock: [[0, .07, 240, 240, 'triangle', .6], [.08, .12, 360, 360, 'triangle', .5]],
    tick: [[0, .04, 900, 700, 'triangle', .25]],
    reveal: [[0, .3, 260, 390, 'sine', .4], [.16, .32, 330, 495, 'sine', .3]],
    good: [[0, .14, 392, 392, 'triangle', .4], [.1, .14, 494, 494, 'triangle', .4], [.2, .35, 740, 740, 'triangle', .4]],
    win: [[0, .18, 330, 330, 'triangle', .4], [.13, .18, 494, 494, 'triangle', .4], [.26, .18, 440, 440, 'triangle', .4], [.4, .6, 659, 659, 'triangle', .4], [.4, .6, 415, 415, 'sine', .3]]
  };
  const wake = () => {
    try {
      if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return false; ctx = new A(); out = ctx.createGain(); out.gain.value = .25; out.connect(ctx.destination); }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    } catch { return false; }
  };
  addEventListener('pointerdown', () => { if (!muted) wake(); }, { passive: true });
  return {
    play(name) {
      if (muted || !FX[name] || !wake()) return;
      try {
        for (const [at, len, from, to, wave, loud] of FX[name]) {
          const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
          o.type = wave; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
          g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + len);
          o.connect(g).connect(out); o.start(t); o.stop(t + len + .02);
        }
      } catch {}
    },
    get muted() { return muted; },
    toggle() { muted = !muted; try { localStorage.setItem('pd-muted', muted ? '1' : '0'); } catch {} if (!muted) this.play('pin'); return muted; }
  };
})();
