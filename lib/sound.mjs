// lib/sound.mjs
// The music bed and sound effects for "In this town, everybody X except me" story shorts.
//
// Everything is synthesized from plain math (oscillators, envelopes, filters, noise): no audio
// files, no samples, no network. The same seed always gives exactly the same audio.
//
//   makeBed({ duration, sections, events, seed, outWav })
//     -> a 44.1 kHz stereo 16-bit WAV with the music and the one-shot effects.
//        Two stems are written next to it, <name>.music.wav and <name>.sfx.wav, so that
//        mixFinal can duck the music under the voice while the effects keep their level.
//
//   mixFinal({ voiceWav, bedWav, outWav, voiceSpans, targetLufs })
//     -> voice + ducked music + capped effects, loudness-normalised (two-pass loudnorm),
//        48 kHz stereo 16-bit WAV. Returns the measured loudness of the result.
//
// Layout of this file:
//   1. small helpers (random numbers, decibels)      7. the song: key, chords, theme
//   2. oscillators and buffers                        8. one arranger per section kind
//   3. filters and effects (reverb, echo)             9. crowd voices (laugh, cheer, gasp, murmur)
//   4. loudness meter (EBU R128 / BS.1770)           10. one generator per sound effect
//   5. melodic instruments                           11. makeBed
//   6. drums and noises                              12. mixFinal

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import { writeWav } from "./wav.mjs";

export const SAMPLE_RATE = 44100;
const SR = SAMPLE_RATE;

export const SECTION_KINDS = ["night", "montage", "event", "tension", "silence", "win", "flip", "end"];
export const SFX_KINDS = [
  "whoosh", "pop", "ding", "thud", "stop", "laugh", "cheer", "gasp", "murmur", "swish",
  "kick", "bounce", "click", "snore", "beep", "chime", "tick", "boing", "sparkle", "catch",
];

// Loudness of the music stem (integrated, LUFS). Effects sit around it; the whole bed lands near -20 LUFS.
const MUSIC_LUFS = -20.5;

// ---------------------------------------------------------------------------------------------
// 1. Small helpers
// ---------------------------------------------------------------------------------------------

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const dbToGain = (db) => Math.pow(10, db / 20);
const gainToDb = (g) => (g > 0 ? 20 * Math.log10(g) : -Infinity);
const mod = (a, n) => ((a % n) + n) % n;
const smooth01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const raisedCos = (x) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(x, 0, 1));
const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12); // equal temperament, A4 = 440 Hz

/** Turn any list of values into a 32-bit seed (FNV-1a plus a final mix). */
function hashSeed(...parts) {
  const s = parts.join("|");
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return h >>> 0;
}

/** A small seeded random generator (mulberry32) with a few conveniences. */
function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
  };
}

/** Fast white noise in [-1, 1) from a seed (xorshift32). */
function makeNoise(seed) {
  let s = seed | 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return s / 2147483648;
  };
}

/** Linear interpolation through [[u, value], ...] points; values may be numbers or arrays. */
function pw(points, u) {
  if (u <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (u <= points[i][0]) {
      const [u0, v0] = points[i - 1];
      const [u1, v1] = points[i];
      const f = (u - u0) / (u1 - u0 || 1);
      return Array.isArray(v0) ? v0.map((x, j) => x + (v1[j] - x) * f) : v0 + (v1 - v0) * f;
    }
  }
  return points[points.length - 1][1];
}

// ---------------------------------------------------------------------------------------------
// 2. Oscillators and buffers
// ---------------------------------------------------------------------------------------------

// A sine lookup table: much faster than Math.sin in the inner loops, error below -130 dB.
const TABLE = 4096;
const SINE = new Float32Array(TABLE + 1);
for (let i = 0; i <= TABLE; i++) SINE[i] = Math.sin((2 * Math.PI * i) / TABLE);
/** sin(2*pi*phase), where phase is counted in cycles. */
function sin1(phase) {
  const p = (phase - Math.floor(phase)) * TABLE;
  const i = p | 0;
  return SINE[i] + (SINE[i + 1] - SINE[i]) * (p - i);
}

