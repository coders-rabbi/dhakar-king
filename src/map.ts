// ঢাকা শহরের ম্যাপ ডেটা (© OpenStreetMap contributors, ODbL) ও রাস্তার হিসাব
// public/map/meta.json ও roads.bin খেলা শুরুর সময় আনা হয় (বানায় scripts/fetch-osm.mjs)
// কেন্দ্র (0, 0) মিরপুর-১০ গোলচত্বর; x পূর্ব, z উত্তর, মিটারে
import type { P } from "./config";
import { loading } from "./loading";

export type Road = {
  ax: number; az: number; bx: number; bz: number; w: number; kind: string; len: number; dx: number; dz: number;
  connected: boolean; oneway: boolean; name: number; // name = streetNames-এ কত নম্বর (-1 = নাম নেই)
  id: number; // roads-এ কত নম্বর (একই OSM রাস্তার অংশগুলো পরপর)
  seen: number; // roadsIn-এ একই রাস্তা দুবার না নিতে
};
// [উচ্চতা, কোণার বিন্দু, নাম?, ধরন?]
export type Building = [number, [number, number][], string?, string?];
type Meta = {
  tile: number; count: number; kinds: string[]; widths: Record<string, number>;
  bounds: { x0: number; z0: number; x1: number; z1: number };
  tiles: string[]; buildingTiles: string[]; boundary: [number, number][][];
  signals: [number, number][]; metro: [number, number][]; streets: [number, number, number, number][]; streetNames: string[];
};

export const KIND_COLORS: Record<string, string> = {
  mosque: "#1f8a4c", // মসজিদ: সবুজ
  school: "#d9a406", // স্কুল-কলেজ: হলুদ
  health: "#d93a40", // হাসপাতাল-ক্লিনিক: লাল
  market: "#e8701a", // মার্কেট-ব্যাংক-দোকান: কমলা
  church: "#7d4bab", // চার্চ: বেগুনি
  police: "#8e979d", // থানা: ধূসর
};

// বড় ফাইল নামানোর সময় লোডিং পর্দায় অগ্রগতি
async function download(file: string, from: number, to: number) {
  const res = await fetch(`${import.meta.env.BASE_URL}map/${file}`);
  if (!res.ok || !res.body) throw new Error(`${file} পাওয়া গেল না (${res.status}) — scripts/fetch-osm.mjs চালান`);
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader(), parts: Uint8Array[] = [];
  let got = 0, shown = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    // পর্দা আঁকার সুযোগ দিতে একটু থামে, তাই প্রতি টুকরোয় নয়, ২৫% পরপর
    if (total && got - shown > total / 4) {
      shown = got;
      await loading("map", from + ((to - from) * got) / total, 100);
    }
  }
  const all = new Uint8Array(got);
  let at = 0;
  for (const p of parts) all.set(p, (at += p.length) - p.length);
  return all.buffer;
}

await loading("map", 0, 100);
const meta: Meta = JSON.parse(new TextDecoder().decode(await download("meta.json", 0, 25)));
const bin = await download("roads.bin", 25, 100);

export const TILE = meta.tile;
export const BOUNDS = meta.bounds;
export const tileKeys = new Set(meta.tiles); // খেলার এলাকার টাইল (ঢাকা মহানগরের সীমানা ঘিরে)
export const buildingTiles = new Set(meta.buildingTiles); // যে টাইলে বিল্ডিংয়ের ফাইল আছে
export const boundary = meta.boundary;
export const metro = meta.metro;
export const streets = meta.streets;
export const streetNames = meta.streetNames;
export const signalPoints: P[] = meta.signals.map(([x, z]) => ({ x, z }));
export const tileOf = (p: P) => `${Math.floor(p.x / TILE)}_${Math.floor(p.z / TILE)}`;
export const inBounds = (p: P, margin = 0) => tileKeys.has(tileOf(p)) &&
  p.x > BOUNDS.x0 + margin && p.x < BOUNDS.x1 - margin && p.z > BOUNDS.z0 + margin && p.z < BOUNDS.z1 - margin;

const n = meta.count;
const coords = new Float32Array(bin, 0, n * 4);
const nameOf = new Int32Array(bin, n * 16, n);
const bytes = new Uint8Array(bin);
export const roads: Road[] = new Array(n);
for (let i = 0; i < n; i++) {
  const ax = coords[i * 4], az = coords[i * 4 + 1], bx = coords[i * 4 + 2], bz = coords[i * 4 + 3];
  const kind = meta.kinds[bytes[n * 20 + i]], flags = bytes[n * 21 + i];
  const len = Math.hypot(bx - ax, bz - az) || 1;
  roads[i] = { ax, az, bx, bz, w: meta.widths[kind], kind, len, dx: (bx - ax) / len, dz: (bz - az) / len,
    connected: (flags & 1) === 1, oneway: (flags & 2) === 2, name: nameOf[i], id: i, seen: 0 };
}

// ৫০ মি খোপে রাস্তা, যাতে পুরো শহরের তালিকা বারবার ঘাঁটতে না হয়
const CELL = 50;
const grid = new Map<number, Road[]>();
const key = (i: number, j: number) => (i + 20000) * 40000 + (j + 20000);
for (const r of roads) {
  for (let i = Math.floor(Math.min(r.ax, r.bx) / CELL); i <= Math.floor(Math.max(r.ax, r.bx) / CELL); i++)
    for (let j = Math.floor(Math.min(r.az, r.bz) / CELL); j <= Math.floor(Math.max(r.az, r.bz) / CELL); j++) {
      const k = key(i, j);
      const list = grid.get(k);
      if (list) list.push(r);
      else grid.set(k, [r]);
    }
}
let stamp = 0;

