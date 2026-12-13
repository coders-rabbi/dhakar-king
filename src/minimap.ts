// ডানে ওপরে গোল মিনি ম্যাপ: বাইকের সামনের দিক সব সময় ওপরে, চারপাশ ঘোরে
// শুধু বাইকের আশপাশের রাস্তা একটা ছবিতে আঁকা থাকে, দূরে গেলে আবার আঁকা হয়
// লাল তীর = নিজে, সাদা বিন্দু = হেঁটে চলার সময় রাখা বাইক, লাল বিন্দু ও নীল পথ = নিজের পিন করা গন্তব্য, হলুদ = যাত্রী (ছোট বিন্দু = অপেক্ষমাণ, বড় = অনুরোধ নেওয়া যাত্রী), সবুজ = গন্তব্য, লাল-নীল = পুলিশ; ম্যাপের বাইরে হলে কিনারায় দেখায়
// ক্লিক করলে নামসহ বড় ম্যাপ খোলে (bigmap.ts)
import type { P } from "./config";
import { $ } from "./dom";
import { openBigMap, type Marks } from "./bigmap";
import { metro, roadsIn, type Road } from "./map";
import { PIN_COLOR, PIN_ROUTE } from "./pin";

const SCALE = 0.6; // পিক্সেল প্রতি মিটার (বাড়ালে বেশি কাছ থেকে দেখায়)
const SPAN = 1200; // m: বাইকের চারপাশের এতটুকু এলাকার রাস্তা একটা ছবিতে, দূরে গেলে নতুন করে

const canvas = $("minimap") as HTMLCanvasElement;
const view = canvas.getContext("2d")!;
let ox = 0, oz = 0; // ছবির বাম-ওপরের কোণা কোন জায়গা
const px = (x: number) => (x - ox) * SCALE, py = (z: number) => (oz - z) * SCALE;

const base = document.createElement("canvas");
base.width = base.height = Math.ceil(SPAN * SCALE);
let center: P | null = null;
function drawBase(at: P) {
  center = { x: at.x, z: at.z };
  ox = at.x - SPAN / 2;
  oz = at.z + SPAN / 2;
  const g = base.getContext("2d")!;
  g.clearRect(0, 0, base.width, base.height);
  g.lineCap = "round";
  const list = roadsIn(ox, oz - SPAN, ox + SPAN, oz, 10);
  const walk = (r: Road) => r.kind === "footway" || r.kind === "path";
  const main = (r: Road) => /^(trunk|primary|secondary|tertiary)/.test(r.kind);
  const draw = (roads: Road[], color: string, least: number) => {
    g.strokeStyle = color;
    for (const r of roads) {
      g.lineWidth = Math.max(least, r.w * SCALE);
      g.beginPath();
      g.moveTo(px(r.ax), py(r.az));
      g.lineTo(px(r.bx), py(r.bz));
      g.stroke();
    }
  };
  draw(list.filter(r => !walk(r) && !main(r)), "#727880", 1.5);
  draw(list.filter(main), "#dcdfe4", 2.5);
  g.strokeStyle = "#e0782a"; // মেট্রো লাইন
  g.lineWidth = 2;
  g.setLineDash([5, 3]);
  g.beginPath();
  metro.forEach(([x, z], i) => (i ? g.lineTo(px(x), py(z)) : g.moveTo(px(x), py(z))));
  g.stroke();
  g.setLineDash([]);
}

let wait = 0, last: Marks | null = null;

// ক্লিক করলে বড় ম্যাপ
canvas.addEventListener("click", () => last && openBigMap(last));

export function updateMinimap(dt: number, m: Marks) {
  last = m;
  if ((wait -= dt) > 0) return;
  wait = 1 / 20; // সেকেন্ডে 20 বার যথেষ্ট
  if (!center || Math.hypot(m.me.x - center.x, m.me.z - center.z) > SPAN / 4) drawBase(m.me);
  const size = canvas.width, r = size / 2;
  view.setTransform(1, 0, 0, 1, 0, 0);
  view.clearRect(0, 0, size, size);
  view.save();
  view.beginPath();
  view.arc(r, r, r, 0, Math.PI * 2);
  view.clip();
  view.fillStyle = "#33402f";
  view.fillRect(0, 0, size, size);
  view.translate(r, r);
  view.rotate(-m.me.a);
  view.drawImage(base, -px(m.me.x), -py(m.me.z));

  // যাত্রী বা গন্তব্য পর্যন্ত রাস্তা ধরে পথ
  if (m.route.length > 1) {
    view.lineJoin = view.lineCap = "round";
    for (const [color, width] of [["#000000aa", 5.5], [m.pinRoute ? PIN_ROUTE : m.riding ? "#00e676" : "#ffd600", 3]] as const) {
      view.strokeStyle = color;
      view.lineWidth = width;
      view.beginPath();
      m.route.forEach((p, i) => {
        const x = (p.x - m.me.x) * SCALE, y = -(p.z - m.me.z) * SCALE;
        if (i) view.lineTo(x, y);
        else view.moveTo(x, y);
      });
      view.stroke();
    }
  }

  const dot = (p: P, color: string) => {
    let dx = (p.x - m.me.x) * SCALE, dy = -(p.z - m.me.z) * SCALE;
    const d = Math.hypot(dx, dy), edge = r - 9;
    if (d > edge) {
      dx *= edge / d;
      dy *= edge / d;
    }
    view.fillStyle = color;
    view.strokeStyle = "#000000";
    view.lineWidth = 1.5;
    view.beginPath();
    view.arc(dx, dy, 5, 0, Math.PI * 2);
    view.fill();
    view.stroke();
  };
  // অপেক্ষমাণ যাত্রী ছোট হলুদ বিন্দু (ম্যাপের ভেতরে থাকলেই)
  for (const p of m.riders) {
    const dx = (p.x - m.me.x) * SCALE, dy = -(p.z - m.me.z) * SCALE;
    if (Math.hypot(dx, dy) > r - 6) continue;
    view.fillStyle = "#ffd600bb";
    view.beginPath();
    view.arc(dx, dy, 2.5, 0, Math.PI * 2);
    view.fill();
  }
  if (m.bike) dot(m.bike, "#ffffff"); // হেঁটে চলার সময় রাখা বাইক
  if (m.pin) dot(m.pin, PIN_COLOR);
  if (m.target) dot(m.target, m.riding ? "#00e676" : "#ffd600");
  if (m.police) dot(m.police, Math.floor(m.clock * 6) % 2 ? "#1565c0" : "#ff1744");

  // উত্তর দিক
  view.translate(0, 0);
  view.rotate(m.me.a);
  const north = r - 12;
  const nx = Math.sin(-m.me.a) * north, ny = -Math.cos(-m.me.a) * north;
  view.fillStyle = "#ffffff";
  view.font = "bold 13px sans-serif";
  view.textAlign = "center";
  view.textBaseline = "middle";
  view.fillText("উ", nx, ny);
  view.restore();

  // মাঝে বাইক (লাল তীর), মুখ ওপরের দিকে
  view.fillStyle = "#ff1111";
  view.strokeStyle = "#000000";
  view.lineWidth = 1.5;
  view.beginPath();
  view.moveTo(r, r - 9);
  view.lineTo(r + 6.5, r + 7);
  view.lineTo(r, r + 3);
  view.lineTo(r - 6.5, r + 7);
  view.closePath();
  view.fill();
  view.stroke();
}
