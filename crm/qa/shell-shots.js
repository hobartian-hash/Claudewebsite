// Extra screenshots for the app shell: collapsed sidebar, dark mode, phone drawer, toast with Undo.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const serve = require('./serve');
const OUT = path.join(__dirname, 'screenshots'); fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const { s, base } = await serve(); const b = await chromium.launch();
  const ctxOpts = { timezoneId: 'Australia/Hobart', locale: 'en-AU' };
  const desk = async (extra = {}) => { const c = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, ...ctxOpts, ...extra }); const p = await c.newPage(); await p.clock.setFixedTime(new Date('2026-12-01T10:00:00+11:00')); return p; };
  const ready = async (p, h) => { await p.goto(base + '#' + h); await p.waitForFunction(x => document.getElementById('app').dataset.route === x, '#' + h); await p.evaluate(() => document.fonts.ready); };
  let p = await desk(); await ready(p, 'pipeline'); await p.click('#sbToggle'); await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(OUT, '8-collapsed-desktop.png') });
  p = await desk({ colorScheme: 'dark' }); await ready(p, 'contacts'); await p.screenshot({ path: path.join(OUT, '9-dark-desktop.png') });
  p = await desk(); await ready(p, 'followups'); await p.click('.fu:has-text("Mei Chen") [data-act=snooze]'); await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(OUT, '10-toast-desktop.png') });
  const c = await b.newContext({ ...devices['iPhone 13'], ...ctxOpts }); const m = await c.newPage(); await m.clock.setFixedTime(new Date('2026-12-01T10:00:00+11:00'));
  await ready(m, 'pipeline'); await m.tap('#menuBtn'); await m.waitForTimeout(300);
  await m.screenshot({ path: path.join(OUT, '11-drawer-phone.png') });
  await b.close(); s.close(); console.log('ok');
})();
