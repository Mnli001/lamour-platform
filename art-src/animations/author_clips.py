# L'AMOUR animation clips, authored from scratch in Blender (no third-party motion data).
#
#   blender -b art-src/characters/build/male_m1.blend   --python art-src/animations/author_clips.py -- <clip> <out.glb>
#   blender -b art-src/characters/build/female_f1.blend --python art-src/animations/author_clips.py -- waltz_follow <out.glb>
#
# The .blend is only read: nothing is saved back. Every object except the Rig is removed in memory, the clip is
# keyed as FK poses + IK foot targets (feet stay planted, no sliding), baked to plain FK with visual keying, and
# exported as an animation-only GLB (bones + one animation, no mesh). Clips are in place except waltz, whose box
# step returns to its start each loop. Convention while authoring: Blender armature space, +Z up, character
# faces -Y, character's left is +X. Angles are degrees about rest-aligned axes (see q_rest()).
import bpy, sys, math
from mathutils import Vector, Quaternion, Matrix

argv = sys.argv[sys.argv.index("--") + 1:]
CLIP, OUT = argv[0], argv[1]
FPS = 30
scene = bpy.context.scene
scene.render.fps = FPS
rig = bpy.data.objects["Rig"]
seat_z = bpy.data.objects["anchor_seat"].matrix_world.translation.z if "anchor_seat" in bpy.data.objects else None
for o in list(bpy.data.objects):
    if o is not rig:
        bpy.data.objects.remove(o, do_unlink=True)
rig.animation_data_clear()
B = rig.data.bones
P = rig.pose.bones
for pb in P:
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = Quaternion()
    pb.location = Vector()
    pb.constraints.clear() if hasattr(pb.constraints, "clear") else None

X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
HIP_Z = B["root"].head_local.z
ANKLE_Z = B["foot.L"].head_local.z
LEG = (B["upperleg01.L"].head_local - B["foot.L"].head_local).length
K = LEG / 0.86            # stride scale relative to the m1 leg the numbers were tuned on
SEAT_Z = seat_z if seat_z is not None else HIP_Z - 0.08


def q_rest(bone, rots):
    """Local pose quaternion that rotates `bone` by `rots` = [(axis, deg), ...] applied in order about
    armature axes as they were at rest (so children ride along with their posed parent)."""
    q = Quaternion()
    for ax, d in rots:
        q = Quaternion(ax, math.radians(d)) @ q
    r = B[bone].matrix_local.to_quaternion()
    return r.inverted() @ q @ r


