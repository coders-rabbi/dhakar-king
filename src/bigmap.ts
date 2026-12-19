// মিনি ম্যাপে ক্লিক করলে বড় ম্যাপ: উত্তর ওপরে, রাস্তা-বিল্ডিং-জায়গার নাম, টেনে সরানো ও বড়-ছোট করা যায়
// খোলা থাকলে খেলা থেমে থাকে (main.ts)। কোনো জায়গায় ক্লিক করলে সেখানকার নাম ওপরে দেখায়, সাথে "📍 এখানে যাব":
// চাপলে সেটা নিজের গন্তব্য পিন হয় (pin.ts), ম্যাপ বন্ধ হয় আর রাস্তা ধরে পথ দেখায়
// পুরো ঢাকা দেখা যায়: দূর থেকে শুধু বড় রাস্তা, কাছে এলে সব রাস্তা, আরও কাছে বিল্ডিং (টাইল ধরে আনা)
import details from "./data/details.json";
import type { P } from "./config";
import { $ } from "./dom";
import { say } from "./hud";
import { PIN_COLOR, PIN_ROUTE, clearPin, pin, pinName, setPin } from "./pin";
import { BOUNDS, KIND_COLORS, TILE, boundary, buildingTiles, inBounds, metro, roads, roadsIn, streetNames, streets, type Building, type Road } from "./map";

// route = যাত্রী/গন্তব্য পর্যন্ত রাস্তা ধরে পথ; place = গন্তব্যের রাস্তার নাম
// target = যাত্রী বা গন্তব্য (অনুরোধ নেওয়ার আগে null); riders = কাছের অপেক্ষমাণ যাত্রী
export type Marks = { me: P & { a: number }; target: P | null; riding: boolean; police: P | null; clock: number; route: P[]; place: string | null; riders: P[]; pin: P | null; pinRoute: boolean; bike?: P | null }; // bike = হেঁটে চলার সময় বাইক কোথায় রাখা

const CIRCLE = { name: "মিরপুর-১০ গোলচত্বর", x: -0.6, z: 1.4 };
const KIND_NAMES: Record<string, string> = { mosque: "মসজিদ", school: "শিক্ষাপ্রতিষ্ঠান", health: "হাসপাতাল/স্বাস্থ্য", market: "দোকান/মার্কেট", church: "গির্জা" };
const FONT = "system-ui, sans-serif";

const box = $("bigmap");
const canvas = box.querySelector("canvas")!;
const g = canvas.getContext("2d")!;
const info = $("bmInfo");
const infoName = $("bmName"), pinBtn = $("bmPin");
let picked: { p: P; name: string } | null = null; // ম্যাপে শেষ ক্লিক করা জায়গা
const UNKNOWN = ["এই জায়গার নাম জানা নেই", "বিল্ডিং (নাম জানা নেই)"];
const bn = (n: number | string) => String(n).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[+d]);

let marks: Marks | null = null;
let scale = 1, cx = 0, cz = 0; // পিক্সেল প্রতি মিটার, আর পর্দার মাঝে কোন জায়গা
const MIN_SCALE = 0.02; // সবচেয়ে দূর থেকে: পুরো ঢাকা এক পর্দায়

