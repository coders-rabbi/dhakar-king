// কোডে আঁকা টেক্সচার (কোনো ছবি ফাইল লাগে না): পিচ আর ফুটপাতের টাইল, সাথে উঁচু-নিচু ভাবের (bump) ম্যাপ
// সব টেক্সচার জোড়া লাগানো যায় (tileable): কিনারার বাইরে যাওয়া দাগ উল্টো দিক থেকে ঢোকে
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { scene } from "./scene";

// একই বীজে একই টেক্সচার (প্রতিবার খেললে একই দেখায়)
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Ctx = CanvasRenderingContext2D;

// কিনারায় কাটা না পড়ে: আঁকাটা আশপাশের ৮ ঘরেও
function wrapped(size: number, draw: (dx: number, dy: number) => void) {
  for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) draw(dx, dy);
}

function blob(c: Ctx, size: number, x: number, y: number, r: number, rgba: string) {
  wrapped(size, (dx, dy) => {
    const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
    g.addColorStop(0, rgba);
    g.addColorStop(1, rgba.replace(/[\d.]+\)$/, "0)"));
    c.fillStyle = g;
    c.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
  });
}

// প্রতি পিক্সেলে দানা (নুড়ি-বালির মতো)
function grain(c: Ctx, size: number, rnd: () => number, amount: number, speck: number, tall = size) {
  const img = c.getImageData(0, 0, size, tall), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    let v = (rnd() + rnd() - 1) * amount;
    const r = rnd();
    if (r < speck) v += 22 + rnd() * 30; // হালকা নুড়ি
    else if (r < speck * 1.8) v -= 18 + rnd() * 20;
    d[i] += v;
    d[i + 1] += v;
    d[i + 2] += v;
  }
  c.putImageData(img, 0, 0);
}

