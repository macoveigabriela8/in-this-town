// The shot list (shots.json): the film's plan as a small data file the AI director can read and edit.
// The code drafts it in seconds from the story; the AI looks at the numbered preview sheets, changes only the shots
// that fail (data, never 3D code), looks again, and `make` films it exactly as written. The automatic checks only
// report (flags); they never change a shot the director wrote.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const FRAMES = ["wide", "medium", "close", "extreme", "low", "full", "group", "ots", "crowd", "behind", "insert", "top", "piece"];
export const MOVES = "idle stand walk sneak run jog dance dancepractice cheer clap laugh pointlaugh point shrug talk sit sleep snore lie phone game eat wave jump facepalm cry shock proud think bow watch hold carry push dribble shoot kick juggle guitar sing read write stir punch pushup lift jumprope paint".split(" ");
export const FACES = "neutral happy laugh sad shock smug angry sleepy determined talk worried proud cry".split(" ");
export const ITEMS = "basketball soccerball phone controller guitar mic book pizza cake balloon trophy spatula pan candy popcorn drink dumbbell brush racket flashlight bat sign letter chesspiece".split(" ");
export const WEARS = "crown headband headset helmet medal nightcap partyhat sleepmask".split(" ");
export const FX = "confetti zzz notes sparkle hearts sweat rain snow bugs glow".split(" ");
export const MOODS = ["night", "day", "dusk", "sunset", "dawn", "indoor"];
export const CAM_MOVES = ["push", "pull", "drift", "orbit", "rise", "drop", "pan", "crash", "shake", "none"];
export const PIECE_MODES = ["beside", "head", "hand", "big"];
// roles anyone can add to a shot as "x_<role>" even if the draft never used them
export const EXTRA_ROLES = ["grandma", "grandpa", "mom", "dad", "sister", "brother", "mayor", "teacher", "mailman", "coach", "baby", "chef", "doctor", "police", "neighbor", "shopkeeper", "dog", "fish"];
const OUTDOOR = { street: "night", yard: "night", practice: "night", square: "night" };

// what makes a shot list belong to a story: if any of this changes, the voice and the timing change, so the list is redrafted
export function storyKey(story) {
  const s = JSON.stringify({ l: (story.lines || []).map((l) => [l.beat, l.say, l.who || ""]), h: story.hero, c: story.cast, d: story.town_does, e: story.event, p: (story.pieces || []).map((p) => [p.name, p.use]) });
  return crypto.createHash("sha1").update(s).digest("hex").slice(0, 12);
}

const READ_ONLY = ["n", "say", "about", "flags"];
export function bare(shot) { const o = { ...shot }; for (const k of READ_ONLY) delete o[k]; return o; }
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((q) => [q, x[q]])) : x));
export const sameShot = (a, b) => canon(bare(a)) === canon(bare(b));

// one shot per line, the keys a director reads first at the front
const ORDER = ["n", "t0", "t1", "beat", "say", "flags", "about", "set", "mood", "cam", "actors", "crowd", "pieces", "fx", "ball", "score", "dress", "flash", "fadeOut"];
function oneLine(shot) {
  const o = {};
  for (const k of ORDER) if (shot[k] !== undefined && shot[k] !== null && !(Array.isArray(shot[k]) && !shot[k].length && k !== "flags")) o[k] = shot[k];
  for (const k of Object.keys(shot)) if (!(k in o) && shot[k] !== undefined && shot[k] !== null) o[k] = shot[k];
  return JSON.stringify(o, (k, v) => (typeof v === "number" ? +v.toFixed(3) : v));
}
export function writeShots(file, doc) {
  const head = { ...doc }; delete head.shots;
  const top = JSON.stringify(head, null, 1).replace(/\n}$/, "");
  fs.writeFileSync(file, `${top},\n "shots": [\n${doc.shots.map(oneLine).join(",\n")}\n ]\n}\n`);
}

// the words said during each shot, and the line they belong to
export function sayOf(shot, voice) {
  const L = voice.lines[shot.line]; if (!L) return "";
  return L.words.filter((w) => w.t0 >= shot.t0 - 0.02 && w.t0 < shot.t1 - 0.02).map((w) => w.word).join(" ") || L.words.map((w) => w.word).join(" ");
}

