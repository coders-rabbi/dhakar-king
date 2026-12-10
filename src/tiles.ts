// ম্যাপ টাইল: বাইকের কাছের টাইলের রাস্তা, বিল্ডিং, সিগন্যাল, জেব্রা, সাইনবোর্ড, গাছ লোড হয়, দূরেরটা মুছে যায়
// রাস্তার হিসাব (map.ts) পুরো শহরের সব সময় থাকে, শুধু আঁকা হয় কাছেরটা
import type { P } from "./config";
import { TILE, buildingTiles, tileKeys, type Building } from "./map";
import { buildBuildings, buildRoads } from "./city";
import { buildSidewalks } from "./sidewalks";
import { buildSignals } from "./signals";
import { buildCrossings } from "./pedestrians";
import { buildNames } from "./names";
import { buildDetails } from "./details";
import { buildCompounds, tweakBuildings } from "./compounds";
import { buildShops } from "./shops";
import { buildZebras } from "./zebras";
import { buildMetro } from "./metro";
import { buildMedian } from "./median";
import { buildProps } from "./props";
import { buildRoadWalls } from "./roadwalls";
import { buildStreetDetails } from "./streetDetails";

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
  const reach = Math.ceil(LOAD / TILE) + 1, ci = Math.floor(p.x / TILE), cj = Math.floor(p.z / TILE);
  for (let i = ci - reach; i <= ci + reach; i++) for (let j = cj - reach; j <= cj + reach; j++) {
    const key = i + "_" + j;
    if (tileKeys.has(key) && !tiles.has(key) && gap(p, i, j) < LOAD) list.push([i, j]);
  }
  return list.sort((a, b) => gap(p, ...a) - gap(p, ...b));
}

// smooth হলে বিল্ডিং, সাইন, গাছ আলাদা ফ্রেমে বানানো হয়, যাতে এক ফ্রেমে আটকে না যায়
async function load([i, j]: [number, number], smooth = false) {
  const key = i + "_" + j;
  const tile: Tile = { buildings: [] };
  tiles.set(key, tile);
  try {
    if (buildingTiles.has(key)) {
      const res = await fetch(`${import.meta.env.BASE_URL}map/tiles/${key}.json`);
      if (res.ok && res.headers.get("content-type")?.includes("json")) tile.buildings = tweakBuildings(await res.json());
    }
  } catch {
    tiles.delete(key); // নেটওয়ার্ক ত্রুটি: পরে আবার চেষ্টা
    return;
  }
  if (tiles.get(key) !== tile) return;
  // পাশের টাইলের বিল্ডিংয়েও যেন গাছ না বসে
  const around = [...tiles.values()].flatMap(t => t.buildings);
  const x0 = i * TILE, z0 = j * TILE;
  const steps = [
    () => buildRoads(x0, z0, TILE),
    () => buildSidewalks(x0, z0, TILE),
    () => buildSignals(x0, z0, TILE),
    () => buildCrossings(x0, z0, TILE),
    () => buildZebras(x0, z0, TILE),
    () => buildBuildings(tile.buildings),
    () => buildNames(tile.buildings),
    () => buildProps(x0, z0, TILE, around),
    () => buildDetails(x0, z0, TILE),
    () => buildCompounds(x0, z0, TILE),
    () => buildShops(x0, z0, TILE),
    () => buildRoadWalls(x0, z0, TILE, around),
    () => buildStreetDetails(x0, z0, TILE, around),
    () => buildMedian(x0, z0, TILE),
    () => buildMetro(x0, z0, TILE),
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
