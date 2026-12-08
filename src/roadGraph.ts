// সংযুক্ত রাস্তাগুলোর জাল: মোড় = node, রাস্তার অংশ = link
import type { P } from "./config";
import { nearestRoad, roads, type Road } from "./map";

export type Link = { to: number; len: number; road: Road; allowed: boolean }; // allowed: একমুখী নিয়মে যাওয়া যায়
export type Node = P & { links: Link[] };

export const nodes: Node[] = [];
const ids = new Map<string, number>();
const ends = new Map<Road, [number, number]>();

function node(x: number, z: number) {
  const key = x + "," + z;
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

const list = [...ends.keys()];

// p-এর সবচেয়ে কাছের রাস্তার অংশ
export function segmentAt(p: P) {
  const { road, t, distance } = nearestRoad(p, list);
  const [a, b] = ends.get(road)!;
  return { a, b, t, distance, len: road.len };
}

export type Route = { dist: number[]; segment: ReturnType<typeof segmentAt> };

// প্রতিটা মোড় থেকে goal পর্যন্ত রাস্তা ধরে দূরত্ব (Dijkstra)
export function routeTo(goal: P): Route {
  const segment = segmentAt(goal);
  const dist = new Array<number>(nodes.length).fill(Infinity);
  dist[segment.a] = segment.t * segment.len;
  dist[segment.b] = (1 - segment.t) * segment.len;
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
  push(dist[segment.a], segment.a);
  push(dist[segment.b], segment.b);
  while (heap.length) {
    const [d0, current] = pop();
    if (d0 > dist[current]) continue; // পুরনো, এর চেয়ে ছোট দূরত্ব আগেই পাওয়া
    for (const link of nodes[current].links) {
      const d = d0 + link.len;
      if (d < dist[link.to]) {
        dist[link.to] = d;
        push(d, link.to);
      }
    }
  }
  return { dist, segment };
}

// from থেকে goal পর্যন্ত রাস্তা ধরে সবচেয়ে ছোট পথের বিন্দুগুলো (ম্যাপে আঁকার জন্য)
export function pathTo(from: P, goal: P): P[] {
  const { dist, segment: end } = routeTo(goal);
  const start = segmentAt(from);
  const viaA = start.t * start.len + dist[start.a], viaB = (1 - start.t) * start.len + dist[start.b];
  if (!Number.isFinite(Math.min(viaA, viaB))) return [];
  const pts: P[] = [{ x: from.x, z: from.z }];
  const sameRoad = (start.a === end.a && start.b === end.b) || (start.a === end.b && start.b === end.a);
  let n = viaA <= viaB ? start.a : start.b;
  for (let guard = 0; !sameRoad && guard < nodes.length; guard++) {
    pts.push(nodes[n]);
    if (n === end.a || n === end.b) break;
    let best = -1, bestD = Infinity;
    for (const l of nodes[n].links) if (dist[l.to] + l.len < bestD) [best, bestD] = [l.to, dist[l.to] + l.len];
    if (best < 0) break;
    n = best;
  }
  pts.push({ x: goal.x, z: goal.z });
  return pts;
}
