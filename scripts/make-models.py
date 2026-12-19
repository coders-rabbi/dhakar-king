# low-poly মডেল বানিয়ে public/models/*.glb-এ এক্সপোর্ট করে
# চালান: blender --background --python scripts/make-models.py
# শুধু কয়েকটা বানাতে শেষে: -- bike rider
# স্থানাঙ্ক (ডানে, সামনে, উপরে) মিটারে; মাটি = 0
import math
import os
import sys

import bmesh
import bpy

sys.dont_write_bytecode = True
sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from bike_model import bike  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "models")


def linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def mat(name, hex_color):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    rgb = [linear(int(hex_color[i:i + 2], 16) / 255) for i in (0, 2, 4)]
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = 0.8
    return m


# নাম বদলাবেন না: গেম "paint" রং বদলে পুলিশের বাইক বানায়
PAINT = ("paint", "b0101c")
TYRE = ("tyre", "151515")
METAL = ("metal", "8a8f96")
DARK = ("dark", "262a30")
SHIRT = ("shirt", "1f4e8c")  # চালকের জ্যাকেট; নাম বদলাবেন না, পুলিশের রং এটা দিয়ে বদলায়
PANTS = ("pants", "2b2b33")
SKIN = ("skin", "c68a62")
HELMET = ("helmet", "f2c200")
GREEN = ("passengerShirt", "2e7d32")
ORANGE = ("personShirt", "ff9800")
BARK = ("bark", "6b4a2f")
LEAF = ("leaf", "3f7d3a")
LIGHT = ("light", "fff3b0")
JEANS = ("jeans", "2c3a57")
BOOT = ("boot", "3b2a1e")
GLOVE = ("glove", "18181b")
VISOR = ("visor", "0d1620")
STRIPE = ("stripe", "d4ff3a")  # প্রতিফলক ফিতা
BAG = ("bag", "1c1c22")


def place(point):
    x, forward, up = point
    return (x, -forward, up)  # Blender-এ সামনে মানে -Y (glTF-এ +Z)


def finish(material):
    bpy.context.object.data.materials.append(mat(*material))


def box(size, at, material, tilt=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=place(at), rotation=(tilt, 0, 0))
    bpy.context.object.scale = size
    finish(material)


def ball(radius, at, material, detail=2, squash=1):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail, radius=radius, location=place(at))
    bpy.context.object.scale = (1, 1, squash)
    finish(material)


def rod(start, end, radius, material, sides=8):
    """দুই বিন্দুর মধ্যে একটা সিলিন্ডার"""
    from mathutils import Vector
    a, b = Vector(place(start)), Vector(place(end))
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius, depth=(b - a).length, location=(a + b) / 2)
    bpy.context.object.rotation_mode = "QUATERNION"
    bpy.context.object.rotation_quaternion = (b - a).to_track_quat("Z", "Y")
    finish(material)


def panel(profile, half, material, x=0):
    """পাশ থেকে আঁকা আকৃতি (সামনে, উপরে, চওড়ার অনুপাত) থেকে মোটা পাত; x = মাঝ থেকে সরানো"""
    n = len(profile)
    verts = [place((x + side * half * w, forward, up)) for side in (-1, 1) for forward, up, w in profile]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    faces += [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    mesh = bpy.data.meshes.new("panel")
    mesh.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("panel", mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mat(*material))


def smooth():
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=0.9)
    except AttributeError:
        bpy.ops.object.shade_smooth()


def blob(radii, at, material, detail=3):
    """ডিম্বাকার; radii = (চওড়া, সামনে, উঁচু)"""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail, radius=1, location=place(at))
    bpy.context.object.scale = radii
    smooth()
    finish(material)


def cone(start, end, r1, r2, material, sides=12):
    """start-এ r1 থেকে end-এ r2 পর্যন্ত সরু হয়ে আসা নল (হাত-পা)"""
    from mathutils import Vector
    a, b = Vector(place(start)), Vector(place(end))
    bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=r1, radius2=r2, depth=(b - a).length, location=(a + b) / 2)
    bpy.context.object.rotation_mode = "QUATERNION"
    bpy.context.object.rotation_quaternion = (b - a).to_track_quat("Z", "Y")
    smooth()
    finish(material)


def sitting(shirt, helmet, hip, knee, foot, shoulder, hand):
    """বাইকে বসা মানুষ; প্রতিটা বিন্দু (সামনে, উপরে)"""
    for x in (-0.15, 0.15):
        rod((x * 0.7, *hip), (x * 1.35, *knee), 0.08, PANTS)
        rod((x * 1.35, *knee), (x * 1.45, *foot), 0.065, PANTS)
        box((0.1, 0.2, 0.08), (x * 1.5, foot[0] + 0.04, foot[1] - 0.02), TYRE)
        elbow = ((shoulder[0] + hand[0]) / 2 - 0.04, (shoulder[1] + hand[1]) / 2 - 0.04)
        rod((x * 1.35, *shoulder), (x * 1.9, *elbow), 0.052, shirt)
        rod((x * 1.9, *elbow), (x * 2.2, *hand), 0.045, shirt)
        ball(0.05, (x * 2.2, *hand), SKIN, 1)
    rod((0, *hip), (0, *shoulder), 0.165, shirt, 10)
    head = (shoulder[0] + 0.07, shoulder[1] + 0.17)
    ball(0.11, (0, head[0], head[1] - 0.05), SKIN)
    ball(0.16, (0, *head), helmet, squash=0.92)
    box((0.2, 0.06, 0.08), (0, head[0] + 0.14, head[1] - 0.01), DARK)  # ভাইজর


def biker(jacket, helmet, hip, knee, foot, shoulder, hand, foot_down=False):
    """হেলমেট-জ্যাকেট পরা বাইকার; প্রতিটা বিন্দু (সামনে, উপরে); foot_down = বাম পা মাটিতে"""
    mix = lambda a, b, k: tuple(p + (q - p) * k for p, q in zip(a, b))
    elbow = (hand[0] * 0.45 + shoulder[0] * 0.55 - 0.04, hand[1] * 0.45 + shoulder[1] * 0.55 - 0.04)
    wrist = (hand[0] - 0.05, hand[1] + 0.01)

    for s in (-1, 1):
        # পা: জিন্স, হাঁটু, বুট
        kx, fx, kn, ft = s * 0.19, s * 0.21, knee, foot
        # গেমে আনার সময় ডান-বাম উল্টে যায়: Blender-এর +x গেমে বাম দিক
        if foot_down and s > 0:
            kx, fx, kn, ft = 0.31, 0.42, (0.02, 0.6), (-0.02, 0.07)
        cone((s * 0.1, *hip), (kx, *kn), 0.09, 0.066, JEANS)
        blob((0.068,) * 3, (kx, *kn), JEANS, 2)
        cone((kx, *kn), (fx, ft[0] + 0.02, ft[1] + 0.1), 0.062, 0.048, JEANS)
        cone((fx, ft[0] + 0.02, ft[1]), (fx, ft[0] + 0.02, ft[1] + 0.13), 0.056, 0.056, BOOT)
        blob((0.058, 0.13, 0.055), (fx, ft[0] + 0.07, ft[1] - 0.01), BOOT, 2)
        # হাত: কাঁধ, কনুই, দস্তানা
        blob((0.08,) * 3, (s * 0.19, *shoulder), jacket, 2)
        cone((s * 0.19, *shoulder), (s * 0.26, *elbow), 0.068, 0.056, jacket)
        cone((s * 0.222, *mix(shoulder, elbow, 0.45)), (s * 0.229, *mix(shoulder, elbow, 0.56)), 0.067, 0.066, STRIPE)
        blob((0.057,) * 3, (s * 0.26, *elbow), jacket, 2)
        cone((s * 0.26, *elbow), (s * 0.32, *wrist), 0.055, 0.043, jacket)
        cone((s * 0.311, *mix(elbow, wrist, 0.82)), (s * 0.322, *wrist), 0.05, 0.048, GLOVE)
        blob((0.045, 0.062, 0.042), (s * 0.33, *hand), GLOVE, 2)

    # শরীর: কোমর থেকে চওড়া হয়ে কাঁধ, দুটো প্রতিফলক ফিতা
    blob((0.17, 0.14, 0.12), (0, *hip), JEANS, 2)
    cone((0, *hip), (0, *shoulder), 0.16, 0.2, jacket, 16)
    for k in (0.34, 0.62):
        r = 0.166 + 0.04 * k
        cone((0, *mix(hip, shoulder, k)), (0, *mix(hip, shoulder, k + 0.07)), r, r + 0.003, STRIPE, 16)
    blob((0.2, 0.17, 0.09), (0, *shoulder), jacket, 2)
    cone((0, *shoulder), (0, shoulder[0] + 0.04, shoulder[1] + 0.09), 0.1, 0.075, jacket)  # কলার

    # হেলমেট: ওপরে ফিতা, সামনে কালো ভাইজর, নিচে চিন গার্ড
    head = (shoulder[0] + 0.08, shoulder[1] + 0.19)
    blob((0.165, 0.18, 0.165), (0, *head), helmet)
    blob((0.035, 0.188, 0.172), (0, head[0] - 0.005, head[1] + 0.005), STRIPE)
    blob((0.15, 0.1, 0.075), (0, head[0] + 0.095, head[1] + 0.01), VISOR)
    blob((0.135, 0.13, 0.065), (0, head[0] + 0.05, head[1] - 0.085), helmet, 2)

    # পিঠের ব্যাগ, শরীরের ঝোঁক বরাবর হেলানো
    df, du = shoulder[0] - hip[0], shoulder[1] - hip[1]
    n = math.hypot(df, du)
    mid = mix(hip, shoulder, 0.55)
    bag = (mid[0] - du / n * 0.25, mid[1] + df / n * 0.25)
    tilt = math.atan2(df, du)
    box((0.32, 0.15, 0.38), (0, *bag), BAG, tilt)
    box((0.33, 0.156, 0.05), (0, *bag), STRIPE, tilt)


def cop():
    # পুলিশের চালক (স্পোর্টস বাইকে সামনে ঝুঁকে বসা)
    biker(SHIRT, HELMET, (-0.28, 0.94), (0.1, 0.81), (-0.23, 0.4), (0.05, 1.33), (0.4, 0.99))


def cop_stop():
    # থেমে বাম পা মাটিতে
    biker(SHIRT, HELMET, (-0.28, 0.94), (0.1, 0.81), (-0.23, 0.4), (0.05, 1.33), (0.4, 0.99), foot_down=True)


# ---------- খেলোয়াড়: মেয়ে রাইডার (ব্যবহারকারীর দেওয়া ছবির মতো) ----------
# কালো-মেরুন চামড়ার জ্যাকেট-প্যান্ট, কাঁধ-কনুই-হাঁটুর প্যাড, উঁচু কালো বুট, দস্তানা, বিনুনি, কালো ফুল-ফেস হেলমেট
LEATHER = ("leather", "25262b")
MAROON = ("maroon", "7a2635")
PAD = ("pad", "3c3f47")
RIDING_BOOT = ("ridingBoot", "1b1b1f")
BLACK_HELMET = ("bodyHelmet", "22252c")
BRAID = ("braid", "2e1c13")
FACE = ("face", "cf9a76")
LIPS = ("lips", "a35650")


