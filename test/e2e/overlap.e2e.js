/**
 * Stack rules for every overlay, at 853×480, 1280×720 and 1920×1080, ×100% and ×150%.
 *
 * The stack, not each surface, owns Escape, Back, outside clicks, hit testing, and z-order.
 * z-index is 100 + stack index * 10. A full-bleed catch sits under the top surface.
 * Escape pops one surface. game.back() runs only when nothing dismissable is on top.
 * Closing returns focus to the control that opened the surface.
 *
 *   OVERLAP_FAST=1 xvfb-run -a node test/e2e/overlap.e2e.js
 *   xvfb-run -a node test/e2e/overlap.e2e.js
 *
 * 150% is a real device scale (--force-device-scale-factor=1.5), not setUiScale.
 * One session leaves SABRETOOTH_MENU_UNLOCK unset and uses the fixture saves.
 */
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const outDir = path.join(root, 'qa', 'overlap-e2e');
const ALL_SIZES = [[853, 480], [1280, 720], [1920, 1080]];
const SESSIONS = process.env.OVERLAP_FAST
  ? [{ dsf: 1, unlock: '1', sizes: [[1280, 720]] }]
  : [
      { dsf: 1, unlock: '1', sizes: ALL_SIZES },
      { dsf: 1.5, unlock: '1', sizes: ALL_SIZES },
      { dsf: 1, unlock: '', sizes: [[1280, 720]] }
    ];

