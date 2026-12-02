#!/usr/bin/env node
// in-this-town: one sentence → a finished "In this town, everybody X except me" short (1080x1920, 30 fps).
//   node town.mjs setup                 install everything once (Node packages, the free voice, a browser if needed)
//   node town.mjs check  story.json     the 12-check story gate (must pass 11 before drawing)
//   node town.mjs shots  story.json     the draft shot list (shots.json) + numbered preview sheets, with flags
//   node town.mjs look   story.json 4 9  fresh flags + 4 moments of each chosen shot (after editing shots.json)
//   node town.mjs make   story.json     films shots.json as written: voice → music → picture → MP4 + final sheets
//   node town.mjs demo                  makes the built-in example story (proves the install works)
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT } from "./lib/paths.mjs";

// options work in both forms: --out=folder and --out folder (agents write either)
const [, , cmd, ...argv] = process.argv;
const VALUE_FLAGS = new Set(["out", "tabs"]);
const flags = {}, positional = [];
for (let i = 0; i < argv.length; i++) {
  const x = argv[i];
  if (!x.startsWith("--")) { positional.push(x); continue; }
  const [k, v] = x.replace(/^--/, "").split("=");
  if (v !== undefined) flags[k] = v;
  else if (VALUE_FLAGS.has(k) && argv[i + 1] && !argv[i + 1].startsWith("--")) flags[k] = argv[++i];
  else flags[k] = true;
}
const arg = positional[0];
const log = (...a) => console.log(...a);
const t00 = Date.now();
const since = () => `${((Date.now() - t00) / 1000).toFixed(0)} s`;

function need(file) {
  if (!file || !fs.existsSync(file)) { console.error(`Story file not found: ${file || "(none given)"}\nWrite a story.json first (see recipe/STORY.md), then: node town.mjs make story.json`); process.exit(1); }
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { console.error(`story.json is not valid JSON: ${e.message}`); process.exit(1); }
}
function slug(s) { return String(s || "story").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "story"; }
function depsReady() { return fs.existsSync(path.join(ROOT, "node_modules", "three")) && fs.existsSync(path.join(ROOT, "node_modules", "kokoro-js")); }