// রঙের উজ্জ্বলতা থেকে উঁচু-নিচু (গাঢ় = নিচু), তার থেকে normal map
// size = চওড়া, tall = উঁচু (না দিলে চৌকো); invertY: ছবির ওপরের সারি টেক্সচারের ওপরে (দেয়ালের মতো খাড়া জিনিসে)
function bumpFrom(src: Ctx, size: number, name: string, strength: number, tall = size, invertY = false) {
  const h = src.getImageData(0, 0, size, tall).data;
  const height = (x: number, y: number) => {
    const i = (((y + tall) % tall) * size + ((x + size) % size)) * 4;
    return (h[i] + h[i + 1] + h[i + 2]) / 765;
  };
  const tex = new DynamicTexture(name, { width: size, height: tall }, scene, true);
  const c = tex.getContext() as Ctx;
  const img = c.createImageData(size, tall), d = img.data;
  for (let y = 0; y < tall; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (height(x - 1, y) - height(x + 1, y)) * strength, ny = (height(x, y - 1) - height(x, y + 1)) * strength;
      const len = Math.hypot(nx, ny, 1), i = (y * size + x) * 4;
      d[i] = (nx / len * 0.5 + 0.5) * 255;
      d[i + 1] = (ny / len * 0.5 + 0.5) * 255;
      d[i + 2] = (1 / len * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
  tex.update(invertY);
  return finish(tex);
}

function finish(tex: DynamicTexture) {
  tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = 8;
  return tex;
}

// ---------- পিচ ----------
// ১০২৪ পিক্সেল = ASPHALT_M মিটার; রং মাঝারি ধূসর, material-এর diffuseColor দিয়ে বড়/ছোট রাস্তার রং
export const ASPHALT_M = 16;
let asphaltTex: { color: DynamicTexture; bump: DynamicTexture } | undefined;
export function asphalt() {
  if (asphaltTex) return asphaltTex;
  const size = 1024, rnd = random(7);
  const color = new DynamicTexture("asphalt", { width: size, height: size }, scene, true);
  const c = color.getContext() as Ctx;
  c.fillStyle = "rgb(92,93,96)";
  c.fillRect(0, 0, size, size);
  // বড় দাগ: পুরনো-নতুন পিচ, ভেজা-শুকনো ছোপ
  for (let i = 0; i < 46; i++) {
    const dark = rnd() < 0.6;
    blob(c, size, rnd() * size, rnd() * size, 40 + rnd() * 190, dark ? `rgba(40,40,44,${0.1 + rnd() * 0.12})` : `rgba(150,148,142,${0.06 + rnd() * 0.08})`);
  }
  // মেরামতের তালি (চৌকো, একটু অন্য রং)
  for (let i = 0; i < 5; i++) {
    const w = 60 + rnd() * 160, hgt = 40 + rnd() * 120, x = rnd() * size, y = rnd() * size, shade = rnd() < 0.5 ? 70 : 108;
    wrapped(size, (dx, dy) => {
      c.fillStyle = `rgba(${shade},${shade},${shade + 3},0.55)`;
      c.fillRect(x + dx, y + dy, w, hgt);
      c.strokeStyle = "rgba(35,35,38,0.5)";
      c.lineWidth = 2;
      c.strokeRect(x + dx, y + dy, w, hgt);
    });
  }
  // ফাটল: এলোমেলো আঁকাবাঁকা সরু দাগ
  c.lineCap = "round";
  for (let i = 0; i < 16; i++) {
    let x = rnd() * size, y = rnd() * size, a = rnd() * Math.PI * 2;
    const pts: [number, number][] = [[x, y]];
    for (let k = 0, n = 8 + rnd() * 22; k < n; k++) {
      a += (rnd() - 0.5) * 1.1;
      x += Math.cos(a) * (6 + rnd() * 10);
      y += Math.sin(a) * (6 + rnd() * 10);
      pts.push([x, y]);
    }
    const width = 0.8 + rnd() * 1.6;
    wrapped(size, (dx, dy) => {
      c.strokeStyle = "rgba(25,25,28,0.7)";
      c.lineWidth = width;
      c.beginPath();
      pts.forEach(([px, py], k) => (k ? c.lineTo(px + dx, py + dy) : c.moveTo(px + dx, py + dy)));
      c.stroke();
    });
  }
  grain(c, size, rnd, 11, 0.035);
  color.update(false);
  asphaltTex = { color: finish(color), bump: bumpFrom(c, size, "asphaltBump", 2.2) };
  return asphaltTex;
}

// ---------- ফুটপাতের টাইল ----------
// ৫১২ পিক্সেল = PAVER_M মিটার, ৮×৮ টাইল (প্রতিটা ৫০ সেমি), মাঝে খাঁজ; কিছু টাইল দাগি, কিছু ভাঙা
export const PAVER_M = 4;
let paverTex: { color: DynamicTexture; bump: DynamicTexture } | undefined;
export function pavers() {
  if (paverTex) return paverTex;
  const size = 512, n = 8, cell = size / n, rnd = random(21);
  const color = new DynamicTexture("pavers", { width: size, height: size }, scene, true);
  const c = color.getContext() as Ctx;
  c.fillStyle = "rgb(70,68,64)"; // খাঁজ
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const r = rnd();
      let base = 158 + (rnd() - 0.5) * 22;
      if (r < 0.08) base -= 40; // ময়লা টাইল
      const red = (i + j) % 2 === 0 ? 8 : 0; // পালা করে একটু লালচে
      c.fillStyle = `rgb(${base + red},${base - 2},${base - 8 - red})`;
      c.fillRect(i * cell + 3, j * cell + 3, cell - 6, cell - 6);
      if (r > 0.95) {
        // ভাঙা কোণা
        c.fillStyle = "rgb(84,80,74)";
        c.beginPath();
        c.moveTo(i * cell + 3, j * cell + 3);
        c.lineTo(i * cell + 3 + cell * 0.45, j * cell + 3);
        c.lineTo(i * cell + 3, j * cell + 3 + cell * 0.35);
        c.fill();
      }
    }
  }
  for (let i = 0; i < 14; i++) blob(c, size, rnd() * size, rnd() * size, 20 + rnd() * 70, `rgba(60,55,48,${0.08 + rnd() * 0.12})`);
  grain(c, size, rnd, 9, 0.02);
  color.update(false);
  paverTex = { color: finish(color), bump: bumpFrom(c, size, "paversBump", 3) };
  return paverTex;
}

