#!/usr/bin/env python3
"""Tracker r4.5 art gate (read-only on tiger/baseline; writes only under --out).

Adapts tracker-r44/gate.py: the allowed chest region is Ochre's region1b mask
(female_region1b.png y 251-473, matching male_region1b.png), NOT the old r4.4 box
and NOT Ochre's reduced chest45 removal mask.

Usage:
  python3 /workspace/qa/art-gate/tracker-r45/gate.py \
    --tiger /workspace/qa/art-gate/tiger45 \
    --baseline /workspace/qa/art-gate/tiger44b \
    --out /workspace/qa/art-gate/tracker-r45
"""
from __future__ import annotations
import argparse, json, os, re, sys, glob
from collections import OrderedDict, defaultdict
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
from skimage.color import rgb2lab

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, '/workspace/qa/art-gate/tracker-r44')
import gate as G

COATS = G.COATS
NB = G.NB
VIS_COATS = G.VIS_COATS
CROP = G.CROP
BG = G.BG
IG_W, IG_H = G.IG_W, G.IG_H
SC = G.SC
STRUCT8 = np.ones((3, 3), dtype=bool)
STRUCT4 = np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]], dtype=bool)
# Live shared-alpha variants (not _mane weight, not _tip, not _base archives).
LIVE_VARS = ['', '_unclipped', '_prestrand', '_new', '_lift_only']


def load_mask(tiger, sex, name):
    p = os.path.join(tiger, 'regions', f'{sex}_{name}.png')
    a = np.array(Image.open(p))
    if a.ndim == 3:
        a = a[..., 3] if a.shape[-1] == 4 else a[..., 0]
    return a > 0, p


def mask_parts(M):
    boundary8 = M & nd.binary_dilation(~M, structure=STRUCT8)
    interior8 = M & ~boundary8
    boundary4 = M & nd.binary_dilation(~M, structure=STRUCT4)
    interior4 = M & ~boundary4
    edt = nd.distance_transform_edt(M)
    return dict(boundary8=boundary8, interior8=interior8,
                boundary4=boundary4, interior4=interior4, edt=edt)


def classify_pixels(mask, parts, A):
    """Count nonzero-alpha pixels inside / on 8-boundary / outside a mask."""
    ink = A > 0
    rows = []
    ys, xs = np.nonzero(ink & mask)
    for x, y in zip(xs, ys):
        rows.append({
            'x': int(x), 'y': int(y), 'alpha': int(A[y, x]),
            'on_boundary8': bool(parts['boundary8'][y, x]),
            'interior8': bool(parts['interior8'][y, x]),
            'on_boundary4': bool(parts['boundary4'][y, x]),
            'interior4': bool(parts['interior4'][y, x]),
            'edt': round(float(parts['edt'][y, x]), 3),
        })
    return {
        'alpha_gt0_inside_mask': int((ink & mask).sum()),
        'alpha_gt0_interior8': int((ink & parts['interior8']).sum()),
        'alpha_gt0_boundary8': int((ink & parts['boundary8']).sum()),
        'alpha_gt0_interior4': int((ink & parts['interior4']).sum()),
        'alpha_gt0_boundary4': int((ink & parts['boundary4']).sum()),
        'alpha_gt0_outside_mask': int((ink & ~mask).sum()),
        'pixels_inside': rows,
    }


