// The narrator: free local voice (Kokoro, runs inside Node, no Python, no key), made to sound like a kid,
// with the time of every word so captions and cuts land on the words.
import fs from "node:fs";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import { run } from "./render.mjs";
import crypto from "node:crypto";
import { ROOT } from "./paths.mjs";

// Voice choices. pitch = how much higher than the base voice (1.25 ≈ +4 semitones, a kid's range ~220-260 Hz).
export const VOICES = {
  boy:     { id: "am_liam", pitch: 1.3, speed: 0.96 },
  girl:    { id: "af_heart", pitch: 1.24, speed: 1.02 },   // her pick 2026-12-02: the liveliest free voice (option E)
  kid2:    { id: "am_puck", pitch: 1.42, speed: 1.0 },
  woman:   { id: "af_bella", pitch: 1.0, speed: 1.08 },
  man:     { id: "am_michael", pitch: 1.0, speed: 1.08 },
  grandma: { id: "bf_emma", pitch: 1.04, speed: 1.0 },
  grandpa: { id: "bm_george", pitch: 0.96, speed: 1.0 },
  mayor:   { id: "bm_lewis", pitch: 0.95, speed: 1.06 },
};
export function voiceForRole(role = "", gender = "") {
  const r = `${role} ${gender}`.toLowerCase();
  if (/grand ?ma|granny|nana/.test(r)) return "grandma";
  if (/grand ?pa|grandad/.test(r)) return "grandpa";
  if (/mayor|principal|headmaster|boss/.test(r)) return "mayor";
  if (/\bmom\b|mother|teacher|aunt|lady|woman/.test(r)) return "woman";
  if (/\bdad\b|father|coach|uncle|mailman|man\b/.test(r)) return "man";
  if (/girl|sister|she\b/.test(r)) return "girl";
  return "kid2";
}

let tts = null;
async function engine(log) {
  if (tts) return tts;
  const { KokoroTTS } = await import("kokoro-js");
  log?.("  loading the free voice (first time downloads ~90 MB)...");
  tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "cpu" });
  return tts;
}

// Syllable guess per word: good enough to spread word times inside a sentence.
export function syllables(word) {
  const w = word.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!w) return 1;
  if (/^\d+$/.test(w)) return Math.max(1, numberWords(w).split(/\s+/).reduce((a, x) => a + syllables(x), 0));
  const groups = w.replace(/e$/, "").match(/[aeiouy]+/g);
  return Math.max(1, groups ? groups.length : 1);
}
function numberWords(n) {
  const ones = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  const tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  n = parseInt(n, 10);
  if (n < 20) return ones[n];
  if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? " " + ones[n % 10] : "");
  if (n < 1000) return ones[Math.floor(n / 100)] + " hundred" + (n % 100 ? " " + numberWords(n % 100) : "");
  if (n < 1e6) return numberWords(Math.floor(n / 1000)) + " thousand" + (n % 1000 ? " " + numberWords(n % 1000) : "");
  return numberWords(Math.floor(n / 1e6)) + " million" + (n % 1e6 ? " " + numberWords(n % 1e6) : "");
}

// Trim silence at both ends of a line (keep 25 ms).
function trim(samples, sr) {
  const thr = 0.012, pad = Math.floor(sr * 0.025);
  let a = 0, b = samples.length - 1;
  while (a < b && Math.abs(samples[a]) < thr) a++;
  while (b > a && Math.abs(samples[b]) < thr) b--;
  return samples.subarray(Math.max(0, a - pad), Math.min(samples.length, b + pad));
}

// Spread word times inside a line by syllables, then nudge each boundary to the quietest point nearby.
function wordTimes(words, samples, sr) {
  const dur = samples.length / sr;
  const weights = words.map((w) => syllables(w) + 0.35);
  const total = weights.reduce((a, b) => a + b, 0);
  const hop = Math.floor(sr * 0.01);
  const env = [];
  for (let i = 0; i < samples.length; i += hop) { let s = 0; for (let j = i; j < Math.min(samples.length, i + hop); j++) s += samples[j] * samples[j]; env.push(Math.sqrt(s / hop)); }
  let acc = 0;
  const bounds = [0];
  for (let i = 0; i < words.length - 1; i++) {
    acc += weights[i];
    const guess = (acc / total) * dur;
    const gi = Math.round(guess / 0.01), win = 9;
    let best = gi, bestV = Infinity;
    for (let k = Math.max(1, gi - win); k < Math.min(env.length - 1, gi + win); k++) { const v = env[k] + Math.abs(k - gi) * 0.0015; if (v < bestV) { bestV = v; best = k; } }
    bounds.push(Math.max(bounds[bounds.length - 1] + 0.06, best * 0.01));
  }
  bounds.push(dur);
  return words.map((w, i) => ({ word: w, t0: bounds[i], t1: Math.max(bounds[i] + 0.05, bounds[i + 1]) }));
}

