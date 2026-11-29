"""scratch90: apply coat_settings.json (per-coat overrides for the approved lifted layer) onto a compose module.
Used by render90.py AND by the sandbox _gate/compose.py (+ _gate/female/compose.py) so every path renders identically.
Keys: FILL (hex coat fill), TOE_FILL (hex), SH_STRENGTH, SH_HI, SH_FLOOR, BASE_GAIN (number or null = remove),
SH_TINT ([r,g,b] or null), CORE_HI ([amount,[r,g,b]] or null), DETAIL (handled in coatfx.py), SHEEN (handled here: post-shading cool sheen)."""
import os, json
H = os.path.dirname(os.path.abspath(__file__))
def load(): return json.load(open(os.path.join(H, 'coat_settings.json')))
def apply(C, coats=None):
    cs_all = load()
    for coat, cs in cs_all.items():
        if coats and coat not in coats: continue
        if 'FILL' in cs: C.COATS[coat] = cs['FILL']
        if 'TOE_FILL' in cs:
            if cs['TOE_FILL'] is None: C.TOE_FILL.pop(coat, None)
            else: C.TOE_FILL[coat] = cs['TOE_FILL']
        for key in ('SH_STRENGTH', 'SH_HI', 'SH_FLOOR', 'BASE_GAIN'):
            if key in cs:
                d = getattr(C, key)
                if cs[key] is None: d.pop(coat, None)
                else: d[coat] = cs[key]
        if 'SH_TINT' in cs:
            if cs['SH_TINT'] is None: C.SH_TINT.pop(coat, None)
            else: C.SH_TINT[coat] = tuple(cs['SH_TINT'])
        if 'CORE_HI' in cs:
            if cs['CORE_HI'] is None: C.CORE_HI.pop(coat, None)
            else: C.CORE_HI[coat] = (cs['CORE_HI'][0], tuple(cs['CORE_HI'][1]))
    return C