// ---------- বিল্ডিংয়ের দেয়াল (ঢাকার আবাসিক ধাঁচ) ----------
// ১০২৪×৫১২ = পাশাপাশি ৪টা ভাগ (BAY মিটার করে) × ২ তলা; প্রতি তলার নিচে ঢালাইয়ের দাগ (সেখানে শুধু দেয়াল, প্যারাপেটে ব্যবহার)।
// ভাগগুলো: গ্রিল দেওয়া জানালা ও ছাউনি, বারান্দা (রেলিং, শুকাতে দেওয়া কাপড়), দুই ছোট জানালা ও এসি, পাইপ ও ছোট জানালা।
// দেয়ালের রং প্রায় সাদা, material-এর diffuseColor দিয়ে বিল্ডিংয়ের রং
export const BAY = 3, FACADE_BAYS = 4, FACADE_FLOORS = 2;
export const SLAB_V = [0.004, 0.04] as const; // টেক্সচারের এই উচ্চতায় শুধু দেয়াল (প্যারাপেটের জন্য)
let facadeTex: { color: DynamicTexture; bump: DynamicTexture } | undefined;
export function facade() {
  if (facadeTex) return facadeTex;
  const W = 1024, H = 512, bw = W / FACADE_BAYS, fh = H / FACADE_FLOORS, rnd = random(33);
  const tex = new DynamicTexture("facade", { width: W, height: H }, scene, true);
  const c = tex.getContext() as Ctx;
  c.fillStyle = "rgb(224,221,213)";
  c.fillRect(0, 0, W, H);
  // প্লাস্টারের ছোপ
  for (let i = 0; i < 40; i++) {
    const x = rnd() * W, y = rnd() * H, r = 20 + rnd() * 90;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const dark = rnd() < 0.7;
    g.addColorStop(0, dark ? `rgba(120,112,98,${0.06 + rnd() * 0.1})` : "rgba(255,255,250,0.12)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const rect = (x: number, y: number, w: number, h: number, fill: string) => {
    c.fillStyle = fill;
    c.fillRect(x, y, w, h);
  };
  // জানালার নিচ থেকে বৃষ্টির কালচে দাগ
  const streak = (x: number, y: number, w: number) => {
    const g = c.createLinearGradient(0, y, 0, y + 70 + rnd() * 60);
    g.addColorStop(0, "rgba(70,64,54,0.28)");
    g.addColorStop(1, "rgba(70,64,54,0)");
    c.fillStyle = g;
    c.fillRect(x, y, w, 130);
  };
  const glass = (x: number, y: number, w: number, h: number, curtain: string | null) => {
    const g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, "rgb(78,92,104)");
    g.addColorStop(0.5, "rgb(34,42,52)");
    g.addColorStop(1, "rgb(56,66,78)");
    rect(x, y, w, h, g as unknown as string);
    if (curtain) rect(x + w * (rnd() < 0.5 ? 0 : 0.45), y, w * 0.55, h, curtain);
  };
  const grill = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    for (let gx = x + 6; gx < x + w - 2; gx += 13) c.fillRect(gx, y, 3, h);
    for (const gy of [y + h * 0.33, y + h * 0.66]) c.fillRect(x, gy, w, 3);
    c.strokeStyle = color;
    c.lineWidth = 3;
    c.strokeRect(x, y, w, h);
  };
  const frame = (x: number, y: number, w: number, h: number) => rect(x - 6, y - 6, w + 12, h + 12, "rgb(206,203,196)");
  const sunshade = (x: number, y: number, w: number) => {
    rect(x - 14, y - 18, w + 28, 9, "rgb(236,233,226)");
    const g = c.createLinearGradient(0, y - 9, 0, y + 10);
    g.addColorStop(0, "rgba(30,28,25,0.45)");
    g.addColorStop(1, "rgba(30,28,25,0)");
    c.fillStyle = g;
    c.fillRect(x - 14, y - 9, w + 28, 19);
  };
  const CURTAINS = ["rgba(190,60,60,0.55)", "rgba(220,190,90,0.5)", "rgba(90,130,170,0.5)", "rgba(235,235,225,0.5)", null, null];
  const GRILLS = ["rgb(70,78,72)", "rgb(40,90,70)", "rgb(150,150,150)", "rgb(110,60,40)"];
  for (let f = 0; f < FACADE_FLOORS; f++) {
    for (let b = 0; b < FACADE_BAYS; b++) {
      const x0 = b * bw, y0 = f * fh, floor = y0 + fh; // floor = এই তলার মেঝে (ছবিতে নিচ)
      const grillColor = GRILLS[(b + f * 2) % GRILLS.length];
      if (b === 0) {
        // বড় জানালা, গ্রিল, ওপরে ছাউনি
        const x = x0 + 62, y = floor - 186, w = 132, h = 104;
        frame(x, y, w, h);
        glass(x, y, w, h, CURTAINS[(f * 3 + 1) % CURTAINS.length]);
        grill(x, y, w, h, grillColor);
        sunshade(x, y, w);
        streak(x, y + h + 6, w);
      } else if (b === 1) {
        // বারান্দা: ভেতরে অন্ধকার, দরজা, রেলিং, কাপড়
        const x = x0 + 26, y = y0 + 34, w = 204, h = fh - 34 - 22;
        rect(x, y, w, h, "rgb(38,36,34)");
        rect(x + 120, y + 18, 54, h - 18, f ? "rgb(110,70,40)" : "rgb(90,96,100)");
        rect(x - 6, y - 10, w + 12, 10, "rgb(236,233,226)");
        const top = floor - 22 - 78;
        rect(x - 4, top, w + 8, 7, "rgb(210,208,200)");
        c.fillStyle = grillColor;
        for (let gx = x; gx < x + w; gx += 12) c.fillRect(gx, top, 3, 78);
        if (f === 0) {
          // রশিতে শুকাতে দেওয়া কাপড়
          rect(x + 8, y + 22, w - 16, 2, "rgb(30,30,30)");
          [["rgb(200,40,50)", 30], ["rgb(40,90,170)", 70], ["rgb(230,190,40)", 104], ["rgb(240,240,235)", 150]].forEach(([col, dx]) =>
            rect(x + (dx as number), y + 24, 26, 34 + rnd() * 16, col as string));
        }
        streak(x, floor - 22, w);
      } else if (b === 2) {
        // দুই ছোট জানালা, একটার নিচে এসির বাক্স
        for (const dx of [30, 152]) {
          const x = x0 + dx, y = floor - 178, w = 74, h = 92;
          frame(x, y, w, h);
          glass(x, y, w, h, CURTAINS[(b + dx + f) % CURTAINS.length]);
          grill(x, y, w, h, grillColor);
          sunshade(x, y, w);
          streak(x, y + h + 6, w);
        }
        const ax = x0 + (f ? 36 : 158), ay = floor - 70;
        rect(ax, ay, 66, 40, "rgb(214,214,210)");
        c.fillStyle = "rgb(60,62,64)";
        c.beginPath();
        c.arc(ax + 22, ay + 20, 14, 0, Math.PI * 2);
        c.fill();
        rect(ax + 42, ay + 8, 18, 3, "rgb(150,150,150)");
        rect(ax + 42, ay + 16, 18, 3, "rgb(150,150,150)");
        streak(ax, ay + 40, 66);
      } else {
        // পাইপ আর বাথরুমের ছোট জানালা
        rect(x0 + 36, y0, 9, fh, "rgb(90,92,94)");
        rect(x0 + 34, y0 + 40, 13, 6, "rgb(70,72,74)");
        const x = x0 + 110, y = floor - 196, w = 56, h = 44;
        frame(x, y, w, h);
        glass(x, y, w, h, null);
        c.fillStyle = "rgb(200,200,195)";
        for (let k = 1; k < 5; k++) c.fillRect(x, y + k * 9, w, 3); // খড়খড়ি
        streak(x0 + 30, y0 + 120, 24);
        streak(x, y + h + 6, w);
      }
      // ঢালাই (প্রতি তলার মেঝে): একটু বেরিয়ে থাকা দাগ, তার নিচে ছায়া
      rect(x0, floor - 22, bw, 22, "rgb(212,209,201)");
      rect(x0, floor - 22, bw, 2, "rgb(240,238,232)");
    }
  }
  grain(c, W, rnd, 7, 0.01, H);
  tex.update(true);
  facadeTex = { color: finish(tex), bump: bumpFrom(c, W, "facadeBump", 2.5, H, true) };
  return facadeTex;
}

