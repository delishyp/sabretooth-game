const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Slice = require('../src/renderer/js/slice');
const Breeding = require('../src/renderer/js/breeding');
const Traits = require('../src/renderer/js/cat-traits');

const D = path.join(__dirname, '../src/renderer/data');
const j = (f) => JSON.parse(fs.readFileSync(path.join(D, f), 'utf8'));
const events = j('events/slice-1.json');
const E = Slice.create({
  map: j('map.json'), rules: j('slice-rules.json'), events,
  slots: j('world-slots.json'), nameData: j('names/names.json'),
  looks: { coats: ['tan'], markings: ['none'], eyes: ['amber'] },
  conversation: j('events/recurring-conversation.json'),
  encounters: j('events/encounters-v0.2.json'),
  borderPolicy: j('events/faction-proof-reconciled.json'),
  firstSeason: j('events/first-season-v0.6.2.json'),
  sampleBeats: j('events/sample-beats.json')
});
const player = { catId: 'c1', name: 'Ravenmark', sex: 'female', lifeStage: 'adult', ageSeasons: 12, genes: {}, scars: [] };

function quiet(s) {
  s.usedEvents = (events.events || events).filter((row) => row && row.kind === 'region').map((row) => row.id);
  s.phase = 'day';
  s.pending = null;
  s.dead = null;
  s.over = false;
}

function starve(s) {
  s.needs = { health: 5, hunger: 0, thirst: 80, energy: 80 };
  s.counters = { starving: 3, parched: 0 };
}

test('the season boundary accepts the slots file and an old save steps past day 21 and day 41', () => {
  const founding = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/presentation-same-save/founding.json'), 'utf8'));
  const crossed = (day) => {
    const s = E.migrate(JSON.parse(JSON.stringify(founding)));
    s.day = day;
    s.needs = { health: 80, hunger: 80, thirst: 80, energy: 80 };
    s.counters = { starving: 0, parched: 0 };
    quiet(s);
    const next = E.act(s, { type: 'rest' }).state;
    assert.ok(next.day > day);
    assert.ok(next.records.breeding && next.records.breeding.ai, 'season tick did not build the world');
    return next;
  };
  crossed(21);
  crossed(41);
  const old = E.migrate(JSON.parse(JSON.stringify(founding)));
  old.day = 20;
  old.needs = { health: 80, hunger: 80, thirst: 80, energy: 80 };
  old.counters = { starving: 0, parched: 0 };
  if (!old.records) old.records = {};
  old.records.seasonEndShown = true;
  quiet(old);
  let cursor = E.act(old, { type: 'rest' });
  for (let i = 0; i < 8 && cursor.state.phase !== 'day' && cursor.state.phase !== 'over'; i++) {
    const type = cursor.state.phase === 'eventResult' ? 'continue' : 'advanceBeat';
    cursor = E.act(cursor.state, { type });
  }
  assert.ok(cursor.state.day >= 21);
  assert.doesNotThrow(() => E.act(cursor.state, { type: 'rest' }));
  const solo = E.newRun({ mainCat: player, seed: 3, runId: 'solo-21' });
  solo.day = 21;
  solo.needs = { health: 80, hunger: 80, thirst: 80, energy: 80 };
  quiet(solo);
  assert.doesNotThrow(() => E.act(solo, { type: 'rest' }));
  const wrapped = { $comment: 'file', slots: j('world-slots.json').slots };
  assert.doesNotThrow(() => Breeding.onDay({
    seed: 1, day: 21, records: { pride: { id: 'p', name: 'P' } }, npcs: {}, cat: { catId: 'c1', ageSeasons: 12 }
  }, { slots: wrapped }));
});

test('a lone sandbox cat at 0 health holds at 1, and a pride of only cubs holds too', () => {
  const lone = E.newRun({ mainCat: player, seed: 5, runId: 'sand-lone', deathRule: 'sandbox' });
  starve(lone);
  quiet(lone);
  const held = E.act(lone, { type: 'rest' }).state;
  assert.strictEqual(held.cat.catId, 'c1');
  assert.strictEqual(held.needs.health, 1);
  assert.strictEqual(held.over, false);
  assert.ok(held.cat.pregnancy == null || held.dead == null);
  assert.strictEqual(E.sandboxShouldHold(held), true);

  const cubs = E.newRun({ mainCat: player, seed: 6, runId: 'sand-cubs', deathRule: 'sandbox' });
  starve(cubs);
  cubs.records.pride = { id: 'pride-cubs', name: 'Kit Pride' };
  cubs.records.members = [{ catId: 'c1', role: 'founder' }, { catId: 'kit', role: 'cub' }];
  cubs.npcs.kit = { id: 'kit', name: 'Kit', sex: 'female', stage: 'cub', lifeStage: 'cub', ageSeasons: 1, dead: false, faction: 'pride-cubs' };
  cubs.cat.pregnancy = { conceivedAbsDay: 1, dueAbsDay: 80, sireId: null, litterSize: 1, litterWord: 'a cub' };
  quiet(cubs);
  const still = E.act(cubs, { type: 'rest' }).state;
  assert.strictEqual(still.cat.catId, 'c1');
  assert.strictEqual(still.needs.health, 1);
  assert.strictEqual(still.over, false);
  assert.ok(still.cat.pregnancy, 'the litter stays while sandbox holds');
  assert.notStrictEqual(still.pending && still.pending.eventId, 'breeding.player_no_heir');
  assert.strictEqual(E.sandboxShouldHold(still), true);
});

