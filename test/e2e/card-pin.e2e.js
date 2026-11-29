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
      }
      return {
        hasRow: !!row,
        stacked: !!(rowStyle && rowStyle.flexDirection === 'column'),
        meter: meters ? meters.getBoundingClientRect().width : 0,
        overflow: rowStyle ? rowStyle.overflowY : (quoteStyle ? quoteStyle.overflowY : ''),
        pinOverflow: pin ? getComputedStyle(pin.closest('.card-pin, #day-end, .screen[data-screen="summary"], .perk-modal') || pin).overflowY : '',
        past, why,
        inRow: !!(row && pin && row.contains(pin) && pin.classList.contains('card-pin'))
      };
    });
    if (court) {
      const story = await page.evaluate(() => {
        const card = document.querySelector('#game-event .card-shell, #day-end.card-shell, .perk-modal.card-shell, .tutorial-card.card-shell')
          || document.querySelector('#game-event .event-card, #day-end, .perk-modal, .tutorial-card');
        const body = card && card.querySelector('.card-shell-body');
        const storyNode = body || (card && card.querySelector('.event-scroll, .event-beat, .story-copy, .event-text, ul'));
        const hud = document.querySelector('.shell-top');
        const cr = card ? card.getBoundingClientRect() : null;
        const hr = hud ? hud.getBoundingClientRect() : null;
        const sr = storyNode ? storyNode.getBoundingClientRect() : null;
        return {
          shell: !!(card && card.classList.contains('card-shell')),
          storyH: storyNode ? storyNode.clientHeight : 0,
          cardH: cr ? cr.height : 0,
          top: cr ? cr.top : 0,
          hud: hr ? hr.bottom : 0,
          wide: document.documentElement.scrollWidth > window.innerWidth + 2,
          right: cr ? cr.right : 0,
          innerW: window.innerWidth,
          storyTop: sr ? sr.top : 0
        };
      });
      assert.ok(story.shell, label + ' is not a card shell');
      assert.ok(story.storyH >= 80 || (story.cardH > 0 && story.storyH >= story.cardH * 0.25), label + ' story height ' + story.storyH);
      assert.ok(story.top + 1 >= story.hud, label + ' overlaps the top bar ' + JSON.stringify(story));
      assert.ok(!story.wide && story.right <= story.innerW + 2, label + ' horizontal overflow');
      if (narrow && layout.hasRow) assert.strictEqual(layout.stacked, true, label + ' columns are not stacked');
    }
    for (let i = 0; i < n; i++) {
      let seen = null;
      for (let step = 0; step < 80; step++) {
        seen = await page.evaluate((arg) => {
          const nodes = [...document.querySelectorAll(arg.selector)];
          const btn = nodes[arg.i];
          if (!btn) return { missing: true };
          const r = btn.getBoundingClientRect();
          const cx = r.left + Math.min(Math.max(r.width / 2, 4), Math.max(r.width - 4, 4));
          const cy = r.top + r.height / 2;
          const hit = document.elementFromPoint(cx, cy);
          const self = !!(hit && (hit === btn || btn.contains(hit)));
          const hud = document.querySelector('.shell-top');
          const hudBottom = hud ? hud.getBoundingClientRect().bottom : 0;
          const inView = r.width > 8 && r.height > 8 && r.top >= hudBottom - 1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1;
          let port = btn.parentElement;
          while (port && port !== document.body) {
            const style = getComputedStyle(port);
            if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && port.scrollHeight > port.clientHeight + 4) break;
            port = port.parentElement;
          }
          const body = port && port !== document.body ? port : (btn.closest('.card-shell-body') || document.querySelector('.card-shell-body'));
          const br = body ? body.getBoundingClientRect() : null;
          const pastWindow = r.bottom > innerHeight - 1 ? 24 : r.top < hudBottom - 1 ? -24 : 0;
          const pastPort = !br ? 0 : cy < br.top + 4 ? -24 : cy > br.bottom - 4 ? 24 : 0;
          const covered = !self && /card-shell-foot|card-shell-head|talk-utility|talk-save|event-cast/.test(String((hit && hit.className) || '') + ' ' + (hit && hit.parentElement ? hit.parentElement.className : ''));
          const dir = covered ? (cy < (br ? br.top + br.height / 2 : innerHeight / 2) ? -24 : 24) : (pastWindow || pastPort);
          return {
            text: (btn.innerText || '').trim().slice(0, 48),
            cx, cy, w: r.width, h: r.height, top: r.top, left: r.left, right: r.right,
            self, inView,
            hit: hit ? [hit.tagName, hit.className, (hit.innerText || '').trim().slice(0, 40)].join('|') : 'none',
            row: null, pin: null, box: null, parent: btn.parentElement && btn.parentElement.className, show: getComputedStyle(btn).display,
            dock: null,
            wx: br ? br.left + Math.min(br.width / 2, Math.max(br.width - 8, 8)) : innerWidth / 2,
            wy: br ? Math.min(Math.max(br.top + 24, hudBottom + 8), br.bottom - 8) : innerHeight / 2,
            canWheel: !!(br && br.height > 8),
            port: body && body.className,
            scrollTop: body ? body.scrollTop : -1,
            dir
          };
        }, { selector, i });
        if (!seen || seen.missing || (seen.self && seen.inView)) break;
        if (!seen.canWheel || !seen.dir) break;
        await page.evaluate((arg) => {
          const btn = [...document.querySelectorAll(arg.selector)][arg.i];
          let port = btn && btn.parentElement;
          while (port && port !== document.body) {
            const style = getComputedStyle(port);
            if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && port.scrollHeight > port.clientHeight + 4) break;
            port = port.parentElement;
          }
          if (port && port !== document.body) {
            port.tabIndex = 0;
            port.focus();
          }
        }, { selector, i });
        await page.mouse.move(seen.wx, seen.wy);
        await page.mouse.wheel(0, seen.dir);
        await frames();
      }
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
    const openFord = () => page.evaluate(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'ford';
      s.pending = null;
      s.conversation = null;
      s.ford = { node: 'open', hcId: 'hc01', lines: [{ kind: 'narration', text: 'The crossing is loud and the far bank is a long way off. '.repeat(28) }] };
      game.render();
      return !!document.querySelector('#game-event .card-shell button');
    });
    const openBorder = () => page.evaluate(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'border';
      s.pending = null;
      s.conversation = null;
      s.border = {
        guardId: 'hc01', node: 'opening',
        presentation: { node: 'opening', text: 'The border', lines: [{ kind: 'narration', text: 'The path is watched and the guard does not step aside. '.repeat(28) }] }
      };
      game.render();
      return !!document.querySelector('#game-event .card-shell button');
    });
    const openBeats = () => page.evaluate(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'event';
      s.conversation = null;
      s.pending = {
        eventId: 'beats.pin', title: 'A long title that has to wrap on a small screen at a large scale',
        beats: [{ kind: 'narration', text: 'The grass is tall enough to hide a whole cat, and the wind keeps moving it. '.repeat(18) }],
        beatIndex: 0, choices: []
      };
      game.render();
      return !!document.querySelector('#game-event .card-shell button');
    });
    const openEvent = () => page.evaluate(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'event';
      s.conversation = null;
      s.pending = { eventId: 'slice.region.split_rock', hostile: false, choiceId: null };
      game.render();
      return !!document.querySelector('#game-event .event-card');
    });
    const openCouncilCard = () => page.evaluate(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'event';
      s.conversation = null;
      s.pending = {
        eventId: 'council.pin', leaderCouncil: true,
        title: 'The council gathers while the top bar still has to stay clear of this card',
        beats: [{ kind: 'narration', text: 'Every cat who can speak is here, and the den is full. '.repeat(12) }],
        beatIndex: 0,
        choices: [
          { id: 'stay', label: 'Stay' },
          { id: 'leave', label: 'Leave' },
          { id: 'ask', label: 'Ask' },
          { id: 'wait', label: 'Wait' }
        ]
      };
      game.render();
      return document.querySelectorAll('#game-event .event-choices button').length;
    });
    const openQuest = () => page.evaluate(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'event';
      s.conversation = null;
      s.pending = { questPanels: true, catId: 'bf01', catName: 'Whitedusk' };
      game.render();
      return document.querySelectorAll('#game-event .trade-panel button').length;
    });
    const openTutorial = () => page.evaluate(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'day';
      s.pending = null;
      s.report = null;
      s.conversation = null;
      game.render();
      const card = document.getElementById('tutorial-card');
      if (!card || getComputedStyle(card).display === 'none') return 0;
      return [...card.querySelectorAll('button')].filter((b) => /turn off/i.test(b.textContent || '')).length;
    });
    for (const [w, h, scale] of COURT) {
      const label = w + 'x' + h + '@' + scale;
      await fit(w, h, scale);
      await openCourt();
      await frames();
      await hitButtons('court ' + label, '#game-event .event-choices button, #game-event .trade-panel button, #game-event .card-shell-foot button', { court: true, narrow: w < 1100, again: openCourt });
      assert.ok(await openFord(), 'ford card did not open');
      await frames();
      await hitButtons('ford ' + label, '#game-event .card-shell button', { court: true, narrow: w < 1100, again: openFord });
      assert.ok(await openBorder(), 'border card did not open');
      await frames();
      await hitButtons('border ' + label, '#game-event .card-shell button', { court: true, narrow: w < 1100, again: openBorder });
      assert.ok(await openBeats(), 'beats card did not open');
      await frames();
      await hitButtons('beats ' + label, '#game-event .card-shell button', { court: true, narrow: w < 1100, again: openBeats });
      assert.ok(await openEvent(), 'event card did not open');
      await frames();
      await hitButtons('event ' + label, '#game-event .event-choices button, #game-event .card-shell-foot button', { court: true, narrow: w < 1100, again: openEvent });
      assert.ok(await openCouncilCard() > 0, 'event council did not open');
      await frames();
      await hitButtons('eventCouncil ' + label, '#game-event .event-choices button', { court: true, narrow: w < 1100, again: openCouncilCard });
      assert.ok(await openQuest() > 0, 'quest panels did not open');
      await frames();
      await hitButtons('quest ' + label, '#game-event .trade-panel button', { court: true, narrow: w < 1100, again: openQuest });
      if (await openTutorial()) {
        await frames();
        await hitButtons('tutorial ' + label, '#tutorial-card button', { court: true, narrow: false, again: openTutorial });
      }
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
      return !!document.querySelector('#game-event .card-shell button, #game-event .event-choices button');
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
      return !opened.error && document.querySelectorAll('#game-event .card-shell button').length;
    });

    for (const [w, h, scale] of SHARED) {
      await fit(w, h, scale);
      assert.strictEqual(await openBond(), true);
      await frames();
      await hitButtons('bond ' + w + 'x' + h, '.bond-card .bond-choices button', { court: true, narrow: w < 1100, again: openBond });

      assert.ok(await openMeeting(), 'meeting card did not open');
      await frames();
      await hitButtons('meeting ' + w + 'x' + h, '#game-event .card-shell button', { again: openMeeting });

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
      await hitButtons('council ' + w + 'x' + h, '#game-event .card-shell button', { again: openCouncil });
    }
    console.log('card pin e2e ok');
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(ud, { recursive: true, force: true });
  }
})().catch((err) => { console.error(err); process.exit(1); });