// Band-limited single-cycle tables (soft saw / soft square), cached by harmonic count.
const WT = 2048;
const tableCache = new Map();
function bandTable(harmonics, oddOnly = false) {
  const key = `${harmonics}:${oddOnly}`;
  let t = tableCache.get(key);
  if (t) return t;
  t = new Float32Array(WT + 1);
  let peak = 0;
  for (let i = 0; i < WT; i++) {
    let v = 0;
    for (let k = 1; k <= harmonics; k += oddOnly ? 2 : 1) v += Math.sin((2 * Math.PI * k * i) / WT) / k;
    t[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  for (let i = 0; i < WT; i++) t[i] /= peak;
  t[WT] = t[0];
  tableCache.set(key, t);
  return t;
}
function readTable(t, phase) {
  const p = (phase - Math.floor(phase)) * WT;
  const i = p | 0;
  return t[i] + (t[i + 1] - t[i]) * (p - i);
}

/** A stereo buffer of float samples. */
class Stereo {
  constructor(length) {
    this.length = length;
    this.L = new Float32Array(length);
    this.R = new Float32Array(length);
  }
  /** Add a mono sound at sample `start`, with a gain and an equal-power pan (-1 left .. +1 right). */
  addMono(src, start, gain = 1, pan = 0) {
    const a = ((clamp(pan, -1, 1) + 1) * Math.PI) / 4;
    const gl = Math.cos(a) * gain;
    const gr = Math.sin(a) * gain;
    const i0 = Math.max(0, -start);
    const i1 = Math.min(src.length, this.length - start);
    const L = this.L;
    const R = this.R;
    for (let i = i0; i < i1; i++) {
      const v = src[i];
      L[start + i] += v * gl;
      R[start + i] += v * gr;
    }
  }
  addStereo(src, start, gain = 1) {
    const i0 = Math.max(0, -start);
    const i1 = Math.min(src.length, this.length - start);
    for (let i = i0; i < i1; i++) {
      this.L[start + i] += src.L[i] * gain;
      this.R[start + i] += src.R[i] * gain;
    }
  }
  scale(g) {
    for (let i = 0; i < this.length; i++) {
      this.L[i] *= g;
      this.R[i] *= g;
    }
  }
}

/** Smooth fade-in over `attack` seconds and fade-out over the last `release` seconds (no clicks). */
function edgeFade(buf, attack, release) {
  const n = buf.length;
  const a = Math.min(n, Math.max(1, Math.round(attack * SR)));
  const r = Math.min(n, Math.max(1, Math.round(release * SR)));
  for (let i = 0; i < a; i++) buf[i] *= raisedCos(i / a);
  for (let i = 0; i < r; i++) buf[n - 1 - i] *= raisedCos(i / r);
  return buf;
}
function edgeFadeStereo(st, attack, release) {
  edgeFade(st.L, attack, release);
  edgeFade(st.R, attack, release);
  return st;
}
/** Fade a stereo buffer to zero from sample `start` over `sec` seconds, and silence everything after. */
function fadeOutFrom(st, start, sec) {
  const r = Math.max(1, Math.round(sec * SR));
  for (let i = Math.max(0, start); i < st.length; i++) {
    const g = i < start + r ? 1 - raisedCos((i - start) / r) : 0;
    st.L[i] *= g;
    st.R[i] *= g;
  }
}
function monoToStereo(mono, pan = 0, gain = 1) {
  const st = new Stereo(mono.length);
  st.addMono(mono, 0, gain, pan);
  return st;
}

// ---------------------------------------------------------------------------------------------
// 3. Filters and effects
// ---------------------------------------------------------------------------------------------

/** Classic RBJ biquad (lowpass, highpass, bandpass with 0 dB peak). */
class Biquad {
  constructor(type, freq, q = 0.707) {
    this.z1 = 0;
    this.z2 = 0;
    this.set(type, freq, q);
  }
  set(type, freq, q) {
    const w = (2 * Math.PI * Math.min(freq, SR * 0.45)) / SR;
    const cs = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    let b0;
    let b1;
    let b2;
    if (type === "lowpass") {
      b0 = (1 - cs) / 2;
      b1 = 1 - cs;
      b2 = b0;
    } else if (type === "highpass") {
      b0 = (1 + cs) / 2;
      b1 = -(1 + cs);
      b2 = b0;
    } else {
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
    }
    const a0 = 1 + alpha;
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = (-2 * cs) / a0;
    this.a2 = (1 - alpha) / a0;
  }
  run(x) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

/** State-variable filter (topology-preserving), good for sweeping the cutoff while it runs. */
class SVF {
  constructor(freq = 1000, q = 0.707) {
    this.ic1 = 0;
    this.ic2 = 0;
    this.bp = 0;
    this.set(freq, q);
  }
  set(freq, q) {
    const g = Math.tan((Math.PI * clamp(freq, 10, SR * 0.45)) / SR);
    this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }
  /** Returns the lowpass output; `this.bp * this.k` is the unity-peak bandpass output. */
  run(x) {
    const v3 = x - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    this.bp = v1;
    return v2;
  }
}

// Freeverb-style reverb: 8 parallel damped comb filters into 4 allpass filters per channel.
const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALLPASSES = [556, 441, 341, 225];
/**
 * Add the reverb of `send` into `out`, processing samples [i0, i1) with a fresh (empty) reverb.
 * room = comb feedback (decay), damp = how fast the highs die, predelay in seconds.
 */
function reverbInto(out, send, { room = 0.84, damp = 0.3, predelay = 0.015, gain = 1 } = {}, i0 = 0, i1 = send.length) {
  const pd = Math.round(predelay * SR);
  const hpA = Math.exp((-2 * Math.PI * 160) / SR); // one-pole highpass on the input keeps bass out of the reverb
  for (let ch = 0; ch < 2; ch++) {
    const spread = ch ? 23 : 0; // different delay lengths per side decorrelate left and right
    const combs = COMBS.map((l) => new Float32Array(l + spread));
    const store = new Float64Array(COMBS.length);
    const cIdx = new Int32Array(COMBS.length);
    const aps = ALLPASSES.map((l) => new Float32Array(l + spread));
    const aIdx = new Int32Array(ALLPASSES.length);
    const dst = ch ? out.R : out.L;
    let lpState = 0;
    for (let i = i0; i < i1; i++) {
      const j = i - pd;
      const x0 = j >= i0 ? (send.L[j] + send.R[j]) * 0.015 : 0;
      lpState = x0 + (lpState - x0) * hpA;
      const x = x0 - lpState;
      let acc = 0;
      for (let c = 0; c < 8; c++) {
        const buf = combs[c];
        let k = cIdx[c];
        const y = buf[k];
        store[c] = y * (1 - damp) + store[c] * damp;
        buf[k] = x + store[c] * room;
        if (++k >= buf.length) k = 0;
        cIdx[c] = k;
        acc += y;
      }
      for (let a = 0; a < 4; a++) {
        const buf = aps[a];
        let k = aIdx[a];
        const b = buf[k];
        buf[k] = acc + b * 0.5;
        acc = b - acc;
        if (++k >= buf.length) k = 0;
        aIdx[a] = k;
      }
      dst[i] += acc * 3 * gain;
    }
  }
}

/** Ping-pong echo: repeats bounce left, right, left, each a little darker. */
function pingPong(send, delaySec, feedback = 0.3) {
  const n = send.length;
  const out = new Stereo(n);
  const D = Math.max(1, Math.round(delaySec * SR));
  const bl = new Float32Array(D);
  const br = new Float32Array(D);
  let k = 0;
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const x = (send.L[i] + send.R[i]) * 0.5;
    const yl = bl[k];
    const yr = br[k];
    lp += (yr - lp) * 0.35;
    bl[k] = x + lp * feedback;
    br[k] = yl;
    out.L[i] = yl;
    out.R[i] = yr;
    if (++k >= D) k = 0;
  }
  return out;
}

/** Pink-ish noise (Paul Kellet's economy filter) as a function. */
function makePink(noise) {
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  return () => {
    const w = noise();
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    return (b0 + b1 + b2 + w * 0.1848) * 0.2;
  };
}

// ---------------------------------------------------------------------------------------------
// 4. Loudness meter (ITU-R BS.1770 / EBU R128): K-weighting, 100 ms hops, gating
// ---------------------------------------------------------------------------------------------

function kCoeffs(sr) {
  // Stage 1: high shelf (+4 dB above ~1.7 kHz). Stage 2: highpass at ~38 Hz. (Formulas from libebur128.)
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / sr);
  const Vh = Math.pow(10, G / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const c = {
    b0: (Vh + (Vb * K) / Q + K * K) / a0,
    b1: (2 * (K * K - Vh)) / a0,
    b2: (Vh - (Vb * K) / Q + K * K) / a0,
    a1: (2 * (K * K - 1)) / a0,
    a2: (1 - K / Q + K * K) / a0,
  };
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / sr);
  a0 = 1 + K / Q + K * K;
  c.c1 = (2 * (K * K - 1)) / a0;
  c.c2 = (1 - K / Q + K * K) / a0;
  return c;
}

const lufsOf = (ms) => (ms > 0 ? -0.691 + 10 * Math.log10(ms) : -Infinity);

/**
 * Measure loudness over time. Returns helpers working on 100 ms hops:
 *   window(j0, count) -> LUFS of hops [j0, j0+count)   (4 hops = momentary, 30 hops = short-term)
 *   integrated()      -> gated integrated loudness (LUFS)
 */
export function loudnessTrack(chs, sr = SR) {
  const n = chs[0].length;
  const H = Math.round(sr / 10);
  const hops = Math.max(1, Math.ceil(n / H));
  const pow = new Float64Array(hops);
  const c = kCoeffs(sr);
  for (const x of chs) {
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    let z1 = 0;
    let z2 = 0;
    let acc = 0;
    let cnt = 0;
    let j = 0;
    for (let i = 0; i < n; i++) {
      const xi = x[i];
      const y = c.b0 * xi + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
      const z = y - 2 * y1 + y2 - c.c1 * z1 - c.c2 * z2;
      x2 = x1;
      x1 = xi;
      y2 = y1;
      y1 = y;
      z2 = z1;
      z1 = z;
      acc += z * z;
      if (++cnt === H) {
        pow[j++] += acc;
        acc = 0;
        cnt = 0;
      }
    }
    if (cnt) pow[j] += acc;
  }
  const pre = new Float64Array(hops + 1);
  for (let j = 0; j < hops; j++) pre[j + 1] = pre[j] + pow[j];
  const ms = (j0, count) => {
    const a = clamp(j0, 0, hops);
    const b = clamp(j0 + count, 0, hops);
    return (pre[b] - pre[a]) / (count * H);
  };
  return {
    hops,
    hopSamples: H,
    window: (j0, count) => lufsOf(ms(j0, count)),
    maxMomentary() {
      let best = -Infinity;
      for (let j = 0; j < Math.max(1, hops - 3); j++) best = Math.max(best, lufsOf(ms(j, 4)));
      return best;
    },
    integrated() {
      const blocks = [];
      for (let j = 0; j <= Math.max(0, hops - 4); j++) {
        const z = ms(j, 4);
        if (lufsOf(z) > -70) blocks.push(z);
      }
      if (!blocks.length) return -Infinity;
      const rel = lufsOf(blocks.reduce((s, z) => s + z, 0) / blocks.length) - 10;
      const kept = blocks.filter((z) => lufsOf(z) > rel);
      return lufsOf(kept.reduce((s, z) => s + z, 0) / kept.length);
    },
  };
}
const integratedLufs = (chs, sr) => loudnessTrack(chs, sr).integrated();

// ---------------------------------------------------------------------------------------------
// 5. Melodic instruments (each returns a mono Float32Array that starts at the note onset)
// ---------------------------------------------------------------------------------------------

/**
 * Additive synthesis: a sum of sine partials, each with its own exponential decay.
 * partials: [{ r: frequency ratio, a: amplitude, tau: decay time (s), sus: sustain level 0..1 }]
 * o.gate: seconds before the release starts; o.wow: optional slow pitch wobble { depth, rate, phase }.
 */
function additive(freq, partials, o = {}) {
  const gate = o.gate ?? Infinity;
  const release = o.release ?? 0.06;
  let ring = 0;
  for (const p of partials) ring = Math.max(ring, p.sus ? Infinity : p.tau * 6.9);
  const durSec = Math.max(0.02, Math.min(o.maxLen ?? 4, ring, gate + release));
  const len = Math.ceil(durSec * SR);
  const out = new Float32Array(len);
  const wow = o.wow;
  for (const p of partials) {
    const f = freq * p.r;
    if (f >= 16000) continue;
    const inc = f / SR;
    const dec = Math.exp(-1 / (p.tau * SR));
    const sus = p.sus || 0;
    const amp = p.a;
    const n = sus ? len : Math.min(len, Math.ceil(p.tau * 9 * SR));
    let e = 1 - sus;
    let ph = 0;
    if (!wow) {
      for (let i = 0; i < n; i++) {
        out[i] += amp * (sus + e) * sin1(ph);
        ph += inc;
        e *= dec;
      }
    } else {
      let wp = wow.phase || 0;
      const wi = wow.rate / SR;
      for (let i = 0; i < n; i++) {
        out[i] += amp * (sus + e) * sin1(ph);
        ph += inc * (1 + wow.depth * sin1(wp));
        wp += wi;
        e *= dec;
      }
    }
  }
  return edgeFade(out, o.attack ?? 0.002, Math.min(release, durSec * 0.5));
}

const Inst = {
  /** Soft plucked string: harmonics fade faster than the fundamental. */
  pluck(freq, o = {}) {
    const tau = o.decay ?? 0.45;
    const b = o.bright ?? 0.75;
    const parts = [];
    for (let k = 1; k <= 7; k++) parts.push({ r: k, a: Math.pow(b, k - 1) / Math.pow(k, 1.3), tau: tau / (1 + 0.8 * (k - 1)) });
    return additive(freq, parts, { attack: 0.003, release: 0.04, ...o });
  },
  /** Marimba: fundamental plus the tuned 4th and 10th partials that die quickly. */
  marimba(freq, o = {}) {
    const t1 = clamp(0.55 * Math.pow(262 / freq, 0.35), 0.18, 0.9);
    return additive(freq, [{ r: 1, a: 1, tau: t1 }, { r: 3.99, a: 0.22, tau: t1 * 0.18 }, { r: 9.9, a: 0.05, tau: t1 * 0.05 }], {
      attack: 0.0015,
      release: 0.03,
      ...o,
    });
  },
  /** Music box tine: almost a pure tone with a short metallic ping. */
  musicBox(freq, o = {}) {
    const t1 = clamp(1.5 * Math.pow(800 / freq, 0.3), 0.5, 2.2);
    return additive(freq, [{ r: 1, a: 1, tau: t1 }, { r: 2, a: 0.06, tau: t1 * 0.35 }, { r: 6.27, a: 0.14, tau: 0.06 }], {
      attack: 0.001,
      release: 0.03,
      ...o,
    });
  },
  /** Glockenspiel bar (free bar partials 1, 2.756, 5.404). */
  glock(freq, o = {}) {
    const t1 = clamp(Math.pow(1000 / freq, 0.25), 0.35, 1.4) * (o.decayScale ?? 1);
    return additive(freq, [{ r: 1, a: 1, tau: t1 }, { r: 2.756, a: 0.25, tau: t1 * 0.22 }, { r: 5.404, a: 0.08, tau: t1 * 0.07 }], {
      attack: 0.001,
      release: 0.03,
      ...o,
    });
  },
  /** Bright bell: near-harmonic partials, a slightly detuned octave for shimmer. */
  bell(freq, o = {}) {
    return additive(
      freq,
      [
        { r: 0.5, a: 0.12, tau: 1.8 },
        { r: 1, a: 1, tau: 1.5 },
        { r: 2.004, a: 0.5, tau: 0.9 },
        { r: 3.0, a: 0.25, tau: 0.5 },
        { r: 4.2, a: 0.14, tau: 0.28 },
        { r: 5.43, a: 0.08, tau: 0.16 },
      ],
      { attack: 0.0015, release: 0.05, maxLen: 2.5, ...o },
    );
  },
  /** Round bass: a sustained fundamental with a short bright attack (audible on phone speakers). */
  bass(freq, o = {}) {
    const b = o.bright ?? 1;
    return additive(
      freq,
      [
        { r: 1, a: 1, tau: 0.2, sus: 0.55 },
        { r: 2, a: 0.5 * b, tau: 0.12, sus: 0.2 },
        { r: 3, a: 0.25 * b, tau: 0.08, sus: 0.05 },
        { r: 4, a: 0.12 * b, tau: 0.05 },
        { r: 5, a: 0.06 * b, tau: 0.035 },
      ],
      { attack: 0.006, release: 0.05, gate: 0.25, ...o },
    );
  },
};

/** FM electric-piano / glassy keys: carrier and modulator at the same pitch, index decays. */
function fmKeys(freq, o = {}) {
  const decay = o.decay ?? 0.9;
  const index = o.index ?? 1.6;
  const gate = o.gate ?? 1;
  const release = o.release ?? 0.12;
  const ratio = o.ratio ?? 1;
  const len = Math.ceil(Math.min(gate + release, decay * 6) * SR);
  const out = new Float32Array(len);
  const inc = freq / SR;
  const minc = (freq * ratio) / SR;
  const ad = Math.exp(-1 / (decay * SR));
  const idd = Math.exp(-1 / ((o.indexDecay ?? 0.18) * SR));
  let pc = 0;
  let pm = 0;
  let e = 1;
  let ie = 1;
  for (let i = 0; i < len; i++) {
    const I = (index * ie + 0.25) / (2 * Math.PI);
    out[i] = sin1(pc + I * sin1(pm)) * e;
    pc += inc;
    pm += minc;
    e *= ad;
    ie *= idd;
  }
  return edgeFade(out, 0.002, Math.min(release, len / SR / 2));
}

/**
 * Soft saw (or square) through a lowpass whose cutoff glides from cutoff[0] to cutoff[1].
 * Used for pads and the brassy "win" chord hits. Two detuned copies give a gentle chorus.
 */
function sawVoice(freq, o = {}) {
  const gate = o.gate ?? 0.5;
  const attack = o.attack ?? 0.01;
  const release = o.release ?? 0.12;
  const len = Math.ceil((gate + release) * SR);
  const out = new Float32Array(len);
  const nh = clamp(Math.floor((o.maxHz ?? 9000) / freq), 1, 64);
  const table = bandTable(nh, !!o.square);
  const det = Math.pow(2, (o.detune ?? 0) / 1200);
  const inc1 = (freq * det) / SR;
  const inc2 = freq / det / SR;
  const [c0, c1, ctau] = o.cutoff ?? [3000, 1200, 0.2];
  const q = o.q ?? 0.8;
  const sus = o.sustain ?? 0.8;
  const dd = Math.exp(-1 / ((o.decay ?? 0.3) * SR));
  const svf = new SVF(c0, q);
  let p1 = 0;
  let p2 = 0.37;
  let e = 1 - sus;
  for (let i = 0; i < len; i++) {
    if ((i & 15) === 0) svf.set(c1 + (c0 - c1) * Math.exp(-i / SR / ctau), q);
    const x = o.detune ? (readTable(table, p1) + readTable(table, p2)) * 0.5 : readTable(table, p1);
    p1 += inc1;
    p2 += inc2;
    out[i] = svf.run(x) * (sus + e);
    e *= dd;
  }
  return edgeFade(out, attack, release);
}

/** Low drone with slow beating, for tension. */
function drone(freq, durSec) {
  const len = Math.ceil(durSec * SR);
  const out = new Float32Array(len);
  const parts = [
    [1, 1],
    [2, 0.3],
    [3, 0.08],
  ];
  for (const [r, a] of parts) {
    const i1 = (freq * r) / SR;
    const i2 = (freq * r + 0.13 * r) / SR; // a second copy a fraction of a hertz higher -> slow beating
    let p1 = 0;
    let p2 = 0;
    for (let i = 0; i < len; i++) {
      out[i] += a * 0.5 * (sin1(p1) + sin1(p2));
      p1 += i1;
      p2 += i2;
    }
  }
  for (let i = 0; i < len; i++) out[i] *= 1 - 0.15 * (0.5 + 0.5 * sin1((0.18 * i) / SR - 0.25));
  return edgeFade(out, Math.min(0.8, durSec / 3), Math.min(0.4, durSec / 3));
}

// ---------------------------------------------------------------------------------------------
// 6. Drums and noises (quiet relative to the melody)
// ---------------------------------------------------------------------------------------------

/** Kick: a sine whose pitch sweeps down fast, a tiny click, gentle saturation. */
function kick({ f0 = 150, f1 = 48, pitchTau = 0.035, tau = 0.2, click = 0.1, drive = 1.6 } = {}) {
  const len = Math.ceil(tau * 7 * SR);
  const out = new Float32Array(len);
  const pd = Math.exp(-1 / (pitchTau * SR));
  const ad = Math.exp(-1 / (tau * SR));
  const cd = Math.exp(-1 / (0.004 * SR));
  const norm = Math.tanh(drive);
  let df = f0 - f1;
  let ph = 0;
  let cph = 0;
  let e = 1;
  let ce = click;
  for (let i = 0; i < len; i++) {
    ph += (f1 + df) / SR;
    df *= pd;
    const v = sin1(ph) * e + sin1(cph) * ce;
    cph += 1800 / SR;
    out[i] = Math.tanh(v * drive) / norm;
    e *= ad;
    ce *= cd;
  }
  return edgeFade(out, 0.0008, 0.02);
}

/** Generic filtered-noise hit: noise -> filter -> exponential decay. */
function noiseHit(noise, { filters, tau, len, attack = 0.0008, gain = 1 }) {
  const n = Math.ceil(len * SR);
  const out = new Float32Array(n);
  const d = Math.exp(-1 / (tau * SR));
  let e = gain;
  for (let i = 0; i < n; i++) {
    let x = noise();
    for (const f of filters) x = f.run(x);
    out[i] = x * e;
    e *= d;
  }
  return edgeFade(out, attack, Math.min(0.02, len / 3));
}
const hat = (noise, tau = 0.03) =>
  noiseHit(noise, { filters: [new Biquad("highpass", 7000, 0.7), new Biquad("highpass", 7000, 0.7)], tau, len: Math.min(0.6, tau * 7) });
const shaker = (noise) => {
  const out = noiseHit(noise, { filters: [new Biquad("bandpass", 5500, 1.4)], tau: 0.03, len: 0.12, gain: 1.6 });
  return edgeFade(out, 0.012, 0.02);
};
function snap(noise) {
  const out = noiseHit(noise, { filters: [new Biquad("bandpass", 2300, 2.2)], tau: 0.018, len: 0.12, gain: 2.2, attack: 0.0006 });
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    out[i] += sin1(ph) * 0.4 * Math.exp(-i / SR / 0.006);
    ph += 1900 / SR;
  }
  return edgeFade(out, 0.0006, 0.01);
}
/** Handclap: three quick noise bursts and a short tail, band-passed around 1.1 kHz. */
function clap(noise) {
  const n = Math.ceil(0.3 * SR);
  const out = new Float32Array(n);
  const bp = new Biquad("bandpass", 1150, 1.1);
  const hp = new Biquad("highpass", 500, 0.7);
  const bursts = [0, 0.009, 0.018, 0.027];
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let env = 0;
    for (let b = 0; b < 4; b++) {
      const lt = t - bursts[b];
      if (lt >= 0) env += Math.min(1, lt / 0.0006) * Math.exp(-lt / (b < 3 ? 0.0035 : 0.07)) * (b < 3 ? 0.8 : 1);
    }
    out[i] = bp.run(hp.run(noise())) * env * 2.5;
  }
  return edgeFade(out, 0.0006, 0.02);
}
function snare(noise) {
  const out = noiseHit(noise, { filters: [new Biquad("bandpass", 1800, 0.7)], tau: 0.09, len: 0.3, gain: 1.8 });
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    out[i] += sin1(ph) * 0.5 * Math.exp(-i / SR / 0.05);
    ph += 185 / SR;
  }
  return edgeFade(out, 0.0008, 0.02);
}
function crash(noise, rng) {
  const filters = [new Biquad("highpass", 4500, 0.7), new Biquad("highpass", 4500, 0.7), new Biquad("lowpass", 11000, 0.7)];
  const out = noiseHit(noise, { filters, tau: 0.7, len: 2.0, gain: 0.9 });
  for (let m = 0; m < 6; m++) {
    const f = rng.range(3200, 8800);
    let ph = rng.next();
    for (let i = 0; i < out.length; i++) {
      out[i] += sin1(ph) * 0.06 * Math.exp(-i / SR / 0.5);
      ph += f / SR;
    }
  }
  return edgeFade(out, 0.001, 0.2);
}
/** Wood block / clock tick: two damped resonances and a tiny noise transient. */
function woodTick(noise, freq = 2400) {
  const n = Math.ceil(0.07 * SR);
  const out = new Float32Array(n);
  const hp = new Biquad("highpass", 3000, 0.7);
  let p1 = 0;
  let p2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    out[i] = sin1(p1) * Math.exp(-t / 0.012) + 0.5 * sin1(p2) * Math.exp(-t / 0.006) + 0.4 * hp.run(noise()) * Math.exp(-t / 0.0012);
    p1 += freq / SR;
    p2 += (freq * 1.71) / SR;
  }
  return edgeFade(out, 0.0005, 0.01);
}
/** Rising filtered-noise swell that builds into the next moment. */
function riser(noise, durSec) {
  const n = Math.ceil(durSec * SR);
  const out = new Float32Array(n);
  const svf = new SVF(250, 2.5);
  for (let i = 0; i < n; i++) {
    const u = i / n;
    if ((i & 15) === 0) svf.set(250 * Math.pow(24, u), 2.5);
    svf.run(noise());
    out[i] = svf.bp * svf.k * Math.pow(u, 2.2);
  }
  return edgeFade(out, 0.01, 0.025);
}

