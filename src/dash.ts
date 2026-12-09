// বাইকের মিটার প্যানেল (চালকের চোখে ভিউতে হ্যান্ডেলের মাঝে, উইন্ডস্ক্রিনের নিচে দেখা যায়)
// বাঁয়ে স্পিডোমিটার (কিমি/ঘ, নিচে ওডোমিটার), মাঝে টাকোমিটার (RPM ×1000, লাল দাগ), ডানে তেলের মিটার;
// নিচে নিউট্রাল (N), ইঞ্জিন বাতি, চাবির ছিদ্র, হাই বিম ও দুই দিকের ইন্ডিকেটর। ক্যানভাসে আঁকা, কোনো কোম্পানির নকশা নয়
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { engineState } from "./sound";
import { scene } from "./scene";

const W = 1024, H = 512;
const SIZE = 0.38; // m: প্যানেলের চওড়া
const AT = { forward: 0.35, up: 1.13 }; // বাইকের মডেলে (রুট থেকে): উইন্ডস্ক্রিনের পেছনে, ট্যাংকের ওপরে (সামনে নিলে কালো কাচে ঢাকা পড়ে)
const TILT = 0.5; // রেডিয়ান: ওপরের দিক সামনে হেলানো, যাতে চালকের চোখের দিকে মুখ থাকে
const REDRAW = 1 / 15; // সেকেন্ডে ১৫ বার আঁকা যথেষ্ট
const ODO_KEY = "dhakar-king-odo";
const FUEL = 0.72; // তেলের হিসাব খেলায় নেই, কাঁটা এক জায়গায়

let plane: Mesh | undefined, tex: DynamicTexture | undefined;
let speedNeedle = 0, rpmNeedle = 0, wait = 0, blink = 0, saveWait = 5;
let odo = Number(localStorage.getItem(ODO_KEY)) || 0; // মিটারে, সব খেলা মিলিয়ে

export function createDash(bike: TransformNode) {
  tex = new DynamicTexture("dash", { width: W, height: H }, scene, true);
  tex.hasAlpha = true;
  const m = new StandardMaterial("dashMat", scene);
  m.emissiveTexture = tex; // নিজের আলো: ছায়াতেও পড়া যায়
  m.opacityTexture = tex;
  m.disableLighting = true;
  plane = CreatePlane("dash", { width: SIZE, height: (SIZE * H) / W }, scene);
  plane.material = m;
  plane.parent = bike;
  plane.position.set(0, AT.up, AT.forward);
  plane.rotation.x = TILT; // সামনের মুখ (-z) পেছনে-ওপরে, চালকের দিকে
  plane.isPickable = false;
  plane.setEnabled(false);
}

// প্রতি ফ্রেমে; shown = চালকের চোখে ভিউ (অন্য ভিউতে আঁকার দরকার নেই)
export function updateDash(dt: number, kmh: number, gas: boolean, turn: number, shown: boolean) {
  odo += (kmh / 3.6) * dt;
  if ((saveWait -= dt) <= 0) {
    saveWait = 5;
    localStorage.setItem(ODO_KEY, String(Math.round(odo)));
  }
  if (!plane || !tex) return;
  plane.setEnabled(shown);
  if (!shown) return;
  const { gear, rpm } = engineState(kmh, gas);
  const rpmK = gear === 0 ? (gas ? 3.5 : 1.3) : 1.3 + rpm * 10.2; // ×1000; থেমে থাকলে অলস ঘোরা
  const k = Math.min(1, dt * 8);
  speedNeedle += (kmh - speedNeedle) * k;
  rpmNeedle += (rpmK - rpmNeedle) * k;
  blink = (blink + dt) % 0.8;
  if ((wait -= dt) > 0) return;
  wait = REDRAW;
  draw(tex.getContext() as CanvasRenderingContext2D, gear, turn);
  tex.update();
}

// ---------- আঁকা ----------
const DIAL_FROM = Math.PI * 0.75, DIAL_SPAN = Math.PI * 1.5; // ঘড়ির কাঁটার দিকে, নিচে-বাঁ থেকে নিচে-ডান

