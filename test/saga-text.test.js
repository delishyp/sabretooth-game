// Narration must never render inside speech quotes. Tokens and placeholders must not leak.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Beats = require('../src/renderer/js/beats');
const Pass2 = require('../src/renderer/js/pass2');
const Payoffs = require('../src/renderer/js/payoffs');
const LoreBook = require('../src/renderer/js/lore-book');
const I18n = require('../src/renderer/js/i18n');

const quoted = (text) => /^“[\s\S]*”$/.test(String(text || '').trim());
const ctx = {
  npc: { id: 'n1', name: 'Dawnwhisper', sex: 'female' },
  player: { name: 'Ash', sex: 'female' },
  vars: { he: 'she', his: 'her', him: 'her', fact: 'you helped at the ford' }
};
function shown(beats) {
  return beats.map((beat) => Beats.line(beat, ctx));
}
function assertNarrationBare(lines, label) {
  for (const line of lines) {
    if (line.kind === 'narration') {
      assert.ok(!quoted(line.text), label + ' narration quoted: ' + line.text);
      assert.ok(!line.text.includes('“') && !line.text.includes('”'), label + ' narration holds speech marks: ' + line.text);
    } else {
      assert.ok(quoted(line.text), label + ' speech not quoted: ' + line.text);
    }
  }
}

