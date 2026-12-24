// Walking: finds real 360° photos near the current one (Panoramax) and steps between them.
const Walk = (() => {
  const API = 'https://api.panoramax.xyz/api/search', BOX = 60, LIMIT = 60, STEP = 10, REACH = 35, rad = Math.PI / 180;
  const offset = (a, b) => [(b.lng - a.lng) * 111320 * Math.cos(a.lat * rad), (b.lat - a.lat) * 111320];   // metres east, north
  const metres = (a, b) => Math.hypot(...offset(a, b));
  const bearing = (a, b) => { const [x, y] = offset(a, b); return (Math.atan2(x, y) / rad + 360) % 360; };
  const gap = (a, b) => Math.abs((a - b + 540) % 360 - 180);
  let pano, box, ring, msg, back, run = 0, busy = false, start = null, cur = null, exits = [], known = new Map(), areas = [], visited = [], quietUntil = 0;

  const parse = f => {
    const p = f.properties || {}, sd = f.assets?.sd?.href, at = f.geometry?.coordinates, az = p['view:azimuth'];
    if (!sd?.startsWith('https:') || !at || !Number.isFinite(az) || p['pers:interior_orientation']?.field_of_view !== 360) return null;
    const self = f.links?.find(l => l.rel === 'self')?.href || '';
    return { id: f.id, seq: f.collection, lat: at[1], lng: at[0], h: az, u: sd, by: f.providers?.at(-1)?.name || 'Panoramax contributor', lic: p.license || '', src: self.startsWith('https:') ? self : '' };
  };
  async function lookAround(at) {
    if (areas.some(a => metres(a, at) + REACH <= a.reach)) return;   // already know this stretch
    if (Date.now() < quietUntil) throw new Error('waiting');   // the free service asked us to slow down
    const dy = BOX / 111320, dx = dy / Math.cos(at.lat * rad);
    const q = new URLSearchParams({ limit: LIMIT, filter: 'field_of_view=360', bbox: [at.lng - dx, at.lat - dy, at.lng + dx, at.lat + dy].map(n => n.toFixed(6)).join() });
    const r = await fetch(`${API}?${q}`, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) { quietUntil = Date.now() + Math.min(120, Math.max(5, +r.headers.get('Retry-After') || 10)) * 1000; throw new Error('search ' + r.status); }
    const list = (await r.json()).features || [];
    for (const f of list) { const p = parse(f); if (p && !known.has(p.id)) known.set(p.id, p); }
    // A full page is cut off at its farthest photo, so only trust it that far out.
    const far = list.length < LIMIT ? BOX : Math.max(...list.map(f => metres(at, { lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] })));
    areas.push({ lat: at.lat, lng: at.lng, reach: far });
  }
  function findExits(at) {
    const near = [...known.values()].filter(p => p.id !== at.id).map(p => ({ p, d: metres(at, p), b: bearing(at, p) }));
    const pick = (lo, hi) => {
      const out = [], cost = e => Math.abs(e.d - STEP) + (e.p.seq === at.seq ? 0 : 6);   // stay on the same drive when possible
      for (const e of near.filter(e => e.d >= lo && e.d <= hi).sort((a, b) => cost(a) - cost(b))) if (out.length < 5 && out.every(o => gap(o.b, e.b) > 50)) out.push(e);
      return out;
    };
    const close = pick(3, REACH); return close.length ? close : pick(REACH, BOX);
  }
  function draw() {
    ring.replaceChildren(...exits.map(e => {
      const b = document.createElement('button'); b.type = 'button'; b.style.transform = `rotate(${e.b}deg) translateY(-58px)`;
      b.setAttribute('aria-label', `Walk ${['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(e.b / 45) % 8]}`);
      b.onclick = () => go(e.p); return b;
    }));
    back.hidden = !start || cur === start; ring.classList.toggle('busy', busy); turn();
  }
  function turn() { if (cur && ring) ring.style.transform = `rotateX(52deg) rotateZ(${-(pano.yaw + cur.h)}deg)`; }
  async function explore(tries = 0) {
    const mine = run, at = cur;
    let failed = false;
    try { await lookAround(at); } catch { failed = true; }
    if (mine !== run || at !== cur) return;
    exits = findExits(at); draw();
    msg.textContent = exits.length ? '' : failed ? 'Looking for paths…' : 'No paths from this spot';
    if (failed && tries < 3) setTimeout(() => { if (mine === run && at === cur) explore(tries + 1); }, Math.max(4000 * (tries + 1), quietUntil - Date.now() + 200));
    else if (failed && !exits.length) msg.textContent = 'Walking is not available right now';
  }
  async function go(p) {
    if (busy || !cur || p === cur) return;
    const mine = run, from = cur; busy = true; draw();
    try {
      await pano.load(p.u, { yaw: () => pano.yaw + from.h - p.h });   // keep facing the same way
      if (mine !== run) return;
      cur = p; exits = []; msg.textContent = ''; if (p !== start && !visited.includes(p)) visited.push(p);
      busy = false; draw(); pano.draw(); explore();
    } catch {
      if (mine !== run) return;
      busy = false; if (p !== start) { known.delete(p.id); exits = findExits(cur); } draw(); msg.textContent = 'That photo did not load';
    }
  }
  const toward = (heading, max) => { const e = exits.slice().sort((a, b) => gap(a.b, heading) - gap(b.b, heading))[0]; if (e && gap(e.b, heading) <= max) go(e.p); };

  function attach(p) {
    pano = p; box = document.getElementById('walk'); ring = box.querySelector('.ring'); msg = box.querySelector('p'); back = box.querySelector('.back');
    back.onclick = () => go(start);
    let down = null;
    pano.c.addEventListener('pointerdown', e => { down = e.isPrimary ? [e.clientX, e.clientY, e.timeStamp] : null; });
    pano.c.addEventListener('pointerup', e => {   // a tap, not a drag, walks that way
      if (!cur || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6 || e.timeStamp - down[2] > 400) return;
      const r = pano.c.getBoundingClientRect(), z = Math.tan(pano.fov * rad / 2), x = ((e.clientX - r.left) / r.width * 2 - 1) * z * r.width / r.height, y = (1 - (e.clientY - r.top) / r.height * 2) * z, t = pano.pitch * rad;
      toward(pano.yaw + cur.h + Math.atan2(x, Math.cos(t) - y * Math.sin(t)) / rad, 45);
    });
    addEventListener('keydown', e => {
      if (!cur || e.repeat || e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === 'w') toward(pano.yaw + cur.h, 70); else if (k === 's') toward(pano.yaw + cur.h + 180, 70);
      else if (k === 'a') pano.turn(-20, 0); else if (k === 'd') pano.turn(20, 0);
    });
  }
  function stop() { run++; busy = false; start = cur = null; exits = []; if (box) { box.hidden = true; ring.replaceChildren(); } }
  function begin(loc) {
    stop(); visited = []; known.clear(); areas = []; box.hidden = false; msg.textContent = ''; back.hidden = true;
    const id = /api\.panoramax\.xyz\/.*\/items\/([\w-]+)/.exec(loc.src)?.[1];
    if (!id || loc.h == null) { msg.textContent = 'No paths from this spot'; return; }
    start = cur = { id, seq: /collections\/([\w-]+)/.exec(loc.src)?.[1], lat: loc.lat, lng: loc.lng, h: loc.h, u: loc.u };
    explore();
  }
  return { attach, begin, stop, turn, heading: () => cur?.h ?? null, credits: () => visited, clear: () => { visited = []; } };
})();
