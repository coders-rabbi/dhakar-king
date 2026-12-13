// যাত্রী: পুরো ঢাকা জুড়ে রাস্তার ধারে অনেক যাত্রী দাঁড়িয়ে থাকে
// কোনো যাত্রী ৫০০ মি-এর মধ্যে এলে ফোনে রাইডের অনুরোধ আসে: Y = গ্রহণ, N = বাতিল (না ধরলে নিজে কেটে যায়)
// গ্রহণ করলে সেই যাত্রীর কাছে গিয়ে থামলে ওঠে; গন্তব্যে থামলে যাত্রী জিজ্ঞেস করে ভাড়া কোন মাধ্যমে নেবেন
// (১ = বিকাশ, ২ = নগদ, ৩ = উপায়; বোতামে লোগো public/pay/)। সেটিংসে রাইড শেয়ার বন্ধ থাকলে অনুরোধ আসে না
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { P } from "./config";
import { inBounds, onRoad, roadPoint, roads, streetName, type Road } from "./map";
import { scene } from "./scene";
import { model } from "./assets";
import { say } from "./hud";
import { me, showPillion } from "./player";
import { ding, ring } from "./sound";
import { ridesOn } from "./settings";
import { $ } from "./dom";

const COUNT = 1500; // পুরো ম্যাপে একসাথে এতজন যাত্রী অপেক্ষায়
const NOTIFY = 500; // m: এর মধ্যে এলে ফোনে অনুরোধ
const SHOW = 150; // m: এর মধ্যের যাত্রীদের মানুষ আঁকা হয়
const MODELS = 8; // একসাথে সর্বোচ্চ এতজন আঁকা
const ASK = 15; // s: অনুরোধ এতক্ষণ ফোনে থাকে
const LONELY = 12; // s: এতক্ষণ কাছে কেউ না থাকলে কাছে একজন যাত্রী আসে
const NAMES = ["রহিম", "করিম", "সুমাইয়া", "তানভীর", "নাসরিন", "ফাহিম", "রুমানা", "সাকিব", "মিতু", "জাহিদ", "শিমুল", "আরিফ", "নুসরাত", "হাসান"];

type Spot = { stop: P; curb: P };
type Rider = Spot & { declined: boolean };
type Trip = { rider: Rider; dest: Spot; fare: number; name: string; from: string | null; to: string | null; rating: string };

// ---------- পুরো ম্যাপে যাত্রী ছড়ানো (লম্বা রাস্তায় বেশি) ----------
const usable = roads.filter(r => r.connected && r.kind !== "footway" && r.kind !== "path" && r.kind !== "pedestrian");
const sums = new Float64Array(usable.length);
usable.reduce((s, r, i) => (sums[i] = s + r.len), 0);
const total = sums[sums.length - 1];

function pick(): Road {
  const at = Math.random() * total;
  let lo = 0, hi = sums.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sums[mid] < at) lo = mid + 1;
    else hi = mid;
  }
  return usable[lo];
}
// খেলোয়াড় থেকে অন্তত away মি দূরে কোথাও
function anywhere(away: number): Spot {
  for (let tries = 0; ; tries++) {
    const r = pick(), t = Math.random(), stop = onRoad(r, t, r.w / 4);
    if (!inBounds(stop, 10) && tries < 50) continue;
    if (Math.hypot(stop.x - me.x, stop.z - me.z) < away && tries < 50) continue;
    return { stop, curb: onRoad(r, t, r.w / 4 + 1.5) };
  }
}
const riders: Rider[] = Array.from({ length: COUNT }, () => ({ ...anywhere(0), declined: false }));
const dist = (a: P) => Math.hypot(a.x - me.x, a.z - me.z);
// কাউকে সরিয়ে দূরে নতুন যাত্রী (গাড়ি পেয়ে চলে গেছে, অন্য কেউ ডাকছে)
function respawn(r: Rider, at: Spot = anywhere(700)) {
  Object.assign(r, at, { declined: false });
}

// ---------- রাস্তার ধারে দাঁড়ানো মানুষ (কাছের কয়েকজন) ----------
const people: TransformNode[] = Array.from({ length: MODELS }, () => {
  const m = model("person");
  m.setEnabled(false);
  return m;
});
function placePeople() {
  const near = riders.filter(r => dist(r.curb) < SHOW).sort((a, b) => dist(a.curb) - dist(b.curb));
  people.forEach((m, i) => {
    const r = near[i];
    m.setEnabled(!!r);
    if (!r) return;
    m.position.set(r.curb.x, 0, r.curb.z);
    m.rotation.y = Math.atan2(r.stop.x - r.curb.x, r.stop.z - r.curb.z); // রাস্তার দিকে মুখ
  });
}

