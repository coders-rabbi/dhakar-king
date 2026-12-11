// পথচারী: রাস্তার ধারে ফুটপাতে হাঁটে; সিগন্যালে গাড়ির বাতি লাল হলে, আর নিজের বসানো জেব্রায় (zebras.ts) পথচারীর পালায় রাস্তা পার হয়
// শুধু খেলোয়াড়ের আশপাশে থাকে (দূরে গেলে কাছে নতুন জায়গায় আসে)। শরীর ও হাঁটার ভঙ্গি people.ts-এ
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { P } from "./config";
import { onRoad, roadsIn, type Road } from "./map";
import { SEEN, knockPerson, makePerson, movePerson, putPerson, showPerson, stepFall, type Person } from "./people";
import { me } from "./player";
import { nodeAt, nodes } from "./roadGraph";
import { box } from "./scene";
import { redFor, signals, signalsNear } from "./signals";
import { zebraRed, zebraRuns } from "./zebras";

const WALKERS = 40; // ফুটপাতে হাঁটা মানুষ
const PER_CROSSING = 4, CROSSINGS = 6; // কাছের কয়েকটা সিগন্যাল/জেব্রায় পার হওয়া মানুষ
const AROUND = 180; // খেলোয়াড় থেকে এর বেশি দূরে গেলে কাছে আনা

const gap = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const size = () => 0.9 + rnd() * 0.16; // সবাই এক মাপের নয়

// বাইক গায়ের ওপর এসে পড়লে দাঁড়িয়ে যায়
function bikeComing(p: P) {
  const d = gap(p, me);
  if (d > 4 || Math.abs(me.v) < 0.5) return false;
  const ahead = ((p.x - me.x) * Math.sin(me.a) + (p.z - me.z) * Math.cos(me.a)) * Math.sign(me.v);
  return ahead > -0.5 || d < 1.6;
}

// ---------- ফুটপাতে হাঁটা ----------
// curb: চলার দিকের বাম (+1) না ডান (-1) পাশে; dir: রাস্তার a→b (+1) না b→a (-1); lane: কিনারা থেকে কত মিটার
type Walker = { person: Person; on: boolean; road: Road; at: number; dir: number; curb: number; lane: number; speed: number; rest: number; look: number };
const walkers: Walker[] = [];

const walkable = (r: Road) => r.connected && r.kind !== "footway" && r.kind !== "path";
const spot = (w: Walker) => onRoad(w.road, w.at / w.road.len, w.curb * w.dir * (w.road.w / 2 + w.lane));

function spawn(w: Walker) {
  const list = roadsIn(me.x - 170, me.z - 170, me.x + 170, me.z + 170, 0).filter(r => walkable(r) && r.len > 8);
  for (let tries = 0; tries < 30 && list.length; tries++) {
    const r = list[Math.floor(rnd() * list.length)], at = rnd() * r.len;
    const p = onRoad(r, at / r.len, 0), d = gap(p, me);
    if (d < 35 || d > 170) continue; // চোখের সামনে হঠাৎ উদয় না হয়
    Object.assign(w, { road: r, at, dir: rnd() < 0.5 ? 1 : -1, curb: rnd() < 0.5 ? 1 : -1, rest: 0, on: true });
    putPerson(w.person, spot(w), Math.atan2(r.dx * w.dir, r.dz * w.dir));
    showPerson(w.person, d < SEEN);
    return;
  }
  w.on = false;
  showPerson(w.person, false);
}