test('sandbox with an adolescent pride cat goes to the heir pick, including old age', () => {
  const s = E.newRun({ mainCat: player, seed: 7, runId: 'sand-heir', deathRule: 'sandbox' });
  starve(s);
  s.records.pride = { id: 'pride-heir', name: 'Ash Pride', heirId: 'ash' };
  s.records.members = [{ catId: 'c1', role: 'founder' }, { catId: 'ash', role: 'heir' }];
  s.npcs.ash = { id: 'ash', name: 'Ash', sex: 'male', stage: 'adolescent', lifeStage: 'adolescent', ageSeasons: 5, dead: false, faction: 'pride-heir' };
  quiet(s);
  assert.strictEqual(E.sandboxShouldHold(s), false);
  const next = E.act(s, { type: 'rest' }).state;
  assert.strictEqual(next.over, false);
  assert.strictEqual(next.cat.catId, 'ash');
  assert.strictEqual(next.pending.eventId, 'heir.death');

  const aged = E.newRun({ mainCat: Object.assign({}, player, { ageSeasons: 40, lifeStage: 'elder' }), seed: 8, runId: 'sand-age', deathRule: 'sandbox' });
  aged.needs = { health: 80, hunger: 80, thirst: 80, energy: 80 };
  aged.counters = { starving: 0, parched: 0 };
  aged.records.ageDeath = true;
  quiet(aged);
  const held = E.act(aged, { type: 'rest' }).state;
  assert.strictEqual(held.cat.catId, 'c1');
  assert.strictEqual(held.over, false);
  assert.ok(!held.dead);
  assert.ok(!held.records.ageDeath);

  const handed = E.newRun({ mainCat: Object.assign({}, player, { ageSeasons: 40, lifeStage: 'elder' }), seed: 9, runId: 'sand-age-heir', deathRule: 'sandbox' });
  handed.needs = { health: 80, hunger: 80, thirst: 80, energy: 80 };
  handed.counters = { starving: 0, parched: 0 };
  handed.records.pride = { id: 'pride-age', name: 'Age Pride', heirId: 'briar' };
  handed.records.members = [{ catId: 'c1', role: 'founder' }, { catId: 'briar', role: 'heir' }];
  handed.npcs.briar = { id: 'briar', name: 'Briar', sex: 'male', stage: 'adolescent', lifeStage: 'adolescent', ageSeasons: 6, dead: false, faction: 'pride-age' };
  handed.records.ageDeath = true;
  quiet(handed);
  const heir = E.act(handed, { type: 'rest' }).state;
  assert.strictEqual(heir.cat.catId, 'briar');
  assert.strictEqual(heir.pending.eventId, 'heir.death');
  assert.strictEqual(heir.lineage[0].cause, 'age');
  assert.strictEqual(heir.over, false);
});

test('a starving player still ages, gives birth, and the season advances', () => {
  const s = E.newRun({ mainCat: player, seed: 11, runId: 'starve-birth', deathRule: 'sandbox' });
  s.day = 21;
  s.season = 'spring';
  starve(s);
  s.records.pride = { id: 'pride-starve', name: 'Den', territory: 'highcrag' };
  s.records.members = [{ catId: 'c1', role: 'founder' }, { catId: 'kit', role: 'cub' }];
  s.records.matePair = { mateId: 'kit' };
  s.npcs.kit = { id: 'kit', name: 'Kit', sex: 'male', stage: 'cub', lifeStage: 'cub', ageSeasons: 1, dead: false, faction: 'pride-starve' };
  s.cat.pregnancy = { conceivedAbsDay: 1, dueAbsDay: 21, sireId: null, litterSize: 1, litterWord: 'a cub', known: true };
  quiet(s);
  const next = E.act(s, { type: 'rest' }).state;
  assert.strictEqual(next.needs.health, 1);
  assert.strictEqual(next.cat.catId, 'c1');
  assert.strictEqual(next.over, false);
  assert.ok(next.day > 21);
  assert.strictEqual(next.season, 'summer');
  assert.ok(next.npcs.kit.ageSeasons > 1);
  assert.ok(Object.values(next.npcs).some((npc) => npc && npc.litterId));
});

