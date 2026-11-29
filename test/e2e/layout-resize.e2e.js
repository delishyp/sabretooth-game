/**
 * Full screen, maximize, and drag-resize must match a fresh layout at that size.
 */
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '..', '..');

(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sabre-resize-'));
  const app = await electron.launch({
    executablePath: require('electron'),
    args: ['--no-sandbox', root],
    env: { ...process.env, SABRETOOTH_USERDATA: ud }
  });
  const page = await app.firstWindow();
  const frames = (n = 3) => page.evaluate((n) => new Promise((resolve) => {
    let left = n;
    const step = () => { if (--left <= 0) resolve(); else requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }), n);
  const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); };
  // A no-op (maximize without a window manager) keeps the old size. A real resize waits until the shared rAF relayout has run.
  const afterChrome = async (apply) => {
    const before = await page.evaluate(() => document.documentElement.dataset.relayout || '0');
    const changed = await apply();
    if (!changed) return;
    await page.waitForFunction((prev) => (document.documentElement.dataset.relayout || '0') !== prev, before);
    await frames();
  };
  const chrome = async (fn) => {
    await afterChrome(() => app.evaluate(({ BrowserWindow }, name) => {
      const win = BrowserWindow.getAllWindows()[0];
      const wasFull = win.isFullScreen();
      const wasMax = win.isMaximized();
      const size = win.getContentSize();
      if (name === 'full-on') win.setFullScreen(true);
      else if (name === 'full-off') win.setFullScreen(false);
      else if (name === 'max') win.maximize();
      else if (name === 'unmax') { if (win.isMaximized()) win.unmaximize(); }
      const next = win.getContentSize();
      return wasFull !== win.isFullScreen() || wasMax !== win.isMaximized() || size[0] !== next[0] || size[1] !== next[1];
    }, fn));
  };
  const content = async (w, h) => {
    await chrome('full-off');
    await chrome('unmax');
    await afterChrome(() => app.evaluate(({ BrowserWindow }, box) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.setFullScreen(false);
      if (win.isMaximized()) win.unmaximize();
      const size = win.getContentSize();
      win.setContentSize(box.w, box.h);
      const next = win.getContentSize();
      return size[0] !== next[0] || size[1] !== next[1];
    }, { w, h }));
  };
  const drag = async (w, h) => {
    await afterChrome(() => app.evaluate(({ BrowserWindow }, box) => {
      const win = BrowserWindow.getAllWindows()[0];
      const size = win.getSize();
      win.setSize(box.w, box.h);
      const next = win.getSize();
      return size[0] !== next[0] || size[1] !== next[1];
    }, { w, h }));
  };
  const snap = () => page.evaluate(() => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      if (s.display === 'none' || el.hidden || r.width < 2 || r.height < 2) return null;
      return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
    };
    const clipped = [];
    for (const el of document.querySelectorAll('button, h1, h2, .need-label')) {
      const s = getComputedStyle(el);
      if (s.display === 'none' || el.hidden) continue;
      const text = (el.innerText || '').trim();
      if (!text) continue;
      if (s.textOverflow !== 'ellipsis' && (s.overflowX === 'hidden' || s.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 4) clipped.push(text.slice(0, 24));
    }
    const hot = document.querySelector('[data-g="openMenu"], .event-choices button, .crow button, button.focused');
    let ring = null;
    if (hot) {
      const s = getComputedStyle(hot);
      const width = s.outlineStyle === 'none' ? 0 : (parseFloat(s.outlineWidth) || 0);
      ring = width ? (parseFloat(s.outlineOffset) || 0) + width : 0;
    }
    const tip = document.getElementById('tutorial-card');
    const target = document.querySelector('.is-spotlight');
    let anchor = null;
    if (tip && target && getComputedStyle(tip).display !== 'none' && !tip.hidden) {
      const a = tip.getBoundingClientRect();
      const b = target.getBoundingClientRect();
      anchor = [Math.round(a.left - b.right), Math.round(a.top - b.top), Math.round(a.width)];
    }
    const lock = document.getElementById('nav-lock-tip');
    let lockAt = null;
    if (lock && !lock.hidden) {
      const a = lock.getBoundingClientRect();
      lockAt = [Math.round(a.left), Math.round(a.top), Math.round(a.width)];
    }
    return { shell: box('.shell-top'), nav: box('#home-nav'), menu: box('[data-g="openMenu"]'), choices: box('.event-choices'), creator: box('.crow'), clipped: clipped.slice(0, 3), ring, anchor, lockAt, w: window.innerWidth, h: window.innerHeight };
  });
  const near = (a, b, slop) => {
    if (!a || !b) return a === b;
    return a.length === b.length && a.every((n, i) => Math.abs(n - b[i]) <= slop);
  };
  const fresh = {};
  const settle = async (key) => {
    await page.evaluate(() => {
      if (window.__menuDebug && window.__menuDebug.game && window.__menuDebug.game()) window.__menuDebug.game().render();
    }).catch(() => {});
    await frames();
    const now = await snap();
    assert.deepStrictEqual(now.clipped, [], key + ' clipped ' + now.clipped.join(','));
    if (now.ring != null) assert.ok(now.ring <= 0.5, key + ' highlight ' + now.ring);
    if (!fresh[key]) fresh[key] = now;
    else {
      const base = fresh[key];
      assert.ok(Math.abs(now.w - base.w) <= 8 && Math.abs(now.h - base.h) <= 8, key + ' size ' + now.w + 'x' + now.h);
      for (const part of ['shell', 'nav', 'menu', 'choices', 'creator']) {
        assert.ok(near(now[part], base[part], 8), key + ' ' + part + ' ' + JSON.stringify(now[part]) + ' vs ' + JSON.stringify(base[part]));
      }
      if (base.anchor && now.anchor) assert.ok(near(now.anchor, base.anchor, 16), key + ' tip ' + now.anchor);
    }
    return now;
  };
  const dance = async (label) => {
    for (const [w, h] of [[1280, 720], [853, 480]]) {
      await content(w, h);
      await settle(label + '@' + w + 'x' + h);
    }
    for (let pass = 0; pass < 3; pass++) {
      await chrome('full-on');
      await settle(label + '-full-' + pass);
      await chrome('full-off');
      await content(1280, 720);
      await settle(label + '@1280x720');
      await chrome('max');
      await settle(label + '-max-' + pass);
      await chrome('unmax');
      await content(853, 480);
      await settle(label + '@853x480');
      await drag(1400, 820);
      await drag(1100, 640);
      await drag(1280, 760);
      await content(1280, 720);
      await settle(label + '@1280x720');
    }
  };
  try {
    await page.waitForFunction(() => window.__menuDebug);
    await page.evaluate((n) => window.__menuDebug.setGameSeed(n), 11);
    await page.mouse.move(2, 2);
    await press('Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'newGameSetup');
    await press('ArrowUp', 'Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'creator');
    await page.evaluate(() => {
      const el = document.querySelector('.screen[data-screen="creator"] button, .screen.active button');
      if (el) el.classList.add('focused');
    });
    await dance('creator');
    await press('ArrowUp', 'Enter', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'game');
    await page.evaluate(() => { const el = document.querySelector('[data-g="openMenu"]'); if (el) el.classList.add('focused'); });
    await dance('home');
    await page.evaluate(() => {
      const game = window.__menuDebug.game();
      const s = game.state;
      s.phase = 'event';
      s.pending = {
        eventId: 'layout.choice',
        title: 'A meeting',
        beats: [{ kind: 'narration', text: 'The path splits here.' }],
        beatIndex: 0,
        choices: [{ id: 'stay', label: 'Stay here' }, { id: 'leave', label: 'Leave it' }]
      };
      game.render();
    });
    await page.waitForSelector('.event-choices button');
    await page.evaluate(() => { const el = document.querySelector('.event-choices button'); if (el) el.classList.add('focused'); });
    await dance('event');
    await page.evaluate(() => {
      const game = window.__menuDebug.game();
      game.state.phase = 'day';
      game.state.pending = null;
      game.state.records.pride = { id: 'pride-e2e', name: 'Ash' };
      delete game.state.records.lastCouncilSeason;
      game.render();
    });
    await content(1280, 720);
    await page.evaluate(() => document.querySelector('[data-g="nav"][data-view="councils"]').click());
    await page.locator('.council-screen [data-g="leaderCouncil"]').click();
    await page.waitForFunction(() => !window.__menuDebug.game().busy, null, { timeout: 8000 });
    for (let i = 0; i < 24 && !(await page.locator('#game-event [data-choice="stay_out"]').count()); i++) {
      await page.locator('#game-event [data-g="advanceBeat"]').first().click();
      await page.waitForFunction(() => !window.__menuDebug.game().busy, null, { timeout: 8000 });
    }
    await page.evaluate(() => { const el = document.querySelector('.event-choices button'); if (el) el.classList.add('focused'); });
    await dance('council');
    console.log('layout resize e2e ok');
  } finally {
    await app.close();
  }
})().catch((err) => { console.error(err); process.exit(1); });
