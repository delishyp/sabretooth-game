/**
 * N-13: court, bond, council, death, travel, day-end, perk and meeting cards.
 * Below 1100px the court columns stack, the body scrolls, and the bottom action
 * stays pinned. A real click at each button's centre must hit that button.
 */
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '..', '..');

const COURT = [
  [853, 480, 1], [853, 480, 1.5],
  [960, 540, 1], [960, 540, 1.5],
  [1000, 480, 1], [1000, 480, 1.5],
  [1024, 640, 1], [1024, 640, 1.5],
  [853, 600, 1], [853, 600, 1.5],
  [1280, 720, 1], [1280, 720, 1.5],
  [1920, 1080, 1], [1920, 1080, 1.5]
];
const SHARED = [[853, 480, 1], [1024, 640, 1]];

(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sabre-pin-'));
  const app = await electron.launch({
    executablePath: require('electron'),
    args: ['--no-sandbox', root],
    env: { ...process.env, SABRETOOTH_USERDATA: ud }
  });
  const page = await app.firstWindow();
  const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); };
  const frames = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const fit = async (w, h, scale) => {
    await app.evaluate(({ BrowserWindow }, box) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.setFullScreen(false);
      if (win.isMaximized()) win.unmaximize();
      win.setContentSize(box.w, box.h);
    }, { w, h });
    await page.evaluate((v) => window.__menuDebug.setUiScale(v), scale);
    await frames();
  };
  const hitButtons = async (label, selector, { narrow, court, again } = {}) => {
    const n = await page.locator(selector).count();
    assert.ok(n > 0, label + ' has no action');
    const layout = await page.evaluate(() => {
      const card = document.querySelector('#game-event .conversation-card, #game-event .event-card')
        || document.querySelector('#day-end:not([hidden]), .screen.active[data-screen="summary"] #summary-body, #game-actions:not([hidden]), .perk-modal');
      const row = document.querySelector('#game-event .story-row, #game-event .meet-row, #game-event .card-body');
      const meters = document.querySelector('#game-event .relation-meters');
      const quote = document.querySelector('#game-event .event-scroll, #game-event .event-beat, #summary-body, #day-end ul');
      const pin = document.querySelector('#game-event .card-pin, #day-end .primary, .screen[data-screen="summary"] > .row, .perk-modal .perk-later');
      const rowStyle = row ? getComputedStyle(row) : null;
      const quoteStyle = quote ? getComputedStyle(quote) : null;
      let past = false;
      let why = '';
      if (quote && card) {
        const edge = card.getBoundingClientRect().right;
        const wide = [...quote.querySelectorAll('p')].find((node) => {
          const r = node.getBoundingClientRect();
          return r.width > 0 && (r.right > edge + 2 || node.scrollWidth > node.clientWidth + 2);
        });
        if (wide) {
          const r = wide.getBoundingClientRect();
          past = true;
          why = 'wide sw=' + wide.scrollWidth + ' cw=' + wide.clientWidth + ' right=' + Math.round(r.right) + ' edge=' + Math.round(edge);
        }
        if (quote.scrollHeight > quote.clientHeight + 4) {
          quote.scrollTop = Math.max(0, quote.scrollHeight - quote.clientHeight);
          const last = quote.querySelector('p:last-of-type') || quote.lastElementChild;
          if (last) {
            const lr = last.getBoundingClientRect();
            const qr = quote.getBoundingClientRect();
            const seen = lr.bottom > qr.top + 1 && lr.top < qr.bottom - 1;
            if (!seen) { past = true; why = why ? why + '+unreached' : 'unreached'; }
          }
        }
      }
      return {
        stacked: !!(rowStyle && rowStyle.flexDirection === 'column'),
        meter: meters ? meters.getBoundingClientRect().width : 0,
        overflow: rowStyle ? rowStyle.overflowY : (quoteStyle ? quoteStyle.overflowY : ''),
        pinOverflow: pin ? getComputedStyle(pin.closest('.card-pin, #day-end, .screen[data-screen="summary"], .perk-modal') || pin).overflowY : '',
        past, why,
        inRow: !!(row && pin && row.contains(pin) && pin.classList.contains('card-pin'))
      };
    });
    if (court) {
      assert.strictEqual(layout.overflow, 'auto', label + ' body does not scroll');
      assert.ok(!layout.past, label + ' quote is clipped ' + layout.why + ' ' + JSON.stringify(layout));
      assert.ok(!layout.inRow, label + ' action is inside the scrolling row');
      if (narrow) {
        assert.strictEqual(layout.stacked, true, label + ' columns are not stacked');
        assert.ok(layout.meter >= 200, label + ' bond column ' + layout.meter);
      } else {
        assert.ok(layout.meter >= 200 || layout.stacked, label + ' bond column ' + layout.meter);
      }
    }
    for (let i = 0; i < n; i++) {
      const seen = await page.evaluate((arg) => {
        const nodes = [...document.querySelectorAll(arg.selector)];
        const btn = nodes[arg.i];
        if (!btn) return { missing: true };
        let host = btn.parentElement;
        while (host && host !== document.body) {
          const style = getComputedStyle(host);
          const scrolls = (style.overflowY === 'auto' || style.overflowY === 'scroll') && host.scrollHeight > host.clientHeight + 4;
          if (scrolls) {
            const before = btn.getBoundingClientRect();
            const view = host.getBoundingClientRect();
            host.scrollTop += before.top - view.top - 8;
            break;
          }
          host = host.parentElement;
        }
        const r = btn.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const hit = document.elementFromPoint(cx, cy);
        const row = document.querySelector('#game-event .story-row');
        const pin = btn.closest('.card-pin');
        const box = document.getElementById('game-event');
        const rr = row ? row.getBoundingClientRect() : null;
        const pr = pin ? pin.getBoundingClientRect() : null;
        const br = box ? box.getBoundingClientRect() : null;
        return {
          text: (btn.innerText || '').trim().slice(0, 48),
          cx, cy, w: r.width, h: r.height, top: r.top, left: r.left,
          self: !!(hit && (hit === btn || btn.contains(hit))),
          hit: hit ? [hit.tagName, hit.className, (hit.innerText || '').trim().slice(0, 40)].join('|') : 'none',
          inView: r.width > 8 && r.height > 8 && r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1,
          row: rr && [Math.round(rr.top), Math.round(rr.bottom), Math.round(rr.height)],
          pin: pr && [Math.round(pr.top), Math.round(pr.bottom), Math.round(pr.height)],
          box: br && [Math.round(br.top), Math.round(br.bottom), Math.round(br.height)],
          parent: btn.parentElement && btn.parentElement.className,
          show: getComputedStyle(btn).display,
          dock: (() => { const d = document.querySelector('.home-dock'); if (!d) return null; const r = d.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.round(r.left), getComputedStyle(d).overflowY]; })()
        };
      }, { selector, i });
      assert.ok(seen && !seen.missing, label + ' button ' + i + ' missing');
      assert.ok(seen.w >= (court ? 120 : 48), label + ' button squeezed ' + seen.w + ' ' + seen.text);
      assert.ok(seen.inView, label + ' button off screen ' + seen.text + ' ' + JSON.stringify(seen));
      assert.ok(seen.self, label + ' centre is not the button ' + seen.hit + ' ' + JSON.stringify(seen));
      await page.mouse.click(seen.cx, seen.cy);
      await frames();
      if (again) await again();
      await frames();
    }
  };
  try {
    await page.waitForFunction(() => window.__menuDebug);
    await page.mouse.move(2, 2);
    await press('Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'newGameSetup');
    await press('ArrowUp', 'Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'creator');
    await press('ArrowUp', 'Enter', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'game');

    const openCourt = () => page.evaluate(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      const npc = s.npcs.hc01;
      s.phase = 'conversation';
      s.pending = null;
      s.report = null;
      s.over = false;
      s.conversation = { pending: { catId: npc.id, nodeId: 'company', instanceId: 'n13-court', dayResolved: false, paused: false } };
      game.render();
      return !document.getElementById('game-event').hidden && !!document.querySelector('.conversation-card .event-choices button');
    });
    assert.strictEqual(await openCourt(), true, 'court card did not open');
    for (const [w, h, scale] of COURT) {
      await fit(w, h, scale);
      await openCourt();
      await frames();
      await hitButtons('court ' + w + 'x' + h + '@' + scale, '#game-event .event-choices button', { court: true, narrow: w < 1100, again: openCourt });
    }

    const openBond = () => page.evaluate(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'event';
      s.over = false;
      s.conversation = null;
      s.pending = {
        bond: true, heading: 'Courtship', group: 'courtship', catId: 'hc01', showPortrait: true,
        beats: [{ kind: 'narration', text: 'Plenty of cats have tried to take this field from the pride, and the ground still remembers every one of them. '.repeat(8) }],
        beatIndex: 0,
        choices: [
          { id: 'court', label: 'Court them', group: 'courtship' },
          { id: 'leave', label: 'Not today', group: 'bond' }
        ]
      };
      game.render();
      return !!document.querySelector('.bond-card .bond-choices button');
    });
    assert.strictEqual(await openBond(), true, 'bond card did not open');

    const openMeeting = () => page.evaluate(async () => {
      await window.__menuDebug.show('game');
      window.__menuDebug.forceMeeting('hc01');
      return !!document.querySelector('#game-event .event-choices button, #game-event .card-pin button');
    });

    const openDayEnd = () => page.evaluate(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'day';
      s.pending = null;
      s.over = false;
      s.dead = null;
      s.report = { day: s.day || 1, region: s.region, lines: [{ k: 'rest', energy: 40 }, { k: 'drink' }], action: 'rest' };
      game.render();
      const btn = document.querySelector('#day-end .primary');
      return !!(btn && !document.getElementById('day-end').hidden);
    });

    const openTravel = async () => {
      await page.evaluate(async () => {
        await window.__menuDebug.show('game');
        const game = window.__menuDebug.game();
        const s = game.state;
        s.phase = 'day';
        s.pending = null;
        s.report = null;
        s.over = false;
        game.render();
        const home = document.querySelector('[data-g="nav"][data-view="home"]');
        if (home) home.click();
      });
      await page.evaluate(() => {
        const open = document.querySelector('[data-g="openActions"]');
        if (open) open.click();
        const travel = document.querySelector('[data-g="pickTravel"]');
        if (travel) travel.click();
      });
      await frames();
      return page.locator('#game-actions .sheet-travel button:not([disabled])').count();
    };

    const openDeath = () => page.evaluate(async () => {
      const game = window.__menuDebug.game();
      const s = game.state;
      s.dead = { cause: 'starvation', day: s.day || 1 };
      s.over = true;
      s.phase = 'over';
      s.pending = null;
      await window.__menuDebug.show('summary');
      return !!document.querySelector('[data-g="summaryMenu"]');
    });

    const openPerk = () => page.evaluate(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'day';
      s.pending = null;
      s.over = false;
      s.records.playerSkills = { modalOpen: true, xp: { display: 100, standing: 0 }, waiting: [{ skill: 'display', milestone: 1 }] };
      game.render();
      return !!document.querySelector('.perk-modal .perk-later');
    });

    const openCouncil = () => page.evaluate(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.records.pride = { id: 'pride-e2e', name: 'Ash' };
      delete s.records.lastCouncilSeason;
      s.phase = 'day';
      s.pending = null;
      s.over = false;
      if (s.records.playerSkills) s.records.playerSkills.modalOpen = false;
      const opened = window.Councils.openScene(s);
      game.render();
      return !opened.error && document.querySelectorAll('#game-event .event-choices button, #game-event .card-pin button').length;
    });

    for (const [w, h, scale] of SHARED) {
      await fit(w, h, scale);
      assert.strictEqual(await openBond(), true);
      await frames();
      await hitButtons('bond ' + w + 'x' + h, '.bond-card .bond-choices button', { court: true, narrow: w < 1100, again: openBond });

      assert.ok(await openMeeting(), 'meeting card did not open');
      await frames();
      await hitButtons('meeting ' + w + 'x' + h, '#game-event .event-choices button, #game-event .card-pin button', { again: openMeeting });

      assert.strictEqual(await openDayEnd(), true, 'day-end card did not open');
      await frames();
      await hitButtons('day-end ' + w + 'x' + h, '#day-end .primary', { again: openDayEnd });

      const travelSnap = await page.evaluate(() => JSON.stringify(window.__menuDebug.game().state));
      const reopenTravel = async () => {
        await page.evaluate((raw) => {
          const game = window.__menuDebug.game();
          const back = JSON.parse(raw);
          const s = game.state;
          for (const key of Object.keys(back)) s[key] = back[key];
          game.render();
        }, travelSnap);
        await openTravel();
      };
      assert.ok(await openTravel() > 0, 'travel sheet did not open');
      await frames();
      await hitButtons('travel ' + w + 'x' + h, '#game-actions .sheet-travel button:not([disabled])', { again: reopenTravel });

      assert.strictEqual(await openPerk(), true, 'perk modal did not open');
      await frames();
      await hitButtons('perk ' + w + 'x' + h, '.perk-modal .perk-later, .perk-modal .perk-card', { again: openPerk });

      assert.strictEqual(await openDeath(), true, 'death summary did not open');
      await frames();
      await hitButtons('death ' + w + 'x' + h, '[data-g="summaryMenu"]', { again: openDeath });

      assert.ok(await openCouncil() > 0, 'council card did not open');
      await frames();
      await hitButtons('council ' + w + 'x' + h, '#game-event .event-choices button, #game-event .card-pin button', { again: openCouncil });
    }
    console.log('card pin e2e ok');
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(ud, { recursive: true, force: true });
  }
})().catch((err) => { console.error(err); process.exit(1); });