// রাস্তার শেষ মাথায় পৌঁছালে পাশের রাস্তায়, যতটা সম্ভব সোজা
function next(w: Walker) {
  const end = w.dir > 0 ? { x: w.road.bx, z: w.road.bz } : { x: w.road.ax, z: w.road.az };
  const id = nodeAt(end.x, end.z), here = id === undefined ? undefined : nodes[id];
  const hx = w.road.dx * w.dir, hz = w.road.dz * w.dir;
  const options = (here?.links ?? []).filter(l => l.road !== w.road && walkable(l.road)).map(l => {
    const dir = l.road.ax === end.x && l.road.az === end.z ? 1 : -1;
    return { road: l.road, dir, straight: l.road.dx * dir * hx + l.road.dz * dir * hz };
  });
  if (!options.length) {
    w.dir *= -1; // কানা গলি: ঘুরে ফেরা
    w.curb *= -1;
    return;
  }
  const pick = options.filter(o => o.straight > 0.3);
  const o = (pick.length ? pick : options)[Math.floor(rnd() * (pick.length || options.length))];
  w.road = o.road;
  w.dir = o.dir;
  w.at = o.dir > 0 ? 0 : o.road.len;
}

function updateWalkers(dt: number) {
  for (const w of walkers) {
    const here = w.person.root.position;
    if (!w.on || gap(here, me) > AROUND) {
      spawn(w);
      if (!w.on) continue;
    }
    showPerson(w.person, gap(here, me) < SEEN);
    if (w.person.fall) {
      if (stepFall(w.person, dt)) w.rest = 1.5; // উঠে একটু দাঁড়িয়ে তারপর হাঁটা
      continue;
    }
    // মাঝে মাঝে একটু দাঁড়ানো (দোকান দেখা, অপেক্ষা), বাইক আসলেও
    if (w.rest <= 0 && rnd() < dt * 0.015) {
      w.rest = 2 + rnd() * 5;
      // চলার দিক থেকে ডানে বা বামে (দোকানের দিকে বা রাস্তার দিকে) তাকানো
      w.look = Math.atan2(w.road.dx * w.dir, w.road.dz * w.dir) + (rnd() < 0.5 ? 1 : -1) * Math.PI / 2 + (rnd() - 0.5) * 0.6;
    }
    if (bikeComing(here)) w.rest = Math.max(w.rest, 0.8);
    if (w.rest > 0) {
      w.rest -= dt;
      movePerson(w.person, here, dt, w.look);
      continue;
    }
    w.at += w.dir * w.speed * dt;
    if (w.at < 0 || w.at > w.road.len) next(w);
    w.at = Math.max(0, Math.min(w.road.len, w.at));
    // মোড়ে লাফ না দিয়ে ধীরে বাঁক নেওয়া: যেখানে থাকার কথা সেদিকে হাঁটার গতিতে
    const want = spot(w), d = gap(here, want), most = w.speed * dt * 1.4;
    const to = d > most ? { x: here.x + ((want.x - here.x) / d) * most, z: here.z + ((want.z - here.z) / d) * most } : want;
    movePerson(w.person, to, dt);
  }
}

// ---------- সিগন্যালে রাস্তা পার ----------
// থামার রেখার একটু সামনে, রাস্তার এক কিনারা থেকে অন্য কিনারা
// red: গাড়ি থামার পালা শুরুর পর কত সেকেন্ড, গাড়ির চলার পালায় -1
type Crossing = { mid: P; lx: number; lz: number; half: number; red: () => number; along: P };
// প্রতিটা সিগন্যালের ক্রসিং (কাছাকাছি দুটো সিগন্যাল একই ক্রসিং ভাগ করে)
const crossingOf = new Map<(typeof signals)[number], Crossing>();
for (const s of signals) {
  const mid = { x: s.x + s.dx * 3.5, z: s.z + s.dz * 3.5 };
  const same = signalsNear(s, 20).map(o => crossingOf.get(o)).find(c => c && gap(c.mid, mid) < 8);
  crossingOf.set(s, same ?? { mid, lx: -s.dz, lz: s.dx, half: s.w / 2 + 1.6, red: () => redFor(s), along: { x: s.dx, z: s.dz } });
}

// নিজের জেব্রা: প্রতিটা লেন আলাদা ক্রসিং (দুই লেনের মাঝে ডিভাইডারের জায়গায় দাঁড়ায়)
const zebraCrossings: Crossing[] = zebraRuns.map(r => ({ ...r, red: () => zebraRed(r.zebra) }));

type Crosser = { person: Person; crossing: Crossing | null; end: number; u: number; walking: boolean; ready: boolean; delay: number; shift: number; speed: number };
const crossers: Crosser[] = [];