// ---------- উঁচু অফিস ভবনের কাচ ----------
// ৫১২×৫১২ = ২ ভাগ (TOWER_BAY মি) × ২ তলা; নীলচে কাচ, ধাতব ফ্রেম, তলার মাঝে সাদা পাত
export const TOWER_BAY = 3;
let towerTex: { color: DynamicTexture; bump: DynamicTexture } | undefined;
export function towerGlass() {
  if (towerTex) return towerTex;
  const size = 512, half = size / 2, rnd = random(57);
  const tex = new DynamicTexture("towerGlass", { width: size, height: size }, scene, true);
  const c = tex.getContext() as Ctx;
  for (let f = 0; f < 2; f++) {
    for (let b = 0; b < 2; b++) {
      for (let k = 0; k < 2; k++) {
        const x = b * half + k * (half / 2), y = f * half;
        const g = c.createLinearGradient(x, y, x + half / 2, y + half);
        const lift = rnd() * 30;
        g.addColorStop(0, `rgb(${120 + lift},${150 + lift},${170 + lift})`);
        g.addColorStop(0.6, "rgb(52,74,92)");
        g.addColorStop(1, "rgb(80,104,122)");
        c.fillStyle = g;
        c.fillRect(x, y, half / 2, half);
      }
      c.fillStyle = "rgb(196,200,204)";
      c.fillRect(b * half, f * half + half - 52, half, 52); // তলার মাঝের পাত
    }
  }
  c.fillStyle = "rgb(60,66,72)";
  for (let x = 0; x < size; x += half / 2) c.fillRect(x, 0, 5, size);
  for (let y = 0; y < size; y += half) c.fillRect(0, y + half - 54, size, 4);
  grain(c, size, rnd, 4, 0.004);
  tex.update(true);
  towerTex = { color: finish(tex), bump: bumpFrom(c, size, "towerBump", 1.5, size, true) };
  return towerTex;
}

