// The director: builds the town once, then draws any frame of a plan (shots + captions) on request.
// Every frame is a pure function of its time, so 4 browser tabs can draw different parts of the film at once.
import * as THREE from "three";
import { buildSets, makeSky, MOODS, worldPos, gearFor } from "./sets.js";
import { buildPiece, animatePiece } from "./pieces.js";
import { makePerson, makeDog, makeFishbowl, poseFish, pose, setFace, putOn, hold, lookForRole, randomLook, makeItem } from "./people.js";
import { rng, clamp, smooth, easeInOut, easeOut, lerp, FONT, canvasTex, mat, sph, m } from "./kit.js";

const W = 1080, H = 1920;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const out = document.createElement("canvas"); out.width = W; out.height = H;
const ctx = out.getContext("2d");

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, W / H, 0.9, 2000);
const sky = makeSky(scene);
const hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 1); scene.add(hemi);
const amb = new THREE.AmbientLight(0xffffff, 0.1); scene.add(amb);
const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 300 });
scene.add(sun); scene.add(sun.target);
const fill = new THREE.DirectionalLight(0xffffff, 0.45); scene.add(fill); scene.add(fill.target);
scene.fog = new THREE.Fog(0x000000, 50, 300);
const sets = buildSets(scene);

let PLAN = null;
const actors = new Map();      // id -> person/dog/fish
const crowd = [];              // generic townsfolk
let crowdShown = [];           // crowd members placed in the current shot
const props = new THREE.Group(); scene.add(props);
const fxGroup = new THREE.Group(); scene.add(fxGroup);
let ball = null;

