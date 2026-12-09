# মিরপুর এলাকা (রাস্তার ধারের দেয়ালের জন্য, src/roadwalls.ts): OSM-এর place বিন্দু (মিরপুর ১-১৫, পল্লবী, কাফরুল ইত্যাদি)
# ব্যবহার: python scripts/mirpur-area.py <bangladesh-latest.osm.pbf> > src/data/mirpur.json   (pyosmium লাগে)
# মিটারে, public/map/meta.json-এর origin থেকে; একেক বিন্দুর RADIUS মিটারের মধ্যে = মিরপুর
import sys, json, math
import osmium
sys.stdout.reconfigure(encoding="utf-8")
meta = json.load(open("public/map/meta.json", encoding="utf-8"))
lat0, lon0 = meta["origin"]
RADIUS = 900
KEYS = ("mirpur", "pallabi", "kafrul", "kazipara", "shewrapara", "senpara", "rupnagar", "shah ali", "ibrahimpur",
        "monipur", "kalshi", "duaripara", "bhashantek")
SKIP = ("monipuri para",)  # নামে মেলে, কিন্তু মিরপুরে নয়

def proj(lat, lon):
    return [round((lon - lon0) * 111320 * math.cos(lat0 * math.pi / 180), 1), round((lat - lat0) * 111320, 1)]

class H(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.found = []
    def node(self, n):
        if "place" not in n.tags: return
        name = (n.tags.get("name:en") or n.tags.get("name", "")).lower()
        if not any(k in name for k in KEYS) or any(k in name for k in SKIP): return
        x, z = proj(n.location.lat, n.location.lon)
        if math.hypot(x, z) < 6000:  # একই নামের দূরের জায়গা বাদ
            self.found.append({"name": n.tags.get("name:en") or n.tags.get("name"), "x": x, "z": z})

h = H()
h.apply_file(sys.argv[1])
h.found.sort(key=lambda p: p["name"])
print(json.dumps({"radius": RADIUS, "places": h.found}, ensure_ascii=False, indent=1))
