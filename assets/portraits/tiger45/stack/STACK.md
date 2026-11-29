# tiger45 painted coat stack — frozen spec for the live compositor

Frozen: 2026-11-29, Asia/Jerusalem (UTC+2).

This folder is the painted coat stack that produced the approved r4.5
`tiger45/out/{sex}-{coat}-tiger45.png` renders (tracker-r45). Flint should
port this math to the live Electron compositor so in-game tiger coats match
those renders (eyes / sabers / claws off for the pass bar; this freeze
includes those layers because the reference PNGs have them on).

Source (untouched): `/workspace/qa/layered-v2/scratch95/` (`r95.py`,
`coatcfg.py`, `coatfx.py`, `coat_settings.json`, `stack/{male,female}/`).
Already-frozen r4.5 stripes stay next to this folder, not inside it:
`../layers/{sex}/stripes_tiger45.png` (+ `_tip`, `_mane`) and
`../stripe_settings.json`.

Render from this freeze only (no scratch95 paths):

```
cd /workspace/qa/art-gate/tiger45/stack
OUTDIR=/tmp/tiger45-stack-verify python3 render_r45.py
```

Or per sex: `SEX=male STRIPES=tiger45 OUTDIR=/tmp/out python3 r95.py tan pale black brown gray sandy`

`compose.py` binds `SEX` at import time, so use a fresh process per sex
(same as `tiger45/run_all.sh`).

## Path patches in this copy

Art files are byte-identical to scratch95. Only path constants in the copied
scripts were changed, so the tree is self-contained under `tiger45/`:

1. `male/compose.py` and `female/compose.py` (the two files are otherwise
   identical): `coatcfg.py` is imported from this folder's parent (`stack/`),
   not two levels up (`scratch95/`).
2. `r95.py`:
   - `H` / `STACK` = this folder (`tiger45/stack/`), not `scratch95/`.
   - `GD` = `stack/{sex}/` (was `scratch95/stack/{sex}/`).
   - When `STRIPES` is set, `SDIR` = `../layers/{sex}/` and `SCFG` =
     `../stripe_settings.json` (the already-frozen r4.5 set).
   - `ink_clear` reads `stack/{sex}/layers/lineart.png` (was
     `scratch95/stack/{sex}/layers/lineart.png`).
   - `__main__` mkdir's `OUTDIR` when it is set, so a verify run does not
     create `stack/out/`.

`coatcfg.py`, `coatfx.py`, `coat_settings.json`, and `{male,female}/cfg.py`
are unpatched byte copies. `cfg.py` is imported by `compose.py` but is not
used inside `compose()`; it is included so the module still loads.

EYE / EYESET / SABER / AGE hooks in `r95.py` are inert in this freeze
(those assets were not copied). Tiger45 approved settings are `EYE=r4`,
`STRIPES=tiger45`, no SABER/AGE.

## Canvas

All layers are 1152 × 864, row-major (H, W) = (864, 1152). Origin top-left.

## Files the tiger45 render actually reads

Per sex, shared across all six coats unless noted:

| File | Used? | Role |
|---|---|---|
| `{sex}/layers/masks/body.png` | yes | body mask, `> 127` → bool. Mode L. |
| `{sex}/layers/shading.png` | yes | 16-bit RGBA PNG, **must** be decoded as uint16. Neutral (R=G=B). Alpha 0 or 65535. |
| `{sex}/layers/toe_weight.png` | yes | Mode L. Pale toe fill; tapers SH_STRENGTH and SH_TINT on pale/black. |
| `{sex}/layers/mouth_aa.png` | yes | RGBA. Multiply on the shaded coat, body pixels only, where A > 0. |
| `{sex}/layers/mouth.png` | yes | UNDER feature, src-over |
| `{sex}/layers/nose.png` | yes | UNDER feature, src-over |
| `{sex}/layers/claws.png` | yes | UNDER feature, src-over |
| `{sex}/layers/sabers_teeth.png` | yes | UNDER feature, src-over |
| `{sex}/layers/lineart.png` | yes | src-over after UNDER; also EDT source for Black `ink_clear` |
| `{sex}/layers/eyes.png` | yes | OVER feature, src-over after lineart |
| `../layers/{sex}/stripes_tiger45.png` | yes | stripe alpha (A/255) |
| `../layers/{sex}/stripes_tiger45_tip.png` | yes | tip weight; every r4.5 coat has `tip_colour` |
| `../layers/{sex}/stripes_tiger45_mane.png` | no (r4.5) | only if a coat has `mane_strength` (dropped in r4.3; file still exists) |
| `../stripe_settings.json` | yes | per-coat stripe colour / strength / tip / ink_clear |
| `coat_settings.json` | yes | per-coat fill and shading overrides (`coatcfg` at import, `coatfx` per coat) |

