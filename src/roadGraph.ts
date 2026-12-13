// সংযুক্ত রাস্তাগুলোর জাল: মোড় = node, রাস্তার অংশ = link
// পুরো শহরের জাল বড়, তাই পথ খোঁজা (Dijkstra) limit মিটার পর্যন্ত, আর কাছের মোড় খোপ (grid) থেকে
import type { P } from "./config";
import { nearestRoad, roads, type Road } from "./map";

export type Link = { to: number; len: number; road: Road; allowed: boolean }; // allowed: একমুখী নিয়মে যাওয়া যায়
export type Node = P & { links: Link[] };

export const nodes: Node[] = [];
const ids = new Map<number, number>();
// জায়গা থেকে সংখ্যার চাবি (দশমিকের এক ঘর পর্যন্ত; লেখার চাবির চেয়ে অনেক দ্রুত)
const spot = (x: number, z: number) => (Math.round(x * 10) + 500000) * 1000000 + (Math.round(z * 10) + 500000);
const ends = new Map<Road, [number, number]>();

function node(x: number, z: number) {
  const key = spot(x, z);
  let id = ids.get(key);
  if (id === undefined) {
    id = nodes.push({ x, z, links: [] }) - 1;
    ids.set(key, id);
  }
  return id;
}

for (const road of roads) {
  if (!road.connected) continue;
  const a = node(road.ax, road.az), b = node(road.bx, road.bz);
  if (a === b) continue;
  nodes[a].links.push({ to: b, len: road.len, road, allowed: true });
  nodes[b].links.push({ to: a, len: road.len, road, allowed: !road.oneway });
  ends.set(road, [a, b]);
}

// x, z ঠিক এই জায়গার মোড় (না থাকলে undefined)
export const nodeAt = (x: number, z: number) => ids.get(spot(x, z));

// ১০০ মি খোপে মোড়
const CELL = 100;
const cells = new Map<string, number[]>();
nodes.forEach((n, i) => {
  const k = Math.floor(n.x / CELL) + "," + Math.floor(n.z / CELL);
  const list = cells.get(k);
  if (list) list.push(i);
  else cells.set(k, [i]);
});
// p থেকে radius মিটারের মধ্যের মোড়
export function nodesNear(p: P, radius: number) {
  const out: number[] = [];
  for (let i = Math.floor((p.x - radius) / CELL); i <= Math.floor((p.x + radius) / CELL); i++)
    for (let j = Math.floor((p.z - radius) / CELL); j <= Math.floor((p.z + radius) / CELL); j++)
      for (const n of cells.get(i + "," + j) ?? []) if (Math.hypot(nodes[n].x - p.x, nodes[n].z - p.z) < radius) out.push(n);
  return out;
}

// p-এর সবচেয়ে কাছের রাস্তার অংশ
export function segmentAt(p: P) {
  const { road, t, distance } = nearestRoad(p, undefined, r => ends.has(r));
  const [a, b] = ends.get(road)!;
  return { a, b, t, distance, len: road.len };
}

// dist: মোড় → goal পর্যন্ত রাস্তা ধরে দূরত্ব (limit-এর বেশি দূরের মোড় তালিকায় নেই)
export type Route = { dist: Map<number, number>; segment: ReturnType<typeof segmentAt> };
export const distOf = (route: Route, n: number) => route.dist.get(n) ?? Infinity;

// প্রতিটা মোড় থেকে goal পর্যন্ত রাস্তা ধরে দূরত্ব (Dijkstra), limit মিটার পর্যন্ত
export function routeTo(goal: P, limit = 3000): Route {
  const segment = segmentAt(goal);
  const dist = new Map<number, number>();
  dist.set(segment.a, segment.t * segment.len);
  dist.set(segment.b, Math.min(dist.get(segment.b) ?? Infinity, (1 - segment.t) * segment.len));
  // ছোট দূরত্ব আগে: binary heap ([দূরত্ব, মোড়])
  const heap: [number, number][] = [];
  const push = (d: number, n: number) => {
    heap.push([d, n]);
    for (let i = heap.length - 1; i > 0; ) {
      const up = (i - 1) >> 1;
      if (heap[up][0] <= heap[i][0]) break;
      [heap[up], heap[i]] = [heap[i], heap[up]];
      i = up;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  push(dist.get(segment.a)!, segment.a);
  push(dist.get(segment.b)!, segment.b);
  while (heap.length) {
    const [d0, current] = pop();
    if (d0 > (dist.get(current) ?? Infinity)) continue; // পুরনো, এর চেয়ে ছোট দূরত্ব আগেই পাওয়া
    if (d0 > limit) break;
    for (const link of nodes[current].links) {
      const d = d0 + link.len;
      if (d < (dist.get(link.to) ?? Infinity)) {
        dist.set(link.to, d);
        push(d, link.to);
      }
    }
  }
  return { dist, segment };
}

// from থেকে goal পর্যন্ত রাস্তা ধরে সবচেয়ে ছোট পথের বিন্দুগুলো (ম্যাপে আঁকার জন্য)
// limit: গন্তব্য থেকে এত মিটার পর্যন্ত রাস্তা খোঁজা (দূরের পিনের জন্য বাড়ানো)
export function pathTo(from: P, goal: P, limit = 3000): P[] {
  const route = routeTo(goal, limit), end = route.segment, dist = (n: number) => distOf(route, n);
  const start = segmentAt(from);
  const viaA = start.t * start.len + dist(start.a), viaB = (1 - start.t) * start.len + dist(start.b);
  if (!Number.isFinite(Math.min(viaA, viaB))) return [];
  const pts: P[] = [{ x: from.x, z: from.z }];
  const sameRoad = (start.a === end.a && start.b === end.b) || (start.a === end.b && start.b === end.a);
  let n = viaA <= viaB ? start.a : start.b;
  for (let guard = 0; !sameRoad && guard < 5000; guard++) {
    pts.push(nodes[n]);
    if (n === end.a || n === end.b) break;
    let best = -1, bestD = Infinity;
    for (const l of nodes[n].links) if (dist(l.to) + l.len < bestD) [best, bestD] = [l.to, dist(l.to) + l.len];
    if (best < 0) break;
    n = best;
  }
  pts.push({ x: goal.x, z: goal.z });
  return pts;
}