def stripe_in_mask_analysis(tiger, baseline, tag, btag, out_dir):
    """Hard gate 1: zero stripe alpha inside official region1b, both sexes, live variants.

    Also records Ochre's chest45 exclusion set (the claimed 53 px) and classifies
    each leftover pixel as interior / on-boundary / outside.
    """
    os.makedirs(out_dir, exist_ok=True)
    result = {}
    for sex in ('male', 'female'):
        M, mp = load_mask(tiger, sex, 'region1b')
        C45, cp = load_mask(tiger, sex, 'chest45')
        Mb, _ = load_mask(baseline, sex, 'region1b')
        parts = mask_parts(M)
        ys, xs = np.nonzero(M)
        excl = M & ~C45
        rec = {
            'region1b_path': mp,
            'chest45_path': cp,
            'region1b_px': int(M.sum()),
            'chest45_px': int(C45.sum()),
            'excluded_px': int(excl.sum()),
            'region1b_bbox': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())],
            'region1b_identical_to_baseline': bool(np.array_equal(M, Mb)),
            'chest45_inside_region1b': not bool((C45 & ~M).any()),
            'mask_boundary8_px': int(parts['boundary8'].sum()),
            'mask_interior8_px': int(parts['interior8'].sum()),
        }
        # live variants vs baseline
        variants = {}
        for suffix in LIVE_VARS:
            fn = f'stripes_{tag}{suffix}.png'
            p = os.path.join(tiger, 'layers', sex, fn)
            q = os.path.join(baseline, 'layers', sex, f'stripes_{btag}{suffix}.png')
            a = G.png(p)
            b = G.png(q)
            A = a[..., 3] if a.ndim == 3 else a
            B = b[..., 3] if b.ndim == 3 else b
            d = (a != b).any(-1) if a.ndim == 3 else (A != B)
            cls = classify_pixels(M, parts, A)
            # leftover pixels that sit in region1b and still have ink
            ink_in = (A > 0) & M
            unchanged = (a == b).all(-1) if a.ndim == 3 else (A == B)
            cls['changed_outside_region1b'] = int((d & ~M).sum())
            cls['changed_inside_region1b'] = int((d & M).sum())
            cls['ink_inside_unchanged_vs_baseline'] = int((ink_in & unchanged).sum())
            cls['ink_inside_changed_vs_baseline'] = int((ink_in & ~unchanged).sum())
            cls['ink_interior8_coords'] = [
                {'x': int(x), 'y': int(y), 'alpha': int(A[y, x]),
                 'unchanged_vs_baseline': bool(unchanged[y, x]),
                 'edt': round(float(parts['edt'][y, x]), 3)}
                for y, x in zip(*np.nonzero(ink_in & parts['interior8']))
            ]
            variants[suffix or 'final'] = cls
        rec['variants'] = variants

        # the 53-px exclusion set (union of natural-edge keeps)
        if excl.any():
            A5 = G.png(os.path.join(tiger, 'layers', sex, f'stripes_{tag}.png'))[..., 3]
            A4 = G.png(os.path.join(baseline, 'layers', sex, f'stripes_{btag}.png'))[..., 3]
            lab, n = nd.label(excl, structure=STRUCT8)
            comps = []
            for i in range(1, n + 1):
                c = lab == i
                ys, xs = np.nonzero(c)
                comps.append({
                    'id': i, 'px': int(c.sum()),
                    'centroid': [round(float(xs.mean()), 1), round(float(ys.mean()), 1)],
                    'bbox': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())],
                    'max_alpha_final': int(A5[c].max()),
                    'n_alpha_gt0_final': int((A5[c] > 0).sum()),
                    'all_unchanged_vs_baseline': bool(((A5 == A4) & c).sum() == c.sum()),
                    'n_interior8': int((c & parts['interior8']).sum()),
                    'n_boundary8': int((c & parts['boundary8']).sum()),
                    'n_interior4': int((c & parts['interior4']).sum()),
                    'edt_max': round(float(parts['edt'][c].max()), 3),
                    'pixels': [
                        {'x': int(x), 'y': int(y), 'A5': int(A5[y, x]), 'A4': int(A4[y, x]),
                         'interior8': bool(parts['interior8'][y, x]),
                         'boundary8': bool(parts['boundary8'][y, x]),
                         'interior4': bool(parts['interior4'][y, x]),
                         'edt': round(float(parts['edt'][y, x]), 3)}
                        for y, x in zip(*np.nonzero(c))
                    ],
                })
            rec['exclusion_components'] = comps
            rec['exclusion_unchanged_vs_baseline'] = int((A5 == A4)[excl].sum())
            rec['exclusion_alpha_gt0_final'] = int((A5[excl] > 0).sum())
        else:
            rec['exclusion_components'] = []
            rec['exclusion_unchanged_vs_baseline'] = 0
            rec['exclusion_alpha_gt0_final'] = 0

        # visible (dE>=3) and any rgb diff inside official mask, all 12 coats
        vis_rows = {}
        for c in COATS:
            on = G.png(os.path.join(tiger, 'out', f'{sex}-{c}-{tag}.png'))
            off = G.png(os.path.join(tiger, 'out', f'{sex}-{c}-{tag}_off.png'))
            dE = np.sqrt(((rgb2lab(on[..., :3]) - rgb2lab(off[..., :3])) ** 2).sum(-1))
            vis = dE >= 3
            diff = (on[..., :3] != off[..., :3]).any(-1)
            vis_rows[c] = {
                'vis_dE>=3_in_region1b': int((vis & M).sum()),
                'vis_dE>=3_in_chest45': int((vis & C45).sum()),
                'vis_dE>=3_in_excluded': int((vis & excl).sum()),
                'rgbdiff_in_region1b': int((diff & M).sum()),
                'max_dE_in_region1b': (round(float(dE[M].max()), 3) if M.any() else 0.0),
            }
        rec['visible_in_mask'] = vis_rows

        # connectivity of final ink-in-mask to outside-mask stripe components
        A5 = G.png(os.path.join(tiger, 'layers', sex, f'stripes_{tag}.png'))[..., 3]
        lab, n = nd.label(A5 > 0, structure=STRUCT8)
        conns = []
        for i in np.unique(lab[(A5 > 0) & M]):
            if i == 0:
                continue
            c = lab == i
            ys, xs = np.nonzero(c & M)
            conns.append({
                'comp': int(i),
                'total_px': int(c.sum()),
                'in_region1b': int((c & M).sum()),
                'outside_region1b': int((c & ~M).sum()),
                'in_chest45': int((c & C45).sum()),
                'interior8_in_mask': int((c & parts['interior8']).sum()),
                'max_alpha_in_mask': int(A5[c & M].max()),
                'centroid_in_mask': [round(float(xs.mean()), 1), round(float(ys.mean()), 1)],
            })
        rec['ink_components_touching_region1b'] = conns

        # hard-gate booleans for this sex (official mask = region1b)
        final = rec['variants']['final']
        rec['gate_zero_ink_inside_region1b'] = final['alpha_gt0_inside_mask'] == 0
        rec['gate_zero_changed_outside_region1b'] = all(
            rec['variants'][k]['changed_outside_region1b'] == 0 for k in rec['variants']
        )
        rec['any_interior8_ink_final'] = final['alpha_gt0_interior8'] > 0
        rec['any_visible_in_region1b'] = any(v['vis_dE>=3_in_region1b'] > 0 for v in vis_rows.values())
        result[sex] = rec

    json.dump(result, open(os.path.join(out_dir, 'STRIPE-IN-MASK.json'), 'w'), indent=1)
    return result


