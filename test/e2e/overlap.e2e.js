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
 */
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const outDir = path.join(root, 'qa', 'overlap-e2e');
const SIZES = process.env.OVERLAP_FAST
  ? [[1280, 720, 1]]
  : [[853, 480, 1], [853, 480, 1.5], [1280, 720, 1], [1280, 720, 1.5], [1920, 1080, 1], [1920, 1080, 1.5]];

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sabre-overlap-'));
  const app = await electron.launch({
    executablePath: require('electron'),
    args: ['--no-sandbox', '--force-device-scale-factor=1', root],
    env: { ...process.env, SABRETOOTH_USERDATA: ud, SABRETOOTH_MENU_UNLOCK: '1' }
  });
  const page = await app.firstWindow();
  const fails = [];
  const shot = async (name) => {
    const file = path.join(outDir, name.replace(/[^\w.()-]+/g, '_') + '.png');
    await page.screenshot({ path: file }).catch(() => {});
    return file;
  };

  async function fit(w, h, scale) {
    await app.evaluate(({ BrowserWindow }, box) => {
      BrowserWindow.getAllWindows()[0].setContentSize(box.w, box.h);
    }, { w, h });
    await page.evaluate((v) => window.__menuDebug.setUiScale(v), scale);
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
      const roots = { menu, sheet, card, 'day-end': day, tip, viewer, perk, dialog };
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

  try {
    await page.waitForFunction(() => window.__menuDebug);
    await page.locator('[data-action="newGame"]').click();
    await page.waitForFunction(() => window.__menuDebug.state().state === 'newGameSetup');
    await page.locator('[data-nav="begin"]').click();
    await page.waitForFunction(() => window.__menuDebug.state().state === 'creator');
    for (const k of ['ArrowUp', 'Enter', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter']) await page.keyboard.press(k);
    await page.waitForFunction(() => window.__menuDebug.state().state === 'game');

    for (const [w, h, scale] of SIZES) {
      const tag = w + 'x' + h + '@' + scale;
      await fit(w, h, scale);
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
      await open('tip');
      await open('menu');
      snap = await read();
      check(tag + ' menu after tip', snap.top === 'menu' && snap.open.tip && snap.z.menu >= snap.z.tip, JSON.stringify(snap.order) + ' ' + JSON.stringify(snap.z));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
      snap = await read();
      check(tag + ' escape pops menu leaves tip', !snap.open.menu && snap.open.tip && snap.state === 'game', JSON.stringify(snap.open));

      await reset();
      await open('sheet');
      await open('menu');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
      snap = await read();
      check(tag + ' escape menu leaves sheet', !snap.open.menu && snap.open.sheet && snap.state === 'game', JSON.stringify(snap.open) + ' ' + snap.state);
      await reset();
      await open('menu');
      await open('sheet');
      snap = await read();
      check(tag + ' sheet after menu', snap.top === 'sheet' && snap.open.menu, JSON.stringify(snap.order));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
      snap = await read();
      check(tag + ' escape pops sheet leaves menu', snap.open.menu && !snap.open.sheet && snap.state === 'game', JSON.stringify(snap.open));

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

      await reset();
      await open('day');
      await open('tip');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
      snap = await read();
      check(tag + ' escape pops tip on day-end', !snap.open.tip && snap.open.day && snap.state === 'game', JSON.stringify(snap.open) + ' ' + snap.state);

      if (!fails.some((f) => f.startsWith(tag))) continue;
      await shot(tag);
    }

    await fit(1280, 720, 1);
    await reset();
    await open('card');
    await open('menu');
    const beforeResize = await read();
    await fit(1920, 1080, 1.5);
    const afterResize = await read();
    check('resize keeps stack', afterResize.top === 'menu' && afterResize.open.card && afterResize.open.menu && afterResize.state === 'game' && beforeResize.top === 'menu', JSON.stringify(afterResize.order));
    await fit(1280, 720, 1);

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

    await fit(1280, 720, 1);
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

    const deleted = await page.evaluate(async () => {
      const res = await window.__menuDebug.loadOverlapFixture('delete-save');
      return { res, state: window.__menuDebug.state().state, dialog: !document.getElementById('dialog').hidden };
    });
    check('fixture delete confirm', deleted.res && deleted.res.ok && deleted.dialog && deleted.state === 'load', JSON.stringify(deleted));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(80);
    const afterDel = await read();
    check('fixture delete escape stays on load', !afterDel.open.dialog && afterDel.state === 'load', afterDel.state + ' ' + JSON.stringify(afterDel.open));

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
    }

    if (fails.length) {
      await shot('final');
      console.error('overlap stack e2e failed\n' + fails.join('\n'));
      process.exitCode = 1;
    } else console.log('overlap stack e2e ok (' + SIZES.length + ' sizes)');
  } catch (err) {
    await shot('error');
    console.error(err);
    process.exitCode = 1;
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(ud, { recursive: true, force: true });
  }
  process.exit(process.exitCode || 0);
})();
