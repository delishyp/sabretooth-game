#!/usr/bin/env python3
"""Render all 12 tiger45 coats from this frozen painted stack (no scratch95 paths).

Spawns one process per sex because compose.py binds SEX at import time
(same as tiger45/run_all.sh + render_r43.py).

usage (from tiger45/stack):
  python3 render_r45.py
  OUTDIR=/tmp/out python3 render_r45.py tan pale

Default OUTDIR is a temp directory; pass OUTDIR to choose one. Writes
{sex}-{coat}-tiger45.png using STRIPES=tiger45, EYE=r4 (the approved r4.5 settings).
"""
import os, sys, subprocess

STACK = os.path.dirname(os.path.abspath(__file__))
COATS = sys.argv[1:] or ['tan', 'pale', 'black', 'brown', 'gray', 'sandy']
OUT = os.environ.get('OUTDIR', '/tmp/tiger45-stack-verify')
os.makedirs(OUT, exist_ok=True)
r95 = os.path.join(STACK, 'r95.py')
for sex in ('male', 'female'):
    env = os.environ.copy()
    env['SEX'] = sex
    env['STRIPES'] = 'tiger45'
    env['EYE'] = 'r4'
    env.pop('EYESET', None)
    env.pop('SABER', None)
    env.pop('AGE', None)
    env['OUTDIR'] = OUT
    env['PYTHONDONTWRITEBYTECODE'] = '1'
    subprocess.check_call([sys.executable, r95] + COATS, env=env, cwd=STACK)
    for coat in COATS:
        src = os.path.join(OUT, f'{sex}-{coat}-tiger45.png')
        if not os.path.isfile(src):
            raise SystemExit(f'missing output: {src}')
        print(src)