test('a premade mate with an empty gene row still shares look and personality', () => {
  const founding = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/presentation-same-save/founding.json'), 'utf8'));
  const s = E.migrate(JSON.parse(JSON.stringify(founding)));
  const mate = s.npcs[s.records.matePair.mateId];
  assert.ok(mate.genes.loci.marking.includes('spotted'));
  assert.ok(mate.genes.loci.coat.includes('tawny'));
  assert.ok(mate.genes.loci.eyes.includes('amber'));
  assert.strictEqual(mate.genes.personality.aggression, 59);
  assert.strictEqual(Breeding.genesFromNpc(mate), mate.genes);
  const playerGenes = {
    v: 2,
    loci: {
      coat: ['sandy', 'sandy'], marking: ['plain', 'plain'], eyes: ['gold', 'gold'],
      dilute: ['D', 'D'], het: ['Het', 'Het']
    },
    personality: { aggression: 89, sociability: 50, boldness: 50, loyalty: 50, curiosity: 50 }
  };
  const cubs = [];
  for (let i = 0; i < 80; i++) cubs.push(Traits.breedCub({ genes: playerGenes }, mate, Math.random).genes);
  const mean = cubs.reduce((sum, genes) => sum + genes.personality.aggression, 0) / cubs.length;
  assert.ok(Math.abs(mean - 74) < 4, 'mean ' + mean);
  const share = (key, allele) => cubs.filter((genes) => genes.loci[key] && genes.loci[key].includes(allele)).length;
  assert.ok(share('marking', 'spotted') >= cubs.length * 0.9);
  assert.ok(share('coat', 'tawny') >= cubs.length * 0.9);
  assert.ok(share('eyes', 'amber') >= cubs.length * 0.9);
});

test('mutation is 0.5% per locus and a seeded roll always changes one allele', () => {
  const keys = ['coat', 'dilute', 'marking', 'dorsal', 'intensity', 'white', 'eyes', 'het', 'saber'];
  const loci = {
    coat: ['tawny', 'tawny'], dilute: ['D', 'D'], marking: ['plain', 'plain'], dorsal: ['ds', 'ds'],
    intensity: ['I+', 'I+'], white: ['none', 'none'], eyes: ['amber', 'amber'], het: ['Het', 'Het'], saber: ['ivory', 'ivory']
  };
  const personality = { aggression: 50, sociability: 50, boldness: 50, loyalty: 50, curiosity: 50 };
  const parent = { traits: [], bloodline: {}, genes: { loci, personality } };
  const always = Traits.breedCub(parent, parent, () => 0.001);
  assert.strictEqual(always.genes.mutations.length, keys.length);
  for (const row of always.genes.mutations) assert.notStrictEqual(row.to, row.from);
  const never = Traits.breedCub(parent, parent, () => 0.9);
  assert.strictEqual(never.genes.mutations.length, 0);
  let hits = 0;
  let checks = 0;
  for (let i = 0; i < 12000; i++) {
    const cub = Traits.breedCub(parent, parent, Math.random);
    checks += keys.length;
    hits += cub.genes.mutations.length;
  }
  const rate = hits / checks;
  assert.ok(rate > 0.0045 && rate < 0.0055, 'rate ' + rate);
});

test('a het/het cub rolls a fresh right eye, and a Het/Het cub does not', () => {
  const personality = { aggression: 50, sociability: 50, boldness: 50, loyalty: 50, curiosity: 50 };
  const cat = (het, eyes) => ({
    traits: [], bloodline: {},
    genes: { loci: { het, eyes, coat: ['tawny', 'tawny'] }, personality }
  });
  const odd = Traits.breedCub(cat(['het', 'het'], ['amber', 'amber']), cat(['het', 'het'], ['gold', 'gold']), () => 0.9);
  assert.strictEqual(odd.genes.loci.het[0], 'het');
  assert.strictEqual(odd.genes.loci.het[1], 'het');
  assert.strictEqual(odd.genes.eyeRight, 'copper');
  assert.notStrictEqual(odd.genes.eyeRight, 'amber');
  const plain = Traits.breedCub(cat(['Het', 'Het'], ['amber', 'amber']), cat(['Het', 'Het'], ['gold', 'gold']), () => 0.9);
  assert.strictEqual(plain.genes.eyeRight, null);
});

test('pride, cub, and days-survived copy use Saga\'s lines', () => {
  assert.strictEqual(Breeding.prideGroundLine(8, 6, false), "The pride has outgrown this ground. There isn't room for everyone.");
  assert.strictEqual(Breeding.prideGroundLine(8, 6, true), '');
  assert.strictEqual(Breeding.prideGroundLine(6, 6, false), "This ground is full. Any more cats and it'll get crowded.");
  assert.strictEqual(Breeding.prideGroundLine(4, 6, false), "There's still room on this ground for the pride to grow.");
  assert.strictEqual(Breeding.cubAgeLine({ ageSeasons: 0 }), ' · cub, born this season');
  assert.strictEqual(Breeding.cubAgeLine({ ageSeasons: 1 }), ' · cub, born last season');
  assert.strictEqual(Breeding.cubAgeLine({ ageSeasons: 12 }), ' · young adult');
  assert.strictEqual(Breeding.cubAgeLine({ ageSeasons: 20, lifeStage: 'prime' }), ' · prime');
  const copy = JSON.parse(fs.readFileSync(path.join(D, 'menu-copy.json'), 'utf8'));
  assert.strictEqual(copy.strings['summary.daysValue'], '{days}');
  const screen = fs.readFileSync(path.join(__dirname, '../src/renderer/js/game-screen.js'), 'utf8');
  assert.ok(screen.includes("t('summary.daysValue', { days: sum.daysSurvived })"));
  assert.ok(!screen.includes('total: sum.seasonDays'));
  assert.ok(!screen.includes("ageSeasons + ' seasons'"));
});

