// বাঁ পাশের প্যানেলে "নাম: মান" সারি (গতি, আয়, যাত্রী/গন্তব্য, ওয়ান্টেড, FPS), সংখ্যা বাংলায়; আর মাঝের বার্তা
import { $ } from "./dom";
import { TOP_SPEED } from "./config";

let msgTime = 0;

export function say(t: string, seconds = 3) {
  $("msg").textContent = t;
  msgTime = seconds;
}

// place = গন্তব্যের রাস্তার নাম (জানা থাকলে)
type Hud = { kmh: number; money: number; wanted: number; riding: boolean; distance: number; fps: number; place: string | null; rides: boolean };

// একই লেখা বারবার বসালে ব্রাউজার অকারণে নতুন করে সাজায়, তাই বদলালে তবেই
const shown: Record<string, string> = {};
function put(id: string, text: string) {
  if (shown[id] === text) return;
  shown[id] = text;
  $(id).textContent = text;
}

const bn = (n: number | string) => String(n).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[+d]);
const distance = (m: number) => bn(m >= 1000 ? (m / 1000).toFixed(1) : Math.round(m));

export function updateHud(dt: number, h: Hud) {
  put("hSpeed", bn(Math.round(h.kmh)));
  $("hSpeedBar").style.width = `${Math.min(100, (h.kmh / TOP_SPEED) * 100)}%`;
  put("hMoney", bn(h.money));
  put("hGoalLabel", h.riding ? "গন্তব্য:" : "যাত্রী:");
  // distance -1 = এখনো কোনো অনুরোধ নেওয়া হয়নি
  put("hDist", h.distance < 0 ? "—" : distance(h.distance));
  put("hDistUnit", h.distance < 0 ? "" : h.distance >= 1000 ? "কিমি" : "মি");
  put("hPlace", h.distance < 0 ? (h.rides ? "ফোনে অনুরোধের অপেক্ষায়" : "রাইড শেয়ার বন্ধ (⚙ সেটিং / R)") : h.place ?? "");
  $("hGoal").classList.toggle("riding", h.riding);
  put("hWanted", h.wanted ? "★".repeat(h.wanted) : "নেই");
  $("hWantedBox").classList.toggle("on", h.wanted > 0);
  put("hFps", bn(Math.round(h.fps)));
  if ((msgTime -= dt) <= 0) $("msg").textContent = "";
}