Not read during a tiger45 render (`write_fill=False`, `CORE_HI` empty after
coatcfg), but frozen with the stack:

- `{sex}/layers/coat_fill_{tan,pale,brown,gray,sandy,black}.png` — preview of
  the flat fill (Pale includes the toe blend; Black is already `#32343A`).
  Live compose rebuilds the fill from the hex + `toe_weight`; it does not
  load these PNGs.
- `{sex}/layers/highlight.png` — only if `CORE_HI` is set; it is not.
- `{sex}/layers/_shading_float.npy` — float32 (864, 1152), range ≈ 0.26–1.26.
  **Not used.** `compose.shading()` reads `shading.png` via OpenCV. The npy
  does not match the PNG; do not port from it.
- `{sex}/layers/build_info.json` — build metadata, not loaded.
- `{sex}/layers/masks/{claws,eye_far,eye_near,mouth,nose,sabers}.png` — not
  loaded; feature colour/alpha lives in the named layers above.
- `{sex}/src/` and `__pycache__` were not copied.

## Effective per-coat values (after `coatcfg.apply`)

`compose.py` has hardcoded defaults, then line 93 (patched) runs
`coatcfg.apply`, which overwrites from `coat_settings.json`. **Use the
values after apply**, not the defaults in `compose.py`.

Quoted defaults in `compose.py`:

```
COATS = {'tan': '#C2945E', 'gray': '#A39A88', 'brown': '#B0623A', 'black': '#393532', 'sandy': '#D9BC8A', 'pale': '#EEE8DC'}
SH_STRENGTH = {'pale': 0.85, 'black': 1.6}
BASE_GAIN = {'black': 1.24}
CORE_HI = {}
SH_FLOOR = {'black': 0.40}
SH_HI = {'black': 0.0}
TOE_FILL = {'pale': '#F3F2EF'}
SH_TINT = {'tan': (0.85, 1.0, 1.2)}
```

Quoted `coat_settings.json` (the overrides):

```
"tan":    { "SH_TINT": [0.85, 1.0, 1.2] }
"pale":   { "DETAIL": { "sigma": 2.0, "k_dark": 0.55, "k_light": 1.0 } }
"black":  { "FILL": "#32343A", "BASE_GAIN": null, "CORE_HI": null,
            "SH_STRENGTH": 1.35, "SH_FLOOR": 0.5, "SH_HI": 0.35,
            "SH_TINT": [0.75, 1.0, 1.22] }
"sandy":  { "SH_TINT": [0.85, 1.0, 1.2] }
"brown":  { "SH_TINT": [0.92, 1.0, 1.12] }
"gray":   { }
```

Effective table (null = key removed; dash = unset, so the default in code
applies — 1.0 for SH_STRENGTH, no toe/tint/floor/hi/detail/gain):

| coat  | FILL     | TOE_FILL | SH_STRENGTH | BASE_GAIN | CORE_HI | SH_FLOOR | SH_HI | SH_TINT            | DETAIL                          |
|-------|----------|----------|-------------|-----------|---------|----------|-------|--------------------|---------------------------------|
| tan   | #C2945E  | —        | 1.0         | —         | —       | —        | —     | (0.85, 1.0, 1.2)   | —                               |
| pale  | #EEE8DC  | #F3F2EF  | 0.85        | —         | —       | —        | —     | —                  | sigma=2.0, k_dark=0.55, k_light=1.0 |
| brown | #B0623A  | —        | 1.0         | —         | —       | —        | —     | (0.92, 1.0, 1.12)  | —                               |
| gray  | #A39A88  | —        | 1.0         | —         | —       | —        | —     | —                  | —                               |
| sandy | #D9BC8A  | —        | 1.0         | —         | —       | —        | —     | (0.85, 1.0, 1.2)   | —                               |
| black | #32343A  | —        | 1.35        | removed   | removed | 0.5      | 0.35  | (0.75, 1.0, 1.22)  | —                               |

`hx` converts `#RRGGBB` to float RGB in 0–1:

```
hx = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255
```

Hex comes from `COATS` / `TOE_FILL` after coatcfg, and stripe colours come
from `stripe_settings.json` (below), not from the coat fill.

## Compose order, layer by layer