// ---------------------------------------------------------------------------------------------
// 7. The song: key, chords and the theme (a 4-bar melody reused across sections)
// ---------------------------------------------------------------------------------------------

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const degToSemi = (d) => 12 * Math.floor(d / 7) + MAJOR[mod(d, 7)];
const KEYS = [
  { name: "C", root: 60 },
  { name: "D", root: 62 },
  { name: "Bb", root: 58 },
  { name: "B", root: 59 },
  { name: "Db", root: 61 },
];
// Triads as semitones above the key's tonic; `root` is the bass note.
const CHORDS = {
  I: { root: 0, tones: [0, 4, 7] },
  ii: { root: 2, tones: [2, 5, 9] },
  iii: { root: 4, tones: [4, 7, 11] },
  IV: { root: 5, tones: [5, 9, 12] },
  V: { root: 7, tones: [7, 11, 14] },
  vi: { root: 9, tones: [9, 12, 16] },
  iv: { root: 5, tones: [5, 8, 12] }, // borrowed minor iv: the "strange" colour of the flip
};
const PROG = {
  main: ["I", "vi", "IV", "V"],
  montage: ["vi", "IV", "I", "V"],
  flip: ["I", "vi", "IV", "iv"],
};
/** Place a chord's tones in the octave nearest to `center` (MIDI), sorted low to high. */
function voicing(key, chord, center) {
  return chord.tones
    .map((t) => {
      let m = key.root + t;
      while (m < center - 6) m += 12;
      while (m > center + 5) m -= 12;
      return m;
    })
    .sort((a, b) => a - b);
}
function chordTonesInRange(key, chord, lo, hi) {
  const pcs = chord.tones.map((t) => mod(t, 12));
  const out = [];
  for (let m = lo; m <= hi; m++) if (pcs.includes(mod(m - key.root, 12))) out.push(m);
  return out;
}
/** The nearest scale note strictly below `m`. */
function stepBelow(key, m) {
  for (let x = m - 1; x > m - 4; x--) if (MAJOR.includes(mod(x - key.root, 12))) return x;
  return m - 2;
}

// Two-bar rhythms on an 8th-note grid: [slot 0..15, length in 8ths].
const RHYTHMS = [
  [[0, 2], [2, 1], [3, 1], [4, 2], [6, 2], [8, 1], [9, 1], [10, 1], [11, 1], [12, 4]],
  [[0, 1], [1, 1], [2, 2], [5, 1], [6, 2], [8, 2], [10, 1], [11, 1], [12, 2], [14, 2]],
  [[0, 3], [3, 1], [4, 1], [5, 1], [6, 2], [8, 3], [11, 1], [12, 4]],
  [[1, 1], [2, 1], [3, 1], [4, 3], [7, 1], [8, 2], [10, 2], [12, 4]],
  [[0, 1], [2, 1], [4, 1], [5, 1], [6, 2], [9, 1], [10, 1], [11, 1], [12, 3], [15, 1]],
];

/**
 * Write the theme: a 2-bar call over I-vi, answered by the same rhythm moved onto IV-V
 * (a diatonic sequence, so chord tones stay chord tones). Degrees count up the major scale
 * from the tonic of octave 4 (7 = the tonic of octave 5).
 */
function makeTheme(rng) {
  const rhythm = rng.pick(RHYTHMS);
  const chordDegs = [
    [0, 2, 4],
    [5, 0, 2],
  ]; // I and vi as scale degrees
  const isChordTone = (d, bar) => chordDegs[bar].includes(mod(d, 7));
  const LO = 7;
  const HI = 13;
  let prev = rng.pick([9, 11, 7]);
  const call = rhythm.map(([slot, len], idx) => {
    const bar = slot >> 3;
    const strong = slot % 4 === 0 || idx === rhythm.length - 1;
    let d;
    if (strong) {
      const cands = [];
      for (let x = LO; x <= HI; x++) if (isChordTone(x, bar)) cands.push(x);
      cands.sort((a, b) => Math.abs(a - prev) - Math.abs(b - prev) || a - b);
      d = cands[0] === prev && cands.length > 1 && rng.chance(0.6) ? cands[1] : cands[0];
    } else {
      d = clamp(prev + rng.pick([1, -1, 1, -1, 2, -2, 0, 1]), LO, HI);
    }
    prev = d;
    return { bar, slot: slot & 7, len, deg: d };
  });
  // Bar 1 (I) moves onto IV by +3 or -4 degrees, whichever keeps the register; bar 2 (vi) onto V by -1.
  const bar1 = call.filter((n) => n.bar === 0).map((n) => n.deg);
  const mean = bar1.reduce((s, d) => s + d, 0) / Math.max(1, bar1.length);
  const shift1 = Math.abs(mean + 3 - 10) <= Math.abs(mean - 4 - 10) ? 3 : -4;
  const answer = call.map((n) => ({ ...n, bar: n.bar + 2, deg: n.deg + (n.bar === 0 ? shift1 : -1) }));
  const last = answer[answer.length - 1];
  last.deg = Math.abs(last.deg - 8) <= Math.abs(last.deg - 11) ? 8 : 11; // end the phrase open, on the V chord
  return [...call, ...answer];
}

// ---------------------------------------------------------------------------------------------
// 8. Section arrangers. Each writes notes into the section context S (see renderSection).
// ---------------------------------------------------------------------------------------------

const STYLE = {
  night: { bpm: 100, swing: 0.6, level: -21 },
  montage: { bpm: 115, swing: 0, level: -19 },
  event: { bpm: 108, swing: 0, level: -19.5 },
  tension: { bpm: 100, swing: 0, level: -24 },
  silence: { bpm: 100, swing: 0, level: null },
  win: { bpm: 115, swing: 0, level: -18.5 },
  flip: { bpm: 100, swing: 0.6, level: -24.5 },
  end: { bpm: 100, swing: 0.6, level: -21 },
};

/** Play bar `b` of the theme with instrument `make(freq, opts)`. */
function playTheme(S, b, make, o) {
  const bar = b % 4;
  let notes = S.theme.filter((n) => n.bar === bar);
  let shift = 0;
  if (o.flip && bar === 3) {
    notes = S.theme.filter((n) => n.bar === 1); // the vi phrase, moved onto the minor iv
    shift = -2;
  }
  for (const n of notes) {
    let midi = S.key.root + degToSemi(n.deg + shift) + 12 * (o.oct || 0);
    if (o.flip && bar === 3 && mod(midi - S.key.root, 12) === 9) midi -= 1; // minor iv lowers the 6th
    const t = S.at(b * 4 + n.slot / 2);
    const gate = Math.max(0.12, n.len * S.beat * 0.5) + (o.ring ?? 0.25);
    S.play(make(hz(midi), { gate, t }), t, o.gain * (n.slot === 0 ? 1 : 0.85), o.pan ?? 0, o.rev ?? 0, o.echo ?? 0);
  }
}

/** "night" and "end": playful swung groove, plucked theme, bouncy bass, soft kick and snaps. */
function arrangeGroove(S, { button = false } = {}) {
  const prog = PROG.main.map((c) => CHORDS[c]);
  const k = S.key.root;
  let buttonAt = Infinity;
  if (button) {
    const beats = Math.floor((S.dur - 0.6) / S.beat);
    if (beats >= 2) {
      buttonAt = beats * S.beat;
      S.limit = buttonAt - (1 - S.swing) * S.beat - 0.005; // stop the groove just before the pickup
    }
  }
  const softKick = () => kick({ f0: 125, f1: 50, tau: 0.16, click: 0.05 });
  for (let b = 0; b < S.bars; b++) {
    const ch = prog[b % 4];
    const next = prog[(b + 1) % 4];
    const B = b * 4;
    S.play(S.hit("kick", softKick), S.at(B), 0.42);
    S.play(S.hit("kick", softKick), S.at(B + 2), 0.36);
    if (b % 2 === 1) S.play(S.hit("kick", softKick), S.at(B + 3.5), 0.22);
    S.play(S.hit("snap", () => snap(S.noise)), S.at(B + 1), 0.18, -0.25, 0.15);
    S.play(S.hit("snap", () => snap(S.noise)), S.at(B + 3), 0.18, -0.25, 0.15);
    for (let e = 0; e < 8; e++) S.play(S.hit("hat", () => hat(S.noise, 0.03)), S.at(B + e / 2), e % 2 ? 0.045 : 0.028, 0.3);

    // Bouncy bass: root, fifth on the "and" of 2, octave on 3, a step into the next chord.
    const r = k - 24 + ch.root;
    const nr = k - 24 + next.root;
    const bass = (m, beat, gate, g) => S.play(Inst.bass(hz(m), { gate, bright: 0.9 }), S.at(B + beat), g);
    bass(r, 0, 0.32, 0.5);
    bass(r + 7, 1.5, 0.18, 0.36);
    bass(r + 12, 2, 0.25, 0.4);
    bass(stepBelow(S.key, nr + (nr < r ? 12 : 0)), 3.5, 0.15, 0.34);

    // Off-beat marimba chords.
    const v = voicing(S.key, ch, k + 7);
    for (const beat of [1.5, 3.5]) v.forEach((m, j) => S.play(Inst.marimba(hz(m)), S.at(B + beat), 0.11, 0.3 - j * 0.15, 0.25));

    // The theme on a soft pluck; on every second phrase a glockenspiel doubles it an octave up.
    playTheme(S, b, (f, o) => Inst.pluck(f, { ...o, decay: 0.5 }), { gain: 0.55, pan: -0.1, rev: 0.25, echo: 0.22 });
    if (Math.floor(b / 4) % 2 === 1) playTheme(S, b, (f, o) => Inst.glock(f, o), { oct: 1, gain: 0.13, pan: 0.3, rev: 0.35 });
  }

  if (isFinite(buttonAt)) {
    // "da-DUM": a V pickup on the swung 8th before, then the tonic button chord.
    const pick = buttonAt - (1 - S.swing) * S.beat;
    voicing(S.key, CHORDS.V, k + 7).forEach((m, j) => S.play(Inst.marimba(hz(m)), pick, 0.16, 0.2 - j * 0.15, 0.25, 0, true));
    S.play(Inst.bass(hz(k - 24 + 7), { gate: 0.12 }), pick, 0.42, 0, 0, 0, true);
    voicing(S.key, CHORDS.I, k + 7).forEach((m, j) => {
      S.play(Inst.marimba(hz(m)), buttonAt, 0.2, 0.25 - j * 0.15, 0.3, 0, true);
      S.play(Inst.pluck(hz(m + 12), { decay: 0.35, gate: 0.3 }), buttonAt, 0.14, -0.2 + j * 0.15, 0.3, 0, true);
    });
    S.play(Inst.bass(hz(k - 24), { gate: 0.3 }), buttonAt, 0.55, 0, 0, 0, true);
    S.play(S.hit("kick", softKick), buttonAt, 0.5, 0, 0, 0, true);
    S.play(S.hit("snap", () => snap(S.noise)), buttonAt, 0.22, -0.2, 0.2, 0, true);
    S.play(Inst.glock(hz(k + 24)), buttonAt, 0.22, 0.25, 0.4, 0, true);
  }
}

/** "montage": four-on-the-floor kick, claps, 8th-note bass ostinato, 16th arpeggios rising each bar. */
function arrangeMontage(S) {
  const prog = PROG.montage.map((c) => CHORDS[c]);
  const k = S.key.root;
  const mKick = () => kick({ f0: 150, f1: 50, tau: 0.19, click: 0.1 });
  const UP = [0, 1, 2, 3, 1, 2, 3, 4, 2, 3, 4, 5, 3, 4, 5, 6];
  for (let b = 0; b < S.bars; b++) {
    const ch = prog[b % 4];
    const B = b * 4;
    for (let q = 0; q < 4; q++) S.play(S.hit("kick", mKick), S.at(B + q), 0.46);
    S.play(S.hit("clap", () => clap(S.noise)), S.at(B + 1), 0.3, -0.1, 0.12);
    S.play(S.hit("clap", () => clap(S.noise)), S.at(B + 3), 0.3, -0.1, 0.12);
    for (let e = 0; e < 8; e++) {
      const open = e % 2 === 1;
      S.play(S.hit(open ? "hatOpen" : "hat", () => hat(S.noise, open ? 0.09 : 0.03)), S.at(B + e / 2), open ? 0.05 : 0.032, 0.25);
    }
    for (let s = 0; s < 16; s++) S.play(S.hit("shaker", () => shaker(S.noise)), S.at(B + s / 4), s % 2 ? 0.022 : 0.032, -0.3);
    if (b % 4 === 3) for (let s = 13; s < 16; s++) S.play(S.hit("clap", () => clap(S.noise)), S.at(B + s / 4), 0.1 + 0.05 * (s - 13), 0.1, 0.1);

    const r = k - 24 + ch.root;
    [0, 0, 12, 0, 0, 12, 0, 7].forEach((o, e) => S.play(Inst.bass(hz(r + o), { gate: 0.13 }), S.at(B + e / 2), e === 0 ? 0.5 : 0.4));

    const tones = chordTonesInRange(S.key, ch, k - 5, k + 40);
    const start = Math.min(tones.length - 7, (b % 4) + 2);
    for (let s = 0; s < 16; s++) {
      const m = tones[clamp(start + UP[s], 0, tones.length - 1)];
      S.play(Inst.pluck(hz(m), { decay: 0.16, bright: 0.65, gate: 0.14 }), S.at(B + s / 4), s % 4 === 0 ? 0.24 : 0.19, s % 2 ? 0.35 : -0.35, 0.15, 0.2);
    }
    voicing(S.key, ch, k + 4).forEach((m) =>
      S.play(sawVoice(hz(m), { gate: 4 * S.beat - 0.05, attack: 0.06, release: 0.15, cutoff: [1400, 700, 0.4], detune: 6, sustain: 0.7 }), S.at(B), 0.05, 0, 0.3),
    );
  }
}