def sm(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


TAU = 2 * math.pi
cos, sin = math.cos, math.sin


def lr(side, l, r):
    return l if side == "L" else r


# ----------------------------------------------------------------------------------------------- pose builders
def arms_down(pose, swing_l, swing_r, elbow_l, elbow_r, lower=74.0, out=0.0, clav=3.0):
    """Arms hanging naturally close to sides without clipping skirt. swing > 0 = backwards."""
    for s, sw, el in (("L", swing_l, elbow_l), ("R", swing_r, elbow_r)):
        sg = lr(s, 1, -1)
        pose[f"clavicle.{s}"] = [(Y, sg * clav)]
        pose[f"upperarm01.{s}"] = [(Y, sg * (lower - out)), (X, sw)]
        pose[f"lowerarm01.{s}"] = [(Z, -sg * el)]
        pose[f"wrist.{s}"] = [(Z, -sg * 4), (X, sw * 0.12)]


def relaxed_hands(pose, curl=18.0):
    for s in "LR":
        sg = lr(s, 1, -1)
        for f in range(2, 6):
            for j in range(1, 4):
                pose[f"finger{f}-{j}.{s}"] = [(Y, sg * curl * (0.7 + 0.15 * f / 5) * (1.0 if j > 1 else 0.6))]
        pose[f"finger1-2.{s}"] = [(Y, sg * 8)]


def gait(phi, side, stance, A, lift, swing_shape="walk"):
    """Ankle target (forward, up, pitch) of one foot, in-place gait. phi in [0,1); foot `side` strikes at 0."""
    ph = (phi + (0.0 if side == "L" else 0.5)) % 1.0
    if ph < stance:                                   # stance: foot slides back at constant ground speed
        s = ph / stance
        fwd = A * (1 - 2 * s)
        pitch = -12 * (1 - sm(s / 0.18)) if s < 0.18 else 0.0            # heel strike, toe up
        if s > 0.6:
            pitch = 34 * sm((s - 0.6) / 0.4) * (1.0 if swing_shape == "walk" else 0.9)   # heel rise, pivot on ball
        up = 0.0
        if pitch > 0:
            ball = 0.13 * K
            p = math.radians(pitch)
            fwd += ball * (1 - cos(p))
            up = ball * sin(p)
        elif pitch < 0:
            up = 0.07 * K * sin(math.radians(-pitch)) * 0.5
        return fwd, up, pitch
    s = (ph - stance) / (1 - stance)                    # swing
    if swing_shape == "run":
        fwd = -A + 2 * A * sm(s) - 0.18 * K * sin(math.pi * s) * (1 - s) ** 1.5
        up = lift * sin(math.pi * min(1, s * 1.15)) ** 1.3 if s * 1.15 < 1 else 0.0
        pitch = 34 * (1 - sm(s / 0.35)) + (-8) * sm((s - 0.6) / 0.4)
    else:
        e = sm(s)
        fwd = -A + 2 * A * e
        up = lift * sin(math.pi * s) ** 1.2 + 0.03 * K * (1 - s) ** 3
        pitch = 34 * (1 - sm(s / 0.3)) - 12 * sm((s - 0.65) / 0.35)
    return fwd, up, pitch


def walk_like(t, T, *, A, lift, stance, bob, sway, hip_drop, yaw, arm, elbow, lean, shape="walk", hold=None):
    phi = (t / T) % 1.0
    feet = {}
    for s in "LR":
        fwd, up, pitch = gait(phi, s, stance, A, lift, shape)
        feet[s] = (Vector((lr(s, 1, -1) * 0.105 * K, -fwd, ANKLE_Z + up)), pitch)
    c = cos(TAU * phi)
    if shape == "run":
        z = -hip_drop - bob * cos(2 * TAU * (phi - stance / 2))
    else:
        z = -hip_drop + bob * cos(2 * TAU * (phi - stance / 2))
    root = Vector((sway * cos(TAU * (phi - stance / 2)), 0, z))
    pose = {
        "root": [(Z, -yaw * c)],
        "spine05": [(X, lean * 0.4), (Z, yaw * 0.35 * c)],
        "spine03": [(X, lean * 0.3), (Z, yaw * 0.45 * c)],
        "spine01": [(X, lean * 0.3 - 1.5 * cos(2 * TAU * phi)), (Z, yaw * 0.5 * c)],
        "neck01": [(X, -lean * 0.5), (Z, -yaw * 0.25 * c)],
        "head": [(X, -lean * 0.4 + 1.0 * cos(2 * TAU * (phi - stance / 2)))],
    }
    sw = arm * c
    arms_down(pose, sw - arm * 0.15, -sw - arm * 0.15,
              elbow + elbow * 0.45 * max(0, -c), elbow + elbow * 0.45 * max(0, c),
              lower=72 if shape == "run" else 74, clav=2.0 if shape == "run" else 3.0)
    if hold:          # hand-holding: holding arm reaches naturally out and gently forward
        s = hold
        sg = lr(s, 1, -1)
        pose[f"clavicle.{s}"] = [(Y, sg * 2.0)]
        pose[f"upperarm01.{s}"] = [(Y, sg * 67), (X, -12 + 2.5 * sg * c)]
        pose[f"lowerarm01.{s}"] = [(Z, -sg * 16)]
        pose[f"wrist.{s}"] = [(X, -8)]
    relaxed_hands(pose, 26 if shape == "run" else 19)
    return root, pose, feet


# ----------------------------------------------------------------------------------------------- clips
def clip_idle(t):
    T = 6.0
    phi = t / T
    br = sin(TAU * 2 * phi)                       # two breaths per loop
    shift = sin(TAU * phi)
    root = Vector((0.014 * K * shift, 0, -0.012 - 0.004 * br))
    pose = {
        "root": [(Y, -1.2 * shift), (Z, 1.5 * sin(TAU * phi + 0.6))],
        "spine05": [(Y, 1.0 * shift)],
        "spine03": [(X, -0.8 * br)],
        "spine01": [(X, 1.0 - 1.4 * br), (Y, 0.4 * shift)],
        "neck01": [(Z, 4 * sin(TAU * phi + 1.1)), (X, 1.0)],
        "head": [(Z, 3 * sin(TAU * phi + 1.4)), (Y, 1.5 * sin(TAU * phi * 2 + 0.3)), (X, -1.5 + 0.8 * br)],
    }
    arms_down(pose, -2 + 1.2 * br, -2 + 1.2 * br, 9 + br, 9 + br, lower=74, clav=3.0 - 0.8 * br)
    relaxed_hands(pose, 18)
    feet = {s: (Vector((lr(s, 1, -1) * 0.125 * K, lr(s, -0.02, 0.03), ANKLE_Z)), 0.0) for s in "LR"}
    return root, pose, feet


def clip_walk(t):
    # ER-10 repaired: relaxed shoulders, natural elbows (~10 deg), zero hand stiffness
    return walk_like(t, 1.1, A=0.30 * K, lift=0.055 * K, stance=0.62, bob=0.014 * K, sway=0.022 * K,
                     hip_drop=0.035 * K, yaw=5, arm=12, elbow=7, lean=2.5)


def clip_run(t):
    return walk_like(t, 0.70, A=0.22 * K, lift=0.20 * K, stance=0.36, bob=0.028 * K, sway=0.012 * K,
                     hip_drop=0.055 * K, yaw=8, arm=30, elbow=74, lean=9, shape="run")


def clip_hold_hand_walk(t):
    return walk_like(t, 1.1, A=0.28 * K, lift=0.05 * K, stance=0.62, bob=0.012 * K, sway=0.018 * K,
                     hip_drop=0.035 * K, yaw=4, arm=11, elbow=7, lean=2, hold="R")


def clip_hold_hand_walk_l(t):
    return walk_like(t, 1.1, A=0.28 * K, lift=0.05 * K, stance=0.62, bob=0.012 * K, sway=0.018 * K,
                     hip_drop=0.035 * K, yaw=4, arm=11, elbow=7, lean=2, hold="L")


def clip_turn(t, dir_sgn=1.0):
    """Subtle in-place step turn (+1 = turn left, -1 = turn right, 0.80 s loop)."""
    T = 0.80
    phi = (t / T) % 1.0
    stepL = max(0.0, sin(TAU * phi))
    stepR = max(0.0, -sin(TAU * phi))
    lead = dir_sgn * 10.0 * sin(TAU * phi)
    root = Vector((0.016 * K * sin(TAU * phi), 0, -0.014 - 0.008 * abs(sin(TAU * phi))))
    pose = {
        "root": [(Z, lead * 0.4)],
        "spine05": [(Z, lead * 0.4)],
        "spine03": [(Z, lead * 0.5)],
        "spine01": [(Z, lead * 0.4), (X, 2.0)],
        "neck01": [(Z, lead * 0.6)],
        "head": [(Z, lead * 0.5)],
    }
    arms_down(pose, 4 * sin(TAU * phi), -4 * sin(TAU * phi), 11, 11, lower=74, clav=3.0)
    relaxed_hands(pose, 18)
    feet = {
        "L": (Vector((0.12 * K, -0.03 * K * stepL, ANKLE_Z + 0.045 * K * stepL)), 12 * stepL),
        "R": (Vector((-0.12 * K, -0.03 * K * stepR, ANKLE_Z + 0.045 * K * stepR)), 12 * stepR),
    }
    return root, pose, feet


def clip_sit_transition(t, sit_down=True):
    """Smooth standing <-> seated transition (1.40 s, non-looping)."""
    T = 1.40
    u_raw = min(1.0, max(0.0, t / T))
    u = sm(u_raw) if sit_down else sm(1.0 - u_raw)
    thigh = (B["upperleg01.L"].head_local - B["lowerleg01.L"].head_local).length
    arc = sin(math.pi * u)
    # Pelvis shifts forward/leans as weight leaves/returns to feet, then settles onto seat
    z_sit = (0.46 - SEAT_Z)
    root = Vector((
        0.014 * K * (1 - u),
        0.02 * u + 0.055 * arc,
        -0.012 * (1 - u) + z_sit * (u ** 1.15) - 0.025 * arc,
    ))
    pose = {
        "upperleg01.L": [(X, -86 * u), (Y, -4 * u)],
        "upperleg01.R": [(X, -86 * u), (Y, 4 * u)],
        "spine05": [(X, -6 * u + 8 * arc)],
        "spine03": [(X, 2 * u + 10 * arc)],
        "spine01": [(X, 1 * (1 - u) + 3 * u + 10 * arc)],
        "neck01": [(X, 1 * (1 - u) + 4 * u - 5 * arc)],
        "head": [(X, -1.5 * (1 - u) + 2 * u - 5 * arc)],
    }
    for s in "LR":
        sg = lr(s, 1, -1)
        pose[f"clavicle.{s}"] = [(Y, sg * (3.0 * (1 - u) + 2.0 * u))]
        pose[f"upperarm01.{s}"] = [(Y, sg * (74 + 6 * u)), (X, -2 - 24 * u - 14 * arc)]
        pose[f"lowerarm01.{s}"] = [(Z, -sg * (9 + 43 * u + 10 * arc))]
        pose[f"wrist.{s}"] = [(Z, sg * (-4 * (1 - u) + 12 * u))]
    relaxed_hands(pose, 18 + 2 * u)
    # Feet stay planted in early crouch and move smoothly to seated rest
    y_foot = -(thigh + 0.06) * sm(max(0.0, (u - 0.15) / 0.85))
    feet = {s: (Vector((lr(s, 1, -1) * 0.128 * K, y_foot + lr(s, -0.02, 0.03) * (1 - u), ANKLE_Z)), 0.0) for s in "LR"}
    return root, pose, feet


def clip_hold_grip(t, side):
    """ER-11 finger-only grip clip: curls digits cleanly around partner palm."""
    pulse = 2.0 * sin(TAU * (t / 1.0))
    sg = lr(side, 1, -1)
    pose = {}
    for f, base in ((2, 56), (3, 62), (4, 64), (5, 58)):
        pose[f"finger{f}-1.{side}"] = [(Y, sg * (base * 0.78 + pulse))]
        pose[f"finger{f}-2.{side}"] = [(Y, sg * (base * 1.15 + pulse))]
        pose[f"finger{f}-3.{side}"] = [(Y, sg * (base * 0.85))]
    pose[f"finger1-1.{side}"] = [(Y, sg * 24), (X, 16)]
    pose[f"finger1-2.{side}"] = [(Y, sg * 30), (X, 14)]
    pose[f"finger1-3.{side}"] = [(Y, sg * 24)]
    return Vector(), pose, {}


def clip_sit_idle(t):
    T = 6.0
    phi = t / T
    br = sin(TAU * 2 * phi)
    thigh = (B["upperleg01.L"].head_local - B["lowerleg01.L"].head_local).length
    root = Vector((0, 0.02, (0.46 - SEAT_Z) - 0.003 * br))   # seat anchor lands on a 0.46 m seat
    pose = {
        "upperleg01.L": [(X, -86), (Y, -4)], "upperleg01.R": [(X, -86), (Y, 4)],
        "spine05": [(X, -6)], "spine03": [(X, 2 - 0.6 * br)], "spine01": [(X, 3 - 1.2 * br)],
        "neck01": [(X, 4), (Z, 3 * sin(TAU * phi + 1.0))], "head": [(X, 2 + 0.6 * br), (Z, 2 * sin(TAU * phi + 1.3))],
    }
    for s in "LR":                                # hands resting on the thighs
        sg = lr(s, 1, -1)
        pose[f"upperarm01.{s}"] = [(Y, sg * 80), (X, -26 - 0.8 * br)]
        pose[f"lowerarm01.{s}"] = [(Z, -sg * 52)]
        pose[f"wrist.{s}"] = [(Z, sg * 12)]
    relaxed_hands(pose, 20)
    feet = {s: (Vector((lr(s, 1, -1) * 0.13 * K, -(thigh + 0.06), ANKLE_Z)), 0.0) for s in "LR"}
    return root, pose, feet


# Waltz box step, 3/4 at 84 bpm, one box = 6 beats. Lead starts L forward. The follow clip is the same motion seen
# from the follow (rotated 180 degrees, left/right swapped), authored on the follow's own skeleton.
BEAT = 60 / 84
D, W, FX = 0.34, 0.34, 0.095


def lead_box(t):
    k = int(t // BEAT) % 6
    u = (t % BEAT) / BEAT
    body = [(0, 0), (0, -D), (-W, -D), (-W, -D), (-W, 0), (0, 0), (0, 0)]
    feetL = [(FX, 0), (FX, -D), (FX, -D), (FX - W, -D), (FX - W, -D), (FX, 0), (FX, 0)]
    feetR = [(-FX, 0), (-FX, 0), (-FX - W, -D), (-FX - W, -D), (-FX - W, 0), (-FX - W, 0), (-FX, 0)]
    mv = sm(u / 0.62)
    bodyv = sm(u / 0.85)

    def lerp(a, b, e):
        return (a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e)
    fL, fR = lerp(feetL[k], feetL[k + 1], mv), lerp(feetR[k], feetR[k + 1], mv)
    movingL, movingR = feetL[k] != feetL[k + 1], feetR[k] != feetR[k + 1]
    b = lerp(body[k], body[k + 1], bodyv)
    beat_in_bar = k % 3                               # rise and fall: down on 1, up through 2-3, lower at end of 3
    rise = [-0.035 + 0.02 * sm(u / 0.5), -0.015 + 0.03 * sm(u), 0.015 - 0.05 * sm((u - 0.55) / 0.45)][beat_in_bar]
    heel = [0, 12 * sm(u), 12 * (1 - sm((u - 0.55) / 0.45))][beat_in_bar]
    lift = 0.025 * sin(math.pi * min(1, u / 0.62))
    return b, rise, fL, fR, (lift if movingL else 0.0), (lift if movingR else 0.0), heel, k, u


def waltz(t, follow):
    T = BEAT * 6
    phi = (t % T) / T
    b, rise, fL, fR, liftL, liftR, heel, k, u = lead_box(t % T)
    sgn = -1 if follow else 1                         # follow sees everything rotated by 180 degrees
    if follow:
        fL, fR, liftL, liftR = fR, fL, liftR, liftL
    feet = {"L": (Vector((sgn * fL[0], sgn * fL[1], ANKLE_Z + liftL * K + 0.02 * heel / 12)), heel),
            "R": (Vector((sgn * fR[0], sgn * fR[1], ANKLE_Z + liftR * K + 0.02 * heel / 12)), heel)}
    # shared path: both partners travel the same box in metres, whatever their size
    root = Vector((sgn * b[0], sgn * b[1], rise * K - 0.02))
    sway = 3 * sin(TAU * phi * 2)
    pose = {
        "spine05": [(X, -3), (Y, sway * 0.5)],
        "spine03": [(X, -2)],
        "spine01": [(X, -3 if not follow else -6), (Y, sway * 0.5)],
        "neck01": [(Z, 14), (X, -3)],
        "head": [(Z, 10), (X, -4 if not follow else -8)],
    }
    if not follow:
        pose["upperarm01.L"] = [(X, -90), (Y, 22), (Z, -28)]          # raised frame arm, forearm up
        pose["lowerarm01.L"] = [(Z, -100)]
        pose["upperarm01.R"] = [(Y, -48), (Z, 42)]                    # right hand on the follow's shoulder blade
        pose["lowerarm01.R"] = [(Z, 72)]
        pose["wrist.R"] = [(X, 10)]
    else:
        pose["upperarm01.R"] = [(X, 90), (Y, -22), (Z, 28)]
        pose["lowerarm01.R"] = [(Z, 100)]
        pose["upperarm01.L"] = [(Y, 40), (Z, -48)]                    # left hand on the lead's right upper arm
        pose["lowerarm01.L"] = [(Z, -46)]
    relaxed_hands(pose, 14)
    return root, pose, feet


CLIPS = {
    "idle": (clip_idle, 6.0, True),
    "walk": (clip_walk, 1.1, True),
    "run": (clip_run, 0.70, True),
    "turn_left": (lambda t: clip_turn(t, 1.0), 0.80, True),
    "turn_right": (lambda t: clip_turn(t, -1.0), 0.80, True),
    "hold_hand_walk": (clip_hold_hand_walk, 1.1, True),
    "hold_hand_walk_l": (clip_hold_hand_walk_l, 1.1, True),
    "sit_down": (lambda t: clip_sit_transition(t, True), 1.40, False),
    "sit_idle": (clip_sit_idle, 6.0, True),
    "stand_up": (lambda t: clip_sit_transition(t, False), 1.40, False),
    "hold_grip_L": (lambda t: clip_hold_grip(t, "L"), 1.0, True),
    "hold_grip_R": (lambda t: clip_hold_grip(t, "R"), 1.0, True),
    "waltz_lead": (lambda t: waltz(t, False), BEAT * 6, True),
    "waltz_follow": (lambda t: waltz(t, True), BEAT * 6, True),
}
fn, dur, loop = CLIPS[CLIP]
N = round(dur * FPS)
FINGER_ONLY = "L" if CLIP == "hold_grip_L" else ("R" if CLIP == "hold_grip_R" else None)

if FINGER_ONLY:
    for f in range(N + 1):
        t = (f / FPS) % dur if f < N else 0.0
        _, pose, _ = fn(t)
        for pb in P:
            if pb.name.startswith("finger") and pb.name.endswith(f".{FINGER_ONLY}"):
                pb.rotation_quaternion = q_rest(pb.name, pose.get(pb.name, []))
                pb.keyframe_insert("rotation_quaternion", frame=f)
    scene.frame_start, scene.frame_end = 0, N
    bpy.context.view_layer.objects.active = rig
    for o in scene.objects:
        o.select_set(o is rig)
    bpy.ops.object.mode_set(mode="POSE")
    bpy.ops.pose.select_all(action="DESELECT")
    for pb in P:
        if pb.name.startswith("finger") and pb.name.endswith(f".{FINGER_ONLY}"):
            pb.select = True
    bpy.ops.nla.bake(frame_start=0, frame_end=N, only_selected=True, visual_keying=True, clear_constraints=True,
                     use_current_action=True, bake_types={"POSE"})
    bpy.ops.object.mode_set(mode="OBJECT")
else:
    # ----------------------------------------------------------------------------------------------- IK rig for the feet
    targets = {}
    for s in "LR":
        e = bpy.data.objects.new(f"ik_{s}", None)
        scene.collection.objects.link(e)
        e.rotation_mode = "QUATERNION"
        targets[s] = e
        ik = P[f"lowerleg02.{s}"].constraints.new("IK")
        ik.target = e
        ik.chain_count = 4
        ik.use_tail = True
        ik.iterations = 200
        cr = P[f"foot.{s}"].constraints.new("COPY_ROTATION")
        cr.target = e
        for n in (f"upperleg02.{s}", f"lowerleg02.{s}"):              # MakeHuman twist helpers stay put
            P[n].lock_ik_x = P[n].lock_ik_y = P[n].lock_ik_z = True
        P[f"lowerleg01.{s}"].lock_ik_y = P[f"lowerleg01.{s}"].lock_ik_z = True   # knee is a hinge
        P[f"upperleg01.{s}"].lock_ik_y = True                                    # no thigh twist

    foot_rest = {s: B[f"foot.{s}"].matrix_local.to_quaternion() for s in "LR"}
    root_rest = B["root"].matrix_local.copy()

    for f in range(N + 1):
        t = ((f / FPS) % dur if f < N else 0.0) if loop else min(dur, f / FPS)
        root, pose, feet = fn(t)
        for pb in P:
            pb.rotation_quaternion = Quaternion()
            pb.location = Vector()
        for bn, rots in pose.items():
            P[bn].rotation_quaternion = q_rest(bn, rots)
        # root translation is in armature space; convert to the root bone's local frame
        P["root"].location = root_rest.to_3x3().inverted() @ root
        # the slight knee bend gives the IK solver the right bending direction
        for s in "LR":
            P[f"lowerleg01.{s}"].rotation_quaternion = q_rest(f"lowerleg01.{s}", [(X, 25)])
            P[f"upperleg01.{s}"].rotation_quaternion = q_rest(f"upperleg01.{s}", pose.get(f"upperleg01.{s}", [(X, -12)]))
            pos, pitch = feet[s]
            targets[s].location = pos
            targets[s].rotation_quaternion = Quaternion(X, math.radians(-pitch)) @ foot_rest[s] if pitch else foot_rest[s]
            targets[s].keyframe_insert("location", frame=f)
            targets[s].keyframe_insert("rotation_quaternion", frame=f)
            if pitch > 0:                                    # toes stay on the floor while the heel rises
                for tn in range(1, 6):
                    P[f"toe{tn}-1.{s}"].rotation_quaternion = q_rest(f"toe{tn}-1.{s}", [(X, pitch)])
        for pb in P:
            pb.keyframe_insert("rotation_quaternion", frame=f)
            if pb.name == "root":
                pb.keyframe_insert("location", frame=f)

    scene.frame_start, scene.frame_end = 0, N
    bpy.context.view_layer.objects.active = rig
    for o in scene.objects:
        o.select_set(o is rig)
    bpy.ops.object.mode_set(mode="POSE")
    bpy.ops.pose.select_all(action="SELECT")
    bpy.ops.nla.bake(frame_start=0, frame_end=N, only_selected=True, visual_keying=True, clear_constraints=True,
                     use_current_action=True, bake_types={"POSE"})
    bpy.ops.object.mode_set(mode="OBJECT")
    for e in targets.values():
        bpy.data.objects.remove(e, do_unlink=True)
act = rig.animation_data.action
act.name = CLIP
for o in scene.objects:
    o.select_set(o is rig)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_animations=True,
                          export_animation_mode="ACTIVE_ACTIONS", export_def_bones=False,
                          export_force_sampling=(FINGER_ONLY is None),
                          export_optimize_animation_size=True, export_frame_range=True, export_skins=True,
                          export_apply=False, export_extras=False, export_yup=True)
print("AUTHORED", CLIP, N, "frames", OUT)
