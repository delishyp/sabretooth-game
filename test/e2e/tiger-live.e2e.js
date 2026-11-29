/**
 * Live tiger portraits in the Electron window.
 *
 * Tracker: from a display,
 *   xvfb-run -a node test/e2e/tiger-live.e2e.js
 * or the full suite (`npm run test:e2e`), which includes this file.
 *
 * In the open window the same path is
 *   await __menuDebug.showTigerProof({ place, sex, coat })
 * places: creator, picker, directory, dialogue, event, viewer.
 * The saved allele stays faintstripe. The picture is the r4.5 stack, shown as an img.
 */
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Tiger = require('../../src/renderer/js/tiger-stack');

const root = path.join(__dirname, '..', '..');
const refOut = path.join(root, 'qa', 'tiger45', 'ref', 'out');
const refIg = path.join(root, 'qa', 'tiger45', 'ref', 'ig');
const COATS = ['tan', 'sandy', 'brown', 'gray', 'pale', 'black'];

function launch(ud) {
  return electron.launch({
    executablePath: require('electron'),
    args: ['--no-sandbox', '--force-device-scale-factor=1', root],
    env: { ...process.env, SABRETOOTH_USERDATA: ud, SABRETOOTH_MENU_UNLOCK: '1' }
  });
}

function headRect(width, height) {
  const box = { x: 0.5856, y: 0, w: 0.4144, h: 0.5525 };
  const sx = Math.min(width - 1, Math.max(0, Math.round(box.x * width)));
  const sy = Math.min(height - 1, Math.max(0, Math.round(box.y * height)));
  const sw = Math.max(1, Math.min(width - sx, Math.round(box.w * width)));
  const sh = Math.max(1, Math.min(height - sy, Math.round(box.h * height)));
  return { sx, sy, sw, sh };
}

function channelDiff(got, gx, gy, ref, rx, ry, w, h) {
  let max = 0;
  const gs = got.samples, rs = ref.samples, gc = got.channels, rc = ref.channels;
  const n = Math.min(gc, rc);
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const gi = ((gy + row) * got.width + (gx + col)) * gc;
      const ri = ((ry + row) * ref.width + (rx + col)) * rc;
      for (let c = 0; c < n; c++) max = Math.max(max, Math.abs(gs[gi + c] - rs[ri + c]));
    }
  }
  return max;
}

function rgbOf(decoded, x, y, w, h) {
  const ch = decoded.channels;
  const out = new Uint8Array(w * h * 3);
  const s = decoded.samples;
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const si = ((y + row) * decoded.width + (x + col)) * ch;
      const di = (row * w + col) * 3;
      out[di] = s[si];
      out[di + 1] = s[si + 1];
      out[di + 2] = s[si + 2];
    }
  }
  return out;
}

async function maxDiff(actual, file) {
  const decoded = await Tiger.decodePng(fs.readFileSync(file));
  const ref = decoded.samples;
  if (ref.length !== actual.length) return { max: -1, note: 'size ' + actual.length + ' vs ' + ref.length };
  let max = 0;
  let changed = 0;
  for (let i = 0; i < ref.length; i++) {
    const d = Math.abs(ref[i] - actual[i]);
    if (d) changed++;
    if (d > max) max = d;
  }
  return { max, changed };
}

async function diffBitmap(dataUrl, sex, coat) {
  const png = Buffer.from(String(dataUrl).split(',')[1], 'base64');
  const got = await Tiger.decodePng(png);
  const ref = await Tiger.decodePng(fs.readFileSync(path.join(refOut, sex + '-' + coat + '-tiger45.png')));
  if (got.width === ref.width && got.height === ref.height) return channelDiff(got, 0, 0, ref, 0, 0, got.width, got.height);
  const r = headRect(ref.width, ref.height);
  if (got.width !== r.sw || got.height !== r.sh) return -1;
  return channelDiff(got, 0, 0, ref, r.sx, r.sy, r.sw, r.sh);
}