// ---------- ছাদের ঢালাই ----------
export const ROOF_M = 8;
let roofTex: DynamicTexture | undefined;
export function roofConcrete() {
  if (roofTex) return roofTex;
  const size = 512, rnd = random(71);
  const tex = new DynamicTexture("roof", { width: size, height: size }, scene, true);
  const c = tex.getContext() as Ctx;
  c.fillStyle = "rgb(168,165,158)";
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < 30; i++) blob(c, size, rnd() * size, rnd() * size, 20 + rnd() * 120, `rgba(70,66,60,${0.08 + rnd() * 0.14})`);
  grain(c, size, rnd, 10, 0.02);
  tex.update(false);
  roofTex = finish(tex);
  return roofTex;
}

// ---------- নিচতলার দোকান: শাটার ও খোলা দোকান ----------
// ১০২৪×২৫৬ = পাশাপাশি ৪ ঘর (প্রতিটা SHOP_W মি চওড়া × SHOP_H মি উঁচু): বন্ধ ধূসর শাটার, আধখোলা, খোলা দোকান, নীল রং করা শাটার
export const SHOP_W = 3, SHOP_H = 2.7, SHOP_CELLS = 4;
let shopTex: DynamicTexture | undefined;
export function shopFronts() {
  if (shopTex) return shopTex;
  const W = 1024, H = 256, cw = W / SHOP_CELLS, rnd = random(83);
  const tex = new DynamicTexture("shopFronts", { width: W, height: H }, scene, true);
  const c = tex.getContext() as Ctx;
  const shutter = (x: number, top: number, bottom: number, base: number[]) => {
    for (let y = top; y < bottom; y += 6) {
      const k = y % 12 < 6 ? 1 : 0.82;
      c.fillStyle = `rgb(${base.map(v => Math.round(v * k)).join(",")})`;
      c.fillRect(x + 10, y, cw - 20, 6);
    }
    c.fillStyle = "rgba(60,40,25,0.25)"; // মরচে
    for (let i = 0; i < 6; i++) c.fillRect(x + 10 + rnd() * (cw - 40), bottom - 20 - rnd() * 60, 10 + rnd() * 20, 20 + rnd() * 40);
    c.fillStyle = "rgb(70,72,75)";
    c.fillRect(x + 10, bottom - 8, cw - 20, 8); // নিচের পাত
    c.fillRect(x + cw / 2 - 12, bottom - 14, 24, 6); // তালার কড়া
  };
  const goods = (x: number, top: number, bottom: number) => {
    c.fillStyle = "rgb(24,22,20)";
    c.fillRect(x + 10, top, cw - 20, bottom - top);
    const colors = ["#d94b3d", "#f2c94c", "#2f80ed", "#27ae60", "#f2994a", "#eeeeee", "#9b51e0"];
    for (let y = top + 18; y < bottom - 30; y += 34) {
      c.fillStyle = "rgb(90,70,50)";
      c.fillRect(x + 14, y + 22, cw - 28, 4); // তাক
      for (let gx = x + 16; gx < x + cw - 26; gx += 9 + rnd() * 8) {
        c.fillStyle = colors[Math.floor(rnd() * colors.length)];
        const h = 8 + rnd() * 14;
        c.fillRect(gx, y + 22 - h, 6 + rnd() * 5, h);
      }
    }
    c.fillStyle = "rgb(150,120,80)";
    c.fillRect(x + 20, bottom - 42, cw - 40, 42); // সামনের টেবিল/কাউন্টার
    c.fillStyle = "rgb(110,85,55)";
    c.fillRect(x + 20, bottom - 42, cw - 40, 5);
  };
  // পাশের দেয়ালের খুঁটি (প্রতি ঘরের দুই কিনারা)
  c.fillStyle = "rgb(150,146,138)";
  c.fillRect(0, 0, W, H);
  shutter(0, 6, H, [168, 170, 172]);
  goods(cw, 6, H);
  shutter(cw, 6, 120, [160, 162, 165]);
  goods(cw * 2, 6, H);
  shutter(cw * 3, 6, H, [52, 96, 150]);
  for (let k = 0; k < SHOP_CELLS; k++) {
    c.fillStyle = "rgb(120,116,108)";
    c.fillRect(k * cw, 0, 10, H);
    c.fillRect(k * cw + cw - 10, 0, 10, H);
    c.fillRect(k * cw, 0, cw, 6);
  }
  grain(c, W, rnd, 6, 0.005, H);
  tex.update(true);
  shopTex = finish(tex);
  return shopTex;
}

