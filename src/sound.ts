// খেলার সব শব্দ: সাইরেন (পুলিশ public/sounds/police-siren.mp3, অ্যাম্বুলেন্স ambulance-siren.mp3),
// মেট্রো ট্রেন (ব্যবহারকারীর দেওয়া রেকর্ডিং metro-train.mp3); বাইকের ইঞ্জিন, গাড়ির হর্ন ও ধাক্কা Web Audio দিয়ে বানানো, ফাইল লাগে না
// কাছে এলে জোরে, দূরে গেলে আস্তে; বাইকের ডানে না বামে, সেই অনুযায়ী ডান-বাম স্পিকারে
// ব্রাউজার প্রথম কী-চাপ বা ক্লিকের পরেই শব্দ চালাতে দেয়। চালু/বন্ধ ও জোর settings.ts থেকে
import type { P } from "./config";

// file-এর from থেকে to সেকেন্ড লুপে বাজে; even = জোর কম-বেশি হলে সমান করা
// range = এর বেশি দূরে শোনা যায় না; least = ধাওয়ার সময় দূরে থাকলেও অন্তত এতটুকু
const SIRENS = {
  police: { file: "police-siren.mp3", from: 0, to: 32, even: false, range: 220, least: 0.15, loud: 0.9 },
  // এই রেকর্ডিংয়ে অ্যাম্বুলেন্স পাশ দিয়ে চলে যায়; পাশ কাটানোর আগের অংশ (সুর এক রকম)
  ambulance: { file: "ambulance-siren.mp3", from: 3, to: 7.5, even: true, range: 180, least: 0, loud: 1 },
};
type Name = keyof typeof SIRENS;

const ctx = new AudioContext(); // ক্লিক/কী-চাপের আগে চুপ (suspended) থাকে
const master = ctx.createGain();
master.connect(ctx.destination);
let soundOn = true, volume = 0.8;

const setMaster = () => master.gain.setTargetAtTime(soundOn ? volume : 0, ctx.currentTime, 0.05);
export function setSound(on: boolean) {
  soundOn = on;
  setMaster();
}
export function setVolume(v: number) {
  volume = v;
  setMaster();
}

type Voice = { gain: GainNode; pan: StereoPannerNode };
const voices: Partial<Record<Name, Voice>> = {};

// লুপের জোড়া যেন শোনা না যায়: শেষের fade সেকেন্ড শুরুর সাথে মিশিয়ে দেওয়া
function loopBuffer(buf: AudioBuffer, from: number, to: number, even: boolean, fade = 0.4) {
  const sr = buf.sampleRate, a = Math.floor(from * sr), b = Math.min(buf.length, Math.floor(to * sr)), f = Math.floor(fade * sr);
  const len = b - a - f;
  // জোর সমান করার গুণক: প্রতি 0.25 সেকেন্ডের জোর (RMS) মেপে
  const win = Math.floor(sr * 0.25), first = buf.getChannelData(0);
  const rms: number[] = [];
  for (let i = a; i < b; i += win) {
    let s = 0;
    for (let k = i; k < Math.min(b, i + win); k++) s += first[k] * first[k];
    rms.push(Math.sqrt(s / win) || 1e-4);
  }
  const target = rms.reduce((s, v) => s + v, 0) / rms.length;
  const scale = (i: number) => {
    if (!even) return 1;
    const x = (i - a) / win - 0.5, k = Math.max(0, Math.min(rms.length - 1, Math.floor(x)));
    const t = Math.max(0, Math.min(1, x - k)), r = rms[k] + (rms[Math.min(rms.length - 1, k + 1)] - rms[k]) * t;
    return target / r;
  };
  const out = ctx.createBuffer(buf.numberOfChannels, len, sr);
  let sum = 0;
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const src = buf.getChannelData(ch), dst = out.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      let v = src[a + i] * scale(a + i);
      if (i < f) {
        const t = i / f; // equal-power crossfade
        v = v * Math.sqrt(t) + src[a + len + i] * scale(a + len + i) * Math.sqrt(1 - t);
      }
      dst[i] = v;
      sum += v * v;
    }
  }
  // দুটো ফাইলের জোর এক মাপে (RMS 0.1)
  const level = 0.1 / (Math.sqrt(sum / (len * buf.numberOfChannels)) || 1);
  return { buffer: out, level };
}

