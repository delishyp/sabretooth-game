/**
 * One stack for every overlay.
 *
 * Whoever was opened later is higher. z-index is 100 + index * 10, never a
 * per-surface constant. A full-bleed catch sits one step under the top surface
 * so only that surface takes clicks. Everything registered below it is inert.
 *
 * Escape, Back, and a click outside pop only the top dismissable surface and
 * return focus to the control that opened it. Scene surfaces (the card, the
 * day-end report, dialogue, encounter, Lore, the directory) stay on the stack
 * for paint and hits, and they do not consume the key. game.back() runs only
 * when nothing dismissable is on top.
 *
 * Viewer, inspect, the perk modal, and confirm dialogs are one slot: opening
 * one closes the others. Opening the same id twice does not add a second node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Surfaces = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const BASE = 100;
  const STEP = 10;
  const LAYERS = [
    { id: 'directory', dismiss: false },
    { id: 'lore', dismiss: false },
    { id: 'sheet', dismiss: true },
    { id: 'card', dismiss: false },
    { id: 'day-end', dismiss: false },
    { id: 'tip', dismiss: true },
    { id: 'menu', dismiss: true },
    { id: 'viewer', dismiss: true },
    { id: 'inspect', dismiss: true },
    { id: 'perk', dismiss: true },
    { id: 'settings', dismiss: true },
    { id: 'dialog', dismiss: true }
  ];
  const EXCLUSIVE = ['viewer', 'inspect', 'perk', 'dialog'];
  const OUTSIDE = ['viewer', 'inspect', 'dialog'];
  // A tip stays on the stack for z-order and Escape. It does not take a full-bleed catch:
  // the rest of the game still receives clicks. Menu, dialogs, the viewer, the sheet and the perk do.
  const MODAL = ['menu', 'sheet', 'viewer', 'inspect', 'perk', 'dialog', 'settings'];

  const closers = {};
  const openers = new Map();
  let order = [];
  let focusFn = function (el) { if (el && el.focus) el.focus(); };
  let catchEl = null;
  let applying = false;

  function setCloser(id, fn) { closers[id] = fn; }
  function setFocus(fn) { if (typeof fn === 'function') focusFn = fn; }
  function $(id) { return document.getElementById(id); }
  function layer(id) { return LAYERS.find((row) => row.id === id) || null; }

  function shown(el) {
    if (!el || el.hidden) return false;
    if (typeof getComputedStyle !== 'function') return true;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  }

  function rootOf(id) {
    if (id === 'directory' || id === 'lore') return $('home-panel');
    if (id === 'sheet') return $('game-actions');
    if (id === 'card') return $('game-event');
    if (id === 'day-end') return $('day-end');
    if (id === 'tip') return $('tutorial-card');
    if (id === 'menu') return $('game-menu');
    if (id === 'viewer') return $('cat-viewer');
    if (id === 'inspect') return $('encounter-inspect');
    if (id === 'perk') return $('perk-modal');
    if (id === 'dialog') return $('dialog');
    if (id === 'settings') return document.querySelector('.screen[data-screen="settings"].active');
    return null;
  }

  function isOpen(id) {
    if (id === 'directory') return !!document.querySelector('#home-panel .home-cats') && shown($('home-panel'));
    if (id === 'lore') return !!document.querySelector('.lore-book') && shown($('home-panel'));
    if (id === 'tip') {
      const el = $('tutorial-card');
      if (!el || el.hidden) return false;
      const event = $('game-event');
      const talk = event && !event.hidden && event.querySelector('.conversation-card:not(.encounter-card)');
      document.documentElement.dataset.surfaceTip = '1';
      if (talk) document.documentElement.dataset.surfaceTipTalk = '1';
      if (shown(el)) return true;
      document.documentElement.dataset.surfaceTip = '';
      document.documentElement.dataset.surfaceTipTalk = '';
      return false;
    }
    if (id === 'sheet') {
      const el = $('game-actions');
      if (!el || el.hidden || el.dataset.sheetForced === '1') {
        document.documentElement.dataset.surfaceSheet = '';
        return shown(el);
      }
      if (!(window.sabretooth && window.sabretooth.packaged)) document.documentElement.dataset.surfaceSheet = '1';
      if (shown(el)) return true;
      document.documentElement.dataset.surfaceSheet = '';
      return false;
    }
    if (id === 'settings') return shown(document.querySelector('.screen[data-screen="settings"].active'));
    if (id === 'viewer' || id === 'inspect' || id === 'dialog') {
      const el = rootOf(id);
      return !!(el && !el.hidden && shown(el));
    }
    return shown(rootOf(id));
  }

  function remember(el) {
    if (!el || el.nodeType !== 1) return null;
    return {
      el: el,
      id: el.id || '',
      g: (el.dataset && el.dataset.g) || '',
      action: (el.dataset && el.dataset.action) || '',
      source: (el.dataset && el.dataset.source) || ''
    };
  }

  function usable(el) {
    if (!el || !el.isConnected) return false;
    const screen = el.closest && el.closest('.screen');
    if (screen && !screen.classList.contains('active')) return false;
    return true;
  }

  function resolveOpener(mem) {
    if (!mem) return null;
    const found = [];
    if (usable(mem.el)) found.push(mem.el);
    if (mem.id) {
      const byId = document.getElementById(mem.id);
      if (byId) found.push(byId);
    }
    if (mem.g && mem.source) {
      document.querySelectorAll('[data-g="' + mem.g + '"][data-source="' + mem.source + '"]').forEach((n) => found.push(n));
    }
    if (mem.g) document.querySelectorAll('[data-g="' + mem.g + '"]').forEach((n) => found.push(n));
    if (mem.action) document.querySelectorAll('[data-action="' + mem.action + '"]').forEach((n) => found.push(n));
    return found.find((el) => usable(el) && el.offsetParent !== null) || found.find(usable) || null;
  }

  function ensureCatch() {
    if (catchEl && catchEl.isConnected) return catchEl;
    catchEl = document.createElement('div');
    catchEl.id = 'surface-catch';
    catchEl.hidden = true;
    catchEl.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      dismissTop('outside');
    });
    return catchEl;
  }

  function hide(id) {
    if (closers[id]) { closers[id](); return; }
    const el = rootOf(id);
    if (!el) return;
    if (id === 'tip' || id === 'perk') el.remove();
    else el.hidden = true;
  }

  function reconcile() {
    const open = LAYERS.map((row) => row.id).filter(isOpen);
    order = order.filter((id) => open.includes(id));
    const fresh = LAYERS.map((row) => row.id).filter((id) => open.includes(id) && !order.includes(id));
    fresh.forEach((id) => {
      const row = layer(id);
      if (row && row.dismiss) {
        order.push(id);
        return;
      }
      const at = order.findIndex((have) => {
        const haveRow = layer(have);
        return haveRow && haveRow.dismiss;
      });
      if (at < 0) order.push(id);
      else order.splice(at, 0, id);
    });
    const exclusive = EXCLUSIVE.filter((id) => order.includes(id) && isOpen(id));
    if (exclusive.length > 1) {
      const keep = exclusive[exclusive.length - 1];
      exclusive.forEach((id) => {
        if (id === keep) return;
        order = order.filter((have) => have !== id);
        openers.delete(id);
        hide(id);
      });
      order = order.filter((id) => isOpen(id));
    }
  }

  function placeCatch(topId, topZ) {
    const el = ensureCatch();
    const top = rootOf(topId);
    const row = layer(topId);
    const stage = $('stage');
    const main = $('game-main');
    if (main) main.style.removeProperty('z-index');
    if (!row || !row.dismiss || !top || !MODAL.includes(topId)) {
      el.hidden = true;
      if (stage) stage.inert = false;
      return;
    }
    el.hidden = false;
    el.dataset.for = topId;
    el.style.setProperty('z-index', String(topZ - 1), 'important');
    if (OUTSIDE.includes(topId)) {
      document.body.appendChild(el);
      if (stage) stage.inert = true;
      return;
    }
    if (stage) stage.inert = false;
    // #game-main is its own stacking context (transform + z-index). A catch on
    // the stage paints over that whole context and steals the menu. Keep the
    // catch in the same context as an in-column surface, and lift the column
    // so it still covers panels that live beside it (day-end, the perk modal).
    if (main && main.contains(top)) {
      main.appendChild(el);
      main.style.setProperty('z-index', String(topZ), 'important');
      return;
    }
    const host = top.parentElement || stage || document.body;
    host.appendChild(el);
    if (main) main.style.setProperty('z-index', String(topZ - 1), 'important');
  }

  function apply() {
    const stage = $('stage');
    const shell = document.querySelector('.screen[data-screen="game"] .shell-top');
    LAYERS.forEach((row) => {
      const el = rootOf(row.id);
      if (!el || !el.style) return;
      el.style.removeProperty('z-index');
      el.style.removeProperty('pointer-events');
      if (el.dataset && el.dataset.surfacePos) {
        el.style.removeProperty('position');
        delete el.dataset.surfacePos;
      }
      if ('inert' in el) el.inert = false;
    });
    if (shell) {
      shell.style.removeProperty('z-index');
      delete shell.dataset.surfaceLift;
    }
    const live = order.filter((id) => isOpen(id) && rootOf(id));
    order = live;
    const top = live[live.length - 1] || '';
    document.documentElement.dataset.surfaceTop = top;
    document.documentElement.dataset.surfaceTip = live.includes('tip') ? '1' : '';
    const talking = document.querySelector('#game-event .conversation-card, #game-event .encounter-card');
    const talkOpen = talking && document.getElementById('game-event') && !document.getElementById('game-event').hidden;
    document.documentElement.dataset.surfaceTipTalk = (live.includes('tip') && talkOpen && document.querySelector('#game-event .conversation-card:not(.encounter-card)')) ? '1' : '';
    live.forEach((id, index) => {
      const el = rootOf(id);
      if (!el || !el.style) return;
      const z = BASE + index * STEP;
      if (typeof getComputedStyle === 'function' && getComputedStyle(el).position === 'static') {
        el.style.setProperty('position', 'relative', 'important');
        el.dataset.surfacePos = '1';
      }
      el.style.setProperty('z-index', String(z), 'important');
      if (id === top) el.style.setProperty('pointer-events', 'auto', 'important');
      else if (top !== 'tip' && 'inert' in el) el.inert = true;
    });
    if (shell && top === 'menu') {
      const menuAt = live.indexOf('menu');
      shell.style.setProperty('z-index', String(BASE + menuAt * STEP), 'important');
      shell.dataset.surfaceLift = '1';
    }
    placeCatch(top, top ? BASE + (live.length - 1) * STEP : 0);
    if (!top && stage) stage.inert = false;
  }

  function sync() {
    if (applying) return order.slice();
    applying = true;
    try {
      reconcile();
      apply();
    } finally {
      applying = false;
    }
    return order.slice();
  }

  function note(id, opener) {
    if (!layer(id)) return sync();
    // A control outside the open dropdown starts a new surface. Pop the dropdown
    // first so it cannot stay underneath, and keep the outside control as the opener.
    if (id !== 'menu' && isOpen('menu')) {
      const menu = document.getElementById('game-menu');
      const inside = opener && opener.nodeType === 1 && menu && menu.contains(opener);
      if (!inside) {
        openers.delete('menu');
        order = order.filter((have) => have !== 'menu');
        hide('menu');
      }
    }
    const mem = remember(opener);
    if (mem) openers.set(id, mem);
    order = order.filter((have) => have !== id);
    order.push(id);
    return sync();
  }

  function topDismissable() {
    for (let i = order.length - 1; i >= 0; i--) {
      const id = order[i];
      if (!isOpen(id)) continue;
      const row = layer(id);
      if (row && row.dismiss) return id;
      return null;
    }
    return null;
  }

  function backdropClick(id, target) {
    if (!target || !target.closest) return false;
    const host = rootOf(id);
    if (!host || !host.contains(target)) return false;
    if (target.closest('button, a, input, select, textarea, summary, [data-g], [data-action]')) return false;
    if (id === 'dialog') return !target.closest('.box');
    if (id === 'inspect') return !target.closest('.encounter-inspect-frame');
    if (id === 'viewer') return !!target.closest('.cat-viewer-backdrop');
    return false;
  }

  let lastMem = null;
  function focusBack(mem) {
    const back = resolveOpener(mem);
    if (!back || back.disabled) return null;
    focusFn(back);
    if (back.focus) back.focus({ preventScroll: true });
    return back;
  }
  // One close path. Dismissing the top surface also returns focus to its opener.
  // A replacement (a scene taking the sheet) passes focus:false and keeps the focus it sets itself.
  function close(id, opts) {
    reconcile();
    if (!order.includes(id) && !isOpen(id)) return false;
    const wasTop = topDismissable() === id;
    const mem = openers.get(id) || null;
    openers.delete(id);
    order = order.filter((have) => have !== id);
    hide(id);
    if (!(opts && opts.sync === false)) sync();
    if (wasTop && !(opts && opts.focus === false)) {
      lastMem = mem;
      focusBack(mem);
    }
    return true;
  }
  function dismissTop() {
    reconcile();
    const id = topDismissable();
    if (!id) return false;
    return close(id);
  }
  function refocus() {
    if (lastMem) focusBack(lastMem);
  }

  function bind() {
    if (!document || !document.addEventListener || document.documentElement.dataset.surfaceBound) return;
    document.documentElement.dataset.surfaceBound = '1';
    document.addEventListener('click', (ev) => {
      const id = topDismissable();
      const host = id && rootOf(id);
      // Remember this before the control's own handler re-renders and detaches the target.
      ev.__surfaceInside = !!(host && ev.target && host.contains(ev.target));
    }, true);
    document.addEventListener('click', (ev) => {
      // element.click() from the nav-hold checks is untrusted and must not pop the viewer.
      if (!ev.isTrusted) return;
      const id = topDismissable();
      if (!id || id === 'tip' || !ev.target || !ev.target.closest) return;
      if (ev.__surfaceInside) {
        if (!backdropClick(id, ev.target)) return;
      } else if (ev.target.id === 'surface-catch' || ev.target.closest('#surface-catch')) return;
      if (!ev.__surfaceInside && id === 'menu' && ev.target.closest('[data-g="openMenu"]')) return;
      ev.preventDefault();
      ev.stopPropagation();
      dismissTop('outside');
    });
  }

  if (typeof document !== 'undefined') bind();

  return {
    note: note,
    sync: sync,
    close: close,
    dismissTop: dismissTop,
    refocus: refocus,
    setCloser: setCloser,
    setFocus: setFocus,
    isOpen: isOpen,
    order: function () { return order.slice(); },
    top: function () { return order.length ? order[order.length - 1] : null; }
  };
});