All colour math is in float64 (except `coatfx`, which is float32 in log
space, then cast back). There is **no gamma encode/decode**: PNG 8-bit
values are used as `v/255`, 16-bit shading as `v/65535`, and the result is
`clip` + `round` back to 8-bit. Treat the stored sRGB bytes as the working
space (same as the Python).

Helpers:

```
def ld(n): return np.array(Image.open(os.path.join(L, n + '.png'))).astype(np.float64) / 255
def body_mask(): return np.array(Image.open(os.path.join(L, 'masks', 'body.png'))) > 127
def over(dst, rgb, a):
    a = a[..., None]; da = dst[..., 3:4]; oa = a + da * (1 - a)
    return np.dstack([(rgb * a + dst[..., :3] * da * (1 - a)) / np.maximum(oa, 1e-9), oa])
```

`over` is Porter-Duff source-over (straight alpha, not premultiplied):

```
oa = a + da * (1 - a)
rgb_out = (rgb * a + dst.rgb * da * (1 - a)) / max(oa, 1e-9)
```

### 1. Coat fill (in memory; not the coat_fill_*.png files)

```
fill = hx(COATS[coat]) broadcast to (H, W, 3)
body = body_mask()                    # True on the cat
```

Pale only, lerp the shared `toe_weight.png` toward `#F3F2EF`:

```
tw = (toe_weight / 255)[..., None]    # (H, W, 1)
fill = fill * (1 - tw) + hx(TOE_FILL['pale']) * tw
```

### 1b. Stripes enter here, under the shading

`r95.use()` wraps `make_fill` when `STRIPES=tiger45`. After the fill above:

```
cs = stripe_settings['coats'][coat]   # else ['default']
a  = (stripe_alpha * cs['strength'] * body)[..., None]    # (H, W, 1)
col = hx(cs['colour'])
```

`stripe_alpha` is `stripes_tiger45.png` alpha / 255.

If `tip_colour` is present and `stripes_tiger45_tip.png` exists (true for
all six r4.5 coats):

```
t = (tip_png_alpha / 255)[..., None]
col = col * (1 - t) + hx(cs['tip_colour']) * t
a   = (stripe_alpha[..., None] * (cs['strength'] * (1 - t) + cs.get('tip_strength', cs['strength']) * t)) * body[..., None]
```

If `mane_strength` is present and `stripes_tiger45_mane.png` exists
(not used on any r4.5 coat):

```
w = (mane_png_alpha / 255)[..., None]
a = a * (1 - w) + (stripe_alpha * cs['mane_strength'] * body)[..., None] * w
```

If `ink_clear` is present (Black only in r4.5):

```
la = lineart.png alpha / 255
d  = scipy.ndimage.distance_transform_edt(la <= 0.5)   # Euclidean px distance to ink (alpha > 0.5)
u  = clip((d - px0) / (px1 - px0), 0, 1)
u  = u * u * (3 - 2 * u)                               # smoothstep
am = amount
# if tip_amount is also set (Black: 0.0):
am = amount * (1 - tip_alpha) + tip_amount * tip_alpha
a  = a * (1 - am * (1 - u))[..., None]
```

So at `d <= px0`, `u = 0` and stripe alpha is multiplied by `(1 - amount)`;
at `d >= px1`, `u = 1` and stripe alpha is unchanged. Between, Hermite
smoothstep. `distance_transform_edt` is Euclidean distance in pixel units
on the boolean `la <= 0.5` (no anisotropy).

Finally the stripe is composited onto the fill (still under shading):

```
fill' = fill * (1 - a) + col * a
```

### r4.5 `stripe_settings.json` values (every coat)

`default` (unused, every coat has its own entry): `colour #3A2818`, `strength 0.75`.

| coat  | colour  | strength | tip_colour | tip_strength | ink_clear |
|-------|---------|----------|------------|--------------|-----------|
| tan   | #3A2818 | 0.88     | #1E140C    | 0.92         | — |
| sandy | #5B4127 | 0.82     | #33241A    | 0.88         | — |
| brown | #2A170D | 0.84     | #150B06    | 0.90         | — |
| gray  | #2E2A26 | 0.88     | #1A1816    | 0.92         | — |
| pale  | #55483C | 0.85     | #3A3129    | 0.90         | — |
| black | #0C0C0C | 1.00     | #050505    | 0.95         | px0=3.5, px1=8.0, amount=0.70, tip_amount=0.0 |

No r4.5 coat has `mane_strength`.

