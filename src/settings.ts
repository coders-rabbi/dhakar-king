// সেটিংস (⚙): শব্দ চালু/বন্ধ, জোর, ক্যামেরা ভিউ। ব্রাউজারে মনে রাখে (localStorage)
// কী: M = শব্দ চালু/বন্ধ, C = ভিউ বদল
import { $ } from "./dom";
import { say } from "./hud";
import { setSound, setVolume } from "./sound";

export type View = "chase" | "rider"; // পেছন থেকে / চালকের চোখে
const VIEW_NAMES: Record<View, string> = { chase: "পেছন থেকে", rider: "চালকের চোখে" };

const KEY = "test-name-settings";
const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
})();
const state = {
  sound: saved.sound !== false,
  volume: typeof saved.volume === "number" ? saved.volume : 0.8,
  view: (saved.view === "rider" ? "rider" : "chase") as View,
};

export const view = () => state.view;

const panel = $("settings"), soundBox = $("setSound") as HTMLInputElement, volumeBar = $("setVolume") as HTMLInputElement;

function apply() {
  setSound(state.sound);
  setVolume(state.volume);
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
soundBox.onchange = toggleSound;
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
  else if (e.code === "KeyC") setView(state.view === "chase" ? "rider" : "chase");
  else if (e.code === "Escape" && !panel.hidden) open(false);
});