async function setup() {
  log("in-this-town setup");
  const major = parseInt(process.versions.node.split(".")[0], 10);
  if (major < 18) { log(`✗ Node ${process.versions.node} is too old: install Node 20 or newer from nodejs.org, then run setup again.`); process.exit(1); }
  log(`✓ Node ${process.versions.node}`);
  if (!depsReady()) {
    log("… installing packages (one time, ~1 min)");
    // use the npm that came with THIS Node (works with the installer's private Node too), else the one on PATH
    const nodeDir = path.dirname(process.execPath);
    const cli = [path.join(nodeDir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"), path.join(nodeDir, "node_modules", "npm", "bin", "npm-cli.js")].find((f) => fs.existsSync(f));
    const env = { ...process.env, PATH: nodeDir + path.delimiter + (process.env.PATH || "") };
    const npmArgs = ["install", "--no-audit", "--no-fund", "--loglevel=error"];
    const r = cli ? spawnSync(process.execPath, [cli, ...npmArgs], { cwd: ROOT, stdio: "inherit", env })
      : spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", npmArgs, { cwd: ROOT, stdio: "inherit", env, shell: process.platform === "win32" });
    if (r.status !== 0) { log("✗ npm install failed: check your internet connection and run setup again."); process.exit(1); }
  }
  log("✓ packages");
  const { findBrowser } = await import("./lib/browser.mjs");
  const exe = await findBrowser({ download: true, log });
  log(`✓ browser: ${exe}`);
  const ffmpeg = (await import("ffmpeg-static")).default;
  log(`✓ ffmpeg (built in): ${fs.existsSync(ffmpeg) ? "ok" : "missing"}`);
  const { speak } = await import("./lib/voice.mjs");
  const tmp = path.join(ROOT, ".cache"); fs.mkdirSync(tmp, { recursive: true });
  await speak([{ say: "Lights on. Cameras ready. Let's film the town!", voice: "boy" }], path.join(tmp, "hello.wav"), { log });
  log("✓ free voice");
  log(`ALL SET (${since()}). Next: write a story.json, then run the skill's make command on it (see SKILL.md).`);
}

async function check(file, quiet = false) {
  const story = need(file);
  const { checkStory, printGate } = await import("./lib/gate.mjs");
  const r = checkStory(story);
  if (!quiet) printGate(r, log);
  return { story, gate: r };
}

const SOUND_WORDS = "swish swoosh whoosh thump thud bonk bank boom bang pop splash crack smack wham pow clang ding buzz zoom slam boing kick tap clack whack snap".split(" ");
const norm = (w) => String(w).toLowerCase().replace(/[^a-z]/g, "");
let soundWords = new Set(SOUND_WORDS);
// THE DELIVERY MAP (the voice SOP): every beat has a feeling, and the voice follows it in every story. The free voice
// has no emotion switch, so a feeling is made of pace, pitch, loudness and pauses: fast and bright when it is exciting,
// slow and low when it is serious, a breath before a reveal, quiet when the crowd goes silent. Names, numbers and the
// nickname are leaned on (a little louder). No two lines sit on exactly the same pitch, so it never drones.
const FEEL = {
  hook:     { speed: 1.04, pitch: 1.03, gain: 1.1 },
  rule:     { speed: 1.06 },
  example:  { speed: 1.08, pitch: 1.02 },
  plant:    { speed: 0.97, pitch: 0.98 },
  reveal:   { speed: 0.92, gain: 1.1, before: 0.35 },
  cast:     { speed: 1.06, pitch: 1.01 },
  nickname: { speed: 0.97, pitch: 0.97, before: 0.15 },
  alone:    { speed: 0.95, pitch: 0.98 },
  habit:    { speed: 0.97 },
  catch:    { gain: 1.1 },
  montage:  { speed: 1.1, pitch: 1.02 },
  event:    { speed: 1.06, pitch: 1.04, gain: 1.1 },
  laugh:    { speed: 1.0, pitch: 0.97 },
  crisis:   { speed: 1.03, pitch: 0.97, gain: 1.05 },
  turn:     { speed: 0.92, before: 0.35 },
  win:      { speed: 1.1, pitch: 1.06, gain: 1.2 },
  silence:  { speed: 0.88, pitch: 0.96, gain: 0.7, before: 0.2 },
  line:     { speed: 0.95 },
  answer:   { speed: 0.93, gain: 1.1, before: 0.25 },
  flip:     { speed: 1.08, pitch: 1.04, gain: 1.1 },
  twist:    { speed: 0.98, pitch: 1.03, before: 0.45 },
  outro:    { speed: 1.08, pitch: 1.02 },
};
function feelFor(l, i) {
  const f = { speed: 1, pitch: 1, gain: 1, before: 0, ...(FEEL[l.beat] || {}) };
  const say = String(l.say).trim();
  if (/!$/.test(say)) { f.gain *= 1.08; f.pitch *= 1.02; }               // an exclamation is said brighter
  if (/\?$/.test(say)) f.speed *= 0.98;                                    // a question gets a beat more room
  f.pitch *= 1 + (((i * 7919) % 7) - 3) * 0.006;                             // never two lines on the same note
  return f;
}
function voiceLines(story) {
  soundWords = new Set(SOUND_WORDS);   // only true sound words: a repeated spoken line is just words
  const { buildCast } = awaitImport.timeline;
  const cast = buildCast(story);
  const { voiceForRole } = awaitImport.voice;
  const heroVoice = cast[0].voice;
  // words the voice leans on: everyone's names, the nickname, the event, and every number
  const lean = new Set([...cast.flatMap((c) => String(c.name || "").split(/\s+/)), ...String(story.hero?.nickname || "").split(/\s+/), ...String(story.event || "").split(/\s+/)]
    .map(norm).filter((w) => w.length > 2 && !["the", "and", "grandma", "grandpa", "mayor"].includes(w)));
  const lines = story.lines.map((l, i) => {
    const next = story.lines[i + 1];
    let voice = heroVoice;
    if (l.who) {
      const c = cast.find((x) => !x.isHero && (String(x.name).toLowerCase().includes(String(l.who).toLowerCase()) || x.id === String(l.who).toLowerCase()));
      if (c) voice = c.voice || voiceForRole(c.role, "");
    }
    let gap = 0.1;
    if (next && next.beat !== l.beat) gap = 0.26;
    if (l.beat === "silence" || next?.beat === "silence") gap = 0.6;
    if (l.beat === "catch") gap = 0.2;
    if (!next) gap = 0.3;
    // sound words («Swish, swish.» at the start of a line) are not voiced: the real sound plays with a gold stamp.
    // (her ear, tests 1-2: a synthetic voice saying sound words sounds bad, read or chanted; the recipe now avoids them)
    const toks = String(l.say).split(/\s+/).filter(Boolean);
    let soundLead = 0;
    {
      // a word counts as a sound only when it is cut off like one («Bank.» «Swish,»), so «Bank robbers…» is still read
      const isSound = (i) => soundWords.has(norm(toks[i])) && (/[.,!]$/.test(toks[i]) || (toks[i + 1] && soundWords.has(norm(toks[i + 1]))));
      while (soundLead < toks.length && isSound(soundLead)) soundLead++;
    }
    return { say: l.say, voice, gapAfter: gap, soundLead, feel: feelFor(l, i), lean };
  });
  return lines;
}
const awaitImport = {};

// ------------------------------------------------------------------ the shot list (the AI director's file)
// prepare: story gate → voice (cached) → the code's draft of every shot
async function prepare(file, { force = false } = {}) {
  if (!depsReady()) { log("Packages missing: running setup first."); await setup(); }
  const { story, gate } = await check(file, true);
  if (!gate.pass && !force && !flags.force) { const { printGate } = await import("./lib/gate.mjs"); printGate(gate, log); log("\nThe story did not pass the gate. Rewrite the lines named above, save story.json, run it again."); process.exit(2); }
  awaitImport.timeline = await import("./lib/timeline.mjs");
  awaitImport.voice = await import("./lib/voice.mjs");
  const outDir = path.resolve(flags.out || path.join(process.cwd(), "town-videos", slug(story.title || story.rule)));
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "story.json"), JSON.stringify(story, null, 2));
  const voiceWav = path.join(outDir, "voice.wav");
  const voice = await awaitImport.voice.speak(voiceLines(story), voiceWav, { log: () => {} });
  const { plan, sound, report } = awaitImport.timeline.buildPlan(story, voice, { seed: (story.seed || 7) });
  return { story, gate, voice, voiceWav, plan, sound, report, outDir };
}

