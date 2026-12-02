// Screenshots of the pipeline: resting board, mid-drag, the Won moment, phone and dark.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const serve = require('./serve');
const OUT = path.join(__dirname, 'screenshots'); fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const { s, base } = await serve(); const b = await chromium.launch();
  const o = { timezoneId: 'Australia/Hobart', locale: 'en-AU' }, desk = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 };
  const mk = async (opts) => { const c = await b.newContext({ ...o, ...opts }); const p = await c.newPage(); await p.clock.setFixedTime(new Date('2026-12-01T10:00:00+11:00')); await p.goto(base + '#pipeline'); await p.waitForSelector('.card'); await p.evaluate(() => document.fonts.ready); return p; };
  let p = await mk(desk);
  await p.hover('.card:has-text("Annual report")'); await p.screenshot({ path: path.join(OUT, '1-pipeline-desktop.png') });
  const hb = await p.locator('.card:has-text("Brand refresh")').boundingBox(), tb = await p.locator('.col[data-stage=call]').boundingBox();
  await p.mouse.move(hb.x + 40, hb.y + 20); await p.mouse.down(); await p.mouse.move(tb.x + tb.width / 2 - 30, tb.y + 120, { steps: 10 });
  await p.screenshot({ path: path.join(OUT, '20-dragging-desktop.png') }); await p.mouse.up();
  const cb = await p.locator('.card:has-text("Content retainer")').boundingBox(), wb = await p.locator('.col[data-stage=won]').boundingBox();
  await p.mouse.move(cb.x + 40, cb.y + 20); await p.mouse.down(); await p.mouse.move(wb.x + wb.width / 2, wb.y + 80, { steps: 10 }); await p.mouse.up();
  await p.waitForTimeout(260); await p.screenshot({ path: path.join(OUT, '21-won-desktop.png') });
  p = await mk({ ...desk, colorScheme: 'dark' }); await p.screenshot({ path: path.join(OUT, '22-pipeline-dark.png') });
  p = await mk({ ...devices['iPhone 13'] }); await p.screenshot({ path: path.join(OUT, '1-pipeline-phone.png'), fullPage: false });
  await b.close(); s.close(); console.log('ok');
})();