/** "event": bright crowd-day groove: FM-keys chords, doubled claps, tambourine, theme on glockenspiel. */
function arrangeEvent(S) {
  const prog = PROG.main.map((c) => CHORDS[c]);
  const k = S.key.root;
  const eKick = () => kick({ f0: 140, f1: 52, tau: 0.17, click: 0.08 });
  const COMP = [
    [0, 1.2],
    [1.5, 0.4],
    [2, 1.2],
    [3.5, 0.4],
  ];
  for (let b = 0; b < S.bars; b++) {
    const ch = prog[b % 4];
    const B = b * 4;
    for (const beat of [0, 2, 2.5]) S.play(S.hit("kick", eKick), S.at(B + beat), beat === 2.5 ? 0.25 : 0.4);
    for (const beat of [1, 3]) {
      S.play(S.hit("clapA", () => clap(S.noise)), S.at(B + beat), 0.26, -0.35, 0.15);
      S.play(S.hit("clapB", () => clap(S.noise)), S.at(B + beat) + 0.006, 0.22, 0.35, 0.15);
    }
    for (let e = 1; e < 8; e += 2) S.play(S.hit("tamb", () => shaker(S.noise)), S.at(B + e / 2), 0.05, 0.4);

    const r = k - 24 + ch.root;
    [
      [0, 0, 0.3],
      [1.5, 7, 0.16],
      [2, 12, 0.22],
      [3, 7, 0.18],
    ].forEach(([beat, o, gate]) => S.play(Inst.bass(hz(r + o), { gate, bright: 1 }), S.at(B + beat), beat === 0 ? 0.48 : 0.38));

    const v = voicing(S.key, ch, k + 9);
    for (const [beat, len] of COMP) {
      v.forEach((m, j) =>
        S.play(fmKeys(hz(m), { gate: len * S.beat, decay: 0.7, index: 1.4 }), S.at(B + beat), 0.13, -0.25 + j * 0.25, 0.2),
      );
    }
    playTheme(S, b, (f, o) => Inst.glock(f, o), { oct: 1, gain: 0.3, pan: 0.2, rev: 0.3, ring: 0.4 });
  }
}

/** "tension": low drone on vi, a muted pulse, tick-tock, high plinks, a riser into the next section. */
function arrangeTension(S) {
  const k = S.key.root;
  const A = k - 24 + 9;
  S.play(drone(hz(A), S.dur + 0.05), 0, 0.32, 0, 0.2, 0, true);
  S.play(drone(hz(A + 7), S.dur + 0.05), 0, 0.12, 0.2, 0.2, 0, true);
  const heart = () => kick({ f0: 90, f1: 45, tau: 0.14, click: 0.02 });
  for (let b = 0; b < S.bars; b++) {
    const B = b * 4;
    const step = b === S.bars - 1 && S.bars > 1 ? 0.5 : 1;
    for (let q = 0; q < 4; q += step) {
      S.play(Inst.bass(hz(A), { gate: 0.09, bright: 0.6 }), S.at(B + q), 0.38);
      S.play(S.hit(q % 2 ? "tock" : "tick", () => woodTick(S.noise, q % 2 ? 1900 : 2500)), S.at(B + q), 0.17, q % 2 ? 0.2 : -0.2);
    }
    S.play(S.hit("heart", heart), S.at(B), 0.4);
    S.play(S.hit("heart", heart), S.at(B) + 0.16, 0.25);
    if (b % 2 === 0) S.play(Inst.musicBox(hz(b % 4 === 0 ? k + 28 : k + 24)), S.at(B), 0.2, 0.3, 0.5);
  }
  if (S.dur > 2.5) {
    const rd = Math.min(2.2, S.dur * 0.45);
    S.play(riser(S.noise, rd), S.dur - rd, 0.28, 0, 0.2, 0, true);
  }
}

/** "win": brassy chord hits (I .. IV V | I!), crash cymbals, driving drums with a snare roll. */
function arrangeWin(S) {
  const k = S.key.root;
  const HITS = [
    [
      [0, "I", 1.4, true],
      [1.5, "I", 0.4],
      [2, "IV", 0.9],
      [3, "V", 0.9],
    ],
    [
      [0, "I", 2.0, true],
      [3.5, "V", 0.4],
    ],
  ];
  const wKick = () => kick({ f0: 155, f1: 50, tau: 0.18, click: 0.12 });
  for (let b = 0; b < S.bars; b++) {
    const B = b * 4;
    for (const [beat, name, len, big] of HITS[b % 2]) {
      const ch = CHORDS[name];
      const gate = len * S.beat;
      const t = S.at(B + beat);
      const v = voicing(S.key, ch, k + 12);
      v.forEach((m, j) =>
        S.play(sawVoice(hz(m), { gate, attack: 0.012, release: 0.14, cutoff: [4000, 1500, 0.15], detune: 7, sustain: 0.75, decay: 0.25 }), t, 0.13, (j - 1) * 0.3, 0.3),
      );
      S.play(sawVoice(hz(k + ch.root), { gate, attack: 0.012, release: 0.14, cutoff: [3000, 1200, 0.15], detune: 5 }), t, 0.12, 0, 0.2);
      S.play(sawVoice(hz(k - 24 + ch.root), { gate, attack: 0.01, release: 0.1, cutoff: [900, 350, 0.2], sustain: 0.8 }), t, 0.35);
      if (big) {
        S.play(S.hit("crash", () => crash(S.noise, S.rng)), t, 0.07, 0.35, 0.2);
        S.play(Inst.glock(hz(v[v.length - 1] + 12)), t, 0.2, 0.2, 0.35);
      }
    }
    for (const beat of [0, 1, 1.5, 2, 3, 3.5]) S.play(S.hit("kick", wKick), S.at(B + beat), 0.42);
    S.play(S.hit("snare", () => snare(S.noise)), S.at(B + 1), 0.3, 0.05, 0.12);
    S.play(S.hit("snare", () => snare(S.noise)), S.at(B + 3), 0.3, 0.05, 0.12);
    for (let s = 0; s < 16; s++) S.play(S.hit("hat", () => hat(S.noise, 0.025)), S.at(B + s / 4), s % 2 ? 0.022 : 0.034, 0.3);
    if (b % 2 === 1) for (let s = 8; s < 16; s++) S.play(S.hit("snare", () => snare(S.noise)), S.at(B + s / 4), 0.08 + 0.03 * (s - 8), -0.1, 0.12);
  }
}

/** "flip": the theme as a slightly warbly music box over the night chords, with a borrowed minor iv. */
function arrangeFlip(S) {
  const prog = PROG.flip.map((c) => CHORDS[c]);
  const k = S.key.root;
  const wow = (t) => ({ depth: 0.0035, rate: 0.6, phase: t * 0.6 }); // the same slow wobble for every note
  for (let b = 0; b < S.bars; b++) {
    const ch = prog[b % 4];
    const B = b * 4;
    playTheme(S, b, (f, o) => Inst.musicBox(f, { ...o, wow: wow(o.t) }), { oct: 1, gain: 0.5, pan: 0.15, rev: 0.45, flip: true, ring: 0.8 });
    const v = voicing(S.key, ch, k + 12);
    [v[0], v[1], v[2], v[1], v[0], v[1], v[2], v[1]].forEach((m, e) => {
      const t = S.at(B + e / 2);
      S.play(Inst.musicBox(hz(m), { wow: wow(t) }), t, 0.12, e % 2 ? -0.3 : -0.1, 0.4);
    });
    voicing(S.key, ch, k).forEach((m) =>
      S.play(sawVoice(hz(m), { gate: 4 * S.beat, attack: 0.35, release: 0.3, cutoff: [650, 500, 1], detune: 9, sustain: 1 }), S.at(B), 0.045, 0, 0.4),
    );
    S.play(Inst.bass(hz(k - 24 + ch.root), { gate: 1.2, bright: 0.4 }), S.at(B), 0.32);
  }
}

const ARRANGE = {
  night: (S) => arrangeGroove(S),
  end: (S) => arrangeGroove(S, { button: S.isLast }),
  montage: arrangeMontage,
  event: arrangeEvent,
  tension: arrangeTension,
  win: arrangeWin,
  flip: arrangeFlip,
};

/** Clean up the section list: sorted, inside 0..duration, gaps filled with silence, split at "stop" events. */
function planSections(sections, events, duration) {
  const list = (sections || [])
    .map((s) => ({ t0: clamp(+s.t0 || 0, 0, duration), t1: clamp(+s.t1 || 0, 0, duration), kind: SECTION_KINDS.includes(s.kind) ? s.kind : "night" }))
    .filter((s) => s.t1 - s.t0 > 0.01)
    .sort((a, b) => a.t0 - b.t0);
  const plan = [];
  let t = 0;
  for (const s of list) {
    if (s.t0 > t + 0.01) plan.push({ t0: t, t1: s.t0, kind: "silence" });
    const t0 = Math.max(s.t0, t);
    if (s.t1 > t0 + 0.01) plan.push({ ...s, t0 });
    t = Math.max(t, s.t1);
  }
  if (t < duration - 0.01) plan.push({ t0: t, t1: duration, kind: "silence" });
  for (const ev of (events || []).filter((e) => e.kind === "stop")) {
    const i = plan.findIndex((s) => s.kind !== "silence" && ev.t > s.t0 + 0.05 && ev.t < s.t1 - 0.05);
    if (i < 0) continue;
    const s = plan[i];
    plan.splice(i, 1, { ...s, t1: ev.t, stopAfter: true }, { t0: ev.t, t1: s.t1, kind: "silence", afterStop: true });
  }
  return plan;
}

/**
 * Render one section into its own buffers. Bars restart at the section start; the section is balanced
 * to its target loudness and faded out over 40 ms centred on its end (or cut at a "stop").
 */
function renderSection(sec, index, g) {
  const st = STYLE[sec.kind];
  const dur = sec.t1 - sec.t0;
  const tail = sec.stopAfter ? 0.5 : 0.03;
  const len = Math.ceil((dur + tail) * SR) + 2;
  const S = {
    kind: sec.kind,
    dur,
    key: g.key,
    theme: g.theme,
    beat: 60 / st.bpm,
    swing: st.swing,
    rng: makeRng(hashSeed(g.seed, "section", index, sec.kind)),
    noise: makeNoise(hashSeed(g.seed, "noise", index)),
    dry: new Stereo(len),
    send: new Stereo(len),
    echo: new Stereo(len),
    limit: sec.stopAfter ? dur + 0.3 : dur - 0.03, // no note starts after this (seconds into the section)
    isLast: sec.t1 >= g.duration - 0.05,
    pools: new Map(),
    usedEcho: false,
  };
  S.bars = Math.ceil((sec.stopAfter ? dur + 0.3 : dur) / (4 * S.beat));
  /** Beats -> seconds from the section start; off-beat 8ths are pushed late in swung sections. */
  S.at = (beats) => {
    const whole = Math.floor(beats + 1e-9);
    let frac = beats - whole;
    if (S.swing && Math.abs(frac - 0.5) < 1e-6) frac = S.swing;
    return (whole + frac) * S.beat;
  };
  /** Place a note. rev / echo are send amounts. `force` ignores the section's note limit. */
  S.play = (buf, time, gain = 1, pan = 0, rev = 0, echo = 0, force = false) => {
    if (time < -1e-9 || (!force && time >= S.limit)) return;
    const start = Math.round(time * SR);
    S.dry.addMono(buf, start, gain, pan);
    if (rev) S.send.addMono(buf, start, gain * rev, pan);
    if (echo) {
      S.echo.addMono(buf, start, gain * echo, pan);
      S.usedEcho = true;
    }
  };
  /** A small pool of variants for repeated drum hits, so they are not machine-identical. */
  S.hit = (name, make, variants = 3) => {
    let pool = S.pools.get(name);
    if (!pool) {
      pool = { list: Array.from({ length: variants }, () => make()), i: 0 };
      S.pools.set(name, pool);
    }
    return pool.list[pool.i++ % pool.list.length];
  };

  ARRANGE[sec.kind](S);
  if (S.usedEcho) S.dry.addStereo(pingPong(S.echo, 0.75 * S.beat, 0.3), 0, 0.3);

  // Balance this section to its target loudness (measured on dry + some of the reverb send).
  const nDur = Math.round(dur * SR);
  const mL = new Float32Array(nDur);
  const mR = new Float32Array(nDur);
  for (let i = 0; i < nDur && i < len; i++) {
    mL[i] = S.dry.L[i] + 0.5 * S.send.L[i];
    mR[i] = S.dry.R[i] + 0.5 * S.send.R[i];
  }
  const L = integratedLufs([mL, mR], SR);
  const gain = isFinite(L) && st.level != null ? dbToGain(st.level - L) : 1;
  S.dry.scale(gain);
  S.send.scale(gain);

  if (sec.stopAfter) {
    // Keep what would have played next: the tape-stop effect slows it down to a halt.
    const n = Math.min(len - nDur, Math.round(0.45 * SR));
    S.tapeSource = new Stereo(n);
    S.tapeSource.L.set(S.dry.L.subarray(nDur, nDur + n));
    S.tapeSource.R.set(S.dry.R.subarray(nDur, nDur + n));
    fadeOutFrom(S.dry, nDur, 0.015);
    fadeOutFrom(S.send, nDur, 0.015);
  } else {
    fadeOutFrom(S.dry, nDur - Math.round(0.02 * SR), 0.04);
    fadeOutFrom(S.send, nDur - Math.round(0.02 * SR), 0.04);
  }
  return S;
}

