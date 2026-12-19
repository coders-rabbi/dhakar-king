// Dhakar King: বাইক রাইড-শেয়ার প্রোটোটাইপ (Babylon.js + TypeScript)
import "./style.css";
import { engine, scene } from "./scene";
import { buildCity } from "./city";
import { buildLandmarks, updateLandmarks } from "./landmarks";
import { buildBillboards } from "./billboards";
import { loadTiles, updateTiles } from "./tiles";
import { copySpotOnKey } from "./details";
import { buildTraffic, updateTraffic, vehicles } from "./traffic";
import { buildPedestrians, hitPedestrians, updatePedestrians } from "./pedestrians";
import { ranRedLight, updateSignals } from "./signals";
import { updateZebras } from "./zebras";
import { bikeLean, bump, createBikeBody, drive, gasPressed, me, moveBike, onBike, placeBike } from "./player";
import { mount, parkedBike, updateWalk } from "./walk";
import { initPhysics } from "./physics";
import { copPosition, updatePolice, violate, wanted } from "./police";
import { thud, updateEngine, updateSounds } from "./sound";
import { updateDash } from "./dash";
import { updateMetroTrains } from "./metroTrain";
import { updateLighting } from "./lighting";
import { updateMinimap } from "./minimap";
import { bigMapOpen, onTeleport } from "./bigmap";
import { pathTo } from "./roadGraph";
import { checkPinArrived, pin, pinName } from "./pin";
import type { P } from "./config";
import { riding, ridersNear, target, targetName, updatePassenger } from "./passenger";
import { follow, snapCamera } from "./camera";
import { ridesOn, view } from "./settings";
import { nearestRoad, onRoad, streetName } from "./map";
import { say, updateHud } from "./hud";
import { loaded, loading } from "./loading";
import { showIntro } from "./intro";

await loading("physics", 0, 1);
await initPhysics();
// শহর সাজানোর ধাপগুলো; প্রতিটার পরে লোডিং পর্দা এগোয়
const build = [buildCity, createBikeBody, () => copySpotOnKey(me), buildBillboards, buildLandmarks, buildTraffic, buildPedestrians];
for (let i = 0; i < build.length; i++) {
  await loading("city", i, build.length);
  build[i]();
}
await loading("tiles", 0, 1);
await loadTiles(me, (done, total) => loading("tiles", done, total)); // শুরুর আশপাশের টাইল আগে, তারপর চালানো
loaded();
showIntro(); // কী-বোর্ডের নির্দেশনা মাঝখানে
addEventListener("resize", () => engine.resize());

let money = 0, clock = 0;
let route: P[] = [], routeWait = 0, routeFor: P | null = null;
let pinNow = false; // পিনের গন্তব্যে যাচ্ছি কিনা, পথ আঁকার রং ঠিক করতে
// একবার বলার পর দূরে না যাওয়া পর্যন্ত আবার বলে না
let nearCircle = false, nearStop = false;

