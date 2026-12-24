// A short burst of paper bits and little map pins.
{
  let busy = false;
  window.confetti = (ms = 2500) => {
    if (busy || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = document.createElement('canvas'), g = c.getContext('2d'); if (!g) return;
    busy = true; c.className = 'confetti'; c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:3000';
    const w = c.width = innerWidth, h = c.height = innerHeight, r = (a, b) => a + Math.random() * (b - a);
    const bits = Array.from({ length: 90 }, (_, i) => ({ x: r(0, w), y: r(-h * .6, -20), vx: r(-40, 40), vy: r(h * .35, h * .7), a: r(0, 6), va: r(-4, 4), s: r(6, 12), pin: i % 4 === 0, col: ['#d5362f', '#21717d', '#ffd9b8', '#fff6e8', '#4a1f3d'][i % 5] }));
    document.body.append(c);
    const t0 = performance.now(); let last = t0;
    const end = () => { if (!busy) return; busy = false; c.remove(); };
    setTimeout(end, ms + 500);   // also cleans up if the tab is hidden
    const frame = now => {
      if (!busy) return; const dt = Math.min(.05, (now - last) / 1000), age = now - t0; last = now;
      if (age >= ms) return end();
      g.clearRect(0, 0, w, h); g.globalAlpha = Math.min(1, (ms - age) / 500);
      for (const b of bits) {
        b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt;
        g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.fillStyle = b.col;
        if (b.pin) {
          g.beginPath(); g.arc(0, 0, b.s, Math.PI, 0); g.quadraticCurveTo(b.s, b.s, 0, b.s * 2.2); g.quadraticCurveTo(-b.s, b.s, -b.s, 0); g.fill();
          g.fillStyle = b.col === '#fff6e8' ? '#d5362f' : '#fff'; g.beginPath(); g.arc(0, 0, b.s * .4, 0, 7); g.fill();
        } else g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2);
        g.restore();
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  };
}