### 2. Load the shared 16-bit shading layer

```
s = cv2.imread(layers/shading.png, cv2.IMREAD_UNCHANGED).astype(np.float64) / 65535
S, sa = s[..., 2::-1] * 2, s[..., 3]
```

OpenCV reads BGRA, so `s[..., 2::-1]` is RGB. Times 2 maps mid grey 0.5 →
1.0 (neutral). The file is 16-bit/channel RGBA, non-interlaced, 1152×864;
R=G=B (neutral). Alpha is 0 or 1 after the divide.

**Do not open this PNG with 8-bit decoders.** Pillow `Image.open` reduces
it to 8-bit RGBA (extrema 44–185) and will not match tracker-r45. A JS
port must decode 16-bit (or ship a float dump taken from the 16-bit PNG,
not from `_shading_float.npy`).

The comment in `compose.py` about a "warm-biased multiply" in the RGB
file is stale: the PNG is neutral. Warmth comes from `SH_TINT` below.

### 3. `coatfx.fx` — Pale only (DETAIL)

From `coatfx.py`, applied to `S` before the multiply/screen:

```
lS = log(clip(S, 1e-4, None)).astype(float32)
for each RGB channel:
    lo = cv2.GaussianBlur(lS[..., c], (0, 0), sigma)    # ksize (0,0) = sigma-driven
    d  = lS[..., c] - lo
    out[..., c] = lo + (d * k_dark if d < 0 else d * k_light)
return exp(out).astype(S.dtype)
```

Pale: `sigma=2.0`, `k_dark=0.55`, `k_light=1.0`. Other coats: identity.
This is OpenCV's Gaussian (separable, `sigma` in pixels). A JS port should
match `cv2.GaussianBlur` with `ksize=(0,0)` and that sigma, in log space,
float32, then `exp` back.

### 4. Optional base gain (none after coatcfg)

```
if coat in BASE_GAIN: c = where(body, clip(c * BASE_GAIN[coat], 0, 1), c)
```

Black's 1.24 was removed. Skip.

### 5. SH_STRENGTH on the multiply half, tapered by toe weight

```
k = SH_STRENGTH.get(coat, 1.0)
if k != 1.0:
    tw = (toe_weight / 255)[..., None]
    k = 1 + (k - 1) * (1 - tw)     # k → 1 on the toes
```

Applies to pale (0.85) and black (1.35).

### 6. Build Sx (per-pixel shading factor)

If `SH_TINT` is set (tan, sandy, brown, black):

```
Sg  = clip(S[..., 1:2], 1e-6, 1)          # GREEN channel only, (H,W,1)
_tn = array(SH_TINT[coat])                # (3,)
_tw = (toe_weight / 255)[..., None]
_tn = 1 + (_tn - 1) * (1 - _tw)           # tint → (1,1,1) on the toes
Sx  = where(S < 1, Sg ** (k * _tn), S)    # multiply half: power of G, per-channel exponent
```

Because the PNG is R=G=B, using G is the same as using any channel as the
value; the per-channel exponents then split RGB and create the warm
shadows.

Else (pale, gray):

```
Sx = where(S < 1, clip(S, 1e-6, 1) ** k, S)
```

If `SH_HI` is set (black: 0.35):

```
Sx = where(S > 1, 1 + (S - 1) * SH_HI[coat], Sx)
```

If `SH_FLOOR` is set (black: 0.5), a C1 soft knee:

```
f_ = 0.5
t_ = 1.4 * f_                  # 0.7
p_ = t_ / (t_ - f_)            # 0.7 / 0.2 = 3.5
Sx = where(Sx < t_, f_ + (t_ - f_) * clip(Sx / t_, 0, 1) ** p_, Sx)
```

Identity above `t_`; approaches `f_` as `Sx → 0`.

### 7. Apply shading to the (striped) fill

```
c = where((sa > 0.5)[..., None],
          where(Sx <= 1, c * Sx,                     # multiply
                      1 - (1 - c) * (2 - Sx)),       # screen toward white
          c)
```

- Only where shading alpha > 0.5 (binary in the file).
- `Sx <= 1`: multiply.
- `Sx > 1`: `1 - (1-c)*(2-Sx)`, i.e. screen with highlight amount `(Sx-1)`:
  `1 - (1-c)*(1 - (Sx-1))`.

### 8. `mouth_aa` multiply (coat stage, body pixels only)

```
if mouth_aa.png exists:          # it does, both sexes
    _a = mouth_aa / 255
    c = where((_a[..., 3] > 0)[..., None] & body[..., None], c * _a[..., :3], c)
```