async function prepare(name: Name) {
  const s = SIRENS[name];
  const res = await fetch(`${import.meta.env.BASE_URL}sounds/${s.file}`);
  const { buffer, level } = loopBuffer(await ctx.decodeAudioData(await res.arrayBuffer()), s.from, s.to, s.even);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const trim = ctx.createGain(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
  trim.gain.value = level;
  gain.gain.value = 0;
  source.connect(trim).connect(gain).connect(pan).connect(master);
  source.start();
  voices[name] = { gain, pan };
}
for (const name of Object.keys(SIRENS) as Name[]) prepare(name).catch(e => console.warn("সাইরেনের শব্দ লোড হয়নি:", name, e));

const wake = () => ctx.state === "suspended" && void ctx.resume();
addEventListener("pointerdown", wake);
addEventListener("keydown", wake);

type Ears = P & { a: number }; // খেলোয়াড়ের জায়গা ও মুখের দিক

// শব্দ কোথা থেকে আসছে: কতটা জোরে (range মিটারের বাইরে চুপ) আর ডান-বাম
function where(ears: Ears, from: P, range: number) {
  const dx = from.x - ears.x, dz = from.z - ears.z, d = Math.hypot(dx, dz);
  const near = Math.max(0, 1 - d / range);
  return { d, near, side: d > 3 ? Math.sin(Math.atan2(dx, dz) - ears.a) * 0.7 : 0 }; // ডানে হলে ডান স্পিকারে বেশি
}

// শেষবার ঠিক করা জোর ও ডান-বাম (পরীক্ষার জন্য দেখা যায়)
export const levels: Record<Name, { volume: number; side: number; ready: boolean }> = {
  police: { volume: 0, side: 0, ready: false },
  ambulance: { volume: 0, side: 0, ready: false },
};

function play(name: Name, ears: Ears, from: P | null) {
  const v = voices[name];
  levels[name].ready = !!v;
  if (!v) return;
  const s = SIRENS[name];
  let volume = 0, side = 0;
  if (from) {
    const w = where(ears, from, s.range);
    volume = s.loud * Math.max(s.least, w.near * w.near); // কাছে গেলে দ্রুত জোরে
    side = w.side;
  }
  levels[name].volume = volume;
  levels[name].side = side;
  v.gain.gain.setTargetAtTime(volume, ctx.currentTime, 0.15);
  v.pan.pan.setTargetAtTime(side, ctx.currentTime, 0.15);
}

// police = ধাওয়া করা পুলিশ (না থাকলে null); ambulances = আশপাশের অ্যাম্বুলেন্স; train = কাছের মেট্রো ট্রেন
export function updateSounds(ears: Ears, police: P | null, ambulances: P[], train: TrainSound | null = null) {
  playMetro(ears, train);
  play("police", ears, police);
  const nearest = ambulances.reduce<P | null>(
    (best, p) => (!best || Math.hypot(p.x - ears.x, p.z - ears.z) < Math.hypot(best.x - ears.x, best.z - ears.z) ? p : best), null);
  play("ambulance", ears, nearest);
}

// ---------- বাইকের ইঞ্জিন ----------
// করাত-ঢেউ + অর্ধেক সুরের গুমগুম, একটু ফাটা (waveshaper), তার ওপর পট-পট ছন্দ; গিয়ার বদলালে সুর নামে
const motor = (() => {
  const crunch = ctx.createWaveShaper();
  crunch.curve = Float32Array.from({ length: 256 }, (_, i) => Math.tanh(((i / 255) * 2 - 1) * 2.5));
  const main = ctx.createOscillator(), low = ctx.createOscillator(), beat = ctx.createOscillator();
  main.type = "sawtooth";
  low.type = "square";
  beat.type = "square";
  const lowGain = ctx.createGain(), pulse = ctx.createGain(), depth = ctx.createGain(), tone = ctx.createBiquadFilter(), out = ctx.createGain();
  lowGain.gain.value = 0.5;
  pulse.gain.value = 0.6;
  depth.gain.value = 0.35;
  tone.type = "lowpass";
  tone.frequency.value = 500;
  out.gain.value = 0;
  beat.connect(depth).connect(pulse.gain);
  main.connect(crunch);
  low.connect(lowGain).connect(crunch);
  crunch.connect(pulse).connect(tone).connect(out).connect(master);
  for (const o of [main, low, beat]) o.start();
  return { main, low, beat, tone, out };
})();

const GEARS = [0, 20, 40, 62, 88, 118, 150]; // km/h: প্রতিটা গিয়ারের সীমা

// গিয়ার (0 = নিউট্রাল, থেমে থাকলে) ও গিয়ারের ভেতরে ইঞ্জিনের ঘোরা 0..1; শব্দ ও মিটার (dash.ts) দুটোই এটা ব্যবহার করে
export function engineState(kmh: number, gas: boolean) {
  let g = GEARS.findIndex(top => kmh < top) - 1;
  if (g < 0) g = GEARS.length - 2; // সবচেয়ে উঁচু গিয়ার
  const lo = GEARS[g], hi = GEARS[Math.min(GEARS.length - 1, g + 1)];
  let rpm = Math.min(1, (kmh - lo) / (hi - lo)); // গিয়ারের ভেতরে 0..1
  rpm = kmh < 2 ? 0 : 0.2 + 0.8 * rpm;
  if (gas) rpm = Math.min(1, rpm + 0.12);
  return { gear: kmh < 2 ? 0 : g + 1, rpm };
}

// kmh = গতি, gas = এক্সেলেটর চাপা কি না
export function updateEngine(kmh: number, gas: boolean, on = true) {
  const { rpm } = engineState(kmh, gas);
  const fire = 30 + 85 * rpm; // Hz
  const now = ctx.currentTime;
  motor.main.frequency.setTargetAtTime(fire, now, 0.06);
  motor.low.frequency.setTargetAtTime(fire / 2, now, 0.06);
  motor.beat.frequency.setTargetAtTime(fire / 2, now, 0.06);
  motor.tone.frequency.setTargetAtTime(350 + 900 * rpm + (gas ? 500 : 0), now, 0.08);
  motor.out.gain.setTargetAtTime(on ? 0.05 + 0.06 * rpm + (gas ? 0.04 : 0) : 0, now, 0.1);
}

// ---------- ফোনে রাইডের অনুরোধ ----------
// টুং-টাং দুই সুর, তিনবার
export function ring() {
  if (ctx.state !== "running") return;
  const now = ctx.currentTime;
  for (let k = 0; k < 3; k++)
    for (const [f, at] of [[880, 0], [1320, 0.16]]) {
      const o = ctx.createOscillator(), env = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      const t = now + k * 0.55 + at;
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(0.25, t + 0.01);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      o.connect(env).connect(master);
      o.start(t);
      o.stop(t + 0.4);
    }
}

// ভাড়া পেলে ফোনে ছোট "টিং"
export function ding() {
  if (ctx.state !== "running") return;
  const now = ctx.currentTime;
  for (const [f, at] of [[1047, 0], [1568, 0.09]]) {
    const o = ctx.createOscillator(), env = ctx.createGain();
    o.type = "triangle";
    o.frequency.value = f;
    env.gain.setValueAtTime(0, now + at);
    env.gain.linearRampToValueAtTime(0.22, now + at + 0.01);
    env.gain.exponentialRampToValueAtTime(0.001, now + at + 0.45);
    o.connect(env).connect(master);
    o.start(now + at);
    o.stop(now + at + 0.5);
  }
}

// ---------- গাড়ির হর্ন ----------
// দুটো সুর একসাথে (আসল হর্নের মতো); বাসের মোটা, CNG-র চিকন
const HORNS: Record<string, [number, number]> = { car: [420, 525], cng: [610, 720], bus: [290, 365] };

export function honk(kind: string, from: P, ears: Ears, long = false) {
  if (ctx.state !== "running") return;
  if (kind === "rickshaw") return bell(from, ears, long);
  const w = where(ears, from, 140);
  if (w.near <= 0) return;
  const now = ctx.currentTime, loud = 0.02 + 0.33 * w.near * w.near;
  const env = ctx.createGain(), pan = ctx.createStereoPanner(), tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 2600;
  pan.pan.value = w.side;
  env.gain.value = 0;
  const beeps = long ? [[0, 0.7]] : [[0, 0.17], [0.25, 0.45]]; // লম্বা একটা, নইলে পিপ-পিপ
  for (const [a, b] of beeps) {
    env.gain.setValueAtTime(0, now + a);
    env.gain.linearRampToValueAtTime(loud, now + a + 0.015);
    env.gain.setValueAtTime(loud, now + b - 0.03);
    env.gain.linearRampToValueAtTime(0, now + b);
  }
  tone.connect(env).connect(pan).connect(master);
  const end = now + beeps[beeps.length - 1][1] + 0.05;
  for (const f of HORNS[kind] ?? HORNS.car) {
    const o = ctx.createOscillator();
    o.type = "square";
    o.frequency.value = f;
    o.connect(tone);
    o.start(now);
    o.stop(end);
  }
}

// রিকশার ঘণ্টি: ধাতব টুং-টাং (কয়েকটা সুর একসাথে, দ্রুত মিলিয়ে যায়); long = তিনবার
function bell(from: P, ears: Ears, long: boolean) {
  const w = where(ears, from, 70);
  if (w.near <= 0) return;
  const now = ctx.currentTime, loud = 0.02 + 0.22 * w.near * w.near;
  const pan = ctx.createStereoPanner();
  pan.pan.value = w.side;
  pan.connect(master);
  for (const at of long ? [0, 0.16, 0.32] : [0, 0.17]) {
    for (const [f, k] of [[2350, 1], [3720, 0.5], [5900, 0.25]]) {
      const o = ctx.createOscillator(), env = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      env.gain.setValueAtTime(0, now + at);
      env.gain.linearRampToValueAtTime(loud * k, now + at + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.55);
      o.connect(env).connect(pan);
      o.start(now + at);
      o.stop(now + at + 0.6);
    }
  }
}

// ---------- মেট্রো ট্রেন ----------
// রেকর্ডিংটা (৮ সে.) একটা ট্রেন পাশ দিয়ে যাওয়ার; মাঝের জোরালো অংশ সমান জোরে লুপ করা হয়, কম-বেশি হয় দূরত্ব দিয়ে।
// ট্রেন আস্তে চললে সুর নামে ও জোর কমে, স্টেশনে দাঁড়ালে হালকা গুঞ্জন থাকে
const METRO_RANGE = 220; // m: এর বাইরে শোনা যায় না
let metroVoice: { out: GainNode; pan: StereoPannerNode; air: BiquadFilterNode; source: AudioBufferSourceNode } | undefined;
async function prepareMetro() {
  const res = await fetch(`${import.meta.env.BASE_URL}sounds/metro-train.mp3`);
  const { buffer, level } = loopBuffer(await ctx.decodeAudioData(await res.arrayBuffer()), 1, 6.2, true, 0.9);
  const source = ctx.createBufferSource(), trim = ctx.createGain(), air = ctx.createBiquadFilter(), out = ctx.createGain(), pan = ctx.createStereoPanner();
  source.buffer = buffer;
  source.loop = true;
  trim.gain.value = level;
  air.type = "lowpass"; // দূরের শব্দ চাপা
  out.gain.value = 0;
  source.connect(trim).connect(air).connect(out).connect(pan).connect(master);
  source.start();
  metroVoice = { out, pan, air, source };
}
prepareMetro().catch(e => console.warn("মেট্রোর শব্দ লোড হয়নি:", e));

// শেষবার ঠিক করা জোর (পরীক্ষার জন্য দেখা যায়)
export const metroLevel = { volume: 0, side: 0, ready: false };
// কাছের ট্রেনের সবচেয়ে কাছের বিন্দু ও তার গতি (m/s)
export type TrainSound = P & { speed: number };

function playMetro(ears: Ears, train: TrainSound | null) {
  metroLevel.ready = !!metroVoice;
  if (!metroVoice) return;
  const w = train ? where(ears, train, METRO_RANGE) : null;
  const near = w?.near ?? 0, now = ctx.currentTime, run = Math.min(1, (train?.speed ?? 0) / 14);
  metroLevel.volume = 1.3 * near * near * (0.2 + 0.8 * run);
  metroLevel.side = w?.side ?? 0;
  metroVoice.out.gain.setTargetAtTime(metroLevel.volume, now, 0.25);
  metroVoice.pan.pan.setTargetAtTime(metroLevel.side, now, 0.2);
  metroVoice.air.frequency.setTargetAtTime(500 + 12000 * near * near, now, 0.2);
  metroVoice.source.playbackRate.setTargetAtTime(0.65 + 0.35 * run, now, 0.4);
}

// ---------- পথচারীর সাথে ধাক্কা ----------
// নিচু "ধপ" শব্দ; speed = বাইকের গতি m/s
const noise = (() => {
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
})();
export function thud(speed: number) {
  if (ctx.state !== "running") return;
  const now = ctx.currentTime, loud = Math.min(0.7, 0.25 + speed * 0.025);
  const o = ctx.createOscillator(), low = ctx.createGain();
  o.frequency.setValueAtTime(150, now);
  o.frequency.exponentialRampToValueAtTime(45, now + 0.18);
  low.gain.setValueAtTime(loud, now);
  low.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
  o.connect(low).connect(master);
  o.start(now);
  o.stop(now + 0.27);
  const hit = ctx.createBufferSource(), soft = ctx.createBiquadFilter(), slap = ctx.createGain();
  hit.buffer = noise;
  soft.type = "lowpass";
  soft.frequency.value = 900;
  slap.gain.setValueAtTime(loud * 0.8, now);
  slap.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
  hit.connect(soft).connect(slap).connect(master);
  hit.start(now, Math.random());
  hit.stop(now + 0.14);
}
