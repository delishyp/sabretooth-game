/**
 * Every card control has to be reachable by the wheel. A button counts only when
 * its whole box sits in the card body's visible area, clear of the footer, the
 * centre hit is the button, and a real click fires its handler.
 */
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '..', '..');

const SIZES = [
  [853, 480, 1], [853, 480, 1.5],
  [960, 540, 1], [960, 540, 1.5],
  [1000, 480, 1], [1000, 480, 1.5],
  [1024, 640, 1], [1024, 640, 1.5],
  [853, 600, 1], [853, 600, 1.5],
  [1280, 720, 1], [1280, 720, 1.5],
  [1920, 1080, 1], [1920, 1080, 1.5]
];

(async () => {
  let ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sabre-pin-'));
  let app = await electron.launch({
    executablePath: require('electron'),
    args: ['--no-sandbox', root],
    env: { ...process.env, SABRETOOTH_USERDATA: ud }
  });
  let page = await app.firstWindow();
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
  const readButton = (arg) => page.evaluate((arg) => {
    const shown = (btn) => {
      if (!btn || btn.closest('[hidden]')) return false;
      const style = getComputedStyle(btn);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      const r = btn.getBoundingClientRect();
      return r.width > 2 && r.height > 2;
    };
    const edge = (el) => {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return {
        top: r.top + (parseFloat(style.borderTopWidth) || 0),
        left: r.left + (parseFloat(style.borderLeftWidth) || 0),
        right: r.right - (parseFloat(style.borderRightWidth) || 0),
        bottom: r.bottom - (parseFloat(style.borderBottomWidth) || 0)
      };
    };
    const cut = (a, b) => ({
      top: Math.max(a.top, b.top),
      left: Math.max(a.left, b.left),
      right: Math.min(a.right, b.right),
      bottom: Math.min(a.bottom, b.bottom)
    });
    const nodes = [...document.querySelectorAll(arg.selector)].filter(shown);
    const btn = nodes[arg.i];
    if (!btn) return { missing: true, n: nodes.length };
    const shell = btn.closest('.card-shell') || btn.closest('#day-end') || btn.closest('#game-actions') || btn.closest('.perk-modal') || btn.closest('.tutorial-card') || btn.closest('#dialog') || btn.closest('#game-menu') || btn.closest('.encounter-card');
    const body = btn.closest('.card-shell-body')
      || (shell && shell.querySelector('.card-shell-body'))
      || btn.closest('.encounter-moves')
      || btn.closest('#dialog .box')
      || btn.closest('#game-menu')
      || shell
      || btn.parentElement;
    const foot = shell && shell.querySelector('.card-shell-foot');
    const head = shell && shell.querySelector('.card-shell-head');
    const inFoot = !!(foot && foot.contains(btn));
    const inHead = !!(head && head.contains(btn));
    const r = btn.getBoundingClientRect();
    let area = body ? edge(body) : { top: 0, left: 0, right: innerWidth, bottom: innerHeight };
    let node = body;
    while (node && node !== document.documentElement) {
      const style = getComputedStyle(node);
      const clips = style.overflowY === 'auto' || style.overflowY === 'scroll' || style.overflowY === 'hidden' || style.overflowX === 'hidden';
      if (clips) area = cut(area, edge(node));
      node = node.parentElement;
    }
    area = cut(area, { top: 0, left: 0, right: innerWidth, bottom: innerHeight });
    if (!inFoot && foot && !foot.hidden && foot.getBoundingClientRect().height > 2) {
      const fr = foot.getBoundingClientRect();
      if (fr.top < area.bottom && fr.bottom > area.top) area = { ...area, bottom: Math.min(area.bottom, fr.top) };
    }
    const home = inFoot ? cut(edge(foot), { top: 0, left: 0, right: innerWidth, bottom: innerHeight })
      : inHead ? cut(edge(head), { top: 0, left: 0, right: innerWidth, bottom: innerHeight })
      : area;
    const whole = r.width > 8 && r.height > 8
      && r.top >= home.top - 1 && r.left >= home.left - 1
      && r.bottom <= home.bottom + 1 && r.right <= home.right + 1;
    const cx = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1);
    const cy = Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 1);
    const hit = document.elementFromPoint(cx, cy);
    const self = !!(hit && (hit === btn || btn.contains(hit)));
    const nested = [];
    const scan = shell && shell.querySelector('.card-shell-body');
    if (scan) {
      for (const child of scan.querySelectorAll('*')) {
        const style = getComputedStyle(child);
        const y = style.overflowY === 'auto' || style.overflowY === 'scroll';
        const x = style.overflowX === 'auto' || style.overflowX === 'scroll';
        if ((y && child.scrollHeight > child.clientHeight + 2) || (x && child.scrollWidth > child.clientWidth + 2)) {
          nested.push(String(child.className || child.tagName).slice(0, 80));
        }
      }
    }
    const port = btn.closest('.card-shell-body') || body;
    const pr = port ? port.getBoundingClientRect() : null;
    const tooTall = r.height > (home.bottom - home.top) + 2 || r.width > (home.right - home.left) + 2;
    let dir = 0;
    if (!whole && !inFoot && !inHead) {
      if (r.top < home.top - 1) dir = Math.max(-120, Math.min(-24, Math.round(r.top - home.top)));
      else if (r.bottom > home.bottom + 1) dir = Math.min(120, Math.max(24, Math.round(r.bottom - home.bottom)));
    }
    return {
      n: nodes.length,
      text: (btn.innerText || '').trim().slice(0, 60),
      cx, cy, w: r.width, h: r.height,
      whole, self, tooTall, dir, inFoot, inHead,
      disabled: !!btn.disabled,
      hit: hit ? [hit.tagName, hit.className, (hit.innerText || '').trim().slice(0, 40)].join('|') : 'none',
      nested: nested.slice(0, 4),
      wx: pr ? Math.min(Math.max(pr.left + 24, 8), innerWidth - 8) : innerWidth / 2,
      wy: pr ? Math.min(Math.max(pr.top + 28, 8), pr.bottom - 8, innerHeight - 8) : innerHeight / 2,
      canWheel: !!(pr && pr.height > 20 && port && (port.scrollHeight > port.clientHeight + 4 || dir)),
      homeH: Math.round(home.bottom - home.top),
      homeTop: Math.round(home.top),
      bodyTop: pr ? Math.round(pr.top) : -1,
      scroll: port ? Math.round(port.scrollTop) : -1,
      top: Math.round(r.top),
      bottom: Math.round(r.bottom)
    };
  }, arg);
  const hitButtons = async (label, selector, { narrow, court, again } = {}) => {
    console.log('pin ' + label);
    if (again) await again();
    await frames();
    const first = await readButton({ selector, i: 0 });
    assert.ok(first && !first.missing, label + ' has no action ' + JSON.stringify(first));
    if (court) {
      const story = await page.evaluate((sel) => {
        const shown = (btn) => btn && !btn.closest('[hidden]') && getComputedStyle(btn).display !== 'none' && btn.getBoundingClientRect().height > 2;
        const btn = [...document.querySelectorAll(sel)].find(shown);
        const card = (btn && (btn.closest('.card-shell') || btn.closest('.event-card') || btn.closest('#day-end') || btn.closest('.perk-modal') || btn.closest('.tutorial-card') || btn.closest('#game-actions')))
          || document.querySelector('#game-event .card-shell');
        const body = card && card.querySelector('.card-shell-body');
        const row = document.querySelector('#game-event .story-row, #game-event .meet-row');
        const hud = document.querySelector('.shell-top');
        const cr = card ? card.getBoundingClientRect() : null;
        const hr = hud ? hud.getBoundingClientRect() : null;
        return {
          shell: !!(card && card.classList.contains('card-shell')),
          storyH: body ? body.clientHeight : 0,
          stacked: !!(row && getComputedStyle(row).flexDirection === 'column'),
          hasRow: !!row,
          top: cr ? cr.top : 0,
          hud: hr ? hr.bottom : 0,
          wide: document.documentElement.scrollWidth > window.innerWidth + 2,
          right: cr ? cr.right : 0,
          innerW: window.innerWidth
        };
      }, selector);
      if (story.shell) {
        assert.ok(story.storyH >= 48, label + ' story height ' + story.storyH);
        assert.ok(story.top + 1 >= story.hud - 1, label + ' overlaps the top bar ' + JSON.stringify(story));
        assert.ok(!story.wide && story.right <= story.innerW + 2, label + ' horizontal overflow');
        if (narrow && story.hasRow) assert.strictEqual(story.stacked, true, label + ' columns are not stacked');
      }
    }
    const total = first.n;
    for (let i = 0; i < total; i++) {
      if (i > 0 && again) await again();
      await page.evaluate(() => {
        const viewer = document.getElementById('cat-viewer');
        if (viewer && !viewer.hidden) {
          const close = viewer.querySelector('[data-g="closeViewer"]');
          if (close) close.click();
          else viewer.hidden = true;
        }
        const stage = document.getElementById('stage');
        if (stage) stage.inert = false;
      });
      await frames();
      let seen = null;
      for (let step = 0; step < 40; step++) {
        seen = await readButton({ selector, i });
        if (!seen || seen.missing || seen.whole) break;
        if (seen.tooTall || !seen.dir) break;
        const spot = await page.evaluate((arg) => {
          const shown = (btn) => btn && !btn.closest('[hidden]') && getComputedStyle(btn).display !== 'none' && btn.getBoundingClientRect().height > 2;
          const btn = [...document.querySelectorAll(arg.selector)].filter(shown)[arg.i];
          const body = btn && (btn.closest('.card-shell-body') || btn.closest('.encounter-moves') || btn.closest('#dialog .box') || btn.closest('#game-menu') || btn.closest('.card-shell') || btn.parentElement);
          if (!body) return null;
          const r = body.getBoundingClientRect();
          for (let y = Math.max(8, r.top + 8); y < Math.min(r.bottom, innerHeight) - 6; y += 8) {
            const x = Math.min(innerWidth - 6, Math.max(6, r.left + Math.min(40, r.width / 2)));
            const hit = document.elementFromPoint(x, y);
            if (hit && (hit === body || body.contains(hit))) return { x, y };
          }
          return { x: Math.min(innerWidth - 6, Math.max(6, r.left + 24)), y: Math.min(innerHeight - 6, Math.max(6, r.top + 16)) };
        }, { selector, i });
        if (spot) await page.mouse.move(spot.x, spot.y);
        await page.mouse.wheel(0, seen.dir);
        await frames();
      }
      assert.ok(seen && !seen.missing, label + ' button ' + i + ' missing');
      assert.deepStrictEqual(seen.nested, [], label + ' nested scroller ' + seen.nested.join(','));
      assert.ok(!seen.tooTall, label + ' button taller than the visible body ' + seen.text + ' ' + JSON.stringify(seen));
      assert.ok(seen.whole, label + ' button not fully in the body ' + seen.text + ' ' + JSON.stringify(seen));
      assert.ok(seen.self, label + ' centre is not the button ' + seen.hit + ' ' + JSON.stringify(seen));
      if (!seen.disabled) {
        await page.evaluate((arg) => {
          const shown = (btn) => btn && !btn.closest('[hidden]') && getComputedStyle(btn).display !== 'none' && btn.getBoundingClientRect().height > 2;
          const btn = [...document.querySelectorAll(arg.selector)].filter(shown)[arg.i];
          window.__pinHit = 0;
          if (btn) btn.addEventListener('click', () => { window.__pinHit += 1; }, { capture: true });
        }, { selector, i });
        await page.mouse.click(seen.cx, seen.cy);
        await frames();
        await page.waitForFunction(() => {
          const game = window.__menuDebug.game && window.__menuDebug.game();
          return !game || !game.busy;
        }, null, { timeout: 4000 }).catch(() => {});
        const hits = await page.evaluate(() => window.__pinHit || 0);
        assert.ok(hits >= 1, label + ' click did not fire ' + seen.text);
      }
    }
  };
  const startGame = async () => {
    await page.waitForFunction(() => window.__menuDebug);
    await page.mouse.move(2, 2);
    await press('Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'newGameSetup');
    await press('ArrowUp', 'Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'creator');
    await press('ArrowUp', 'Enter', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'game');
  };
  const relaunch = async () => {
    await app.close().catch(() => {});
    fs.rmSync(ud, { recursive: true, force: true });
    ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sabre-pin-'));
    app = await electron.launch({
      executablePath: require('electron'),
      args: ['--no-sandbox', root],
      env: { ...process.env, SABRETOOTH_USERDATA: ud }
    });
    page = await app.firstWindow();
    await startGame();
  };
  try {
    await startGame();

    const pin = async (fn) => {
      await page.evaluate((source) => {
        window.__e2eDone = false;
        window.__e2eErr = '';
        const run = (0, eval)('(' + source + ')');
        window.__e2eJob = Promise.resolve().then(run).then(
          (value) => { window.__e2eVal = value; window.__e2eDone = true; },
          (err) => { window.__e2eErr = String(err && err.stack || err); window.__e2eDone = true; }
        );
      }, fn.toString());
      await page.waitForFunction(() => window.__e2eDone, null, { timeout: 15000 });
      const box = await page.evaluate(() => ({ err: window.__e2eErr, val: window.__e2eVal }));
      if (box.err) throw new Error(box.err);
      return box.val;
    };
    const openCourt = () => pin(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      const npc = s.npcs.hc01;
      s.phase = 'conversation';
      s.pending = null;
      s.report = null;
      s.over = false;
      s.dead = null;
      s.conversation = { pending: { catId: npc.id, nodeId: 'company', instanceId: 'n13-court', dayResolved: false, paused: false } };
      game.render();
      return !document.getElementById('game-event').hidden && !!document.querySelector('.conversation-card .event-choices button');
    });
    assert.strictEqual(await openCourt(), true, 'court card did not open');
    const openFord = () => pin(async () => {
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
    const openBorder = () => pin(async () => {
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
    const openBeats = () => pin(async () => {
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
    const openEvent = () => pin(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'event';
      s.conversation = null;
      s.pending = { eventId: 'slice.region.split_rock', hostile: false, choiceId: null };
      game.render();
      return !!document.querySelector('#game-event .event-card');
    });
    const openCouncilCard = () => pin(async () => {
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
    const openQuest = () => pin(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'event';
      s.conversation = null;
      s.pending = { questPanels: true, catId: 'bf01', catName: 'Whitedusk' };
      game.render();
      return document.querySelectorAll('#game-event .trade-panel button').length;
    });
    const openTutorial = () => pin(async () => {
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
    const chunks = [];
    for (let i = 0; i < SIZES.length; i += 4) chunks.push(SIZES.slice(i, i + 4));
    for (let c = 0; c < chunks.length; c++) {
      if (c) await relaunch();
      const chunk = chunks[c];
    for (const [w, h, scale] of chunk) {
      const label = w + 'x' + h + '@' + scale;
      await fit(w, h, scale);
      await openCourt();
      await frames();
      await hitButtons('court ' + label, '#game-event .event-choices button, #game-event .trade-panel button, #game-event .portrait-expand, #game-event .card-shell-foot button', { court: true, narrow: w < 1100, again: openCourt });
      const openTalk = () => pin(async () => {
        await window.__menuDebug.show('game');
        const game = window.__menuDebug.game();
        const s = game.state;
        const npc = s.npcs.hc01;
        s.phase = 'conversation';
        s.pending = null;
        s.report = null;
        s.over = false;
        s.dead = null;
        s.conversation = { pending: { catId: npc.id, nodeId: 'curious', instanceId: 'n13-talk', dayResolved: false, paused: false } };
        game.render();
        return document.querySelectorAll('#game-event .card-shell button').length;
      });
      assert.ok(await openTalk() > 0, 'talk card did not open');
      await hitButtons('talk ' + label, '#game-event .event-choices button, #game-event .trade-panel button, #game-event .portrait-expand, #game-event .card-shell-foot button', { court: true, narrow: w < 1100, again: openTalk });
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

    const openBond = () => pin(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'event';
      s.over = false;
      s.dead = null;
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

    const openMeeting = () => pin(async () => {
      await window.__menuDebug.show('game');
      window.__menuDebug.forceMeeting('hc01');
      return !!document.querySelector('#game-event .card-shell button, #game-event .event-choices button');
    });

    const openDayEnd = () => pin(async () => {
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
      await pin(async () => {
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

    const openDeath = () => pin(async () => {
      const game = window.__menuDebug.game();
      const s = game.state;
      s.dead = { cause: 'starvation', day: s.day || 1 };
      s.over = true;
      s.phase = 'over';
      s.pending = null;
      await window.__menuDebug.show('summary');
      return !!document.querySelector('[data-g="summaryMenu"]');
    });

    const openPerk = () => pin(async () => {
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

    const openCouncil = () => pin(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.records.pride = { id: 'pride-e2e', name: 'Ash' };
      delete s.records.lastCouncilSeason;
      s.phase = 'day';
      s.pending = null;
      s.over = false;
      s.dead = null;
      if (s.records.playerSkills) s.records.playerSkills.modalOpen = false;
      const opened = window.Councils.openScene(s);
      game.render();
      return !opened.error && document.querySelectorAll('#game-event .card-shell button').length;
    });

    const openSheet = async () => {
      await page.waitForFunction(() => {
        const game = window.__menuDebug.game && window.__menuDebug.game();
        return !game || !game.busy;
      }, null, { timeout: 4000 }).catch(() => {});
      await pin(async () => {
        await window.__menuDebug.show('game');
        const game = window.__menuDebug.game();
        const s = game.state;
        s.phase = 'day';
        s.pending = null;
        s.report = null;
        s.over = false;
        s.dead = null;
        s.travel = null;
        s.forced = null;
        s.conversation = null;
        if (s.records && s.records.playerSkills) s.records.playerSkills.modalOpen = false;
        game.render();
        const open = document.querySelector('[data-g="openActions"]');
        if (open) open.click();
        const box = document.getElementById('game-actions');
        if (box) box.hidden = false;
        const screen = document.querySelector('.screen[data-screen="game"]');
        if (screen) screen.dataset.mode = 'choosing';
      });
      await frames();
    };
    const openMore = async () => {
      await openSheet();
      const hidden = await page.evaluate(() => {
        const more = document.querySelector('#game-actions .is-more, #game-actions .is-bond, #game-actions .is-route, #game-actions .card-shell-body > button');
        return !more || more.hidden || more.closest('[hidden]');
      });
      if (hidden) {
        const more = page.locator('#game-actions [data-g="showMore"]');
        if (await more.count()) await more.click();
      }
      await frames();
    };
    const openHuntSheet = async () => {
      await openSheet();
      const hunt = page.locator('#game-actions [data-g="pickHunt"]');
      if (await hunt.count()) await hunt.click();
      await frames();
    };
    const openMenu = async () => {
      await openDayEnd();
      await page.evaluate(() => {
        const viewer = document.getElementById('cat-viewer');
        if (viewer) viewer.hidden = true;
        const menu = document.getElementById('game-menu');
        const button = document.querySelector('[data-g="openMenu"]');
        if (button && menu && menu.hidden) button.click();
      });
      await frames();
    };
    const openDialog = async () => {
      await pin(async () => {
        await window.__menuDebug.show('game');
        const button = document.querySelector('[data-g="openMenu"]');
        const menu = document.getElementById('game-menu');
        if (button && menu && menu.hidden) button.click();
        const settings = document.querySelector('#game-menu [data-g="settings"]');
        if (settings) settings.click();
      });
      await frames();
      await page.evaluate(() => {
        const reset = document.querySelector('[data-action="resetTab"]');
        if (reset) reset.click();
      });
      await frames();
    };
    const openHunt = () => pin(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'event';
      s.conversation = null;
      s.pending = { screenKind: 'hunt', kind: 'hunt', phase: 'stalk', foeName: 'Deer', displayName: 'Deer' };
      game.render();
      return document.querySelectorAll('#game-event .encounter-moves button').length;
    });
    const openHyena = () => pin(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'event';
      s.conversation = null;
      s.pending = { screenKind: 'fight', kind: 'fight', phase: 'stalk', foeName: 'Cave hyena', displayName: 'Cave hyena' };
      game.render();
      return document.querySelectorAll('#game-event .encounter-moves button').length;
    });

    for (const [w, h, scale] of chunk) {
      const label = w + 'x' + h + '@' + scale;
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
      await hitButtons('council ' + w + 'x' + h + '@' + scale, '#game-event .card-shell button', { court: true, narrow: w < 1100, again: openCouncil });

      const sheetSnap = await page.evaluate(() => JSON.stringify(window.__menuDebug.game().state));
      const restoreSheet = async (opener) => {
        await page.evaluate((raw) => {
          const game = window.__menuDebug.game();
          const back = JSON.parse(raw);
          const s = game.state;
          for (const key of Object.keys(back)) s[key] = back[key];
          s.phase = 'day';
          s.pending = null;
          s.over = false;
          s.dead = null;
          s.travel = null;
          s.forced = null;
          game.render();
        }, sheetSnap);
        await opener();
      };
      await restoreSheet(openSheet);
      await hitButtons('sheetMain ' + label, '#game-actions .sheet-main button', { again: () => restoreSheet(openSheet) });
      await restoreSheet(openMore);
      await hitButtons('sheetMore ' + label, '#game-actions .is-more button, #game-actions .is-bond button, #game-actions .is-route button, #game-actions .card-shell-body > button', { again: () => restoreSheet(openMore) });
      await openHuntSheet();
      await hitButtons('sheetHunt ' + label, '#game-actions .sheet-hunt button', { again: openHuntSheet });

      assert.ok(await openHunt() > 0, 'hunt card did not open');
      await hitButtons('hunt ' + label, '#game-event .encounter-moves button', { again: openHunt });
      assert.ok(await openHyena() > 0, 'hyena card did not open');
      await hitButtons('hyena ' + label, '#game-event .encounter-moves button', { again: openHyena });

      await openMenu();
      await hitButtons('menu ' + label, '#game-menu button', { again: openMenu });
      await openDialog();
      await hitButtons('dialog ' + label, '#dialog button', { again: openDialog });
    }
    }
    console.log('card pin e2e ok');
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(ud, { recursive: true, force: true });
  }
})().catch((err) => { console.error(err); process.exit(1); });