// দেখা অংশের টাইলের বিল্ডিং, দরকার হলে আনা (একবার আনা টাইল মনে থাকে)
type Place = { b: Building; x: number; z: number; x0: number; z0: number; x1: number; z1: number };
const placeTiles = new Map<string, Place[] | null>(); // null = আনা চলছে
const BUILDINGS_FROM = 0.5; // px/m: এর চেয়ে কাছ থেকে দেখলে বিল্ডিং
function placesIn(v: { x0: number; z0: number; x1: number; z1: number }) {
  const out: Place[] = [];
  if (scale < BUILDINGS_FROM) return out;
  for (let i = Math.floor(v.x0 / TILE); i <= Math.floor(v.x1 / TILE); i++)
    for (let j = Math.floor(v.z0 / TILE); j <= Math.floor(v.z1 / TILE); j++) {
      const key = `${i}_${j}`;
      if (!buildingTiles.has(key)) continue;
      const list = placeTiles.get(key);
      if (list) out.push(...list);
      else if (list === undefined) fetchTile(key);
    }
  return out;
}
function fetchTile(key: string) {
  placeTiles.set(key, null);
  fetch(`${import.meta.env.BASE_URL}map/tiles/${key}.json`)
    .then(res => (res.ok ? (res.json() as Promise<Building[]>) : []))
    .catch(() => [] as Building[])
    .then(list => {
      placeTiles.set(key, list.map(b => {
        const xs = b[1].map(p => p[0]), zs = b[1].map(p => p[1]);
        return { b, x: xs.reduce((s, v) => s + v, 0) / xs.length, z: zs.reduce((s, v) => s + v, 0) / zs.length,
          x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
      }));
      redraw();
    });
}
// অনেক টাইল একসাথে এলে একবারই আঁকা
let pending = 0;
const redraw = () => (pending ||= requestAnimationFrame(() => {
  pending = 0;
  draw();
}));

const walk = (r: Road) => r.kind === "footway" || r.kind === "path";
const main = (r: Road) => /^(trunk|primary|secondary|tertiary)/.test(r.kind);
const major = roads.filter(r => /^(trunk|primary|secondary)/.test(r.kind)); // দূর থেকে শুধু এগুলো
const ALL_ROADS_FROM = 0.3; // px/m: এর চেয়ে কাছ থেকে দেখলে সব রাস্তা
let shown: Place[] = []; // শেষবার আঁকা বিল্ডিং (ক্লিকে নাম খুঁজতে)

const sx = (x: number) => canvas.clientWidth / 2 + (x - cx) * scale;
const sy = (z: number) => canvas.clientHeight / 2 - (z - cz) * scale;
const worldAt = (px: number, py: number): P => ({ x: cx + (px - canvas.clientWidth / 2) / scale, z: cz - (py - canvas.clientHeight / 2) / scale });

function draw() {
  if (box.hidden) return;
  const dpr = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = "#1e241c"; // খেলার এলাকার বাইরে
  g.fillRect(0, 0, w, h);

  // এখান থেকে মিটারে আঁকা (z ওপরের দিকে)
  g.setTransform(dpr * scale, 0, 0, -dpr * scale, dpr * (w / 2 - cx * scale), dpr * (h / 2 + cz * scale));
  g.fillStyle = "#2a3327"; // চৌকো খেলার এলাকা
  g.fillRect(BOUNDS.x0, BOUNDS.z0, BOUNDS.x1 - BOUNDS.x0, BOUNDS.z1 - BOUNDS.z0);
  g.fillStyle = "#33402f"; // ঢাকা মহানগর
  g.beginPath();
  for (const ring of boundary) ring.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)));
  g.fill("evenodd");
  const view = { x0: worldAt(0, 0).x, x1: worldAt(w, 0).x, z0: worldAt(0, h).z, z1: worldAt(0, 0).z };
  const places = (shown = placesIn(view));

  for (const p of places) {
    if (p.x1 < view.x0 || p.x0 > view.x1 || p.z1 < view.z0 || p.z0 > view.z1) continue;
    g.fillStyle = KIND_COLORS[p.b[3] ?? ""] ?? "#545a63";
    g.beginPath();
    p.b[1].forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)));
    g.fill();
  }

  g.lineCap = "round";
  // একই রং আর প্রস্থের রাস্তা এক path-এ (হাজারো রাস্তা দ্রুত আঁকতে)
  const lines = (list: Road[], color: string, least: number) => {
    g.strokeStyle = color;
    const byWidth = new Map<number, Road[]>();
    for (const r of list) {
      if (Math.max(r.ax, r.bx) < view.x0 || Math.min(r.ax, r.bx) > view.x1 || Math.max(r.az, r.bz) < view.z0 || Math.min(r.az, r.bz) > view.z1) continue;
      const width = Math.max(least / scale, r.w);
      const group = byWidth.get(width);
      if (group) group.push(r);
      else byWidth.set(width, [r]);
    }
    for (const [width, group] of byWidth) {
      g.lineWidth = width;
      g.beginPath();
      for (const r of group) {
        g.moveTo(r.ax, r.az);
        g.lineTo(r.bx, r.bz);
      }
      g.stroke();
    }
  };
  if (scale >= ALL_ROADS_FROM) {
    const near = roadsIn(view.x0, view.z0, view.x1, view.z1, 0);
    if (scale >= 1) lines(near.filter(walk), "#5d6658", 1);
    lines(near.filter(r => !walk(r) && !main(r)), "#8a9099", 1.5);
    lines(near.filter(main), "#e4e6ea", 3);
  } else lines(major, "#e4e6ea", 1.6);
  g.strokeStyle = "#e0782a"; // মেট্রো লাইন
  g.lineWidth = 3 / scale;
  g.setLineDash([8 / scale, 5 / scale]);
  g.beginPath();
  metro.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)));
  g.stroke();
  g.setLineDash([]);

  // যাত্রী বা গন্তব্য পর্যন্ত পথ
  if (marks && marks.route.length > 1) {
    g.lineJoin = "round";
    for (const [color, width] of [["#000000aa", 8], [marks.pinRoute ? PIN_ROUTE : marks.riding ? "#00e676" : "#ffd600", 4.5]] as const) {
      g.strokeStyle = color;
      g.lineWidth = width / scale;
      g.beginPath();
      marks.route.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)));
      g.stroke();
    }
  }

  // নাম: একটার ওপর আরেকটা পড়লে পরেরটা বাদ (আগে যেগুলো, সেগুলো বেশি জরুরি)
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.textBaseline = "middle";
  g.lineJoin = "round";
  const taken: number[][] = [];
  const free = (a: number[]) => {
    if (a[2] < 0 || a[0] > w || a[3] < 0 || a[1] > h) return false;
    const gap = 4; // দুটো নামের মাঝে একটু ফাঁকা
    if (taken.some(b => a[0] < b[2] + gap && a[2] > b[0] - gap && a[1] < b[3] + gap && a[3] > b[1] - gap)) return false;
    taken.push(a);
    return true;
  };
  const text = (t: string, x: number, y: number, size: number, color: string, angle = 0, weight = 600) => {
    g.font = `${weight} ${size}px ${FONT}`;
    const tw = g.measureText(t).width, half = size * 0.7;
    const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
    const ex = (tw / 2) * c + half * s, ey = (tw / 2) * s + half * c; // ঘোরানো লেখার চারপাশের বাক্স
    if (!free([x - ex, y - ey, x + ex, y + ey])) return false;
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.textAlign = "center";
    g.strokeStyle = "#000000cc";
    g.lineWidth = 3;
    g.strokeText(t, 0, 0);
    g.fillStyle = color;
    g.fillText(t, 0, 0);
    g.restore();
    return true;
  };
  const spot = (t: string, x: number, y: number, color: string, size = 12) => {
    g.font = `600 ${size}px ${FONT}`;
    const tw = g.measureText(t).width;
    if (!free([x - 5, y - size * 0.7, x + 8 + tw, y + size * 0.7])) return;
    g.fillStyle = color;
    g.strokeStyle = "#000";
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x, y, 4, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.textAlign = "left";
    g.strokeStyle = "#000000cc";
    g.lineWidth = 3;
    g.strokeText(t, x + 8, y);
    g.fillStyle = "#fff";
    g.fillText(t, x + 8, y);
  };

  drawMarks(w, h, free);
  text(CIRCLE.name, sx(CIRCLE.x), sy(CIRCLE.z) - 22, 15, "#ffd600", 0, 700);
  for (const d of details as { name: string; kind?: string; x: number; z: number }[])
    spot(d.name, sx(d.x), sy(d.z), KIND_COLORS[d.kind ?? ""] ?? "#4fc3f7", 13);
  const streetSize = scale >= 1.5 ? 13 : 12;
  if (scale >= 0.15) {
    let tried = 0; // দূর থেকে হাজারো নাম, তাই কিছু চেষ্টার পর থামা
    for (const [name, x, z, angle] of streets) {
      if (x < view.x0 || x > view.x1 || z < view.z0 || z > view.z1) continue;
      text(streetNames[name], sx(x), sy(z), streetSize, "#fff3c4", angle);
      if (++tried > 600) break;
    }
  }
  if (scale >= 0.6)
    for (const p of places) if (p.b[2]) spot(p.b[2], sx(p.x), sy(p.z), KIND_COLORS[p.b[3] ?? ""] ?? "#b0bec5");
}