function plainCheck(state) {
  Slice.assertPlainState(state);
  const cloned = structuredClone(state);
  const once = JSON.parse(JSON.stringify(state));
  assert.deepStrictEqual(once, JSON.parse(JSON.stringify(cloned)));
  assert.deepStrictEqual(once, JSON.parse(JSON.stringify(once)));
  return once;
}

function settle(state) {
  let cursor = { state };
  for (let i = 0; i < 40 && cursor.state.phase !== 'day' && cursor.state.phase !== 'over'; i++) {
    const phase = cursor.state.phase;
    const pending = cursor.state.pending;
    let next = E.act(cursor.state, { type: phase === 'eventResult' ? 'continue' : 'advanceBeat' });
    if (next.error) next = E.act(cursor.state, { type: 'continue' });
    if (next.error && pending && pending.choices && pending.choices.length) {
      try { next = E.act(cursor.state, { type: 'choose', choiceId: pending.choices[0].id }); }
      catch (err) { break; }
    }
    if (next.error) break;
    cursor = next;
    plainCheck(cursor.state);
  }
  if (cursor.state.phase !== 'day' && cursor.state.phase !== 'over') {
    cursor.state.phase = 'day';
    cursor.state.pending = null;
    plainCheck(cursor.state);
  }
  return cursor.state;
}

function rested(state) {
  state.needs = { health: 90, hunger: 90, thirst: 90, energy: 90 };
  state.counters = { starving: 0, parched: 0 };
  if (!state.records) state.records = {};
  state.records.seasonEndShown = true;
  const next = E.act(state, { type: 'rest' });
  assert.ok(!next.error, next.error);
  plainCheck(next.state);
  return settle(next.state);
}

function aiSnap(state) {
  const ai = state.records && state.records.breeding && state.records.breeding.ai;
  return JSON.parse(JSON.stringify({
    day: state.day,
    season: state.season,
    pairUps: ai && ai.kin && ai.kin.pairUps,
    rngState: ai && ai.kin && ai.kin.rngState,
    nextId: ai && ai.kin && ai.kin.nextId,
    sizes: ai && {
      highcrag: ai.prides.highcrag.length,
      bonefield: ai.prides.bonefield.length,
      mistwood: ai.prides.mistwood.length,
      pool: ai.pool.length
    }
  }));
}

function matePrint(state) {
  const ai = state.records.breeding.ai;
  const pairs = [];
  for (const name of ['highcrag', 'bonefield', 'mistwood']) {
    for (const cat of ai.prides[name]) if (cat.mate != null) pairs.push(name + ':' + cat.id + '>' + cat.mate);
  }
  return pairs.sort().join('|');
}

function yearRun(roundTrip, seed, endDay) {
  const state = E.newRun({ mainCat: player, seed: seed == null ? 11 : seed, worldSeed: seed == null ? 11 : seed, runId: 'ai-years', deathRule: 'permadeath' });
  state.records.pride = { id: 'pride-years', name: 'Years', territory: 'highcrag' };
  state.records.members = [{ catId: 'c1', role: 'founder' }, { catId: 'mate1', role: 'mate' }];
  state.records.matePair = { mateId: 'mate1' };
  state.npcs.mate1 = { id: 'mate1', name: 'Birch', sex: 'male', stage: 'adult', lifeStage: 'adult', ageSeasons: 16, dead: false, faction: 'pride-years', met: true };
  state.records.seasonEndShown = true;
  quiet(state);
  const marks = {};
  let cursor = state;
  const stop = endDay || 162;
  for (let n = 0; n < 400 && cursor.day < stop && cursor.phase !== 'over'; n++) {
    const before = cursor.day;
    cursor = rested(cursor);
    if (cursor.day === before) break;
    if ((cursor.day - 2) % 20 === 0) {
      if (roundTrip) {
        const saved = JSON.parse(JSON.stringify(cursor));
        structuredClone(saved);
        cursor = E.migrate(saved);
        Slice.assertPlainState(cursor);
      }
      marks[cursor.day] = aiSnap(cursor);
    }
  }
  return { cursor, marks };
}

test('the AI world stays plain data across two years of Slice.act and save/load', () => {
  const straight = yearRun(false);
  const saved = yearRun(true);
  assert.ok(straight.cursor.day >= 162, 'straight run stopped at day ' + straight.cursor.day);
  assert.ok(saved.cursor.day >= 162, 'round-trip run stopped at day ' + saved.cursor.day);
  assert.deepStrictEqual(saved.marks, straight.marks);
  assert.ok(straight.marks[82].pairUps >= 1, 'pairUp did not run by the second spring');
  assert.ok(straight.marks[162].pairUps >= 2);
  assert.ok(straight.marks[82].sizes.highcrag >= 1);
  const kin = straight.cursor.records.breeding.ai.kin;
  assert.strictEqual(typeof kin.rngState, 'number');
  assert.ok(!straight.cursor.records.breeding.ai.world);
  assert.strictEqual(straight.cursor.worldSeed, 11);
  assert.strictEqual(kin.rngFromWorldSeed, true);
});

