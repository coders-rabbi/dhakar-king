// লোডিং পর্দা: মাঝখানে কোন ধাপ চলছে, কত শতাংশ, কত সেকেন্ড লাগল
// প্রতিটা ধাপ মোট অগ্রগতির একটা অংশ (শতাংশে)
const STEPS = {
  map: { from: 0, to: 35, label: "ঢাকার রাস্তার ম্যাপ আনা হচ্ছে" },
  models: { from: 35, to: 65, label: "মডেল লোড হচ্ছে" },
  physics: { from: 65, to: 70, label: "ফিজিক্স চালু হচ্ছে" },
  city: { from: 70, to: 80, label: "শহর সাজানো হচ্ছে" },
  tiles: { from: 80, to: 100, label: "আশপাশের বিল্ডিং আনা হচ্ছে" },
};
export type Step = keyof typeof STEPS;

const started = performance.now();
const $ = (id: string) => document.getElementById(id)!;

// done/total = ধাপের ভেতরে কতটা হলো; ফেরত দেওয়া promise পর্দা আঁকার সুযোগ দেয়
export function loading(step: Step, done: number, total: number) {
  const s = STEPS[step];
  const percent = Math.round(s.from + ((s.to - s.from) * done) / Math.max(1, total));
  $("ldFill").style.width = percent + "%";
  $("ldText").textContent = `${s.label}…`;
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  $("ldStat").textContent = `${percent}% · ধাপ ${Object.keys(STEPS).indexOf(step) + 1}/${Object.keys(STEPS).length} · ${step === "map" ? Math.round(done) + "%" : done + "/" + total} · ${seconds} সে.`;
  // লম্বা কাজের মাঝে ব্রাউজারকে পর্দা আঁকতে দেওয়া
  return new Promise<void>(resolve => {
    requestAnimationFrame(() => setTimeout(resolve));
    setTimeout(resolve, 60); // ট্যাব লুকানো থাকলে requestAnimationFrame চলে না
  });
}

export function loaded() {
  const box = $("loading");
  $("ldFill").style.width = "100%";
  box.classList.add("done");
  setTimeout(() => box.remove(), 500);
}
