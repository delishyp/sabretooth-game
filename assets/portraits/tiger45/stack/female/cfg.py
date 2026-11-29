# FEMALE constants (v2.9). Same pipeline as the male; only coordinates of drawn features differ.
SEX = 'female'
SRC = 'female_base.jpg'                                 # Director's store asset 1cffd694c43cc74f... (= src/female_base_ref.jpg)
MASTER = 'white_master_23be4cc78193.png'                # look reference, ochre/old/portrait-female/base_coat.png (same archive as the male's)
MISSED_CLAWS = [dict(seed=(160, 800), box=(150, 791, 167, 823)),    # hind-near outer claw, open at the root, not in the archived mask
                dict(seed=(863, 795), box=(855, 786, 872, 819))]    # front-near inner claw, idem
MOUTH_BOX = (1012, 208, 1106, 242)
M_EXCL = [('ge', 1098, 'lt', 217), ('ge', 1101, 'gt', 230)]
MOUTH_SEEDS = [(1030, 225), (1096, 225)]               # corner gape, far corner wedge
SOFT_RIM = (1040, 228)
DARK_REGION = (995, 186, 1130, 262)
MOUTH_ZONE = (995, 180, 1130, 262)
WASH_BOX = (1003, 203, 1055, 248)
POCKET_BOX = (980, 170, 1140, 275)
FACE_PROTECT = (935, 250)
GRAIN_Y = 470
PAW_Y = 735
TUFT = (215, 360, 460)
N_CLAWS = 14
# hand-verified against the drawing at 4x (v2.9): 4 hind-near, 3 hind-far, 4 front-near, 3 front-far
CLAW_INV = {'hind-near #1 (outer, v2.9 added)': (158, 803), 'hind-near #2': (201, 801), 'hind-near #3': (231, 797), 'hind-near #4 (inner)': (241, 794),
            'hind-far #1': (435, 790), 'hind-far #2': (467, 786), 'hind-far #3': (487, 780),
            'front-near #1': (768, 806), 'front-near #2': (812, 805), 'front-near #3': (844, 800), 'front-near #4 (inner, v2.9 added)': (864, 798),
            'front-far #1': (960, 796), 'front-far #2': (995, 792), 'front-far #3': (1015, 787)}
SABER_INV = {'near saber': (1051, 270), 'far saber': (1085, 289)}
UNDERNOSE_POCKET = (1089, 220, 1100, 223)              # same under-nose pocket as the male's
C2_MIN_REGIONS = 12
FAR_LEGS = [((380, 600), (280, 440, 500, 830)), ((900, 650), (800, 470, 1000, 830))]
SNAP_V29 = 'v2.9-before-volume/female'
VOL_LIT_X = (300, 850); VOL_BELLY_X = (500, 650); VOL_BELLY_YMAX = 600
# v3.2 BOLD shading hints
CHEST_BOX = (760, 230, 1000, 480)
CAST_REACH = 78
CAST_DX = 0.0                  # her head sits right of the neck: a down-right cast would fall off the body, so it drops straight down
FACE_CALM = (945, 95, 1065, 205)   # v3.3: cheek / under-eye only (soft ellipse)
BELLY = [(380, 445), (430, 460), (480, 488), (560, 492), (640, 490), (700, 480), (800, 478), (900, 470), (960, 455)]
SHOULDER_LINE = [(668, 170), (661, 250), (656, 330), (655, 400), (660, 465)]
RIB_LINE = [(405, 250), (425, 305), (450, 352), (482, 390), (525, 420), (580, 440)]
HAUNCH_X = 250
MANE_UNDER = [(898, 110), (912, 185), (928, 222), (965, 230), (1012, 222)]
NECK_X0 = 880
# v3.3 ANATOMY hints
BELLY_TERM = [(430, 314), (450, 340), (470, 363), (490, 383), (510, 399), (530, 411), (550, 420), (570, 425), (590, 426), (610, 424), (630, 418), (650, 409), (670, 396), (700, 404), (760, 416), (820, 418), (880, 405), (940, 388)]   # v3.3 female: rounder ribcage arc (parabola) - straight diagonal before
CRESCENTS = {'thigh_back': ([(224, 286), (210, 322), (202, 362), (201, 405)], 27, 0.35),
             'hamstring': ([(201, 385), (200, 435), (204, 490), (218, 548)], 38, 0.35),   # v3.3 female: two scalloped muscle crescents
             'haunch': ([(382, 262), (396, 305), (418, 342), (446, 372), (470, 394)], 24, 0.45),
             'scapula': ([(688, 262), (712, 278), (734, 300), (748, 328), (754, 362)], 15, 0.0),
             'triceps': ([(661, 325), (667, 370), (676, 410), (692, 440), (715, 458)], 20, 0.4)}
