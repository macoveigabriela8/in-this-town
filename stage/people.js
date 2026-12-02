// The townsfolk: blocky people (and a dog) built from rounded blocks, with hair, hats, clothes, a drawn face,
// things to hold, and every move the stories need (walk, dance, laugh, practice...).
// A pose is a pure function of time, so any frame can be drawn in any order (needed for parallel rendering).
import * as THREE from "three";
import { rbox, box, cyl, sph, m, group, mat, glowMat, canvasTex, PAL, clamp, smooth, rng, hashStr } from "./kit.js";
import { faceTexture } from "./faces.js";

// ------------------------------------------------------------------------------------------------
// LOOKS: a look is a small plain object. Presets for the roles stories use most.
// ------------------------------------------------------------------------------------------------
export const ROLE_LOOKS = {
  hero:        { skin: "#f5c99b", shirt: PAL.purple, pants: "#2b2d42", hair: "beanie", hat: "beanie", hatColor: PAL.gold, shirtArt: "star", eyes: "oval", sleeves: "long", kid: true },
  heroGirl:    { skin: "#f1c27d", shirt: PAL.purple, pants: "#2b2d42", hair: "pigtails", hairColor: "#3b2314", shirtArt: "star", eyes: "lashes", sleeves: "long", kid: true },
  friend:      { skin: "#e8b48a", shirt: "#e63946", pants: "#264653", hair: "cap", hatColor: "#1982c4", eyes: "oval", sleeves: "short", kid: true },
  friendGirl:  { skin: "#ffd9b8", shirt: "#2a9d8f", pants: "#3d405b", hair: "long", hairColor: "#c68642", eyes: "lashes", sleeves: "short", kid: true },
  sister:      { skin: "#f5c99b", shirt: "#ff70a6", pants: "#4a4e69", hair: "bun", hairColor: "#6b4226", eyes: "lashes", sleeves: "short", kid: true },
  brother:     { skin: "#f5c99b", shirt: "#ffca3a", pants: "#1d3557", hair: "spiky", hairColor: "#1c1c1c", eyes: "oval", sleeves: "short", kid: true },
  mom:         { skin: "#f5c99b", shirt: "#52b788", pants: "#3d405b", hair: "long", hairColor: "#6b4226", eyes: "lashes", sleeves: "long" },
  dad:         { skin: "#f5c99b", shirt: "#457b9d", pants: "#5c4033", hair: "short", hairColor: "#3b2314", eyes: "oval", mustache: true, sleeves: "short" },
  grandma:     { skin: "#ffd9b8", shirt: "#b8a1d9", pants: "#6c757d", hair: "bun", hairColor: "#dcdcdc", glasses: true, eyes: "dot", sleeves: "long", hunch: 0.12 },
  grandpa:     { skin: "#ffd9b8", shirt: "#8d6e63", pants: "#4a4e69", hair: "bald", hairColor: "#e0e0e0", glasses: true, mustache: true, eyes: "dot", sleeves: "long", hunch: 0.12 },
  neighbor:    { skin: "#d19a6a", shirt: "#f4a261", pants: "#264653", hair: "curly", hairColor: "#1c1c1c", eyes: "lashes", sleeves: "short" },
  mayor:       { skin: "#c68642", shirt: "#4b2a8a", pants: "#2b1a4a", hair: "short", hairColor: "#d9d9d9", chain: "#ffc531", glasses: true, eyes: "oval", sleeves: "long" },
  teacher:     { skin: "#a8714a", shirt: "#6a4c93", pants: "#2b2d42", hair: "bun", hairColor: "#1c1c1c", glasses: true, eyes: "lashes", sleeves: "long" },
  coach:       { skin: "#e8b48a", shirt: "#e9c46a", pants: "#1d3557", hair: "cap", hatColor: "#e63946", whistle: true, eyes: "oval", sleeves: "short", mustache: true },
  mailman:     { skin: "#7a4e2f", shirt: "#1982c4", pants: "#1d3557", hair: "cap", hatColor: "#1d3557", bag: "#8d5524", eyes: "oval", sleeves: "short" },
  chef:        { skin: "#f5c99b", shirt: "#f1faee", pants: "#2b2d42", hair: "chef", eyes: "oval", sleeves: "long", mustache: true },
  doctor:      { skin: "#d19a6a", shirt: "#f1faee", pants: "#457b9d", hair: "short", hairColor: "#1c1c1c", glasses: true, eyes: "oval", sleeves: "long" },
  police:      { skin: "#e8b48a", shirt: "#1d3557", pants: "#1d3557", hair: "cap", hatColor: "#14213d", eyes: "oval", sleeves: "short" },
  shopkeeper:  { skin: "#f1c27d", shirt: "#e76f51", pants: "#2b2d42", hair: "short", hairColor: "#8d5524", apron: "#f1faee", eyes: "oval", sleeves: "short" },
  baby:        { skin: "#ffd9b8", shirt: "#a8dadc", pants: "#a8dadc", hair: "bald", eyes: "dot", sleeves: "short", kid: true, scale: 0.42 },
};

// Which preset a story role word maps to.
export function lookForRole(role = "", name = "", seed = 1) {
  const r = role.toLowerCase();
  const pick = (k) => ({ ...ROLE_LOOKS[k] });
  if (/^hero\b|narrator|\bme\b/.test(r)) return pick(/girl|she/.test(r) ? "heroGirl" : "hero");
  if (/grand ?ma|granny|nana/.test(r)) return pick("grandma");
  if (/grand ?pa|grandad|grampa/.test(r)) return pick("grandpa");
  if (/mayor/.test(r)) return pick("mayor");
  if (/teacher|principal|headmaster|librarian/.test(r)) return pick("teacher");
  if (/coach|referee|judge/.test(r)) return pick("coach");
  if (/mail|postman|delivery/.test(r)) return pick("mailman");
  if (/chef|cook|baker/.test(r)) return pick("chef");
  if (/doctor|nurse|dentist/.test(r)) return pick("doctor");
  if (/police|cop|sheriff|guard/.test(r)) return pick("police");
  if (/shop|store|cashier|clerk/.test(r)) return pick("shopkeeper");
  if (/baby/.test(r)) return pick("baby");
  if (/\bmom\b|mother|mum|aunt/.test(r)) return pick("mom");
  if (/\bdad\b|father|uncle/.test(r)) return pick("dad");
  if (/sister|girl/.test(r)) return pick(/best|friend/.test(r) ? "friendGirl" : "sister");
  if (/brother/.test(r)) return pick("brother");
  if (/friend|buddy|bestie|classmate|rival|bully|kid/.test(r)) return varyLook(pick(/girl|she|her/.test(r) ? "friendGirl" : "friend"), hashStr(name + role));
  if (/neighbou?r/.test(r)) return varyLook(pick("neighbor"), hashStr(name));
  return randomLook(hashStr(name + role) || seed);
}

function varyLook(look, seed) {
  const R = rng(seed);
  look.shirt = R.pick(PAL.shirt);
  look.skin = R.pick(PAL.skin);
  if (look.hairColor) look.hairColor = R.pick(PAL.hair);
  return look;
}

