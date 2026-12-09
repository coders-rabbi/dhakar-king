// ঘেরা জায়গা (থানা, স্কুল): রাস্তার ধারে সীমানা দেয়াল, গেট ও গেটের নামফলক — src/data/compounds.json
// x, z: গেটের কাছের যেকোনো জায়গা (P চাপলে কপি হওয়া জায়গা চলে); দেয়াল কাছের রাস্তা বরাবর গেটের
// বাঁয়ে left আর ডানে right মিটার (রাস্তা থেকে গেটের দিকে তাকিয়ে)। building দিলে OSM-এর সেই নামের
// বিল্ডিংয়ের উচ্চতা (height) ও ধরন (kind) বদলায়। street দিলে শুধু সেই নামের রাস্তা ধরে (মোড়ের কাছে গলির বদলে বড় রাস্তা)
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Vector4 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import raw from "./data/compounds.json";
import type { P } from "./config";
import { nearestRoad, onRoad, roadsIn, streetNames, type Building } from "./map";
import { staticMesh } from "./physics";
import { mat, scene } from "./scene";

type Style = "thana" | "school";
type Compound = P & {
  name: string; top?: string; sub?: string; style: Style; left: number; right: number; street?: string;
  building?: string; height?: number; kind?: string;
};

const FAR = 200; // m: এর বেশি দূরে আঁকা হয় না
const GATE = 7; // গেটের ফাঁক
const WALL = 1.7, RAIL = 0.9; // দেয়াল ও ওপরের গ্রিলের উচ্চতা
const PILLAR_GAP = 3;
const GATE_TOP = 3.6; // গেটের খুঁটির উচ্চতা; ফলক এর ওপরে, যাতে ক্যামেরা ঢোকার সময় ফলকে না লাগে

export const look = {
  thana: { wall: "#9c4b37", cap: "#e6e2d8", pillar: "#e6e2d8", gatePillar: "#e6e2d8" },
  school: { wall: "#e3d7bb", cap: "#bfa98a", pillar: "#a0673f", gatePillar: "#a0673f" },
};

// রাস্তা থেকে দেয়ালের দূরত্ব: ফুটপাতের (পথচারী, ল্যাম্পপোস্ট) পরে
const setback = (w: number) => w / 2 + 4;

const compounds = (raw as unknown as Compound[]).filter(c => {
  const ok = typeof c.name === "string" && Number.isFinite(c.x) && Number.isFinite(c.z) && c.style in look;
  if (!ok) console.warn("compounds.json: name, style (thana/school), x, z লাগবে —", c);
  return ok;
}).map(c => {
  const { road, t } = nearestRoad(c, undefined, r => r.connected && (!c.street || streetNames[r.name] === c.street));
  const at = onRoad(road, t, 0);
  const side = (c.x - at.x) * -road.dz + (c.z - at.z) * road.dx >= 0 ? 1 : -1;
  const gate = onRoad(road, t, side * setback(road.w));
  // ux, uz: রাস্তা থেকে গেটের দিকে তাকালে ডান দিক; nx, nz: ভেতরের দিক
  const nx = -road.dz * side, nz = road.dx * side;
  return { ...c, gate, ux: nz, uz: -nx, nx, nz, road, left: c.left ?? 25, right: c.right ?? 25 };
});
type Placed = (typeof compounds)[number];

// দেয়ালের গা ঘেঁষে বা গেটের সামনে গাছ-ল্যাম্পপোস্ট নয়
export const nearCompound = (p: P) => compounds.some(c => {
  const rx = p.x - c.gate.x, rz = p.z - c.gate.z;
  const along = rx * c.ux + rz * c.uz, across = rx * c.nx + rz * c.nz;
  return along > -c.left - 1 && along < c.right + 1 && Math.abs(across) < (Math.abs(along) < GATE ? 5 : 1.2);
});

// OSM বিল্ডিংয়ের উচ্চতা/ধরন বদল (থানার ভবন চারতলা)
export function tweakBuildings(buildings: Building[]) {
  for (const c of compounds) {
    if (!c.building) continue;
    for (const b of buildings) if (b[2] === c.building) {
      if (c.height) b[0] = c.height;
      if (c.kind) b[3] = c.kind;
    }
  }
  return buildings;
}

// ---------- টেক্সচার (সব কম্পাউন্ডে একই, তাই একবারই বানানো) ----------
function texture(name: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, alpha = false) {
  const tex = new DynamicTexture(name, { width: w, height: h }, scene, true);
  tex.hasAlpha = alpha;
  // DynamicTexture নিজে থেকে কিনারায় আটকে থাকে (clamp); দেয়াল-গ্রিলে বারবার বসানোর জন্য repeat
  tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE;
  draw(tex.getContext() as CanvasRenderingContext2D);
  tex.update();
  return tex;
}