// রাস্তার t অংশে, মাঝরেখা থেকে বামে side মিটার (বাংলাদেশে বাম দিকে চলে)
export const onRoad = (r: Road, t: number, side: number): P => ({
  x: r.ax + (r.bx - r.ax) * t - r.dz * side,
  z: r.az + (r.bz - r.az) * t + r.dx * side,
});

// চৌকো এলাকার আশপাশের রাস্তা
export function roadsIn(x0: number, z0: number, x1: number, z1: number, margin = 30) {
  const out: Road[] = [], mark = ++stamp;
  x0 -= margin; z0 -= margin; x1 += margin; z1 += margin;
  for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
    for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++)
      for (const r of grid.get(key(i, j)) ?? []) {
        if (r.seen === mark) continue;
        r.seen = mark;
        if (Math.max(r.ax, r.bx) > x0 && Math.min(r.ax, r.bx) < x1 && Math.max(r.az, r.bz) > z0 && Math.min(r.az, r.bz) < z1) out.push(r);
      }
  return out;
}

function nearestIn(p: P, list: Road[]) {
  let best = list[0], bestT = 0, bestD = Infinity;
  for (const r of list) {
    const t = Math.max(0, Math.min(1, ((p.x - r.ax) * r.dx + (p.z - r.az) * r.dz) / r.len));
    const d = Math.hypot(p.x - r.ax - (r.bx - r.ax) * t, p.z - r.az - (r.bz - r.az) * t);
    if (d < bestD) { best = r; bestT = t; bestD = d; }
  }
  return { road: best, t: bestT, distance: bestD };
}

// list না দিলে: কাছের সংযুক্ত রাস্তা (accept দিয়ে অন্য শর্ত), খোঁজার এলাকা ধাপে ধাপে বড় হয়
export function nearestRoad(p: P, list?: Road[], accept: (r: Road) => boolean = r => r.connected) {
  if (list) return nearestIn(p, list);
  for (let reach = 60; ; reach *= 2) {
    const close = roadsIn(p.x - reach, p.z - reach, p.x + reach, p.z + reach, 0).filter(accept);
    const found = close.length ? nearestIn(p, close) : null;
    if (found && (found.distance <= reach || reach > 20000)) return found;
    if (reach > 20000) return nearestIn(p, roads.filter(accept));
  }
}

// p-এর কাছের (within মিটারের মধ্যে) নামওয়ালা রাস্তার নাম; OSM-এ নাম না থাকলে null
export function streetName(p: P, within = 25): string | null {
  let best: string | null = null, bestD = within;
  for (const r of roadsIn(p.x, p.z, p.x, p.z, within + 12)) {
    if (r.name < 0) continue;
    const d = nearestIn(p, [r]).distance - r.w / 2;
    if (d < bestD) [best, bestD] = [streetNames[r.name], d];
  }
  return best;
}

// যাত্রীর জন্য এলোমেলো জায়গা, from থেকে 90–400 m দূরে, সংযুক্ত রাস্তায়
export function roadPoint(from: P): { stop: P; curb: P } {
  for (let reach = 400; ; reach *= 2) {
    const close = roadsIn(from.x - reach, from.z - reach, from.x + reach, from.z + reach, 0).filter(r => r.connected);
    const total = close.reduce((s, r) => s + r.len, 0);
    for (let tries = 0; tries < 300 && close.length; tries++) {
      let at = Math.random() * total;
      const r = close.find(r => (at -= r.len) <= 0) ?? close[0];
      const t = Math.random();
      const stop = onRoad(r, t, r.w / 4);
      if (!inBounds(stop, 10)) continue;
      const away = Math.hypot(stop.x - from.x, stop.z - from.z);
      if (away > 90 && (away < 400 || reach > 400)) return { stop, curb: onRoad(r, t, r.w / 4 + 1.5) };
    }
  }
}

// শুরুর জায়গা: গোলচত্বরের দক্ষিণে বড় রাস্তায়, উত্তরমুখী
// অন্য জায়গা থেকে শুরু (পরীক্ষার জন্য): ঠিকানার শেষে ?start=x,z (মিটার), সেখানকার কাছের রাস্তায়
function findStart() {
  const asked = new URLSearchParams(location.search).get("start")?.split(",").map(Number);
  if (asked?.length === 2 && asked.every(Number.isFinite)) {
    const { road, t } = nearestRoad({ x: asked[0], z: asked[1] });
    const p = onRoad(road, t, road.w / 4);
    return { x: p.x, z: p.z, a: Math.atan2(road.dx, road.dz) };
  }
  const { road, t } = nearestRoad({ x: 0, z: -130 }, undefined, r => r.connected && r.kind === "primary");
  const north = road.dz >= 0 ? 1 : -1;
  const p = onRoad(road, t, north * road.w / 4);
  return { x: p.x, z: p.z, a: Math.atan2(north * road.dx, north * road.dz) };
}
export const start = findStart();