const SHOT_HELP = "The shot list. t0/t1 come from the voice (keep them). Edit only shots that fail the 2-second test or have flags; flags are rewritten by every look. Fields and fixes: SKILL_DIR/recipe/SHOTS.md";
const kinds = (fl) => [...new Set(fl.map((f) => f.split(":")[0].toUpperCase()))].join(" ");

// the director's file + the flags of every shot (the inspector's findings + the story checks)
async function flagShots(ctx, doc, sheets) {
  const SH = await import("./lib/shots.mjs");
  const { inspectAndSheets } = await import("./lib/render.mjs");
  const plan = { ...ctx.plan, shots: doc.shots.map(SH.bare) };
  addExtras(plan);
  const res = await inspectAndSheets(plan, { sheets: sheets ? (found) => { stamp(doc, found, SH); return sheets(doc, plan); } : null });
  stamp(doc, res.found, SH);
  return { plan, places: res.places };
}
function stamp(doc, found, SH) {
  const sf = SH.storyFlags(doc.shots, ctxStory);
  const cf = SH.compFlags(doc.shots, found);
  doc.shots.forEach((s, k) => { s.flags = [...SH.inspectorFlags(found[k]?.issues), ...sf[k], ...cf[k]]; });
}
let ctxStory = null;
function addExtras(plan) {
  for (const s of plan.shots) for (const a of s.actors || []) if (!plan.cast.some((c) => c.id === a.id) && String(a.id).startsWith("x_")) {
    const role = String(a.id).slice(2); plan.cast.push({ id: a.id, kind: role === "dog" ? "dog" : role === "fish" ? "fish" : "person", role, name: role });
  }
}
const midF = (s, fps, u = 0.5) => Math.min(Math.round((s.t0 + (s.t1 - s.t0) * u) * fps), Math.ceil(s.t1 * fps) - 1);
// block sheets: 18 shots each (6 x 3), the middle of every shot, numbered, red when flagged
function blockSheets(doc, plan, dir, name) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (f.startsWith(name + "-")) fs.rmSync(path.join(dir, f));
  const out = [];
  for (let b = 0; b * 18 < doc.shots.length; b++) {
    const part = doc.shots.slice(b * 18, b * 18 + 18);
    out.push({ file: path.join(dir, `${name}-${b + 1}.jpg`), first: b * 18 + 1, last: b * 18 + part.length,
      spec: { cols: 6, cw: 256, ch: 455, cells: part.map((s) => ({ f: midF(s, plan.fps), title: `#${s.n}  ${s.t0.toFixed(1)}s ${s.beat}`, sub: s.flags.length ? kinds(s.flags) : s.say, bad: s.flags.length > 0 })) } });
  }
  return out;
}
// close look: 4 moments of each chosen shot in a row, 3 shots per sheet
function lookSheets(doc, plan, dir, nums) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (f.startsWith("look-")) fs.rmSync(path.join(dir, f));
  const out = [];
  for (let b = 0; b * 3 < nums.length; b++) {
    const cells = [];
    for (const n of nums.slice(b * 3, b * 3 + 3)) {
      const s = doc.shots[n - 1];
      [0.1, 0.37, 0.63, 0.9].forEach((u, j) => cells.push({ f: midF(s, plan.fps, u), title: j ? `#${s.n}  +${((s.t1 - s.t0) * u).toFixed(1)}s` : `#${s.n}  ${s.t0.toFixed(1)}s ${s.beat}`, sub: j ? "" : s.flags.length ? kinds(s.flags) : s.say, bad: s.flags.length > 0 }));
    }
    out.push({ file: path.join(dir, `look-${b + 1}.jpg`), nums: nums.slice(b * 3, b * 3 + 3), spec: { cols: 4, cw: 300, ch: 533, cells } });
  }
  return out;
}
function printFlags(doc, only = null) {
  const bad = doc.shots.filter((s) => s.flags.length && (!only || only.includes(s.n)));
  if (!bad.length) { log("  no flags"); return; }
  for (const s of bad) log(`  #${s.n} (${s.t0.toFixed(1)} s, «${s.say}»): ${s.flags.join("; ")}`);
}
// a new voice (or voice settings) changes how long each line lasts: every shot keeps its place inside its line, and the
// shot list is stretched to the new timing (cuts stay on the same words, the film ends with the voice)
function retime(doc, ctx) {
  const span = {};
  for (const s of doc.shots) { const o = span[s.line] || (span[s.line] = { a: s.t0, b: s.t1 }); o.a = Math.min(o.a, s.t0); o.b = Math.max(o.b, s.t1); }
  for (const s of doc.shots) {
    const o = span[s.line], L = ctx.voice.lines[s.line]; if (!o || !L) continue;
    const f = (t) => L.t0 + ((t - o.a) / Math.max(0.01, o.b - o.a)) * (L.t1 - L.t0);
    s.t0 = +f(s.t0).toFixed(3); s.t1 = +f(s.t1).toFixed(3);
  }
  doc.shots[0].t0 = 0;
  for (let i = 1; i < doc.shots.length; i++) doc.shots[i].t0 = doc.shots[i - 1].t1;
  doc.shots[doc.shots.length - 1].t1 = +ctx.plan.duration.toFixed(3);
  doc.duration = +ctx.plan.duration.toFixed(3);
}
// read + check the director's edited file
async function loadShots(ctx) {
  const SH = await import("./lib/shots.mjs");
  const file = SH.shotsPath(ctx.outDir);
  if (!fs.existsSync(file)) return null;
  const doc = SH.readShots(file);
  if (doc.error) { log("✗ " + doc.error); process.exit(3); }
  if (doc.story !== SH.storyKey(ctx.story)) return { stale: true, file };
  const errs = SH.validate(doc, { places: doc.places, castIds: ctx.plan.cast.map((c) => c.id), pieceNames: (ctx.plan.pieces || []).map((p) => p.name) });
  if (errs.length) { log(`✗ shots.json has ${errs.length} problem(s), fix them and run again:`); errs.slice(0, 25).forEach((e) => log("  - " + e)); process.exit(3); }
  doc.shots.forEach((s, k) => (s.n = k + 1));
  retime(doc, ctx);
  return { doc, file };
}

