"""Frozen tiger45 painted-stack renderer. Copied from scratch95/r95.py.

scratch95/r95.py renders on the APPROVED r4 stack (stack/<sex>/).
Adds two optional, separate layers (they never modify a stack file):
  EYE=<colour>   eyes layer swapped for layers95/<sex>/eyes/eyes_<colour>.png (same alpha as the r4 eyes.png; recoloured iris only)
  STRIPES=tiger  layers95/<sex>/stripes/stripes_tiger.png composited in the COAT stage, i.e. UNDER the shading layer:
                 fill' = fill * (1 - a) + stripe_colour * a, a = stripe alpha x per-coat strength (stripe_settings.json); then the
                 approved shading multiplies/screens on top exactly as before, so fur and muscle shading reads through the stripes.
EYE unset / 'r4' and STRIPES unset -> byte-identical to the r4-approved renders.
usage: SEX=male|female EYE=gold STRIPES=tiger python3 r95.py tan pale ...  -> out/<sex>-<coat>[-eye_<c>][-tiger].png

Path patches vs the scratch95 original (path constants only; compose math is unchanged):
  - This file lives in tiger45/stack/, not scratch95/.
  - Painted layers / compose.py are at stack/{sex}/ (not scratch95/stack/{sex}/).
  - r4.5 stripe layers and stripe_settings.json are the already-frozen siblings
    ../layers/{sex}/ and ../stripe_settings.json (not scratch95/tiger45/...).
  - No scratch95 paths. EYE != r4, EYESET, SABER and AGE are not part of this freeze
    (those assets were not copied).
"""
import os, sys, json, importlib, numpy as np
from PIL import Image
# PATCH: original H was scratch95/ (the parent of stack/). This file lives in tiger45/stack/.
STACK = os.path.dirname(os.path.abspath(__file__))
T45 = os.path.dirname(STACK)
H = STACK
SEX = os.environ.get('SEX', 'male')
EYE = os.environ.get('EYE', 'r4'); STRIPES = os.environ.get('STRIPES', '')
EYESET = os.environ.get('EYESET', '')   # '' -> layers95/<sex>/eyes (r1 colours);  'eyes2' -> eyes2/layers/<sex> (adjusted), tag -eye2_<c>
# PATCH: original GD = os.path.join(H, 'stack', SEX)
GD = os.path.join(STACK, SEX); L95 = os.path.join(H, 'layers95', SEX)
sys.path.insert(0, GD); sys.path.insert(0, H)
import compose as C
def tag(coat): return f'{SEX}-{coat}' + (f'-{"eye2" if EYESET else "eye"}_{EYE}' if EYE != 'r4' else '') + (f'-{STRIPES}' if STRIPES else '')
# eyesaber1: SABER=<preset> (eyesaber1/saber_presets.json) and AGE=<0..1> (elder stain) recolour the sabers_teeth layer (inert when unset);
#            OUTDIR=<dir> writes the renders there instead of out/. EYESET=eyesaber1 -> 13 eye colours (12 eyes2 + copper).
SABER = os.environ.get('SABER', ''); AGE = os.environ.get('AGE', ''); OUTDIR = os.environ.get('OUTDIR', '')
if SABER or AGE:
    _tag0 = tag
    def tag(coat, _t=_tag0): return _t(coat) + f'-saber_{SABER or "ivory"}-age{float(AGE or 0):g}'
def outpath(coat): return os.path.join(OUTDIR or os.path.join(H, 'out'), tag(coat) + '.png')
# PATCH: original SDIR/SCFG resolved under H (scratch95/) as H/STRIPES/layers/SEX and
#        H/STRIPES/stripe_settings.json when STRIPES is a directory (e.g. tiger45).
#        Use the already-frozen r4.5 set next to this folder.
if STRIPES:
    SDIR = os.path.join(T45, 'layers', SEX)
    SCFG = os.path.join(T45, 'stripe_settings.json')
else:
    SDIR = os.path.join(L95, 'stripes')
    SCFG = os.path.join(H, 'stripe_settings.json')
def stripe_alpha():
    return np.array(Image.open(os.path.join(SDIR, f'stripes_{STRIPES}.png'))).astype(np.float64)[..., 3] / 255
