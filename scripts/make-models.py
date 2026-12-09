# low-poly মডেল বানিয়ে public/models/*.glb-এ এক্সপোর্ট করে
# চালান: blender --background --python scripts/make-models.py
# শুধু কয়েকটা বানাতে শেষে: -- bike rider
# স্থানাঙ্ক (ডানে, সামনে, উপরে) মিটারে; মাটি = 0
import math
import os
import sys

import bmesh
import bpy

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


def ring(forward, x, major, minor, material, segments=28):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=segments, minor_segments=8,
                                     location=place((x, forward, 0.37)), rotation=(0, math.pi / 2, 0))
    finish(material)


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


def wheel(forward, width):
    ring(forward, 0, 0.28, 0.09, TYRE)
    for x in (-width, width):  # চওড়া টায়ার
        ring(forward, x, 0.285, 0.07, TYRE)
    ring(forward, 0, 0.21, 0.022, DARK)  # রিম
    rod((-0.08, forward, 0.37), (0.08, forward, 0.37), 0.055, METAL, 12)
    for i in range(5):  # অ্যালয় স্পোক
        a = i * math.tau / 5
        rod((0, forward, 0.37), (0, forward + math.cos(a) * 0.21, 0.37 + math.sin(a) * 0.21), 0.022, DARK, 6)


def disc(forward, x, radius):
    ring(forward, x, radius, 0.012, METAL, 24)
    ring(forward, x, radius * 0.72, 0.012, METAL, 24)