// TOWN shots story.json: the draft shot list + numbered preview sheets (if the list exists and the story is the same,
// the director's edits are kept and only the flags and sheets are made fresh; --fresh drafts it again)
async function shotsCmd(file) {
  const t0 = Date.now();
  const ctx = await prepare(file); ctxStory = ctx.story;
  const SH = await import("./lib/shots.mjs");
  const sheetDir = path.join(ctx.outDir, "sheets");
  let loaded = flags.fresh ? null : await loadShots(ctx), doc;
  if (loaded?.stale) { fs.renameSync(loaded.file, loaded.file.replace(/\.json$/, ".old.json")); log("story.json changed since the shot list was drafted: the old list is saved as shots.old.json, drafting a new one."); loaded = null; }
  if (loaded) doc = loaded.doc;
  else {
    // the code's draft: the automatic checks may still move people and re-frame here (nobody has edited it yet)
    const { checkShots } = await import("./lib/render.mjs");
    const chk = await checkShots(ctx.plan, { log: () => {} });
    const { places } = await (await import("./lib/render.mjs")).inspectAndSheets(ctx.plan, { inspect: false });
    doc = { about: SHOT_HELP, story: SH.storyKey(ctx.story), duration: +ctx.plan.duration.toFixed(3), fps: ctx.plan.fps,
      cast: Object.fromEntries(ctx.plan.cast.map((c) => [c.id, `${c.name} (${c.role})`])), pieces: (ctx.plan.pieces || []).map((p) => `${p.name} (${p.use})`),
      places, shots: ctx.plan.shots.map((s, k) => ({ n: k + 1, say: SH.sayOf(s, ctx.voice), ...s })) };
    fs.writeFileSync(SH.draftPath(ctx.outDir), JSON.stringify(doc.shots.map(SH.bare)));
    log(`draft: ${doc.shots.length} shots (auto checks moved ${chk.unclipped.length} people, re-angled ${chk.seen.length + chk.fixed.length} shots)`);
  }
  let made = [];
  await flagShots(ctx, doc, (d, plan) => (made = blockSheets(d, plan, sheetDir, "block")));
  SH.writeShots(SH.shotsPath(ctx.outDir), doc);
  const nBad = doc.shots.filter((s) => s.flags.length).length;
  log(`\nSHOT LIST: ${SH.shotsPath(ctx.outDir)}  (${doc.shots.length} shots, ${doc.duration} s, ${nBad} flagged, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  log("Preview sheets (18 shots each, the middle of every shot, numbered; red = the checks found something):");
  for (const m of made) { const fl = doc.shots.slice(m.first - 1, m.last).filter((s) => s.flags.length).map((s) => s.n); log(`  ${m.file}   shots ${m.first}-${m.last}${fl.length ? `   flagged: ${fl.join(", ")}` : ""}`); }
  log("Flags:"); printFlags(doc);
  log("\nNext (SKILL.md): open each sheet, fix the failing shots in shots.json, then: look story.json <their numbers>");
}

// TOWN look story.json 4 9 12: fresh flags for every shot + 4 moments of each chosen shot (default: the edited and flagged ones)
async function lookCmd(file, nums) {
  const t0 = Date.now();
  const ctx = await prepare(file); ctxStory = ctx.story;
  const SH = await import("./lib/shots.mjs");
  const loaded = await loadShots(ctx);
  if (!loaded) { log("No shots.json yet: run shots story.json first."); process.exit(3); }
  if (loaded.stale) { log("story.json changed since the shot list was drafted: run shots story.json again (it saves the old list as shots.old.json)."); process.exit(3); }
  const { doc } = loaded;
  let draft = []; try { draft = JSON.parse(fs.readFileSync(SH.draftPath(ctx.outDir), "utf8")); } catch {}
  let chosen = nums.map(Number).filter((n) => n >= 1 && n <= doc.shots.length);
  let made = [];
  await flagShots(ctx, doc, (d, plan) => {
    if (!chosen.length) chosen = d.shots.filter((s, k) => s.flags.length || !draft[k] || !SH.sameShot(s, draft[k])).map((s) => s.n);
    const more = chosen.length > 12 ? chosen.slice(12) : [];
    if (more.length) { log(`(showing 12 of ${chosen.length}; next: look story.json ${more.join(" ")})`); chosen = chosen.slice(0, 12); }
    return (made = lookSheets(d, plan, path.join(ctx.outDir, "sheets"), chosen));
  });
  SH.writeShots(SH.shotsPath(ctx.outDir), doc);
  log(`LOOK (${((Date.now() - t0) / 1000).toFixed(0)} s): 4 moments of each shot, left to right`);
  for (const m of made) log(`  ${m.file}   shots ${m.nums.join(", ")}`);
  log("Flags now:"); printFlags(doc, chosen);
  const others = doc.shots.filter((s) => s.flags.length && !chosen.includes(s.n)).map((s) => s.n);
  if (others.length) log(`Other flagged shots: ${others.join(", ")}`);
}

async function make(file) {
  const ctx = await prepare(file); ctxStory = ctx.story;
  const { story, gate, voice, voiceWav, outDir } = ctx;
  const SH = await import("./lib/shots.mjs");
  const { renderVideo, run } = await import("./lib/render.mjs");
  const ffmpeg = (await import("ffmpeg-static")).default;
  log(`1/5 voice  (${since()})  ${voice.lines.length} lines, ${voice.duration.toFixed(1)} s`);
  log(`2/5 shots  (${since()})`);
  let loaded = await loadShots(ctx);
  if (loaded?.stale) { log("story.json changed since the shot list was drafted: run shots story.json again (your old list is kept as shots.old.json), look, fix, then make."); process.exit(3); }
  if (!loaded) { log("  no shots.json: drafting one (the director's look-and-fix steps are skipped)"); await shotsCmd(file); loaded = await loadShots(ctx); }
  const { doc } = loaded;
  const { plan } = await flagShots(ctx, doc, null);
  SH.writeShots(SH.shotsPath(outDir), doc);
  const { addWhooshes } = awaitImport.timeline;
  const sound = { ...ctx.sound, events: addWhooshes(plan.shots, ctx.sound.events) };
  const report = { ...ctx.report, shots: plan.shots.length, sets: [...new Set(plan.shots.map((s) => s.set))] };
  const left = doc.shots.filter((s) => s.flags.length);
  log(`  filming shots.json as written: ${plan.shots.length} shots${left.length ? `, ${left.length} still flagged (${left.map((s) => s.n).join(", ")})` : ", no flags"}`);
  fs.writeFileSync(path.join(outDir, "plan.json"), JSON.stringify({ plan, sound, report }, null, 1));
  log(`3/5 music + sound effects  (${since()})`);
  const mixWav = path.join(outDir, "mix.wav");
  let audioOk = false;
  try {
    const snd = await import("./lib/sound.mjs");
    const bedWav = path.join(outDir, "bed.wav");
    await snd.makeBed({ duration: plan.duration, sections: sound.sections, events: sound.events, seed: story.seed || 7, outWav: bedWav });
    const spans = voice.lines.map((l) => ({ t0: l.t0, t1: l.t1 }));
    const m = await snd.mixFinal({ voiceWav, bedWav, outWav: mixWav, voiceSpans: spans });
    log(`  mix: ${m?.lufs ?? "?"} LUFS, true peak ${m?.truePeak ?? "?"} dB`);
    audioOk = true;
  } catch (e) {
    log(`  (music skipped: ${e.message.split("\n")[0]}) voice only`);
    await run(ffmpeg, ["-y", "-loglevel", "error", "-i", voiceWav, "-af", "loudnorm=I=-14:TP=-1:LRA=11", "-ar", "48000", "-ac", "2", mixWav]);
  }
  log(`4/5 picture  (${since()})`);
  const silent = path.join(outDir, "picture.mp4");
  await renderVideo(plan, silent, { tabs: Number(flags.tabs || 4), log });
  log(`5/5 final file + final sheets  (${since()})`);
  const final = path.join(outDir, `${slug(story.title || story.rule)}.mp4`);
  await run(ffmpeg, ["-y", "-loglevel", "error", "-i", silent, "-i", mixWav, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", final]);
  fs.rmSync(silent, { force: true });
  // the working sound files are inside the MP4 now: remove them (about 60 MB per video); the voice stays for a re-mix check
  for (const f of ["bed.wav", "bed.music.wav", "bed.sfx.wav", "mix.wav"]) fs.rmSync(path.join(outDir, f), { force: true });
  const { inspectAndSheets } = await import("./lib/render.mjs");
  const finals = blockSheets(doc, plan, path.join(outDir, "sheets"), "final");
  await inspectAndSheets(plan, { inspect: false, sheets: finals });
  const qa = { video: final, sheets: finals.map((f) => f.file), story: { score: gate.score, words: gate.words, failed: gate.checks.filter((c) => !c.ok).map((c) => c.name) }, ...report, flagged: left.map((s) => ({ n: s.n, at: s.t0, flags: s.flags })), audio: audioOk ? "voice + music + sfx" : "voice only", minutes: +((Date.now() - t00) / 60000).toFixed(1) };
  fs.writeFileSync(path.join(outDir, "qa.json"), JSON.stringify(qa, null, 2));
  log(`\nDONE in ${since()}: ${final}\n${report.shots} shots, median ${report.medianShot} s, ${report.wordsPerMin} words/min, ${report.seconds} s`);
  log(`Final sheets (the 2-second test on every shot, SKILL.md):\n${finals.map((f) => "  " + f.file).join("\n")}`);
  if (left.length) { log("Still flagged:"); printFlags(doc); }
}

// The pieces the story designed, filmed from two angles each on one sheet, so the writer can see them before the video.
async function previewPieces(file) {
  if (!depsReady()) await setup();
  const story = need(file);
  const list = (story.pieces || []).filter((p) => p?.name && Array.isArray(p.parts));
  if (!list.length) { log("This story has no pieces."); return; }
  const { stills, run } = await import("./lib/render.mjs");
  const ffmpeg = (await import("ffmpeg-static")).default;
  const outDir = path.resolve(flags.out || path.join(process.cwd(), "town-videos", "pieces"));
  fs.mkdirSync(outDir, { recursive: true });
  const shots = [];
  list.forEach((p, k) => [0, 1].forEach((v) => { const t0 = shots.length * 1.5;
    shots.push({ t0, t1: t0 + 1.5, beat: "example", line: 0, set: "square", mood: "day", pieces: [{ name: p.name, mode: "big", spot: "center" }], cam: { frame: "piece", variant: v * 2.4 } }); }));
  const plan = { fps: 30, duration: shots.length * 1.5, seed: 7, story: {}, cast: [], shots, captions: [], crowdSize: 0, pieces: list };
  const frames = shots.map((sh) => Math.round(((sh.t0 + sh.t1) / 2) * 30));
  const dir = path.join(outDir, "views");
  fs.rmSync(dir, { recursive: true, force: true });
  await stills(plan, frames, dir, { log: () => {} });
  const sheet = path.join(outDir, "pieces.jpg");
  await run(ffmpeg, ["-y", "-loglevel", "error", "-pattern_type", "glob", "-i", path.join(dir, "f*.jpg"), "-vf", `scale=360:640,tile=${Math.min(4, shots.length)}x${Math.ceil(shots.length / 4)}:padding=6:color=black`, "-frames:v", "1", sheet]);
  log(`Pieces: ${list.map((p) => p.name).join(", ")} → ${sheet}\nLook at each one: does it read as the thing in two seconds? Fix its parts and run pieces again.`);
}

const help = `in-this-town: make "In this town, everybody X except me" shorts.
  node town.mjs setup               one-time install
  node town.mjs check story.json    the story gate (13 checks)
  node town.mjs pieces story.json  the story's own pieces, two views each
  node town.mjs shots story.json    the shot list (shots.json) + numbered preview sheets with flags
  node town.mjs look  story.json 4 9   fresh flags + 4 moments of shots 4 and 9 (after you edit them)
  node town.mjs make  story.json    films shots.json as written → the finished video + final sheets
  node town.mjs demo                the built-in example (tests the install)`;

try {
  if (cmd === "setup") await setup();
  else if (cmd === "check") { const { gate } = await check(arg); process.exit(gate.pass ? 0 : 2); }
  else if (cmd === "shots" || cmd === "sheet") await shotsCmd(arg);
  else if (cmd === "look") await lookCmd(arg, positional.slice(1));
  else if (cmd === "make") await make(arg);
  else if (cmd === "pieces") await previewPieces(arg);
  else if (cmd === "demo") { flags.out = flags.out || path.join(process.cwd(), "town-videos", "demo"); await make(path.join(ROOT, "recipe", "examples", "gamers.json")); }
  else log(help);
} catch (e) {
  console.error(`\n✗ ${e.message}`);
  if (process.env.TOWN_DEBUG) console.error(e.stack);
  process.exit(1);
}
