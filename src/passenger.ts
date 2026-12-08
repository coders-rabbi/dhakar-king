// যাত্রী তোলা, নামানো ও ভাড়া
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import type { P } from "./config";
import { roadPoint, streetName } from "./map";
import { scene } from "./scene";
import { model } from "./assets";
import { say } from "./hud";
import { me, showPillion } from "./player";

const person = model("person");
const marker = CreateCylinder("m", { diameter: 5, height: 14, tessellation: 20 }, scene);
const markMat = new StandardMaterial("mm", scene);
markMat.emissiveColor = new Color3(1, 0.8, 0);
markMat.alpha = 0.3;
marker.material = markMat;

export let riding = false;
export let target: P;
export let targetName: string | null = null; // গন্তব্যের রাস্তার নাম
let fare = 0;

function setTarget({ stop, curb }: { stop: P; curb: P }) {
  target = stop;
  targetName = streetName(stop);
  marker.position.set(stop.x, 7, stop.z);
  // যাত্রী তোলার জায়গা হলুদ, নামানোর জায়গা সবুজ (ম্যাপের রঙের সাথে মিল)
  markMat.emissiveColor = riding ? new Color3(0, 0.9, 0.45) : new Color3(1, 0.8, 0);
  person.position.set(curb.x, 0, curb.z);
  person.rotation.y = Math.atan2(stop.x - curb.x, stop.z - curb.z); // রাস্তার দিকে মুখ
  person.setEnabled(!riding);
}
setTarget(roadPoint(me));

// distance = এই ফ্রেমে গন্তব্যের দূরত্ব; earned = পাওয়া ভাড়া
export function updatePassenger(kmh: number) {
  const distance = Math.hypot(target.x - me.x, target.z - me.z);
  let earned = 0;
  if (distance < 4 && kmh < 8) {
    if (!riding) {
      riding = true;
      const dest = roadPoint(me);
      fare = Math.round(30 + (Math.abs(dest.stop.x - me.x) + Math.abs(dest.stop.z - me.z)) * 0.4);
      setTarget(dest);
      say(`যাত্রী উঠেছে · গন্তব্য ${targetName ?? "ম্যাপে সবুজ বিন্দু"} · ভাড়া ৳${fare}`, 5);
    } else {
      riding = false;
      earned = fare;
      say("পৌঁছে গেছেন! পেলেন ৳" + fare);
      setTarget(roadPoint(me));
    }
    showPillion(riding);
  }
  return { distance, earned };
}