def bike():
    """লাল-কালো স্পোর্টস বাইক"""
    wheel(0.72, 0.025)
    wheel(-0.72, 0.045)
    for x in (-0.085, 0.085):
        disc(0.72, x, 0.16)
        rod((x * 1.3, 0.72, 0.37), (x * 1.3, 0.6, 0.65), 0.028, METAL, 10)  # ফর্ক
        rod((x * 1.3, 0.6, 0.65), (x * 1.3, 0.45, 1.0), 0.042, DARK, 10)
        rod((x * 1.6, -0.72, 0.37), (x * 1.4, -0.15, 0.5), 0.04, DARK)  # সুইংআর্ম
    disc(-0.72, -0.1, 0.11)

    # ইঞ্জিন, গোল কভার ও রেডিয়েটর
    panel([(-0.2, 0.34, 0.8), (0.3, 0.32, 0.8), (0.36, 0.66, 1), (-0.16, 0.7, 1)], 0.14, DARK)
    for x in (-0.15, 0.15):
        rod((x - 0.025, 0.0, 0.46), (x + 0.025, 0.0, 0.46), 0.12, METAL, 16)
        rod((x - 0.02, -0.14, 0.58), (x + 0.02, -0.14, 0.58), 0.055, METAL, 12)
    panel([(0.36, 0.4, 1), (0.42, 0.42, 1), (0.46, 0.72, 1), (0.4, 0.72, 1)], 0.15, METAL)

    # পেটের নিচের ফেয়ারিং
    panel([(-0.12, 0.3, 0.6), (0.34, 0.2, 0.9), (0.46, 0.32, 1), (0.3, 0.4, 1), (-0.02, 0.38, 0.8)], 0.16, PAINT)
    # দুই পাশের ফেয়ারিং: লাল পাত, মাঝে কালো ফাঁক
    for x in (-0.18, 0.18):
        panel([(0.12, 0.44, 1), (0.46, 0.36, 1), (0.64, 0.84, 1), (0.52, 0.9, 1), (0.22, 0.74, 1)], 0.022, PAINT, x)
        panel([(0.2, 0.52, 1), (0.34, 0.5, 1), (0.46, 0.72, 1), (0.3, 0.7, 1)], 0.028, DARK, x * 1.04)
        panel([(-0.2, 0.62, 1), (-0.06, 0.6, 1), (0.42, 0.84, 1), (0.36, 0.92, 1)], 0.02, DARK, x * 0.82)  # ফ্রেম

    # ছুঁচালো নাক, দুই হেডলাইট, উইন্ডস্ক্রিন
    panel([(0.4, 0.78, 1), (0.8, 0.8, 0.35), (0.84, 0.88, 0.3), (0.62, 1.05, 0.7), (0.44, 1.02, 1)], 0.19, PAINT)
    for x in (-0.07, 0.07):
        panel([(0.72, 0.84, 1), (0.83, 0.84, 1), (0.74, 0.93, 1)], 0.045, LIGHT, x)
    panel([(0.62, 1.04, 1), (0.66, 1.05, 1), (0.44, 1.26, 0.45), (0.4, 1.24, 0.45)], 0.13, ("glass", "1d2a36"))
    for x in (-0.27, 0.27):  # আয়না
        rod((x * 0.5, 0.58, 1.0), (x, 0.6, 1.08), 0.015, DARK, 6)
        panel([(0.55, 1.06, 1), (0.66, 1.07, 1), (0.6, 1.13, 1), (0.54, 1.12, 1)], 0.05, DARK, x * 1.1)

    # উঁচু তেলের ট্যাংক, চালকের সিট, উঠে যাওয়া লেজ
    panel([(-0.12, 0.72, 0.55), (0.44, 0.8, 0.8), (0.34, 1.02, 0.55), (0.12, 1.07, 0.7), (-0.06, 0.92, 0.6)], 0.18, PAINT)
    panel([(0.0, 1.04, 1), (0.24, 1.075, 1), (0.34, 1.025, 1), (0.1, 1.09, 1)], 0.05, DARK)
    panel([(-0.5, 0.78, 0.8), (-0.06, 0.74, 1), (-0.04, 0.86, 1), (-0.46, 0.86, 0.8)], 0.14, TYRE)
    panel([(-1.08, 0.98, 0.25), (-0.74, 0.76, 0.9), (-0.14, 0.64, 1), (-0.16, 0.76, 1), (-0.5, 0.82, 0.9)], 0.15, PAINT)
    panel([(-0.86, 0.94, 0.5), (-0.52, 0.83, 1), (-0.5, 0.92, 1), (-0.82, 1.0, 0.5)], 0.1, TYRE)
    panel([(-1.1, 0.95, 1), (-1.0, 0.88, 1), (-0.98, 0.94, 1), (-1.08, 1.0, 1)], 0.05, ("tail", "d50000"))
    rod((0, -0.88, 0.82), (0, -1.08, 0.62), 0.025, DARK, 6)  # নম্বর প্লেটের হাতল
    box((0.18, 0.03, 0.13), (0, -1.1, 0.58), DARK)

    panel([(0.58, 0.72, 0.7), (0.76, 0.76, 1), (0.98, 0.64, 0.7), (0.94, 0.62, 0.7), (0.76, 0.7, 1)], 0.1, PAINT)  # মাডগার্ড
    for x in (-0.3, 0.3):  # নিচু ক্লিপ-অন হ্যান্ডেল
        rod((x * 0.3, 0.46, 1.0), (x, 0.4, 0.99), 0.018, METAL, 8)
        rod((x, 0.4, 0.99), (x * 1.35, 0.38, 0.98), 0.032, TYRE, 8)
        rod((x * 0.5, -0.14, 0.45), (x * 0.9, -0.14, 0.45), 0.02, METAL, 6)  # ফুটরেস্ট

    # ডান পাশের সাইলেন্সার ও পাইপ
    rod((0.1, 0.38, 0.42), (0.13, 0.12, 0.24), 0.035, METAL)
    rod((0.13, 0.12, 0.24), (0.17, -0.32, 0.3), 0.035, METAL)
    rod((0.17, -0.32, 0.3), (0.21, -0.54, 0.44), 0.045, METAL)
    rod((0.21, -0.54, 0.44), (0.23, -0.94, 0.6), 0.075, METAL, 12)
    rod((0.23, -0.93, 0.596), (0.232, -0.98, 0.616), 0.055, TYRE, 12)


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


def rider():
    # স্পোর্টস বাইকে সামনে ঝুঁকে বসা
    biker(SHIRT, HELMET, (-0.28, 0.94), (0.1, 0.84), (-0.12, 0.47), (0.05, 1.33), (0.4, 0.99))


