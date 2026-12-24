// The room's host runs the game and sends everyone the same view. Guests only send their name and guesses.
{
const $ = id => document.getElementById(id);
const COLORS = ['#d5362f', '#0f7f90', '#6b3fa0', '#d17a00', '#2f7d3b', '#c2347d', '#2f5fc4', '#7a4a2b', '#555555', '#8a8a00', '#0a9a78', '#a0202c'];
const PREFIX = 'pindrift-room-v1-', MAX_PLAYERS = 12, LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
const cleanName = n => String(n ?? '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Explorer';
const rand = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const km = (a, b) => { const r = Math.PI / 180, s = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(s))); };
const points = d => d < .1 ? 1000 : Math.round(1000 * Math.exp(-d / 1800));
const dist = d => d < 1 ? Math.round(d * 1000) + ' m' : d < 100 ? d.toFixed(1) + ' km' : Math.round(d).toLocaleString() + ' km';
const area = l => l.lng < -30 ? 'americas' : l.lng < 45 && l.lat > 34 ? 'europe' : l.lng > 60 ? 'asia' : 'other';

const play = n => { try { window.Sound?.play(n); } catch {} };
const CHEERS = ['Nice!', 'So close', 'No way', 'Rematch?'];
let recap = [], toastTimer = 0, lastTick = -1;
let host = null;      // host-only game record
let view = null;      // what is on screen, same shape for everyone
let me = 0, peer = null, link = null, code = '', deadline = 0, shown = '', myPin = null, sent = false, leaving = false, lastHeard = 0;

const screen = s => { document.body.dataset.screen = s; };
const homeMsg = t => { $('homeMsg').textContent = t; };

