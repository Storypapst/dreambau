// Readability contact sheet: one posed screenshot per zone, boss, correction; on three devices.
const { chromium, devices } = require('playwright'); const path = require('path'), fs = require('fs');
const FILE = 'file://' + (process.env.PAGE || path.join(__dirname, '..', 'index.html')); const OUT = path.join(__dirname, '..', 'runs', process.argv[2] || 'contact'); fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const [dn, dev] of [['iphone15', 'iPhone 15 landscape'], ['iphoneSE', 'iPhone SE (3rd gen) landscape'], ['ipad', 'iPad (gen 11) landscape']]) {
    const ctx = await b.newContext({ ...devices[dev] }); const p = await ctx.newPage(); p.on('pageerror', e => errs.push(dn + ': ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(dn + ': ' + m.text()); });
    await p.goto(FILE); await p.waitForFunction(() => window.__kitReady === true); await p.tap('#startBtn'); await p.waitForTimeout(1500);
    for (const z of [0, 1, 2]) { await p.evaluate(z => window.__kw.stage(z), z); await p.waitForTimeout(z === 1 ? 900 : 700); await p.screenshot({ path: path.join(OUT, dn + '-zone' + z + '.png') }); }
    // correction: tap the wrong letter of the staged word
    const s = await p.evaluate(() => window.__kw.snap()); const d = s.lt.find(l => l.dist);
    if (d) { await p.touchscreen.tap(s.rect.l + (d.x - s.camX) * s.K * s.S / s.DPR, s.rect.t + d.y * s.K * s.S / s.DPR); await p.waitForTimeout(2900); await p.screenshot({ path: path.join(OUT, dn + '-fix.png') }); }
    await p.goto(FILE); await p.waitForFunction(() => window.__kitReady === true); await p.tap('#bossBtn'); await p.waitForTimeout(5500); await p.screenshot({ path: path.join(OUT, dn + '-boss.png') });
    await ctx.close();
  }
  await b.close(); console.log('errors', errs);
})();
