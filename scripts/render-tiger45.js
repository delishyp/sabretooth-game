// Renders Anna's r4.5 tiger stripes on the game portrait compositor.
// Cells are the 1280×720 home figure (HomeScene.catBox). Full bitmaps stay 1152×864.
// Run: xvfb-run -a npx electron scripts/render-tiger45.js --no-sandbox
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const HomeScene = require('../src/renderer/js/home-scene.js');

const root = path.join(__dirname, '..');
const art = path.join(root, 'assets', 'portraits', 'tiger45');
const outDir = path.join(root, 'qa', 'tiger45');
const settings = JSON.parse(fs.readFileSync(path.join(art, 'stripe_settings.json'), 'utf8'));
// Layered-v2 coat fills the stripe settings were tuned against (breeding-cubs §3.2).
const COATS = [
  ['tan', 'tawny', '#C2945E'],
  ['sandy', 'sandy', '#D9BC8A'],
  ['brown', 'russet', '#B0623A'],
  ['gray', 'greydun', '#A39A88'],
  ['pale', 'leuc', '#EEE8DC'],
  ['black', 'melan', '#393532']
];
const cell = HomeScene.catBox(1280, 720);

function genes(allele) {
  return {
    v: 1,
    loci: {
      coat: [allele, allele], dilute: ['D', 'D'], marking: ['plain', 'plain'], dorsal: ['ds', 'ds'],
      intensity: ['I+', 'I-'], white: ['none', 'none'], eyes: ['amber', 'amber'], saber: ['ivory', 'ivory'], het: ['Het', 'Het']
    },
    eyeRight: null,
    mutations: []
  };
}