function assertRealSplit(beats, label) {
  const lines = shown(beats);
  assert.ok(lines.length > 1 || lines.some((line) => line.kind === 'narration'), label + ' collapsed');
  let sawSpeech = false;
  let sawNarration = false;
  for (const line of lines) {
    if (line.kind === 'narration') {
      sawNarration = true;
      assert.ok(!quoted(line.text), label + ' narration quoted: ' + line.text);
      assert.ok(!line.text.includes('“') && !line.text.includes('”'), label + ' narration holds speech marks: ' + line.text);
    } else if (line.kind === 'speech') {
      sawSpeech = true;
      assert.ok(quoted(line.text), label + ' speech not quoted: ' + line.text);
      assert.ok(!/\. [A-Z][a-z]+ (spots|sounds|waits|trots|looks|doesn't|is )/.test(line.text), label + ' speech holds narration: ' + line.text);
    } else assert.fail(label + ' unknown kind ' + line.kind);
  }
  assert.ok(sawNarration && sawSpeech, label + ' missing a narration or speech beat');
}

test('narration is never rendered inside speech quotes', () => {
  for (const kind of ['ford_friend', 'ford_cold', 'ford_stay', 'foal_miss', 'hillside', 'hyena_drive', 'hyena_share', 'hyena_leave', 'default']) {
    assertNarrationBare(shown(Pass2.openingBeats(kind)), kind);
  }
  for (const kind of ['sociable', 'rival', 'loyal', 'curious', 'baseline']) {
    assertNarrationBare(shown(Pass2.approachBeats(kind)), 'approach ' + kind);
  }
  const pay = Payoffs.lines();
  for (const key of Object.keys(pay)) {
    const rows = Array.isArray(pay[key]) ? pay[key] : (pay[key] && pay[key].opener);
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      const beats = Array.isArray(row.parts) && row.parts.length
        ? row.parts.map((part) => part.say != null ? { kind: 'speech', text: part.say } : { kind: 'narration', text: part.beat })
        : [{ kind: 'narration', text: row.text }];
      assertNarrationBare(shown(beats), key);
    }
  }
  const scent = shown([{ kind: 'narration', speaker: 'Dawnwhisper', speakerId: 'n1', text: "The scent is everywhere here, rubbed on the stones and soaked into the earth. Dawnwhisper comes this way often." }]);
  assert.strictEqual(scent[0].kind, 'narration');
  assert.ok(!quoted(scent[0].text));
  const aside = shown([{ kind: 'narration', text: 'The cub squeaks and ducks out of sight.' }]);
  assert.ok(!quoted(aside[0].text));
  for (const kind of ['ford_friend', 'ford_cold', 'ford_stay', 'foal_miss', 'hyena_drive', 'hyena_leave', 'default']) {
    assertRealSplit(Pass2.openingBeats(kind), 'opening ' + kind);
  }
  for (const kind of ['sociable', 'rival', 'loyal', 'curious', 'baseline']) {
    assertRealSplit(Pass2.approachBeats(kind), 'approach ' + kind);
  }
  const npc = { id: 'hc01', name: 'Cragjaw', dead: false, personality: { sociability: 50 }, faction: 'highcrag' };
  const queued = {
    day: 12, runId: 'r', region: 'bonefield', cat: { name: 'Ravenmark', sex: 'female' },
    npcs: { hc01: npc },
    records: { payoffQueue: [{ id: '2.3', catId: 'hc01', zoneName: 'The Bonefield', fired: false }] },
    worldMemory: { knowledge: {}, facts: [] }
  };
  const scene = Payoffs.due(queued, npc);
  assert.ok(scene && scene.beats && scene.beats.length > 1, 'payoff opener missing parts');
  assertRealSplit(scene.beats, 'payoff 2.3');
  const explain = (scene.choices || []).find((row) => row.id === 'explain');
  assert.ok(explain && explain.beats && explain.beats.length > 1, 'choice reply missing parts');
  assertRealSplit(explain.beats, 'payoff reply');
  const Lone = require('../src/renderer/js/lone-actions');
  const factId = 'r/ford_dispute/highcrag/bonefield';
  const approach = Lone.beginApproach({
    day: 3, runId: 'r', region: 'split_rock', phase: 'day', seed: 1,
    needs: { energy: 80 }, records: {},
    npcs: { hc01: Object.assign({}, npc, { met: true, stage: 'adult', affinity: 40, lastRegion: 'split_rock', homeZones: ['split_rock'] }) },
    worldMemory: { knowledge: { [factId]: { participantIds: ['player'], learnedAbsDay: 1, disclosedTo: [] } }, facts: [] }
  }, { knowsFact: () => true, ownership: () => ({ state: 'wild' }), lonerHomePct: 100, neighbours: [] });
  assert.ok(approach && approach.event && approach.event.beats, 'approach did not open');
  const gossip = approach.event.beats;
  assert.ok(gossip.filter((beat) => beat.kind === 'narration').length >= 2, 'gossip narration missing');
  assert.ok(gossip.filter((beat) => beat.kind === 'speech').length >= 2, 'gossip speech missing');
  assertNarrationBare(shown(gossip), 'gossip');
  const cub = { pending: { cub: true, motherId: 'hc02', cubId: 'cub1', pride: 'highcrag' }, npcs: { hc02: { id: 'hc02', name: 'Fern', affinity: 0 } }, records: { cubs: {} }, worldMemory: { facts: [], knowledge: [] }, day: 4, runId: 'r' };
  Lone.resolveCub(cub, 'guide');
  assertRealSplit(cub.pending.beats, 'cub.help');
  const Slice = require('../src/renderer/js/slice');
  const Motives = require('../src/renderer/js/motives');
  const asideLine = Motives.asideLine && Motives.asideLine('hc11', 'Pebble');
  if (asideLine) {
    const spoken = /^[“"]/.test(String(asideLine).trim());
    const beat = spoken
      ? { kind: 'speech', speaker: 'Pebble', text: asideLine }
      : { kind: 'narration', speakerId: 'hc11', text: asideLine };
    const rendered = shown([beat])[0];
    if (!spoken) assert.ok(!quoted(rendered.text), 'aside narration quoted');
    else assert.ok(quoted(rendered.text), 'aside speech bare');
  }
  void Slice;
});

test('place names lose the capital The in the middle of a sentence, and one day is singular', () => {
  const steppe = Pass2.arrival('steppe', 'The Split Rock', false).arrive;
  const gorge = Pass2.arrival('gorge', "The Bear's Throat", false).arrive;
  const lake = Pass2.arrival('lakeshore', 'The Drowned Mere', false).arrive;
  assert.ok(steppe.includes('in the Split Rock'), steppe);
  assert.ok(gorge.includes("of the Bear's Throat"), gorge);
  assert.ok(lake.includes('of the Drowned Mere'), lake);
  assert.ok(!/ The /.test(steppe + gorge + lake));
  const t = I18n.create(JSON.parse(fs.readFileSync(path.join(__dirname, '../src/renderer/data/menu-copy.json'), 'utf8')).strings);
  assert.strictEqual(t.plural('game.report.travelling', 1, { region: 'the Salt Flats' }), 'You are travelling to the Salt Flats. 1 day remains.');
  assert.strictEqual(t.plural('game.report.travelling', 2, { region: 'the Salt Flats' }), 'You are travelling to the Salt Flats. 2 days remain.');
  assert.ok(Pass2.arrival('steppe', 'The Salt Flats', false).arrive.includes('the Salt Flats'));
  assert.ok(Pass2.fill('{catName} thinks about it, then nods. {zoneName}, tomorrow.', { catName: 'Cragjaw', zoneName: 'The Bonefield' }).includes('The Bonefield'));
  assert.ok(!Pass2.fill('{catName} thinks about it, then nods. {zoneName}, tomorrow.', { catName: 'Cragjaw', zoneName: 'The Bonefield' }).includes('the Bonefield'));
  assert.ok(Pass2.fill('I waited for you at {zoneName}.', { zoneName: 'The Bonefield' }).includes('the Bonefield'));
});

test('rendered event, lore, and guide text has no raw tokens or placeholders', () => {
  const leak = /\{[A-Za-z][A-Za-z0-9]*\}|\[PH\]/;
  const vars = {
    catName: 'Dawnwhisper', playerName: 'Ash', name: 'Dawnwhisper', he: 'she', his: 'her', him: 'her', His: 'Her', He: 'She',
    zoneName: 'the Split Rock', region: 'the Split Rock', regionName: 'the Split Rock', pride: 'Highcrag',
    sourceName: 'Hailstride', subjectName: 'Brightfrost', mother: 'Fern', fact: 'you helped', cubName: 'Pebble',
    leaderName: 'Hailstride', questgiverName: 'Moss', rivalName: 'Wolfjaw', newPrideName: 'Ashpride',
    originPrideName: 'Highcrag', days: '2', mateName: 'Fern'
  };
  const files = ['events/slice-1.json', 'events/payoffs-v0.2.json', 'events/motives-v1.json', 'events/first-season-v0.6.2.json', 'events/sample-beats.json'];
  const bad = [];
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    for (const key of Object.keys(node)) {
      if (key.startsWith('_')) continue;
      const value = node[key];
      if (typeof value === 'string' && (key === 'text' || key === 'body' || key === 'summary' || key === 'label')) {
        const rendered = Beats.fill(value, vars);
        if (leak.test(rendered)) bad.push(rendered.slice(0, 90));
      } else walk(value);
    }
  }
  for (const file of files) walk(JSON.parse(fs.readFileSync(path.join(__dirname, '../src/renderer/data', file), 'utf8')));
  const guide = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/renderer/data/tutorial/tips-copy-v2.json'), 'utf8'));
  walk(guide.guide || guide);
  const lore = LoreBook.book({
    npcs: { hc01: { id: 'hc01', name: 'Hailstride' }, bf01: { id: 'bf01', name: 'Grimjaw' }, mw01: { id: 'mw01', name: 'Ashenleaf' } },
    records: { pride: { id: 'highcrag', name: 'Highcrag' } },
    map: { visited: ['greywater_ford'] },
    _regionName: (id) => (id === 'greywater_ford' ? 'Greywater Ford' : 'the Split Rock'),
    worldMemory: { knowledge: { 'run/scout/x': { participantIds: ['player'], prideIds: ['highcrag'], regionId: 'split_rock', learnedAbsDay: 2 } } }
  });
  const bodies = lore.flatMap((section) => section.entries.map((entry) => (entry.title || '') + ' ' + (entry.body || '')));
  for (const body of bodies) if (leak.test(body)) bad.push(body.slice(0, 90));
  assert.ok(bodies.some((body) => body.includes('Scouted a border')), bodies.join('\n'));
  assert.ok(bodies.some((body) => body.includes('Greywater Ford')), bodies.join('\n'));
  assert.deepStrictEqual(bad, []);
});
