const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Payoffs = require('../src/renderer/js/payoffs');
const Pass2 = require('../src/renderer/js/pass2');
const LoreBook = require('../src/renderer/js/lore-book');
const Quests = require('../src/renderer/js/quests').create({});
const I18n = require('../src/renderer/js/i18n');
const GameScreen = require('../src/renderer/js/game-screen');
const Lone = require('../src/renderer/js/lone-actions');

const dataDir = path.join(__dirname, '../src/renderer/data');
const payoffs = JSON.parse(fs.readFileSync(path.join(dataDir, 'events/payoffs-v0.2.json'), 'utf8'));
const partsFile = JSON.parse(fs.readFileSync(path.join(dataDir, 'events/payoff-parts.json'), 'utf8'));

function rowAt(key) {
  const bits = key.split('/');
  let node = payoffs;
  for (const bit of bits) {
    const m = bit.match(/^(.*)\[(\d+)\]$/);
    if (m) node = node[m[1]][Number(m[2])];
    else node = node[bit];
  }
  return node;
}

test('each payoff parts list joins to its text', () => {
  const keys = Object.keys(partsFile.parts);
  assert.strictEqual(keys.length, 22);
  for (const key of keys) {
    const row = rowAt(key);
    const joined = row.parts.map((part) => (part.say != null ? part.say : part.beat)).join(' ');
    assert.strictEqual(joined, row.text, key);
    assert.deepStrictEqual(row.parts, partsFile.parts[key], key);
  }
});

test('a place keeps The at a sentence start and lowers it after a letter or comma', () => {
  assert.strictEqual(Pass2.inlineName('The Bonefield', ''), 'The Bonefield');
  assert.strictEqual(Pass2.inlineName('The Bonefield', 'nods. '), 'The Bonefield');
  assert.strictEqual(Pass2.inlineName('The Bonefield', 'at '), 'the Bonefield');
  assert.strictEqual(Pass2.inlineName('The Bonefield', ', '), 'the Bonefield');
  assert.strictEqual(Pass2.inlineName('Highcrag', 'at '), 'Highcrag');
  const nodded = Pass2.fill('{catName} thinks about it, then nods. {zoneName}, tomorrow.', { catName: 'Cragjaw', zoneName: 'The Bonefield' });
  assert.ok(nodded.includes('The Bonefield'), nodded);
  assert.ok(Pass2.fill('They keep to {regionName}, {place}.', { regionName: 'The Split Rock', place: 'The Ice Wall' }).includes('the Ice Wall'));
});

test('a scout report uses the stored place and does not invent border cats', () => {
  const s = {
    day: 4, runId: 'r', region: 'split_rock', seed: 1, phase: 'day',
    needs: { energy: 80 }, records: {}, npcs: {
      hc01: { id: 'hc01', name: 'Hailstride', faction: 'highcrag', stage: 'adult', dead: false, lastRegion: 'highcrag' }
    },
    worldMemory: { facts: [], knowledge: {} }
  };
  const opened = Lone.beginScout(s, 'highcrag', {
    neighbours: ['highcrag_den'],
    ownership: (id) => (id === 'highcrag_den' ? { state: 'held', holder: 'highcrag' } : { state: 'wild' }),
    leaderIds: ['hc01'],
    den: () => 'highcrag',
    regionName: (id) => (id === 'highcrag' ? 'Highcrag' : 'The Bonefield'),
    preyValue: () => 1,
    standing: () => 0
  });
  const text = opened.lines.join(' ');
  assert.ok(text.includes('over at Highcrag'), text);
  assert.ok(!text.includes('the Highcrag'), text);
  assert.ok(text.includes("can't see any Highcrag cats"), text);
  assert.ok(!text.includes('on the border don'), text);
});