function speakable(text) {
  // Kokoro reads digits fine; strip emoji / stage notes
  return text.replace(/[\u{1F300}-\u{1FAFF}]/gu, "").replace(/\s+/g, " ").trim();
}

// louder stretches after the compressor, with 15 ms soft edges (64-sample steps), then a limiter so they never clip
function louder(post) {
  if (!post.length) return "";
  const f = post.map(([a, b, g]) => `volume='if(between(t,${a.toFixed(3)},${b.toFixed(3)}),1+${(g - 1).toFixed(3)}*min(1,min((t-${a.toFixed(3)})/0.015,(${b.toFixed(3)}-t)/0.015)),1)':eval=frame`);
  return ",asetnsamples=n=64," + f.join(",") + ",alimiter=limit=0.97:level=false";
}
// lines: [{ say, voice: "boy"|..., gapAfter }] → writes a 48 kHz mono WAV, returns per-line + per-word times.
// A line said again (the catch) must never sound like a copy (her ear, test 5). Normal lines keep their one natural
// reading; only a repeated line changes each time it comes back. The default is her pick (option E, 2026-12-02): the
// liveliest free voice, and each repeat one semitone higher (resampling, which also makes it ~6 % faster, as in her
// sample), a step louder, and its last word («STOP») a quarter louder. No «!», no melody.
// Gains are applied AFTER the voice polish: its compressor would flatten a louder repeat back to the same level.
// Other styles: bang = «!» from the 2nd time; ramp = only faster each time; build = quiet first, then «!» and louder.
const REPEAT = {
  lift:  [{ last: 1.25 }, { pitch: 1.059, gain: 1.08, last: 1.25 }, { pitch: 1.122, gain: 1.16, last: 1.25 }],
  bang:  [{}, { bang: true, speed: 1.06, gain: 1.08 }, { bang: true, speed: 1.12, gain: 1.18 }],
  ramp:  [{}, { speed: 1.08, gain: 1.05 }, { speed: 1.16, gain: 1.12 }],
  build: [{ speed: 0.96, gain: 0.85 }, { bang: true, speed: 1.04, gain: 1.05 }, { bang: true, speed: 1.12, gain: 1.22 }],
};
const exclaim = (t) => String(t).replace(/[.,;]+(\s|$)/g, "!$1").replace(/([a-z0-9'])(\s*)$/i, "$1!$2");
export async function speak(lines, outWav, { log = console.log, tempo = 1.0, repeatStyle = "lift" } = {}) {
  const said = new Map();
  const post = []; // [t0, t1, gain]: louder stretches, applied after the compressor
  let _t = null; const t = { generate: async (...a) => { _t = _t || (await engine(log)); return _t.generate(...a); } };
  const sr = 24000;
  const chunks = [];
  const timing = [];
  let cursor = 0; // in final (pitched) seconds
  const t0 = Date.now();
  // one clip of speech in one voice, pitched up for a kid; the same text in the same voice is never synthesized twice
  const NUM = /^(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|hundred|thousand|million|first|last)$/i;
  const clip = async (text, v, feel = {}) => {
    const sp = +(v.speed * tempo * (feel.speed || 1)).toFixed(3);
    const key = crypto.createHash("sha1").update(JSON.stringify([speakable(text), v.id, sp])).digest("hex").slice(0, 16);
    const cacheFile = path.join(ROOT, ".cache", "voice", key + ".f32");
    let raw;
    if (fs.existsSync(cacheFile)) { const b = fs.readFileSync(cacheFile); raw = new Float32Array(b.buffer, b.byteOffset, b.length / 4); }
    else {
      const audio = await t.generate(speakable(text), { voice: v.id, speed: sp });
      raw = trim(audio.audio, audio.sampling_rate || sr);
      fs.mkdirSync(path.dirname(cacheFile), { recursive: true }); fs.writeFileSync(cacheFile, Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength));
    }
    // pitch up by resampling: play the same samples faster (also shortens the clip by the same factor)
    const p = v.pitch * (feel.pitch || 1), outLen = Math.floor(raw.length / p), out = new Float32Array(outLen);
    const g = feel.gain || 1;
    for (let i = 0; i < outLen; i++) { const x = i * p, i0 = Math.floor(x), f = x - i0; out[i] = ((raw[i0] || 0) * (1 - f) + (raw[i0 + 1] || 0) * f) * g; }
    return out;
  };
  for (let li = 0; li < lines.length; li++) {
    const L = lines[li];
    const v = VOICES[L.voice] || VOICES.boy;
    const feel = L.feel || {};
    if (feel.before > 0) { chunks.push(new Float32Array(Math.floor(feel.before * sr))); cursor += feel.before; }
    // sound words («Swish, swish.») are not voiced (a synthetic voice makes them sound bad, read or chanted): each one
    // gets a 0.42 s beat where the real sound and a gold stamp play.
    // soundLead = how many words at the start of the line are sound words.
    const allWords = L.say.split(/\s+/).filter(Boolean);
    const lead = Math.min(L.soundLead || 0, allWords.length);
    const leadWt = [];
    let say = L.say;
    if (lead > 0) {
      const SLOT = 0.42, pause = lead === allWords.length ? 0 : 0.08;
      const beat = new Float32Array(Math.floor((lead * SLOT + pause) * sr));
      for (let k = 0; k < lead; k++) {
        leadWt.push({ word: allWords[k], t0: cursor + k * SLOT, t1: cursor + k * SLOT + 0.36, soundWord: true });
      }
      chunks.push(beat);
      if (lead === allWords.length) {
        timing.push({ index: li, t0: cursor, t1: cursor + lead * SLOT, words: leadWt });
        cursor += lead * SLOT;
        const gap = L.gapAfter ?? 0.1;
        if (gap > 0) { chunks.push(new Float32Array(Math.floor(gap * sr))); cursor += gap; }
        continue;
      }
      cursor += lead * SLOT + pause;
      say = allWords.slice(lead).join(" ");
    }
    const lineStart = lead > 0 ? leadWt[0].t0 : cursor;
    const keyLine = speakable(say).toLowerCase().replace(/[^a-z ]/g, "").trim();
    const n = said.get(keyLine) || 0; said.set(keyLine, n + 1);
    const again = lines.filter((x) => speakable(x.say).toLowerCase().replace(/[^a-z ]/g, "").trim() === keyLine).length > 1;
    const R = again ? (REPEAT[repeatStyle] || REPEAT.bang)[Math.min(2, n)] : {};
    const pitched = await clip(R.bang ? exclaim(say) : say, v, { ...feel, speed: (feel.speed || 1) * (R.speed || 1), pitch: (feel.pitch || 1) * (R.pitch || 1) });
    const words = say.split(/\s+/).filter(Boolean);
    const local = wordTimes(words, pitched, sr);
    // lean on the words that matter (names, the nickname, numbers): a little louder, with soft edges
    const lean = L.lean || new Set();
    for (const w of local) {
      const k = String(w.word).toLowerCase().replace(/[^a-z0-9]/g, "");
      if (!(lean.has(k) || NUM.test(k))) continue;
      const a0 = Math.floor(w.t0 * sr), a1 = Math.min(pitched.length, Math.floor(w.t1 * sr)), ramp = Math.floor(0.012 * sr);
      for (let i = a0; i < a1; i++) pitched[i] *= 1 + 0.32 * Math.min(1, (i - a0) / ramp, (a1 - i) / ramp);
    }
    const wt = local.map((w) => ({ ...w, t0: w.t0 + cursor, t1: w.t1 + cursor }));
    const dur = pitched.length / sr;
    if (R.gain && R.gain !== 1) post.push([cursor, cursor + dur, R.gain]);
    if (R.last && local.length) post.push([cursor + local[local.length - 1].t0, cursor + dur, R.last]);
    timing.push({ index: li, t0: lineStart, t1: cursor + dur, words: [...leadWt, ...wt] });
    chunks.push(pitched);
    cursor += dur;
    const gap = L.gapAfter ?? 0.1;
    if (gap > 0) { chunks.push(new Float32Array(Math.floor(gap * sr))); cursor += gap; }
  }
  // write a 24 kHz float WAV, then let ffmpeg make 48 kHz 16-bit with a light voice polish
  const all = new Float32Array(chunks.reduce((a, c) => a + c.length, 0));
  let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
  let peak = 0; for (let i = 0; i < all.length; i++) peak = Math.max(peak, Math.abs(all[i]));
  if (peak > 0.89) { const k = 0.89 / peak; for (let i = 0; i < all.length; i++) all[i] *= k; }   // louder lines never clip
  const rawWav = outWav.replace(/\.wav$/, ".raw.wav");
  writeWavFloat(rawWav, all, sr);
  await run(ffmpegPath, ["-y", "-loglevel", "error", "-i", rawWav, "-af",
    "highpass=f=90,equalizer=f=3200:t=q:w=1.2:g=2.5,acompressor=threshold=-20dB:ratio=3:attack=5:release=80" + louder(post) + ",aresample=48000",
    "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", outWav]);
  fs.rmSync(rawWav, { force: true });
  log(`  voice: ${lines.length} lines, ${cursor.toFixed(1)} s of speech in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return { duration: cursor, lines: timing };
}

export function writeWavFloat(file, samples, sr) {
  const n = samples.length, buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8); buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
}
