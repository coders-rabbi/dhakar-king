# খেলোয়াড়ের (ও পুলিশের) স্পোর্টস বাইক: ব্যবহারকারীর দেওয়া রেফারেন্স ছবি (নীল-কালো ১৫০ সিসি ফেয়ারিং বাইক) অনুযায়ী
# make-models.py থেকে ডাকা হয়: blender --background --python scripts/make-models.py -- bike
#
# মাপ পাশের রেফারেন্স ছবি থেকে: (X, Y) = ছবির (20,130)-(560,470) অংশ ৩ গুণ বড় করা পিক্সেল, বাইকের মুখ বাঁয়ে।
# f(X) = সামনে (মি), u(Y) = মাটি থেকে উঁচু (মি)। চাকার দূরত্ব ১.৪৪ মি।
# বিন্দু (x, সামনে, উপরে); x > 0 = বাইকের বাম দিক (L), x < 0 = ডান (R)
import math
import os

import bmesh
import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

S = 0.001369
L, R = 1, -1


def f(X):
    return (794 - X) * S


def u(Y):
    return (958 - Y) * S


# material: নাম → (রং, রুক্ষতা)। "paint" রং বদলে গেম পুলিশের বাইক বানায় (src/police.ts)
COLORS = {
    "paint": "1a49c4", "bikeRim": "1c4fd0", "bikeBlack": "141519", "bikeMatte": "1c1d21", "bikeGrey": "3c3e44",
    "bikeCarbon": "2a2c31", "bikeSeat": "17171a", "bikeTyre": "151515", "bikeTread": "050505", "bikeGold": "b48a24",
    "bikeChrome": "d8dce0", "bikeSilver": "a9adb2", "bikeDisc": "8f9296", "bikeScreen": "aebdca", "bikeLens": "39424f",
    "bikeLed": "eef4ff", "bikeAmber": "e8960c", "bikeRed": "c20d0d", "bikeWhite": "e6e8ea", "bikeLcd": "8f9a92",
    "bikeRadiator": "70747a",
}


def material(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    h = COLORS[name]
    rgb = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))]
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = 0.5
    m.diffuse_color = (*rgb, 1)
    return m


def mesh(points, faces, mat, sharp=35):
    data = bpy.data.meshes.new("part")
    data.from_pydata([(x, -fw, up) for x, fw, up in points], [], faces)
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(data)
    bm.free()
    for poly in data.polygons:
        poly.use_smooth = True
    data.set_sharp_from_angle(angle=math.radians(sharp))
    data.materials.append(material(mat))
    obj = bpy.data.objects.new("part", data)
    bpy.context.collection.objects.link(obj)
    return obj


def prism(a, b, mat, sharp=30):
    """দুটো সমান সংখ্যার বিন্দুর বহুভুজ জুড়ে বন্ধ আকৃতি"""
    n = len(a)
    tris = tessellate_polygon([[Vector((p[1], p[2], p[0] * 0.001)) for p in a]])
    faces = [tuple(t) for t in tris] + [tuple(i + n for i in t) for t in tris]
    faces += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    return mesh(a + b, faces, mat, sharp)


def side_panel(outline, side, mat, thick=0.012):
    """পাশের পাত: outline = [(X, Y, মাঝ থেকে দূরত্ব)], ছবির পিক্সেলে"""
    outer = [(side * w, f(X), u(Y)) for X, Y, w in outline]
    inner = [(side * (w - thick), f(X), u(Y)) for X, Y, w in outline]
    return prism(outer, inner, mat)


def both(outline, mat, thick=0.012):
    for side in (L, R):
        side_panel(outline, side, mat, thick)


def block(outline, x0, x1, mat):
    """পাশ থেকে দেখা আকৃতি [(X, Y)], x0 থেকে x1 পর্যন্ত চওড়া"""
    return prism([(x0, f(X), u(Y)) for X, Y in outline], [(x1, f(X), u(Y)) for X, Y in outline], mat)


def loft(rings, mat, sharp=40, caps=True):
    """সমান বিন্দুর বন্ধ রিংগুলো পরপর জোড়া"""
    n = len(rings[0])
    points = [p for ring in rings for p in ring]
    faces = []
    for k in range(len(rings) - 1):
        a, b = k * n, (k + 1) * n
        faces += [(a + i, a + (i + 1) % n, b + (i + 1) % n, b + i) for i in range(n)]
    if caps:
        faces += [tuple(range(n)), tuple(range((len(rings) - 1) * n, len(rings) * n))]
    return mesh(points, faces, mat, sharp)


def mirrored_ring(fw, half):
    """half = মাঝ-ওপর থেকে মাঝ-নিচ পর্যন্ত [(x, up)]; দুই পাশে মিলিয়ে বন্ধ রিং"""
    return [(x, fw, up) for x, up in half] + [(-x, fw, up) for x, up in reversed(half[1:-1])]


def body(stations, mat, shape):
    """stations = [(X, ওপরের Y, নিচের Y, অর্ধেক চওড়া)]; shape = [(চওড়ার ভাগ, ওপর থেকে নিচের ভাগ)]"""
    rings = []
    for X, top, bottom, w in stations:
        rings.append(mirrored_ring(f(X), [(w * a, u(top + (bottom - top) * b)) for a, b in shape]))
    return loft(rings, mat)


def tube(path, radius, mat, sides=8):
    """path বরাবর গোল নল; radius সংখ্যা বা প্রতি বিন্দুর তালিকা"""
    pts = [Vector(p) for p in path]
    radii = radius if isinstance(radius, (list, tuple)) else [radius] * len(pts)
    rings, normal = [], None
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if normal is None:
            normal = d.orthogonal()
        normal = (normal - d * normal.dot(d)).normalized()
        other = d.cross(normal)
        rings.append([tuple(p + (normal * math.cos(a) + other * math.sin(a)) * radii[i])
                      for a in (math.tau * k / sides for k in range(sides))])
    return loft(rings, mat, 50)


def rod(a, b, radius, mat, sides=10):
    return tube([a, b], radius, mat, sides)