// Story-level flags: the line names someone or something that is not on screen, the weather the line says is missing,
// day/night slips, jump cuts (the same picture twice in a row) and set-ups used too often.
export function storyFlags(shots, story) {
  const flags = shots.map(() => []);
  const byLine = {};
  shots.forEach((s, i) => (byLine[s.line] = byLine[s.line] || []).push(i));
  for (const [li, idx] of Object.entries(byLine)) {
    const ab = shots[idx[0]].about || {};
    const shown = new Set(idx.flatMap((i) => (shots[i].actors || []).map((a) => a.id)));
    const crowdShown = idx.some((i) => shots[i].crowd && (shots[i].crowd.n ?? 1) > 0);
    const miss = (ab.who || []).filter((id) => !shown.has(id));
    if ((ab.who || []).length && miss.length === ab.who.length) flags[idx[0]].push(`missing: the line names ${miss.join(", ")}, not on screen in any shot of this line`);
    if (ab.me && !(ab.who || []).length && !shown.has("hero") && !(ab.crowd && crowdShown)) flags[idx[0]].push("missing: the line is about me (the hero), who is not on screen");
    for (const name of ab.things || []) {
      const has = idx.some((i) => (shots[i].pieces || []).some((p) => p.name === name));
      if (!has) flags[idx[0]].push(`missing: the line says «${name}», but no ${name} is in the shot (add it in "pieces")`);
    }
    for (const w of ab.sky || []) {
      const kind = { storm: "rain", rain: "rain", snow: "snow", bugs: "bugs" }[w] || w;
      if (!idx.some((i) => (shots[i].fx || []).some((f) => f.kind === kind))) flags[idx[0]].push(`missing: the line says ${w}, add fx «${kind}»`);
    }
  }
  // the shot whose own words name someone or the story's piece shows them («her dragon jogs for her» needs the dragon)
  shots.forEach((s, i) => {
    const h = s.about?.here; if (!h) return;
    const ids = new Set((s.actors || []).map((a) => a.id));
    const miss = (h.who || []).filter((id) => !ids.has(id));
    if (miss.length && !flags[i].some((f) => f.startsWith("missing: the line names"))) flags[i].push(`missing: the words of this shot name ${miss.join(", ")}, not in this shot`);
    for (const name of h.things || []) if (!(s.pieces || []).some((p) => p.name === name)) flags[i].push(`missing: the words of this shot say «${name}», add it to this shot's "pieces"`);
  });
  // continuity: in a row of shots in the same place, the light and the rain don't flicker (A B A)
  const wx = (s) => `${s.mood || ""}|${(s.fx || []).some((f) => f.kind === "rain" || f.kind === "snow") ? "wet" : "dry"}`;
  for (let i = 1; i + 1 < shots.length; i++) {
    const a = shots[i - 1], b = shots[i], c = shots[i + 1];
    if (a.set === b.set && b.set === c.set && wx(a) === wx(c) && wx(b) !== wx(a)) flags[i].push(`time: light or rain changes for this one shot (#${i} and #${i + 2} are «${wx(a)}», this one «${wx(b)}»): match them`);
  }
  // day / night: the time of day the story is in (day words → day, night words → night) against the shot's light
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i], want = s.about?.time; if (!want || !OUTDOOR[s.set]) continue;
    const mood = s.mood || OUTDOOR[s.set];
    if (want === "day" && !["day", "dawn"].includes(mood)) flags[i].push("time: the story is in the daytime here, this shot is at night (mood «day»)");
    if (want === "night" && ["day", "dawn"].includes(mood)) flags[i].push("time: the story is at night here, this shot is in daylight");
  }
  // jump cuts and over-used set-ups
  const sig = (s) => [s.set, s.cam?.frame, s.cam?.frame === "wide" || s.cam?.frame === "crowd" ? s.cam?.variant : (s.cam?.on || [])[0], (s.actors || [])[0]?.spot].join("|");
  const count = {};
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i], p = shots[i - 1];
    if (p && s.set === p.set && s.cam?.frame === p.cam?.frame && (s.cam?.on || [])[0] === (p.cam?.on || [])[0] && (s.cam?.side || 1) === (p.cam?.side || 1) && !["insert", "piece"].includes(s.cam?.frame))
      flags[i].push(`jump: looks the same as #${i} (same place, frame and person): change the frame, the side or the person`);
    const g = sig(s); count[g] = (count[g] || 0) + 1;
    if (count[g] === 3) flags[i].push("repeat: this exact set-up is now used 3 times: pick another place, frame or spot");
  }
  return flags;
}

// Jump cuts judged on the real picture: the same person, the same place, about the same size and spot on screen in two
// shots in a row (a different frame name can still give the same picture, e.g. a pair shot)
export function compFlags(shots, found) {
  const flags = shots.map(() => []);
  for (let i = 1; i < shots.length; i++) {
    const a = found[i - 1]?.last, b = found[i]?.first;
    if (!a || !b || a.who !== b.who || shots[i].set !== shots[i - 1].set) continue;
    if (Math.abs(a.x - b.x) < 0.12 && Math.abs(a.y - b.y) < 0.1 && b.h / a.h > 0.75 && b.h / a.h < 1.33 && !flags[i].length)
      flags[i].push(`jump: the same picture as #${i} (${b.who}, same size and place on screen): change the frame or the side`);
  }
  return flags;
}