// ---------- দোকানের সাইনবোর্ড (সাধারণ বানানো নাম, কোনো ব্র্যান্ড বা লোগো নয়) ----------
// ১০২৪×১০২৪ = ২ কলাম × ১২ সারি; প্রতিটা বোর্ড ৫১২×৮৫ (প্রায় ৬:১)
export const SIGN_COLS = 2, SIGN_ROWS = 12;
const SIGN_NAMES = [
  "মায়ের দোয়া স্টোর", "নিউ টেলিকম সেন্টার", "জনতা ফার্মেসি", "ঢাকা হোটেল ও রেস্টুরেন্ট", "আল-আমিন জেনারেল স্টোর", "রূপসা টেইলার্স",
  "সততা হার্ডওয়্যার", "স্টাইল হেয়ার কাটিং", "মোবাইল সার্ভিসিং সেন্টার", "ফটোকপি ও কম্পিউটার", "বিসমিল্লাহ চা স্টল", "জ্ঞানের আলো লাইব্রেরি",
  "সোনালী ইলেকট্রনিক্স", "ভাই ভাই ট্রেডার্স", "নিউ মডেল কনফেকশনারি", "ফ্রেশ ফলের দোকান", "বাটা জুতা ঘর", "রঙিন বস্ত্রালয়",
  "পপুলার মেডিকেল হল", "মা মনি ভ্যারাইটিজ", "আদর্শ মুদি দোকান", "নিউ মার্কেট গার্মেন্টস", "সবুজ বাংলা ডেকোরেটর", "কুটুমবাড়ি মিষ্টান্ন ভাণ্ডার",
];
const SIGN_STYLES: [string, string][] = [
  ["#1f7a3d", "#ffffff"], ["#c62828", "#fff3c4"], ["#0d47a1", "#ffffff"], ["#f9c80e", "#b71c1c"], ["#ffffff", "#1a237e"], ["#6a1b9a", "#ffeb3b"],
  ["#00796b", "#ffffff"], ["#212121", "#ffd54f"],
];
let signTex: DynamicTexture | undefined;
export function shopSigns() {
  if (signTex) return signTex;
  const W = 1024, cw = W / SIGN_COLS, ch = Math.floor(W / SIGN_ROWS);
  const tex = new DynamicTexture("shopSigns", { width: W, height: W }, scene, true);
  const c = tex.getContext() as Ctx;
  SIGN_NAMES.forEach((name, i) => {
    const x = (i % SIGN_COLS) * cw, y = Math.floor(i / SIGN_COLS) * ch;
    const [bg, fg] = SIGN_STYLES[(i * 5) % SIGN_STYLES.length];
    c.fillStyle = bg;
    c.fillRect(x, y, cw, ch);
    c.fillStyle = fg;
    c.fillRect(x, y + 4, cw, 3);
    c.fillRect(x, y + ch - 7, cw, 3);
    let size = 50;
    do c.font = `bold ${size--}px sans-serif`;
    while (c.measureText(name).width > cw - 40 && size > 20);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(name, x + cw / 2, y + ch / 2 + 2);
    // পুরনো বোর্ডের দাগ
    const g = c.createLinearGradient(0, y, 0, y + ch);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(40,30,20,0.25)");
    c.fillStyle = g;
    c.fillRect(x, y, cw, ch);
  });
  tex.update(true);
  signTex = finish(tex);
  return signTex;
}
export const SIGN_COUNT = SIGN_NAMES.length;

