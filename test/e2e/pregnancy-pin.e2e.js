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
    console.log('pregnancy pin e2e ok');
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(ud, { recursive: true, force: true });
  }
})().catch((err) => { console.error(err); process.exit(1); });