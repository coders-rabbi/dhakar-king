# বাংলাদেশের OSM ফাইল (Geofabrik .osm.pbf) থেকে ঢাকা শহরের (ঢাকা মহানগর সীমানা) অংশ কাটা
# ফল: এক লাইনে একটা way (Overpass-এর "out geom"-এর মতো) → fetch-osm.mjs পড়ে টাইল বানায়
# চালান (pyosmium লাগে):  python scripts/extract-dhaka.py <bangladesh.osm.pbf> <out.ndjson>
# ডেটা © OpenStreetMap contributors, ODbL
import json
import re
import sys
import time

import osmium

sys.stdout.reconfigure(encoding="utf-8")  # উইন্ডোজ কনসোলে বাংলা
src, out_path = sys.argv[1], sys.argv[2]
CITY = re.compile(r"^Dhaka Metropolitan$", re.I)  # OSM-এ "ঢাকা মহানগর" (admin_level 6)
MARGIN = 0.004  # সীমানার বাইরে ~৪০০ মি পর্যন্ত রাখা (পরে টাইলে ছাঁটা হয়)
started = time.time()


def log(*a):
    print(f"[{time.time() - started:6.1f}s]", *a, flush=True)


# ১. ঢাকা মহানগরের সীমানা relation
cities = {}
for r in osmium.FileProcessor(src, osmium.osm.RELATION).with_filter(osmium.filter.TagFilter(("boundary", "administrative"))):
    name = r.tags.get("name:en") or r.tags.get("name") or ""
    if CITY.search(name):
        cities[r.id] = {"name": name, "outer": [m.ref for m in r.members if m.type == "w" and m.role != "inner"]}
log("সীমানা:", [c["name"] for c in cities.values()])
if not cities:
    sys.exit("ঢাকা মহানগরের সীমানা পাওয়া গেল না")

# ২. সীমানার way-গুলোর বিন্দু
member_ids = {w for c in cities.values() for w in c["outer"]}
member_geo = {}
# বিন্দুর জায়গা মনে রাখা C++-এ; Python-এ আসে শুধু দরকারি way (কোটি বিন্দু Python-এ আনলে খুব ধীর)
for w in (osmium.FileProcessor(src, osmium.osm.NODE | osmium.osm.WAY).with_locations()
          .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.IdFilter(member_ids))):
    if w.is_way():
        member_geo[w.id] = [(n.lon, n.lat) for n in w.nodes if n.location.valid()]
log("সীমানার way:", len(member_geo), "/", len(member_ids))


# টুকরো way জোড়া দিয়ে বন্ধ রিং
def rings(parts):
    parts = [p[:] for p in parts if len(p) > 1]
    done = []
    while parts:
        ring = parts.pop()
        while ring[0] != ring[-1]:
            for i, p in enumerate(parts):
                if p[0] == ring[-1]:
                    ring += p[1:]
                elif p[-1] == ring[-1]:
                    ring += p[::-1][1:]
                else:
                    continue
                parts.pop(i)
                break
            else:
                break  # জোড়া লাগল না: যতটুকু আছে
        done.append(ring)
    return done


boundary = []
for c in cities.values():
    boundary += rings([member_geo[w] for w in c["outer"] if w in member_geo])
lons = [p[0] for r in boundary for p in r]
lats = [p[1] for r in boundary for p in r]
box = (min(lons) - MARGIN, min(lats) - MARGIN, max(lons) + MARGIN, max(lats) + MARGIN)
log("রিং:", len(boundary), "bbox:", [round(v, 4) for v in box])

inside_box = lambda lon, lat: box[0] <= lon <= box[2] and box[1] <= lat <= box[3]

# ৩. bbox-এর ভেতরের রাস্তা, বিল্ডিং, মেট্রো, সিগন্যাল
keep = lambda t: "highway" in t or "building" in t or (t.get("railway") == "subway" and "bridge" in t) or t.get("junction") == "roundabout"
counts = {"way": 0, "node": 0}
with open(out_path, "w", encoding="utf-8") as out:
    out.write(json.dumps({"type": "boundary", "rings": [[[round(lon, 7), round(lat, 7)] for lon, lat in r] for r in boundary]}) + "\n")
    proc = (osmium.FileProcessor(src, osmium.osm.NODE | osmium.osm.WAY).with_locations()
            .with_filter(osmium.filter.TagFilter(("highway", "traffic_signals")).enable_for(osmium.osm.NODE))
            .with_filter(osmium.filter.KeyFilter("highway", "building", "railway", "junction").enable_for(osmium.osm.WAY)))
    for o in proc:
        if o.is_node():
            if o.tags.get("highway") == "traffic_signals" and inside_box(o.location.lon, o.location.lat):
                out.write(json.dumps({"type": "node", "lat": round(o.location.lat, 7), "lon": round(o.location.lon, 7)}) + "\n")
                counts["node"] += 1
            continue
        if not o.is_way() or not keep(o.tags):
            continue
        geo = [(n.lat, n.lon) for n in o.nodes if n.location.valid()]
        if len(geo) < 2 or not any(inside_box(lon, lat) for lat, lon in geo):
            continue
        tags = {t.k: t.v for t in o.tags}
        out.write(json.dumps({"type": "way", "id": o.id, "tags": tags,
                              "geometry": [{"lat": round(a, 7), "lon": round(b, 7)} for a, b in geo]}, ensure_ascii=False) + "\n")
        counts["way"] += 1
        if counts["way"] % 200000 == 0:
            log("way:", counts["way"])
log("শেষ:", counts)
