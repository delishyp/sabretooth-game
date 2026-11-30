/**
 * The six CI regressions around the shared card shell. Each one is checked at
 * the seven sizes, at 100% and 150%.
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
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sabre-regress-'));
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
  try {
    await page.waitForFunction(() => window.__menuDebug);
    await page.mouse.move(2, 2);
    await press('Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'newGameSetup');
    await press('ArrowUp', 'Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'creator');
    await press('ArrowUp', 'Enter', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'game');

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
    const showTalk = () => pin(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      const npc = s.npcs.hc01;
      s.phase = 'conversation';
      s.pending = null;
      s.report = null;
      s.over = false;
      s.conversation = { pending: { catId: npc.id, nodeId: 'company', instanceId: 'regress-talk', dayResolved: false, paused: false } };
      game.render();
      return !!document.querySelector('.card-shell-head .event-cast');
    });
    const showCouncil = () => pin(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'event';
      s.conversation = null;
      s.report = null;
      s.pending = {
        eventId: 'council.regress', leaderCouncil: true,
        title: 'The council',
        beats: [{ kind: 'narration', text: 'Every cat who can speak is packed into the den. '.repeat(60) }],
        beatIndex: 0,
        choices: ['stay', 'leave', 'ask', 'wait', 'hunt', 'watch', 'share', 'rest'].map((id) => ({ id, label: id }))
      };
      game.render();
      const body = document.querySelector('.card-shell.is-council .card-shell-body');
      return !!(body && body.scrollHeight > body.clientHeight + 8);
    });
    const showHunt = () => pin(async () => {
      await window.__menuDebug.show('game');
      const s = window.__menuDebug.game().state;
      window.__menuDebug.gamePatch({
        phase: 'encounter',
        report: null,
        pending: null,
        encounters: {
          pending: {
            encounterId: 'encounter.giant_deer.v1',
            encounterInstanceId: 'regress',
            assetId: 'giant-deer.png',
            displayName: 'Giant deer',
            regionId: s.region,
            absDay: s.day,
            nodeId: 'opening',
            lines: [{ kind: 'narration', text: 'A giant deer stands beyond the low cover.' }],
            choices: [],
            terminal: false
          }
        }
      });
      return document.querySelectorAll('.scene-actor').length;
    });
    const showReport = () => pin(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'day';
      s.pending = null;
      s.over = false;
      s.dead = null;
      s.conversation = null;
      s.encounters = { pending: null };
      s.report = { day: s.day || 1, region: s.region, lines: [{ k: 'rest' }], action: 'rest' };
      s.needs.hunger = 8;
      s.injuries = [{ tier: 'minor', daysLeft: 1, source: 'hunt' }];
      if (!s.tutorial) s.tutorial = { enabled: true, off: false, seen: [], goalSeen: [], guidedIndex: 0, guidedBeat: 0, guidedDone: false, stepOffShown: false, pausedGuided: null, queue: [], shownTipDay: null, active: null };
      s.tutorial.enabled = true;
      s.tutorial.off = false;
      s.tutorial.stepOffShown = false;
      s.tutorial.active = { kind: 'guided', id: 'guided.stepOff', beat: 0 };
      game.render();
      return {
        tip: !!document.querySelector('#tutorial-card button'),
        cont: !!document.querySelector('#day-end [data-g="dismissReport"]'),
        chip: !!document.querySelector('.chip')
      };
    });
    const showEvent = () => pin(async () => {
      await window.__menuDebug.show('game');
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'event';
      s.conversation = null;
      s.report = null;
      s.pending = {
        eventId: 'beats.regress',
        title: 'A long title that wraps under the top bar',
        beats: [{ kind: 'narration', text: 'The grass hides a whole cat. '.repeat(12) }],
        beatIndex: 0,
        choices: []
      };
      game.render();
      return !!document.querySelector('#game-event .card-shell');
    });

    for (const [w, h, scale] of SIZES) {
      const label = w + 'x' + h + '@' + scale;
      await fit(w, h, scale);

      assert.strictEqual(await showTalk(), true, label + ' talk head');
      await frames();
      const talk = await page.evaluate(() => {
        const body = document.querySelector('.card-shell-body');
        const head = document.querySelector('.card-shell-head');
        const cast = head && head.querySelector('.event-cast');
        return {
          cast: !!(cast && head.contains(cast)),
          top: cast ? cast.getBoundingClientRect().top : -99,
          headTop: head ? head.getBoundingClientRect().top : 0,
          can: body.scrollHeight > body.clientHeight + 8,
          x: body.getBoundingClientRect().left + 24,
          y: body.getBoundingClientRect().top + 20
        };
      });
      assert.ok(talk.cast, label + ' speaker is not in the header');
      assert.ok(talk.top >= -1 && talk.top + 1 >= talk.headTop, label + ' speaker starts off the header');
      if (talk.can) {
        await page.mouse.move(talk.x, talk.y);
        await page.mouse.wheel(0, 400);
        await frames();
        const stayed = await page.evaluate(() => {
          const head = document.querySelector('.card-shell-head');
          const cast = head.querySelector('.event-cast');
          const body = document.querySelector('.card-shell-body');
          return { top: cast.getBoundingClientRect().top, inHead: head.contains(cast), scroll: body.scrollTop };
        });
        assert.ok(stayed.scroll > 0, label + ' talk body did not wheel');
        assert.ok(stayed.inHead && stayed.top >= -1, label + ' speaker scrolled off');
      }

      assert.ok(await showCouncil(), label + ' council does not overflow its body');
      await frames();
      const council = await page.evaluate(() => {
        const body = document.querySelector('.card-shell.is-council .card-shell-body');
        const nested = [];
        for (const node of body.querySelectorAll('*')) {
          const style = getComputedStyle(node);
          const y = style.overflowY === 'auto' || style.overflowY === 'scroll';
          if (y && node.scrollHeight > node.clientHeight + 2) nested.push(String(node.className).slice(0, 40));
        }
        const r = body.getBoundingClientRect();
        return { nested, x: r.left + 28, y: Math.min(r.bottom - 12, r.top + 36), top: body.scrollTop };
      });
      assert.deepStrictEqual(council.nested, [], label + ' council nested scroller');
      await page.mouse.move(council.x, council.y);
      await page.mouse.wheel(0, 280);
      await frames();
      const wheeled = await page.evaluate(() => document.querySelector('.card-shell.is-council .card-shell-body').scrollTop);
      assert.ok(wheeled > council.top, label + ' council wheel did not scroll the body');
      await page.locator('.card-shell.is-council .card-shell-body button').first().hover();
      await page.keyboard.press('Home');
      await frames();
      await page.keyboard.press('PageDown');
      await frames();
      const keyed = await page.evaluate(() => document.querySelector('.card-shell.is-council .card-shell-body').scrollTop);
      assert.ok(keyed > 0, label + ' council PageDown did not scroll the body');

      assert.ok(await showHunt() >= 1, label + ' hunt art missing');
      await frames();
      const hunt = await page.evaluate(() => {
        const cover = (a, b) => {
          if (!a || !b || a.width < 1 || a.height < 1) return 0;
          const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
          const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          return (x * y) / (a.width * a.height);
        };
        const panel = document.querySelector('#game-event').getBoundingClientRect();
        const shell = document.querySelector('.shell-top').getBoundingClientRect();
        const cardTop = document.querySelector('#game-event').getBoundingClientRect().top;
        const bad = [];
        for (const kind of ['is-player', 'is-foe']) {
          const el = document.querySelector('.scene-actor.' + kind + ' canvas, .scene-actor.' + kind + ' img');
          if (!el) { bad.push(kind + ' missing'); continue; }
          const r = el.getBoundingClientRect();
          if (cover(r, panel) > 0.22) bad.push(kind + ' under panel');
        }
        return { bad, cardTop, shellBottom: shell.bottom };
      });
      assert.deepStrictEqual(hunt.bad, [], label + ' hunt ' + hunt.bad.join(' | '));
      assert.ok(hunt.cardTop + 1 >= hunt.shellBottom, label + ' hunt card overlaps the bar');

      assert.strictEqual(await showEvent(), true, label + ' event card missing');
      await frames();
      const event = await page.evaluate(() => {
        const shell = document.querySelector('.shell-top').getBoundingClientRect();
        const card = document.querySelector('#game-event').getBoundingClientRect();
        return { cardTop: card.top, shellBottom: shell.bottom };
      });
      assert.ok(event.cardTop + 1 >= event.shellBottom, label + ' event card overlaps the bar');

      const report = await showReport();
      await frames();
      assert.ok(report.cont, label + ' day-end Continue missing');
      assert.ok(report.chip, label + ' injury chip missing');
      const day = await page.evaluate(() => {
        const cont = document.querySelector('#day-end [data-g="dismissReport"]');
        const r = cont.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const hit = document.elementFromPoint(cx, cy);
        const tip = document.querySelector('#tutorial-card');
        const tipBox = tip ? tip.getBoundingClientRect() : null;
        const foot = cont.closest('.card-shell-foot') || cont.parentElement;
        const fr = foot.getBoundingClientRect();
        const overlaps = tipBox && tipBox.width > 2 && tipBox.left < fr.right && tipBox.right > fr.left && tipBox.top < fr.bottom && tipBox.bottom > fr.top;
        const chip = document.querySelector('.chip').getBoundingClientRect();
        const shell = document.querySelector('.shell-top').getBoundingClientRect();
        return {
          self: !!(hit && (hit === cont || cont.contains(hit))),
          overlaps: !!overlaps,
          chip: { l: chip.left, r: chip.right, t: chip.top, b: chip.bottom },
          shell: { t: shell.top, b: shell.bottom },
          vw: window.innerWidth
        };
      });
      assert.ok(!day.overlaps, label + ' tutorial covers a footer');
      assert.ok(day.self, label + ' Continue is not the click target');
      assert.ok(day.chip.l >= -1 && day.chip.r <= day.vw + 1, label + ' chip off-window');
      assert.ok(day.chip.t >= day.shell.t - 1 && day.chip.b <= day.shell.b + 1, label + ' chip outside the HUD');
    }
    console.log('card regress e2e ok');
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(ud, { recursive: true, force: true });
  }
})().catch((err) => { console.error(err); process.exit(1); });
