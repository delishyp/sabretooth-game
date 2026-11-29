const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Slice = require('../src/renderer/js/slice');

const D = path.join(__dirname, '../src/renderer/data');
const j = (f) => JSON.parse(fs.readFileSync(path.join(D, f), 'utf8'));
const E = Slice.create({
  map: j('map.json'), rules: j('slice-rules.json'), events: j('events/slice-1.json'),
  slots: j('world-slots.json'), nameData: j('names/names.json'),
  looks: { coats: ['tan'], markings: ['none'], eyes: ['amber'] },
  conversation: j('events/recurring-conversation.json'),
  encounters: j('events/encounters-v0.2.json'),
  borderPolicy: j('events/faction-proof-reconciled.json'),
  firstSeason: j('events/first-season-v0.6.2.json'),
  sampleBeats: j('events/sample-beats.json')
});
const player = { catId: 'c1', name: 'Ravenmark', sex: 'female', lifeStage: 'adult', genes: {}, scars: [] };

function play(state) {
  let cursor = { state };
  for (let i = 0; i < 8 && cursor.state.phase !== 'day' && cursor.state.phase !== 'over'; i++) {
    const type = cursor.state.phase === 'eventResult' ? 'continue' : cursor.state.pending && cursor.state.pending.choices && cursor.state.pending.choices.length ? 'choose' : 'advanceBeat';
    const action = type === 'choose' ? { type, choiceId: cursor.state.pending.choices[0].id } : { type };
    cursor = E.act(cursor.state, action);
  }
  return cursor.state;
}

test('a live birth gives cubs loci from both parents and a varied personality', () => {
  const founding = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/presentation-same-save/founding.json'), 'utf8'));
  const s = E.migrate(founding);
  s.phase = 'day';
  s.pending = null;
  s.needs = { health: 100, hunger: 100, thirst: 100, energy: 100 };
  s.counters = { starving: 0, parched: 0 };
  s.usedEvents = (s.usedEvents || []).filter((id) => id !== 'slice.region.split_rock.hollow');
  const conceived = E.act(s, { type: 'rest' }).state;
  assert.strictEqual(conceived.pending && conceived.pending.eventId, 'breeding.pregnancy_known');
  const dam = conceived.cat.pregnancy ? conceived.cat : conceived.npcs[conceived.records.matePair.mateId];
  assert.ok(dam.pregnancy);
  assert.strictEqual(dam.pregnancy.dueAbsDay, dam.pregnancy.conceivedAbsDay + 20);
  const day = play(conceived);
  day.day = dam.pregnancy.dueAbsDay;
  day.phase = 'day';
  day.pending = null;
  day.needs = { health: 100, hunger: 100, thirst: 100, energy: 100 };
  const mate = day.npcs[day.records.matePair.mateId];
  const sire = day.cat.sex === 'male' ? day.cat : mate;
  const mother = sire === day.cat ? mate : day.cat;
  sire.genes = { v: 2, loci: { coat: ['russet', 'russet'], marking: ['tiger', 'plain'] }, personality: { aggression: 80, sociability: 20, boldness: 40, loyalty: 60, curiosity: 10 } };
  mother.genes = { v: 2, loci: { coat: ['tan', 'sandy'], marking: ['faintstripe', 'faintstripe'] }, personality: { aggression: 20, sociability: 80, boldness: 80, loyalty: 20, curiosity: 90 } };
  const born = E.act(day, { type: 'rest' }).state;
  assert.strictEqual(born.pending && born.pending.eventId, 'breeding.litter_born');
  const cubs = Object.values(born.npcs).filter((npc) => npc && npc.litterId);
  assert.ok(cubs.length >= 1);
  const aggressions = [];
  for (const cub of cubs) {
    assert.strictEqual(cub.genes.v, 2);
    assert.strictEqual(cub.genes.loci.coat[0], 'russet');
    assert.ok(cub.genes.loci.coat[1] === 'tan' || cub.genes.loci.coat[1] === 'sandy');
    assert.ok(cub.genes.loci.marking[0] === 'tiger' || cub.genes.loci.marking[0] === 'plain');
    assert.strictEqual(cub.genes.loci.marking[1], 'faintstripe');
    assert.ok(Object.keys(cub.genes.loci).length > 0);
    for (const trait of ['aggression', 'sociability', 'boldness', 'loyalty', 'curiosity']) {
      assert.ok(Number.isFinite(cub.genes.personality[trait]));
    }
    aggressions.push(cub.genes.personality.aggression);
  }
  const mean = 50;
  assert.ok(aggressions.some((n) => n !== mean), 'personality is the parents\' average plus randomness');
});

test('the pregnancy card wins over a region moment on the same day', () => {
  const founding = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/presentation-same-save/founding.json'), 'utf8'));
  const s = E.migrate(founding);
  s.phase = 'day';
  s.pending = null;
  s.needs = { health: 100, hunger: 100, thirst: 100, energy: 100 };
  s.counters = { starving: 0, parched: 0 };
  s.usedEvents = (s.usedEvents || []).filter((id) => id !== 'slice.region.split_rock.hollow');
  const next = E.act(s, { type: 'rest' }).state;
  assert.strictEqual(next.pending.eventId, 'breeding.pregnancy_known');
  assert.ok(!next.usedEvents.includes('slice.region.split_rock.hollow'));
});

test('the stored season follows the day, including an old spring save', () => {
  const s = E.newRun({ mainCat: player, seed: 4, runId: 'season-run' });
  assert.strictEqual(s.season, 'spring');
  const stuck = JSON.parse(JSON.stringify(s));
  stuck.day = 39;
  stuck.season = 'spring';
  assert.strictEqual(E.migrate(stuck).season, 'summer');
  stuck.day = 101;
  const at101 = E.migrate(stuck);
  assert.strictEqual(at101.season, 'summer');
  assert.strictEqual(at101.year, 2);
  stuck.day = 181;
  assert.strictEqual(E.migrate(stuck).season, 'summer');
  stuck.day = 201;
  const at201 = E.migrate(stuck);
  assert.strictEqual(at201.season, 'autumn');
  stuck.day = 21;
  stuck.season = 'spring';
  stuck.needs = { health: 100, hunger: 100, thirst: 100, energy: 100 };
  stuck.counters = { starving: 0, parched: 0 };
  stuck.phase = 'day';
  stuck.pending = null;
  const lived = E.act(E.migrate(stuck), { type: 'rest' }).state;
  assert.strictEqual(lived.season, 'summer');
});
