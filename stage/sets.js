// The places stories happen in. Each set is built once, far from the others, and shown only while a shot uses it.
// A set gives: its group, named SPOTS (where people stand), SEATS for a crowd, its light mood, and dress(story)
// to change what the town is doing (party lights, game-blue windows, dark sleeping windows...).
import * as THREE from "three";
import { rbox, box, cyl, sph, m, group, mat, glowMat, canvasTex, signTex, PAL, rng, FONT } from "./kit.js";
import { makeItem } from "./people.js";

const SET_X = { street: 0, yard: 400, livingroom: 800, bedroom: 1200, practice: 1600, venue: 2000, classroom: 2400, square: 2800 };

// ---------------------------------------------------------------- shared textures
let _tex = null;
function T() {
  if (_tex) return _tex;
  const noise = (c, w, h, base, spread, n = 4000, size = 3) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h);
    const R = rng(7);
    for (let i = 0; i < n; i++) { const v = Math.floor(R.range(-spread, spread)); c.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v) / 255})`; c.fillRect(R() * w, R() * h, size, size); }
  };
  _tex = {
    grass: canvasTex(256, 256, (c, w, h) => noise(c, w, h, "#4f8f3a", 26, 6000, 2), { repeat: [40, 40] }),
    asphalt: canvasTex(256, 256, (c, w, h) => noise(c, w, h, "#3a3d46", 18, 5000, 2), { repeat: [6, 40] }),
    sidewalk: canvasTex(256, 256, (c, w, h) => { c.fillStyle = "#b9b4aa"; c.fillRect(0, 0, w, h); c.strokeStyle = "rgba(0,0,0,0.25)"; c.lineWidth = 3; for (let y = 0; y <= h; y += h / 2) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); } c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2, h); c.stroke(); }, { repeat: [1, 30] }),
    wood: canvasTex(256, 256, (c, w, h) => { c.fillStyle = "#b07a4a"; c.fillRect(0, 0, w, h); const R = rng(3); for (let y = 0; y < h; y += 32) { c.fillStyle = `rgba(60,30,10,${0.15 + R() * 0.15})`; c.fillRect(0, y, w, 3); for (let i = 0; i < 12; i++) { c.fillStyle = `rgba(60,30,10,0.08)`; c.fillRect(R() * w, y + R() * 30, 40 + R() * 60, 2); } } }, { repeat: [4, 4] }),
    darkwood: canvasTex(256, 256, (c, w, h) => { c.fillStyle = "#6b4a33"; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 28) { c.fillStyle = "rgba(20,10,0,0.3)"; c.fillRect(0, y, w, 3); } }, { repeat: [3, 3] }),
    concrete: canvasTex(256, 256, (c, w, h) => noise(c, w, h, "#8e8a84", 14, 4000, 2), { repeat: [4, 4] }),
    carpet: canvasTex(128, 128, (c, w, h) => noise(c, w, h, "#7b5ea7", 12, 2000, 2), { repeat: [4, 4] }),
    siding: canvasTex(128, 128, (c, w, h) => { c.fillStyle = "#ffffff"; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 16) { c.fillStyle = "rgba(0,0,0,0.12)"; c.fillRect(0, y, w, 2); } }, { repeat: [2, 3] }),
    brick: canvasTex(256, 256, (c, w, h) => { c.fillStyle = "#a44a3f"; c.fillRect(0, 0, w, h); c.fillStyle = "#d8cfc4"; for (let y = 0; y < h; y += 32) { c.fillRect(0, y, w, 4); for (let x = (y / 32) % 2 ? 0 : 32; x < w; x += 64) c.fillRect(x, y, 4, 32); } }, { repeat: [3, 2] }),
    wall: canvasTex(128, 128, (c, w, h) => { c.fillStyle = "#e9dcc9"; c.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 32) { c.fillStyle = "rgba(0,0,0,0.04)"; c.fillRect(x, 0, 16, h); } }, { repeat: [4, 2] }),
  };
  return _tex;
}
function texMat(tex, opts = {}) { return new THREE.MeshStandardMaterial({ map: tex, roughness: opts.rough ?? 0.9, color: opts.color ?? 0xffffff, side: opts.double ? THREE.DoubleSide : THREE.FrontSide }); }
function plane(w, h, material, x, y, z, rx = -Math.PI / 2, parent) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material); p.position.set(x, y, z); p.rotation.x = rx; p.receiveShadow = true; if (parent) parent.add(p); return p; }

// ---------------------------------------------------------------- reusable pieces
const WINDOW_MOODS = {
  warm: { glow: "#ffcf7a", i: 1.4 }, game: { glow: "#1f8fff", i: 1.5 }, tv: { glow: "#9fc8ff", i: 1.6 }, party: { glow: "#ff8ad8", i: 1.8 },
  dark: { glow: "#111522", i: 0.0 }, phone: { glow: "#7fd8ff", i: 0.9 }, practice: { glow: "#ffe08a", i: 1.8 }, candy: { glow: "#ff9ec7", i: 1.6 },
};
function windowMat(mood = "warm") { const w = WINDOW_MOODS[mood] || WINDOW_MOODS.warm; return mat(w.i ? w.glow : "#1d2433", w.i ? { glow: w.glow, glowI: w.i, rough: 0.4 } : { rough: 0.3 }); }

export function makeHouse(parent, x, z, rotY, seed, windows) {
  const R = rng(seed);
  const g = group(parent, x, 0, z); g.rotation.y = rotY;
  const W = R.range(8, 10), H = R.range(5.5, 6.5), D = R.range(7, 8.5);
  const wallM = mat(R.pick(PAL.house)), roofM = mat(R.pick(PAL.roof)), trimM = mat("#f6f1e7");
  m(box(W, H, D), wallM, 0, H / 2, 0, g);
  m(box(W + 0.3, 0.4, D + 0.3), trimM, 0, 0.2, 0, g);
  // roof (triangular prism)
  const s = new THREE.Shape(); s.moveTo(-W / 2 - 0.6, 0); s.lineTo(0, R.range(3, 4)); s.lineTo(W / 2 + 0.6, 0); s.lineTo(-W / 2 - 0.6, 0);
  const roof = m(new THREE.ExtrudeGeometry(s, { depth: D + 1.0, bevelEnabled: false }), roofM, 0, H, -D / 2 - 0.5, g);
  if (R() < 0.6) m(box(0.9, 2.2, 0.9), mat("#7b3f2e"), W * 0.25, H + 2.4, -D * 0.15, g);
  // door + porch light
  const front = D / 2 + 0.02;
  m(box(1.8, 3.4, 0.2), mat(R.pick(["#7b2d26", "#2f4858", "#3d3b4f", "#5a3e36"])), 0, 1.7, front, g);
  m(sph(0.06), mat("#ffc531", { metal: 0.6 }), 0.6, 1.7, front + 0.12, g);
  m(box(3.2, 0.25, 1.6), trimM, 0, 3.75, front + 0.7, g);
  m(sph(0.18, 10, 8), glowMat("#ffd27a", 3.0), -1.2, 3.1, front + 0.15, g);
  m(box(3.4, 0.35, 2.4), mat("#9a948a"), 0, 0.17, front + 1.2, g);
  // windows
  const wins = [];
  for (const wx of [-W * 0.3, W * 0.3]) {
    for (const wy of [2.1, H - 1.5]) {
      if (wy === 2.1 && Math.abs(wx) < 1.5) continue;
      m(box(1.9, 1.7, 0.18), trimM, wx, wy, front - 0.02, g);
      const w = m(box(1.6, 1.4, 0.2), windowMat(windows), wx, wy, front, g); w.castShadow = false; wins.push(w);
      m(box(0.1, 1.4, 0.24), trimM, wx, wy, front + 0.01, g);
    }
  }
  // side window
  const sw = m(box(0.2, 1.4, 1.6), windowMat(windows), W / 2 + 0.01, H - 1.6, 0, g); wins.push(sw);
  return { g, wins, W, D, H };
}

export function makeTree(parent, x, z, seed, big = 1) {
  const R = rng(seed);
  const g = group(parent, x, 0, z);
  const h = R.range(2.5, 4) * big;
  m(cyl(0.35 * big, 0.45 * big, h, 8), mat("#6b4226"), 0, h / 2, 0, g);
  const leaf = mat(R.pick(["#3e7c3a", "#4a8f3f", "#356b32", "#5a9e48"]));
  const n = R.int(3, 5);
  for (let i = 0; i < n; i++) m(sph(R.range(1.4, 2.1) * big, 12, 10), leaf, R.range(-1, 1) * big, h + R.range(0.5, 2) * big, R.range(-1, 1) * big, g);
  return g;
}
export function makeBush(parent, x, z, seed) { const R = rng(seed); const leaf = mat(R.pick(["#3e7c3a", "#4a8f3f", "#2f6b2f"])); const g = group(parent, x, 0, z); for (let i = 0; i < 3; i++) m(sph(R.range(0.7, 1.1), 10, 8), leaf, R.range(-0.8, 0.8), 0.6, R.range(-0.4, 0.4), g); return g; }
export function makeLamp(parent, x, z, withLight = false) {
  const g = group(parent, x, 0, z);
  const pole = mat("#2b2d42", { metal: 0.4, rough: 0.5 });
  m(cyl(0.15, 0.2, 9, 10), pole, 0, 4.5, 0, g);
  m(box(1.6, 0.15, 0.25), pole, 0.7, 8.9, 0, g);
  m(box(0.9, 0.35, 0.6), pole, 1.4, 8.75, 0, g);
  m(box(0.75, 0.08, 0.45), glowMat("#ffe2a8", 3.5), 1.4, 8.55, 0, g);
  if (withLight) { const l = new THREE.PointLight(0xffd59a, 60, 22, 1.6); l.position.set(1.4, 8.2, 0); g.add(l); }
  return g;
}
export function makeCar(parent, x, z, rotY, seed) {
  const R = rng(seed);
  const g = group(parent, x, 0, z); g.rotation.y = rotY;
  const c = mat(R.pick(PAL.car), { rough: 0.35, metal: 0.2 });
  m(rbox(3.0, 1.2, 6.0, 0.3), c, 0, 1.2, 0, g);
  m(rbox(2.6, 1.0, 3.2, 0.25), c, 0, 2.2, -0.3, g);
  m(box(2.5, 0.8, 3.0), mat("#1d2433", { rough: 0.1, metal: 0.3 }), 0, 2.2, -0.3, g).scale.set(1.02, 0.95, 1.01);
  for (const [wx, wz] of [[-1.4, 1.9], [1.4, 1.9], [-1.4, -1.9], [1.4, -1.9]]) { const w = m(cyl(0.55, 0.55, 0.4, 16), mat("#1b1b1b"), wx, 0.55, wz, g); w.rotation.z = Math.PI / 2; }
  m(box(0.5, 0.25, 0.1), glowMat("#fff4cc", 2), -0.9, 1.3, 3.02, g); m(box(0.5, 0.25, 0.1), glowMat("#fff4cc", 2), 0.9, 1.3, 3.02, g);
  m(box(0.5, 0.25, 0.1), glowMat("#ff2a2a", 2), -0.9, 1.3, -3.02, g); m(box(0.5, 0.25, 0.1), glowMat("#ff2a2a", 2), 0.9, 1.3, -3.02, g);
  return g;
}
export function makeFence(parent, x1, z1, x2, z2, color = "#f6f1e7", h = 1.6) {
  const g = group(parent);
  const len = Math.hypot(x2 - x1, z2 - z1), n = Math.max(2, Math.round(len / 0.9));
  const fm = mat(color);
  for (let i = 0; i <= n; i++) { const t = i / n; m(box(0.25, h, 0.15), fm, x1 + (x2 - x1) * t, h / 2, z1 + (z2 - z1) * t, g); }
  const rail = m(box(len, 0.15, 0.1), fm, (x1 + x2) / 2, h * 0.7, (z1 + z2) / 2, g); rail.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
  const rail2 = m(box(len, 0.15, 0.1), fm, (x1 + x2) / 2, h * 0.3, (z1 + z2) / 2, g); rail2.rotation.y = rail.rotation.y;
  return g;
}
// String of coloured bulbs between two points (sagging).
export function makeStringLights(parent, a, b, n = 18, sag = 1.2, colors = ["#ff4d6d", "#ffd23f", "#3bceac", "#6b3fd4", "#1982c4", "#ff924c"]) {
  const g = group(parent);
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = new THREE.Vector3().lerpVectors(a, b, t); p.y -= Math.sin(t * Math.PI) * sag; pts.push(p);
    if (i > 0 && i < n) { const bulb = m(sph(0.14, 8, 6), glowMat(colors[i % colors.length], 3.2), p.x, p.y - 0.15, p.z, g); bulb.castShadow = false; }
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, n * 2, 0.025, 4), mat("#1b1b1b")); g.add(wire);
  return g;
}
export function makeBunting(parent, a, b, n = 14, sag = 0.8) {
  const g = group(parent);
  const cols = ["#ff4d6d", "#ffd23f", "#3bceac", "#6b3fd4", "#1982c4", "#ff924c"];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const p = new THREE.Vector3().lerpVectors(a, b, t); p.y -= Math.sin(t * Math.PI) * sag;
    const s = new THREE.Shape(); s.moveTo(-0.3, 0); s.lineTo(0.3, 0); s.lineTo(0, -0.7); s.lineTo(-0.3, 0);
    const f = new THREE.Mesh(new THREE.ShapeGeometry(s), mat(cols[i % cols.length], { double: true })); f.position.copy(p);
    f.lookAt(p.x + (b.z - a.z), p.y, p.z - (b.x - a.x)); g.add(f);
  }
  return g;
}
export function makeBalloons(parent, x, z, n = 5, seed = 1, h = 3.2) {
  const R = rng(seed); const g = group(parent, x, 0, z);
  const cols = ["#ff4d6d", "#ffd23f", "#3bceac", "#6b3fd4", "#1982c4", "#ff70a6"];
  for (let i = 0; i < n; i++) {
    const bx = R.range(-0.6, 0.6), bz = R.range(-0.6, 0.6), by = h + R.range(0, 1.4);
    m(sph(0.55, 16, 12), mat(R.pick(cols), { rough: 0.25 }), bx, by, bz, g).scale.set(1, 1.18, 1);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.6, 0), new THREE.Vector3(bx, by - 0.6, bz)]), new THREE.LineBasicMaterial({ color: 0xffffff })); g.add(line);
  }
  m(box(0.3, 0.6, 0.3), mat("#9a948a"), 0, 0.3, 0, g);
  return g;
}
function makeTable(parent, x, z, w = 4, d = 2, cloth = "#ff4d6d") {
  const g = group(parent, x, 0, z);
  m(box(w, 0.2, d), mat(cloth), 0, 2.0, 0, g);
  for (const [lx, lz] of [[-w / 2 + 0.2, -d / 2 + 0.2], [w / 2 - 0.2, -d / 2 + 0.2], [-w / 2 + 0.2, d / 2 - 0.2], [w / 2 - 0.2, d / 2 - 0.2]]) m(box(0.15, 2, 0.15), mat("#e0e0e0"), lx, 1, lz, g);
  return g;
}
function addItem(parent, name, x, y, z, s = 1, ry = 0) { const it = makeItem(name); if (!it) return null; it.position.set(x, y, z); it.scale.setScalar(s); it.rotation.y = ry; parent.add(it); return it; }

// ---------------------------------------------------------------- sky + shared lights (the "rig")
export function makeSky(scene) {
  const geo = new THREE.SphereGeometry(900, 32, 16);
  const uni = { top: { value: new THREE.Color("#0a1030") }, mid: { value: new THREE.Color("#1c2a5c") }, bot: { value: new THREE.Color("#2b3a6e") } };
  const skyMat = new THREE.ShaderMaterial({ uniforms: uni, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader: "uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h>0.15 ? mix(mid, top, smoothstep(0.15,0.7,h)) : mix(bot, mid, smoothstep(-0.05,0.15,h)); gl_FragColor = vec4(c,1.0); }" });
  const sky = new THREE.Mesh(geo, skyMat); sky.frustumCulled = false; scene.add(sky);
  // stars
  const R = rng(11); const pos = [];
  for (let i = 0; i < 1500; i++) { const a = R() * Math.PI * 2, e = R.range(0.12, 1.4); pos.push(Math.cos(a) * Math.cos(e) * 800, Math.sin(e) * 800, Math.sin(a) * Math.cos(e) * 800); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.9 }));
  stars.frustumCulled = false; scene.add(stars);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(22, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff6dc, fog: false }));
  scene.add(moon);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(128, 128, (c, w, h) => { const gr = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, "rgba(255,246,220,0.55)"); gr.addColorStop(1, "rgba(255,246,220,0)"); c.fillStyle = gr; c.fillRect(0, 0, w, h); }), fog: false, depthWrite: false, transparent: true }));
  halo.scale.set(150, 150, 1); scene.add(halo);
  return { sky, uni, stars, moon, halo };
}

export const MOODS = {
  night:   { fill: 0.55, top: "#060b24", mid: "#16234f", bot: "#2a3a70", fog: "#121c40", fogNear: 60, fogFar: 260, hemiSky: "#7f8fff", hemiGround: "#1a1a2e", hemiI: 0.75, sun: "#b9c8ff", sunI: 0.9, sunPos: [-40, 70, 30], stars: true, moon: true, exposure: 1.05, amb: 0.12 },
  dusk:    { top: "#1b2a6b", mid: "#c0607a", bot: "#ffb37a", fog: "#b8708a", fogNear: 90, fogFar: 320, hemiSky: "#ffd2b0", hemiGround: "#3b2a4a", hemiI: 1.0, sun: "#ffb072", sunI: 2.2, sunPos: [80, 28, -40], stars: false, moon: false, exposure: 1.0, amb: 0.1 },
  sunset:  { fill: 0.3, top: "#4a78c8", mid: "#f2a96b", bot: "#ffd9a0", fog: "#f0c49a", fogNear: 120, fogFar: 380, hemiSky: "#ffe6c4", hemiGround: "#4a4060", hemiI: 1.15, sun: "#ffc88a", sunI: 2.6, sunPos: [-70, 40, 35], stars: false, moon: false, exposure: 1.0, amb: 0.12 },
  day:     { top: "#3d8de0", mid: "#8cc4f2", bot: "#d6ecff", fog: "#cfe6fa", fogNear: 140, fogFar: 450, hemiSky: "#e6f2ff", hemiGround: "#5b6b4a", hemiI: 1.25, sun: "#fff3dc", sunI: 2.8, sunPos: [50, 90, 40], stars: false, moon: false, exposure: 1.0, amb: 0.15 },
  indoor:  { fill: 0.4, top: "#060b24", mid: "#16234f", bot: "#2a3a70", fog: "#121c40", fogNear: 200, fogFar: 600, hemiSky: "#ffe2c4", hemiGround: "#3a2f2a", hemiI: 0.55, sun: "#9fb0ff", sunI: 0.35, sunPos: [-30, 50, 40], stars: true, moon: true, exposure: 1.1, amb: 0.15 },
  dawn:    { top: "#3a5aa8", mid: "#e8a0a0", bot: "#ffe0b0", fog: "#e8c0b0", fogNear: 100, fogFar: 360, hemiSky: "#ffe4d0", hemiGround: "#4a4060", hemiI: 1.0, sun: "#ffd0a0", sunI: 1.8, sunPos: [-80, 20, 40], stars: false, moon: false, exposure: 1.0, amb: 0.12 },
};

// ---------------------------------------------------------------- SET: the main street at night
function buildStreet(root) {
  const g = group(root, SET_X.street, 0, 0);
  const t = T();
  plane(600, 600, texMat(t.grass), 0, 0, 0, -Math.PI / 2, g);
  const road = plane(14, 240, texMat(t.asphalt), 0, 0.02, 0, -Math.PI / 2, g);
  for (const s of [-1, 1]) { plane(4, 240, texMat(t.sidewalk), s * 9, 0.05, 0, -Math.PI / 2, g); m(box(0.3, 0.25, 240), mat("#cfc9bf"), s * 7.1, 0.12, 0, g); }
  for (let z = -115; z < 120; z += 6) { const d = m(box(0.35, 0.03, 2.6), mat("#ffd23f", { glow: "#ffd23f", glowI: 0.15 }), 0, 0.04, z, g); d.castShadow = false; }
  const wins = [];
  const houses = [];
  const occluders = [];
  let seed = 100;
  for (const s of [-1, 1]) for (let z = -90; z <= 90; z += 15) {
    const h = makeHouse(g, s * 19, z, s > 0 ? -Math.PI / 2 : Math.PI / 2, seed++, "warm");
    wins.push(...h.wins); houses.push({ x: s * 19, z, side: s, h });
    if ((z / 15) % 2 === 0) occluders.push(makeTree(g, s * 13.5, z + 7, seed++));
    else makeBush(g, s * 12.5, z + 5, seed++);
    if (seed % 3 === 0) makeFence(g, s * 11.6, z - 6, s * 11.6, z + 2.5);
    m(box(0.3, 1.6, 0.3), mat("#6b4226"), s * 11.4, 0.8, z + 3.5, g); m(rbox(0.6, 0.6, 1.0, 0.1), mat("#1982c4"), s * 11.4, 1.8, z + 3.5, g);
  }
  // lamps (two of them carry a real light, the rest glow)
  const lamps = [];
  for (let z = -84; z <= 84; z += 24) lamps.push(makeLamp(g, -8.2, z, Math.abs(z) < 30));
  for (let z = -72; z <= 84; z += 24) { const l = makeLamp(g, 8.2, z, Math.abs(z) < 20); l.rotation.y = Math.PI; lamps.push(l); }
  let cs = 300; for (const [x, z, r] of [[-5, -20, 0], [5, 12, Math.PI], [-5, 40, 0], [5, -45, Math.PI], [-5, 70, 0]]) makeCar(g, x, z, r, cs++);
  // hills and far houses
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; const hl = m(sph(70, 16, 10), mat("#2c4a2e"), Math.cos(a) * 230, -42, Math.sin(a) * 230, g); hl.scale.set(1.6, 1, 1); hl.castShadow = false; }
  // party decorations (shown by dress)
  const party = group(g);
  for (let z = -60; z <= 60; z += 20) makeStringLights(party, new THREE.Vector3(-8.2, 8, z), new THREE.Vector3(8.2, 8, z + 4), 22, 1.6);
  for (const hs of houses) if (Math.abs(hs.z) <= 60) makeBalloons(party, hs.side * 13, hs.z - 3, 4, hs.z + 7);
  for (const z of [-30, 15, 45]) { makeTable(party, -14, z, 4, 2); makeTable(party, 14, z + 10, 4, 2, "#3bceac"); }
  const spots = {
    center: [0, 0, 0, 0], sidewalkL: [-9, 0, 0, Math.PI / 2], sidewalkR: [9, 0, 0, -Math.PI / 2], road: [0, 0, 10, Math.PI],
    yardL: [-14, 0, 0, Math.PI / 2], yardR: [14, 0, 15, -Math.PI / 2], porchL: [-14.5, 0, 15, Math.PI / 2], porchR: [14.5, 0, -15, -Math.PI / 2],
    walkStart: [-9, 0, -12, 0], walkEnd: [-9, 0, 12, 0], window: [-14.5, 0, -30, Math.PI / 2],
    meetA: [-2.4, 0, 8, Math.PI / 2], meetB: [2.4, 0, 8, -Math.PI / 2], meetC: [3.6, 0, 9.6, -Math.PI / 2 - 0.4], meetD: [3.4, 0, 6.2, -Math.PI / 2 + 0.4],
  };
  // a crowd standing on the lawns for party/street scenes
  const seats = [];
  const R = rng(5);
  for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1; seats.push([s * R.range(11.5, 15.5), 0, R.range(-40, 40), s > 0 ? -Math.PI / 2 + R.range(-0.6, 0.6) : Math.PI / 2 + R.range(-0.6, 0.6)]); }
  const dress = (d) => {
    party.visible = d.activity === "party";
    const mood = { party: "party", games: "game", tv: "tv", phones: "phone", sleep: "dark", candy: "candy", practice: "practice" }[d.activity] || "warm";
    const R2 = rng(9);
    wins.forEach((w) => { w.material = windowMat(R2() < (mood === "dark" ? 0.92 : 0.18) ? (mood === "dark" ? "dark" : "warm") : mood); });
  };
  occluders.push(...lamps);
  return { name: "street", g, spots, seats, mood: "night", dress, occluders, camBounds: { xMin: -14.2, xMax: 14.2 }, wideCams: [[[-4, 22, -50], [0, 2, 10]], [[1, 3.6, 4], [-19, 4.4, 22]], [[6, 5, -26], [0, 3, 10]], [[7.5, 2.2, -8], [-5, 6, 22]], [[-1, 3.6, -8], [19, 4.4, -24]], [[34, 30, -6], [0, 0, 4]], [[0, 40, -70], [0, 0, 20]]] };
}

// ---------------------------------------------------------------- SET: a backyard (party / pool / grill)
function buildYard(root) {
  const g = group(root, SET_X.yard, 0, 0);
  const t = T();
  plane(300, 300, texMat(t.grass), 0, 0, 0, -Math.PI / 2, g);
  // back of the house with glowing sliding doors
  const house = group(g, 0, 0, -14);
  m(box(26, 9, 6), mat("#7fa7c9"), 0, 4.5, 0, house);
  const door = m(box(6, 4, 0.2), windowMat("warm"), -3, 2.2, 3.05, house);
  const w2 = m(box(3, 2, 0.2), windowMat("warm"), 7, 5.5, 3.05, house);
  const w3 = m(box(3, 2, 0.2), windowMat("warm"), -9, 5.5, 3.05, house);
  m(box(28, 0.5, 8), mat("#6b4226"), 0, 9.2, 0, house);
  // deck
  const deck = m(box(14, 0.6, 5), texMat(t.wood), -2, 0.3, -9, g);
  // fence
  makeFence(g, -20, -14, -20, 16, "#a0703f", 3); makeFence(g, 20, -14, 20, 16, "#a0703f", 3); makeFence(g, -20, 16, 20, 16, "#a0703f", 3);
  // pool
  m(rbox(12.6, 0.5, 7.6, 0.2), mat("#e9e4da"), 7, 0.25, 4, g);
  const water = m(box(11.6, 0.1, 6.6), mat("#33b5ff", { glow: "#1a8fd8", glowI: 0.9, rough: 0.05 }), 7, 0.46, 4, g); water.castShadow = false;
  const poolLight = new THREE.PointLight(0x4cc3ff, 40, 16, 1.5); poolLight.position.set(7, 1.2, 4); g.add(poolLight);
  // floatie
  m(new THREE.TorusGeometry(0.8, 0.28, 10, 20), mat("#ff70a6"), 5, 0.6, 3, g).rotation.x = Math.PI / 2;
  // string lights
  makeStringLights(g, new THREE.Vector3(-12, 8.5, -11), new THREE.Vector3(18, 7, 14), 26, 1.5);
  makeStringLights(g, new THREE.Vector3(12, 8.5, -11), new THREE.Vector3(-18, 7, 14), 26, 1.5);
  m(cyl(0.15, 0.15, 7, 8), mat("#6b4226"), 18, 3.5, 14, g); m(cyl(0.15, 0.15, 7, 8), mat("#6b4226"), -18, 3.5, 14, g);
  makeBunting(g, new THREE.Vector3(-20, 3.2, 16), new THREE.Vector3(20, 3.2, 16), 22, 0.6);
  // party table with food
  const tbl = makeTable(g, -8, 2, 6, 2.4, "#ff4d6d");
  const foods = group(tbl, 0, 2.15, 0);
  addItem(foods, "cake", -1.6, 0.25, 0, 1.2); addItem(foods, "popcorn", 0, 0.35, 0.2, 1); addItem(foods, "drink", 1.2, 0.3, -0.3, 1); addItem(foods, "drink", 1.6, 0.3, 0.4, 1);
  const pizzaBox = m(box(1.6, 0.15, 1.6), mat("#f4c542"), 2.2, 0.08, 0.0, foods);
  makeBalloons(g, -14, -6, 6, 3); makeBalloons(g, 15, -8, 5, 4); makeBalloons(g, -16, 12, 5, 8);
  // speaker
  m(rbox(1.6, 2.6, 1.4, 0.1), mat("#1b1b24"), -15, 1.3, -2, g); m(cyl(0.5, 0.5, 0.1, 16), mat("#444"), -15, 1.8, -1.28, g).rotation.x = Math.PI / 2;
  const glowy = new THREE.PointLight(0xff8ad8, 30, 20, 1.6); glowy.position.set(-8, 5, 3); g.add(glowy);
  makeTree(g, -24, 22, 41, 1.3); makeTree(g, 25, 20, 42, 1.2); makeTree(g, 0, 28, 43, 1.4);
  const spots = { center: [0, 0, 2, 0], table: [-8, 0, 4.2, Math.PI], pool: [7, 0, 9, Math.PI], deck: [-2, 0.6, -9, 0], lawnL: [-12, 0, 8, Math.PI / 2], lawnR: [14, 0, -4, -Math.PI / 2], gate: [0, 0, 14, Math.PI], speaker: [-12.5, 0, -1, -Math.PI / 2], fence: [0, 0, 13, Math.PI] };
  const seats = []; const R = rng(21);
  for (let i = 0; i < 22; i++) seats.push([R.range(-16, 16), 0, R.range(-6, 12), R.range(0, Math.PI * 2)]);
  const decor = [door, w2, w3];
  const dress = (d) => { const mood = d.activity === "games" ? "game" : d.activity === "tv" ? "tv" : d.activity === "sleep" ? "dark" : "warm"; decor.forEach((w) => (w.material = windowMat(mood))); };
  return { name: "yard", g, spots, seats, mood: "night", dress, camBounds: { zMin: -10.4, xMin: -19.5, xMax: 19.5, zMax: 15.5 }, wideCams: [[[0, 16, 30], [0, 1, -2]], [[22, 9, 22], [-2, 2, 0]]] };
}

// ---------------------------------------------------------------- SET: a living room (TV, couch, games)
function buildLivingroom(root) {
  const g = group(root, SET_X.livingroom, 0, 0);
  const t = T();
  const W = 22, D = 18, H = 9;
  plane(W, D, texMat(t.wood), 0, 0, 0, -Math.PI / 2, g);
  const wallM = texMat(t.wall);
  plane(W, H, wallM, 0, H / 2, -D / 2, 0, g);
  const lw = plane(D, H, wallM, -W / 2, H / 2, 0, 0, g); lw.rotation.y = Math.PI / 2;
  const rw = plane(D, H, wallM, W / 2, H / 2, 0, 0, g); rw.rotation.y = -Math.PI / 2;
  // the 4th wall (behind the couch): a room never opens onto the sky
  const bw = plane(W, H, wallM, 0, H / 2, D / 2, 0, g); bw.rotation.y = Math.PI; bw.userData.noSolid = true;
  plane(W, D, mat("#f2ead9", { double: true }), 0, H, 0, Math.PI / 2, g);
  m(box(W, 0.6, 0.2), mat("#ffffff"), 0, 0.3, -D / 2 + 0.1, g);
  // rug, couch, table
  m(box(10, 0.06, 7), texMat(t.carpet), 0, 0.03, 1, g);
  const couch = group(g, 0, 0, 5.5); const cm = mat("#c0504d");
  m(rbox(9, 1.6, 3.2, 0.3), cm, 0, 0.9, 0, couch); m(rbox(9, 2.6, 1.0, 0.3), cm, 0, 2.0, 1.2, couch);
  m(rbox(1.0, 2.2, 3.2, 0.3), cm, -4.6, 1.4, 0, couch); m(rbox(1.0, 2.2, 3.2, 0.3), cm, 4.6, 1.4, 0, couch);
  for (const x of [-2.8, 0, 2.8]) m(rbox(2.6, 0.5, 2.6, 0.2), mat("#d96b67"), x, 1.95, -0.1, couch);
  m(rbox(4.5, 0.3, 2.2, 0.08), texMat(t.darkwood), 0, 1.4, 1, g); for (const [x, z] of [[-2, 0.2], [2, 0.2], [-2, 1.8], [2, 1.8]]) m(box(0.2, 1.3, 0.2), mat("#3b2314"), x, 0.65, z, g);
  addItem(g, "popcorn", -1, 1.9, 1, 0.9); addItem(g, "drink", 1.2, 1.85, 0.8, 0.9);
  // TV wall
  m(rbox(9, 1.6, 2, 0.1), texMat(t.darkwood), 0, 0.8, -D / 2 + 1.2, g);
  m(rbox(10, 5.8, 0.4, 0.1), mat("#111111"), 0, 5.0, -D / 2 + 0.6, g);
  const tvTexCanvas = document.createElement("canvas"); tvTexCanvas.width = 512; tvTexCanvas.height = 288;
  const tvTex = new THREE.CanvasTexture(tvTexCanvas); tvTex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 5.3), new THREE.MeshStandardMaterial({ map: tvTex, emissive: 0xffffff, emissiveMap: tvTex, emissiveIntensity: 1.3, roughness: 0.3 }));
  screen.position.set(0, 5.0, -D / 2 + 0.82); g.add(screen);
  const tvLight = new THREE.PointLight(0x7fb8ff, 30, 18, 1.4); tvLight.position.set(0, 5, -D / 2 + 3); g.add(tvLight);
  // lamp + window + frames
  const lampG = group(g, -8.5, 0, 5); m(cyl(0.2, 0.3, 5, 10), mat("#3b2314"), 0, 2.5, 0, lampG); m(new THREE.CylinderGeometry(0.8, 1.2, 1.4, 16, 1, true), mat("#fff1c9", { glow: "#ffd98a", glowI: 1.2, double: true }), 0, 5.4, 0, lampG);
  const lampL = new THREE.PointLight(0xffc77a, 35, 20, 1.5); lampL.position.set(0, 5, 0); lampG.add(lampL);
  const win = m(box(0.2, 4, 5), mat("#1a2a5a", { glow: "#18285a", glowI: 0.8 }), W / 2 - 0.05, 5, -2, g);
  m(box(0.3, 4.4, 0.25), mat("#ffffff"), W / 2 - 0.1, 5, -2, g);
  for (const [x, c] of [[-7, "#ffd23f"], [7, "#3bceac"]]) { m(box(2.2, 1.6, 0.12), mat("#3b2314"), x, 6.0, -D / 2 + 0.08, g); m(box(1.9, 1.3, 0.14), mat(c), x, 6.0, -D / 2 + 0.1, g); }
  const plantG = group(g, 9, 0, -7); m(cyl(0.6, 0.45, 1.2, 12), mat("#c1440e"), 0, 0.6, 0, plantG); for (let i = 0; i < 4; i++) m(sph(0.7, 10, 8), mat("#3e7c3a"), (i % 2 - 0.5) * 0.6, 1.8 + i * 0.25, (i > 1 ? 0.3 : -0.3), plantG);
  const spots = { couchL: [-2.8, 0, 5.0, Math.PI, 2.05], couchM: [0, 0, 5.0, Math.PI, 2.05], couchR: [2.8, 0, 5.0, Math.PI, 2.05], tv: [0, 0, -5, 0], center: [0, 0, 1.5, Math.PI], window: [8.5, 0, -2, -Math.PI / 2], door: [-8, 0, -4, Math.PI / 2], floor: [5.6, 0, -2.5, Math.PI / 2] };
  const seats = [[-2.8, 0, 5.2, Math.PI, 2.05], [0, 0, 5.2, Math.PI, 2.05], [2.8, 0, 5.2, Math.PI, 2.05]];
  let tvMode = "game";
  const drawTV = (time) => {
    const c = tvTexCanvas.getContext("2d"), w = 512, h = 288;
    if (tvMode === "game") {
      c.fillStyle = "#1b1f4a"; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 6; i++) { c.fillStyle = ["#3bceac", "#ff4d6d", "#ffd23f"][i % 3]; c.fillRect(((i * 97 + time * 120) % (w + 60)) - 60, 190 - (i % 2) * 60, 60, 20); }
      c.fillStyle = "#4cff7a"; c.fillRect(0, 230, w, 58);
      c.fillStyle = "#ffffff"; c.fillRect(120 + Math.sin(time * 3) * 40, 180 - Math.abs(Math.sin(time * 5)) * 50, 26, 40);
      c.font = "bold 28px 'Luckiest Guy', sans-serif"; c.fillStyle = "#ffd23f"; c.fillText("LEVEL " + (12 + Math.floor(time)), 16, 36);
    } else if (tvMode === "tv") {
      const k = Math.floor(time * 2) % 3; c.fillStyle = ["#ffb4a2", "#a2d2ff", "#cdb4db"][k]; c.fillRect(0, 0, w, h);
      c.fillStyle = "#ffffff"; c.beginPath(); c.arc(w / 2 + Math.sin(time) * 80, h / 2, 50, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#1b1320"; c.fillRect(w / 2 + Math.sin(time) * 80 - 22, h / 2 - 10, 10, 14); c.fillRect(w / 2 + Math.sin(time) * 80 + 12, h / 2 - 10, 10, 14);
    } else { c.fillStyle = "#05070d"; c.fillRect(0, 0, w, h); }
    tvTex.needsUpdate = true;
  };
  const dress = (d) => { tvMode = d.activity === "games" ? "game" : d.activity === "tv" ? "tv" : d.activity === "sleep" ? "off" : "game"; tvLight.visible = tvMode !== "off"; };
  return { name: "livingroom", g, spots, seats, mood: "indoor", dress, camBounds: { xMin: -10.6, xMax: 10.6, zMin: -8.6, zMax: 8.6, yMax: 8.6 }, tick: drawTV, wideCams: [[[6, 6.5, -5.5], [-0.5, 2.6, 4.5]], [[-7, 5.5, -3], [1, 2.6, 5]], [[0, 7, 9], [0, 4, -6]]] };
}

// ---------------------------------------------------------------- SET: the hero's bedroom
function buildBedroom(root) {
  const g = group(root, SET_X.bedroom, 0, 0);
  const t = T();
  const W = 18, D = 16, H = 9;
  plane(W, D, texMat(t.wood), 0, 0, 0, -Math.PI / 2, g);
  const wm = new THREE.MeshStandardMaterial({ color: "#5b4a8a", roughness: 0.9 });
  plane(W, H, wm, 0, H / 2, -D / 2, 0, g);
  const lw = plane(D, H, wm, -W / 2, H / 2, 0, 0, g); lw.rotation.y = Math.PI / 2;
  const rw = plane(D, H, wm, W / 2, H / 2, 0, 0, g); rw.rotation.y = -Math.PI / 2;
  plane(W, D, mat("#e8e0f0", { double: true }), 0, H, 0, Math.PI / 2, g);
  // bed
  const bed = group(g, -5, 0, -4);
  m(rbox(5, 1.2, 8, 0.15), texMat(t.darkwood), 0, 0.6, 0, bed); m(rbox(4.8, 0.8, 7.6, 0.3), mat("#ffffff"), 0, 1.5, 0, bed);
  m(rbox(4.9, 0.5, 4.8, 0.25), mat(PAL.purple), 0, 1.9, 1.3, bed); m(rbox(3.5, 0.6, 1.4, 0.3), mat("#ffffff"), 0, 2.1, -2.9, bed);
  m(rbox(5, 3.5, 0.5, 0.15), texMat(t.darkwood), 0, 1.75, -4, bed);
  // desk + lamp
  const desk = group(g, 5, 0, -6); m(box(6, 0.3, 3), texMat(t.darkwood), 0, 3, 0, desk); for (const [x, z] of [[-2.8, -1.3], [2.8, -1.3], [-2.8, 1.3], [2.8, 1.3]]) m(box(0.25, 3, 0.25), mat("#3b2314"), x, 1.5, z, desk);
  m(cyl(0.3, 0.4, 0.15, 12), mat("#2b2d42"), -2, 3.2, -0.5, desk); m(cyl(0.06, 0.06, 1.6, 8), mat("#2b2d42"), -2, 4.0, -0.5, desk); m(new THREE.ConeGeometry(0.6, 0.7, 12, 1, true), mat("#ffc531", { glow: "#ffd98a", glowI: 1.0, double: true }), -1.6, 4.8, -0.3, desk);
  const deskL = new THREE.PointLight(0xffd59a, 40, 16, 1.5); deskL.position.set(-1.5, 4.3, 0); desk.add(deskL);
  for (let i = 0; i < 4; i++) addItem(desk, "book", 1.5 + i * 0.35, 3.75, -0.8, 0.8, Math.PI / 2);
  // window with night + moon glow
  m(box(5, 4, 0.2), mat("#1a2a5a", { glow: "#1b2e66", glowI: 0.9 }), 3, 5.5, -D / 2 + 0.05, g); m(box(5.4, 0.3, 0.3), mat("#ffffff"), 3, 3.4, -D / 2 + 0.15, g);
  m(box(0.25, 4, 0.25), mat("#ffffff"), 3, 5.5, -D / 2 + 0.15, g);
  const moonL = new THREE.SpotLight(0x9fb4ff, 60, 30, 0.5, 0.6); moonL.position.set(3, 7, -D / 2 + 1); moonL.target.position.set(0, 0, 2); g.add(moonL); g.add(moonL.target);
  // poster (her star) + shelf with empty trophy spot
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(3, 4), new THREE.MeshStandardMaterial({ map: canvasTex(256, 340, (c, w, h) => { c.fillStyle = "#14213d"; c.fillRect(0, 0, w, h); c.fillStyle = "#ffc531"; const cx = w / 2, cy = h * 0.42, R = 80, r = 34; c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; c.lineTo(cx + Math.cos(a) * (i % 2 ? r : R), cy + Math.sin(a) * (i % 2 ? r : R)); } c.fill(); c.font = `48px ${FONT}`; c.textAlign = "center"; c.fillText("DREAM", w / 2, h * 0.85); }), roughness: 0.8 }));
  poster.position.set(-W / 2 + 0.05, 5.5, 3); poster.rotation.y = Math.PI / 2; g.add(poster);
  m(box(0.8, 0.2, 5), texMat(t.darkwood), W / 2 - 0.5, 5.5, 2, g);
  const rug = m(cyl(3, 3, 0.05, 32), mat("#ffc531"), 1, 0.03, 3, g);
  const spots = { bed: [-5, 0, 1, Math.PI], desk: [5, 0, -3.8, Math.PI], center: [1, 0, 3, Math.PI], window: [3, 0, -5.5, Math.PI], mirror: [-6, 0, 5, Math.PI / 2], sleep: [-5, 1.6, -4, 0] };
  return { name: "bedroom", g, spots, seats: [], mood: "indoor", camBounds: { xMin: -8.6, xMax: 8.6, zMin: -7.6, zMax: 7.6, yMax: 8.6 }, dress: () => {}, wideCams: [[[-2, 5.6, -5.8], [5, 3.6, -3.6]], [[-3, 6.5, 6], [4, 3.2, -5]], [[6, 6, 6], [-4, 2, -3]]] };
}

// ---------------------------------------------------------------- SET: the hero's practice spot (driveway, night, one lamp)
const GEAR = {
  basketball: { item: "basketball", move: "dribble", venue: "court" },
  soccer: { item: "soccerball", move: "kick", venue: "field" },
  football: { item: "soccerball", move: "kick", venue: "field" },
  running: { item: null, move: "jog", venue: "field" },
  guitar: { item: "guitar", move: "guitar", venue: "stage" },
  music: { item: "guitar", move: "guitar", venue: "stage" },
  singing: { item: "mic", move: "sing", venue: "stage" },
  dancing: { item: null, move: "dancepractice", venue: "stage" },
  study: { item: "book", move: "read", venue: "stage" },
  spelling: { item: "book", move: "read", venue: "stage" },
  karate: { item: null, move: "punch", venue: "stage" },
  boxing: { item: null, move: "punch", venue: "stage" },
  cooking: { item: "spatula", move: "stir", venue: "stage" },
  baking: { item: "spatula", move: "stir", venue: "stage" },
  chess: { item: "chesspiece", move: "think", venue: "stage" },
  art: { item: "brush", move: "paint", venue: "stage" },
  painting: { item: "brush", move: "paint", venue: "stage" },
  workout: { item: "dumbbell", move: "lift", venue: "field" },
  jumprope: { item: null, move: "jumprope", venue: "court" },
  tennis: { item: "racket", move: "shoot", venue: "court" },
  baseball: { item: "bat", move: "shoot", venue: "field" },
};
export function gearFor(thing = "basketball") {
  const k = String(thing).toLowerCase();
  for (const key of Object.keys(GEAR)) if (k.includes(key)) return { key, ...GEAR[key] };
  return { key: "basketball", ...GEAR.basketball };
}

function buildPractice(root) {
  const g = group(root, SET_X.practice, 0, 0);
  const t = T();
  plane(300, 300, texMat(t.grass), 0, 0, 0, -Math.PI / 2, g);
  m(box(16, 0.1, 22), texMat(t.concrete), 0, 0.05, 0, g);
  // house side + garage
  const hs = group(g, 0, 0, -13);
  m(box(30, 10, 6), mat("#e9c46a"), 0, 5, 0, hs);
  const garage = m(box(11, 6.5, 0.3), new THREE.MeshStandardMaterial({ map: canvasTex(256, 160, (c, w, h) => { c.fillStyle = "#f1ece2"; c.fillRect(0, 0, w, h); c.fillStyle = "rgba(0,0,0,0.12)"; for (let y = 0; y < h; y += 40) c.fillRect(0, y, w, 4); }), roughness: 0.7 }), 0, 3.25, 3.1, hs);
  const s = new THREE.Shape(); s.moveTo(-16, 0); s.lineTo(0, 4); s.lineTo(16, 0);
  m(new THREE.ExtrudeGeometry(s, { depth: 7, bevelEnabled: false }), mat("#5a3e36"), 0, 10, -3.5, hs);
  m(box(1, 0.6, 0.8), mat("#2b2d42"), 0, 7.3, 3.4, hs); m(box(0.8, 0.2, 0.6), glowMat("#ffe2a8", 3), 0, 7.0, 3.5, hs);
  const spot = new THREE.SpotLight(0xffe0a8, 180, 40, 0.75, 0.5, 1.4); spot.position.set(0, 7.2, -9); spot.target.position.set(0, 0, 0); spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); g.add(spot); g.add(spot.target);
  const win = m(box(3, 2.4, 0.2), windowMat("warm"), 10, 6, -9.9, g);
  // street edge, lamp, bushes, bins
  const lamp = makeLamp(g, 9, 9, true); lamp.rotation.y = Math.PI;
  m(box(80, 0.04, 10), texMat(t.asphalt), 0, 0.03, 16, g);
  makeBush(g, -9.5, -8, 61); makeBush(g, 9.5, -6, 62); makeTree(g, -13, 6, 63, 1.2); makeTree(g, 14, -2, 64, 1.1);
  m(rbox(1.4, 2.2, 1.4, 0.1), mat("#2a9d8f"), -8, 1.1, -9, g); m(rbox(1.4, 2.2, 1.4, 0.1), mat("#3d405b"), -6.2, 1.1, -9, g);
  makeHouse(g, -30, -5, Math.PI / 2, 71, "warm"); makeHouse(g, 30, -8, -Math.PI / 2, 72, "warm"); makeHouse(g, 0, 40, Math.PI, 73, "warm");
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const hl = m(sph(70, 16, 10), mat("#2c4a2e"), Math.cos(a) * 220, -42, Math.sin(a) * 220, g); hl.scale.set(1.6, 1, 1); hl.castShadow = false; }
  // gear groups
  const gear = {};
  gear.court = group(g); { const pole = m(cyl(0.2, 0.2, 9, 10), mat("#2b2d42"), 0, 4.5, -9.5, gear.court); const bb = m(box(4, 2.6, 0.2), mat("#ffffff"), 0, 9.5, -9.2, gear.court); m(box(1.6, 1.1, 0.22), mat("#e63946"), 0, 9.1, -9.1, gear.court); m(new THREE.TorusGeometry(0.75, 0.06, 8, 24), mat("#ff5a1f"), 0, 8.2, -8.3, gear.court).rotation.x = Math.PI / 2; const net = m(new THREE.CylinderGeometry(0.75, 0.5, 1.0, 12, 1, true), new THREE.MeshStandardMaterial({ color: 0xffffff, wireframe: true }), 0, 7.7, -8.3, gear.court); }
  gear.field = group(g); { const gm = mat("#ffffff"); m(cyl(0.12, 0.12, 4, 8), gm, -4, 2, -9, gear.field); m(cyl(0.12, 0.12, 4, 8), gm, 4, 2, -9, gear.field); m(cyl(0.12, 0.12, 8, 8), gm, 0, 4, -9, gear.field).rotation.z = Math.PI / 2; const net = m(box(8, 4, 2), new THREE.MeshStandardMaterial({ color: 0xffffff, wireframe: true }), 0, 2, -10, gear.field); for (const x of [-5, -2, 1, 4]) m(new THREE.ConeGeometry(0.3, 0.8, 10), mat("#ff924c"), x, 0.4, 4, gear.field); }
  gear.stage = group(g); { m(box(6, 0.4, 4), texMat(t.wood), 0, 0.2, -7, gear.stage); m(rbox(1.4, 2.2, 1.2, 0.1), mat("#1b1b24"), -2.8, 1.5, -8, gear.stage); m(cyl(0.05, 0.05, 4, 6), mat("#2b2d42"), 2.4, 2, -6.5, gear.stage); }
  const spots = { practice: [0, 0, 3, Math.PI], hoop: [0, 0, -8.3, 0], gear: [0, 0, -6, 0], porch: [-6, 0, -8, Math.PI], window: [10, 0, -8, Math.PI], street: [0, 0, 14, Math.PI], driveway: [0, 0, 6, Math.PI] };
  const dress = (d) => { const v = gearFor(d.thing).venue; gear.court.visible = v === "court"; gear.field.visible = v === "field"; gear.stage.visible = v === "stage"; };
  return { name: "practice", g, spots, seats: [], mood: "night", dress, camBounds: { zMin: -8.6 }, wideCams: [[[11, 6, -5], [0, 3.4, 2.5]], [[-12, 5, 9], [1, 3.6, -2]], [[0, 13, 23], [0, 2.5, -2]], [[-9, 4, -4], [1, 3.6, 3]]] };
}

// ---------------------------------------------------------------- SET: the big public event (court / field / stage)
function buildVenue(root) {
  const g = group(root, SET_X.venue, 0, 0);
  const t = T();
  plane(500, 500, texMat(t.grass), 0, 0, 0, -Math.PI / 2, g);
  const kinds = {};
  // ----- court
  kinds.court = group(g);
  { const k = kinds.court;
    const tex = canvasTex(512, 1024, (c, w, h) => { c.fillStyle = "#2f6fd6"; c.fillRect(0, 0, w, h); c.fillStyle = "#ff8a3d"; c.fillRect(w * 0.3, 0, w * 0.4, h * 0.22); c.fillRect(w * 0.3, h * 0.78, w * 0.4, h * 0.22); c.strokeStyle = "#ffffff"; c.lineWidth = 8; c.strokeRect(8, 8, w - 16, h - 16); c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w, h / 2); c.stroke(); c.beginPath(); c.arc(w / 2, h / 2, 70, 0, Math.PI * 2); c.stroke(); c.fillStyle = "#ffd23f"; c.beginPath(); c.arc(w / 2, h / 2, 60, 0, Math.PI * 2); c.fill(); c.beginPath(); c.arc(w / 2, h * 0.22, 100, 0, Math.PI); c.stroke(); c.beginPath(); c.arc(w / 2, h * 0.78, 100, Math.PI, 0); c.stroke(); });
    plane(24, 44, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), 0, 0.03, 0, -Math.PI / 2, k);
    for (const s of [-1, 1]) { m(cyl(0.3, 0.3, 10, 10), mat("#2b2d42"), 0, 5, s * 23, k); m(box(5, 3.2, 0.25), mat("#ffffff"), 0, 10.5, s * 22.2, k); m(box(2, 1.3, 0.28), mat("#e63946"), 0, 10.1, s * 22.1, k); m(new THREE.TorusGeometry(0.9, 0.07, 8, 24), mat("#ff5a1f"), 0, 9.0, s * 21.1, k).rotation.x = Math.PI / 2; m(new THREE.CylinderGeometry(0.9, 0.6, 1.1, 12, 1, true), new THREE.MeshStandardMaterial({ color: 0xffffff, wireframe: true }), 0, 8.4, s * 21.1, k); }
  }
  // ----- field
  kinds.field = group(g);
  { const k = kinds.field;
    const tex = canvasTex(512, 1024, (c, w, h) => { for (let y = 0; y < h; y += 64) { c.fillStyle = (y / 64) % 2 ? "#4c9a3c" : "#57a845"; c.fillRect(0, y, w, 64); } c.strokeStyle = "#ffffff"; c.lineWidth = 7; c.strokeRect(10, 10, w - 20, h - 20); c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w, h / 2); c.stroke(); c.beginPath(); c.arc(w / 2, h / 2, 80, 0, Math.PI * 2); c.stroke(); c.strokeRect(w * 0.25, 10, w * 0.5, h * 0.14); c.strokeRect(w * 0.25, h * 0.86 - 10, w * 0.5, h * 0.14); });
    plane(30, 54, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), 0, 0.03, 0, -Math.PI / 2, k);
    for (const s of [-1, 1]) { const gm = mat("#ffffff", { rough: 0.4 }); m(cyl(0.28, 0.28, 4.6, 10), gm, -4.6, 2.3, s * 26.5, k); m(cyl(0.28, 0.28, 4.6, 10), gm, 4.6, 2.3, s * 26.5, k); m(cyl(0.28, 0.28, 9.5, 10), gm, 0, 4.6, s * 26.5, k).rotation.z = Math.PI / 2; const net = m(box(9, 4.5, 2.4), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, roughness: 0.9 }), 0, 2.25, s * 27.8, k); net.castShadow = false; m(box(9.2, 4.6, 2.5), new THREE.MeshStandardMaterial({ color: 0xffffff, wireframe: true }), 0, 2.25, s * 27.8, k); }
  }
  // ----- stage (town talent show)
  kinds.stage = group(g);
  { const k = kinds.stage;
    m(box(22, 2.2, 12), texMat(t.wood), 0, 1.1, -16, k);
    m(box(24, 14, 0.6), mat("#2b1a4a"), 0, 9, -22, k);
    const cur = mat("#b3122e", { rough: 0.8 });
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) m(cyl(0.6, 0.6, 12, 10), cur, s * (10.5 - i * 1.0), 8.2, -21 + i * 0.05, k);
    m(box(26, 2, 1.2), cur, 0, 15, -21.4, k);
    for (const s of [-1, 1]) { const sp = new THREE.SpotLight(0xfff0d0, 260, 50, 0.38, 0.5, 1.2); sp.position.set(s * 9, 14, -6); sp.target.position.set(0, 2.2, -15); k.add(sp); k.add(sp.target); m(cyl(0.6, 0.8, 1.2, 12), mat("#1b1b1b"), s * 9, 14, -6, k); }
    makeStringLights(k, new THREE.Vector3(-14, 10, -10), new THREE.Vector3(14, 10, -10), 28, 1.2);
    // judges table
    m(box(8, 2, 2), mat("#14213d"), 0, 1, -4, k);
  }
  // ----- bleachers / seats (shared): on the +x side for court/field, facing the stage for stage
  const bleach = group(g);
  const seatsCourtField = [];
  for (let row = 0; row < 5; row++) {
    m(box(4, 1.0 + row * 1.1, 40), mat(row % 2 ? "#9aa5b1" : "#b8c2cc"), 17 + row * 2.2, (1.0 + row * 1.1) / 2, 0, bleach);
    for (let i = 0; i < 11; i++) seatsCourtField.push([16.6 + row * 2.2, 1.0 + row * 1.1, -16 + i * 3.2 + (row % 2) * 1.2, -Math.PI / 2, 1.0 + row * 1.1]);
  }
  const seatsStage = [];
  const benches = group(g);
  for (let row = 0; row < 4; row++) { m(box(20, 1.0, 1.2), mat("#8d5524"), 0, 0.5, 6 + row * 4, benches); for (let i = 0; i < 7; i++) seatsStage.push([-9 + i * 3, 0, 6.2 + row * 4, Math.PI, 1.05]); }
  // banner + scoreboard (textures rebuilt per story)
  const bannerMesh = new THREE.Mesh(new THREE.PlaneGeometry(16, 3), new THREE.MeshStandardMaterial({ map: signTex("SUMMER CUP"), roughness: 0.7 }));
  const sbGroup = group(g);
  const sbCanvas = document.createElement("canvas"); sbCanvas.width = 512; sbCanvas.height = 300; const sbTex = new THREE.CanvasTexture(sbCanvas); sbTex.colorSpace = THREE.SRGBColorSpace;
  m(box(9, 5.6, 0.6), mat("#1b1b1b"), 0, 0, 0, sbGroup);
  const sbFace = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 5), new THREE.MeshStandardMaterial({ map: sbTex, emissive: 0xffffff, emissiveMap: sbTex, emissiveIntensity: 1.2 })); sbFace.position.z = 0.31; sbGroup.add(sbFace);
  m(cyl(0.3, 0.3, 8, 8), mat("#2b2d42"), -3, -6.5, -0.3, sbGroup); m(cyl(0.3, 0.3, 8, 8), mat("#2b2d42"), 3, -6.5, -0.3, sbGroup);
  g.add(bannerMesh);
  // the banner stands on two posts (never floats)
  const bannerPosts = group(bannerMesh, 0, 0, -0.12);
  for (const x of [-7.4, 7.4]) m(cyl(0.18, 0.18, 4.6, 8), mat("#2b2d42"), x, -3.8, 0, bannerPosts);
  let score = { home: 0, guest: 0, labelA: "HOME", labelB: "GUEST", style: "score" };
  const drawScore = () => {
    const c = sbCanvas.getContext("2d"), w = 512, h = 300;
    c.fillStyle = "#0b0b0f"; c.fillRect(0, 0, w, h);
    c.fillStyle = "#ffcf3f"; c.font = `44px ${FONT}`; c.textAlign = "center";
    c.fillText(score.labelA, w * 0.27, 66); c.fillText(score.labelB, w * 0.73, 66);
    c.fillStyle = "#ff4d3d"; c.font = `140px ${FONT}`; c.fillText(String(score.home), w * 0.27, 220); c.fillText(String(score.guest), w * 0.73, 220);
    sbTex.needsUpdate = true;
  };
  drawScore();
  const fenceG = group(g); makeFence(fenceG, -30, -34, 30, -34, "#ffffff", 3); makeFence(fenceG, -30, 34, 30, 34, "#ffffff", 3);
  makeBunting(g, new THREE.Vector3(-14, 9, -30), new THREE.Vector3(14, 9, -30), 20, 0.8);
  for (let i = 0; i < 6; i++) makeTree(g, -40 + i * 16, -48, 80 + i, 1.4);
  makeHouse(g, -45, -10, Math.PI / 2, 91, "warm"); makeHouse(g, -45, 15, Math.PI / 2, 92, "warm");
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; const hl = m(sph(80, 16, 10), mat("#4f8f3a"), Math.cos(a) * 260, -50, Math.sin(a) * 260, g); hl.scale.set(1.6, 1, 1); hl.castShadow = false; }
  let kind = "court";
  const spotsByKind = {
    court: { center: [0, 0, 0, 0], shoot: [0, 0, 14, 0], hoop: [0, 0, 19, 0], entrance: [-10, 0, -18, Math.PI / 4], sideline: [11, 0, 0, -Math.PI / 2], bench: [-11, 0, 4, Math.PI / 2], mid: [0, 0, 6, 0], friend: [3, 0, 2, -0.6] },
    field: { center: [0, 0, 0, 0], shoot: [0, 0, 18, 0], hoop: [0, 0, 24, 0], entrance: [-12, 0, -20, Math.PI / 4], sideline: [13, 0, 0, -Math.PI / 2], bench: [-13, 0, 4, Math.PI / 2], mid: [0, 0, 8, 0], friend: [3, 0, 2, -0.6] },
    stage: { center: [0, 2.2, -15, 0], shoot: [0, 2.2, -14, 0], hoop: [0, 2.2, -15, 0], entrance: [-9, 2.2, -16, Math.PI / 2], sideline: [-12, 0, -6, Math.PI / 2], bench: [-3, 0, -4, 0], mid: [0, 2.2, -13, 0], friend: [3, 2.2, -14, -0.5], judges: [0, 0, -2.6, Math.PI] },
  };
  const S = { name: "venue", g, spots: spotsByKind.court, seats: seatsCourtField, mood: "sunset", wideCams: [] };
  S.setScore = (home, guest, la, lb) => { const changed = home !== score.home || guest !== score.guest || (la && la !== score.labelA) || (lb && lb !== score.labelB); score.home = home; score.guest = guest; if (la) score.labelA = la; if (lb) score.labelB = lb; if (changed) drawScore(); };
  S.dress = (d) => {
    kind = gearFor(d.thing).venue;
    for (const k of Object.keys(kinds)) kinds[k].visible = k === kind;
    bleach.visible = kind !== "stage"; benches.visible = kind === "stage";
    S.spots = spotsByKind[kind];
    S.seats = kind === "stage" ? seatsStage : seatsCourtField;
    bannerMesh.material.map = signTex((d.eventName || "SUMMER CUP").toUpperCase(), { bg: "#ffd23f", fg: "#2b1a4a" });
    bannerMesh.material.needsUpdate = true;
    bannerPosts.visible = kind !== "stage";
    if (kind === "stage") { bannerMesh.position.set(0, 17.3, -21.2); bannerMesh.rotation.set(0, 0, 0); sbGroup.position.set(-15, 8, -14); sbGroup.rotation.y = 0.5; }
    else { bannerMesh.position.set(-14.5, 6, 0); bannerMesh.rotation.set(0, Math.PI / 2, 0); sbGroup.position.set(kind === "court" ? -9 : 0, kind === "court" ? 13 : 11, kind === "field" ? -33 : -30); sbGroup.rotation.y = kind === "court" ? 0.25 : 0; }
    S.inserts = { scoreboard: [[sbGroup.position.x + Math.sin(sbGroup.rotation.y) * 25, sbGroup.position.y - 2.5, sbGroup.position.z + Math.cos(sbGroup.rotation.y) * 25], [sbGroup.position.x, sbGroup.position.y, sbGroup.position.z]], banner: [[bannerMesh.position.x + Math.sin(bannerMesh.rotation.y) * 40, bannerMesh.position.y, bannerMesh.position.z + Math.cos(bannerMesh.rotation.y) * 40], [bannerMesh.position.x, bannerMesh.position.y, bannerMesh.position.z]] };
    S.mood = d.eventMood || "sunset";
    S.kind = kind;
    S.wideCams = kind === "stage" ? [[[0, 12, 30], [0, 4, -12]], [[16, 8, 18], [0, 3, -12]]] : [[[-22, 16, -36], [6, 2, 6]], [[-20, 9, 30], [6, 2, -4]]];
  };
  S.dress({ thing: "basketball" });
  return S;
}

// ---------------------------------------------------------------- SET: classroom (school examples)
function buildClassroom(root) {
  const g = group(root, SET_X.classroom, 0, 0);
  const t = T();
  const W = 26, D = 22, H = 10;
  plane(W, D, texMat(t.wood), 0, 0, 0, -Math.PI / 2, g);
  const wm = new THREE.MeshStandardMaterial({ color: "#a8d5ba", roughness: 0.9 });
  plane(W, H, wm, 0, H / 2, -D / 2, 0, g);
  const lw = plane(D, H, wm, -W / 2, H / 2, 0, 0, g); lw.rotation.y = Math.PI / 2;
  const rw = plane(D, H, wm, W / 2, H / 2, 0, 0, g); rw.rotation.y = -Math.PI / 2;
  plane(W, D, mat("#f4f1e8", { double: true }), 0, H, 0, Math.PI / 2, g);
  m(box(14, 5, 0.2), mat("#1f3b2c"), 0, 5.5, -D / 2 + 0.15, g); m(box(14.6, 5.6, 0.15), mat("#8d5524"), 0, 5.5, -D / 2 + 0.08, g);
  m(box(5, 2.6, 2.4), mat("#8d5524"), -7, 1.3, -6, g);
  const seats = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) { const x = -7.5 + c * 5, z = -1 + r * 5; m(box(3, 0.25, 2), mat("#d9a066"), x, 2.6, z, g); m(box(0.2, 2.6, 0.2), mat("#555"), x, 1.3, z, g); m(box(2.2, 0.25, 1.8), mat("#457b9d"), x, 1.5, z + 1.8, g); seats.push([x, 0, z + 1.9, Math.PI, 1.6]); }
  const L = new THREE.PointLight(0xfff2d8, 50, 40, 1.2); L.position.set(0, 9, 2); g.add(L);
  for (const x of [-12.9]) for (const z of [-4, 4]) m(box(0.2, 4, 4), mat("#9fd3ff", { glow: "#9fd3ff", glowI: 0.7 }), x, 5.5, z, g);
  const spots = { center: [0, 0, 6, Math.PI], board: [0, 0, -8, 0], teacher: [-3, 0, -7, 0], desk1: [-7.5, 0, 0.9, Math.PI], desk2: [-2.5, 0, 0.9, Math.PI], door: [11, 0, 6, -Math.PI / 2] };
  return { name: "classroom", g, spots, seats, mood: "indoor", camBounds: { xMin: -12.6, xMax: 12.6, zMin: -10.6, zMax: 10.6, yMax: 9.6 }, dress: () => {}, wideCams: [[[10, 7.5, -7], [-2, 2.5, 4]], [[-9, 7, 9], [2, 3, -5]]] };
}

// ---------------------------------------------------------------- SET: town square with town hall (mayor, announcements)
function buildSquare(root) {
  const g = group(root, SET_X.square, 0, 0);
  const t = T();
  plane(400, 400, texMat(t.grass), 0, 0, 0, -Math.PI / 2, g);
  m(cyl(22, 22, 0.1, 48), texMat(t.concrete), 0, 0.05, 0, g);
  // town hall: a cream two-storey hall with a clock tower and a green copper dome, purple and gold banners
  const th = group(g, 0, 0, -24);
  const cream = mat("#efe3c8"), goldTrim = mat("#ffc531", { metal: 0.5, rough: 0.4 }), purple = mat("#6b3fd4");
  m(rbox(30, 10, 10, 0.3), cream, 0, 5, 0, th);
  m(box(30.6, 0.5, 10.6), goldTrim, 0, 10.2, 0, th);
  m(box(30.6, 0.6, 10.6), mat("#cdbf9f"), 0, 0.3, 0, th);
  m(rbox(6.4, 8, 6.4, 0.2), cream, 0, 14.2, -0.5, th);
  m(box(6.8, 0.4, 6.8), goldTrim, 0, 18.2, -0.5, th);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3.4, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat("#3aa58a", { metal: 0.3, rough: 0.5 }));
  dome.position.set(0, 18.4, -0.5); th.add(dome);
  m(cyl(0.12, 0.25, 2.4, 10), goldTrim, 0, 22.9, -0.5, th);
  const clock = m(cyl(1.9, 1.9, 0.3, 32), mat("#ffffff", { glow: "#fff4d0", glowI: 0.9 }), 0, 15, 2.75, th); clock.rotation.x = Math.PI / 2;
  const ring = m(new THREE.TorusGeometry(1.95, 0.14, 8, 32), goldTrim, 0, 15, 2.9, th);
  for (const s2 of [-1, 1]) {
    m(box(1.8, 5.6, 0.12), purple, s2 * 7.5, 6.2, 5.1, th);
    m(box(1.8, 0.3, 0.14), goldTrim, s2 * 7.5, 3.5, 5.12, th);
    for (const y of [3, 7.3]) m(box(2.2, 2.6, 0.2), windowMat("warm"), s2 * 11.5, y, 5.05, th);
  }
  const door = m(rbox(4.2, 5.4, 0.3, 0.4), mat("#4a2c1f"), 0, 2.7, 5.05, th);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.5), new THREE.MeshStandardMaterial({ map: signTex("TOWN HALL", { bg: "#6b3fd4", fg: "#ffc531" }) })); sign.position.set(0, 8.4, 5.1); th.add(sign);
  // podium + fountain
  m(box(2.4, 3, 1.6), mat("#14213d"), 0, 1.5, -14, g);
  m(cyl(4, 4.4, 1.2, 32), mat("#cfc9bf"), 0, 0.6, 6, g); const fw = m(cyl(3.6, 3.6, 0.2, 32), mat("#33b5ff", { glow: "#1a6fb0", glowI: 0.5, rough: 0.1 }), 0, 1.15, 6, g); fw.castShadow = false;
  m(cyl(0.6, 0.8, 3, 12), mat("#cfc9bf"), 0, 2, 6, g);
  for (const [x, z] of [[-16, -8], [16, -8], [-18, 10], [18, 10]]) makeLamp(g, x, z, false);
  makeTree(g, -26, 0, 101, 1.3); makeTree(g, 26, 2, 102, 1.3); makeTree(g, -24, 18, 103); makeTree(g, 24, 18, 104);
  makeHouse(g, -38, -20, Math.PI / 2, 111, "warm"); makeHouse(g, 38, -20, -Math.PI / 2, 112, "warm");
  const L = new THREE.PointLight(0xffd59a, 70, 40, 1.4); L.position.set(0, 9, -8); g.add(L);
  const seats = []; const R = rng(31);
  for (let i = 0; i < 26; i++) seats.push([R.range(-14, 14), 0, R.range(-6, 16), Math.PI + R.range(-0.4, 0.4)]);
  const spots = { center: [0, 0, 0, Math.PI], podium: [0, 0, -12.5, 0], townhall: [0, 0, -17, 0], fountain: [0, 0, 11, Math.PI], crowd: [0, 0, 4, Math.PI] };
  return { name: "square", g, spots, seats, mood: "night", dress: () => {}, wideCams: [[[0, 14, 34], [0, 5, -12]], [[22, 8, 20], [0, 4, -10]]] };
}

// ---------------------------------------------------------------- build them all
export function buildSets(scene) {
  const root = new THREE.Group(); scene.add(root);
  const sets = {
    street: buildStreet(root), yard: buildYard(root), livingroom: buildLivingroom(root), bedroom: buildBedroom(root),
    practice: buildPractice(root), venue: buildVenue(root), classroom: buildClassroom(root), square: buildSquare(root),
  };
  for (const [k, s] of Object.entries(sets)) { s.origin = SET_X[k]; s.g.visible = false; }
  return sets;
}
export function worldPos(set, spot) {
  const p = Array.isArray(spot) ? spot : set.spots[spot] || set.spots.center || [0, 0, 0, 0];
  return { x: set.origin + p[0], y: p[1], z: p[2], ry: p[3] || 0, seatY: p[4] };
}