const crossPoint = (c: Crossing, k: number, shift: number): P => ({
  x: c.mid.x + c.lx * c.half * k + c.along.x * shift,
  z: c.mid.z + c.lz * c.half * k + c.along.z * shift,
});
// কিনারায় অপেক্ষার জায়গা (রাস্তা থেকে একটু ভেতরে)
const waitPoint = (c: Crossing, p: Crosser) => {
  const at = crossPoint(c, p.end, p.shift);
  return { x: at.x + c.lx * p.end * 0.6, z: at.z + c.lz * p.end * 0.6 };
};
const faceAcross = (c: Crossing, end: number) => Math.atan2(-c.lx * end, -c.lz * end);

// কাছের ক্রসিংগুলোতে লোক বসানো (প্রতি সেকেন্ডে একবার দেখা)
let regroup = 0;
function assignCrossers() {
  const near = [...signalsNear(me, AROUND + 10).map(s => crossingOf.get(s)), ...zebraCrossings]
    .filter((c): c is Crossing => !!c && gap(c.mid, me) < AROUND)
    .filter((c, i, all) => all.indexOf(c) === i).sort((a, b) => gap(a.mid, me) - gap(b.mid, me)).slice(0, CROSSINGS);
  const free = crossers.filter(p => !p.crossing || !near.includes(p.crossing));
  for (const c of near) {
    const count = crossers.filter(p => p.crossing === c).length;
    for (let k = count; k < PER_CROSSING && free.length; k++) {
      const p = free.pop()!;
      Object.assign(p, { crossing: c, end: k % 2 ? 1 : -1, u: 0, walking: false, ready: false });
      putPerson(p.person, waitPoint(c, p), faceAcross(c, p.end));
    }
  }
  for (const p of free) {
    p.crossing = null;
    showPerson(p.person, false);
  }
}

function updateCrossers(dt: number) {
  if ((regroup -= dt) <= 0) {
    regroup = 1;
    assignCrossers();
  }
  for (const p of crossers) {
    const c = p.crossing;
    if (!c) continue;
    showPerson(p.person, gap(c.mid, me) < SEEN);
    if (p.person.fall) {
      if (stepFall(p.person, dt)) { // উঠে কাছের কিনারায় ফিরে পরের পালার অপেক্ষা
        if (p.walking && p.u > 0.5) p.end *= -1;
        p.walking = false;
        p.ready = false;
      }
      continue;
    }
    const red = c.red();
    if (red < 0) p.ready = true; // গাড়ির সবুজ/হলুদে অপেক্ষা, পরের লালে পার হবে
    if (!p.walking && p.ready && red >= p.delay && red < 3) {
      p.walking = true;
      p.ready = false;
      p.u = 0;
      p.speed = (c.half * 2) / (5.8 - rnd() * 0.6); // লাল শেষ হওয়ার (8 সে.) আগেই পার
    }
    if (p.walking) {
      const from = crossPoint(c, p.end, p.shift), to = crossPoint(c, -p.end, p.shift);
      p.u = Math.min(1, p.u + (p.speed * dt) / (c.half * 2));
      movePerson(p.person, { x: from.x + (to.x - from.x) * p.u, z: from.z + (to.z - from.z) * p.u }, dt);
      if (p.u >= 1) {
        p.walking = false;
        p.end *= -1; // এখন অন্য পাশে, পরের লালে ফিরবে
      }
    } else {
      // কিনারায় দাঁড়ানোর জায়গায় গিয়ে রাস্তার দিকে মুখ করে অপেক্ষা
      const here = p.person.root.position, want = waitPoint(c, p), d = gap(here, want), most = 1.2 * dt;
      const to = d > most ? { x: here.x + ((want.x - here.x) / d) * most, z: here.z + ((want.z - here.z) / d) * most } : want;
      movePerson(p.person, to, dt, faceAcross(c, p.end));
    }
  }
}