def rider_stop():
    # থেমে বাম পা মাটিতে
    biker(SHIRT, HELMET, (-0.28, 0.94), (0.1, 0.84), (-0.12, 0.47), (0.05, 1.33), (0.4, 0.99), foot_down=True)


def rider_hands():
    """চালকের চোখে ভিউতে শুধু হ্যান্ডেল ধরা দুই হাত (কবজির আগের অংশ ও দস্তানা); rider-এর সাথে মাপ এক"""
    mix = lambda a, b, k: tuple(p + (q - p) * k for p, q in zip(a, b))
    shoulder, hand = (0.05, 1.33), (0.4, 0.99)
    elbow = (hand[0] * 0.45 + shoulder[0] * 0.55 - 0.04, hand[1] * 0.45 + shoulder[1] * 0.55 - 0.04)
    wrist = (hand[0] - 0.05, hand[1] + 0.01)
    for s in (-1, 1):
        # চোখ থেকে দেখলে বাহু ছবির নিচের কোণ থেকে হ্যান্ডেলে আসে: কনুই নিচে-বাইরে (ছবির বাইরে) রাখা
        low_elbow = (s * 0.46, -0.02, 0.93)
        cone(low_elbow, (s * 0.32, *wrist), 0.06, 0.043, SHIRT)
        cone((s * 0.311, *mix(elbow, wrist, 0.82)), (s * 0.322, *wrist), 0.05, 0.048, GLOVE)
        blob((0.045, 0.062, 0.042), (s * 0.33, *hand), GLOVE, 2)
        # হ্যান্ডেল মুঠো করে ধরা আঙুল
        rod((s * 0.3, hand[0] + 0.02, hand[1] + 0.035), (s * 0.375, hand[0] + 0.0, hand[1] + 0.03), 0.022, GLOVE, 6)
        rod((s * 0.3, hand[0] + 0.035, hand[1] - 0.005), (s * 0.375, hand[0] + 0.015, hand[1] - 0.01), 0.02, GLOVE, 6)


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


def tree():
    rod((0, 0, 0), (0, 0, 2.4), 0.18, BARK, 10)
    for at, r in (((0, 0, 3.3), 1.25), ((0.7, 0.2, 2.9), 0.8), ((-0.6, -0.3, 3.0), 0.85), ((0.1, 0.3, 4.2), 0.8)):
        ball(r, at, LEAF, 3)


def tree_low():
    rod((0, 0, 0), (0, 0, 2.4), 0.18, BARK, 4)
    ball(1.5, (0, 0, 3.4), LEAF, 1)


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


# ---------- মেট্রো রেল (লাইন ৬ ধাঁচের): সাদা শরীর, জানালার ওপরে সবুজ দাগ, দরজায় লাল দাগ, চালকের মাথা সবুজ-কালো কাচ, নিচে লাল ----------
# এক বগি ২০ মি; মাটি = রেলের ওপরের তল; সামনে = +forward (চালকের বগির নাক)
M_WHITE = ("metroWhite", "f2f2ef")
M_GREEN = ("metroGreen", "1e9e58")
M_RED = ("metroRed", "d7262c")
M_WINDOW = ("metroWindow", "6f777e")
M_DOOR = ("metroDoor", "dcdfe2")
M_ROOF = ("metroRoof", "cfd3d6")
M_GLASS = ("glass", "1d2a36")