def region_diff_mask(tiger, baseline, tag, btag, masks, out_dir):
    """Like gate.region_diff, but allowed region is a per-sex binary mask (region1b)."""
    os.makedirs(out_dir, exist_ok=True)
    result = {}
    hip_boxes = {'hip': G.DEFAULT_BOXES['hip']}
    for sex in ('male', 'female'):
        p4 = os.path.join(tiger, 'layers', sex, f'stripes_{tag}.png')
        p3 = os.path.join(baseline, 'layers', sex, f'stripes_{btag}.png')
        a4, a3 = G.png(p4), G.png(p3)
        A4 = a4[..., 3] if a4.ndim == 3 else a4
        A3 = a3[..., 3] if a3.ndim == 3 else a3
        d = (a4 != a3).any(-1) if a4.ndim == 3 and a3.ndim == 3 else (A4 != A3)
        allowed = masks[sex]
        outside = d & ~allowed
        add_m = d & (A4 > A3)
        rem_m = d & (A4 < A3)
        both = d & (A4 == A3)
        lab, n = nd.label(d)
        comps = []
        for i in range(1, n + 1):
            ys, xs = np.nonzero(lab == i)
            bbox = [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]
            comps.append({
                'id': i, 'px': int(len(xs)), 'bbox': bbox,
                'outside_px': int((outside & (lab == i)).sum()),
            })
        comps.sort(key=lambda c: -c['px'])
        out_coords = []
        if outside.any():
            ys, xs = np.nonzero(outside)
            out_coords = [[int(x), int(y)] for x, y in zip(xs, ys)]
        # overlay
        vis = np.zeros((*d.shape, 3), np.uint8)
        vis[:] = (20, 18, 16)
        base = A3
        vis[base > 0] = np.stack([
            np.clip(40 + base[base > 0] * 0.6, 0, 255).astype(np.uint8),
            np.clip(40 + base[base > 0] * 0.6, 0, 255).astype(np.uint8),
            np.clip(40 + base[base > 0] * 0.6, 0, 255).astype(np.uint8),
        ], -1)
        vis[add_m] = (0, 220, 230)
        vis[rem_m] = (230, 40, 180)
        vis[both] = (255, 200, 0)
        vis[outside] = (255, 40, 40)
        # outline region1b boundary in yellow
        bound = allowed & nd.binary_dilation(~allowed, structure=STRUCT8)
        vis[bound & ~d] = (255, 220, 80)
        im = Image.fromarray(vis)
        overlay = os.path.join(out_dir, f'ALPHA-DIFF-{sex}.png')
        im.save(overlay)
        x0, y0, x1, y1 = CROP['chest']
        im.crop((x0, y0, x1, y1)).resize(((x1 - x0) * 2, (y1 - y0) * 2), Image.NEAREST).save(
            os.path.join(out_dir, f'ALPHA-DIFF-{sex}-chest-2x.png'))
        hip = G.box_mask(d.shape, hip_boxes['hip'])
        result[sex] = {
            'changed_px': int(d.sum()),
            'added_px': int(add_m.sum()),
            'removed_px': int(rem_m.sum()),
            'rgb_only_changed_px': int(both.sum()),
            'outside_allowed_px': int(outside.sum()),
            'outside_coords_first': out_coords[:50],
            'outside_coords_count': len(out_coords),
            'changed_in_hip_box_px': int((d & hip).sum()),
            'n_components': int(n),
            'components': comps[:40],
            'changed_bbox': ([int(np.nonzero(d)[1].min()), int(np.nonzero(d)[0].min()),
                              int(np.nonzero(d)[1].max()) + 1, int(np.nonzero(d)[0].max()) + 1]
                             if d.any() else None),
            'overlay': overlay,
            'pass': int(outside.sum()) == 0 and int(both.sum()) == 0,
        }
        # every stripe file under layers/ (incl. variants; _base should be identical)
        variant_rows = []
        layer_root = os.path.join(tiger, 'layers', sex)
        for dirpath, _, files in os.walk(layer_root):
            for fn in files:
                if not fn.endswith('.png') or not G.is_stripe_rel(fn):
                    continue
                rel = os.path.relpath(os.path.join(dirpath, fn), os.path.join(tiger, 'layers', sex))
                q = os.path.join(baseline, 'layers', sex, G.retag_name(rel, tag, btag))
                if not os.path.isfile(q):
                    variant_rows.append({'rel': rel, 'missing_baseline': True, 'pass': False})
                    result[sex]['pass'] = False
                    continue
                aa, bb = G.png(os.path.join(dirpath, fn)), G.png(q)
                dd = (aa != bb).any(-1) if aa.ndim == 3 else (aa != bb)
                outp = int((dd & ~allowed).sum())
                variant_rows.append({'rel': rel, 'changed_px': int(dd.sum()), 'outside_px': outp, 'pass': outp == 0})
                if outp:
                    result[sex]['pass'] = False
        result[sex]['stripe_variants'] = variant_rows
    return result


def outside_metrics(tiger, baseline, tag, btag, masks, stack, out_path):
    """Black core + Pale/Gray (all non-Black pair) IoU measured OUTSIDE the official mask only."""
    st = json.load(open(os.path.join(tiger, 'stripe_settings.json')))
    out = {}
    for sex in ('male', 'female'):
        M = masks[sex]
        O = ~M
        body = G.png(os.path.join(stack, sex, 'layers', 'masks', 'body.png')) > 127
        line = G.png(os.path.join(stack, sex, 'layers', 'lineart.png'))[..., 3].astype(float) / 255
        away = nd.distance_transform_edt(line <= 0.5) >= 2
        res = {}
        for root, t in ((baseline, btag), (tiger, tag)):
            A = G.png(os.path.join(root, 'layers', sex, f'stripes_{t}.png'))[..., 3].astype(float) / 255
            core = (A >= 0.5) & body & away & O
            V = {}
            for c in COATS:
                on = G.png(os.path.join(root, 'out', f'{sex}-{c}-{t}.png'))
                off = G.png(os.path.join(root, 'out', f'{sex}-{c}-{t}_off.png'))
                dE = np.sqrt(((rgb2lab(on[..., :3]) - rgb2lab(off[..., :3])) ** 2).sum(-1))
                V[c] = dE >= 3
            pairs = {}
            for i, a in enumerate(NB):
                for b in NB[i + 1:]:
                    denom = ((V[a] | V[b]) & O).sum()
                    pairs[f'{a}-{b}'] = float(((V[a] & V[b] & O).sum() / denom) if denom else 1.0)
            union_nb = np.zeros_like(M)
            for c in NB:
                union_nb |= V[c]
            res[t] = {
                'pale_gray_iou_out': pairs['pale-gray'],
                'min_pair_out': min(pairs.values()),
                'min_pair_name': min(pairs, key=pairs.get),
                'pairs_out': pairs,
                'black_core_out_pct': float(100.0 * (V['black'] & core).sum() / core.sum()) if core.sum() else 0.0,
                'black_core_out_px': int(core.sum()),
                'black_only_out_px': int((V['black'] & ~union_nb & O).sum()),
                'vis_px_in_mask': {c: int((V[c] & M).sum()) for c in COATS},
            }
        r4, r5 = res[btag], res[tag]
        keys = ('pale_gray_iou_out', 'min_pair_out', 'black_core_out_pct', 'black_only_out_px')
        res['identical_outside'] = all(r4[k] == r5[k] for k in keys)
        res['deltas'] = {k: (r5[k] - r4[k] if isinstance(r4[k], (int, float)) else None) for k in keys}
        out[sex] = res
    json.dump(out, open(out_path, 'w'), indent=1)
    return out