def revolve(profile, fw, up, mat, segments=48, sharp=40):
    """চাকার অক্ষ (ডান-বাম) ঘিরে ঘোরানো আকৃতি; profile = বন্ধ [(r, x)]"""
    rings = []
    for k in range(segments):
        a = math.tau * k / segments
        rings.append([(x, fw + math.cos(a) * r, up + math.sin(a) * r) for r, x in profile])
    n = len(profile)
    points = [p for ring in rings for p in ring]
    faces = []
    for k in range(segments):
        a, b = k * n, ((k + 1) % segments) * n
        faces += [(a + i, a + (i + 1) % n, b + (i + 1) % n, b + i) for i in range(n)]
    return mesh(points, faces, mat, sharp)


def polar(fw, up, r, deg):
    a = math.radians(deg)
    return fw + math.cos(a) * r, up + math.sin(a) * r


def spoke(fw, up, a0, a1, r0, r1, w0, w1, x, thick, mat):
    """চাকার তলে হাব থেকে রিম পর্যন্ত সরু পাত"""
    out = []
    for r, a, w in ((r0, a0, w0), (r1, a1, w1)):
        p = polar(fw, up, r, a)
        side = math.radians(a + 90)
        out.append((p[0] + math.cos(side) * w, p[1] + math.sin(side) * w))
        out.append((p[0] - math.cos(side) * w, p[1] - math.sin(side) * w))
    quad = [out[0], out[1], out[3], out[2]]
    prism([(x - thick / 2, a, b) for a, b in quad], [(x + thick / 2, a, b) for a, b in quad], mat)


