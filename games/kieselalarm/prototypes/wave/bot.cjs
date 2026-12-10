// Wegwerf-Testbot für den Wellen-Prototyp. Spielt per Touch-Events (CDP) im iPhone-Portrait.
// Aufruf: node bot.cjs <round-label> [only=name,name]
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');

const FILE = 'file://' + path.join(__dirname, 'index.html');
const ROUND = process.argv[2] || 'r0';
const ONLY = (process.argv.find(a => a.startsWith('only=')) || '').slice(5).split(',').filter(Boolean);
const OUT = path.join(__dirname, 'runs', ROUND);
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

function segDist(px, py, x0, y0, x1, y1) { const dx = x1 - x0, dy = y1 - y0; const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy))); return Math.hypot(px - (x0 + dx * t), py - (y0 + dy * t)); }

function decide(s, mem) {
  const p = s.p; let mx = 0, my = 0; let jump = false; const why = [];
  // orbit around arena centre
  const boss = s.en.find(e => e.t === 'boss' && e.st !== 'enter');
  const cx = boss ? boss.x : 180, cy = boss ? boss.y : 330, rx = p.x - cx, ry = p.y - cy, rl = Math.hypot(rx, ry) || 1;
  const R = boss ? 80 : 115; mx += (-ry / rl) * 0.8 * mem.orbitDir; my += (rx / rl) * 0.8 * mem.orbitDir;
  mx += (R - rl) / 50 * (rx / rl); my += (R - rl) / 50 * (ry / rl);
  // repulse threats
  for (const e of s.en) {
    const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
    const reach = e.t === 'boss' ? 75 : e.t === 'saw' ? 70 : 45;
    if (d < reach) { const w = (reach - d) / reach * (e.t === 'boss' ? 3 : e.t === 'saw' ? 2 : 1.2); mx += dx / d * w; my += dy / d * w; }
    if (e.t === 'saw' && e.st === 'charge') { const dot = (e.tx * dx + e.ty * dy) / d; if (d < 42 && dot > 0.6) { jump = true; why.push('saw'); } }
    if (e.t === 'saw' && e.st === 'rev' && d < 120) { const px = -e.ty, py = e.tx; const side = Math.sign(px * dx + py * dy) || 1; mx += px * side * 1.5; my += py * side * 1.5; }
    if (e.t === 'boss' && e.st === 'charge') { const dot = (e.tx * dx + e.ty * dy) / d; if (d < 50 && dot > 0.5) { jump = true; why.push('bosscharge'); } }
    if (e.t === 'boss' && e.st === 'chargeTell') { const px = -e.ty, py = e.tx; const side = Math.sign(px * dx + py * dy) || 1; mx += px * side * 2; my += py * side * 2; }
  }
  // dodge bullets
  for (const b of s.eb) {
    const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy); if (d > 55) continue;
    const v = Math.hypot(b.vx, b.vy) || 1; const toward = (b.vx * dx + b.vy * dy) / (v * (d || 1)); if (toward < 0.3) continue;
    const px = -b.vy / v, py = b.vx / v; const side = Math.sign(px * dx + py * dy) || 1; const w = (55 - d) / 55 * 2.2; mx += px * side * w; my += py * side * w;
  }
  // shockwaves
  for (const w of s.sw) { const d = Math.hypot(p.x - w.x, p.y - w.y); if (d > w.r && d - w.r < 13) { jump = true; why.push('shock'); } }
  // cans
  for (const c of s.cans) { if (Math.abs(c.y - p.y) < 9 && Math.sign(p.x - c.x) === Math.sign(c.vx) && Math.abs(p.x - c.x) < 34) { jump = true; why.push('can'); } }
  for (const t of s.tg) { if (t.k === 'can' && Math.abs(t.y - p.y) < 10) { my += (p.y < t.y ? -1 : 1) * 0.8; } if (t.k === 'acid' && Math.hypot(t.x - p.x, t.y - p.y) < 16) { const dx = p.x - t.x, dy = p.y - t.y, d = Math.hypot(dx, dy) || 1; mx += dx / d * 2; my += dy / d * 2; if (t.p > 0.75 && d < 11) { jump = true; why.push('acid'); } } }
  for (const h of s.hz) { const dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy) || 1; if (d < h.r + 12) { mx += dx / d * 1.5; my += dy / d * 1.5; } }
  // cracks ahead
  const ax = p.x + p.vx * 0.14, ay = p.y + p.vy * 0.14;
  for (const c of s.cracks) { if (segDist(ax, ay, c[0], c[1], c[2], c[3]) < 4) { jump = true; why.push('crack'); break; } }
  // walls
  if (p.x < 30) mx += 1.5; if (p.x > 330) mx -= 1.5; if (p.y < 40) my += 1.5; if (p.y > 600) my -= 1.5;
  const m = Math.hypot(mx, my) || 1; return { vx: mx / m, vy: my / m, jump, why };
}

