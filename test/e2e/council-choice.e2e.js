/**
 * PF-02: the first council choice sits under the dialogue and inside the event
 * box on first paint at 1920, 2560 and 3440 with UI scale 1.5.
 */
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '..', '..');
const shots = '/opt/cursor/artifacts/ui-overflow/recheck';
fs.mkdirSync(shots, { recursive: true });

const WIDE = [[1920, 1080], [2560, 1440], [3440, 1440]];

(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sabre-council-choice-'));
  const app = await electron.launch({
    executablePath: require('electron'),
    args: ['--no-sandbox', root],
    env: { ...process.env, SABRETOOTH_USERDATA: ud }
  });
  const page = await app.firstWindow();
  const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); };
  const fit = async (w, h) => {
    await app.evaluate(({ BrowserWindow }, box) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.setFullScreen(false);
      win.setContentSize(box.w, box.h);
    }, { w, h });
    await page.evaluate(() => window.__menuDebug.setUiScale(1.5));
    await page.waitForTimeout(80);
  };
  try {
    await page.waitForFunction(() => window.__menuDebug);
    await page.evaluate((n) => window.__menuDebug.setGameSeed(n), 11);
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
      s.records.pride = { id: 'pride-e2e', name: 'Ash' };
      delete s.records.lastCouncilSeason;
      game.render();
    });
    await fit(1920, 1080);
    await page.evaluate(() => document.querySelector('[data-g="nav"][data-view="councils"]').click());
    await page.locator('.council-screen [data-g="leaderCouncil"]').click();
    await page.waitForFunction(() => !window.__menuDebug.game().busy, null, { timeout: 8000 });
    for (let i = 0; i < 24 && !(await page.locator('#game-event [data-choice="stay_out"]').count()); i++) {
      await page.locator('#game-event [data-g="advanceBeat"]').first().click();
      await page.waitForFunction(() => !window.__menuDebug.game().busy, null, { timeout: 8000 });
    }
    for (const [w, h] of WIDE) {
      await fit(w, h);
      const gap = await page.evaluate(() => {
        const event = document.getElementById('game-event');
        event.scrollTop = 0;
        const beat = document.querySelector('.event-card.is-council .event-beat');
        const choice = document.querySelector('.event-card.is-council .event-choices button');
        const box = beat.getBoundingClientRect();
        const choiceBox = choice.getBoundingClientRect();
        const view = event.getBoundingClientRect();
        return {
          gap: choiceBox.top - box.bottom,
          inside: choiceBox.top >= view.top - 1 && choiceBox.bottom <= view.bottom + 1 && choiceBox.left >= view.left - 1 && choiceBox.right <= view.right + 1
        };
      });
      assert.ok(gap.gap >= 0, w + ' gap ' + gap.gap);
      assert.ok(gap.inside, w + ' choice hidden ' + JSON.stringify(gap));
      await page.screenshot({ path: path.join(shots, `council-${w}x${h}-150.png`) });
    }
    console.log('council choice e2e ok');
  } finally {
    await app.close();
  }
})().catch((err) => { console.error(err); process.exit(1); });
