// Painted r4.5 tiger stack through the live compositor. Full-size max diff 0 vs qa/tiger45/ref/out.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const Compositor = require('../src/renderer/js/compositor');

const root = path.join(__dirname, '..');
const art = path.join(root, 'assets', 'portraits', 'tiger45');
const refOut = path.join(root, 'qa', 'tiger45', 'ref', 'out');
const COATS = ['tan', 'sandy', 'brown', 'gray', 'pale', 'black'];
const ALLELE = { tan: 'tawny', sandy: 'sandy', brown: 'russet', gray: 'greydun', pale: 'leuc', black: 'melan' };

function genes(coat) {
  const allele = ALLELE[coat];
  return { v: 2, loci: { coat: [allele, allele], marking: ['tiger', 'tiger'] } };
}
function readArt(rel) {
  return fs.readFileSync(path.join(art, rel));
}
function fakeCanvas() {
  const canvas = {
    width: 0,
    height: 0,
    getContext() {
      return {
        createImageData(w, h) {
          return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
        },
        putImageData(image) { canvas.pixels = image.data; }
      };
    }
  };
  return canvas;
}
function maxDiff(actual, file) {
  const py = `
from PIL import Image
import numpy as np, sys
ref = np.array(Image.open(sys.argv[1]).convert('RGBA'))
raw = np.frombuffer(sys.stdin.buffer.read(), dtype=np.uint8)
if raw.size != ref.size:
    print('size', raw.size, ref.size)
    raise SystemExit(2)
raw = raw.reshape(ref.shape)
d = np.abs(ref.astype(int) - raw.astype(int))
print(int(d.max()))
`;
  const out = execFileSync('python3', ['-c', py, file], { input: Buffer.from(actual), encoding: 'utf8' }).trim();
  return Number(out);
}

test('the live compositor matches tiger45/out at max diff 0 for all 12 coats', async () => {
  const diffs = {};
  for (const sex of ['male', 'female']) {
    for (const coat of COATS) {
      const first = fakeCanvas();
      const saved = JSON.parse(JSON.stringify(genes(coat)));
      const res = await Compositor.compose({ size: [1152, 864], layers: [] }, genes(coat), {
        canvas: first, sex, lifeStage: 'adult', readFile: readArt, loadImage() { throw new Error('old stack'); }
      });
      assert.deepStrictEqual(res.drawn, ['tiger-stack']);
      assert.ok(!res.drawn.includes('markings_faintstripe') && !res.drawn.includes('base_coat'));
      const again = fakeCanvas();
      await Compositor.compose({ size: [1152, 864], layers: [] }, saved, {
        canvas: again, sex, lifeStage: 'adult', readFile: readArt, loadImage() { throw new Error('old stack'); }
      });
      assert.deepStrictEqual(Buffer.from(again.pixels), Buffer.from(first.pixels));
      const diff = maxDiff(first.pixels, path.join(refOut, sex + '-' + coat + '-tiger45.png'));
      diffs[sex + '-' + coat] = diff;
      assert.strictEqual(diff, 0, sex + ' ' + coat + ' max diff ' + diff);
    }
  }
  console.log('tiger45 full-size max diff ' + JSON.stringify(diffs));
});

test('a non-tiger coat recipe matches bc78a21', () => {
  const src = execFileSync('git', ['show', 'bc78a21:src/renderer/js/compositor.js'], { encoding: 'utf8' });
  const module = { exports: {} };
  const fn = new Function('module', 'exports', 'require', src);
  fn(module, module.exports, require);
  const old = module.exports;
  const coats = ['tawny', 'sandy', 'russet', 'greydun', 'melan', 'leuc'];
  const marks = ['plain', 'spotted', 'faintstripe', 'barred', 'rosette'];
  for (const coat of coats) {
    for (const mark of marks) {
      const genes = { v: 1, loci: { coat: coat === 'ash' ? ['melan', 'leuc'] : [coat, coat], marking: [mark, mark], dorsal: ['Ds', 'ds'] } };
      assert.deepStrictEqual(Compositor.genesToLayers(genes), old.genesToLayers(genes), coat + ' ' + mark);
    }
    const ash = { v: 1, loci: { coat: ['melan', 'leuc'], marking: ['faintstripe', 'faintstripe'] } };
    assert.deepStrictEqual(Compositor.genesToLayers(ash), old.genesToLayers(ash));
  }
});