export function randomLook(seed, opts = {}) {
  const R = rng(seed);
  const girl = R() < 0.5;
  return {
    skin: R.pick(PAL.skin), shirt: R.pick(PAL.shirt), pants: R.pick(PAL.pants),
    hair: girl ? R.pick(["long", "bun", "pigtails", "curly", "long"]) : R.pick(["short", "spiky", "cap", "curly", "short", "bald"]),
    hairColor: R.pick(PAL.hair), hatColor: R.pick(PAL.shirt), eyes: girl ? "lashes" : R.pick(["oval", "oval", "dot", "round"]),
    sleeves: R() < 0.5 ? "short" : "long", glasses: R() < 0.15, mustache: !girl && R() < 0.15,
    shirtArt: R.pick([null, null, "stripes", "pocket", "dot", null]), kid: R() < 0.35, ...opts,
  };
}

// ------------------------------------------------------------------------------------------------
// BUILD a person
// ------------------------------------------------------------------------------------------------
function shirtArtTexture(look) {
  return canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const art = look.shirtArt;
    if (art === "star") {
      g.fillStyle = look.artColor || PAL.gold;
      star(g, w * 0.5, h * 0.42, w * 0.2, w * 0.085);
      g.font = `bold ${h * 0.11}px 'Luckiest Guy', sans-serif`; g.textAlign = "center";
      g.fillText(look.shirtText || "", w / 2, h * 0.83);
    } else if (art === "stripes") {
      g.fillStyle = "rgba(255,255,255,0.35)";
      for (let y = 0; y < h; y += h / 6) g.fillRect(0, y, w, h / 12);
    } else if (art === "pocket") {
      g.strokeStyle = "rgba(0,0,0,0.3)"; g.lineWidth = 6; g.strokeRect(w * 0.6, h * 0.25, w * 0.2, h * 0.2);
    } else if (art === "dot") {
      g.fillStyle = "rgba(255,255,255,0.8)"; g.beginPath(); g.arc(w * 0.5, h * 0.45, w * 0.13, 0, Math.PI * 2); g.fill();
    } else if (art === "number") {
      g.fillStyle = "#ffffff"; g.font = `bold ${h * 0.55}px 'Luckiest Guy', sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(look.shirtText || "7", w / 2, h * 0.5);
    }
    if (look.sleeves === "long" && look.hood !== false && (look.shirtArt === "star" || look.hoodie)) {
      // hoodie strings + pocket
      g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 7;
      g.beginPath(); g.moveTo(w * 0.4, 0); g.lineTo(w * 0.38, h * 0.22); g.stroke();
      g.beginPath(); g.moveTo(w * 0.6, 0); g.lineTo(w * 0.62, h * 0.22); g.stroke();
    }
  });
}
function star(g, x, y, R, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? r : R; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fill();
}

export function makePerson(look = {}, id = "p") {
  look = { skin: "#f5c99b", shirt: "#457b9d", pants: "#2b2d42", hair: "short", hairColor: "#3b2314", eyes: "oval", sleeves: "short", ...look };
  const root = new THREE.Group();
  root.name = id;
  const body = group(root);          // bob / lean
  const hips = group(body, 0, 2, 0);
  const skinM = mat(look.skin), shirtM = mat(look.shirt), pantsM = mat(look.pants), shoeM = mat(look.shoes || "#222630");

  // torso
  m(rbox(2, 2, 1, 0.12), shirtM, 0, 1, 0, hips);
  if (look.shirtArt || look.hoodie || look.sleeves === "long") {
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), new THREE.MeshStandardMaterial({ map: shirtArtTexture(look), transparent: true, roughness: 0.8 }));
    decal.position.set(0, 1, 0.505); hips.add(decal);
  }
  if (look.sash) { const s = m(box(0.35, 2.6, 1.08), mat(look.sash), 0, 1, 0, hips); s.rotation.z = 0.75; }
  if (look.tie) { m(box(0.25, 1.1, 0.06), mat("#c9184a"), 0, 1.35, 0.53, hips); }
  if (look.chain) {        // the mayor's gold chain of office: a loop over the chest with a big medal
    const gold = mat(look.chain, { metal: 0.7, rough: 0.3 });
    const loop = m(new THREE.TorusGeometry(0.62, 0.075, 8, 28, Math.PI), gold, 0, 1.95, 0.54, hips); loop.rotation.z = Math.PI;
    const medal = m(cyl(0.26, 0.26, 0.08, 24), gold, 0, 1.28, 0.58, hips); medal.rotation.x = Math.PI / 2;
    const gem = m(cyl(0.12, 0.12, 0.09, 6), mat("#6b3fd4"), 0, 1.28, 0.6, hips); gem.rotation.x = Math.PI / 2;
  }
  if (look.apron) { m(box(1.6, 1.7, 0.06), mat(look.apron), 0, 0.85, 0.53, hips); }
  if (look.bag) { m(rbox(0.9, 0.8, 0.35, 0.08), mat(look.bag), 1.15, 0.45, 0.4, hips); const st = m(box(0.12, 2.4, 1.1), mat(look.bag), 0, 1.1, 0, hips); st.rotation.z = -0.7; }
  if (look.whistle) { m(sph(0.12), mat("#c0c0c0", { metal: 0.8, rough: 0.3 }), 0, 1.5, 0.56, hips); }
  if (look.cape) { const c = m(box(1.9, 2.4, 0.08), mat(look.cape), 0, 0.85, -0.6, hips); c.rotation.x = 0.12; }

  // head
  const neck = group(hips, 0, 2, 0);
  const head = group(neck, 0, 0.66, 0);
  m(rbox(1.3, 1.25, 1.22, 0.32, 4), skinM, 0, 0, 0, head);
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTexture(faceStyle(look), "neutral"), transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1 });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 1.16), faceMat);
  face.position.set(0, -0.02, 0.615); head.add(face);
  addHair(head, look);

  // arms (pivot at the shoulder; hand at y = -2)
  const arm = (side) => {
    const a = group(hips, side * 1.5, 1.95, 0);
    const sleeveLen = look.sleeves === "long" ? 1.65 : 0.8;
    m(rbox(0.96, sleeveLen, 0.96, 0.1), shirtM, 0, -sleeveLen / 2, 0, a);
    m(rbox(0.92, 2 - sleeveLen, 0.92, 0.12), skinM, 0, -sleeveLen - (2 - sleeveLen) / 2, 0, a);
    const socket = group(a, 0, -1.95, 0.0);
    return { a, socket };
  };
  const L = arm(-1), R = arm(1);
  // legs (pivot at the hip)
  const leg = (side) => {
    const l = group(hips, side * 0.5, 0, 0);
    m(rbox(0.98, 1.7, 0.98, 0.1), pantsM, 0, -0.85, 0, l);
    m(rbox(1.0, 0.34, 1.12, 0.1), shoeM, 0, -1.82, 0.06, l);
    return l;
  };
  const legL = leg(-1), legR = leg(1);

  const s = (look.scale || 1) * (look.kid ? 0.88 : 1);
  root.scale.setScalar(s);
  const P = { kind: "person", id, look, root, body, hips, neck, head, face, faceMat, armL: L.a, armR: R.a, handL: L.socket, handR: R.socket,
    legL, legR, items: { L: null, R: null, both: null }, scale: s, lastFace: "" };
  return P;
}

function faceStyle(look) {
  return { eyes: look.eyes, glasses: look.glasses, mustache: look.mustache, hairColor: look.hairColor, skin: look.skin,
    blush: look.blush, freckles: look.freckles, brow: look.hairColor && look.hair !== "bald" ? darker(look.hairColor) : undefined };
}
function darker(hex) { const c = new THREE.Color(hex); c.multiplyScalar(0.6); return "#" + c.getHexString(); }

export function setFace(P, expr = "neutral", mouthOpen = 0) {
  const key = expr + mouthOpen;
  if (P.lastFace === key) return;
  P.lastFace = key;
  P.faceMat.map = faceTexture(faceStyle(P.look), expr, mouthOpen);
  P.faceMat.needsUpdate = true;
}

// ---------------- hair & hats ----------------
function addHair(head, look) {
  const hc = mat(look.hairColor || "#3b2314");
  const hat = mat(look.hatColor || "#e63946");
  const top = 0.62;
  switch (look.hair) {
    case "bald": break;
    case "short":
      m(rbox(1.38, 0.38, 1.3, 0.16), hc, 0, top - 0.02, -0.02, head);
      m(rbox(1.38, 0.6, 0.3, 0.12), hc, 0, top - 0.25, -0.5, head);
      m(rbox(1.0, 0.18, 0.2, 0.08), hc, -0.15, top - 0.12, 0.6, head);
      break;
    case "spiky":
      m(rbox(1.36, 0.3, 1.28, 0.12), hc, 0, top - 0.02, 0, head);
      for (let i = 0; i < 7; i++) { const c = m(new THREE.ConeGeometry(0.22, 0.6, 6), hc, -0.5 + (i % 4) * 0.33, top + 0.3, -0.35 + Math.floor(i / 4) * 0.5, head); c.rotation.z = (i % 2 ? 0.25 : -0.25); c.rotation.x = -0.3; }
      break;
    case "curly":
      for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; m(sph(0.3, 10, 8), hc, Math.cos(a) * 0.5, top + 0.02 + (i % 3) * 0.06, Math.sin(a) * 0.45 - 0.05, head); }
      m(sph(0.45, 12, 10), hc, 0, top + 0.12, -0.05, head);
      break;
    case "long":
      m(rbox(1.42, 0.4, 1.34, 0.18), hc, 0, top - 0.02, -0.02, head);
      m(rbox(1.46, 1.55, 0.4, 0.15), hc, 0, -0.1, -0.5, head);
      m(rbox(0.25, 1.2, 1.0, 0.1), hc, -0.7, 0.0, -0.1, head);
      m(rbox(0.25, 1.2, 1.0, 0.1), hc, 0.7, 0.0, -0.1, head);
      m(rbox(1.3, 0.2, 0.25, 0.08), hc, 0, top - 0.12, 0.58, head);
      break;
    case "bun":
      m(rbox(1.4, 0.35, 1.32, 0.16), hc, 0, top - 0.04, -0.02, head);
      m(rbox(1.42, 0.7, 0.3, 0.12), hc, 0, top - 0.3, -0.52, head);
      m(sph(0.38, 14, 12), hc, 0, top + 0.32, -0.25, head);
      break;
    case "pigtails":
      m(rbox(1.4, 0.36, 1.32, 0.16), hc, 0, top - 0.03, -0.02, head);
      m(rbox(1.42, 0.7, 0.3, 0.12), hc, 0, top - 0.3, -0.52, head);
      m(sph(0.3, 12, 10), hc, -0.85, 0.15, -0.2, head); m(sph(0.3, 12, 10), hc, 0.85, 0.15, -0.2, head);
      m(cyl(0.18, 0.08, 0.7, 10), hc, -0.9, -0.3, -0.2, head); m(cyl(0.18, 0.08, 0.7, 10), hc, 0.9, -0.3, -0.2, head);
      break;
    case "cap": {
      m(rbox(1.4, 0.42, 1.34, 0.2), hat, 0, top + 0.02, 0, head);
      const brim = m(box(1.25, 0.08, 0.6), hat, 0, top - 0.15, look.capBack ? -0.85 : 0.85, head);
      brim.rotation.x = look.capBack ? -0.1 : 0.1;
      m(sph(0.08), hat, 0, top + 0.24, 0, head);
      break;
    }
    case "beanie": {
      // knit cap: a rounded dome that hugs the head + a folded band + a pom
      const dome = m(new THREE.SphereGeometry(0.78, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), hat, 0, top - 0.22, -0.02, head);
      dome.scale.set(1.0, 0.95, 0.94);
      m(rbox(1.46, 0.3, 1.4, 0.14), mat(shade(look.hatColor || "#ffc531", 0.78)), 0, top - 0.2, -0.02, head);
      if (look.pom !== false) m(sph(0.2, 12, 10), mat("#ffffff"), 0, top + 0.55, -0.02, head);
      break;
    }
    case "tophat":
      m(cyl(0.48, 0.48, 1.0, 24), hat, 0, top + 0.5, 0, head);
      m(cyl(0.78, 0.78, 0.07, 28), hat, 0, top + 0.03, 0, head);
      m(cyl(0.49, 0.49, 0.18, 24), mat("#c9184a"), 0, top + 0.15, 0, head);
      m(rbox(1.38, 0.3, 0.3, 0.1), hc, 0, top - 0.3, -0.52, head);
      break;
    case "chef":
      m(cyl(0.6, 0.55, 0.5, 20), mat("#ffffff"), 0, top + 0.2, 0, head);
      m(sph(0.62, 16, 12), mat("#ffffff"), 0, top + 0.55, 0, head);
      break;
    default: break;
  }
}
function shade(hex, f) { const c = new THREE.Color(hex); c.multiplyScalar(f); return "#" + c.getHexString(); }

// Extra headwear a shot can put on anyone (party hat, headset, crown...).
export function putOn(P, what) {
  if (P._worn === what) return;
  if (P._wornObj) { P._wornObj.parent.remove(P._wornObj); P._wornObj = null; }
  P._worn = what;
  if (!what) return;
  const g = new THREE.Group();
  const top = 0.62;
  if (what === "partyhat") {
    const tex = canvasTex(128, 128, (c, w, h) => { const cols = ["#ff70a6", "#ffd23f", "#3bceac", "#6b3fd4"]; for (let i = 0; i < 8; i++) { c.fillStyle = cols[i % 4]; c.fillRect(0, (i * h) / 8, w, h / 8); } });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.1, 20), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
    cone.position.set(0.1, top + 0.75, 0); cone.rotation.z = -0.15; cone.castShadow = true; g.add(cone);
    m(sph(0.14), mat("#ffffff"), 0.18, top + 1.32, 0, g);
  } else if (what === "headset") {
    const k = mat("#1b1b24"), glow = glowMat("#3ad6ff", 2.2);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.07, 8, 24, Math.PI), k); band.position.set(0, 0.1, 0); g.add(band);
    m(rbox(0.25, 0.55, 0.55, 0.1), k, -0.72, 0.0, 0, g); m(rbox(0.25, 0.55, 0.55, 0.1), k, 0.72, 0.0, 0, g);
    m(box(0.04, 0.3, 0.32), glow, -0.86, 0, 0, g); m(box(0.04, 0.3, 0.32), glow, 0.86, 0, 0, g);
    const mic = m(cyl(0.035, 0.035, 0.7, 8), k, -0.55, -0.35, 0.45, g); mic.rotation.x = 1.3; mic.rotation.z = 0.5;
  } else if (what === "crown") {
    const gold = mat("#ffc531", { metal: 0.6, rough: 0.3 });
    m(cyl(0.55, 0.55, 0.35, 20, true), gold, 0, top + 0.18, 0, g);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; m(new THREE.ConeGeometry(0.14, 0.35, 6), gold, Math.cos(a) * 0.5, top + 0.5, Math.sin(a) * 0.5, g); }
  } else if (what === "sleepmask") {
    m(box(1.34, 0.32, 0.1), mat("#6b3fd4"), 0, 0.12, 0.64, g);
  } else if (what === "nightcap") {
    const c = m(new THREE.ConeGeometry(0.62, 1.4, 16), mat("#457b9d"), 0.2, top + 0.6, -0.1, g); c.rotation.z = -0.6;
    m(sph(0.16), mat("#ffffff"), 0.75, top + 0.9, -0.1, g);
  } else if (what === "helmet") {
    m(sph(0.82, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat("#e63946", { rough: 0.3 }), 0, 0.05, 0, g);
  } else if (what === "medal") {
    // around the neck: hangs on the chest
    const gold = mat("#ffc531", { metal: 0.6, rough: 0.3 });
    m(cyl(0.3, 0.3, 0.08, 20), gold, 0, -1.2, 0.62, g).rotation.x = Math.PI / 2;
    m(box(0.12, 0.8, 0.05), mat("#1982c4"), -0.18, -0.75, 0.6, g).rotation.z = 0.35;
    m(box(0.12, 0.8, 0.05), mat("#1982c4"), 0.18, -0.75, 0.6, g).rotation.z = -0.35;
  } else if (what === "headband") {
    m(rbox(1.36, 0.2, 1.28, 0.08), mat("#e63946"), 0, 0.42, 0, g);
  }
  P.head.add(g);
  P._wornObj = g;
}

// ------------------------------------------------------------------------------------------------
// THINGS TO HOLD (attached to a hand socket, or "both" = held in front with two hands)
// ------------------------------------------------------------------------------------------------
const itemCache = new Map();
export function makeItem(name) {
  const g = new THREE.Group();
  switch (name) {
    case "basketball": {
      const tex = canvasTex(256, 128, (c, w, h) => { c.fillStyle = "#e8742a"; c.fillRect(0, 0, w, h); c.strokeStyle = "#2a1505"; c.lineWidth = 5; c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w, h / 2); c.stroke(); for (const x of [w / 4, w / 2, (3 * w) / 4]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); } });
      m(new THREE.SphereGeometry(0.42, 24, 16), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }), 0, 0, 0, g); break;
    }
    case "soccerball": {
      const tex = canvasTex(256, 128, (c, w, h) => { c.fillStyle = "#fafafa"; c.fillRect(0, 0, w, h); c.fillStyle = "#1b1b1b"; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc((i % 5) * w / 4 + (Math.floor(i / 5) ? w / 8 : 0), Math.floor(i / 5) * h / 2 + h / 4, h / 9, 0, Math.PI * 2); c.fill(); } });
      m(new THREE.SphereGeometry(0.42, 24, 16), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), 0, 0, 0, g); break;
    }
    case "phone":
      m(rbox(0.5, 0.9, 0.08, 0.05), mat("#1b1b24"), 0, 0, 0, g);
      m(box(0.42, 0.78, 0.01), glowMat("#7fd8ff", 2.5), 0, 0, 0.045, g); break;
    case "controller":
      m(rbox(1.0, 0.3, 0.55, 0.12), mat("#2b2d42"), 0, 0, 0, g);
      m(sph(0.08), glowMat("#ff4d6d", 2), 0.28, 0.16, 0.05, g); m(sph(0.08), glowMat("#3ad6ff", 2), 0.4, 0.16, -0.05, g); break;
    case "guitar": {
      const wood = mat("#c1440e"), dark = mat("#3b2314");
      m(new THREE.CylinderGeometry(0.55, 0.55, 0.25, 24), wood, 0, 0, 0, g).rotation.x = Math.PI / 2;
      m(new THREE.CylinderGeometry(0.42, 0.42, 0.26, 24), wood, 0, 0.6, 0, g).rotation.x = Math.PI / 2;
      m(new THREE.CylinderGeometry(0.15, 0.15, 0.27, 16), dark, 0, 0.05, 0, g).rotation.x = Math.PI / 2;
      m(box(0.18, 1.6, 0.12), dark, 0, 1.6, 0, g); m(box(0.3, 0.35, 0.14), dark, 0, 2.5, 0, g); break;
    }
    case "mic":
      m(cyl(0.07, 0.05, 0.7, 10), mat("#2b2d42"), 0, 0, 0, g); m(sph(0.16, 14, 10), mat("#9aa0a6", { metal: 0.7, rough: 0.35 }), 0, 0.42, 0, g); break;
    case "book": {
      const c = ["#e63946", "#1982c4", "#2a9d8f", "#6a4c93"][Math.floor(Math.random() * 1)];
      m(rbox(0.9, 1.15, 0.22, 0.04), mat(c), 0, 0, 0, g); m(box(0.84, 1.08, 0.18), mat("#fff8e7"), 0.04, 0, 0, g); break;
    }
    case "pizza": {
      const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(-0.4, 0.9); s.quadraticCurveTo(0, 1.05, 0.4, 0.9); s.lineTo(0, 0);
      const p = m(new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false }), mat("#f4c542"), 0, -0.2, 0, g);
      for (let i = 0; i < 3; i++) m(cyl(0.08, 0.08, 0.03, 10), mat("#c0392b"), (i - 1) * 0.15, 0.4 + (i % 2) * 0.2, 0.1, g).rotation.x = Math.PI / 2;
      p.rotation.x = 0; break;
    }
    case "cake":
      m(cyl(0.6, 0.6, 0.5, 24), mat("#ffd6e0"), 0, 0, 0, g); m(cyl(0.62, 0.62, 0.12, 24), mat("#ff70a6"), 0, 0.25, 0, g);
      m(cyl(0.04, 0.04, 0.3, 8), mat("#ffffff"), 0, 0.45, 0, g); m(sph(0.06), glowMat("#ffb703", 3), 0, 0.64, 0, g); break;
    case "balloon": {
      const col = ["#ff4d6d", "#ffd23f", "#3bceac", "#6b3fd4", "#1982c4"][Math.floor(Math.random() * 5)];
      m(new THREE.SphereGeometry(0.55, 20, 16), mat(col, { rough: 0.25 }), 0, 3.0, 0, g).scale.set(1, 1.2, 1);
      m(cyl(0.012, 0.012, 2.5, 4), mat("#ffffff"), 0, 1.25, 0, g); break;
    }
    case "trophy": {
      const gold = mat("#ffc531", { metal: 0.65, rough: 0.28 });
      m(box(0.6, 0.25, 0.6), mat("#3b2314"), 0, -0.4, 0, g); m(cyl(0.12, 0.12, 0.45, 12), gold, 0, -0.1, 0, g);
      m(new THREE.CylinderGeometry(0.42, 0.18, 0.6, 20, 1, true), gold, 0, 0.42, 0, g);
      m(new THREE.TorusGeometry(0.2, 0.05, 8, 16), gold, -0.45, 0.45, 0, g); m(new THREE.TorusGeometry(0.2, 0.05, 8, 16), gold, 0.45, 0.45, 0, g); break;
    }
    case "spatula": m(cyl(0.05, 0.05, 0.9, 8), mat("#3b2314"), 0, 0, 0, g); m(box(0.35, 0.4, 0.04), mat("#b0b0b0", { metal: 0.6 }), 0, 0.6, 0, g); break;
    case "pan": m(cyl(0.5, 0.45, 0.15, 20), mat("#2b2b2b", { metal: 0.5 }), 0.6, 0, 0, g); m(box(0.8, 0.08, 0.12), mat("#3b2314"), 0, 0, 0, g); break;
    case "candy":
      m(sph(0.25, 14, 10), mat("#ff4d6d", { rough: 0.2 }), 0, 0.5, 0, g); m(cyl(0.03, 0.03, 0.7, 6), mat("#ffffff"), 0, 0.1, 0, g);
      break;
    case "popcorn":
      m(new THREE.CylinderGeometry(0.4, 0.3, 0.7, 12), mat("#e63946"), 0, 0, 0, g);
      for (let i = 0; i < 10; i++) m(sph(0.12, 8, 6), mat("#fff3c4"), (Math.random() - 0.5) * 0.5, 0.4 + Math.random() * 0.2, (Math.random() - 0.5) * 0.5, g); break;
    case "drink": m(cyl(0.22, 0.18, 0.6, 14), mat("#ff4d6d"), 0, 0, 0, g); m(cyl(0.03, 0.03, 0.5, 6), mat("#ffffff"), 0.08, 0.45, 0, g); break;
    case "dumbbell": m(cyl(0.06, 0.06, 0.9, 8), mat("#888"), 0, 0, 0, g).rotation.z = Math.PI / 2; m(cyl(0.22, 0.22, 0.2, 12), mat("#1b1b1b"), -0.45, 0, 0, g).rotation.z = Math.PI / 2; m(cyl(0.22, 0.22, 0.2, 12), mat("#1b1b1b"), 0.45, 0, 0, g).rotation.z = Math.PI / 2; break;
    case "brush": m(cyl(0.05, 0.05, 0.9, 8), mat("#c1440e"), 0, 0, 0, g); m(sph(0.1), mat("#6b3fd4"), 0, 0.5, 0, g); break;
    case "racket": m(cyl(0.05, 0.05, 0.7, 8), mat("#1b1b1b"), 0, 0, 0, g); m(new THREE.TorusGeometry(0.35, 0.04, 8, 20), mat("#e63946"), 0, 0.75, 0, g); break;
    case "flashlight": m(cyl(0.1, 0.12, 0.6, 10), mat("#2b2d42"), 0, 0, 0, g); m(sph(0.1), glowMat("#fff7c2", 4), 0, 0.33, 0, g); break;
    case "bat": m(cyl(0.12, 0.05, 1.6, 10), mat("#c68642"), 0, 0.7, 0, g); break;
    case "sign": m(box(1.4, 0.9, 0.06), mat("#ffffff"), 0, 1.2, 0, g); m(cyl(0.04, 0.04, 1.2, 6), mat("#8d5524"), 0, 0.4, 0, g); break;
    case "letter": m(box(0.7, 0.45, 0.03), mat("#fff8e7"), 0, 0, 0, g); break;
    case "chesspiece": m(cyl(0.12, 0.2, 0.4, 12), mat("#1b1b1b"), 0, 0, 0, g); m(sph(0.13), mat("#1b1b1b"), 0, 0.3, 0, g); break;
    default: return null;
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  g.name = name;
  return g;
}

export function hold(P, hand, itemName) {
  const key = hand;
  const cur = P.items[key];
  if (cur && cur.name === itemName) return cur;
  if (cur) { cur.parent.remove(cur); P.items[key] = null; }
  if (!itemName) return null;
  const it = makeItem(itemName);
  if (!it) return null;
  if (hand === "L") P.handL.add(it); else P.handR.add(it);
  P.items[key] = it;
  // default grip offsets
  it.position.set(0, -0.15, 0.25); it.rotation.set(0, 0, 0);
  if (itemName === "phone") { it.position.set(0, -0.1, 0.35); it.rotation.set(Math.PI / 2 - 0.4, 0, 0); }
  if (itemName === "controller") { it.position.set(0.75, -0.1, 0.35); it.rotation.set(Math.PI / 2, 0, 0); }
  if (itemName === "guitar") { it.position.set(-0.6, -0.4, 0.75); it.rotation.set(0.1, 0, -1.25); }
  if (itemName === "book") { it.position.set(0.55, -0.15, 0.45); it.rotation.set(Math.PI / 2 - 0.5, 0, 0); }
  if (itemName === "mic") { it.position.set(0, -0.1, 0.25); it.rotation.set(Math.PI / 2, 0, 0); }
  if (itemName === "trophy") { it.position.set(0, 0.25, 0.1); it.rotation.set(Math.PI, 0, 0); }
  if (itemName === "balloon") { it.position.set(0, 0, 0); it.rotation.set(Math.PI, 0, 0); }
  if (itemName === "pizza") { it.position.set(0, -0.2, 0.3); it.rotation.set(-Math.PI / 2, 0, 0); }
  if (itemName === "sign") { it.position.set(0, -0.1, 0.2); it.rotation.set(Math.PI, 0, 0); }
  return it;
}

// ------------------------------------------------------------------------------------------------
// MOVES: pose(P, move, t, opt) sets every joint for time t (seconds since the shot started).
// ------------------------------------------------------------------------------------------------
export const MOVES = ["idle", "walk", "run", "dance", "dance2", "cheer", "clap", "laugh", "pointlaugh", "point", "shrug", "talk",
  "sit", "sleep", "lie", "phone", "game", "eat", "wave", "jump", "facepalm", "cry", "shock", "proud", "think", "sneak",
  "dribble", "shoot", "kick", "juggle", "guitar", "sing", "read", "write", "stir", "punch", "pushup", "jog", "dancepractice",
  "paint", "lift", "jumprope", "bow", "stand", "watch", "snore", "hold", "carry", "push"];

export function pose(P, move, t, opt = {}) {
  if (P.kind === "dog") return poseDog(P, move, t, opt);
  const { body, hips, neck, armL, armR, legL, legR } = P;
  // reset
  body.position.set(0, 0, 0); body.rotation.set(0, 0, 0);
  hips.position.set(0, 2, 0); hips.rotation.set(P.look.hunch || 0, 0, 0);
  neck.rotation.set(-(P.look.hunch || 0) * 0.8, 0, 0);
  armL.rotation.set(0, 0, 0.06); armR.rotation.set(0, 0, -0.06);
  legL.rotation.set(0, 0, 0); legR.rotation.set(0, 0, 0);
  const ph = (opt.phase || 0);
  const tt = t + ph;
  const breathe = Math.sin(tt * 2.2) * 0.02;
  const S = Math.sin, C = Math.cos;
  let mouth = 0;

  switch (move) {
    case "walk": case "sneak": {
      const f = move === "sneak" ? 4 : 7.5, a = move === "sneak" ? 0.35 : 0.6;
      const w = S(tt * f);
      legL.rotation.x = w * a; legR.rotation.x = -w * a;
      armL.rotation.x = -w * a * 0.9; armR.rotation.x = w * a * 0.9;
      body.position.y = Math.abs(C(tt * f)) * 0.12;
      if (move === "sneak") { hips.rotation.x = 0.25; hips.position.y = 1.8; }
      break;
    }
    case "run": case "jog": {
      const f = move === "run" ? 12 : 9, a = move === "run" ? 1.0 : 0.7;
      const w = S(tt * f);
      legL.rotation.x = w * a; legR.rotation.x = -w * a;
      armL.rotation.x = -w * a; armR.rotation.x = w * a;
      hips.rotation.x = move === "run" ? 0.18 : 0.08;
      body.position.y = Math.abs(C(tt * f)) * 0.25;
      break;
    }
    case "dance": {
      const b = tt * 2 * Math.PI * 2.0; // 2 beats per second
      body.position.y = Math.abs(S(b / 2)) * 0.25;
      hips.rotation.z = S(b / 2) * 0.12; hips.rotation.y = S(b / 4) * 0.3;
      armL.rotation.z = 2.4 + S(b / 2) * 0.5; armR.rotation.z = -2.4 + S(b / 2 + Math.PI) * 0.5;
      legL.rotation.z = Math.max(0, S(b / 2)) * 0.25; legR.rotation.z = -Math.max(0, -S(b / 2)) * 0.25;
      neck.rotation.z = S(b / 2) * 0.15;
      break;
    }
    case "dance2": case "dancepractice": {
      const b = tt * Math.PI * 2 * 2.0;
      body.position.y = Math.abs(S(b / 2)) * 0.18;
      armR.rotation.x = -1.6 + S(b) * 0.9; armL.rotation.x = -0.4 - S(b) * 0.4;
      armL.rotation.z = 0.5; armR.rotation.z = -0.3;
      hips.rotation.y = S(b / 2) * 0.45;
      legL.rotation.x = S(b / 2) * 0.35; legR.rotation.x = -S(b / 2) * 0.35;
      neck.rotation.x = Math.max(0, S(b)) * 0.15;
      break;
    }
    case "cheer": {
      const j = Math.abs(S(tt * 6));
      body.position.y = j * 0.6;
      armL.rotation.z = -2.45 - S(tt * 12) * 0.12; armR.rotation.z = 2.45 + S(tt * 12) * 0.12;
      legL.rotation.x = -j * 0.3; legR.rotation.x = -j * 0.3;
      mouth = 1;
      break;
    }
    case "clap": {
      armL.rotation.x = -1.35; armR.rotation.x = -1.35;
      const c = (S(tt * 14) + 1) / 2;
      armL.rotation.y = -0.35 + c * 0.35; armR.rotation.y = 0.35 - c * 0.35;
      armL.rotation.z = -0.25 * c; armR.rotation.z = 0.25 * c;
      body.position.y = breathe;
      break;
    }
    case "laugh": case "pointlaugh": {
      const k = S(tt * 16);
      hips.rotation.x = -0.18 + Math.abs(S(tt * 3)) * 0.3;
      body.position.y = Math.abs(k) * 0.08;
      armL.rotation.x = -0.8; armL.rotation.z = -0.35; // hand on belly
      if (move === "pointlaugh") { armR.rotation.x = -1.55 + k * 0.05; }
      else { armR.rotation.x = -0.8; armR.rotation.z = 0.35; }
      neck.rotation.x = -0.25;
      break;
    }
    case "point": armR.rotation.x = -1.55; armR.rotation.y = opt.pointYaw || 0; body.position.y = breathe; break;
    case "shrug": {
      const s = smooth(Math.min(1, tt * 3));
      armL.rotation.z = -0.45 * s; armR.rotation.z = 0.45 * s; armL.rotation.x = -0.5 * s; armR.rotation.x = -0.5 * s;
      neck.rotation.z = 0.2 * s; hips.position.y = 2 + 0.08 * s;
      break;
    }
    case "talk": {
      armR.rotation.x = -0.5 + S(tt * 3.1) * 0.3; armR.rotation.z = -0.2;
      armL.rotation.x = -0.3 + S(tt * 2.3 + 1) * 0.2;
      neck.rotation.y = S(tt * 1.3) * 0.15; neck.rotation.x = S(tt * 4) * 0.04;
      body.position.y = breathe; mouth = 1;
      break;
    }
    case "sit": {
      hips.position.y = opt.seatY ?? 1.05;
      legL.rotation.x = -1.57; legR.rotation.x = -1.57;
      armL.rotation.x = -0.3; armR.rotation.x = -0.3;
      if (opt.sub === "laugh") { hips.rotation.x = -0.15 + Math.abs(S(tt * 3)) * 0.25; armL.rotation.x = -0.9; armR.rotation.x = -0.9; mouth = 1; }
      if (opt.sub === "cheer") { armL.rotation.z = -2.45 - S(tt * 12) * 0.15; armR.rotation.z = 2.45 + S(tt * 12) * 0.15; }
      if (opt.sub === "clap") { const c = (S(tt * 14) + 1) / 2; armL.rotation.x = -1.3; armR.rotation.x = -1.3; armL.rotation.y = -0.35 + c * 0.35; armR.rotation.y = 0.35 - c * 0.35; }
      if (opt.sub === "game") { armL.rotation.x = -1.05; armR.rotation.x = -1.05; armL.rotation.y = 0.35; armR.rotation.y = -0.35; neck.rotation.x = 0.25; }
      if (opt.sub === "phone") { armR.rotation.x = -1.3; armR.rotation.y = -0.35; neck.rotation.x = 0.45; }
      if (opt.sub === "eat") { armR.rotation.x = -1.2 - Math.max(0, S(tt * 4)) * 0.8; armR.rotation.y = -0.3; }
      break;
    }
    case "sleep": case "snore": {
      neck.rotation.x = 0.45 + S(tt * 1.2) * 0.05; hips.rotation.x = 0.06;
      body.position.y = S(tt * 1.2) * 0.04; armL.rotation.z = 0.02; armR.rotation.z = -0.02;
      break;
    }
    case "lie": { // lying on the back (shot sets root rotation)
      body.rotation.x = -Math.PI / 2; body.position.set(0, 0.55, 2.4);
      armL.rotation.z = 0.15; armR.rotation.z = -0.15;
      body.position.y += S(tt * 1.2) * 0.03;
      break;
    }
    case "phone": {
      armR.rotation.x = -1.35; armR.rotation.y = -0.4; armR.rotation.z = 0;
      armL.rotation.x = -0.25;
      neck.rotation.x = 0.42 + S(tt * 0.7) * 0.03;
      body.position.y = breathe;
      if (opt.sub === "laugh") { hips.rotation.x = -0.1 + Math.abs(S(tt * 4)) * 0.1; }
      break;
    }
    case "game": {
      armL.rotation.x = -1.05; armR.rotation.x = -1.05; armL.rotation.y = 0.38; armR.rotation.y = -0.38;
      neck.rotation.x = 0.18; hips.rotation.y = S(tt * 2.7) * 0.12; body.position.y = Math.abs(S(tt * 5)) * 0.04;
      break;
    }
    case "eat": {
      const e = Math.max(0, S(tt * 3.5));
      armR.rotation.x = -1.2 - e * 1.1; armR.rotation.y = -0.45; neck.rotation.x = -e * 0.1; mouth = e > 0.6 ? 1 : 0;
      break;
    }
    case "wave": armR.rotation.z = -2.6 + S(tt * 9) * 0.35; body.position.y = breathe; mouth = 1; break;
    case "jump": { const j = Math.abs(S(tt * 5)); body.position.y = j * 1.2; armL.rotation.z = 0.5 + j; armR.rotation.z = -0.5 - j; legL.rotation.x = -j * 0.4; legR.rotation.x = -j * 0.4; break; }
    case "facepalm": armR.rotation.x = -2.5; armR.rotation.y = -0.6; neck.rotation.x = 0.3; break;
    case "cry": armL.rotation.x = -2.4; armR.rotation.x = -2.4; armL.rotation.y = 0.5; armR.rotation.y = -0.5; neck.rotation.x = 0.35; body.position.y = Math.abs(S(tt * 10)) * 0.05; break;
    case "shock": { const s = smooth(Math.min(1, tt * 5)); armL.rotation.z = -0.75 * s; armR.rotation.z = 0.75 * s; armL.rotation.x = -0.6 * s; armR.rotation.x = -0.6 * s; hips.rotation.x = -0.12 * s; break; }
    case "proud": armL.rotation.z = 0.25; armR.rotation.z = -0.25; armL.rotation.x = 0.15; armR.rotation.x = 0.15; hips.rotation.x = -0.08; neck.rotation.x = -0.12; body.position.y = breathe; break;
    case "think": armR.rotation.x = -2.3; armR.rotation.y = -0.4; armL.rotation.x = -0.9; armL.rotation.y = 0.6; neck.rotation.z = 0.15; neck.rotation.x = -0.1; break;
    case "bow": { const b = smooth((S(tt * 2) + 1) / 2); hips.rotation.x = 0.7 * b; armL.rotation.x = 0.2; armR.rotation.x = -1.2 * b; break; }
    case "watch": neck.rotation.x = -0.15; body.position.y = breathe; armL.rotation.z = 0.1; armR.rotation.z = -0.1; break;
    case "hold": case "carry": armL.rotation.x = -1.2; armR.rotation.x = -1.2; armL.rotation.y = 0.3; armR.rotation.y = -0.3; body.position.y = breathe; break;
    case "push": armL.rotation.x = -1.5; armR.rotation.x = -1.5; hips.rotation.x = 0.3; { const w = S(tt * 7); legL.rotation.x = w * 0.5; legR.rotation.x = -w * 0.5; } break;

    // ----- practice moves -----
    case "dribble": {
      const d = (S(tt * 9) + 1) / 2;
      armR.rotation.x = -0.6 - d * 0.5; armR.rotation.z = -0.1;
      armL.rotation.x = -0.4; hips.rotation.x = 0.2; hips.position.y = 1.85;
      legL.rotation.x = -0.25; legR.rotation.x = 0.15; neck.rotation.x = -0.15;
      body.position.y = d * 0.05;
      break;
    }
    case "shoot": {
      const cyc = (tt % 1.6) / 1.6;
      const up = cyc < 0.45 ? smooth(cyc / 0.45) : 1 - smooth((cyc - 0.6) / 0.4);
      armL.rotation.x = -1.2 - up * 1.8; armR.rotation.x = -1.2 - up * 1.8;
      body.position.y = Math.max(0, S(Math.min(1, cyc / 0.55) * Math.PI)) * 0.8;
      legL.rotation.x = -(1 - up) * 0.2; legR.rotation.x = -(1 - up) * 0.2;
      break;
    }
    case "kick": {
      const cyc = (tt % 1.2) / 1.2;
      const k = cyc < 0.4 ? -smooth(cyc / 0.4) * 0.7 : cyc < 0.55 ? -0.7 + smooth((cyc - 0.4) / 0.15) * 2.1 : 1.4 - smooth((cyc - 0.55) / 0.45) * 1.4;
      legR.rotation.x = -k; armL.rotation.x = k * 0.5; armR.rotation.z = -0.5; armL.rotation.z = 0.4; hips.rotation.x = 0.1;
      break;
    }
    case "juggle": {
      const j = S(tt * 8);
      legR.rotation.x = -Math.max(0, j) * 1.1; armL.rotation.z = 0.5; armR.rotation.z = -0.5; neck.rotation.x = 0.3;
      break;
    }
    case "guitar": {
      armL.rotation.x = -1.2; armL.rotation.y = 0.9; armL.rotation.z = -0.2;
      armR.rotation.x = -0.75 + S(tt * 14) * 0.25; armR.rotation.y = -0.5;
      neck.rotation.x = 0.2; neck.rotation.z = S(tt * 2) * 0.1; body.position.y = Math.abs(S(tt * 4)) * 0.05;
      break;
    }
    case "sing": {
      armR.rotation.x = -2.0; armR.rotation.y = -0.45; armL.rotation.z = 0.6 + S(tt * 2) * 0.4; armL.rotation.x = -0.5;
      neck.rotation.x = -0.2 + S(tt * 3) * 0.05; mouth = (S(tt * 9) > 0) ? 1 : 0;
      break;
    }
    case "read": case "write": {
      armL.rotation.x = -1.15; armR.rotation.x = -1.15; armL.rotation.y = 0.3; armR.rotation.y = -0.3;
      neck.rotation.x = 0.45; if (move === "write") armR.rotation.x = -1.0 + S(tt * 10) * 0.08;
      body.position.y = breathe;
      break;
    }
    case "stir": armR.rotation.x = -1.2 + S(tt * 6) * 0.15; armR.rotation.y = C(tt * 6) * 0.25; armL.rotation.x = -1.0; neck.rotation.x = 0.35; break;
    case "punch": {
      const p = S(tt * 9);
      armR.rotation.x = -1.57 * Math.max(0, p) - 0.3; armL.rotation.x = -1.57 * Math.max(0, -p) - 0.3;
      hips.rotation.y = p * 0.25; legL.rotation.x = -0.3; legR.rotation.x = 0.3; hips.position.y = 1.85;
      break;
    }
    case "pushup": {
      const u = (S(tt * 4) + 1) / 2;
      body.rotation.x = Math.PI / 2 - 0.08; body.position.set(0, 0.7 + u * 0.6, -2.0);
      armL.rotation.x = -Math.PI / 2 - 0.3 * (1 - u) - 0.1; armR.rotation.x = -Math.PI / 2 - 0.3 * (1 - u) - 0.1;
      break;
    }
    case "lift": { const u = (S(tt * 4) + 1) / 2; armL.rotation.x = -u * 2.2; armR.rotation.x = -(1 - u) * 2.2; hips.position.y = 1.95; break; }
    case "jumprope": { const j = Math.abs(S(tt * 7)); body.position.y = j * 0.45; armL.rotation.z = 0.5; armR.rotation.z = -0.5; armL.rotation.x = S(tt * 14) * 0.3; armR.rotation.x = S(tt * 14) * 0.3; break; }
    case "paint": armR.rotation.x = -1.5 + S(tt * 5) * 0.25; armR.rotation.z = -0.2 + C(tt * 5) * 0.2; armL.rotation.x = -0.3; neck.rotation.x = -0.05; break;
    case "stand": body.position.y = breathe * 0.5; break;
    case "idle": default: {
      body.position.y = breathe;
      armL.rotation.x = S(tt * 1.1) * 0.05; armR.rotation.x = -S(tt * 1.1) * 0.05;
      neck.rotation.y = S(tt * 0.6 + ph) * 0.12;
    }
  }
  // look direction override (radians, applied on top)
  if (opt.lookYaw) neck.rotation.y += opt.lookYaw;
  if (opt.lookPitch) neck.rotation.x += opt.lookPitch;
  return mouth;
}

// ------------------------------------------------------------------------------------------------
// THE DOG (blocky) and other animals
// ------------------------------------------------------------------------------------------------
export function makeDog(look = {}, id = "dog") {
  const fur = mat(look.fur || "#c68642"), dark = mat(look.dark || "#6b4226");
  const root = new THREE.Group(); root.name = id;
  const body = group(root, 0, 0, 0);
  m(rbox(1.2, 1.0, 2.2, 0.25), fur, 0, 1.3, 0, body);
  const neck = group(body, 0, 1.7, 1.0);
  const head = group(neck, 0, 0.3, 0.3);
  m(rbox(1.0, 0.95, 1.0, 0.28), fur, 0, 0, 0, head);
  m(rbox(0.6, 0.45, 0.5, 0.15), mat(look.snout || "#e8c07d"), 0, -0.18, 0.6, head);
  m(sph(0.12), mat("#1b1320"), 0, -0.02, 0.86, head);
  for (const s of [-1, 1]) {
    m(sph(0.08), mat("#1b1320"), s * 0.22, 0.15, 0.51, head);
    const ear = m(rbox(0.25, 0.55, 0.15, 0.06), dark, s * 0.45, 0.25, -0.1, head); ear.rotation.z = s * 0.3;
  }
  const tongue = m(box(0.18, 0.04, 0.25), mat("#ff6b81"), 0, -0.4, 0.7, head);
  const legs = [];
  for (const [x, z] of [[-0.4, 0.75], [0.4, 0.75], [-0.4, -0.75], [0.4, -0.75]]) { const l = group(body, x, 0.9, z); m(rbox(0.35, 0.9, 0.35, 0.08), fur, 0, -0.45, 0, l); legs.push(l); }
  const tail = group(body, 0, 1.6, -1.1); m(rbox(0.2, 0.2, 0.7, 0.06), dark, 0, 0.2, -0.3, tail); tail.rotation.x = -0.7;
  root.scale.setScalar(look.scale || 1);
  return { kind: "dog", id, look, root, body, neck, head, legs, tail, tongue, items: {}, faceMat: null, handL: head, handR: head, lastFace: "" };
}

function poseDog(D, move, t, opt) {
  const S = Math.sin;
  D.body.position.set(0, 0, 0); D.body.rotation.set(0, 0, 0);
  D.legs.forEach((l) => l.rotation.set(0, 0, 0));
  D.neck.rotation.set(0, 0, 0);
  D.tail.rotation.set(-0.7, S(t * 14) * 0.6, 0);
  if (move === "walk" || move === "run") {
    const f = move === "run" ? 14 : 8, a = move === "run" ? 0.8 : 0.5;
    D.legs[0].rotation.x = S(t * f) * a; D.legs[3].rotation.x = S(t * f) * a;
    D.legs[1].rotation.x = -S(t * f) * a; D.legs[2].rotation.x = -S(t * f) * a;
    D.body.position.y = Math.abs(S(t * f)) * 0.1;
  } else if (move === "sit") {
    D.body.rotation.x = -0.5; D.body.position.set(0, -0.15, -0.3); D.legs[2].rotation.x = -1.0; D.legs[3].rotation.x = -1.0;
    D.neck.rotation.x = 0.4;
  } else if (move === "dance" || move === "jump" || move === "cheer") {
    D.body.position.y = Math.abs(S(t * 7)) * 0.7; D.body.rotation.z = S(t * 3.5) * 0.15;
  } else if (move === "sleep" || move === "lie") {
    D.body.position.y = -0.85; D.legs.forEach((l) => (l.rotation.x = l.position.z > 0 ? -1.4 : 1.4)); D.neck.rotation.x = 0.5; D.tail.rotation.y = 0;
  } else if (move === "game") {
    D.body.rotation.x = -0.6; D.body.position.set(0, 0.0, -0.4); D.legs[0].rotation.x = -1.2; D.legs[1].rotation.x = -1.2; D.neck.rotation.x = 0.3;
  } else {
    D.body.position.y = S(t * 2) * 0.02; D.neck.rotation.y = S(t * 0.8) * 0.2;
  }
  D.tongue.visible = move !== "sleep";
  return 0;
}

// A goldfish in a round bowl (a classic tiny "guest").
export function makeFishbowl(id = "fish") {
  const root = new THREE.Group(); root.name = id;
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(1.0, 32, 24), new THREE.MeshPhysicalMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0, transmission: 0.0 }));
  bowl.position.y = 1.0; root.add(bowl);
  const water = new THREE.Mesh(new THREE.SphereGeometry(0.95, 32, 24, 0, Math.PI * 2, Math.PI * 0.3, Math.PI * 0.7), new THREE.MeshStandardMaterial({ color: 0x3aa6ff, transparent: true, opacity: 0.45, roughness: 0.1 }));
  water.position.y = 1.0; root.add(water);
  const fish = group(root, 0, 1.0, 0);
  m(new THREE.SphereGeometry(0.28, 16, 12), mat("#ff8c1a", { rough: 0.35 }), 0, 0, 0, fish).scale.set(1.4, 1, 0.8);
  const tail = m(new THREE.ConeGeometry(0.2, 0.35, 4), mat("#ff6a00"), -0.45, 0, 0, fish); tail.rotation.z = Math.PI / 2;
  m(sph(0.05), mat("#1b1320"), 0.25, 0.08, 0.15, fish);
  m(rbox(0.9, 0.1, 0.9, 0.04), mat("#d9d9d9"), 0, 0.02, 0, root);
  return { kind: "fish", id, root, fish, tail, items: {}, look: {}, lastFace: "" };
}
export function poseFish(F, move, t) {
  const S = Math.sin;
  F.fish.position.set(S(t * 1.3) * 0.35, 1.0 + S(t * 2.1) * 0.12, Math.cos(t * 1.3) * 0.25);
  F.fish.rotation.y = -t * 1.3 + Math.PI / 2;
  F.tail.rotation.y = S(t * 12) * 0.5;
  if (move === "dance") { F.fish.position.y = 1.0 + Math.abs(S(t * 6)) * 0.3; F.fish.rotation.z = S(t * 6) * 0.4; }
}