def text(body_text, origin, right, up_dir, height, width, mat="bikeWhite", italic=0.25):
    """লেখা: origin = লেখার মাঝ; right = পড়ার দিক, up_dir = অক্ষরের ওপরের দিক"""
    curve = bpy.data.curves.new("label", "FONT")
    curve.body = body_text
    font = os.path.join(os.environ.get("WINDIR", "C:/Windows"), "Fonts", "arialbd.ttf")
    if os.path.exists(font):
        curve.font = bpy.data.fonts.load(font, check_existing=True)
    curve.size = 1
    curve.resolution_u = 3
    holder = bpy.data.objects.new("label", curve)
    bpy.context.collection.objects.link(holder)
    flat = bpy.data.meshes.new_from_object(holder.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(holder)
    vs = [(v.co.x, v.co.y) for v in flat.vertices]
    x0, x1 = min(v[0] for v in vs), max(v[0] for v in vs)
    y0, y1 = min(v[1] for v in vs), max(v[1] for v in vs)
    o, a, b = Vector(origin), Vector(right).normalized(), Vector(up_dir).normalized()
    points = []
    for vx, vy in vs:
        ky = (vy - y0) / (y1 - y0) - 0.5
        kx = (vx - x0) / (x1 - x0) - 0.5
        points.append(tuple(o + a * (kx * width + ky * height * italic) + b * (ky * height)))
    faces = [tuple(p.vertices) for p in flat.polygons]
    bpy.data.meshes.remove(flat)
    data = bpy.data.meshes.new("label")
    data.from_pydata([(x, -fw, up) for x, fw, up in points], [], faces)
    data.update()
    # সামনের মুখ যেন right × up_dir-এর দিকে থাকে (বাইরে)
    outward = a.cross(b)  # (x, সামনে, উপরে) অক্ষে বাঁহাতি, তাই উল্টো
    want = Vector((-outward.x, outward.y, -outward.z))
    if data.polygons and data.polygons[0].normal.dot(want) < 0:
        data.flip_normals()
    data.materials.append(material(mat))
    obj = bpy.data.objects.new("label", data)
    bpy.context.collection.objects.link(obj)


def side_text(body_text, X, Y, x, height, width, side, rise=0.0, mat="bikeWhite"):
    """পাশের গায়ে লেখা; rise = পেছনের দিকে কতটা ওপরে ওঠে"""
    back = Vector((0, -1, rise)).normalized()
    right = back if side == L else -back
    up_dir = Vector((0, rise, 1)).normalized()
    text(body_text, (side * x, f(X), u(Y)), right, up_dir, height, width, mat)


# ---------- চাকা ----------
FRONT, REAR = (0.72, 0.31), (-0.72, 0.33)


def tyre(fw, up, radius, half):
    rim = 0.236
    h = radius - rim
    profile = [(rim, half * 0.72), (rim + h * 0.35, half), (rim + h * 0.68, half * 0.92), (rim + h * 0.9, half * 0.62),
               (radius, 0), (rim + h * 0.9, -half * 0.62), (rim + h * 0.68, -half * 0.92), (rim + h * 0.35, -half),
               (rim, -half * 0.72)]
    revolve(profile, fw, up, "bikeTyre", 56, 60)
    # বাঁকা খাঁজ, দুই পাশে পালা করে
    line = [(0.008, radius + 0.0004), (half * 0.62, rim + h * 0.9 + 0.0012), (half * 0.9, rim + h * 0.7 + 0.0016)]
    for k in range(22):
        for side in (L, R):
            a0 = k * 360 / 22 + (0 if side == L else 360 / 44)
            path = []
            for i, (x, r) in enumerate(line):
                p = polar(fw, up, r, a0 + i * 5.5)
                path.append((side * x, p[0], p[1]))
            tube(path, [0.0012, 0.0028, 0.0015], "bikeTread", 4)


def alloy(fw, up, half):
    """রিম, পাঁচ জোড়া স্পোক, হাব ও অক্ষ"""
    revolve([(0.244, half), (0.226, half), (0.208, half * 0.45), (0.2, 0), (0.208, -half * 0.45), (0.226, -half),
             (0.244, -half), (0.234, -half * 0.8), (0.234, half * 0.8)], fw, up, "bikeRim", 56)
    for i in range(5):
        a = i * 72 + 90
        for s in (-1, 1):
            spoke(fw, up, a + s * 13, a + s * 11 + 20, 0.05, 0.21, 0.016, 0.012, s * 0.012, 0.018, "bikeRim")
        spoke(fw, up, a, a + 3, 0.04, 0.11, 0.032, 0.016, 0, 0.036, "bikeRim")
    revolve([(0.062, 0.05), (0.062, -0.05), (0.022, -0.07), (0.022, 0.07)], fw, up, "bikeRim", 20)
    rod((-0.14, fw, up), (0.14, fw, up), 0.014, "bikeChrome")
    for side in (L, R):
        rod((side * 0.13, fw, up), (side * 0.148, fw, up), 0.026, "bikeSilver", 6)


def disc(fw, up, x, outer):
    revolve([(outer, x + 0.003), (outer, x - 0.003), (outer * 0.7, x - 0.003), (outer * 0.7, x + 0.003)], fw, up, "bikeDisc", 40)
    for i in range(24):  # ছিদ্র
        p = polar(fw, up, outer * (0.86 if i % 2 else 0.79), i * 15)
        rod((x - 0.0042, *p), (x + 0.0042, *p), 0.006, "bikeBlack", 6)
    for i in range(6):
        spoke(fw, up, i * 60, i * 60 + 18, 0.035, outer * 0.72, 0.013, 0.008, x, 0.005, "bikeSilver")


def wheels():
    tyre(*FRONT, 0.31, 0.056)
    alloy(*FRONT, 0.037)
    disc(*FRONT, -0.066, 0.15)
    block([(352, 650), (396, 662), (404, 722), (366, 738), (348, 700)], -0.098, -0.05, "bikeMatte")  # সামনের ক্যালিপার

    tyre(*REAR, 0.332, 0.078)
    alloy(*REAR, 0.056)
    disc(*REAR, -0.082, 0.112)
    block([(1236, 668), (1296, 660), (1300, 702), (1244, 712)], -0.108, -0.075, "bikeMatte")

    # বাঁ পাশে স্প্রকেট ও চেইন
    fw, up = REAR
    x = 0.088
    revolve([(0.096, x + 0.004), (0.096, x - 0.004), (0.064, x - 0.004), (0.064, x + 0.004)], fw, up, "bikeSilver", 40)
    for i in range(36):
        spoke(fw, up, i * 10, i * 10, 0.095, 0.108, 0.005, 0.002, x, 0.006, "bikeSilver")
    for i in range(6):
        spoke(fw, up, i * 60, i * 60, 0.03, 0.068, 0.013, 0.01, x, 0.007, "bikeSilver")
    for i in range(6):
        p = polar(fw, up, 0.08, i * 60 + 30)
        rod((x - 0.006, *p), (x + 0.006, *p), 0.008, "bikeBlack", 8)
    front = (f(945), u(765))
    path = [polar(*front, 0.036, a) for a in range(90, -100, -30)]  # সামনের ছোট স্প্রকেট (সামনের অর্ধেক)
    path += [polar(fw, up, 0.108, a) for a in range(270, 80, -20)]
    path.append(path[0])
    for p, q in zip(path, path[1:]):
        a, b = Vector((x, *p)), Vector((x, *q))
        count = max(1, round((b - a).length / 0.02))
        for k in range(count):
            s, e = a.lerp(b, (k + 0.08) / count), a.lerp(b, (k + 0.82) / count)
            rod(tuple(s), tuple(e), 0.0072, "bikeSilver" if k % 2 else "bikeDisc", 4)
    rod((0.07, *front), (0.1, *front), 0.034, "bikeMatte", 14)


# ---------- সামনের ফর্ক, মাডগার্ড, হ্যান্ডেল ----------
FORK_TOP = (0.43, 1.0)


def fork_at(t, x):
    return (x, FRONT[0] + (FORK_TOP[0] - FRONT[0]) * t, FRONT[1] + (FORK_TOP[1] - FRONT[1]) * t)


def front_end():
    for side in (L, R):
        x = side * 0.096
        rod(fork_at(-0.045, x), fork_at(0.18, x), 0.027, "bikeMatte", 12)
        rod(fork_at(0.17, x), fork_at(0.31, x), 0.021, "bikeChrome", 14)
        rod(fork_at(0.3, x), fork_at(0.34, x), 0.033, "bikeMatte", 14)
        rod(fork_at(0.34, x), fork_at(1.0, x), 0.03, "bikeGold", 14)
        rod(fork_at(1.0, x), fork_at(1.03, x), 0.026, "bikeChrome", 14)
    for t in (0.76, 0.96):  # ট্রিপল ক্ল্যাম্প
        a, b = fork_at(t, 0), fork_at(t + 0.045, 0)
        loft([[(x, fw + df, up) for x, df in ((-0.13, -0.02), (-0.1, 0.035), (0.1, 0.035), (0.13, -0.02), (0.07, -0.07), (-0.07, -0.07))]
              for _, fw, up in (a, b)], "bikeMatte")
    rod(fork_at(0.98, 0), fork_at(1.04, 0), 0.02, "bikeChrome")

    # মাডগার্ড: চাকার ওপর ধনুক, দুই পাশে ফর্ক ঢাকা পাত
    rings = []
    for a, r, w in ((48, 0.352, 0.03), (60, 0.356, 0.064), (76, 0.352, 0.082), (94, 0.346, 0.082), (108, 0.34, 0.07), (118, 0.332, 0.045)):
        arc = [(-1, -0.035), (-0.72, -0.006), (0, 0.006), (0.72, -0.006), (1, -0.035)]
        outer = [(w * k, *polar(*FRONT, r + dr, a)) for k, dr in arc]
        inner = [(w * k, *polar(*FRONT, r + dr - 0.01, a)) for k, dr in reversed(arc)]
        rings.append(outer + inner)
    loft(rings, "paint")
    both([(236, 502, 0.083), (330, 500, 0.09), (312, 560, 0.132), (284, 628, 0.132), (250, 662, 0.128), (238, 640, 0.126), (246, 566, 0.118)], "paint", 0.008)
    both([(322, 500, 0.088), (384, 528, 0.095), (452, 590, 0.105), (500, 668, 0.105), (496, 690, 0.1), (430, 636, 0.1), (366, 596, 0.11), (330, 566, 0.115)], "paint", 0.008)
    for side in (L, R):
        for X, Y in ((258, 590), (250, 636)):
            rod((side * 0.126, f(X), u(Y)), (side * 0.14, f(X), u(Y)), 0.009, "bikeSilver", 8)

    # ক্লিপ-অন হ্যান্ডেল, গ্রিপ, সুইচ ও লিভার
    for side in (L, R):
        rod((side * 0.1, 0.455, 0.962), (side * 0.27, 0.418, 0.962), 0.015, "bikeSilver")
        rod((side * 0.265, 0.419, 0.962), (side * 0.375, 0.394, 0.958), 0.021, "bikeSeat", 12)
        rod((side * 0.373, 0.394, 0.958), (side * 0.398, 0.389, 0.957), 0.017, "bikeSilver", 12)
        block([(488, 235), (530, 243), (526, 283), (486, 276)], min(side * 0.215, side * 0.262), max(side * 0.215, side * 0.262), "bikeMatte")
        tube([(side * 0.215, 0.46, 0.978), (side * 0.25, 0.485, 0.972), (side * 0.31, 0.477, 0.962), (side * 0.37, 0.452, 0.955)],
             [0.011, 0.008, 0.007, 0.006], "bikeMatte", 8)
        # ব্রেক-ক্লাচের তার
        tube([(side * 0.21, 0.45, 0.99), (side * 0.16, 0.53, 1.0), (side * 0.11, 0.55, 0.9), (side * 0.075, 0.54, 0.74)], 0.006, "bikeMatte", 6)
    block([(470, 200), (510, 206), (506, 228), (468, 224)], -0.215, -0.145, "bikeMatte")  # ব্রেক অয়েলের পাত্র
    rod((-0.245, f(504), u(240)), (-0.245, f(504), u(228)), 0.011, "bikeRed")  # কিল সুইচ

    # ডিজিটাল মিটার ও চাবি
    prism([(-0.1, 0.565, 0.995), (0.1, 0.565, 0.995), (0.09, 0.615, 1.065), (-0.09, 0.615, 1.065)],
          [(-0.1, 0.595, 0.975), (0.1, 0.595, 0.975), (0.09, 0.645, 1.045), (-0.09, 0.645, 1.045)], "bikeMatte")
    prism([(-0.078, 0.564, 1.006), (0.078, 0.564, 1.006), (0.072, 0.598, 1.053), (-0.072, 0.598, 1.053)],
          [(-0.078, 0.568, 1.003), (0.078, 0.568, 1.003), (0.072, 0.602, 1.05), (-0.072, 0.602, 1.05)], "bikeLcd")


# ---------- সামনের কাউল, হেডলাইট, উইন্ডস্ক্রিন, আয়না ----------
def sheet(rows, mat, thick=0.008):
    """rows = প্রতিটা আড়াআড়ি রেখার বিন্দু (সমান সংখ্যা); পাতলা বাঁকা পাত"""
    rings = []
    for row in rows:
        rings.append(list(row) + [(x, fw - thick * 0.4, up - thick) for x, fw, up in reversed(row)])
    loft(rings, mat, 40)


def curve_row(X, points):
    """points = মাঝ থেকে বাইরে [(x, Y, পেছনে সরা পিক্সেল)]"""
    half = [(x, f(X + back), u(Y)) for x, Y, back in points]
    return [(-x, fw, up) for x, fw, up in reversed(half[1:])] + half


def mirrors():
    for side in (L, R):
        def p(x, fw, up):
            return (side * x, fw, up)
        tube([p(0.17, f(300), u(215)), p(0.22, f(235), u(190)), p(0.315, f(232), u(105))], [0.017, 0.012, 0.012], "bikeMatte")
        back = [p(0.262, f(262), u(62)), p(0.3, f(262), u(28)), p(0.43, f(268), u(52)), p(0.405, f(276), u(106)), p(0.3, f(272), u(110))]
        nose_pt = [(x, fw + 0.055, up) for x, fw, up in back]
        centre = Vector(p(0.34, f(238), u(75)))
        cap = [tuple(Vector(v).lerp(centre, 0.45) + Vector((0, 0.03, 0))) for v in nose_pt]
        loft([back, nose_pt, cap], "bikeBlack", 30)
        glass = [tuple(Vector(v).lerp(Vector(p(0.34, f(268), u(72))), 0.14) - Vector((0, 0.002, 0))) for v in back]
        prism(glass, [(x, fw - 0.003, up) for x, fw, up in glass], "bikeChrome")


def widen(build, k):
    """build যা বানায় তা ডান-বামে k গুণ চওড়া"""
    before = set(bpy.context.collection.objects)
    build()
    for obj in set(bpy.context.collection.objects) - before:
        for v in obj.data.vertices:
            v.co.x *= k


def nose():
    # হেডলাইটের ওপরের নীল গা
    sheet([
        curve_row(178, [(0, 326, 0), (0.035, 322, 2), (0.075, 318, 12), (0.12, 316, 30)]),
        curve_row(212, [(0, 280, 0), (0.06, 272, 0), (0.12, 274, 14), (0.172, 298, 36)]),
        curve_row(262, [(0, 240, 0), (0.08, 230, 0), (0.155, 238, 12), (0.208, 280, 34)]),
        curve_row(300, [(0, 222, 0), (0.09, 214, 0), (0.168, 226, 14), (0.215, 272, 40)]),
        curve_row(338, [(0, 224, 0), (0.09, 216, 0), (0.165, 232, 10), (0.205, 270, 40)]),
    ], "paint")
    # ভেতরের কালো ভরাট (ফাঁক দিয়ে যেন দেখা না যায়)
    rings = []
    for X, top, bottom, w in ((200, 330, 392, 0.07), (260, 262, 400, 0.14), (330, 240, 372, 0.17), (390, 250, 340, 0.15)):
        rings.append(mirrored_ring(f(X), [(0, u(top)), (w * 0.8, u(top + 12)), (w, u((top + bottom) / 2)), (w * 0.7, u(bottom)), (0, u(bottom))]))
    loft(rings, "bikeBlack")

    for side in (L, R):
        def p(x, fw, up):
            return (side * x, fw, up)
        # হেডলাইট: কাচ ও LED সারি
        face = [p(0.036, 0.866, 0.842), p(0.05, 0.858, 0.884), p(0.1, 0.826, 0.9), p(0.178, 0.752, 0.945), p(0.168, 0.762, 0.9), p(0.092, 0.834, 0.842)]
        prism(face, [(x, fw - 0.05, up) for x, fw, up in face], "bikeLens")
        for k in range(8):
            t = k / 7
            a = Vector(p(0.052, 0.868, 0.852)).lerp(Vector(p(0.165, 0.776, 0.906)), t)
            rod(tuple(a), (a.x, a.y + 0.006, a.z), 0.0065, "bikeLed", 8)
            if k < 6:
                b = Vector(p(0.062, 0.862, 0.872)).lerp(Vector(p(0.15, 0.784, 0.922)), k / 5)
                rod(tuple(b), (b.x, b.y + 0.004, b.z), 0.0045, "bikeSilver", 6)
        # হেডলাইটের ওপরের ভ্রু ও নিচের চোয়াল
        brow = [p(0.032, 0.872, 0.884), p(0.05, 0.862, 0.906), p(0.19, 0.742, 0.975), p(0.18, 0.748, 0.947), p(0.1, 0.832, 0.903), p(0.048, 0.866, 0.884)]
        prism(brow, [(x, fw - 0.045, up) for x, fw, up in brow], "paint")
        jaw = [p(0.022, 0.862, 0.808), p(0.036, 0.868, 0.838), p(0.092, 0.836, 0.838), p(0.17, 0.762, 0.894), p(0.19, 0.73, 0.866), p(0.1, 0.815, 0.8)]
        prism(jaw, [(x, fw - 0.045, up) for x, fw, up in jaw], "paint")
        # কাউলের নীল ডানা, নিচে কালো কিনারা
        side_panel([(172, 392, 0.145), (214, 322, 0.19), (372, 346, 0.224), (316, 374, 0.226), (200, 410, 0.17)], side, "paint")
        side_panel([(216, 318, 0.19), (262, 258, 0.208), (336, 234, 0.212), (420, 300, 0.214), (372, 344, 0.222)], side, "bikeBlack")
        # উইন্ডস্ক্রিনের পাশের নীল শিং
        side_panel([(262, 232, 0.17), (318, 205, 0.178), (404, 150, 0.172), (478, 124, 0.162), (460, 150, 0.166), (398, 200, 0.19), (336, 236, 0.206), (292, 246, 0.2)], side, "paint")
        side_panel([(292, 246, 0.199), (398, 200, 0.188), (462, 152, 0.164), (420, 214, 0.172), (338, 262, 0.206)], side, "bikeBlack", 0.02)

    # মাঝের কালো বাতাস ঢোকার মুখ (V)
    mouth = [(0, 0.878, 0.822), (0.026, 0.874, 0.845), (0.052, 0.862, 0.916), (0.0, 0.872, 0.898), (-0.052, 0.862, 0.916), (-0.026, 0.874, 0.845)]
    prism(mouth, [(x, fw - 0.06, up) for x, fw, up in mouth], "bikeMatte")

    # উইন্ডস্ক্রিন (স্বচ্ছ)
    rows = [
        curve_row(268, [(0, 222, 0), (0.07, 218, 8), (0.125, 220, 36), (0.16, 214, 74)]),
        curve_row(318, [(0, 170, 0), (0.06, 166, 8), (0.108, 166, 30), (0.14, 168, 66)]),
        curve_row(366, [(0, 122, 0), (0.05, 120, 8), (0.09, 120, 24), (0.118, 126, 52)]),
        curve_row(410, [(0, 80, 0), (0.035, 78, 4), (0.062, 80, 14), (0.084, 90, 34)]),
    ]
    sheet(rows, "bikeScreen", 0.003)

    # হুডের লেখা: সামনে থেকে দেখলে বাঁয়ে (বাইকের ডানে) "R15"
    slope = Vector((0, f(262) - f(212), u(232) - u(273))).normalized()
    text("R15", (-0.108, f(236), u(248) + 0.006), (1, 0.1, 0.0), tuple(slope), 0.036, 0.075, italic=0.45)
    for k in range(4):  # বাঁ পাশের সাদা আঁচড়
        x = 0.075 + k * 0.016
        prism([(x, f(240), u(247) + 0.008), (x + 0.009, f(236), u(244) + 0.008), (x + 0.025, f(262), u(233) + 0.008), (x + 0.02, f(264), u(235) + 0.008)],
              [(x, f(240), u(247) + 0.002), (x + 0.009, f(236), u(244) + 0.002), (x + 0.025, f(262), u(233) + 0.002), (x + 0.02, f(264), u(235) + 0.002)], "bikeWhite")


# ---------- পাশের ফেয়ারিং ----------
def fairing():
    # ওপরের ধূসর পাত (VVA লেখা)
    both([(182, 416, 0.165), (292, 366, 0.222), (420, 336, 0.226), (546, 352, 0.222), (634, 376, 0.19), (664, 400, 0.17), (520, 402, 0.224), (392, 424, 0.226), (262, 434, 0.214)], "bikeGrey")
    # কালো মাঝের স্তর, ওপরের ও নিচের খাঁজ
    both([(184, 420, 0.163), (262, 434, 0.212), (392, 424, 0.222), (520, 402, 0.222), (664, 400, 0.168), (600, 440, 0.212), (452, 474, 0.222), (322, 474, 0.212), (236, 452, 0.18)], "bikeBlack")
    both([(236, 452, 0.178), (322, 474, 0.2), (452, 474, 0.205), (600, 440, 0.19), (560, 500, 0.195), (440, 520, 0.2), (350, 500, 0.19), (290, 484, 0.17)], "bikeMatte")
    # বড় কালো পাশের পাত
    both([(290, 486, 0.172), (350, 498, 0.212), (452, 520, 0.226), (566, 500, 0.222), (600, 440, 0.206), (700, 470, 0.17), (748, 512, 0.16),
          (724, 548, 0.188), (660, 640, 0.2), (604, 700, 0.19), (560, 770, 0.162), (508, 780, 0.15), (503, 690, 0.168), (440, 590, 0.19), (360, 530, 0.19)], "bikeBlack")
    both([(300, 480, 0.18), (350, 500, 0.214), (452, 520, 0.228), (566, 500, 0.224), (560, 512, 0.226), (452, 534, 0.23), (346, 510, 0.215)], "bikeGrey", 0.006)
    # পেটের নিচের অংশ
    both([(502, 780, 0.148), (604, 766, 0.152), (720, 752, 0.15), (836, 768, 0.132), (878, 800, 0.12), (840, 812, 0.126), (700, 842, 0.14), (502, 838, 0.135)], "bikeMatte")
    block([(520, 828), (860, 800), (700, 846), (520, 844)], -0.13, 0.13, "bikeBlack")
    for X, Y, x in ((566, 736, 0.176), (741, 500, 0.176), (784, 772, 0.15), (712, 662, 0.205), (330, 470, 0.215)):
        for side in (L, R):
            rod((side * (x - 0.012), f(X), u(Y)), (side * (x + 0.004), f(X), u(Y)), 0.008, "bikeSilver", 8)

    for side in (L, R):
        # নীল "R" নকশা
        side_panel([(452, 608, 0.213), (500, 570, 0.214), (580, 532, 0.228), (652, 538, 0.226), (646, 556, 0.224), (592, 556, 0.227), (540, 584, 0.225), (506, 626, 0.206)], side, "paint", 0.012)
        side_panel([(566, 604, 0.222), (622, 562, 0.229), (676, 554, 0.224), (712, 574, 0.203), (656, 586, 0.22), (636, 606, 0.214)], side, "paint", 0.012)
        side_panel([(470, 622, 0.205), (500, 600, 0.216), (560, 590, 0.22), (520, 636, 0.2)], side, "bikeGrey", 0.008)
        side_text("YAMAHA", 622, 794, 0.156, 0.043, 0.19, side)
        side_text("VVA Variable Valve Actuation", 354, 384, 0.2285, 0.019, 0.205, side, rise=0.23)
        # সামনের ইন্ডিকেটর
        x = side * 0.222
        rod((side * 0.2, 0.45, 0.7), (side * 0.255, 0.447, 0.7), 0.013, "bikeMatte")
        tube([(side * 0.25, 0.447, 0.7), (side * 0.285, 0.446, 0.701), (side * 0.325, 0.43, 0.704)], [0.024, 0.026, 0.004], "bikeLens", 8)
        rod((side * 0.262, 0.462, 0.7), (side * 0.29, 0.46, 0.701), 0.014, "bikeAmber", 8)


# ---------- ট্যাংক, সিট, লেজ ----------
def tank_and_tail():
    shape = [(0, 0), (0.48, 0.03), (0.84, 0.17), (1.0, 0.46), (0.93, 0.76), (0.6, 1.0), (0, 1.0)]
    body([(538, 292, 334, 0.085), (580, 256, 352, 0.13), (650, 222, 368, 0.172), (722, 200, 366, 0.192), (806, 188, 362, 0.184),
          (866, 210, 376, 0.15), (926, 262, 392, 0.112), (978, 322, 352, 0.075)], "paint", shape)
    # মাঝের কালো দাগ ও তেলের মুখ
    spine = [(0, 0), (0.7, 0.2), (1.0, 1.0), (0, 1.0)]
    body([(560, 262, 288, 0.05), (640, 217, 244, 0.082), (722, 195, 218, 0.076), (806, 183, 208, 0.05), (866, 205, 232, 0.038), (926, 257, 282, 0.034), (970, 314, 336, 0.045)], "bikeBlack", spine)
    c = Vector((0, f(672), u(207)))
    tilt = Vector((0, 0.35, 0.94))
    rod(tuple(c - tilt * 0.012), tuple(c + tilt * 0.01), 0.054, "bikeSilver", 24)
    rod(tuple(c + tilt * 0.008), tuple(c + tilt * 0.015), 0.04, "bikeDisc", 24)
    for side in (L, R):
        rod((side * 0.145, f(678), u(248)), (side * 0.163, f(678), u(247)), 0.022, "bikeSilver", 16)

    # কার্বন-ধাঁচের পাশের ঢাকনা
    carbon = [(648, 398, 0.185), (712, 372, 0.192), (812, 357, 0.176), (884, 388, 0.156), (968, 420, 0.15), (1080, 424, 0.142), (1168, 428, 0.128),
              (1120, 478, 0.132), (1020, 504, 0.15), (978, 548, 0.152), (900, 506, 0.166), (790, 458, 0.176), (668, 424, 0.18)]
    both(carbon, "bikeCarbon", 0.05)
    for side in (L, R):
        for k in range(9):  # বুনটের রেখা
            X = 762 + k * 32
            tube([(side * 0.1775 if X < 850 else side * 0.162, f(X), u(392 + k * 6)), (side * 0.172 if X < 880 else side * 0.152, f(X + 42), u(436 + k * 6))], 0.0022, "bikeMatte", 4)
        rod((side * 0.178, f(690), u(398)), (side * 0.195, f(690), u(398)), 0.012, "bikeSilver", 10)

    # চালকের সিট ও পেছনের উঁচু সিট
    seat = [(0, 0), (0.62, 0.06), (0.95, 0.35), (1.0, 0.7), (0.75, 1.0), (0, 1.0)]
    body([(866, 362, 384, 0.07), (924, 340, 406, 0.11), (990, 344, 420, 0.138), (1068, 328, 414, 0.126), (1142, 302, 374, 0.092), (1210, 286, 336, 0.072), (1250, 280, 310, 0.06)], "bikeSeat", seat)
    body([(1228, 232, 290, 0.07), (1262, 206, 292, 0.102), (1330, 197, 262, 0.1), (1398, 193, 232, 0.082), (1428, 195, 220, 0.066)], "bikeSeat", seat)
    block([(1256, 207), (1268, 205), (1296, 240), (1284, 244)], -0.108, 0.108, "bikeMatte")  # পিছনের সিটের ফিতা

    # লেজের কালো গা, লাল বাতি
    body([(1200, 336, 370, 0.07), (1250, 276, 372, 0.108), (1320, 250, 322, 0.104), (1400, 222, 290, 0.082), (1470, 202, 252, 0.058), (1532, 191, 201, 0.016)], "bikeMatte", seat)
    for side in (L, R):
        lamp = [(side * 0.004, f(1448), u(262)), (side * 0.07, f(1436), u(262)), (side * 0.045, f(1505), u(216)), (side * 0.004, f(1522), u(206))]
        prism(lamp, [(x, fw - 0.006, up - 0.028) for x, fw, up in lamp], "bikeRed")
        # নীল পাশের পাত ও লেখার ফিতা
        side_panel([(1158, 442, 0.133), (1206, 384, 0.138), (1306, 282, 0.126), (1308, 224, 0.122), (1380, 214, 0.116), (1482, 196, 0.09),
                    (1408, 262, 0.11), (1356, 284, 0.118), (1292, 346, 0.13), (1214, 428, 0.136)], side, "paint")
        side_panel([(1310, 234, 0.1245), (1452, 210, 0.108), (1426, 230, 0.113), (1312, 250, 0.126)], side, "bikeGrey", 0.006)
        side_text("VERSION", 1372, 234, 0.1285, 0.019, 0.125, side, rise=0.18)
    block([(1236, 372), (1318, 296), (1362, 292), (1300, 366)], -0.1, 0.1, "paint")  # নিচের নীল অংশ
    for side in (L, R):
        for X, Y in ((1270, 356), (1318, 310)):
            rod((side * 0.096, f(X), u(Y)), (side * 0.106, f(X), u(Y)), 0.009, "bikeMatte", 8)

    # নম্বর প্লেটের হাতল, প্লেটের পাত (প্লেটের লেখা গেমে, src/plates.ts), রিফ্লেক্টর ও ইন্ডিকেটর
    block([(1352, 292), (1440, 306), (1548, 322), (1610, 344), (1612, 392), (1592, 404), (1560, 362), (1440, 340), (1356, 326)], -0.03, 0.03, "bikeMatte")
    plate = [(-0.118, -1.1, 0.598), (0.118, -1.1, 0.598), (0.118, -1.1, 0.722), (-0.118, -1.1, 0.722)]
    prism(plate, [(x, fw + 0.012, up) for x, fw, up in plate], "bikeMatte")
    rod((0, -1.09, 0.7), (0, f(1585), u(370)), 0.022, "bikeMatte")
    block([(1606, 366), (1624, 368), (1622, 394), (1604, 392)], -0.04, 0.04, "bikeRed")
    for side in (L, R):
        fw, up = f(1580), u(352)
        rod((side * 0.02, fw, up), (side * 0.11, fw - 0.004, up), 0.012, "bikeMatte")
        tube([(side * 0.105, fw - 0.004, up), (side * 0.14, fw - 0.006, up), (side * 0.178, fw + 0.01, up + 0.002)], [0.022, 0.025, 0.004], "bikeLens", 8)
        rod((side * 0.114, fw - 0.022, up), (side * 0.146, fw - 0.022, up), 0.013, "bikeAmber", 8)


# ---------- ফ্রেম, ইঞ্জিন, সুইংআর্ম, সাইলেন্সার ----------
def chassis():
    # ডেল্টাবক্স ফ্রেম
    both([(452, 300, 0.1), (548, 330, 0.135), (700, 420, 0.152), (850, 505, 0.155), (962, 588, 0.145), (974, 650, 0.13),
          (950, 726, 0.12), (880, 722, 0.122), (872, 626, 0.14), (790, 540, 0.15), (640, 440, 0.145), (470, 372, 0.1)], "bikeMatte", 0.05)
    both([(700, 436, 0.156), (846, 520, 0.159), (926, 580, 0.152), (900, 590, 0.153), (822, 532, 0.158), (694, 450, 0.155)], "bikeBlack", 0.008)
    block([(430, 270), (500, 290), (545, 430), (470, 440)], -0.045, 0.045, "bikeMatte")  # স্টিয়ারিং হেড

    # ট্যাংক-সিটের নিচের ভেতরের অংশ (ফাঁক দিয়ে যেন ওপার দেখা না যায়)
    block([(420, 330), (700, 352), (900, 386), (1150, 424), (1112, 500), (980, 548), (900, 590), (720, 540), (500, 440)], -0.085, 0.085, "bikeBlack")
    block([(500, 440), (640, 470), (700, 540), (600, 640), (520, 590)], -0.12, 0.12, "bikeBlack")

    block([(424, 306), (546, 296), (660, 392), (640, 420), (440, 400)], -0.095, 0.095, "bikeBlack")

    # রেডিয়েটর
    block([(448, 430), (486, 424), (522, 590), (486, 598)], -0.155, 0.155, "bikeRadiator")
    for k in range(9):
        Y = 444 + k * 17
        rod((-0.148, f(450 + (Y - 430) * 0.22) + 0.002, u(Y)), (0.148, f(450 + (Y - 430) * 0.22) + 0.002, u(Y)), 0.004, "bikeSilver", 4)
    for side in (L, R):
        block([(446, 428), (490, 420), (528, 592), (484, 602)], min(side * 0.15, side * 0.17), max(side * 0.15, side * 0.17), "bikeMatte")

    # ইঞ্জিন
    block([(580, 520), (760, 500), (860, 580), (880, 700), (930, 740), (900, 790), (720, 800), (600, 740), (556, 620)], -0.105, 0.105, "bikeMatte")
    block([(620, 440), (800, 470), (820, 590), (640, 600)], -0.09, 0.09, "bikeBlack")  # সিলিন্ডার
    for k in range(6):
        block([(636 + k * 5, 536 + k * 18), (792 + k * 4, 522 + k * 18), (794 + k * 4, 530 + k * 18), (638 + k * 5, 544 + k * 18)], -0.112, 0.112, "bikeCarbon")
    for side, X, Y, r in ((L, 800, 700, 0.096), (L, 700, 722, 0.062), (R, 780, 696, 0.108), (R, 680, 668, 0.06)):
        c = (f(X), u(Y))
        rod((side * 0.1, *c), (side * 0.138, *c), r, "bikeBlack", 28)
        rod((side * 0.136, *c), (side * 0.15, *c), r * 0.68, "bikeMatte", 28)
        for i in range(6):
            p = polar(*c, r * 0.84, i * 60 + 20)
            rod((side * 0.134, *p), (side * 0.143, *p), 0.006, "bikeSilver", 6)
    block([(606, 716), (660, 706), (668, 756), (612, 762)], 0.11, 0.15, "bikeWhite")  # কুল্যান্টের পাত্র

    # সুইংআর্ম, চেইনের ঢাকনা, পেছনের মাডগার্ড ও শক
    for side in (L, R):
        arm = [(896, 646), (1040, 646), (1150, 668), (1352, 716), (1366, 744), (1352, 762), (1296, 760), (1110, 730), (1000, 722), (900, 716)]
        block(arm, min(side * 0.098, side * 0.128), max(side * 0.098, side * 0.128), "bikeMatte")
        rod((side * 0.11, f(1334), u(740)), (side * 0.136, f(1334), u(740)), 0.02, "bikeSilver", 8)
    block([(1080, 664), (1150, 650), (1150, 700), (1080, 712)], -0.1, 0.1, "bikeMatte")
    block([(1130, 636), (1290, 620), (1424, 620), (1330, 642), (1160, 668)], 0.075, 0.115, "bikeBlack")
    side_panel([(1030, 470, 0.095), (1150, 446, 0.098), (1196, 520, 0.075), (1180, 590, 0.06), (1096, 600, 0.07), (1040, 560, 0.09)], L, "bikeMatte", 0.19)
    top, bottom = Vector((0, f(1080), u(484))), Vector((0, f(968), u(640)))
    rod(tuple(top), tuple(bottom), 0.017, "bikeChrome")
    spring = []
    for i in range(97):
        t = i / 96
        c = top.lerp(bottom, 0.16 + 0.68 * t)
        a = t * 8 * math.tau
        spring.append((c.x + math.cos(a) * 0.034, c.y + math.sin(a) * 0.029, c.z + math.sin(a) * 0.016))
    tube(spring, 0.0065, "bikeWhite", 5)
    rod((0.07, f(1100), u(470)), (0.07, f(1100), u(505)), 0.024, "bikeMatte")

    # চালকের রুপালি পা-দানির পাত, পা-দানি, গিয়ার ও ব্রেকের লিভার
    for side in (L, R):
        bracket = [(962, 690), (1052, 598), (1106, 596), (1096, 656), (1030, 684), (1052, 738), (1004, 766), (944, 778), (930, 748), (984, 722)]
        block(bracket, min(side * 0.135, side * 0.153), max(side * 0.135, side * 0.153), "bikeSilver")
        for hole in ([(1036, 640), (1060, 616), (1068, 640)], [(1072, 612), (1092, 610), (1080, 646)]):
            block(hole, min(side * 0.151, side * 0.155), max(side * 0.151, side * 0.155), "bikeMatte")
        peg = (f(982), u(724))
        rod((side * 0.14, *peg), (side * 0.23, *peg), 0.017, "bikeDisc", 10)
        rod((side * 0.228, *peg), (side * 0.242, *peg), 0.022, "bikeSilver", 10)
        rod((side * 0.158, f(985), u(752)), (side * 0.165, f(884), u(786)), 0.008, "bikeSilver")
        rod((side * 0.15, f(884), u(786)), (side * 0.2, f(884), u(786)), 0.011, "bikeMatte")
        # যাত্রীর পা-দানি
        tube([(side * 0.115, f(1150), u(430)), (side * 0.128, f(1150), u(466)), (side * 0.15, f(1228), u(578))], [0.017, 0.019, 0.015], "bikeSilver")
        tube([(side * 0.12, f(1096), u(452)), (side * 0.128, f(1156), u(478))], 0.012, "bikeSilver")
        rod((side * 0.14, f(1228), u(580)), (side * 0.225, f(1232), u(578)), 0.015, "bikeSilver")

    # সাইড স্ট্যান্ড (বাঁ পাশে, তোলা)
    tube([(0.12, f(936), u(790)), (0.165, f(968), u(826)), (0.19, f(1070), u(832))], 0.014, "bikeMatte")
    block([(1040, 826), (1076, 826), (1072, 842), (1044, 840)], 0.17, 0.215, "bikeMatte")

    # সাইলেন্সার (ডান পাশে): ইঞ্জিনের সামনে থেকে পাইপ, কালো ক্যান, রুপালি ছয়কোনা মাথা
    tube([(-0.04, f(660), u(640)), (-0.05, f(560), u(720)), (-0.07, f(600), u(808)), (-0.09, f(800), u(822)), (-0.13, f(960), u(800)), (-0.165, f(1030), u(768))],
         0.024, "bikeMatte", 10)

    def hexring(X, Y, w, h, x=-0.185):
        return [(x + math.cos(a) * w, f(X), u(Y) + math.sin(a) * h) for a in (math.tau * k / 6 for k in range(6))]

    loft([hexring(1010, 772, 0.03, 0.035, -0.162), hexring(1070, 748, 0.054, 0.062), hexring(1200, 708, 0.064, 0.078), hexring(1272, 688, 0.062, 0.076)], "bikeMatte", 30)
    loft([hexring(1270, 689, 0.064, 0.078), hexring(1316, 678, 0.058, 0.07), hexring(1338, 674, 0.042, 0.05)], "bikeSilver", 30)
    rod((-0.185, f(1330), u(675)), (-0.185, f(1350), u(671)), 0.026, "bikeChrome", 20)
    rod((-0.185, f(1346), u(672)), (-0.185, f(1352), u(671)), 0.017, "bikeBlack", 20)
    prism([(-0.249, f(X), u(Y)) for X, Y in ((1096, 718), (1236, 680), (1256, 712), (1130, 754))],
          [(-0.238, f(X), u(Y)) for X, Y in ((1096, 718), (1236, 680), (1256, 712), (1130, 754))], "bikeSilver")


def bike():
    wheels()
    front_end()
    widen(nose, 1.14)
    widen(fairing, 1.08)
    mirrors()
    tank_and_tail()
    chassis()
