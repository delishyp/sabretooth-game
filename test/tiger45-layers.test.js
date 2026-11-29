// Anna's frozen r4.5 tiger layers. Every shipped file must match layers_r45_SHA256.txt byte for byte.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'qa', 'layered-v2');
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
});
