#!/usr/bin/env python3
"""Stack the fixed layers. Later coats swap ONLY the flat fill colour; every other layer is shared and unchanged.
Stack (bottom -> top):
  1 coat_fill   flat colour, alpha = body mask (writes layers/coat_fill_<name>.png)
  2 shading     ONE shared 16-bit value layer (form + muscle grooves + fur texture): S<1 multiply, S>1 screen toward white
  3 mouth (opaque lip/gum)  4 nose  5 claws  6 sabers_teeth   (own colour, own mask, normal blend)
  7 lineart     fixed master lineart, one ink colour for every coat
  8 eyes        own mask; above the lineart so the far eye can be painted (near-eye ink is baked into it)
v2.4: pure black ink (#000) everywhere; shading layer is RGB with a slight warm bias in its multiply half (one shared layer);
black coat #393532 (was #45413E).
usage: python3 compose.py tan|pale|black|#RRGGBB [out.png]
"""
import os, sys, numpy as np, cv2
from PIL import Image
H = os.path.dirname(os.path.abspath(__file__)); L = os.path.join(H, 'layers'); sys.path.insert(0, H)
import cfg
# v2.9 full coat set. Tan/Pale/Black = the approved layered-v2 values; Gray/Brown/Sandy = the game's own creator coat tints
# (release v0.1.9 compositor.js TINTS.coat: greydun #A39A88, russet #B0623A, sandy #D9BC8A; creator.js maps gray->greydun etc.)
COATS = {'tan': '#C2945E', 'gray': '#A39A88', 'brown': '#B0623A', 'black': '#393532', 'sandy': '#D9BC8A', 'pale': '#EEE8DC'}
ORDER = ['tan', 'gray', 'brown', 'black', 'sandy', 'pale']
# per-coat shading strength on the ONE shared shading layer: multiply half S -> S ** k (k > 1 deepens); screen half unchanged
SH_STRENGTH = {'pale': 0.85, 'black': 1.6}   # scratch90 SANDBOX
# v3.2 per-coat base lift (multiplies the fill on the body before shading): Black's mid-tone lifted so the shadow steps read
BASE_GAIN = {'black': 1.24}
# v3.2 small warm core highlight from the shared layers/highlight.png: (amount, per-channel tint) - Black only
CORE_HI = {}   # scratch90 SANDBOX: old shared highlight.png sat in the wrong places for the lifted layer
# v3.2 per-coat multiply floor (soft knee): the darkest fur-texture crevices on Black never crush below ~L* 9
SH_FLOOR = {'black': 0.40}   # scratch90 SANDBOX
# per-coat highlight strength on the screen half (S > 1 -> 1 + (S - 1) * h): Black's lit planes stay black fur, not grey
SH_HI = {'black': 0.0}                                     # v3.2: no grey screen sheen on Black at all
# per-coat toe fill: blended in by the shared toe weight (paw ramp) - Pale toes neutral off-white instead of cream
TOE_FILL = {'pale': '#F3F2EF'}
# Pale: deepened shadows stay near-neutral (a hint warm), so they read as shade on white fur, not brown dirt
SH_TINT = {'tan': (0.85, 1.0, 1.2)}   # scratch90 SANDBOX: candidate lifted layer settings (coat_settings.json)                                             # scratch40 r3 (Director, 2026-11-26): Pale peach tint OFF - rosy Pale shadows; was {'pale': (0.62, 1.0, 1.14)}
INK_DARK = '#000000'
UNDER = ['mouth', 'nose', 'claws', 'sabers_teeth']; OVER = ['eyes']
hx = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255
def ld(n): return np.array(Image.open(os.path.join(L, n + '.png'))).astype(np.float64) / 255
def body_mask(): return np.array(Image.open(os.path.join(L, 'masks', 'body.png'))) > 127
def shading():
    s = cv2.imread(os.path.join(L, 'shading.png'), cv2.IMREAD_UNCHANGED).astype(np.float64) / 65535
    return s[..., 2::-1] * 2, s[..., 3]                    # v2.4: RGB shading (warm-biased multiply), cv2 reads BGRA
def ink_for(fill): return hx(INK_DARK)
def over(dst, rgb, a):
    a = a[..., None]; da = dst[..., 3:4]; oa = a + da * (1 - a)
    return np.dstack([(rgb * a + dst[..., :3] * da * (1 - a)) / np.maximum(oa, 1e-9), oa])
