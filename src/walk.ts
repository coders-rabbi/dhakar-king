// বাইক থেকে নেমে হাঁটা: F = নামা (বাইক থামা থাকলে) / ওঠা (বাইকের কাছে গিয়ে)
// হাঁটার সময় W/S = সামনে/পেছনে, A/D = ঘোরা, Shift = দৌড়; দেয়াল, খুঁটি, গাছে আটকায় (ফিজিক্সের ray দিয়ে)
// নামলে me = হাঁটা মানুষের জায়গা (ম্যাপ, টাইল, যাত্রী, পুলিশ সব তাকেই ধরে); বাইক যেখানে রাখা সেখানেই থাকে (player.ts-এর bikeSpot)
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { P } from "./config";
import { $ } from "./dom";
import { keys } from "./input";
import { inBounds } from "./map";
import { firstHit } from "./physics";
import { makePerson, movePerson, putPerson, showPerson, type Person } from "./people";
import { bikeSpot, me, onBike, setMounted } from "./player";
import { riding } from "./passenger";
import { view } from "./settings";
import { say } from "./hud";

const WALK = 1.7, RUN = 5, BACK = 1.1; // m/s
const TURN = 2.4; // rad/s: A/D চেপে ঘোরা
const RADIUS = 0.3; // m: শরীর দেয়াল থেকে এতটুকু দূরে থামে
const REACH = 3.2; // m: বাইকের মাঝ থেকে এতটুকু কাছে এলে F চেপে ওঠা যায় (বাইক ২ মি লম্বা)
const STOPPED = 5; // কিমি/ঘ: এর চেয়ে আস্তে হলে নামা যায়

let person: Person | null = null;
const bn = (n: number) => String(n).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[+d]);

// রাখা বাইকের মাঝরেখা (সামনের চাকা থেকে পেছনের চাকা) থেকে p-এর দূরত্ব
function fromBike(p: P) {
  const b = bikeSpot(), fx = Math.sin(b.a), fz = Math.cos(b.a);
  const t = Math.max(-0.75, Math.min(0.75, (p.x - b.x) * fx + (p.z - b.z) * fz));
  return Math.hypot(p.x - b.x - fx * t, p.z - b.z - fz * t);
}

// from থেকে to-তে যেতে পথে কিছু আছে কিনা (হাঁটু ও বুক সমান উঁচুতে দেখা; রাখা বাইকেও আটকায়)
function blocked(from: P, to: P) {
  const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz);
  if (d < 1e-4) return false;
  if (!inBounds(to, 3)) return true;
  // বাইকের গায়ে লাগলে আর কাছে যাওয়া যায় না (দূরে সরা যায়)
  if (!onBike() && fromBike(to) < 0.5 && fromBike(to) < fromBike(from)) return true;
  const ux = dx / d, uz = dz / d, reach = d + RADIUS;
  return [0.45, 1.3].some(y => firstHit(new Vector3(from.x, y, from.z), new Vector3(from.x + ux * reach, y, from.z + uz * reach)));
}

function getOff() {
  if (Math.abs(me.v) * 3.6 > STOPPED) return say("আগে বাইক থামান, তারপর F চেপে নামুন");
  if (riding) return say("যাত্রী নিয়ে বাইক থেকে নামা যাবে না");
  const bike = bikeSpot();
  // চালক বাঁ পাশে নামে (সেদিকে জায়গা না থাকলে ডানে)
  const left = { x: -Math.cos(bike.a), z: Math.sin(bike.a) };
  const spots = [1, -1].map(s => ({ x: bike.x + left.x * s * 0.95, z: bike.z + left.z * s * 0.95 }));
  const spot = spots.find(p => !blocked(bike, p)) ?? spots[0];
  person ??= makePerson(0, 1, true);
  putPerson(person, spot, bike.a);
  setMounted(false);
  Object.assign(me, spot, { a: bike.a, v: 0 });
  say("হেঁটে চলছেন · W/S/A/D = হাঁটা, Shift = দৌড় · বাইকের কাছে গিয়ে F = বাইকে উঠুন", 5);
}

function getOn() {
  const bike = bikeSpot(), d = Math.hypot(bike.x - me.x, bike.z - me.z);
  if (d > REACH) return say(`বাইক ${bn(Math.round(d))} মি দূরে, কাছে গিয়ে F চাপুন (মিনি ম্যাপে সাদা বিন্দু)`);
  mount();
  say("বাইকে উঠলেন");
}

// দূরত্ব না দেখে বাইকে বসানো (টেলিপোর্টে)
export function mount() {
  setMounted(true);
  if (person) showPerson(person, false);
}

addEventListener("keydown", e => {
  if (e.code !== "KeyF" || e.repeat || (e.target as HTMLElement).tagName === "INPUT" || !$("bigmap").hidden) return;
  if (onBike()) getOff();
  else getOn();
});

// প্রতি ফ্রেমে, বাইক থেকে নামা থাকলে (drive()-এর বদলে)
export function updateWalk(dt: number) {
  if (!person) return;
  const run = keys.ShiftLeft || keys.ShiftRight;
  const ahead = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const turn = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  me.a += turn * TURN * dt;
  const speed = ahead > 0 ? (run ? RUN : WALK) : ahead < 0 ? -BACK : 0;
  const from = { x: me.x, z: me.z }, step = speed * dt;
  const to = { x: me.x + Math.sin(me.a) * step, z: me.z + Math.cos(me.a) * step };
  // দেয়ালে লাগলে দেয়াল ঘেঁষে যতটুকু যাওয়া যায় (শুধু x বা শুধু z বরাবর)
  const next = [to, { x: to.x, z: from.z }, { x: from.x, z: to.z }].find(p => !blocked(from, p)) ?? from;
  me.x = next.x;
  me.z = next.z;
  me.v = dt > 0 ? (Math.hypot(next.x - from.x, next.z - from.z) / dt) * Math.sign(speed) : 0;
  movePerson(person, next, dt);
  // পেছনে হাঁটলেও মুখ সামনে (ক্যামেরার দিকে নয়)
  person.heading = me.a;
  person.root.rotation.y = me.a;
  showPerson(person, view() !== "rider"); // চোখের ভিউতে নিজের শরীর দেখা যায় না
}

// মিনি/বড় ম্যাপে বাইক কোথায় রাখা (হাঁটার সময়), নইলে null
export const parkedBike = (): P | null => (onBike() ? null : bikeSpot());