def parse_gate95(tiger):
    p = os.path.join(tiger, 'gate95_r43.txt')
    if not os.path.isfile(p):
        return None
    txt = open(p).read()
    fails = [ln.strip() for ln in txt.splitlines() if ln.startswith('FAIL')]
    # short labels
    labels = []
    for ln in fails:
        m = re.search(r'FAIL\s+(\S+)\s+(\S+)', ln)
        labels.append(ln[5:80].strip() if not m else f"{m.group(1)} {m.group(2)}")
    tail = [ln.strip() for ln in txt.splitlines() if '844' in ln or 'PASS  ->' in ln or 'GATE95' in ln]
    return {
        'path': p,
        'n_fail': len(fails),
        'fail_lines': fails,
        'fail_labels': labels,
        'tail': tail[-3:],
        'score_line': next((ln.strip() for ln in txt.splitlines() if re.search(r'\d+/844', ln)), None),
    }


def draw_mask_boundary(im, mask, box, scale, color=(255, 220, 80)):
    """Paste a 4x (or scale) crop and draw the mask boundary on top."""
    x0, y0, x1, y1 = box
    crop_m = mask[y0:y1, x0:x1]
    bound = crop_m & nd.binary_dilation(~crop_m, structure=STRUCT8)
    arr = np.array(im)
    # upscale bound
    b4 = np.kron(bound.astype(np.uint8), np.ones((scale, scale), np.uint8)).astype(bool)
    if arr.shape[0] != b4.shape[0] or arr.shape[1] != b4.shape[1]:
        # trim/pad
        h, w = min(arr.shape[0], b4.shape[0]), min(arr.shape[1], b4.shape[1])
        sl = (slice(0, h), slice(0, w))
        arr[sl][b4[sl]] = color
    else:
        arr[b4] = color
    return Image.fromarray(arr)