/** Record / tape stop: replay the music while the speed falls to zero (pitch drops, sound darkens). */
function tapeStop(src, T = 0.42) {
  const n = Math.ceil(T * SR);
  const out = new Stereo(n);
  let pos = 0;
  let lpL = 0;
  let lpR = 0;
  for (let i = 0; i < n; i++) {
    const speed = Math.pow(1 - i / n, 1.4);
    const j = pos | 0;
    const f = pos - j;
    const l = j + 1 < src.length ? src.L[j] + (src.L[j + 1] - src.L[j]) * f : 0;
    const r = j + 1 < src.length ? src.R[j] + (src.R[j + 1] - src.R[j]) * f : 0;
    const a = 0.04 + 0.96 * speed; // the slower it turns, the darker it gets
    lpL += (l - lpL) * a;
    lpR += (r - lpR) * a;
    out.L[i] = lpL;
    out.R[i] = lpR;
    pos += speed;
  }
  return edgeFadeStereo(out, 0.015, 0.08); // the 15 ms fade-in crossfades with the music fading out
}

/** Quiet room tone (soft low rumble plus a whisper of air) for "silence" sections. */
function addRoomTone(music, t0, t1, seed) {
  const i0 = Math.round(t0 * SR);
  const i1 = Math.min(music.length, Math.round(t1 * SR));
  const ramp = Math.round(0.04 * SR);
  for (let ch = 0; ch < 2; ch++) {
    const noise = makeNoise(hashSeed(seed, "room", t0, ch));
    const lp = new Biquad("lowpass", 380, 0.7);
    const hp = new Biquad("highpass", 3000, 0.7);
    const dst = ch ? music.R : music.L;
    for (let i = i0; i < i1; i++) {
      const env = Math.min(1, (i - i0) / ramp, (i1 - i) / ramp);
      dst[i] += (lp.run(noise()) * 0.012 + hp.run(noise()) * 0.0008) * raisedCos(env);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// 9. Crowd voices: a glottal pulse (or breath) through three vocal-tract resonances
// ---------------------------------------------------------------------------------------------

// Vowel formants (Hz) for an adult voice; smaller vocal tracts scale them up.
const VOWELS = {
  a: [780, 1200, 2500],
  ae: [700, 1650, 2450],
  e: [530, 1850, 2500],
  i: [310, 2250, 2950],
  o: [520, 900, 2400],
  u: [340, 850, 2250],
  uh: [620, 1150, 2450],
};
const FORMANT_BW = [90, 110, 170, 260]; // the 4th formant (about 1.38 x F3) adds breath and presence
const scaleVowel = (v, k, rng, jitter = 0.05) => v.map((f) => f * k * (rng ? rng.range(1 - jitter, 1 + jitter) : 1));

/**
 * Render one voice from a list of syllables (sorted, not overlapping):
 *   { t, dur, f0: [[u, Hz]...], vowel: [[u, [F1,F2,F3]]...], h: breathy onset (s), amp,
 *     breathy: 0..1, voiced: false for breath only, shape: "inhale", vib: { rate, depth } }
 * The pulse has jitter and shimmer and the onsets are breathy, so a crowd of these does not buzz.
 */
function renderVoice(syl, noise, o = {}) {
  const end = Math.max(...syl.map((s) => s.t + s.dur)) + 0.05;
  const n = Math.ceil(end * SR);
  const out = new Float32Array(n);
  const jitter = o.jitter ?? 0.012;
  const shimmer = o.shimmer ?? 0.08;
  const NF = FORMANT_BW.length;
  const A = new Float64Array(NF);
  const B = new Float64Array(NF);
  const C = new Float64Array(NF);
  const y1 = new Float64Array(NF);
  const y2 = new Float64Array(NF);
  let k = 0;
  let phase = 0;
  let gPrev = 0;
  let jit = 1;
  let shim = 1;
  const i0 = Math.max(0, Math.floor(syl[0].t * SR));
  for (let i = i0; i < n; i++) {
    const t = i / SR;
    while (k < syl.length - 1 && t >= syl[k + 1].t) k++;
    const s = syl[k];
    const lt = t - s.t;
    const D = s.dur;
    const u = clamp(lt / D, 0, 1);
    if ((i - i0) % 32 === 0) {
      const F = pw(s.vowel, u);
      const bwMul = 1 + (s.breathy || 0);
      for (let r = 0; r < NF; r++) {
        const bw = FORMANT_BW[r] * bwMul;
        const f = r < 3 ? F[r] : F[2] * 1.38;
        C[r] = -Math.exp((-2 * Math.PI * bw) / SR);
        B[r] = 2 * Math.exp((-Math.PI * bw) / SR) * Math.cos((2 * Math.PI * Math.min(f, SR * 0.45)) / SR);
        A[r] = 1 - B[r] - C[r];
      }
    }
    let vAmp = 0;
    let aAmp = 0;
    if (lt >= 0 && lt <= D) {
      const rel = Math.min(0.06, D * 0.35);
      const off = lt > D - rel ? raisedCos(1 - (lt - (D - rel)) / rel) : 1;
      const h = s.h || 0;
      const breathy = s.breathy ?? 0.15;
      if (s.voiced !== false) vAmp = smooth01((lt - h * 0.6) / 0.02) * off;
      if (s.shape === "inhale") aAmp = smooth01(lt / 0.025) * (1 - 0.7 * u) * off;
      else aAmp = smooth01(lt / 0.008) * (lt < h ? 1 : breathy + (1 - breathy) * Math.max(0, 1 - (lt - h) / 0.03) * (h > 0 ? 1 : 0)) * off;
    }
    let f0 = pw(s.f0 || [[0, 120]], u) * jit;
    if (s.vib) f0 *= 1 + s.vib.depth * sin1(s.vib.rate * lt);
    phase += f0 / SR;
    if (phase >= 1) {
      phase -= 1;
      jit = 1 + jitter * (noise() + noise() + noise()) * 0.6;
      shim = Math.max(0.3, 1 + shimmer * (noise() + noise() + noise()) * 0.6);
    }
    // Rosenberg glottal pulse: opens over 42% of the period, closes over 18%, then rests.
    const g = phase < 0.42 ? 0.5 - 0.5 * sin1(phase / 0.84 + 0.25) : phase < 0.6 ? sin1((phase - 0.42) / 0.72 + 0.25) : 0;
    const dg = (g - gPrev) * (SR / f0) * 0.12; // the flow derivative is what we hear (lip radiation)
    gPrev = g;
    const amp = s.amp ?? 1;
    let x = vAmp * shim * amp * dg + (aAmp * 0.5 + vAmp * (s.breathy || 0) * 0.2) * amp * noise();
    for (let r = 0; r < NF; r++) {
      const y = A[r] * x + B[r] * y1[r] + C[r] * y2[r];
      y2[r] = y1[r];
      y1[r] = y;
      x = y;
    }
    out[i] = x;
  }
  // Normalise each voice to the same RMS; the caller sets the voice's level.
  let sum = 0;
  let cnt = 0;
  for (let i = i0; i < n; i++) {
    if (out[i] !== 0) {
      sum += out[i] * out[i];
      cnt++;
    }
  }
  const rms = Math.sqrt(sum / Math.max(1, cnt));
  if (rms > 0) for (let i = 0; i < n; i++) out[i] *= 0.1 / rms;
  return out;
}

/** Diffuse crowd noise floor (band-limited pink noise with slow swells), added in place. */
function addCrowdFloor(out, noise, rng, level, total, lpHz = 2200) {
  const n = Math.min(out.length, Math.ceil(total * SR));
  for (let ch = 0; ch < 2; ch++) {
    const pink = makePink(noise);
    const hp = new Biquad("highpass", 250, 0.7);
    const lp = new Biquad("lowpass", lpHz, 0.7);
    const rate = rng.range(0.8, 2.2);
    const ph0 = rng.next();
    const dst = ch ? out.R : out.L;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const env = Math.min(1, u / 0.08) * Math.min(1, (1 - u) / 0.4);
      dst[i] += lp.run(hp.run(pink())) * level * env * (1 + 0.35 * sin1(ph0 + (rate * i) / SR));
    }
  }
}

/**
 * Applause: many tiny hand claps at random (Poisson) times. rate(t) = claps per second, at most maxRate.
 * Times are drawn at maxRate and kept with probability rate(t) / maxRate ("thinning").
 */
function addApplause(out, noise, rng, total, rate, level, maxRate = 200) {
  let t = 0;
  for (;;) {
    t += -Math.log(1 - rng.next()) / maxRate;
    if (t >= total) break;
    if (rng.next() * maxRate > rate(t)) continue;
    const bp = new Biquad("bandpass", rng.range(900, 2600), rng.range(1.2, 2.5));
    const lp = new Biquad("lowpass", 8000, 0.7);
    const tau = rng.range(0.003, 0.008);
    const n = Math.ceil(tau * 7 * SR);
    const c = new Float32Array(n);
    for (let i = 0; i < n; i++) c[i] = lp.run(bp.run(noise())) * Math.exp(-i / SR / tau);
    edgeFade(c, 0.0005, 0.002);
    const u = t / total;
    const env = Math.min(1, u / 0.1) * Math.min(1, (1 - u) / 0.35);
    out.addMono(c, Math.round(t * SR), level * env * rng.range(0.4, 1) * 3, rng.range(-0.9, 0.9));
  }
}

// ---------------------------------------------------------------------------------------------
// 10. Sound effects. Each returns { buf: Stereo, rev: reverb send amount }.
// ---------------------------------------------------------------------------------------------

// Target "loudest moment" (max momentary loudness, LUFS) of each effect at gain 1.
const SFX_LEVEL = {
  whoosh: -24, pop: -27, ding: -23, thud: -23, stop: -22, laugh: -21, cheer: -20, gasp: -23, murmur: -26, swish: -25,
  kick: -24, bounce: -24, click: -30, snore: -23, beep: -25, chime: -23, tick: -31, boing: -23, sparkle: -23, catch: -21,
};

const SFX = {
  /** Air swish for a fast camera move: band-passed noise sweeping up then down, panning across. */
  whoosh({ noise }) {
    const n = Math.ceil(0.35 * SR);
    const out = new Stereo(n);
    const svf = new SVF(400, 1.3);
    const body = new Biquad("lowpass", 500, 0.7);
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const shape = u < 0.55 ? u / 0.55 : 1 - ((u - 0.55) / 0.45) * 0.6;
      if ((i & 15) === 0) svf.set(350 * Math.pow(9, shape), 1.3);
      const amp = u < 0.55 ? Math.pow(u / 0.55, 1.8) : Math.pow(1 - (u - 0.55) / 0.45, 1.6);
      const x = noise();
      svf.run(x);
      const v = (svf.bp * svf.k + body.run(x) * 0.35) * amp;
      const a = ((-0.6 + 1.2 * u + 1) * Math.PI) / 4;
      out.L[i] = v * Math.cos(a);
      out.R[i] = v * Math.sin(a);
    }
    return { buf: edgeFadeStereo(out, 0.002, 0.01), rev: 0.1 };
  },

  /** Small bubbly pop: a quick upward chirp with a tiny click. */
  pop({ noise, rng }) {
    const n = Math.ceil(0.12 * SR);
    const out = new Float32Array(n);
    const base = 300 * rng.range(0.85, 1.15);
    const hp = new Biquad("highpass", 2500, 0.7);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      ph += (base + base * 3.6 * (1 - Math.exp(-t / 0.02))) / SR;
      out[i] = sin1(ph) * Math.exp(-t / 0.028) + 0.25 * hp.run(noise()) * Math.exp(-t / 0.0008);
    }
    return { buf: monoToStereo(edgeFade(out, 0.0008, 0.02), rng.range(-0.15, 0.15)), rev: 0.08 };
  },

  /** Bright bell "ding" on the key's major third, two copies spread a little in stereo. */
  ding({ key }) {
    const f = hz(key.root + 28);
    const out = new Stereo(Math.ceil(2.5 * SR));
    out.addMono(Inst.bell(f), 0, 0.7, -0.25);
    out.addMono(Inst.bell(f * 1.0012), 0, 0.7, 0.25);
    return { buf: out, rev: 0.35 };
  },

  /** Soft low hit. */
  thud({ noise }) {
    const out = kick({ f0: 80, f1: 46, pitchTau: 0.04, tau: 0.12, click: 0, drive: 1.3 });
    const lp = new Biquad("lowpass", 350, 0.7);
    for (let i = 0; i < out.length; i++) out[i] += 0.4 * lp.run(noise()) * Math.exp(-i / SR / 0.03);
    return { buf: monoToStereo(edgeFade(out, 0.002, 0.03)), rev: 0.05 };
  },

  /** Record scratch: band-passed noise rubbed back and forth, plus a falling "brake" tone. */
  stop({ noise }) {
    const n = Math.ceil(0.34 * SR);
    const out = new Float32Array(n);
    const svf = new SVF(500, 3.5);
    const lp = new Biquad("lowpass", 1400, 0.7);
    const table = bandTable(12);
    const fc = [[0, 500], [0.05, 2800], [0.11, 450], [0.17, 2300], [0.25, 320], [0.34, 260]];
    const amp = [[0, 0], [0.01, 1], [0.05, 0.8], [0.06, 0.3], [0.08, 1], [0.11, 0.6], [0.12, 0.25], [0.14, 0.9], [0.17, 0.5], [0.2, 0.7], [0.34, 0]];
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      if ((i & 15) === 0) svf.set(pw(fc, t), 3.5);
      svf.run(noise());
      const brakeF = 420 * Math.pow(60 / 420, t / 0.34);
      ph += brakeF / SR;
      out[i] = svf.bp * svf.k * pw(amp, t) * 1.4 + lp.run(readTable(table, ph)) * 0.25 * (1 - t / 0.34);
    }
    return { buf: monoToStereo(edgeFade(out, 0.001, 0.03)), rev: 0.06 };
  },

  /**
   * Crowd laughing: 20-30 voices of breathy "ha-ha" runs at random pitches over a crowd noise floor.
   * A few lead laughers are louder and start together, so the "ha-ha" rhythm stays audible;
   * the rest are quieter and spread out, so it reads as a crowd.
   */
  laugh({ noise, rng }) {
    const total = rng.range(1.7, 2.3);
    const out = new Stereo(Math.ceil((total + 0.3) * SR));
    const voices = rng.int(22, 28);
    const leads = 4;
    for (let v = 0; v < voices; v++) {
      const lead = v < leads;
      const f0 = rng.range(140, 320);
      const tract = 1 + ((f0 - 140) / 180) * 0.22 + rng.range(-0.04, 0.04); // higher voices, smaller tracts
      const F = scaleVowel(VOWELS[rng.pick(["a", "a", "a", "ae", "uh", "e", "o"])], tract, rng);
      const r = rng.next();
      let t = lead ? rng.range(0.02, 0.12) : r < 0.45 ? rng.range(0, 0.2) : r < 0.85 ? rng.range(0.2, 0.55) : rng.range(0.55, 0.95);
      const rate = rng.range(4.3, 6.0); // "ha"s per second
      const count = lead ? rng.int(6, 10) : rng.int(3, 8);
      const amp0 = lead ? rng.range(0.85, 1) : rng.range(0.25, 0.55);
      const syl = [];
      for (let h = 0; h < count && t < total - 0.2; h++) {
        const dur = (1 / rate) * rng.range(0.5, 0.68);
        const fs = f0 * (1.08 - 0.03 * h) * rng.range(0.96, 1.04);
        syl.push({
          t,
          dur,
          f0: [[0, fs], [0.3, fs * 1.02], [1, fs * rng.range(0.8, 0.92)]],
          vowel: [[0, F], [1, F.map((x, j) => x * (j === 0 ? 0.93 : 0.98))]],
          h: rng.range(0.028, 0.05),
          amp: (1 - (0.5 * h) / count) * rng.range(0.8, 1.1),
          breathy: rng.range(0.12, 0.3),
        });
        t += (1 / rate) * rng.range(0.85, 1.15);
      }
      if (!syl.length) continue;
      if (rng.chance(lead ? 0.6 : 0.2)) {
        // a quick high in-breath at the end of the run
        syl.push({ t: t + 0.03, dur: rng.range(0.12, 0.18), voiced: false, shape: "inhale", amp: 0.5, breathy: 1, vowel: [[0, scaleVowel([420, 1900, 2900], tract)], [1, scaleVowel([380, 2100, 3000], tract)]] });
      }
      out.addMono(renderVoice(syl, noise), 0, amp0, rng.range(-0.8, 0.8));
    }
    addCrowdFloor(out, noise, rng, 0.06, total);
    return { buf: edgeFadeStereo(out, 0.005, 0.15), rev: 0.22 };
  },

  /** Crowd cheer: a roar, applause, and many "yeah" / "whoo" / "hey" voices. */
  cheer({ noise, rng }) {
    const total = rng.range(2.3, 2.9);
    const out = new Stereo(Math.ceil((total + 0.2) * SR));
    addCrowdFloor(out, noise, rng, 0.35, total, 3000);
    addApplause(out, noise, rng, total, (t) => 160 * Math.min(1, 0.15 + t / 0.25), 0.5);
    const voices = rng.int(22, 28);
    for (let v = 0; v < voices; v++) {
      const type = rng.pick(["yeah", "yeah", "whoo", "whoo", "hey"]);
      const tract = rng.range(0.98, 1.22);
      const syl = [];
      let t = Math.pow(rng.next(), 1.6) * (total - 1.0);
      const reps = rng.chance(0.3) ? 2 : 1;
      for (let rI = 0; rI < reps; rI++) {
        if (type === "yeah") {
          const b = rng.range(180, 330);
          const dur = rng.range(0.4, 0.65);
          syl.push({
            t, dur, h: 0, breathy: 0.25, amp: rng.range(0.6, 1),
            f0: [[0, b * 1.05], [0.3, b * 1.15], [1, b * 0.82]],
            vowel: [[0, scaleVowel(VOWELS.i, tract)], [0.3, scaleVowel(VOWELS.ae, tract)], [1, scaleVowel(VOWELS.a, tract)]],
          });
          t += dur + rng.range(0.1, 0.3);
        } else if (type === "whoo") {
          const b = rng.range(330, 620);
          const dur = rng.range(0.55, 1.1);
          syl.push({
            t, dur, h: 0.05, breathy: 0.3, amp: rng.range(0.5, 0.9), vib: { rate: 5.5, depth: 0.025 },
            f0: [[0, b * 0.9], [0.35, b * 1.12], [1, b * 0.85]],
            vowel: [[0, scaleVowel(VOWELS.u, tract)], [1, scaleVowel([420, 900, 2400], tract)]],
          });
          t += dur + rng.range(0.1, 0.3);
        } else {
          const b = rng.range(200, 340);
          syl.push({
            t, dur: 0.3, h: 0.04, breathy: 0.2, amp: rng.range(0.6, 1),
            f0: [[0, b], [1, b * 0.85]],
            vowel: [[0, scaleVowel(VOWELS.e, tract)], [1, scaleVowel(VOWELS.i, tract)]],
          });
          t += 0.3 + rng.range(0.15, 0.4);
        }
      }
      const valid = syl.filter((s) => s.t + s.dur < total);
      if (!valid.length) continue;
      out.addMono(renderVoice(valid, noise), 0, rng.range(0.5, 0.9), rng.range(-0.85, 0.85));
    }
    return { buf: edgeFadeStereo(out, 0.01, 0.4), rev: 0.25 };
  },

  /** Crowd gasp: a short sharp inhale from many people, some ending in a soft "oh". */
  gasp({ noise, rng }) {
    const out = new Stereo(Math.ceil(0.85 * SR));
    for (let v = 0; v < 18; v++) {
      const tract = rng.range(0.95, 1.2);
      const t = rng.range(0, 0.06);
      const dur = rng.range(0.22, 0.34);
      const syl = [
        {
          t, dur, voiced: false, shape: "inhale", amp: rng.range(0.6, 1), breathy: 1,
          vowel: [[0, scaleVowel([600, 1250, 2700], tract, rng)], [1, scaleVowel([700, 1350, 2800], tract, rng)]],
        },
      ];
      if (rng.chance(0.4)) {
        const b = rng.range(150, 300);
        syl.push({
          t: t + dur + 0.03, dur: rng.range(0.25, 0.35), h: 0.02, breathy: 0.5, amp: 0.35,
          f0: [[0, b * 1.1], [1, b * 0.8]], vowel: [[0, scaleVowel(VOWELS.o, tract)], [1, scaleVowel(VOWELS.o, tract)]],
        });
      }
      out.addMono(renderVoice(syl, noise), 0, rng.range(0.5, 0.9), rng.range(-0.8, 0.8));
    }
    return { buf: edgeFadeStereo(out, 0.003, 0.1), rev: 0.2 };
  },

  /** Crowd chatter: many voices babbling random syllables, softened as if heard across a room. */
  murmur({ noise, rng }) {
    const total = 2.0;
    const out = new Stereo(Math.ceil((total + 0.1) * SR));
    const names = Object.keys(VOWELS);
    for (let v = 0; v < 16; v++) {
      const base = rng.range(95, 250);
      const tract = 0.95 + ((base - 95) / 155) * 0.22;
      const syl = [];
      let t = rng.range(-0.3, 0.2);
      while (t < total - 0.25) {
        const words = rng.int(2, 4);
        const decl = rng.range(1.05, 1.15);
        for (let w = 0; w < words; w++) {
          const dur = rng.range(0.09, 0.2);
          const f = base * (decl - 0.06 * w) * rng.range(0.94, 1.06);
          const F = scaleVowel(VOWELS[rng.pick(names)], tract, rng);
          if (t >= 0 && t + dur < total) {
            syl.push({
              t, dur, h: rng.chance(0.6) ? rng.range(0.015, 0.04) : 0, breathy: 0.2, amp: rng.range(0.5, 1),
              f0: [[0, f], [1, f * rng.range(0.92, 1.04)]], vowel: [[0, F], [1, F]],
            });
          }
          t += dur;
        }
        t += rng.range(0.08, 0.35);
      }
      if (!syl.length) continue;
      out.addMono(renderVoice(syl, noise), 0, rng.range(0.5, 0.9), rng.range(-0.85, 0.85));
    }
    addCrowdFloor(out, noise, rng, 0.04, total, 1800);
    for (const ch of [out.L, out.R]) {
      const lp = new Biquad("lowpass", 2800, 0.7);
      for (let i = 0; i < ch.length; i++) ch[i] = lp.run(ch[i]);
    }
    return { buf: edgeFadeStereo(out, 0.25, 0.4), rev: 0.25 };
  },

  /** Ball through a net: bright rustling noise with a fast attack. */
  swish({ noise, rng }) {
    const n = Math.ceil(0.45 * SR);
    const out = new Stereo(n);
    const hp = new Biquad("highpass", 2200, 0.7);
    const svf = new SVF(3000, 0.8);
    let grain = 1;
    let target = 1;
    let next = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      if ((i & 15) === 0) svf.set(3000 + 4000 * Math.min(1, t / 0.2), 0.8);
      if (i >= next) {
        target = rng.range(0.25, 1);
        next = i + Math.round(rng.range(0.0015, 0.004) * SR);
      }
      grain += (target - grain) * 0.08;
      svf.run(hp.run(noise()));
      const env = smooth01(t / 0.018) * Math.exp(-Math.max(0, t - 0.018) / 0.11);
      const v = svf.bp * svf.k * env * grain;
      const a = ((0.25 - 0.5 * (t / 0.45) + 1) * Math.PI) / 4;
      out.L[i] = v * Math.cos(a);
      out.R[i] = v * Math.sin(a);
    }
    return { buf: edgeFadeStereo(out, 0.001, 0.03), rev: 0.12 };
  },

  /** Ball kick: a thump plus a leather slap. */
  kick({ noise }) {
    const out = kick({ f0: 140, f1: 65, pitchTau: 0.012, tau: 0.07, click: 0, drive: 1.4 });
    const slap = new Biquad("bandpass", 1300, 0.9);
    const leather = new Biquad("bandpass", 500, 2);
    for (let i = 0; i < out.length; i++) {
      const t = i / SR;
      const x = noise();
      out[i] += 0.6 * slap.run(x) * Math.exp(-t / 0.008) + 0.3 * leather.run(x) * Math.exp(-t / 0.02);
    }
    return { buf: monoToStereo(edgeFade(out, 0.0008, 0.03)), rev: 0.06 };
  },

  /** Basketball bounce: low thump, a hollow ring and a short slap. */
  bounce({ noise }) {
    const n = Math.ceil(0.3 * SR);
    const out = new Float32Array(n);
    const slap = new Biquad("bandpass", 1800, 1);
    let p1 = 0;
    let p2 = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      p1 += (80 + 15 * Math.exp(-t / 0.02)) / SR;
      p2 += (270 + 20 * Math.exp(-t / 0.03)) / SR;
      out[i] = sin1(p1) * Math.exp(-t / 0.06) + 0.6 * sin1(p2) * Math.exp(-t / 0.05) + 0.4 * slap.run(noise()) * Math.exp(-t / 0.004);
    }
    return { buf: monoToStereo(edgeFade(out, 0.0008, 0.03)), rev: 0.08 };
  },

  /** UI click: a short tick and a softer release tick. */
  click({ noise }) {
    const n = Math.ceil(0.07 * SR);
    const out = new Float32Array(n);
    const hp = new Biquad("highpass", 4000, 0.7);
    let p1 = 0;
    let p2 = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const t2 = t - 0.03;
      out[i] = sin1(p1) * Math.exp(-t / 0.005) + 0.5 * hp.run(noise()) * Math.exp(-t / 0.0012);
      if (t2 >= 0) out[i] += 0.5 * sin1(p2) * Math.exp(-t2 / 0.004) * Math.min(1, t2 / 0.0005);
      p1 += 1700 / SR;
      if (t2 >= 0) p2 += 2300 / SR;
    }
    return { buf: monoToStereo(edgeFade(out, 0.0005, 0.01)), rev: 0.03 };
  },

  /** Cartoon snore: a rattly in-breath, then a soft whistle out. */
  snore({ noise }) {
    const n = Math.ceil(1.5 * SR);
    const out = new Float32Array(n);
    const lp = new Biquad("lowpass", 1100, 0.9);
    const r1 = new Biquad("bandpass", 420, 3);
    const r2 = new Biquad("bandpass", 950, 4);
    const hp = new Biquad("highpass", 1500, 0.7);
    const inEnd = Math.round(0.85 * SR);
    let ph = 0;
    for (let i = 0; i < inEnd; i++) {
      const u = i / inEnd;
      ph += (34 + 18 * u) / SR; // the soft palate flutters 34-52 times a second
      const p = ph - Math.floor(ph);
      const pulse = Math.exp(-p * 9);
      const x = noise() * (0.25 + pulse) + (p < 0.12 ? Math.sin((Math.PI * p) / 0.12) : 0) * 0.8;
      out[i] = lp.run(r1.run(x) + 0.6 * r2.run(x) + 0.15 * x) * Math.pow(Math.sin(Math.PI * u), 0.7);
    }
    const w0 = Math.round(0.9 * SR);
    const w1 = Math.round(1.48 * SR);
    let wp = 0;
    for (let i = w0; i < w1; i++) {
      const v = (i - w0) / (w1 - w0);
      wp += (1500 - 500 * v + 40 * Math.sin((2 * Math.PI * 6 * i) / SR)) / SR;
      out[i] += (sin1(wp) * 0.35 + hp.run(noise()) * 0.12) * Math.pow(Math.sin(Math.PI * v), 1.2);
    }
    return { buf: monoToStereo(edgeFade(out, 0.01, 0.03)), rev: 0.1 };
  },

  /** Game console bleep-bloop: two soft square tones, high then low. */
  beep({ key }) {
    const out = new Float32Array(Math.ceil(0.26 * SR));
    const tone = (midi, t0, glide) => {
      const f = hz(midi);
      const table = bandTable(Math.max(1, Math.floor(5000 / f)), true);
      const i0 = Math.round(t0 * SR);
      const n = Math.round(0.075 * SR);
      const buf = new Float32Array(n);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        buf[i] = readTable(table, ph);
        ph += (f * (glide && i > n * 0.6 ? Math.pow(2, (-1 * (i - n * 0.6)) / (n * 0.4) / 12) : 1)) / SR;
      }
      edgeFade(buf, 0.004, 0.006);
      for (let i = 0; i < n && i0 + i < out.length; i++) out[i0 + i] += buf[i];
    };
    tone(key.root + 31, 0, false);
    tone(key.root + 24, 0.1, true);
    let lp = 0;
    for (let i = 0; i < out.length; i++) out[i] = lp += (out[i] - lp) * 0.45; // gentle lowpass
    return { buf: monoToStereo(out), rev: 0.08 };
  },

  /** Phone notification: two glassy FM bell notes rising a fourth. */
  chime({ key }) {
    const out = new Stereo(Math.ceil(1.6 * SR));
    out.addMono(fmKeys(hz(key.root + 31), { ratio: 3.5, index: 1.8, indexDecay: 0.12, decay: 0.45, gate: 1.2 }), 0, 0.6, -0.15);
    out.addMono(fmKeys(hz(key.root + 36), { ratio: 3.5, index: 1.8, indexDecay: 0.12, decay: 0.6, gate: 1.3 }), Math.round(0.12 * SR), 0.6, 0.15);
    return { buf: out, rev: 0.3 };
  },

  /** Clock tick. */
  tick({ noise }) {
    const out = woodTick(noise, 2600);
    const low = woodTick(noise, 1300);
    for (let i = 0; i < out.length; i++) out[i] = out[i] * 0.8 + low[i] * 0.3;
    return { buf: monoToStereo(out), rev: 0.05 };
  },

  /** Cartoon spring: a twangy tone whose pitch and "wah" wobble and settle. */
  boing() {
    const n = Math.ceil(0.8 * SR);
    const out = new Float32Array(n);
    const table = bandTable(14);
    const svf = new SVF(600, 5);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const wob = Math.exp(-t / 0.28);
      const f0 = 150 * (1 + 0.3 * (1 - Math.exp(-t / 0.06))) * (1 + 0.1 * wob * sin1(13 * t));
      ph += f0 / SR;
      const x = readTable(table, ph);
      if ((i & 15) === 0) svf.set(f0 * (2.5 + 3 * wob * (0.5 + 0.5 * sin1(13 * t + 0.25))), 5);
      const lp = svf.run(x);
      out[i] = (svf.bp * svf.k + 0.25 * lp) * Math.exp(-t / 0.32);
    }
    return { buf: monoToStereo(edgeFade(out, 0.003, 0.04)), rev: 0.12 };
  },

  /** Magic shimmer: a swirl of glockenspiel notes on the pentatonic scale, airy shimmer, soft high chord. */
  sparkle({ noise, rng, key }) {
    const total = 1.6;
    const out = new Stereo(Math.ceil((total + 1) * SR));
    const penta = [0, 2, 4, 7, 9];
    const notes = [];
    for (let m = key.root + 24; m <= key.root + 48; m++) if (penta.includes(mod(m - key.root, 12))) notes.push(m);
    const count = 16;
    for (let i = 0; i < count; i++) {
      const u = i / (count - 1);
      const t = 1.05 * Math.pow(u, 1.25);
      const idx = clamp(Math.round(u * (notes.length - 1)) + rng.int(-1, 1), 0, notes.length - 1);
      out.addMono(Inst.glock(hz(notes[idx]), { decayScale: 0.45 }), Math.round(t * SR), rng.range(0.25, 0.5), rng.range(-0.7, 0.7));
    }
    for (let ch = 0; ch < 2; ch++) {
      const hp = new Biquad("highpass", 9000, 0.7);
      const dst = ch ? out.R : out.L;
      const n = Math.round(total * SR);
      for (let i = 0; i < n; i++) {
        const u = i / n;
        dst[i] += hp.run(noise()) * 0.05 * Math.sin(Math.PI * u) * (0.5 + 0.5 * sin1((23 * i) / SR + ch * 0.5));
      }
    }
    for (const iv of [36, 40, 43]) {
      const pad = additive(hz(key.root + iv), [{ r: 1, a: 1, tau: 0.9 }], { attack: 0.3, release: 0.4, maxLen: 1.6 });
      out.addMono(pad, 0, 0.05, iv === 40 ? 0 : iv === 36 ? -0.4 : 0.4);
    }
    return { buf: out, rev: 0.5 };
  },

  /** The story's signature catch-sound: the same 3-note motif every time (chosen by the seed). */
  catch({ key, seed }) {
    const MOTIFS = [
      [7, 12, 16],
      [4, 7, 12],
      [0, 4, 7],
      [12, 7, 16],
      [7, 9, 12],
      [16, 14, 12],
    ];
    const motif = MOTIFS[hashSeed(seed, "catch") % MOTIFS.length];
    const out = new Stereo(Math.ceil(1.5 * SR));
    motif.forEach((st, i) => {
      const f = hz(key.root + 12 + st);
      const start = Math.round(i * 0.11 * SR);
      const g = i === 2 ? 1.15 : 0.85;
      out.addMono(Inst.marimba(f), start, g, -0.2 + 0.2 * i);
      out.addMono(Inst.glock(f * 2, { decayScale: 0.6 }), start, 0.22 * g, 0.2 - 0.2 * i);
      out.addMono(Inst.pluck(f, { decay: 0.3 }), start, 0.3 * g, 0);
    });
    return { buf: out, rev: 0.25 };
  },
};