async function runScenario(sc) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(FILE + '?' + (sc.query || ''));
  await page.waitForTimeout(400);
  const cdp = await ctx.newCDPSession(page);
  const vp = page.viewportSize();
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const tapSel = async sel => { const b = await page.locator(sel).first().boundingBox(); if (!b) return false; const x = b.x + b.width / 2, y = b.y + b.height / 2; await touch('touchStart', [{ x, y, id: 9 }]); await touch('touchEnd', []); return true; };
  if (sc.screens) await page.screenshot({ path: path.join(OUT, sc.name + '-title.png') });
  await tapSel(sc.boss ? '#bossBtn' : '#startBtn');
  const t0 = Date.now(); const mem = { orbitDir: 1, jumps: 0, jumpWhy: {}, lastJump: 0, shots: {} };
  let f1 = null; const O = { x: vp.width * 0.5, y: vp.height * 0.72 };
  let snap, lastState = '';
  const shot = async (key, cond) => { if (sc.screens && cond && !mem.shots[key]) { mem.shots[key] = 1; await page.screenshot({ path: path.join(OUT, sc.name + '-' + key + '.png') }); } };
  while (Date.now() - t0 < sc.cap * 1000) {
    snap = await page.evaluate(() => window.__kw.snap());
    if (snap.state !== lastState) { lastState = snap.state; }
    if (snap.state === 'upgrade') {
      if (f1) { await touch('touchEnd', []); f1 = null; }
      await page.waitForTimeout(300); await shot('upgrade', true);
      await tapSel('.card'); await page.waitForTimeout(250); continue;
    }
    if (snap.state === 'dying') { await shot('dying', true); }
    if (snap.state === 'dead' || snap.state === 'wonScreen') { await page.waitForTimeout(200); await shot(snap.state === 'dead' ? 'death' : 'win', true); break; }
    if (snap.state !== 'play') { await sleep(40); continue; }
    await shot('horde', snap.en.length >= (sc.hordeAt || 34));
    await shot('boss', snap.boss && snap.boss.st === 'open' && (snap.boss.phase === (sc.bossShotPhase || 1)));
    await shot('boss2', snap.boss && snap.boss.phase === 2 && snap.en.length > 4);
    if (sc.idle) { await sleep(60); continue; }
    if (Math.random() < 0.004) mem.orbitDir *= -1;
    const d = decide(snap, mem);
    const pos = { x: O.x + d.vx * 40, y: O.y + d.vy * 40, id: 1 };
    if (!f1) { f1 = { x: O.x, y: O.y, id: 1 }; await touch('touchStart', [f1]); }
    f1 = pos; await touch('touchMove', [f1]);
    if (d.jump && !snap.p.air && snap.p.jcd <= 0 && Date.now() - mem.lastJump > 250) {
      mem.lastJump = Date.now(); mem.jumps++; for (const w of d.why) mem.jumpWhy[w] = (mem.jumpWhy[w] || 0) + 1;
      if (sc.jumpVia === 'button') { await touch('touchEnd', []); await tapSel('#jumpBtn'); f1 = { x: O.x, y: O.y, id: 1 }; await touch('touchStart', [f1]); f1 = pos; await touch('touchMove', [f1]); }
      else { const f2 = { x: vp.width * 0.25, y: vp.height * 0.35, id: 2 }; await touch('touchStart', [f1, f2]); await sleep(25); await touch('touchEnd', []); f1 = { x: O.x, y: O.y, id: 1 }; await touch('touchStart', [f1]); f1 = pos; await touch('touchMove', [f1]); }
    }
    await sleep(30);
  }
  snap = await page.evaluate(() => window.__kw.snap());
  const frames = await page.evaluate(() => window.__kw.frames());
  await browser.close();
  const M = snap.M;
  return { name: sc.name, state: snap.state, wave: snap.wave + 1, runT: +M.runT.toFixed(1), damage: Math.round(M.damage), kills: M.kills, crumbs: M.crumbs, maxEnt: M.maxEnt, jumpsGame: M.jumps, botJumps: mem.jumps, jumpWhy: mem.jumpWhy, by: M.by, waves: M.waveStats, killedBy: M.killedBy || '', bossTTK: M.bossTTK ? +M.bossTTK.toFixed(1) : null, bossHpLeft: snap.boss ? Math.round(snap.boss.hp / snap.boss.max * 100) : null, bossPhase: snap.boss ? snap.boss.phase : null, weakShare: (M.weakDmg + M.shellDmg) ? Math.round(M.weakDmg / (M.weakDmg + M.shellDmg) * 100) : null, shellDmg: Math.round(M.shellDmg), weakDmg: Math.round(M.weakDmg), frames, errors };
}

const SCEN = [
  { name: 'survivalB', query: 'aim=B&jump=finger', cap: 300, screens: true, solo: true, hordeAt: 40 },
  { name: 'stress', query: 'stress=1&god=1&stats=1', cap: 20, screens: true, solo: true, hordeAt: 150 },
  { name: 'bossPeb', query: 'god=1&aim=A', boss: true, cap: 200, screens: true },
  { name: 'bossCrate', query: 'god=1&aim=A&crate=1', boss: true, cap: 200, screens: true, bossShotPhase: 2 },
  { name: 'bossB', query: 'god=1&aim=B', boss: true, cap: 120 },
  { name: 'aimA', query: 'aim=A&jump=button', jumpVia: 'button', cap: 150 },
  { name: 'aimC', query: 'aim=C&jump=both', cap: 150 },
  { name: 'idleDeath', query: 'aim=B', idle: true, cap: 90, screens: true },
];

(async () => {
  const list = SCEN.filter(s => !ONLY.length || ONLY.includes(s.name));
  const results = [];
  for (const sc of list.filter(s => s.solo)) { console.log('run', sc.name); results.push(await runScenario(sc)); }
  const par = list.filter(s => !s.solo);
  if (par.length) { console.log('parallel', par.map(s => s.name).join(',')); results.push(...await Promise.all(par.map(runScenario))); }
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
  for (const r of results) console.log(JSON.stringify({ ...r, waves: r.waves && r.waves.map(w => w && `${w.wave}:${w.t.toFixed(0)}s/${Math.round(w.damage)}dmg/${w.kills}k`) }));
})();
