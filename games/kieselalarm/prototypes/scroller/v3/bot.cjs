// Wegwerf-Testbots für den Scroller (Querformat, Touch über CDP).
// node bot.cjs <round> [only=speller,ignorer,guesser] [boss]
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const FILE = 'file://' + (process.env.PAGE || path.join(__dirname, 'index.html'));
const ROUND = process.argv[2] || 'r0';
const ONLY = (process.argv.find(a => a.startsWith('only=')) || '').slice(5).split(',').filter(Boolean);
const OUT = path.join(__dirname, 'runs', ROUND); fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function play(kind, cap, opt = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext(opt.perf ? { ...devices['iPhone 15 landscape'] } : { ...devices['iPhone 13 landscape'], deviceScaleFactor: 2 });
  const page = await ctx.newPage(); const errors = [];
  if (opt.perf) await page.addInitScript(() => { window.__long = []; try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (window.__inPlay) window.__long.push([Math.round(e.duration), Math.round(e.startTime)]); }).observe({ type: 'longtask', buffered: false }); } catch (e) {} });
  let loadMs = null;
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  const cdp0 = opt.perf ? await ctx.newCDPSession(page) : null; if (cdp0) await cdp0.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const tLoad = Date.now(); await page.goto(FILE); await page.waitForFunction(() => window.__kitReady === true, null, { timeout: 20000 }); loadMs = Date.now() - tLoad; await page.waitForTimeout(300);
  const cdp = cdp0 || await ctx.newCDPSession(page);
  const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const tapXY = async (x, y) => { await T('touchStart', [{ x, y, id: 1 }]); await T('touchEnd', []); };
  const swipe = async (x0, y0, x1, y1) => { await T('touchStart', [{ x: x0, y: y0, id: 1 }]); for (let i = 1; i <= 4; i++) await T('touchMove', [{ x: x0 + (x1 - x0) * i / 4, y: y0 + (y1 - y0) * i / 4, id: 1 }]); await T('touchEnd', []); };
  const tapEl = async sel => { const b = await page.locator(sel).first().boundingBox().catch(() => null); if (!b) return false; await tapXY(b.x + b.width / 2, b.y + b.height / 2); return true; };
  const shots = {}; const shot = async (k, c = true) => { if (!opt.perf && c && !shots[k]) { shots[k] = 1; await page.screenshot({ path: path.join(OUT, kind + '-' + k + '.png') }); } };
  await tapEl('#startBtn');
  if (opt.perf) await page.evaluate(() => { window.__inPlay = true; window.__slow = {}; for (const n of ['beginWord', 'renderLock', 'say', 'pumpVoices', 'spawnLetters', 'startGame', 'unlock', 'decodeVoices', 'update', 'render', 'startPower', 'bossPlate', 'finishWord', 'wordRight', 'showFix', 'startBreather', 'restStep', 'killEnemy', 'splat', 'startBoss']) { const f = window[n]; if (typeof f !== 'function') continue; window[n] = function () { const t = performance.now(); const r = f.apply(this, arguments); const d = performance.now() - t; if (d > 12) { const o = window.__slow[n] = window.__slow[n] || []; if (o.length < 8) o.push(Math.round(d)); } return r; }; } });
  const ov = { checks: 0, bad: 0, min: 1 }; const chk = { textOnLetter: 0, bannerOverlap: 0, lettersInFix: 0, redMax: 0, redOver: 0, redSamples: 0, lastRed: 0 };
  const t0 = Date.now(); let decided = {}; let lastAct = 0, lastLetter = 0, wordSeen = {}; let s;
  while (Date.now() - t0 < cap * 1000) {
    s = await page.evaluate(() => window.__kw.snap());
    const cx = wx => s.rect.l + (wx - s.camX) * s.K * s.S / s.DPR, cy = wy => s.rect.t + wy * s.K * s.S / s.DPR;
    if (s.state === 'end') { await shot('win'); break; }
    if (s.state === 'won') { await shot('bossdeath'); await sleep(100); continue; }
    if (s.state === 'dead') { await shot('death'); await sleep(100); continue; }
    if (s.state === 'fix') {
      await shot('fix');
      await sleep(400);
      // retry: always correct (the player spells it again after seeing the right form)
      const btns = await page.$$eval('#fix .opt', bs => bs.map(b => { const r = b.getBoundingClientRect(); return { t: b.textContent, ok: b.dataset.ok, v: b.style.visibility, x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
      if (!btns.length) continue;
      await shot('fix2');
      if (s.fix && s.fix.k === 'q') { const b = btns.find(b => b.ok === '1'); if (b) await tapXY(b.x, b.y); }
      else { const pos = await page.evaluate(() => document.querySelectorAll('#fixLay span.ok').length); const need = s.fix.w[pos]; const b = btns.find(b => b.t === need && b.v !== 'hidden' && b.ok === undefined); if (b) await tapXY(b.x, b.y); }
      await sleep(250); continue;
    }
    if (s.state === 'rest') {
      await shot('rest-' + s.rest.phase);
      if (s.rest.phase === 'lay') { const w = s.rest.won[s.rest.i]; const tiles = await page.$$eval('#restTiles .tile', bs => bs.map(b => { const r = b.getBoundingClientRect(); return { t: b.textContent, used: b.classList.contains('used'), x: r.x + r.width / 2, y: r.y + r.height / 2 }; })); const need = w && w[s.rest.pos]; const b = tiles.find(t => t.t === need && !t.used); if (b) await tapXY(b.x, b.y); await sleep(350); }
      else if (s.rest.phase === 'clap') { await tapEl('#clapBtn'); await sleep(350); }
      else if (s.rest.phase === 'reward') { await sleep(600); await tapEl('#restGo'); }
      else await sleep(200);
      continue;
    }
    if (s.state !== 'run' && s.state !== 'boss') { await sleep(60); continue; }
    if (s.state === 'boss') await shot('boss', s.en.some(e => e.t === 'boss' && e.st !== 'enter'));
    if (s.en.length >= 5) await shot('action');
    if (s.cur && s.lt.length) await shot(s.cur.k === 'q' ? 'quick' : 'whole');
    { const L = s.lt; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const d = Math.hypot(L[i].x - L[j].x, L[i].y - L[j].y) * s.K, tile = 2 * 13 * s.K * Math.max(L[i].sz || 1, L[j].sz || 1) + 2; ov.checks++; if (d < tile - 0.5) { ov.bad++; ov.min = Math.min(ov.min, d / tile); if ((ov.ex = ov.ex || []).length < 5) ov.ex.push({ st: s.state, k: s.cur && s.cur.k, w: s.cur && s.cur.w, L: L.map(l => [l.ch, Math.round(l.x - s.camX), Math.round(l.y), l.sz]) }); } } }
    { const B = s.chk.boxes; for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const a = B[i], b = B[j]; if (a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]) { chk.bannerOverlap++; if ((chk.ex = chk.ex || []).length < 3) chk.ex.push(B); } } chk.lettersInFix = s.chk.lettersInFix; for (const a of s.chk.small) for (const b of s.chk.letters) if (a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]) chk.textOnLetter++; }
    if (Date.now() - chk.lastRed > 900) { chk.lastRed = Date.now(); const f = await page.evaluate(() => { const c = document.getElementById('cv'), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 110 && d[i] > d[i + 1] + 60 && d[i] > d[i + 2] + 60) n++; return n / (d.length / 4); }); chk.redMax = Math.max(chk.redMax, f); chk.redSamples++; if (f > 0.4) chk.redOver++; }
    const now = Date.now(), A = s.A;
    // ---- words
    if (s.cur && kind !== 'ignorer') {
      const key = s.cur.w + ':' + s.M.words + ':' + s.M.wrong + ':' + s.M.skipped;
      if (!wordSeen[key]) wordSeen[key] = now;
      if (decided[key] === undefined) decided[key] = kind === 'speller' ? true : Math.random() < 0.5;
      const vis = s.lt.filter(l => l.x > s.camX + 20 && l.x < s.camX + s.W - 20);
      if (now - wordSeen[key] > 700 && now - lastLetter > 300 && vis.length) {
        let pick = null;
        if (s.cur.k === 'q') pick = vis.find(l => decided[key] ? l.ok : !l.ok);
        else pick = decided[key] ? vis.find(l => l.ch === s.cur.next && !l.dist) : ((s.cur.pos >= 1 && vis.find(l => l.dist)) || vis.find(l => l.ch === s.cur.next && !l.dist));
        if (pick) { lastLetter = now; await tapXY(cx(pick.x), cy(pick.y)); await sleep(30); continue; }
      }
    }
    // ---- survive
    let jump = false, slide = false;
    for (const e of s.en) { const d = e.x - A.x; if (e.t === 'saw' && e.st === 'charge' && d > 0 && d < 75) jump = true; }
    for (const o of s.ob) { const d = o.x - A.x; if (o.k === 'cap' && d > 6 && d < 24) jump = true; if (o.k === 'wire' && d > 2 && d < 16) slide = true; }
    for (const w of s.sw) { const d = w.x - A.x; if (d > 0 && d < 45) jump = true; }
    for (const b of s.eb) { if (b.vy > 0 && Math.abs(b.x + b.vx * 0.15 - A.x) < 14 && b.y > A.y - 60) jump = true; }
    if (jump && !A.air) { await swipe(cx(A.x) - 60, cy(A.y - 10), cx(A.x) - 60, cy(A.y - 10) - 60); lastAct = now; continue; }
    if (slide && !A.air && A.slide <= 0) { await swipe(cx(A.x) - 60, cy(A.y - 60), cx(A.x) - 60, cy(A.y - 60) + 60); lastAct = now; continue; }
    const near = s.en.filter(e => e.t !== 'boss' && e.x - A.x > -4 && e.x - A.x < 55 && e.t !== 'fly').sort((a, b) => a.x - b.x)[0];
    if (near && now - lastAct > 240) { await swipe(cx(near.x - 26), cy(near.y - 8), cx(near.x + 20), cy(near.y - 8)); lastAct = now; continue; }
    if (now - lastAct > 260 && A.peb > 0) {
      const tgt = s.en.filter(e => e.x - A.x > 20 && e.x - A.x < 300 && e.st !== 'enter').sort((a, b) => (a.x - A.x) - (b.x - A.x))[0];
      if (tgt) { const ty = tgt.t === 'boss' ? s.GY - 40 : tgt.y - 8; const tooClose = s.lt.some(l => Math.hypot(l.x - tgt.x, l.y - ty) < 34); if (!tooClose) { await tapXY(cx(tgt.x), cy(ty)); lastAct = now; continue; } }
    }
    await sleep(40);
  }
  s = await page.evaluate(() => window.__kw.snap()); const fr = await page.evaluate(() => window.__kw.frames()); const longs = opt.perf ? await page.evaluate(() => ({ L: window.__long, ev: window.__ev || [], slow: window.__slow })) : null;
  await browser.close();
  const M = s.M;
  return { kind, state: s.state, result: M.result || (s.state === 'boss' ? 'boss not beaten' : s.state), time: +M.wall.toFixed(1), active: +M.t.toFixed(1), deathsBeforeBoss: M.deathsBeforeBoss, bossTTK: M.bossTTK ? +M.bossTTK.toFixed(1) : null, plates: s.plates, deaths: M.deaths, words: M.words, firstTry: M.firstTry, wrong: M.wrong, skipped: M.skipped, returns: M.returns, powers: M.powers, kills: M.kills, hits: M.dmg, hitBy: M.hitBy, breathers: M.breathers, frames: fr, loadMs, longTasks: longs, letterOverlap: ov, checks: { ...chk, redMax: +chk.redMax.toFixed(3) }, errors };
}
(async () => {
  if (process.argv.includes('perf')) { const r = await play('speller', 260, { perf: true }); fs.writeFileSync(path.join(OUT, 'perf.json'), JSON.stringify(r, null, 1)); console.log(JSON.stringify({ result: r.result, time: r.time, loadMs: r.loadMs, frames: r.frames, longTasks: r.longTasks, errors: r.errors })); return; }
  const bots = [['speller', 330], ['ignorer', 420], ['guesser', 420], ['guesser', 420]].filter(b => !ONLY.length || ONLY.includes(b[0]));
  const res = await Promise.all(bots.map(b => play(...b)));
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(res, null, 1));
  for (const r of res) console.log(JSON.stringify(r));
})();