/**
 * Render one sound effect on its own (stereo, 44.1 kHz) at its standard level times `gain`.
 * Exposed for tests and previews.
 */
export function renderSfx(kind, { seed = 1, index = 0, gain = 1, key = null } = {}) {
  if (!SFX[kind]) throw new Error(`renderSfx: unknown effect "${kind}"`);
  const k = key ?? KEYS[hashSeed(seed, "key") % KEYS.length];
  const ctx = {
    rng: makeRng(hashSeed(seed, "sfx", index, kind)),
    noise: makeNoise(hashSeed(seed, "sfxnoise", index, kind)),
    key: k,
    seed,
  };
  const { buf, rev } = SFX[kind](ctx);
  const L = loudnessTrack([buf.L, buf.R], SR).maxMomentary();
  const g = isFinite(L) ? dbToGain(SFX_LEVEL[kind] - L) * gain : gain;
  buf.scale(g);
  return { buf, rev };
}

// ---------------------------------------------------------------------------------------------
// 11. makeBed
// ---------------------------------------------------------------------------------------------

/** Paths of the two stems written next to a bed file. */
export function stemPaths(bedWav) {
  const base = bedWav.replace(/\.wav$/i, "");
  return { music: `${base}.music.wav`, sfx: `${base}.sfx.wav` };
}