async function runSession(session) {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sabre-overlap-'));
  const env = { ...process.env, SABRETOOTH_USERDATA: ud };
  if (session.unlock) env.SABRETOOTH_MENU_UNLOCK = session.unlock;
  else delete env.SABRETOOTH_MENU_UNLOCK;
  const app = await electron.launch({
    executablePath: require('electron'),
    args: ['--no-sandbox', '--force-device-scale-factor=' + session.dsf, root],
    env
  });
  const page = await app.firstWindow();
  const fails = [];
  const shot = async (name) => {
    const file = path.join(outDir, name.replace(/[^\w.()-]+/g, '_') + '.png');
    await page.screenshot({ path: file }).catch(() => {});
    return file;
  };

  async function fit(w, h) {
    await app.evaluate(({ BrowserWindow }, box) => {
      BrowserWindow.getAllWindows()[0].setContentSize(box.w, box.h);
    }, { w, h });
    await page.waitForTimeout(60);
  }

  async function read() {
    return page.evaluate(() => {
      const shown = (el) => {
        if (!el || el.hidden) return false;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const r = el.getBoundingClientRect();
        return r.width > 2 && r.height > 2;
      };
      const ownZ = (el) => {
        if (!el) return 0;
        const zi = getComputedStyle(el).zIndex;
        const v = Number(zi);
        return zi !== 'auto' && !Number.isNaN(v) ? v : 0;
      };
      const zOf = (el) => {
        if (!el) return 0;
        let z = 0;
        let n = el;
        while (n && n !== document.documentElement) {
          z = Math.max(z, ownZ(n));
          n = n.parentElement;
        }
        return z;
      };
      const focusEl = document.querySelector('.focused') || document.activeElement;
      const focus = focusEl ? (focusEl.id || (focusEl.dataset && (focusEl.dataset.g || focusEl.dataset.action)) || (focusEl.textContent || '').trim().slice(0, 40)) : '';
      const menu = document.getElementById('game-menu');
      const sheet = document.getElementById('game-actions');
      const card = document.getElementById('game-event');
      const day = document.getElementById('day-end');
      const tip = document.getElementById('tutorial-card');
      const viewer = document.getElementById('cat-viewer');
      const perk = document.getElementById('perk-modal');
      const dialog = document.getElementById('dialog');
      const order = window.Surfaces ? window.Surfaces.order() : [];
      const top = order[order.length - 1] || null;
      const roots = {
        menu, sheet, card, 'day-end': day, tip, viewer, perk, dialog,
        directory: document.getElementById('home-panel'),
        lore: document.getElementById('home-panel'),
        settings: document.querySelector('.screen[data-screen="settings"].active'),
        inspect: document.getElementById('encounter-inspect')
      };
      const z = {};
      const own = {};
      Object.keys(roots).forEach((id) => { if (shown(roots[id])) { z[id] = zOf(roots[id]); own[id] = ownZ(roots[id]); } });
      const hitAt = (x, y) => {
        const el = document.elementFromPoint(x, y);
        if (!el) return null;
        return {
          id: el.id || '',
          g: (el.dataset && (el.dataset.g || el.dataset.action)) || '',
          surface: el.closest('#game-menu') ? 'menu'
            : el.closest('#tutorial-card') ? 'tip'
            : el.closest('#perk-modal') ? 'perk'
            : el.closest('#cat-viewer') ? 'viewer'
            : el.closest('#dialog') ? 'dialog'
            : el.closest('#game-actions') ? 'sheet'
            : el.closest('#game-event') ? 'card'
            : el.closest('#day-end') ? 'day-end'
            : el.closest('#encounter-inspect') ? 'inspect'
            : el.closest('.screen[data-screen="settings"]') ? 'settings'
            : el.closest('#home-panel') ? 'panel'
            : el.id === 'surface-catch' ? 'catch' : ''
        };
      };
      return {
        state: window.__menuDebug.state().state,
        order, top, z, own, focus,
        open: {
          menu: shown(menu),
          sheet: shown(sheet),
          card: shown(card),
          day: shown(day),
          tip: shown(tip),
          viewer: shown(viewer),
          perk: shown(perk),
          dialog: shown(dialog)
        },
        menuRect: shown(menu) ? menu.getBoundingClientRect().toJSON() : null,
        tipRect: shown(tip) ? tip.getBoundingClientRect().toJSON() : null,
        perkRect: shown(perk) ? perk.getBoundingClientRect().toJSON() : null,
        menuBtn: (() => {
          const b = document.querySelector('[data-g="openMenu"]');
          if (!b) return null;
          const r = b.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, hit: hitAt(r.left + r.width / 2, r.top + r.height / 2) };
        })(),
        saveBtn: (() => {
          const b = document.querySelector('[data-g="save"]');
          if (!b) return null;
          const r = b.getBoundingClientRect();
          if (r.width < 2) return null;
          return { hit: hitAt(r.left + r.width / 2, r.top + r.height / 2) };
        })(),
        lore: !!document.querySelector('#home-panel .lore-book'),
        directory: !!document.querySelector('#home-panel .home-cats'),
        drawer: !!(document.getElementById('place-drawer') && document.getElementById('place-drawer').open),
        settings: !!document.querySelector('.screen[data-screen="settings"].active'),
        dupes: {
          menu: document.querySelectorAll('#game-menu').length,
          viewer: document.querySelectorAll('#cat-viewer').length,
          dialog: document.querySelectorAll('#dialog').length,
          sheet: document.querySelectorAll('#game-actions').length
        },
        interactive: order.filter((id) => {
          const el = roots[id] || (id === 'settings' ? document.querySelector('.screen[data-screen="settings"].active') : null);
          return el && shown(el) && !el.inert;
        }),
        topHit: (() => {
          const el = roots[top] || (top === 'settings' ? document.querySelector('.screen[data-screen="settings"].active') : null);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return hitAt(r.left + r.width / 2, r.top + r.height / 2);
        })()
      };
    });
  }

  async function reset() {
    await page.evaluate(() => {
      window.__menuDebug.show('game');
      const g = window.__menuDebug.game();
      const s = g.state;
      if (window.Tutorial) window.Tutorial.turnOff(s);
      s.phase = 'day';
      s.pending = null;
      s.report = null;
      s.over = false;
      s.dead = null;
      s.conversation = s.conversation || {};
      s.conversation.pending = null;
      if (s.records && s.records.playerSkills) {
        s.records.playerSkills.modalOpen = false;
        s.records.playerSkills.waiting = [];
      }
      const npc = s.npcs && (s.npcs.hc01 || Object.values(s.npcs)[0]);
      if (npc) npc.met = true;
      g.render();
      const home = document.querySelector('[data-g="nav"][data-view="home"]');
      if (home && home.getAttribute('aria-disabled') !== 'true') home.click();
      ['cat-viewer', 'encounter-inspect', 'dialog', 'game-menu', 'game-actions'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.hidden = true;
      });
      const perk = document.getElementById('perk-modal');
      if (perk) perk.remove();
      const tip = document.getElementById('tutorial-card');
      if (tip) tip.remove();
      if (window.Surfaces) window.Surfaces.sync();
    });
  }

  async function open(id) {
    await page.evaluate((which) => {
      const g = window.__menuDebug.game();
      const s = g.state;
      const npc = s.npcs.hc01 || Object.values(s.npcs)[0];
      if (which === 'card') {
        s.phase = 'event';
        s.report = null;
        s.pending = { eventId: 'slice.region.split_rock', hostile: false, choiceId: null };
        s.conversation.pending = null;
        g.render();
      } else if (which === 'day') {
        s.phase = 'day';
        s.pending = null;
        s.conversation.pending = null;
        s.report = { day: s.day || 1, region: s.region, lines: [{ k: 'rest', energy: 40 }], action: 'rest' };
        g.render();
      } else if (which === 'tip') {
        s.tutorial = s.tutorial || {};
        s.tutorial.enabled = true;
        s.tutorial.off = false;
        s.tutorial.guidedDone = true;
        s.tutorial.active = { kind: 'tip', id: 'tip.place.home' };
        document.documentElement.dataset.surfaceTip = '1';
        g.render();
      } else if (which === 'menu') {
        const menu = document.getElementById('game-menu');
        const btn = document.querySelector('[data-g="openMenu"]');
        if (menu && menu.hidden) {
          menu.hidden = false;
          if (window.Surfaces) window.Surfaces.note('menu', btn);
        }
      } else if (which === 'sheet') {
        const box = document.getElementById('game-actions');
        const btn = document.querySelector('[data-g="openActions"]');
        if (box) box.hidden = false;
        if (window.Surfaces) window.Surfaces.note('sheet', btn);
        g.render();
        if (box) box.hidden = false;
        if (window.Surfaces) window.Surfaces.note('sheet', btn);
      } else if (which === 'perk') {
        s.records = s.records || {};
        s.records.playerSkills = {
          modalOpen: true,
          xp: { display: 100, charm: 0, standing: 0 },
          perks: { display: [], standing: [] },
          waiting: [{ skill: 'display', milestone: 1 }],
          today: { day: s.day, display: 0, charm: 0, standing: 0 },
          lastPrimary: null, lastPrimaryDay: null, streak: 0,
          aptitude: { courtship: 100 }, aptitudeSource: 'overlap', receipts: []
        };
        g.render();
      }
    }, id);
    await page.waitForTimeout(40);
  }

  function check(name, cond, detail) {
    if (!cond) fails.push(name + (detail ? ' ' + detail : ''));
  }

  async function domFocus() {
    return page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body || el === document.documentElement) return '';
      return el.id || (el.dataset && (el.dataset.g || el.dataset.action)) || '';
    });
  }

  async function shutMenu(tag, name) {
    await page.mouse.move(2, 2);
    await page.locator('[data-g="openMenu"]').click();
    await page.waitForTimeout(40);
    const snap = await read();
    const active = await domFocus();
    check(tag + ' ' + name + ' menu button', !snap.open.menu && snap.state === 'game' && active === 'openMenu', active + ' ' + snap.focus + ' ' + JSON.stringify(snap.open));
    return snap;
  }

  function zRises(order, own) {
    const zs = order.map((id) => own[id] || 0).filter((z) => z > 0);
    for (let i = 1; i < zs.length; i++) if (zs[i] <= zs[i - 1]) return false;
    return zs.length > 0;
  }

  async function viewerArt(name) {
    const art = await page.evaluate(() => {
      const img = document.getElementById('cat-viewer-bitmap');
      const box = document.querySelector('#cat-viewer .cat-viewer-box');
      if (!img || !box || img.hidden) return { ok: false, reason: 'no-img' };
      const r = img.getBoundingClientRect();
      const br = box.getBoundingClientRect();
      if (!img.complete || img.naturalWidth < 1000) return { ok: false, reason: 'small', w: img.naturalWidth, complete: img.complete };
      const sample = document.createElement('canvas');
      const sw = 48;
      const sh = 48;
      sample.width = sw;
      sample.height = sh;
      sample.getContext('2d').drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, 0, 0, sw, sh);
      const data = sample.getContext('2d').getImageData(0, 0, sw, sh).data;
      let n = 0;
      let ink = 0;
      for (let i = 0; i < data.length; i += 16) {
        n += 1;
        const blank = Math.abs(data[i] - 12) + Math.abs(data[i + 1] - 9) + Math.abs(data[i + 2] - 7) < 18;
        if (!blank && data[i + 3] > 16) ink += 1;
      }
      return {
        ok: true,
        nw: img.naturalWidth,
        nh: img.naturalHeight,
        fillW: Math.round(100 * r.width / br.width),
        fillH: Math.round(100 * r.height / br.height),
        ink: n ? Math.round(100 * ink / n) : 0
      };
    });
    check(name + ' plate', art.ok && art.nw >= 1000, JSON.stringify(art));
    check(name + ' fills', art.ok && art.fillW >= 50 && art.fillH >= 50, JSON.stringify(art));
    check(name + ' painted', art.ok && art.ink >= 35, JSON.stringify(art));
  }

  async function openExpand(sel) {
    const started = Date.now();
    await page.evaluate((s) => {
      const b = document.querySelector(s);
      if (b) b.click();
    }, sel);
    await page.waitForFunction(() => {
      const img = document.getElementById('cat-viewer-bitmap');
      return !!(img && !img.hidden && img.complete && img.naturalWidth >= 1000);
    }, null, { timeout: 3000 });
    check(sel + ' within 3s', Date.now() - started <= 3000, String(Date.now() - started));
  }

  async function showCats() {
    await page.evaluate(() => {
      const b = document.querySelector('[data-g="nav"][data-view="cats"]');
      if (b) b.click();
    });
  }

  async function topRules(name, top) {
    const snap = await read();
    check(name + ' top', snap.top === top, JSON.stringify(snap.order));
    check(name + ' one', snap.interactive.length === 1 && snap.interactive[0] === top, JSON.stringify(snap.interactive));
    check(name + ' hit', !!(snap.topHit && snap.topHit.surface === top), JSON.stringify(snap.topHit));
    check(name + ' z', zRises(snap.order, snap.own), JSON.stringify(snap.order) + ' ' + JSON.stringify(snap.own));
    check(name + ' single', Object.values(snap.dupes).every((n) => n <= 1), JSON.stringify(snap.dupes));
    return snap;
  }

  try {
    await page.waitForFunction(() => window.__menuDebug);
    await page.locator('[data-action="newGame"]').click();
    await page.waitForFunction(() => window.__menuDebug.state().state === 'newGameSetup');
    await page.locator('[data-nav="begin"]').click();
    await page.waitForFunction(() => window.__menuDebug.state().state === 'creator');
    for (const k of ['ArrowUp', 'Enter', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter']) await page.keyboard.press(k);
    await page.waitForFunction(() => window.__menuDebug.state().state === 'game');

    for (const [w, h] of session.sizes) {
      const tag = (session.unlock ? 'unlock' : 'locked') + ' ' + w + 'x' + h + '@' + session.dsf;
      await fit(w, h);
      await reset();

      await open('day');
      await open('menu');
      await open('tip');
      let snap = await read();
      check(tag + ' nested order', snap.order.indexOf('day-end') < snap.order.indexOf('menu') && snap.order.indexOf('menu') < snap.order.indexOf('tip') && snap.top === 'tip', JSON.stringify(snap.order));
      check(tag + ' nested z', snap.own.tip > snap.own.menu && snap.own['day-end'] > 0 && snap.own.tip > snap.own['day-end'], JSON.stringify(snap.own));
      if (snap.menuBtn && snap.tipRect) {
        const under = snap.menuBtn.x >= snap.tipRect.x && snap.menuBtn.x <= snap.tipRect.x + snap.tipRect.width
          && snap.menuBtn.y >= snap.tipRect.y && snap.menuBtn.y <= snap.tipRect.y + snap.tipRect.height;
        if (under) check(tag + ' tip catches menu', snap.menuBtn.hit && snap.menuBtn.hit.surface !== 'menu', JSON.stringify(snap.menuBtn.hit));
      }
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
      snap = await read();
      check(tag + ' escape pops tip only', snap.open.menu && snap.open.day && !snap.open.tip && snap.state === 'game', JSON.stringify(snap.open) + ' ' + snap.state);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
      snap = await read();
      check(tag + ' escape pops menu only', !snap.open.menu && snap.open.day && snap.state === 'game', JSON.stringify(snap.open) + ' ' + snap.state);

      await reset();
      await open('day');
      await open('menu');
      await open('tip');
      await page.locator('[data-g="tutorialDismiss"]').click();
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' got it keeps menu and day', snap.open.menu && snap.open.day && snap.state === 'game', JSON.stringify(snap.open) + ' ' + snap.state);
      await reset();
      await open('day');
      await open('menu');
      snap = await shutMenu(tag, 'over day');
      check(tag + ' menu button leaves day', snap.open.day && !snap.open.menu, JSON.stringify(snap.open));

      await reset();
      await open('tip');
      await open('menu');
      snap = await read();
      check(tag + ' menu after tip', snap.top === 'menu' && snap.open.tip && snap.z.menu >= snap.z.tip, JSON.stringify(snap.order) + ' ' + JSON.stringify(snap.z));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
      snap = await read();
      check(tag + ' escape pops menu leaves tip', !snap.open.menu && snap.open.tip && snap.state === 'game', JSON.stringify(snap.open));
      await open('menu');
      snap = await shutMenu(tag, 'over tip');
      check(tag + ' menu button leaves tip', snap.open.tip && !snap.open.menu, JSON.stringify(snap.open));

      await reset();
      await open('sheet');
      await open('menu');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
      snap = await read();
      check(tag + ' escape menu leaves sheet', !snap.open.menu && snap.open.sheet && snap.state === 'game', JSON.stringify(snap.open) + ' ' + snap.state);
      await open('menu');
      snap = await shutMenu(tag, 'over sheet');
      check(tag + ' menu button leaves sheet', snap.open.sheet && !snap.open.menu, JSON.stringify(snap.open));
      await reset();
      await open('menu');
      await open('sheet');
      snap = await read();
      check(tag + ' sheet after menu', snap.top === 'sheet' && !snap.open.menu && snap.order.indexOf('menu') < 0, JSON.stringify(snap.order));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
      snap = await read();
      check(tag + ' escape pops sheet leaves menu', !snap.open.menu && !snap.open.sheet && snap.state === 'game', JSON.stringify(snap.open));

      await reset();
      await open('card');
      await open('menu');
      snap = await read();
      const outsideX = snap.menuRect && snap.menuRect.x > 30 ? Math.max(8, Math.round(snap.menuRect.x - 16)) : 12;
      const outsideY = snap.menuRect ? Math.round(snap.menuRect.y + Math.min(40, snap.menuRect.height / 2)) : 12;
      await page.mouse.click(outsideX, outsideY);
      await page.waitForTimeout(50);
      snap = await read();
      check(tag + ' outside closes menu only', !snap.open.menu && snap.open.card && snap.state === 'game', JSON.stringify(snap.open) + ' ' + snap.state);

      await reset();
      await open('menu');
      await open('perk');
      snap = await read();
      check(tag + ' perk above menu', snap.top === 'perk' && snap.z.perk > (snap.z.menu || 0), JSON.stringify(snap.z));
      check(tag + ' perk catch', snap.menuBtn && snap.menuBtn.hit && snap.menuBtn.hit.surface !== 'menu' && snap.menuBtn.hit.g !== 'openMenu', JSON.stringify(snap.menuBtn && snap.menuBtn.hit));
      if (snap.saveBtn) check(tag + ' perk blocks save', snap.saveBtn.hit && snap.saveBtn.hit.g !== 'save', JSON.stringify(snap.saveBtn.hit));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
      snap = await read();
      check(tag + ' escape pops perk only', !snap.open.perk && snap.open.menu && snap.state === 'game', JSON.stringify(snap.open) + ' ' + snap.state);
      await open('menu');
      await open('perk');
      await page.locator('#perk-modal [data-g="perkLater"]').click();
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' perk later leaves menu', !snap.open.perk && snap.open.menu && snap.state === 'game', JSON.stringify(snap.open) + ' ' + snap.state);

      await reset();
      await open('day');
      await open('tip');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
      snap = await read();
      check(tag + ' escape pops tip on day-end', !snap.open.tip && snap.open.day && snap.state === 'game', JSON.stringify(snap.open) + ' ' + snap.state);
      await open('day');
      await open('tip');
      await page.locator('[data-g="tutorialOff"]').click();
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' tip turn off leaves day', !snap.open.tip && snap.open.day && snap.state === 'game', JSON.stringify(snap.open) + ' ' + snap.state);
      await open('day');
      await open('tip');
      await page.locator('[data-g="tutorialDismiss"]').click();
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' got it leaves day', snap.open.day && snap.state === 'game' && !snap.open.menu, JSON.stringify(snap.open) + ' ' + snap.state);

      await reset();
      await page.locator('[data-g="nav"][data-view="lore"]').click();
      await page.locator('[data-g="openMenu"]').click();
      snap = await topRules(tag + ' menu over lore', 'menu');
      check(tag + ' lore stays', snap.lore, JSON.stringify(snap.order));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' lore escape', !snap.open.menu && snap.lore && snap.state === 'game' && /openMenu/.test(snap.focus), snap.focus + ' ' + snap.state);
      await page.locator('[data-g="openMenu"]').click();
      await page.mouse.click(12, 12, { button: 'right' });
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' lore back', !snap.open.menu && snap.lore && snap.state === 'game', snap.state + ' ' + snap.top);
      await page.locator('[data-g="openMenu"]').click();
      await page.mouse.click(12, 12);
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' lore outside', !snap.open.menu && snap.lore && snap.state === 'game', snap.state + ' ' + JSON.stringify(snap.open));
      await page.locator('[data-g="openMenu"]').click();
      snap = await shutMenu(tag, 'lore');
      check(tag + ' lore menu button keeps lore', snap.lore && !snap.open.menu, JSON.stringify(snap.open));

      await reset();
      await showCats();
      await page.locator('[data-g="openMenu"]').click();
      snap = await topRules(tag + ' menu over directory', 'menu');
      check(tag + ' directory stays', snap.directory, '');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' directory escape', !snap.open.menu && snap.directory && /openMenu/.test(snap.focus), snap.focus);
      await page.locator('[data-g="openMenu"]').click();
      await page.mouse.click(12, 12, { button: 'right' });
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' directory back', !snap.open.menu && snap.directory && snap.state === 'game', snap.state);
      await page.locator('[data-g="openMenu"]').click();
      await page.mouse.click(12, 12);
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' directory outside', !snap.open.menu && snap.directory, JSON.stringify(snap.open));
      await page.locator('[data-g="openMenu"]').click();
      snap = await shutMenu(tag, 'directory');
      check(tag + ' directory menu button keeps directory', snap.directory && !snap.open.menu, '');

      await reset();
      snap = await read();
      check(tag + ' drawer open', snap.drawer, '');
      await page.locator('[data-g="openMenu"]').click();
      snap = await topRules(tag + ' menu over drawer', 'menu');
      check(tag + ' drawer under menu', snap.drawer, '');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' drawer escape', !snap.open.menu && snap.drawer && snap.state === 'game' && /openMenu/.test(snap.focus), snap.focus + ' ' + snap.state);
      await page.locator('[data-g="openMenu"]').click();
      await page.mouse.click(12, 12);
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' drawer outside', !snap.open.menu && snap.drawer, JSON.stringify(snap.open));
      await page.locator('[data-g="openMenu"]').click();
      await page.mouse.click(12, 12, { button: 'right' });
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' drawer back', !snap.open.menu && snap.drawer && snap.state === 'game', snap.state);
      await page.locator('[data-g="openMenu"]').click();
      snap = await shutMenu(tag, 'drawer');
      check(tag + ' drawer menu button keeps drawer', snap.drawer && !snap.open.menu, '');

      await reset();
      await page.evaluate(() => {
        const g = window.__menuDebug.game();
        const s = g.state;
        const npc = s.npcs.hc01 || Object.values(s.npcs)[0];
        s.phase = 'conversation';
        s.pending = null;
        s.report = null;
        s.conversation = s.conversation || {};
        s.conversation.pending = { catId: npc.id, nodeId: 'company', instanceId: 'overlap-talk', dayResolved: false, paused: false };
        g.render();
      });
      await page.locator('[data-g="openMenu"]').click();
      snap = await topRules(tag + ' menu over dialogue', 'menu');
      check(tag + ' dialogue stays', snap.open.card, '');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' dialogue escape', !snap.open.menu && snap.open.card && snap.state === 'game' && /openMenu/.test(snap.focus), snap.focus + ' ' + snap.state);
      await page.locator('[data-g="openMenu"]').click();
      await page.mouse.click(12, 12, { button: 'right' });
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' dialogue back', !snap.open.menu && snap.open.card && snap.state === 'game', snap.state + ' ' + snap.top);
      await page.locator('[data-g="openMenu"]').click();
      await page.mouse.click(12, 12);
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' dialogue outside', !snap.open.menu && snap.open.card && snap.state === 'game', JSON.stringify(snap.open));
      await page.locator('[data-g="openMenu"]').click();
      snap = await shutMenu(tag, 'dialogue');
      check(tag + ' dialogue menu button keeps talk', snap.open.card && !snap.open.menu, JSON.stringify(snap.open));

      await reset();
      await page.evaluate(() => {
        const g = window.__menuDebug.game();
        const s = g.state;
        s.phase = 'encounter';
        s.pending = null;
        s.report = null;
        if (s.conversation) s.conversation.pending = null;
        s.encounters = s.encounters || { log: [], cooldowns: {}, pending: null };
        s.encounters.pending = {
          encounterId: 'encounter.giant_deer.v1', encounterInstanceId: 'overlap-enc',
          assetId: 'giant-deer.png', displayName: 'Giant deer', nodeId: 'opening',
          lines: [{ kind: 'narration', text: 'The deer is here.' }],
          choices: [{ id: 'leave', label: 'Back away' }]
        };
        g.render();
      });
      await page.locator('[data-g="openMenu"]').click();
      snap = await topRules(tag + ' menu over encounter', 'menu');
      check(tag + ' encounter stays', snap.open.card, '');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' encounter escape', !snap.open.menu && snap.open.card && snap.state === 'game' && /openMenu/.test(snap.focus), snap.focus);
      await page.locator('[data-g="openMenu"]').click();
      await page.mouse.click(12, 12, { button: 'right' });
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' encounter back', !snap.open.menu && snap.open.card && snap.state === 'game', snap.state);
      await page.locator('[data-g="openMenu"]').click();
      await page.mouse.click(12, 12);
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' encounter outside', !snap.open.menu && snap.open.card, JSON.stringify(snap.open));
      await page.locator('[data-g="openMenu"]').click();
      snap = await shutMenu(tag, 'encounter');
      check(tag + ' encounter menu button keeps card', snap.open.card && !snap.open.menu, JSON.stringify(snap.open));

      await page.locator('#home-nav [data-view="lore"]').hover();
      const hold = await page.evaluate(() => {
        const tip = document.getElementById('nav-lock-tip');
        const nav = [...document.querySelectorAll('#home-nav [data-view]')];
        const phase = window.__menuDebug.game().state.phase;
        return {
          phase,
          held: nav.every((b) => b.getAttribute('aria-disabled') === 'true' && b.title === 'Finish this first'),
          tip: tip && !tip.hidden ? tip.textContent : ''
        };
      });
      check(tag + ' nav hold', hold.held && hold.tip === 'Finish this first' && hold.phase === 'encounter', JSON.stringify(hold));
      await page.locator('#home-nav [data-view="lore"]').click({ force: true });
      snap = await read();
      check(tag + ' nav hold stays', snap.state === 'game' && !snap.lore && snap.open.card, snap.state + ' ' + JSON.stringify(snap.open));

      await reset();
      const sameTurn = Date.now();
      await page.evaluate(() => {
        const nav = document.querySelector('[data-g="nav"][data-view="cats"]');
        if (nav) nav.click();
        const expand = document.querySelector('#home-panel [data-g="expandCat"]');
        if (expand) expand.click();
      });
      await page.waitForFunction(() => {
        const img = document.getElementById('cat-viewer-bitmap');
        return !!(img && !img.hidden && img.complete && img.naturalWidth >= 1000);
      }, null, { timeout: 3000 });
      check(tag + ' same-turn 3s', Date.now() - sameTurn <= 3000, String(Date.now() - sameTurn));
      await viewerArt(tag + ' viewer directory');
      snap = await topRules(tag + ' viewer directory', 'viewer');
      check(tag + ' viewer over directory', snap.directory, '');
      await page.mouse.move(2, 2);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' viewer directory escape', !snap.open.viewer && snap.directory && /expandCat|Entire/.test(snap.focus), snap.focus);
      await openExpand('#home-panel [data-g="expandCat"]');
      await page.mouse.click(16, 16);
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' viewer directory outside', !snap.open.viewer && snap.directory && snap.state === 'game', snap.state + ' ' + snap.top);
      await openExpand('#home-panel [data-g="expandCat"]');
      await page.mouse.click(16, 16, { button: 'right' });
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' viewer directory back', !snap.open.viewer && snap.directory && snap.state === 'game', snap.state + ' ' + snap.top);
      await openExpand('#home-panel [data-g="expandCat"]');
      await page.locator('#cat-viewer-close').click();
      await page.waitForTimeout(40);
      snap = await read();
      const viewerFocus = await domFocus();
      check(tag + ' viewer directory close', !snap.open.viewer && snap.directory && snap.state === 'game' && viewerFocus === 'expandCat', viewerFocus + ' ' + snap.focus);

      for (const how of ['escape', 'back', 'outside', 'close']) {
        await reset();
        await showCats();
        await page.locator('[data-g="openMenu"]').click();
        await openExpand('#home-panel [data-g="expandCat"]');
        await viewerArt(tag + ' outside-menu viewer ' + how);
        snap = await read();
        check(tag + ' outside-menu viewer ' + how + ' menu closed', !snap.open.menu && snap.order.indexOf('menu') < 0, JSON.stringify(snap.order));
        check(tag + ' outside-menu viewer ' + how + ' only viewer', snap.top === 'viewer' && snap.order.filter((id) => id !== 'directory').join(',') === 'viewer', JSON.stringify(snap.order));
        await page.mouse.move(2, 2);
        if (how === 'escape') await page.keyboard.press('Escape');
        else if (how === 'back') await page.mouse.click(18, 18, { button: 'right' });
        else if (how === 'outside') await page.mouse.click(12, 12);
        else await page.locator('#cat-viewer-close').click();
        await page.waitForTimeout(40);
        snap = await read();
        const landed = await page.evaluate(() => {
          const el = document.querySelector('.focused') || document.activeElement;
          const active = document.activeElement;
          return {
            g: el ? (el.dataset.g || el.id || '') : '',
            inPanel: !!(el && el.closest && el.closest('#home-panel')),
            active: active ? (active.dataset.g || active.id || '') : '',
            activeInPanel: !!(active && active.closest && active.closest('#home-panel'))
          };
        });
        check(tag + ' outside-menu viewer ' + how + ' empty', snap.order.filter((id) => id !== 'directory').length === 0 && !snap.open.menu && !snap.open.viewer && snap.state === 'game', JSON.stringify(snap.order) + ' ' + snap.state);
        check(tag + ' outside-menu viewer ' + how + ' focus', landed.g === 'expandCat' && landed.inPanel && landed.active === 'expandCat' && landed.activeInPanel, JSON.stringify(landed));
      }

      for (const how of ['escape', 'back', 'outside', 'close']) {
        await reset();
        await page.locator('[data-g="openMenu"]').click();
        await page.evaluate(() => document.querySelector('[data-g="openActions"]').click());
        await page.waitForTimeout(40);
        snap = await read();
        check(tag + ' outside-menu sheet ' + how + ' menu closed', !snap.open.menu && snap.order.indexOf('menu') < 0 && snap.open.sheet && snap.top === 'sheet', JSON.stringify(snap.order));
        check(tag + ' outside-menu sheet ' + how + ' only sheet', snap.order.length === 1 && snap.order[0] === 'sheet', JSON.stringify(snap.order));
        await page.mouse.move(2, 2);
        if (how === 'escape') await page.keyboard.press('Escape');
        else if (how === 'back') await page.mouse.click(18, 18, { button: 'right' });
        else if (how === 'outside') await page.mouse.click(12, 12);
        else await page.locator('#game-actions [data-g="closeSheet"]').click();
        await page.waitForTimeout(40);
        snap = await read();
        const landed = await page.evaluate(() => {
          const el = document.activeElement;
          return el ? (el.id || el.dataset.g || '') : '';
        });
        check(tag + ' outside-menu sheet ' + how + ' empty', snap.order.length === 0 && !snap.open.menu && !snap.open.sheet && snap.state === 'game', JSON.stringify(snap.order) + ' ' + snap.state);
        check(tag + ' outside-menu sheet ' + how + ' focus', landed === 'day-primary' && snap.focus === 'day-primary', landed + ' ' + snap.focus);
      }

      for (const how of ['escape', 'back', 'outside', 'close']) {
        await reset();
        await page.locator('[data-g="openMenu"]').click();
        const started = Date.now();
        await page.locator('#home-expand').click();
        await page.waitForFunction(() => {
          const img = document.getElementById('cat-viewer-bitmap');
          return !!(img && !img.hidden && img.complete && img.naturalWidth >= 1000);
        }, null, { timeout: 3000 });
        check(tag + ' menu-then-viewer ' + how + ' 3s', Date.now() - started <= 3000, String(Date.now() - started));
        await viewerArt(tag + ' menu-then-viewer ' + how);
        snap = await read();
        check(tag + ' menu-then-viewer ' + how + ' menu closed', !snap.open.menu && snap.order.indexOf('menu') < 0, JSON.stringify(snap.order));
        check(tag + ' menu-then-viewer ' + how + ' only viewer', snap.order.length === 1 && snap.order[0] === 'viewer' && snap.top === 'viewer', JSON.stringify(snap.order));
        await page.mouse.move(2, 2);
        if (how === 'escape') await page.keyboard.press('Escape');
        else if (how === 'back') await page.mouse.click(18, 18, { button: 'right' });
        else if (how === 'outside') await page.mouse.click(12, 12);
        else await page.locator('#cat-viewer-close').click();
        await page.waitForTimeout(40);
        snap = await read();
        const active = await page.evaluate(() => {
          const el = document.activeElement;
          return el ? (el.dataset.g || el.id || '') : '';
        });
        check(tag + ' menu-then-viewer ' + how + ' empty', snap.order.length === 0 && !snap.open.menu && !snap.open.viewer && snap.state === 'game', JSON.stringify(snap.order) + ' ' + snap.state);
        check(tag + ' menu-then-viewer ' + how + ' focus', active === 'openMenu', active);
      }

      await reset();
      await open('card');
      await openExpand('#game-event [data-g="expandCat"], #home-expand');
      await viewerArt(tag + ' viewer event');
      snap = await topRules(tag + ' viewer event', 'viewer');
      check(tag + ' viewer over event', snap.open.card, '');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' viewer event escape', !snap.open.viewer && snap.open.card && /expandCat|Entire|home-expand/.test(snap.focus), snap.focus);
      await openExpand('#game-event [data-g="expandCat"], #home-expand');
      await page.locator('#cat-viewer-close').click();
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' viewer event close', !snap.open.viewer && snap.open.card && /expandCat|Entire|home-expand/.test(await domFocus() + ' ' + snap.focus), snap.focus);

      await reset();
      await page.evaluate(() => {
        const g = window.__menuDebug.game();
        const s = g.state;
        s.phase = 'encounter';
        s.pending = null;
        s.report = null;
        if (s.conversation) s.conversation.pending = null;
        s.encounters = s.encounters || { log: [], cooldowns: {}, pending: null };
        s.encounters.pending = {
          encounterId: 'encounter.giant_deer.v1', encounterInstanceId: 'overlap-enc-view',
          assetId: 'giant-deer.png', displayName: 'Giant deer', nodeId: 'opening',
          lines: [{ kind: 'narration', text: 'The deer is here.' }],
          choices: [{ id: 'leave', label: 'Back away' }]
        };
        g.render();
      });
      await openExpand('#home-expand');
      await viewerArt(tag + ' viewer encounter');
      snap = await topRules(tag + ' viewer encounter', 'viewer');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' viewer encounter escape', !snap.open.viewer && snap.open.card && snap.state === 'game' && /expandCat|Entire|home-expand/.test(snap.focus), snap.focus + ' ' + snap.state);
      await openExpand('#home-expand');
      await page.locator('#cat-viewer-close').click();
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' viewer encounter close', !snap.open.viewer && snap.open.card && snap.state === 'game' && /expandCat|Entire|home-expand/.test(await domFocus() + ' ' + snap.focus), snap.focus + ' ' + snap.state);

      await reset();
      await showCats();
      await openExpand('#home-panel [data-g="expandCat"]');
      await openExpand('#home-panel [data-g="expandCat"]');
      await viewerArt(tag + ' viewer twice');
      snap = await topRules(tag + ' viewer twice', 'viewer');
      await fit(w === 1920 ? 1280 : 1920, h === 1080 ? 720 : 1080);
      await viewerArt(tag + ' viewer resize');
      snap = await read();
      check(tag + ' viewer resize top', snap.top === 'viewer' && snap.open.viewer, snap.top);
      await fit(w, h);

      await reset();
      await page.locator('[data-g="openMenu"]').click();
      await page.locator('[data-g="openMenu"]').click();
      snap = await read();
      check(tag + ' menu twice', !snap.open.menu && snap.dupes.menu === 1 && snap.state === 'game', JSON.stringify(snap.open) + ' ' + snap.dupes.menu);

      await reset();
      await open('sheet');
      await open('card');
      snap = await read();
      check(tag + ' event hides sheet', snap.open.card && !snap.open.sheet && snap.top !== 'sheet' && snap.state === 'game', JSON.stringify(snap.open) + ' ' + snap.top);

      await reset();
      await page.locator('[data-g="openMenu"]').click();
      await page.locator('#game-menu [data-g="settings"]').click();
      await page.waitForFunction(() => window.__menuDebug.state().state === 'settings');
      snap = await topRules(tag + ' settings', 'settings');
      check(tag + ' settings closed menu', !snap.open.menu, JSON.stringify(snap.open));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' settings escape', snap.state === 'game' && !snap.settings && !snap.open.menu, snap.state + ' ' + JSON.stringify(snap.open));
      await page.locator('[data-g="openMenu"]').click();
      await page.locator('#game-menu [data-g="settings"]').click();
      await page.waitForFunction(() => window.__menuDebug.state().state === 'settings');
      await page.locator('.screen[data-screen="settings"] [data-action="back"]').click();
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' settings back', snap.state === 'game' && !snap.settings && !snap.open.menu, snap.state + ' ' + JSON.stringify(snap.open));

      await page.evaluate(() => window.__menuDebug.show('root'));
      await page.locator('[data-action="quit"]').click();
      snap = await topRules(tag + ' quit', 'dialog');
      check(tag + ' quit screen', snap.state === 'quitConfirm' || snap.state === 'root', snap.state);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' quit escape', !snap.open.dialog && snap.state === 'root' && /quit/.test(snap.focus), snap.focus + ' ' + snap.state);
      await page.locator('[data-action="quit"]').click();
      await page.mouse.click(12, 12, { button: 'right' });
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' quit back', !snap.open.dialog && snap.state === 'root', snap.state + ' ' + snap.top);
      await page.locator('[data-action="quit"]').click();
      await page.mouse.click(12, 12);
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' quit outside', !snap.open.dialog && snap.state === 'root', snap.state + ' ' + JSON.stringify(snap.open));
      await page.locator('[data-action="quit"]').click();
      await page.locator('#dialog-cancel').click();
      await page.waitForTimeout(40);
      snap = await read();
      check(tag + ' quit cancel', !snap.open.dialog && snap.state === 'root' && /quit/.test(await page.evaluate(() => (document.activeElement && (document.activeElement.dataset.action || document.activeElement.dataset.g)) || '')), snap.state);

      if (!fails.some((f) => f.startsWith(tag))) continue;
      await shot(tag);
    }

    await fit(1280, 720);
    await reset();
    await open('card');
    await open('menu');
    const beforeResize = await read();
    await fit(1920, 1080);
    const afterResize = await read();
    check('resize keeps stack', afterResize.top === 'menu' && afterResize.open.card && afterResize.open.menu && afterResize.state === 'game' && beforeResize.top === 'menu', JSON.stringify(afterResize.order));
    await fit(1280, 720);

    await reset();
    await page.evaluate(() => {
      const g = window.__menuDebug.game();
      const s = g.state;
      s.phase = 'event';
      s.pending = { eventId: 'slice.region.split_rock', hostile: false, choiceId: null, title: 'At the rock' };
      s.report = null;
      g.render();
    });
    await page.waitForFunction(() => {
      const src = document.getElementById('home-head') || document.getElementById('event-head');
      return !!(src && src._full);
    }, null, { timeout: 8000 }).catch(() => {});
    const openedViewer = await page.evaluate(() => {
      const src = document.getElementById('event-head') || document.getElementById('home-head');
      const box = document.getElementById('game-event');
      if (!src || !src._full || !box) return false;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.g = 'expandCat';
      btn.dataset.source = src.id;
      btn.dataset.name = 'Event cat';
      btn.textContent = 'Entire cat';
      box.append(btn);
      btn.click();
      return !document.getElementById('cat-viewer').hidden;
    });
    check('viewer from event opens', openedViewer === true, String(openedViewer));
    if (openedViewer) {
      let snap = await read();
      check('viewer stays over card', snap.open.viewer && snap.open.card && snap.top === 'viewer', JSON.stringify(snap.open) + ' ' + snap.top);
      if (snap.menuBtn) check('viewer covers menu button', snap.menuBtn.hit && (snap.menuBtn.hit.surface === 'viewer' || snap.menuBtn.hit.surface === 'catch'), JSON.stringify(snap.menuBtn.hit));
      check('viewer z above chrome', snap.z.viewer > 90, JSON.stringify(snap.z));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
      snap = await read();
      check('escape returns to expand', /expandCat|Entire/.test(snap.focus) && snap.open.card && !snap.open.viewer && snap.state === 'game', snap.focus + ' ' + JSON.stringify(snap.open));
    }

    await reset();
    await page.locator('[data-g="openMenu"]').click();
    await page.locator('#game-menu [data-g="settings"]').click();
    await page.waitForFunction(() => window.__menuDebug.state().state === 'settings');
    await page.locator('[data-action="resetTab"]').click();
    await page.waitForTimeout(40);
    let snap = await read();
    check('reset dialog open', snap.open.dialog && snap.top === 'dialog' && snap.state === 'settings', snap.state + ' ' + snap.top);
    await page.mouse.click(12, 12);
    await page.waitForTimeout(50);
    snap = await read();
    check('outside closes dialog only', !snap.open.dialog && snap.state === 'settings', snap.state + ' ' + JSON.stringify(snap.open));
    await page.locator('[data-action="resetTab"]').click();
    await page.waitForTimeout(40);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(50);
    snap = await read();
    check('escape dialog focus reset', !snap.open.dialog && snap.state === 'settings' && /resetTab|Reset/.test(snap.focus), snap.focus + ' ' + snap.state);
    await page.locator('[data-action="resetTab"]').click();
    await page.waitForTimeout(40);
    await page.locator('#dialog-cancel').click();
    await page.waitForTimeout(40);
    snap = await read();
    check('cancel dialog focus reset', !snap.open.dialog && snap.state === 'settings' && /resetTab|Reset/.test(await domFocus() + ' ' + snap.focus), snap.focus + ' ' + snap.state);

    await fit(1280, 720);
    const fixtures = await page.evaluate(async () => {
      const out = {};
      out.tip = await window.__menuDebug.loadOverlapFixture('dialogue-tip');
      const tip = document.getElementById('tutorial-card');
      const talk = document.getElementById('game-event');
      out.tipOpen = !!(tip && !tip.hidden && tip.getBoundingClientRect().height > 2);
      out.talkOpen = !!(talk && !talk.hidden && talk.getBoundingClientRect().height > 2);
      out.tipTop = window.Surfaces && window.Surfaces.top();
      out.tipState = window.__menuDebug.state().state;
      return out;
    });
    check('fixture dialogue tip', fixtures.tip && fixtures.tip.ok && fixtures.tipOpen && fixtures.talkOpen && fixtures.tipTop === 'tip' && fixtures.tipState === 'game', JSON.stringify(fixtures));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(80);
    const afterTip = await read();
    check('fixture tip escape leaves the talk', !afterTip.open.tip && afterTip.open.card && afterTip.state === 'game', JSON.stringify(afterTip.open) + ' ' + afterTip.state);
    const tipAgain = await page.evaluate(async () => {
      const res = await window.__menuDebug.loadOverlapFixture('dialogue-tip');
      const tip = document.getElementById('tutorial-card');
      const talk = document.getElementById('game-event');
      return {
        ok: !!(res && res.ok && tip && !tip.hidden && talk && !talk.hidden)
      };
    });
    if (tipAgain.ok) {
      await page.locator('[data-g="tutorialDismiss"]').click();
      await page.waitForTimeout(40);
      const afterGot = await read();
      check('fixture tip got it leaves the talk', afterGot.open.card && afterGot.state === 'game' && !afterGot.open.menu, JSON.stringify(afterGot.open) + ' ' + afterGot.state);
    } else check('fixture tip got it leaves the talk', false, JSON.stringify(tipAgain));

    const deleted = await page.evaluate(async () => {
      const res = await window.__menuDebug.loadOverlapFixture('delete-save');
      return { res, state: window.__menuDebug.state().state, dialog: !document.getElementById('dialog').hidden };
    });
    check('fixture delete confirm', deleted.res && deleted.res.ok && deleted.dialog && deleted.state === 'load', JSON.stringify(deleted));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(80);
    const afterDel = await read();
    check('fixture delete escape stays on load', !afterDel.open.dialog && afterDel.state === 'load', afterDel.state + ' ' + JSON.stringify(afterDel.open));
    const deleteAgain = await page.evaluate(async () => {
      const res = await window.__menuDebug.loadOverlapFixture('delete-save');
      return { ok: !!(res && res.ok && !document.getElementById('dialog').hidden), state: window.__menuDebug.state().state };
    });
    if (deleteAgain.ok) {
      await page.locator('#dialog-cancel').click();
      await page.waitForTimeout(40);
      const afterCancel = await read();
      const active = await domFocus();
      check('fixture delete cancel stays on load', !afterCancel.open.dialog && afterCancel.state === 'load' && /delete|Delete/.test(active + ' ' + afterCancel.focus), afterCancel.state + ' ' + active + ' ' + afterCancel.focus);
    } else check('fixture delete cancel stays on load', false, JSON.stringify(deleteAgain));

    const councils = await page.evaluate(async () => {
      const res = await window.__menuDebug.loadOverlapFixture('councils');
      const el = document.querySelector('#home-panel .council-screen');
      const pride = window.__menuDebug.game().state.records.pride;
      return { res, open: !!(el && el.getBoundingClientRect().height > 2), pride: pride && pride.name, state: window.__menuDebug.state().state };
    });
    check('fixture councils', councils.res && councils.res.ok && councils.open && councils.pride === 'Ashfall' && councils.state === 'game', JSON.stringify(councils));

    await reset();
    await open('card');
    await open('sheet');
    snap = await read();
    check('sheet over event', snap.open.sheet && snap.open.card && snap.top === 'sheet' && snap.state === 'game', JSON.stringify(snap.order) + ' ' + snap.top);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(50);
    snap = await read();
    check('sheet over event escape', !snap.open.sheet && snap.open.card && snap.state === 'game', JSON.stringify(snap.open) + ' ' + snap.state);
    await open('sheet');
    if (await page.locator('#game-actions [data-g="closeSheet"]').count()) {
      await page.locator('#game-actions [data-g="closeSheet"]').click();
      await page.waitForTimeout(40);
      snap = await read();
      check('sheet over event close', !snap.open.sheet && snap.open.card && snap.state === 'game', JSON.stringify(snap.open) + ' ' + snap.focus);
    }

    await reset();
    await page.evaluate(() => {
      const b = document.querySelector('[data-g="nav"][data-view="cats"]');
      if (b) b.click();
    });
    await open('sheet');
    snap = await read();
    check('sheet over directory', snap.open.sheet && snap.top === 'sheet' && snap.state === 'game', JSON.stringify(snap.order));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(50);
    snap = await read();
    check('sheet over directory escape', !snap.open.sheet && snap.state === 'game', JSON.stringify(snap.open) + ' ' + snap.state);
    await open('sheet');
    await page.locator('#game-actions [data-g="closeSheet"]').click();
    await page.waitForTimeout(40);
    snap = await read();
    check('sheet over directory close', !snap.open.sheet && snap.directory && snap.state === 'game', snap.focus + ' ' + JSON.stringify(snap.open));

    await reset();
    await page.evaluate(() => {
      const g = window.__menuDebug.game();
      const s = g.state;
      s.phase = 'encounter';
      s.pending = null;
      s.report = null;
      if (s.conversation) s.conversation.pending = null;
      s.encounters = s.encounters || { log: [], cooldowns: {}, pending: null };
      s.encounters.pending = {
        encounterId: 'encounter.giant_deer.v1', encounterInstanceId: 'overlap-enc',
        assetId: 'giant-deer.png', displayName: 'Giant deer', nodeId: 'opening',
        lines: [{ kind: 'narration', text: 'The deer is here.' }],
        choices: [{ id: 'leave', label: 'Back away' }],
        receipts: [], log: [], screenKind: 'hunt'
      };
      g.render();
    });
    const inspectBtn = page.locator('[data-g="inspectEncounter"]');
    check('inspect button', await inspectBtn.count() > 0, 'missing Entire image');
    if (await inspectBtn.count()) {
      await inspectBtn.click();
      await page.waitForTimeout(80);
      snap = await read();
      check('inspect over encounter', snap.top === 'inspect' && snap.state === 'game', JSON.stringify(snap.order) + ' ' + snap.top);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
      snap = await read();
      check('inspect escape', snap.top !== 'inspect' && snap.state === 'game' && /inspectEncounter|Entire/.test(snap.focus), snap.focus + ' ' + snap.state + ' ' + snap.top);
      if (await inspectBtn.count()) {
        await inspectBtn.click();
        await page.waitForTimeout(40);
        await page.locator('#encounter-inspect-close').click();
        await page.waitForTimeout(40);
        snap = await read();
        check('inspect close', snap.top !== 'inspect' && snap.state === 'game' && /inspectEncounter|Entire/.test(snap.focus), snap.focus + ' ' + snap.state);
      }
    }

    if (fails.length) {
      await shot('final-' + session.dsf + (session.unlock ? '' : '-locked'));
      console.error('overlap stack e2e failed\n' + fails.join('\n'));
    } else console.log('overlap stack e2e ok (' + session.sizes.length + ' sizes @' + session.dsf + (session.unlock ? ' unlock' : ' locked') + ')');
    return fails;
  } catch (err) {
    await shot('error');
    console.error(err);
    return fails.concat([String(err && err.stack || err)]);
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(ud, { recursive: true, force: true });
  }
}

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const fails = [];
  for (const session of SESSIONS) fails.push(...await runSession(session));
  if (fails.length) {
    console.error('overlap stack e2e failed\n' + fails.join('\n'));
    process.exitCode = 1;
  }
  process.exit(process.exitCode || 0);
})();