test('lore entries drop only the missing clause and council titles are words', () => {
  const model = LoreBook.book({
    npcs: { hc01: { id: 'hc01', name: 'Hailstride' } },
    records: { pride: { id: 'highcrag', name: 'Highcrag' } },
    _regionName: (id) => (id === 'split_rock' ? 'The Split Rock' : ''),
    worldMemory: {
      facts: [
        { factId: 'r/scent/split_rock/2', kind: 'scent_sign', region: 'split_rock', participants: ['player', 'hc01'] },
        { factId: 'r/shadow/hc01/2', kind: 'route', participants: ['player', 'hc01'] },
        { factId: 'r/cub/hc10', kind: 'pride_aid', participants: ['player', 'hc01'] }
      ],
      knowledge: {
        'r/seen/1': { participantIds: ['player', 'hc01'], learnedAbsDay: 2 },
        'r/scent/split_rock/2': { participantIds: ['player', 'hc01'], learnedAbsDay: 2 },
        'r/shadow/hc01/2': { participantIds: ['player', 'hc01'], learnedAbsDay: 2 },
        'r/cub/hc10': { participantIds: ['player', 'hc01'], prideIds: ['highcrag'], learnedAbsDay: 2 },
        'r/region_moment/split_rock/move': { participantIds: ['player'], learnedAbsDay: 2 }
      }
    },
    world: { agreements: [{ id: 'a1', kind: 'truce', state: 'active' }, { id: 'a2', kind: 'border_deal', state: 'active', zoneName: 'The Split Rock' }] }
  });
  const learned = model.find((row) => row.id === 'learned').entries;
  const bodies = learned.map((row) => (row.title || '') + ' ' + (row.body || '')).join('\n');
  assert.ok(bodies.includes('Hailstride'), bodies);
  assert.ok(!/\{[A-Za-z]+\}/.test(bodies), bodies);
  assert.ok(!learned.some((row) => row.title === row.body && row.title), 'title repeated as body');
  const notes = model.find((row) => row.id === 'notes').entries.map((row) => row.title + ' ' + row.body);
  assert.ok(notes.some((line) => line.includes('A truce')), notes.join(' | '));
  assert.ok(!notes.some((line) => /\btruce\b/.test(line) && line.startsWith('truce')), notes.join(' | '));
  assert.ok(!notes.some((line) => line.includes('{pride}') || line.includes('{zoneName}')));
});

test('a find-cub request without a region does not leave a token', () => {
  const line = Quests.askLine({
    npcs: { hc01: { name: 'Bramblesky' }, hc10: { name: 'Shalemark' } },
    _regionName: () => ''
  }, { kind: 'find_cub', askerId: 'hc01', cubId: 'hc10', region: null });
  assert.strictEqual(line, 'Find Shalemark and bring the cub home.');
  assert.throws(() => Quests.text('requests.ask.find_cub', { cubName: 'Shalemark', regionName: '' }), /unfilled token/);
});

test('days survived is a count, and the top bar has no of-N', () => {
  const copy = JSON.parse(fs.readFileSync(path.join(dataDir, 'menu-copy.json'), 'utf8')).strings;
  const t = I18n.create(copy);
  assert.strictEqual(t('game.dayOf', { season: 'Spring', day: 22, days: 20 }), 'Spring · Day 22');
  assert.strictEqual(t.plural('summary.daysValue', 22, { days: 22, total: 20 }), '22 days');
  assert.strictEqual(t.plural('summary.daysValue', 1, { days: 1, total: 20 }), '1 day');
  assert.ok(!t.plural('summary.daysValue', 22, { days: 22, total: 20 }).includes('of 20'));
});

test('a save payload drops functions so the Lore Book lookup can be cloned', () => {
  const clean = GameScreen.savePayload({ day: 3, _regionName: (id) => id, cat: { name: 'Ash' } });
  assert.strictEqual(clean.day, 3);
  assert.strictEqual(clean.cat.name, 'Ash');
  assert.ok(!Object.prototype.hasOwnProperty.call(clean, '_regionName'));
  structuredClone(clean);
});

const Slice = require('../src/renderer/js/slice');
const rules = JSON.parse(fs.readFileSync(path.join(dataDir, 'slice-rules.json'), 'utf8'));
const map = JSON.parse(fs.readFileSync(path.join(dataDir, 'map.json'), 'utf8'));
const slots = JSON.parse(fs.readFileSync(path.join(dataDir, 'world-slots.json'), 'utf8'));
const nameData = JSON.parse(fs.readFileSync(path.join(dataDir, 'names/names.json'), 'utf8'));
const events = JSON.parse(fs.readFileSync(path.join(dataDir, 'events/slice-1.json'), 'utf8'));
const encounters = JSON.parse(fs.readFileSync(path.join(dataDir, 'events/encounters-v0.2.json'), 'utf8'));
const looks = { coats: ['tan'], markings: ['none'], eyes: ['amber'] };
const engine = Slice.create({ map, rules, events, slots, nameData, looks, encounters });
const cat = { catId: 'c1', name: 'Tester', sex: 'female', lifeStage: 'adult', genes: {} };

function restToDeath(needs, counters) {
  const s = engine.newRun({ mainCat: cat, seed: 8 });
  s.needs = needs;
  s.counters = Object.assign({ starving: 0, parched: 0 }, counters);
  if (!s.records) s.records = {};
  s.records.seasonEndShown = true;
  return engine.act(s, { type: 'rest' }).state;
}

test('the overnight death cause follows the need that did the damage', () => {
  const starved = restToDeath({ health: 10, hunger: 0, thirst: 100, energy: 100 }, { starving: 2 });
  assert.strictEqual(starved.dead && starved.dead.cause, 'starvation');
  const parched = restToDeath({ health: 10, hunger: 80, thirst: 0, energy: 100 }, { parched: 0 });
  assert.strictEqual(parched.dead && parched.dead.cause, 'thirst');
  const both = restToDeath({ health: 10, hunger: 0, thirst: 0, energy: 100 }, { starving: 2, parched: 0 });
  assert.strictEqual(both.dead && both.dead.cause, 'thirst');
  assert.strictEqual(rules.needs.damageAtEmpty, 10);
});

