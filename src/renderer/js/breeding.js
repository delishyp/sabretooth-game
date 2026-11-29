/**
 * Breeding, cubs, and overcrowding. Rules live in docs/design/breeding-cubs-v0.1.md.
 * The portrait compositor is not used here.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Breeding = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const RULES = {
    yearLengthDays: 80, daysPerSeason: 20,
    stageStart: { cub: 0, adolescent: 4, adult: 8, elder: 40 },
    fertileUntil: { female: 44, male: 48 },
    pregnancyDays: 20,
    litterWeights: [8, 18, 26, 22, 14, 8, 4],
    capacityPerRegion: 4,
    contentmentStep: 5,
    contentmentMax: 20,
    crossPrideChance: 0.5,
    personalitySd: 8,
    aptitudeSd: 5
  };
  const TRAITS = ['aggression', 'sociability', 'boldness', 'loyalty', 'curiosity'];
  const BRANCHES = ['hunting', 'tracking', 'fighting', 'survival', 'social'];
  const NEED_ORDER = [
    ['health', 'worn'],
    ['thirst', 'thirsty'],
    ['hunger', 'hungry'],
    ['energy', 'tired'],
    ['warmth', 'cold']
  ];
  const MARKINGS = [
    { id: 'plain', layer: null, fallback: null, label: 'Plain' },
    { id: 'tiger', layer: 'tiger', fallback: 'tiger', label: 'Tiger' },
    { id: 'barred', layer: 'tiger', fallback: 'tiger', label: 'Tiger' },
    { id: 'faintstripe', layer: 'tiger', fallback: 'tiger', label: 'Tiger' },
    { id: 'spotted', layer: 'spotted', fallback: 'tiger', label: 'Spotted', fallbackLabel: 'Tiger' },
    { id: 'rosette', layer: 'rosette', fallback: 'tiger', label: 'Rosette', fallbackLabel: 'Tiger' }
  ];
  let linesCache = null;

  function lines() {
    if (linesCache) return linesCache;
    if (typeof require === 'function') {
      try { linesCache = require('../data/events/breeding-lines-v0.1b.json'); return linesCache; } catch (e) { /* browser */ }
    }
    if (typeof XMLHttpRequest !== 'undefined') {
      try {
        const xhr = new XMLHttpRequest();
        xhr.open('GET', 'data/events/breeding-lines-v0.1b.json', false);
        xhr.send(null);
        if (xhr.status === 200 || xhr.status === 0) {
          linesCache = JSON.parse(xhr.responseText);
          return linesCache;
        }
      } catch (e) { /* file page */ }
    }
    linesCache = { moments: {}, litterWordBySize: {} };
    return linesCache;
  }
  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
  function roundHalfUp(n) { return Math.floor(n + 0.5); }
  function gaussian(rng) {
    let u = 0; let v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  function lifeStage(ageSeasons) {
    const age = Number(ageSeasons) || 0;
    const start = RULES.stageStart;
    if (age >= start.elder) return 'elder';
    if (age >= start.adult) return 'adult';
    if (age >= start.adolescent) return 'adolescent';
    return 'cub';
  }
  function seasonStart(absDay) {
    const day = Math.max(1, Number(absDay) || 1);
    return day - ((day - 1) % RULES.daysPerSeason);
  }
  function yearDay(absDay) {
    const day = Math.max(1, Number(absDay) || 1);
    return ((day - 1) % RULES.yearLengthDays) + 1;
  }
  function seasonName(absDay) {
    const names = ['spring', 'summer', 'autumn', 'winter'];
    return names[Math.floor((yearDay(absDay) - 1) / RULES.daysPerSeason)];
  }
  function inSpring(absDay) {
    const d = yearDay(absDay);
    return d >= 1 && d <= RULES.daysPerSeason;
  }
  function fertile(cat) {
    const age = Number(cat && cat.ageSeasons);
    if (!Number.isFinite(age)) return false;
    const sex = String(cat.sex || '').toLowerCase();
    const female = sex === 'female' || sex === 'f';
    if (lifeStage(age) !== 'adult' && lifeStage(age) !== 'elder') return false;
    return age <= (female ? RULES.fertileUntil.female : RULES.fertileUntil.male);
  }
  function litterSize(rng) {
    const weights = RULES.litterWeights;
    const total = weights.reduce((sum, n) => sum + n, 0);
    let roll = rng() * total;
    for (let i = 0; i < weights.length; i++) {
      roll -= weights[i];
      if (roll < 0) return i + 1;
    }
    return weights.length;
  }
  function litterWord(size) {
    const table = lines().litterWordBySize || {};
    return table[String(size)] || table[size] || 'a cub';
  }
  function dueAbsDay(conceivedAbsDay) {
    return (Number(conceivedAbsDay) || 1) + RULES.pregnancyDays;
  }
  function capacity(regionsHeld) {
    return RULES.capacityPerRegion * Math.max(0, Number(regionsHeld) || 0);
  }
  function contentmentPenalty(seasonsOver) {
    const over = Math.max(0, Number(seasonsOver) || 0);
    if (!over) return 0;
    return -Math.min(RULES.contentmentStep * over, RULES.contentmentMax);
  }
  function bumpOvercrowding(record, members, regionsHeld, day) {
    const row = record || { seasonsOver: 0, lastCheck: null };
    const over = members > capacity(regionsHeld);
    const seasonsOver = over ? row.seasonsOver + 1 : 0;
    return {
      seasonsOver,
      lastCheck: day === undefined ? row.lastCheck : day,
      penalty: contentmentPenalty(seasonsOver),
      over
    };
  }
  function playerMayConceive(members, regionsHeld) {
    return members <= capacity(regionsHeld);
  }
  function aiLitterFits(members, alreadyConceived, litter, regionsHeld) {
    return members + alreadyConceived + litter <= capacity(regionsHeld);
  }
  function needsWord(needs) {
    const bag = needs || {};
    for (const [key, word] of NEED_ORDER) {
      const value = bag[key];
      if (value === 'critical' || value === 'empty') return word;
      if (typeof value === 'number' && value <= 0) return word;
    }
    return 'well enough';
  }
  function markingEntry(id) {
    return MARKINGS.find((row) => row.id === id) || null;
  }
  function markingDrawn(id, artHas) {
    const entry = markingEntry(id);
    if (!entry) return { layer: null, label: 'Plain' };
    const has = typeof artHas === 'function' ? artHas : () => false;
    if (!entry.layer) return { layer: null, label: entry.label };
    if (has(entry.layer)) return { layer: entry.layer, label: entry.label };
    return { layer: entry.fallback, label: entry.fallbackLabel || entry.label };
  }
  function inheritPersonality(a, b, rng) {
    const out = {};
    for (const trait of TRAITS) {
      const mean = ((Number(a && a[trait]) || 0) + (Number(b && b[trait]) || 0)) / 2;
      out[trait] = clamp(roundHalfUp(mean + gaussian(rng) * RULES.personalitySd), 0, 100);
    }
    return out;
  }
  function inheritAptitude(a, b, rng) {
    const out = {};
    for (const branch of BRANCHES) {
      const mean = ((Number(a && a[branch]) || 100) + (Number(b && b[branch]) || 100)) / 2;
      out[branch] = clamp(roundHalfUp(mean + gaussian(rng) * RULES.aptitudeSd), 80, 120);
    }
    return out;
  }
  function hashSeed(text) {
    let n = 2166136261;
    const s = String(text || '');
    for (let i = 0; i < s.length; i++) n = Math.imul(n ^ s.charCodeAt(i), 16777619);
    return n >>> 0;
  }
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function rng() {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function rollAptitude(catId, kind) {
    const rng = mulberry32(hashSeed(String(catId) + '/' + kind));
    const sd = kind === 'player' ? 5 : 8;
    const out = {};
    for (const branch of BRANCHES) out[branch] = clamp(roundHalfUp(100 + gaussian(rng) * sd), 80, 120);
    return out;
  }
  function emptyTaught() {
    const out = {};
    for (const branch of BRANCHES) out[branch] = 0;
    return out;
  }
  function migrateCat(cat, absDay, kind) {
    if (!cat || typeof cat !== 'object') return cat;
    const age = Number.isInteger(cat.ageSeasons) ? cat.ageSeasons : (kind === 'player' ? 12 : 0);
    cat.ageSeasons = age;
    if (kind === 'player' && !cat.lifeStage) cat.lifeStage = lifeStage(age);
    const slot = cat.id || cat.catId || cat.slot;
    if ((slot === 'hc09' || slot === 'mw08') && (cat.ageSeasons === 8 || cat.birthAbsDay === seasonStart(absDay) - 8 * RULES.daysPerSeason)) {
      cat.ageSeasons = 7;
      cat.birthAbsDay = seasonStart(absDay) - 7 * RULES.daysPerSeason;
      if (cat.stage === 'adult') cat.stage = 'adolescent';
      if (cat.lifeStage === 'adult') cat.lifeStage = 'adolescent';
    }
    if (cat.birthAbsDay == null) cat.birthAbsDay = seasonStart(absDay) - cat.ageSeasons * RULES.daysPerSeason;
    cat.genes = cat.genes && typeof cat.genes === 'object' ? cat.genes : { loci: {} };
    cat.genes.v = 2;
    if (!cat.aptitude) {
      cat.aptitude = kind === 'premade'
        ? Object.fromEntries(BRANCHES.map((branch) => [branch, 100]))
        : rollAptitude(cat.catId || cat.id, kind === 'player' ? 'player' : 'other');
    }
    if (!cat.aptitudeTaught) cat.aptitudeTaught = emptyTaught();
    if (!cat.inheritOnly || typeof cat.inheritOnly !== 'object') cat.inheritOnly = {};
    if (typeof cat.frail !== 'boolean') cat.frail = false;
    if (cat.litterId === undefined) cat.litterId = null;
    if (cat.pregnancy === undefined) cat.pregnancy = null;
    if (!Array.isArray(cat.history)) cat.history = [];
    genesFromNpc(cat);
    return cat;
  }
  function parentGeneration(cat) {
    const n = Number(cat && cat.generation);
    return Number.isFinite(n) && n >= 1 ? n : 1;
  }
  function cubGeneration(sire, dam) {
    return Math.max(parentGeneration(sire), parentGeneration(dam)) + 1;
  }
  function stampFounder(cat) {
    if (!cat || cat.litterId) return;
    if (cat.generation == null || cat.generation < 1) cat.generation = 1;
  }
  function writeLineage(cub, sireId, damId, sire, dam) {
    if (!cub.genes || typeof cub.genes !== 'object') cub.genes = { v: 2, loci: {} };
    cub.genes.sireId = sireId == null ? null : sireId;
    cub.genes.damId = damId == null ? null : damId;
    cub.parents = { sireId: cub.genes.sireId, damId: cub.genes.damId };
    cub.generation = cubGeneration(sire, dam);
    return cub;
  }
  function backfillLineage(state) {
    const cats = [];
    if (state.cat) cats.push(state.cat);
    for (const npc of Object.values(state.npcs || {})) if (npc) cats.push(npc);
    const byId = {};
    for (const cat of cats) {
      const id = cat.catId || cat.id;
      if (id) byId[id] = cat;
      stampFounder(cat);
      if (!cat.genes || typeof cat.genes !== 'object') cat.genes = { v: 2, loci: {} };
    }
    for (const cat of cats) {
      const genes = cat.genes;
      const from = cat.parents || {};
      const born = !!(cat.litterId || genes.sireId || genes.damId || from.sireId || from.damId);
      if (!born) {
        cat.generation = parentGeneration(cat);
        continue;
      }
      if (genes.sireId === undefined) genes.sireId = from.sireId == null ? null : from.sireId;
      if (genes.damId === undefined) genes.damId = from.damId == null ? null : from.damId;
      const sire = genes.sireId ? byId[genes.sireId] : null;
      const dam = genes.damId ? byId[genes.damId] : null;
      cat.generation = (sire || dam) ? cubGeneration(sire, dam) : Math.max(2, parentGeneration(cat));
    }
  }
  function ensure(state) {
    if (!state || typeof state !== 'object') return state;
    if (!state.records) state.records = {};
    if (!state.records.overcrowding) state.records.overcrowding = { seasonsOver: 0, lastCheck: null };
    if (state.cat && state.cat.ageSeasons == null) state.cat.ageSeasons = 12;
    if (state.cat && !state.cat.lifeStage) state.cat.lifeStage = 'adult';
    return state;
  }
  function worldSeedOf(state) {
    if (!state) return 1;
    if (state.worldSeed != null && state.worldSeed !== '') return state.worldSeed >>> 0;
    return (state.seed >>> 0) || 1;
  }
  function aiRngSeed(worldSeed, day) {
    const n = hashSeed(String(worldSeed >>> 0) + ':' + String(day || 1));
    return n || 1;
  }
  function placeKey(cat) {
    if (!cat || cat.id == null || cat.id === '') return null;
    return String(cat.id);
  }
  function playerPlaceIds(state) {
    const pride = state && state.records && state.records.pride;
    if (!pride) return new Set();
    const ids = new Set();
    if (state.cat && !state.dead) {
      const id = state.cat.catId || state.cat.id;
      if (id != null && id !== '') ids.add(String(id));
    }
    const members = state.records.members;
    if (Array.isArray(members)) {
      for (const row of members) {
        const id = row && (row.catId || row.id);
        if (id != null && id !== '') ids.add(String(id));
      }
    }
    for (const npc of Object.values(state.npcs || {})) {
      if (!npc || npc.dead || npc.faction !== pride.id) continue;
      const id = npc.id || npc.catId;
      if (id != null && id !== '') ids.add(String(id));
    }
    return ids;
  }
  function prideNames(prides) {
    const names = [];
    const seen = new Set();
    for (const name of PRIDES) {
      if (Object.prototype.hasOwnProperty.call(prides, name)) {
        names.push(name);
        seen.add(name);
      }
    }
    for (const name of Object.keys(prides).sort()) if (!seen.has(name)) names.push(name);
    return names;
  }
  function recordedPride(kin, id, present) {
    if (!kin) return null;
    const moves = Array.isArray(kin.moves) ? kin.moves : [];
    for (let i = moves.length - 1; i >= 0; i--) {
      const row = moves[i];
      if (!row) continue;
      const rowId = Array.isArray(row) ? row[0] : row.id;
      const pride = Array.isArray(row) ? row[1] : row.pride;
      if (rowId == null || String(rowId) !== id) continue;
      if (present.has(pride)) return pride;
    }
    const home = plainObject(kin.home) ? kin.home : (plainObject(kin.pride) ? kin.pride : null);
    if (!home) return null;
    const named = home[id];
    return present.has(named) ? named : null;
  }
  function keepInPlace(list, keep) {
    const next = [];
    const seen = new Set();
    for (const cat of list) {
      const key = placeKey(cat);
      if (key != null && seen.has(key)) continue;
      if (!keep(cat)) continue;
      if (key != null) seen.add(key);
      next.push(cat);
    }
    list.length = 0;
    for (const cat of next) list.push(cat);
  }
  // One id, one place. The player's pride wins, then an AI pride wins over the pool.
  // Two AI prides: the latest kin.moves entry that names one of those prides, else kin.home, else roster order.
  function dedupeAiPlaces(state) {
    const ai = state && state.records && state.records.breeding && state.records.breeding.ai;
    if (!plainObject(ai) || !plainObject(ai.prides)) return;
    const order = prideNames(ai.prides);
    const player = playerPlaceIds(state);
    const kin = plainObject(ai.kin) ? ai.kin : null;
    const present = new Map();
    for (const name of order) {
      const list = ai.prides[name];
      if (!Array.isArray(list)) continue;
      for (const cat of list) {
        const key = placeKey(cat);
        if (key == null) continue;
        if (!present.has(key)) present.set(key, new Set());
        present.get(key).add(name);
      }
    }
    const winner = new Map();
    for (const [key, names] of present) {
      if (player.has(key)) {
        winner.set(key, 'player');
        continue;
      }
      const recorded = recordedPride(kin, key, names);
      if (recorded) winner.set(key, recorded);
      else {
        for (const name of order) if (names.has(name)) { winner.set(key, name); break; }
      }
    }
    for (const name of order) {
      const list = ai.prides[name];
      if (!Array.isArray(list)) continue;
      keepInPlace(list, (cat) => {
        const key = placeKey(cat);
        return key == null || winner.get(key) === name;
      });
    }
    if (Array.isArray(ai.pool)) {
      keepInPlace(ai.pool, (cat) => {
        const key = placeKey(cat);
        if (key == null) return true;
        if (player.has(key) || winner.has(key)) return false;
        return true;
      });
    }
  }
  function migrateSave(state) {
    ensure(state);
    dedupeAiPlaces(state);
    if (state.worldSeed == null || state.worldSeed === '') state.worldSeed = (state.seed >>> 0) || 1;
    const abs = state.absDay || state.day || 1;
    if (state.cat) migrateCat(state.cat, abs, 'player');
    for (const npc of Object.values(state.npcs || {})) migrateCat(npc, abs, 'premade');
    backfillLineage(state);
    if (!state.records.pregnancies) state.records.pregnancies = [];
    if (!state.records.litters) state.records.litters = [];
    const book = state.records.breeding;
    if (book && book.ai) {
      if (aiIsEmpty(book.ai)) book.ai = reseedEmptyAi(null, aiRngSeed(worldSeedOf(state), state.day || 1));
      ensureStoredAi(book.ai, worldSeedOf(state), state);
      if (!book.ai.kin.rngFromWorldSeed) {
        const seed = worldSeedOf(state);
        book.ai.kin.worldSeed = seed;
        book.ai.kin.rngState = aiRngSeed(seed, state.day || 1);
        book.ai.kin.rngFromWorldSeed = true;
      }
    }
    return state;
  }
  function fill(text, vars) {
    return String(text || '').replace(/\{(\w+)\}/g, (token, key) => (
      vars && vars[key] != null && vars[key] !== '' ? String(vars[key]) : token
    ));
  }
  function pickNarration(node, index) {
    if (Array.isArray(node)) return node[index % node.length];
    return node;
  }
  function momentLines(momentId, path, vars, index) {
    const book = lines();
    let node = (book.moments && book.moments[momentId]) || book[momentId];
    if (!node) return [];
    if (momentId === 'litter_born' && vars && vars.litterWord === 'a cub' && node.size1) node = node.size1;
    for (const key of path || []) node = node && node[key];
    if (!node) return [];
    if (typeof node === 'string') return [fill(node, vars)];
    const narration = pickNarration(node.narration || node, index || 0);
    const texts = [];
    if (typeof narration === 'string') texts.push(fill(narration, vars));
    if (node && typeof node.outcome === 'string') texts.push(fill(node.outcome, vars));
    if (node && typeof node.mateSay === 'string') texts.push(fill(node.mateSay, vars));
    return texts;
  }
  function openToken(text) {
    return /(?:^|[.!?]\s+)\{[A-Za-z]/.test(String(text || ''));
  }
  function rawToken(text) {
    return /\{[A-Za-z][^}]*\}/.test(String(text || ''));
  }
  function deathP(age, cubMult) {
    const years = Number(age) || 0;
    const mult = cubMult == null ? 1 : cubMult;
    if (years < 4) return 0.04 * mult;
    if (years < 40) return 0.005;
    return Math.min(0.40, 0.02 + 0.02 * Math.floor((years - 40) / 4));
  }
  function makeRng(seed) {
    let a = seed >>> 0;
    return function rng() {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(list, rng) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    return list;
  }
  function yearOf(day) { return Math.floor((Math.max(1, day) - 1) / RULES.yearLengthDays); }
  function eventCard(id, title, texts) {
    return {
      eventId: id,
      title: title,
      beats: texts.filter(Boolean).map((text) => ({ kind: 'narration', text })),
      choices: [],
      breeding: true
    };
  }
  function offlineLines(momentId, path, vars) {
    const texts = momentLines(momentId, ['offlineFallback'].concat(path || []), vars, 0);
    if (texts.length) return texts;
    return momentLines(momentId, path || [], vars, 0);
  }
  function prideIdOf(state) {
    return state && state.records && state.records.pride && state.records.pride.id;
  }
  function heldCount(state) {
    const id = prideIdOf(state);
    const claims = state && state.map && state.map.claims;
    if (!id || !claims) return state && state.records && state.records.pride ? 1 : 0;
    let n = 0;
    for (const bag of Object.values(claims)) {
      let best = null;
      let score = -1;
      for (const [who, value] of Object.entries(bag || {})) {
        if (value > score) { score = value; best = who; }
      }
      if (best === id) n += 1;
    }
    return n || 1;
  }
  function livingMembers(state) {
    const id = prideIdOf(state);
    const cats = [];
    if (state.cat && !state.dead) cats.push(state.cat);
    for (const npc of Object.values(state.npcs || {})) {
      if (!npc || npc.dead) continue;
      if (id && (npc.faction === id || (state.records.members || []).some((row) => row.catId === npc.id))) cats.push(npc);
    }
    return cats;
  }
  function mateOf(state) {
    const id = state.records && state.records.matePair && state.records.matePair.mateId;
    return id && state.npcs ? state.npcs[id] : null;
  }
  function damOf(state) {
    const mate = mateOf(state);
    if (!state.cat || !mate) return null;
    if (state.cat.pregnancy) return state.cat;
    if (mate.pregnancy) return mate;
    const female = String(state.cat.sex || '').toLowerCase() === 'female' ? state.cat : mate;
    return female;
  }
  function bookOf(state) {
    if (!state.records.breeding) state.records.breeding = { shown: {}, agedDay: 0, year: -1 };
    return state.records.breeding;
  }
  function varsFor(state, extra) {
    const mate = mateOf(state);
    const dam = damOf(state);
    const sire = dam === state.cat ? mate : state.cat;
    return Object.assign({
      playerName: state.cat && state.cat.name,
      mateName: mate && mate.name,
      damName: dam && (dam.name || (dam === state.cat ? state.cat.name : mate && mate.name)),
      sireName: sire && (sire.name || state.cat.name),
      needsWord: needsWord(state.needs),
      litterWord: dam && dam.pregnancy && dam.pregnancy.litterWord
    }, extra || {});
  }
  function growCat(cat) {
    if (!cat || cat.dead) return;
    cat.ageSeasons = (Number(cat.ageSeasons) || 0) + 1;
    const stage = lifeStage(cat.ageSeasons);
    cat.lifeStage = stage;
    if (cat.stage && cat.stage !== 'elder') cat.stage = stage;
  }
  function conceivePair(state, rng) {
    if (!state.records || !state.records.pride || !state.records.matePair) return null;
    const mate = mateOf(state);
    if (!mate || mate.dead || state.dead) return null;
    const book = bookOf(state);
    const year = yearOf(state.day || 1);
    if (book.year === year) return null;
    if (!inSpring(state.day || 1)) return null;
    const bonded = state.records.matePair.bondedDay || 1;
    const start = year * RULES.yearLengthDays + 1;
    const dueDay = inSpring(bonded) && yearOf(bonded) === year ? bonded : start;
    if ((state.day || 1) < dueDay) return null;
    const dam = String(state.cat.sex || '').toLowerCase() === 'female' ? state.cat : mate;
    const sire = dam === state.cat ? mate : state.cat;
    if (dam.pregnancy) return null;
    if (!fertile(dam) || !fertile(sire)) return null;
    const members = livingMembers(state).length;
    const regions = heldCount(state);
    if (!playerMayConceive(members, regions)) {
      book.year = year;
      book.blocked = true;
      return null;
    }
    const size = litterSize(rng);
    dam.pregnancy = {
      conceivedAbsDay: state.day,
      dueAbsDay: dueAbsDay(state.day),
      sireId: sire.catId || sire.id,
      litterSize: size,
      litterWord: litterWord(size)
    };
    book.year = year;
    book.blocked = false;
    const role = dam === state.cat ? 'playerDam' : 'playerSire';
    return eventCard('breeding.pregnancy_known', 'Cubs are coming', offlineLines('pregnancy_known', [role], varsFor(state)));
  }
  function bearLitter(state, rng) {
    const dam = damOf(state);
    if (!dam || !dam.pregnancy) return null;
    if ((state.day || 1) < dam.pregnancy.dueAbsDay) return null;
    const book = bookOf(state);
    const key = 'born-' + dam.pregnancy.conceivedAbsDay;
    if (book.shown[key]) return null;
    const preg = dam.pregnancy;
    const sire = mateOf(state) && (dam === state.cat ? mateOf(state) : state.cat);
    const CatTraits = typeof require === 'function' ? require('./cat-traits') : (typeof self !== 'undefined' ? self.CatTraits : null);
    genesFromNpc(sire);
    genesFromNpc(dam);
    const litterId = 'litter-' + preg.conceivedAbsDay;
    const cubs = [];
    const femaleNames = ['Pebble', 'Fern', 'Mist', 'Wren', 'Lark'];
    const maleNames = ['Flint', 'Reed', 'Ash', 'Bram', 'Tor'];
    for (let i = 0; i < preg.litterSize; i++) {
      const sex = rng() < 0.5 ? 'female' : 'male';
      const names = sex === 'female' ? femaleNames : maleNames;
      const id = litterId + '-' + i;
      stampFounder(sire);
      stampFounder(dam);
      const bred = sire && CatTraits && CatTraits.breedCub ? CatTraits.breedCub(sire, dam, rng) : null;
      const sireId = preg.sireId || (sire && (sire.catId || sire.id)) || null;
      const damId = dam.catId || dam.id || null;
      const cub = {
        id, name: names[i % names.length], sex, stage: 'cub', lifeStage: 'cub', ageSeasons: 0,
        birthAbsDay: state.day, faction: prideIdOf(state), met: true, dead: false,
        litterId,
        genes: bred ? bred.genes : { v: 2, loci: {}, personality: inheritPersonality(
          (dam.genes && dam.genes.personality) || {},
          (sire && sire.genes && sire.genes.personality) || {},
          rng
        ) },
        traits: bred ? bred.traits : [],
        bloodline: bred ? bred.bloodline : {},
        aptitude: rollAptitude(id, 'other'),
        aptitudeTaught: emptyTaught()
      };
      writeLineage(cub, sireId, damId, sire, dam);
      state.npcs[id] = cub;
      cubs.push(cub);
    }
    if (!Array.isArray(state.records.litters)) state.records.litters = [];
    state.records.litters.push({ id: litterId, day: state.day, size: preg.litterSize, cubIds: cubs.map((cub) => cub.id) });
    dam.pregnancy = null;
    book.shown[key] = true;
    const role = dam === state.cat ? 'playerDam' : 'playerSire';
    const path = preg.litterWord === 'a cub' ? [role] : [role];
    const moment = 'litter_born';
    const texts = offlineLines(moment, path, varsFor(state, { litterWord: preg.litterWord, cubName: cubs[0] && cubs[0].name }));
    return eventCard('breeding.litter_born', 'The cubs arrive', texts);
  }
  function seasonTick(state, rng) {
    const day = state.day || 1;
    if (day <= 1 || (day - 1) % RULES.daysPerSeason !== 0) return null;
    const book = bookOf(state);
    if (book.agedDay === day) return null;
    book.agedDay = day;
    growCat(state.cat);
    if (typeof rng === 'function') noteAgeDeath(state, rng);
    for (const npc of Object.values(state.npcs || {})) {
      if (npc && (npc.faction === prideIdOf(state) || npc.litterId)) growCat(npc);
    }
    const members = livingMembers(state).length;
    const regions = heldCount(state);
    const next = bumpOvercrowding(state.records.overcrowding, members, regions, day);
    const wasOver = state.records.overcrowding && state.records.overcrowding.seasonsOver > 0;
    state.records.overcrowding = next;
    if (next.over && !wasOver) return eventCard('breeding.overcrowded', 'The pride is pressed', offlineLines('overcrowded', [], varsFor(state)));
    if (!next.over && wasOver) return eventCard('breeding.eased', 'The press eases', offlineLines('overcrowding_eased', [], varsFor(state)));
    return null;
  }
  function tickAi(state, slots) {
    const day = state.day || 1;
    if (day <= 1 || (day - 1) % RULES.daysPerSeason !== 0) return;
    const book = bookOf(state);
    if (book.aiDay === day) return;
    book.aiDay = day;
    const worldSeed = worldSeedOf(state);
    const seeded = aiRngSeed(worldSeed, day);
    if (!book.ai || typeof book.ai !== 'object' || Array.isArray(book.ai) || aiIsEmpty(book.ai)) {
      book.ai = reseedEmptyAi(slots, seeded);
    }
    ensureStoredAi(book.ai, seeded, state);
    const kin = book.ai.kin;
    kin.worldSeed = worldSeed >>> 0;
    kin.rngFromWorldSeed = true;
    kin.rngState = seeded;
    const live = hydrateAiWorld(book.ai);
    stepAi(live, ((day - 1) / RULES.daysPerSeason) % 4);
    book.ai.pool = live.pool;
    book.ai.prides = live.prides;
    book.ai.regs = live.regs;
  }
  function breedingActive(state) {
    return !!(state && state.records && (state.records.pride || state.records.matePair || (state.cat && state.cat.pregnancy)));
  }
  function onDay(state, opts) {
    if (!breedingActive(state)) return null;
    ensure(state);
    const rng = makeRng((state.seed || 1) + (state.day || 1) * 97);
    const optsSlots = opts && opts.slots;
    tickAi(state, optsSlots, rng);
    const season = seasonTick(state, rng);
    const born = bearLitter(state, rng);
    const conceived = conceivePair(state, rng);
    return born || conceived || season;
  }
  function litterLostEvent(state) {
    const dam = damOf(state);
    if (!dam || !dam.pregnancy) return null;
    const playerIsDam = dam === state.cat;
    if (playerIsDam && !state.dead) return null;
    if (!playerIsDam && !dam.dead) return null;
    const role = playerIsDam ? 'playerDam' : 'playerSire';
    dam.pregnancy = null;
    return eventCard('breeding.litter_lost', 'The litter is lost', offlineLines('litter_lost', [role], varsFor(state)));
  }
  function noHeirEvent(state) {
    return eventCard('breeding.player_no_heir', 'The pride\'s story ends', offlineLines('natural_death', ['player_no_heir'], varsFor(state)));
  }
  function retireEvent(state, heirName) {
    return eventCard('breeding.story_retire', 'You step back', offlineLines('story_retire', [], varsFor(state, { heirName: heirName || '' })));
  }
  function cubsOf(state) {
    return Object.values(state.npcs || {}).filter((npc) => npc && !npc.dead && npc.litterId);
  }
  function view(state) {
    const dam = state && damOf(state);
    const crowd = state && state.records && state.records.overcrowding;
    return {
      pregnant: !!(dam && dam.pregnancy),
      pregnancy: dam && dam.pregnancy,
      cubs: state ? cubsOf(state) : [],
      warning: !!(crowd && crowd.over),
      seasonsOver: crowd ? crowd.seasonsOver : 0,
      capacity: state ? capacity(heldCount(state)) : 0,
      members: state ? livingMembers(state).length : 0,
      lines: {
        pregnancy: dam && dam.pregnancy ? offlineLines('pregnancy_known', [dam === state.cat ? 'playerDam' : 'playerSire'], varsFor(state)) : [],
        warning: crowd && crowd.over ? offlineLines('overcrowded', [], varsFor(state)) : []
      }
    };
  }

  function freshKin(seed) {
    return { nextId: 0, parents: {}, rngState: (seed >>> 0) || 1, pairUps: 0 };
  }
  function plainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }
  function parentSource(stored) {
    const world = stored && stored.world;
    if (!plainObject(world)) return null;
    if (plainObject(world.parents)) return world;
    if (plainObject(world.data) && plainObject(world.data.parents)) return world.data;
    return null;
  }
  function maxParentId(parents) {
    let max = 0;
    for (const key of Object.keys(parents || {})) {
      const n = Number(key);
      if (Number.isFinite(n) && n > max) max = n;
    }
    return max;
  }
  function numericId(value) {
    const n = typeof value === 'number' ? value : (typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  function copyKinFields(kin, from) {
    if (!from) return;
    if (plainObject(from.parents)) kin.parents = from.parents;
    if (from.nextId != null && Number.isFinite(Number(from.nextId))) kin.nextId = Number(from.nextId);
    if (from.rngState != null && Number.isFinite(Number(from.rngState))) kin.rngState = Number(from.rngState);
    if (from.pairUps != null && Number.isFinite(Number(from.pairUps))) kin.pairUps = Number(from.pairUps);
  }
  function rosterLists(stored) {
    const lists = [];
    if (plainObject(stored.prides)) {
      for (const list of Object.values(stored.prides)) if (Array.isArray(list)) lists.push(list);
    }
    if (Array.isArray(stored.pool)) lists.push(stored.pool);
    return lists;
  }
  function maxAssignedId(stored, state) {
    let max = 0;
    const kin = stored && stored.kin;
    if (kin && plainObject(kin.parents)) {
      max = Math.max(max, maxParentId(kin.parents));
      for (const row of Object.values(kin.parents)) {
        if (!Array.isArray(row)) continue;
        max = Math.max(max, numericId(row[0]), numericId(row[1]));
      }
    }
    const from = parentSource(stored);
    if (from) {
      max = Math.max(max, numericId(from.nextId), maxParentId(from.parents));
      if (plainObject(from.parents)) {
        for (const row of Object.values(from.parents)) {
          if (!Array.isArray(row)) continue;
          max = Math.max(max, numericId(row[0]), numericId(row[1]));
        }
      }
    }
    for (const list of rosterLists(stored)) {
      for (const cat of list) {
        if (!cat) continue;
        max = Math.max(max, numericId(cat.id));
        const genes = cat.genes || {};
        max = Math.max(max, numericId(genes.sireId), numericId(genes.damId), numericId(cat.sireId), numericId(cat.damId));
      }
    }
    if (state) {
      const cats = [state.cat].concat(Object.values(state.npcs || {}));
      for (const cat of cats) {
        if (!cat) continue;
        max = Math.max(max, numericId(cat.id), numericId(cat.catId));
        const genes = cat.genes || {};
        max = Math.max(max, numericId(genes.sireId), numericId(genes.damId));
      }
      const members = state.records && state.records.members;
      if (Array.isArray(members)) {
        for (const member of members) max = Math.max(max, numericId(member && (member.id || member.catId)));
      }
    }
    return max;
  }
  function moveLineageIntoGenes(cat) {
    if (!cat || typeof cat !== 'object') return;
    if (!plainObject(cat.genes)) cat.genes = {};
    if (cat.genes.sireId === undefined && Object.prototype.hasOwnProperty.call(cat, 'sireId')) cat.genes.sireId = cat.sireId;
    if (cat.genes.damId === undefined && Object.prototype.hasOwnProperty.call(cat, 'damId')) cat.genes.damId = cat.damId;
    if (cat.genes.sireId === undefined) cat.genes.sireId = null;
    if (cat.genes.damId === undefined) cat.genes.damId = null;
    delete cat.sireId;
    delete cat.damId;
  }
  function aiIsEmpty(stored) {
    if (!plainObject(stored)) return false;
    if (plainObject(stored.kin)) return false;
    if (plainObject(stored.prides)) return false;
    if (Array.isArray(stored.pool)) return false;
    if (plainObject(stored.regs) && Object.keys(stored.regs).length) return false;
    const from = parentSource(stored);
    if (from && ((plainObject(from.parents) && Object.keys(from.parents).length) || from.nextId != null)) return false;
    return true;
  }
  function reseedEmptyAi(slots, seed) {
    const list = normalizeSlots(slots);
    return storeAiWorld(createAiWorld(list.length ? list : loadSlots(), null, seed));
  }
  function ensureStoredAi(stored, seed, state) {
    if (!plainObject(stored)) return;
    const seeded = (seed >>> 0) || 1;
    if (!plainObject(stored.kin)) {
      const kin = freshKin(seeded);
      copyKinFields(kin, parentSource(stored));
      stored.kin = kin;
    }
    const kin = stored.kin;
    if (!plainObject(kin.parents)) {
      kin.parents = {};
      const from = parentSource(stored);
      if (from && plainObject(from.parents)) kin.parents = from.parents;
    }
    // nextId is the last issued id. add() increments before it returns, so the
    // next newborn is nextId + 1. The floor is the highest id already in use,
    // which makes that newborn at least max + 1, and an existing counter is never lowered.
    const covered = maxAssignedId(stored, state);
    const current = Number(kin.nextId);
    if (!Number.isFinite(current) || current < covered) kin.nextId = covered;
    else kin.nextId = current;
    if (kin.rngState == null || !Number.isFinite(Number(kin.rngState))) kin.rngState = seeded;
    if (kin.pairUps == null || !Number.isFinite(Number(kin.pairUps))) kin.pairUps = 0;
    if (!plainObject(stored.prides)) stored.prides = { highcrag: [], bonefield: [], mistwood: [] };
    for (const pride of ['highcrag', 'bonefield', 'mistwood']) {
      if (!Array.isArray(stored.prides[pride])) stored.prides[pride] = [];
    }
    if (!Array.isArray(stored.pool)) stored.pool = [];
    if (!plainObject(stored.regs)) stored.regs = { highcrag: 4, bonefield: 3, mistwood: 3 };
    for (const pride of ['highcrag', 'bonefield', 'mistwood']) {
      if (stored.regs[pride] == null) stored.regs[pride] = { highcrag: 4, bonefield: 3, mistwood: 3 }[pride];
    }
    for (const list of rosterLists(stored)) for (const cat of list) moveLineageIntoGenes(cat);
    if (plainObject(stored.world) && Object.keys(stored.world).length === 0) delete stored.world;
  }
  function hydrateKin(data, externalRng) {
    if (!data || typeof data !== 'object') data = freshKin(1);
    if (!data.parents || typeof data.parents !== 'object' || Array.isArray(data.parents)) data.parents = {};
    if (data.rngState == null) data.rngState = 1;
    const par = data.parents;
    let roster = null;
    function useRoster(lists) {
      roster = Object.create(null);
      const rows = Array.isArray(lists) ? lists : [lists];
      for (const list of rows) {
        const cats = Array.isArray(list) ? list : (list ? [list] : []);
        for (const cat of cats) if (cat && cat.id != null) roster[cat.id] = cat;
      }
    }
    function parentsOf(id) {
      const genes = roster && roster[id] && roster[id].genes;
      if (genes && (genes.sireId != null || genes.damId != null)) {
        return [genes.sireId == null ? null : genes.sireId, genes.damId == null ? null : genes.damId];
      }
      const row = par[id] || [null, null];
      return [row[0] == null ? null : row[0], row[1] == null ? null : row[1]];
    }
    const rng = typeof externalRng === 'function' ? externalRng : function rng() {
      let a = ((Number(data.rngState) || 0) + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      data.rngState = a;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    function add(sire, dam) {
      data.nextId = (Number(data.nextId) || 0) + 1;
      par[data.nextId] = [sire == null ? null : sire, dam == null ? null : dam];
      return data.nextId;
    }
    const memo = {};
    function f(a, b) {
      if (a == null || b == null) return 0;
      if (a === b) {
        const row = parentsOf(a);
        return 0.5 * (1 + f(row[0], row[1]));
      }
      if (a < b) { const t = a; a = b; b = t; }
      const key = a + ':' + b;
      if (key in memo) return memo[key];
      const row = parentsOf(a);
      const value = row[0] == null && row[1] == null ? 0 : 0.5 * (f(row[0], b) + f(row[1], b));
      memo[key] = value;
      return value;
    }
    return {
      data,
      rng,
      add,
      useRoster,
      related(a, b) { return 2 * f(a, b); }
    };
  }
  function createKin(rng) {
    return hydrateKin(freshKin(1), rng);
  }
  function storeAiWorld(live) {
    return { kin: live.kin, prides: live.prides, pool: live.pool, regs: live.regs };
  }
  function hydrateAiWorld(stored) {
    if (!stored.kin) stored.kin = freshKin(1);
    return {
      kin: stored.kin,
      prides: stored.prides,
      pool: stored.pool,
      regs: stored.regs,
      world: hydrateKin(stored.kin)
    };
  }
  function aiGeneration(cat) {
    const n = cat && Number(cat.generation);
    return Number.isFinite(n) && n >= 1 ? n : 1;
  }
  function aiCubGeneration(dam, roster) {
    const sire = roster && dam && dam.mate != null ? roster.find((row) => row.id === dam.mate) : null;
    return Math.max(aiGeneration(dam), aiGeneration(sire)) + 1;
  }
  function simCat(world, sex, age, sire, dam, born, contentment, generation) {
    const rng = world.rng;
    const closeP = born ? 0.3 : 0.15;
    let close = 0;
    let hostile = 0;
    for (let i = 0; i < 3; i++) if (rng() < closeP) close += 1;
    for (let i = 0; i < 3; i++) if (rng() < 0.1) hostile += 1;
    return {
      id: world.add(sire, dam), sex, age, mate: null, preg: 0, born: !!born,
      close, hostile, role: rng() < 0.5 ? 5 : 0, loy: born ? 4 : 0,
      c: contentment == null ? 60 : contentment, low: 0, alive: true, player: false, warned: 0,
      generation: generation == null ? 1 : generation,
      genes: { sireId: sire == null ? null : sire, damId: dam == null ? null : dam }
    };
  }
  function simFertile(cat) { return cat.age >= 8 && cat.age <= (cat.sex === 'F' ? 44 : 48); }
  function pairUp(world, cats) {
    if (world && world.useRoster) world.useRoster(cats);
    if (world && world.data) world.data.pairUps = (Number(world.data.pairUps) || 0) + 1;
    const by = {};
    for (const cat of cats) by[cat.id] = cat;
    for (const cat of cats) if (cat.mate != null && !by[cat.mate]) cat.mate = null;
    const fem = shuffle(cats.filter((cat) => cat.sex === 'F' && cat.mate == null && simFertile(cat)), world.rng);
    const mal = shuffle(cats.filter((cat) => cat.sex === 'M' && cat.mate == null && simFertile(cat)), world.rng);
    for (const female of fem) {
      for (const male of mal) {
        if (male.mate == null && world.related(female.id, male.id) < 0.125) {
          female.mate = male.id;
          male.mate = female.id;
          break;
        }
      }
    }
  }
  function conceiveList(cats) {
    const by = {};
    for (const cat of cats) by[cat.id] = cat;
    const out = [];
    for (const cat of cats) {
      if (cat.sex === 'F' && cat.preg === 0 && by[cat.mate] && simFertile(cat) && simFertile(by[cat.mate])) out.push([cat, by[cat.mate]]);
    }
    return out;
  }
  function simPenalty(mode, k, cap, seasons) {
    if (seasons <= 0) return 0;
    if (mode === 'flat') return -k;
    return -Math.min(k * seasons, cap);
  }
  function loadSlots() {
    if (typeof require !== 'function') return [];
    try { return require('../data/world-slots.json').slots; } catch (e) { return []; }
  }
  const START_MATES = [['hc01', 'hc03'], ['hc02', 'hc06'], ['bf01', 'bf04'], ['mw02', 'mw04']];
  const START_REGIONS = { highcrag: 4, bonefield: 3, mistwood: 3 };
  const PRIDES = ['highcrag', 'bonefield', 'mistwood'];
  function createAiWorld(slots, rng, seed) {
    const kin = freshKin(seed == null ? 1 : seed);
    const world = hydrateKin(kin, rng);
    const prides = { highcrag: [], bonefield: [], mistwood: [] };
    const pool = [];
    const sid = {};
    for (const sl of normalizeSlots(slots)) {
      let age = sl.ageSeasons;
      if (sl.slot === 'hc09' || sl.slot === 'mw08') age = 7;
      const cat = simCat(world, String(sl.sex || 'f')[0].toUpperCase() === 'M' ? 'M' : 'F', age, null, null, true, 60);
      sid[sl.slot] = cat;
      if (sl.faction === 'loner') pool.push(cat);
      else if (prides[sl.faction]) prides[sl.faction].push(cat);
    }
    for (const pair of START_MATES) {
      if (sid[pair[0]] && sid[pair[1]]) {
        sid[pair[0]].mate = sid[pair[1]].id;
        sid[pair[1]].mate = sid[pair[0]].id;
      }
    }
    return { kin, world, prides, pool, regs: Object.assign({}, START_REGIONS) };
  }
  function crossPair(box, px) {
    const { world, prides, pool } = box;
    if (world.useRoster) world.useRoster(PRIDES.map((pride) => prides[pride]).concat([pool]));
    const rng = world.rng;
    for (const pride of PRIDES) {
      const females = shuffle(prides[pride].filter((cat) => cat.sex === 'F' && cat.mate == null && simFertile(cat)), rng);
      for (const female of females) {
        if (rng() >= px) continue;
        const src = [];
        for (const other of PRIDES) if (other !== pride) for (const male of prides[other]) src.push([other, male]);
        for (const male of pool) src.push([null, male]);
        const open = src.filter((row) => row[1].sex === 'M' && row[1].mate == null && simFertile(row[1]) && world.related(female.id, row[1].id) < 0.125);
        if (!open.length) continue;
        const pick = open[Math.floor(rng() * open.length)];
        const from = pick[0] == null ? pool : prides[pick[0]];
        const at = from.indexOf(pick[1]);
        if (at >= 0) from.splice(at, 1);
        prides[pride].push(pick[1]);
        pick[1].mate = female.id;
        female.mate = pick[1].id;
      }
    }
  }
  function stepAi(box, season, rng) {
    if (typeof rng === 'function') box.world.rng = rng;
    rng = box.world.rng;
    if (season === 0) {
      for (const pride of PRIDES) pairUp(box.world, box.prides[pride]);
      crossPair(box, RULES.crossPrideChance);
    }
    for (const pride of PRIDES) {
      let cats = box.prides[pride];
      const capn = RULES.capacityPerRegion * box.regs[pride];
      if (season === 0) {
        const pairs = shuffle(conceiveList(cats), rng);
        let room = capn - cats.length;
        for (const pair of pairs) {
          if (cats.length > 1500) break;
          const size = litterSize(rng);
          if (size <= room) { pair[0].preg = size; room -= size; }
        }
      }
      if (season === 1) {
        const born = [];
        for (const cat of cats) {
          if (!cat.preg) continue;
          for (let i = 0; i < cat.preg; i++) born.push(simCat(box.world, rng() < 0.5 ? 'M' : 'F', 0, cat.mate, cat.id, true, 60, aiCubGeneration(cat, cats)));
          cat.preg = 0;
        }
        cats = cats.concat(born);
      }
      cats = cats.filter((cat) => rng() >= deathP(cat.age));
      const alive = {};
      for (const cat of cats) alive[cat.id] = true;
      for (const cat of cats) if (cat.mate != null && !alive[cat.mate]) cat.mate = null;
      const elders = cats.filter((cat) => cat.age >= 4);
      if (elders.length && rng() < 0.05) {
        const gone = elders[Math.floor(rng() * elders.length)];
        cats = cats.filter((cat) => cat !== gone);
        gone.mate = null;
        box.pool.push(gone);
        for (const cat of cats) if (cat.mate === gone.id) cat.mate = null;
      }
      box.prides[pride] = cats;
    }
    box.pool = box.pool.filter((cat) => rng() >= deathP(cat.age));
    const stay = [];
    for (const cat of box.pool) {
      if (rng() < 0.08) {
        const back = PRIDES[Math.floor(rng() * PRIDES.length)];
        cat.mate = null;
        box.prides[back].push(cat);
      } else stay.push(cat);
    }
    // Replace the shared pool array in place. Assigning a new array would leave
    // the stored world pointing at the old pool, so a cat who just joined a pride
    // would still be listed in the pool.
    box.pool.length = 0;
    for (const cat of stay) box.pool.push(cat);
    prideWins(box);
  }
  function prideWins(box) {
    const inPride = new Set();
    for (const pride of PRIDES) {
      const list = Array.isArray(box.prides[pride]) ? box.prides[pride] : [];
      const kept = [];
      const seen = new Set();
      for (const cat of list) {
        if (!cat || cat.id == null || seen.has(cat.id)) continue;
        seen.add(cat.id);
        inPride.add(cat.id);
        kept.push(cat);
      }
      box.prides[pride] = kept;
    }
    const poolSeen = new Set();
    const pool = Array.isArray(box.pool) ? box.pool : [];
    const stayed = [];
    for (const cat of pool) {
      if (!cat || cat.id == null || inPride.has(cat.id) || poolSeen.has(cat.id)) continue;
      poolSeen.add(cat.id);
      stayed.push(cat);
    }
    pool.length = 0;
    for (const cat of stayed) pool.push(cat);
    box.pool = pool;
  }
  function runPlayer(cfg, seed) {
    const rng = makeRng(20261127 * 1000 + seed);
    const world = createKin(rng);
    world.rng = rng;
    let regions = cfg.regions;
    const cpr = cfg.cpr;
    const pen = cfg.pen;
    let seasonsOver = 0;
    const female = simCat(world, 'F', 12, null, null, false, 60);
    const male = simCat(world, 'M', 12, null, null, false, 60);
    female.player = true;
    female.mate = male.id;
    male.mate = female.id;
    female.loy = male.loy = 4;
    let cats = [female, male];
    const sizes = [];
    let firstWarn = null;
    for (let y = 0; y < 20; y++) {
      for (let s = 0; s < 4; s++) {
        const t = y * 4 + s;
        if (t > 0) for (const cat of cats) cat.age += 1;
        if (s === 0) {
          pairUp(world, cats);
          const left = cats.filter((cat) => cat.mate == null && simFertile(cat));
          const playerLeft = left.filter((cat) => cat.player);
          let pick = null;
          if (playerLeft.length && rng() < 0.5) pick = playerLeft[0];
          else {
            const rest = left.filter((cat) => !cat.player);
            if (rest.length && rng() < (cfg.p_out == null ? 0.5 : cfg.p_out)) pick = rest[Math.floor(rng() * rest.length)];
          }
          if (pick) {
            const outsider = simCat(world, pick.sex === 'F' ? 'M' : 'F', 12 + Math.floor(rng() * 9), null, null, false, 50);
            outsider.mate = pick.id;
            pick.mate = outsider.id;
            cats.push(outsider);
          }
          const pairs = shuffle(conceiveList(cats), rng);
          let room = cpr * regions - cats.length;
          for (const pair of pairs) {
            const size = litterSize(rng);
            if (cfg.pgate === 'proposed' && room < 0) continue;
            if (cfg.pgate === 'room' && size > room) continue;
            if (cfg.pgate === 'room') room -= size;
            pair[0].preg = size;
          }
        }
        if (s === 1) {
          const born = [];
          for (const cat of cats) {
            if (!cat.preg) continue;
            for (let i = 0; i < cat.preg; i++) born.push(simCat(world, rng() < 0.5 ? 'M' : 'F', 0, cat.mate, cat.id, true, 60, aiCubGeneration(cat, cats)));
            cat.preg = 0;
          }
          cats = cats.concat(born);
        }
        cats = cats.filter((cat) => rng() >= deathP(cat.age));
        const by = {};
        for (const cat of cats) by[cat.id] = cat;
        for (const cat of cats) if (cat.mate != null && !by[cat.mate]) cat.mate = null;
        if (!cats.some((cat) => cat.player)) {
          const next = cats.filter((cat) => cat.age >= 4).sort((a, b) => b.age - a.age)[0];
          if (next) next.player = true;
        }
        const player = cats.find((cat) => cat.player);
        const n = cats.length;
        const capn = cpr * regions;
        if (n > capn) seasonsOver += 1;
        else seasonsOver = 0;
        const penN = simPenalty(pen[0], pen[1], pen[2], seasonsOver);
        const warned = [];
        for (const cat of cats) {
          let inp = 10 + cat.loy + cat.role + Math.min(9, 3 * cat.close) - Math.min(12, 4 * cat.hostile);
          if (by[cat.mate]) inp += 10;
          if (cat.age >= 8) inp += penN;
          cat.c = Math.max(0, Math.min(100, cat.c + inp));
          if (cat.age < 8 || cat.player) continue;
          if (cat.c < 25) cat.low += 1;
          else { cat.low = 0; cat.warned = 0; }
          if (cat.low === 2) {
            warned.push(cat);
            if (firstWarn == null) firstWarn = t;
          }
        }
        const leavers = [];
        for (const cat of cats) {
          if (cat.age < 8 || cat.player || cat.low <= 2) continue;
          if (player && (cat.id === player.mate)) continue;
          let mult = (1 + 0.15 * cat.hostile) * (1 - 0.2 * cat.close);
          mult = Math.max(0.4, Math.min(1.6, mult));
          if (by[cat.mate] || (cat.born && cat.close > 0)) mult *= 0.7;
          if (rng() < 0.30 * mult) leavers.push(cat);
        }
        if (leavers.length) {
          const gone = {};
          for (const cat of leavers) gone[cat.id] = true;
          cats = cats.filter((cat) => !gone[cat.id]);
          for (const cat of cats) if (gone[cat.mate]) cat.mate = null;
        }
        if (cfg.expand && seasonsOver >= 2 && regions < 7 && cats.filter((cat) => cat.age >= 8).length >= regions + 1 && rng() < 0.5) {
          regions += 1;
          seasonsOver = 0;
        }
      }
      sizes.push(cats.length);
    }
    return { sizes, firstWarn };
  }
  function runWorld(seed) {
    const rng = makeRng(20261127 * 7919 + seed);
    const box = createAiWorld(loadSlots(), rng);
    const sizes = { highcrag: [], bonefield: [], mistwood: [] };
    const peak = { highcrag: 0, bonefield: 0, mistwood: 0 };
    for (let y = 0; y < 20; y++) {
      for (let s = 0; s < 4; s++) {
        if (y + s > 0) {
          for (const pride of PRIDES) for (const cat of box.prides[pride]) cat.age += 1;
          for (const cat of box.pool) cat.age += 1;
        }
        stepAi(box, s, rng);
        for (const pride of PRIDES) peak[pride] = Math.max(peak[pride], box.prides[pride].length);
      }
      for (const pride of PRIDES) sizes[pride].push(box.prides[pride].length);
    }
    return { sizes, peak };
  }
  function median(values) {
    const v = values.slice().sort((a, b) => a - b);
    return v[Math.min(v.length - 1, Math.floor(0.5 * v.length))];
  }
  function simulate(seeds) {
    const n = seeds || 200;
    const founding = [];
    const player = [];
    const warned = [];
    const ai = { highcrag: [], bonefield: [], mistwood: [] };
    const extinct = { bonefield: 0, mistwood: 0 };
    let maxHc = 0;
    for (let i = 0; i < n; i++) {
      founding.push(runPlayer({ regions: 99, cpr: 4, pen: ['flat', 0, 0], expand: false, p_out: 0, pgate: 'none' }, i).sizes[9]);
      const held = runPlayer({ regions: 2, cpr: 4, pen: ['esc', 5, 20], expand: false, p_out: 0.5, pgate: 'proposed' }, i);
      player.push(held.sizes[9]);
      if (held.firstWarn != null && held.firstWarn < 40) warned.push(1);
      const world = runWorld(i);
      for (const pride of PRIDES) ai[pride].push(world.sizes[pride][9]);
      maxHc = Math.max(maxHc, world.peak.highcrag);
      if (world.sizes.bonefield[19] === 0) extinct.bonefield += 1;
      if (world.sizes.mistwood[19] === 0) extinct.mistwood += 1;
    }
    const figures = {
      seeds: n,
      foundingY10: median(founding),
      playerY10: median(player),
      warnByY10: Math.round(100 * warned.length / n),
      aiY10: { highcrag: median(ai.highcrag), bonefield: median(ai.bonefield), mistwood: median(ai.mistwood) },
      aiMax: maxHc,
      extinctY20: {
        bonefield: Math.round(100 * extinct.bonefield / n),
        mistwood: Math.round(100 * extinct.mistwood / n)
      }
    };
    return figures;
  }

  function normalizeSlots(slots) {
    if (!slots) return [];
    if (Array.isArray(slots)) return slots;
    if (Array.isArray(slots.slots)) return slots.slots;
    return [];
  }
  const LOOK_COAT = {
    tan: ['tawny', 'tawny'], gray: ['greydun', 'greydun'], brown: ['russet', 'russet'],
    black: ['melan', 'melan'], sandy: ['sandy', 'sandy'], pale: ['leuc', 'leuc'], ash: ['melan', 'leuc']
  };
  const LOOK_MARK = { none: 'plain', plain: 'plain', spotted: 'spotted', faintstripe: 'faintstripe', barred: 'faintstripe' };
  function lociFilled(genes) {
    const loci = genes && genes.loci;
    if (!loci || typeof loci !== 'object') return false;
    return Object.keys(loci).some((key) => Array.isArray(loci[key]) && loci[key].length);
  }
  function genesFromNpc(npc) {
    if (!npc) return null;
    if (lociFilled(npc.genes)) {
      const bare = !npc.genes.personality || !Object.keys(npc.genes.personality).length;
      if (bare && npc.personality) npc.genes.personality = Object.assign({}, npc.personality);
      return npc.genes;
    }
    const look = npc.look || (npc.appearance && typeof npc.appearance === 'object' ? npc.appearance : null);
    if (!look) return npc.genes || null;
    const mark = LOOK_MARK[look.markings] || 'plain';
    const eye = look.eyes || 'amber';
    const personality = Object.assign({}, (npc.genes && npc.genes.personality) || {}, npc.personality || {});
    npc.genes = {
      v: 2,
      loci: {
        coat: (LOOK_COAT[look.coat] || ['tawny', 'tawny']).slice(),
        dilute: ['D', 'D'],
        marking: [mark, mark],
        dorsal: ['ds', 'ds'],
        intensity: ['I+', 'I-'],
        white: ['none', 'none'],
        eyes: [eye, eye],
        saber: ['ivory', 'ivory'],
        het: ['Het', 'Het']
      },
      eyeRight: null,
      mutations: [],
      personality
    };
    return npc.genes;
  }
  const COPY = {
    prideOver: "The pride has outgrown this ground. There isn't room for everyone.",
    prideFull: "This ground is full. Any more cats and it'll get crowded.",
    prideRoom: "There's still room on this ground for the pride to grow.",
    cubThis: ' · cub, born this season',
    cubLast: ' · cub, born last season'
  };
  function prideGroundLine(members, capacity, warning) {
    const n = Number(members) || 0;
    const cap = Number(capacity) || 0;
    if (n > cap) return warning ? '' : COPY.prideOver;
    if (n === cap) return COPY.prideFull;
    return COPY.prideRoom;
  }
  function cubAgeLine(cub) {
    const age = Number(cub && cub.ageSeasons) || 0;
    if (age === 0) return COPY.cubThis;
    if (age === 1) return COPY.cubLast;
    let word = cub && cub.lifeStage;
    if (!word) {
      try { word = require('./directory').ageWord(age); } catch (e) { word = ''; }
    }
    return ' · ' + (word || 'cub');
  }
  function noteAgeDeath(state, rng) {
    if (!state || !state.cat || state.cat.dead || state.dead) return false;
    const seasons = Number(state.cat.ageSeasons) || 0;
    if (seasons < RULES.stageStart.elder) return false;
    if (rng() < deathP(seasons / 4)) {
      if (!state.records) state.records = {};
      state.records.ageDeath = true;
      return true;
    }
    return false;
  }

  return {
    RULES, TRAITS, BRANCHES, MARKINGS, NEED_ORDER,
    lifeStage, seasonStart, yearDay, seasonName, inSpring, fertile,
    litterSize, litterWord, dueAbsDay, capacity, contentmentPenalty, bumpOvercrowding,
    playerMayConceive, aiLitterFits, needsWord, markingEntry, markingDrawn,
    inheritPersonality, inheritAptitude, rollAptitude, migrateCat, ensure, migrateSave,
    genesFromNpc, normalizeSlots, prideGroundLine, cubAgeLine, noteAgeDeath, COPY,
    fill, momentLines, openToken, rawToken, lines, gaussian, roundHalfUp,
    onDay, view, litterLostEvent, noHeirEvent, retireEvent, deathP, simulate, heldCount, livingMembers,
    hydrateAiWorld, storeAiWorld
  };
});