test('four world seeds pair differently by day 242, and each matches its save/load run', () => {
  const prints = [];
  for (const seed of [3, 9, 21, 44]) {
    const straight = yearRun(false, seed, 242);
    const saved = yearRun(true, seed, 242);
    assert.ok(straight.cursor.day >= 242, 'seed ' + seed + ' stopped at ' + straight.cursor.day);
    assert.deepStrictEqual(saved.marks, straight.marks);
    Slice.assertPlainState(straight.cursor);
    Slice.assertPlainState(saved.cursor);
    const print = matePrint(straight.cursor);
    assert.ok(print.length > 0, 'seed ' + seed + ' never paired');
    prints.push(print);
  }
  assert.strictEqual(new Set(prints).size, 4);
});

test('cub lineage is generation 1 for founders and max(parents) + 1, with sireId and damId', () => {
  const state = E.newRun({ mainCat: player, seed: 5, worldSeed: 5, runId: 'line', deathRule: 'permadeath' });
  state.records.pride = { id: 'pride-line', name: 'Line' };
  state.records.matePair = { mateId: 'mate1' };
  state.npcs.mate1 = { id: 'mate1', catId: 'mate1', name: 'Birch', sex: 'male', stage: 'adult', lifeStage: 'adult', ageSeasons: 16, generation: 1, dead: false, faction: 'pride-line', genes: { v: 2, loci: { coat: ['tawny', 'tawny'] }, personality: {} } };
  state.cat.generation = 1;
  state.cat.genes = { v: 2, loci: { coat: ['melan', 'melan'] }, personality: {} };
  state.cat.pregnancy = { conceivedAbsDay: 1, dueAbsDay: state.day, sireId: 'mate1', litterSize: 1, litterWord: 'a cub' };
  state.records.breeding = { shown: {}, agedDay: 0, year: -1 };
  const born = Breeding.onDay(state, { slots: [] });
  assert.ok(born && born.eventId === 'breeding.litter_born');
  const cub = Object.values(state.npcs).find((npc) => npc && npc.litterId);
  assert.strictEqual(state.cat.generation, 1);
  assert.strictEqual(state.npcs.mate1.generation, 1);
  assert.strictEqual(cub.generation, 2);
  assert.strictEqual(cub.genes.sireId, 'mate1');
  assert.strictEqual(cub.genes.damId, 'c1');
  cub.ageSeasons = 16;
  cub.lifeStage = 'adult';
  cub.sex = 'female';
  state.cat.pregnancy = null;
  state.records.matePair = { mateId: cub.id };
  state.npcs[cub.id].pregnancy = { conceivedAbsDay: 2, dueAbsDay: state.day, sireId: 'c1', litterSize: 1, litterWord: 'a cub' };
  state.records.breeding.year = 0;
  state.records.breeding.shown = {};
  const next = Breeding.onDay(state, { slots: [] });
  assert.ok(next && next.eventId === 'breeding.litter_born');
  const grand = Object.values(state.npcs).find((npc) => npc && npc.litterId && npc.id !== cub.id);
  assert.strictEqual(grand.generation, 3);
  assert.strictEqual(grand.genes.damId, cub.id);
  assert.strictEqual(grand.genes.sireId, 'c1');
  Slice.assertPlainState(state);

  const old = {
    seed: 8, day: 40, map: { claims: {}, discovered: [], visited: [], blockedEdges: {} }, region: 'split_rock',
    cat: { catId: 'c1', name: 'Raven', sex: 'female', ageSeasons: 12 },
    npcs: { cub1: { id: 'cub1', litterId: 'litter-1', parents: { sireId: 'c1', damId: 'mate1' }, genes: { v: 2, loci: {} } } },
    records: { breeding: { ai: { kin: { nextId: 4, parents: {}, rngState: 1, pairUps: 1 }, prides: {}, pool: [], regs: {} } } }
  };
  const loaded = Breeding.migrateSave(JSON.parse(JSON.stringify(old)));
  assert.strictEqual(loaded.worldSeed, 8);
  assert.strictEqual(loaded.cat.generation, 1);
  assert.strictEqual(loaded.npcs.cub1.generation, 2);
  assert.strictEqual(loaded.npcs.cub1.genes.sireId, 'c1');
  assert.strictEqual(loaded.npcs.cub1.genes.damId, 'mate1');
  assert.strictEqual(loaded.records.breeding.ai.kin.rngFromWorldSeed, true);
  assert.notStrictEqual(loaded.records.breeding.ai.kin.rngState, 1);
  Slice.assertPlainState(loaded);
});

