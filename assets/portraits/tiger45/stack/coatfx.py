"""scratch90 r2 per-coat FINE-DETAIL strength on the one shared lifted layer (render-time, documented in coat_settings.json 'DETAIL').
S (H,W,3) -> log; fine detail = log S - Gaussian(log S, sigma); DARK fine detail (d<0) scaled by k_dark, light detail by k_light.
Used by render90.py (scratch renders + bleed) and by the sandbox _gate/compose.py, so both paths are identical."""
import os, json, numpy as np, cv2
H = os.path.dirname(os.path.abspath(__file__))
def fx(S, coat):
    cs = json.load(open(os.path.join(H, 'coat_settings.json'))).get(coat, {}).get('DETAIL')
    if not cs: return S
    lS = np.log(np.clip(S, 1e-4, None)).astype(np.float32); out = np.empty_like(lS)
    for c in range(lS.shape[-1]):
        lo = cv2.GaussianBlur(lS[..., c], (0, 0), cs['sigma']); d = lS[..., c] - lo
        out[..., c] = lo + np.where(d < 0, d * cs.get('k_dark', 1.0), d * cs.get('k_light', 1.0))
    return np.exp(out).astype(S.dtype)