def use(coat):
    importlib.reload(C)
    if EYE != 'r4':
        _ld = C.ld; ep = os.path.join(H, EYESET, 'layers', SEX, f'eyes_{EYE}.png') if EYESET else os.path.join(L95, 'eyes', f'eyes_{EYE}.png')
        C.ld = lambda n, _ld=_ld: (np.array(Image.open(ep)).astype(np.float64) / 255) if n == 'eyes' else _ld(n)
    if SABER or AGE:
        sys.path.insert(0, os.path.join(H, 'eyesaber1')); import saber_tint as _ST
        _ld2 = C.ld; C.ld = lambda n, _ld2=_ld2: _ST.apply(_ld2(n), SEX, SABER or None, float(AGE or 0)) if n == 'sabers_teeth' else _ld2(n)
    if STRIPES:
        _mf = C.make_fill; st = json.load(open(SCFG))
        def make_fill(name, write=True, _mf=_mf):
            fill, body = _mf(name, write); cs = st['coats'].get(name, st['default'])
            a = (stripe_alpha() * cs['strength'] * body)[..., None]; col = C.hx(cs['colour'])
            # r3c.2 options (only when the key is in the coat's settings; every other set / coat renders exactly as before):
            #  tip_colour / tip_strength: the tail tip (stripes_<set>_tip.png alpha = tip weight) blends to its own darker colour + strength
            #  ink_clear {px0, px1, amount}: stripe alpha eased off near ink (distance to lineart alpha > .5: full stripe beyond px1,
            #            (1 - amount) at <= px0) so the stripes never sit right against the lines (lineart legibility on dark coats)
            if 'tip_colour' in cs and os.path.exists(os.path.join(SDIR, f'stripes_{STRIPES}_tip.png')):
                t = (np.array(Image.open(os.path.join(SDIR, f'stripes_{STRIPES}_tip.png'))).astype(np.float64)[..., 3] / 255)[..., None]
                col = np.asarray(col, np.float64) * (1 - t) + np.asarray(C.hx(cs['tip_colour']), np.float64) * t
                a = (stripe_alpha()[..., None] * (cs['strength'] * (1 - t) + cs.get('tip_strength', cs['strength']) * t)) * body[..., None]
            if 'mane_strength' in cs and os.path.exists(os.path.join(SDIR, f'stripes_{STRIPES}_mane.png')):
                w_ = (np.array(Image.open(os.path.join(SDIR, f'stripes_{STRIPES}_mane.png'))).astype(np.float64)[..., 3] / 255)[..., None]
                a = a * (1 - w_) + (stripe_alpha() * cs['mane_strength'] * body)[..., None] * w_
            if 'ink_clear' in cs:
                from scipy import ndimage as _nd
                ic = cs['ink_clear']
                # PATCH: original path was os.path.join(H, 'stack', SEX, 'layers', 'lineart.png')
                la_ = np.array(Image.open(os.path.join(STACK, SEX, 'layers', 'lineart.png'))).astype(np.float64)[..., 3] / 255
                d_ = _nd.distance_transform_edt(la_ <= 0.5); u_ = np.clip((d_ - ic['px0']) / (ic['px1'] - ic['px0']), 0, 1); u_ = u_ * u_ * (3 - 2 * u_)
                am_ = ic['amount']
                if 'tip_amount' in ic and os.path.exists(os.path.join(SDIR, f'stripes_{STRIPES}_tip.png')):   # the tail tip keeps its dark fill between the fur-tip strokes
                    tt_ = np.array(Image.open(os.path.join(SDIR, f'stripes_{STRIPES}_tip.png'))).astype(np.float64)[..., 3] / 255; am_ = ic['amount'] * (1 - tt_) + ic['tip_amount'] * tt_
                a = a * (1 - am_ * (1 - u_))[..., None]
            return fill * (1 - a) + col * a, body
        C.make_fill = make_fill
    return C
if __name__ == '__main__':
    os.makedirs(os.path.join(H, 'out') if not OUTDIR else OUTDIR, exist_ok=True)
    for coat in (sys.argv[1:] or ['tan']):
        use(coat); C.save(C.compose(coat, write_fill=False), outpath(coat)); print(outpath(coat))