// ---------- ওঠা/নামার জায়গার আলো ----------
const marker = CreateCylinder("m", { diameter: 5, height: 14, tessellation: 20 }, scene);
const markMat = new StandardMaterial("mm", scene);
markMat.alpha = 0.3;
marker.material = markMat;
marker.setEnabled(false);

// ---------- অবস্থা ----------
type Phase = "idle" | "asking" | "pickup" | "riding" | "paying";
let phase: Phase = "idle";
let trip: Trip | null = null;
let wait = 2, askLeft = 0, lonely = 0, scan = 0, paid = 0;
export let riding = false;
export let target: P | null = null; // যেখানে যেতে হবে (যাত্রী বা গন্তব্য); অনুরোধ না নেওয়া পর্যন্ত নেই
export let targetName: string | null = null; // গন্তব্যের রাস্তার নাম

function aim(p: P | null, green = false) {
  target = p;
  marker.setEnabled(!!p);
  if (!p) return;
  marker.position.set(p.x, 7, p.z);
  // যাত্রী তোলার জায়গা হলুদ, নামানোর জায়গা সবুজ (ম্যাপের রঙের সাথে মিল)
  markMat.emissiveColor = green ? new Color3(0, 0.9, 0.45) : new Color3(1, 0.8, 0);
}

// ---------- ফোন ----------
const phone = $("phone");
const bn = (n: number | string) => String(n).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[+d]);
const meters = (m: number) => (m >= 1000 ? bn((m / 1000).toFixed(1)) + " কিমি" : bn(Math.round(m / 10) * 10) + " মি");

function showPhone(t: Trip) {
  $("phName").textContent = t.name;
  $("phRating").textContent = "★ " + t.rating;
  $("phFrom").textContent = t.from ?? "রাস্তার ধারে";
  $("phTo").textContent = t.to ?? "ম্যাপে সবুজ বিন্দু";
  $("phFare").textContent = bn(t.fare);
  $("phTrip").textContent = meters(Math.hypot(t.dest.stop.x - t.rider.stop.x, t.dest.stop.z - t.rider.stop.z));
  phone.hidden = false;
  requestAnimationFrame(() => phone.classList.add("up")); // পকেট থেকে বের করার মতো নিচ থেকে ওঠে
}
function hidePhone() {
  phone.classList.remove("up");
  setTimeout(() => phase !== "asking" && (phone.hidden = true), 300);
}

function ask(r: Rider) {
  const dest = roadPoint(r.stop);
  const fare = Math.round(30 + (Math.abs(dest.stop.x - r.stop.x) + Math.abs(dest.stop.z - r.stop.z)) * 0.4);
  trip = {
    rider: r, dest, fare,
    name: NAMES[Math.floor(Math.random() * NAMES.length)],
    from: streetName(r.stop), to: streetName(dest.stop),
    rating: (4.3 + Math.random() * 0.7).toFixed(1),
  };
  phase = "asking";
  askLeft = ASK;
  showPhone(trip);
  ring();
}

function accept() {
  if (phase !== "asking" || !trip) return;
  phase = "pickup";
  hidePhone();
  aim(trip.rider.stop);
  targetName = null;
  say(`অনুরোধ গ্রহণ করেছেন · ${trip.name}-এর কাছে যান (হলুদ আলো)`, 4);
}
function reject(timeout = false) {
  if (phase !== "asking" || !trip) return;
  trip.rider.declined = true; // এই যাত্রী আর ডাকবে না
  trip = null;
  phase = "idle";
  wait = 5;
  hidePhone();
  say(timeout ? "অনুরোধের সময় শেষ" : "অনুরোধ বাতিল করেছেন");
}

// অনুরোধ এলেও রাইড শেয়ার বন্ধ করলে: চুপচাপ সরে যায় (যাত্রী বাতিল হিসেবে ধরা হয় না)
function dismiss() {
  trip = null;
  phase = "idle";
  wait = 1;
  hidePhone();
}