/* ---------- host ---------- */
function newHost(solo) {
  host = { solo, phase: 'lobby', players: [], round: 0, picks: [], set: { area: 'world', rounds: 5, time: 120, look: 'free', rush: false }, end: 0, timer: 0 };
  addPlayer('host', $('name').value, null); me = 0;
}
function addPlayer(key, name, conn) {
  const p = { key, name: cleanName(name), conn, on: true, score: 0, guess: null, heard: Date.now() };
  host.players.push(p); return p;
}
function publish() {
  const h = host, open = h.phase === 'result' || h.phase === 'final';
  const v = {
    phase: h.phase, solo: h.solo, round: h.round, set: h.set, loc: h.phase === 'lobby' ? -1 : h.picks[h.round],
    next: open ? h.picks[h.round + 1] ?? -1 : -1, left: h.end ? Math.max(0, h.end - Date.now()) : 0,
    players: h.players.map(p => ({ name: p.name, on: p.on, score: p.score, done: !!p.guess, ...(open && { guess: p.guess, km: p.km, pts: p.pts }) }))
  };
  h.players.forEach((p, i) => { if (p.conn?.open) p.conn.send({ t: 'view', me: i, v }); });
  show(v);
}
function pickSpots() {
  const pool = LOCATIONS.map((_, i) => i).filter(i => host.set.area === 'world' || area(LOCATIONS[i]) === host.set.area);
  const groups = {}; pool.forEach(i => (groups[LOCATIONS[i].k] ??= []).push(i));
  let seen = []; try { seen = JSON.parse(store('pd-seen') || '[]'); } catch {}
  const out = [], n = host.set.rounds + 5; let keys = [];   // five spares in case a photo is down
  while (out.length < n && Object.keys(groups).length) {
    if (!keys.length) keys = Object.keys(groups);           // every country gets a turn before repeats
    const k = keys.splice(rand(keys.length), 1)[0], g = groups[k], fresh = g.filter(i => !seen.includes(LOCATIONS[i].u));
    let from = fresh.length ? fresh : g; if (host.set.look === 'free') { const w = from.filter(i => LOCATIONS[i].h != null && LOCATIONS[i].src.includes('api.panoramax.xyz')); if (w.length) from = w; }   // prefer spots you can walk from
    const i = from[rand(from.length)];
    out.push(i); g.splice(g.indexOf(i), 1); if (!g.length) delete groups[k];
  }
  store('pd-seen', JSON.stringify([...seen, ...out.slice(0, host.set.rounds).map(i => LOCATIONS[i].u)].slice(-120)));
  return out;
}
function startGame() {
  host.set = { area: $('setArea').value, rounds: +$('setRounds').value, time: +$('setTime').value, look: $('setLook').value, rush: $('setRush').checked };
  host.players = host.players.filter(p => p.on); host.players.forEach(p => { p.score = 0; });
  host.picks = pickSpots(); startRound(0);
}
function startRound(n) {
  clearTimeout(host.timer);
  host.round = n; host.phase = 'round'; host.players.forEach(p => { p.guess = null; p.km = null; p.pts = 0; });
  host.end = host.set.time ? Date.now() + host.set.time * 1000 : 0;
  if (host.end) host.timer = setTimeout(endRound, host.set.time * 1000 + 1500);
  publish();
}
function takeGuess(p, g) {
  if (host.phase !== 'round' || p.guess || g?.round !== host.round || !Number.isFinite(g.lat) || !Number.isFinite(g.lng) || Math.abs(g.lat) > 90 || Math.abs(g.lng) > 180) return;
  p.guess = { lat: g.lat, lng: g.lng };
  if (host.set.rush && !host.solo && (!host.end || host.end - Date.now() > 15000)) {
    clearTimeout(host.timer); host.end = Date.now() + 15000; host.timer = setTimeout(endRound, 16500);
  }
  checkDone();
}
function checkDone() {
  if (host.phase === 'round' && host.players.every(p => p.guess || !p.on)) endRound(); else publish();
}
function endRound() {
  clearTimeout(host.timer); if (host.phase !== 'round') return;
  const spot = LOCATIONS[host.picks[host.round]];
  host.players.forEach(p => { if (p.guess) { p.km = km(p.guess, spot); p.pts = points(p.km); p.score += p.pts; } });
  host.phase = host.round + 1 >= host.set.rounds ? 'final' : 'result'; host.end = 0; publish();
}
function badPhoto() {   // host cannot load this photo: swap in a spare, if nobody has guessed yet
  if (host.phase !== 'round' || host.picks.length <= host.set.rounds || host.players.some(p => p.guess)) return false;
  host.picks[host.round] = host.picks.pop(); startRound(host.round); return true;
}
function openRoom(tries = 0) {
  homeMsg('Opening your room…');
  code = Array.from({ length: 5 }, () => LETTERS[rand(LETTERS.length)]).join('');
  const p = peer = new Peer(PREFIX + code); let ready = false;
  const slow = setTimeout(() => { if (!ready && p === peer) { quit('The free room service is not answering. Try again in a minute, or play on your own.'); } }, 15000);
  p.on('open', () => { if (p !== peer || ready) return; ready = true; clearTimeout(slow); homeMsg(''); newHost(false); publish(); });
  p.on('disconnected', () => { if (p === peer && !p.destroyed) setTimeout(() => { if (p === peer && !p.destroyed) p.reconnect(); }, 3000); });
  p.on('error', e => {
    if (p !== peer || ready) return; clearTimeout(slow); p.destroy();
    if (e.type === 'unavailable-id' && tries < 4) openRoom(tries + 1); else quit('Could not open a room. Check your internet and try again.');
  });
  p.on('connection', c => {
    let player = null;
    c.on('data', m => {
      if (!host || !m || typeof m !== 'object') return;
      if (m.t === 'hello' && !player) {
        const key = String(m.key).slice(0, 64); if (key === 'host') return;
        player = host.players.find(x => x.key === key);
        if (player) { const old = player.conn; player.conn = c; player.on = true; if (old && old !== c) old.close(); }
        else if (host.players.length >= MAX_PLAYERS) { c.send({ t: 'full' }); setTimeout(() => c.close(), 500); return; }
        else player = addPlayer(key, m.name, c);
        player.heard = Date.now(); publish();
      } else if (player && player.conn === c) {
        player.heard = Date.now();
        if (m.t === 'guess') takeGuess(player, m);
        if (m.t === 'cheer') cheer(player, m.n);
        if (m.t === 'ping') c.send({ t: 'pong' });
      }
    });
    c.on('close', () => { if (player && player.conn === c) drop(player); });
  });
}
function cheer(p, n) {   // only preset messages, and at most one every 1.5 seconds each
  const i = host.players.indexOf(p); if (!CHEERS[n] || i < 0 || Date.now() - (p.cheered || 0) < 1500) return;
  p.cheered = Date.now(); host.players.forEach(q => { if (q.conn?.open) q.conn.send({ t: 'cheer', from: i, n }); }); toast(i, n);
}
function toast(i, n) {
  const p = view?.players[i]; if (!p || !CHEERS[n]) return;
  $('toast').textContent = `${p.name}: ${CHEERS[n]}`; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 2500);
}
function drop(p) {
  if (!host || !p.on) return; p.on = false; p.conn = null;
  if (host.phase === 'lobby') { host.players.splice(host.players.indexOf(p), 1); publish(); } else checkDone();
}

