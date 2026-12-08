// ডানে ওপরে গোল মিনি ম্যাপ: বাইকের সামনের দিক সব সময় ওপরে, চারপাশ ঘোরে
// হলুদ = যাত্রী, সবুজ = গন্তব্য, লাল-নীল = পুলিশ; ম্যাপের বাইরে হলে কিনারায় দেখায়
// ক্লিক করলে নামসহ বড় ম্যাপ খোলে (bigmap.ts)
import data from "./data/mirpur10.json";
import type { P } from "./config";
import { $ } from "./dom";
import { openBigMap, type Marks } from "./bigmap";
import { HALF, roads, type Road } from "./map";

const SCALE = 0.6; // পিক্সেল প্রতি মিটার (বাড়ালে বেশি কাছ থেকে দেখায়)

const canvas = $("minimap") as HTMLCanvasElement;
const view = canvas.getContext("2d")!;
const px = (x: number) => (x + HALF) * SCALE, py = (z: number) => (HALF - z) * SCALE;

// পুরো এলাকার রাস্তা একবারই একটা বড় ছবিতে আঁকা
const base = document.createElement("canvas");
base.width = base.height = Math.ceil(HALF * 2 * SCALE);
{
  const g = base.getContext("2d")!;
  g.lineCap = "round";
  const walk = (r: Road) => r.kind === "footway" || r.kind === "path";
  const main = (r: Road) => /^(trunk|primary|secondary|tertiary)/.test(r.kind);
  const draw = (list: Road[], color: string, least: number) => {
    g.strokeStyle = color;
    for (const r of list) {
      g.lineWidth = Math.max(least, r.w * SCALE);
      g.beginPath();
      g.moveTo(px(r.ax), py(r.az));
      g.lineTo(px(r.bx), py(r.bz));
      g.stroke();
    }
  };
  draw(roads.filter(r => !walk(r) && !main(r)), "#727880", 1.5);
  draw(roads.filter(main), "#dcdfe4", 2.5);
  g.strokeStyle = "#e0782a"; // মেট্রো লাইন
  g.lineWidth = 2;
  g.setLineDash([5, 3]);
  g.beginPath();
  data.metro.forEach(([x, z], i) => (i ? g.lineTo(px(x), py(z)) : g.moveTo(px(x), py(z))));
  g.stroke();
}

let wait = 0, last: Marks | null = null;

// ক্লিক করলে বড় ম্যাপ
canvas.addEventListener("click", () => last && openBigMap(last));

export function updateMinimap(dt: number, m: Marks) {
  last = m;
  if ((wait -= dt) > 0) return;
  wait = 1 / 20; // সেকেন্ডে 20 বার যথেষ্ট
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
    for (const [color, width] of [["#000000aa", 5.5], [m.riding ? "#00e676" : "#ffd600", 3]] as const) {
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
  dot(m.target, m.riding ? "#00e676" : "#ffd600");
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

  // মাঝে বাইক, মুখ ওপরের দিকে
  view.fillStyle = "#ffffff";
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