def loft(rings, paint, sides=24):
    """rings = [(বিন্দু (x, সামনে, উপরে), পাশের ব্যাসার্ধ, সামনের ব্যাসার্ধ)]: পরপর ডিম্বাকার বেড় জুড়ে মসৃণ নল।
    paint(টুকরো, কোণ) -> material; কোণ 0 = +x (চালকের বাঁ), 90 = সামনে, 180 = ডান, 270 = পেছনে"""
    from mathutils import Vector
    pts = [Vector(place(p)) for p, _, _ in rings]
    verts = []
    for i, (_, rx, ry) in enumerate(rings):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = Vector((1, 0, 0)) - t * t.x
        side.normalize()
        front = side.cross(t)
        hint = Vector((0, -1, 0)) if abs(t.y) < 0.8 else Vector((0, 0, -1))
        if front.dot(hint) < 0:
            front = -front
        for j in range(sides):
            a = 2 * math.pi * j / sides
            verts.append(pts[i] + side * (rx * math.cos(a)) + front * (ry * math.sin(a)))
    faces, mats = [], []
    for i in range(len(rings) - 1):
        for j in range(sides):
            n = (j + 1) % sides
            faces.append((i * sides + j, i * sides + n, (i + 1) * sides + n, (i + 1) * sides + j))
            mats.append(paint(i, (j + 0.5) * 360 / sides))
    last = len(rings) - 1
    faces += [tuple(range(sides - 1, -1, -1)), tuple(last * sides + j for j in range(sides))]
    mats += [paint(0, 90), paint(last - 1, 90)]
    mesh = bpy.data.meshes.new("loft")
    mesh.from_pydata(verts, [], faces)
    used = list(dict.fromkeys(mats))
    for m in used:
        mesh.materials.append(mat(*m))
    for face, m in zip(mesh.polygons, mats):
        face.material_index = used.index(m)
        face.use_smooth = True
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("loft", mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj


def mix3(a, b, k):
    return tuple(p + (q - p) * k for p, q in zip(a, b))


def plain(material):
    return lambda i, a: material


def near(angle, at, width):
    return abs((angle - at + 180) % 360 - 180) <= width


def limb3(a, b, radii, paint):
    """a থেকে b পর্যন্ত পেশির মতো ফোলা-সরু নল; radii = সমান দূরত্বে ব্যাসার্ধ"""
    n = len(radii) - 1
    loft([(mix3(a, b, i / n), r * 1.14, r * 1.14) for i, r in enumerate(radii)], paint, 16)


def side_stripe(outer):
    # উরু-পায়ের বাইরের পাশে মেরুন পাত (outer = বাইরের দিকের কোণ)
    return lambda i, a: MAROON if near(a, outer, 40) else LEATHER


def jacket_paint(i, a):
    """ধড়ের টুকরো 0 = কোমরবন্ধ থেকে ওপরে: পাশে ও বুকের দুই ধারে মেরুন, মাঝখান কালো"""
    if i == 0 or i >= 6:
        return LEATHER
    front = min(abs(a - 90), 360 - abs(a - 90))
    if a <= 180 or a >= 345:
        chest = i >= 3
        return MAROON if (20 < front < 75 if chest else 50 < front < 95) else LEATHER
    back = abs(a - 270)
    return MAROON if (38 if i < 4 else 52) < back < 80 else LEATHER


def braid(path, thick=0.042):
    """বিনুনি: পথ বরাবর একটার ওপর আরেকটা বাঁকা গিঁট, নিচে বাঁধন ও চুলের গোছা"""
    lengths = [math.dist(a, b) for a, b in zip(path, path[1:])]
    total, n = sum(lengths), max(6, int(sum(lengths) / 0.027))
    for k in range(n + 1):
        d = total * k / n
        for (a, b), length in zip(zip(path, path[1:]), lengths):
            if d <= length + 1e-6:
                break
            d -= length
        x, f, u = mix3(a, b, min(1, d / length))
        r = thick * (1 - 0.45 * k / n)
        side = 1 if k % 2 else -1
        blob((r * 0.86, r * 0.72, r * 1.2), (x + side * r * 0.4, f, u), BRAID, 2)
    x, f, u = path[-1]
    blob((0.022, 0.02, 0.014), (x, f, u - 0.03), MAROON, 2)
    cone((x, f, u - 0.035), (x, f, u - 0.1), 0.02, 0.004, BRAID, 8)


def helmet_full(at):
    x, f, u = at
    blob((0.145, 0.165, 0.148), at, BLACK_HELMET)
    blob((0.128, 0.088, 0.066), (x, f + 0.092, u + 0.008), VISOR)
    blob((0.112, 0.108, 0.052), (x, f + 0.062, u - 0.078), BLACK_HELMET, 2)  # চিন গার্ড
    blob((0.024, 0.13, 0.03), (x, f - 0.02, u + 0.128), PAD, 2)  # মাথার ভেন্ট
    blob((0.149, 0.03, 0.03), (x, f - 0.005, u - 0.11), PAD, 2)  # নিচের কিনারা


def glove(wrist, hand):
    limb3(wrist, mix3(wrist, hand, 0.55), (0.036, 0.04, 0.034), plain(GLOVE))
    blob((0.036, 0.052, 0.033), hand, GLOVE, 2)


def rider_sitting(foot_down=False):
    hip, knee, foot, shoulder, hand = (-0.28, 0.94), (0.1, 0.81), (-0.23, 0.4), (0.05, 1.33), (0.4, 0.99)
    mix = lambda a, b, k: tuple(p + (q - p) * k for p, q in zip(a, b))
    elbow = (hand[0] * 0.45 + shoulder[0] * 0.55 - 0.04, hand[1] * 0.45 + shoulder[1] * 0.55 - 0.04)
    wrist = (hand[0] - 0.05, hand[1] + 0.01)

    for s in (-1, 1):
        outer = 0 if s > 0 else 180
        kx, fx, kn, ft = s * 0.19, s * 0.21, knee, foot
        if foot_down and s > 0:
            kx, fx, kn, ft = 0.31, 0.42, (0.02, 0.6), (-0.02, 0.07)
        k3 = (kx, *kn)
        ankle = (fx, ft[0] + 0.02, ft[1] + 0.07)
        limb3((s * 0.095, *hip), k3, (0.095, 0.085, 0.072, 0.058), side_stripe(outer))
        limb3(k3, ankle, (0.056, 0.058, 0.048, 0.042), side_stripe(outer))
        blob((0.06, 0.064, 0.068), (kx, kn[0] + 0.02, kn[1] + 0.005), PAD, 2)
        # উঁচু বুট: গোড়ালি থেকে হাঁটুর দিকে, দুটো ফিতা আর পাতা
        top = mix3(ankle, k3, 0.45)
        limb3(ankle, top, (0.052, 0.054, 0.058), plain(RIDING_BOOT))
        for k in (0.35, 0.8):
            limb3(mix3(ankle, top, k), mix3(ankle, top, k + 0.12), (0.062, 0.062), plain(PAD))
        blob((0.055, 0.125, 0.05), (fx, ft[0] + 0.075, ft[1] + 0.01), RIDING_BOOT, 2)
        limb3((fx, ft[0] + 0.02, ft[1] - 0.02), ankle, (0.05, 0.052), plain(RIDING_BOOT))

        sh, el, wr = (s * 0.18, *shoulder), (s * 0.255, *elbow), (s * 0.318, *wrist)
        limb3(sh, el, (0.06, 0.052, 0.046, 0.042), side_stripe(outer))
        limb3(el, wr, (0.043, 0.043, 0.035, 0.03), side_stripe(outer))
        blob((0.074, 0.082, 0.045), (s * 0.19, shoulder[0] - 0.005, shoulder[1] + 0.028), PAD, 2)  # কাঁধের প্যাড
        blob((0.05, 0.055, 0.05), (s * 0.26, elbow[0] - 0.012, elbow[1]), PAD, 2)
        glove(wr, (s * 0.33, *hand))

    # ধড়: কোমরবন্ধ, সরু কোমর, বুক, কাঁধ
    at = lambda k: (0, *mix(hip, shoulder, k))
    loft([(at(-0.04), 0.15, 0.115), (at(0.1), 0.152, 0.112), (at(0.3), 0.126, 0.096), (at(0.48), 0.135, 0.102),
          (at(0.68), 0.162, 0.122), (at(0.85), 0.184, 0.11), (at(1.0), 0.184, 0.087), (at(1.08), 0.07, 0.058)],
         jacket_paint)
    blob((0.158, 0.135, 0.11), (0, hip[0] + 0.01, hip[1] - 0.015), LEATHER, 2)  # নিতম্ব
    loft([(at(1.05), 0.062, 0.058), (at(1.14), 0.056, 0.054)], plain(LEATHER), 16)  # কলার

    # হেলমেট ও তার নিচ দিয়ে পিঠে ঝোলা বিনুনি
    head = (shoulder[0] + 0.085, shoulder[1] + 0.19)
    blob((0.075, 0.08, 0.09), (0, head[0] - 0.02, head[1] - 0.09), FACE, 2)
    helmet_full((0, *head))
    df, du = shoulder[0] - hip[0], shoulder[1] - hip[1]
    n = math.hypot(df, du)
    back = lambda k, out: (0, mix(hip, shoulder, k)[0] - du / n * out, mix(hip, shoulder, k)[1] + df / n * out)
    braid([(0, head[0] - 0.13, head[1] - 0.07), back(1.0, 0.125), back(0.75, 0.135), back(0.45, 0.14)])


def rider():
    rider_sitting()


def rider_stop():
    rider_sitting(foot_down=True)


def rider_hands():
    """চালকের চোখে ভিউতে শুধু হ্যান্ডেল ধরা দুই হাত (কবজির আগের অংশ ও দস্তানা); rider-এর সাথে মাপ এক"""
    shoulder, hand = (0.05, 1.33), (0.4, 0.99)
    wrist = (hand[0] - 0.05, hand[1] + 0.01)
    for s in (-1, 1):
        # চোখ থেকে দেখলে বাহু ছবির নিচের কোণ থেকে হ্যান্ডেলে আসে: কনুই নিচে-বাইরে (ছবির বাইরে) রাখা
        low_elbow = (s * 0.46, -0.02, 0.93)
        limb3(low_elbow, (s * 0.32, *wrist), (0.052, 0.05, 0.04, 0.032), side_stripe(0 if s > 0 else 180))
        glove((s * 0.32, *wrist), (s * 0.33, *hand))
        # হ্যান্ডেল মুঠো করে ধরা আঙুল
        rod((s * 0.3, hand[0] + 0.02, hand[1] + 0.035), (s * 0.375, hand[0] + 0.0, hand[1] + 0.03), 0.019, GLOVE, 8)
        rod((s * 0.3, hand[0] + 0.035, hand[1] - 0.005), (s * 0.375, hand[0] + 0.015, hand[1] - 0.01), 0.018, GLOVE, 8)


# বাইক থেকে নেমে হাঁটার সময় (src/people.ts): বাঁ হাতে হেলমেট কোমরে ধরা (শরীরের সাথে স্থির), ডান হাত আলাদা দোলে
def player_body():
    """কোমর 0.86, কাঁধ 1.38; +x = বাঁ"""
    ring = lambda u, rx, ry, f=0: ((0, f, u), rx, ry)
    loft([ring(0.79, 0.1, 0.075), ring(0.86, 0.162, 0.11, -0.008), ring(0.95, 0.15, 0.1)], plain(LEATHER))  # কোমর-নিতম্ব
    loft([ring(0.93, 0.148, 0.102), ring(0.98, 0.138, 0.096), ring(1.05, 0.118, 0.086), ring(1.13, 0.128, 0.096),
          ring(1.23, 0.152, 0.116, 0.008), ring(1.32, 0.174, 0.106), ring(1.4, 0.186, 0.084), ring(1.455, 0.065, 0.055)],
         jacket_paint)
    rod((0, 0.108, 1.0), (0, 0.126, 1.23), 0.006, PAD, 6)  # চেইন
    rod((0, 0.126, 1.23), (0, 0.062, 1.43), 0.006, PAD, 6)
    loft([ring(1.435, 0.062, 0.058), ring(1.485, 0.054, 0.052)], plain(LEATHER), 16)  # কলার
    rod((0, 0, 1.45), (0, 0.004, 1.54), 0.038, FACE, 12)

    # মুখ: চোখ, ভুরু, নাক, ঠোঁট
    blob((0.082, 0.09, 0.112), (0, 0.01, 1.6), FACE)
    for s in (-1, 1):
        blob((0.014, 0.008, 0.008), (s * 0.03, 0.095, 1.61), BRAID, 2)
        blob((0.024, 0.008, 0.005), (s * 0.031, 0.094, 1.632), BRAID, 1)
        blob((0.014, 0.022, 0.03), (s * 0.084, 0.0, 1.595), FACE, 1)  # কান
    cone((0, 0.092, 1.61), (0, 0.11, 1.575), 0.008, 0.012, FACE, 8)
    blob((0.026, 0.01, 0.009), (0, 0.09, 1.545), LIPS, 2)
    # চুল টেনে পেছনে বাঁধা, তারপর বিনুনি
    blob((0.092, 0.098, 0.085), (0, -0.018, 1.657), BRAID)
    blob((0.086, 0.07, 0.095), (0, -0.045, 1.608), BRAID)
    braid([(0, -0.1, 1.6), (0, -0.125, 1.49), (0, -0.125, 1.35), (0, -0.142, 1.22), (0, -0.125, 1.13)])

    # বাঁ হাত ও কোমরে ধরা হেলমেট
    sh, el, wr = (0.175, 0, 1.38), (0.385, -0.045, 1.13), (0.315, 0.1, 0.975)
    limb3(sh, el, (0.055, 0.048, 0.043, 0.04), side_stripe(0))
    limb3(el, wr, (0.042, 0.042, 0.034, 0.028), side_stripe(0))
    blob((0.07, 0.074, 0.042), (0.19, -0.005, 1.405), PAD, 2)
    blob((0.047, 0.05, 0.05), (0.39, -0.055, 1.13), PAD, 2)
    helmet_full((0.268, 0.04, 1.08))
    glove(wr, (0.27, 0.15, 0.965))
    blob((0.172, 0.114, 0.018), (0, 0, 0.945), PAD, 2)  # কোমরবন্ধ


def player_arm():
    """ডান হাত; মূলবিন্দু = কাঁধ, বাইরের দিক -x"""
    sh, el, wr = (0, 0, 0), (-0.04, -0.012, -0.27), (-0.055, 0.015, -0.5)
    limb3(sh, el, (0.052, 0.048, 0.042, 0.039), side_stripe(180))
    limb3(el, wr, (0.04, 0.04, 0.032, 0.027), side_stripe(180))
    blob((0.066, 0.072, 0.045), (-0.014, -0.004, 0.022), PAD, 2)
    blob((0.045, 0.048, 0.05), (-0.045, -0.022, -0.27), PAD, 2)
    glove(wr, (-0.06, 0.022, -0.575))


def player_thigh():
    # দুই পায়ে একই মডেল, তাই মেরুন পাত দুই পাশেই
    stripe = lambda i, a: MAROON if near(a, 0, 35) or near(a, 180, 35) else LEATHER
    limb3((0, 0, 0.03), (0, 0, -0.43), (0.082, 0.088, 0.074, 0.062, 0.055), stripe)


def player_shin():
    stripe = lambda i, a: MAROON if near(a, 0, 30) or near(a, 180, 30) else LEATHER
    limb3((0, 0, 0), (0, 0, -0.18), (0.055, 0.058, 0.05), stripe)
    blob((0.055, 0.045, 0.075), (0, 0.035, -0.01), PAD, 2)  # হাঁটুর প্যাড
    limb3((0, 0, -0.16), (0, 0, -0.39), (0.064, 0.058, 0.048, 0.052), plain(RIDING_BOOT))
    for u in (-0.22, -0.32):
        limb3((0, 0, u), (0, 0, u - 0.025), (0.066, 0.066), plain(PAD))
    blob((0.055, 0.12, 0.045), (0, 0.045, -0.385), RIDING_BOOT, 2)


def pillion():
    sitting(GREEN, ("passengerHelmet", "eeeeee"), (-0.66, 1.04), (-0.34, 0.94), (-0.52, 0.56), (-0.52, 1.5), (-0.28, 1.14))


def person():
    for x in (-0.12, 0.12):
        rod((x, 0, 0.05), (x, 0, 0.82), 0.09, PANTS)
        box((0.14, 0.26, 0.1), (x, 0.04, 0.05), TYRE)
        rod((x * 2.2, 0, 1.4), (x * 2.7, 0, 0.85), 0.055, ORANGE)
        ball(0.055, (x * 2.7, 0, 0.82), SKIN, 1)
    rod((0, 0, 0.8), (0, 0, 1.48), 0.22, ORANGE, 10)
    ball(0.15, (0, 0, 1.68), SKIN)
    ball(0.155, (0, -0.025, 1.73), ("hair", "1c1410"), squash=0.85)


# হাঁটা মানুষ: শরীর আর হাত-পা আলাদা মডেল, গেমে জোড়ায় ঘুরিয়ে হাঁটানো হয় (src/people.ts)
# প্রতিটা হাত-পায়ের মূলবিন্দু (0,0,0) = জোড়া (কোমর, হাঁটু, কাঁধ), নিচের দিকে ঝুলে থাকে
# রং বদলানো যায়: personShirt, pants, skin, scarf
SHOE = ("shoe", "2a1f18")
HAIR = ("hair", "1c1410")
SCARF = ("scarf", "d81b60")


def head(top):
    rod((0, 0, top - 0.2), (0, 0, top - 0.09), 0.045, SKIN)  # গলা
    blob((0.1, 0.11, 0.12), (0, 0.01, top), SKIN, 2)
    box((0.03, 0.03, 0.05), (0, 0.115, top - 0.01), SKIN)  # নাক


def walker_body():
    """পুরুষ: শার্ট-প্যান্ট (কোমর 0.86, কাঁধ 1.40)"""
    blob((0.17, 0.11, 0.1), (0, 0, 0.88), PANTS, 2)  # কোমর
    blob((0.19, 0.115, 0.3), (0, 0, 1.17), ORANGE, 2)  # শরীর
    blob((0.25, 0.11, 0.075), (0, 0, 1.39), ORANGE, 2)  # কাঁধ
    head(1.64)
    blob((0.108, 0.115, 0.075), (0, -0.012, 1.695), HAIR, 2)


def walker_body2():
    """নারী: সালোয়ার-কামিজ, ওড়না, লম্বা চুল (কোমর 0.86, কাঁধ 1.38)"""
    cone((0, 0, 1.42), (0, 0, 0.6), 0.16, 0.26, ORANGE, 16)  # কামিজ, হাঁটু পর্যন্ত
    blob((0.2, 0.11, 0.08), (0, 0, 1.37), ORANGE, 2)  # কাঁধ
    rod((-0.17, 0.1, 1.38), (0.12, 0.12, 1.12), 0.035, SCARF)  # ওড়না সামনে আড়াআড়ি
    rod((0.17, -0.1, 1.38), (-0.12, -0.13, 1.05), 0.035, SCARF)  # আর পেছনে
    head(1.6)
    blob((0.112, 0.12, 0.08), (0, -0.015, 1.655), HAIR, 2)
    blob((0.075, 0.05, 0.2), (0, -0.09, 1.42), HAIR, 2)  # পিঠে বেণি


def walker_thigh():
    cone((0, 0, 0), (0, 0, -0.43), 0.085, 0.064, PANTS)


def walker_shin():
    ball(0.066, (0, 0, 0), PANTS, 1)  # হাঁটু
    cone((0, 0, 0), (0, 0, -0.38), 0.062, 0.048, PANTS)
    box((0.095, 0.23, 0.07), (0, 0.045, -0.395), SHOE)


def walker_arm():
    ball(0.062, (0, 0, 0), ORANGE, 1)
    cone((0, 0, 0), (0, 0.015, -0.27), 0.058, 0.048, ORANGE)  # হাতা
    cone((0, 0.015, -0.27), (0, 0.06, -0.5), 0.04, 0.033, SKIN)  # কনুই থেকে একটু সামনে
    ball(0.043, (0, 0.065, -0.54), SKIN, 1)


# ---------- রাস্তার গাছ: ছড়ানো ছাতার মতো ছায়াগাছ, লম্বা ডিম্বাকার গাছ, নারকেল গাছ ----------
# পাতার গুচ্ছে UV আছে: গেমে leaf* material-এ কোডে আঁকা পাতার টেক্সচার (ফাঁক দিয়ে আলো দেখা যায়, textures.ts-এর leaves), palmLeaf-এ নারকেলের পাতার সারি (fronds)
# ভেতরে গাঢ় নিরেট অংশ (leafCore), যাতে মাথা ফাঁপা না দেখায়
# দূরের সরল মডেলে (_low) একই material থাকতে হবে (props.ts-এর LOD material ধরে মেলায়)
import random

BARK2 = ("bark", "4a3f35")
LEAF_CORE = ("leafCore", "1f3a1a")
LEAF_DARK = ("leafDark", "2f5a26")
LEAF_MID = ("leaf", "41772f")
LEAF_LIGHT = ("leafLight", "62953d")
PALM_BARK = ("palmBark", "7a6a55")
PALM_RING = ("palmRing", "5c4f40")
PALM_LEAF = ("palmLeaf", "4e7d2c")
COCONUT = ("coconut", "6b6a2a")


def foliage(radius, at, material, rnd, squash=0.7, detail=2, rough=0.2):
    """এবড়োখেবড়ো পাতার গুচ্ছ: icosphere (UV সহ)-এর বিন্দু এলোমেলো সরানো"""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail, radius=radius, location=place(at))
    o = bpy.context.object
    o.scale = (1 + rnd.uniform(-0.12, 0.15), 1 + rnd.uniform(-0.12, 0.15), squash)
    o.rotation_euler = (rnd.uniform(0, 6.28), rnd.uniform(0, 6.28), rnd.uniform(0, 6.28))  # সবার UV-র জোড়া এক দিকে না থাকে
    for v in o.data.vertices:
        v.co *= 1 + rnd.uniform(-rough, rough)
    finish(material)


