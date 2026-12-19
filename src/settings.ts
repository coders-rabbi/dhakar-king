// সেটিংস (⚙): রাইড শেয়ার চালু/বন্ধ, শব্দ চালু/বন্ধ, জোর, ছায়া চালু/বন্ধ, ক্যামেরা ভিউ। ব্রাউজারে মনে রাখে (localStorage)
// কী: R = রাইড শেয়ার চালু/বন্ধ, M = শব্দ চালু/বন্ধ, C = ভিউ বদল
import { $ } from "./dom";
import { say } from "./hud";
import { setSound, setVolume } from "./sound";
import { setShadows } from "./lighting";

export type View = "chase" | "rider"; // পেছন থেকে / চালকের চোখে
const VIEW_NAMES: Record<View, string> = { chase: "পেছন থেকে", rider: "চালকের চোখে" };

const KEY = "dhakar-king-settings";
const OLD_KEY = "test-name-settings"; // আগের নামের সময়ের সেটিংস, যেন হারিয়ে না যায়
const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY) ?? "{}");
  } catch {
    return {};
  }
})();
const state = {
  rides: saved.rides !== false, // বন্ধ থাকলে ফোনে রাইডের অনুরোধ আসে না
  sound: saved.sound !== false,
  volume: typeof saved.volume === "number" ? saved.volume : 0.8,
  view: (saved.view === "rider" ? "rider" : "chase") as View,
  // ছায়া শুরুতে বন্ধ (ভারী); আগের সংস্করণ সব সময় true সেভ করত, তাই নতুন চিহ্ন (shadowV) না থাকলে বন্ধ ধরা
  shadows: saved.shadowV === 2 && saved.shadows === true,
  shadowV: 2,
};

export const view = () => state.view;
export const ridesOn = () => state.rides;

const ridesBox = $("setRides") as HTMLInputElement, shadowBox = $("setShadows") as HTMLInputElement;
const panel = $("settings"), soundBox = $("setSound") as HTMLInputElement, volumeBar = $("setVolume") as HTMLInputElement;

function apply() {
  setSound(state.sound);
  setVolume(state.volume);
  setShadows(state.shadows);
  shadowBox.checked = state.shadows;
  ridesBox.checked = state.rides;
  soundBox.checked = state.sound;
  volumeBar.value = String(Math.round(state.volume * 100));
  volumeBar.disabled = !state.sound;
  $("volumeText").textContent = `${Math.round(state.volume * 100)}%`;
  document.querySelectorAll<HTMLButtonElement>("[data-view]").forEach(b => b.classList.toggle("on", b.dataset.view === state.view));
  localStorage.setItem(KEY, JSON.stringify(state));
}
apply();

function toggleSound() {
  state.sound = !state.sound;
  apply();
  say(state.sound ? "শব্দ চালু" : "শব্দ বন্ধ");
}

function toggleRides() {
  state.rides = !state.rides;
  apply();
  say(state.rides ? "রাইড শেয়ার চালু: কাছে যাত্রী থাকলে ফোনে অনুরোধ আসবে" : "রাইড শেয়ার বন্ধ: নতুন অনুরোধ আসবে না");
}

function setView(v: View) {
  state.view = v;
  apply();
  say("ভিউ: " + VIEW_NAMES[v]);
}

const open = (show: boolean) => {
  panel.hidden = !show;
  $("settingsBtn").classList.toggle("on", show);
};

$("settingsBtn").onclick = () => open(panel.hidden !== false);
$("setClose").onclick = () => open(false);
// প্যানেলের বাইরে যেখানেই ক্লিক হোক, প্যানেল বন্ধ (⚙ বোতাম নিজেই খোলে-বন্ধ করে)
addEventListener("pointerdown", e => {
  const at = e.target as Node;
  if (!panel.hidden && !panel.contains(at) && !$("settingsBtn").contains(at)) open(false);
}, true);
ridesBox.onchange = toggleRides;
soundBox.onchange = toggleSound;
shadowBox.onchange = () => {
  state.shadows = shadowBox.checked;
  apply();
  say(state.shadows ? "ছায়া চালু" : "ছায়া বন্ধ: গেম একটু দ্রুত চলবে");
};
volumeBar.oninput = () => {
  state.volume = Number(volumeBar.value) / 100;
  apply();
};
document.querySelectorAll<HTMLButtonElement>("[data-view]").forEach(b => (b.onclick = () => setView(b.dataset.view as View)));
// বোতামে ক্লিকের পর Space/তীর চাপলে যেন বোতাম না চাপে, খেলায় যায়
document.querySelectorAll<HTMLElement>("#settingsBtn, #settings button, #settings input").forEach(el =>
  el.addEventListener("pointerup", () => el.blur()));

addEventListener("keydown", e => {
  if (e.repeat || (e.target as HTMLElement).tagName === "INPUT") return;
  if (e.code === "KeyM") toggleSound();
  else if (e.code === "KeyR") toggleRides();
  else if (e.code === "KeyC") setView(state.view === "chase" ? "rider" : "chase");
  else if (e.code === "Escape" && !panel.hidden) open(false);
});
