/** Live hunt and hyena choices are clicked at their centre, and the story stays inside the card. */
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
  const choiceCount = () => page.locator('#game-event .event-choices button').count();
  const measure = (index) => page.evaluate((i) => {
    const buttons = [...document.querySelectorAll('#game-event .event-choices button')];
    const btn = buttons[i];
    const card = document.querySelector('#game-event .encounter-card');
    const copy = document.querySelector('#game-event .story-copy');
    const row = document.querySelector('#game-event .story-row');
    const rowR = row.getBoundingClientRect();
    const save = document.querySelector('#game-event [data-g="save"]');
    if (!btn || !card || !copy || !row || !save) return { missing: true };
    const r = btn.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    const hitName = hit ? [hit.tagName, hit.id, hit.className, (hit.innerText || '').trim().slice(0, 60)].join('|') : 'none';
    const cr = card.getBoundingClientRect();
    const copyR = copy.getBoundingClientRect();
    const paras = [...copy.querySelectorAll('p')];
    const sr = save.getBoundingClientRect();
    const saveHit = document.elementFromPoint(sr.left + sr.width / 2, sr.top + sr.height / 2);
    const inView = r.width > 8 && r.height > 8 && r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1;
    return {
      text: (btn.innerText || '').trim().slice(0, 48),
      cx, cy, inView,
      self: !!(hit && (hit === btn || btn.contains(hit))),
      hitName,
      sw: btn.scrollWidth,
      cw: btn.clientWidth,
      storyPast: copyR.right > cr.right + 1 || paras.some((p) => p.getBoundingClientRect().right > cr.right + 1 || p.scrollWidth > p.clientWidth + 1),
      overflow: getComputedStyle(copy).overflowY,
      saveIn: sr.width > 8 && sr.top >= -1 && sr.left >= -1 && sr.bottom <= innerHeight + 1 && sr.right <= innerWidth + 1,
      saveSelf: !!(saveHit && saveHit.closest && saveHit.closest('[data-g="save"]')),
      top: r.top,
      bottom: r.bottom,
      saveTop: sr.top,
      rowTop: rowR.top,
      rowBottom: rowR.bottom,
      inRow: cy >= rowR.top + 2 && cy <= rowR.bottom - 2,
      pos: getComputedStyle(btn).position,
      scrollTop: row.scrollTop,
      parent: btn.parentElement && btn.parentElement.className
    };
  }, index);
  const wheelToward = async (info) => {
    const spot = await page.evaluate(() => {
      const row = document.querySelector('#game-event .story-copy') || document.querySelector('#game-event .story-row');
      const r = row.getBoundingClientRect();
      const x = Math.min(innerWidth - 8, Math.max(8, r.left + 28));
      for (let y = r.top + 10; y < r.bottom - 8; y += 10) {
        const hit = document.elementFromPoint(x, y);
        if (hit && (hit === row || row.contains(hit))) return { x, y };
      }
      return { x, y: Math.min(innerHeight - 8, Math.max(8, r.top + 16)) };
    });
    await page.mouse.move(spot.x, spot.y);
    const delta = info.cy < info.rowTop + 4 ? -140 : 140;
    await page.mouse.wheel(0, delta);
    await frames();
  };
  const checkCard = async (label) => {
    const n = await choiceCount();
    assert.ok(n > 0, label + ' has no choices');
    const snap = await page.evaluate(() => {
      const s = window.__menuDebug.game().state;
      return JSON.stringify({ phase: s.phase, pending: s.pending, encounters: s.encounters });
    });
    for (let i = 0; i < n; i++) {
      let seen = null;
      for (let spin = 0; spin < 14; spin++) {
        seen = await measure(i);
        if (!seen.missing && seen.inView && seen.inRow && seen.self && seen.sw <= seen.cw + 1 && !seen.storyPast && seen.overflow === 'auto' && seen.saveIn && seen.saveSelf) break;
        await wheelToward(seen);
      }
      assert.ok(seen && !seen.missing, label + ' choice ' + i + ' missing');
      assert.strictEqual(seen.overflow, 'auto', label + ' story does not scroll');
      assert.ok(!seen.storyPast, label + ' story wider than the card');
      assert.ok(seen.saveIn && seen.saveSelf, label + ' Save is not pinned ' + JSON.stringify(seen));
      assert.ok(seen.inView, label + ' choice off screen ' + seen.text);
      assert.ok(seen.self, label + ' centre is not the choice ' + seen.hitName);
      assert.ok(seen.sw <= seen.cw + 1, label + ' label truncated ' + seen.text + ' ' + seen.sw + '>' + seen.cw);
      await page.mouse.click(seen.cx, seen.cy);
      await frames();
      await page.evaluate((raw) => {
        const back = JSON.parse(raw);
        const game = window.__menuDebug.game();
        const s = game.state;
        s.phase = back.phase;
        s.pending = back.pending;
        s.encounters = back.encounters;
        game.render();
      }, snap);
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
      await checkCard('hunt ' + w + 'x' + h + '@' + scale);
    }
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
      await checkCard('hyena ' + w + 'x' + h + '@' + scale);
    }
    console.log('encounter scroll e2e ok');
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(ud, { recursive: true, force: true });
  }
})().catch((err) => { console.error(err); process.exit(1); });