def make_visuals(tiger, baseline, tag, btag, masks, out, ig_mode, leftover):
    crops = os.path.join(out, 'crops')
    sheets = os.path.join(out, 'sheets')
    igdir = os.path.join(out, 'ig')
    os.makedirs(crops, exist_ok=True)
    os.makedirs(sheets, exist_ok=True)
    os.makedirs(igdir, exist_ok=True)
    F = G.font(16)
    Fb = G.font(18, bold=True)
    paths = {}

    def rend(root, sex, coat, t):
        return G.composite_rgb(os.path.join(root, 'out', f'{sex}-{coat}-{t}.png'))

    chest_box = CROP['chest']  # padded window
    # 4x / full before-after chest crops, tan/gray/pale/black both sexes
    for sex in ('male', 'female'):
        for coat in VIS_COATS:
            before = rend(baseline, sex, coat, btag)
            after = rend(tiger, sex, coat, tag)
            for region, box in (('chest', chest_box), ('hip', CROP['hip'])):
                b = before.crop(box)
                a = after.crop(box)
                b4 = b.resize((b.width * 4, b.height * 4), Image.NEAREST)
                a4 = a.resize((a.width * 4, a.height * 4), Image.NEAREST)
                # overlay region1b boundary on chest 4x after
                if region == 'chest':
                    a4b = draw_mask_boundary(a4, masks[sex], box, 4, (255, 220, 80))
                    a4b.save(os.path.join(crops, f'{sex}-{coat}-chest-{tag}-4x-maskbound.png'))
                gap, head = 6, 28
                for label, bb, aa, suf in (('4x', b4, a4, '4x'), ('full-res', b, a, 'full')):
                    W, H = aa.size
                    S = Image.new('RGB', (W * 2 + gap, H + head), (40, 36, 32))
                    d = ImageDraw.Draw(S)
                    d.text((6, 6), f'{sex} {coat} {region}  {btag} | {tag}  {label}', fill=(255, 230, 90), font=F)
                    S.paste(bb, (0, head))
                    S.paste(aa, (W + gap, head))
                    p = os.path.join(crops, f'{sex}-{coat}-{region}-{suf}-beforeafter.png')
                    S.save(p)
                    paths.setdefault(f'{region}-{suf}', []).append(p)
                b4.save(os.path.join(crops, f'{sex}-{coat}-{region}-{btag}-4x.png'))
                a4.save(os.path.join(crops, f'{sex}-{coat}-{region}-{tag}-4x.png'))

    # 4x edge / border check: tight window around mask bbox + pad, with boundary overlay
    # plus 8x callouts of leftover clusters (female) and mid-border samples (both)
    border_tiles = []
    for sex in ('male', 'female'):
        M = masks[sex]
        ys, xs = np.nonzero(M)
        pad = 24
        box = (max(0, int(xs.min()) - pad), max(0, int(ys.min()) - pad),
               min(1152, int(xs.max()) + pad + 1), min(864, int(ys.max()) + pad + 1))
        for coat in VIS_COATS:
            before = rend(baseline, sex, coat, btag)
            after = rend(tiger, sex, coat, tag)
            b = before.crop(box).resize(((box[2] - box[0]) * 4, (box[3] - box[1]) * 4), Image.NEAREST)
            a = after.crop(box).resize(((box[2] - box[0]) * 4, (box[3] - box[1]) * 4), Image.NEAREST)
            a_b = draw_mask_boundary(a, M, box, 4, (255, 220, 80))
            b_b = draw_mask_boundary(b, M, box, 4, (255, 220, 80))
            gap, head = 8, 32
            W, H = a_b.size
            S = Image.new('RGB', (W * 2 + gap, H + head), (30, 26, 24))
            d = ImageDraw.Draw(S)
            d.text((6, 6), f'{sex} {coat}  4x mask-border  {btag} | {tag}   yellow = region1b edge',
                   fill=(255, 230, 90), font=F)
            S.paste(b_b, (0, head))
            S.paste(a_b, (W + gap, head))
            p = os.path.join(crops, f'{sex}-{coat}-border-4x-beforeafter.png')
            S.save(p)
            border_tiles.append(p)
            # also save after-only for close looking
            a_b.save(os.path.join(crops, f'{sex}-{coat}-border-4x-r45-maskbound.png'))
    paths['border_4x'] = border_tiles

    # leftover 53-px callouts at 12x (female only) + interior pixels
    if leftover and leftover.get('female', {}).get('exclusion_components'):
        after = rend(tiger, 'female', 'gray', tag)
        before = rend(baseline, 'female', 'gray', btag)
        A5 = G.png(os.path.join(tiger, 'layers', 'female', f'stripes_{tag}.png'))[..., 3]
        M = masks['female']
        callouts = []
        # centroids of the three ink-touching components plus any interior8 ink
        sites = []
        for comp in leftover['female'].get('ink_components_touching_region1b', []):
            sites.append((int(round(comp['centroid_in_mask'][0])), int(round(comp['centroid_in_mask'][1])),
                          f"comp@{comp['centroid_in_mask'][0]:.0f},{comp['centroid_in_mask'][1]:.0f} "
                          f"inM={comp['in_region1b']} outM={comp['outside_region1b']} maxA={comp['max_alpha_in_mask']}"))
        for px in leftover['female']['variants']['final'].get('ink_interior8_coords', []):
            sites.append((px['x'], px['y'], f"INTERIOR8 ({px['x']},{px['y']}) a={px['alpha']} edt={px['edt']}"))
        seen = set()
        for x, y, label in sites:
            key = (x // 4, y // 4)
            if key in seen:
                continue
            seen.add(key)
            rad = 12
            box = (max(0, x - rad), max(0, y - rad), min(1152, x + rad + 1), min(864, y + rad + 1))
            scale = 12
            def up(im):
                return im.crop(box).resize(((box[2] - box[0]) * scale, (box[3] - box[1]) * scale), Image.NEAREST)
            bb, aa = up(before), up(after)
            # mark the target pixel
            ox, oy = (x - box[0]) * scale, (y - box[1]) * scale
            aa2 = aa.copy()
            d = ImageDraw.Draw(aa2)
            d.rectangle([ox, oy, ox + scale - 1, oy + scale - 1], outline=(255, 40, 40), width=1)
            W, H = aa.size
            head = 44
            S = Image.new('RGB', (W * 2 + 8, H + head), (30, 26, 24))
            d = ImageDraw.Draw(S)
            d.text((4, 2), f'female gray 12x  {label}', fill=(255, 230, 90), font=G.font(13))
            d.text((4, 20), f'{btag} | {tag}   red box = named pixel', fill=(210, 210, 210), font=G.font(12))
            S.paste(bb, (0, head))
            S.paste(aa2, (W + 8, head))
            p = os.path.join(crops, f'female-leftover-12x-{x}-{y}.png')
            S.save(p)
            callouts.append(p)
        paths['leftover_callouts'] = callouts

        # alpha-only map of the 53 exclusion pixels over the chest crop
        excl = None
        C45, _ = load_mask(tiger, 'female', 'chest45')
        excl = M & ~C45
        vis = np.array(after)
        # cyan = exclusion with alpha>0, orange = exclusion alpha 0, red outline interior8 ink
        vis[excl & (A5 == 0)] = (255, 140, 0)
        vis[excl & (A5 > 0)] = (0, 230, 255)
        parts = mask_parts(M)
        vis[parts['interior8'] & (A5 > 0)] = (255, 30, 30)
        bound = parts['boundary8']
        # don't paint whole boundary, too noisy; just in chest crop we already have it
        im = Image.fromarray(vis)
        box = chest_box
        crop = im.crop(box).resize(((box[2] - box[0]) * 4, (box[3] - box[1]) * 4), Image.NEAREST)
        crop.save(os.path.join(crops, 'female-exclusion-53px-4x-map.png'))
        paths['exclusion_map'] = os.path.join(crops, 'female-exclusion-53px-4x-map.png')

    # combined chest before/after 2x sheet (no hip needed, but include hip to prove freeze)
    scale = 2
    col_order = [('chest', 'before'), ('chest', 'after'), ('hip', 'before'), ('hip', 'after')]
    tw = th = 0
    for region, box in CROP.items():
        tw = max(tw, (box[2] - box[0]) * scale)
        th = max(th, (box[3] - box[1]) * scale)
    rows = [(s, c) for s in ('male', 'female') for c in VIS_COATS]
    label_w, head, gap, row_h_pad = 110, 64, 8, 8
    W = label_w + len(col_order) * (tw + gap) + gap
    H = head + len(rows) * (th + row_h_pad) + 16
    S = Image.new('RGB', (W, H), (30, 26, 24))
    d = ImageDraw.Draw(S)
    d.text((12, 8), f'Before/after  {btag} → {tag}   chest + hip    tan/gray/pale/black × both sexes    {scale}x',
           fill=(255, 230, 90), font=Fb)
    headers = [f'chest {btag}', f'chest {tag}', f'hip {btag}', f'hip {tag}']
    for i, h in enumerate(headers):
        d.text((label_w + i * (tw + gap), 36), h, fill=(220, 220, 220), font=F)
    for r, (sex, coat) in enumerate(rows):
        y = head + r * (th + row_h_pad)
        d.text((8, y + 8), f'{sex}\n{coat}', fill=(255, 255, 255), font=F)
        before = rend(baseline, sex, coat, btag)
        after = rend(tiger, sex, coat, tag)
        for i, (region, which) in enumerate(col_order):
            src = before if which == 'before' else after
            tile = src.crop(CROP[region]).resize(
                ((CROP[region][2] - CROP[region][0]) * scale, (CROP[region][3] - CROP[region][1]) * scale),
                Image.NEAREST)
            S.paste(tile, (label_w + i * (tw + gap), y))
    combined = os.path.join(sheets, f'COMBINED-beforeafter-chest-hip-{btag}-to-{tag}.png')
    S.save(combined)
    paths['combined_beforeafter'] = combined

    # gray male/female before/after at full-res (canvas composite) and 4x of a body window
    # plus later in-game versions once ig frames exist
    body_box = (140, 40, 1040, 820)  # generous portrait window
    for sex in ('male', 'female'):
        before = rend(baseline, sex, 'gray', btag)
        after = rend(tiger, sex, 'gray', tag)
        for label, sc, suf in (('full-res', 1, 'full'), ('4x-nearest of portrait window', 4, '4x')):
            bb = before.crop(body_box)
            aa = after.crop(body_box)
            if sc > 1:
                # 4x of a tighter chest+shoulder window so the file stays usable
                tight = chest_box
                bb = before.crop(tight).resize(((tight[2] - tight[0]) * 4, (tight[3] - tight[1]) * 4), Image.NEAREST)
                aa = after.crop(tight).resize(((tight[2] - tight[0]) * 4, (tight[3] - tight[1]) * 4), Image.NEAREST)
            gap, head = 8, 36
            W, H = aa.size
            S = Image.new('RGB', (W * 2 + gap, H + head), (30, 26, 24))
            d = ImageDraw.Draw(S)
            d.text((8, 8), f'{sex} gray  {btag} | {tag}  {label}', fill=(255, 230, 90), font=Fb)
            S.paste(bb, (0, head))
            S.paste(aa, (W + gap, head))
            p = os.path.join(sheets, f'GRAY-beforeafter-{sex}-{suf}.png')
            S.save(p)
            paths[f'gray_{sex}_{suf}'] = p

    # in-game portraits + contact sheet + compare to Ochre
    ig_paths = {}
    ochre_cmp = {}
    if ig_mode:
        for sex in ('male', 'female'):
            for c in COATS:
                src = os.path.join(tiger, 'out', f'{sex}-{c}-{tag}.png')
                dest = os.path.join(igdir, f'{sex}-{c}.png')
                G.chrome_ingame(src, dest, os.path.join(out, 'work'))
                ig_paths[f'{sex}-{c}'] = dest
        # compare to Ochre's chrome-window shots
        ochre_ig = os.path.join(tiger, '_work', 'ig45')
        for sex in ('male', 'female'):
            for c in COATS:
                op = os.path.join(ochre_ig, f'{sex}-{c}-{tag}.png')
                tp = ig_paths[f'{sex}-{c}']
                if os.path.isfile(op) and os.path.isfile(tp):
                    oim = Image.open(op).convert('RGB')
                    # Ochre's are chrome-window 589x458; Tracker crops (8,22,574,446)
                    if oim.size != (IG_W, IG_H):
                        oim = oim.crop((8, 22, 8 + IG_W, 22 + IG_H))
                    tim = Image.open(tp).convert('RGB')
                    oa, ta = np.array(oim), np.array(tim)
                    if oa.shape == ta.shape:
                        diff = np.abs(oa.astype(int) - ta.astype(int)).max()
                        ndiff = int((oa != ta).any(-1).sum())
                    else:
                        diff, ndiff = None, None
                    ochre_cmp[f'{sex}-{c}'] = {
                        'max_abs': int(diff) if diff is not None else None,
                        'n_diff_px': ndiff,
                        'ochre_size': list(Image.open(op).size),
                        'match': ndiff == 0,
                    }
        paths['ochre_ingame_compare'] = ochre_cmp
        # contact sheet
        cols = 4
        blocks = [(s, c) for s in ('male', 'female') for c in COATS]
        cw, ch = IG_W, IG_H + 24
        CS = Image.new('RGB', (14 + cols * (cw + 10), 64 + 3 * (ch + 10)), (30, 26, 24))
        d = ImageDraw.Draw(CS)
        d.text((14, 8), f'{tag}  all 12 in-game portraits ({IG_W}x{IG_H}, Chrome CSS downscale from 1152x864)',
               fill=(255, 230, 90), font=Fb)
        d.text((14, 36), f'Tracker art gate vs baseline {btag}. Allowed region: region1b chest mask.',
               fill=(210, 210, 210), font=F)
        for i, (s, c) in enumerate(blocks):
            x = 14 + (i % cols) * (cw + 10)
            y = 64 + (i // cols) * (ch + 10)
            d.text((x, y + 2), f'{s} {c}', fill=(255, 255, 255), font=F)
            CS.paste(Image.open(ig_paths[f'{s}-{c}']), (x, y + 24))
        sheet = os.path.join(out, 'CONTACT-SHEET-ingame-all12.png')
        CS.save(sheet)
        paths['contact_ingame'] = sheet
        # baseline ig: reuse tracker-r44b/ig if present and complete, else re-render
        igb = os.path.join(out, 'ig-baseline')
        os.makedirs(igb, exist_ok=True)
        reuse = '/workspace/qa/art-gate/tracker-r44b/ig'
        for sex in ('male', 'female'):
            for c in COATS:
                destb = os.path.join(igb, f'{sex}-{c}.png')
                src_reuse = os.path.join(reuse, f'{sex}-{c}.png')
                if os.path.isfile(src_reuse) and not os.path.isfile(destb):
                    Image.open(src_reuse).save(destb)
                elif not os.path.isfile(destb):
                    G.chrome_ingame(os.path.join(baseline, 'out', f'{sex}-{c}-{btag}.png'),
                                    destb, os.path.join(out, 'work'))
        # in-game chest before/after + gray game-size before/after
        for sex in ('male', 'female'):
            for c in VIS_COATS:
                ima = Image.open(ig_paths[f'{sex}-{c}'])
                imb = Image.open(os.path.join(igb, f'{sex}-{c}.png'))
                box = CROP['chest']
                g = tuple(int(round(v * SC)) for v in box)
                g = (max(0, g[0]), max(0, g[1]), min(IG_W, g[2]), min(IG_H, g[3]))
                tb, ta = imb.crop(g), ima.crop(g)
                gap, head = 4, 22
                S = Image.new('RGB', (tb.width * 2 + gap, tb.height + head), (40, 36, 32))
                d = ImageDraw.Draw(S)
                d.text((4, 4), f'{sex} {c} chest in-game  {btag} | {tag}', fill=(255, 230, 90), font=G.font(13))
                S.paste(tb, (0, head))
                S.paste(ta, (tb.width + gap, head))
                S.save(os.path.join(crops, f'{sex}-{c}-chest-ingame-beforeafter.png'))
            # full in-game gray before/after (game size)
            ima = Image.open(ig_paths[f'{sex}-gray'])
            imb = Image.open(os.path.join(igb, f'{sex}-gray.png'))
            gap, head = 8, 32
            S = Image.new('RGB', (imb.width * 2 + gap, imb.height + head), (30, 26, 24))
            d = ImageDraw.Draw(S)
            d.text((8, 8), f'{sex} gray in-game ({IG_W}x{IG_H})  {btag} | {tag}', fill=(255, 230, 90), font=Fb)
            S.paste(imb, (0, head))
            S.paste(ima, (imb.width + gap, head))
            p = os.path.join(sheets, f'GRAY-beforeafter-{sex}-ingame.png')
            S.save(p)
            paths[f'gray_{sex}_ingame'] = p
        paths['ig_mode'] = 'chrome'
    else:
        paths['ig_mode'] = 'skipped'
    return paths


def summarize(args, tag, btag, hashes, regions, metrics, official_bleed, paths,
              leftover, outside, gate95):
    gates = OrderedDict()
    gates['hashes_nonstripe_settings_lineart'] = (
        hashes['pass'] and not hashes['nonstripe_differ'] and not hashes['nonstripe_missing']
    )
    shared = all(metrics[sex]['rule1'][c]['mask_equals_shared'] for sex in metrics for c in COATS)
    gates['one_shared_alpha'] = shared
    gates['zero_changed_outside_region1b'] = all(regions[s]['pass'] for s in regions)
    # hard gate 1: zero stripe alpha inside official region1b on the live final shared alpha,
    # both sexes. Interior leftover ink is a fail even if unchanged vs r4.4b (those pixels
    # are inside the mask, not outside it).
    gates['zero_stripe_alpha_inside_region1b'] = all(
        leftover[s]['gate_zero_ink_inside_region1b'] for s in leftover
    )
    bleed_ok = all(not metrics[sex]['bleed_hard'][c]['fail'] for sex in metrics for c in COATS)
    gates['bleed'] = bleed_ok
    only = {sex: metrics[sex]['black_only_px'] for sex in metrics}
    gates['black_only'] = all(v == 0 for v in only.values())
    gates['outside_black_core_matches_r44b'] = all(outside[s]['identical_outside'] for s in outside)
    gates['outside_pale_gray_iou_matches_r44b'] = gates['outside_black_core_matches_r44b']

    ochre_ig_ok = None
    if paths.get('ochre_ingame_compare'):
        ochre_ig_ok = all(v.get('match') for v in paths['ochre_ingame_compare'].values())
        gates['ingame_matches_ochre'] = bool(ochre_ig_ok)

    def rnd(x, n=5):
        return round(float(x), n)

    numbers = {
        'male': {
            'black_core_pct_whole': rnd(metrics['male']['coats']['black']['core_clear_pct(away>=2px)'], 4),
            'black_core_pct_outside_mask': rnd(outside['male'][tag]['black_core_out_pct'], 6),
            'black_core_pct_outside_mask_r44b': rnd(outside['male'][btag]['black_core_out_pct'], 6),
            'black_only_px': only['male'],
            'V1_black': rnd(metrics['male']['V1']['black'], 4),
            'pale_gray_iou_whole': rnd(metrics['male']['pairwise_iou']['pale-gray'], 6),
            'pale_gray_iou_outside_mask': rnd(outside['male'][tag]['pale_gray_iou_out'], 9),
            'pale_gray_iou_outside_mask_r44b': rnd(outside['male'][btag]['pale_gray_iou_out'], 9),
            'changed_px': regions['male']['changed_px'],
            'outside_allowed_px': regions['male']['outside_allowed_px'],
            'ink_inside_region1b_final': leftover['male']['variants']['final']['alpha_gt0_inside_mask'],
            'ink_interior8_final': leftover['male']['variants']['final']['alpha_gt0_interior8'],
            'vis_in_region1b': leftover['male']['visible_in_mask'],
        },
        'female': {
            'black_core_pct_whole': rnd(metrics['female']['coats']['black']['core_clear_pct(away>=2px)'], 4),
            'black_core_pct_outside_mask': rnd(outside['female'][tag]['black_core_out_pct'], 6),
            'black_core_pct_outside_mask_r44b': rnd(outside['female'][btag]['black_core_out_pct'], 6),
            'black_only_px': only['female'],
            'V1_black': rnd(metrics['female']['V1']['black'], 4),
            'pale_gray_iou_whole': rnd(metrics['female']['pairwise_iou']['pale-gray'], 6),
            'pale_gray_iou_outside_mask': rnd(outside['female'][tag]['pale_gray_iou_out'], 9),
            'pale_gray_iou_outside_mask_r44b': rnd(outside['female'][btag]['pale_gray_iou_out'], 9),
            'changed_px': regions['female']['changed_px'],
            'outside_allowed_px': regions['female']['outside_allowed_px'],
            'ink_inside_region1b_final': leftover['female']['variants']['final']['alpha_gt0_inside_mask'],
            'ink_interior8_final': leftover['female']['variants']['final']['alpha_gt0_interior8'],
            'exclusion_px': leftover['female']['excluded_px'],
            'vis_in_region1b': leftover['female']['visible_in_mask'],
        },
    }

    # Ochre claim checks (from FROZEN / chat)
    claim_mismatches = []
    # "0 stripe pixels inside the chest mask" — they used chest45; vs official region1b it is not 0
    if leftover['female']['variants']['final']['alpha_gt0_inside_mask'] != 0:
        claim_mismatches.append(
            f"female final alpha>0 inside official region1b = "
            f"{leftover['female']['variants']['final']['alpha_gt0_inside_mask']} "
            f"(Ochre claimed 0, measuring inside chest45; chest45 is 0, region1b is not)"
        )
    if leftover['female']['excluded_px'] != 53:
        claim_mismatches.append(f"female exclusion set is {leftover['female']['excluded_px']} px, claimed 53")

    mechanical_pass = all(gates.values())
    summary = {
        'tiger': args.tiger,
        'baseline': args.baseline,
        'tag': tag,
        'baseline_tag': btag,
        'allowed_region': 'region1b mask (not the r4.4 box, not chest45)',
        'gates': {k: bool(v) for k, v in gates.items()},
        'mechanical_pass': bool(mechanical_pass),
        'numbers': numbers,
        'claim_mismatches': claim_mismatches,
        'official_bleed': official_bleed,
        'gate95': gate95,
        'paths': {k: v for k, v in paths.items() if k != 'ochre_ingame_compare' or True},
        'shared_alpha_ok': shared,
        'ochre_ingame_match': ochre_ig_ok,
    }
    return summary


def main():
    ap = argparse.ArgumentParser(description='Tracker r4.5 tiger-stripe art gate (region1b mask)')
    ap.add_argument('--tiger', required=True)
    ap.add_argument('--baseline', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--stack', default=G.STACK_DEFAULT)
    ap.add_argument('--skip-ingame', action='store_true')
    ap.add_argument('--skip-metrics', action='store_true')
    args = ap.parse_args()
    args.tiger = os.path.abspath(args.tiger)
    args.baseline = os.path.abspath(args.baseline)
    args.out = os.path.abspath(args.out)
    os.makedirs(args.out, exist_ok=True)
    tag = G.detect_tag(args.tiger)
    btag = G.detect_tag(args.baseline)
    masks = {sex: load_mask(args.tiger, sex, 'region1b')[0] for sex in ('male', 'female')}
    print(f'gate  tiger={args.tiger} tag={tag}')
    print(f'      baseline={args.baseline} tag={btag}')
    print(f'      out={args.out}')
    print(f'      allowed=region1b masks  male={int(masks["male"].sum())}px  female={int(masks["female"].sum())}px')

    hash_txt = os.path.join(args.out, 'HASH-CHECK.txt')
    hashes = G.hash_checks(args.tiger, args.baseline, tag, btag, args.stack, hash_txt)
    print('hashes pass' if hashes['pass'] else 'hashes FAIL',
          'differ', hashes['nonstripe_differ'], 'missing', hashes['nonstripe_missing'])

    leftover = stripe_in_mask_analysis(args.tiger, args.baseline, tag, btag, args.out)
    for sex, r in leftover.items():
        f = r['variants']['final']
        print(f"mask {sex}: region1b={r['region1b_px']} chest45={r['chest45_px']} excl={r['excluded_px']}  "
              f"final a>0 in mask={f['alpha_gt0_inside_mask']} interior8={f['alpha_gt0_interior8']} "
              f"boundary8={f['alpha_gt0_boundary8']}  changed outside={f['changed_outside_region1b']}")

    regions = region_diff_mask(args.tiger, args.baseline, tag, btag, masks, os.path.join(args.out, 'diffs'))
    for sex, r in regions.items():
        print(f"region {sex}: changed={r['changed_px']} added={r['added_px']} removed={r['removed_px']} "
              f"outside={r['outside_allowed_px']} hip={r['changed_in_hip_box_px']} pass={r['pass']}")

    metrics_path = os.path.join(args.out, 'metrics.json')
    if args.skip_metrics and os.path.isfile(metrics_path):
        metrics = json.load(open(metrics_path))
    else:
        print('measuring…')
        metrics = G.measure(args.tiger, tag, args.stack, metrics_path)
        for sex in metrics:
            r = metrics[sex]
            print(f"  {sex} whole-body core {r['coats']['black']['core_clear_pct(away>=2px)']:.4f}%  "
                  f"IoU {r['nonblack_min_pair']} {r['nonblack_min_pair_iou']:.6f}  "
                  f"black-only {r['black_only_px']}  V1b {r['V1']['black']:.4f}")

    print('outside-mask metrics…')
    outside = outside_metrics(args.tiger, args.baseline, tag, btag, masks,
                              args.stack, os.path.join(args.out, 'outside_metrics.json'))
    for sex in outside:
        print(f"  {sex} outside identical={outside[sex]['identical_outside']}  "
              f"core {outside[sex][tag]['black_core_out_pct']:.6f}%  "
              f"pale-gray {outside[sex][tag]['pale_gray_iou_out']:.9f}")

    official_bleed = G.parse_official_bleed(args.tiger, tag)
    gate95 = parse_gate95(args.tiger)
    if gate95:
        print('gate95', gate95.get('score_line'), 'n_fail', gate95['n_fail'])

    print('sheets…')
    paths = make_visuals(args.tiger, args.baseline, tag, btag, masks, args.out,
                         ig_mode=not args.skip_ingame, leftover=leftover)
    summary = summarize(args, tag, btag, hashes, regions, metrics, official_bleed, paths,
                        leftover, outside, gate95)
    # don't dump huge path lists awkwardly
    json.dump(summary, open(os.path.join(args.out, 'SUMMARY.json'), 'w'), indent=1, default=str)

    lines = [
        f"TRACKER GATE  {tag} vs {btag}",
        f"tiger     {args.tiger}",
        f"baseline  {args.baseline}",
        "allowed   region1b chest mask (not r4.4 box, not chest45)",
        f"mechanical_pass  {summary['mechanical_pass']}",
        'gates:',
    ]
    for k, v in summary['gates'].items():
        lines.append(f"  {'PASS' if v else 'FAIL'}  {k}")
    n = summary['numbers']
    lines += [
        'numbers (male / female):',
        f"  ink a>0 inside region1b (final)  {n['male']['ink_inside_region1b_final']} / {n['female']['ink_inside_region1b_final']}   interior8 {n['male']['ink_interior8_final']} / {n['female']['ink_interior8_final']}",
        f"  changed px / outside mask        {n['male']['changed_px']} / {n['female']['changed_px']}    outside {n['male']['outside_allowed_px']} / {n['female']['outside_allowed_px']}",
        f"  Black-only px                    {n['male']['black_only_px']} / {n['female']['black_only_px']}",
        f"  Black core % OUTSIDE mask        {n['male']['black_core_pct_outside_mask']:.6f} / {n['female']['black_core_pct_outside_mask']:.6f}   r44b {n['male']['black_core_pct_outside_mask_r44b']:.6f} / {n['female']['black_core_pct_outside_mask_r44b']:.6f}",
        f"  Pale/Gray IoU OUTSIDE mask       {n['male']['pale_gray_iou_outside_mask']:.9f} / {n['female']['pale_gray_iou_outside_mask']:.9f}   r44b {n['male']['pale_gray_iou_outside_mask_r44b']:.9f} / {n['female']['pale_gray_iou_outside_mask_r44b']:.9f}",
        f"  V1 Black (whole)                 {n['male']['V1_black']:.4f} / {n['female']['V1_black']:.4f}",
        f"  claim notes: {summary['claim_mismatches'] or 'none'}",
        f"  gate95: {gate95.get('score_line') if gate95 else 'n/a'}",
    ]
    open(os.path.join(args.out, 'SUMMARY.txt'), 'w').write('\n'.join(lines) + '\n')
    print('\n'.join(lines))
    return 0 if summary['mechanical_pass'] else 1


if __name__ == '__main__':
    sys.exit(main())