/* ---------- guest ---------- */
function joinRoom(c) {
  code = c.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 5) return homeMsg('Room codes have 5 letters or numbers.');
  homeMsg('Joining ' + code + '…');
  let key; try { key = sessionStorage.getItem('pd-key') || crypto.randomUUID(); sessionStorage.setItem('pd-key', key); } catch { key = crypto.randomUUID(); }
  const p = peer = new Peer(); let ok = false;
  const fail = t => { if (p === peer) quit(t); };
  const slow = setTimeout(() => { if (!ok) fail('Could not reach that room. Check the code, or try a different Wi-Fi.'); }, 20000);
  p.on('error', e => { if (ok) return; clearTimeout(slow); fail(e.type === 'peer-unavailable' ? 'No open room has that code.' : 'Could not join. Check your internet and try again.'); });
  p.on('open', () => {
    if (link || p !== peer) return;
    link = p.connect(PREFIX + code, { reliable: true });
    link.on('open', () => link.send({ t: 'hello', key, name: cleanName($('name').value) }));
    link.on('data', m => {
      if (p !== peer || !m) return; lastHeard = Date.now();
      if (m.t === 'full') { clearTimeout(slow); fail('That room is full.'); }
      if (m.t === 'cheer') toast(m.from, m.n);
      if (m.t === 'view') { ok = true; clearTimeout(slow); homeMsg(''); me = m.me; show(m.v); }
    });
    link.on('close', () => { clearTimeout(slow); fail('The room closed. Join again if the host is still there.'); });
  });
}
setInterval(() => {
  const now = Date.now();
  if (link?.open) { link.send({ t: 'ping' }); if (view && now - lastHeard > 40000) quit('Lost the room. Use the code to join again.'); }
  if (host && !host.solo) host.players.slice().forEach(p => { if (p.conn && now - p.heard > 40000) { const c = p.conn; drop(p); c.close(); } });
}, 4000);

function quit(msg = '') {
  if (host) clearTimeout(host.timer);
  const p = peer, l = link; peer = link = host = view = null; shown = ''; deadline = 0; pano.token++; Walk.stop();
  l?.close(); p?.destroy();
  homeMsg(msg); screen('home');
}