def limb(start, end, r1, r2, sides=7):
    cone(start, end, r1, r2, BARK2, sides)


def canopy(rnd, rings, detail):
    """rings = [(উচ্চতা, কেন্দ্র থেকে দূরত্ব, গুচ্ছের মাপ, চ্যাপ্টা, material, কয়টা)]"""
    for h, ring_r, r, squash, m, n in rings:
        for k in range(n):
            a = k * math.tau / n + rnd.uniform(-0.35, 0.35) + h * 1.7
            d = ring_r * rnd.uniform(0.85, 1.1)
            foliage(r * rnd.uniform(0.85, 1.1), (math.cos(a) * d, math.sin(a) * d, h + rnd.uniform(-0.25, 0.25)), m, rnd, squash, detail)


def shade_tree(detail, seed=3):
    """ছায়াগাছ (রেইনট্রি/কড়ই ধাঁচ): মোটা কাণ্ড, ওপরে ছড়ানো ডাল, চওড়া চ্যাপ্টা ছাতার মতো মাথা (~৯ মি চওড়া, ~৮ মি উঁচু)"""
    rnd = random.Random(seed)
    sides = 9 if detail else 5
    cone((0, 0, 0), (0.1, 0.05, 2.9), 0.34, 0.24, BARK2, sides)
    blob((0.42, 0.42, 0.18), (0, 0, 0.1), BARK2, 1)  # গোড়ার ফোলা অংশ
    n = 5 if detail else 3
    for k in range(n):
        a = k * math.tau / n + rnd.uniform(-0.3, 0.3)
        mid = (0.1 + math.cos(a) * 1.3, 0.05 + math.sin(a) * 1.3, 4.0)
        tip = (math.cos(a) * 2.9, math.sin(a) * 2.9, 5.4)
        limb((0.1, 0.05, 2.7), mid, 0.2, 0.13, sides)
        limb(mid, tip, 0.13, 0.06, sides)
        if detail:
            b = a + rnd.choice((-0.6, 0.6))
            limb(mid, (mid[0] + math.cos(b) * 1.6, mid[1] + math.sin(b) * 1.6, 5.6), 0.08, 0.04, 5)
    if detail:
        foliage(2.6, (0, 0, 6.2), LEAF_CORE, rnd, 0.45, 2, 0.1)
        for k in range(4):
            a = k * math.tau / 4 + 0.5
            foliage(1.4, (math.cos(a) * 2.4, math.sin(a) * 2.4, 5.9), LEAF_CORE, rnd, 0.55, 1, 0.1)
        canopy(rnd, [(5.4, 3.5, 1.3, 0.6, LEAF_DARK, 9), (6.1, 2.6, 1.5, 0.62, LEAF_MID, 8),
                     (6.9, 1.4, 1.5, 0.6, LEAF_MID, 5), (7.4, 0.4, 1.3, 0.6, LEAF_LIGHT, 3), (6.6, 3.2, 1.1, 0.6, LEAF_LIGHT, 5)], 2)
    else:
        foliage(3.3, (0, 0, 6.1), LEAF_CORE, rnd, 0.42, 1, 0.05)
        canopy(rnd, [(5.6, 3.0, 1.8, 0.6, LEAF_DARK, 5), (6.6, 1.8, 1.9, 0.6, LEAF_MID, 4), (7.3, 0.3, 1.4, 0.6, LEAF_LIGHT, 1)], 1)