test('assertPlainState names a planted function, and the other forbidden values', () => {
  const planted = { records: { breeding: { ai: { kin: { parents: { 4: [1, 2] } } } } } };
  planted.records.breeding.ai.kin.note = function related() {};
  assert.throws(() => Slice.assertPlainState(planted), /function at state\.records\.breeding\.ai\.kin\.note/);
  assert.throws(() => Slice.assertPlainState({ bag: new Map() }), /Map at state\.bag/);
  assert.throws(() => Slice.assertPlainState({ bag: new Set() }), /Set at state\.bag/);
  assert.throws(() => Slice.assertPlainState({ rows: [1, undefined] }), /undefined in array at state\.rows\[1\]/);
  const loop = { name: 'loop' };
  loop.self = loop;
  assert.throws(() => Slice.assertPlainState(loop), /cycle at state\.self/);
  class Kin {}
  assert.throws(() => Slice.assertPlainState({ kin: new Kin() }), /class instance at state\.kin/);
  assert.doesNotThrow(() => Slice.assertPlainState({ ok: true, list: [1, null], child: { n: 2 } }));
});

test('a mid-run AI world with no kin, partial kin, or an empty world ticks through day 242', () => {
  const regs = { highcrag: 4, bonefield: 3, mistwood: 3 };
  const prides = () => ({ highcrag: [], bonefield: [], mistwood: [] });
  const fixtures = {
    'no kin': { world: {}, prides: prides(), pool: [], regs },
    'partial kin': { kin: { parents: { 3: [1, 2] } }, prides: prides(), pool: [], regs },
    'empty world': {},
    'partial world parents': { world: { parents: { 2: [null, null] }, nextId: 2 }, prides: prides(), pool: [], regs }
  };
  for (const [label, ai] of Object.entries(fixtures)) {
    const state = {
      seed: 11, day: 1, absDay: 1,
      cat: { catId: 'c1', ageSeasons: 12, lifeStage: 'adult' },
      npcs: {},
      map: { claims: {}, discovered: [], visited: [], blockedEdges: {} },
      records: { pride: { id: 'pride-gap', name: 'Gap' }, breeding: { ai: JSON.parse(JSON.stringify(ai)) } }
    };
    Breeding.migrateSave(state);
    Slice.assertPlainState(state);
    assert.ok(state.records.breeding.ai.kin, label + ' kin');
    assert.strictEqual(state.records.breeding.ai.kin.worldSeed, 11, label);
    for (let n = 0; n < 260 && state.day < 242; n++) {
      assert.doesNotThrow(() => Breeding.onDay(state, { slots: [] }), label + ' day ' + state.day);
      Slice.assertPlainState(state);
      state.day += 1;
      state.absDay = state.day;
    }
    assert.ok(state.day >= 242, label + ' stopped at ' + state.day);
    assert.strictEqual(typeof state.records.breeding.ai.kin.rngState, 'number', label);
    assert.ok(!state.records.breeding.ai.world || typeof state.records.breeding.ai.world !== 'function');
  }
  const partial = fixtures['partial kin'];
  assert.deepStrictEqual(Breeding.migrateSave({
    seed: 11, day: 21,
    cat: { catId: 'c1' }, npcs: {},
    records: { breeding: { ai: JSON.parse(JSON.stringify(partial)) } }
  }).records.breeding.ai.kin.parents, { 3: [1, 2] });

  const bornFrom = {
    kin: { parents: { 1: [null, null], 2: [null, null] }, nextId: 2, rngState: 1, pairUps: 0 },
    prides: {
      highcrag: [
        { id: 1, sex: 'F', age: 16, mate: 2, preg: 1, alive: true, generation: 1, sireId: null, damId: null },
        { id: 2, sex: 'M', age: 16, mate: 1, preg: 0, alive: true, generation: 1, sireId: null, damId: null }
      ],
      bonefield: [], mistwood: []
    },
    pool: [], regs
  };
  const birth = {
    seed: 11, worldSeed: 11, day: 21, absDay: 21,
    cat: { catId: 'c1', ageSeasons: 12, lifeStage: 'adult' }, npcs: {},
    records: { pride: { id: 'pride-gap' }, breeding: { ai: bornFrom } }
  };
  Breeding.migrateSave(birth);
  Breeding.onDay(birth, { slots: [] });
  const cub = birth.records.breeding.ai.prides.highcrag.find((cat) => cat.age === 0);
  assert.ok(cub, 'summer tick did not record the cub');
  assert.strictEqual(cub.generation, 2);
  assert.strictEqual(cub.genes.damId, 1);
  assert.strictEqual(cub.genes.sireId, 2);
  assert.ok(!Object.prototype.hasOwnProperty.call(cub, 'sireId'));
  assert.ok(!Object.prototype.hasOwnProperty.call(cub, 'damId'));
  Slice.assertPlainState(birth);
});

