/**
 * Painted r4.5 tiger coat. Math is the frozen stack in assets/portraits/tiger45/stack
 * (STACK.md, compose.py after coatcfg, r95.py stripes). Non-tiger portraits do not use this module.
 * Shading.png is decoded as 16-bit RGBA here. _shading_float.npy is not read.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TigerStack = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const W = 1152;
  const H = 864;
  const N = W * H;
  const COAT_OF = { tawny: 'tan', tan: 'tan', greydun: 'gray', gray: 'gray', russet: 'brown', brown: 'brown', melan: 'black', black: 'black', sandy: 'sandy', leuc: 'pale', pale: 'pale' };
  const DEFAULTS = {
    COATS: { tan: '#C2945E', gray: '#A39A88', brown: '#B0623A', black: '#393532', sandy: '#D9BC8A', pale: '#EEE8DC' },
    SH_STRENGTH: { pale: 0.85, black: 1.6 },
    BASE_GAIN: { black: 1.24 },
    CORE_HI: {},
    SH_FLOOR: { black: 0.40 },
    SH_HI: { black: 0.0 },
    TOE_FILL: { pale: '#F3F2EF' },
    SH_TINT: { tan: [0.85, 1.0, 1.2] }
  };

  function mergeCoat(settings) {
    const coats = Object.assign({}, DEFAULTS.COATS);
    const strength = Object.assign({}, DEFAULTS.SH_STRENGTH);
    const gain = Object.assign({}, DEFAULTS.BASE_GAIN);
    const core = Object.assign({}, DEFAULTS.CORE_HI);
    const floor = Object.assign({}, DEFAULTS.SH_FLOOR);
    const hi = Object.assign({}, DEFAULTS.SH_HI);
    const toe = Object.assign({}, DEFAULTS.TOE_FILL);
    const tint = {};
    for (const key of Object.keys(DEFAULTS.SH_TINT)) tint[key] = DEFAULTS.SH_TINT[key].slice();
    const detail = {};
    for (const [name, row] of Object.entries(settings || {})) {
      if (!row || typeof row !== 'object') continue;
      if (row.FILL) coats[name] = row.FILL;
      if ('TOE_FILL' in row) { if (row.TOE_FILL == null) delete toe[name]; else toe[name] = row.TOE_FILL; }
      if ('SH_STRENGTH' in row) { if (row.SH_STRENGTH == null) delete strength[name]; else strength[name] = row.SH_STRENGTH; }
      if ('BASE_GAIN' in row) { if (row.BASE_GAIN == null) delete gain[name]; else gain[name] = row.BASE_GAIN; }
      if ('CORE_HI' in row) { if (row.CORE_HI == null) delete core[name]; else core[name] = row.CORE_HI; }
      if ('SH_FLOOR' in row) { if (row.SH_FLOOR == null) delete floor[name]; else floor[name] = row.SH_FLOOR; }
      if ('SH_HI' in row) { if (row.SH_HI == null) delete hi[name]; else hi[name] = row.SH_HI; }
      if ('SH_TINT' in row) { if (row.SH_TINT == null) delete tint[name]; else tint[name] = row.SH_TINT.slice(); }
      if (row.DETAIL) detail[name] = row.DETAIL;
    }
    return { coats, strength, gain, core, floor, hi, toe, tint, detail };
  }

  function hx(hex) {
    const h = String(hex).replace('#', '');
    return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
  }

  function paeth(a, b, c) {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  }

  /** Decode a non-interlaced PNG to {width, height, channels, bitDepth, samples}. samples is Uint8Array or Uint16Array. */
  async function decodePng(bytes, opts) {
    const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const sig = [137, 80, 78, 71, 13, 10, 26, 10];
    for (let i = 0; i < 8; i++) if (buf[i] !== sig[i]) throw new Error('not a png');
    let p = 8;
    let width = 0; let height = 0; let bitDepth = 0; let colorType = 0; let interlace = 0;
    const idat = [];
    while (p < buf.length) {
      const len = (buf[p] << 24) | (buf[p + 1] << 16) | (buf[p + 2] << 8) | buf[p + 3];
      const type = String.fromCharCode(buf[p + 4], buf[p + 5], buf[p + 6], buf[p + 7]);
      const data = buf.subarray(p + 8, p + 8 + len);
      if (type === 'IHDR') {
        width = (data[0] << 24) | (data[1] << 16) | (data[2] << 8) | data[3];
        height = (data[4] << 24) | (data[5] << 16) | (data[6] << 8) | data[7];
        bitDepth = data[8];
        colorType = data[9];
        interlace = data[12];
      } else if (type === 'IDAT') idat.push(data);
      else if (type === 'IEND') break;
      p += 12 + len;
    }
    if (interlace) throw new Error('interlaced png');
    if (bitDepth !== 8 && bitDepth !== 16) throw new Error('bit depth ' + bitDepth);
    const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
    if (!channels) throw new Error('color type ' + colorType);
    let total = 0;
    for (const part of idat) total += part.length;
    const comp = new Uint8Array(total);
    let off = 0;
    for (const part of idat) { comp.set(part, off); off += part.length; }
    const inflated = await inflate(comp, opts && opts.inflate);
    const bpp = channels * (bitDepth / 8);
    const stride = width * bpp;
    const samples = bitDepth === 16 ? new Uint16Array(width * height * channels) : new Uint8Array(width * height * channels);
    const prior = new Uint8Array(stride);
    const row = new Uint8Array(stride);
    let ip = 0;
    let sp = 0;
    for (let y = 0; y < height; y++) {
      const filter = inflated[ip++];
      row.set(inflated.subarray(ip, ip + stride));
      ip += stride;
      for (let i = 0; i < stride; i++) {
        const left = i >= bpp ? row[i - bpp] : 0;
        const up = prior[i];
        const ul = i >= bpp ? prior[i - bpp] : 0;
        if (filter === 1) row[i] = (row[i] + left) & 255;
        else if (filter === 2) row[i] = (row[i] + up) & 255;
        else if (filter === 3) row[i] = (row[i] + ((left + up) >> 1)) & 255;
        else if (filter === 4) row[i] = (row[i] + paeth(left, up, ul)) & 255;
        else if (filter !== 0) throw new Error('png filter ' + filter);
      }
      prior.set(row);
      if (bitDepth === 16) {
        for (let i = 0; i < stride; i += 2) samples[sp++] = (row[i] << 8) | row[i + 1];
      } else {
        samples.set(row, sp);
        sp += stride;
      }
    }
    return { width, height, channels, bitDepth, samples };
  }

  async function inflate(bytes, force) {
    // Node tests keep zlib so the 16-bit samples stay the ones already matched to tiger45/out.
    // The Electron renderer has no zlib; Chromium's DecompressionStream('deflate') is the same zlib wrapper PNG uses.
    if (force !== 'stream' && typeof require === 'function') {
      try { return require('zlib').inflateSync(bytes); } catch (e) { /* renderer, or zlib missing */ }
    }
    if (typeof DecompressionStream === 'function') {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    }
    throw new Error('png inflate needs zlib');
  }

  function gray01(decoded) {
    const { width, height, channels, bitDepth, samples } = decoded;
    const out = new Float64Array(width * height);
    const div = bitDepth === 16 ? 65535 : 255;
    const step = channels;
    for (let i = 0, p = 0; i < out.length; i++, p += step) out[i] = samples[p] / div;
    return out;
  }

  function rgba01(decoded) {
    const { width, height, channels, bitDepth, samples } = decoded;
    if (channels < 4) throw new Error('expected rgba');
    const div = bitDepth === 16 ? 65535 : 255;
    const rgb = new Float64Array(width * height * 3);
    const a = new Float64Array(width * height);
    for (let i = 0, p = 0; i < width * height; i++, p += channels) {
      rgb[i * 3] = samples[p] / div;
      rgb[i * 3 + 1] = samples[p + 1] / div;
      rgb[i * 3 + 2] = samples[p + 2] / div;
      a[i] = samples[p + 3] / div;
    }
    return { rgb, a };
  }

  function mask01(decoded) {
    const { samples, channels, bitDepth } = decoded;
    const out = new Uint8Array(decoded.width * decoded.height);
    const step = channels;
    const limit = bitDepth === 16 ? 32767 : 127;
    for (let i = 0, p = 0; i < out.length; i++, p += step) out[i] = samples[p] > limit ? 1 : 0;
    return out;
  }

  /** OpenCV getGaussianKernel + BORDER_REFLECT_101, float32 convolution, ksize from sigma on CV_32F. */
  function gaussianBlur(src, w, h, sigma) {
    const ksize = (Math.round(sigma * 8 + 1) | 1);
    const kernel = new Float64Array(ksize);
    const center = (ksize - 1) * 0.5;
    const scale2 = -0.5 / (sigma * sigma);
    let sum = 0;
    for (let i = 0; i < ksize; i++) {
      const x = i - center;
      kernel[i] = Math.exp(scale2 * x * x);
      sum += kernel[i];
    }
    for (let i = 0; i < ksize; i++) kernel[i] = Math.fround(kernel[i] / sum);
    const tmp = new Float32Array(w * h);
    const out = new Float32Array(w * h);
    const rad = (ksize - 1) >> 1;
    const atX = (x) => {
      let p = x;
      while (p < 0 || p >= w) p = p < 0 ? -p - 1 : (w * 2 - p - 2);
      return p;
    };
    const atY = (y) => {
      let p = y;
      while (p < 0 || p >= h) p = p < 0 ? -p - 1 : (h * 2 - p - 2);
      return p;
    };
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let k = 0; k < ksize; k++) acc = Math.fround(src[row + atX(x + k - rad)] * kernel[k] + acc);
        tmp[row + x] = acc;
      }
    }
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        let acc = 0;
        for (let k = 0; k < ksize; k++) acc = Math.fround(tmp[atY(y + k - rad) * w + x] * kernel[k] + acc);
        out[y * w + x] = acc;
      }
    }
    return out;
  }

  function coatfx(S, detail, blurredLog) {
    if (!detail) return S;
    const out = new Float64Array(S.length);
    const kDark = detail.k_dark == null ? 1 : detail.k_dark;
    const kLight = detail.k_light == null ? 1 : detail.k_light;
    // The shared shading is neutral, so one blurred log plane is every channel.
    const plane = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const v = S[i * 3 + 1];
      plane[i] = Math.fround(Math.log(v < 1e-4 ? 1e-4 : v));
    }
    const lo = blurredLog || gaussianBlur(plane, W, H, detail.sigma);
    for (let c = 0; c < 3; c++) {
      for (let i = 0; i < N; i++) {
        const src = c === 1 ? plane[i] : Math.fround(Math.log(S[i * 3 + c] < 1e-4 ? 1e-4 : S[i * 3 + c]));
        const d = Math.fround(src - lo[i]);
        const scale = d < 0 ? Math.fround(kDark) : Math.fround(kLight);
        const mixed = Math.fround(lo[i] + Math.fround(d * scale));
        out[i * 3 + c] = Math.fround(Math.exp(mixed));
      }
    }
    return out;
  }

  /** Euclidean distance to the nearest pixel where ink > 0.5, exact inside the radius that ink_clear uses. */
  function distanceToInk(ink, px1) {
    const rad = Math.ceil(px1) + 1;
    const out = new Float64Array(N);
    const far = px1 + 1;
    for (let y = 0; y < H; y++) {
      const y0 = Math.max(0, y - rad);
      const y1 = Math.min(H - 1, y + rad);
      for (let x = 0; x < W; x++) {
        const x0 = Math.max(0, x - rad);
        const x1 = Math.min(W - 1, x + rad);
        let best = far * far;
        for (let yy = y0; yy <= y1; yy++) {
          const row = yy * W;
          const dy = yy - y;
          for (let xx = x0; xx <= x1; xx++) {
            if (ink[row + xx] <= 0.5) continue;
            const dx = xx - x;
            const d2 = dx * dx + dy * dy;
            if (d2 < best) best = d2;
          }
        }
        out[y * W + x] = best >= far * far ? far : Math.sqrt(best);
      }
    }
    return out;
  }

  function npRound255(v) {
    if (v <= 0) return 0;
    if (v >= 1) return 255;
    const x = v * 255;
    const f = Math.floor(x);
    const frac = x - f;
    let r;
    if (frac > 0.5) r = f + 1;
    else if (frac < 0.5) r = f;
    else r = (f & 1) ? f + 1 : f;
    return r > 255 ? 255 : r;
  }

  /**
   * files: { body, shading, toe, mouthAa, mouth, nose, claws, sabers, lineart, eyes, stripe, tip }
   * each value is PNG bytes. stripe settings for one coat. coat name.
   * Returns Uint8Array RGBA length W*H*4.
   */
  async function renderCoat(coat, cfg, stripe, files) {
    const decoded = {};
    for (const key of ['body', 'shading', 'toe', 'mouthAa', 'mouth', 'nose', 'claws', 'sabers', 'lineart', 'eyes', 'stripe', 'tip']) {
      if (!files[key]) continue;
      decoded[key] = await decodePng(files[key], files.inflate ? { inflate: files.inflate } : undefined);
    }
    const body = mask01(decoded.body);
    const shade = rgba01(decoded.shading);
    const S0 = new Float64Array(N * 3);
    const sa = shade.a;
    for (let i = 0; i < N; i++) {
      S0[i * 3] = shade.rgb[i * 3] * 2;
      S0[i * 3 + 1] = shade.rgb[i * 3 + 1] * 2;
      S0[i * 3 + 2] = shade.rgb[i * 3 + 2] * 2;
    }
    const toe = gray01(decoded.toe);
    const fillHex = hx(cfg.coats[coat]);
    const c = new Float64Array(N * 3);
    for (let i = 0; i < N; i++) {
      let r = fillHex[0]; let g = fillHex[1]; let b = fillHex[2];
      if (cfg.toe[coat]) {
        const tw = toe[i];
        const toeHex = hx(cfg.toe[coat]);
        r = r * (1 - tw) + toeHex[0] * tw;
        g = g * (1 - tw) + toeHex[1] * tw;
        b = b * (1 - tw) + toeHex[2] * tw;
      }
      c[i * 3] = r; c[i * 3 + 1] = g; c[i * 3 + 2] = b;
    }
    const stripePng = rgba01(decoded.stripe);
    const tipPng = decoded.tip ? rgba01(decoded.tip) : null;
    const col = hx(stripe.colour);
    const tipCol = stripe.tip_colour ? hx(stripe.tip_colour) : null;
    const strength = stripe.strength;
    const tipStrength = stripe.tip_strength == null ? strength : stripe.tip_strength;
    const aStripe = new Float64Array(N);
    const colR = new Float64Array(N);
    const colG = new Float64Array(N);
    const colB = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const saA = stripePng.a[i];
      const t = tipPng ? tipPng.a[i] : 0;
      let cr = col[0]; let cg = col[1]; let cb = col[2];
      let av = saA * strength;
      if (tipCol) {
        cr = cr * (1 - t) + tipCol[0] * t;
        cg = cg * (1 - t) + tipCol[1] * t;
        cb = cb * (1 - t) + tipCol[2] * t;
        av = saA * (strength * (1 - t) + tipStrength * t);
      }
      av *= body[i];
      colR[i] = cr; colG[i] = cg; colB[i] = cb;
      aStripe[i] = av;
    }
    if (stripe.ink_clear) {
      const line = rgba01(decoded.lineart);
      const ic = stripe.ink_clear;
      const dist = distanceToInk(line.a, ic.px1);
      const tipA = tipPng ? tipPng.a : null;
      for (let i = 0; i < N; i++) {
        let u = (dist[i] - ic.px0) / (ic.px1 - ic.px0);
        if (u < 0) u = 0; else if (u > 1) u = 1;
        u = u * u * (3 - 2 * u);
        let am = ic.amount;
        if (ic.tip_amount != null && tipA) am = ic.amount * (1 - tipA[i]) + ic.tip_amount * tipA[i];
        aStripe[i] *= (1 - am * (1 - u));
      }
    }
    for (let i = 0; i < N; i++) {
      const av = aStripe[i];
      c[i * 3] = c[i * 3] * (1 - av) + colR[i] * av;
      c[i * 3 + 1] = c[i * 3 + 1] * (1 - av) + colG[i] * av;
      c[i * 3 + 2] = c[i * 3 + 2] * (1 - av) + colB[i] * av;
    }
    let S;
    // Pale's log-space blur is OpenCV's float32 Gaussian. A JS sum is a few ulps off and
    // flips the 8-bit round. pale_detail_s.f32 is that plane, made from this shading.png.
    if (files.detailS) {
      const raw = files.detailS instanceof Uint8Array ? files.detailS : new Uint8Array(files.detailS);
      const aligned = (raw.byteOffset % 4) === 0 ? raw : raw.slice();
      const plane = new Float32Array(aligned.buffer, aligned.byteOffset, N);
      S = new Float64Array(N * 3);
      for (let i = 0; i < N; i++) {
        const v = plane[i];
        S[i * 3] = v; S[i * 3 + 1] = v; S[i * 3 + 2] = v;
      }
    } else {
      const detailBlur = files.detailBlur ? new Float32Array(files.detailBlur.buffer, files.detailBlur.byteOffset, N) : null;
      S = coatfx(S0, cfg.detail[coat], detailBlur);
    }
    if (cfg.gain[coat] != null) {
      const g = cfg.gain[coat];
      for (let i = 0; i < N; i++) if (body[i]) {
        for (let k = 0; k < 3; k++) {
          let v = c[i * 3 + k] * g;
          if (v < 0) v = 0; else if (v > 1) v = 1;
          c[i * 3 + k] = v;
        }
      }
    }
    let kBase = cfg.strength[coat] == null ? 1 : cfg.strength[coat];
    const kMap = kBase === 1 ? null : new Float64Array(N);
    if (kMap) for (let i = 0; i < N; i++) kMap[i] = 1 + (kBase - 1) * (1 - toe[i]);
    const tint = cfg.tint[coat];
    const Sx = new Float64Array(N * 3);
    if (tint) {
      for (let i = 0; i < N; i++) {
        const tw = toe[i];
        const k = kMap ? kMap[i] : 1;
        let gch = S[i * 3 + 1];
        if (gch < 1e-6) gch = 1e-6; else if (gch > 1) gch = 1;
        for (let ch = 0; ch < 3; ch++) {
          const tn = 1 + (tint[ch] - 1) * (1 - tw);
          const src = S[i * 3 + ch];
          Sx[i * 3 + ch] = src < 1 ? Math.pow(gch, k * tn) : src;
        }
      }
    } else {
      for (let i = 0; i < N; i++) {
        const k = kMap ? kMap[i] : 1;
        for (let ch = 0; ch < 3; ch++) {
          const src = S[i * 3 + ch];
          let base = src;
          if (base < 1e-6) base = 1e-6; else if (base > 1) base = 1;
          Sx[i * 3 + ch] = src < 1 ? Math.pow(base, k) : src;
        }
      }
    }
    if (cfg.hi[coat] != null) {
      const hmul = cfg.hi[coat];
      for (let i = 0; i < N; i++) for (let ch = 0; ch < 3; ch++) {
        const src = S[i * 3 + ch];
        if (src > 1) Sx[i * 3 + ch] = 1 + (src - 1) * hmul;
      }
    }
    if (cfg.floor[coat] != null) {
      const f = cfg.floor[coat];
      const t = 1.4 * f;
      const p = t / (t - f);
      for (let i = 0; i < N * 3; i++) if (Sx[i] < t) {
        let u = Sx[i] / t;
        if (u < 0) u = 0; else if (u > 1) u = 1;
        Sx[i] = f + (t - f) * Math.pow(u, p);
      }
    }
    for (let i = 0; i < N; i++) if (sa[i] > 0.5) {
      for (let ch = 0; ch < 3; ch++) {
        const sx = Sx[i * 3 + ch];
        const cv = c[i * 3 + ch];
        c[i * 3 + ch] = sx <= 1 ? cv * sx : 1 - (1 - cv) * (2 - sx);
      }
    }
    if (files.mouthAa) {
      const aa = rgba01(decoded.mouthAa);
      for (let i = 0; i < N; i++) if (aa.a[i] > 0 && body[i]) {
        c[i * 3] *= aa.rgb[i * 3];
        c[i * 3 + 1] *= aa.rgb[i * 3 + 1];
        c[i * 3 + 2] *= aa.rgb[i * 3 + 2];
      }
    }
    const rgb = new Float64Array(N * 3);
    const alpha = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      if (!body[i]) continue;
      rgb[i * 3] = c[i * 3];
      rgb[i * 3 + 1] = c[i * 3 + 1];
      rgb[i * 3 + 2] = c[i * 3 + 2];
      alpha[i] = 1;
    }
    function over(decodedLayer) {
      const img = rgba01(decodedLayer);
      for (let i = 0; i < N; i++) {
        const a = img.a[i];
        if (a <= 0) continue;
        const da = alpha[i];
        const oa = a + da * (1 - a);
        const inv = da * (1 - a);
        for (let ch = 0; ch < 3; ch++) {
          rgb[i * 3 + ch] = (img.rgb[i * 3 + ch] * a + rgb[i * 3 + ch] * inv) / (oa < 1e-9 ? 1e-9 : oa);
        }
        alpha[i] = oa;
      }
    }
    over(decoded.mouth);
    over(decoded.nose);
    over(decoded.claws);
    over(decoded.sabers);
    over(decoded.lineart);
    over(decoded.eyes);
    const out = new Uint8Array(N * 4);
    for (let i = 0; i < N; i++) {
      let r = rgb[i * 3]; let g = rgb[i * 3 + 1]; let b = rgb[i * 3 + 2]; let al = alpha[i];
      if (r < 0) r = 0; else if (r > 1) r = 1;
      if (g < 0) g = 0; else if (g > 1) g = 1;
      if (b < 0) b = 0; else if (b > 1) b = 1;
      if (al < 0) al = 0; else if (al > 1) al = 1;
      out[i * 4] = npRound255(r);
      out[i * 4 + 1] = npRound255(g);
      out[i * 4 + 2] = npRound255(b);
      out[i * 4 + 3] = npRound255(al);
    }
    return out;
  }

  function phen(pair, order) {
    const p = Array.isArray(pair) ? pair : [pair, pair];
    for (const a of order) if (p.includes(a)) return a;
    return p[0];
  }

  // Rendering only. The saved allele stays faintstripe (§17a.2 / §17c.2). Add barred, spotted, or rosette here later.
  const PAINTED_MARKINGS = ['faintstripe'];

  /** Game genes → painted coat name, or null when this marking still uses the old stack. */
  function tigerCoatName(genes) {
    const L = (genes && genes.loci) || {};
    const marking = phen(L.marking || ['plain', 'plain'], ['spotted', 'rosette', 'barred', 'faintstripe', 'plain']);
    if (!PAINTED_MARKINGS.includes(marking)) return null;
    const pair = L.coat || ['tawny', 'tawny'];
    const coatP = pair.includes('melan') && pair.includes('leuc') ? 'ash' : phen(pair, ['tawny', 'russet', 'sandy', 'greydun', 'melan', 'leuc']);
    return COAT_OF[coatP] || null;
  }

  return { W, H, decodePng, mergeCoat, renderCoat, tigerCoatName, PAINTED_MARKINGS, hx, DEFAULTS, COAT_OF, gaussianBlur };
});