def tall_tree(detail, seed=11):
    """লম্বা গাছ (মেহগনি ধাঁচ): সোজা কাণ্ড, ওপরে উঁচু ডিম্বাকার মাথা (~৫ মি চওড়া, ~১০ মি উঁচু)"""
    rnd = random.Random(seed)
    sides = 8 if detail else 5
    cone((0, 0, 0), (0.05, -0.05, 4.6), 0.26, 0.15, BARK2, sides)
    blob((0.32, 0.32, 0.14), (0, 0, 0.08), BARK2, 1)
    if detail:
        for k in range(3):
            a = k * math.tau / 3 + rnd.uniform(-0.3, 0.3)
            limb((0.03, -0.03, 3.4 + k * 0.4), (math.cos(a) * 1.4, math.sin(a) * 1.4, 5.0 + k * 0.5), 0.09, 0.04, 5)
        foliage(1.7, (0, 0, 6.6), LEAF_CORE, rnd, 1.35, 2, 0.1)
        canopy(rnd, [(4.9, 1.8, 1.15, 0.8, LEAF_DARK, 7), (6.1, 1.7, 1.2, 0.85, LEAF_MID, 7), (7.3, 1.3, 1.1, 0.85, LEAF_MID, 6),
                     (8.4, 0.8, 1.0, 0.9, LEAF_LIGHT, 4), (9.2, 0.1, 0.8, 0.9, LEAF_LIGHT, 1)], 2)
    else:
        foliage(2.0, (0, 0, 6.6), LEAF_CORE, rnd, 1.3, 1, 0.05)
        canopy(rnd, [(5.2, 1.5, 1.5, 0.8, LEAF_DARK, 3), (6.8, 1.3, 1.5, 0.85, LEAF_MID, 3), (8.4, 0.5, 1.3, 0.9, LEAF_LIGHT, 2)], 1)


def frond(top, angle, length, droop, width, segments):
    """নারকেলের পাতা: মাঝের শিরা বাঁকা হয়ে নিচে ঝোলে, দুই পাশে পাতার সারি (V আকারে); UV: u = শিরা বরাবর, v = শিরা থেকে কিনারা"""
    verts, faces, uvs = [], [], []
    ca, sa = math.cos(angle), math.sin(angle)
    for i in range(segments + 1):
        s = i / segments
        out = length * s
        up = length * (0.45 * s - droop * s * s)
        spine = (top[0] + ca * out, top[1] + sa * out, top[2] + up)
        w = width * math.sin(math.pi * min(1, 0.12 + s * 1.0)) if s > 0 else 0.05
        for side in (-1, 1):
            verts.append(place((spine[0] - sa * w * side + ca * w * 0.35, spine[1] + ca * w * side + sa * w * 0.35, spine[2] - w * 0.3)))
            uvs.append((s * 12, 1))
        verts.append(place(spine))
        uvs.append((s * 12, 0))
    for i in range(segments):
        a, b = i * 3, (i + 1) * 3
        faces.append((a + 2, b + 2, b, a))
        faces.append((a + 1, b + 1, b + 2, a + 2))
    mesh = bpy.data.meshes.new("frond")
    mesh.from_pydata(verts, [], faces)
    layer = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            layer.data[li].uv = uvs[mesh.loops[li].vertex_index]
    obj = bpy.data.objects.new("frond", mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mat(*PALM_LEAF))
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("solid", "SOLIDIFY")
    mod.thickness = 0.02
    mod.offset = 0
    bpy.ops.object.modifier_apply(modifier=mod.name)


def palm(detail, seed=5):
    """নারকেল গাছ: একটু বাঁকা সরু কাণ্ড, গায়ে গাঁটের দাগ, মাথায় ঝোলানো পাতা আর নারকেলের কাঁদি (~৯ মি উঁচু)"""
    rnd = random.Random(seed)
    h, steps = 8.6, (22 if detail else 4)
    lean = 0.9
    pts = [(lean * (i / steps) ** 2, 0.0, h * i / steps) for i in range(steps + 1)]
    for i in range(steps):
        r1, r2 = 0.2 - 0.06 * i / steps, 0.2 - 0.06 * (i + 1) / steps
        cone(pts[i], pts[i + 1], r1 + 0.01, r2, PALM_RING if i % 2 else PALM_BARK, 8 if detail else 5)
    top = pts[-1]
    blob((0.24, 0.24, 0.3), (top[0], top[1], top[2] + 0.05), PALM_RING, 1)
    n = 13 if detail else 7
    for k in range(n):
        a = k * math.tau / n + rnd.uniform(-0.15, 0.15)
        frond((top[0], top[1], top[2] + 0.15), a, 3.5 + rnd.uniform(-0.4, 0.3), 1.05 + rnd.uniform(-0.25, 0.35), 0.75, 9 if detail else 4)
    for k in range(5 if detail else 2):
        a = k * 1.3
        ball(0.14, (top[0] + math.cos(a) * 0.25, top[1] + math.sin(a) * 0.25, top[2] - 0.2), COCONUT, 1 if detail else 0)


def tree():
    shade_tree(True)


def tree_low():
    shade_tree(False)


def tree_tall():
    tall_tree(True)


def tree_tall_low():
    tall_tree(False)


def palm_tree():
    palm(True)


def palm_low():
    palm(False)


# ---------- ডিভাইডারের ঝোপ ----------
# ২ মি লম্বা টুকরোর ওপর একটা: রাস্তা বরাবর (Blender +y) লম্বা, ~০.৮ মি চওড়া, ~০.৭ মি উঁচু; নিচ z = 0 (গেমে ডিভাইডারের মাথায় বসে)
# পাতা গাছের মতোই leaf* material (কোডে আঁকা ফাঁকওয়ালা টেক্সচার); bush_flower-এ গোলাপি ফুল (বাগানবিলাস ধাঁচ)
FLOWER = ("flowerPink", "d23a7e")


def hedge(detail, flowers, seed):
    rnd = random.Random(seed)
    d = 2 if detail else 1
    for y in (-0.6, 0.0, 0.6):
        foliage(0.4, (0, y, 0.3), LEAF_CORE, rnd, 0.85, 1, 0.08)
    if detail:
        for k in range(10):
            y = -0.75 + k * 1.5 / 9 + rnd.uniform(-0.08, 0.08)
            side = 0.2 if k % 2 else -0.2
            m = (LEAF_DARK, LEAF_MID, LEAF_MID, LEAF_LIGHT)[rnd.randrange(4)]
            foliage(0.3 * rnd.uniform(0.85, 1.15), (side + rnd.uniform(-0.05, 0.05), y, 0.32 + rnd.uniform(-0.04, 0.1)), m, rnd, 0.95, d, 0.15)
        for k in range(4):
            foliage(0.26, (rnd.uniform(-0.1, 0.1), -0.6 + k * 0.4, 0.55), LEAF_LIGHT, rnd, 0.8, d, 0.15)
    else:
        foliage(0.48, (0, -0.45, 0.36), LEAF_DARK, rnd, 0.85, 1, 0.1)
        foliage(0.48, (0, 0.45, 0.36), LEAF_MID, rnd, 0.85, 1, 0.1)
        foliage(0.32, (0, 0, 0.52), LEAF_LIGHT, rnd, 0.8, 1, 0.1)
    if flowers:
        for k in range(22 if detail else 8):
            a = rnd.uniform(0, math.tau)
            y = rnd.uniform(-0.8, 0.8)
            ball(0.07 if detail else 0.12, (math.cos(a) * 0.36, y, 0.42 + abs(math.sin(a)) * 0.25), FLOWER, 1 if detail else 0)


def bush():
    hedge(True, False, 21)


def bush_low():
    hedge(False, False, 21)


def bush_flower():
    hedge(True, True, 23)


def bush_flower_low():
    hedge(False, True, 23)


def lamp():
    rod((0, 0, 0), (0, 0, 5), 0.09, DARK, 10)
    rod((0, 0, 4.9), (0, 0.9, 5.15), 0.05, DARK)
    box((0.26, 0.5, 0.14), (0, 1.05, 5.13), DARK)
    box((0.18, 0.36, 0.04), (0, 1.05, 5.045), LIGHT)


def lamp_low():
    rod((0, 0, 0), (0, 0, 5), 0.09, DARK, 3)


