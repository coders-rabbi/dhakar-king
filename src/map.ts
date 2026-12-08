// মিরপুর-১০ এর ম্যাপ ডেটা (© OpenStreetMap contributors, ODbL) ও রাস্তার হিসাব
import data from "./data/mirpur10.json";
import type { P } from "./config";

export type Road = { ax: number; az: number; bx: number; bz: number; w: number; kind: string; len: number; dx: number; dz: number; connected: boolean; oneway: boolean };

export const HALF = data.half;
export const TILE = data.tile;
export const signalPoints: P[] = data.signals.map(([x, z]) => ({ x, z }));
// [উচ্চতা, কোণার বিন্দু, নাম?, ধরন?]
export type Building = [number, [number, number][], string?, string?];

export const KIND_COLORS: Record<string, string> = {
  mosque: "#1f8a4c", // মসজিদ: সবুজ
  school: "#d9a406", // স্কুল-কলেজ: হলুদ
  health: "#d93a40", // হাসপাতাল-ক্লিনিক: লাল
  market: "#e8701a", // মার্কেট-ব্যাংক-দোকান: কমলা
  church: "#7d4bab", // চার্চ: বেগুনি
};

export const roads: Road[] = (data.segments as [number, number, number, number, number, string, number, number][])
  .map(([ax, az, bx, bz, w, kind, c, o]) => {
    const len = Math.hypot(bx - ax, bz - az) || 1;
    return { ax, az, bx, bz, w, kind, len, dx: (bx - ax) / len, dz: (bz - az) / len, connected: c === 1, oneway: o === 1 };
  });

const reachable = roads.filter(r => r.connected);
const total = reachable.reduce((s, r) => s + r.len, 0);

// রাস্তার t অংশে, মাঝরেখা থেকে বামে side মিটার (বাংলাদেশে বাম দিকে চলে)
export const onRoad = (r: Road, t: number, side: number): P => ({
  x: r.ax + (r.bx - r.ax) * t - r.dz * side,
  z: r.az + (r.bz - r.az) * t + r.dx * side,
});

// চৌকো এলাকার আশপাশের রাস্তা (পুরো তালিকা বারবার না ঘাঁটতে)
export const roadsIn = (x0: number, z0: number, x1: number, z1: number, margin = 30) => roads.filter(r =>
  Math.max(r.ax, r.bx) > x0 - margin && Math.min(r.ax, r.bx) < x1 + margin &&
  Math.max(r.az, r.bz) > z0 - margin && Math.min(r.az, r.bz) < z1 + margin);

export function nearestRoad(p: P, list: Road[] = reachable) {
  let best = list[0], bestT = 0, bestD = Infinity;
  for (const r of list) {
    const t = Math.max(0, Math.min(1, ((p.x - r.ax) * r.dx + (p.z - r.az) * r.dz) / r.len));
    const d = Math.hypot(p.x - r.ax - (r.bx - r.ax) * t, p.z - r.az - (r.bz - r.az) * t);
    if (d < bestD) { best = r; bestT = t; bestD = d; }
  }
  return { road: best, t: bestT, distance: bestD };
}

// p-এর কাছের (within মিটারের মধ্যে) নামওয়ালা রাস্তার নাম; OSM-এ নাম না থাকলে null
export function streetName(p: P, within = 25): string | null {
  let best: string | null = null, bestD = within;
  roads.forEach((r, i) => {
    const n = data.segmentName[i];
    if (n < 0) return;
    const d = nearestRoad(p, [r]).distance - r.w / 2;
    if (d < bestD) [best, bestD] = [data.streetNames[n], d];
  });
  return best;
}

// যাত্রীর জন্য এলোমেলো জায়গা, from থেকে 90–400 m দূরে
export function roadPoint(from: P): { stop: P; curb: P } {
  for (let tries = 0; ; tries++) {
    let at = Math.random() * total;
    const r = reachable.find(r => (at -= r.len) <= 0) ?? reachable[0];
    const t = Math.random();
    const stop = onRoad(r, t, r.w / 4);
    if (Math.abs(stop.x) > HALF - 10 || Math.abs(stop.z) > HALF - 10) continue;
    const away = Math.hypot(stop.x - from.x, stop.z - from.z);
    if (away > 90 && (away < 400 || tries > 5000)) return { stop, curb: onRoad(r, t, r.w / 4 + 1.5) };
  }
}

// শুরুর জায়গা: গোলচত্বরের দক্ষিণে বড় রাস্তায়, উত্তরমুখী
function findStart() {
  const { road, t } = nearestRoad({ x: 0, z: -130 }, reachable.filter(r => r.kind === "primary"));
  const north = road.dz >= 0 ? 1 : -1;
  const p = onRoad(road, t, north * road.w / 4);
  return { x: p.x, z: p.z, a: Math.atan2(north * road.dx, north * road.dz) };
}
export const start = findStart();