def make_fill(name_or_hex, write=True):
    fill = hx(COATS.get(name_or_hex, name_or_hex)); body = body_mask()
    fill = np.broadcast_to(fill, body.shape + (3,)).copy()
    if name_or_hex in TOE_FILL:
        tw = (np.array(Image.open(os.path.join(L, 'toe_weight.png'))).astype(np.float64) / 255)[..., None]
        fill = fill * (1 - tw) + hx(TOE_FILL[name_or_hex]) * tw
    if write:
        Image.fromarray(np.dstack([np.round(fill * 255), body * 255]).astype(np.uint8), 'RGBA') \
            .save(os.path.join(L, f'coat_fill_{name_or_hex.lstrip("#")}.png'))
    return fill, body
def compose(coat='tan', features=True, lines=True, write_fill=False):
    fill, body = make_fill(coat, write_fill); S, sa = shading()
    from coatfx import fx as _fx; S = _fx(S, coat)   # scratch90 SANDBOX r2: per-coat fine-detail strength (coat_settings.json DETAIL)
    c = fill.copy()
    if coat in BASE_GAIN: c = np.where(body[..., None], np.clip(c * BASE_GAIN[coat], 0, 1), c)
    k = SH_STRENGTH.get(coat, 1.0)
    if k != 1.0:                                           # strength tapers back to 1 on the toes (toe weight) so toes stay clean
        tw = np.array(Image.open(os.path.join(L, 'toe_weight.png'))).astype(np.float64)[..., None] / 255
        k = 1 + (k - 1) * (1 - tw)
    if coat in SH_TINT:                                    # per-coat warmth of the deepened shadows: from the neutral channel (G)
        Sg = np.clip(S[..., 1:2], 1e-6, 1); _tn = np.array(SH_TINT[coat])
        _tw = (np.array(Image.open(os.path.join(L, 'toe_weight.png'))).astype(np.float64) / 255)[..., None]
        _tn = 1 + (_tn - 1) * (1 - _tw)                     # v3.1: toes stay neutral (warm tint tapers off on the toes)
        Sx = np.where(S < 1, Sg ** (k * _tn), S)
    else:
        Sx = np.where(S < 1, np.clip(S, 1e-6, 1) ** k, S)
    if coat in SH_HI: Sx = np.where(S > 1, 1 + (S - 1) * SH_HI[coat], Sx)
    if coat in SH_FLOOR:
        f_ = SH_FLOOR[coat]; t_ = 1.4 * f_; p_ = t_ / (t_ - f_)                  # v3.3 tight C1 knee: = Sx above 1.4f, -> f at 0
        Sx = np.where(Sx < t_, f_ + (t_ - f_) * np.clip(Sx / t_, 0, 1) ** p_, Sx)
    c = np.where((sa > 0.5)[..., None], np.where(Sx <= 1, c * Sx, 1 - (1 - c) * (2 - Sx)), c)
    _aa = os.path.join(L, 'mouth_aa.png')                  # scratch90 SANDBOX r3: AA fringe of the near mouth corner (mouthaa.py), coat stage, body px only
    if os.path.exists(_aa):
        _a = np.array(Image.open(_aa)).astype(np.float64) / 255; c = np.where((_a[..., 3] > 0)[..., None] & body[..., None], c * _a[..., :3], c)
    if coat in CORE_HI:
        a_, t_ = CORE_HI[coat]; h_ = (np.array(Image.open(os.path.join(L, 'highlight.png'))).astype(np.float64) / 255)[..., None] * body[..., None]
        c = 1 - (1 - c) * (1 - a_ * h_ * np.array(t_))
    out = np.dstack([c, body.astype(np.float64)]); out[~body] = 0
    if features:
        for f in UNDER: l = ld(f); out = over(out, l[..., :3], l[..., 3])
    if lines:
        l = ld('lineart'); out = over(out, l[..., :3], l[..., 3])        # ink colour from the layer (black inside the original-mouth zone)
    if features:
        for f in OVER: l = ld(f); out = over(out, l[..., :3], l[..., 3])
    return np.clip(out, 0, 1)
# scratch90 SANDBOX: per-coat overrides from scratch90/coat_settings.json (single source for renders, bleed and gate)
# PATCH (frozen tiger45/stack): coatcfg.py lives in this folder's parent (stack/), not two levels up (scratch95).
sys.path.insert(0, os.path.join(H, '..')); import coatcfg as _cc; _cc.apply(sys.modules[__name__])
def save(img, path): Image.fromarray(np.round(img * 255).astype(np.uint8), 'RGBA').save(path)
if __name__ == '__main__':
    coat = sys.argv[1] if len(sys.argv) > 1 else 'tan'
    out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(H, f'{cfg.SEX}-{coat.lstrip("#")}.png')
    save(compose(coat, write_fill=True), out); print(out)