This is a multiply of the already-shaded coat RGB by the layer's RGB, not
an over, and only where the layer's alpha > 0 and the body mask is set.

### 9. CORE_HI (skipped)

`CORE_HI` is empty. `highlight.png` is not read.

### 10. Premultiply body alpha, then feature overs

```
out = dstack([c, body.astype(float64)])
out[~body] = 0
UNDER = ['mouth', 'nose', 'claws', 'sabers_teeth']   # src-over, in that order
# then lineart src-over (ink colour comes from the layer RGB, not INK_DARK)
OVER  = ['eyes']                                     # src-over, above the lineart
return clip(out, 0, 1)
```

Lineart sits above mouth/nose/claws/sabers and below the eyes so the far
eye can be painted (near-eye ink is baked into the eyes layer).

### 11. Save

```
Image.fromarray(np.round(img * 255).astype(np.uint8), 'RGBA').save(path)
```

Clip to 0–1, multiply by 255, **round ties-to-even / standard numpy
round**, cast to uint8. Final alpha is the composed straight alpha
(body 0/1, then feature/lineart/eyes overs, so edges can be fractional).
Outside the body is 0 until a feature or lineart covers it.

## Which layers are per-coat vs shared

Shared per sex (same file for all six coats): body mask, shading.png,
toe_weight, mouth_aa, mouth, nose, claws, sabers_teeth, lineart, eyes,
highlight (unused), stripe alpha, stripe tip, stripe mane (unused in r4.5).

Per-coat (no painted per-coat PNG; parameters only):

- fill hex, optional toe fill (pale)
- stripe colour / strength / tip_colour / tip_strength / ink_clear
- SH_STRENGTH, SH_TINT, SH_HI, SH_FLOOR, DETAIL

`coat_fill_*.png` are per-coat previews, not inputs.

## Porting notes (numpy / OpenCV / SciPy)

1. **16-bit `shading.png`.** Must be decoded as uint16 / 65535, then `* 2`.
   An 8-bit decode will not match. R=G=B in the file.
2. **`_shading_float.npy` is not the shading source.** Do not use it.
3. **`scipy.ndimage.distance_transform_edt`** on Black only, for
   `ink_clear`. Euclidean distance in pixels to lineart alpha > 0.5.
   Then classic smoothstep `u*u*(3-2*u)`.
4. **`cv2.GaussianBlur(..., (0,0), sigma=2.0)`** on Pale only, in log
   space, float32, per channel. Matching this kernel matters for
   pixel-identical Pale.
5. **`np.round`** to 8-bit (banker's round at `x.5`) after `clip` to 0–1.
6. Working space is PNG-encoded values treated as linear; no sRGB
   transfer function is applied.
7. `write_fill=False` on the tiger45 path, so a render must not rewrite
   `coat_fill_*.png`.
8. SH_TINT uses the **green** channel as the multiply-half value, then
   raises it to a per-channel exponent tapered by `toe_weight`.
9. `body_mask` is `> 127` (not equal-to-255 only).
10. Do not reuse one JS module instance across sexes without reloading
    layer paths; the Python binds `L` at import.

## Layout of this folder

```
stack/
  STACK.md
  stack_r45_SHA256.txt
  r95.py              (path-patched)
  render_r45.py       (verify helper; one process per sex)
  coatcfg.py          (byte copy)
  coatfx.py           (byte copy)
  coat_settings.json  (byte copy)
  male/   compose.py (path-patched), cfg.py (byte copy), layers/
  female/ compose.py (path-patched), cfg.py (byte copy), layers/
```

Backup copy: `/cursor/stores/store-83844f61-0b23-4049-bdf8-bd08c70af88f/scratch95/tiger45/stack/`

## Verify (2026-11-29, Asia/Jerusalem)

Rendered all 12 coats from this freeze only:

```
cd /workspace/qa/art-gate/tiger45/stack
PYTHONPATH= PYTHONDONTWRITEBYTECODE=1 OUTDIR=/tmp/tiger45-stack-verify python3 render_r45.py
```

Diff vs `/workspace/qa/art-gate/tiger45/out/{sex}-{coat}-tiger45.png`:
max diff 0 on all 12, SHA-256 identical (byte-for-byte).

`/workspace/qa/art-gate/tracker-r45/` has no comparable full-size 1152×864
coat renders (`ig/` is 566×424 in-game size; the rest are crops and sheets),
so no full-size tracker diff was run.