FACE_CRESCENTS = {'brow': ([(1001, 113), (1018, 113), (1036, 113), (1052, 117)], 5),
                  'muzzle': ([(1044, 150), (1064, 160), (1086, 168)], 8),
                  'cheekbone': ([(976, 155), (996, 171), (1020, 181), (1040, 185), (1054, 182)], 9),
                  'jaw': ([(950, 211), (972, 216), (994, 218)], 10)}

CRES_SHARP = {'thigh_back': 1.2, 'hamstring': 1.2, 'scapula': 1.3}   # v3.3 female: rounder crescent bellies (her back outline is straighter)

HEAD_LIT = (935, 40, 1120, 240)   # v3.3: soft ellipse over the head - lit by default, face planes from FACE_CRESCENTS

# ---- v3.4 DEPTH MAP (depth34.py): primitives on the drawing's anatomy. ell: (name, cx, cy, ax, ay, height c, z0, rot deg);
# tube: (name, polyline, radii, z0, kh). z0 = depth offset (near side high, far limbs low). Units px.
DEPTH = dict(
    ell=[('trunk', 528, 338, 348, 168, 150, 0, -2), ('forequarter', 765, 330, 135, 195, 120, 35, 5),
         ('neck', 872, 240, 100, 148, 88, 40, -15), ('chest', 900, 405, 84, 138, 34, 55, 0),
         ('skull', 995, 135, 98, 92, 55, 103, 0), ('muzzle', 1088, 190, 58, 52, 34, 130, 0),
         ('jaw', 1042, 236, 64, 22, 16, 108, 4),
         ('ear_n', 890, 78, 34, 40, 24, 100, -10), ('ear_f', 1062, 62, 24, 24, 14, 80, 0),
         ('tuft', 152, 425, 40, 28, 26, 10, 0),
         ('nh_paw', 180, 785, 68, 28, 30, 70, 0), ('fh_paw', 430, 772, 62, 26, 24, -80, 0),
         ('nf_paw', 800, 785, 86, 30, 32, 82, 0), ('ff_paw', 982, 780, 56, 28, 26, -70, 0)],
    tube=[('tail', [(245, 250), (212, 300), (188, 355), (168, 405), (150, 430)], [24, 20, 18, 17, 20], 20, 1.0),
          ('nh_gaskin', [(335, 495), (255, 572), (168, 612)], [58, 42, 33], 60, 1.0),
          ('nh_shank', [(150, 610), (150, 690), (166, 760)], [36, 34, 36], 62, 1.0),
          ('fh_leg', [(405, 470), (378, 560), (372, 650), (402, 748)], [60, 48, 38, 36], -90, 1.0),
          ('nf_arm', [(732, 505), (746, 600), (758, 700), (775, 760)], [58, 46, 40, 40], 72, 1.0),
          ('ff_leg', [(900, 470), (900, 600), (905, 700), (930, 760)], [52, 46, 42, 42], -80, 1.0)],
    bump=[('brow', 1018, 104, 44, 13, 9, -6), ('cheek', 1012, 160, 62, 28, 10, 8),
          ('ribcage', 592, 330, 172, 128, 80, -6), ('haunch', 300, 365, 118, 150, 42, 10),
          ('scapula', 742, 280, 82, 160, 38, 8), ('triceps', 712, 448, 60, 78, 34, 0), ('elbow', 716, 508, 46, 40, 20, 0)],
    dent=[],
    base=(-70.0, 60.0, 60.0), k=28.0, rim=(26.0, 22.0), crease=6.0, smooth=2.5, cast_t=70, cast_bias=3.0, prof=0.85, prof_tube=0.6, smooth_parts=9.0)
DEPTH_LIGHT = (-0.62, -0.62, 0.58)
DEPTH_Q = dict(wrap=0.30, cast_k=0.55, ao_k=0.5, deep_k=0.30, deep_range=150.0, q1=53, q2=21, qh=91, qh2=98, ss=4,
               jag_px=2.5, wob_px=4.0, gmin=0.006, cap=30.0, minc=300, holes=300, rim_w=4.0, rim_t=0.35, form_keep=0.35, ao_edge=22.0, drops=(0.33, 0.22, 0.14), blur2=4.0, gmin2=0.012, calm=[(1020, 150, 105, 95, 0.35)])

