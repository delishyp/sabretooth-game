/**
 * HUD stays two rows at 1280x720, art and events sit under the bar,
 * and Save stays clickable while the action sheet is open.
 */
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '..', '..');

(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sabre-hud-'));
  const app = await electron.launch({
    executablePath: require('electron'),
    args: ['--no-sandbox', root],
    env: { ...process.env, SABRETOOTH_USERDATA: ud }
  });
  const page = await app.firstWindow();
  const frames = () => page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));
  const fit = async (w, h, scale) => {
    await app.evaluate(({ BrowserWindow }, box) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.setFullScreen(false);
      if (win.isMaximized()) win.unmaximize();
      win.setContentSize(box.w, box.h);
    }, { w, h });
    if (scale) await page.evaluate((v) => window.__menuDebug.setUiScale(v), scale);
    await frames();
  };
  const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); };
  try {
    await page.waitForFunction(() => window.__menuDebug);
    await page.mouse.move(2, 2);
    await page.evaluate((n) => window.__menuDebug.setGameSeed(n), 4);
    await press('Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'newGameSetup');
    await fit(1280, 720, 1);
    const begin = await page.locator('[data-nav="begin"]').boundingBox();
    assert.ok(begin && begin.y >= 0 && begin.y + begin.height <= 720, 'B-04 Begin ' + JSON.stringify(begin));
    await press('ArrowUp', 'Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'creator');
    await frames();
    const hintCover = await page.evaluate(() => {
      const hint = document.getElementById('creator-hint');
      const chip = document.querySelector('#creator-panel button, #creator-panel .chip');
      if (!hint || !chip) return false;
      const a = hint.getBoundingClientRect();
      const b = chip.getBoundingClientRect();
      return a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
    });
    assert.strictEqual(hintCover, false, 'B-05 hint covers a colour');
    const look = await page.locator('#creator-actions [data-cnav="next"]').boundingBox();
    assert.ok(look && look.y + look.height <= 720, 'B-05 Look actions ' + JSON.stringify(look));
    await page.locator('[data-cnav="next"]').click();
    await page.locator('[data-cnav="next"]').click();
    await page.locator('[data-cnav="next"]').click();
    await page.locator('[data-cnav="start"]').click();
    await page.waitForFunction(() => window.__menuDebug.state().state === 'game');
    await fit(1280, 720, 1);
    const bar = await page.locator('.shell-top').boundingBox();
    assert.ok(bar && bar.height <= 110, 'HUD height ' + (bar && bar.height));
    await page.evaluate(() => {
      const box = document.getElementById('game-actions');
      if (box) box.hidden = false;
      const menu = document.getElementById('game-menu');
      if (menu) menu.hidden = false;
    });
    await frames();
    const sizes = [[1280, 720], [1366, 768], [1600, 900], [1920, 1080], [853, 480]];
    for (const [w, h] of sizes) {
      await fit(w, h, 1);
      await page.evaluate(() => {
        const box = document.getElementById('game-actions');
        if (box) box.hidden = false;
        const menu = document.getElementById('game-menu');
        if (menu) menu.hidden = false;
      });
      await frames();
      const hit = await page.evaluate(() => {
        const save = document.querySelector('#game-menu [data-g="save"]');
        if (!save) return false;
        const r = save.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!(top && top.closest && top.closest('[data-g="save"]')) && r.bottom <= window.innerHeight && r.top >= 0;
      });
      assert.ok(hit, 'B-03 Save not clickable at ' + w + 'x' + h);
    }
    await page.locator('#game-menu [data-g="save"]').click();
    await page.waitForFunction(() => /saved/i.test((document.querySelector('#toasts .toast') || {}).textContent || ''));
    await page.evaluate(() => {
      const game = window.__menuDebug.game();
      game.state.needs.thirst = 20;
      game.state.needs.health = 20;
      game.state.day += 1;
      const box = document.getElementById('game-actions');
      if (box) box.hidden = false;
      game.render();
    });
    await frames();
    assert.strictEqual(await page.locator('#game-actions').isHidden(), true, 'sheet stayed open after the day changed');
    const urgent = await page.locator('.urgent-line').innerText();
    assert.strictEqual(urgent, 'Find water before you go on.');
    await page.evaluate(() => document.querySelector('[data-g="openActions"]').click());
    await page.evaluate(() => document.querySelector('[data-g="pickTravel"]').click());
    await frames();
    const waters = await page.evaluate(() => {
      const rows = window.__menuDebug.game().available.travel || [];
      const buttons = [...document.querySelectorAll('#game-actions .sheet-travel button[data-region]')];
      return buttons.map((b) => {
        const row = rows.find((item) => item.to === b.dataset.region);
        const visited = (window.__menuDebug.game().state.map.visited || []).includes(b.dataset.region);
        const wet = !!(row && row.water);
        const word = visited ? (wet ? 'Water' : 'No water') : (wet ? 'Smells of water' : 'Smells dry');
        return { region: b.dataset.region, water: b.dataset.water, text: b.innerText, wet, word };
      });
    });
    assert.ok(waters.length > 0, 'no travel buttons');
    for (const row of waters) {
      assert.strictEqual(row.water, row.wet ? 'yes' : 'no', row.region);
      assert.ok(row.text.includes(row.word), row.text);
      assert.ok(!/\d/.test(row.word));
    }
    await fit(853, 480, 1);
    const short = await page.evaluate(() => {
      const shell = document.querySelector('.shell-top').getBoundingClientRect();
      const card = document.querySelector('#game-event');
      const cardBox = card && !card.hidden ? card.getBoundingClientRect() : null;
      return { shell: shell.height, limit: window.innerHeight * 0.25, cardTop: cardBox && cardBox.top, shellBottom: shell.bottom };
    });
    assert.ok(short.shell <= short.limit + 1, 'compact HUD ' + short.shell + ' > ' + short.limit);
    await page.evaluate(() => {
      const spec = { id: 'encounter.cave_hyena.v1', asset: 'cave-hyena.png', name: 'Cave hyena', line: 'A cave hyena stands over a carcass.' };
      const s = window.__menuDebug.game().state;
      window.__menuDebug.gamePatch({
        phase: 'encounter',
        report: null,
        encounters: { pending: { encounterId: spec.id, encounterInstanceId: 'e2e', assetId: spec.asset, displayName: spec.name, regionId: s.region, absDay: s.day, nodeId: 'opening', lines: [{ kind: 'narration', text: spec.line }], choices: [], terminal: false, forecast: { tier: 'partial' } } }
      });
      window.__menuDebug.game().render();
    });
    await fit(1280, 720, 1);
    const enc = await page.evaluate(() => {
      const hits = (a, b) => a && b && a.width > 2 && b.width > 2 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const shell = document.querySelector('.shell-top').getBoundingClientRect();
      const arts = [...document.querySelectorAll('.scene-actor canvas, .scene-actor img')].map((el) => el.getBoundingClientRect());
      const over = arts.filter((r) => hits(r, shell)).length;
      const choices = [...document.querySelectorAll('#game-event button')].map((el) => {
        const r = el.getBoundingClientRect();
        return { text: (el.innerText || '').slice(0, 24), top: r.top, bottom: r.bottom, h: window.innerHeight };
      });
      const menu = document.getElementById('game-menu');
      if (menu) menu.hidden = false;
      const save = document.querySelector('#game-menu [data-g="save"]').getBoundingClientRect();
      return { over, choices, saveTop: save.top, saveBottom: save.bottom, h: window.innerHeight, cardTop: document.querySelector('#game-event').getBoundingClientRect().top, shellBottom: shell.bottom };
    });
    assert.strictEqual(enc.over, 0, 'art intersects the bar');
    assert.ok(enc.cardTop >= enc.shellBottom - 1, 'event card overlaps the bar');
    assert.ok(enc.saveTop >= 0 && enc.saveBottom <= enc.h, 'Save off screen');
    for (const choice of enc.choices) {
      assert.ok(choice.bottom <= choice.h + 1 && choice.top >= 0, 'choice off screen ' + choice.text);
    }
    await fit(853, 480, 1);
    const lowCard = await page.evaluate(() => {
      const shell = document.querySelector('.shell-top').getBoundingClientRect();
      const card = document.querySelector('#game-event').getBoundingClientRect();
      return { cardTop: card.top, shellBottom: shell.bottom };
    });
    assert.ok(lowCard.cardTop >= lowCard.shellBottom - 1, '853 event overlaps bar');
    await page.evaluate(() => {
      const game = window.__menuDebug.game();
      game.state.phase = 'day';
      if (game.state.encounters) game.state.encounters.pending = null;
      for (const id of ['hc02', 'hc03', 'bf02', 'bf03', 'mw02']) if (game.state.npcs[id]) game.state.npcs[id].met = true;
      game.render();
    });
    await page.locator('#home-nav [data-view="cats"]').click();
    await frames();
    await fit(1280, 720, 1);
    await page.evaluate(() => window.__menuDebug.game().render());
    await frames();
    const rows = await page.evaluate(() => {
      const dock = document.querySelector('.home-dock').getBoundingClientRect();
      return [...document.querySelectorAll('.met-cat .portrait-expand')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.top >= dock.top - 1 && r.bottom <= dock.bottom + 1 && r.height > 8;
      }).length;
    });
    assert.ok(rows >= 3, 'smilodons rows ' + rows);
    console.log('hud fit e2e ok');
  } finally {
    await app.close();
  }
})().catch((err) => { console.error(err); process.exit(1); });