function peakOf(st) {
  let p = 0;
  let nan = false;
  for (const ch of [st.L, st.R]) {
    for (let i = 0; i < ch.length; i++) {
      const a = Math.abs(ch[i]);
      if (a > p) p = a;
      else if (a !== a) nan = true;
    }
  }
  return { peak: p, nan };
}

/** One-pole DC blocker (highpass around 20 Hz), in place. */
function dcBlock(ch) {
  const R = 1 - (2 * Math.PI * 20) / SR;
  let x1 = 0;
  let y1 = 0;
  for (let i = 0; i < ch.length; i++) {
    const y = ch[i] - x1 + R * y1;
    x1 = ch[i];
    y1 = y;
    ch[i] = y;
  }
}

/**
 * Render the music bed and the sound effects.
 * @param {object} p
 * @param {number} p.duration  seconds
 * @param {{t0:number,t1:number,kind:string}[]} p.sections  covering 0..duration
 * @param {{t:number,kind:string,gain?:number}[]} [p.events]  one-shot effects; gain is a linear multiplier (1 = standard level)
 * @param {number} [p.seed=1]
 * @param {string} p.outWav  44.1 kHz stereo 16-bit WAV (stems go next to it)
 */
export async function makeBed({ duration, sections, events = [], seed = 1, outWav }) {
  const started = performance.now();
  if (!(duration > 0)) throw new Error("makeBed: duration must be a positive number of seconds");
  if (!outWav) throw new Error("makeBed: outWav is required");
  const n = Math.ceil(duration * SR);
  const key = KEYS[hashSeed(seed, "key") % KEYS.length];
  const theme = makeTheme(makeRng(hashSeed(seed, "theme")));
  const plan = planSections(sections, events, duration);
  const g = { seed, key, theme, duration };

  // --- Music: render each section, then one reverb per stretch of music between silences. ---
  const dry = new Stereo(n);
  const send = new Stereo(n);
  const tapes = [];
  plan.forEach((sec, i) => {
    if (sec.kind === "silence") return;
    const S = renderSection(sec, i, g);
    const off = Math.round(sec.t0 * SR);
    dry.addStereo(S.dry, off);
    send.addStereo(S.send, off);
    if (S.tapeSource) tapes.push({ t: sec.t1, src: S.tapeSource });
  });

  // mask = 1 where music plays, 0 in silences, with short ramps (also cuts reverb tails at a "stop").
  const mask = new Float32Array(n).fill(1);
  const music = new Stereo(n);
  let runStart = 0;
  const runs = [];
  for (const sec of plan) {
    if (sec.kind !== "silence") continue;
    const a = sec.afterStop ? sec.t0 : sec.t0 - 0.02;
    const ramp = sec.afterStop ? 0.03 : 0.04;
    const i0 = Math.max(0, Math.round(a * SR));
    const iz = Math.round((a + ramp) * SR);
    const i1 = Math.min(n, Math.round(sec.t1 * SR));
    for (let i = i0; i < i1; i++) mask[i] = Math.min(mask[i], i < iz ? 1 - raisedCos((i - i0) / (iz - i0)) : 0);
    runs.push([runStart, Math.min(n, iz + 1)]);
    runStart = i1;
  }
  runs.push([runStart, n]);
  for (const [i0, i1] of runs) if (i1 > i0) reverbInto(music, send, { room: 0.84, damp: 0.3, predelay: 0.015 }, i0, i1);
  for (let i = 0; i < n; i++) {
    music.L[i] = (music.L[i] + dry.L[i]) * mask[i];
    music.R[i] = (music.R[i] + dry.R[i]) * mask[i];
  }
  for (const tp of tapes) music.addStereo(tapeStop(tp.src), Math.round(tp.t * SR));

  const musicLufsRaw = integratedLufs([music.L, music.R], SR);
  if (isFinite(musicLufsRaw)) music.scale(clamp(dbToGain(MUSIC_LUFS - musicLufsRaw), dbToGain(-24), dbToGain(24)));
  for (const sec of plan) if (sec.kind === "silence") addRoomTone(music, sec.t0, sec.t1, seed);

  // --- Sound effects. ---
  const sfx = new Stereo(n);
  const sfxSend = new Stereo(n);
  const placed = [];
  const evs = (events || [])
    .map((e, i) => ({ ...e, i }))
    .filter((e) => SFX[e.kind] && e.t >= 0 && e.t < duration)
    .sort((a, b) => a.t - b.t || a.i - b.i);
  for (const ev of evs) {
    const { buf, rev } = renderSfx(ev.kind, { seed, index: ev.i, gain: ev.gain ?? 1, key });
    const start = Math.round(ev.t * SR);
    sfx.addStereo(buf, start);
    if (rev) sfxSend.addStereo(buf, start, rev);
    placed.push({ t: ev.t, kind: ev.kind, seconds: +(buf.length / SR).toFixed(2) });
  }
  reverbInto(sfx, sfxSend, { room: 0.78, damp: 0.45, predelay: 0.008 });

  // --- Bed = music + effects; clean DC, fade the very ends, keep peaks under 0.97. ---
  for (const st of [music, sfx]) {
    dcBlock(st.L);
    dcBlock(st.R);
  }
  const bed = new Stereo(n);
  for (let i = 0; i < n; i++) {
    bed.L[i] = music.L[i] + sfx.L[i];
    bed.R[i] = music.R[i] + sfx.R[i];
  }
  const p0 = peakOf(bed);
  if (p0.peak > 0.97) {
    const env = limiterGain([bed.L, bed.R], 0.97, SR);
    for (const st of [bed, music, sfx]) {
      for (let i = 0; i < n; i++) {
        st.L[i] *= env[i];
        st.R[i] *= env[i];
      }
    }
  }
  for (const st of [bed, music, sfx]) edgeFadeStereo(st, 0.003, 0.03);

  // --- Checks and files. ---
  const edges = plan.slice(1).map((s) => s.t0);
  let maxEdgeJump = 0;
  for (const t of edges) {
    const c = Math.round(t * SR);
    for (let i = Math.max(1, c - 88); i < Math.min(n, c + 88); i++) {
      maxEdgeJump = Math.max(maxEdgeJump, Math.abs(bed.L[i] - bed.L[i - 1]), Math.abs(bed.R[i] - bed.R[i - 1]));
    }
  }
  const pk = peakOf(bed);
  fs.mkdirSync(path.dirname(path.resolve(outWav)), { recursive: true });
  const stems = stemPaths(outWav);
  writeWav(outWav, [bed.L, bed.R], SR);
  writeWav(stems.music, [music.L, music.R], SR);
  writeWav(stems.sfx, [sfx.L, sfx.R], SR);

  return {
    path: outWav,
    duration: n / SR,
    sampleRate: SR,
    key: key.name,
    stems,
    sections: plan.map((s) => ({ t0: +s.t0.toFixed(3), t1: +s.t1.toFixed(3), kind: s.kind })),
    events: placed,
    loudness: {
      bed: +integratedLufs([bed.L, bed.R], SR).toFixed(2),
      music: +integratedLufs([music.L, music.R], SR).toFixed(2),
    },
    peaks: { bed: +pk.peak.toFixed(4), music: +peakOf(music).peak.toFixed(4), sfx: +peakOf(sfx).peak.toFixed(4), preLimiter: +p0.peak.toFixed(4) },
    checks: { nan: pk.nan || p0.nan, maxEdgeJump: +maxEdgeJump.toFixed(4) },
    renderMs: Math.round(performance.now() - started),
  };
}

// ---------------------------------------------------------------------------------------------
// 12. mixFinal
// ---------------------------------------------------------------------------------------------

const MIX_SR = 48000;
const VOICE_REF_LUFS = -16; // the voice is set to this before mixing; the final loudnorm sets the target

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath, ["-hide_banner", "-nostdin", ...args]);
    const out = [];
    const err = [];
    p.stdout.on("data", (d) => out.push(d));
    p.stderr.on("data", (d) => err.push(d));
    p.on("error", reject);
    p.on("close", (code) => {
      const stderr = Buffer.concat(err).toString();
      if (code !== 0) reject(new Error(`ffmpeg exited with ${code}: ${stderr.slice(-1200)}`));
      else resolve({ stdout: Buffer.concat(out), stderr });
    });
  });
}

/** Decode any audio file to planar float channels at `sr` with ffmpeg. */
async function decodeAudio(file, sr, channels) {
  const { stdout } = await runFfmpeg(["-v", "error", "-i", file, "-f", "f32le", "-acodec", "pcm_f32le", "-ac", String(channels), "-ar", String(sr), "pipe:1"]);
  const inter = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length - (stdout.length % 4)));
  const n = Math.floor(inter.length / channels);
  const chs = Array.from({ length: channels }, () => new Float32Array(n));
  for (let i = 0; i < n; i++) for (let c = 0; c < channels; c++) chs[c][i] = inter[i * channels + c];
  return chs;
}

