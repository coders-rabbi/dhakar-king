// কিবোর্ড ও টাচ বাটন
export const keys: Record<string, boolean> = {};

addEventListener("keydown", e => {
  keys[e.code] = true;
  if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
});
addEventListener("keyup", e => (keys[e.code] = false));
addEventListener("blur", () => {
  for (const k in keys) keys[k] = false;
});
document.querySelectorAll<HTMLElement>("[data-key]").forEach(el => {
  const k = el.dataset.key!;
  el.onpointerdown = () => (keys[k] = true);
  el.onpointerup = el.onpointerleave = el.onpointercancel = () => (keys[k] = false);
});
