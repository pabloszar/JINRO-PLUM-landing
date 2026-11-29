// Graba el prototipo 4: caminar con Oko, gestos y una pelea contra dos lobos con un bot que se defiende.
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2] || 'avances/video';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 960, height: 540 }, recordVideo: { dir: out, size: { width: 960, height: 540 } } });
  const p = await ctx.newPage();
  await p.goto('http://localhost:4173/prototipos/04-companero/');
  await p.waitForTimeout(2000);
  await p.keyboard.press('KeyH');
  await p.evaluate(() => { const c = window.__clan; c.clockN.t = 20; c.user.yaw = 200; });
  await p.keyboard.down('KeyW'); await p.waitForTimeout(3500); await p.keyboard.up('KeyW');
  await p.keyboard.press('Digit2'); await p.waitForTimeout(1800);
  await p.keyboard.press('Digit1'); await p.waitForTimeout(1800);
  await p.evaluate(() => { const c = window.__clan; c.clockN.t = 110; c.WP.next = 9999; c.callWolf(2); });
  // bot: lanza firme al último momento y estocada cuando el lobo queda expuesto
  await p.evaluate(() => { const c = window.__clan; setInterval(() => { const P = c.P; c.keys.KeyK = false; for (const w of c.wolves) { const d = Math.hypot(w.x - P.x, w.z - P.z); if (w.prey === P && ((w.state === 'agacha' && w.t > (w.tell ?? 0.6) - 0.2) || (w.state === 'salta' && P.bracing))) c.keys.KeyK = true; if (['recupera', 'aturdido'].includes(w.state) && d < 2.8) c.press.add('attack'); } }, 30); });
  await p.waitForTimeout(3500);
  await p.keyboard.press('Digit3');
  await p.waitForTimeout(16000);
  await ctx.close(); await b.close();
  console.log('video en', path.resolve(out));
})();
