// Pieces: anything a story needs that the town does not have (a dragon, a robot, a costume, a giant cake...).
// The AI describes it as a PARTS LIST in story.json; this file builds it from simple blocky shapes, sizes it, and
// moves it. The director (timeline.mjs) decides where it appears: beside people, on their heads, in a hand, or as
// the big thing in the middle of a shot.
//
// story.json → "pieces": [{ "name": "dragon", "use": "companion" | "costume" | "prop" | "big", "size": 3,
//   "fly": true, "parts": [{ "id": "body", "shape": "box", "size": [2, 1.4, 3], "color": "#3bb273", "at": [0, 2, 0],
//   "turn": [0, 0, 0], "parent": "body", "motion": "flap", "glow": false }] }]
import * as THREE from "three";
import { rbox, cyl, sph, mat, glowMat } from "./kit.js";

const SHAPES = ["box", "ball", "cone", "cylinder", "egg", "ring", "wing"];
const MOTIONS = ["flap", "bob", "spin", "wag", "glow", "pulse", "none"];
const deg = (d) => ((+d || 0) * Math.PI) / 180;
const num = (v, d) => (Number.isFinite(+v) ? +v : d);
const vec3 = (a, d) => (Array.isArray(a) ? [num(a[0], d[0]), num(a[1], d[1]), num(a[2], d[2])] : d);

// Checks a piece and says what to fix, in plain words. Returns a list of problems (empty = fine).
export function checkPiece(p) {
  const out = [];
  if (!p || typeof p !== "object") return ["a piece must be an object"];
  if (!p.name) out.push("give the piece a name (the word the story uses, e.g. «dragon»)");
  if (!["companion", "costume", "prop", "big"].includes(p.use)) out.push(`«${p.name}»: use must be companion, costume, prop or big`);
  if (!Array.isArray(p.parts) || p.parts.length < 2) out.push(`«${p.name}»: needs at least 2 parts`);
  else if (p.parts.length > 60) out.push(`«${p.name}»: at most 60 parts (now ${p.parts.length})`);
  const ids = new Set();
  for (const [i, q] of (p.parts || []).entries()) {
    if (!SHAPES.includes(q.shape)) out.push(`«${p.name}» part ${i + 1}: shape must be one of ${SHAPES.join(", ")}`);
    if (q.parent && !ids.has(q.parent)) out.push(`«${p.name}» part ${i + 1}: parent «${q.parent}» must be a part listed before it`);
    if (q.motion && !MOTIONS.includes(q.motion)) out.push(`«${p.name}» part ${i + 1}: motion must be one of ${MOTIONS.join(", ")}`);
    if (q.id) ids.add(q.id);
  }
  return out;
}

function shapeMesh(q) {
  const [w, h, d] = vec3(q.size, [1, 1, 1]).map((x) => Math.max(0.02, Math.min(40, Math.abs(x))));
  const material = q.glow ? glowMat(q.color || "#ffd23f", 1.6) : mat(q.color || "#cccccc", { rough: 0.7 });
  let geo;
  switch (q.shape) {
    case "ball": geo = sph(0.5); break;
    case "egg": geo = sph(0.5); break;
    case "cone": geo = new THREE.ConeGeometry(0.5, 1, 20); break;
    case "cylinder": geo = cyl(0.5, 0.5, 1, 20); break;
    case "ring": geo = new THREE.TorusGeometry(0.4, 0.1, 10, 28); break;
    case "wing": { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(1, 0.15); s.lineTo(0.85, -0.55); s.lineTo(0.45, -0.3); s.lineTo(0.2, -0.65); s.closePath();
      geo = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false }); geo.translate(0, 0, -0.04); break; }
    default: geo = rbox(1, 1, 1, 0.12);
  }
  const mesh = new THREE.Mesh(geo, material);
  mesh.scale.set(w, q.shape === "egg" ? h * 1.25 : h, d);
  mesh.castShadow = true;
  return mesh;
}

// Builds the piece; returns { root, parts: [{ obj, motion, base }], spec }. Its feet sit at y = 0, height = spec.size.
export function buildPiece(spec) {
  const root = new THREE.Group(); root.name = "piece:" + spec.name;
  const holder = new THREE.Group(); root.add(holder);
  const byId = new Map(), parts = [];
  for (const q of spec.parts || []) {
    if (!SHAPES.includes(q.shape)) continue;
    const joint = new THREE.Group();
    const [x, y, z] = vec3(q.at, [0, 0, 0]), [rx, ry, rz] = vec3(q.turn, [0, 0, 0]);
    joint.position.set(x, y, z); joint.rotation.set(deg(rx), deg(ry), deg(rz));
    joint.add(shapeMesh(q));
    (q.parent && byId.get(q.parent) ? byId.get(q.parent) : holder).add(joint);
    if (q.id) byId.set(q.id, joint);
    parts.push({ obj: joint, motion: q.motion || "none", base: joint.rotation.clone(), baseY: joint.position.y, baseS: 1, phase: parts.length * 0.7, mesh: joint.children[0] });
  }
  // size it: tallest point = spec.size (default 3), feet on the ground, centred
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(holder);
  const h = Math.max(0.01, box.max.y - box.min.y), k = num(spec.size, 3) / h;
  holder.scale.setScalar(k);
  holder.position.set(-((box.max.x + box.min.x) / 2) * k, -box.min.y * k, -((box.max.z + box.min.z) / 2) * k);
  return { root, holder, parts, spec, height: num(spec.size, 3) };
}

// Moves a built piece at time t (seconds). Pure function of t, so any frame can be drawn in any order.
export function animatePiece(P, t, { flying = false, excited = false } = {}) {
  const sp = excited ? 1.6 : 1;
  for (const q of P.parts) {
    const s = Math.sin(t * 6 * sp + q.phase);
    q.obj.rotation.copy(q.base); q.obj.position.y = q.baseY;
    if (q.motion === "flap") q.obj.rotation.z = q.base.z + s * 0.55;
    else if (q.motion === "wag") q.obj.rotation.y = q.base.y + s * 0.4;
    else if (q.motion === "spin") q.obj.rotation.y = q.base.y + t * 2.5 * sp;
    else if (q.motion === "bob") q.obj.position.y = q.baseY + Math.sin(t * 3 + q.phase) * 0.08;
    else if (q.motion === "pulse") q.obj.scale.setScalar(1 + Math.sin(t * 5 + q.phase) * 0.06);
    else if (q.motion === "glow" && q.mesh.material.emissiveIntensity != null) q.mesh.material.emissiveIntensity = 1.2 + Math.sin(t * 4 + q.phase) * 0.8;
  }
  P.holder.rotation.z = flying ? Math.sin(t * 2.2) * 0.06 : 0;
}