def rim_wheel(x, forward, radius, width, spokes, side=None):
    """টায়ার, রিম, স্পোক; side = বাইরের দিক (+1 ডানে, -1 বামে)"""
    s = side or (1 if x >= 0 else -1)
    rod((x - width / 2, forward, radius), (x + width / 2, forward, radius), radius, TYRE, 20)
    outer = x + s * width / 2
    rod((outer - s * 0.01, forward, radius), (outer + s * 0.006, forward, radius), radius * 0.72, DARK, 20)
    bpy.ops.mesh.primitive_torus_add(major_radius=radius * 0.72, minor_radius=radius * 0.06, major_segments=20,
                                     minor_segments=6, location=place((outer, forward, radius)), rotation=(0, math.pi / 2, 0))
    finish(METAL)
    for k in range(spokes):
        a = k * math.tau / spokes
        rod((outer + s * 0.012, forward, radius),
            (outer + s * 0.012, forward + math.cos(a) * radius * 0.68, radius + math.sin(a) * radius * 0.68), radius * 0.06, METAL, 5)
    rod((outer, forward, radius), (outer + s * 0.03, forward, radius), radius * 0.16, METAL, 10)


def car():
    """চার দরজার সাধারণ সেডান (কোনো কোম্পানির নকশা নয়)"""
    body = ("carBody", "3c6e9f")  # নাম বদলাবেন না: গেম এটা দিয়ে গাড়ির রং বদলায়
    glass = ("glass", "1d2a36")
    plate = ("plate", "f2f2f2")
    # শরীর: পাশ থেকে আঁকা নিচু নাক, লম্বা বনেট, ছোট ডিকি
    panel([(-2.2, 0.3, 1), (2.15, 0.3, 1), (2.28, 0.5, 1), (2.22, 0.72, 1), (2.02, 0.8, 1),
           (0.95, 0.92, 1), (-1.55, 0.97, 1), (-2.17, 0.92, 1), (-2.27, 0.62, 1)], 0.88, body)
    box((1.6, 4.2, 0.1), (0, 0, 0.27), DARK)  # তলা
    # কেবিন: কাচ, ছাদ, খুঁটি
    panel([(0.95, 0.91, 0.94), (0.15, 1.4, 0.82), (-0.85, 1.42, 0.82), (-1.6, 0.96, 0.94)], 0.88, glass)
    panel([(0.2, 1.385, 0.83), (-0.86, 1.405, 0.83), (-0.8, 1.46, 0.79), (0.12, 1.445, 0.79)], 0.88, body)
    for s in (-1, 1):
        rod((s * 0.83, 0.95, 0.92), (s * 0.72, 0.15, 1.41), 0.035, body)  # সামনের খুঁটি
        rod((s * 0.83, -0.12, 0.95), (s * 0.73, -0.2, 1.42), 0.045, body)  # মাঝের খুঁটি
        rod((s * 0.83, -1.6, 0.96), (s * 0.73, -0.85, 1.43), 0.05, body)  # পেছনের খুঁটি
        rod((s * 0.835, 0.95, 0.93), (s * 0.835, -1.6, 0.97), 0.012, METAL)  # জানালার নিচের ফিতা
        # চাকা ও চাকার খাঁজ
        for fw in (1.38, -1.38):
            blob((0.04, 0.43, 0.41), (s * 0.87, fw, 0.36), DARK, 2)
            rim_wheel(s * 0.81, fw, 0.34, 0.24, 5)
        # দরজার জোড়া, হাতল, নিচের কালো পাড়, আয়না
        for fw in (0.92, -0.12, -1.12):
            box((0.008, 0.015, 0.52), (s * 0.882, fw, 0.64), DARK)
        for fw in (0.2, -0.85):
            box((0.025, 0.13, 0.025), (s * 0.887, fw, 0.84), METAL)
        box((0.03, 2.3, 0.07), (s * 0.88, 0, 0.34), DARK)
        rod((s * 0.82, 0.88, 0.97), (s * 0.93, 0.86, 1.0), 0.015, DARK, 6)
        blob((0.07, 0.05, 0.045), (s * 0.97, 0.85, 1.01), body, 2)
        # সামনে-পেছনে বাতি
        blob((0.2, 0.08, 0.045), (s * 0.58, 2.16, 0.73), LIGHT, 2)
        blob((0.05, 0.04, 0.03), (s * 0.8, 2.1, 0.72), ("indicator", "ff9800"), 1)
        blob((0.05, 0.03, 0.03), (s * 0.6, 2.26, 0.38), LIGHT, 1)  # ফগ লাইট
        blob((0.22, 0.05, 0.055), (s * 0.58, -2.19, 0.82), ("tail", "d50000"), 2)
    box((0.8, 0.05, 0.13), (0, 2.235, 0.62), DARK)  # গ্রিল
    box((1.3, 0.05, 0.09), (0, 2.25, 0.36), DARK)  # নিচের বাতাস ঢোকার পথ
    box((0.42, 0.02, 0.11), (0, 2.285, 0.48), plate)
    box((1.0, 0.02, 0.025), (0, -2.21, 0.84), ("tail", "d50000"))
    box((0.42, 0.02, 0.11), (0, -2.255, 0.5), plate)


def label(text, at, size, tilt, material, depth=0.006):
    """সামনের দিকে মুখ করা লেখা (সামনে থেকে পড়া যায়); tilt = ওপরের অংশ পেছনে কত হেলানো (রেডিয়ান)"""
    bpy.ops.object.text_add(location=place(at), rotation=(math.pi / 2 - tilt, 0, 0))
    t = bpy.context.object
    t.data.body = text
    t.data.size = size
    t.data.extrude = depth
    t.data.align_x = "CENTER"
    t.data.align_y = "CENTER"
    bpy.ops.object.convert(target="MESH")
    finish(material)


def cng():
    """ঢাকার সবুজ CNG অটোরিকশা: ক্যানভাসের ছাদ, লোহার জালির দরজা, সামনে "CNG" লেখা, পেছনে নিচে ইঞ্জিন"""
    green = ("cngBody", "1e6b3f")
    canvas = ("canopy", "3e4a36")
    seat = ("seat", "1f2b22")
    cage = ("cage", "2a2f2a")
    stripe = ("cngStripe", "e8b923")
    glass = ("glass", "1d2a36")
    # নিচের খোল ও মেঝে
    box((1.28, 2.0, 0.46), (0, -0.28, 0.55), green)
    box((1.24, 1.1, 0.03), (0, 0.05, 0.79), DARK)
    # সামনের অংশ: চাকার ওপরে উঁচু, সামনে হেলানো কাচ
    panel([(0.6, 0.32, 1), (0.76, 0.32, 1), (0.82, 0.58, 1), (1.12, 0.6, 1), (1.15, 0.95, 1),
           (1.03, 1.22, 1), (0.6, 1.22, 1)], 0.6, green)
    panel([(1.02, 1.2, 1), (1.07, 1.22, 1), (0.88, 1.64, 1), (0.83, 1.64, 1)], 0.55, glass)
    rod((0.2, 1.06, 1.24), (-0.15, 0.94, 1.5), 0.01, DARK, 4)  # ওয়াইপার
    # সামনের চাকা, মাডগার্ড, গোল হেডলাইট, ক্রোমের গার্ড
    rim_wheel(0, 1.0, 0.25, 0.12, 4)
    blob((0.1, 0.3, 0.12), (0, 1.02, 0.52), green, 2)
    for s in (-1, 1):
        rod((s * 0.07, 1.0, 0.25), (s * 0.07, 0.92, 0.6), 0.02, METAL, 6)
    blob((0.09, 0.06, 0.09), (0, 1.29, 0.64), LIGHT, 2)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.09, minor_radius=0.015, major_segments=16, minor_segments=6,
                                     location=place((0, 1.3, 0.64)), rotation=(math.pi / 2, 0, 0))
    finish(METAL)
    rod((-0.2, 1.33, 0.44), (0.2, 1.33, 0.44), 0.018, METAL, 6)
    box((0.3, 0.02, 0.14), (0, 1.15, 0.8), ("plate", "f2f2f2"))
    # কাচের নিচের হেলানো অংশে "CNG" লেখা (ঢাল ~২৪°)
    label("CNG", (0, 1.103, 1.09), 0.17, math.atan2(0.12, 0.27), ("cngText", "f5f5f5"))
    # চালকের সিট ও হ্যান্ডেল
    box((0.45, 0.35, 0.1), (0, 0.3, 0.95), seat)
    box((0.45, 0.06, 0.35), (0, 0.12, 1.15), seat)
    rod((0, 0.85, 0.8), (0, 0.72, 1.12), 0.02, DARK, 6)
    rod((-0.3, 0.72, 1.12), (0.3, 0.72, 1.12), 0.02, DARK, 6)
    # যাত্রীর বেঞ্চ
    box((1.1, 0.45, 0.1), (0, -0.92, 0.9), seat)
    box((1.1, 0.08, 0.4), (0, -1.17, 1.15), seat)
    # পেছনের দেয়াল ও হলুদ নকশার ফিতা
    box((1.28, 0.06, 0.37), (0, -1.25, 0.965), green)
    for s in (-1, 1):
        x = s * 0.62
        box((0.06, 0.78, 0.37), (s * 0.61, -0.89, 0.965), green)
        box((0.066, 0.5, 0.06), (s * 0.612, -0.95, 1.02), stripe)
        # খুঁটি ও জালির দরজা
        rod((s * 0.58, 1.02, 1.22), (s * 0.6, 0.84, 1.64), 0.03, green, 6)
        for fw in (0.6, -0.5):
            rod((x, fw, 0.78), (x, fw, 1.64), 0.028, green, 6)
        for k in range(11):
            fw = -0.45 + k * 0.1
            rod((x, fw, 0.8), (x, fw, 1.6), 0.007, cage, 4)
        for k in range(8):
            up = 0.86 + k * 0.1
            rod((x, -0.5, up), (x, 0.6, up), 0.007, cage, 4)
        # পেছনের চাকা, বাতি, আয়না, বাম্পার
        rim_wheel(s * 0.56, -0.85, 0.27, 0.14, 5, s)
        box((0.12, 0.04, 0.1), (s * 0.5, -1.3, 0.62), ("tail", "d50000"))
        blob((0.07, 0.04, 0.04), (s * 0.42, 1.14, 0.98), ("indicator", "ff9800"), 1)
        rod((s * 0.55, 1.0, 1.2), (s * 0.72, 1.05, 1.32), 0.012, DARK, 5)
        blob((0.06, 0.02, 0.06), (s * 0.74, 1.06, 1.36), DARK, 2)
        rod((s * 0.6, -1.4, 0.5), (s * 0.6, -1.26, 0.5), 0.022, METAL, 6)
        rod((s * 0.2, 1.33, 0.44), (s * 0.32, 1.12, 0.46), 0.018, METAL, 6)
    box((0.36, 0.02, 0.18), (0, -1.29, 0.55), ("plate", "f2f2f2"))
    rod((-0.6, -1.4, 0.5), (0.6, -1.4, 0.5), 0.025, METAL, 6)
    rod((-0.6, -1.36, 0.62), (0.6, -1.36, 0.62), 0.02, METAL, 6)
    # ইঞ্জিন: যাত্রীর বেঞ্চের নিচে, পেছনের দুই চাকার মাঝে; পেছনটা বডির বাইরে একটু বেরিয়ে থাকে (পেছন থেকে দেখা যায়)
    engine = ("engine", "2b2d30")
    box((0.56, 0.6, 0.22), (0, -1.08, 0.23), engine)
    box((0.4, 0.4, 0.08), (0, -1.0, 0.1), engine)  # তেলের খোল
    for k in range(5):  # সিলিন্ডারের ঠান্ডা করার পাখনা, বডির ঠিক পেছনে
        box((0.36, 0.1, 0.02), (0.05, -1.4, 0.17 + k * 0.045), METAL)
    box((0.28, 0.08, 0.24), (0.05, -1.4, 0.26), engine)
    rod((0.2, -1.0, 0.25), (0.34, -1.0, 0.25), 0.13, engine, 16)  # পাশে বেল্টের গোল ঢাকনা
    rod((0.34, -1.0, 0.25), (0.36, -1.0, 0.25), 0.09, METAL, 16)
    # সাইলেন্সার: ইঞ্জিন থেকে পেছনে বের হওয়া পাইপ
    rod((-0.2, -1.05, 0.2), (-0.32, -1.25, 0.22), 0.03, METAL, 8)
    rod((-0.32, -1.25, 0.22), (-0.34, -1.5, 0.26), 0.06, METAL, 12)
    rod((-0.34, -1.49, 0.26), (-0.345, -1.53, 0.265), 0.04, TYRE, 10)
    # পেছনের নিচের দেয়ালে ইঞ্জিনের বাতাস যাওয়ার জালি
    for k in range(4):
        for s in (-1, 1):
            box((0.17, 0.02, 0.025), (s * 0.3, -1.285, 0.4 + k * 0.05), engine)
    # ক্যানভাসের ছাদ ও পেছনের পর্দা, ছোট পেছনের জানালা
    panel([(0.9, 1.62, 1), (0.86, 1.77, 1), (-1.24, 1.77, 1), (-1.32, 1.66, 1), (-1.32, 1.62, 1)], 0.67, canvas)
    box((1.3, 0.05, 0.52), (0, -1.3, 1.39), canvas)
    box((0.5, 0.06, 0.18), (0, -1.31, 1.46), glass)


