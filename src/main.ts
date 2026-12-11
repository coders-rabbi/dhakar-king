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
import { bikeLean, bump, createBikeBody, drive, gasPressed, me, placeBike } from "./player";
import { initPhysics } from "./physics";
import { copPosition, updatePolice, violate, wanted } from "./police";
import { thud, updateEngine, updateSounds } from "./sound";
import { updateDash } from "./dash";
import { updateMetroTrains } from "./metroTrain";
import { updateLighting } from "./lighting";
import { updateMinimap } from "./minimap";
import { bigMapOpen } from "./bigmap";
import { pathTo } from "./roadGraph";
import type { P } from "./config";
import { riding, ridersNear, target, targetName, updatePassenger } from "./passenger";
import { follow } from "./camera";
import { ridesOn, view } from "./settings";
import { streetName } from "./map";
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
  const { turn } = drive(dt);
  if (hitPedestrians(from)) {
    thud(Math.abs(me.v));
    bump(0.8);
  }

  const kmh = Math.abs(me.v) * 3.6;
  if (ranRedLight(from, me)) violate("লাল বাতি অমান্য");

  money -= updatePolice(dt, clock, kmh);
  const { distance, earned } = updatePassenger(dt, kmh);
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

  const cop = wanted ? copPosition() : null;
  updateSounds(me, cop, vehicles.filter(v => v.type.model === "ambulance"), train);
  updateEngine(kmh, gasPressed());
  // যাত্রী বা গন্তব্য পর্যন্ত রাস্তা ধরে পথ, সেকেন্ডে একবার (লক্ষ্য বদলালে সাথে সাথে)
  if ((routeWait -= dt) <= 0 || routeFor !== target) {
    routeWait = 1;
    routeFor = target;
    route = target ? pathTo(me, target) : [];
  }
  updateMinimap(dt, { me, target, riding, police: cop, clock, route, place: targetName, riders: ridersNear(1500) });

  placeBike(dt, turn, kmh);
  updateDash(dt, kmh, gasPressed(), turn, view() === "rider");
  follow(dt, me.x, me.z, me.a, bikeLean());
  updateHud(dt, { kmh, money, wanted, riding, distance, fps: engine.getFps(), place: riding ? targetName : null, rides: ridesOn() });
}

// শুরুর জায়গার নাম: গোলচত্বরের কাছে হলে মিরপুর-১০, নইলে রাস্তার নাম
const startPlace = Math.hypot(me.x, me.z) < 300 ? "মিরপুর-১০" : streetName(me, 40) ?? "ঢাকা";
say(`${startPlace} · কাছে যাত্রী থাকলে ফোনে অনুরোধ আসবে (Y = গ্রহণ, N = বাতিল)`, 5);
engine.runRenderLoop(() => {
  // বড় ম্যাপ খোলা থাকলে খেলা ও ফিজিক্স থেমে থাকে, সাইরেন চুপ
  if (bigMapOpen()) {
    updateSounds(me, null, []);
    return updateEngine(0, false, false);
  }
  update(Math.min(0.05, engine.getDeltaTime() / 1000));
  scene.render();
});