// ------------------------------------------------------------------ load a plan
// pieces made from the story's parts lists: one pool of copies per piece (a copy for each place it shows in a frame)
const piecePools = new Map();
let lastBig = null;
function pieceCopy(name, n) {
  const pool = piecePools.get(name); if (!pool) return null;
  while (pool.items.length <= n) {
    const P = buildPiece(pool.spec); P.root.visible = false; scene.add(P.root); pool.items.push(P);
    if (pool.halfW == null) { P.root.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(P.root); pool.halfW = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2; }
  }
  return pool.items[n];
}
function placePieces(shot, set, placed, t) {
  for (const pool of piecePools.values()) for (const P of pool.items) P.root.visible = false;
  lastBig = null;
  const used = {};
  // every face in the picture (a companion never goes in front of one)
  const heads = [...Object.values(placed), ...crowdShown].filter((o) => o.kind === "person" && o.root.visible).map(headPoint);
  camera.updateMatrixWorld();
  const camR = v3(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize(), camF = v3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize();
  const covers = (P) => {
    P.root.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(P.root).expandByScalar(-0.1), cam = camera.position;
    if (b.containsPoint(cam)) return true;
    return heads.some((h) => { _ray.set(cam, h.clone().sub(cam).normalize()); return _ray.intersectBox(b, _hit) && _hit.distanceTo(cam) < h.distanceTo(cam) - 0.5; });
  };
  const placedBoxes = [];
  const put = (name, pos, ry, opts) => {
    const P = pieceCopy(name, (used[name] = (used[name] ?? -1) + 1)); if (!P) return null;
    P.root.position.copy(pos); P.root.rotation.set(0, ry, 0); P.root.scale.setScalar(opts.scale || 1); P.root.visible = true; P.wornBy = opts.wornBy || null; animatePiece(P, t + used[name] * 0.37, opts); return P;
  };
  for (const pc of shot.pieces || []) {
    const spec = piecePools.get(pc.name)?.spec; if (!spec) continue;
    // in a crowd only every third person, and only the ones well behind the front row (never across a face up front)
    const owners = pc.on === "crowd" ? crowdShown.filter((p, i) => i % 3 === 0 && p.root.position.distanceTo(camera.position) > 11) : (pc.on || []).map((id) => placed[id]).filter(Boolean);
    if (pc.mode === "big") {
      const c = worldPos(set, pc.spot || "center");
      lastBig = put(pc.name, v3(c.x + (pc.dx || 0), (spec.fly ? 4 : 0) + (pc.dy || 0), c.z + (pc.dz || 0)), pc.ry ?? c.ry ?? 0, { flying: !!spec.fly, excited: true, scale: pc.scale });
      continue;
    }
    const fr = shot.cam?.frame || "medium";
    // the shot list decides which shots have companions (the draft keeps them to roomy shots; the director may add
    // one anywhere): the stage draws what the shot says, and only skips a spot that would put it in a wall or a face
    for (const a of owners) {
      const ry = a.root.rotation.y, side = pc.side || 1;
      const right = v3(Math.cos(ry), 0, -Math.sin(ry)), fwd = dirOf(ry);
      // on the head: a costume is worn over it; anything else (a pet, a hat-sized creature) sits on top of it
      // on the back (a cape, wings, a backpack): hangs from the shoulders and follows the body (runs, sits, lies down)
      if (pc.mode === "head" && spec.wear === "back" && a.neck && a.hips) {
        a.root.updateMatrixWorld(true);
        const k = (pc.scale || 1) * a.root.scale.y, top = a.neck.localToWorld(v3(0, -0.05, -0.58));
        const q = a.hips.getWorldQuaternion(new THREE.Quaternion()), up = v3(0, 1, 0).applyQuaternion(q);
        const P = put(pc.name, top.clone().sub(up.multiplyScalar(spec.size * k)), ry, { scale: k, wornBy: a });
        if (P) P.root.quaternion.copy(q);
        continue;
      }
      if (pc.mode === "head") { const h = headPoint(a); put(pc.name, spec.use === "costume" ? h.clone().add(v3(0, -spec.size * 0.42, 0)) : h.clone().add(v3(0, 0.72 * a.root.scale.y, 0)), ry, { scale: pc.scale, wornBy: spec.use === "costume" ? a : null }); }
      else if (pc.mode === "hand") { const w = new THREE.Vector3(); (a.handR || a.root).getWorldPosition(w); put(pc.name, w.add(v3(0, -spec.size * 0.3 * (pc.scale || 1), 0)).add(fwd.clone().multiplyScalar(0.3 + spec.size * 0.15 * (pc.scale || 1))), ry, { scale: pc.scale }); }
      else {
        // beside its owner AS THE CAMERA SEES IT: to the left or right on screen (the side with more room), a little
        // further from the lens than the owner, its whole width clear of the owner's body; never in front of a face
        const flies = pc.fly ?? spec.fly;
        const fly = flies ? 3.2 + Math.sin(t * 2.4) * 0.25 : 0;
        const halfW = (piecePools.get(pc.name).halfW ?? spec.size * 0.5) * (pc.scale || 1), off = 0.9 + halfW + 0.25;
        const solids = solidsNow(set, shot);
        // the star of the shot (the line names it) stands level with its owner, not behind: it reads as big as the words say
        const depth = pc.star ? -0.3 : 0.5 + halfW * 0.3;
        const spotFor = (sd) => a.root.position.clone().addScaledVector(camR, off * sd).addScaledVector(camF, depth).add(v3(0, fly, 0));
        const first = pc.side || (a.root.position.clone().project(camera).x > 0.1 ? -1 : 1);
        // never inside a wall, never within 3.5 m of the lens, never inside a person (its owner included)
        const people = [...Object.values(placed), ...crowdShown].filter((o) => o.kind === "person" && o.root.visible && o !== a).map((o) => o.root.position);
        const badSpot = (q) => bodyHits(q, solids, spec.size * 0.35, spec.size) > 0.2 || q.distanceTo(camera.position) < 3.5 + spec.size * 0.5
          || people.some((pp) => Math.hypot(pp.x - q.x, pp.z - q.z) < 0.9 + spec.size * 0.35 && q.y < pp.y + 5);
        let done = false;
        for (const sd of [first, -first]) {
          const pos = spotFor(sd); if (badSpot(pos)) continue;
          const P = put(pc.name, pos, ry, { flying: !!flies, excited: !!pc.excited, scale: pc.scale }); if (!P) break;
          const pb = new THREE.Box3().setFromObject(P.root).expandByScalar(-0.2);
          const clashes = placedBoxes.some((q) => q.intersectsBox(pb));
          if (!covers(P) && !(clashes && pc.on === "crowd")) { done = true; placedBoxes.push(pb); break; }
          P.root.visible = false; used[pc.name]--;
        }
        // a named owner keeps their companion even when both sides touch a face (the inspector says so, the director
        // decides); a crowd member's companion is simply left out
        if (!done && pc.on !== "crowd") for (const sd of [first, -first]) { const pos = spotFor(sd); if (!badSpot(pos)) { put(pc.name, pos, ry, { flying: !!flies, excited: !!pc.excited, scale: pc.scale }); break; } }
      }
    }
  }
}
function load(plan) {
  stickers.clear();
  for (const pool of piecePools.values()) for (const P of pool.items) scene.remove(P.root);
  piecePools.clear();
  for (const spec of plan.pieces || []) piecePools.set(spec.name, { spec, items: [] });
  PLAN = plan;
  const seed = plan.seed || 1;
  for (const c of plan.cast || []) {
    let a;
    if (c.kind === "dog") a = makeDog(c.look || {}, c.id);
    else if (c.kind === "fish") a = makeFishbowl(c.id);
    else a = makePerson(c.look || lookForRole(c.role, c.name, seed), c.id);
    a.root.visible = false; scene.add(a.root); actors.set(c.id, a);
  }
  const R = rng(seed * 7 + 3);
  for (let i = 0; i < (plan.crowdSize || 36); i++) {
    const p = makePerson(randomLook(seed * 1000 + i), "crowd" + i);
    p.root.visible = false; p.phase = R() * 10; scene.add(p.root); crowd.push(p);
  }
  ball = makeItem(gearFor(plan.story?.thing).item === "soccerball" ? "soccerball" : "basketball");
  ball.visible = false; scene.add(ball);
  for (const s of Object.values(sets)) s.dress?.(plan.story || {});
  window.__loaded = true;
}

// ------------------------------------------------------------------ helpers
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
function dirOf(a) { return v3(Math.sin(a), 0, Math.cos(a)); }
function noise1(t, s = 1) { return Math.sin(t * 1.7 * s + 1.3) * 0.5 + Math.sin(t * 2.9 * s + 0.4) * 0.3 + Math.sin(t * 5.3 * s + 2.1) * 0.2; }

function applyMood(name, set) {
  const md = MOODS[name] || MOODS.night;
  sky.uni.top.value.set(md.top); sky.uni.mid.value.set(md.mid); sky.uni.bot.value.set(md.bot);
  scene.fog.color.set(md.fog); scene.fog.near = md.fogNear; scene.fog.far = md.fogFar;
  hemi.color.set(md.hemiSky); hemi.groundColor.set(md.hemiGround); hemi.intensity = md.hemiI;
  amb.intensity = md.amb;
  sun.color.set(md.sun); sun.intensity = md.sunI;
  sky.stars.visible = md.stars; sky.moon.visible = md.moon; sky.halo.visible = md.moon;
  renderer.toneMappingExposure = md.exposure;
  fill.intensity = md.fill ?? 0.45;
  return md;
}

// Actors' world positions (feet) and the point to frame (chest/head).
function headPoint(a) {
  if (a.kind === "dog") return a.root.position.clone().add(v3(0, 2.0 * a.root.scale.y, 0));
  if (a.kind === "fish") return a.root.position.clone().add(v3(0, 1.0, 0));
  // the real head position (works for sitting, lying, push-ups...)
  a.root.updateMatrixWorld(true);
  return a.head.getWorldPosition(new THREE.Vector3()).add(v3(0, 0.1 * a.root.scale.y, 0));
}

// ------------------------------------------------------------------ one frame
let curSet = null;
let measuring = false, lastLum = 1;
let lastPlaced = {}, lastShot = null;

// ---- the physics check: nothing stands inside anything
// The solid things of the place on screen (houses, fences, trees, furniture, walls), as boxes in world space.
// Floors, roads and huge planes are not solids. Cached per place and per dressing (court / field / stage...).
function shown(o) { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; }
// (lamp posts and trees are «occluders»: they already step aside when they would hide the subject or block a walk,
// so the sight-line test leaves them out: sightOnly = true)
function solidsNow(set, shot, sightOnly = false) {
  const key = set.name + JSON.stringify(shot?.dress || {}) + (sightOnly ? "/sight" : "");
  set._solidCache = set._solidCache || {};
  if (set._solidCache[key]) return set._solidCache[key];
  if (!set._occMarked) { for (const o of set.occluders || []) o.traverse((x) => (x.userData.occ = true)); set._occMarked = true; }
  const out = [];
  set.g.updateMatrixWorld(true);
  set.g.traverse((o) => {
    if (!o.isMesh || !shown(o) || o.userData.noSolid || (sightOnly && o.userData.occ)) return;
    const b = new THREE.Box3().setFromObject(o), sz = b.getSize(new THREE.Vector3());
    if (sz.y < 0.35 || sz.x > 60 || sz.z > 60) return;
    out.push(b);
  });
  set._solidCache[key] = out;
  return out;
}
// how deep a standing body (a column of radius r around p, from its feet to its head) sits inside the solids
function bodyHits(p, solids, r = 0.75, h = 4.6) {
  let worst = 0;
  for (const b of solids) {
    if (b.max.y < p.y + 0.5 || b.min.y > p.y + h) continue;
    const cx = Math.max(b.min.x, Math.min(p.x, b.max.x)), cz = Math.max(b.min.z, Math.min(p.z, b.max.z));
    const d = Math.hypot(p.x - cx, p.z - cz);
    if (d < r - 0.2) worst = Math.max(worst, r - d);
  }
  return worst;
}
const OUTDOOR_SETS = new Set(["street", "yard", "practice", "square"]);
const STILL_ON_FURNITURE = new Set(["sit", "sleep", "lie", "pushup", "game", "watch", "eat"]);
function standing(A, a) { return a.kind === "person" && !STILL_ON_FURNITURE.has(A.move) && A.seatY == null && !(A.dy > 0.3) && !String(A.spot || "").match(/couch|seat|bed|chair|desk/); }
// is something solid between the camera and this point? (a lamp pole cutting off a hand, a wall over a face)
const _ray = new THREE.Ray(), _hit = new THREE.Vector3();
function blocked(from, to, solids) {
  const dir = to.clone().sub(from), dist = dir.length(); _ray.set(from, dir.normalize());
  for (const b of solids) { if (b.containsPoint(from)) continue; if (_ray.intersectBox(b, _hit) && _hit.distanceTo(from) < dist - 0.6) return true; }
  return false;
}
function sightTrouble(shot) {
  const on = shot.cam?.on?.[0]; const a = on && lastPlaced[on]; if (!a || a.kind !== "person") return false;
  const solids = solidsNow(sets[shot.set] || sets.street, shot, true), cam = camera.position.clone();
  const pts = [headPoint(a)]; for (const h of [a.handL, a.handR]) if (h) { const w = new THREE.Vector3(); h.getWorldPosition(w); pts.push(w); }
  return pts.some((p) => blocked(cam, p, solids));
}
// the sight-line check for one shot (4 moments per second): if a pole or wall hides the subject's face or hands, film
// it from the other side; if both sides are blocked, step the subject 1.5 m toward the camera's side.
function clearSight(k) {
  const shot = PLAN.shots[k], fps = PLAN.fps || 30; if (!shot.cam?.on?.length || shot.cam.frame === "piece") return null;
  const frames = []; for (let t = shot.t0 + 0.04; t < shot.t1; t += 0.25) frames.push(Math.round(t * fps));
  const bad = () => frames.some((f) => { drawFrame(f); return sightTrouble(shot); });
  if (!bad()) return null;
  const side0 = shot.cam.side || 1; shot.cam.side = -side0;
  if (!bad()) return { side: shot.cam.side };
  shot.cam.side = side0;
  const A = (shot.actors || []).find((x) => x.id === shot.cam.on[0]);
  if (A) { for (const [ox, oz] of [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) { A.dx = (A.dx || 0) + ox; A.dz = (A.dz || 0) + oz; if (!bad()) return { id: A.id, dx: A.dx, dz: A.dz }; A.dx -= ox; A.dz -= oz; } }
  for (const fr of ["full", "low", "medium", "wide"]) {        // last try: another angle on the same moment
    if (fr === shot.cam.frame) continue;
    const old = shot.cam.frame; shot.cam.frame = fr;
    for (const sd of [side0, -side0]) { shot.cam.side = sd; if (!bad()) return { frame: fr, side: sd }; }
    shot.cam.frame = old; shot.cam.side = side0;
  }
  return { stuck: true };
}
// framing: the main person's face must be on screen, not at the very edge, and not a speck in a shot meant to show them
function frameTrouble(shot) {
  const on = shot.cam?.on?.[0], a = on && lastPlaced[on]; if (!a || a.kind !== "person") return false;
  const h = headPoint(a).project(camera), feet = a.root.position.clone().project(camera);
  // when the story's piece is the star (a dragon bigger than a house), the person may be small and off-centre: only a
  // face off the screen is trouble
  if (shot.pieces?.some((q) => q.star)) return h.z > 1 || Math.abs(h.x) > 0.95 || h.y > 0.95 || h.y < -0.95;
  if (h.z > 1 || Math.abs(h.x) > 0.75 || h.y > 0.9 || h.y < -0.8) return true;
  return !["wide", "crowd", "top", "insert", "piece", "group"].includes(shot.cam.frame) && Math.abs(h.y - feet.y) < 0.2;
}
function fixFraming(k) {
  const shot = PLAN.shots[k], fps = PLAN.fps || 30; if (!shot.cam?.on?.length || shot.cam.frame === "piece") return null;
  const fr = [shot.t0 + 0.1, (shot.t0 + shot.t1) / 2, Math.max(shot.t0 + 0.1, shot.t1 - 0.1)].map((t) => Math.round(t * fps));
  const bad = () => fr.some((f) => { drawFrame(f); return frameTrouble(shot); });
  if (!bad()) return null;
  const old = shot.cam.frame;
  for (const f of ["medium", "full", "close"]) { if (f === old) continue; shot.cam.frame = f; if (!bad()) return { frame: f }; }
  shot.cam.frame = old; return { stuck: true };
}
// tests a shot at its start, middle and end; moves any standing person who is inside something (or inside another
// person) to the nearest free spot: rings of 1.2, 2.4 and 3.6 m around where they were. Returns what it moved.
function unclip(k) {
  const shot = PLAN.shots[k], fps = PLAN.fps || 30;
  const frames = [];                       // 4 moments per second, so a walk past a lamp pole is caught too
  for (let t = shot.t0 + 0.04; t < shot.t1; t += 0.25) frames.push(Math.round(t * fps));
  frames.push(Math.round(Math.max(shot.t0 + 0.05, shot.t1 - 0.04) * fps));
  const moved = [];
  const badness = (A) => {
    let worst = 0;
    for (const f of frames) {
      drawFrame(f);
      const a = lastPlaced[A.id]; if (!a || !standing(A, a)) return 0;
      const set = sets[shot.set] || sets.street, p = a.root.position;
      worst = Math.max(worst, bodyHits(p, solidsNow(set, shot), 1.0));   // arms reach about 1 m from the middle
      for (const [id, o] of Object.entries(lastPlaced)) if (id !== A.id && o.kind === "person") { const d = Math.hypot(o.root.position.x - p.x, o.root.position.z - p.z); if (d < 1.3) worst = Math.max(worst, 1.3 - d); }
    }
    return worst;
  };
  for (const A of shot.actors || []) {
    if (badness(A) < 0.25) continue;
    const dx0 = A.dx || 0, dz0 = A.dz || 0, tdx0 = A.tdx || 0, tdz0 = A.tdz || 0;
    let fixed = false;
    for (const rr of [1.2, 2.4, 3.6]) {
      for (let j = 0; j < 8 && !fixed; j++) {
        const ang = (j / 8) * Math.PI * 2, ox = Math.cos(ang) * rr, oz = Math.sin(ang) * rr;
        A.dx = dx0 + ox; A.dz = dz0 + oz; if (A.to) { A.tdx = tdx0 + ox; A.tdz = tdz0 + oz; }
        if (badness(A) < 0.15) fixed = true;
      }
      if (fixed) break;
    }
    if (!fixed) { A.dx = dx0; A.dz = dz0; if (A.to) { A.tdx = tdx0; A.tdz = tdz0; } }
    moved.push({ id: A.id, fixed, dx: A.dx || 0, dz: A.dz || 0, tdx: A.tdx, tdz: A.tdz });
  }
  return moved;
}
// ---- faces on screen (for captions and the inspector): centre, top, bottom and half width, as shares of the screen
function faceBox(o) {
  const hc = headPoint(o), s = o.root.scale.y, c = hc.clone().project(camera);
  if (c.z >= 1 || o.root.position.distanceTo(camera.position) < 0.5) return null;
  const top = (1 - hc.clone().add(v3(0, 0.8 * s, 0)).project(camera).y) / 2, bot = (1 - hc.clone().add(v3(0, -0.75 * s, 0)).project(camera).y) / 2;
  return { x: (c.x + 1) / 2, y: (1 - c.y) / 2, top, bot, hw: (bot - top) * (H / W) * 0.42, who: o.id || "a crowd person", dist: hc.distanceTo(camera.position) };
}
function faceList() {
  const out = [];
  for (const pool of piecePools.values()) for (const P of pool.items) {
    if (!P.root.visible || pool.spec.use === "big") continue;
    const b = new THREE.Box3().setFromObject(P.root), c = b.getCenter(new THREE.Vector3());
    if (c.clone().project(camera).z >= 1) continue;
    const top = (1 - v3(c.x, b.max.y, c.z).project(camera).y) / 2, mid = (1 - c.clone().project(camera).y) / 2;
    const xa = (v3(b.min.x, c.y, c.z).project(camera).x + 1) / 2, xb = (v3(b.max.x, c.y, c.z).project(camera).x + 1) / 2;
    if (mid - top > 0.02) out.push({ x: (xa + xb) / 2, y: (top + mid) / 2, top, bot: mid, hw: Math.min(0.25, Math.abs(xb - xa) / 3), who: `the ${pool.spec.name}`, dist: c.distanceTo(camera.position) });
  }
  for (const o of [...Object.values(lastPlaced), ...crowdShown]) {
    if (o.kind !== "person" || !o.root.visible) continue;
    const f = faceBox(o);
    if (f && f.bot > 0 && f.top < 1 && f.x + f.hw > 0 && f.x - f.hw < 1) out.push(f);
  }
  return out;
}
// where the caption word goes: the first band (lower third first) that covers no face big enough to notice
const CAP_H = 0.03;
const BANDS = { top: 0.18, upper: 0.3, middle: 0.5, lower: 0.665, bottom: 0.88 };
function captionPlace(word, halfW = 0.3) {
  const faces = faceList().filter((f) => f.bot - f.top > 0.025);
  const hits = (y) => faces.filter((f) => !(y + CAP_H < f.top - 0.01 || y - CAP_H > f.bot + 0.01) && Math.abs(f.x - 0.5) < halfW + f.hw);
  const pref = BANDS[lastShot?.caption] ?? (lastShot?.cam?.frame === "crowd" ? 0.88 : null);
  // low on the screen first (like the viral originals), then higher only to keep clear of a face
  const bands = [...(pref ? [pref] : []), word.y || 0.82, 0.88, 0.76, 0.68, 0.3, 0.18, 0.94];
  for (const y of bands) if (!hits(y).length) return { y };
  // no free band: never the main person's face, then the smallest faces
  const main = lastShot?.cam?.on?.[0];
  let best = null;
  for (const y of bands) { const h = hits(y), score = h.some((f) => f.who === main) ? 99 : Math.max(...h.map((f) => f.bot - f.top)); if (!best || score < best.score) best = { y, score, clash: h[0] }; }
  return { y: best.y, clash: best.clash };
}

// ---- the inspector: everything wrong with one shot, as a list. It changes nothing: the director decides the fix.
// Kinds: inside (a body in a wall, an object or another body), blocked (something between the lens and the face or
// hands), cut (face cut by the frame edge, subject tiny or missing), lens (camera inside something), caption (the
// word sits on a face), piece (the story's piece over a face or through a body), dark (black picture).
function inspect(k) {
  const shot = PLAN.shots[k], fps = PLAN.fps || 30, set = sets[shot.set] || sets.street;
  const out = [], seen = new Set(), comp = [];
  const add = (kind, what, t) => { const key = kind + what; if (seen.has(key)) return; seen.add(key); out.push({ kind, what, at: +t.toFixed(2) }); };
  const times = []; for (let t = shot.t0 + 0.05; t < shot.t1 - 0.03; t += 0.25) times.push(t);
  times.push(Math.max(shot.t0 + 0.05, shot.t1 - 0.05));
  // the person the shot is about (over the shoulder: the one we look at, not the shoulder)
  const fr = shot.cam?.frame || "medium", onId = fr === "ots" ? (shot.cam?.on?.[1] || shot.cam?.on?.[0]) : shot.cam?.on?.[0];
  const roomy = ["wide", "crowd", "top", "insert", "piece", "group"].includes(fr);
  const solids = solidsNow(set, shot), sightSolids = solidsNow(set, shot, true);
  for (const t of times) {
    drawFrame(Math.min(Math.round(t * fps), Math.ceil(shot.t1 * fps) - 1));
    const cam = camera.position.clone();
    const people = Object.entries(lastPlaced).filter(([, o]) => o.kind === "person");
    // inside: standing people in walls, objects or each other; crowd people inside each other or the actors
    for (const A of shot.actors || []) {
      const a = lastPlaced[A.id]; if (!a) continue;
      if (standing(A, a) && bodyHits(a.root.position, solids, 0.9) >= 0.25) add("inside", `${A.id} is inside a wall or an object`, t);
      if (a.kind !== "person") continue;
      for (const [id, o] of people) if (id > A.id && Math.hypot(o.root.position.x - a.root.position.x, o.root.position.z - a.root.position.z) < 1.0 && Math.abs(o.root.position.y - a.root.position.y) < 2) add("inside", `${A.id} and ${id} stand inside each other`, t);
      for (const p of crowdShown) if (p.root.visible && Math.hypot(p.root.position.x - a.root.position.x, p.root.position.z - a.root.position.z) < 1.0 && Math.abs(p.root.position.y - a.root.position.y) < 2) add("inside", `a crowd person stands inside ${A.id}`, t);
    }
    for (let i = 0; i < crowdShown.length; i++) for (let j = i + 1; j < crowdShown.length; j++) {
      const p = crowdShown[i].root, q = crowdShown[j].root;
      if (!p.visible || !q.visible || p.position.distanceTo(cam) > 30) continue;
      if (Math.hypot(p.position.x - q.position.x, p.position.z - q.position.z) < 0.9 && Math.abs(p.position.y - q.position.y) < 1) add("inside", "two crowd people stand inside each other", t);
    }
    // the lens: never inside or against a solid
    if (sightSolids.some((b) => b.distanceToPoint(cam) < 0.25)) add("lens", "the camera is inside or against an object", t);
    // the subject: in the shot, face on screen, big enough, nothing in front of it
    const a = onId && lastPlaced[onId];
    if (onId && !a && !roomy) add("cut", `${onId} is not in the shot`, t);
    // faces turned away: whoever speaks, and the person the shot is about (in an over-the-shoulder shot, the 2nd one)
    const facing = (o) => { const f = dirOf(o.root.rotation.y), to = cam.clone().sub(o.root.position).setY(0).normalize(); return f.dot(to); };
    const mustFace = new Set((shot.actors || []).filter((A) => A.talk).map((A) => A.id));
    if (!["behind", "wide", "crowd", "top", "insert", "piece"].includes(fr)) { const who = fr === "ots" ? shot.cam?.on?.[1] : onId; if (who) mustFace.add(who); }
    for (const id of mustFace) { const o = lastPlaced[id]; if (o && o.kind === "person" && !o._lying && facing(o) < -0.15) add("cut", `we see ${id}'s back, not the face`, t); }
    // from behind: the person must still read (not a head squeezed at the bottom edge)
    if (a && a.kind === "person" && fr === "behind") { const f = faceBox(a), feet = (1 - a.root.position.clone().project(camera).y) / 2; if (!f || f.bot > 0.97 || (f.top > 0.6 && feet > 1.0)) add("cut", `only the back of ${onId}'s head shows, at the bottom edge`, t); }
    // a pet or a fish as the subject: something solid between the lens and it hides it
    if (a && a.kind !== "person" && !roomy) { const hd = headPoint(a); if (blocked(cam, hd, solids)) add("blocked", `something solid hides ${onId}`, t); const p = hd.clone().project(camera); if (p.z > 1 || Math.abs(p.x) > 0.95 || Math.abs(p.y) > 0.95) add("cut", `${onId} is off the screen`, t); }
    if (a && a.kind === "person" && fr !== "behind") {
      const f = faceBox(a);
      if (!f || f.bot < 0 || f.top > 1 || f.x < 0 || f.x > 1) add("cut", `${onId}'s face is off the screen`, t);
      else {
        if (!roomy && (f.x - f.hw < 0.01 || f.x + f.hw > 0.99)) add("cut", `${onId}'s face is cut by the side of the frame`, t);
        if (!roomy && fr !== "extreme" && f.top < 0.0) add("cut", `the top of ${onId}'s head is cut`, t);
        if (f.bot > 1.0) add("cut", `${onId}'s face is cut by the bottom of the frame`, t);
        if (!roomy && f.bot - f.top < 0.03) add("cut", `${onId} is too small to read`, t);
        const hd = headPoint(a), dist = hd.distanceTo(cam);
        const occBoxes = []; for (const o of set.occluders || []) if (shown(o)) o.traverse((x) => { if (x.isMesh && shown(x)) occBoxes.push(new THREE.Box3().setFromObject(x)); });
        if (blocked(cam, hd, occBoxes)) add("blocked", `a lamp post or tree hides ${onId}'s face`, t);
        if (blocked(cam, hd, sightSolids)) add("blocked", `a pole, wall or object hides ${onId}'s face`, t);
        for (const h of [a.handL, a.handR]) { if (!h) continue; const w = new THREE.Vector3(); h.getWorldPosition(w); if (blocked(cam, w, sightSolids)) add("blocked", `a pole, wall or object cuts off ${onId}'s hand`, t);
          const hp = w.clone().project(camera), hx = (hp.x + 1) / 2, hy = (1 - hp.y) / 2;
          if (w.distanceTo(cam) < dist - 0.4 && Math.abs(hx - f.x) < f.hw * 0.8 && hy > f.top && hy < f.bot) add("blocked", `${onId}'s own hand covers the face`, t); }
        const A0 = (shot.actors || []).find((x) => x.id === onId);
        if (A0?.hold && a.handR && ["full", "medium", "low", "group", "ots"].includes(fr)) { const w = new THREE.Vector3(); a.handR.getWorldPosition(w); const hp = w.project(camera); if (Math.abs(hp.x) > 0.97 || Math.abs(hp.y) > 0.98) add("cut", `${onId}'s hand with the ${A0.hold} is cut by the frame edge`, t); }
        // other bodies between the lens and the face (an arm across the lens, a person in front)
        const dir = hd.clone().sub(cam), dxz = Math.hypot(dir.x, dir.z) || 1;
        for (const o of [...people.map(([, o]) => o), ...crowdShown]) {
          if (o === a || !o.root.visible) continue;
          const p = o.root.position, s = ((p.x - cam.x) * dir.x + (p.z - cam.z) * dir.z) / (dxz * dxz);
          if (s < 0.03 || s > 0.93) continue;
          const qx = cam.x + dir.x * s, qz = cam.z + dir.z * s, qy = cam.y + dir.y * s;
          if (Math.hypot(qx - p.x, qz - p.z) < 0.7 && qy > p.y + 0.4 && qy < p.y + 4.8 * o.root.scale.y) add("blocked", `${o.id?.startsWith("crowd") ? "a crowd person" : o.id} stands in front of ${onId}'s face`, t);
        }
      }
    }
    // the thing the words name (the star of the shot) must be ON the screen, not out of frame or hidden
    for (const pc of (shot.pieces || []).filter((q) => q.star)) {
      const pool = piecePools.get(pc.name);
      const seenIt = pool && pool.items.some((P) => { if (!P.root.visible) return false; const c = new THREE.Box3().setFromObject(P.root).getCenter(new THREE.Vector3()).project(camera); return c.z < 1 && Math.abs(c.x) < 0.85 && Math.abs(c.y) < 0.85; });
      if (!seenIt) add("piece", `the ${pc.name} the words name is not on screen (show it: frame full or wide, or flip the side)`, t);
    }
    // the story's pieces: never over a face, never through a body
    const pieceBoxes = [];
    for (const [name, pool] of piecePools) for (const P of pool.items) if (P.root.visible) { const b = new THREE.Box3().setFromObject(P.root); b.expandByScalar(-0.15); pieceBoxes.push({ name, b, wornBy: P.wornBy }); }
    for (let i = 0; i < pieceBoxes.length; i++) for (let j = i + 1; j < pieceBoxes.length; j++) if (!(pieceBoxes[i].wornBy && pieceBoxes[j].wornBy) && pieceBoxes[i].b.intersectsBox(pieceBoxes[j].b)) add("piece", `two ${pieceBoxes[i].name === pieceBoxes[j].name ? pieceBoxes[i].name + "s" : "pieces"} go through each other`, t);
    if (pieceBoxes.length) {
      for (const o of [...people.map(([, o]) => o), ...crowdShown]) {
        if (!o.root.visible) continue;
        const f = faceBox(o); if (!f || f.bot - f.top <= 0.03 || f.bot < 0 || f.top > 1 || f.x < 0 || f.x > 1) continue;
        const hd = headPoint(o), d = hd.distanceTo(cam); _ray.set(cam, hd.clone().sub(cam).normalize());
        for (const { name, b, wornBy } of pieceBoxes) {
          if (wornBy === o) continue;   // worn by this person: on them by design (a mask on the face, a cape on the back)
          if (b.containsPoint(cam)) { add("lens", `the camera is inside the ${name}`, t); continue; }
          if (_ray.intersectBox(b, _hit) && _hit.distanceTo(cam) < d - 0.7) add("piece", `the ${name} covers ${o.id?.startsWith("crowd") ? "a crowd person" : o.id}'s face`, t);
          const body = new THREE.Box3(v3(o.root.position.x - 0.45, o.root.position.y + 0.3, o.root.position.z - 0.45), v3(o.root.position.x + 0.45, o.root.position.y + 4 * o.root.scale.y, o.root.position.z + 0.45));
          if (b.intersectsBox(body) && o === lastPlaced[o.id]) add("piece", `the ${name} goes through ${o.id}`, t);
        }
      }
    }
    if (a && a.kind === "person") { const f = faceBox(a); if (f) comp.push({ who: onId, x: +f.x.toFixed(3), y: +f.y.toFixed(3), h: +(f.bot - f.top).toFixed(3) }); }
    // the caption word at this moment: never on a face
    const wi = wordAt(t);
    if (wi >= 0 && !PLAN.captions[wi].sound) { const { pic, fit } = sticker(wi); const cp = captionPlace(PLAN.captions[wi], (pic.width * fit) / W / 2); if (cp.clash) add("caption", `the word «${PLAN.captions[wi].text}» covers ${String(cp.clash.who).startsWith("crowd") ? "a crowd person" : cp.clash.who}'s face`, t); }
  }
  // dark: the middle frame, before captions
  measuring = true; drawFrame(Math.round(((shot.t0 + shot.t1) / 2) * fps)); measuring = false;
  if (lastLum < 0.045) add("dark", "the picture is (nearly) black", (shot.t0 + shot.t1) / 2);
  return { issues: out, first: comp[0] || null, last: comp[comp.length - 1] || null };
}

// ---- contact sheets, drawn here so they need no extra tools: frames in a grid, each with a label strip on top
// (white = fine, red = the inspector found something). spec: { cells: [{ f, title, sub, bad }], cols, cw, ch }
function sheet(spec) {
  const cols = spec.cols || 6, cw = spec.cw || 256, ch = spec.ch || 455, lab = 46, pad = 6;
  const rows = Math.ceil(spec.cells.length / cols);
  const c = document.createElement("canvas"); c.width = cols * cw + (cols + 1) * pad; c.height = rows * (ch + lab) + (rows + 1) * pad;
  const g = c.getContext("2d"); g.fillStyle = "#101014"; g.fillRect(0, 0, c.width, c.height);
  spec.cells.forEach((cell, i) => {
    drawFrame(cell.f);
    const x = pad + (i % cols) * (cw + pad), y = pad + Math.floor(i / cols) * (ch + lab + pad);
    g.drawImage(out, x, y + lab, cw, ch);
    g.fillStyle = cell.bad ? "#c62828" : "#f2f2f2"; g.fillRect(x, y, cw, lab);
    g.fillStyle = cell.bad ? "#ffffff" : "#111111";
    g.font = "bold 22px sans-serif"; g.fillText(String(cell.title).slice(0, 26), x + 6, y + 21);
    g.font = "15px sans-serif"; g.fillText(String(cell.sub || "").slice(0, Math.floor(cw / 7.6)), x + 6, y + 40);
    if (cell.bad) { g.strokeStyle = "#ff3b30"; g.lineWidth = 4; g.strokeRect(x + 2, y + lab + 2, cw - 4, ch - 4); }
  });
  const u = c.toDataURL("image/jpeg", 0.86); return u.substring(u.indexOf(",") + 1);
}

const tiny = document.createElement("canvas"); tiny.width = 27; tiny.height = 48;
const tinyCtx = tiny.getContext("2d", { willReadFrequently: true });
function drawFrame(i) {
  const fps = PLAN.fps || 30;
  const t = i / fps;
  const shots = PLAN.shots;
  let k = shots.findIndex((s) => t >= s.t0 && t < s.t1);
  if (k < 0) k = t < shots[0].t0 ? 0 : shots.length - 1;
  const shot = shots[k];
  const lt = t - shot.t0, dur = Math.max(0.001, shot.t1 - shot.t0), u = clamp(lt / dur);
  const set = sets[shot.set] || sets.street;
  if (curSet !== set) { if (curSet) curSet.g.visible = false; set.g.visible = true; curSet = set; }
  if (shot.dress) set.dress?.({ ...(PLAN.story || {}), ...shot.dress });
  const md = applyMood(set.mood === "indoor" ? "indoor" : shot.mood || set.mood, set);
  // sun / moon follows the set so shadows land where we look
  const sp = md.sunPos;
  sun.position.set(set.origin + sp[0], sp[1], sp[2]); sun.target.position.set(set.origin, 0, 0);
  sky.moon.position.set(set.origin - 260, 300, -520); sky.halo.position.copy(sky.moon.position);
  sky.sky.position.set(set.origin, 0, 0); sky.stars.position.set(set.origin, 0, 0);
  set.tick?.(t);
  if (shot.score && set.setScore) {
    const sc = shot.score;
    const home = sc.to != null ? Math.round(lerp(sc.from ?? 0, sc.to, smooth((u - 0.1) / 0.75))) : sc.home ?? 0;
    set.setScore(home, sc.guest ?? 0, sc.la, sc.lb);
  }

  // hide everyone, then place who this shot needs
  for (const a of actors.values()) a.root.visible = false;
  for (const p of crowd) p.root.visible = false;
  crowdShown = [];
  ball.visible = false;
  const placed = {};
  lastPlaced = placed; lastShot = shot;
  for (const A of shot.actors || []) {
    const a = actors.get(A.id); if (!a) continue;
    placeActor(a, A, set, lt, u, dur);
    placed[A.id] = a;
  }
  for (const A of shot.actors || []) if (A.turnTo && placed[A.id] && placed[A.turnTo]) { const a = placed[A.id].root.position, b = placed[A.turnTo].root.position; placed[A.id].root.rotation.y = Math.atan2(b.x - a.x, b.z - a.z) + (A.turnAdd || 0); }
  if (shot.crowd) placeCrowd(shot.crowd, set, lt, shot);
  if (shot.ball) placeBall(shot.ball, placed, set, lt);
  placePieces(shot, set, placed, t);

  // camera
  frameCamera(shot, set, placed, lt, u, dur);
  placePieces(shot, set, placed, t);          // again, now that the camera has moved: companions keep clear of the lens
  placeSign(shot, placed);
  // a walk never goes through a lamp pole or a tree: the ones on a walker's path step aside for the whole shot
  for (const A of shot.actors || []) {
    if (!A.to || !set.occluders) continue;
    const a0 = A.pos ? { x: set.origin + A.pos[0], z: A.pos[2] } : worldPos(set, A.spot || "center");
    const a1 = Array.isArray(A.to) ? { x: set.origin + A.to[0], z: A.to[2] } : worldPos(set, A.to);
    const x0 = a0.x + (A.dx || 0), z0 = a0.z + (A.dz || 0), vx = a1.x + (A.tdx || 0) - x0, vz = a1.z + (A.tdz || 0) - z0, L = vx * vx + vz * vz || 1;
    for (const o of set.occluders) {
      const w = o.getWorldPosition(new THREE.Vector3()), k = Math.max(0, Math.min(1, ((w.x - x0) * vx + (w.z - z0) * vz) / L));
      if (Math.hypot(w.x - (x0 + vx * k), w.z - (z0 + vz * k)) < 1.6) o.visible = false;
    }
  }
  // effects
  drawFx(shot, placed, lt, u, set);

  renderer.render(scene, camera);
  ctx.drawImage(renderer.domElement, 0, 0);
  if (shot.look === "cctv") cctv(t);
  if (measuring) {          // the shot check: how bright is the picture itself (before any caption)?
    tinyCtx.drawImage(renderer.domElement, 0, 0, 27, 48);
    const px = tinyCtx.getImageData(0, 0, 27, 48).data; let sum = 0;
    for (let j = 0; j < px.length; j += 4) sum += 0.2126 * px[j] + 0.7152 * px[j + 1] + 0.0722 * px[j + 2];
    lastLum = sum / (px.length / 4) / 255;
  }
  vignette();
  drawFlash(shot, lt);
  drawCaption(t);
  if (window.__debug) { ctx.fillStyle = "#fff"; ctx.font = "28px monospace"; ctx.fillText(`${k} ${shot.beat || ""} ${shot.set} ${shot.cam?.frame}`, 20, 40); }
}

function placeActor(a, A, set, lt, u, dur) {
  let p = A.pos ? { x: set.origin + A.pos[0], y: A.pos[1] || 0, z: A.pos[2], ry: A.ry ?? 0 } : worldPos(set, A.spot || "center");
  let x = p.x + (A.dx || 0), y = p.y + (A.dy || 0), z = p.z + (A.dz || 0), ry = A.ry ?? p.ry;
  if (A.to) {
    const q = Array.isArray(A.to) ? { x: set.origin + A.to[0], y: A.to[1] || 0, z: A.to[2] } : worldPos(set, A.to);
    const e = A.ease === "linear" ? u : easeInOut(u);
    x = lerp(x, q.x + (A.tdx || 0), e); y = lerp(y, q.y, e); z = lerp(z, q.z + (A.tdz || 0), e);
    if (A.ry == null) ry = Math.atan2(q.x - p.x, q.z - p.z);
  }
  // a person standing on a porch or a step stands ON it, not sunk into it (outdoor places, wide low solids only)
  if (a.kind !== "fish" && A.seatY == null && !(A.dy > 0.3) && OUTDOOR_SETS.has(set.name) && !STILL_ON_FURNITURE.has(A.move)) {
    for (const b of solidsNow(set, lastShot)) {
      if (b.max.y <= y + 0.05 || b.max.y > y + 0.9 || b.min.y > y + 0.1 || b.max.x - b.min.x < 1.5 || b.max.z - b.min.z < 1.5) continue;
      if (x > b.min.x + 0.2 && x < b.max.x - 0.2 && z > b.min.z + 0.2 && z < b.max.z - 0.2) y = b.max.y;
    }
  }
  a.root.position.set(x, y, z);
  a.root.rotation.set(0, ry, 0);
  a.root.visible = true;
  if (a.kind === "fish") {
    poseFish(a, A.move, lt);
    if (a._holdName !== (A.hold || null)) { if (a._holdObj) a.root.remove(a._holdObj); a._holdObj = null; a._holdName = A.hold || null; if (A.hold) { const it = makeItem(A.hold); if (it) { it.position.set(0.95, 1.05, 0.25); it.rotation.set(0, -0.5, 0); it.scale.setScalar(1.3); a.root.add(it); a._holdObj = it; } } }
    return;
  }
  const seat = A.seatY ?? p.seatY;
  a._sitting = A.move === "sit";
  a._lying = A.move === "lie" || A.move === "pushup" || (a.kind === "dog" && (A.move === "sleep" || A.move === "lie"));
  const mouth = pose(a, A.move || "idle", lt, { phase: A.phase || 0, sub: A.sub, seatY: seat, lookYaw: A.lookYaw, lookPitch: A.lookPitch, pointYaw: A.pointYaw });
  if (a.kind === "person") {
    let face = A.face || "neutral";
    let open = 0;
    if (A.talk) open = (Math.sin(lt * 23) + Math.sin(lt * 37)) > 0.2 ? 1 : 0;   // mouth flaps while this person speaks
    else if (mouth && (face === "happy" || face === "neutral")) open = 0;
    if (A.faceTo && u > A.faceAt) face = A.faceTo;
    setFace(a, face, open);
    putOn(a, A.wear || null);
    hold(a, "R", A.hold || null);
    hold(a, "L", A.holdL || null);
  } else if (a.kind === "dog") {
    if (A.wear) putOnDog(a, A.wear); else putOnDog(a, null);
  }
}
function putOnDog(d, what) {
  if (d._worn === what) return;
  if (d._wornObj) { d._wornObj.parent.remove(d._wornObj); d._wornObj = null; }
  d._worn = what; if (!what) return;
  // reuse a person's headwear by building a throwaway head-sized group
  const tmp = { head: new THREE.Group(), _worn: null, _wornObj: null };
  putOn(tmp, what); tmp.head.scale.setScalar(0.8); tmp.head.position.set(0, -0.05, 0);
  d.head.add(tmp.head); d._wornObj = tmp.head;
}

function placeCrowd(C, set, lt, shot) {
  const seats = C.area === "around" ? null : set.seats;
  const n = Math.min(C.n ?? 20, crowd.length);
  const R = rng((C.seed || 1) * 31 + 7);
  for (let i = 0; i < n; i++) {
    const p = crowd[i];
    let x, y, z, ry, seatY;
    if (seats && seats.length) {
      const s = seats[(i + (C.offset || 0)) % seats.length];
      x = set.origin + s[0]; y = s[1]; z = s[2]; ry = s[3]; seatY = s[4];
      if (i >= seats.length) { x += R.range(-1, 1); z += R.range(-1, 1); }
    } else {
      const c = worldPos(set, C.near || "center");
      const a = R() * Math.PI * 2, r = R.range(C.r0 ?? 4, C.r1 ?? 11);
      x = c.x + Math.cos(a) * r; y = c.y; z = c.z + Math.sin(a) * r; ry = Math.atan2(c.x - x, c.z - z) + R.range(-0.5, 0.5);
    }
    // nobody in the crowd stands inside another crowd member, an actor, a wall or a car: step aside, or stay home
    const solidsC = solidsNow(set, shot);
    const clash = (qx, qz) => crowdShown.some((q) => Math.hypot(q.root.position.x - qx, q.root.position.z - qz) < 1.1 && Math.abs(q.root.position.y - y) < 1.5)
      || Object.values(lastPlaced).some((o) => o.kind === "person" && Math.hypot(o.root.position.x - qx, o.root.position.z - qz) < 1.4 && Math.abs(o.root.position.y - y) < 2)
      || (seatY == null && bodyHits(v3(qx, y, qz), solidsC, 0.7) > 0.2);
    if (clash(x, z)) {
      const step = [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2], [1.2, 1.2], [-1.2, -1.2]].find(([ox, oz]) => !clash(x + ox, z + oz));
      if (!step) continue;
      x += step[0]; z += step[1];
    }
    p.root.position.set(x, y, z); p.root.rotation.set(0, ry, 0); p.root.visible = true; crowdShown.push(p);
    const sitting = seatY != null && C.move !== "stand" && C.sit !== false;
    p._sitting = sitting;
    const move = sitting ? "sit" : (C.move || "idle");
    const sub = sitting ? (C.sub || (C.move !== "sit" ? C.move : null)) : C.sub;
    pose(p, move, lt, { phase: p.phase, sub, seatY: sitting ? 1.0 : undefined });
    let face = C.face || "neutral";
    if (C.faceTo && (lt / Math.max(0.01, shot.t1 - shot.t0)) > (C.faceAt ?? 0.5)) face = C.faceTo;
    setFace(p, face, 0);
    putOn(p, C.wear && R() < (C.wearP ?? 1) ? C.wear : null);
    hold(p, "R", C.hold && R() < (C.holdP ?? 1) ? C.hold : null);
    hold(p, "L", null);
  }
}

function placeBall(B, placed, set, lt) {
  const a = placed[B.who]; if (!a) return;
  ball.visible = true;
  const base = a.root.position, ry = a.root.rotation.y, s = a.root.scale.y;
  const fwd = dirOf(ry), right = v3(Math.cos(ry), 0, -Math.sin(ry));
  if (B.mode === "dribble") {
    const d = Math.abs(Math.sin(lt * 4.5 * Math.PI / 1.0 * 0.5 * 2 / 2 * 2));
    const ph = (lt * 4.5) % 1; const h = Math.abs(Math.cos(ph * Math.PI));
    ball.position.copy(base).addScaledVector(right, 1.5 * s).addScaledVector(fwd, 0.7 * s); ball.position.y = base.y + 0.42 + h * 1.9 * s;
  } else if (B.mode === "shoot") {
    const target = worldPos(set, B.to || "hoop"); const tgt = v3(target.x, (B.toY ?? 9.2), target.z);
    const cyc = (lt % 1.6) / 1.6;
    if (cyc < 0.45) { ball.position.copy(base).addScaledVector(fwd, 0.6 * s); ball.position.y = base.y + (3.2 + smooth(cyc / 0.45) * 3.4) * s; }
    else { const f = clamp((cyc - 0.45) / 0.5); const start = base.clone().addScaledVector(fwd, 0.6 * s); start.y = base.y + 6.6 * s; ball.position.lerpVectors(start, tgt, f); ball.position.y += Math.sin(f * Math.PI) * 4; if (f >= 1) ball.position.y -= (cyc - 0.95) * 30; }
  } else if (B.mode === "kick") {
    const cyc = (lt % 1.2) / 1.2;
    const start = base.clone().addScaledVector(fwd, 1.2 * s).addScaledVector(right, 0.5 * s);
    if (cyc < 0.5) { ball.position.copy(start); ball.position.y = base.y + 0.42; }
    else { const f = (cyc - 0.5) / 0.5; ball.position.copy(start).addScaledVector(fwd, f * 14); ball.position.y = base.y + 0.42 + Math.sin(f * Math.PI) * 2.5; }
  } else if (B.mode === "wall") {
    const cyc = (lt % 1.2) / 1.2, reach = B.dist || 11;
    const start = base.clone().addScaledVector(fwd, 1.2 * s).addScaledVector(right, 0.5 * s);
    const f = cyc < 0.5 ? 0 : cyc < 0.75 ? (cyc - 0.5) / 0.25 : 1 - (cyc - 0.75) / 0.25;
    ball.position.copy(start).addScaledVector(fwd, f * reach); ball.position.y = base.y + 0.42 + Math.sin(f * Math.PI) * 1.2;
  } else if (B.mode === "hold") {
    ball.position.copy(base).addScaledVector(fwd, 1.3 * s); ball.position.y = base.y + 3.0 * s;
  }
  ball.rotation.x = lt * 8;
}

// ------------------------------------------------------------------ camera: framing types + gentle moves
function frameCamera(shot, set, placed, lt, u, dur) {
  if (shot.cam?.frame === "piece" && lastBig) {   // look at the story's own big piece, from the side the variant picks
    const c = lastBig.root.position, h = lastBig.height * lastBig.root.scale.y, ang = (shot.cam.variant || 0) * 1.3 + 0.5, push = 1 - 0.12 * (u || 0);
    camera.position.set(c.x + Math.sin(ang) * h * 2.3 * push, c.y + h * 0.7, c.z + Math.cos(ang) * h * 2.3 * push);
    camera.lookAt(c.x, c.y + h * 0.45, c.z);
    return;
  }
  const C = shot.cam || { frame: "medium" };
  const subj = (C.on || []).map((id) => placed[id]).filter(Boolean);
  let target, pos;
  const side = C.side ?? 1;
  const moveAmt = C.amt ?? 1;
  const hand = C.still ? 0 : 1;
  let fov = C.fov || 40;
  if (C.pos && C.look) {
    pos = v3(set.origin + C.pos[0], C.pos[1], C.pos[2]); target = v3(set.origin + C.look[0], C.look[1], C.look[2]);
  } else if (C.frame === "insert" && set.inserts?.[C.insert]) {
    const [pp, ll] = set.inserts[C.insert];
    pos = v3(set.origin + pp[0], pp[1], pp[2]); target = v3(set.origin + ll[0], ll[1], ll[2]);
  } else if (C.frame === "crowd" && crowdShown.length) {
    // a few faces in the crowd, close enough to read their expressions
    const n = crowdShown.length;
    const mid = crowdShown.filter((p) => p.root.position.y > 1.5 && p.root.position.y < 4.5);
    const pool = mid.length >= 3 ? mid : crowdShown;
    const a = pool[((C.variant || 0) * 5 + 2) % pool.length];
    const near = pool.filter((p) => p.root.position.distanceTo(a.root.position) < 5.5);
    const c = near.map(headPoint).reduce((acc, h) => acc.add(h), v3(0, 0, 0)).multiplyScalar(1 / near.length);
    const ry = a.root.rotation.y;
    // far enough for a handful of readable faces (not 3 giant heads), looking a little down so they sit in the top
    // two thirds and the bottom strip stays free for the caption
    target = c.clone(); target.y -= 0.6;
    pos = target.clone().addScaledVector(dirOf(ry + side * 0.3), C.dist ? 14 * C.dist : 14); pos.y = c.y + 1.6; target.y -= 0.6;
  } else if (C.frame === "behind" && subj.length) {
    const a = subj[0], h = headPoint(a), fwd = dirOf(a.root.rotation.y), right = v3(Math.cos(a.root.rotation.y), 0, -Math.sin(a.root.rotation.y));
    const tw = C.toward ? worldPos(set, C.toward) : null;
    target = tw ? v3(tw.x, C.towardY ?? 3.2, tw.z) : h.clone().addScaledVector(fwd, 20);
    pos = h.clone().addScaledVector(fwd, -(C.back || 9)).addScaledVector(right, side * (C.offset || 3.2)); pos.y = h.y + (C.up || 2.4);
  } else if (C.frame === "wide" || !subj.length) {
    const wc = set.wideCams?.[(C.variant || 0) % Math.max(1, set.wideCams.length)] || [[0, 15, 30], [0, 2, 0]];
    pos = v3(set.origin + wc[0][0], wc[0][1], wc[0][2]); target = v3(set.origin + wc[1][0], wc[1][1], wc[1][2]);
  } else {
    const heads = subj.map(headPoint);
    const c = heads.reduce((acc, h) => acc.add(h), v3(0, 0, 0)).multiplyScalar(1 / heads.length);
    let spread = 0; for (const h of heads) spread = Math.max(spread, h.distanceTo(c));
    const lead = subj[0];
    const facing = lead.root.rotation.y + (C.yaw || 0);
    let ang = facing + side * (C.angle ?? 0.35);
    // someone lying down or doing push-ups: film from the side and a little above, never from their feet
    if (lead._lying) { ang = facing + side * Math.PI / 2; }
    let d, hgt, lookDrop;
    switch (C.frame) {
      case "close": d = 5.6 * lead.root.scale.y; hgt = -0.15; lookDrop = 0.35; break;
      case "extreme": d = 4.4 * lead.root.scale.y; hgt = 0.0; lookDrop = 0.05; break;
      case "low": d = 7.5; hgt = -3.2; lookDrop = 0.6; break;
      case "top": d = 3; hgt = 14; lookDrop = 3.5; break;
      case "ots": d = 7; hgt = 0.2; lookDrop = 0.6; break;
      case "full": d = 14 + spread * 1.8; hgt = 0.5; lookDrop = 2.2; break;
      case "group": d = 12 + spread * 2.3; hgt = 2.0; lookDrop = 1.6; break;
      case "medium": default: d = 9.5 + spread * 2.1; hgt = 0.3; lookDrop = 1.3;
    }
    d *= C.dist || 1;
    if (lead._lying) { d = 8.5; hgt = 3.6; lookDrop = 0.2; }
    // a companion beside the main person: frame the PAIR, person and companion side by side, wide enough for both
    const pair = !lead._lying && ["full", "medium", "low", "group"].includes(C.frame) && (shot.pieces || []).find((pc) => pc.mode === "beside" && Array.isArray(pc.on) && pc.on.includes(C.on?.[0]));
    let pairShift = null;
    if (pair) {
      const pool = piecePools.get(pair.name), halfW = (pool?.halfW ?? (pool?.spec.size || 2) * 0.6) * (pair.scale || 1), off = 0.9 + halfW + 0.25;
      const sh = (off + halfW - 1.1) * 0.5 * (pair.side || 1);   // the middle of «owner's outer arm … companion's far edge»
      pairShift = v3(Math.cos(ang) * sh, pool?.spec.fly ? 0.8 : 0, -Math.sin(ang) * sh);
      d = Math.max(d, (off + halfW + 2.0) * 2.45);
    }
    target = c.clone(); target.y -= lookDrop;
    if (pairShift) target.add(pairShift);
    if (lead._lying) { target.lerp(lead.root.position.clone().setY(c.y), 0.5); }
    if (C.frame === "ots" && subj[1]) {
      const A = headPoint(subj[0]), B = headPoint(subj[1]);
      const dir = B.clone().sub(A).setY(0).normalize();
      const r = v3(dir.z, 0, -dir.x).multiplyScalar(side * 2.6);
      pos = A.clone().addScaledVector(dir, -3.2).add(r); pos.y = A.y + 0.3;
      target = B.clone(); target.y -= 0.7; fov = 30;
    } else if (lead._lying) {
      // a body lying flat fits a tall frame only along its length: film from past the feet, high, looking down the body
      const hd = headPoint(lead), axis = hd.clone().sub(lead.root.position).setY(0).normalize();
      target = lead.root.position.clone().lerp(hd, 0.55); target.y = hd.y;
      pos = target.clone().addScaledVector(axis, side > 0 ? -5.5 : -3.8); pos.y = target.y + (side > 0 ? 8.5 : 6.5);
      pos.addScaledVector(v3(axis.z, 0, -axis.x), side * 2.2);
    } else {
      pos = target.clone().addScaledVector(dirOf(ang), d); pos.y = c.y + hgt;
      if (C.frame === "top") { pos = target.clone().addScaledVector(dirOf(ang), 3); pos.y = target.y + 16; }
    }
  }
  // moves
  const e = easeInOut(u);
  const toT = target.clone().sub(pos);
  const mv = C.move || "push";
  if (mv === "push") pos.addScaledVector(toT, lerp(-0.04, 0.10, e) * moveAmt);
  else if (mv === "pull") pos.addScaledVector(toT, lerp(0.10, -0.06, e) * moveAmt);
  else if (mv === "orbit" || mv === "drift") {
    const off = pos.clone().sub(target); const a = (mv === "orbit" ? lerp(-0.22, 0.22, e) : lerp(-0.07, 0.07, e)) * moveAmt * (C.dir || 1);
    off.applyAxisAngle(v3(0, 1, 0), a); pos = target.clone().add(off);
  } else if (mv === "rise") { pos.y += lerp(-1.5, 1.5, e) * moveAmt; }
  else if (mv === "drop") { pos.y += lerp(3, 0, easeOut(u)) * moveAmt; }
  else if (mv === "pan") { const r = v3(toT.z, 0, -toT.x).normalize(); target.addScaledVector(r, lerp(-1.2, 1.2, e) * moveAmt * (C.dir || 1)); }
  else if (mv === "crash") { pos.addScaledVector(toT, easeOut(Math.min(1, lt / 0.25)) * 0.35 * moveAmt); }
  // a camera operator's hand: tiny, slow wobble (more on "shake")
  const amp = (mv === "shake" ? 0.25 * Math.exp(-lt * 3) + 0.03 : 0.035) * hand;
  pos.x += noise1(lt + k1(shot), 1.0) * amp; pos.y += noise1(lt * 1.1 + 3, 1.0) * amp;
  const B = set.camBounds;
  if (B && !(C.pos && C.look)) {
    const o = set.origin, d = pos.clone().sub(target);
    let f = 1;
    const lim = (val, base, lo, hi) => { if (lo != null && val < lo) f = Math.min(f, (lo - base) / (val - base)); if (hi != null && val > hi) f = Math.min(f, (hi - base) / (val - base)); };
    lim(pos.x - o, target.x - o, B.xMin, B.xMax); lim(pos.z, target.z, B.zMin, B.zMax); lim(pos.y, target.y, null, B.yMax);
    if (f < 1) pos = target.clone().addScaledVector(d, Math.max(0.25, f * 0.97));
  }
  camera.fov = fov; camera.updateProjectionMatrix();
  // the lens never sits inside or against something solid: slide toward the subject until it is clear (max 3 m)
  { const solids = solidsNow(set, shot), dir = target.clone().sub(pos), len = dir.length(); dir.normalize();
    const near = (q) => solids.some((b) => b.distanceToPoint(q) < 0.6);
    for (let k = 0; k < 6 && near(pos) && len - (k + 1) * 0.5 > 2; k++) pos.addScaledVector(dir, 0.5); }
  camera.position.copy(pos); camera.lookAt(target);
  fill.position.copy(pos).add(v3(0, 2, 0)); fill.target.position.copy(target);
  window.__cam = { pos: pos.toArray().map((v) => +v.toFixed(2)), target: target.toArray().map((v) => +v.toFixed(2)), lying: !!subj[0]?._lying, head: subj[0] ? headPoint(subj[0]).toArray().map((v) => +v.toFixed(2)) : null, root: subj[0] ? subj[0].root.position.toArray().map((v) => +v.toFixed(2)) : null };
  for (const o of set.occluders || []) o.visible = true;
  for (const p of crowdShown) if (headPoint(p).distanceTo(pos) < (C.frame === "crowd" ? 4 : 4.5)) p.root.visible = false;
  if (C.frame !== "wide" && C.frame !== "insert") {
    const seg0 = target.clone().sub(pos), L0 = seg0.lengthSq();
    for (const o of set.occluders || []) { const w = o.getWorldPosition(new THREE.Vector3()); w.y = Math.min(Math.max(w.y, pos.y - 1), target.y + 1); const tt = clamp(w.clone().sub(pos).dot(seg0) / L0, 0, 1); if (tt > 0 && tt < 0.95 && w.distanceTo(pos.clone().addScaledVector(seg0, tt)) < 2.4) o.visible = false; }
  }
  if (C.frame !== "wide" && C.frame !== "crowd") {
    const seg = target.clone().sub(pos), L2 = seg.lengthSq();
    for (const p of crowdShown) {
      const h = headPoint(p); h.y -= 1.2;
      const tt = clamp(h.clone().sub(pos).dot(seg) / L2, 0, 1);
      if (tt > 0.02 && tt < 0.9 && h.distanceTo(pos.clone().addScaledVector(seg, tt)) < 2.2) p.root.visible = false;
    }
  }
  // a crowd shot keeps its bottom strip free: no half-cut faces at the bottom edge, and room for the caption there
  if (C.frame === "crowd") {
    camera.updateMatrixWorld();
    for (const p of crowdShown) { if (!p.root.visible) continue; const f = faceBox(p); if (f && f.top > 0.74) p.root.visible = false; }
  }
  // nothing big in the foreground of a shot about someone: crowd people nearer the lens than the subject stay out
  if (subj.length && !["wide", "crowd", "insert", "top", "piece"].includes(C.frame)) {
    const sd = headPoint(subj[0]).distanceTo(pos);
    for (const p of crowdShown) if (p.root.visible && headPoint(p).distanceTo(pos) < sd - 2) p.root.visible = false;
  }
  if (C.roll) camera.rotateZ(C.roll);
}
function k1(shot) { return (shot.t0 * 13.7) % 10; }

// ------------------------------------------------------------------ effects
const fxCache = {};
function sprite(name, draw) {
  if (!fxCache[name]) fxCache[name] = new THREE.SpriteMaterial({ map: canvasTex(128, 128, draw), transparent: true, depthWrite: false, fog: false });
  return fxCache[name];
}
const confettiCols = ["#ff4d6d", "#ffd23f", "#3bceac", "#6b3fd4", "#1982c4", "#ff924c"];
function drawFx(shot, placed, lt, u, set) {
  while (fxGroup.children.length) fxGroup.remove(fxGroup.children[0]);
  for (const F of shot.fx || []) {
    const who = placed[F.on] || Object.values(placed)[0];
    const at = who ? headPoint(who) : v3(set.origin, 4, 0);
    const R = rng(F.seed || 5);
    if (F.kind === "confetti") {
      for (let i = 0; i < 140; i++) {
        const mm = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.4), mat(confettiCols[i % 6], { double: true, glow: confettiCols[i % 6], glowI: 0.3 }));
        const x0 = R.range(-14, 14), z0 = R.range(-10, 10), sp = R.range(1.5, 3.5);
        mm.position.set(at.x + x0 + Math.sin(lt * 2 + i) * 0.6, at.y + 12 - ((lt * sp + R() * 14) % 16), at.z + z0);
        mm.rotation.set(lt * 3 + i, lt * 2 + i * 0.3, 0); fxGroup.add(mm);
      }
    } else if (F.kind === "zzz") {
      const s = sprite("z", (c, w, h) => { c.font = `96px ${FONT}`; c.fillStyle = "#ffffff"; c.strokeStyle = "#1b1320"; c.lineWidth = 8; c.textAlign = "center"; c.strokeText("Z", w / 2, h * 0.8); c.fillText("Z", w / 2, h * 0.8); });
      for (let i = 0; i < 3; i++) { const ph = (lt * 0.7 + i / 3) % 1; const sp = new THREE.Sprite(s); sp.position.set(at.x + 0.8 + ph * 1.2, at.y + 0.8 + ph * 2.5, at.z); sp.scale.setScalar(0.6 + ph * 0.8); sp.material.opacity = 1 - ph; fxGroup.add(sp); }
    } else if (F.kind === "notes") {
      const s = sprite("note", (c, w, h) => { c.font = `100px sans-serif`; c.fillStyle = "#ffd23f"; c.textAlign = "center"; c.fillText("♪", w / 2, h * 0.8); });
      for (let i = 0; i < 4; i++) { const ph = (lt * 0.6 + i / 4) % 1; const sp = new THREE.Sprite(s); sp.position.set(at.x + Math.sin(i * 2 + lt) * 1.5, at.y + ph * 3, at.z + Math.cos(i * 2) * 0.5); sp.scale.setScalar(1.0); fxGroup.add(sp); }
    } else if (F.kind === "sparkle" || F.kind === "stars") {
      const s = sprite("spark", (c, w, h) => { const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, "rgba(255,240,180,1)"); g.addColorStop(0.25, "rgba(255,210,80,0.8)"); g.addColorStop(1, "rgba(255,210,80,0)"); c.fillStyle = g; c.fillRect(0, 0, w, h); });
      // a ring of sparkles around the body, never in front of the face (the ones nearer the lens than the head stay out)
      const dHead = at.distanceTo(camera.position);
      for (let i = 0; i < 14; i++) { const a = i * 2.4 + lt * 1.5; const r = 2.3 + Math.sin(lt * 3 + i) * 0.3; const sp = new THREE.Sprite(s); sp.position.set(at.x + Math.cos(a) * r, at.y - 2.2 + (i % 5) * 0.7, at.z + Math.sin(a) * r); if (sp.position.distanceTo(camera.position) < dHead - 0.4) continue; sp.scale.setScalar(0.5 + Math.abs(Math.sin(lt * 5 + i)) * 0.5); fxGroup.add(sp); }
    } else if (F.kind === "hearts") {
      const s = sprite("heart", (c, w, h) => { c.font = `100px sans-serif`; c.fillStyle = "#ff4d6d"; c.textAlign = "center"; c.fillText("♥", w / 2, h * 0.8); });
      for (let i = 0; i < 5; i++) { const ph = (lt * 0.5 + i / 5) % 1; const sp = new THREE.Sprite(s); sp.position.set(at.x + Math.sin(i * 1.7) * 2, at.y + ph * 3, at.z); sp.scale.setScalar(0.8); fxGroup.add(sp); }
    } else if (F.kind === "sweat") {
      const s = sprite("drop", (c, w, h) => { c.fillStyle = "#7fd0ff"; c.beginPath(); c.moveTo(w / 2, 10); c.quadraticCurveTo(w * 0.9, h * 0.7, w / 2, h * 0.9); c.quadraticCurveTo(w * 0.1, h * 0.7, w / 2, 10); c.fill(); });
      const ph = (lt * 1.2) % 1; const sp = new THREE.Sprite(s); sp.position.set(at.x + 0.75, at.y + 0.3 - ph * 0.8, at.z + 0.4); sp.scale.setScalar(0.45); fxGroup.add(sp);
    } else if (F.kind === "rain" || F.kind === "snow") {
      const rain = F.kind === "rain";
      const mmat = rain ? mat("#9fc6ff", { glow: "#6f9fe0", glowI: 0.4 }) : mat("#ffffff", { glow: "#ffffff", glowI: 0.5 });
      const geo = rain ? new THREE.BoxGeometry(0.04, 0.9, 0.04) : new THREE.SphereGeometry(0.09, 6, 4);
      const cam = camera.position;
      for (let i = 0; i < 260; i++) {
        const x0 = R.range(-12, 12), z0 = R.range(-12, 12), sp = rain ? R.range(18, 26) : R.range(1.5, 3);
        const mm = new THREE.Mesh(geo, mmat);
        const yy = 16 - ((lt * sp + R() * 16) % 16);
        mm.position.set(at.x + x0 + (rain ? 0 : Math.sin(lt + i) * 0.8), yy, at.z + z0);
        if (mm.position.distanceTo(cam) < 3.5) continue;   // a drop at the lens would be a thick white bar across the picture
        fxGroup.add(mm);
      }
    } else if (F.kind === "bugs") {
      for (let i = 0; i < 9; i++) { const mm = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), mat("#1b1320")); const a = lt * (3 + i * 0.4) + i; mm.position.set(at.x + Math.cos(a) * (1 + (i % 3) * 0.4), at.y + Math.sin(a * 1.7) * 0.6, at.z + Math.sin(a) * (1 + (i % 2) * 0.5)); fxGroup.add(mm); }
    } else if (F.kind === "glow") {
      const s = sprite("glow", (c, w, h) => { const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, "rgba(120,200,255,0.6)"); g.addColorStop(1, "rgba(120,200,255,0)"); c.fillStyle = g; c.fillRect(0, 0, w, h); });
      const sp = new THREE.Sprite(s); sp.position.copy(at).addScaledVector(at.clone().sub(camera.position).setY(0).normalize(), 1.2); sp.position.y -= 1.5; sp.scale.setScalar(4); fxGroup.add(sp);   // behind the person, not over the face
    }
  }
}

