# QA results: Pipeline CRM

Run with `node crm/qa/run.js` (Playwright, Chromium). Desktop = 1280×800 with a mouse. Phone = emulated iPhone 13 (390×664) with real touch events. Clock pinned to Tue 1 Dec 2026, Australia/Hobart.

| # | Test | Desktop | Phone | First run |
|---|---|---|---|---|
| 1 | Pipeline loads with five stage columns in order | ✅ Pass | ✅ Pass | ✅ |
| 2 | Sample data is seeded on first run (8 contacts, 10 deals) | ✅ Pass | ✅ Pass | ✅ |
| 3 | Column counts, column totals and Open/Weighted summary are correct | ✅ Pass | ✅ Pass | ✅ |
| 4 | Drag a deal from Lead to Call (mouse on desktop, touch on phone) | ✅ Pass | ✅ Pass | ✅ |
| 5 | Drag a deal to Won updates the board and the forecast | ✅ Pass | ✅ Pass | ✅ |
| 6 | Dropping a card outside any column changes nothing | ✅ Pass | ✅ Pass | ✅ |
| 7 | A stage change survives a page reload | ✅ Pass | ✅ Pass | ✅ |
| 8 | Clicking/tapping a card opens it prefilled; editing the value updates the column | ✅ Pass | ✅ Pass | ✅ |
| 9 | "+ Deal" creates a deal in the chosen stage, linked to its contact | ✅ Pass | ✅ Pass | ✅ |
| 10 | Deal form rejects an empty name and a negative value | ✅ Pass | ✅ Pass | ✅ |
| 11 | Deleting a deal removes it (after confirmation) | ✅ Pass | ✅ Pass | ✅ |
| 12 | Contacts list is alphabetical; search filters it and says when nothing matches | ✅ Pass | ✅ Pass | ✅ |
| 13 | Adding a contact opens their new page | ✅ Pass | ✅ Pass | ❌ Read the page before it had switched screens (test timing) |
| 14 | Contact form requires a name and rejects a malformed email | ✅ Pass | ✅ Pass | ✅ |
| 15 | Editing a contact’s details saves and persists | ✅ Pass | ✅ Pass | ✅ |
| 16 | Contact page shows details, their deals and notes newest first | ✅ Pass | ✅ Pass | ✅ |
| 17 | Adding a note persists after reload; deleting it removes it | ✅ Pass | ✅ Pass | ✅ |
| 18 | Setting a next step with a due date puts it in this week’s follow-ups | ✅ Pass | ✅ Pass | ✅ |
| 19 | A next step can’t be saved without a due date | ✅ Pass | ✅ Pass | ✅ |
| 20 | Follow-ups: overdue and due-this-week (Mon–Sun) are right; later ones excluded | ✅ Pass | ✅ Pass | ✅ |
| 21 | "Done" clears the follow-up, logs it as a note and lowers the badge | ✅ Pass | ✅ Pass | ✅ |
| 22 | "+1 week" moves a follow-up out of this week (overdue ones from today) | ✅ Pass | ✅ Pass | ✅ |
| 23 | Forecast KPIs: open, weighted, won and win rate | ✅ Pass | ✅ Pass | ✅ |
| 24 | Forecast by-stage and by-month tables reconcile to the weighted total | ✅ Pass | ✅ Pass | ✅ |
| 25 | Deals CSV: header, every deal, correct values, quoting and formula guard | ✅ Pass | ✅ Pass | ✅ |
| 26 | Contacts CSV: every contact with next step, open value and latest note | ✅ Pass | ✅ Pass | ✅ |
| 27 | Backup → delete everything → restore brings all data back | ✅ Pass | ✅ Pass | ❌ Same test-timing issue |
| 28 | Deleting a contact keeps their deals, unlinked | ✅ Pass | ✅ Pass | ❌ Same test-timing issue |
| 29 | HTML typed into a name is shown as text, never run | ✅ Pass | ✅ Pass | ❌ Same test-timing issue |
| 30 | Every page fits the screen with no sideways scroll; nav always reachable; bad link handled | ✅ Pass | ✅ Pass | ❌ Phone only: real bug. Forecast page was 425px wide on a 390px screen |

**30/30 pass at both widths** (final run, run twice).

## Fixes made between runs

1. **App bug (phone):** a grid column refused to shrink below its widest table, so the phone browser widened the whole page and it scrolled sideways. The fix lets the columns shrink and tightens the tables on small screens.
2. **Test bug:** four tests checked the page before it had redrawn after changing screens. The app now marks which screen it has drawn, and the tests wait for that.