def arch(x, forward, radius):
    """চাকার ওপরের কালো খাঁজ"""
    blob((0.04, radius * 1.2, radius * 1.2), (x, forward, radius), DARK, 2)


def bus():
    """ঢাকার লোকাল বাস: রঙিন শরীর, জানালার সারি, বাম পাশে দুই দরজা"""
    body = ("busBody", "c62828")  # নাম বদলাবেন না: গেম এটা দিয়ে বাসের রং বদলায়
    stripe = ("busStripe", "f2c200")
    trim = ("busTrim", "eeeeee")
    glass = ("glass", "1d2a36")
    door = ("busDoor", "2a3440")
    box((2.5, 10, 1.3), (0, 0, 1.05), body)  # নিচের অংশ
    box((2.46, 9.9, 1.0), (0, 0.03, 2.2), glass)  # জানালার সারি ও সামনের কাচ
    box((2.5, 10, 0.35), (0, 0, 2.87), body)  # ছাদ
    for s in (-1, 1):
        rod((s * 1.13, -5, 2.98), (s * 1.13, 5, 2.98), 0.12, body, 10)
    for k in range(9):
        box((2.52, 0.12, 1.0), (0, -4.4 + k * 1.1, 2.2), body)  # জানালার খুঁটি
    box((0.1, 0.06, 1.0), (0, 4.98, 2.2), body)
    box((2.52, 10.02, 0.14), (0, 0, 1.52), stripe)
    box((2.52, 10.02, 0.06), (0, 0, 1.3), trim)
    box((1.6, 0.05, 0.3), (0, 5.0, 2.86), DARK)  # গন্তব্যের বোর্ড
    box((1.4, 0.03, 0.12), (0, 5.02, 2.86), ("busLed", "ffb300"))
    box((0.04, 0.85, 1.95), (-1.265, 4.05, 1.45), door)  # সামনের দরজা
    box((0.04, 0.85, 1.95), (-1.265, -0.2, 1.45), door)  # পেছনের দরজা
    box((2.55, 0.16, 0.28), (0, 5.02, 0.5), DARK)  # বাম্পার
    box((2.55, 0.16, 0.28), (0, -5.02, 0.5), DARK)
    box((1.2, 0.05, 0.3), (0, 5.01, 0.95), DARK)  # গ্রিল
    box((0.42, 0.02, 0.12), (0, 5.1, 0.55), ("plate", "f2f2f2"))
    box((0.42, 0.02, 0.12), (0, -5.1, 0.6), ("plate", "f2f2f2"))
    for s in (-1, 1):
        blob((0.13, 0.05, 0.1), (s * 0.85, 5.0, 0.85), LIGHT, 2)
        blob((0.06, 0.04, 0.05), (s * 1.12, 4.99, 0.85), ("indicator", "ff9800"), 1)
        box((0.14, 0.04, 0.3), (s * 1.0, -5.01, 0.95), ("tail", "d50000"))
        rod((s * 1.2, 4.9, 2.7), (s * 1.45, 5.3, 2.5), 0.025, DARK, 6)  # বড় আয়না
        blob((0.06, 0.03, 0.18), (s * 1.45, 5.33, 2.3), DARK, 2)
        for fw in (3.3, -3.0):
            arch(s * 1.2, fw, 0.5)
            rim_wheel(s * 1.12, fw, 0.5, 0.32, 8)
    box((0.9, 0.6, 0.1), (0, -1.5, 3.08), DARK)  # ছাদের ঢাকনা


def ambulance():
    """সাদা মাইক্রোবাস অ্যাম্বুলেন্স: লাল ফিতা, ছাদে লাল-নীল বাতি"""
    body = ("ambBody", "f4f4f4")
    red = ("ambStripe", "d32f2f")
    glass = ("glass", "1d2a36")
    panel([(-2.45, 0.35, 1), (2.3, 0.35, 1), (2.45, 0.6, 1), (2.42, 1.0, 1), (2.2, 1.1, 1),
           (1.55, 1.95, 1), (1.4, 2.22, 1), (-2.45, 2.22, 1)], 0.98, body)
    box((1.8, 4.6, 0.1), (0, 0, 0.32), DARK)
    panel([(2.148, 1.168, 1), (2.172, 1.186, 1), (1.606, 1.926, 1), (1.583, 1.908, 1)], 0.88, glass)  # সামনের কাচ
    box((1.98, 0.75, 0.5), (0, 1.1, 1.62), glass)  # চালকের পাশের জানালা
    box((1.98, 0.9, 0.32), (0, -0.6, 1.78), ("ambGlass", "c8d7e0"))  # পেছনের ঘষা কাচ
    box((1.98, 4.95, 0.2), (0, -0.05, 1.05), red)
    box((1.98, 4.95, 0.06), (0, -0.05, 1.28), red)
    box((1.2, 0.32, 0.12), (0, 1.0, 2.28), DARK)  # ছাদের বাতির দণ্ড
    box((0.56, 0.3, 0.14), (-0.3, 1.0, 2.36), ("sirenRed", "ff1744"))
    box((0.56, 0.3, 0.14), (0.3, 1.0, 2.36), ("sirenBlue", "2979ff"))
    box((2.0, 0.14, 0.24), (0, 2.45, 0.5), DARK)  # বাম্পার
    box((2.0, 0.14, 0.24), (0, -2.5, 0.5), DARK)
    box((0.8, 0.05, 0.18), (0, 2.44, 0.8), DARK)  # গ্রিল
    box((0.02, 0.02, 1.55), (0, -2.46, 1.25), DARK)  # পেছনের দুই দরজার জোড়া
    box((0.42, 0.02, 0.12), (0, 2.53, 0.5), ("plate", "f2f2f2"))
    box((0.42, 0.02, 0.12), (0, -2.58, 0.5), ("plate", "f2f2f2"))
    for s in (-1, 1):
        blob((0.16, 0.05, 0.08), (s * 0.7, 2.43, 0.82), LIGHT, 2)
        box((0.12, 0.04, 0.32), (s * 0.85, -2.46, 1.0), ("tail", "d50000"))
        blob((0.04, 0.05, 0.04), (s * 0.4, -2.44, 2.1), ("sirenRed", "ff1744"), 1)
        rod((s * 0.95, 1.75, 1.45), (s * 1.12, 1.8, 1.5), 0.015, DARK, 6)
        blob((0.04, 0.03, 0.1), (s * 1.14, 1.82, 1.5), DARK, 2)
        box((0.008, 0.015, 1.4), (s * 0.982, 0.65, 1.1), DARK)  # দরজার জোড়া
        for fw in (1.6, -1.65):
            arch(s * 0.96, fw, 0.36)
            rim_wheel(s * 0.88, fw, 0.36, 0.24, 6)


def microbus():
    """সাধারণ মাইক্রোবাস (ভাড়ার গাড়ি): উঁচু ছাদ, পাশে জানালার সারি, বাম পাশে স্লাইডিং দরজা (কোনো কোম্পানির নকশা নয়)"""
    body = ("mbBody", "eeeeee")  # নাম বদলাবেন না: গেম এটা দিয়ে রং বদলায়
    glass = ("glass", "1d2a36")
    panel([(-2.4, 0.35, 1), (2.25, 0.35, 1), (2.4, 0.6, 1), (2.38, 1.0, 1), (2.15, 1.1, 1),
           (1.5, 1.95, 1), (1.35, 2.15, 1), (-2.4, 2.15, 1)], 0.95, body)
    box((1.75, 4.5, 0.1), (0, 0, 0.32), DARK)
    panel([(2.098, 1.168, 1), (2.122, 1.186, 1), (1.556, 1.926, 1), (1.533, 1.908, 1)], 0.86, glass)  # সামনের কাচ
    box((1.92, 0.7, 0.5), (0, 1.1, 1.6), glass)  # চালকের পাশের জানালা
    box((1.92, 3.0, 0.5), (0, -0.85, 1.62), glass)  # পাশের জানালার সারি
    box((1.7, 0.02, 0.5), (0, -2.41, 1.6), glass)  # পেছনের কাচ
    for fw in (0.35, -0.75, -1.85):
        box((1.94, 0.07, 0.52), (0, fw, 1.62), body)  # জানালার খুঁটি
    box((1.94, 4.4, 0.03), (0, -0.15, 1.15), DARK)  # কোমরের রেখা
    box((0.85, 0.04, 0.2), (0, 2.39, 0.82), DARK)  # গ্রিল
    box((2.0, 0.14, 0.24), (0, 2.43, 0.48), DARK)  # বাম্পার
    box((2.0, 0.14, 0.24), (0, -2.45, 0.48), DARK)
    box((0.42, 0.02, 0.12), (0, 2.51, 0.48), ("plate", "f2f2f2"))
    box((0.42, 0.02, 0.12), (0, -2.53, 0.62), ("plate", "f2f2f2"))
    box((0.02, 0.02, 1.5), (0, -2.415, 1.2), DARK)
    for s in (-1, 1):
        blob((0.15, 0.05, 0.08), (s * 0.66, 2.4, 0.85), LIGHT, 2)
        blob((0.05, 0.04, 0.04), (s * 0.87, 2.38, 0.85), ("indicator", "ff9800"), 1)
        box((0.12, 0.04, 0.34), (s * 0.82, -2.42, 1.0), ("tail", "d50000"))
        rod((s * 0.93, 1.7, 1.45), (s * 1.1, 1.75, 1.5), 0.015, DARK, 6)
        blob((0.04, 0.03, 0.1), (s * 1.12, 1.77, 1.5), DARK, 2)
        box((0.008, 0.015, 1.4), (s * 0.962, 0.7, 1.1), DARK)  # চালকের দরজার জোড়া
        box((0.025, 0.12, 0.025), (s * 0.965, 0.55, 1.0), METAL)
        for fw in (1.55, -1.6):
            arch(s * 0.94, fw, 0.36)
            rim_wheel(s * 0.86, fw, 0.35, 0.22, 6)
    # বাম পাশের স্লাইডিং দরজা: জোড়া আর রেল (গেমে Blender-এর +x বাম দিক)
    box((0.008, 0.015, 1.45), (0.962, 0.32, 1.1), DARK)
    box((0.008, 0.015, 1.45), (0.962, -0.9, 1.1), DARK)
    box((0.02, 1.4, 0.03), (0.965, -0.6, 1.4), METAL)
    box((0.025, 0.12, 0.025), (0.965, 0.2, 1.0), METAL)
    box((1.5, 2.6, 0.04), (0, -0.6, 2.17), ("roofRack", "3a3d42"))  # ছাদের মালের তাক
    for s in (-1, 1):
        box((0.04, 2.6, 0.05), (s * 0.75, -0.6, 2.22), METAL)