/* ---------- screen ---------- */
const pano = new Pano($('pano'), yaw => { const l = view && LOCATIONS[view.loc]; const h = Walk.heading() ?? l?.h; $('compass').hidden = h == null; if (h != null) $('compass').firstElementChild.style.transform = `rotate(${-(yaw + h)}deg)`; Walk.turn(); });
Walk.attach(pano);
const tiles = m => Basemap(m);
const icon = color => { const d = document.createElement('div'); d.className = 'pin'; d.style.background = color; return L.divIcon({ html: d, className: '', iconSize: [26, 26], iconAnchor: [13, 31] }); };
const map = L.map('map', { worldCopyJump: true, minZoom: 1 }).setView([20, 0], 1); tiles(map);
const resMap = L.map('resMap', { minZoom: 1 }).setView([20, 0], 2); tiles(resMap);
const marks = L.layerGroup().addTo(resMap);
new ResizeObserver(() => map.invalidateSize()).observe($('map'));
let mark = null;
map.on('click', e => {
  if (sent || view?.phase !== 'round') return;
  const p = e.latlng.wrap(); myPin = { lat: Math.max(-90, Math.min(90, p.lat)), lng: p.lng };
  if (mark) mark.setLatLng(e.latlng); else mark = L.marker(e.latlng, { icon: icon(COLORS[me % COLORS.length]) }).addTo(map);
  play('pin'); drawGuess();
});
function drawGuess() {
  $('guess').disabled = sent || !myPin;
  $('guess').textContent = sent ? 'Waiting for others' : myPin ? 'Lock in guess' : 'Place your pin';
}
function lockIn() {
  if (sent || !myPin || view?.phase !== 'round') return;
  sent = true; play('lock'); drawGuess(); $('mapBox').classList.remove('open');
  const g = { t: 'guess', round: view.round, ...myPin };
  if (host) takeGuess(host.players[0], g); else link?.send(g);
}
function loadPhoto() {
  const loc = view.loc; Walk.stop(); Walk.clear(); $('loading').hidden = false; $('retry').hidden = true; $('loading').firstElementChild.textContent = 'Drifting down…';
  pano.load(LOCATIONS[loc].u).then(() => { $('loading').hidden = true; if (view?.loc === loc && view.phase === 'round' && view.set.look === 'free') Walk.begin(LOCATIONS[loc]); }).catch(e => {
    if (view?.loc !== loc || view.phase !== 'round') return;
    if (e.message !== 'no-webgl' && host && badPhoto()) return;
    $('loading').firstElementChild.textContent = e.message === 'no-webgl' ? 'This browser cannot show 360° photos. Try Chrome, Safari or Firefox.' : 'The photo did not load.';
    $('retry').hidden = false;
  });
}
function row(p, i, extra) {
  const li = document.createElement('li'), dot = document.createElement('i'), b = document.createElement('b'), s = document.createElement('span');
  dot.style.background = COLORS[i % COLORS.length]; b.textContent = p.name + (i === me && !view.solo ? ' (you)' : ''); s.textContent = extra; if (!p.on) li.className = 'off';
  li.append(dot, b, s); return li;
}
function show(v) {
  if (v.phase !== 'lobby' && !LOCATIONS[v.loc]) return quit('That room is on a different version. Refresh the page and join again.');
  view = v; deadline = v.phase === 'round' && v.left ? Date.now() + v.left : 0;
  const isHost = !!host;
  if (v.phase === 'lobby') {
    screen('lobby'); shown = ''; recap = [];
    $('lobbyTitle').textContent = v.solo ? 'Solo game' : isHost ? 'Your room' : 'You’re in';
    $('invite').hidden = v.solo; $('roomCode').textContent = code; $('settings').hidden = $('start').hidden = !isHost;
    $('lobbyPlayers').hidden = v.solo; $('lobbyPlayers').replaceChildren(...v.players.map((p, i) => row(p, i, i ? '' : 'Host')));
    $('lobbyMsg').textContent = isHost ? (v.solo ? '' : 'Keep this tab open: the room lives here.') : 'Waiting for the host to start.';
    return;
  }
  const id = [v.phase, v.round, v.loc].join();
  if (v.phase === 'round') {
    $('hudRound').textContent = `Round ${v.round + 1} of ${v.set.rounds}`;
    $('hudScore').textContent = `${v.players[me].score} pts`;
    $('hudDone').textContent = v.solo ? '' : `${v.players.filter(p => p.done).length}/${v.players.filter(p => p.on || p.done).length} guessed`;
    if (shown !== id) {
      shown = id; sent = v.players[me].done; myPin = null; mark?.remove(); mark = null; screen('game'); $('mapBox').classList.remove('open', 'large'); $('mapSize').textContent = 'Bigger map';
      map.invalidateSize(); map.setView([20, 0], 1); drawGuess(); $('compass').hidden = true; pano.frozen = v.set.look === 'still'; $('zoom').hidden = pano.frozen; lastTick = -1; if (v.round === 0) recap = []; loadPhoto(); tick();
    }
    return;
  }
  const spot = LOCATIONS[v.loc], final = v.phase === 'final', mine = v.players[me];
  screen('result'); Walk.stop();
  $('resTitle').textContent = spot.k;
  $('resSub').textContent = mine.guess ? `You were ${dist(mine.km)} away: +${mine.pts} points.` : 'You ran out of time: no points.';
  if (final) $('resSub').textContent += v.solo ? ` Final score: ${mine.score} of ${v.set.rounds * 1000}.` : ' Final scores:';
  const order = v.players.map((p, i) => [p, i]).sort((a, b) => b[0].score - a[0].score);
  $('resPlayers').replaceChildren(...order.map(([p, i]) => row(p, i, `+${p.pts || 0}  ·  ${p.score}`)));
  $('next').hidden = !isHost; $('next').textContent = final ? 'Play again' : 'Next round';
  $('resMsg').textContent = isHost ? '' : final ? 'Waiting for the host to start another game.' : 'Waiting for the host.';
  $('cheers').hidden = v.solo;
  const a = document.createElement('a'); a.href = spot.src; a.target = '_blank'; a.rel = 'noopener'; a.textContent = `Photo: ${spot.by}, ${spot.lic}`; $('credit').replaceChildren(a);
  const also = new Map(); Walk.credits().forEach(p => { if (p.src && !also.has(p.by + p.lic)) also.set(p.by + p.lic, p); });
  also.forEach(p => { if (p.by === spot.by && p.lic === spot.lic) return; const w = document.createElement('a'); w.href = p.src; w.target = '_blank'; w.rel = 'noopener'; w.textContent = `${p.by}, ${p.lic}`; $('credit').append(' · ', w); });
  if (shown === id) return; shown = id;
  recap[v.round] = { k: spot.k, pts: mine.pts || 0 }; $('best').textContent = ''; $('recap').hidden = !final;
  if (final) finish(v, mine); else play(mine.pts >= 800 ? 'good' : 'reveal');
  if (LOCATIONS[v.next]) { const i = new Image(); i.crossOrigin = 'anonymous'; i.src = LOCATIONS[v.next].u; }
  marks.clearLayers(); resMap.invalidateSize();
  const at = [spot.lat, spot.lng], all = [at];
  v.players.forEach((p, i) => {
    if (!p.guess) return;
    let g = p.guess.lng; if (g - spot.lng > 180) g -= 360; if (g - spot.lng < -180) g += 360;
    const q = [p.guess.lat, g], tip = document.createElement('span'); tip.textContent = p.name; all.push(q);
    L.polyline([at, q], { color: COLORS[i % COLORS.length], weight: 3, dashArray: '6 7' }).addTo(marks);
    L.marker(q, { icon: icon(COLORS[i % COLORS.length]) }).bindTooltip(tip).addTo(marks);
  });
  L.marker(at, { icon: L.divIcon({ className: 'truth', iconSize: [30, 30] }), zIndexOffset: 999 }).addTo(marks);
  resMap.fitBounds(L.latLngBounds(all), { padding: [50, 50], maxZoom: 9, animate: false });
}
function finish(v, mine) {
  $('recapList').replaceChildren(...recap.filter(Boolean).map(r => { const li = document.createElement('li'); li.textContent = `${r.k}: ${r.pts}`; return li; }));
  const key = `pd-best-${[v.set.area, v.set.rounds, v.set.time, v.set.look, v.set.rush].join('-')}`, old = +store(key) || 0, record = mine.score > old;
  if (record) store(key, String(mine.score));
  $('best').textContent = record ? 'New personal best for these settings!' : `Your best for these settings: ${old}`;
  const won = !v.solo && mine.score > 0 && mine.score === Math.max(...v.players.map(p => p.score));
  play(won || record ? 'win' : 'reveal'); if (won || record) try { window.confetti?.(2500); } catch {}
}
function tick() {
  const e = $('hudTime'); if (!deadline) { e.textContent = ''; return; }
  const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  e.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; e.classList.toggle('low', s <= 10);
  if (view?.phase === 'round' && !sent && s > 0 && s <= 10 && s !== lastTick) { lastTick = s; play('tick'); }
  if (s === 0) lockIn();
}
setInterval(tick, 250);