// নিজের বাইক, যাত্রী বা গন্তব্য, পুলিশ
function drawMarks(w: number, h: number, free: (a: number[]) => boolean) {
  if (!marks) return;
  const m = marks;
  const dot = (p: P, color: string, label: string) => {
    const x = Math.min(w - 12, Math.max(12, sx(p.x))), y = Math.min(h - 12, Math.max(12, sy(p.z)));
    g.fillStyle = color;
    g.strokeStyle = "#000";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x, y, 7, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.font = `700 13px ${FONT}`;
    g.textAlign = "center";
    g.strokeStyle = "#000000cc";
    g.lineWidth = 3;
    g.strokeText(label, x, y - 16);
    g.fillStyle = color;
    g.fillText(label, x, y - 16);
    const tw = g.measureText(label).width;
    free([x - tw / 2, y - 24, x + tw / 2, y + 8]);
  };
  for (const r of m.riders) {
    g.fillStyle = "#ffd600aa";
    g.strokeStyle = "#000000aa";
    g.lineWidth = 1;
    g.beginPath();
    g.arc(sx(r.x), sy(r.z), 3.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  if (m.target) dot(m.target, m.riding ? "#00e676" : "#ffd600", m.riding ? `গন্তব্য${m.place ? ": " + m.place : ""}` : "যাত্রী");
  if (m.police) dot(m.police, "#ff1744", "পুলিশ");
  // নিজের পিন করা গন্তব্য, আর এইমাত্র ক্লিক করা জায়গা (পিন করার আগে)
  const flag = (p: P, color: string, label: string) => {
    const fx = sx(p.x), fy = sy(p.z);
    g.fillStyle = color;
    g.strokeStyle = "#000";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(fx, fy);
    g.bezierCurveTo(fx - 4, fy - 12, fx - 11, fy - 16, fx - 11, fy - 26);
    g.arc(fx, fy - 26, 11, Math.PI, 0);
    g.bezierCurveTo(fx + 11, fy - 16, fx + 4, fy - 12, fx, fy);
    g.fill();
    g.stroke();
    g.fillStyle = "#fff";
    g.beginPath();
    g.arc(fx, fy - 26, 4, 0, Math.PI * 2);
    g.fill();
    g.font = `700 13px ${FONT}`;
    g.textAlign = "center";
    g.strokeStyle = "#000000cc";
    g.lineWidth = 3;
    g.strokeText(label, fx, fy - 46);
    g.fillStyle = color;
    g.fillText(label, fx, fy - 46);
    const tw = g.measureText(label).width;
    free([fx - tw / 2, fy - 54, fx + tw / 2, fy + 2]);
  };
  if (pin) flag(pin, PIN_COLOR, `গন্তব্য${pinName ? ": " + pinName : ""}`);
  if (picked) flag(picked.p, "#ffffff", "এখানে?");

  // নিজের জায়গা: লাল তীর
  const x = sx(m.me.x), y = sy(m.me.z);
  g.save();
  g.translate(x, y);
  g.rotate(m.me.a);
  g.fillStyle = "#ff1111";
  g.strokeStyle = "#000000";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, -13);
  g.lineTo(9, 10);
  g.lineTo(0, 5);
  g.lineTo(-9, 10);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
  free([x - 13, y - 13, x + 13, y + 13]);
}

// ক্লিক করা জায়গার নাম: বিল্ডিং, নিজের যোগ করা জায়গা, গোলচত্বর, নইলে রাস্তা
function inside(pts: [number, number][], x: number, z: number) {
  let yes = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) yes = !yes;
  }
  return yes;
}
function nameAt(p: P) {
  const near = (q: P, r: number) => Math.hypot(q.x - p.x, q.z - p.z) < r;
  const own = (details as { name: string; x: number; z: number }[]).find(d => near(d, 14 / scale + 6));
  if (own) return own.name;
  if (near(CIRCLE, 30)) return CIRCLE.name;
  const hit = shown.find(q => p.x >= q.x0 && p.x <= q.x1 && p.z >= q.z0 && p.z <= q.z1 && inside(q.b[1], p.x, p.z));
  if (hit?.b[2]) return hit.b[2] + (hit.b[3] ? ` · ${KIND_NAMES[hit.b[3]]}` : "");
  let best = -1, bestD = Math.max(8, 10 / scale);
  for (const r of roadsIn(p.x, p.z, p.x, p.z, bestD + 12)) {
    const t = Math.max(0, Math.min(r.len, (p.x - r.ax) * r.dx + (p.z - r.az) * r.dz));
    const d = Math.hypot(p.x - r.ax - r.dx * t, p.z - r.az - r.dz * t) - r.w / 2;
    if (d < bestD && r.name >= 0) [best, bestD] = [r.name, d];
  }
  if (best >= 0) return streetNames[best];
  if (hit) return KIND_NAMES[hit.b[3] ?? ""] ?? "বিল্ডিং (নাম জানা নেই)";
  if (!inBounds(p)) return "খেলার এলাকার বাইরে";
  return "এই জায়গার নাম জানা নেই";
}

