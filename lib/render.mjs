// Films a plan: the stage page draws each frame in headless Chrome tabs, frames go straight into the encoder.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import puppeteer from "puppeteer-core";
import ffmpegPath from "ffmpeg-static";
import { serve } from "./server.mjs";
import { findBrowser, CHROME_FLAGS } from "./browser.mjs";
import { ROOT, FPS, W, H } from "./paths.mjs";

export async function openStage(plan, { tabs = 1, log = () => {} } = {}) {
  const exe = await findBrowser({ download: true, log });
  const { server, port } = await serve(ROOT, { "/plan.json": JSON.stringify(plan) });
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: [...CHROME_FLAGS, "--use-angle=metal"].filter((f) => process.platform === "darwin" || f !== "--use-angle=metal"), protocolTimeout: 600000 });
  const pages = [];
  for (let k = 0; k < tabs; k++) {
    const p = await browser.newPage();
    await p.setViewport({ width: W, height: H });
    p.on("pageerror", (e) => log("page error: " + e.message));
    p.on("console", (m) => { if (m.type() === "error") log("page console: " + m.text()); });
    await p.goto(`http://127.0.0.1:${port}/stage/index.html`, { waitUntil: "load" });
    await p.waitForFunction("window.__stageReady === true", { timeout: 120000 });
    await p.evaluate((pl) => window.stage.load(pl), plan);
    pages.push(p);
  }
  const close = async () => { await browser.close().catch(() => {}); server.close(); };
  return { pages, close, exe };
}

export async function stills(plan, frames, outDir, { log = console.log } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const { pages, close } = await openStage(plan, { tabs: 1, log });
  const files = [];
  try {
    for (const f of frames) {
      const file = path.join(outDir, `f${String(f).padStart(5, "0")}.jpg`);
      fs.writeFileSync(file, Buffer.from(await pages[0].evaluate((i) => window.stage.snap(i, 0.9), f), "base64"));
      files.push(file);
    }
  } finally { await close(); }
  return files;
}

// The frame relay: every tab takes the next frame number that nobody has taken yet (so a slow tab never holds the
// others up); finished frames wait in a small shelf until it is their turn, and go into ONE encoder in order.
// One continuous H.264 file: no pieces to join, no temp folder.
export async function renderVideo(plan, outMp4, { tabs = 4, log = console.log, quality = 0.9 } = {}) {
  const fps = plan.fps || FPS;
  const total = Math.ceil(plan.duration * fps);
  const enc = spawn(ffmpegPath, ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "pipe:0",
    "-c:v", "libx264", "-preset", "faster", "-crf", "17", "-tune", "animation", "-pix_fmt", "yuv420p", "-movflags", "+faststart", outMp4],
    { stdio: ["pipe", "inherit", "inherit"] });
  const encoded = new Promise((res, rej) => enc.on("close", (c) => (c === 0 ? res() : rej(new Error("encoder stopped (" + c + ")")))));
  const { pages, close } = await openStage(plan, { tabs, log });
  const started = Date.now();
  const shelf = new Map();
  let nextToTake = 0, nextToWrite = 0, flushing = Promise.resolve();
  const flush = () => (flushing = flushing.then(async () => {
    while (shelf.has(nextToWrite)) {
      const jpg = shelf.get(nextToWrite); shelf.delete(nextToWrite); nextToWrite++;
      if (!enc.stdin.write(jpg)) await new Promise((r) => enc.stdin.once("drain", r));
      if (nextToWrite % 300 === 0) log(`  ${nextToWrite}/${total} frames on film (${Math.round(nextToWrite / ((Date.now() - started) / 1000))} per second)`);
    }
  }));
  try {
    await Promise.all(pages.map(async (page) => {
      for (;;) {
        const f = nextToTake++;
        if (f >= total) return;
        while (shelf.size > tabs * 6) await new Promise((r) => setTimeout(r, 4));   // keep the shelf small
        shelf.set(f, Buffer.from(await page.evaluate((i, q) => window.stage.snap(i, q), f, quality), "base64"));
        flush();
      }
    }));
    await flush();
  } finally { await close(); }
  enc.stdin.end();
  await encoded;
  const secs = (Date.now() - started) / 1000;
  log(`  picture: ${total} frames in ${secs.toFixed(1)} s (${(total / secs).toFixed(0)} per second)`);
  return { frames: total, seconds: secs };
}

