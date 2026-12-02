// QA suite for crm/index.html — 30 tests × (desktop, phone).
// Run:  node crm/qa/run.js            (all)
//       node crm/qa/run.js 4 5        (only those test numbers)
// Uses the Playwright already installed on the machine; adds no dependency.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = __dirname;
const NOW = '2026-12-01T10:00:00+11:00';           // Tuesday; week = Mon 30 Nov – Sun 6 Dec
const TZ = 'Australia/Hobart';
const ONLY = process.argv.slice(2).map(Number);

const serve = require('./serve');

// ---------- assertions ----------
class Fail extends Error {}
function ok(c, msg) { if (!c) throw new Fail(msg); }
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Fail(`${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }

function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\r') {}
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}

// ---------- helpers bound to a page ----------
function helpers(page, ctx, phone, base) {
  const H = {
    phone,
    // Wait until the app has drawn the screen for the current URL (render sets #app[data-route]).
    async rendered(prefix) { await page.waitForFunction(p => { const a = document.getElementById('app'); return a.dataset.route === (location.hash || '#pipeline') && (!p || location.hash.startsWith(p)); }, prefix); },
    async go(hash) { await page.goto(base + '#' + hash); await H.rendered('#' + hash); },
    async openNav() { if (phone) { await page.tap('#menuBtn'); await page.waitForFunction(() => document.documentElement.classList.contains('drawer-open')); await page.waitForTimeout(250); } },
    async panel() { await page.waitForSelector('#sheet:not([hidden]):not(.entering)'); await page.waitForTimeout(260); return page.locator('#sheet'); },   // let the 200ms slide-in finish
    async closePanel() { if (await page.isVisible('#sheet:not(.leaving)')) await H.tap('#sheetClose'); await page.waitForSelector('#sheet', { state: 'hidden' }); },
    async editField(key, value) { await H.tap(`#sheet [data-edit="${key}"]`); const i = page.locator('#sheet .field-input'); await i.fill(value); await i.press('Enter'); },
    async nav(name) { await H.closePanel(); await H.openNav(); await H.tap(`[data-nav="${name}"]`); await H.rendered('#' + name); },
    card(title) { return page.locator('.card', { has: page.locator('.t', { hasText: new RegExp('^' + title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }) }); },
    async colTitles(stage) { return page.$$eval(`.col[data-stage="${stage}"] .card .t`, els => els.map(e => e.textContent)); },
    async colTotal(stage) { return page.textContent(`.col[data-stage="${stage}"] .tot`); },
    async tap(sel) { const l = typeof sel === 'string' ? page.locator(sel).first() : sel; if (phone) await l.tap(); else await l.click(); },
    async fill(sel, v) { await page.fill(sel, v); },
    async confirm() { await page.waitForSelector('#askDlg[open]'); await H.tap('#askOk'); await page.waitForSelector('#askDlg:not([open])', { state: 'attached' }); },
    async toastText() { return page.textContent('#toast'); },
    async stored() { return page.evaluate(() => JSON.parse(localStorage.getItem('crm.v1'))); },
    async download(sel) {
      const [dl] = await Promise.all([page.waitForEvent('download'), H.tap(sel)]);
      const p = await dl.path(); return { name: dl.suggestedFilename(), text: fs.readFileSync(p, 'utf8'), path: p };
    },
    // Drag a card's handle to a point described by targetFn (returns viewport rect of drop target).
    async drag(title, targetSel, { offsetY = 30 } = {}) {
      const handle = H.card(title).locator('.handle');
      await handle.scrollIntoViewIfNeeded();
      const hb = await handle.boundingBox();
      const sx = hb.x + hb.width / 2, sy = hb.y + hb.height / 2;
      const rectOf = () => page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); const max = document.documentElement.scrollHeight - innerHeight; return { x: r.x, y: r.y, w: r.width, h: r.height, end: scrollY >= max - 1, start: scrollY <= 0 }; }, targetSel);
      const vh = page.viewportSize().height;
      if (!phone) {
        const r = await rectOf();
        await page.mouse.move(sx, sy); await page.mouse.down();
        await page.mouse.move(r.x + r.w / 2, r.y + Math.min(offsetY, r.h / 2), { steps: 12 });
        await page.mouse.up();
        return;
      }
      // Phone: real touch events through CDP, so the browser produces pointerType "touch".
      const cdp = await ctx.newCDPSession(page);
      const t = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
      let x = sx, y = sy;
      await t('touchStart', x, y);
      const navH = 0, safeTop = 70, bottom = vh - 30;   // no bottom bar since the redesign: hold near the screen edge to auto-scroll
      for (const t0 = Date.now(); Date.now() - t0 < 10000;) {   // hold for up to 10 s while the page edge-scrolls
        const r = await rectOf();
        const ty = r.y + Math.min(offsetY, r.h / 2), tx = r.x + r.w / 2;
        if ((ty > safeTop + 60 || r.start) && (ty < vh - 90 || r.end) && ty > 0 && ty < vh) {   // target on screen (or page can't scroll further): glide there and let go
          // re-aim after each move: the page may still be auto-scrolling from the edge
          for (let k = 0; k < 6; k++) {
            const q = await rectOf(), qx = q.x + q.w / 2, qy = q.y + Math.min(offsetY, q.h / 2);
            if (Math.abs(qy - y) < 2 && Math.abs(qx - x) < 2) break;
            x = qx; y = qy; await t('touchMove', x, y);
          }
          break;
        }
        // target off screen: hold the finger near the edge so the board auto-scrolls
        const ey = ty > y ? bottom : safeTop - 20;
        y = y + (ey - y) / 2; await t('touchMove', x, y);
      }
      if (process.env.DEBUG) console.log('drop at', Math.round(x), Math.round(y), await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return (e && (e.id || e.className)) + ' scrollY=' + scrollY + ' max=' + (document.documentElement.scrollHeight - innerHeight) + ' hint=' + JSON.stringify(document.getElementById('boardHint')?.getBoundingClientRect()); }, [x, y]));
      await t('touchEnd', x, y);
      await cdp.detach();
      // Chromium's touch emulation drops a tap that follows a synthetic drag within ~1s
      // (seen on the pre-redesign build too), so pause before the next tap.
      await page.waitForTimeout(2000);
    }
  };
  return H;
}