def metro_body(back, front, doors, windows):
    """বগির শরীর back থেকে front পর্যন্ত (সামনে মিটারে); doors/windows = দরজা-জানালার মাঝ"""
    length, mid = front - back, (front + back) / 2
    box((2.9, length, 2.65), (0, mid, 2.425), M_WHITE)
    box((2.7, length, 0.2), (0, mid, 3.85), M_ROOF)
    box((2.92, length, 0.14), (0, mid, 3.5), M_GREEN)  # জানালার ওপরের সবুজ দাগ
    box((2.4, length - 1, 0.55), (0, mid, 0.85), DARK)  # নিচের কাঠামো
    for fw in (mid - length * 0.28, mid + length * 0.28):
        box((1.6, 3.0, 0.32), (0, fw, 4.1), ("metroAC", "bfc4c8"))  # ছাদের এসি
    for s in (-1, 1):
        for fw in doors:
            box((0.03, 1.4, 2.0), (s * 1.455, fw, 2.15), M_DOOR)
            box((0.04, 0.07, 2.0), (s * 1.462, fw, 2.15), M_RED)  # দুই পাল্লার মাঝে লাল দাগ
            for k in (-1, 1):
                box((0.04, 0.42, 0.75), (s * 1.465, fw + k * 0.36, 2.62), M_WINDOW)
        for fw, w in windows:
            box((0.03, w, 0.85), (s * 1.458, fw, 2.65), M_WINDOW)
    for fw in (mid - length * 0.33, mid + length * 0.33):  # দুই বগি-চাকার সেট
        box((2.2, 2.6, 0.3), (0, fw, 0.6), DARK)
        for s in (-1, 1):
            for k in (-1, 1):
                rod((s * 0.82, fw + k * 0.95, 0.43), (s * 0.7, fw + k * 0.95, 0.43), 0.43, ("metroWheel", "3a3d42"), 12)


def metro_car():
    """মাঝের বগি: দুই পাশে চারটা করে দরজা, দুই মাথায় বগির মাঝের ঢাকা পথ"""
    metro_body(-10, 10, (-7.2, -2.4, 2.4, 7.2), ((-9.1, 1.1), (-4.8, 2.4), (0, 2.4), (4.8, 2.4), (9.1, 1.1)))
    for fw in (-10.1, 10.1):
        box((1.7, 0.3, 2.5), (0, fw, 2.3), DARK)


def metro_cab():
    """চালকের বগি: সামনে সবুজ মাথা, কালো কাচ, মাঝে সাদা আর হেডলাইট, নিচে লাল"""
    metro_body(-10, 8.6, (-7.2, -2.4, 2.4), ((-9.1, 1.1), (-4.8, 2.4), (0, 2.4), (5.0, 2.2), (7.7, 1.0)))
    box((1.7, 0.3, 2.5), (0, -10.1, 2.3), DARK)
    # নাক: পাশ থেকে দেখা আকৃতি (সামনে, উপরে, চওড়ার অনুপাত)
    panel([(8.55, 0.6, 1), (9.9, 0.6, 0.85), (10.15, 0.95, 0.92), (10.15, 1.4, 0.97), (8.55, 1.4, 1)], 1.45, M_RED)
    panel([(8.55, 1.4, 1), (10.15, 1.4, 0.97), (10.1, 2.4, 1), (8.55, 2.4, 1)], 1.45, M_WHITE)
    panel([(8.55, 2.4, 1), (10.1, 2.4, 1), (9.85, 3.45, 0.95), (9.35, 3.9, 0.88), (8.55, 3.95, 0.93)], 1.45, M_GREEN)
    panel([(10.105, 2.52, 0.84), (10.15, 2.52, 0.84), (9.93, 3.36, 0.8), (9.885, 3.36, 0.8)], 1.45, M_GLASS)  # সামনের কাচ
    box((1.2, 0.05, 0.16), (0, 9.42, 3.72), M_GLASS)  # গন্তব্যের বোর্ড
    box((1.0, 0.03, 0.08), (0, 9.45, 3.72), ("metroLed", "ffb300"))
    for s in (-1, 1):
        box((0.42, 0.06, 0.26), (s * 0.85, 10.14, 1.95), ("metroLamp", "e9eef2"))  # হেডলাইটের ঘর
        for k in (-1, 1):
            blob((0.07, 0.03, 0.07), (s * 0.85 + k * 0.1, 10.17, 1.95), LIGHT, 1)
        box((0.03, 1.0, 0.75), (s * 1.46, 8.9, 2.75), M_GLASS)  # চালকের পাশের জানালা
    box((0.35, 0.4, 0.3), (0, 10.25, 0.8), DARK)  # কাপলার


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
for model in (bike, rider, rider_stop, rider_hands, pillion, person, walker_body, walker_body2, walker_thigh, walker_shin, walker_arm,
              tree, tree_low, lamp, lamp_low, car, cng, bus, ambulance, metro_car, metro_cab):
    if not only or model.__name__ in only:
        export(model)
