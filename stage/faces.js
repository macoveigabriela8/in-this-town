// Cartoon faces drawn on a canvas and stuck on the front of each blocky head.
// One texture per (eye style, expression, talking frame), cached.
import * as THREE from "three";

const cache = new Map();

// Expressions a shot can ask for.
export const EXPRESSIONS = ["neutral", "happy", "laugh", "sad", "shock", "smug", "angry", "sleepy", "determined", "talk", "worried", "proud", "cry"];

export function faceTexture(style = {}, expr = "neutral", mouthOpen = 0) {
  const key = JSON.stringify([style, expr, mouthOpen]);
  if (cache.has(key)) return cache.get(key);
  const S = 512;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  g.clearRect(0, 0, S, S);
  g.lineCap = "round";
  g.lineJoin = "round";
  const ink = "#1b1320";
  const eyes = style.eyes || "oval"; // oval | round | dot | lashes
  const eyeY = 0.42 * S, eyeDX = 0.17 * S;

  // ---- eyebrows ----
  const brow = (side, tilt, lift = 0) => {
    // tilt > 0: inner ends low (angry, determined); tilt < 0: inner ends high (sad, worried)
    const x = S / 2 + side * eyeDX, y = eyeY - 0.13 * S - lift * S;
    const inner = x - side * 0.07 * S, outer = x + side * 0.07 * S;
    g.strokeStyle = style.brow || ink; g.lineWidth = 0.035 * S;
    g.beginPath(); g.moveTo(outer, y - tilt * S); g.lineTo(inner, y + tilt * S); g.stroke();
  };
  const browsFor = {
    neutral: [0, 0], happy: [0, 0.01], laugh: [0, 0.03], sad: [-0.035, 0.01], shock: [0, 0.05], smug: [0.02, 0],
    angry: [0.045, -0.01], sleepy: [0, -0.01], determined: [0.035, -0.01], talk: [0, 0.01], worried: [-0.03, 0.03],
    proud: [0.015, 0.02], cry: [-0.04, 0.02],
  }[expr] || [0, 0];
  if (style.brows !== false) { brow(-1, browsFor[0], browsFor[1]); brow(1, browsFor[0], browsFor[1]); }

  // ---- eyes ----
  const drawEye = (side) => {
    const x = S / 2 + side * eyeDX, y = eyeY;
    if (expr === "laugh" || expr === "happy" && style.eyes === "dot" || expr === "proud") {
      // closed happy arcs
      g.strokeStyle = ink; g.lineWidth = 0.035 * S;
      g.beginPath(); g.arc(x, y + 0.02 * S, 0.055 * S, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
      return;
    }
    if (expr === "sleepy") {
      g.strokeStyle = ink; g.lineWidth = 0.03 * S;
      g.beginPath(); g.moveTo(x - 0.055 * S, y + 0.01 * S); g.lineTo(x + 0.055 * S, y + 0.01 * S); g.stroke();
      return;
    }
    const big = expr === "shock" ? 1.3 : 1;
    if (eyes === "round") {
      g.fillStyle = "#ffffff"; g.strokeStyle = ink; g.lineWidth = 0.018 * S;
      g.beginPath(); g.ellipse(x, y, 0.072 * S * big, 0.085 * S * big, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      const look = style.look || 0;
      g.fillStyle = ink;
      g.beginPath(); g.ellipse(x + look * 0.02 * S, y + 0.01 * S, 0.035 * S, 0.045 * S, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(x + look * 0.02 * S + 0.012 * S, y - 0.008 * S, 0.012 * S, 0, Math.PI * 2); g.fill();
    } else if (eyes === "dot") {
      g.fillStyle = ink;
      g.beginPath(); g.ellipse(x, y, 0.032 * S * big, 0.042 * S * big, 0, 0, Math.PI * 2); g.fill();
    } else {
      // oval (default): tall black ovals with a white shine
      g.fillStyle = ink;
      g.beginPath(); g.ellipse(x, y, 0.045 * S * big, 0.07 * S * big, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#ffffff";
      g.beginPath(); g.ellipse(x + 0.012 * S, y - 0.025 * S, 0.015 * S, 0.02 * S, 0, 0, Math.PI * 2); g.fill();
      if (eyes === "lashes") {
        g.strokeStyle = ink; g.lineWidth = 0.014 * S;
        for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(x + side * 0.035 * S, y - 0.05 * S + k * 0.02 * S); g.lineTo(x + side * 0.07 * S, y - 0.07 * S + k * 0.028 * S); g.stroke(); }
      }
    }
    if (expr === "smug" || expr === "determined" || expr === "angry") {
      // heavy upper lid
      g.fillStyle = style.skin || "#f5c99b";
      g.fillRect(x - 0.09 * S, y - 0.11 * S, 0.18 * S, expr === "smug" ? 0.1 * S : 0.085 * S);
      g.strokeStyle = ink; g.lineWidth = 0.022 * S;
      g.beginPath(); g.moveTo(x - 0.06 * S, y - (expr === "smug" ? 0.01 : 0.025) * S); g.lineTo(x + 0.06 * S, y - (expr === "smug" ? 0.01 : 0.025) * S); g.stroke();
    }
  };
  drawEye(-1); drawEye(1);

  if (expr === "cry" || expr === "sad" && style.tears) {
    g.fillStyle = "#6ec6ff";
    for (const side of [-1, 1]) { g.beginPath(); g.ellipse(S / 2 + side * eyeDX, eyeY + 0.1 * S, 0.018 * S, 0.04 * S, 0, 0, Math.PI * 2); g.fill(); }
  }

  // ---- glasses drawn on the face (style.glasses) ----
  if (style.glasses) {
    g.strokeStyle = "#2b2b2b"; g.lineWidth = 0.026 * S;
    for (const side of [-1, 1]) { g.beginPath(); g.roundRect(S / 2 + side * eyeDX - 0.085 * S, eyeY - 0.075 * S, 0.17 * S, 0.14 * S, 0.03 * S); g.stroke(); }
    g.beginPath(); g.moveTo(S / 2 - 0.08 * S, eyeY - 0.02 * S); g.lineTo(S / 2 + 0.08 * S, eyeY - 0.02 * S); g.stroke();
  }

  // ---- cheeks ----
  if (style.blush || expr === "laugh" || expr === "proud") {
    g.fillStyle = "rgba(255,120,140,0.35)";
    for (const side of [-1, 1]) { g.beginPath(); g.ellipse(S / 2 + side * 0.25 * S, 0.56 * S, 0.05 * S, 0.03 * S, 0, 0, Math.PI * 2); g.fill(); }
  }
  // freckles
  if (style.freckles) {
    g.fillStyle = "rgba(140,80,40,0.6)";
    for (const side of [-1, 1]) for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(S / 2 + side * (0.2 + k * 0.025) * S, 0.53 * S + (k % 2) * 0.015 * S, 0.008 * S, 0, Math.PI * 2); g.fill(); }
  }

  // ---- mustache ----
  if (style.mustache) {
    g.fillStyle = style.hairColor || "#3b2314";
    g.beginPath(); g.ellipse(S / 2 - 0.06 * S, 0.6 * S, 0.07 * S, 0.028 * S, -0.2, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(S / 2 + 0.06 * S, 0.6 * S, 0.07 * S, 0.028 * S, 0.2, 0, Math.PI * 2); g.fill();
  }

  // ---- mouth ----
  const my = 0.66 * S;
  g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 0.03 * S;
  const openMouth = (w, h, tongue = true) => {
    g.fillStyle = "#3a0f1a";
    g.beginPath(); g.ellipse(S / 2, my, w * S, h * S, 0, 0, Math.PI * 2); g.fill();
    if (tongue) { g.fillStyle = "#ff6b81"; g.beginPath(); g.ellipse(S / 2, my + h * S * 0.45, w * S * 0.6, h * S * 0.4, 0, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = ink; g.lineWidth = 0.02 * S;
    g.beginPath(); g.ellipse(S / 2, my, w * S, h * S, 0, 0, Math.PI * 2); g.stroke();
  };
  const dMouth = (w, h) => {
    // a "D" smile: flat top, round bottom, teeth strip
    g.fillStyle = "#3a0f1a";
    g.beginPath(); g.moveTo(S / 2 - w * S, my - 0.02 * S); g.lineTo(S / 2 + w * S, my - 0.02 * S);
    g.ellipse(S / 2, my - 0.02 * S, w * S, h * S, 0, 0, Math.PI); g.closePath(); g.fill();
    g.fillStyle = "#ffffff"; g.fillRect(S / 2 - w * S * 0.85, my - 0.02 * S, w * S * 1.7, h * S * 0.28);
    g.fillStyle = "#ff6b81"; g.beginPath(); g.ellipse(S / 2, my - 0.02 * S + h * S * 0.75, w * S * 0.5, h * S * 0.25, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = ink; g.lineWidth = 0.02 * S;
    g.beginPath(); g.moveTo(S / 2 - w * S, my - 0.02 * S); g.lineTo(S / 2 + w * S, my - 0.02 * S);
    g.ellipse(S / 2, my - 0.02 * S, w * S, h * S, 0, 0, Math.PI); g.closePath(); g.stroke();
  };
  if (mouthOpen > 0 && expr !== "laugh" && expr !== "shock") {
    openMouth(0.055 + 0.02 * mouthOpen, 0.025 + 0.04 * mouthOpen);
  } else switch (expr) {
    case "happy": case "proud": dMouth(0.11, 0.09); break;
    case "laugh": dMouth(0.13, 0.13); break;
    case "shock": openMouth(0.055, 0.075, false); break;
    case "sad": case "cry": g.beginPath(); g.arc(S / 2, my + 0.06 * S, 0.075 * S, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); break;
    case "worried": g.beginPath(); g.moveTo(S / 2 - 0.07 * S, my + 0.01 * S); g.quadraticCurveTo(S / 2 - 0.035 * S, my - 0.02 * S, S / 2, my + 0.01 * S); g.quadraticCurveTo(S / 2 + 0.035 * S, my + 0.04 * S, S / 2 + 0.07 * S, my + 0.01 * S); g.stroke(); break;
    case "smug": g.beginPath(); g.moveTo(S / 2 - 0.06 * S, my + 0.01 * S); g.quadraticCurveTo(S / 2 + 0.02 * S, my + 0.035 * S, S / 2 + 0.085 * S, my - 0.025 * S); g.stroke(); break;
    case "angry": g.beginPath(); g.arc(S / 2, my + 0.05 * S, 0.06 * S, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); break;
    case "sleepy": g.beginPath(); g.ellipse(S / 2, my, 0.025 * S, 0.02 * S, 0, 0, Math.PI * 2); g.stroke(); break;
    case "determined": g.beginPath(); g.moveTo(S / 2 - 0.06 * S, my); g.lineTo(S / 2 + 0.06 * S, my - 0.005 * S); g.stroke(); break;
    case "talk": openMouth(0.06, 0.04); break;
    default: g.beginPath(); g.arc(S / 2, my - 0.05 * S, 0.08 * S, Math.PI * 0.2, Math.PI * 0.8); g.stroke();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  cache.set(key, t);
  return t;
}