test('field actions stay hidden when energy is under 15', () => {
  const opts = {
    neighbours: ['highcrag_den'],
    ownership: (id) => (id === 'highcrag_den' ? { state: 'held', holder: 'highcrag' } : { state: 'wild' }),
    leaderIds: ['hc01'],
    den: () => 'highcrag',
    regionName: () => 'Highcrag',
    preyValue: () => 1,
    standing: () => 0
  };
  const tired = {
    day: 4, runId: 'r', region: 'split_rock', seed: 1, phase: 'day',
    needs: { energy: 10 }, records: {}, npcs: {}, worldMemory: { facts: [], knowledge: {} }
  };
  const menu = Lone.menu(tired, opts);
  assert.deepStrictEqual(menu.scout, []);
  assert.strictEqual(menu.steal, null);
  assert.strictEqual(menu.cub, null);
  assert.ok(menu.watch);
  const refused = Lone.beginScout(Object.assign({}, tired), 'highcrag', opts);
  assert.strictEqual(refused.error, 'tired');
  assert.strictEqual(tired.needs.energy, 10);
});

test('the season follows the day across the boundaries and through a reload', () => {
  const s = engine.newRun({ mainCat: cat, seed: 3 });
  assert.strictEqual(s.season, 'spring');
  s.day = 21;
  s.season = 'spring';
  s.needs = { health: 100, hunger: 100, thirst: 100, energy: 100 };
  const next = engine.act(s, { type: 'rest' }).state;
  assert.strictEqual(next.season, 'summer');
  const saved = JSON.parse(JSON.stringify(next));
  saved.season = 'spring';
  saved.day = 41;
  const autumn = engine.migrate(saved);
  assert.strictEqual(autumn.season, 'autumn');
  autumn.day = 61;
  assert.strictEqual(engine.migrate(autumn).season, 'winter');
  autumn.day = 81;
  const rolled = engine.migrate(autumn);
  assert.strictEqual(rolled.season, 'spring');
  assert.strictEqual(rolled.year, 2);
});

test('drinking copy and Split Rock say there is no water at home', () => {
  const tips = JSON.parse(fs.readFileSync(path.join(dataDir, 'tutorial/tips-copy-v2.json'), 'utf8'));
  const bodies = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (typeof node.body === 'string') bodies.push(node.body);
    for (const value of Object.values(node)) walk(value);
  };
  walk(tips);
  const drinking = bodies.filter((body) => body.includes('You drink by ending a day somewhere with water.'));
  assert.strictEqual(drinking.length, 3);
  assert.ok(!bodies.some((body) => body.includes('Thirst eases where Water is Available')));
  assert.strictEqual(tips.goalLine.urgent.thirst, 'Find water before you go on.');
  const copy = JSON.parse(fs.readFileSync(path.join(dataDir, 'menu-copy.json'), 'utf8')).strings;
  assert.ok(copy['map.region.split_rock.description'].endsWith("There's no water here."));
});

