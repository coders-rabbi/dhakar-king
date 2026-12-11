// মেট্রো স্টেশন (ঢাকার উড়াল স্টেশনের ধাঁচে; ব্যবহারকারীর দেওয়া ছবি reference/metro-rail/): রাস্তার ওপরে কনকোর্স
// (লাল ইটের দেয়াল ও জানালা), রেলের দুই পাশে প্ল্যাটফর্ম ও আধা-উঁচু স্ক্রিন গেট, সাদা স্টিলের কাঠামোয় সবুজ বাঁকানো ছাদ,
// দুই পাশে বাংলায় নাম, রাস্তার বাইরে সিঁড়ি। জায়গা OSM থেকে: src/data/metro-stations.json। কোনো লোগো/প্রতীক নেই
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { nearestRoad, roadsIn } from "./map";
import { staticBox } from "./physics";
import { mat, scene } from "./scene";
import { Solid, type Ring, type Section, type V } from "./solid";
import { roofSheet, stationBrick } from "./textures";

export const HALF = 90; // m: প্ল্যাটফর্মের অর্ধেক দৈর্ঘ্য
export const CONCOURSE = 60; // m: নিচের কনকোর্সের অর্ধেক দৈর্ঘ্য (গোলচত্বরের ফুট ওভারব্রিজে যেন না ঠেকে)
const WIDE = 10.5; // মাঝরেখা থেকে বাইরের দেয়াল
const FLOOR = 7; // কনকোর্সের মেঝে (বাস নিচ দিয়ে যায়)
const PLATFORM = 14.05; // প্ল্যাটফর্মের মেঝে (রেল ১২.৯)

// at(d) = স্টেশনের মাঝ থেকে লাইন বরাবর d মিটারের বিন্দু; rings(a, b) = ওই অংশের বিন্দুগুলো
export type Station = { name: string; at: (d: number) => Ring; rings: (a: number, b: number) => Ring[] };

let materials: Record<"brick" | "roof" | "screen", StandardMaterial> | undefined;
function textured() {
  if (materials) return materials;
  const brick = new StandardMaterial("stationBrickMat", scene);
  brick.diffuseTexture = stationBrick();
  brick.specularColor = new Color3(0.03, 0.03, 0.03);
  brick.emissiveColor = new Color3(0.14, 0.11, 0.09);
  const roof = new StandardMaterial("stationRoofMat", scene);
  roof.diffuseTexture = roofSheet();
  roof.specularColor = new Color3(0.3, 0.3, 0.3);
  roof.emissiveColor = new Color3(0.1, 0.14, 0.12); // নিচ থেকেও ছাদের সবুজ বোঝা যায়
  // প্ল্যাটফর্মের স্ক্রিন গেটের স্বচ্ছ কাচ
  const screen = new StandardMaterial("stationScreenMat", scene);
  screen.diffuseColor = Color3.FromHexString("#9fc3d6");
  screen.specularColor = new Color3(0.8, 0.8, 0.8);
  screen.alpha = 0.28;
  materials = { brick, roof, screen };
  return materials;
}

const nameMats = new Map<string, StandardMaterial>();
function nameMat(text: string) {
  let m = nameMats.get(text);
  if (!m) {
    const tex = new DynamicTexture("stationName", { width: 1024, height: 128 }, scene, true);
    const c = tex.getContext() as CanvasRenderingContext2D;
    c.fillStyle = "#0f6b46";
    c.fillRect(0, 0, 1024, 128);
    c.fillStyle = "#ffffff";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "bold 74px sans-serif";
    c.fillText(text, 512, 68, 980);
    tex.update();
    m = new StandardMaterial("stationNameMat", scene);
    m.emissiveTexture = tex;
    m.disableLighting = true;
    nameMats.set(text, m);
  }
  return m;
}

const box = (s: Solid, r: Ring, u: number, y: number, w: number, h: number, len: number) =>
  s.box(r.x + r.nx * u, y, r.z + r.nz * u, r.nz, -r.nx, w, h, len);
