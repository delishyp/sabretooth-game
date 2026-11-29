/**
 * Crossing the first season tick must autosave. The AI world is plain data,
 * so the IPC clone does not throw.
 */
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '..', '..');

(async () => {
  const errors = [];
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sabre-ai-save-'));
  const app = await electron.launch({
    executablePath: require('electron'),
    args: ['--no-sandbox', root],
    env: { ...process.env, SABRETOOTH_USERDATA: ud }
  });
  const page = await app.firstWindow();
  page.on('pageerror', (err) => errors.push(String(err)));
  const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); };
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
      const game = window.__menuDebug.game();
      const s = game.state;
      s.day = 21;
      s.phase = 'day';
      s.pending = null;
      s.dead = null;
      s.over = false;
      s.needs = { health: 90, hunger: 90, thirst: 90, energy: 90 };
      s.counters = { starving: 0, parched: 0 };
      if (!s.records) s.records = {};
      s.records.seasonEndShown = true;
      s.records.pride = { id: 'pride-e2e', name: 'Years', territory: 'highcrag' };
      s.records.matePair = { mateId: 'hc01' };
      const mate = s.npcs.hc01;
      if (mate) {
        mate.met = true;
        mate.dead = false;
      }
      game.render();
    });
    if (await page.locator('#game-actions').isHidden()) await page.locator('[data-g="openActions"]').click();
    await page.locator('[data-g="rest"]').click();
    await page.waitForFunction(() => !window.__menuDebug.game().busy, null, { timeout: 8000 });
    for (let i = 0; i < 8; i++) {
      const phase = await page.evaluate(() => window.__menuDebug.game().state.phase);
      if (phase === 'day' || phase === 'over') break;
      const button = page.locator('#game-event [data-g="continue"], #game-event [data-g="advanceBeat"], #day-end [data-g="dismissReport"]').first();
      if (!(await button.count())) break;
      await button.click();
      await page.waitForFunction(() => !window.__menuDebug.game().busy, null, { timeout: 8000 });
    }
    const saved = await page.evaluate(() => {
      const s = window.__menuDebug.game().state;
      structuredClone(s);
      JSON.parse(JSON.stringify(s));
      return { day: s.day, ai: !!(s.records.breeding && s.records.breeding.ai), world: !!(s.records.breeding && s.records.breeding.ai && s.records.breeding.ai.world) };
    });
    assert.ok(saved.day >= 22, 'did not finish the day-21 tick, day ' + saved.day);
    assert.strictEqual(saved.ai, true);
    assert.strictEqual(saved.world, false);
    assert.deepStrictEqual(errors.filter((line) => /clone|DataClone|related is not a function|assertPlainState/i.test(line)), []);
    const auto = JSON.parse(fs.readFileSync(path.join(ud, 'saves', 'run-0', 'save-0', 'game.json'), 'utf8'));
    assert.ok(auto.day >= 22);
    assert.ok(auto.records.breeding.ai.kin);
    assert.ok(!auto.records.breeding.ai.world);
    console.log('ai autosave e2e ok');
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(ud, { recursive: true, force: true });
  }
})().catch((err) => { console.error(err); process.exit(1); });