// ---------- গাছের পাতা ----------
// ৫১২×৫১২ স্বচ্ছ পটে হাজারো ছোট পাতা (নানা আকার, হালকা-গাঢ়), মাঝে মাঝে ফাঁক; কিনারায় মোড়ানো যাতে জোড়া না দেখায়
// রং প্রায় সাদাটে সবুজ: material-এর diffuseColor (leafDark/leaf/leafLight) দিয়ে আসল রং
let leafTex: DynamicTexture | undefined;
export function leaves() {
  if (leafTex) return leafTex;
  const size = 512, rnd = random(97);
  const tex = new DynamicTexture("leaves", { width: size, height: size }, scene, true);
  const c = tex.getContext() as Ctx;
  c.clearRect(0, 0, size, size);
  // ফাঁকা জায়গা (আকাশ দেখা যায়) কয়েকটা গোল এলাকায়
  const holes = Array.from({ length: 24 }, () => [rnd() * size, rnd() * size, 14 + rnd() * 26]);
  const inHole = (x: number, y: number) => holes.some(([hx, hy, r]) => {
    const dx = Math.min(Math.abs(x - hx), size - Math.abs(x - hx)), dy = Math.min(Math.abs(y - hy), size - Math.abs(y - hy));
    return dx * dx + dy * dy < r * r;
  });
  const leaf = (x: number, y: number, len: number, a: number, shade: number) => {
    const g = Math.round(200 + shade * 55), r = Math.round(g * (0.8 + rnd() * 0.12)), b = Math.round(g * (0.62 + rnd() * 0.1));
    c.fillStyle = `rgb(${r},${g},${b})`;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      if (x + ox < -20 || x + ox > size + 20 || y + oy < -20 || y + oy > size + 20) continue;
      c.save();
      c.translate(x + ox, y + oy);
      c.rotate(a);
      c.beginPath();
      c.ellipse(0, 0, len, len * 0.42, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  };
  for (let i = 0; i < 4200; i++) {
    const x = rnd() * size, y = rnd() * size;
    if (inHole(x, y) && rnd() < 0.9) continue;
    leaf(x, y, 5 + rnd() * 5, rnd() * Math.PI, rnd() * rnd()); // বেশিরভাগ একটু গাঢ়, কিছু উজ্জ্বল
  }
  // সরু ডাল
  c.strokeStyle = "rgba(90,75,60,0.9)";
  c.lineWidth = 1.5;
  for (let i = 0; i < 14; i++) {
    const x = rnd() * size, y = rnd() * size, a = rnd() * Math.PI * 2;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(a) * 30, y + Math.sin(a) * 30);
    c.stroke();
  }
  tex.update(false);
  tex.hasAlpha = true;
  leafTex = finish(tex);
  leafTex.uScale = leafTex.vScale = 2;
  return leafTex;
}