// ------------------------------------------------------------------ 2D layer: vignette, flash, captions
let vg = null;
function vignette() {
  if (!vg) { vg = ctx.createRadialGradient(W / 2, H * 0.48, H * 0.32, W / 2, H * 0.5, H * 0.75); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.38)"); }
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
}
function drawFlash(shot, lt) {
  if (shot.flash) { const a = Math.max(0, 1 - lt / 0.18); if (a > 0) { ctx.fillStyle = `rgba(255,255,255,${a * 0.85})`; ctx.fillRect(0, 0, W, H); } }
  if (shot.fadeIn) { const a = Math.max(0, 1 - lt / shot.fadeIn); if (a > 0) { ctx.fillStyle = `rgba(0,0,0,${a})`; ctx.fillRect(0, 0, W, H); } }
  if (shot.fadeOut) { const rem = (shot.t1 - shot.t0) - lt; const a = Math.max(0, 1 - rem / shot.fadeOut); if (a > 0) { ctx.fillStyle = `rgba(0,0,0,${a})`; ctx.fillRect(0, 0, W, H); } }
}
// Captions are word stickers. Each word is painted ONCE into its own small picture (dark purple body set a little
// lower, purple rim, cream or gold face), then that picture is placed on every frame it shows: it pops in from small
// with a little overshoot, settles upward, and leans left, straight or right in turn so the words feel stuck on by hand.
const stickers = new Map();
function wordAt(t) {
  const list = PLAN.captions || [];
  let a = 0, b = list.length - 1;
  while (a <= b) { const mid = (a + b) >> 1, w = list[mid]; if (t < w.t0) b = mid - 1; else if (t >= w.t1) a = mid + 1; else return mid; }
  return -1;
}
function sticker(i) {
  if (stickers.has(i)) return stickers.get(i);
  const cap = PLAN.captions[i], em = cap.size || 72;
  const words = cap.words || [{ text: cap.text, hl: cap.hl }];
  const pic = document.createElement("canvas"), p = pic.getContext("2d");
  p.font = `${em}px ${FONT}`;
  const space = p.measureText(" ").width, widths = words.map((w) => p.measureText(w.text).width);
  const textW = widths.reduce((a, b) => a + b, 0) + space * (words.length - 1);
  pic.width = Math.ceil(textW + em * 0.6); pic.height = Math.ceil(em * 1.5);
  p.font = `${em}px ${FONT}`; p.textAlign = "left"; p.textBaseline = "middle"; p.lineJoin = "round";
  // a phrase in white with a dark outline (names and numbers in gold), slim enough to leave the picture alone
  let x = (pic.width - textW) / 2; const y = pic.height / 2;
  words.forEach((w, k) => {
    p.lineWidth = em * 0.2; p.strokeStyle = "#1a0f33"; p.strokeText(w.text, x, y + em * 0.04);
    p.fillStyle = w.hl ? "#ffc531" : "#fffaf0"; p.fillText(w.text, x, y);
    x += widths[k] + space;
  });
  const made = { pic, fit: Math.min(1, (W * 0.9) / pic.width) };
  stickers.set(i, made);
  if (stickers.size > 48) stickers.delete(stickers.keys().next().value);
  return made;
}
// a sign in the world with the story's own words (the nickname on a poster, the event's banner): one board behind the
// shot's main subject, facing the camera, a little to the side and above the head so it never covers a face
const signTexes = new Map(); let signMesh = null;
function placeSign(shot, placed) {
  if (!signMesh) { signMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.7), new THREE.MeshBasicMaterial({ transparent: true })); scene.add(signMesh); }
  const a = placed[shot.cam?.on?.[0]];
  if (!shot.sign || !a) { signMesh.visible = false; return; }
  const text = String(shot.sign).toUpperCase().slice(0, 22);
  if (!signTexes.has(text)) {
    const c = document.createElement("canvas"); c.width = 1024; c.height = 380; const g = c.getContext("2d");
    g.fillStyle = "#3a2410"; g.fillRect(0, 0, 1024, 380);
    g.fillStyle = "#ffd35c"; g.fillRect(16, 16, 992, 348);
    let size = 190; g.font = `${size}px ${FONT}`; while (g.measureText(text).width > 920 && size > 60) { size -= 8; g.font = `${size}px ${FONT}`; }
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#24104a"; g.fillText(text, 512, 200);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; signTexes.set(text, tex);
  }
  signMesh.material.map = signTexes.get(text); signMesh.material.needsUpdate = true;
  const p = a.root.position.clone(), toCam = camera.position.clone().sub(p).setY(0).normalize();
  const right = new THREE.Vector3(toCam.z, 0, -toCam.x);
  signMesh.position.copy(p).addScaledVector(toCam, -2.6).addScaledVector(right, 2.0).add(new THREE.Vector3(0, 6.3 * a.root.scale.y, 0));
  signMesh.lookAt(camera.position); signMesh.rotateZ(-0.05); signMesh.visible = true;
}
// a security-camera view of the shot (a night or secret moment): black and white, scan lines, CAM 01, a blinking REC
function cctv(t) {
  ctx.save(); ctx.filter = "grayscale(1) contrast(1.3) brightness(1.15)"; ctx.drawImage(renderer.domElement, 0, 0); ctx.restore();
  ctx.save(); ctx.globalAlpha = 0.1; ctx.fillStyle = "#000"; for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 2); ctx.restore();
  ctx.save(); ctx.font = "bold 44px monospace"; ctx.fillStyle = "#f2f2f2"; ctx.textBaseline = "top";
  ctx.fillText("CAM 01", 60, 120);
  if (Math.floor(t * 2) % 2 === 0) { ctx.fillStyle = "#ff2b2b"; ctx.beginPath(); ctx.arc(W - 230, 142, 16, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = "#f2f2f2"; ctx.fillText("REC", W - 200, 120);
  const sec = 23 * 3600 + 58 * 60 + 12 + Math.floor(t), hh = String(Math.floor(sec / 3600) % 24).padStart(2, "0"), mm = String(Math.floor(sec / 60) % 60).padStart(2, "0"), ss = String(sec % 60).padStart(2, "0");
  ctx.fillText(`${hh}:${mm}:${ss}`, 60, 180);
  ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.lineWidth = 5; const m = 40, L = 90;
  for (const [x, y, dx, dy] of [[m, m + 60, 1, 1], [W - m, m + 60, -1, 1], [m, H - m - 260, 1, -1], [W - m, H - m - 260, -1, -1]]) { ctx.beginPath(); ctx.moveTo(x, y + dy * L); ctx.lineTo(x, y); ctx.lineTo(x + dx * L, y); ctx.stroke(); }
  ctx.restore();
}
function drawCaption(t) {
  const i = wordAt(t);
  if (i < 0) return;
  const word = PLAN.captions[i];
  if (word.sound) return drawSoundStamp(word, t, i);
  const { pic, fit } = sticker(i);
  const u = Math.min(1, (t - word.t0) / 0.15), v = u - 1;
  // never on a face: if the shot's main person has their face in the caption's band, the word moves below or above it
  // every face on screen counts (the main person, the others, the crowd): the word takes the first band with no face
  const capY = captionPlace(word, (pic.width * fit) / W / 2).y;
  const pop = 0.9 + 0.1 * (1 + 2.4 * v * v * v + 1.4 * v * v);       // a small settle, no jump
  ctx.save();
  ctx.translate(W / 2, H * capY + (1 - u) * 8);
  ctx.scale(fit * pop, fit * pop);
  ctx.drawImage(pic, -pic.width / 2, -pic.height / 2);
  ctx.restore();
}

// a sound word («SWISH») is stamped on screen: a gold badge with a purple border and purple letters, slammed down
// from big to normal with a small kick, each hit tilted the other way
function drawSoundStamp(c, t, idx) {
  const k = Math.min(1, (t - c.t0) / 0.1);
  const scale = 1.5 - 0.5 * (1 - Math.pow(1 - k, 3));
  const tilt = (idx % 2 ? 1 : -1) * 0.14;
  let size = 150;
  ctx.save();
  ctx.font = `${size}px ${FONT}`;
  let tw = ctx.measureText(c.text).width;
  if (tw > W * 0.62) { size *= (W * 0.62) / tw; ctx.font = `${size}px ${FONT}`; tw = ctx.measureText(c.text).width; }
  const bw = tw + size * 0.9, bh = size * 1.35, r = bh * 0.32;
  ctx.translate(W / 2, H * (c.y || 0.42));
  ctx.rotate(tilt);
  ctx.scale(scale, scale);
  ctx.globalAlpha = Math.min(1, k * 2.5);
  const badge = (inset) => { const w2 = bw / 2 - inset, h2 = bh / 2 - inset, rr = Math.max(4, r - inset);
    ctx.beginPath(); ctx.moveTo(-w2 + rr, -h2); ctx.arcTo(w2, -h2, w2, h2, rr); ctx.arcTo(w2, h2, -w2, h2, rr); ctx.arcTo(-w2, h2, -w2, -h2, rr); ctx.arcTo(-w2, -h2, w2, -h2, rr); ctx.closePath(); };
  ctx.fillStyle = "#24104a"; badge(-size * 0.12); ctx.fill();                       // dark purple border
  ctx.fillStyle = "#ffc531"; badge(0); ctx.fill();                                   // gold face
  ctx.strokeStyle = "#5b2fc0"; ctx.lineWidth = size * 0.05; badge(size * 0.1); ctx.stroke();  // inner purple line
  ctx.fillStyle = "#24104a"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(c.text, 0, size * 0.06);
  ctx.restore();
}

// ------------------------------------------------------------------ public API (called by the renderer through puppeteer)
window.stage = {
  load,
  frame: (i) => { drawFrame(i); },
  // one frame as base64 JPEG (no data-URL prefix), for the frame relay in lib/render.mjs
  unclip,
  clearSight,
  fixFraming,
  inspect,
  sheet,
  places: () => Object.fromEntries(Object.entries(sets).map(([k, st]) => [k, Object.keys(st.spots || {})])),
  lum:(i) => { measuring = true; drawFrame(i); measuring = false; return lastLum; },
  snap: (i, q = 0.9) => { drawFrame(i); const u = out.toDataURL("image/jpeg", q); return u.substring(u.indexOf(",") + 1); },
  info: () => { const gl = renderer.getContext(); const d = gl.getExtension("WEBGL_debug_renderer_info"); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : "unknown"; },
  calls: () => renderer.info.render.calls,
};
window.__stageReady = true;