// ক্লিক করা জায়গার নাম আর "এখানে যাব" বোতাম
function pick(p: P) {
  const name = nameAt(p);
  picked = { p, name };
  const away = marks ? Math.hypot(p.x - marks.me.x, p.z - marks.me.z) : 0;
  infoName.textContent = name + (away > 30 ? ` · সোজা ${bn(away >= 1000 ? (away / 1000).toFixed(1) + " কিমি" : Math.round(away / 10) * 10 + " মি")}` : "");
  pinBtn.hidden = !inBounds(p);
  info.hidden = false;
  draw();
}
// লাল পিনের আইকনে (ডগা থেকে মাথা পর্যন্ত) ক্লিক হলো কিনা
function hitsPin(px: number, py: number) {
  if (!pin) return false;
  const fx = sx(pin.x), fy = sy(pin.z);
  return Math.abs(px - fx) <= 15 && py >= fy - 40 && py <= fy + 5;
}
function removePin() {
  clearPin();
  clearPick();
  if (marks?.pinRoute) marks.route = [];
  infoName.textContent = "";
  say("📍 গন্তব্যের পিন সরানো হয়েছে", 3);
  draw();
}
function clearPick() {
  picked = null;
  info.hidden = true;
}

function zoom(by: number, px = canvas.clientWidth / 2, py = canvas.clientHeight / 2) {
  const at = worldAt(px, py);
  scale = Math.min(4, Math.max(MIN_SCALE, scale * by));
  // কার্সারের নিচের জায়গা একই জায়গায় থাকে
  cx = at.x - (px - canvas.clientWidth / 2) / scale;
  cz = at.z + (py - canvas.clientHeight / 2) / scale;
  draw();
}