def sheet(profile, x0, x1, material, thick=0.025):
    """পাশ থেকে আঁকা বাঁকা রেখা (সামনে, উপরে) বরাবর x0 থেকে x1 পর্যন্ত বাঁকানো পাত (রিকশার হুডের ছাদ)"""
    n = len(profile)
    verts = [place((x, f, u)) for x in (x0, x1) for f, u in profile]
    faces = [(i, i + 1, i + 1 + n, i + n) for i in range(n - 1)]
    mesh = bpy.data.meshes.new("sheet")
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new("sheet", mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mat(*material))
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("solid", "SOLIDIFY")
    mod.thickness = thick
    mod.offset = 0
    bpy.ops.object.modifier_apply(modifier=mod.name)


def rickshaw():
    """ঢাকার প্যাডেল রিকশা: রঙিন হুড, পেছনে নকশা করা টিনের পাত, লাল গদি, লুঙ্গি পরা চালক (কোনো আসল শিল্পীর নকশা নয়)"""
    hood = ("rkHood", "1b1b1f")  # নাম বদলাবেন না: গেম এটা দিয়ে হুডের রং বদলায়
    body = ("rkBody", "2f6fb3")
    seat = ("rkSeat", "b3202a")
    frame = ("rkFrame", "2b5d3a")
    trims = [("rkRed", "d62828"), ("rkYellow", "f2c200"), ("rkGreen", "1f9e55"), ("rkPink", "e04f9b"), ("rkWhite", "f4f1e8")]
    lungi = ("lungi", "3f5f8f")
    vest = ("vest", "e9e4d6")
    gamchha = ("gamchha", "c0392b")
    rear, front, track, r = -0.75, 1.15, 0.56, 0.34

    # চাকা: পেছনে দুই, সামনে এক; সাইকেলের সরু টায়ার, অনেক স্পোক
    for s in (-1, 1):
        rim_wheel(s * track, rear, r, 0.05, 10)
        blob((0.03, 0.36, 0.08), (s * track, rear, r + 0.37), frame, 2)  # মাডগার্ড
    rod((-track, rear, r), (track, rear, r), 0.025, METAL)  # পেছনের অ্যাক্সেল
    rim_wheel(0.0, front, 0.33, 0.045, 10, side=1)
    blob((0.03, 0.3, 0.06), (0, front, 0.7), frame, 2)

    # যাত্রীর বাক্স: নিচে রং করা টিনের বাক্স, পাদানি, গদি, হেলান
    box((0.98, 0.62, 0.36), (0, rear + 0.02, 0.6), body)
    box((1.04, 0.66, 0.04), (0, rear + 0.02, 0.8), DARK)
    box((0.92, 0.5, 0.04), (0, rear + 0.55, 0.42), DARK)  # পাদানি
    for s in (-1, 1):
        rod((s * 0.44, rear + 0.3, 0.6), (s * 0.44, rear + 0.75, 0.42), 0.02, METAL)
    box((1.0, 0.56, 0.14), (0, rear + 0.02, 0.89), seat)
    box((1.0, 0.1, 0.42), (0, rear - 0.25, 1.1), seat, tilt=-0.18)
    for s in (-1, 1):  # দুই পাশের হাতল
        rod((s * 0.52, rear + 0.28, 0.92), (s * 0.52, rear + 0.28, 1.08), 0.015, METAL, 6)
        rod((s * 0.52, rear + 0.28, 1.08), (s * 0.52, rear - 0.22, 1.12), 0.015, METAL, 6)

    # পেছনের টিনের পাত: রঙিন ডোরা আর ফুলের মতো গোল নকশা (পেছন থেকে দেখা যায়)
    back = rear - 0.33
    box((1.02, 0.02, 0.44), (0, back, 0.58), ("rkPlate", "1d3557"))
    for k, t in enumerate(trims[:4]):
        box((1.0, 0.012, 0.035), (0, back - 0.012, 0.42 + k * 0.1), t)
    for k, x in enumerate((-0.3, 0, 0.3)):
        blob((0.08, 0.012, 0.08), (x, back - 0.02, 0.6), trims[(k + 1) % 5], 2)
        blob((0.035, 0.014, 0.035), (x, back - 0.03, 0.6), trims[4], 1)
    for s in (-1, 1):
        blob((0.035, 0.02, 0.035), (s * 0.45, back - 0.02, 0.47), ("tail", "d50000"), 1)  # প্রতিফলক

    # হুড: পেছন থেকে ওপরে বেঁকে সামনে, দুই পাশ বন্ধ, সামনে খোলা
    cf, cu, rf, ru = rear + 0.45, 1.0, 0.82, 0.92
    arc = [(cf - rf * math.cos(a), cu + ru * math.sin(a)) for a in [i * (math.pi / 2) / 10 for i in range(11)]]
    arc.append((cf + 0.2, cu + ru - 0.04))
    sheet(arc, -0.56, 0.56, hood)
    side = [(f, u, 1) for f, u in arc] + [(cf - 0.05, cu, 1)]
    for s in (-1, 1):
        panel(side, 0.012, hood, x=s * 0.56)
        # পাশে রঙিন নকশা: বাঁকা ডোরা আর গোল চাকতি
        inner = [(cf - rf * 0.72 * math.cos(a), cu + 0.05 + ru * 0.72 * math.sin(a)) for a in [i * (math.pi / 2) / 6 for i in range(7)]]
        for (f0, u0), (f1, u1) in zip(inner, inner[1:]):
            rod((s * 0.575, f0, u0), (s * 0.575, f1, u1), 0.022, trims[1], 6)
        for k, a in enumerate((0.35, 0.8, 1.25)):
            blob((0.012, 0.07, 0.07), (s * 0.575, cf - rf * 0.45 * math.cos(a), cu + 0.05 + ru * 0.45 * math.sin(a)), trims[(k * 2) % 5], 2)
        # হুডের ভাঁজের লোহার শিক
        for a in (0.0, 0.5, 1.0):
            rod((s * 0.585, cf - 0.05, cu), (s * 0.585, cf - rf * math.cos(a), cu + ru * math.sin(a)), 0.012, METAL, 6)
    for (f0, u0), (f1, u1) in zip(arc, arc[1:]):  # কিনারার রঙিন পাড়
        for s in (-1, 1):
            rod((s * 0.57, f0, u0), (s * 0.57, f1, u1), 0.02, trims[0], 6)
    rod((-0.57, arc[-1][0], arc[-1][1]), (0.57, arc[-1][0], arc[-1][1]), 0.03, trims[0], 8)  # সামনের পাড়
    for k in range(7):  # সামনে ঝুলন্ত ঝালর
        x = -0.48 + k * 0.16
        rod((x, arc[-1][0], arc[-1][1] - 0.02), (x, arc[-1][0] + 0.01, arc[-1][1] - 0.16), 0.014, trims[k % 5], 5)

    # চালকের দিকের কাঠামো: নিচের নল, সিটের খুঁটি, সামনের কাঁটা, হ্যান্ডেল
    rod((0, rear + 0.3, 0.45), (0, 0.95, 0.72), 0.035, frame)
    rod((-0.3, rear + 0.3, 0.45), (0, 0.2, 0.55), 0.025, frame)
    rod((0.3, rear + 0.3, 0.45), (0, 0.2, 0.55), 0.025, frame)
    rod((0, 0.42, 0.45), (0, 0.5, 0.98), 0.03, frame)  # সিটের খুঁটি
    blob((0.11, 0.16, 0.05), (0, 0.5, 1.02), DARK, 2)  # সিট
    rod((0, 1.0, 0.72), (0, 0.98, 1.08), 0.03, frame)  # হেড টিউব
    for s in (-1, 1):
        rod((s * 0.04, 1.0, 0.75), (s * 0.04, front, 0.33), 0.016, METAL, 6)  # কাঁটা
    rod((-0.3, 0.9, 1.12), (0.3, 0.9, 1.12), 0.016, METAL)
    rod((0, 0.98, 1.08), (0, 0.9, 1.12), 0.018, METAL)
    for s in (-1, 1):
        rod((s * 0.24, 0.9, 1.12), (s * 0.32, 0.9, 1.12), 0.024, DARK, 8)  # হাতল
    ball(0.035, (0.22, 0.92, 1.14), ("bell", "c9ccd1"), 1)  # ঘণ্টি
    # প্যাডেল আর চেইন
    rod((-0.1, 0.45, 0.35), (0.1, 0.45, 0.35), 0.02, METAL)
    disc(0.45, 0.08, 0.1)
    rod((0.08, 0.45, 0.35), (0.08, rear, r), 0.008, DARK, 4)
    for s, (f, u) in ((-1, (0.6, 0.27)), (1, (0.3, 0.43))):
        rod((s * 0.1, 0.45, 0.35), (s * 0.13, f, u), 0.014, METAL, 6)
        box((0.09, 0.1, 0.02), (s * 0.15, f, u), DARK)

    # চালক: স্যান্ডো গেঞ্জি, লুঙ্গি, মাথায় গামছা, সামনে ঝুঁকে প্যাডেল মারা
    hip, shoulder = (0.5, 1.08), (0.68, 1.6)
    for s, foot in ((-1, (0.6, 0.3)), (1, (0.3, 0.46))):
        knee = (foot[0] + 0.28, foot[1] + 0.42)
        cone((s * 0.1, *hip), (s * 0.13, *knee), 0.11, 0.08, lungi)
        cone((s * 0.13, *knee), (s * 0.15, *foot), 0.055, 0.04, SKIN)
        box((0.08, 0.2, 0.03), (s * 0.15, foot[0] + 0.03, foot[1] - 0.02), DARK)
    blob((0.2, 0.17, 0.12), (0, hip[0] + 0.02, hip[1] + 0.02), lungi, 2)
    cone((0, *hip), (0, *shoulder), 0.17, 0.2, vest)
    for s in (-1, 1):
        elbow = (0.8, 1.32)
        cone((s * 0.19, *shoulder), (s * 0.24, *elbow), 0.05, 0.042, SKIN)
        cone((s * 0.24, *elbow), (s * 0.28, 0.9, 1.13), 0.042, 0.035, SKIN)
    rod((0, shoulder[0] + 0.02, shoulder[1]), (0, shoulder[0] + 0.05, shoulder[1] + 0.1), 0.05, SKIN)
    blob((0.1, 0.11, 0.12), (0, shoulder[0] + 0.07, shoulder[1] + 0.2), SKIN, 2)
    blob((0.115, 0.12, 0.06), (0, shoulder[0] + 0.06, shoulder[1] + 0.29), gamchha, 2)  # মাথার গামছা
    rod((-0.11, shoulder[0] + 0.07, shoulder[1] + 0.25), (0.11, shoulder[0] + 0.07, shoulder[1] + 0.25), 0.035, gamchha, 8)