let shared: { brick: StandardMaterial; rail: StandardMaterial } | undefined;
export function materials() { // ইট ও গ্রিল (রাস্তার ধারের দেয়ালেও, roadwalls.ts)
  if (shared) return shared;
  // ইট: ১ টেক্সচার = ২ মি × ০.৬ মি
  const brick = new StandardMaterial("brick", scene);
  brick.diffuseTexture = texture("brickTex", 256, 128, ctx => {
    ctx.fillStyle = "#d9d2c3";
    ctx.fillRect(0, 0, 256, 128);
    for (let row = 0; row < 8; row++) for (let col = -1; col < 5; col++) {
      const shade = 140 + ((row * 7 + col * 13) % 5) * 9;
      ctx.fillStyle = `rgb(${shade + 20}, ${Math.round(shade * 0.48)}, ${Math.round(shade * 0.36)})`;
      ctx.fillRect(col * 64 + (row % 2) * 32 + 2, row * 16 + 2, 60, 12);
    }
  });
  brick.specularColor.set(0.03, 0.03, 0.03);
  brick.emissiveColor.set(0.18, 0.15, 0.13); // ছায়ার দিকেও ইটের রং বোঝা যায়
  // গ্রিল: ১ টেক্সচার = ১ মি, ৮টা শিক, ওপর-নিচে আড়া
  const rail = new StandardMaterial("rail", scene);
  rail.diffuseTexture = texture("railTex", 128, 64, ctx => {
    ctx.clearRect(0, 0, 128, 64);
    ctx.fillStyle = "#3b4146";
    for (let i = 0; i < 8; i++) ctx.fillRect(i * 16 + 6, 0, 4, 64);
    ctx.fillRect(0, 0, 128, 6);
    ctx.fillRect(0, 34, 128, 4);
  }, true);
  rail.useAlphaFromDiffuseTexture = true;
  rail.backFaceCulling = false;
  rail.specularColor.set(0.1, 0.1, 0.1);
  shared = { brick, rail };
  return shared;
}

// ---------- নামফলক ----------
// থানা: সাদা আয়তাকার বোর্ড, ওপরে ছোট লেখা, মাঝে বড় সবুজ নাম, নিচে ছোট লেখা (কোনো প্রতীক নয়)
// স্কুল: খিলান আকারের বোর্ড
function boardMaterial(c: Placed) {
  const school = c.style === "school";
  const W = 1024, H = school ? 320 : 256;
  const tex = texture("gateSign", W, H, ctx => {
    ctx.clearRect(0, 0, W, H);
    ctx.beginPath();
    if (school) {
      // খিলান: ওপরের কিনারা বাঁকা
      ctx.moveTo(8, H - 8);
      ctx.lineTo(8, 120);
      ctx.quadraticCurveTo(W / 2, -60, W - 8, 120);
      ctx.lineTo(W - 8, H - 8);
      ctx.closePath();
    } else ctx.rect(8, 8, W - 16, H - 16);
    ctx.fillStyle = school ? "#1f3f7a" : "#f4f3ee";
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = school ? "#f2c230" : "#2f7d46";
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const fit = (text: string, size: number, y: number, color: string, max = W - 80) => {
      do ctx.font = `bold ${size}px sans-serif`;
      while (ctx.measureText(text).width > max && (size -= 4) > 14);
      ctx.fillStyle = color;
      ctx.fillText(text, W / 2, y);
    };
    const main = school ? "#ffffff" : "#1f6b3a", small = school ? "#f2c230" : "#333333";
    if (c.top) fit(c.top, 34, school ? 110 : 44, small, 600);
    fit(c.name, school ? 92 : 118, school ? 190 : 132, main);
    if (c.sub) fit(c.sub, 34, school ? 272 : 214, small, 700);
  }, school);
  const m = new StandardMaterial("gateSignMat", scene);
  m.emissiveTexture = tex;
  m.disableLighting = true;
  if (school) {
    m.opacityTexture = tex;
    m.backFaceCulling = false;
  }
  return { m, tex, aspect: H / W };
}

// ---------- বানানো ----------
// রাস্তার সাথে মিলিয়ে ঘোরানো বাক্স; uv: টেক্সচার কতবার বসবে (চওড়া, উঁচু)
function slab(c: Placed, from: number, to: number, y0: number, y1: number, depth: number, color: string, out = 0, uv?: [number, number]) {
  const len = to - from, mid = (from + to) / 2;
  // সব দিকে একই (মাথা ও কোণের দিক খুব সরু, তাই চোখে পড়ে না)
  const faceUV = uv && Array.from({ length: 6 }, () => new Vector4(0, 0, uv[0], uv[1]));
  const b = CreateBox("compound", { width: len, height: y1 - y0, depth, faceUV, wrap: true }, scene);
  b.position.set(c.gate.x + c.ux * mid + c.nx * out, (y0 + y1) / 2, c.gate.z + c.uz * mid + c.nz * out);
  b.rotation.y = Math.atan2(c.nx, c.nz);
  b.material = uv ? materials().brick : mat(color);
  return b;
}

function rail(c: Placed, from: number, to: number, y0: number, height: number, out = 0) {
  const len = to - from, mid = (from + to) / 2;
  const uv = new Vector4(0, 0, len, 1);
  const p = CreatePlane("rail", { width: len, height, frontUVs: uv, backUVs: uv, sideOrientation: Mesh.DOUBLESIDE }, scene);
  p.position.set(c.gate.x + c.ux * mid + c.nx * out, y0 + height / 2, c.gate.z + c.uz * mid + c.nz * out);
  p.rotation.y = Math.atan2(c.nx, c.nz);
  p.material = materials().rail;
  return p;
}

