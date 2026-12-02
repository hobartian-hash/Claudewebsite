// Screenshots of the slide-over panel: deal, contact, company, a field being edited, phone and dark.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const serve = require('./serve');
const OUT = path.join(__dirname, 'screenshots'); fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const { s, base } = await serve(); const b = await chromium.launch();
  const o = { timezoneId: 'Australia/Hobart', locale: 'en-AU' };
  const mk = async (opts) => { const c = await b.newContext({ ...o, ...opts }); const p = await c.newPage(); await p.clock.setFixedTime(new Date('2026-12-01T10:00:00+11:00')); return p; };
  const open = async (p, hash, sel) => { await p.goto(base + '#' + hash); await p.waitForSelector('.card,#contactList'); await p.evaluate(() => document.fonts.ready); if (sel) await p.click(sel); await p.waitForSelector('#sheet:not([hidden])'); await p.waitForTimeout(350); };
  const desk = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 };
  let p = await mk(desk);
  await open(p, 'pipeline', '.card:has-text("Website rebuild") .t'); await p.screenshot({ path: path.join(OUT, '14-deal-panel-desktop.png') });
  await p.click('#sheet [data-edit="deal.value"]'); await p.waitForTimeout(100); await p.screenshot({ path: path.join(OUT, '15-inline-edit-desktop.png') });
  await p.keyboard.press('Escape');
  await p.click('#sheet [data-act=open-contact]'); await p.waitForTimeout(350); await p.screenshot({ path: path.join(OUT, '16-contact-panel-desktop.png') });
  await p.click('#sheet .rec-id [data-act=open-company]'); await p.waitForTimeout(350); await p.screenshot({ path: path.join(OUT, '17-company-panel-desktop.png') });
  p = await mk({ ...desk, colorScheme: 'dark' });
  await open(p, 'pipeline', '.card:has-text("Annual report") .t'); await p.screenshot({ path: path.join(OUT, '18-deal-panel-dark.png') });
  p = await mk({ ...devices['iPhone 13'] });
  await open(p, 'pipeline', '.card:has-text("Website rebuild") .t'); await p.screenshot({ path: path.join(OUT, '19-deal-panel-phone.png') });
  await b.close(); s.close(); console.log('ok');
})();