// ---------- নারকেলের পাতা ----------
// ২৫৬×১২৮: u = শিরা বরাবর (এক ঘরে ৩টা পাতা), v = শিরা থেকে কিনারা; পাতার মাঝে ফাঁক
let frondTex: DynamicTexture | undefined;
export function fronds() {
  if (frondTex) return frondTex;
  const W = 256, H = 128, rnd = random(41);
  const tex = new DynamicTexture("fronds", { width: W, height: H }, scene, true);
  const c = tex.getContext() as Ctx;
  c.clearRect(0, 0, W, H);
  c.fillStyle = "rgb(214,224,170)";
  c.fillRect(0, 0, W, 8); // মাঝের শিরা
  for (let k = -1; k < 4; k++) {
    const x0 = k * (W / 3) + rnd() * 8, slant = W * 0.55;
    const g = 205 + Math.round(rnd() * 40);
    c.fillStyle = `rgb(${Math.round(g * 0.85)},${g},${Math.round(g * 0.62)})`;
    c.beginPath();
    c.moveTo(x0, 4);
    c.quadraticCurveTo(x0 + slant * 0.45, H * 0.45, x0 + slant, H);
    c.lineTo(x0 + slant - 6, H);
    c.quadraticCurveTo(x0 + slant * 0.45 - 22, H * 0.5, x0 - 26, 4);
    c.closePath();
    for (const ox of [-W, 0, W]) {
      c.save();
      c.translate(ox, 0);
      c.fill();
      c.restore();
    }
  }
  tex.update(false);
  tex.hasAlpha = true;
  frondTex = finish(tex);
  return frondTex;
}

// ---------- মেট্রো ভায়াডাক্ট ও স্টেশন (metro.ts) ----------
// ছোট টেক্সচার; কত মিটার জুড়ে একবার বসে সেটা (wide, tall), UV মিটারে (solid.ts)
function metroTex(name: string, w: number, h: number, wide: number, tall: number, draw: (c: Ctx, rnd: () => number) => void) {
  const tex = new DynamicTexture(name, { width: w, height: h }, scene, true);
  const c = tex.getContext() as Ctx;
  draw(c, random(w + h + name.length));
  tex.update();
  tex.uScale = 1 / wide;
  tex.vScale = 1 / tall;
  return finish(tex);
}
// ঢালাইয়ের ভায়াডাক্ট: প্রতি ৩ মি-তে প্যানেলের জোড়া, বৃষ্টির হালকা দাগ
export const metroPanel = () => metroTex("metroPanel", 256, 256, 3, 2.4, (c, rnd) => {
  c.fillStyle = "#e9e6df";
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 34; i++) {
    c.fillStyle = `rgba(90, 84, 72, ${0.03 + rnd() * 0.07})`;
    c.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 5, 30 + rnd() * 150);
  }
  grain(c, 256, rnd, 9, 0.01);
  c.fillStyle = "rgba(60, 56, 48, 0.55)";
  c.fillRect(0, 0, 3, 256);
});
// রেলের নিচের ঢালাই ও স্লিপার: ০.৬৫ মি পরপর
export const trackBed = () => metroTex("metroTrack", 64, 64, 0.65, 2.2, (c, rnd) => {
  c.fillStyle = "#8b867c";
  c.fillRect(0, 0, 64, 64);
  grain(c, 64, rnd, 20, 0.03);
  c.fillStyle = "#55514b";
  c.fillRect(0, 0, 26, 64);
});
// স্টেশনের লাল-খয়েরি ইট: ১ টেক্সচার = ২ মি × ০.৬ মি
export const stationBrick = () => metroTex("stationBrick", 256, 128, 2, 0.6, c => {
  c.fillStyle = "#c9b9a6";
  c.fillRect(0, 0, 256, 128);
  for (let row = 0; row < 8; row++) for (let col = -1; col < 5; col++) {
    const shade = 150 + ((row * 7 + col * 13 + 20) % 5) * 8;
    c.fillStyle = `rgb(${shade + 8}, ${Math.round(shade * 0.5)}, ${Math.round(shade * 0.33)})`;
    c.fillRect(col * 64 + (row % 2) * 32 + 1, row * 16 + 1, 62, 14);
  }
});
// সবুজ ঢেউটিন: লাইন বরাবর ০.৪ মি পরপর ঢেউ
export const roofSheet = () => metroTex("metroRoofSheet", 64, 4, 0.4, 1, c => {
  for (let x = 0; x < 64; x++) {
    const k = 0.82 + 0.18 * Math.cos((x / 64) * Math.PI * 2);
    c.fillStyle = `rgb(${Math.round(46 * k)}, ${Math.round(158 * k)}, ${Math.round(104 * k)})`;
    c.fillRect(x, 0, 1, 4);
  }
});
