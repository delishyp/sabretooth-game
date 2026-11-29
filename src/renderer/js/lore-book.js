/**
 * Lore Book. Common knowledge is Saga's v2 catalogue.
 * Learned and rumours come from saved facts. Useful notes are derived, not stored.
 * A false rumour's flag is never copied into the text the player reads.
 * UMD.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LoreBook = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  function load() {
    if (typeof require === 'function') {
      try { return require('../data/lore-book-copy-v2.json'); } catch (e) { /* browser */ }
    }
    if (typeof XMLHttpRequest !== 'undefined') {
      try {
        const xhr = new XMLHttpRequest();
        xhr.open('GET', 'data/lore-book-copy-v2.json', false);
        xhr.send();
        if (xhr.status === 200 || xhr.status === 0) return JSON.parse(xhr.responseText);
      } catch (e) { /* missing copy */ }
    }
    return { common_knowledge: [], templates: { how: {}, learned: {}, learned_proposed: {} }, rumour: {}, ui: { sections: {}, empty: {} } };
  }
  const copy = load();
  const HOW = (copy.templates && copy.templates.how) || {};
  const LEARNED = Object.assign({}, (copy.templates && copy.templates.learned) || {}, (copy.templates && copy.templates.learned_proposed) || {});
  function loadFallbacks() {
    if (typeof require === 'function') {
      try { return require('../data/lore-fallbacks.json'); } catch (e) { /* browser */ }
    }
    return { learned: {}, rumour_told: {}, titles: {} };
  }
  const FALLBACKS = loadFallbacks();

  function fill(text, vars) {
    return String(text || '').replace(/\{(\w+)\}/g, (match, key) => (vars && vars[key] != null && vars[key] !== '' ? String(vars[key]) : match));
  }
  function ensure(state) {
    if (!state.directory || typeof state.directory !== 'object') state.directory = {};
    if (!state.directory.lore) {
      state.directory.lore = {};
      (copy.common_knowledge || []).forEach((row, index) => {
        state.directory.lore[row.id] = {
          section: 'common', factId: row.id, catIds: (row.tags && row.tags.cats) || [],
          regionId: (row.tags && row.tags.places && row.tags.places[0]) || null,
          prideId: (row.tags && row.tags.prides && row.tags.prides[0]) || null,
          day: 0, how: { kind: 'common', sourceCatId: null, zoneId: null },
          rumour: null, seen: false, order: index
        };
      });
    }
    const knowledge = (state.worldMemory && state.worldMemory.knowledge) || {};
    const factRows = (state.worldMemory && state.worldMemory.facts) || [];
    Object.keys(knowledge).forEach((id) => {
      const row = knowledge[id];
      if (!row || state.directory.lore[id]) return;
      const fact = factRows.find((item) => item && item.factId === id) || null;
      const rumour = row.rumorPride != null || row.rumorDay != null || (row.rumour && row.rumour.state);
      state.directory.lore[id] = {
        section: rumour ? 'rumour' : 'learned',
        factId: id,
        factKind: (fact && fact.kind) || row.kind || null,
        catIds: row.participantIds || (fact && fact.participants) || [],
        regionId: row.regionId || (fact && fact.region) || null,
        prideId: (row.prideIds && row.prideIds[0]) || (fact && fact.prideIds && fact.prideIds[0]) || null,
        day: row.learnedAbsDay || row.day || 0,
        how: { kind: row.how || (rumour ? 'heard' : 'unknown'), sourceCatId: row.sourceCatId || (fact && fact.sourceId) || null, zoneId: row.regionId || null },
        rumour: rumour ? { true: row.rumour ? row.rumour.true !== false : true, tellers: row.rumour ? row.rumour.tellers || [] : [], state: (row.rumour && row.rumour.state) || 'unconfirmed' } : null,
        seen: false
      };
    });
    return state.directory.lore;
  }
  function catName(state, id) {
    const npc = id && state && state.npcs && state.npcs[id];
    return (npc && npc.name) || '';
  }
  const TITLES = Object.assign({
    scout: 'Scouted a border', seen_by_player: 'A cat you saw', steal: 'A kill you took', aid: 'A cat you helped',
    side: 'A quarrel you joined', spar: 'A play-fight', petition: 'A case you carried', refused_share: 'A kill you kept',
    hunt_steal: 'A fight over a kill', scent_sign: 'Scent you read', watched_meadows: 'The herd you watched',
    hunted_at_meadows: 'A hunt at the meadows'
  }, (FALLBACKS && FALLBACKS.titles) || {});
  const KIND_ALIAS = { scent: 'scent_sign', scent_sign: 'scent_sign' };
  function kindKnown(kind) {
    if (!kind || kind.charAt(0) === '_') return false;
    return !!(LEARNED[kind] || (FALLBACKS.learned && FALLBACKS.learned[kind]) || (copy.rumour && copy.rumour[kind]));
  }
  function kindOf(id, stored) {
    const explicit = stored && stored.factKind;
    if (kindKnown(explicit)) return explicit;
    const raw = String(id || '');
    const bits = raw.split('/');
    for (let i = 0; i < bits.length; i++) {
      const part = bits[i];
      if (KIND_ALIAS[part]) return KIND_ALIAS[part];
      if (part === 'region_moment' || part === 'shadow' || part === 'cub') return part;
      if (kindKnown(part)) return part;
    }
    const known = Object.keys(LEARNED).concat(Object.keys(FALLBACKS.learned || {})).filter(kindKnown).sort((a, b) => b.length - a.length);
    return known.find((key) => raw === key || raw.indexOf(key) >= 0) || explicit || '';
  }
  function varsFor(state, stored) {
    const vars = Object.assign({}, (state && state._loreVars) || {});
    const ids = ((stored && stored.catIds) || []).filter((id) => id && id !== 'player');
    if (!vars.name) vars.name = catName(state, ids[0]);
    if (!vars.subjectName) vars.subjectName = catName(state, ids[1]) || vars.name;
    if (!vars.sourceName) vars.sourceName = catName(state, stored && stored.how && stored.how.sourceCatId);
    if (!vars.zoneName && stored && stored.regionId && state && state._regionName) vars.zoneName = state._regionName(stored.regionId) || '';
    if (!vars.pride && stored && stored.prideId) {
      const own = state && state.records && state.records.pride;
      vars.pride = (own && own.id === stored.prideId && own.name) || '';
    }
    return vars;
  }
  function tokensFilled(text, vars) {
    let missing = false;
    const body = String(text || '').replace(/\{(\w+)\}/g, (m, k) => {
      if (!vars || vars[k] == null || vars[k] === '') { missing = true; return m; }
      return String(vars[k]);
    });
    return missing || /\{[A-Za-z]/.test(body) ? null : body;
  }
  function ladderLines(kind, rumour, falseTale) {
    const bank = copy.rumour && copy.rumour[kind];
    const lines = [];
    if (rumour) {
      if (falseTale && bank && bank.false_variant) lines.push(bank.false_variant);
      else if (bank && bank.told) lines.push(bank.told);
      const extra = (FALLBACKS.rumour_told && FALLBACKS.rumour_told[kind]) || [];
      extra.forEach((line) => { if (typeof line === 'string') lines.push(line); });
    } else {
      if (LEARNED[kind]) lines.push(LEARNED[kind]);
      const extra = (FALLBACKS.learned && FALLBACKS.learned[kind]) || [];
      if (Array.isArray(extra)) extra.forEach((line) => { if (typeof line === 'string') lines.push(line); });
    }
    return lines;
  }
  function firstFilled(lines, vars) {
    for (let i = 0; i < lines.length; i++) {
      const body = tokensFilled(lines[i], vars);
      if (body) return body;
    }
    return null;
  }
  function momentIdOf(factId) {
    const raw = String(factId || '');
    const marker = 'region_moment/';
    const at = raw.indexOf(marker);
    return at < 0 ? '' : raw.slice(at + marker.length);
  }
  function regionMomentText(id, vars) {
    const pack = FALLBACKS.learned && FALLBACKS.learned.region_moment;
    const moments = (pack && pack.moments) || {};
    const known = moments[momentIdOf(id)];
    if (known) return tokensFilled(known, vars);
    return firstFilled(Array.isArray(pack && pack.ladder) ? pack.ladder : [], vars);
  }
  function titleFor(kind) {
    const mapped = kind && TITLES[kind];
    return mapped || 'Something you learned';
  }
  function entryText(id, stored, vars) {
    const common = (copy.common_knowledge || []).find((row) => row.id === id);
    if (common) return { title: common.title, body: fill(common.text, vars), how: fill(HOW.common || '', vars) };
    const kind = kindOf(id, stored);
    const rumour = stored && stored.section === 'rumour';
    const bank = rumour && copy.rumour && copy.rumour[kind];
    const title = titleFor(kind);
    if (!rumour && kind === 'region_moment') {
      const body = regionMomentText(id, vars);
      if (!body) return null;
      const howKey = stored && stored.how && stored.how.kind === 'visited' ? HOW.visited : HOW.unknown;
      return { title: title === body ? '' : title, body, how: tokensFilled(howKey || '', vars) || '' };
    }
    if (rumour) {
      const falseTale = !!(stored.rumour && stored.rumour.true === false && bank && bank.false_variant);
      let body = firstFilled(ladderLines(kind, true, falseTale), vars);
      if (!body && falseTale) body = firstFilled(ladderLines(kind, true, false), vars);
      if (!body) return null;
      const how = tokensFilled(HOW.heard || '', vars) || '';
      return { title, body, how, struck: !!(stored.rumour && stored.rumour.state === 'false') };
    }
    const body = firstFilled(ladderLines(kind, false, false), vars);
    if (!body) return null;
    const howKey = stored && stored.how && stored.how.kind === 'visited' ? HOW.visited : HOW.unknown;
    const shown = body;
    return { title: title === shown ? '' : title, body: shown, how: tokensFilled(howKey || '', vars) || '' };
  }
  function book(state, guide) {
    const s = state || {};
    const lore = ensure(s);
    const ui = copy.ui || {};
    const sections = ui.sections || {};
    const empty = ui.empty || {};
    const vars = s._loreVars || {};
    const common = [];
    const learned = [];
    const rumours = [];
    Object.keys(lore).forEach((id) => {
      const stored = lore[id];
      const text = entryText(id, stored, varsFor(s, stored));
      if (!text) return;
      const row = { id, title: text.title, body: text.body, how: text.how, seen: stored.seen !== false ? true : false, struck: !!text.struck };
      if (stored.section === 'common') common.push(row);
      else if (stored.section === 'rumour') rumours.push(row);
      else learned.push(row);
    });
    common.sort((a, b) => (lore[a.id].order || 0) - (lore[b.id].order || 0));
    const notes = [];
    ((s.map && s.map.visited) || []).forEach((id) => {
      const place = (s._regionName && s._regionName(id)) || id;
      notes.push({ id, title: place, descriptionKey: 'map.region.' + id + '.description', how: fill(HOW.visited || '', { zoneName: place }) });
    });
    ((s.world && s.world.agreements) || []).forEach((row) => {
      if (row.state && row.state !== 'active') return;
      const kind = String(row.kind || '').replace(/^agreement_/, '');
      const agreeVars = Object.assign({}, vars, {
        pride: row.pride || vars.pride || '',
        zoneName: row.zoneName || vars.zoneName || ''
      });
      const body = firstFilled(ladderLines('agreement_' + kind, false, false), agreeVars);
      if (!body) return;
      const title = titleFor(kind);
      const how = tokensFilled(HOW.council || '', agreeVars) || 'You heard it at the council.';
      notes.push({ id: row.id, title: title === body ? '' : title, body, how });
    });
    function once(entries) {
      const seen = new Set();
      return entries.filter((row) => {
        const key = (row.title || '') + '\n' + (row.body || '');
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }
    const heading = guide && guide.heading;
    return [
      { id: 'common', title: sections.common || '', entries: common, empty: empty.common || '' },
      { id: 'learned', title: sections.learned || '', entries: once(learned), empty: empty.learned || '' },
      { id: 'rumours', title: sections.rumour || '', entries: once(rumours), empty: empty.rumour || '' },
      { id: 'notes', title: sections.notes || '', entries: once(notes), empty: empty.notes || '' },
      { id: 'guide', title: heading || '', entries: (guide && guide.entries) || [] }
    ];
  }
  function search(model, query) {
    const needle = String(query || '').toLowerCase();
    if (!needle) return model;
    return model.map((section) => Object.assign({}, section, {
      entries: section.entries.filter((row) => ((row.title || '') + ' ' + (row.body || '')).toLowerCase().indexOf(needle) >= 0)
    }));
  }
  function spread(state, factId, tellerId, relation, roll) {
    const kind = kindOf(factId);
    const bank = copy.rumour && copy.rumour[kind];
    const canLie = bank && bank.false_variant && relation <= -15;
    const lying = !!(canLie && roll < 0.25);
    if (!state.worldMemory) state.worldMemory = { knowledge: {} };
    if (!state.worldMemory.knowledge) state.worldMemory.knowledge = {};
    if (state.worldMemory.knowledge[factId]) return { duplicate: true };
    state.worldMemory.knowledge[factId] = {
      scope: 'private', rumorPride: tellerId, rumorDay: state.day || 1, sourceCatId: tellerId,
      rumour: { true: !lying, tellers: [tellerId], state: 'unconfirmed' }
    };
    ensure(state);
    return { false: lying };
  }
  return { copy, book, search, spread, ensure, fill };
});