// The shot check: measure the middle frame of every shot. A shot that comes out (nearly) black, a camera stuck behind
// a wall or inside something, is re-framed as a wide view of its place and measured again. Returns what it fixed.
export async function checkShots(plan, { log = console.log } = {}) {
  const { pages, close } = await openStage(plan, { tabs: 1, log });
  const fixed = [], left = [], unclipped = [], stuck = [], seen = [];
  try {
    const mid = (s) => Math.round(((s.t0 + s.t1) / 2) * (plan.fps || FPS));
    for (let k = 0; k < plan.shots.length; k++) {
      const s = plan.shots[k];
      // physics: nobody stands inside a wall, a fence, furniture or another person
      const moved = await pages[0].evaluate((i) => window.stage.unclip(i), k);
      for (const mv of moved) {
        const A = (s.actors || []).find((x) => x.id === mv.id); if (!A || !mv.fixed) { if (A) stuck.push({ shot: k, at: +s.t0.toFixed(1), who: mv.id }); continue; }
        Object.assign(A, { dx: mv.dx, dz: mv.dz }); if (mv.tdx != null) Object.assign(A, { tdx: mv.tdx, tdz: mv.tdz });
        unclipped.push({ shot: k, at: +s.t0.toFixed(1), who: mv.id });
      }
      // sight lines: no pole or wall between the camera and the subject's face or hands
      const sight = await pages[0].evaluate((i) => window.stage.clearSight(i), k);
      if (sight?.frame) { s.cam.frame = sight.frame; s.cam.side = sight.side; seen.push({ shot: k, at: +s.t0.toFixed(1), fix: "new angle" }); }
      else if (sight?.side) { s.cam.side = sight.side; seen.push({ shot: k, at: +s.t0.toFixed(1), fix: "other side" }); }
      else if (sight?.id) { const A = s.actors.find((x) => x.id === sight.id); Object.assign(A, { dx: sight.dx, dz: sight.dz }); seen.push({ shot: k, at: +s.t0.toFixed(1), fix: "stepped" }); }
      else if (sight?.stuck) stuck.push({ shot: k, at: +s.t0.toFixed(1), who: "view blocked" });
      // framing: the main face on screen and big enough
      const fra = await pages[0].evaluate((i) => window.stage.fixFraming(i), k);
      if (fra?.frame) { s.cam.frame = fra.frame; seen.push({ shot: k, at: +s.t0.toFixed(1), fix: "reframed" }); }
      if (await pages[0].evaluate((f) => window.stage.lum(f), mid(s)) >= 0.045) continue;
      const before = s.cam?.frame;
      s.cam = { frame: "wide", variant: k, move: "push", side: s.cam?.side || 1 };
      await pages[0].evaluate((pl) => window.stage.load(pl), plan);
      const ok = (await pages[0].evaluate((f) => window.stage.lum(f), mid(s))) >= 0.045;
      (ok ? fixed : left).push({ shot: k, at: +s.t0.toFixed(1), was: before });
    }
  } finally { await close(); }
  return { fixed, left, unclipped, stuck, seen };
}

// The inspector over the film: a list of problems for every shot (it changes nothing), the places and their spots,
// and contact sheets, all from one browser. sheets = [{ file, spec: { cells: [{ f, title, sub, bad }], cols, cw, ch } }]
export async function inspectAndSheets(plan, { sheets = null, inspect = true, log = () => {} } = {}) {
  const { pages, close } = await openStage(plan, { tabs: 1, log });
  const found = {};
  let places = {};
  try {
    places = await pages[0].evaluate(() => window.stage.places());
    if (inspect) for (let k = 0; k < plan.shots.length; k++) found[k] = await pages[0].evaluate((i) => window.stage.inspect(i), k);
    const list = typeof sheets === "function" ? sheets(found) : sheets || [];
    for (const s of list) fs.writeFileSync(s.file, Buffer.from(await pages[0].evaluate((sp) => window.stage.sheet(sp), s.spec), "base64"));
  } finally { await close(); }
  return { found, places };
}

export function run(cmd, args, opts = {}) {
  return new Promise((res, rej) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], ...opts });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
    p.on("close", (c) => (c === 0 ? res({ out, err }) : rej(new Error(`${path.basename(cmd)} failed (${c}): ${err.slice(-800)}`))));
  });
}