// The inspector's findings in plain words, one string each
export function inspectorFlags(list = []) {
  return list.map((x) => `${x.kind}: ${x.what} (at ${x.at} s)`);
}

// Checks an edited shot list; returns plain-word problems (empty = fine). places = { set: [spots] }.
export function validate(doc, { places, castIds, pieceNames }) {
  const err = [];
  const shots = doc?.shots;
  if (!Array.isArray(shots) || !shots.length) return ["shots.json has no \"shots\" list"];
  const ids = new Set(castIds);
  shots.forEach((s, i) => {
    const at = `shot #${s.n ?? i + 1}`;
    if (!(Number.isFinite(s.t0) && Number.isFinite(s.t1) && s.t1 > s.t0)) err.push(`${at}: t0/t1 must be numbers with t1 after t0`);
    if (i && Math.abs(s.t0 - shots[i - 1].t1) > 0.05) err.push(`${at}: starts at ${s.t0} s but #${shots[i - 1].n ?? i} ends at ${shots[i - 1].t1} s (shots must touch)`);
    if (!places[s.set]) err.push(`${at}: set «${s.set}» is not a place (use one of ${Object.keys(places).join(", ")})`);
    if (s.mood && !MOODS.includes(s.mood)) err.push(`${at}: mood «${s.mood}» (use ${MOODS.join(", ")})`);
    const c = s.cam || {};
    if (!FRAMES.includes(c.frame)) err.push(`${at}: cam.frame «${c.frame}» (use ${FRAMES.join(", ")})`);
    if (c.move && !CAM_MOVES.includes(c.move)) err.push(`${at}: cam.move «${c.move}» (use ${CAM_MOVES.join(", ")})`);
    const here = new Set((s.actors || []).map((a) => a.id));
    for (const o of c.on || []) if (!here.has(o)) err.push(`${at}: cam.on «${o}» is not one of this shot's actors`);
    if (["medium", "close", "extreme", "low", "full", "ots", "behind"].includes(c.frame) && !(c.on || []).length) err.push(`${at}: a «${c.frame}» frame needs cam.on (who it films)`);
    for (const a of s.actors || []) {
      if (!ids.has(a.id) && !(String(a.id).startsWith("x_") && EXTRA_ROLES.includes(String(a.id).slice(2)))) err.push(`${at}: actor «${a.id}» is not in the cast (use ${[...ids].join(", ")}, or x_<role> for ${EXTRA_ROLES.join("/")})`);
      const spots = places[s.set] || [];
      if (a.spot && !Array.isArray(a.spot) && !spots.includes(a.spot)) err.push(`${at}: spot «${a.spot}» is not in ${s.set} (use ${spots.join(", ")})`);
      if (a.to && !Array.isArray(a.to) && !spots.includes(a.to)) err.push(`${at}: to «${a.to}» is not in ${s.set} (use ${spots.join(", ")})`);
      if (a.move && !MOVES.includes(a.move)) err.push(`${at}: move «${a.move}» (use ${MOVES.join(", ")})`);
      if (a.face && !FACES.includes(a.face)) err.push(`${at}: face «${a.face}» (use ${FACES.join(", ")})`);
      if (a.hold && !ITEMS.includes(a.hold)) err.push(`${at}: hold «${a.hold}» (use ${ITEMS.join(", ")} or null)`);
      if (a.wear && !WEARS.includes(a.wear)) err.push(`${at}: wear «${a.wear}» (use ${WEARS.join(", ")} or null)`);
    }
    for (const f of s.fx || []) if (!FX.includes(f.kind)) err.push(`${at}: fx «${f.kind}» (use ${FX.join(", ")})`);
    for (const p of s.pieces || []) {
      if (!pieceNames.includes(p.name)) err.push(`${at}: piece «${p.name}» is not in story.json pieces (${pieceNames.join(", ") || "none"})`);
      if (!PIECE_MODES.includes(p.mode)) err.push(`${at}: piece mode «${p.mode}» (use ${PIECE_MODES.join(", ")})`);
      if (p.mode !== "big" && p.on !== "crowd") for (const o of p.on || []) if (!here.has(o)) err.push(`${at}: piece «${p.name}» is on «${o}», who is not in this shot`);
    }
  });
  return err;
}

export function readShots(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (e) { return { error: `shots.json is not valid JSON: ${e.message} (fix the line it names and save)` }; }
}
export const shotsPath = (outDir) => path.join(outDir, "shots.json");
export const draftPath = (outDir) => path.join(outDir, ".shots-draft.json");
