/**
 * Hover, focus-visible, active, and selected highlights stay inside the control
 * and inside its nearest scroll or clip container.
 */
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '..', '..');
const shots = '/opt/cursor/artifacts/ui-overflow/anna/after';
fs.mkdirSync(shots, { recursive: true });

const CASES = [[1280, 720, 1], [1280, 720, 1.5], [1366, 768, 1], [1366, 768, 1.5], [1600, 900, 1], [1920, 1080, 1.5], [3440, 1440, 1], [853, 480, 1], [1280, 800, 1.25]];

(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sabre-highlight-'));
  const app = await electron.launch({
    executablePath: require('electron'),
    args: ['--no-sandbox', root],
    env: { ...process.env, SABRETOOTH_USERDATA: ud }
  });
  const page = await app.firstWindow();
  const client = await page.context().newCDPSession(page);
  await client.send('DOM.enable');
  await client.send('CSS.enable');
  const fit = async (w, h, scale) => {
    await app.evaluate(({ BrowserWindow }, box) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.setFullScreen(false);
      win.setContentSize(box.w, box.h);
    }, { w, h });
    await page.evaluate((v) => window.__menuDebug.setUiScale(v), scale);
    await page.waitForTimeout(50);
  };
  const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); };
  const read = (selector) => page.evaluate((selector) => {
    const el = document.querySelector(selector);
    if (!el) return [];
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || s.display === 'none') return [];
    let left = r.left;
    let right = r.right;
    let top = r.top;
    let bottom = r.bottom;
    const width = s.outlineStyle === 'none' ? 0 : (parseFloat(s.outlineWidth) || 0);
    const offset = parseFloat(s.outlineOffset) || 0;
    if (width > 0) {
      const out = offset + width;
      left -= out; right += out; top -= out; bottom += out;
    }
    const shadow = s.boxShadow && s.boxShadow !== 'none' ? s.boxShadow : '';
    if (shadow) {
      for (const part of shadow.split(/,(?![^(]*\))/)) {
        if (/inset/.test(part)) continue;
        const nums = part.match(/-?\d+\.?\d*px/g) || [];
        const spread = nums.length >= 3 ? parseFloat(nums[nums.length - 1]) : 0;
        const blur = nums.length >= 4 ? parseFloat(nums[nums.length - 2]) : 0;
        const extra = Math.max(0, spread) + blur;
        if (extra > 0.5) { left -= extra; right += extra; top -= extra; bottom += extra; }
      }
    }
    const ring = { left, right, top, bottom };
    const inside = (a, b, slop) => a.left >= b.left - slop && a.top >= b.top - slop && a.right <= b.right + slop && a.bottom <= b.bottom + slop;
    let clip = el.parentElement;
    while (clip && clip !== document.body) {
      const cs = getComputedStyle(clip);
      if (/(auto|scroll|hidden|clip)/.test(cs.overflow + cs.overflowX + cs.overflowY)) break;
      clip = clip.parentElement;
    }
    const clipBox = (clip || document.documentElement).getBoundingClientRect();
    const label = ((el.innerText || el.getAttribute('aria-label') || el.id || '').trim()).slice(0, 32);
    const issues = [];
    if (!inside(ring, r, 1)) issues.push('outside ' + label);
    else if (!inside(ring, clipBox, 2)) issues.push('clipped ' + label);
    return issues;
  }, selector);
  const tag = () => page.evaluate(() => {
    document.querySelectorAll('[data-hl]').forEach((el) => el.removeAttribute('data-hl'));
    const screen = document.querySelector('.screen.active') || document;
    const nodes = [...screen.querySelectorAll('button, a, input, select, textarea, summary, [role="tab"], .card')].filter((el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== 'none' && s.visibility !== 'hidden' && !el.hidden && r.width > 2 && r.height > 2;
    });
    nodes.forEach((el, i) => { el.setAttribute('data-hl', String(i)); });
    return nodes.length;
  });
  const force = async (selector, pseudos) => {
    const doc = await client.send('DOM.getDocument', { depth: 0, pierce: true });
    const found = await client.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
    if (!found.nodeId) return;
    await client.send('CSS.forcePseudoState', { nodeId: found.nodeId, forcedPseudoClasses: pseudos });
  };
  const walk = async (where) => {
    const count = await tag();
    console.log('walk', where, count);
    const bad = [];
    for (let i = 0; i < count; i++) {
      const selector = `[data-hl="${i}"]`;
      await page.locator(selector).evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
      for (const [name, pseudos] of [['hover', ['hover']], ['focus', ['focus-visible']], ['active', ['active']]]) {
        await force(selector, pseudos);
        const found = await read(selector);
        await force(selector, []);
        if (found.length) bad.push(where + ' ' + name + ' ' + found[0]);
      }
      await page.locator(selector).evaluate((el) => {
        el.classList.add('focused', 'selected');
        el.setAttribute('aria-selected', 'true');
      });
      const selected = await read(selector);
      await page.locator(selector).evaluate((el) => {
        el.classList.remove('focused', 'selected');
        el.removeAttribute('aria-selected');
      });
      if (selected.length) bad.push(where + ' selected ' + selected[0]);
      if (bad.length > 6) break;
    }
    assert.deepStrictEqual(bad, [], bad.join('; '));
  };
  try {
    await page.waitForFunction(() => window.__menuDebug);
    await page.evaluate(() => window.__menuDebug.show('settings'));
    await fit(1280, 720, 1);
    await walk('settings');
    await page.evaluate(() => window.__menuDebug.show('newGame'));
    await fit(1366, 768, 1);
    await walk('newGame');
    await page.evaluate((n) => window.__menuDebug.setGameSeed(n), 11);
    await page.evaluate(() => window.__menuDebug.show('root'));
    await page.mouse.move(2, 2);
    await press('Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'newGameSetup');
    await press('ArrowUp', 'Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'creator');
    await fit(1600, 900, 1);
    await walk('creator');
    await press('ArrowUp', 'Enter', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter');
    await page.waitForFunction(() => window.__menuDebug.state().state === 'game');
    await page.evaluate(() => {
      const game = window.__menuDebug.game();
      game.state.cat.name = 'Wintermoon of the Long Frost';
      game.render();
    });
    for (const [w, h, scale] of CASES) {
      await fit(w, h, scale);
      await page.evaluate(() => window.__menuDebug.game().render());
      await walk('game-' + w + 'x' + h + '@' + scale);
      if ((w === 1280 && h === 720 && scale === 1) || (w === 1366 && scale === 1) || (w === 3440 && scale === 1)) {
        await page.locator('[data-g="openMenu"]').hover({ force: true });
        await page.screenshot({ path: path.join(shots, `highlight-${w}x${h}.png`) });
      }
    }
    console.log('highlight e2e ok');
  } finally {
    await app.close();
  }
})().catch((err) => { console.error(err); process.exit(1); });