function padTo(arr, n) {
  if (arr.length >= n) return arr;
  const out = new Float32Array(n);
  out.set(arr);
  return out;
}

/** Feed-forward compressor (RMS detector), in place. */
function compress(x, sr, thresholdDb, ratio, attack, release) {
  const aD = Math.exp(-1 / (0.005 * sr));
  const aA = Math.exp(-1 / (attack * sr));
  const aR = Math.exp(-1 / (release * sr));
  let env = 0;
  let gDb = 0;
  for (let i = 0; i < x.length; i++) {
    env = aD * env + (1 - aD) * x[i] * x[i];
    const over = 10 * Math.log10(env + 1e-12) - thresholdDb;
    const target = over > 0 ? -over * (1 - 1 / ratio) : 0;
    gDb = target < gDb ? aA * gDb + (1 - aA) * target : aR * gDb + (1 - aR) * target;
    x[i] *= Math.exp(gDb * 0.11512925465);
  }
}

/** Find when a voice is talking: 20 ms frames above a level relative to its loud parts. */
function detectSpans(x, sr) {
  const fr = Math.round(0.02 * sr);
  const nf = Math.floor(x.length / fr);
  const lv = new Float32Array(nf);
  for (let f = 0; f < nf; f++) {
    let s = 0;
    for (let i = f * fr; i < (f + 1) * fr; i++) s += x[i] * x[i];
    lv[f] = 10 * Math.log10(s / fr + 1e-12);
  }
  const sorted = Array.from(lv).sort((a, b) => a - b);
  const thr = Math.max(-55, sorted[Math.floor(sorted.length * 0.9)] - 28);
  const spans = [];
  let start = -1;
  for (let f = 0; f <= nf; f++) {
    const on = f < nf && lv[f] > thr;
    if (on && start < 0) start = f;
    if (!on && start >= 0) {
      spans.push({ t0: (start * fr) / sr - 0.03, t1: (f * fr) / sr + 0.03 });
      start = -1;
    }
  }
  return mergeSpans(spans, 0.2).filter((s) => s.t1 - s.t0 > 0.08);
}

/** Sort spans and join the ones separated by less than `gap` seconds. */
function mergeSpans(spans, gap) {
  const list = spans
    .map((s) => ({ t0: Math.max(0, +s.t0), t1: +s.t1 }))
    .filter((s) => s.t1 > s.t0)
    .sort((a, b) => a.t0 - b.t0);
  const out = [];
  for (const s of list) {
    const last = out[out.length - 1];
    if (last && s.t0 - last.t1 < gap) last.t1 = Math.max(last.t1, s.t1);
    else out.push({ ...s });
  }
  return out;
}

/** 0..1 per sample: 1 while the voice talks, with a 70 ms ramp down before and a 110 ms ramp up after. */
function duckCurve(spans, n, sr) {
  const d = new Float32Array(n);
  for (const s of spans) {
    const a0 = (s.t0 - 0.08) * sr;
    const a1 = (s.t0 - 0.01) * sr;
    const b0 = (s.t1 + 0.06) * sr;
    const b1 = (s.t1 + 0.17) * sr;
    for (let i = Math.max(0, Math.floor(a0)); i < Math.min(n, Math.ceil(b1)); i++) {
      let v = 1;
      if (i < a1) v = raisedCos((i - a0) / (a1 - a0));
      else if (i > b0) v = 1 - raisedCos((i - b0) / (b1 - b0));
      if (v > d[i]) d[i] = v;
    }
  }
  return d;
}

/** h[i] = min(a[i .. i+W-1]) using a monotonic queue. */
function slidingMinForward(a, W) {
  const n = a.length;
  const out = new Float32Array(n);
  const dq = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = n - 1; i >= 0; i--) {
    while (tail > head && a[dq[tail - 1]] >= a[i]) tail--;
    dq[tail++] = i;
    while (dq[head] > i + W - 1) head++;
    out[i] = a[dq[head]];
  }
  return out;
}

/**
 * Look-ahead peak limiter gain (stereo-linked): 5 ms smooth attack that is guaranteed to arrive
 * before each peak, 80 ms release. Returns the gain per sample.
 */
function limiterGain(chs, ceiling, sr) {
  const n = chs[0].length;
  const W = Math.max(2, Math.round(0.005 * sr));
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let p = 0;
    for (const x of chs) {
      const a = Math.abs(x[i]);
      if (a > p) p = a;
    }
    need[i] = p > ceiling ? ceiling / p : 1;
  }
  const h = slidingMinForward(need, W);
  const out = new Float32Array(n);
  const ring = new Float64Array(W).fill(1);
  const rel = 1 - Math.exp(-1 / (0.08 * sr));
  let acc = W;
  let ri = 0;
  let g = 1;
  for (let i = 0; i < n; i++) {
    acc += h[i] - ring[ri];
    ring[ri] = h[i];
    ri = (ri + 1) % W;
    const s = acc / W; // average of the look-ahead minimum: smooth, and never above need[] at a peak
    g = s < g ? s : g + (s - g) * rel;
    out[i] = Math.min(g, s);
  }
  return out;
}

// 4x oversampling interpolators (16-tap windowed sinc) for a true-peak estimate.
const TP_FIR = [0.25, 0.5, 0.75].map((frac) => {
  const h = new Float64Array(16);
  let sum = 0;
  for (let k = 0; k < 16; k++) {
    const d = frac - (k - 7);
    const sinc = Math.abs(d) < 1e-9 ? 1 : Math.sin(Math.PI * d) / (Math.PI * d);
    const w = 0.5 + 0.5 * Math.cos((Math.PI * d) / 8.5);
    h[k] = sinc * w;
    sum += h[k];
  }
  for (let k = 0; k < 16; k++) h[k] /= sum;
  return h;
});
function truePeakDb(chs) {
  let peak = 0;
  for (const x of chs) {
    let sp = 0;
    for (let i = 0; i < x.length; i++) sp = Math.max(sp, Math.abs(x[i]));
    peak = Math.max(peak, sp);
    const thr = sp * 0.6;
    for (let i = 7; i < x.length - 9; i++) {
      if (Math.abs(x[i]) < thr && Math.abs(x[i + 1]) < thr) continue;
      for (const h of TP_FIR) {
        let acc = 0;
        for (let k = 0; k < 16; k++) acc += h[k] * x[i + k - 7];
        if (Math.abs(acc) > peak) peak = Math.abs(acc);
      }
    }
  }
  return gainToDb(peak);
}

function lastJson(text) {
  const end = text.lastIndexOf("}");
  const start = text.lastIndexOf("{", end);
  return JSON.parse(text.slice(start, end + 1));
}

/** Measure a file with ffmpeg's ebur128 filter: integrated loudness, loudness range, true peak. */
export async function measureLoudness(file) {
  const { stderr } = await runFfmpeg(["-nostats", "-i", file, "-af", "ebur128=peak=true", "-f", "null", "-"]);
  const summary = stderr.slice(stderr.lastIndexOf("Summary:"));
  const num = (re) => {
    const m = summary.match(re);
    return m ? (m[1] === "-inf" ? -Infinity : parseFloat(m[1])) : NaN;
  };
  return { lufs: num(/I:\s+(-?[\d.]+|-inf) LUFS/), lra: num(/LRA:\s+(-?[\d.]+) LU/), truePeak: num(/Peak:\s+(-?[\d.]+|-inf) dBFS/) };
}

/**
 * Mix narration over the bed and normalise the result.
 * - music: ~18 dB under the voice while it talks, back to ~8 dB under it in gaps longer than 250 ms
 *   (70 ms ramp down just before each phrase, 110 ms ramp up just after);
 * - effects: their own level, but turned down where their loudest moment would come within 6 dB of
 *   the voice's short-term loudness;
 * - then loudness-normalised to targetLufs with true peak <= -1 dBTP (two-pass ffmpeg loudnorm).
 * @returns {Promise<{path:string,lufs:number,truePeak:number,lra:number,normalization:string}>}
 */
export async function mixFinal({ voiceWav, bedWav, outWav, voiceSpans, targetLufs = -14 }) {
  const started = performance.now();
  if (!voiceWav || !bedWav || !outWav) throw new Error("mixFinal: voiceWav, bedWav and outWav are required");
  const stems = stemPaths(bedWav);
  const haveStems = fs.existsSync(stems.music) && fs.existsSync(stems.sfx);
  const [voiceRaw] = await decodeAudio(voiceWav, MIX_SR, 1);
  const music = await decodeAudio(haveStems ? stems.music : bedWav, MIX_SR, 2);
  const sfx = haveStems ? await decodeAudio(stems.sfx, MIX_SR, 2) : null;
  const n = Math.max(voiceRaw.length, music[0].length);
  const voice = padTo(voiceRaw, n);
  for (let c = 0; c < 2; c++) {
    music[c] = padTo(music[c], n);
    if (sfx) sfx[c] = padTo(sfx[c], n);
  }

  // 1. Voice: even it out a little, then set it to the reference loudness (it plays in both channels).
  let vL = integratedLufs([voice, voice], MIX_SR);
  if (!isFinite(vL)) throw new Error("mixFinal: the voice track is silent");
  compress(voice, MIX_SR, vL + 1, 2.5, 0.005, 0.12);
  vL = integratedLufs([voice, voice], MIX_SR);
  const vg = dbToGain(VOICE_REF_LUFS - vL);
  for (let i = 0; i < n; i++) voice[i] *= vg;

  // 2. Duck the music under the voice.
  const spans = mergeSpans(voiceSpans && voiceSpans.length ? voiceSpans : detectSpans(voice, MIX_SR), 0.25);
  const mL = integratedLufs(music, MIX_SR);
  const talkDb = isFinite(mL) ? VOICE_REF_LUFS - 18 - mL : 0;
  const gapDb = isFinite(mL) ? VOICE_REF_LUFS - 8 - mL : 0;
  const duck = duckCurve(spans, n, MIX_SR);
  const gTalk = dbToGain(talkDb);
  const gGap = dbToGain(gapDb);

  // 3. Cap the effects relative to the voice's short-term loudness.
  const sfxGain = new Float32Array(n).fill(1);
  let sfxMaxCut = 0;
  if (sfx) {
    const vt = loudnessTrack([voice, voice], MIX_SR);
    const st = loudnessTrack(sfx, MIX_SR);
    const H = st.hopSamples;
    const red = new Float32Array(st.hops);
    for (let j = 0; j < st.hops; j++) {
      const vST = vt.window(j - 15, 30); // 3 s centred on this moment
      const ref = vST >= VOICE_REF_LUFS - 8 ? vST : VOICE_REF_LUFS; // no voice nearby: use its overall level
      const m = st.window(j - 2, 4); // the effect's momentary loudness (400 ms)
      red[j] = isFinite(m) ? Math.min(0, ref - 6 - m) : 0;
    }
    const spread = new Float32Array(st.hops); // spread each cut over +-300 ms: the whole effect goes down evenly
    for (let j = 0; j < st.hops; j++) {
      let m = 0;
      for (let k = Math.max(0, j - 3); k <= Math.min(st.hops - 1, j + 3); k++) m = Math.min(m, red[k]);
      spread[j] = m;
      sfxMaxCut = Math.min(sfxMaxCut, m);
    }
    for (let i = 0; i < n; i++) {
      const x = i / H - 0.5;
      const j = Math.floor(x);
      const f = x - j;
      const a = spread[clamp(j, 0, st.hops - 1)];
      const b = spread[clamp(j + 1, 0, st.hops - 1)];
      const db = a + (b - a) * f;
      if (db < 0) sfxGain[i] = dbToGain(db);
    }
  }

  // 4. Sum.
  const mix = [new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) {
    const d = duck[i];
    const gm = d === 0 ? gGap : d === 1 ? gTalk : dbToGain(gapDb + (talkDb - gapDb) * d);
    for (let c = 0; c < 2; c++) mix[c][i] = voice[i] + music[c][i] * gm + (sfx ? sfx[c][i] * sfxGain[i] : 0);
  }

  // 5. Bring it to the target and keep true peaks under -1.5 dBTP, so loudnorm can stay linear.
  let ceilingDb = -1.7;
  let tp = 0;
  for (let iter = 0; iter < 6; iter++) {
    const L = integratedLufs(mix, MIX_SR);
    const g = dbToGain(targetLufs - L);
    for (const ch of mix) for (let i = 0; i < n; i++) ch[i] *= g;
    const env = limiterGain(mix, dbToGain(ceilingDb), MIX_SR);
    for (const ch of mix) for (let i = 0; i < n; i++) ch[i] *= env[i];
    tp = truePeakDb(mix);
    const L2 = integratedLufs(mix, MIX_SR);
    if (tp > -1.4) ceilingDb -= tp + 1.5;
    else if (Math.abs(L2 - targetLufs) < 0.15) break;
  }

  // 6. Two-pass loudnorm with the measured values, then 48 kHz 16-bit with dither.
  fs.mkdirSync(path.dirname(path.resolve(outWav)), { recursive: true });
  const tmp = `${outWav}.premix.wav`;
  writeWav(tmp, mix, MIX_SR, { float: true });
  const ln = `loudnorm=I=${targetLufs}:TP=-1.0:LRA=20`;
  let normalization = "unknown";
  try {
    const p1 = await runFfmpeg(["-nostats", "-i", tmp, "-af", `${ln}:print_format=json`, "-f", "null", "-"]);
    const m = lastJson(p1.stderr);
    const af = `${ln}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true:print_format=json,aresample=${MIX_SR}:osf=s16:dither_method=triangular`;
    const p2 = await runFfmpeg(["-nostats", "-y", "-i", tmp, "-af", af, "-ar", String(MIX_SR), "-ac", "2", "-c:a", "pcm_s16le", outWav]);
    normalization = lastJson(p2.stderr).normalization_type;
  } finally {
    fs.rmSync(tmp, { force: true });
  }

  // 7. Measure what we wrote.
  const meas = await measureLoudness(outWav);
  return {
    path: outWav,
    lufs: meas.lufs,
    truePeak: meas.truePeak,
    lra: meas.lra,
    normalization,
    spans: spans.length,
    duck: { musicLufs: +mL.toFixed(2), talkDb: +talkDb.toFixed(2), gapDb: +gapDb.toFixed(2) },
    sfxMaxCutDb: +sfxMaxCut.toFixed(2),
    usedStems: haveStems,
    renderMs: Math.round(performance.now() - started),
  };
}