function rosterIds(ai) {
  const ids = [];
  for (const name of ['highcrag', 'bonefield', 'mistwood']) {
    for (const cat of (ai.prides && ai.prides[name]) || []) ids.push(cat.id);
  }
  for (const cat of ai.pool || []) ids.push(cat.id);
  return ids;
}
function assertUniqueIds(ids, label) {
  const dup = ids.filter((id, index) => ids.indexOf(id) !== index);
  assert.deepStrictEqual(dup, [], label + ' duplicate ids ' + dup.join(','));
}
function advance(state, slots) {
  Breeding.onDay(state, { slots });
  const ai = state.records.breeding && state.records.breeding.ai;
  if (ai && ai.prides) {
    assertUniqueIds(rosterIds(ai), 'day ' + state.day);
    const cats = [];
    for (const name of ['highcrag', 'bonefield', 'mistwood']) cats.push(...(ai.prides[name] || []));
    cats.push(...(ai.pool || []));
    for (const cat of cats) {
      assert.ok(cat.genes, 'cat ' + cat.id + ' has no genes');
      assert.ok(!Object.prototype.hasOwnProperty.call(cat, 'sireId') && !Object.prototype.hasOwnProperty.call(cat, 'damId'), 'cat ' + cat.id + ' keeps a top-level parent id');
      assert.ok(Object.prototype.hasOwnProperty.call(cat.genes, 'sireId') && Object.prototype.hasOwnProperty.call(cat.genes, 'damId'), 'cat ' + cat.id + ' lineage is not inside genes');
    }
  }
  Slice.assertPlainState(state);
  state.day += 1;
  state.absDay = state.day;
}

test('rebuilt kin does not reuse living AI ids, and an empty world reseeds the premade prides', () => {
  const slots = j('world-slots.json');
  const state = E.newRun({ mainCat: player, seed: 11, worldSeed: 11, runId: 'ids', deathRule: 'permadeath' });
  state.records.pride = { id: 'pride-ids', name: 'Ids', territory: 'highcrag' };
  state.records.seasonEndShown = true;
  quiet(state);
  while (state.day < 22) advance(state, slots);
  const snap = state.records.breeding.ai;
  assert.ok(snap.kin.nextId >= 39, 'day 22 nextId ' + snap.kin.nextId);
  const shapes = {
    'no kin': { world: {}, prides: snap.prides, pool: snap.pool, regs: snap.regs },
    'partial world': { world: { parents: { 1: [null, null] }, nextId: 4 }, prides: snap.prides, pool: snap.pool, regs: snap.regs },
    'partial kin': { kin: { parents: { 3: [1, 2] } }, prides: snap.prides, pool: snap.pool, regs: snap.regs }
  };
  for (const [label, ai] of Object.entries(shapes)) {
    const loaded = E.migrate(JSON.parse(JSON.stringify(Object.assign({}, state, {
      records: Object.assign({}, state.records, { breeding: { ai } })
    }))));
    const kin = loaded.records.breeding.ai.kin;
    const living = Math.max(...rosterIds(loaded.records.breeding.ai));
    assert.ok(kin.nextId >= living, label + ' nextId ' + kin.nextId + ' living ' + living);
    if (label === 'no kin') {
      assert.ok(!Object.prototype.hasOwnProperty.call(loaded.records.breeding.ai, 'world'), label + ' kept an empty world');
    }
    while (loaded.day < 242) advance(loaded, slots);
    assert.ok(loaded.day >= 242, label);
  }

  const fresh = {
    seed: 11, worldSeed: 11, day: 21, absDay: 21,
    cat: { catId: 'c1', ageSeasons: 12, lifeStage: 'adult' }, npcs: {},
    records: { pride: { id: 'p' }, breeding: {} }
  };
  Breeding.onDay(fresh, { slots });
  const emptied = {
    seed: 11, worldSeed: 11, day: 21, absDay: 21,
    cat: { catId: 'c1', ageSeasons: 12, lifeStage: 'adult' }, npcs: {},
    records: { pride: { id: 'p' }, breeding: { ai: {} } }
  };
  Breeding.migrateSave(emptied);
  assert.ok(emptied.records.breeding.ai.prides.highcrag.length > 0, 'empty ai did not rebuild highcrag');
  assert.ok(emptied.records.breeding.ai.prides.bonefield.length > 0, 'empty ai did not rebuild bonefield');
  assert.ok(emptied.records.breeding.ai.prides.mistwood.length > 0, 'empty ai did not rebuild mistwood');
  assertUniqueIds(rosterIds(emptied.records.breeding.ai), 'reseed');
  Breeding.onDay(emptied, { slots });
  for (const name of ['highcrag', 'bonefield', 'mistwood']) {
    assert.deepStrictEqual(
      emptied.records.breeding.ai.prides[name].map((cat) => cat.id),
      fresh.records.breeding.ai.prides[name].map((cat) => cat.id),
      name
    );
  }
  assert.deepStrictEqual(
    (emptied.records.breeding.ai.pool || []).map((cat) => cat.id),
    (fresh.records.breeding.ai.pool || []).map((cat) => cat.id),
    'pool'
  );
  assertUniqueIds(rosterIds(emptied.records.breeding.ai), 'reseed after tick');
});

test('assertPlainState throws when one AI cat is listed in a pride and the pool', () => {
  const twin = {
    records: {
      breeding: {
        ai: {
          prides: { mistwood: [{ id: 33, genes: { sireId: null, damId: null } }] },
          pool: [{ id: 33, genes: { sireId: null, damId: null } }]
        }
      }
    }
  };
  assert.throws(() => Slice.assertPlainState(twin), /cat 33 is in both/);
});