# v3.4 depth-gate zones (checks only)
DEP_BARREL_X = (440, 640)
DEP_LEG_ROWS = {'near_foreleg': (570, 680, 700, 800), 'near_hind_shank': (625, 700, 105, 200)}

# v3.5 cleanup pass (depth34.cel): leg taper, joint occlusion, calm zones, soft terminator, de-spiked deep step, one connected lit plane
CLEAN35 = dict(leg_y0=20, leg_k=0.30, leg_p=1.3,
               joints=[('nf_elbow', 722, 508, 16, 12, 0.22), ('nf_wrist', 768, 735, 18, 9, 0.22), ('ff_elbow', 900, 480, 16, 12, 0.20),
                       ('ff_wrist', 922, 738, 18, 9, 0.20), ('nh_hock', 160, 614, 14, 12, 0.30), ('fh_hock', 378, 655, 14, 12, 0.22)],
               zones=[(900, 300, 110, 130, 28.0, 0.13)], soft_px=1.5, edge_blur=0.9, s2_open=4, s2_min=500, s2_min_body=1500,
               hi_sig=16.0, top_k=0.20, top_d=90.0, strip_k=0.25, strip_d=28.0, hi_q=74, hi_ymax=-60, hi_close=13, hi_min=1500, hi2_q=80, hi2_min=300, hi2_n=2)
LEG_TAPER = {'near_foreleg': (700, 800, 530, 600, 670, 735), 'near_hind': (105, 210, 560, 620, 670, 735)}   # x0, x1, upper band y, lower band y (checks only)

# v3.6 fur flow (fur36.py): researched big-cat flow anchors (x, y, deg = atan2(dy, dx) in image coords, radius) - head right
FUR36 = dict(
    anchors=[('forehead', 1000, 100, 186, 45), ('cheek', 1010, 185, 160, 40), ('muzzle', 1080, 180, 175, 30),
             ('nape', 900, 120, 120, 60), ('neck', 870, 200, 108, 70), ('throat', 960, 300, 96, 60), ('chest', 915, 420, 92, 60),
             ('withers', 690, 220, 172, 70), ('scapula', 760, 300, 108, 70), ('upper_arm', 750, 470, 95, 60), ('fore_near', 760, 650, 90, 70),
             ('fore_far', 910, 620, 90, 70), ('back', 520, 240, 176, 90), ('barrel_hi', 540, 320, 168, 90), ('barrel_lo', 560, 420, 142, 80),
             ('belly', 600, 490, 118, 70), ('flank', 400, 420, 135, 70), ('croup', 330, 250, 165, 70), ('haunch', 290, 370, 118, 70),
             ('thigh', 250, 480, 105, 70), ('hind_near', 170, 660, 92, 70), ('hind_far', 390, 650, 92, 70), ('tail', 185, 340, 118, 45)],
    flow=dict(edge_px=4, st_sig=10.0, anchor_k=0.45, smooth=10.0, dens_q=60),
)
FUR36.update(
    jag_keep=0.30, wob_k=1.4,                       # isotropic noise serration mostly replaced by flow clumps
    amp_leg=0.35, amp_face=0.0, amp_calm=0.15,         # short leg / face fur: shorter clumps (research: legs smooth, short)
    long=[(880, 230, 110, 150, 1.25), (920, 400, 70, 90, 1.15), (560, 480, 170, 50, 1.2), (190, 380, 50, 90, 1.1)],   # mane/neck, chest, belly, tail: long fur
    edge=dict(min_contour=40, lock=0.45, lock_per=(36, 60), space=(5, 8), len=(8, 16), wid=(3, 6), strand_p=0.30, blend=0.7),
    edge2=dict(min_contour=30, lock=0.35, space=(5, 8), len=(6, 12), wid=(2.5, 4.5), strand_p=0.25, blend=0.6),
    edge_hi=dict(min_contour=40, lock=0.35, space=(6, 9), len=(7, 13), wid=(3, 5), strand_p=0.35, blend=0.6),
    fringe=dict(spans=[(465, 675, 478, 546)], space=(6, 10), len=(7, 13), wid=(3, 5), blend=0.5),
    tex_density=0.985, tex_len=7, tex_amp=0.03, fringe_tex=1.5, tex_leg=0.4,
    shine_grow=12, shine=dict(grid=6, p_core=0.6, p_plane=0.10, len=(14, 26), wid=(2.2, 4.2), blend=0.3), shine_floor=0.55, shine_cluster=150, tex_light=0.45,
)