// ---------- the 30 tests ----------
const tests = [
  ['Pipeline loads with five stage columns in order', async ({ page, H }) => {
    await H.go('pipeline');
    eq(await page.$$eval('.col .nm', e => e.map(x => x.textContent)), ['Lead', 'Call', 'Proposal', 'Won', 'Lost'], 'column order');
    ok((await page.title()).startsWith('Pipeline'), 'page title');
  }],
  ['Sample data is seeded on first run (8 contacts, 10 deals)', async ({ H }) => {
    await H.go('pipeline');
    const s = await H.stored();
    eq([s.contacts.length, s.deals.length], [8, 10], 'stored counts');
  }],
  ['Column counts, column totals and Open/Weighted summary are correct', async ({ page, H }) => {
    await H.go('pipeline');
    const counts = await page.$$eval('.col .ct', e => e.map(x => x.textContent));
    eq(counts, ['3', '2', '2', '2', '1'], 'counts');
    const tots = await page.$$eval('.col .tot', e => e.map(x => x.textContent));
    eq(tots, ['$14,400', '$9,000', '$15,600', '$16,500', '$1,800'], 'totals');
    eq(await page.textContent('[data-k=open]'), '$39,000', 'open');
    eq(await page.textContent('[data-k=weighted]'), '$13,500', 'weighted');
  }],
  ['Drag a deal from Lead to Call (mouse on desktop, touch on phone)', async ({ page, H }) => {
    await H.go('pipeline');
    await H.drag('Brand refresh', '.col[data-stage="call"]');
    ok((await H.colTitles('call')).includes('Brand refresh'), 'card is in Call');
    ok(!(await H.colTitles('lead')).includes('Brand refresh'), 'card left Lead');
    eq(await page.textContent('[data-k=weighted]'), '$15,100', 'weighted recalculated');
    eq((await H.stored()).deals.find(d => d.title === 'Brand refresh').stage, 'call', 'saved stage');
  }],
  ['Drag a deal to Won updates the board and the forecast', async ({ page, H }) => {
    await H.go('pipeline');
    await H.drag('Website rebuild', '.col[data-stage="won"]');
    eq(await H.colTotal('won'), '$28,500', 'won column total');
    await H.nav('forecast');
    eq(await page.textContent('#kWon'), '$28,500', 'forecast won');
    eq(await page.textContent('#kWeighted'), '$6,300', 'forecast weighted');
    eq(await page.textContent('#kRate'), '75%', 'win rate');
  }],
  ['Dropping a card outside any column changes nothing', async ({ page, H }) => {
    await H.go('pipeline');
    await H.drag('Annual report', '#boardHint', { offsetY: 5 });
    ok((await H.colTitles('call')).includes('Annual report'), 'still in Call');
    eq(await page.locator('.drag-ghost').count(), 0, 'drag ghost cleaned up');
    eq(await page.locator('.card.dragging').count(), 0, 'no card left faded');
    eq(await page.locator('#dealDlg[open]').count(), 0, 'drag did not also open the dialog');
  }],
  ['A stage change survives a page reload', async ({ page, H }) => {
    await H.go('pipeline');
    await H.drag('Event microsite', '.col[data-stage="proposal"]');
    await page.reload(); await page.waitForSelector('.board');
    ok((await H.colTitles('proposal')).includes('Event microsite'), 'still in Proposal after reload');
  }],
  ['Clicking/tapping a card opens its details panel; editing the value in place updates the column', async ({ page, H }) => {
    await H.go('pipeline');
    await H.tap(H.card('Annual report').locator('.t'));
    await H.panel();
    eq(await page.textContent('#sheetTitle'), 'Annual report', 'panel title');
    eq((await page.textContent('#sheet [data-edit="deal.value"]')).trim(), '$6,500', 'value');
    eq(await page.textContent('#sheet .seg .on'), 'Call', 'stage');
    ok((await page.textContent('#sheet [data-edit="deal.contactId"]')).includes('Grace Thompson'), 'contact');
    eq(await page.locator('#dealDlg[open]').count(), 0, 'no edit form');
    await H.editField('deal.value', '10000');
    eq(await H.colTotal('call'), '$12,500', 'call total');
    eq((await page.textContent('#sheet [data-edit="deal.value"]')).trim(), '$10,000', 'panel shows new value');
  }],
  ['"+ Deal" creates a deal in the chosen stage, linked to its contact', async ({ page, H }) => {
    await H.go('pipeline');
    await H.tap('[data-act=new-deal]');
    await page.fill('#d-title', 'Logo design');
    await page.selectOption('#d-contact', 'c6');
    await page.fill('#d-value', '3000');
    await page.selectOption('#d-stage', 'proposal');
    await page.fill('#d-close', '2026-12-20');
    await H.tap('#dealForm button[type=submit]');
    ok((await H.colTitles('proposal')).includes('Logo design'), 'in Proposal');
    eq(await page.textContent('.col[data-stage="proposal"] .ct'), '3', 'proposal count');
    await H.go('contact-c6'); await H.panel();
    ok((await page.textContent('#sheetBody')).includes('Logo design'), 'listed in Liam’s panel');
  }],
  ['Deal form rejects an empty name and a negative value', async ({ page, H }) => {
    await H.go('pipeline');
    await H.tap('[data-act=new-deal]');
    await H.tap('#dealForm button[type=submit]');
    eq(await page.textContent('#dealErr'), 'Give the deal a name.', 'empty name message');
    await page.fill('#d-title', 'Bad deal'); await page.fill('#d-value', '-5');
    await H.tap('#dealForm button[type=submit]');
    ok((await page.textContent('#dealErr')).startsWith('Value must be'), 'negative value message');
    ok(await page.locator('#dealDlg[open]').count() === 1, 'dialog stays open');
    eq((await H.stored()).deals.length, 10, 'nothing saved');
  }],
  ['Deleting a deal removes it straight away', async ({ page, H }) => {
    await H.go('pipeline');
    await H.tap(H.card('Tour brochure').locator('.t')); await H.panel();
    await H.tap('#sheet [data-act=delete-deal]');
    await page.waitForSelector('#sheet', { state: 'hidden' });
    eq(await H.colTitles('lost'), [], 'lost column empty');
    ok((await page.textContent('.col[data-stage="lost"]')).includes('Drop a deal here'), 'empty-column hint');
    eq((await H.stored()).deals.length, 9, 'stored count');
  }],
  ['Contacts list is alphabetical; search filters it and says when nothing matches', async ({ page, H }) => {
    await H.go('pipeline'); await H.nav('contacts');
    const names = await page.$$eval('#contactList tbody .nm', e => e.map(x => x.textContent));
    eq(names.length, 8, 'row count');
    eq(names, [...names].sort((a, b) => a.localeCompare(b)), 'alphabetical');
    await page.fill('#search', 'fern');
    eq(await page.$$eval('#contactList tbody tr:not([hidden]) .nm', e => e.map(x => x.textContent)), ['Priya Natarajan'], 'search by company');
    await page.fill('#search', 'zzz');
    ok(await page.isVisible('#noMatch'), 'no-match message');
    await page.fill('#search', '');
    eq(await page.locator('#contactList tbody tr:not([hidden])').count(), 8, 'cleared');
  }],
  ['Adding a contact opens them in the panel', async ({ page, H }) => {
    await H.go('contacts');
    await H.tap('[data-act=new-contact]');
    await page.fill('#c-name', 'Ava Kowalski'); await page.fill('#c-company', 'Kowalski Joinery'); await page.fill('#c-email', 'ava@example.com');
    await H.tap('#contactForm button[type=submit]');
    await H.panel();
    eq(await page.textContent('#sheetTitle'), 'Ava Kowalski', 'panel title');
    eq((await H.stored()).contacts.length, 9, 'stored');
  }],
  ['Contact form requires a name and rejects a malformed email', async ({ page, H }) => {
    await H.go('contacts');
    await H.tap('[data-act=new-contact]');
    await H.tap('#contactForm button[type=submit]');
    eq(await page.textContent('#contactErr'), 'A name is required.', 'name message');
    await page.fill('#c-name', 'Nobody'); await page.fill('#c-email', 'not-an-email');
    await H.tap('#contactForm button[type=submit]');
    ok((await page.textContent('#contactErr')).includes('email'), 'email message');
    eq((await H.stored()).contacts.length, 8, 'nothing saved');
  }],
  ['Editing a contact’s details in place saves and persists', async ({ page, H }) => {
    await H.go('contact-c1'); await H.panel();
    await H.editField('contact.phone', '0411 222 333');
    await H.editField('contact.company', 'Harbourline Studio Pty Ltd');
    await page.reload(); await H.panel();
    ok((await page.textContent('#sheet [data-edit="contact.phone"]')).includes('0411 222 333'), 'new phone after reload');
    ok((await page.textContent('#sheet .rec-id')).includes('Harbourline Studio Pty Ltd'), 'new company after reload');
    eq(await page.getAttribute('#sheet a[href^="tel:"]', 'href'), 'tel:0411222333', 'tap-to-call button');
  }],
  ['Contact page shows details, their deals and notes newest first', async ({ page, H }) => {
    await H.go('contact-c1'); await H.panel();
    eq(await page.textContent('#sheetTitle'), 'Sarah Mitchell', 'name');
    eq(await page.getAttribute('#sheet a[href^="mailto:"]', 'href'), 'mailto:sarah@example.com', 'email button');
    const deals = await page.$$eval('.deal-row', e => e.map(x => x.textContent));
    ok(deals.length === 2 && deals.some(d => d.includes('Website rebuild')) && deals.some(d => d.includes('SEO audit')), 'both deals');
    const notes = await page.$$eval('.note .txt', e => e.map(x => x.textContent));
    ok(notes[0].startsWith('Liked the first draft') && notes[1].startsWith('Intro call'), 'newest first');
    eq(await page.inputValue('#ns-text'), 'Send revised proposal', 'next step shown');
  }],
  ['Adding a note persists after reload; deleting it removes it', async ({ page, H }) => {
    await H.go('contact-c1');
    await page.fill('#note-text', 'Called — she’ll decide by Friday.');
    await H.tap('#noteForm button[type=submit]');
    eq(await page.textContent('.note .txt'), 'Called — she’ll decide by Friday.', 'new note on top');
    await page.reload(); await H.panel(); await page.waitForSelector('#sheet .note');
    eq(await page.textContent('.note .txt'), 'Called — she’ll decide by Friday.', 'survives reload');
    await H.tap('.note [data-act=delete-note]');
    eq(await page.locator('.note').count(), 2, 'deleted');
  }],
  ['Setting a next step with a due date puts it in this week’s follow-ups', async ({ page, H }) => {
    await H.go('contact-c6');
    await page.fill('#ns-text', 'Send quote'); await page.fill('#ns-due', '2026-12-03');
    await H.tap('#nextForm button[type=submit]');
    await H.nav('followups');
    ok((await page.textContent('#thisweek')).includes('Liam Walsh'), 'Liam in this week');
    eq(await page.textContent('#fuBadge'), '6', 'nav badge');
  }],
  ['A next step can’t be saved without a due date', async ({ page, H }) => {
    await H.go('contact-c6');
    await page.fill('#ns-text', 'Send quote');
    await H.tap('#nextForm button[type=submit]');
    ok((await page.textContent('#nextErr')).includes('due date'), 'message');
    eq((await H.stored()).contacts.find(c => c.id === 'c6').nextStep, '', 'not saved');
  }],
  ['Follow-ups: overdue and due-this-week (Mon–Sun) are right; later ones excluded', async ({ page, H }) => {
    await H.go('followups');
    ok((await page.textContent('#pageMeta')).includes('30 Nov – 6 Dec'), 'week label');
    eq(await page.$$eval('#overdue .who', e => e.map(x => x.textContent)), ["James O'Brien"], 'overdue');
    eq(await page.$$eval('#thisweek .who', e => e.map(x => x.textContent)), ['Grace Thompson', 'Sarah Mitchell', 'Priya Natarajan', 'Mei Chen'], 'this week, by date');
    ok(!(await page.textContent('#app')).includes('Tom Fletcher'), 'Tom (11 Dec) not shown');
    ok((await page.textContent('#thisweek')).includes('Today'), 'today tag');
    eq(await page.textContent('#fuBadge'), '5', 'badge');
  }],
  ['"Done" clears the follow-up, logs it as a note and lowers the badge', async ({ page, H }) => {
    await H.go('followups');
    await H.tap(page.locator('#thisweek .fu', { hasText: 'Grace Thompson' }).locator('[data-act=done-step]'));
    eq(await page.locator('#thisweek .fu').count(), 3, 'one fewer');
    eq(await page.textContent('#fuBadge'), '4', 'badge');
    await H.go('contact-c7'); await H.panel();
    eq(await page.textContent('.note .txt'), 'Done: Send case study', 'logged');
    eq(await page.inputValue('#ns-text'), '', 'step cleared');
  }],
  ['"+1 week" moves a follow-up out of this week (overdue ones from today)', async ({ page, H }) => {
    await H.go('followups');
    await H.tap(page.locator('.fu', { hasText: 'Mei Chen' }).locator('[data-act=snooze]'));
    await H.tap(page.locator('.fu', { hasText: "James O'Brien" }).locator('[data-act=snooze]'));
    const s = await H.stored();
    eq(s.contacts.find(c => c.id === 'c5').nextStepDue, '2026-12-12', 'Mei +7 from her date');
    eq(s.contacts.find(c => c.id === 'c2').nextStepDue, '2026-12-08', 'James +7 from today');
    eq(await page.locator('#overdue .fu').count(), 0, 'overdue empty');
    eq(await page.locator('#thisweek .fu').count(), 3, 'this week');
  }],
  ['Forecast KPIs: open, weighted, won and win rate', async ({ page, H }) => {
    await H.go('forecast');
    eq(await page.textContent('#kOpen'), '$39,000', 'open');
    eq(await page.textContent('#kWeighted'), '$13,500', 'weighted');
    eq(await page.textContent('#kWon'), '$16,500', 'won');
    eq(await page.textContent('#kRate'), '67%', 'win rate');
  }],
  ['Forecast by-stage and by-month tables reconcile to the weighted total', async ({ page, H }) => {
    await H.go('forecast');
    const st = await page.$$eval('#byStage tbody tr', r => r.map(x => [...x.cells].map(c => c.textContent)));
    eq(st, [['Lead', '3', '$14,400', '10%', '$1,440'], ['Call', '2', '$9,000', '30%', '$2,700'], ['Proposal', '2', '$15,600', '60%', '$9,360']], 'by stage');
    eq(await page.textContent('#byStage tfoot td:last-child'), '$13,500', 'stage total');
    const mo = await page.$$eval('#byMonth tr', r => r.map(x => [x.cells[0].textContent, x.cells[2].textContent]));
    eq(mo[0], ['Dec 2026', '$12,060'], 'December');
    eq(mo[1], ['Jan 2027', '$1,220'], 'January');
    eq(mo[mo.length - 1], ['No close date', '$220'], 'undated');
    const sum = mo.reduce((n, r) => n + Number(r[1].replace(/[$,]/g, '')), 0);
    eq(sum, 13500, 'months sum to weighted');
  }],
  ['Deals CSV: header, every deal, correct values, quoting and formula guard', async ({ page, H }) => {
    await H.go('pipeline');
    await H.tap('[data-act=new-deal]');
    await page.fill('#d-title', '=SUM(A1), "big" one'); await page.fill('#d-value', '500');
    await H.tap('#dealForm button[type=submit]');
    await H.go('data');
    const f = await H.download('[data-act=export-deals]');
    eq(f.name, 'crm-deals-2026-12-01.csv', 'filename');
    const rows = parseCSV(f.text);
    eq(rows[0], ['Deal', 'Contact', 'Company', 'Stage', 'Value (AUD)', 'Chance', 'Weighted (AUD)', 'Expected close', 'Last updated'], 'header');
    eq(rows.length, 12, 'header + 11 deals');
    const wr = rows.find(r => r[0] === 'Website rebuild');
    eq(wr.slice(0, 7), ['Website rebuild', 'Sarah Mitchell', 'Harbourline Studio', 'Proposal', '12000', '60%', '7200'], 'row values');
    ok(rows.some(r => r[0] === `'=SUM(A1), "big" one`), 'comma/quotes escaped and formula neutralised');
    ok(rows.every(r => r.length === 9), 'every row has 9 columns');
  }],
  ['Contacts CSV: every contact with next step, open value and latest note', async ({ H }) => {
    await H.go('data');
    const f = await H.download('[data-act=export-contacts]');
    const rows = parseCSV(f.text);
    eq(rows.length, 9, 'header + 8');
    const s = rows.find(r => r[0] === 'Sarah Mitchell');
    eq([s[4], s[5], s[6], s[7]], ['Send revised proposal', '2026-12-02', '12000', '2'], 'Sarah');
    ok(s[8].startsWith('Liked the first draft'), 'latest note');
    ok(rows.some(r => r[0] === "James O'Brien"), 'apostrophe intact');
  }],
  ['Backup → delete everything → restore brings all data back', async ({ page, H }) => {
    await H.go('data');
    const b = await H.download('[data-act=backup]');
    await H.tap('[data-act=wipe]'); await H.confirm();
    eq(((await H.stored()).deals || []).length, 0, 'wiped');
    await H.nav('pipeline');
    eq(await page.locator('.card').count(), 0, 'board empty');
    await H.nav('data');
    await page.setInputFiles('#restore', b.path); await H.confirm();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('crm.v1')).deals.length === 10);
    await H.nav('pipeline');
    eq(await page.locator('.card').count(), 10, 'restored');
  }],
  ['Deleting a contact keeps their deals, unlinked', async ({ page, H }) => {
    await H.go('contact-c2'); await H.panel();
    await H.tap('#sheet [data-act=delete-contact]');
    await H.rendered('#contacts');
    eq(await page.locator('#contactList tbody tr').count(), 7, 'contact gone');
    await H.nav('pipeline');
    ok((await H.card('Newsletter sponsorship').textContent()).includes('No contact'), 'deal kept, unlinked');
  }],
  ['HTML typed into a name is shown as text, never run', async ({ page, H }) => {
    await H.go('contacts');
    await H.tap('[data-act=new-contact]');
    await page.fill('#c-name', '<img src=x onerror="window.__xss=1">Bob');
    await H.tap('#contactForm button[type=submit]');
    await H.panel();
    ok((await page.textContent('#sheetTitle')).startsWith('<img'), 'literal text in panel title');
    eq(await page.locator('#sheetBody img').count(), 0, 'nothing injected in the panel');
    await H.nav('contacts');
    eq(await page.evaluate(() => window.__xss), undefined, 'script did not run');
    eq(await page.locator('#app img').count(), 0, 'no element injected');
  }],
  ['Every page fits the screen with no sideways scroll; menu always reachable; bad link handled', async ({ page, H }) => {
    const vw = page.viewportSize().width, vh = page.viewportSize().height;
    for (const r of ['pipeline', 'contacts', 'contact-c1', 'followups', 'forecast', 'data', 'contact-nope']) {
      await H.go(r);
      if (r.startsWith('contact-')) {
        await H.panel();
        const sb = await page.locator('#sheet').boundingBox();
        ok(sb.x >= 0 && sb.x + sb.width <= vw + 1, `${r}: panel fits the screen`);
        if (r === 'contact-nope') eq(await page.textContent('#sheetTitle'), 'Contact not found', 'unknown contact');
        await H.closePanel();
      }
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      ok(sw <= vw, `${r}: page is ${sw}px wide in a ${vw}px screen`);
      await H.openNav();
      for (const n of ['pipeline', 'contacts', 'followups', 'forecast', 'data']) {
        const b = await page.locator(`[data-nav="${n}"]`).boundingBox();
        ok(b && b.x >= 0 && b.x + b.width <= vw && b.y >= 0 && b.y + b.height <= vh, `${r}: nav "${n}" on screen`);
        if (H.phone) ok(b.height >= 40, `${r}: nav "${n}" tap target ${Math.round(b.height)}px tall`);
      }
      if (H.phone) { await page.keyboard.press('Escape'); await page.waitForTimeout(250); }
    }
    ok(await page.isVisible('#menuBtn') === H.phone, 'menu button only on phone');
  }],

  ['Undo after deleting a deal brings it back', async ({ page, H }) => {
    await H.go('pipeline');
    await H.tap(H.card('Tour brochure').locator('.t')); await H.panel();
    await H.tap('#sheet [data-act=delete-deal]');
    eq(await H.colTitles('lost'), [], 'deleted');
    const t = page.locator('.toast', { hasText: 'Deleted “Tour brochure”' });
    ok(await t.isVisible(), 'toast with the deal name');
    await H.tap(t.locator('.undo'));
    eq(await H.colTitles('lost'), ['Tour brochure'], 'restored on the board');
    eq((await H.stored()).deals.length, 10, 'restored in storage');
  }],
  ['Undo after dragging a deal puts it back in its old stage', async ({ page, H }) => {
    await H.go('pipeline');
    await H.drag('Brand refresh', '.col[data-stage="call"]');
    ok((await H.colTitles('call')).includes('Brand refresh'), 'moved');
    await H.tap(page.locator('.toast', { hasText: 'Brand refresh' }).locator('.undo'));
    ok((await H.colTitles('lead')).includes('Brand refresh'), 'back in Lead');
    eq(await page.textContent('[data-k=weighted]'), '$13,500', 'totals back');
  }],
  ['Toasts sit bottom-right (bottom on phone) and dismiss themselves', async ({ page, H }) => {
    await H.go('followups');
    await H.tap(page.locator('.fu', { hasText: 'Mei Chen' }).locator('[data-act=snooze]'));
    const b = await page.locator('.toast').first().boundingBox(), vw = page.viewportSize().width, vh = page.viewportSize().height;
    ok(b.y + b.height > vh - 120, 'near the bottom');
    if (!H.phone) ok(b.x + b.width > vw - 60 && b.x > vw / 2, 'on the right');
    else ok(b.x >= 0 && b.x + b.width <= vw, 'fits the phone');
    await page.clock.runFor(8000).catch(() => {});
    await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 10000 });
  }],
  ['Sidebar collapses and remembers it (desktop); menu drawer opens and closes (phone)', async ({ page, H }) => {
    await H.go('pipeline');
    if (!H.phone) {
      const w0 = (await page.locator('#sidebar').boundingBox()).width;
      await H.tap('#sbToggle'); await page.waitForTimeout(300);
      const w1 = (await page.locator('#sidebar').boundingBox()).width;
      ok(w0 > 200 && w1 < 70, `width ${w0} → ${w1}`);
      await page.reload(); await H.rendered('#pipeline'); await page.waitForTimeout(250);
      ok((await page.locator('#sidebar').boundingBox()).width < 70, 'still collapsed after reload');
      await page.keyboard.press('['); await page.waitForTimeout(300);
      ok((await page.locator('#sidebar').boundingBox()).width > 200, '[ expands it');
      ok(await page.isVisible('[data-nav=forecast]'), 'nav still visible');
    } else {
      ok((await page.locator('#sidebar').boundingBox()).x < -100, 'drawer hidden at rest');
      await H.openNav();
      eq(Math.round((await page.locator('#sidebar').boundingBox()).x), 0, 'drawer open');
      await H.tap('[data-nav=forecast]'); await H.rendered('#forecast'); await page.waitForTimeout(250);
      ok((await page.locator('#sidebar').boundingBox()).x < -100, 'closes after choosing a page');
    }
  }],
  ['Text meets WCAG AA contrast in light and dark, and focus is visible', async ({ page, H }) => {
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.waitForTimeout(250);   // let colour transitions finish
      for (const r of ['pipeline', 'contacts', 'forecast', 'contact-c1']) {
        await H.go(r); await page.waitForTimeout(r.startsWith('contact-') ? 450 : 250);
        const bad = await page.evaluate(() => {
          const lum = c => { const m = c.match(/[\d.]+/g).map(Number); const unit = c.startsWith('color('); const [r, g, b] = m.slice(0, 3).map(v => { v = unit ? v : v / 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
          const bgOf = el => { while (el) { const c = getComputedStyle(el).backgroundColor; const a = c.match(/[\d.]+/g); if (a && (a.length < 4 || +a[3] > .5)) return c; el = el.parentElement; } return getComputedStyle(document.body).backgroundColor; };
          const out = [];
          for (const el of document.querySelectorAll('body *')) {
            if (!el.childNodes.length || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
            if (el.closest('[hidden],.sr-only,.drag-ghost,input,textarea,select,option,.kbd,.empty-col')) continue;
            const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
            const st = getComputedStyle(el); if (st.visibility === 'hidden' || +st.opacity < .5) continue;
            const a = lum(st.color), b = lum(bgOf(el)), ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
            if (ratio < 4.5) out.push(`${el.tagName.toLowerCase()}.${el.className} "${el.textContent.trim().slice(0, 24)}" ${ratio.toFixed(2)}`);
          }
          return out;
        });
        eq(bad, [], `${scheme} ${r}: low-contrast text`);
      }
    }
    await page.emulateMedia({ colorScheme: 'light' });
    await H.go('pipeline');
    if (!H.phone) {
      await page.keyboard.press('Tab');
      const ring = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2; });
      ok(ring, 'first Tab stop shows a focus ring');
    }
  }],

  ['Contacts table: initials avatar beside every name, open value, last activity; row opens the contact panel', async ({ page, H }) => {
    await H.go('contacts');
    const rows = page.locator('#contactList tbody tr');
    eq(await rows.count(), 8, 'rows');
    eq(await page.locator('#contactList tbody .who .av').count(), 8, 'an avatar per row');
    const sarah = rows.filter({ hasText: 'Sarah Mitchell' });
    eq(await sarah.locator('.av').textContent(), 'SM', 'initials');
    eq((await sarah.locator('.c-val').textContent()).trim(), '$12,000', 'open value');
    if (!H.phone) eq((await sarah.locator('.c-act').textContent()).trim(), '2 days ago', 'last activity from latest note');
    await H.tap(sarah.locator('.c-co'));
    await H.panel();
    eq(await page.textContent('#sheetTitle'), 'Sarah Mitchell', 'opened in the panel by clicking the row');
    eq(await page.evaluate(() => location.hash), '#contacts', 'still on the contacts page');
  }],
  ['Contacts table header stays put while scrolling (desktop); rows stack neatly on phone', async ({ page, H }) => {
    await H.go('contacts');
    await page.evaluate(() => { const db = JSON.parse(localStorage.getItem('crm.v1')); for (let i = 0; i < 40; i++) db.contacts.push({ id: 'x' + i, name: 'Test Person ' + i, company: 'Co ' + i, email: '', phone: '', nextStep: '', nextStepDue: '', notes: [] }); localStorage.setItem('crm.v1', JSON.stringify(db)); });
    await page.reload(); await H.rendered('#contacts');
    if (!H.phone) {
      await page.mouse.wheel(0, 900); await page.waitForTimeout(200);
      const th = await page.locator('#contactList th').first().boundingBox(), bar = await page.locator('#topbar').boundingBox();
      ok(Math.abs(th.y - (bar.y + bar.height)) <= 1, `header sits under the top bar (${th.y} vs ${bar.y + bar.height})`);
    } else {
      ok(!(await page.isVisible('#contactList thead')), 'no column header on phone');
      const r = await page.locator('#contactList tbody tr').first().boundingBox();
      ok(r.width <= page.viewportSize().width && r.height < 120, `row ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
  }],
  ['Friendly empty states: no contacts offers one action; no search match offers Clear search', async ({ page, H }) => {
    await H.go('contacts');
    await page.fill('#search', 'zzz');
    ok(await page.isVisible('#noMatch'), 'no-match state');
    ok(!(await page.isVisible('#contactList')), 'empty table hidden');
    await H.tap('#noMatch [data-act=clear-search]');
    eq(await page.inputValue('#search'), '', 'search cleared');
    eq(await page.locator('#contactList tbody tr:not([hidden])').count(), 8, 'all rows back');
    await page.evaluate(() => localStorage.setItem('crm.v1', JSON.stringify({ version: 1, contacts: [], deals: [] })));
    await page.reload(); await H.rendered('#contacts');
    ok((await page.textContent('#noContacts')).includes('No contacts yet'), 'empty message');
    eq(await page.locator('#noContacts .btn').count(), 1, 'exactly one action');
    await H.tap('#noContacts .btn');
    await page.waitForSelector('#contactDlg[open]');
  }],

  ['Deal panel is read-first: key facts up top, no form fields, the board stays in place behind it', async ({ page, H }) => {
    await H.go('pipeline');
    const before = await page.evaluate(() => scrollY);
    await H.tap(H.card('Website rebuild').locator('.t')); await H.panel();
    eq(await page.evaluate(() => location.hash), '#pipeline', 'page did not change');
    eq(await page.locator('#sheet input:not([type=hidden]):not(.note-form *), #sheet select').count(), 0, 'nothing is in edit mode until clicked');
    const txt = await page.textContent('#sheetBody');
    for (const want of ['$12,000', '60% chance · $7,200 weighted', '15 Dec', 'in 14 days', 'Sarah Mitchell', 'Harbourline Studio', 'Send revised proposal', 'Liked the first draft'])
      ok(txt.includes(want), `shows “${want}”`);
    if (!H.phone) {
      ok(await page.isVisible('.col[data-stage="lead"]'), 'board still visible beside the panel');
      eq(await page.evaluate(() => scrollY), before, 'board kept its scroll position');
    }
    await page.keyboard.press('Escape');
    await page.waitForSelector('#sheet', { state: 'hidden' });
    if (!H.phone) ok(await page.evaluate(() => document.activeElement?.closest('.card') !== null), 'focus returned to the card');
  }],
  ['Inline edits: Enter saves, Esc cancels, bad values are explained, Undo reverts', async ({ page, H }) => {
    await H.go('pipeline');
    await H.tap(H.card('Annual report').locator('.t')); await H.panel();
    await H.editField('deal.title', 'Annual report 2026');
    eq(await page.textContent('#sheetTitle'), 'Annual report 2026', 'renamed in the panel');
    ok((await H.colTitles('call')).includes('Annual report 2026'), 'and on the board');
    await H.tap('#sheet [data-edit="deal.value"]');
    await page.locator('#sheet .field-input').fill('-40'); await page.locator('#sheet .field-input').press('Enter');
    ok((await page.textContent('#sheet .field-err')).startsWith('Value must be'), 'explains a bad value');
    await page.locator('#sheet .field-input').press('Escape');
    eq((await page.textContent('#sheet [data-edit="deal.value"]')).trim(), '$6,500', 'Esc leaves it unchanged');
    ok(await page.isVisible('#sheet'), 'Esc in a field does not close the panel');
    await H.editField('deal.closeDate', '2026-12-10');
    ok((await page.textContent('#sheet [data-edit="deal.closeDate"]')).includes('10 Dec · in 9 days'), 'date and countdown');
    await H.tap(page.locator('.toast', { hasText: 'Updated expected close' }).locator('.undo'));
    ok((await page.textContent('#sheet [data-edit="deal.closeDate"]')).includes('31 Dec'), 'Undo restored the date');
  }],
  ['From a deal: change stage, open the contact, then the company; Back returns step by step', async ({ page, H }) => {
    await H.go('pipeline');
    await H.tap(H.card('Brand refresh').locator('.t')); await H.panel();
    await H.tap('#sheet .seg [data-stage=proposal]');
    ok((await H.colTitles('proposal')).includes('Brand refresh'), 'board updated');
    ok((await page.textContent('#dealOdds')).includes('60% chance'), 'odds updated');
    await H.tap('#sheet [data-act=open-contact]'); await page.waitForFunction(() => document.getElementById('sheetTitle').textContent === 'Priya Natarajan');
    eq(await page.locator('#sheet .deal-row').count(), 2, 'Priya’s two deals');
    await H.tap('#sheet .rec-id [data-act=open-company]'); await page.waitForFunction(() => document.getElementById('sheetTitle').textContent === 'Fernhill Cider');
    const co = await page.textContent('#sheetBody');
    ok(co.includes('1 person') && co.includes('$10,200'), 'company people and open value');
    await H.tap('#sheetBack'); await page.waitForFunction(() => document.getElementById('sheetTitle').textContent === 'Priya Natarajan');
    await H.tap('#sheetBack'); await page.waitForFunction(() => document.getElementById('sheetTitle').textContent === 'Brand refresh');
    ok(await page.isHidden('#sheetBack'), 'no Back at the first record');
  }],
  ['Opening a contact from Follow-ups keeps you on Follow-ups; Done works from the deal panel too', async ({ page, H }) => {
    await H.go('followups');
    await H.tap(page.locator('#thisweek .who', { hasText: 'Sarah Mitchell' })); await H.panel();
    eq(await page.evaluate(() => location.hash), '#followups', 'still on Follow-ups');
    eq(await page.textContent('#sheetTitle'), 'Sarah Mitchell', 'contact panel');
    await H.tap('#sheet .deal-row:has-text("Website rebuild")'); await page.waitForFunction(() => document.getElementById('sheetTitle').textContent === 'Website rebuild');
    await H.tap('#sheet .next [data-act=done-step]');
    ok((await page.textContent('#sheet .next')).includes('No next step'), 'next step cleared in the panel');
    await H.closePanel();
    eq(await page.locator('#thisweek .fu').count(), 3, 'and removed from Follow-ups behind');
  }],

  ['Cards show the deal name, value, close date, the contact’s next action and avatar; names never wrap', async ({ page, H }) => {
    await H.go('pipeline');
    const card = H.card('Website rebuild');
    eq((await card.locator('.m b').textContent()), '$12,000', 'value');
    eq((await card.locator('.m .d').textContent()), '15 Dec', 'close date');
    eq((await card.locator('.na span').first().textContent()), 'Send revised proposal', 'next action');
    eq((await card.locator('.na .due').textContent()), '2 Dec', 'next action due');
    eq((await card.locator('.f .av').textContent()), 'SM', 'contact avatar');
    eq((await card.locator('.who-btn span:last-child').textContent()), 'Sarah Mitchell', 'contact name');
    const names = await page.$$eval('.card .who-btn span:last-child', els => els.map(e => Math.round(e.getBoundingClientRect().height)));
    ok(names.every(h => h <= 20), `contact names stay on one line (${names.join(',')})`);
    const steps = await page.$$eval('.card .na span:first-of-type', els => els.map(e => Math.round(e.getBoundingClientRect().height)));
    ok(steps.every(h => h <= 34), `next steps use at most two lines (${steps.join(',')})`);
    ok((await H.card('SEO audit').locator('.na').count()) === 0, 'no next action on won deals');
    await H.tap(card.locator('.who-btn')); await H.panel();
    eq(await page.textContent('#sheetTitle'), 'Sarah Mitchell', 'avatar opens the contact');
  }],
  ['Moving a deal to Won celebrates briefly (and quietly under reduced motion)', async ({ page, H }) => {
    await H.go('pipeline');
    await H.tap(H.card('Content retainer').locator('.t')); await H.panel();
    await H.tap('#sheet .seg [data-stage=won]');
    await page.waitForSelector('canvas.confetti', { state: 'attached', timeout: 1000 });
    ok(await page.locator('.toast', { hasText: 'Won “Content retainer”' }).isVisible(), 'win toast');
    await page.waitForSelector('canvas.confetti', { state: 'detached', timeout: 3000 });
    ok((await H.colTitles('won')).includes('Content retainer'), 'in Won');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await H.closePanel();
    await H.tap(H.card('Annual report').locator('.t')); await H.panel();
    await H.tap('#sheet .seg [data-stage=won]');
    await page.waitForTimeout(300);
    eq(await page.locator('canvas.confetti').count(), 0, 'no confetti with reduced motion');
    ok(await page.locator('.toast', { hasText: 'Won “Annual report”' }).isVisible(), 'toast still says so');
  }],
  ['Mid-drag: the card leaves a dashed gap, a lifted copy follows, the target column lights up', async ({ page, H }) => {
    if (H.phone) return;   // the touch path is covered by the drag tests above
    await H.go('pipeline');
    const hb = await H.card('Brand refresh').boundingBox(), tb = await page.locator('.col[data-stage=call]').boundingBox();
    await page.mouse.move(hb.x + 40, hb.y + 20); await page.mouse.down();
    await page.mouse.move(tb.x + tb.width / 2, tb.y + 60, { steps: 10 });
    ok(await page.locator('.card.dragging').count() === 1, 'gap left behind');
    ok(await page.locator('.drag-ghost').count() === 1, 'lifted copy');
    ok(await page.locator('.col[data-stage=call].over').count() === 1, 'target highlighted');
    await page.mouse.up();
    ok(await page.locator('.card.just-moved').count() === 1, 'landed card flashes once');
    eq(await page.locator('.drag-ghost, .col.over, .card.dragging').count(), 0, 'all cleaned up');
  }],
];

// ---------- runner ----------
(async () => {
  const { s, base } = await serve();
  const browser = await chromium.launch();
  const configs = [
    { name: 'desktop', opts: { viewport: { width: 1280, height: 800 } }, phone: false },
    { name: 'phone', opts: { ...devices['iPhone 13'] }, phone: true },
  ];
  const results = [];
  for (let i = 0; i < tests.length; i++) {
    const n = i + 1;
    if (ONLY.length && !ONLY.includes(n)) continue;
    const [title, fn] = tests[i];
    const row = { n, title };
    for (const cfg of configs) {
      const ctx = await browser.newContext({ ...cfg.opts, timezoneId: TZ, locale: 'en-AU', acceptDownloads: true });
      const page = await ctx.newPage();
      await page.clock.setFixedTime(new Date(NOW));
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('dialog', d => { errors.push('native dialog used: ' + d.message()); d.dismiss(); });
      page.setDefaultTimeout(5000);
      const H = helpers(page, ctx, cfg.phone, base);
      let status = 'PASS', detail = '';
      try { await fn({ page, ctx, H }); if (errors.length) throw new Fail('console error: ' + errors[0]); }
      catch (e) { status = 'FAIL'; detail = (e.message || String(e)).split('\n')[0].slice(0, 220); }
      row[cfg.name] = status; if (detail) row[cfg.name + 'Detail'] = detail;
      await ctx.close();
    }
    results.push(row);
    console.log(`${String(n).padStart(2)}  ${row.desktop === 'PASS' ? '✓' : '✗'} desktop  ${row.phone === 'PASS' ? '✓' : '✗'} phone  ${title}` +
      (row.desktopDetail ? `\n      desktop: ${row.desktopDetail}` : '') + (row.phoneDetail ? `\n      phone:   ${row.phoneDetail}` : ''));
  }
  await browser.close(); s.close();
  const passed = results.filter(r => r.desktop === 'PASS' && r.phone === 'PASS').length;
  console.log(`\n${passed}/${results.length} tests pass at both widths`);
  if (!ONLY.length) fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  process.exit(passed === results.length ? 0 : 1);
})();