// আড়াআড়ি বাক্স: লাইনের এক পাশ থেকে অন্য পাশে
const across = (s: Solid, r: Ring, u0: number, u1: number, y0: number, y1: number, thick: number) =>
  box(s, r, (u0 + u1) / 2, (y0 + y1) / 2, u1 - u0, y1 - y0, thick);
const slab = (u0: number, u1: number, y0: number, y1: number): Section => [[u0, y0], [u1, y0], [u1, y1], [u0, y1]];
const point = (r: Ring, u: number, y: number): V => [r.x + r.nx * u, y, r.z + r.nz * u];

// ছাদের বাঁক: মাঝে সবচেয়ে উঁচু
const arch = (u: number) => 19.2 + 1.8 * (1 - (u / 7) ** 2);

// সিঁড়ির জায়গা: রাস্তার চলার অংশের বাইরে প্রথম যেটা পাওয়া যায়; না পেলে সেই পাশে সিঁড়ি নেই
function stairSpot(station: Station, side: number) {
  for (const u of [12.4, 14, 16, 18]) {
    for (const start of [18, -36, 36, -54]) {
      const clear = [0, 4.5, 9, 13.5, 18].every(k => {
        const r = station.at(start + k), p = { x: r.x + r.nx * u * side, z: r.z + r.nz * u * side };
        return roadsIn(p.x, p.z, p.x, p.z, 14).every(o => o.kind === "footway" || o.kind === "path" || nearestRoad(p, [o]).distance > o.w / 2 + 1.5);
      });
      if (clear) return { u: u * side, start };
    }
  }
  return null;
}