# v3.7 bold pass (Director: v3.6 does not read at the in-game size, creator canvas 566x424 at 1080p = 0.49x)
FUR36['anchors'] = [a for a in FUR36['anchors'] if a[0] != 'barrel_lo'] + [
    ('barrel_lo', 560, 420, 132, 80, 0.85), ('barrel_lo2', 520, 440, 126, 65, 0.9), ('barrel_lo3', 625, 450, 120, 55, 0.9),
    ('flank_lo', 440, 435, 130, 55, 0.8), ('midbarrel', 400, 285, 165, 45, 0.6)]   # lower barrel runs DOWN-and-back (force: overrides the belly-crease strokes)
FUR36['flow']['sign_t'] = 0.35                                    # axis ~perpendicular to the researched flow: follow the anchors (no flipped spots)
FUR36.update(
    edge=dict(min_contour=40, shape='lock', lock=0.25, lock_per=(60, 110), space=(12, 20), len=(18, 34), wid=(8, 14), strand_p=0.10, blend=0.5),
    edge2=dict(min_contour=30, shape='lock', lock=0.25, lock_per=(60, 110), space=(12, 18), len=(14, 26), wid=(7, 11), strand_p=0.08, blend=0.45),
    edge_hi=dict(min_contour=40, shape='lock', lock=0.25, lock_per=(60, 110), space=(12, 18), len=(14, 24), wid=(7, 11), strand_p=0.10, blend=0.45),
    fringe7=dict(boxes=[(460, 460, 700, 570, 0, 1), (640, 420, 690, 520, -1, 0.3), (780, 480, 840, 525, 0, 1), (925, 430, 975, 500, 1, 0.2)], lift_h=26, space=(11, 17), len=(16, 28), wid=(8, 12), blend=0.4),
    tex_amp=0.0,                                                  # v3.6 LIC texture off (read as smeared / brushed)
    strokes=dict(grid=16, p=0.45, len=(12, 22), wid=(2.4, 3.4)), stroke_dark=0.14, stroke_light=0.10, stroke_leg=0.4,
    accent=0.06, accent_px=6.0,                                   # darker core just inside the shadow edge: the locks read with contrast
    shine=dict(grid=7, p_core=0.9, p_plane=0.10, len=(16, 28), wid=(3.0, 4.6), blend=0.0), shine_floor=0.8, shine_zones=[],
)
FUR36.update(amp_leg=0.10, accent=0.08)                           # v3.7: legs = smooth short fur (no locks), stronger edge accent
FUR36['edge']['blend'] = 0.75; FUR36['edge2']['blend'] = 0.6; FUR36['edge_hi']['blend'] = 0.6; FUR36['amp_calm'] = 0.0   # half-blended lock edges (EDG1); calm zones stay calm
FUR36['face_wob'] = 3.0

# v3.8 calm pass (Director: v3.7 reads as camouflage at the in-game size; Anna rejected v3.2 for the same)
FUR36['base35'] = dict(sig=1.5)                                   # v3.5's calm light/shadow/lit-plane masks are the base shapes
for _k in ('edge', 'edge2', 'edge_hi'): FUR36[_k]['strand_p'] = 0.0   # one clean row of clumps per edge, no stray flicks
FUR36.pop('strokes', None); FUR36['accent'] = 0.0                 # interiors flat: no strand strokes, no edge accent gradient
FUR36['fringe7'].update(lift_h=22, space=(28, 36), len=(30, 38), wid=(26, 32), taper=40, band_locks=False)   # few big separate tufts, band eases out
FUR36['shine8'] = dict(zones=[(265, 255, 55, 30, 5), (430, 225, 70, 22, 5), (735, 165, 45, 40, 5)], gap=14, len=(48, 72), wid=(6.5, 9.0), clip_max=0.10)   # zones: (cx, cy, ax, ay, max streaks)
FUR36['edge'].update(len=(12, 22), wid=(8, 12), lock=0.15); FUR36['edge2'].update(len=(10, 18), wid=(7, 10), lock=0.15)   # v3.8: shorter, even row (calm at 0.49x)
FUR36['edge_hi'].update(len=(10, 18), wid=(7, 10), lock=0.15)
FUR36['fringe7'].update(space=(36, 46), wid=(34, 42))             # v3.8: fewer, bigger tufts
FUR36['shine8'].update(gap=18, len=(56, 84), wid=(10.0, 13.0))   # v3.8: wide enough to survive the 0.49x in-game downscale
FUR36['shine8'].update(gap=26, clip_max=0.04)                     # v3.8: separate streaks, none visibly cut
FUR36['fringe7']['vgap_tone'] = True                             # v3.8: V-gaps keep the tone that was there (no deep triangles on lit chest fur)
