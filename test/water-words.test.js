const test = require('node:test');
const assert = require('node:assert');
const GameScreen = require('../src/renderer/js/game-screen');
const I18n = require('../src/renderer/js/i18n');
const copy = require('../src/renderer/data/menu-copy.json');
const t = I18n.create(copy.strings);

const api = {
  hasWater: (id) => id !== 'split_rock' && id !== 'far_dry',
  neighbours: () => ['twin_forks', 'bonefield']
};

function state(extra) {
  return Object.assign({
    season: 'spring',
    region: 'split_rock',
    map: { visited: ['split_rock'], discovered: ['split_rock', 'twin_forks', 'bonefield', 'mistwood'] }
  }, extra);
}

test('water words cover a known place, a neighbour, and somewhere too far', () => {
  const known = GameScreen.waterWords(state(), 'split_rock', api, t);
  assert.strictEqual(known.label, 'No water');
  assert.strictEqual(known.note, '');
  const wetKnown = GameScreen.waterWords(state({ map: { visited: ['split_rock', 'twin_forks'] } }), 'twin_forks', api, t);
  assert.strictEqual(wetKnown.label, 'Water');
  assert.strictEqual(wetKnown.note, '');
  const near = GameScreen.waterWords(state(), 'twin_forks', api, t);
  assert.strictEqual(near.label, 'Smells of water');
  assert.strictEqual(near.note, "You haven't been there, but the wind carries it.");
  const nearDry = GameScreen.waterWords(state(), 'bonefield', { hasWater: () => false, neighbours: api.neighbours }, t);
  assert.strictEqual(nearDry.label, 'Smells dry');
  assert.ok(nearDry.note);
  const far = GameScreen.waterWords(state(), 'mistwood', api, t);
  assert.strictEqual(far.label, 'Water: too far to scent');
  assert.strictEqual(far.note, '');
  assert.ok(!/\d/.test(near.label + near.note + far.label));
});
