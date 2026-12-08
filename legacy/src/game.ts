// Test-name: বাইক রাইড-শেয়ার প্রোটোটাইপ (Babylon.js + TypeScript)
declare const BABYLON: any; // Babylon.js CDN থেকে আসে
type P = { x: number; z: number };

const BLOCK = 60, N = 6, HALF = (BLOCK * N) / 2, ROAD = 14;
const LIMIT = 60; // km/h
const lines = Array.from({ length: N + 1 }, (_, i) => -HALF + i * BLOCK);

const $ = (id: string) => document.getElementById(id)!;
const canvas = $("view") as HTMLCanvasElement;
const engine = new BABYLON.Engine(canvas, true);
const scene = new BABYLON.Scene(engine);
scene.clearColor = new BABYLON.Color4(0.62, 0.78, 0.92, 1);
scene.fogMode = BABYLON.Scene.FOGMODE_LINEAR;
scene.fogColor = new BABYLON.Color3(0.62, 0.78, 0.92);
scene.fogStart = 120; scene.fogEnd = 330;
new BABYLON.HemisphericLight("h", new BABYLON.Vector3(0.3, 1, 0.2), scene).intensity = 0.85;
const sun = new BABYLON.DirectionalLight("d", new BABYLON.Vector3(-0.5, -1, 0.4), scene);
sun.intensity = 0.5;

const mats: Record<string, any> = {};
function mat(hex: string) {
  if (!mats[hex]) {
    const m = new BABYLON.StandardMaterial(hex, scene);
    m.diffuseColor = BABYLON.Color3.FromHexString(hex);
    m.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05);
    mats[hex] = m;
  }
  return mats[hex];
}
function box(w: number, h: number, d: number, x: number, y: number, z: number, hex: string, parent?: any) {
  const b = BABYLON.MeshBuilder.CreateBox("b", { width: w, height: h, depth: d }, scene);
  b.position.set(x, y, z);
  b.material = mat(hex);
  if (parent) b.parent = parent;
  return b;
}

// ---------- শহর ----------
box(HALF * 2 + 80, 1, HALF * 2 + 80, 0, -0.55, 0, "#5d7f4b");
for (const l of lines) {
  box(ROAD, 0.1, HALF * 2 + ROAD, l, 0, 0, "#33363b");
  box(HALF * 2 + ROAD, 0.1, ROAD, 0, 0.005, l, "#33363b");
  for (let s = -HALF + 12; s < HALF; s += 8) {
    if (lines.some(k => Math.abs(k - s) < ROAD / 2 + 2)) continue;
    box(0.25, 0.02, 3, l, 0.07, s, "#e8e4c9");
    box(3, 0.02, 0.25, s, 0.07, l, "#e8e4c9");
  }
}
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const walls: { x: number; z: number; w: number; d: number }[] = [];
const colors = ["#c9b29b", "#a8b5c2", "#d6c3a1", "#b5654a", "#8f9e8b", "#cfcfcf"];
for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
  const cx = lines[i] + BLOCK / 2, cz = lines[j] + BLOCK / 2;
  box(BLOCK - ROAD, 0.3, BLOCK - ROAD, cx, 0.1, cz, "#9a9a94"); // ফুটপাত
  for (const ox of [-10, 10]) for (const oz of [-10, 10]) {
    const w = 12 + rnd() * 5, d = 12 + rnd() * 5, h = 7 + rnd() * 24;
    const x = cx + ox, z = cz + oz;
    box(w, h, d, x, h / 2, z, colors[Math.floor(rnd() * colors.length)]);
    for (let y = 3; y < h - 1; y += 3.5) box(w + 0.1, 1.2, d + 0.1, x, y, z, "#3d5566"); // জানালা
    walls.push({ x, z, w, d });
  }
}

