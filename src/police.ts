// পুলিশ ধাওয়া ও wanted স্তর। পুলিশ রাস্তার জাল ধরে সবচেয়ে ছোট পথে আসে (একমুখী নিয়ম মানে না)
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { P } from "./config";
import { bikeModel } from "./bikeModel";
import { box, mat } from "./scene";
import { say } from "./hud";
import { me, stopBike } from "./player";
import { firstHit } from "./physics";
import { distOf, nodes, routeTo, segmentAt, type Route } from "./roadGraph";

const police = bikeModel({ paint: "#f5f5f5", bikeRim: "#2a2c31", shirt: "#1c3d2e", helmet: "#f5f5f5" }, true);
const siren = box(0.2, 0.12, 0.16, 0, 1.12, -0.86, "#1565c0", police);
police.setEnabled(false);

const cop = { x: 0, z: 0, from: 0, to: 0 }; // from → to যে রাস্তার অংশে আছে
let route: Route, replan = 0;
let caughtTime = 0, calmTime = 0;
export let wanted = 0;
export const copPosition = (): P => cop;

const gap = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);
const CHASE = 2000; // m: এর চেয়ে বেশি রাস্তা-দূরত্বের মোড় পথ খোঁজায় ধরা হয় না

// মাঝে কোনো দেয়াল নেই (বাইক ও গাড়ি ray-তে ধরা পড়ে না)
const visible = (a: P, b: P) => !firstHit(new Vector3(a.x, 0.6, a.z), new Vector3(b.x, 0.6, b.z));

// খেলোয়াড় থেকে রাস্তা ধরে 40–70 m দূরের মোড়, সম্ভব হলে পেছনে
function spawn() {
  route = routeTo(me, CHASE);
  const behind = (i: number) => (nodes[i].x - me.x) * Math.sin(me.a) + (nodes[i].z - me.z) * Math.cos(me.a) < 0;
  const reachable = [...route.dist.keys()];
  const score = (i: number) => Math.abs(distOf(route, i) - 55) + (behind(i) ? 0 : 40);
  const at = reachable.reduce((best, i) => (score(i) < score(best) ? i : best), reachable[0]);
  Object.assign(cop, { x: nodes[at].x, z: nodes[at].z, from: at, to: at });
  replan = 0;
}

export function violate(reason: string) {
  const first = wanted === 0;
  if (first) {
    spawn();
    police.position.set(cop.x, 0, cop.z);
    police.setEnabled(true);
  }
  wanted = Math.min(3, wanted + 1);
  calmTime = 0;
  say(first ? `নিয়ম ভঙ্গ: ${reason} · পুলিশ আসছে!` : "নিয়ম ভঙ্গ: " + reason);
}

function endChase() {
  wanted = 0;
  caughtTime = 0;
  police.setEnabled(false);
}

// বাকি পথের প্রান্ত থেকে খেলোয়াড় পর্যন্ত দূরত্ব যেটায় কম সেটাই লক্ষ্য
const via = (i: number) => gap(cop, nodes[i]) + distOf(route, i);

function move(step: number) {
  let dx = 0, dz = 0;
  for (let turns = 0; step > 0 && turns < 8; turns++) {
    const mine = route.segment;
    const sameRoad = (cop.from === mine.a && cop.to === mine.b) || (cop.from === mine.b && cop.to === mine.a) ||
      (cop.from === cop.to && (cop.to === mine.a || cop.to === mine.b));
    const direct = sameRoad || (gap(cop, me) < 25 && visible(cop, me));
    const next: P = direct ? me : nodes[cop.to];
    dx = next.x - cop.x;
    dz = next.z - cop.z;
    const d = Math.hypot(dx, dz);
    if (d > step) {
      cop.x += (dx / d) * step;
      cop.z += (dz / d) * step;
      break;
    }
    cop.x = next.x;
    cop.z = next.z;
    step -= d;
    if (direct) break;
    // মোড়ে পৌঁছেছে: পরের রাস্তা বাছাই
    const here = cop.to;
    const options = nodes[here].links.map(l => l.to);
    cop.from = here;
    cop.to = options.reduce((best, i) => (via(i) < via(best) ? i : best), options[0]);
  }
  if (dx || dz) police.rotation.y = Math.atan2(dx, dz);
}

// ধরা পড়লে জরিমানার টাকা ফেরত দেয়, নইলে 0
export function updatePolice(dt: number, clock: number, kmh: number) {
  if (wanted === 0) return 0;
  if ((replan -= dt) <= 0) {
    replan = 0.5;
    route = routeTo(me, CHASE);
    // খেলোয়াড় উল্টো দিকে গেলে মাঝপথেই ঘুরে যায়
    if (cop.from !== cop.to && via(cop.from) < via(cop.to)) [cop.from, cop.to] = [cop.to, cop.from];
    // রাস্তার বাইরে সরাসরি গিয়ে থাকলে কাছের অংশে ফেরা
    const near = segmentAt(cop);
    if (near.distance > 3) {
      const [a, b] = via(near.a) < via(near.b) ? [near.b, near.a] : [near.a, near.b];
      cop.from = a;
      cop.to = b;
    }
  }
  move((13 + wanted * 3) * dt);

  const dist = gap(me, cop);
  police.position.set(cop.x, 0, cop.z);
  siren.material = mat(Math.floor(clock * 6) % 2 ? "#1565c0" : "#d50000");
  caughtTime = dist < 4 && kmh < 15 ? caughtTime + dt : 0;
  calmTime = dist > 90 ? calmTime + dt : 0;
  if (caughtTime > 1.5) {
    const fine = wanted * 50;
    stopBike();
    endChase();
    say("পুলিশ ধরেছে! জরিমানা ৳" + fine);
    return fine;
  }
  if (calmTime > 6) {
    endChase();
    say("পুলিশের হাত থেকে বেঁচে গেছেন");
  }
  return 0;
}