// পিলারের জায়গা (supports) ধরে নিচের আড়া; ফেরত mesh আর ফিজিক্স মোছার ফাংশন
export function buildStation(station: Station, supports: Ring[]) {
  const concrete = new Solid(), steel = new Solid(), brick = new Solid(), roof = new Solid(), red = new Solid();
  const glass = new Solid(), screen = new Solid(), yellow = new Solid();
  const full = station.rings(-HALF, HALF), hall = station.rings(-CONCOURSE, CONCOURSE);
  const colliders: (() => void)[] = [];

  for (const side of [-1, 1]) {
    const u = (a: number, b: number): [number, number] => (side > 0 ? [a, b] : [-b, -a]);
    // প্ল্যাটফর্ম, কিনারার হলুদ দাগ, স্ক্রিন গেট, বাইরের নিচু দেয়াল
    concrete.prism(slab(...u(3.55, WIDE), PLATFORM - 0.3, PLATFORM), full, true);
    yellow.prism(slab(...u(3.85, 4.1), PLATFORM, PLATFORM + 0.02), full);
    screen.prism(slab(...u(3.62, 3.68), PLATFORM + 0.25, PLATFORM + 1.15), full);
    steel.prism(slab(...u(3.6, 3.72), PLATFORM + 1.15, PLATFORM + 1.25), full);
    brick.prism(slab(...u(WIDE - 0.3, WIDE), 12.2, PLATFORM + 1), full, true);
    concrete.prism(slab(...u(WIDE - 0.35, WIDE + 0.08), PLATFORM + 1, PLATFORM + 1.15), full, true);
    concrete.prism(slab(...u(WIDE - 0.35, WIDE + 0.12), 12, 12.25), full, true);
    // কনকোর্সের দেয়াল, জানালার সারি, নিচের পাড়
    brick.prism(slab(...u(WIDE - 0.3, WIDE), FLOOR, 12.2), hall, true);
    concrete.prism(slab(...u(WIDE - 0.35, WIDE + 0.1), FLOOR, FLOOR + 0.3), hall, true);
    for (let d = -CONCOURSE + 4.5; d < CONCOURSE; d += 6) {
      const r = station.at(d);
      box(steel, r, side * (WIDE + 0.02), 9.8, 0.08, 1.5, 2.8);
      box(glass, r, side * (WIDE + 0.05), 9.8, 0.1, 1.3, 2.6);
    }
    // খাড়া কংক্রিটের খুঁটি, স্ক্রিন গেটের খুঁটি
    for (let d = -HALF; d <= HALF; d += 12)
      box(concrete, station.at(d), side * (WIDE + 0.03), (Math.abs(d) <= CONCOURSE ? (FLOOR + PLATFORM) / 2 + 0.5 : 13.6), 0.35, Math.abs(d) <= CONCOURSE ? PLATFORM - FLOOR + 1 : 3, 0.6);
    for (let d = -HALF; d <= HALF; d += 5) box(steel, station.at(d), side * 3.66, PLATFORM + 0.6, 0.1, 1.2, 0.12);

    // ছাদের নিচের পাশের চালা, লাল কিনারা
    roof.prism([[side * 6.6, 19], [side * 11.7, 17.8], [side * 11.7, 17.92], [side * 6.6, 19.12]], full, true);
    red.prism(slab(...u(11.65, 11.78), 17.62, 17.95), full, true);
  }

  // মাঝের বাঁকানো ছাদ
  const curve = Array.from({ length: 9 }, (_, i) => -7 + (i * 14) / 8);
  for (let i = 0; i + 1 < curve.length; i++) {
    const a = curve[i], b = curve[i + 1];
    roof.prism([[a, arch(a)], [b, arch(b)], [b, arch(b) + 0.12], [a, arch(a) + 0.12]], full);
  }
  // সাদা স্টিলের কাঠামো: ১২ মি পরপর খুঁটি, বাঁকা কড়ি আর আড়া
  for (let d = -HALF; d <= HALF; d += 12) {
    const r = station.at(d), fx = r.nz, fz = -r.nx; // fx, fz = লাইনের দিক
    for (const side of [-1, 1]) {
      box(steel, r, side * 9.8, (PLATFORM + 18.2) / 2, 0.25, 18.2 - PLATFORM, 0.25);
      box(steel, r, side * 6.8, (PLATFORM + 19.2) / 2, 0.25, 19.2 - PLATFORM, 0.25);
      steel.bar(point(r, side * 6.8, 19.05), point(r, side * 11.4, 17.8), 0.16, fx, fz);
    }
    for (let i = 0; i + 1 < curve.length; i++)
      steel.bar(point(r, curve[i], arch(curve[i]) - 0.25), point(r, curve[i + 1], arch(curve[i + 1]) - 0.25), 0.18, fx, fz);
    across(steel, r, -7, 7, 18.95, 19.07, 0.14);
    for (const u of [-3.5, 0, 3.5]) box(steel, r, u, (19.07 + arch(u) - 0.25) / 2, 0.1, arch(u) - 0.25 - 19.07, 0.1);
  }

  // কনকোর্সের মেঝে ও দুই মাথার দেয়াল
  concrete.prism(slab(-WIDE, WIDE, FLOOR - 0.15, FLOOR + 0.2), hall, true);
  for (const d of [-CONCOURSE, CONCOURSE]) across(brick, station.at(d), -WIDE, WIDE, FLOOR, 10.9, 0.4);
  // পিলারের মাথায় আড়া: কনকোর্সের নিচে; তার বাইরে প্ল্যাটফর্ম ধরে রাখার খুঁটিসহ
  for (const r of supports) {
    const d = r.s - station.at(0).s;
    if (Math.abs(d) <= CONCOURSE) across(concrete, r, -WIDE, WIDE, FLOOR - 0.75, FLOOR - 0.15, 1.6);
    else {
      across(concrete, r, -9.6, 9.6, 10.05, 10.6, 1.2);
      for (const side of [-1, 1]) box(concrete, r, side * 9, (10.6 + PLATFORM - 0.3) / 2, 0.6, PLATFORM - 0.3 - 10.6, 0.6);
    }
  }

  // সিঁড়ি: ফুটপাত থেকে কনকোর্সে, ওপরে সবুজ ছাউনি
  for (const side of [-1, 1]) {
    const spot = stairSpot(station, side);
    if (!spot) continue;
    const { u, start } = spot, steps = 20, run = 15;
    for (let k = 0; k < steps; k++) {
      const r = station.at(start + (run * (k + 0.5)) / steps), y = (FLOOR * (k + 1)) / steps;
      box(concrete, r, u, y - 0.2, 2.4, 0.4, run / steps + 0.02);
      for (const edge of [-1.2, 1.2]) box(steel, r, u + edge, y + 0.5, 0.08, 1, run / steps + 0.02);
      if (y < 3.2) colliders.push(staticBox(1.8, y, 1.8, r.x + r.nx * u, y / 2, r.z + r.nz * u));
    }
    const low = station.at(start), high = station.at(start + run), landing = station.at(start + run + 1.5);
    const reach = Math.abs(u) + 1.3;
    box(concrete, landing, (side * (reach + WIDE)) / 2, FLOOR - 0.1, reach - WIDE, 0.3, 3.2);
    box(concrete, landing, u, (FLOOR - 0.2) / 2, 0.5, FLOOR - 0.2, 0.5);
    colliders.push(staticBox(0.6, FLOOR, 0.6, landing.x + landing.nx * u, FLOOR / 2, landing.z + landing.nz * u));
    // ছাউনি: সিঁড়ির ঢাল ধরে
    const eave = (r: Ring, y: number): Ring => ({ ...r, x: r.x + r.nx * u, z: r.z + r.nz * u, s: y });
    for (let k = 0; k < 8; k++) {
      const a = station.at(start + (run * k) / 8), b = station.at(start + (run * (k + 1)) / 8);
      const ya = (FLOOR * k) / 8 + 2.7, yb = (FLOOR * (k + 1)) / 8 + 2.7;
      const A = eave(a, ya), B = eave(b, yb);
      for (const [off, out] of [[0.12, 1], [0, -1]])
        roof.face([[A.x - A.nx * 1.5, ya + off, A.z - A.nz * 1.5], [A.x + A.nx * 1.5, ya + off, A.z + A.nz * 1.5],
          [B.x + B.nx * 1.5, yb + off, B.z + B.nz * 1.5], [B.x - B.nx * 1.5, yb + off, B.z - B.nz * 1.5]], [0, out, 0],
          [[a.s, 0], [a.s, 3], [b.s, 3], [b.s, 0]]);
      if (k % 2 === 0) for (const edge of [-1.3, 1.3]) box(steel, a, u + edge, ya - 1.35, 0.1, 2.7, 0.1);
    }
    for (const edge of [-1.3, 1.3]) {
      box(steel, low, u + edge, 1.35, 0.14, 2.7, 0.14);
      box(steel, high, u + edge, FLOOR + 1.35, 0.14, 2.7, 0.14);
    }
  }

  const { brick: brickMat, roof: roofMat, screen: screenMat } = textured();
  const meshes: (Mesh | null)[] = [
    concrete.mesh("stationConcrete", mat("#c3beb3")),
    steel.mesh("stationSteel", mat("#e4e8ea")),
    brick.mesh("stationBrick", brickMat),
    roof.mesh("stationRoof", roofMat),
    red.mesh("stationFascia", mat("#b8332c")),
    glass.mesh("stationGlass", mat("#2b3d4c")),
    yellow.mesh("stationEdge", mat("#f2c400")),
    screen.mesh("stationScreen", screenMat),
  ];

  // নাম: বাইরের দেয়ালে দুই পাশে (রাস্তা থেকে দেখা), আর প্ল্যাটফর্মে লাইনের দিকে মুখ করা
  const r = station.at(0);
  for (const side of [-1, 1]) {
    for (const [u, y, w, h, face, d] of [
      [WIDE + 0.15, 11.25, 13, 1.5, 1, 0], [WIDE + 0.15, 11.25, 11, 1.3, 1, -40], [WIDE + 0.15, 11.25, 11, 1.3, 1, 40],
      [8.6, 16.9, 5, 0.65, -1, -30], [8.6, 16.9, 5, 0.65, -1, 30],
    ]) {
      const at = d ? station.at(d) : r;
      const plane = CreatePlane("stationName", { width: w, height: h }, scene);
      plane.position.set(at.x + at.nx * u * side, y, at.z + at.nz * u * side);
      plane.rotation.y = Math.atan2(-at.nx * side * face, -at.nz * side * face);
      plane.material = nameMat(face > 0 ? `${station.name} মেট্রো স্টেশন` : station.name);
      plane.freezeWorldMatrix();
      meshes.push(plane);
    }
  }

  return () => {
    for (const m of meshes) m?.dispose();
    for (const remove of colliders) remove();
  };
}
