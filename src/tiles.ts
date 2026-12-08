// ম্যাপ টাইল: বাইকের কাছের টাইলের বিল্ডিং, সাইনবোর্ড, গাছ লোড হয়, দূরেরটা মুছে যায়
// রাস্তা, সিগন্যাল ও মেট্রো সব সময় থাকে (map.ts, city.ts)
import type { P } from "./config";
import { HALF, TILE, type Building } from "./map";
import { buildBuildings } from "./city";
import { buildNames } from "./names";
import { buildDetails } from "./details";
import { buildMedian } from "./median";
import { buildProps } from "./props";

const LOAD = 340; // m: কুয়াশা 330 m-এ শেষ
const DROP = 420; // সীমানায় বারবার লোড-আনলোড এড়াতে একটু বেশি

type Tile = { buildings: Building[]; remove?: () => void };
const tiles = new Map<string, Tile>();

// p থেকে টাইলের সবচেয়ে কাছের বিন্দুর দূরত্ব
const gap = (p: P, i: number, j: number) => Math.hypot(
  Math.max(i * TILE - p.x, 0, p.x - (i + 1) * TILE),
  Math.max(j * TILE - p.z, 0, p.z - (j + 1) * TILE));

// লোড করা দরকার এমন টাইল, কাছেরটা আগে
function missing(p: P) {
  const list: [number, number][] = [];
  const last = Math.ceil(HALF / TILE);
  for (let i = -last; i < last; i++) for (let j = -last; j < last; j++) {
    if (!tiles.has(i + "_" + j) && gap(p, i, j) < LOAD) list.push([i, j]);
  }
  return list.sort((a, b) => gap(p, ...a) - gap(p, ...b));
}

// smooth হলে বিল্ডিং, সাইন, গাছ আলাদা ফ্রেমে বানানো হয়, যাতে এক ফ্রেমে আটকে না যায়
async function load([i, j]: [number, number], smooth = false) {
  const key = i + "_" + j;
  const tile: Tile = { buildings: [] };
  tiles.set(key, tile);
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}map/tiles/${key}.json`);
    // ফাইল না থাকলে dev server HTML পাঠায়: ওই টাইলে বিল্ডিং নেই
    if (res.ok && res.headers.get("content-type")?.includes("json")) tile.buildings = await res.json();
  } catch {
    tiles.delete(key); // নেটওয়ার্ক ত্রুটি: পরে আবার চেষ্টা
    return;
  }
  if (tiles.get(key) !== tile) return;
  // পাশের টাইলের বিল্ডিংয়েও যেন গাছ না বসে
  const around = [...tiles.values()].flatMap(t => t.buildings);
  const steps = [
    () => buildBuildings(tile.buildings),
    () => buildNames(tile.buildings),
    () => buildProps(i * TILE, j * TILE, TILE, around),
    () => buildDetails(i * TILE, j * TILE, TILE),
    () => buildMedian(i * TILE, j * TILE, TILE),
  ];
  const removers: (() => void)[] = [];
  for (const build of steps) {
    if (smooth) await new Promise(requestAnimationFrame);
    removers.push(build());
  }
  tile.remove = () => removers.forEach(remove => remove());
}

// onTile(হয়েছে, মোট): লোডিং পর্দার জন্য
export async function loadTiles(p: P, onTile?: (done: number, total: number) => Promise<void>) {
  const list = missing(p);
  for (let i = 0; i < list.length; i++) {
    await load(list[i]);
    await onTile?.(i + 1, list.length);
  }
}

let busy = false;

// প্রতি ফ্রেমে: দূরেরটা মোছা, আর একবারে একটা করে নতুন টাইল (যাতে আটকে না যায়)
export function updateTiles(p: P) {
  for (const [key, tile] of tiles) {
    const [i, j] = key.split("_").map(Number);
    if (tile.remove && gap(p, i, j) > DROP) {
      tile.remove();
      tiles.delete(key);
    }
  }
  if (busy) return;
  const next = missing(p)[0];
  if (!next) return;
  busy = true;
  load(next, true).finally(() => (busy = false));
}

export const loadedTiles = () => [...tiles.keys()];
