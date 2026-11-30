/**
 * Dev-only overlap saves. A packaged build does not ship this folder (electron-builder excludes src/dev).
 *
 *   node src/dev/overlap-fixtures.js
 * writes src/dev/overlap-fixtures/{dialogue-tip,delete-save,councils}.json
 */
const fs = require('fs');
const path = require('path');
const Slice = require('../renderer/js/slice');

const D = path.join(__dirname, '../renderer/data');
const read = (file) => JSON.parse(fs.readFileSync(path.join(D, file), 'utf8'));
const E = Slice.create({
  map: read('map.json'),
  rules: read('slice-rules.json'),
  events: read('events/slice-1.json'),
  slots: read('world-slots.json'),
  nameData: read('names/names.json'),
  looks: { coats: ['tan'], markings: ['none'], eyes: ['amber'] },
  conversation: read('events/recurring-conversation.json'),
  encounters: read('events/encounters-v0.2.json'),
  borderPolicy: read('events/faction-proof-reconciled.json'),
  firstSeason: read('events/first-season-v0.6.2.json'),
  sampleBeats: read('events/sample-beats.json')
});
const player = {
  catId: 'overlap-player',
  name: 'Ashfall',
  sex: 'female',
  lifeStage: 'adult',
  genes: {},
  ageSeasons: 12,
  birthSeason: { year: 0, season: 'spring' }
};

function base(seed, runId) {
  return E.newRun({ mainCat: player, seed, runId, deathRule: 'permadeath', level: 'standard' });
}

function tipState() {
  const s = base(11, 'overlap-dialogue-tip');
  const npc = s.npcs.hc01 || Object.values(s.npcs)[0];
  npc.met = true;
  s.phase = 'conversation';
  s.pending = null;
  s.report = null;
  s.conversation = s.conversation || {};
  s.conversation.pending = {
    catId: npc.id,
    nodeId: 'opening',
    instanceId: 'overlap-dialogue-tip',
    dayResolved: false,
    paused: false,
    transcript: [],
    showingTerminal: false
  };
  s.tutorial = {
    enabled: true,
    off: false,
    seen: [],
    goalSeen: [],
    guidedIndex: 99,
    guidedBeat: 0,
    guidedDone: true,
    stepOffShown: true,
    pausedGuided: null,
    queue: [],
    shownTipDay: null,
    active: { kind: 'tip', id: 'tip.needs' }
  };
  s.records = s.records || {};
  s.records.overlapFixture = 'dialogue-tip';
  return s;
}

function deleteState() {
  const s = base(12, 'overlap-delete-save');
  s.phase = 'day';
  s.pending = null;
  s.records = s.records || {};
  s.records.overlapFixture = 'delete-save';
  return s;
}

function councilsState() {
  const s = base(13, 'overlap-councils');
  s.phase = 'day';
  s.pending = null;
  s.records = s.records || {};
  s.records.pride = { id: 'ashfall', name: 'Ashfall', denRegionId: s.region };
  s.records.overlapFixture = 'councils';
  const Unlocks = require('../renderer/js/unlocks');
  if (Unlocks.remember) Unlocks.remember(s, 'councils');
  return s;
}

function pack(id, catName, prideName, state) {
  return {
    id,
    run: {
      catName,
      prideName,
      style: 'standard',
      difficulty: 'permadeath',
      level: 'standard',
      tutorial: true,
      playerCat: player
    },
    inGameDate: { year: state.year || 1, season: state.season || 'spring', day: state.day || 1 },
    game: state
  };
}

const FIXTURES = {
  'dialogue-tip': () => pack('dialogue-tip', 'Tip Talk', 'Nameless pride', tipState()),
  'delete-save': () => pack('delete-save', 'Delete Me', 'Nameless pride', deleteState()),
  councils: () => pack('councils', 'Ashfall', 'Ashfall', councilsState())
};

function writeAll(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const written = [];
  for (const [name, build] of Object.entries(FIXTURES)) {
    const file = path.join(dir, name + '.json');
    fs.writeFileSync(file, JSON.stringify(build()));
    written.push(file);
  }
  return written;
}

if (require.main === module) {
  const dir = path.join(__dirname, 'overlap-fixtures');
  const files = writeAll(dir);
  for (const file of files) console.log('wrote', path.relative(process.cwd(), file));
}

module.exports = { FIXTURES, writeAll, tipState, deleteState, councilsState };