app.commandLine.appendSwitch('no-sandbox');
app.whenReady().then(async () => {
  const html = path.join(os.tmpdir(), 'sabretooth-render-tiger45.html');
  fs.writeFileSync(html, `<canvas id=c></canvas><script src="file://${root}/src/renderer/js/compositor.js"></script>`);
  const win = new BrowserWindow({ show: false, webPreferences: { webSecurity: false, offscreen: true } });
  await win.loadFile(html);
  fs.mkdirSync(outDir, { recursive: true });
  const renders = [];
  for (const sex of ['male', 'female']) {
    for (const [coatId, allele, fill] of COATS) {
      const spec = settings.coats[coatId];
      const name = `${sex}-${coatId}`;
      const dataUrl = await win.webContents.executeJavaScript(`(async () => {
        const base = ${JSON.stringify('file://' + root)};
        const pose = await Compositor.loadPoseManifest(${JSON.stringify(sex)}, 'adult', {
          base: base + '/assets/portraits',
          loadJson: (p) => fetch(p).then((x) => x.json())
        });
        const loadImage = (p) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('load ' + p)); i.src = p; });
        const cv = document.getElementById('c');
        const genes = ${JSON.stringify(genes(allele))};
        const coat = await loadImage(pose.dir + '/base_coat.png');
        cv.width = 1152; cv.height = 864;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.clearRect(0, 0, 1152, 864);
        ctx.drawImage(coat, 0, 0);
        const px = ctx.getImageData(0, 0, 1152, 864);
        Compositor.tintPixels(px.data, ${JSON.stringify(fill)});
        ctx.putImageData(px, 0, 0);
        const tintLayer = async (file, colour, strength, ink) => {
          const img = await loadImage(${JSON.stringify('file://' + art)} + '/' + file);
          const off = document.createElement('canvas');
          off.width = 1152; off.height = 864;
          const o = off.getContext('2d', { willReadFrequently: true });
          o.drawImage(img, 0, 0);
          const data = o.getImageData(0, 0, 1152, 864);
          Compositor.tintPixels(data.data, colour);
          o.putImageData(data, 0, 0);
          if (ink) {
            const line = await loadImage(pose.dir + '/lineart.png');
            const hold = document.createElement('canvas');
            hold.width = 1152; hold.height = 864;
            const hctx = hold.getContext('2d', { willReadFrequently: true });
            hctx.drawImage(line, 0, 0);
            const inkPx = hctx.getImageData(0, 0, 1152, 864).data;
            const sp = o.getImageData(0, 0, 1152, 864);
            const w = 1152, h = 864, r = Math.ceil(ink.px1);
            const mark = new Uint8Array(w * h);
            for (let i = 0, p = 3; i < mark.length; i++, p += 4) if (inkPx[p] > 127) mark[i] = 1;
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
              const i = y * w + x;
              const a = sp.data[i * 4 + 3];
              if (!a) continue;
              let dist = ink.px1;
              if (mark[i]) dist = 0;
              else {
                for (let dy = -r; dy <= r; dy++) {
                  const yy = y + dy; if (yy < 0 || yy >= h) continue;
                  for (let dx = -r; dx <= r; dx++) {
                    const xx = x + dx; if (xx < 0 || xx >= w || !mark[yy * w + xx]) continue;
                    const d = Math.hypot(dx, dy);
                    if (d < dist) dist = d;
                  }
                }
              }
              let keep = 1;
              if (dist <= ink.px0) keep = 1 - ink.amount;
              else if (dist < ink.px1) keep = 1 - ink.amount * ((ink.px1 - dist) / (ink.px1 - ink.px0));
              sp.data[i * 4 + 3] = Math.round(a * keep);
            }
            o.putImageData(sp, 0, 0);
          }
          ctx.globalAlpha = strength;
          ctx.drawImage(off, 0, 0);
          ctx.globalAlpha = 1;
        };
        const sex = ${JSON.stringify(sex)};
        await tintLayer('layers/' + sex + '/stripes_tiger45.png', ${JSON.stringify(spec.colour)}, ${spec.strength}, ${spec.ink_clear ? JSON.stringify(spec.ink_clear) : 'null'});
        if (${JSON.stringify(spec.tip_colour || '')}) {
          await tintLayer('layers/' + sex + '/stripes_tiger45_tip.png', ${JSON.stringify(spec.tip_colour)}, ${spec.tip_strength || spec.strength}, null);
        }
        const body = document.createElement('canvas');
        body.width = 1152; body.height = 864;
        body.getContext('2d').drawImage(cv, 0, 0);
        await Compositor.compose(pose.manifest, genes, {
          canvas: cv, loadImage, dir: pose.dir, underlay: body,
          skipIds: ['base_coat', 'undercoat']
        });
        return cv.toDataURL('image/png');
      })()`);
      const png = Buffer.from(dataUrl.split(',')[1], 'base64');
      const file = path.join(outDir, `${name}.png`);
      fs.writeFileSync(file, png);
      renders.push({ name, coatId, sex, file, png });
      console.log('rendered', name);
    }
  }

  const labelH = 28;
  const sheet = { w: COATS.length * Math.round(cell.width), h: 2 * (Math.round(cell.height) + labelH) };
  const sheetUrl = await win.webContents.executeJavaScript(`(async () => {
    const items = ${JSON.stringify(renders.map((r) => ({ name: r.name, coatId: r.coatId, sex: r.sex, url: 'data:image/png;base64,' + r.png.toString('base64') })))};
    const cellW = ${Math.round(cell.width)}, cellH = ${Math.round(cell.height)}, labelH = ${labelH};
    const sheet = document.createElement('canvas');
    sheet.width = ${sheet.w}; sheet.height = ${sheet.h};
    const ctx = sheet.getContext('2d');
    ctx.fillStyle = '#1d2733';
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    ctx.font = '16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f4ead8';
    const load = (url) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    for (let s = 0; s < 2; s++) {
      for (let c = 0; c < 6; c++) {
        const item = items[s * 6 + c];
        const x = c * cellW;
        const y = s * (cellH + labelH);
        ctx.fillText(item.sex + ' ' + item.coatId, x + cellW / 2, y + 18);
        const img = await load(item.url);
        ctx.drawImage(img, x, y + labelH, cellW, cellH);
      }
    }
    return sheet.toDataURL('image/png');
  })()`);
  const sheetPath = path.join(outDir, 'contact-sheet.png');
  fs.writeFileSync(sheetPath, Buffer.from(sheetUrl.split(',')[1], 'base64'));
  console.log('contact', sheetPath, sheet.w + 'x' + sheet.h);
  app.quit();
}).catch((err) => { console.error(err); process.exit(1); });
