/**
 * Tracker bugs still open at 0befe25: menu stacking, HUD Low/injury,
 * New Game and creator fit, slider focus, mouse pre-highlight, tutorial
 * and creator rows after a resize, nav reach, and toast clearance.
 * B-07 (inset rings) stays in highlights.e2e.js. B-01 font size stays in ui-overflow.e2e.js.
 */
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '..', '..');

(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sabre-tracker-ui-'));
  const app = await electron.launch({
    executablePath: require('electron'),
    args: ['--no-sandbox', root],
    env: { ...process.env, SABRETOOTH_USERDATA: ud }
  });
  const page = await app.firstWindow();
  const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); };
  const fit = async (w, h, scale) => {
    await app.evaluate(({ BrowserWindow }, box) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.setFullScreen(false);
      if (win.isMaximized()) win.unmaximize();
      win.setContentSize(box.w, box.h);
    }, { w, h });
    if (scale) await page.evaluate((v) => window.__menuDebug.setUiScale(v), scale);
    await page.waitForTimeout(80);
  };
  const box = (sel) => page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    if (s.display === 'none' || el.hidden || r.width < 2 || r.height < 2) return null;
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
  }, sel);
  const hits = (a, b) => a && b && a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 1 && a.b > b.t + 1;
  try {
    await page.waitForFunction(() => window.__menuDebug);
    await page.mouse.move(2, 2);
    await page.evaluate((n) => window.__menuDebug.setGameSeed(n), 4);
    await press('Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'newGameSetup');

    for (const [w, h, scale] of [[1280, 720, 1], [1366, 768, 1.25], [1280, 800, 1.25]]) {
      await fit(w, h, scale);
      const begin = await box('[data-nav="begin"]');
      const panel = await box('.screen[data-screen="newGameSetup"]');
      assert.ok(begin && panel, 'B-04 missing begin at ' + w);
      assert.ok(begin.b <= h - 1 && begin.t >= panel.t && begin.b <= panel.b + 1, 'B-04 Begin outside the panel at ' + w + 'x' + h + '@' + scale + ' ' + JSON.stringify(begin));
    }

    await press('ArrowUp', 'Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'creator');
    await fit(1366, 768, 1.25);
    const hint = await box('#creator-hint');
    const chip = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('#creator-panel button, #creator-panel .chip')];
      const el = nodes[nodes.length - 1];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 8));
      return { l: r.left, t: r.top, r: r.right, b: r.bottom, covered: !!(hit && hit.closest && hit.closest('#creator-hint')) };
    });
    const actions = await box('#creator-actions');
    assert.ok(actions && actions.t >= 0 && actions.b <= 768, 'B-05 actions clipped ' + JSON.stringify(actions));
    if (hint && chip) assert.ok(!hits(hint, chip) && !chip.covered, 'B-05 hint covers a chip');

    await page.locator('[data-cnav="next"]').click();
    await page.waitForTimeout(50);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    const slider = await page.evaluate(() => {
      document.documentElement.dataset.modality = 'keys';
      const row = document.querySelector('.crow.slider.focused') || document.querySelector('.crow.slider');
      if (row) row.classList.add('focused');
      const track = row && row.querySelector('.track');
      if (!track) return null;
      const s = getComputedStyle(track);
      const r = track.getBoundingClientRect();
      const width = s.outlineStyle === 'none' ? 0 : (parseFloat(s.outlineWidth) || 0);
      const offset = parseFloat(s.outlineOffset) || 0;
      const out = width ? offset + width : 0;
      return { out, l: r.left - out, t: r.top - out, r: r.right + out, b: r.bottom + out, bl: r.left, bt: r.top, br: r.right, bb: r.bottom };
    });
    assert.ok(slider, 'B-08 no slider');
    assert.ok(slider.out <= 0.5, 'B-08 slider ring is outside ' + slider.out);
    assert.ok(slider.l >= slider.bl - 1 && slider.t >= slider.bt - 1 && slider.r <= slider.br + 1 && slider.b <= slider.bb + 1, 'B-08 slider ring box');

    await fit(1600, 900, 1);
    await page.evaluate(() => {
      const panel = document.getElementById('creator-panel');
      if (panel) panel.scrollTop = panel.scrollHeight;
    });
    await fit(1280, 720, 1);
    const after = await box('#creator-actions');
    assert.ok(after && after.t >= 0 && after.b <= 720, 'B-12 creator actions off-window after resize ' + JSON.stringify(after));

    await page.locator('[data-cnav="next"]').click();
    await page.locator('[data-cnav="next"]').click();
    await page.locator('[data-cnav="start"]').click();
    await page.waitForFunction(() => window.__menuDebug.state().state === 'game');

    const sizes = [[1280, 720, 1], [1280, 800, 1.25], [1366, 768, 1.25], [1600, 900, 1], [1920, 1080, 1], [3440, 1440, 1]];
    for (const [w, h, scale] of sizes) {
      await fit(w, h, scale);
      await page.evaluate(() => {
        const menu = document.getElementById('game-menu');
        if (menu) menu.hidden = false;
        const actions = document.getElementById('game-actions');
        if (actions) actions.hidden = false;
      });
      await page.waitForTimeout(40);
      const hit = await page.evaluate(() => {
        const save = document.querySelector('#game-menu [data-g="save"]');
        if (!save) return { ok: false, why: 'missing' };
        const r = save.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const owner = top && top.closest ? top.closest('#game-menu [data-g="save"], #game-actions, .home-panel, h2') : null;
        return { ok: !!(top && top.closest && top.closest('#game-menu [data-g="save"]')), tag: top && top.id, text: owner && (owner.innerText || '').slice(0, 40) };
      });
      assert.ok(hit.ok, 'B-03 Save is not the click target at ' + w + 'x' + h + '@' + scale + ' ' + JSON.stringify(hit));
    }
    await page.locator('#game-menu [data-g="save"]').click();
    await page.waitForFunction(() => /saved/i.test((document.querySelector('#toasts .toast') || {}).textContent || ''));

    await page.evaluate(() => {
      const game = window.__menuDebug.game();
      game.state.needs.hunger = 8;
      game.state.needs.energy = 8;
      game.state.injuries = [{ tier: 'minor', daysLeft: 1, source: 'hunt' }];
      const menu = document.getElementById('game-menu');
      if (menu) menu.hidden = true;
      game.render();
    });
    await fit(1280, 720, 1);
    const hud = await page.evaluate(() => {
      const hits = (a, b) => a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 1 && a.b > b.t + 1;
      const rect = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
      const needs = [...document.querySelectorAll('#game-hud .need')].map((el) => ({ id: el.dataset.need, ...rect(el) }));
      const labels = [...document.querySelectorAll('#game-hud .need-value')].filter((el) => (el.innerText || '').trim());
      const overlaps = [];
      for (const label of labels) {
        const box = rect(label);
        for (const need of needs) {
          if (label.closest('.need') === document.querySelector('.need-' + need.id)) continue;
          if (hits(box, need)) overlaps.push(label.innerText + '|' + need.id);
        }
      }
      const menu = rect(document.querySelector('[data-g="openMenu"]'));
      const chip = document.querySelector('.chip');
      const chipBox = chip ? rect(chip) : null;
      const shell = rect(document.querySelector('.shell-top'));
      return { overlaps, chip: chipBox, menu, shell, vw: window.innerWidth, vh: window.innerHeight };
    });
    assert.deepStrictEqual(hud.overlaps, [], 'B-01 Low overlaps another need');
    assert.ok(hud.chip, 'B-02 injury chip missing');
    assert.ok(hud.chip.r <= hud.vw + 1 && hud.chip.l >= -1, 'B-02 chip off-window ' + JSON.stringify(hud.chip));
    assert.ok(!hits(hud.chip, hud.menu), 'B-02 chip covers Menu');
    assert.ok(hud.chip.t >= hud.shell.t - 1 && hud.chip.b <= hud.shell.b + 1, 'B-02 chip outside the HUD');

    await page.evaluate(() => document.querySelector('[data-g="pickTravel"]').click());
    await page.mouse.move(2, 2);
    const pre = await page.evaluate(() => {
      const el = [...document.querySelectorAll('#game-actions .sheet-travel button')].find((b) => b.offsetParent);
      if (!el) return null;
      const s = getComputedStyle(el);
      return { outline: s.outlineStyle, text: (el.innerText || '').slice(0, 40), focused: el.classList.contains('focused') };
    });
    assert.ok(pre, 'B-09 no travel option');
    assert.strictEqual(pre.outline, 'none', 'B-09 travel option is pre-highlighted ' + JSON.stringify(pre));
    await page.evaluate(() => {
      const el = [...document.querySelectorAll('#game-actions .sheet-travel button')].find((b) => !b.hidden && !b.disabled);
      if (el) el.click();
    });
    await page.mouse.move(3, 3);
    const cont = await page.evaluate(() => {
      const el = document.querySelector('[data-g="continue"], [data-g="advanceBeat"], button.primary');
      if (!el) return { outline: 'none' };
      return { outline: getComputedStyle(el).outlineStyle, text: (el.innerText || '').slice(0, 24) };
    });
    if (cont.text) assert.strictEqual(cont.outline, 'none', 'B-09 ring stuck after mouse ' + JSON.stringify(cont));

    await page.evaluate(() => {
      const game = window.__menuDebug.game();
      game.state.phase = 'day';
      game.state.pending = null;
      game.render();
    });
    await fit(1600, 900, 1);
    const wide = await box('#tutorial-card');
    await fit(1280, 720, 1);
    const narrow = await box('#tutorial-card');
    const fresh = await page.evaluate(() => {
      window.__menuDebug.game().render();
      const el = document.getElementById('tutorial-card');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) };
    });
    assert.ok(narrow && fresh, 'B-11 tutorial card missing');
    assert.ok(Math.abs(narrow.l - fresh.l) <= 8 && Math.abs(narrow.t - fresh.t) <= 8, 'B-11 tip stayed at the old size ' + JSON.stringify(narrow) + ' vs ' + JSON.stringify(fresh));
    assert.ok(narrow.l >= 0 && narrow.r <= 1280 && narrow.t >= 0 && narrow.b <= 720, 'B-11 tip off-window');
    const title = await box('.home-panel-title, #place-drawer, #home-panel');
    if (title) assert.ok(!hits(narrow, title), 'B-11 tip covers the place panel ' + JSON.stringify(narrow));

    await fit(1366, 768, 1.25);
    const nav = await page.evaluate(() => {
      const rail = document.getElementById('home-nav');
      const buttons = [...rail.querySelectorAll('button')];
      const last = buttons[buttons.length - 1];
      last.scrollIntoView({ block: 'nearest' });
      const r = last.getBoundingClientRect();
      const box = rail.getBoundingClientRect();
      return { t: r.top, b: r.bottom, rt: box.top, rb: box.bottom, text: (last.innerText || '').trim() };
    });
    assert.ok(nav.t >= nav.rt - 2 && nav.b <= nav.rb + 2, 'B-06 last nav item clipped ' + JSON.stringify(nav));

    await page.evaluate(() => document.querySelector('#home-nav [data-view="map"]').click());
    await page.evaluate(() => document.querySelector('[data-g="openMenu"]').click());
    await page.locator('#game-menu [data-g="save"]').click();
    await page.waitForTimeout(60);
    const toast = await page.evaluate(() => {
      const hits = (a, b) => a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 1 && a.b > b.t + 1;
      const rect = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
      const el = document.querySelector('#toasts .toast');
      if (!el) return { missing: true };
      const box = rect(el);
      const nodes = [...document.querySelectorAll('.region-node, #goal-strip, .goal-line')].map(rect).filter((r) => r.w > 4 && r.h > 4);
      return { text: el.textContent, overlaps: nodes.filter((n) => hits(box, n)).length };
    });
    assert.ok(!toast.missing && /saved/i.test(toast.text || ''), 'B-10 no save toast');
    assert.strictEqual(toast.overlaps, 0, 'B-10 toast covers the map or the goal');

    console.log('tracker ui e2e ok');
  } finally {
    await app.close();
  }
})().catch((err) => { console.error(err); process.exit(1); });