// ---------- ভাড়া: কোন মাধ্যমে ----------
const METHODS = ["বিকাশ", "নগদ", "উপায়"];
const payBox = $("pay");
function askPayment(t: Trip) {
  phase = "paying";
  $("payName").textContent = t.name;
  $("payText").textContent = `ভাই, ভাড়া ৳${bn(t.fare)}। কোন মাধ্যমে নেবেন?`;
  payBox.hidden = false;
  say("পৌঁছে গেছেন! যাত্রী জিজ্ঞেস করছে ভাড়া কোন মাধ্যমে নেবেন (১ / ২ / ৩)", 4);
}
function pay(method: string) {
  if (phase !== "paying" || !trip) return;
  paid += trip.fare;
  say(`৳${bn(trip.fare)} ${method}-এ পেলেন · ধন্যবাদ!`, 4);
  ding();
  payBox.hidden = true;
  phase = "idle";
  riding = false;
  trip = null;
  targetName = null;
  wait = 4;
  aim(null);
  showPillion(false);
}
payBox.querySelectorAll<HTMLButtonElement>("[data-pay]").forEach(b => {
  b.addEventListener("click", () => pay(b.dataset.pay!));
  b.addEventListener("pointerup", () => b.blur());
});

addEventListener("keydown", e => {
  if (e.repeat) return;
  if (phase === "asking") {
    if (e.code === "KeyY") accept();
    else if (e.code === "KeyN") reject();
  } else if (phase === "paying") {
    const i = ["Digit1", "Digit2", "Digit3"].indexOf(e.code.replace("Numpad", "Digit"));
    if (i >= 0) pay(METHODS[i]);
  }
});
$("phYes").addEventListener("click", accept);
$("phNo").addEventListener("click", reject.bind(null, false));

// ---------- প্রতি ফ্রেমে ----------
// distance = যেখানে যেতে হবে সেখানকার দূরত্ব (কোথাও যাওয়ার না থাকলে -1); earned = পাওয়া ভাড়া
// onBike = false হলে (হেঁটে চলছে) যাত্রী তোলা বা নামানো হয় না
export function updatePassenger(dt: number, kmh: number, onBike = true) {
  let earned = paid; // বেছে নেওয়ার পর পাওয়া ভাড়া (কী বা ক্লিক থেকে)
  paid = 0;
  if ((scan -= dt) <= 0) {
    scan = 0.25;
    // অনেক দূরের বাতিল করা যাত্রী অন্য কোথাও নতুন যাত্রী হয়ে যায়
    for (const r of riders) if (r.declined && dist(r.stop) > 800) respawn(r);
    placePeople();
  }

  if (phase === "idle") {
    const intro = !$("intro").hidden;
    if ((wait -= dt) <= 0 && !intro && ridesOn()) {
      wait = 0.5;
      let best: Rider | null = null;
      for (const r of riders) if (!r.declined && dist(r.stop) < NOTIFY && (!best || dist(r.stop) < dist(best.stop))) best = r;
      if (best) {
        lonely = 0;
        ask(best);
      } else if ((lonely += 0.5) >= LONELY) {
        // অনেকক্ষণ কেউ নেই: কাছের কোনো রাস্তায় একজন যাত্রী আসে
        lonely = 0;
        respawn(riders[Math.floor(Math.random() * riders.length)], roadPoint(me));
      }
    }
  } else if (phase === "asking" && trip) {
    if (!ridesOn()) dismiss();
    else if ((askLeft -= dt) <= 0) reject(true);
    else ($("phTime") as HTMLElement).style.width = `${(askLeft / ASK) * 100}%`;
  } else if (target && trip && phase !== "paying") {
    const distance = dist(target);
    if (onBike && distance < 4 && kmh < 8) {
      if (phase === "pickup") {
        phase = "riding";
        riding = true;
        respawn(trip.rider); // ফুটপাত থেকে বাইকে উঠে গেল; তালিকায় তার জায়গায় দূরে নতুন যাত্রী
        aim(trip.dest.stop, true);
        targetName = trip.to;
        placePeople();
        say(`${trip.name} উঠেছে · গন্তব্য ${targetName ?? "ম্যাপে সবুজ বিন্দু"} · ভাড়া ৳${bn(trip.fare)}`, 5);
        showPillion(true);
      } else askPayment(trip);
    }
  }
  return { distance: target ? dist(target) : -1, earned, waiting: phase === "idle" || phase === "asking" };
}

// মিনি/বড় ম্যাপের জন্য কাছের অপেক্ষমাণ যাত্রী
export const ridersNear = (within: number) => !ridesOn() ? [] : riders.filter(r => !r.declined && dist(r.stop) < within).map(r => r.stop);