// রাস্তার ওপরে থাকা পথচারী (পড়ে থাকা মানুষও): গাড়ি এদের সামনে থামে
export function peopleOnRoad(): P[] {
  return [
    ...crossers.filter(p => p.person.fall || (p.walking && p.u > 0.08 && p.u < 0.92)),
    ...walkers.filter(w => w.person.fall),
  ].map(p => p.person.root.position);
}

// বাইক এই ফ্রেমে from থেকে বর্তমান জায়গায় এসেছে; পথে পড়া মানুষ উল্টে বা উড়ে যায়। ফেরত: কতজন
const HIT = 0.7, NOSE = 0.9; // m: বাইকের পাশ ও মানুষের শরীর; বাইকের মাঝ থেকে মাথা
export function hitPedestrians(from: P) {
  const speed = Math.abs(me.v);
  if (speed < 1.5) return 0; // খুব আস্তে লাগলে পড়ে না
  const s = Math.sign(me.v), dir = { x: Math.sin(me.a) * s, z: Math.cos(me.a) * s };
  const a = { x: from.x - dir.x * NOSE, z: from.z - dir.z * NOSE };
  const ex = me.x + dir.x * NOSE - a.x, ez = me.z + dir.z * NOSE - a.z, len2 = ex * ex + ez * ez;
  let hits = 0;
  const check = (person: Person) => {
    if (person.fall || !person.root.isEnabled()) return;
    const p = person.root.position;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / len2));
    if (Math.hypot(p.x - a.x - ex * t, p.z - a.z - ez * t) > HIT) return;
    const side = (p.x - me.x) * dir.z - (p.z - me.z) * dir.x;
    knockPerson(person, dir, speed, side < 0 ? -1 : 1);
    hits++;
  };
  for (const w of walkers) if (w.on) check(w.person);
  for (const c of crossers) if (c.crossing) check(c.person);
  return hits;
}

// এক টাইলের সিগন্যালের জেব্রা ক্রসিং (গোলচত্বরের চারটা landmarks.ts আঁকে), এক mesh-এ জোড়া; ফেরত ফাংশন মুছে দেয়
export function buildCrossings(x0: number, z0: number, size: number) {
  const stripes: Mesh[] = [];
  const here = new Set(signalsNear({ x: x0 + size / 2, z: z0 + size / 2 }, size).map(s => crossingOf.get(s)!));
  for (const c of here) {
    if (c.mid.x < x0 || c.mid.x >= x0 + size || c.mid.z < z0 || c.mid.z >= z0 + size) continue;
    if (gap(c.mid, { x: -0.6, z: 1.4 }) < 45) continue;
    const angle = Math.atan2(c.along.x, c.along.z);
    for (let s = -c.half + 1.6 + 0.5; s < c.half - 1.6 - 0.3; s += 1.3) {
      const m = box(0.65, 0.02, 3, c.mid.x + c.lx * s, 0.085, c.mid.z + c.lz * s, "#f2f2f2");
      m.rotation.y = angle;
      stripes.push(m);
    }
  }
  const merged = stripes.length ? Mesh.MergeMeshes(stripes, true, true) : null;
  merged?.freezeWorldMatrix();
  return () => merged?.dispose();
}

// initPhysics()-এর পরে একবার
export function buildPedestrians() {
  for (let i = 0; i < WALKERS; i++) {
    const person = makePerson(i, size());
    showPerson(person, false);
    walkers.push({ person, on: false, road: null as unknown as Road, at: 0, dir: 1, curb: 1,
      lane: 1.7 + rnd() * 1.1, speed: 1.0 + rnd() * 0.55, rest: 0, look: 0 });
  }
  for (let i = 0; i < PER_CROSSING * CROSSINGS; i++) {
    const person = makePerson(i + 3, size());
    showPerson(person, false);
    crossers.push({ person, crossing: null, end: 1, u: 0, walking: false, ready: false,
      delay: 0.3 + rnd() * 1.5, shift: (rnd() - 0.5) * 2.2, speed: 2 });
  }
}

export function updatePedestrians(dt: number) {
  updateWalkers(dt);
  updateCrossers(dt);
}