function catOf(id) {
  return { id: id, genes: { sireId: null, damId: null } };
}
function aiPlaces(state, id) {
  const key = String(id);
  const ai = state.records.breeding.ai;
  const found = [];
  for (const name of ['highcrag', 'bonefield', 'mistwood']) {
    (ai.prides[name] || []).forEach((cat, index) => {
      if (cat && String(cat.id) === key) found.push(name + '[' + index + ']');
    });
  }
  (ai.pool || []).forEach((cat, index) => {
    if (cat && String(cat.id) === key) found.push('pool[' + index + ']');
  });
  return found;
}
function repairTwice(state) {
  const nextId = state.records.breeding.ai.kin && state.records.breeding.ai.kin.nextId;
  Breeding.migrateSave(state);
  Slice.assertPlainState(state);
  if (nextId != null) assert.ok(state.records.breeding.ai.kin.nextId >= nextId, 'nextId dropped from ' + nextId);
  const once = JSON.parse(JSON.stringify(state));
  Breeding.migrateSave(state);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(state)), once);
  Slice.assertPlainState(state);
}

test('migrateSave puts a cat that was saved in two places into exactly one', () => {
  const slots = j('world-slots.json');
  const lived = E.newRun({ mainCat: player, seed: 11, worldSeed: 11, runId: 'dedupe', deathRule: 'permadeath' });
  lived.records.pride = { id: 'pride-ids', name: 'Ids', territory: 'highcrag' };
  lived.records.seasonEndShown = true;
  quiet(lived);
  while (lived.day < 22) {
    Breeding.onDay(lived, { slots });
    lived.day += 1;
    lived.absDay = lived.day;
  }
  const mist = lived.records.breeding.ai.prides.mistwood;
  const cat22 = mist.find((cat) => cat.id === 22);
  assert.ok(cat22, 'day 22 mistwood has no cat 22');
  lived.records.breeding.ai.pool.push(cat22);
  assert.ok(aiPlaces(lived, 22).length > 1);
  const nextBefore = lived.records.breeding.ai.kin.nextId;
  repairTwice(lived);
  assert.deepStrictEqual(aiPlaces(lived, 22), ['mistwood[' + mist.indexOf(cat22) + ']']);
  assert.ok(lived.records.breeding.ai.kin.nextId >= nextBefore);

  const playerPride = {
    seed: 11, worldSeed: 11, day: 22, absDay: 22,
    cat: { catId: 'c1', ageSeasons: 12, lifeStage: 'adult', genes: { v: 2, loci: {} } },
    npcs: { mate1: { id: 'mate1', dead: false, faction: 'pride-ids' } },
    records: {
      pride: { id: 'pride-ids' },
      members: [{ catId: 40 }, { catId: 42 }, { catId: 'mate1' }],
      breeding: {
        ai: {
          kin: { nextId: 100, parents: {}, rngState: 5, pairUps: 1, rngFromWorldSeed: true, worldSeed: 11 },
          prides: {
            highcrag: [catOf(40), catOf(7)],
            bonefield: [catOf(7), catOf(8), catOf(9)],
            mistwood: [catOf(8), catOf(9)]
          },
          pool: [catOf(40), catOf(41), catOf(9), catOf(42)],
          regs: { highcrag: 4, bonefield: 3, mistwood: 3 }
        }
      }
    }
  };
  playerPride.records.breeding.ai.kin.moves = [{ id: 7, pride: 'highcrag' }, { id: 7, pride: 'bonefield' }];
  playerPride.records.breeding.ai.kin.home = { 7: 'highcrag', 8: 'mistwood' };
  repairTwice(playerPride);
  assert.deepStrictEqual(aiPlaces(playerPride, 40), [], 'an AI pride copy of a player cat is dropped');
  assert.deepStrictEqual(aiPlaces(playerPride, 42), [], 'a pool copy of a player cat is dropped');
  assert.ok(playerPride.records.members.some((row) => row.catId === 40));
  assert.ok(playerPride.records.members.some((row) => row.catId === 42));
  assert.deepStrictEqual(aiPlaces(playerPride, 41), ['pool[0]']);
  assert.deepStrictEqual(aiPlaces(playerPride, 7), ['bonefield[0]'], 'latest kin move');
  assert.deepStrictEqual(aiPlaces(playerPride, 8), ['mistwood[0]'], 'kin home');
  assert.deepStrictEqual(aiPlaces(playerPride, 9), ['bonefield[1]'], 'no kin record, first roster pride');
  assert.strictEqual(playerPride.records.breeding.ai.kin.nextId, 100);
});

test('bumpOvercrowding records the day it checked', () => {
  const row = Breeding.bumpOvercrowding({ seasonsOver: 0, lastCheck: null }, 9, 2, 21);
  assert.strictEqual(row.lastCheck, 21);
  assert.strictEqual(row.seasonsOver, 1);
});

test('old age is noted for an elder and ignored for a younger cat', () => {
  const elder = { cat: { ageSeasons: 40 }, records: {} };
  assert.strictEqual(Breeding.noteAgeDeath(elder, () => 0), true);
  assert.strictEqual(elder.records.ageDeath, true);
  const young = { cat: { ageSeasons: 12 }, records: {} };
  assert.strictEqual(Breeding.noteAgeDeath(young, () => 0), false);
  assert.ok(!young.records.ageDeath);
});
