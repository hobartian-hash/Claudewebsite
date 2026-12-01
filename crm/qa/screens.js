// Screenshots of every page at desktop and phone width → crm/qa/screenshots/
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const OUT = path.join(__dirname, 'screenshots'); fs.mkdirSync(OUT, { recursive: true });
const serve = require('./serve');
const pages = [['1-pipeline', 'pipeline'], ['2-contacts', 'contacts'], ['3-contact', 'contact-c1'], ['4-followups', 'followups'], ['5-forecast', 'forecast'], ['6-data', 'data']];
(async () => {
  const { s: srv, base: URL } = await serve();
  const b = await chromium.launch();
  for (const [w, opts] of [['desktop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }], ['phone', { ...devices['iPhone 13'] }]]) {
    const c = await b.newContext({ ...opts, timezoneId: 'Australia/Hobart', locale: 'en-AU' });
    const p = await c.newPage(); await p.clock.setFixedTime(new Date('2026-12-01T10:00:00+11:00'));
    for (const [name, r] of pages) {
      await p.goto(URL + '#' + r); await p.evaluate(() => document.fonts.ready); await p.waitForFunction(h => document.getElementById('app').dataset.route === h, '#' + r);
      // The phone tab bar is position:fixed; in a stitched full-page image it would float mid-page,
      // so for the picture only, pin it to the end of the page where it sits on screen.
      const tag = w === 'phone' ? await p.addStyleTag({ content: '.top{position:static!important}body{position:relative}.nav{position:absolute!important;bottom:0}' }) : null;
      await p.screenshot({ path: path.join(OUT, `${name}-${w}.png`), fullPage: true });
      if (tag) await tag.evaluate(t => t.remove());
    }
    await p.goto(URL + '#pipeline'); await p.waitForSelector('.card');
    await p.locator('.card .t', { hasText: 'Website rebuild' }).click(); await p.waitForSelector('#dealDlg[open]');
    await p.screenshot({ path: path.join(OUT, `7-deal-dialog-${w}.png`) });
    await c.close();
  }
  await b.close(); srv.close(); console.log(fs.readdirSync(OUT).join('\n'));
})();
