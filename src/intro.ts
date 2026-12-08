// গেম লোড হওয়ার পর মাঝখানে নির্দেশনার মডাল: ✕, "শুরু করুন", Esc বা বাইরে ক্লিক করলে বন্ধ
import { $ } from "./dom";

const box = $("intro");

function close() {
  box.hidden = true;
  removeEventListener("keydown", onKey, true);
}

// খোলা থাকলে চাপা কী খেলায় যায় না (Esc/Enter = বন্ধ)
function onKey(e: KeyboardEvent) {
  if (e.code === "Escape" || e.code === "Enter") close();
  if (e.code !== "Tab") e.stopImmediatePropagation();
}

export function showIntro() {
  box.hidden = false;
  addEventListener("keydown", onKey, true);
  $("introGo").focus();
}

$("introClose").onclick = close;
$("introGo").onclick = close;
box.onclick = e => e.target === box && close();
