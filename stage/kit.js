// Small building kit shared by every part of the stage: seeded randomness, cached materials, canvas textures,
// rounded blocks. Everything in the town is built from these few pieces.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// ---------- deterministic randomness (same story = same town, every render) ----------
export function rng(seed = 1) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (lo, hi) => lo + (hi - lo) * next();
  next.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * next());
  next.pick = (arr) => arr[Math.floor(next() * arr.length)];
  return next;
}
export function hashStr(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

// ---------- materials (cached, so 500 blocks of the same colour share one material) ----------
const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: opts.rough ?? 0.78, metalness: opts.metal ?? 0.0,
      emissive: opts.glow ? new THREE.Color(opts.glow) : new THREE.Color(0x000000), emissiveIntensity: opts.glowI ?? 1,
      transparent: !!opts.opacity, opacity: opts.opacity ?? 1, side: opts.double ? THREE.DoubleSide : THREE.FrontSide,
      flatShading: !!opts.flat });
    matCache.set(key, m);
  }
  return matCache.get(key);
}
export function glowMat(color, intensity = 1.6) {
  return mat(color, { glow: color, glowI: intensity, rough: 0.5 });
}

// ---------- geometry (cached) ----------
const geoCache = new Map();
export function rbox(w, h, d, r = 0.08, seg = 3) {
  const key = `rb${w},${h},${d},${r}`;
  if (!geoCache.has(key)) geoCache.set(key, new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)));
  return geoCache.get(key);
}
export function box(w, h, d) {
  const key = `b${w},${h},${d}`;
  if (!geoCache.has(key)) geoCache.set(key, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(key);
}
export function cyl(rt, rb, h, seg = 20) {
  const key = `c${rt},${rb},${h},${seg}`;
  if (!geoCache.has(key)) geoCache.set(key, new THREE.CylinderGeometry(rt, rb, h, seg));
  return geoCache.get(key);
}
export function sph(r, ws = 20, hs = 14) {
  const key = `s${r},${ws},${hs}`;
  if (!geoCache.has(key)) geoCache.set(key, new THREE.SphereGeometry(r, ws, hs));
  return geoCache.get(key);
}

// A mesh in one line: m(geometry, material, x, y, z) with shadows on.
export function m(geo, material, x = 0, y = 0, z = 0, parent = null) {
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (parent) parent.add(mesh);
  return mesh;
}
export function group(parent = null, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (parent) parent.add(g);
  return g;
}

// ---------- canvas textures (signs, shirts, scoreboards, faces) ----------
export function canvasTex(w, h, draw, { repeat = null, nearest = false } = {}) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (nearest) { t.magFilter = THREE.NearestFilter; }
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

export const FONT = "'Luckiest Guy', 'Arial Black', Impact, sans-serif";

// Sign with big text (banners, posters, scoreboards).
export function signTex(text, { w = 1024, h = 256, bg = "#ffd23f", fg = "#2b1a4a", font = FONT, size = 0.62, border = null } = {}) {
  return canvasTex(w, h, (ctx) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    if (border) { ctx.strokeStyle = border; ctx.lineWidth = h * 0.08; ctx.strokeRect(h * 0.04, h * 0.04, w - h * 0.08, h - h * 0.08); }
    ctx.fillStyle = fg; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    let fs = h * size;
    ctx.font = `${fs}px ${font}`;
    while (ctx.measureText(text).width > w * 0.9 && fs > 10) { fs *= 0.92; ctx.font = `${fs}px ${font}`; }
    ctx.fillText(text, w / 2, h / 2 + fs * 0.04);
  });
}

// Smooth step helpers for animation.
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
export const easeOut = (x) => 1 - Math.pow(1 - clamp(x), 3);
export const easeInOut = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
export const lerp = (a, b, t) => a + (b - a) * t;

// Colour palettes (her town, night first).
export const PAL = {
  skin: ["#f5c99b", "#e8b48a", "#d19a6a", "#a8714a", "#7a4e2f", "#ffd9b8", "#f1c27d"],
  shirt: ["#e63946", "#2a9d8f", "#f4a261", "#457b9d", "#8ac926", "#ff70a6", "#6a4c93", "#ffca3a", "#1982c4", "#ff924c", "#52b788", "#c9184a"],
  pants: ["#2b2d42", "#3d405b", "#264653", "#5c4033", "#1d3557", "#4a4e69", "#6c757d"],
  hair: ["#3b2314", "#6b4226", "#1c1c1c", "#c68642", "#e8c07d", "#8d5524", "#b5651d"],
  house: ["#7fa7c9", "#e9c46a", "#e07a5f", "#81b29a", "#f2cc8f", "#b8a1d9", "#f4a6a6", "#9fd3c7"],
  roof: ["#5a3e36", "#3d3b4f", "#7b2d26", "#2f4858", "#4a3f35"],
  car: ["#e63946", "#2a9d8f", "#ffca3a", "#457b9d", "#f1faee", "#6a4c93"],
  // her brand: purple + gold, used for the hero
  purple: "#6b3fd4", gold: "#ffc531",
};