// দেয়ালের যে অংশ অন্য রাস্তা বা গলির ওপরে পড়ে তা বাদ, গেটের ফাঁকও বাদ
function wallRuns(c: Placed) {
  const at = (s: number) => ({ x: c.gate.x + c.ux * s, z: c.gate.z + c.uz * s });
  const reach = Math.max(c.left, c.right) + 10;
  const roads = roadsIn(c.gate.x - reach, c.gate.z - reach, c.gate.x + reach, c.gate.z + reach, 10)
    .filter(r => r !== c.road);
  const free = (s: number) => Math.abs(s) > GATE / 2 &&
    roads.every(r => nearestRoad(at(s), [r]).distance > r.w / 2 + 1);
  const runs: [number, number][] = [];
  let start: number | undefined;
  for (let s = -c.left; s <= c.right + 0.01; s += 0.5) {
    if (free(s)) start ??= s;
    else if (start !== undefined) {
      if (s - 0.5 - start > 1) runs.push([start, s - 0.5]);
      start = undefined;
    }
  }
  if (start !== undefined && c.right - start > 1) runs.push([start, c.right]);
  return runs;
}

function buildCompound(c: Placed) {
  const colors = look[c.style];
  const meshes: Mesh[] = [];
  const solid: Mesh[] = [];
  for (const [a, b] of wallRuns(c)) {
    const len = b - a;
    const body = slab(c, a, b, 0, WALL, 0.3, colors.wall, 0, c.style === "thana" ? [len / 2, WALL / 0.6] : undefined);
    meshes.push(body, slab(c, a, b, WALL, WALL + 0.12, 0.4, colors.cap), rail(c, a, b, WALL + 0.12, RAIL));
    solid.push(body);
    const n = Math.max(1, Math.round(len / PILLAR_GAP));
    for (let i = 0; i <= n; i++) {
      const s = a + (len * i) / n;
      meshes.push(slab(c, s - 0.22, s + 0.22, 0, WALL + RAIL + 0.25, 0.45, colors.pillar));
    }
  }
  // গেটের দুই খুঁটি ও ওপরের নামফলক
  const half = GATE / 2;
  for (const s of [-half - 0.4, half + 0.4]) {
    const pillar = slab(c, s - 0.4, s + 0.4, 0, GATE_TOP, 0.8, colors.gatePillar);
    meshes.push(pillar);
    solid.push(pillar);
  }
  const sign = boardMaterial(c);
  const width = GATE + 2.4, height = width * sign.aspect;
  const school = c.style === "school";
  if (!school) for (const s of [-half - 0.4, half + 0.4]) meshes.push(slab(c, s - 0.08, s + 0.08, GATE_TOP, GATE_TOP + 0.4, 0.16, "#5c6166"));
  // দুই পাশে আলাদা ফলক, নইলে পেছন থেকে লেখা উল্টো দেখায় (স্কুলের খিলান এক ফলকেই দুই দিক)
  const faces = school ? [1] : [1, -1];
  for (const face of faces) {
    const board = CreatePlane("gateSign", { width, height }, scene);
    board.position.set(c.gate.x - c.nx * face * 0.06, GATE_TOP + 0.3 + height / 2, c.gate.z - c.nz * face * 0.06);
    board.rotation.y = Math.atan2(c.nx * face, c.nz * face);
    board.material = sign.m;
    meshes.push(board);
  }
  // স্কুলের গেটের দুই পাল্লা খোলা, দেয়ালের ভেতর দিকে ভাঁজ করা
  if (school) for (const s of [-1, 1]) meshes.push(rail(c, s * half, s * (half + GATE / 2 - 0.2), 0.1, 2.2, 0.5));

  for (const m of meshes) {
    m.addLODLevel(FAR, null);
    m.freezeWorldMatrix();
  }
  // ধাক্কার জন্য অদৃশ্য দেয়াল (ঘোরানো অবস্থা ভার্টেক্সে বসিয়ে)
  const colliders = solid.map(m => {
    const copy = m.clone("compoundCollider");
    copy.makeGeometryUnique(); // নইলে আসল দেয়ালও সরে যায়
    copy.unfreezeWorldMatrix();
    copy.bakeCurrentTransformIntoVertices();
    copy.isVisible = false;
    return staticMesh(copy);
  });
  return () => {
    for (const m of meshes) m.dispose();
    sign.m.dispose(false, true);
    for (const remove of colliders) remove();
  };
}

// এক টাইলের কম্পাউন্ড (গেট যে টাইলে পড়ে); ফেরত দেওয়া ফাংশন সব মুছে দেয়
export function buildCompounds(x0: number, z0: number, size: number) {
  const removers = compounds
    .filter(c => c.gate.x >= x0 && c.gate.x < x0 + size && c.gate.z >= z0 && c.gate.z < z0 + size)
    .map(buildCompound);
  return () => removers.forEach(remove => remove());
}