/* ---------- controls ---------- */
$('name').value = store('pd-name') || ''; $('name').onchange = () => store('pd-name', $('name').value);
const need = () => !peer;
$('create').onclick = () => { if (need()) openRoom(); };
$('solo').onclick = () => { if (need()) { homeMsg(''); newHost(true); publish(); } };
$('joinForm').onsubmit = e => { e.preventDefault(); if (need()) joinRoom($('code').value); };
$('start').onclick = startGame;
$('next').onclick = () => { if (view.phase === 'final') { host.phase = 'lobby'; host.players = host.players.filter(p => p.on); publish(); } else startRound(host.round + 1); };
const muteLabel = () => { const m = !!window.Sound?.muted; $('mute').textContent = m ? 'Sound off' : 'Sound on'; $('mute').setAttribute('aria-pressed', m); };
$('mute').onclick = () => { window.Sound?.toggle(); muteLabel(); }; muteLabel();
$('cheers').onclick = e => { const n = [...$('cheers').children].indexOf(e.target); if (n < 0) return; if (host) cheer(host.players[0], n); else link?.send({ t: 'cheer', n }); };
$('share').onclick = async () => {
  const got = recap.filter(Boolean), text = `I scored ${view.players[me].score} of ${view.set.rounds * 1000} on Pindrift (${got.map(r => r.pts).join(', ')}). ${location.origin + location.pathname}`;
  try { await navigator.clipboard.writeText(text); $('share').textContent = 'Copied'; setTimeout(() => { $('share').textContent = 'Copy my result'; }, 1500); } catch { prompt('Copy your result', text); }
};
$('guess').onclick = lockIn; $('retry').onclick = loadPhoto;
$('mapSize').onclick = () => { const b = $('mapBox'); if (b.classList.contains('open')) return b.classList.remove('open'); $('mapSize').textContent = b.classList.toggle('large') ? 'Smaller map' : 'Bigger map'; };
$('mapOpen').onclick = () => { $('mapBox').classList.add('open'); $('mapSize').textContent = 'Back to photo'; };
$('zoom').onclick = e => { const z = +e.target.dataset.z; if (z) pano.zoom(z); };
$('copy').onclick = async () => {
  const url = location.origin + location.pathname + '?room=' + code;
  try { await navigator.clipboard.writeText(url); $('copy').textContent = 'Copied'; setTimeout(() => { $('copy').textContent = 'Copy invite link'; }, 1500); } catch { prompt('Copy this link', url); }
};
document.querySelectorAll('.leave').forEach(b => { b.onclick = () => { if (!host || host.solo || host.players.length < 2 || confirm('Leaving closes the room for everyone. Leave?')) quit(); }; });
addEventListener('beforeunload', e => { if (host && !host.solo && host.players.length > 1) e.preventDefault(); });
const invited = new URLSearchParams(location.search).get('room');
if (invited) { $('code').value = invited.slice(0, 5).toUpperCase(); homeMsg('You’re invited. Add your name, then press Join.'); }
}