function dial(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  // ক্রোমের রিং, ভেতরে সাদা মুখ
  const ring = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  ring.addColorStop(0, "#f2f2f2");
  ring.addColorStop(0.5, "#8d9196");
  ring.addColorStop(1, "#e0e0e0");
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(x, y, r + 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f7f5ee";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function ticks(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, max: number, major: number, minor: number,
  label: (v: number) => string, font: number, red = Infinity) {
  for (let v = 0; v <= max + 1e-6; v += minor) {
    const a = DIAL_FROM + (v / max) * DIAL_SPAN, big = Math.abs(v / major - Math.round(v / major)) < 1e-6;
    const c = Math.cos(a), s = Math.sin(a);
    ctx.strokeStyle = v >= red ? "#c62828" : "#222222";
    ctx.lineWidth = big ? 5 : 2.5;
    ctx.beginPath();
    ctx.moveTo(x + c * r * 0.92, y + s * r * 0.92);
    ctx.lineTo(x + c * r * (big ? 0.76 : 0.84), y + s * r * (big ? 0.76 : 0.84));
    ctx.stroke();
    if (big) {
      ctx.fillStyle = v >= red ? "#c62828" : "#1d1d1d";
      ctx.font = `bold ${font}px sans-serif`;
      ctx.fillText(label(v), x + c * r * 0.64, y + s * r * 0.64);
    }
  }
}

function needle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, frac: number, color = "#d84315") {
  const a = DIAL_FROM + Math.max(0, Math.min(1.03, frac)) * DIAL_SPAN;
  ctx.strokeStyle = color;
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(a) * r * 0.15, y - Math.sin(a) * r * 0.15);
  ctx.lineTo(x + Math.cos(a) * r * 0.86, y + Math.sin(a) * r * 0.86);
  ctx.stroke();
  ctx.lineCap = "butt";
  ctx.fillStyle = "#333";
  ctx.beginPath();
  ctx.arc(x, y, r * 0.1, 0, Math.PI * 2);
  ctx.fill();
}

// গোল বাতি: on হলে জ্বলে, নইলে নিভু
function lamp(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, on: boolean, mark: (c: string) => void) {
  ctx.fillStyle = "#9a9ea3";
  ctx.beginPath();
  ctx.arc(x, y, r + 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = on ? color : "#2a2d31";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  mark(on ? "#ffffff" : "#6b7075");
}

function arrow(ctx: CanvasRenderingContext2D, x: number, y: number, dir: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x + dir * 14, y);
  ctx.lineTo(x - dir * 2, y - 13);
  ctx.lineTo(x - dir * 2, y - 5);
  ctx.lineTo(x - dir * 13, y - 5);
  ctx.lineTo(x - dir * 13, y + 5);
  ctx.lineTo(x - dir * 2, y + 5);
  ctx.lineTo(x - dir * 2, y + 13);
  ctx.closePath();
  ctx.fill();
}