// ---------- বিলবোর্ড (লেখা বদলাতে এই তালিকা বদলান) ----------
const ADS = ["Test-name Rides", "হেলমেট পরুন", "এখানে বিজ্ঞাপন দিন", "চা ঘর ☕", "ধীরে চালান"];
ADS.forEach((text, i) => {
  const x = lines[(i + 1) % N] + ROAD / 2 + 1.5, z = lines[(i * 2 + 1) % N] + BLOCK / 2;
  box(0.4, 7, 0.4, x, 3.5, z, "#555555");
  const tex = new BABYLON.DynamicTexture("ad" + i, { width: 512, height: 256 }, scene, true);
  tex.drawText(text, null, 148, "bold 48px sans-serif", "#ffffff", ["#b3261e", "#1b5e9c", "#2e7d32"][i % 3], true);
  const m = new BABYLON.StandardMaterial("adm" + i, scene);
  m.emissiveTexture = tex; m.disableLighting = true; m.backFaceCulling = false;
  const p = BABYLON.MeshBuilder.CreatePlane("adp" + i, { width: 9, height: 4.5, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
  p.position.set(x, 9, z); p.rotation.y = Math.PI / 2; p.material = m;
});

// ---------- ট্রাফিক সিগন্যাল ----------
const lampNS = new BABYLON.StandardMaterial("ns", scene), lampEW = new BABYLON.StandardMaterial("ew", scene);
for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) {
  const x = lines[i] + ROAD / 2, z = lines[j] + ROAD / 2;
  box(0.25, 4, 0.25, x, 2, z, "#222222");
  box(0.7, 0.7, 0.15, x, 4.4, z - 0.4, "#222222").material = lampNS;
  box(0.15, 0.7, 0.7, x - 0.4, 4.4, z, "#222222").material = lampEW;
}

// ---------- বাইক ও পুলিশ ----------
function bikeModel(hex: string) {
  const root = new BABYLON.TransformNode("bike", scene);
  box(0.5, 0.5, 1.7, 0, 0.8, 0, hex, root);
  box(0.25, 0.8, 0.8, 0, 0.4, 0.9, "#111111", root);
  box(0.25, 0.8, 0.8, 0, 0.4, -0.9, "#111111", root);
  box(1, 0.1, 0.1, 0, 1.35, 0.7, "#222222", root);
  box(0.6, 0.8, 0.4, 0, 1.5, 0, "#26466d", root);
  box(0.45, 0.45, 0.45, 0, 2.15, 0.05, "#f2c200", root);
  return root;
}
const bike = bikeModel("#c62828");
const police = bikeModel("#f5f5f5");
const siren = box(0.4, 0.25, 0.4, 0, 2.55, 0, "#1565c0", police);
police.setEnabled(false);
const pillion = box(0.55, 0.9, 0.4, 0, 1.5, -0.55, "#2e7d32", bike);
pillion.setEnabled(false);

const camera = new BABYLON.FreeCamera("cam", new BABYLON.Vector3(0, 6, -14), scene);

// ---------- যাত্রী ----------
const person = box(0.8, 1.8, 0.8, 0, 1, 0, "#ff9800");
const marker = BABYLON.MeshBuilder.CreateCylinder("m", { diameter: 5, height: 14, tessellation: 20 }, scene);
const markMat = new BABYLON.StandardMaterial("mm", scene);
markMat.emissiveColor = new BABYLON.Color3(1, 0.8, 0); markMat.alpha = 0.3; marker.material = markMat;

function roadPoint(from: P): P {
  for (;;) {
    const a = lines[Math.floor(Math.random() * lines.length)];
    const b = lines[Math.floor(Math.random() * N)] + BLOCK / 2;
    const p = Math.random() < 0.5 ? { x: a + 4, z: b } : { x: b, z: a + 4 };
    if (Math.hypot(p.x - from.x, p.z - from.z) > 90) return p;
  }
}

const me = { x: 4, z: -HALF + 30, a: 0, v: 0 };
const cop = { x: 0, z: 0 };
let money = 0, wanted = 0, riding = false, fare = 0, caughtTime = 0, calmTime = 0, speedTime = 0, clock = 0, msgTime = 0;
let target: P = roadPoint(me);

function say(t: string) { $("msg").textContent = t; msgTime = 3; }
function setTarget(p: P) {
  target = p;
  marker.position.set(p.x, 7, p.z);
  person.position.set(p.x + 1.5, 1, p.z);
  person.setEnabled(!riding);
}
function violate(reason: string) {
  if (wanted === 0) {
    // পুলিশ পেছন থেকে আসবে
    cop.x = me.x - Math.sin(me.a) * 45; cop.z = me.z - Math.cos(me.a) * 45;
    police.setEnabled(true);
  }
  wanted = Math.min(3, wanted + 1); calmTime = 0;
  say("নিয়ম ভঙ্গ: " + reason);
}
function endChase() { wanted = 0; caughtTime = 0; police.setEnabled(false); }

const keys: Record<string, boolean> = {};
addEventListener("keydown", e => { keys[e.code] = true; if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault(); });
addEventListener("keyup", e => (keys[e.code] = false));
addEventListener("blur", () => { for (const k in keys) keys[k] = false; });
addEventListener("resize", () => engine.resize());
document.querySelectorAll<HTMLElement>("[data-key]").forEach(el => {
  const k = el.dataset.key!;
  el.onpointerdown = () => (keys[k] = true);
  el.onpointerup = el.onpointerleave = el.onpointercancel = () => (keys[k] = false);
});

const blocked = (x: number, z: number) =>
  Math.abs(x) > HALF + 20 || Math.abs(z) > HALF + 20 ||
  walls.some(w => Math.abs(x - w.x) < w.w / 2 + 0.7 && Math.abs(z - w.z) < w.d / 2 + 0.7);

const nsGreen = () => clock % 16 < 8;

function update(dt: number) {
  clock += dt;
  lampNS.emissiveColor = BABYLON.Color3.FromHexString(nsGreen() ? "#00e676" : "#ff1744");
  lampEW.emissiveColor = BABYLON.Color3.FromHexString(nsGreen() ? "#ff1744" : "#00e676");

  const gas = keys.KeyW || keys.ArrowUp, brake = keys.KeyS || keys.ArrowDown;
  const turn = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  me.v += (gas ? 12 : 0) * dt - (brake ? 18 : 0) * dt - me.v * 0.4 * dt;
  if (keys.Space) me.v *= Math.max(0, 1 - 4 * dt);
  me.v = Math.max(-5, Math.min(27, me.v));
  me.a += turn * 2 * dt * Math.max(-1, Math.min(1, me.v / 6));

  const ox = me.x, oz = me.z;
  const nx = me.x + Math.sin(me.a) * me.v * dt, nz = me.z + Math.cos(me.a) * me.v * dt;
  if (blocked(nx, nz)) {
    if (Math.abs(me.v) > 8) violate("বিল্ডিং বা সীমানায় ধাক্কা");
    me.v *= -0.2;
  } else { me.x = nx; me.z = nz; }

  const kmh = Math.abs(me.v) * 3.6;
  speedTime = kmh > LIMIT ? speedTime + dt : 0;
  if (speedTime > 2) { violate("অতিরিক্ত গতি"); speedTime = -4; }

  // লাল বাতি: মোড়ে ঢোকার মুহূর্তে পরীক্ষা
  for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) {
    const cx = lines[i], cz = lines[j], h = ROAD / 2;
    const inside = (x: number, z: number) => Math.abs(x - cx) < h && Math.abs(z - cz) < h;
    if (inside(me.x, me.z) && !inside(ox, oz)) {
      const fromNS = Math.abs(oz - cz) >= h;
      if (fromNS !== nsGreen()) violate("লাল বাতি অমান্য");
    }
  }

  // পুলিশ ধাওয়া
  if (wanted > 0) {
    const dx = me.x - cop.x, dz = me.z - cop.z, dist = Math.hypot(dx, dz) || 1;
    const step = Math.min(dist, (13 + wanted * 3) * dt);
    const px = cop.x + (dx / dist) * step, pz = cop.z + (dz / dist) * step;
    if (!blocked(px, cop.z)) cop.x = px;
    if (!blocked(cop.x, pz)) cop.z = pz;
    police.position.set(cop.x, 0, cop.z);
    police.rotation.y = Math.atan2(dx, dz);
    siren.material = mat(Math.floor(clock * 6) % 2 ? "#1565c0" : "#d50000");
    caughtTime = dist < 4 && kmh < 15 ? caughtTime + dt : 0;
    calmTime = dist > 90 ? calmTime + dt : 0;
    if (caughtTime > 1.5) {
      const fine = wanted * 50;
      money -= fine; me.v = 0; endChase();
      say("পুলিশ ধরেছে! জরিমানা ৳" + fine);
    } else if (calmTime > 6) { endChase(); say("পুলিশের হাত থেকে বেঁচে গেছেন"); }
  }

  // যাত্রী তোলা ও নামানো
  const d = Math.hypot(target.x - me.x, target.z - me.z);
  if (d < 4 && kmh < 8) {
    if (!riding) {
      riding = true;
      const dest = roadPoint(me);
      fare = Math.round(30 + (Math.abs(dest.x - me.x) + Math.abs(dest.z - me.z)) * 0.4);
      setTarget(dest);
      say("যাত্রী উঠেছে। ভাড়া ৳" + fare);
    } else {
      riding = false; money += fare;
      say("পৌঁছে গেছেন! পেলেন ৳" + fare);
      setTarget(roadPoint(me));
    }
    pillion.setEnabled(riding);
  }

  bike.position.set(me.x, 0, me.z);
  bike.rotation.y = me.a;
  bike.rotation.z = -turn * Math.min(0.3, kmh / 150);
  const want = new BABYLON.Vector3(me.x - Math.sin(me.a) * 11, 6, me.z - Math.cos(me.a) * 11);
  camera.position = BABYLON.Vector3.Lerp(camera.position, want, Math.min(1, dt * 5));
  camera.setTarget(new BABYLON.Vector3(me.x, 1.5, me.z));

  // দিক নির্দেশক: বাইকের সাপেক্ষে গন্তব্য
  const rel = Math.atan2(target.x - me.x, target.z - me.z) - me.a;
  $("arrow").style.transform = `rotate(${rel}rad)`;
  $("hud").textContent =
    `গতি ${Math.round(kmh)} km/h (সীমা ${LIMIT}) | আয় ৳${money} | Wanted ${"★".repeat(wanted) || "নেই"} | ` +
    `${riding ? "গন্তব্য" : "যাত্রী"} ${Math.round(d)} m | FPS ${Math.round(engine.getFps())}`;
  if ((msgTime -= dt) <= 0) $("msg").textContent = "";
}

setTarget(target);
say("হলুদ আলোর কাছে গিয়ে থামুন, যাত্রী তুলুন");
engine.runRenderLoop(() => { update(Math.min(0.05, engine.getDeltaTime() / 1000)); scene.render(); });
