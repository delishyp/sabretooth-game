// Anna's frozen r4.5 tiger layers. Every shipped file must match layers_r45_SHA256.txt byte for byte.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'assets', 'portraits', 'tiger45');
const manifest = path.join(root, 'layers_r45_SHA256.txt');

test('every shipped tiger45 file matches layers_r45_SHA256.txt', () => {
  const text = fs.readFileSync(manifest, 'utf8').replace(/\n$/, '');
  const lines = text.split('\n').filter((line) => line.trim());
  assert.strictEqual(lines.length, 48, 'r4.5 ships 48 frozen layers');
  const seen = new Set();
  for (const line of lines) {
    const match = /^([0-9a-f]{64})  (\S+)$/.exec(line);
    assert.ok(match, 'hash line ' + line);
    const rel = match[2];
    assert.ok(!rel.includes('..') && rel.startsWith('layers/'), rel);
    assert.ok(!seen.has(rel), 'duplicate ' + rel);
    seen.add(rel);
    const file = path.join(root, rel);
    const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    assert.strictEqual(hash, match[1], rel);
  }
  const settings = JSON.parse(fs.readFileSync(path.join(root, 'stripe_settings.json'), 'utf8'));
  assert.deepStrictEqual(Object.keys(settings.coats), ['tan', 'sandy', 'brown', 'gray', 'pale', 'black']);
  assert.deepStrictEqual(settings.coats.tan, { colour: '#3A2818', strength: 0.88, tip_colour: '#1E140C', tip_strength: 0.92 });
  assert.deepStrictEqual(settings.coats.sandy, { colour: '#5B4127', strength: 0.82, tip_colour: '#33241A', tip_strength: 0.88 });
  assert.deepStrictEqual(settings.coats.brown, { colour: '#2A170D', strength: 0.84, tip_colour: '#150B06', tip_strength: 0.9 });
  assert.deepStrictEqual(settings.coats.gray, { colour: '#2E2A26', strength: 0.88, tip_colour: '#1A1816', tip_strength: 0.92 });
  assert.deepStrictEqual(settings.coats.pale, { colour: '#55483C', strength: 0.85, tip_colour: '#3A3129', tip_strength: 0.9 });
  assert.deepStrictEqual(settings.coats.black, {
    colour: '#0C0C0C', strength: 1.0, tip_colour: '#050505', tip_strength: 0.95,
    ink_clear: { px0: 3.5, px1: 8.0, amount: 0.7, tip_amount: 0.0 }
  });
  const coats = JSON.parse(fs.readFileSync(path.join(root, 'stack', 'coat_settings.json'), 'utf8'));
  assert.deepStrictEqual(coats.black, {
    FILL: '#32343A', BASE_GAIN: null, CORE_HI: null, SH_STRENGTH: 1.35, SH_FLOOR: 0.5, SH_HI: 0.35,
    SH_TINT: [0.75, 1.0, 1.22]
  });
  assert.deepStrictEqual(coats.pale.DETAIL, { sigma: 2.0, k_dark: 0.55, k_light: 1.0 });
  assert.deepStrictEqual(coats.tan.SH_TINT, [0.85, 1.0, 1.2]);
  assert.deepStrictEqual(coats.sandy.SH_TINT, [0.85, 1.0, 1.2]);
  assert.deepStrictEqual(coats.brown.SH_TINT, [0.92, 1.0, 1.12]);
  assert.deepStrictEqual(coats.gray, {});
  const merged = require('../src/renderer/js/tiger-stack').mergeCoat(coats);
  assert.strictEqual(merged.coats.black, '#32343A');
  assert.strictEqual(merged.strength.black, 1.35);
  assert.strictEqual(merged.strength.pale, 0.85);
  assert.strictEqual(merged.toe.pale, '#F3F2EF');
  assert.strictEqual(merged.gain.black, undefined);
  assert.strictEqual(merged.floor.black, 0.5);
  assert.strictEqual(merged.hi.black, 0.35);
});

test('every frozen painted-stack file matches stack_r45_SHA256.txt', () => {
  const stack = path.join(root, 'stack');
  const text = fs.readFileSync(path.join(stack, 'stack_r45_SHA256.txt'), 'utf8').replace(/\n$/, '');
  const lines = text.split('\n').filter((line) => line.trim());
  assert.strictEqual(lines.length, 60);
  assert.strictEqual(crypto.createHash('sha256').update(fs.readFileSync(path.join(stack, 'stack_r45_SHA256.txt'))).digest('hex'), '89373bdc106ca54ce84dbd1d548d66a49becb55587b7192969b71eb9395d9f95');
  for (const line of lines) {
    const match = /^([0-9a-f]{64})  (\S+)$/.exec(line);
    assert.ok(match, line);
    const rel = match[2];
    assert.ok(!rel.includes('..'), rel);
    const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(stack, rel))).digest('hex');
    assert.strictEqual(hash, match[1], rel);
  }
});