function update(dt: number) {
  clock += dt;
  updateSignals(dt);
  updateZebras(dt);
  updateTraffic(dt);
  updateLandmarks(dt, me);
  const train = updateMetroTrains(dt, me);
  updateLighting(dt, me);
  updatePedestrians(dt);

  updateTiles(me);
  const from = { x: me.x, z: me.z };
  // বাইক থেকে নামা থাকলে হাঁটা (walk.ts): তখন ফিজিক্স চলে না, বাইক যেখানে রাখা সেখানেই থাকে
  const mounted = onBike();
  let turn = 0;
  if (mounted) ({ turn } = drive(dt));
  else updateWalk(dt);
  if (mounted && hitPedestrians(from)) {
    thud(Math.abs(me.v));
    bump(0.8);
  }

  const kmh = Math.abs(me.v) * 3.6;
  if (mounted && ranRedLight(from, me)) violate("লাল বাতি অমান্য"); // হেঁটে রাস্তা পার হলে জরিমানা নেই

  money -= updatePolice(dt, clock, kmh);
  const { distance, earned } = updatePassenger(dt, kmh, mounted);
  money += earned;

  const toCircle = Math.hypot(me.x, me.z); // ম্যাপের কেন্দ্র মিরপুর-১০ গোলচত্বর
  if (!nearCircle && toCircle < 110) {
    nearCircle = true;
    say("সামনে মিরপুর ১০, নিয়ম মেনে চলুন");
  } else if (toCircle > 160) nearCircle = false;
  if (!nearStop && distance >= 0 && distance < 30 && distance > 4) {
    nearStop = true;
    say("হলুদ আলোর কাছাকাছি দাঁড়ান");
  } else if (distance > 60) nearStop = false;

  if (checkPinArrived(me)) say("গন্তব্যে পৌঁছে গেছেন! 📍", 4);
  const cop = wanted ? copPosition() : null;
  updateSounds(me, cop, vehicles.filter(v => v.type.model === "ambulance"), train);
  updateEngine(mounted ? kmh : 0, mounted && gasPressed(), mounted); // নামলে ইঞ্জিন বন্ধ
  // যাত্রী বা গন্তব্য পর্যন্ত রাস্তা ধরে পথ, সেকেন্ডে একবার (লক্ষ্য বদলালে সাথে সাথে); যাত্রী না থাকলে নিজের পিন
  const goal = target ?? pin;
  if ((routeWait -= dt) <= 0 || routeFor !== goal) {
    routeFor = goal;
    pinNow = !target && !!pin;
    // পিন দূরে হতে পারে, তাই খোঁজার সীমা দূরত্ব অনুযায়ী; ভারী হলে পরের হিসাব দেরিতে
    const limit = goal ? Math.min(30000, Math.hypot(goal.x - me.x, goal.z - me.z) * 2.2 + 800) : 0;
    const t0 = performance.now();
    route = goal ? pathTo(me, goal, pinNow ? limit : 3000) : [];
    routeWait = pinNow ? 2.5 + (performance.now() - t0) / 1000 * 20 : 1;
  }
  updateMinimap(dt, { me, target, riding, police: cop, clock, route, place: targetName, riders: ridersNear(1500), pin, pinRoute: pinNow, bike: parkedBike() });

  placeBike(dt, turn, kmh);
  updateDash(dt, kmh, gasPressed(), turn, mounted && view() === "rider");
  follow(dt, me.x, me.z, me.a, mounted ? bikeLean() : 0, !mounted);
  const pinDistance = pin ? Math.hypot(pin.x - me.x, pin.z - me.z) : -1;
  updateHud(dt, { kmh, money, wanted, riding, distance, fps: engine.getFps(), place: riding ? targetName : null, rides: ridesOn(),
    pin: distance < 0 && pin ? { distance: pinDistance, name: pinName } : null });
}

// বড় ম্যাপে ডাবল ক্লিক: সবচেয়ে কাছের গাড়ি-রাস্তার বাঁ পাশে বাইক বসানো; আশপাশের টাইল আসা পর্যন্ত খেলা থেমে থাকে
let teleporting = false;
onTeleport(p => {
  if (riding) {
    say("যাত্রী পিঠে থাকলে অন্য জায়গায় চলে যাওয়া যাবে না");
    return false;
  }
  if (teleporting) return false;
  const { road, t } = nearestRoad(p, undefined, r => r.connected && r.kind !== "footway" && r.kind !== "path" && r.kind !== "pedestrian");
  if (!onBike()) mount();
  moveBike(onRoad(road, t, road.oneway ? 0 : road.w / 4), Math.atan2(road.dx, road.dz));
  routeWait = 0;
  snapCamera();
  teleporting = true;
  say("📍 যাচ্ছেন…", 30);
  loadTiles(me).then(() => {
    teleporting = false;
    say(`${streetName(me, 40) ?? "নতুন জায়গা"} · এখান থেকে চালান`, 4);
  });
  return true;
});

// শুরুর জায়গার নাম: গোলচত্বরের কাছে হলে মিরপুর-১০, নইলে রাস্তার নাম
const startPlace = Math.hypot(me.x, me.z) < 300 ? "মিরপুর-১০" : streetName(me, 40) ?? "ঢাকা";
say(`${startPlace} · কাছে যাত্রী থাকলে ফোনে অনুরোধ আসবে (Y = গ্রহণ, N = বাতিল)`, 5);
engine.runRenderLoop(() => {
  // বড় ম্যাপ খোলা থাকলে খেলা ও ফিজিক্স থেমে থাকে, সাইরেন চুপ
  if (bigMapOpen()) {
    updateSounds(me, null, []);
    return updateEngine(0, false, false);
  }
  if (teleporting) return; // রাস্তা-বিল্ডিং আসার আগে চালালে দেয়াল ভেদ করে যেতে পারে
  update(Math.min(0.05, engine.getDeltaTime() / 1000));
  scene.render();
});
