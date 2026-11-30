const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const names = ['dialogue-tip', 'delete-save', 'councils'];

test('overlap fixtures are dev files and the loader is stripped from packaged builds', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.ok(pkg.build.files.includes('!src/dev/**'));
  const menu = fs.readFileSync(path.join(root, 'src/renderer/js/menu.js'), 'utf8');
  assert.match(menu, /delete window\.__menuDebug\.loadOverlapFixture/);
  assert.match(menu, /delete window\.__menuDebug\.showTigerProof/);
  for (const name of names) {
    const file = path.join(root, 'src/dev/overlap-fixtures', name + '.json');
    const body = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.strictEqual(body.id, name);
    assert.ok(body.game && body.game.map);
    assert.strictEqual(body.game.records.overlapFixture, name);
  }
});
