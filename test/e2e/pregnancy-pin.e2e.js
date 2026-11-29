/**
 * The pregnancy card scrolls its lines and keeps Continue pinned.
 * Below 1100px the columns stack. A centre click must hit Continue.
 */
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '..', '..');

const SIZES = [[853, 480], [1024, 640]];

(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sabre-preg-'));
  const app = await electron.launch({
    executablePath: require('electron'),
    args: ['--no-sandbox', root],
    env: { ...process.env, SABRETOOTH_USERDATA: ud }
  });
  const page = await app.firstWindow();
  const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); };
  const frames = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const fit = async (w, h) => {
    await app.evaluate(({ BrowserWindow }, box) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.setFullScreen(false);
      if (win.isMaximized()) win.unmaximize();
      win.setContentSize(box.w, box.h);
    }, { w, h });
    await page.evaluate((v) => window.__menuDebug.setUiScale(v), 1);
    await frames();
  };
  const open = () => page.evaluate(() => {
    const game = window.__menuDebug.game();
    const s = game.state;
    const line = 'Cubs are coming, and the ground around the den will have to keep them. '.repeat(14);
    s.phase = 'event';
    s.pending = {
      eventId: 'breeding.pregnancy_known',
      title: 'Cubs are coming',
      breeding: true,
      beats: [
        { kind: 'narration', text: line },
        { kind: 'narration', text: 'The wait is twenty days, and every one of them still has to be lived.' }
      ],
      beatIndex: 0,
      choices: []
    };
    game.render();
    return !!document.querySelector('.event-card.is-breeding .card-pin button');
  });
  try {
    await page.waitForFunction(() => window.__menuDebug);
    await page.mouse.move(2, 2);
    await press('Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'newGameSetup');
    await press('ArrowUp', 'Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'creator');
    await press('ArrowUp', 'Enter', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'game');
    for (const [w, h] of SIZES) {
      await fit(w, h);
      assert.strictEqual(await open(), true, 'pregnancy card did not open');
      await frames();
      const seen = await page.evaluate(() => {
        const card = document.querySelector('.event-card.is-breeding');
        const body = card.querySelector('.card-body');
        const btn = card.querySelector('.card-pin button');
        const quote = card.querySelector('.event-beat');
        const bodyStyle = getComputedStyle(body);
        const cr = card.getBoundingClientRect();
        const br = btn.getBoundingClientRect();
        const cx = br.left + br.width / 2;
        const cy = br.top + br.height / 2;
        const hit = document.elementFromPoint(cx, cy);
        const paras = [...quote.querySelectorAll('p')];
        const wide = paras.some((node) => node.getBoundingClientRect().right > cr.right + 2 || node.scrollWidth > node.clientWidth + 2);
        let reached = true;
        if (body.scrollHeight > body.clientHeight + 4) {
          body.scrollTop = Math.max(0, body.scrollHeight - body.clientHeight);
          const last = paras[paras.length - 1];
          const lr = last.getBoundingClientRect();
          const vr = body.getBoundingClientRect();
          reached = lr.bottom > vr.top + 1 && lr.top < vr.bottom - 1;
        }
        return {
          stacked: bodyStyle.flexDirection === 'column',
          overflow: bodyStyle.overflowY,
          pinned: !body.contains(btn),
          w: br.width,
          inView: br.width > 8 && br.top >= -1 && br.left >= -1 && br.bottom <= innerHeight + 1 && br.right <= innerWidth + 1,
          self: !!(hit && (hit === btn || btn.contains(hit))),
          hit: hit ? hit.className : 'none',
          wide, reached,
          cx, cy
        };
      });
      const label = 'pregnancy ' + w + 'x' + h;
      assert.strictEqual(seen.stacked, true, label + ' columns are not stacked');
      assert.strictEqual(seen.overflow, 'auto', label + ' body does not scroll');
      assert.strictEqual(seen.pinned, true, label + ' Continue is inside the scrolling body');
      assert.ok(!seen.wide, label + ' quote is clipped');
      assert.ok(seen.reached, label + ' quote cannot be scrolled into view');
      assert.ok(seen.w >= 120, label + ' Continue squeezed ' + seen.w);
      assert.ok(seen.inView, label + ' Continue off screen');
      assert.ok(seen.self, label + ' centre is not Continue ' + seen.hit);
      await page.mouse.click(seen.cx, seen.cy);
      await frames();
    }
    await fit(853, 480);
    const centre = await page.evaluate(() => {
      const card = document.querySelector('.event-card.is-breeding');
      const r = card.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    for (let i = 0; i < 6; i++) {
      const gone = await page.evaluate(() => {
        const box = document.getElementById('game-event');
        return !box || box.hidden || getComputedStyle(box).display === 'none';
      });
      if (gone) break;
      const hit = await page.evaluate(() => {
        const btn = document.querySelector('.event-card.is-breeding .card-pin button');
        if (!btn) return null;
        const r = btn.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      assert.ok(hit, 'Continue left the card before it closed');
      await page.mouse.click(hit.x, hit.y);
      await frames();
    }
    const closed = await page.evaluate((point) => {
      const box = document.getElementById('game-event');
      const style = getComputedStyle(box);
      const hit = document.elementFromPoint(point.x, point.y);
      const nav = document.querySelector('#home-nav button[data-view="cats"]');
      const nr = nav.getBoundingClientRect();
      return {
        hidden: box.hidden,
        display: style.display,
        inside: !!(hit && hit.closest && hit.closest('.event-card.is-breeding')),
        nav: !!nav,
        nx: nr.left + nr.width / 2,
        ny: nr.top + nr.height / 2
      };
    }, centre);
    assert.strictEqual(closed.hidden, true, 'pregnancy card stays after Continue');
    assert.strictEqual(closed.display, 'none', 'hidden pregnancy card is still displayed');
    assert.strictEqual(closed.inside, false, 'the old card centre still hits the card');
    assert.ok(closed.nav, 'cats nav is missing');
    await page.mouse.click(closed.nx, closed.ny);
    await frames();
    const view = await page.evaluate(() => {
      const current = document.querySelector('#home-nav button[aria-current="page"]');
      return current ? current.dataset.view : '';
    });
    assert.strictEqual(view, 'cats', 'nav click did not change the page');
    const long = await page.evaluate(() => {
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'eventResult';
      s.pending = {
        eventId: 'breeding.pregnancy_known',
        title: 'Cubs are coming',
        breeding: true,
        beats: [{ kind: 'narration', text: 'A short line.' }],
        beatIndex: 0,
        choices: [],
        summary: 'The last line of the card keeps going, and it must stay inside the scrolling body. '.repeat(40)
      };
      game.render();
      const card = document.querySelector('.event-card.is-breeding');
      const body = card.querySelector('.card-body');
      const line = card.querySelector('.event-result-line');
      const btn = card.querySelector('.card-pin button');
      const br = btn.getBoundingClientRect();
      const cx = br.left + br.width / 2;
      const cy = br.top + br.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      return {
        inBody: !!(line && body.contains(line)),
        outside: !body.contains(btn),
        inView: br.top >= -1 && br.bottom <= innerHeight + 1,
        self: !!(hit && (hit === btn || btn.contains(hit)))
      };
    });
    assert.strictEqual(long.inBody, true, 'the long last line is outside the scrolling body');
    assert.strictEqual(long.outside, true, 'Continue is inside the scrolling body');
    assert.ok(long.inView, 'a long last line pushed Continue off the 853x480 screen');
    assert.ok(long.self, 'centre click misses Continue when the last line is long');
    console.log('pregnancy pin e2e ok');
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(ud, { recursive: true, force: true });
  }
})().catch((err) => { console.error(err); process.exit(1); });