test('every lore entry has a real title and no leftover name tokens', () => {
  const loreCopy = JSON.parse(fs.readFileSync(path.join(dataDir, 'lore-book-copy-v2.json'), 'utf8'));
  const fallbacks = JSON.parse(fs.readFileSync(path.join(dataDir, 'lore-fallbacks.json'), 'utf8'));
  const npcs = {};
  const addCat = (id) => { if (id && !npcs[id]) npcs[id] = { id, name: 'Moss ' + (Object.keys(npcs).length + 1) }; };
  (loreCopy.common_knowledge || []).forEach((row) => ((row.tags && row.tags.cats) || []).forEach(addCat));
  addCat('hc01');
  const knowledge = {};
  const facts = [];
  const wanted = new Set();
  const addFact = (id, extra) => {
    knowledge[id] = Object.assign({ participantIds: ['player', 'hc01'], regionId: 'split_rock', prideIds: ['highcrag'], learnedAbsDay: 4 }, extra || {});
    wanted.add(id);
  };
  const ladderKeys = (bank) => Object.keys(bank || {}).filter((key) => Array.isArray(bank[key]));
  const kinds = [...new Set(ladderKeys(fallbacks.learned).concat(ladderKeys(fallbacks.rumour_told)))];
  for (const kind of kinds) {
    if (kind === 'scent_sign') continue;
    addFact('a276761f-1111-4222-8333-444444444444/' + kind + '/split_rock/4', { kind });
  }
  addFact('a276761f-1111-4222-8333-444444444444/scent/split_rock/4');
  const unnamed = 'a276761f-1111-4222-8333-444444444444/not_a_real_kind/9';
  const momentId = 'a276761f-1111-4222-8333-444444444444/region_moment/split_rock/1';
  addFact(unnamed);
  addFact(momentId);
  const model = LoreBook.book({
    npcs,
    records: { pride: { id: 'highcrag', name: 'Highcrag' } },
    _regionName: () => 'The Split Rock',
    map: { visited: [] },
    worldMemory: { facts, knowledge },
    world: { agreements: [
      { id: 'agree-truce', kind: 'truce', state: 'active', pride: 'Highcrag', zoneName: 'The Split Rock' },
      { id: 'agree-border', kind: 'border_deal', state: 'active', pride: 'Highcrag', zoneName: 'The Split Rock' },
      { id: 'agree-unknown', kind: 'made_up_pact', state: 'active' }
    ] }
  });
  const entries = model.flatMap((section) => section.entries);
  const byId = {};
  for (const row of entries) byId[row.id] = row;
  wanted.delete(unnamed);
  wanted.delete(momentId);
  for (const id of wanted) assert.ok(byId[id], 'hidden lore entry ' + id);
  assert.strictEqual(byId[momentId].title, 'Something you came across');
  assert.strictEqual(byId[momentId].body, 'Something happened to you at The Split Rock, and you remember it.');
  assert.ok(!byId[unnamed], 'a kind with no ladder stays out of the book');
  const rawId = (title, id) => {
    const text = String(title || '');
    return text === id || text.includes('/') || /[0-9a-f]{8}-/.test(text);
  };
  for (const row of entries) {
    const screen = (row.title || '') + '\n' + (row.body || '') + '\n' + (row.how || '');
    assert.ok(!rawId(row.title, row.id), 'raw title ' + row.id + ' -> ' + row.title);
    assert.ok(!/\{(name|zoneName|regionName)\}/.test(screen), 'token left in ' + row.id + ': ' + screen);
  }
  assert.strictEqual(byId['a276761f-1111-4222-8333-444444444444/scent/split_rock/4'].title, 'Scent you read');
  const pact = byId['a276761f-1111-4222-8333-444444444444/agreement_truce/split_rock/4'];
  assert.ok(pact, 'a filled entry whose kind is not in the titles map stays visible');
  assert.strictEqual(pact.title, 'Something you learned');
  assert.ok(pact.body);
  assert.ok(!byId['agree-unknown']);
  assert.ok(entries.some((row) => row.title === 'A truce'));
});

test('all ten region moments show their line, and an unknown id uses the ladder', () => {
  const fallbacks = JSON.parse(fs.readFileSync(path.join(dataDir, 'lore-fallbacks.json'), 'utf8'));
  const tracker = JSON.parse(fs.readFileSync(path.join(dataDir, 'events/pass-4-tracker.json'), 'utf8'));
  const pack = fallbacks.learned.region_moment;
  const moments = Object.keys(pack.moments);
  assert.strictEqual(moments.length, 10);
  const knowledge = {};
  const facts = [];
  for (const moment of moments) {
    const factId = 'run/region_moment/' + moment;
    assert.strictEqual(typeof tracker.bug1_gossipPhrases['region_moment/' + moment], 'string', moment);
    knowledge[factId] = { participantIds: ['player'], regionId: 'split_rock', learnedAbsDay: 3 };
    facts.push({ factId, kind: 'region_moment', region: 'split_rock' });
  }
  const unknown = 'run/region_moment/wind_scree/continue';
  knowledge[unknown] = { participantIds: ['player'], learnedAbsDay: 4 };
  facts.push({ factId: unknown, kind: 'region_moment' });
  const learned = LoreBook.book({
    npcs: {},
    _regionName: () => '',
    worldMemory: { facts, knowledge }
  }).find((section) => section.id === 'learned').entries;
  const byId = {};
  learned.forEach((row) => { byId[row.id] = row; });
  for (const moment of moments) {
    const row = byId['run/region_moment/' + moment];
    assert.ok(row, moment);
    assert.strictEqual(row.title, 'Something you came across');
    assert.strictEqual(row.body, pack.moments[moment], moment);
  }
  assert.strictEqual(byId[unknown].title, 'Something you came across');
  assert.strictEqual(byId[unknown].body, 'You remember something from your travels.');
});

test('hunt and travel sheets have a Back control and Esc stops at that sheet', () => {
  const screen = fs.readFileSync(path.join(__dirname, '../src/renderer/js/game-screen.js'), 'utf8');
  const menu = fs.readFileSync(path.join(__dirname, '../src/renderer/js/menu.js'), 'utf8');
  assert.strictEqual(screen.split("btn('Back', { g: 'uiBack' })").length, 3);
  assert.ok(menu.includes('game.back()'));
});