# ---------- মেট্রো রেল (লাইন ৬ ধাঁচের): সাদা শরীর, জানালার ওপরে সবুজ দাগ, দরজায় লাল দাগ, চালকের মাথা সবুজ-কালো কাচ, নিচে লাল ----------
# এক বগি ২০ মি; মাটি = রেলের ওপরের তল; সামনে = +forward (চালকের বগির নাক)
M_WHITE = ("metroWhite", "e3e6e8")  # স্টেইনলেস স্টিলের গা
M_GREEN = ("metroGreen", "12905a")
M_RED = ("metroRed", "d7262c")
M_WINDOW = ("metroWindow", "1b2630")
M_DOOR = ("metroDoor", "cdd2d6")
M_ROOF = ("metroRoof", "b9bfc4")
M_TRIM = ("metroTrim", "8e959c")
M_UNDER = ("metroUnder", "50555b")
M_WHEEL = ("metroWheel", "2c2f33")
M_AC = ("metroAC", "a9afb5")
M_GLASS = ("glass", "121b24")


def prism(section, back, front, material):
    """সামনে থেকে দেখা আকৃতি (ডানে, উপরে), back থেকে front পর্যন্ত টানা"""
    n = len(section)
    verts = [place((x, forward, up)) for forward in (back, front) for x, up in section]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    faces += [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    mesh = bpy.data.meshes.new("prism")
    mesh.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("prism", mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mat(*material))


def metro_bogie(fw):
    """বগি-চাকার সেট: দুই পাশের ফ্রেম, চারটা চাকা, স্প্রিং"""
    box((1.3, 0.7, 0.25), (0, fw, 0.62), M_UNDER)
    for s in (-1, 1):
        box((0.16, 3.0, 0.2), (s * 1.0, fw, 0.58), M_UNDER)
        box((0.34, 0.6, 0.24), (s * 0.95, fw, 0.84), DARK)  # বাতাসের স্প্রিং
        for k in (-1, 1):
            at = fw + k * 1.05
            rod((s * 0.82, at, 0.42), (s * 0.68, at, 0.42), 0.42, M_WHEEL, 16)
            rod((s * 0.9, at, 0.42), (s * 0.82, at, 0.42), 0.2, M_TRIM, 12)  # চাকার ঢাকনা
            box((0.2, 0.36, 0.3), (s * 1.06, at, 0.45), DARK)


def metro_body(back, front, doors, windows):
    """বগির শরীর back থেকে front পর্যন্ত (সামনে মিটারে); doors/windows = দরজা-জানালার মাঝ"""
    length, mid = front - back, (front + back) / 2
    box((2.9, length, 2.65), (0, mid, 2.425), M_WHITE)
    prism([(-1.45, 3.75), (1.45, 3.75), (1.32, 3.96), (0.85, 4.08), (-0.85, 4.08), (-1.32, 3.96)], back, front, M_ROOF)  # বাঁকানো ছাদ
    box((2.93, length, 0.17), (0, mid, 3.43), M_GREEN)  # জানালার ওপরের সবুজ দাগ
    box((2.94, length, 0.04), (0, mid, 3.72), M_TRIM)  # ছাদের নালি
    for up in (1.28, 1.5, 1.72, 1.94):  # গায়ের ঢেউখেলানো পাতের রেখা
        box((2.915, length, 0.025), (0, mid, up), M_TRIM)
    box((2.8, length - 0.3, 0.16), (0, mid, 1.04), M_TRIM)
    for fw in (mid - length * 0.3, mid + length * 0.3):  # ছাদের এসি, ওপরে বাতাস যাওয়ার ফাঁক
        box((1.9, 3.4, 0.28), (0, fw, 4.2), M_AC)
        for k in range(-5, 6):
            box((1.5, 0.12, 0.02), (0, fw + k * 0.28, 4.35), M_UNDER)
    # নিচের যন্ত্রপাতির বাক্স
    for off, size, w in ((-2.9, 1.9, 2.5), (-0.5, 2.4, 2.3), (2.3, 1.5, 2.5)):
        box((w, size, 0.55), (0, mid + off, 0.7), M_UNDER)
        for s in (-1, 1):
            box((0.03, size - 0.3, 0.36), (s * (w / 2 + 0.005), mid + off, 0.7), DARK)
    for s in (-1, 1):
        for fw in doors:
            box((0.03, 1.55, 2.14), (s * 1.452, fw, 2.17), M_TRIM)  # চৌকাঠ
            for k in (-1, 1):
                box((0.04, 0.67, 2.02), (s * 1.458, fw + k * 0.345, 2.14), M_DOOR)
                box((0.045, 0.07, 2.02), (s * 1.463, fw + k * 0.05, 2.14), M_RED)  # পাল্লার জোড়ায় লাল দাগ
                box((0.05, 0.38, 0.95), (s * 1.465, fw + k * 0.37, 2.52), M_WINDOW)
        for fw, w in windows:
            box((0.03, w + 0.14, 1.04), (s * 1.453, fw, 2.58), M_TRIM)
            box((0.04, w, 0.9), (s * 1.458, fw, 2.58), M_WINDOW)
            if w > 1.5:
                box((0.045, 0.05, 0.9), (s * 1.461, fw, 2.58), M_TRIM)
    for fw in (mid - length * 0.35, mid + length * 0.35):
        metro_bogie(fw)


def gangway(fw):
    """দুই বগির মাঝের ভাঁজ করা ঢাকা পথ"""
    for k in range(3):
        box((2.3 - (k % 2) * 0.12, 0.07, 2.55 - (k % 2) * 0.1), (0, fw + (k - 1) * 0.07, 2.35), DARK)


def metro_car():
    """মাঝের বগি: দুই পাশে চারটা করে দরজা, দুই মাথায় বগির মাঝের ঢাকা পথ"""
    metro_body(-10, 10, (-7.2, -2.4, 2.4, 7.2), ((-9.1, 1.1), (-4.8, 2.4), (0, 2.4), (4.8, 2.4), (9.1, 1.1)))
    for fw in (-10.1, 10.1):
        gangway(fw)


def metro_car_panto():
    """প্যান্টোগ্রাফওয়ালা মাঝের বগি: মাথা রেল থেকে ৫ মি উঁচুতে তার ছোঁয়"""
    metro_car()
    box((1.4, 1.8, 0.08), (0, 0, 4.14), M_UNDER)
    for s in (-1, 1):
        rod((s * 0.55, -0.7, 4.12), (s * 0.55, -0.7, 4.28), 0.09, ("metroInsulator", "a8442c"), 8)
        rod((s * 0.55, -0.7, 4.28), (0, 0.55, 4.62), 0.035, DARK, 6)
        rod((s * 0.4, 0.55, 4.62), (0, -0.05, 4.96), 0.028, DARK, 6)
    rod((-0.45, 0.55, 4.62), (0.45, 0.55, 4.62), 0.03, DARK, 6)
    for k in (-0.18, 0.18):
        box((1.7, 0.07, 0.05), (0, -0.05 + k, 4.98), DARK)
    rod((0, -0.25, 4.96), (0, 0.15, 4.96), 0.03, DARK, 6)


def metro_cab():
    """চালকের বগি: সামনে সবুজ মাথা, কালো কাচ, মাঝে সাদা আর হেডলাইট, নিচে লাল"""
    metro_body(-10, 8.6, (-7.2, -2.4, 2.4), ((-9.1, 1.1), (-4.8, 2.4), (0, 2.4), (5.0, 2.2), (7.0, 0.9)))
    gangway(-10.1)
    # নাক: পাশ থেকে দেখা আকৃতি (সামনে, উপরে, চওড়ার অনুপাত)
    panel([(8.55, 0.65, 1), (9.85, 0.65, 0.8), (10.15, 1.0, 0.9), (10.15, 1.35, 0.94), (8.55, 1.75, 1.004)], 1.45, M_RED)
    panel([(8.55, 1.75, 1), (10.15, 1.35, 0.94), (10.15, 2.4, 0.95), (8.55, 2.4, 1)], 1.45, M_WHITE)
    panel([(8.55, 2.4, 1), (10.15, 2.4, 0.95), (10.0, 3.55, 0.93), (9.55, 3.98, 0.82), (8.55, 4.08, 0.8)], 1.45, M_GREEN)
    panel([(10.12, 2.45, 0.84), (10.165, 2.45, 0.84), (10.06, 3.2, 0.82), (10.015, 3.2, 0.82)], 1.45, M_GLASS)  # সামনের কাচ
    box((1.62, 0.05, 0.34), (0, 10.0, 3.42), DARK, 0.0)  # গন্তব্যের বোর্ডের ঘর (লেখা গেমে বসে)
    rod((0.1, 10.19, 2.5), (0.55, 10.13, 2.98), 0.016, DARK, 5)  # ওয়াইপার
    rod((0, 10.16, 2.45), (0, 10.07, 3.2), 0.02, DARK, 5)
    for s in (-1, 1):
        box((0.52, 0.08, 0.28), (s * 0.84, 10.14, 1.72), DARK)  # বাতির ঘর
        blob((0.11, 0.07, 0.11), (s * 0.97, 10.2, 1.72), ("metroHead", "fff6d0"), 2)
        blob((0.08, 0.06, 0.08), (s * 0.71, 10.2, 1.72), ("metroTail", "ff4136"), 2)
        # পাশের কাচ আর চালকের দরজা
        box((0.04, 0.6, 0.8), (s * 1.405, 8.95, 2.7), M_GLASS)
        box((0.03, 0.8, 2.14), (s * 1.455, 8.05, 2.17), M_TRIM)
        box((0.04, 0.68, 2.02), (s * 1.46, 8.05, 2.14), M_DOOR)
        box((0.05, 0.4, 0.7), (s * 1.465, 8.05, 2.62), M_WINDOW)
        rod((s * 1.5, 7.55, 1.5), (s * 1.5, 7.55, 2.7), 0.02, M_TRIM, 5)  # হাতল
        rod((s * 0.55, 10.0, 0.55), (s * 0.35, 10.3, 0.5), 0.05, M_UNDER, 6)
    box((0.35, 0.45, 0.28), (0, 10.3, 0.78), M_UNDER)  # কাপলার
    box((2.0, 0.25, 0.35), (0, 9.75, 0.52), M_UNDER)


def export(build):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build()
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    bpy.context.object.name = build.__name__
    path = os.path.join(OUT, build.__name__ + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True)
    print("MODEL", build.__name__, len(bpy.context.object.data.polygons), "faces", os.path.getsize(path), "bytes")


os.makedirs(OUT, exist_ok=True)
only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
for model in (bike, rider, rider_stop, rider_hands, cop, cop_stop, player_body, player_arm, player_thigh, player_shin, pillion, person, walker_body, walker_body2, walker_thigh, walker_shin, walker_arm,
              tree, tree_low, tree_tall, tree_tall_low, palm_tree, palm_low, bush, bush_low, bush_flower, bush_flower_low, lamp, lamp_low, car, cng, bus, ambulance, microbus, rickshaw, metro_car, metro_car_panto, metro_cab):
    if not only or model.__name__ in only:
        export(model)
