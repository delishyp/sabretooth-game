/** Live hunt and hyena cards keep Save on screen and let the last choice scroll into a click. */
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '..', '..');

(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sabre-enc-'));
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
  const cardFit = async (label) => {
    const before = await page.evaluate(() => {
      const row = document.querySelector('#game-event .story-row');
      const choices = [...document.querySelectorAll('#game-event .event-choices button')];
      const last = choices[choices.length - 1];
      const save = document.querySelector('#game-event [data-g="save"]');
      if (!row || !last || !save) return { missing: true };
      const oy = getComputedStyle(row).overflowY;
      return {
        overflow: oy,
        scroll: row.scrollHeight > row.clientHeight + 4,
        last: last.dataset.choice || last.dataset.g || '',
        text: (document.querySelector('#game-event') || {}).innerText || ''
      };
    });
    assert.ok(!before.missing, label + ' missing card parts');
    assert.strictEqual(before.overflow, 'auto', label + ' body does not scroll');
    assert.ok(before.text.length > 80, label + ' card text is too short');
    if (before.scroll) {
      const row = page.locator('#game-event .story-row');
      await row.focus();
      await page.keyboard.press('End');
      await page.mouse.move(640, 400);
      await page.mouse.wheel(0, 400);
      await frames();
    }
    await page.evaluate(() => {
      const last = [...document.querySelectorAll('#game-event .event-choices button')].pop();
      if (last) last.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    await frames();
    const hit = await page.evaluate(() => {
      const save = document.querySelector('#game-event [data-g="save"]');
      const last = [...document.querySelectorAll('#game-event .event-choices button')].pop();
      const box = (el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height };
      };
      const inside = (r) => r.h > 8 && r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1;
      const point = (el) => {
        const r = el.getBoundingClientRect();
        return document.elementFromPoint(r.left + r.width / 2, Math.min(r.bottom - 4, Math.max(r.top + 4, innerHeight / 2)));
      };
      const evEl = document.querySelector('#game-event');
      const ev = evEl.getBoundingClientRect();
      const card = document.querySelector('#game-event .encounter-card').getBoundingClientRect();
      const row = document.querySelector('#game-event .story-row');
      return {
        saveIn: inside(box(save)),
        lastIn: inside(box(last)),
        saveHit: !!(point(save) && point(save).closest && point(save).closest('[data-g="save"]')),
        save: box(save),
        ev: { top: Math.round(ev.top), bottom: Math.round(ev.bottom), h: Math.round(ev.height) },
        card: { top: Math.round(card.top), bottom: Math.round(card.bottom), h: Math.round(card.height) },
        row: row ? getComputedStyle(row).overflowY : '',
        H: innerHeight
      };
    });
    assert.ok(hit.saveIn, label + ' Save is outside the viewport ' + JSON.stringify(hit));
    assert.ok(hit.saveHit, label + ' Save is not clickable');
    assert.ok(hit.lastIn, label + ' last choice is outside the viewport');
    await page.locator('#game-event [data-g="save"]').click();
    await page.waitForFunction(() => /saved/i.test((document.querySelector('#toasts .toast') || {}).textContent || ''));
  };
  const clickLast = async (label) => {
    const last = page.locator('#game-event .event-choices button').last();
    await last.scrollIntoViewIfNeeded();
    const choice = await last.getAttribute('data-choice');
    await last.click();
    await frames();
    const moved = await page.evaluate((id) => {
      const s = window.__menuDebug.game().state;
      const pending = s.encounters && s.encounters.pending;
      return !pending || pending.nodeId !== 'opening' || pending.choiceId === id || s.phase !== 'encounter';
    }, choice);
    assert.ok(moved, label + ' last choice did not click');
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
    await page.evaluate(() => {
      const actions = document.getElementById('game-actions');
      if (actions && actions.hidden) {
        const open = document.querySelector('[data-g="openActions"]');
        if (open) open.click();
      }
      const hunt = document.querySelector('[data-g="pickHunt"]');
      if (hunt) hunt.click();
    });
    await page.waitForSelector('[data-g="hunt"][data-size="small"]');
    await page.evaluate(() => document.querySelector('[data-g="hunt"][data-size="small"]').click());
    await page.waitForFunction(() => /antlers spread wide/.test((document.querySelector('#game-event') || {}).innerText || ''));
    for (const [w, h, scale] of [[1280, 720, 1], [1280, 720, 1.5], [853, 480, 1], [853, 480, 1.5]]) {
      await fit(w, h, scale);
      await page.evaluate(() => window.__menuDebug.game().render());
      await frames();
      await cardFit('hunt ' + w + 'x' + h + '@' + scale);
    }
    await fit(853, 480, 1.5);
    await clickLast('hunt');
    await page.evaluate(() => {
      const game = window.__menuDebug.game();
      const s = game.state;
      s.region = 'twin_forks';
      s.phase = 'day';
      s.pending = null;
      s.report = null;
      if (!s.map.visited.includes('twin_forks')) s.map.visited.push('twin_forks');
      if (!s.map.discovered.includes('twin_forks')) s.map.discovered.push('twin_forks');
      if (s.npcs.hc05) { s.npcs.hc05.dead = false; s.npcs.hc05.met = true; }
      s.encounters.log = (s.encounters.log || []).filter((row) => row.encounterId !== 'encounter.cave_hyena.v1');
      s.encounters.pending = null;
      game.render();
    });
    await page.evaluate(() => {
      const actions = document.getElementById('game-actions');
      if (actions && actions.hidden) {
        const open = document.querySelector('[data-g="openActions"]');
        if (open) open.click();
      }
      const rest = document.querySelector('[data-g="rest"]');
      if (rest) rest.click();
    });
    await page.evaluate(() => window.__menuDebug.game().render());
    await page.waitForFunction(() => /cave hyena stands over a carcass/.test((document.querySelector('#game-event') || {}).innerText || ''));
    for (const [w, h, scale] of [[1280, 720, 1], [1280, 720, 1.5], [853, 480, 1], [853, 480, 1.5]]) {
      await fit(w, h, scale);
      await page.evaluate(() => window.__menuDebug.game().render());
      await frames();
      await cardFit('hyena ' + w + 'x' + h + '@' + scale);
    }
    await fit(853, 480, 1.5);
    await clickLast('hyena');
    console.log('encounter scroll e2e ok');
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(ud, { recursive: true, force: true });
  }
})().catch((err) => { console.error(err); process.exit(1); });