export function openBigMap(m: Marks) {
  marks = m;
  clearPick();
  box.hidden = false;
  // নিজের জায়গা আর যাত্রী/গন্তব্য দুটোই যেন দেখা যায়
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const goal = m.target ?? m.me;
  const dx = Math.max(600, Math.abs(goal.x - m.me.x)), dz = Math.max(600, Math.abs(goal.z - m.me.z));
  scale = Math.min(1.5, Math.max(MIN_SCALE, Math.min((w - 120) / dx, (h - 140) / dz)));
  cx = (m.me.x + goal.x) / 2;
  cz = (m.me.z + goal.z) / 2;
  draw();
}

function close() {
  box.hidden = true;
}

export const bigMapOpen = () => !box.hidden;

// টেনে সরানো, দুই আঙুলে বড়-ছোট, ক্লিকে নাম
const pointers = new Map<number, { x: number; y: number }>();
let moved = 0, pinch = 0;
canvas.addEventListener("pointerdown", e => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  moved = 0;
  canvas.classList.add("drag");
});
canvas.addEventListener("pointermove", e => {
  const last = pointers.get(e.pointerId);
  if (!last) return;
  const now = { x: e.offsetX, y: e.offsetY };
  pointers.set(e.pointerId, now);
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) zoom(d / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
    pinch = d;
    moved = 99;
    return;
  }
  moved += Math.abs(now.x - last.x) + Math.abs(now.y - last.y);
  cx -= (now.x - last.x) / scale;
  cz += (now.y - last.y) / scale;
  draw();
});
const release = (e: PointerEvent) => {
  if (!pointers.delete(e.pointerId)) return;
  pinch = 0;
  if (pointers.size) return;
  canvas.classList.remove("drag");
  if (moved < 6 && e.type === "pointerup") {
    if (hitsPin(e.offsetX, e.offsetY)) removePin();
    else pick(worldAt(e.offsetX, e.offsetY));
  }
};
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);
// ডাবল ক্লিক = টেলিপোর্ট; go() না পারলে (যেমন যাত্রী পিঠে) false দেয়, তখন ম্যাপ খোলা থাকে
let go: ((p: P) => boolean) | null = null;
export const onTeleport = (fn: (p: P) => boolean) => (go = fn);
canvas.addEventListener("dblclick", e => {
  const p = worldAt(e.offsetX, e.offsetY);
  if (inBounds(p) && go?.(p)) close();
});
canvas.addEventListener("wheel", e => {
  e.preventDefault();
  zoom(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
}, { passive: false });

$("bmIn").onclick = () => zoom(1.4);
$("bmOut").onclick = () => zoom(1 / 1.4);
$("bmMe").onclick = () => {
  if (marks) [cx, cz] = [marks.me.x, marks.me.z];
  draw();
};
$("bmClose").onclick = close;
pinBtn.onclick = () => {
  if (!picked) return;
  const name = UNKNOWN.includes(picked.name) ? null : picked.name;
  setPin(picked.p, name);
  say(`📍 গন্তব্য ঠিক হয়েছে${name ? ": " + name : ""} · মিনি ম্যাপে নীল রেখা ধরে যান`, 5);
  clearPick();
  close();
};

box.addEventListener("pointerdown", e => e.target === box && close()); // চারপাশের অন্ধকার অংশে ক্লিক
addEventListener("keydown", e => {
  if (box.hidden) return;
  if (e.code === "Escape") close();
  else if (e.code === "Equal" || e.code === "NumpadAdd") zoom(1.4);
  else if (e.code === "Minus" || e.code === "NumpadSubtract") zoom(1 / 1.4);
});
addEventListener("resize", draw);