(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sabre-tiger-'));
  const app = await launch(ud);
  const page = await app.firstWindow();
  const fails = [];
  try {
    await page.waitForFunction(() => window.__menuDebug);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1920, 1080));
    await page.setViewportSize({ width: 1920, height: 1080 }).catch(() => {});

    const igDiff = {};
    for (const sex of ['female', 'male']) {
      for (const coat of COATS) {
        const proof = await page.evaluate((args) => window.__menuDebug.showTigerProof(args), { place: 'creator', sex, coat });
        assert.strictEqual(proof.gene, 'faintstripe', sex + ' ' + coat + ' gene');
        await page.waitForFunction(() => {
          const img = document.querySelector('#creator-portrait');
          return img && !img.hidden && img.naturalWidth === 1152;
        }, null, { timeout: 20000 });
        const dataUrl = await page.evaluate(() => document.querySelector('#creator-portrait').src);
        const png = Buffer.from(dataUrl.split(',')[1], 'base64');
        const got = await Tiger.decodePng(png);
        const full = await maxDiff(got.samples, path.join(refOut, sex + '-' + coat + '-tiger45.png'));
        assert.strictEqual(full.max, 0, sex + ' ' + coat + ' full ' + full.max);
        if (sex === 'female' && coat === 'tan') {
          assert.strictEqual(proof.markings, 'faintstripe');
          const label = await page.evaluate(() => {
            const row = document.querySelector('[data-row="markings"] .crow-val');
            return row ? row.textContent : '';
          });
          assert.strictEqual(label, 'Tiger', 'creator label');
        }

        // Official tracker-r45 geometry: a body-level img at 565.6×424.2 CSS, page crop (8, 22, 574, 446) = 566×424.
        // The creator rule is width/height !important, so the probe sits on document.body, outside that rule.
        await page.evaluate(() => {
          const src = document.querySelector('#creator-portrait');
          let probe = document.getElementById('tiger-ig-probe');
          if (!probe) {
            probe = document.createElement('img');
            probe.id = 'tiger-ig-probe';
            probe.alt = '';
            document.body.appendChild(probe);
          }
          probe.src = src.src;
          probe.style.setProperty('position', 'fixed', 'important');
          probe.style.setProperty('left', '8px', 'important');
          probe.style.setProperty('top', '22px', 'important');
          probe.style.setProperty('width', '565.6px', 'important');
          probe.style.setProperty('height', '424.2px', 'important');
          probe.style.setProperty('max-width', 'none', 'important');
          probe.style.setProperty('max-height', 'none', 'important');
          probe.style.setProperty('object-fit', 'fill', 'important');
          probe.style.setProperty('margin', '0', 'important');
          probe.style.setProperty('padding', '0', 'important');
          probe.style.setProperty('border', '0', 'important');
          probe.style.setProperty('background', '#0c0907', 'important');
          probe.style.setProperty('z-index', '99999', 'important');
          probe.style.setProperty('display', 'block', 'important');
        });
        await page.waitForFunction(() => {
          const probe = document.getElementById('tiger-ig-probe');
          return probe && probe.complete && probe.naturalWidth === 1152;
        });
        const shot = await page.screenshot({ type: 'png' });
        const shotPx = await Tiger.decodePng(shot);
        const ig = await Tiger.decodePng(fs.readFileSync(path.join(refIg, sex + '-' + coat + '.png')));
        let max = -1;
        const cw = 566, ch = 424, cx = 8, cy = 22;
        if (shotPx.width >= cx + cw && shotPx.height >= cy + ch && ig.width === cw && ig.height === ch) {
          const got = rgbOf(shotPx, cx, cy, cw, ch);
          const ref = rgbOf(ig, 0, 0, cw, ch);
          max = 0;
          for (let i = 0; i < ref.length; i++) max = Math.max(max, Math.abs(ref[i] - got[i]));
        }
        igDiff[sex + '-' + coat] = { max, shot: shotPx.width + 'x' + shotPx.height };
        if (max !== 0) fails.push(sex + '-' + coat + ' ig ' + max + ' ' + shotPx.width + 'x' + shotPx.height);
      }
    }
    console.log('tiger live 566 diff ' + JSON.stringify(igDiff));
    await page.evaluate(() => {
      const probe = document.getElementById('tiger-ig-probe');
      if (probe) probe.remove();
      const img = document.querySelector('#creator-portrait');
      if (img) img.removeAttribute('style');
    });

    async function placeShots(place, npcId) {
      await page.waitForFunction((args) => {
        const ready = (node) => {
          if (!node) return false;
          const img = node.tagName === 'IMG' ? node : node.parentElement && node.parentElement.querySelector(':scope > img.portrait-bitmap');
          return !!(img && !img.hidden && img.naturalWidth);
        };
        const p = args.place;
        if (p === 'picker' || p === 'creator') return ready(document.querySelector('#creator-portrait'));
        if (p === 'viewer') return ready(document.querySelector('#cat-viewer-bitmap'));
        if (p === 'directory') return ready(document.querySelector('#met-player')) && ready(document.getElementById('met-' + args.npcId));
        if (p === 'dialogue') return !!document.querySelector('.conversation-card') && ready(document.querySelector('#event-head-player')) && ready(document.querySelector('#event-head'));
        if (p === 'event') return ready(document.querySelector('#event-head')) && ready(document.querySelector('.event-card .is-player canvas'));
        return false;
      }, { place, npcId }, { timeout: 15000 });
      return page.evaluate((args) => {
        const p = args.place;
        const npcId = args.npcId;
        const shot = (node, role) => {
          if (!node) return { role, missing: true };
          const img = node.tagName === 'IMG' ? node : node.parentElement && node.parentElement.querySelector(':scope > img.portrait-bitmap');
          const standin = node.tagName === 'IMG' ? null : node.parentElement && node.parentElement.querySelector('img.headshot');
          if (!img || img.hidden || !img.naturalWidth) return { role, missing: true, standin: !!standin };
          return { role, src: img.src, w: img.naturalWidth, h: img.naturalHeight, standin: !!standin };
        };
        if (p === 'picker' || p === 'creator') {
          const label = document.querySelector('[data-row="markings"] .crow-val');
          return { label: label && label.textContent, shots: [shot(document.querySelector('#creator-portrait'), 'player')] };
        }
        if (p === 'viewer') return { shots: [shot(document.querySelector('#cat-viewer-bitmap'), 'npc')] };
        if (p === 'directory') {
          return { shots: [shot(document.querySelector('#met-player'), 'player'), shot(document.getElementById('met-' + npcId), 'npc')] };
        }
        if (p === 'dialogue') return { shots: [shot(document.querySelector('#event-head-player'), 'player'), shot(document.querySelector('#event-head'), 'npc')] };
        return { shots: [shot(document.querySelector('.event-card .is-player canvas'), 'player'), shot(document.querySelector('#event-head'), 'npc')] };
      }, { place, npcId });
    }

    const places = ['picker', 'directory', 'dialogue', 'event', 'viewer'];
    for (const place of places) {
      const proof = await page.evaluate((p) => window.__menuDebug.showTigerProof({ place: p, sex: 'female', coat: 'tan', npcCoat: 'black' }), place);
      assert.notStrictEqual(proof.screen, 'root', place + ' fell back to the title');
      assert.strictEqual(proof.gene, 'faintstripe', place + ' gene');
      const grabbed = await placeShots(place, proof.npcId);
      if (place === 'picker') {
        assert.strictEqual(proof.markings, 'faintstripe');
        assert.strictEqual(grabbed.label, 'Tiger');
      }
      for (const shot of grabbed.shots) {
        assert.strictEqual(shot.missing, undefined, place + ' ' + shot.role + ' missing');
        assert.strictEqual(shot.standin, false, place + ' ' + shot.role + ' stand-in');
        const sex = shot.role === 'npc' ? proof.npcSex : 'female';
        const coat = shot.role === 'npc' ? proof.npcCoat : 'tan';
        const max = await diffBitmap(shot.src, sex, coat);
        assert.strictEqual(max, 0, place + ' ' + shot.role + ' ' + sex + '-' + coat + ' max ' + max + ' ' + shot.w + 'x' + shot.h);
      }
    }

    const saved = await page.evaluate(() => JSON.parse(JSON.stringify(window.__menuDebug.game().state)));
    assert.strictEqual(saved.cat.genes.loci.marking[0], 'faintstripe');
    await page.evaluate((state) => window.__menuDebug.reloadGame(state), saved);
    const reloaded = await page.evaluate(() => window.__menuDebug.showTigerProof({ place: 'event', sex: 'female', coat: 'tan', npcCoat: 'black' }));
    assert.strictEqual(reloaded.gene, 'faintstripe', 'reload kept the allele');
    const again = await placeShots('event', reloaded.npcId);
    for (const shot of again.shots) {
      const sex = shot.role === 'npc' ? reloaded.npcSex : 'female';
      const coat = shot.role === 'npc' ? reloaded.npcCoat : 'tan';
      const max = await diffBitmap(shot.src, sex, coat);
      assert.strictEqual(max, 0, 'reload ' + shot.role + ' max ' + max);
    }
    await page.evaluate(() => window.__menuDebug.showTigerProof({ place: 'creator', sex: 'female', coat: 'tan' }));
    const tigerLabel = await page.evaluate(() => {
      const cap = document.getElementById('stand-in-art');
      const row = document.querySelector('.look-chips .stand-in');
      return { cap: !!(cap && cap.hidden), row: !!(row && row.hidden) };
    });
    assert.strictEqual(tigerLabel.cap, true, 'preview Stand-in art stays visible on a tiger');
    assert.strictEqual(tigerLabel.row, true, 'picker Stand-in art stays visible on a tiger');
    await page.evaluate(() => window.__menuDebug.creatorLook({ markings: 'spotted', coat: 'tan', staticArt: true }));
    const otherLabel = await page.evaluate(() => {
      const cap = document.getElementById('stand-in-art');
      return !!(cap && !cap.hidden);
    });
    assert.strictEqual(otherLabel, true, 'Stand-in art hidden on a non-tiger coat');
    await page.evaluate(() => window.__menuDebug.creatorLook({ markings: 'faintstripe', coat: 'tan', sex: 'female' }));
    await page.waitForFunction(() => {
      const node = document.querySelector('.pic-row .pic i');
      return node && String(node.style.backgroundImage || '').indexOf('data:') >= 0;
    }, null, { timeout: 20000 });

    await page.evaluate(() => window.__menuDebug.showTigerProof({ place: 'dialogue', sex: 'female', coat: 'tan', npcCoat: 'black' }));
    const moss = await page.evaluate(() => {
      const g = window.__menuDebug.game();
      const s = g.state;
      const npcId = Object.keys(s.npcs)[0];
      const n = s.npcs[npcId];
      n.name = 'Mosslight';
      n.genes = null;
      n.look = { markings: 'faintstripe', sex: n.sex };
      n.portraitId = 'cat-6e2d788dd48ff440';
      s.phase = 'conversation';
      s.pending = null;
      if (!s.conversation) s.conversation = { schema: 1, slotDay: null, sequence: 0, ledger: [], pending: null, cats: {} };
      s.conversation.pending = { catId: npcId, nodeId: 'opening', transcript: [], showingTerminal: false, presentation: null };
      g.render();
      return { npcId, sex: n.sex };
    });
    await page.waitForFunction(() => {
      const frame = document.getElementById('event-head') && document.getElementById('event-head').parentElement;
      if (!frame || frame.querySelector('img.headshot')) return false;
      const img = frame.querySelector('img.portrait-bitmap');
      return !!(img && !img.hidden && img.naturalWidth > 0);
    }, null, { timeout: 20000 });
    const mossArt = await page.evaluate(() => {
      const frame = document.getElementById('event-head').parentElement;
      const img = frame.querySelector('img.portrait-bitmap');
      const s = window.__menuDebug.game().state;
      const n = s.npcs[Object.keys(s.npcs)[0]];
      return { src: img.src, genes: n.genes, markings: n.look && n.look.markings };
    });
    assert.strictEqual(mossArt.genes, null, 'Mosslight gained genes');
    assert.strictEqual(mossArt.markings, 'faintstripe');
    const mossMax = await diffBitmap(mossArt.src, moss.sex === 'male' ? 'male' : 'female', 'brown');
    assert.strictEqual(mossMax, 0, 'Mosslight head ' + mossMax);

    if (fails.length) {
      console.error(fails.join('\n'));
      process.exitCode = 1;
    } else console.log('tiger live e2e ok');
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(ud, { recursive: true, force: true });
  }
  if (process.exitCode) process.exit(process.exitCode);
})().catch((err) => { console.error(err); process.exit(1); });