function draw(ctx: CanvasRenderingContext2D, gear: number, turn: number) {
  ctx.clearRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // মিটারের জায়গা: পুরো দল ক্যানভাসের মাঝে (রিংসহ: স্পিডো ১৩৩-৪০৭, টাকো ৪১৮-৭৩২, ফুয়েল ৭৬৫-৯০৫)
  const sx = 270, sy = 250, sr = 125;
  const tx = 575, ty = 215, tr = 145;
  const fx = 835, fy = 205, fr = 58;

  // কালো খোলস: তিন মিটারের গা ঘেঁষে গোল, নিচে বাতির তাক; আগে মোটা ধূসর দাগ, ওপরে কালো ভরাট, তাই শুধু বাইরের কিনারা দেখা যায়
  const shell = () => {
    ctx.beginPath();
    ctx.arc(sx, sy, sr + 30, 0, Math.PI * 2);
    ctx.moveTo(tx + tr + 30, ty);
    ctx.arc(tx, ty, tr + 30, 0, Math.PI * 2);
    ctx.moveTo(fx + fr + 28, fy);
    ctx.arc(fx, fy, fr + 28, 0, Math.PI * 2);
    ctx.roundRect(sx - 60, 250, fx + 80 - (sx - 60), 240, 60);
  };
  shell();
  ctx.strokeStyle = "#6f757b";
  ctx.lineWidth = 12;
  ctx.stroke();
  shell();
  ctx.fillStyle = "#1e2124";
  ctx.fill("nonzero");

  // স্পিডোমিটার
  dial(ctx, sx, sy, sr);
  ticks(ctx, sx, sy, sr, 160, 20, 10, v => String(v), 26);
  ctx.fillStyle = "#333";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText("km/h", sx, sy - 42); // লেখা কাঁটার গোড়ার ওপরে, নিচে ০ আর ১৬০-এর মাঝে ওডোমিটার
  // ওডোমিটার: কিমি, ৬ ঘর
  const km = String(Math.floor(odo / 1000) % 1000000).padStart(6, "0");
  ctx.fillStyle = "#151515";
  ctx.fillRect(sx - 42, sy + 16, 84, 26);
  ctx.fillStyle = "#e8e8e8";
  ctx.font = "bold 19px monospace";
  ctx.fillText(km, sx, sy + 30);
  needle(ctx, sx, sy, sr, speedNeedle / 160);

  // ফুয়েল (ডানে, ছোট)
  dial(ctx, fx, fy, fr);
  ctx.fillStyle = "#c62828";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText("E", fx - 32, fy + 26);
  ctx.fillStyle = "#1d1d1d";
  ctx.fillText("F", fx + 32, fy + 26);
  ctx.font = "bold 15px sans-serif";
  ctx.fillText("FUEL", fx, fy - 22);
  // কাঁটা: E (বাঁ-নিচ) থেকে F (ডান-নিচ), ওপরের অর্ধবৃত্তে
  const fa = Math.PI * (1.15 + 0.7 * FUEL);
  ctx.strokeStyle = "#d84315";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(fx, fy + 14);
  ctx.lineTo(fx + Math.cos(fa) * fr * 0.8, fy + 14 + Math.sin(fa) * fr * 0.8);
  ctx.stroke();
  ctx.lineCap = "butt";
  ctx.fillStyle = "#333";
  ctx.beginPath();
  ctx.arc(fx, fy + 14, 7, 0, Math.PI * 2);
  ctx.fill();

  // টাকোমিটার (মাঝে, সবচেয়ে বড়)
  dial(ctx, tx, ty, tr);
  ctx.strokeStyle = "#c62828"; // লাল দাগ ১০-১২
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(tx, ty, tr * 0.95, DIAL_FROM + (10 / 12) * DIAL_SPAN, DIAL_FROM + DIAL_SPAN);
  ctx.stroke();
  ticks(ctx, tx, ty, tr, 12, 1, 0.5, v => String(v), 28, 10);
  ctx.fillStyle = "#333";
  ctx.font = "bold 20px sans-serif";
  ctx.fillText("RPM ×1000", tx, ty - 45);
  // গিয়ার (নিচে ০ আর ১২-এর মাঝে)
  ctx.fillStyle = "#151515";
  ctx.fillRect(tx - 26, ty + 40, 52, 48);
  ctx.fillStyle = gear === 0 ? "#43d17a" : "#ffb300";
  ctx.font = "bold 38px sans-serif";
  ctx.fillText(gear === 0 ? "N" : String(gear), tx, ty + 66);
  needle(ctx, tx, ty, tr, rpmNeedle / 12);

  // নিচের বাতি ও চাবি
  const by = 440;
  lamp(ctx, 380, by, 24, "#ff9800", false, c => { // ইঞ্জিন বাতি (নিভে থাকে)
    ctx.fillStyle = c;
    ctx.fillRect(368, by - 8, 24, 16);
  });
  lamp(ctx, 450, by, 24, "#2e9e4f", gear === 0, c => {
    ctx.fillStyle = c;
    ctx.font = "bold 30px sans-serif";
    ctx.fillText("N", 450, by + 1);
  });
  // চাবির ছিদ্র
  ctx.fillStyle = "#b8bcc1";
  ctx.beginPath();
  ctx.arc(tx, by + 2, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2a2d31";
  ctx.beginPath();
  ctx.arc(tx, by + 2, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(tx, by + 2);
  ctx.rotate(-0.6);
  ctx.fillStyle = "#d9dde1";
  ctx.fillRect(-4, -18, 8, 36);
  ctx.restore();
  // হাই বিম (নিভে থাকে) ও দুই দিকের ইন্ডিকেটর (বাঁক নিলে জ্বলে-নেভে)
  lamp(ctx, fx, fy + 115, 22, "#1e63d6", false, c => {
    ctx.strokeStyle = c;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(fx - 4, fy + 115, 9, Math.PI * 0.5, Math.PI * 1.5, true);
    ctx.stroke();
  });
  const on = blink < 0.4;
  lamp(ctx, fx - 42, by, 24, "#43d17a", turn < 0 && on, c => arrow(ctx, fx - 42, by, -1, c));
  lamp(ctx, fx + 42, by, 24, "#43d17a", turn > 0 && on, c => arrow(ctx, fx + 42, by, 1, c));
}
