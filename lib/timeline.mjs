// Story → film plan. The writer (any model) only fills a short beat table; this file turns every line into
// 1-3 ready-made shots (place, people, moves, faces, camera) timed to the voice, plus captions and the sound cues.
// Nothing here is per-story code: every choice comes from the beat, the words of the line and the story's choices.

// ------------------------------------------------------------------ what the town does (the "everybody X")
export const ACTIVITIES = {
  party:  { move: "dance", sitSub: "clap", hold: "drink", holdP: 0.35, wear: "partyhat", wearP: 0.75, sets: ["yard", "street"], mood: null, sfx: null, fx: null },
  games:  { move: "game", sitSub: "game", hold: "controller", holdP: 1, wear: "headset", wearP: 0.55, sets: ["livingroom", "street"], mood: null, sfx: "beep", fx: null },
  phones: { move: "phone", sitSub: "phone", hold: "phone", holdP: 1, wear: null, wearP: 0, sets: ["street", "square"], mood: null, sfx: "chime", fx: null },
  tv:     { move: "watch", sitSub: "eat", hold: "popcorn", holdP: 0.6, wear: null, wearP: 0, sets: ["livingroom", "street"], mood: null, sfx: null, fx: null },
  sleep:  { move: "sleep", sitSub: null, hold: null, holdP: 0, wear: "nightcap", wearP: 0.6, sets: ["street", "bedroom"], mood: "dawn", sfx: "snore", fx: "zzz" },
  candy:  { move: "eat", sitSub: "eat", hold: "candy", holdP: 1, wear: null, wearP: 0, sets: ["yard", "street"], mood: null, sfx: null, fx: null },
  // the town HAS or WEARS something the story designs itself (a piece): people stand proud with it
  companion: { move: "idle", sitSub: "clap", hold: null, holdP: 0, wear: null, wearP: 0, sets: ["street", "square", "yard"], mood: null, sfx: null, fx: null },
  costume:   { move: "idle", sitSub: "clap", hold: null, holdP: 0, wear: null, wearP: 0, sets: ["street", "yard", "square"], mood: null, sfx: null, fx: null },
};
export function activityOf(text = "") {
  const t = String(text).toLowerCase();
  if (/dragon|robot|pet\b|creature|companion|monster|egg|unicorn|alien|sidekick/.test(t)) return "companion";
  if (/costume|mask|dress(es)? up|halloween|uniform|wear/.test(t)) return "costume";
  if (/game|gaming|console|video ?game|level up/.test(t)) return "games";
  if (/phone|tiktok|scroll|social|selfie|texting|screen/.test(t)) return "phones";
  if (/\btv\b|tele|movie|netflix|cartoon|show|binge/.test(t)) return "tv";
  if (/sleep|nap|bed|snore|lazy|noon/.test(t)) return "sleep";
  if (/candy|sugar|junk|pizza|cake|soda|sweet|fast food|eat|snack|dessert/.test(t)) return "candy";
  return "party";
}

// ------------------------------------------------------------------ the hero's thing (practice → the big event)
const GEARS = [
  [/basket|hoop|dunk/, { key: "basketball", move: "dribble", item: null, ball: "dribble", win: "shoot", venue: "court", sfx: "bounce", winSfx: "swish" }],
  [/soccer|football|goal/, { key: "soccer", move: "kick", item: null, ball: "kick", win: "kick", venue: "field", sfx: "kick", winSfx: "kick" }],
  [/run|race|sprint|marathon|track/, { key: "running", move: "jog", item: null, ball: null, win: "run", venue: "field", sfx: null, winSfx: null }],
  [/guitar|music|band|piano|drum/, { key: "guitar", move: "guitar", item: "guitar", ball: null, win: "guitar", venue: "stage", sfx: null, winSfx: null, fx: "notes" }],
  [/sing|song|voice|choir/, { key: "singing", move: "sing", item: "mic", ball: null, win: "sing", venue: "stage", sfx: null, winSfx: null, fx: "notes" }],
  [/danc/, { key: "dancing", move: "dancepractice", item: null, ball: null, win: "dance", venue: "stage", sfx: null, winSfx: null }],
  [/study|read|book|spell|math|quiz|homework|school|learn/, { key: "study", move: "read", item: "book", ball: null, win: "proud", venue: "stage", sfx: null, winSfx: "ding" }],
  [/karate|kung|box|fight|martial/, { key: "karate", move: "punch", item: null, ball: null, win: "punch", venue: "stage", sfx: "thud", winSfx: "thud" }],
  [/cook|bak|chef|kitchen/, { key: "cooking", move: "stir", item: "spatula", ball: null, win: "proud", venue: "stage", sfx: null, winSfx: "ding" }],
  [/chess/, { key: "chess", move: "think", item: "chesspiece", ball: null, win: "proud", venue: "stage", sfx: "click", winSfx: "ding" }],
  [/paint|draw|art/, { key: "painting", move: "paint", item: "brush", ball: null, win: "proud", venue: "stage", sfx: null, winSfx: "ding" }],
  [/workout|gym|lift|push ?up|strong/, { key: "workout", move: "lift", item: "dumbbell", ball: null, win: "cheer", venue: "field", sfx: null, winSfx: null }],
  [/jump ?rope|skip/, { key: "jumprope", move: "jumprope", item: null, ball: null, win: "jump", venue: "court", sfx: null, winSfx: null }],
];
export function gearOf(thing = "") {
  const t = String(thing).toLowerCase();
  for (const [re, g] of GEARS) if (re.test(t)) return g;
  return GEARS[0][1];
}

// ------------------------------------------------------------------ roles a line can mention
const ROLE_WORDS = [
  ["grandma", /\bgrand ?ma\b|\bgranny\b|\bnana\b|\bgrandmother\b/], ["grandpa", /\bgrand ?pa\b|\bgrandad\b|\bgrandfather\b/],
  ["mom", /\bmom\b|\bmum\b|\bmother\b/], ["dad", /\bdad\b|\bfather\b/], ["sister", /\bsister\b/], ["brother", /\bbrother\b/],
  ["mayor", /\bmayor\b/], ["teacher", /\bteacher\b|\bprincipal\b/], ["mailman", /\bmail ?man\b|\bmail carrier\b|\bpostman\b/],
  ["coach", /\bcoach\b|\breferee\b/], ["dog", /\bdog\b|\bpuppy\b/], ["fish", /\bgoldfish\b|\bfish\b/], ["baby", /\bbaby\b/],
  ["chef", /\bchef\b|\bbaker\b/], ["doctor", /\bdoctor\b|\bnurse\b|\bdentist\b/], ["police", /\bpolice\b|\bcop\b|\bsheriff\b/],
  ["neighbor", /\bneighbou?r\b/], ["shopkeeper", /\bshop\b|\bstore\b|\bcashier\b/],
];
const CROWD_WORDS = /\beverybody\b|\beveryone\b|\bwhole town\b|\bthe town\b|\bcrowd\b|\bpeople\b|\bkids\b|\bnobody\b|\bwhole crowd\b|\bthe whole\b/;
const SCHOOL_WORDS = /\bschool\b|\bclass\b|\bteacher\b|\btest\b|\bhomework\b/;
const LAUGH_WORDS = /\blaugh|\bgiggl|\bsnicker|\bmock|\bpointed\b|\bjoke/;
const SILENT_WORDS = /\bsilen|\bquiet\b|\bstopped\b|\bfroze|\bjaw|\bshock|\bstared\b|\bspeechless/;
const CHEER_WORDS = /\bcheer|\bscream|\bwent wild|\bclap|\bapplau|\bcrowd went|\bchant/;
const NIGHT_WORDS = /\bnight\b|\bdark\b|\bmidnight\b|\bmoon\b/;

const ROLE_TO_ACTOR_ROLE = { grandma: "grandma", grandpa: "grandpa", mom: "mom", dad: "dad", sister: "sister", brother: "brother", mayor: "mayor", teacher: "teacher", mailman: "mailman", coach: "coach", baby: "baby", chef: "chef", doctor: "doctor", police: "police", neighbor: "neighbor", shopkeeper: "shopkeeper" };

// Where each role naturally does the town's activity (and the spot), per set.
function homeOf(roleKey, act) {
  const roomy = act === "games" || act === "tv";
  switch (roleKey) {
    case "grandma": case "grandpa": case "baby": return roomy ? ["livingroom", "couchL"] : act === "party" ? ["yard", "lawnL"] : act === "sleep" ? ["bedroom", "center"] : ["street", "porchL"];
    case "mom": case "dad": case "sister": case "brother": return roomy ? ["livingroom", "couchR"] : act === "party" ? ["yard", "table"] : ["street", "yardL"];
    case "mayor": return ["square", "podium"];
    case "teacher": return ["classroom", "teacher"];
    case "mailman": case "police": case "doctor": case "chef": case "shopkeeper": return ["street", "sidewalkL"];
    case "dog": return roomy ? ["livingroom", "couchM"] : act === "party" ? ["yard", "lawnR"] : ["street", "yardR"];
    case "fish": return ["yard", "table"];
    case "coach": return ["venue", "sideline"];
    default: return roomy ? ["livingroom", "couchM"] : act === "party" ? ["yard", "center"] : ["street", "yardL"];
  }
}

// ------------------------------------------------------------------ helpers
const clean = (w) => w.replace(/^[^\w']+|[^\w'!?]+$/g, "").replace(/[.,;:"“”]+/g, "");
function pick(arr, i) { return arr[((i % arr.length) + arr.length) % arr.length]; }
const NUMW = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 };
function digits(text) { return String(text).toLowerCase().replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\b/g, (w) => String(NUMW[w])); }
function numIn0(text) { const m = digits(text).replace(/,/g, "").match(/\b(\d{1,6})\b/); return m ? parseInt(m[1], 10) : null; }
function numIn(text) { return numIn0(text); }
function scorePair(text) { const m = digits(text).match(/(\d{1,3})\s*(?:to|-)\s*(\d{1,3})/i); return m ? [parseInt(m[1], 10), parseInt(m[2], 10)] : null; }
function eventLabel(ev = "") { return String(ev).replace(/^(the|a|our)\s+/i, "").replace(/[^\w\s'!-]/g, "").trim() || "Big Game"; }

export const BEATS = ["hook", "rule", "example", "plant", "reveal", "cast", "nickname", "alone", "habit", "catch", "montage", "event", "laugh", "crisis", "turn", "win", "silence", "line", "answer", "flip", "twist", "outro"];
const BEAT_ALIAS = { clue: "plant", detail: "plant", saying: "plant", secret: "reveal", truth: "reveal", mechanics: "rule", examples: "example", townsfolk: "cast", hero: "alone", practice: "alone", grind: "montage", challenge: "event", public: "event", danger: "crisis", realize: "turn", realized: "turn", score: "win", victory: "win", quiet: "silence", dialogue: "line", question: "line", reply: "answer", change: "flip", ending: "twist", callback: "twist", cta: "outro", subscribe: "outro" };
export function normBeat(b) { b = String(b || "").toLowerCase().trim(); return BEATS.includes(b) ? b : BEAT_ALIAS[b] || "rule"; }

// ------------------------------------------------------------------ build the cast (hero + named people + extras on demand)
export function buildCast(story) {
  const hero = story.hero || {};
  const girl = /girl|she|her/i.test(hero.gender || "");
  const cast = [{ id: "hero", role: girl ? "hero girl" : "hero", name: hero.name || "Me", voice: girl ? "girl" : "boy", isHero: true }];
  const used = new Set(["hero"]);
  for (const c of story.cast || []) {
    let id = (c.name || c.role || "p").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "p";
    while (used.has(id)) id += "2";
    used.add(id);
    const roleKey = ROLE_WORDS.find(([, re]) => re.test(String(c.role || "").toLowerCase()))?.[0];
    const kind = roleKey === "dog" ? "dog" : roleKey === "fish" ? "fish" : "person";
    cast.push({ id, role: c.role || "friend", name: c.name || id, roleKey, kind, voice: c.voice });
  }
  return cast;
}

// What a line says someone DOES → the move (so «Kevin lay down in the goal» shows Kevin lying down).
const VERBS = [
  // whole words only («single» is not «sing», «ready» is not «read», «range» is not «ran»)
  [/\b(lay|lays|laid|lie|lies|lying|fell|falls|fall|fallen|collapsed|collapses|fainted|faints)\b/, { move: "lie", face: "sleepy" }],
  [/\b(slept|sleep|sleeps|sleeping|snores?|snored|snoring|naps?|napped|napping)\b/, { move: "sleep", face: "sleepy" }],
  [/\bpush ?-?ups?\b/, { move: "pushup", face: "determined" }],
  [/\b(lifts?|lifted|lifting|weights|dumbbells?)\b/, { move: "lift", face: "determined" }],
  [/\b(run|runs|running|ran|laps?|jogs?|jogged|jogging|sprints?|sprinted|sprinting|raced|racing)\b/, { move: "run", face: "determined" }],
  [/\b(cry|cries|cried|crying|tears|sobs?|sobbed|sobbing)\b/, { move: "cry", face: "cry" }],
  [/\b(danc\w*)\b/, { move: "dance", face: "happy" }],
  [/\b(laugh\w*|giggl\w*)\b/, { move: "laugh", face: "laugh" }],
  [/\b(cheer\w*|scream\w*|yell\w*)\b/, { move: "cheer", face: "happy" }],
  [/\b(clap\w*)\b/, { move: "clap", face: "happy" }],
  [/\b(jump\w*|bounc\w*|hops?|hopped|hopping)\b/, { move: "jump", face: "happy" }],
  [/\b(read|reads|reading|study|studies|studying|studied)\b/, { move: "read", face: "determined", hold: "book" }],
  [/\b(sing|sings|sang|singing|sung)\b/, { move: "sing", face: "happy", hold: "mic" }],
  [/\b(eat|eats|ate|eating|snacks?|snacking)\b/, { move: "eat", face: "happy", hold: "candy" }],
  [/\b(wave|waves|waved|waving)\b/, { move: "wave", face: "happy" }],
  [/\b(point|points|pointed|pointing)\b/, { move: "point", face: "smug" }],
  [/\b(shrug\w*)\b/, { move: "shrug", face: "neutral" }],
  [/\b(shock\w*|gasp\w*|stunned|jaw)\b/, { move: "shock", face: "shock" }],
  [/\b(kick|kicks|kicked|kicking)\b/, { move: "kick", face: "determined" }],
];
// The words about one person: from the clause that names them to the next clause that names someone else
// («Kevin was so tired, he lay down in the goal» → both clauses are Kevin's).
let NAMES_RE = null;
function clauseFor(text, name) {
  if (!name) return text;
  const first = String(name).toLowerCase().split(/\s+/).filter((w) => w.length > 2).pop() || "";
  const sentences = String(text).split(/(?<=[.!?;])\s+/);
  const sent = sentences.find((x) => x.toLowerCase().includes(first)) || text;
  const parts = sent.split(/,\s|\s(?=and\s)/i);
  const i = parts.findIndex((p) => p.toLowerCase().includes(first));
  if (i < 0) return sent;
  let out = parts[i];
  for (let j = i + 1; j < parts.length; j++) { if (NAMES_RE && NAMES_RE.test(parts[j].toLowerCase()) && !parts[j].toLowerCase().includes(first)) break; out += " " + parts[j]; }
  return out;
}
// «the teacher's dragon eats our homework»: the verb belongs to the thing after «'s», not to the person
let OWNED_RE = /\b(dog|cat|fish|goldfish|baby|phone|tv|car)\b/;
function personVerb(text, c) {
  const cl = clauseFor(text, c.name || c.roleKey);
  const key = String(c.name || c.roleKey || "").toLowerCase().split(/\s+/).filter((w) => w.length > 2).pop();
  if (key) { const m = cl.toLowerCase().match(new RegExp(`\\b${key}'s\\s+(\\w+)(?:\\s+(\\w+))?`)); if (m && (OWNED_RE.test(m[1]) || OWNED_RE.test(m[2] || ""))) return null; }
  return verbOf(cl);
}
function verbOf(text) {
  const t = String(text).toLowerCase();
  for (const [re, v] of VERBS) if (re.test(t)) return { ...v, goal: /\bgoal\b/.test(t) };
  return null;
}
function withVerb(actor, verb, c = {}) {
  if (!verb || c.kind === "fish") return actor;
  if (c.kind === "dog") return { ...actor, move: ["run", "jump", "sleep", "lie", "dance"].includes(verb.move) ? (verb.move === "lie" ? "sleep" : verb.move) : actor.move };
  const out = { ...actor, move: verb.move, face: verb.face || actor.face };
  if (verb.hold !== undefined) out.hold = verb.hold;
  if (["lie", "pushup", "run", "cry", "clap", "cheer", "laugh"].includes(verb.move)) { out.hold = null; out.sub = undefined; }
  if (verb.move === "lie" && /couch/.test(actor.spot || "")) out.spot = "floor";
  return out;
}

// ------------------------------------------------------------------ the plan
export function buildPlan(story, voice, { fps = 30, seed = 7 } = {}) {
  const actKey = ACTIVITIES[story.town_does] ? story.town_does : activityOf(story.town_does || story.rule);
  const ACT = ACTIVITIES[actKey];
  const gear = gearOf(story.hero?.thing || story.thing);
  const cast = buildCast(story);
  const castById = Object.fromEntries(cast.map((c) => [c.id, c]));
  const named = cast.filter((c) => !c.isHero);
  const extras = new Map();
  const ensureExtra = (roleKey) => {
    const own = named.find((c) => c.roleKey === roleKey);
    if (own) return own.id;
    const id = "x_" + roleKey;
    if (!extras.has(id)) extras.set(id, { id, role: ROLE_TO_ACTOR_ROLE[roleKey] || roleKey, name: roleKey, roleKey, kind: roleKey === "dog" ? "dog" : roleKey === "fish" ? "fish" : "person" });
    return id;
  };
  NAMES_RE = new RegExp("\\b(" + named.map((c) => String(c.name || "").toLowerCase().split(/\s+/).filter((w) => w.length > 2).pop()).filter(Boolean).join("|") + ")\\b");
  const friendId = (named.find((c) => /friend|buddy|bestie/i.test(c.role)) || named.find((c) => c.kind === "person"))?.id || ensureExtra("neighbor");
  const evName = eventLabel(story.event);
  const nameWords = new Set();
  for (const c of cast) for (const w of String(c.name || "").split(/\s+/)) if (w.length > 1) nameWords.add(w.toLowerCase());
  for (const w of String(story.hero?.nickname || "").split(/\s+/)) if (w.length > 1) nameWords.add(w.toLowerCase());

  const shots = [];
  const captions = [];
  const sections = [];
  const events = [];
  let side = 1, lastFrame = "", lastSet = "", variety = 0;
  let homeScore = 0, guestScore = 0;
  let afterWin = false, afterFlip = false;
  let lastWhoosh = -10;
  const lines = story.lines.map((l, i) => ({ ...l, beat: normBeat(l.beat), timing: voice.lines[i] }));
  // pieces the story designed itself (parts lists), and the words that name them
  const pieces = (story.pieces || []).filter((p) => p && p.name && Array.isArray(p.parts));
  const saysPiece = (p, say) => new RegExp(`\\b${String(p.name).toLowerCase().replace(/[^a-z0-9 ]/g, "").trim().replace(/\s+/g, "\\s+")}(e?s)?\\b`, "i").test(say);
  const companionStory = actKey === "companion" || actKey === "costume";
  OWNED_RE = new RegExp(`\\b(dog|cat|fish|goldfish|baby|phone|tv|car${pieces.map((p) => "|" + String(p.name).toLowerCase().replace(/[^a-z0-9]/g, "")).join("")})s?\\b`);
  // the time of day the story is in: «the next morning» makes it day until a night word comes back
  let dayNow = false, stormNow = false;
  const wordsOf = new WeakMap();
  const total = voice.duration + 0.6;
  // scores mentioned before the win (e.g. "losing 0 to 18")
  for (const l of lines) { if (l.beat === "win") break; const sp = scorePair(l.say); if (sp) { homeScore = Math.min(sp[0], sp[1]); guestScore = Math.max(sp[0], sp[1]); } }
  // the final score must be a win: «thirty points, all by myself» adds to what the team had
  const winNumber = (() => {
    let n = null; for (const l of lines) if (l.beat === "win") { const x = numIn(l.say); if (x) { n = x; break; } }
    if (n == null) return Math.max(guestScore + 3, 21);
    if (n <= guestScore) n = homeScore + n;
    return n > guestScore ? n : guestScore + 2;
  })();
  let curHome = homeScore;
  const beatCount = {};
  let actCues = 0;
  const wideUsed = {};
  const wideVariant = (set) => { wideUsed[set] = (wideUsed[set] ?? -1) + 1; return wideUsed[set]; };

  const mentionsOf = (text, beat) => {
    const t = " " + String(text).toLowerCase() + " ";
    const ids = [];
    for (const c of named) { const first = String(c.name || "").toLowerCase().split(/\s+/).filter((w) => w.length > 2 && !/^(the|mr|mrs|ms|miss|old|my|grandma|grandpa|mayor|coach|teacher|aunt|uncle)$/.test(w)); if (first.some((w) => new RegExp(`\\b${w}\\b`).test(t))) ids.push(c.id); }
    for (const [key, re] of ROLE_WORDS) if (re.test(t)) { const id = ensureExtra(key); if (!ids.includes(id)) ids.push(id); }
    const hero = /\b(i|me|my|i'm|i've|myself|mine)\b/.test(t);
    return { ids, hero, street: /\bwindow|\bstreet|\bin town\b|\bhouse|\bcurtain|\boutside\b/.test(t), dark: /\bdark\b|\blights? off\b/.test(t), lookUp: /look(ing|ed)? up|eyes up|put .* down|phones? down/.test(t), day: /\bnext (day|morning)\b|\bmorning\b|\bsunrise\b|\bdaylight\b/.test(t), crowd: CROWD_WORDS.test(t), school: SCHOOL_WORDS.test(t), laugh: LAUGH_WORDS.test(t), silent: SILENT_WORDS.test(t), cheer: CHEER_WORDS.test(t), night: NIGHT_WORDS.test(t) };
  };

  // Split one line into n shots at word boundaries.
  const splitLine = (timing, n) => {
    const { t0, t1, words } = timing;
    if (n <= 1 || words.length < 2) return [[t0, t1]];
    const cuts = [t0];
    for (let k = 1; k < n; k++) {
      const target = t0 + ((t1 - t0) * k) / n;
      let best = words[1].t0, bd = Infinity;
      for (let w = 1; w < words.length; w++) { const d = Math.abs(words[w].t0 - target); if (d < bd && words[w].t0 - cuts[cuts.length - 1] > 0.6 && t1 - words[w].t0 > 0.6) { bd = d; best = words[w].t0; } }
      if (bd < Infinity) cuts.push(best);
    }
    cuts.push(t1);
    return cuts.slice(0, -1).map((c, i) => [c, cuts[i + 1]]);
  };

  const crowdFor = (set, opts = {}) => {
    const sitting = set === "livingroom" || set === "classroom";
    return { n: opts.n ?? (set === "venue" ? 36 : set === "livingroom" ? 0 : set === "classroom" ? 10 : set === "square" ? 18 : 16),
      move: opts.move ?? (sitting ? "sit" : ACT.move), sub: opts.sub ?? (sitting ? ACT.sitSub : undefined), hold: opts.hold ?? ACT.hold, holdP: opts.holdP ?? ACT.holdP,
      wear: opts.wear ?? ACT.wear, wearP: opts.wearP ?? ACT.wearP, face: opts.face ?? "happy", faceTo: opts.faceTo, faceAt: opts.faceAt, seed: opts.seed ?? variety, area: opts.area, near: opts.near, offset: opts.offset };
  };
  const actorDoing = (id, spotSet, spot, extra = {}) => {
    const c = castById[id] || extras.get(id) || {};
    const kind = c.kind || "person";
    const sitting = spotSet === "livingroom" && /couch/.test(spot) && kind === "person";
    const base = { id, spot, move: sitting ? "sit" : ACT.move, sub: sitting ? ACT.sitSub : undefined, hold: ACT.holdP >= 0.5 ? ACT.hold : null, wear: ACT.wearP >= 0.5 ? ACT.wear : null, face: actKey === "sleep" ? "sleepy" : "happy", phase: variety * 0.37 };
    if (kind === "dog") return { id, spot, dy: /couch/.test(spot) ? 1.6 : 0, move: actKey === "games" ? "game" : actKey === "sleep" ? "sleep" : actKey === "party" ? "dance" : "idle", wear: ACT.wear, ...extra };
    if (kind === "fish") return { id, spot, dy: 2.2, move: actKey === "party" ? "dance" : "idle", hold: ACT.holdP >= 0.5 ? ACT.hold : null, ...extra };
    return { ...base, ...extra };
  };
  const heroPractice = (extra = {}) => ({ id: "hero", spot: "practice", move: gear.move, hold: gear.item, face: "determined", ...extra });
  const nextFrame = (opts) => { let f = pick(opts, variety); if (f === lastFrame && opts.length > 1) f = pick(opts, variety + 1); return f; };
  const camMove = (opts = ["push", "drift", "pull", "orbit", "push", "rise"]) => pick(opts, variety * 7 + 3);

  for (let li = 0; li < lines.length; li++) {
    const L = lines[li];
    const tm = L.timing;
    if (!tm) continue;
    const beat = L.beat;
    const men = mentionsOf(L.say, beat);
    const dur = tm.t1 - tm.t0;
    let n = Math.max(1, Math.min(3, Math.round(dur / 1.5)));
    if (beat === "hook" && dur > 2.0) n = Math.max(2, n);
    if (beat === "silence" || beat === "answer") n = 1;
    const parts = splitLine(tm, n);
    if (men.day) dayNow = true; else if (men.night) dayNow = false;
    if (/\bstorm|\bthunder|\blightning/.test(L.say.toLowerCase()) && !["montage", "alone", "habit", "catch"].includes(normBeat(L.beat))) stormNow = true;
    else if (men.day || /\bsun (came|was) out|\bstopped raining|\bcleared|\bsunshine/.test(L.say.toLowerCase()) || ["flip", "twist", "outro"].includes(normBeat(L.beat))) stormNow = false;
    const low = L.say.toLowerCase();
    const sky = [];
    if (/\bstorm|\bthunder|\blightning/.test(low)) sky.push("storm"); else if (/\brain(s|ed|ing|y)?\b|\bpour(s|ed|ing)?\b/.test(low)) sky.push("rain");
    if (/\bsnow|\bblizzard/.test(low)) sky.push("snow");
    if (/mosquito|\bbugs?\b/.test(low)) sky.push("bugs");
    const about = { who: men.ids.filter((id) => id !== "hero"), me: men.hero, crowd: men.crowd, things: pieces.filter((p) => saysPiece(p, L.say)).map((p) => p.name), sky, time: dayNow ? "day" : men.night ? "night" : null, line: L.say };
    const who = L.who ? (named.find((c) => c.name?.toLowerCase().includes(String(L.who).toLowerCase()) || c.id === String(L.who).toLowerCase())?.id || null) : null;

    parts.forEach(([a, b], k) => {
      variety++;
      side = -side;
      const bk = (beatCount[beat] = (beatCount[beat] ?? -1) + 1);
      let S = null;
      const fr = (opts) => nextFrame(opts);
      const ids = men.ids.filter((id) => id !== "hero");
      const verb = verbOf(L.say);
      switch (beat) {
        case "hook": {
          if (k === 0) S = { set: "street", cam: { frame: "wide", variant: 0, move: "push", amt: 1.4 }, crowd: ["party", "phones", "candy", "companion", "costume"].includes(actKey) ? crowdFor("street", { n: 24, area: "seats" }) : null, dress: { activity: actKey } };
          else S = { set: "practice", actors: [heroPractice({ move: "idle", face: "smug" })], cam: { frame: "close", on: ["hero"], move: "push", side } };
          break;
        }
        case "rule": case "example": case "plant": case "reveal": case "cast": {
          let targets = ids.length ? ids : [];
          if (beat === "cast" && !targets.length) targets = [pick(named.map((c) => c.id), li)].filter(Boolean);
          if (targets.length) {
            const tid = targets[k % targets.length];
            const c = castById[tid] || extras.get(tid) || {};
            const [set, spot] = homeOf(c.roleKey || (c.kind === "dog" ? "dog" : ""), actKey);
            const actors = [withVerb(actorDoing(tid, set, spot), personVerb(L.say, c), c)];
            if (targets.length > 1 && k === 0) { const t2 = targets[1]; const c2 = castById[t2] || extras.get(t2) || {}; const h2 = homeOf(c2.roleKey || "", actKey); if (h2[0] === set) actors.push(actorDoing(t2, set, set === "livingroom" ? "couchR" : "lawnR")); }
            const frame = fr(c.kind === "fish" ? ["medium", "full"] : c.kind === "dog" ? ["medium", "close"] : ["medium", "close", "full", "low", "medium"]);
            S = { set, actors, cam: { frame, on: [tid], move: camMove(), side }, crowd: set === "classroom" || set === "square" ? crowdFor(set) : set === "yard" ? crowdFor("yard", { n: 10, area: "seats" }) : null, dress: { activity: actKey } };
            if (ACT.fx && set !== "venue") S.fx = [{ kind: ACT.fx, on: tid }];
          } else if (men.hero) {
            const walk = /\b(walk|walks|walked|walking|on foot|run|runs|ran|running|jog)/.test(low);
            S = walk && k % 2 === 0
              ? { set: "street", actors: [{ id: "hero", spot: "walkStart", to: "walkEnd", move: /\b(run|runs|ran|running|jog)/.test(low) ? "run" : "walk", face: "sad" }], cam: { frame: "full", on: ["hero"], move: "drift", side: 1, angle: 0.9 }, crowd: companionStory ? crowdFor("street", { n: 16, area: "seats" }) : null, dress: { activity: actKey } }
              : { set: "practice", actors: [heroPractice({ move: "idle", face: "sad" })], cam: { frame: fr(["medium", "close"]), on: ["hero"], move: camMove(), side }, dress: { thing: gear.key } };
          } else if (men.school) {
            const tid = ensureExtra("teacher");
            S = { set: "classroom", actors: [actorDoing(tid, "classroom", "teacher")], crowd: crowdFor("classroom"), cam: { frame: fr(["wide", "medium"]), on: [tid], move: camMove() }, dress: { activity: actKey } };
          } else if (k % 2 === 1 && ["party", "phones", "candy", "companion", "costume"].includes(actKey)) {
            S = { set: "street", crowd: crowdFor("street", { n: 24, area: "seats", holdP: 1 }), cam: { frame: "crowd", variant: bk, move: "pan", dir: side }, dress: { activity: actKey } };
          } else if (k % 2 === 1 && ACT.sets.includes("livingroom")) {
            const pair = named.filter((c) => c.kind === "person").slice(0, 2);
            S = { set: "livingroom", actors: pair.map((c, i) => actorDoing(c.id, "livingroom", i ? "couchR" : "couchL")), cam: { frame: "wide", variant: wideVariant("livingroom"), move: camMove(["push", "drift"]) }, dress: { activity: actKey } };
          } else if (k % 2 === 1) {
            S = { set: ACT.sets[1] || "yard", cam: { frame: "wide", variant: wideVariant(ACT.sets[1] || "yard"), move: "push" }, crowd: crowdFor(ACT.sets[1] || "yard", { area: "seats" }), dress: { activity: actKey } };
          } else if (men.street || bk % 3 !== 2) {
            S = { set: "street", cam: { frame: "wide", variant: /window|house|curtain/.test(L.say.toLowerCase()) && k === 0 ? 1 : (() => { let v = wideVariant("street"); if (v % 7 === 1) v = wideVariant("street"); return v; })(), move: camMove(["push", "drift", "orbit"]) }, crowd: ["party", "phones", "candy", "companion", "costume"].includes(actKey) ? crowdFor("street", { area: "seats" }) : null, dress: { activity: actKey } };
          } else {
            const set = ACT.sets.find((x) => x !== "street") || "livingroom";
            S = { set, cam: { frame: "wide", variant: wideVariant(set), move: camMove(["push", "drift"]) }, crowd: set === "livingroom" ? null : crowdFor(set, { area: "seats" }), dress: { activity: actKey } };
            if (set === "livingroom") S.actors = named.filter((c) => c.kind === "person").slice(0, 2).map((c, i) => actorDoing(c.id, "livingroom", i ? "couchR" : "couchL"));
          }
          break;
        }
        case "nickname": case "laugh": {
          const atVenue = beat === "laugh" && shots.some((s) => s.set === "venue") && !afterWin;
          if (atVenue) {
            S = bk % 2 === 0
              ? { set: "venue", crowd: crowdFor("venue", { move: "pointlaugh", sub: "laugh", face: "laugh", hold: null }), cam: { frame: "crowd", variant: bk, move: "pan", dir: side }, actors: [{ id: "hero", spot: "center", move: "idle", face: "sad" }] }
              : { set: "venue", actors: [{ id: "hero", spot: "center", move: "idle", face: "sad" }], crowd: crowdFor("venue", { move: "pointlaugh", sub: "laugh", face: "laugh", hold: null }), cam: { frame: "close", on: ["hero"], move: "push", side } };
          } else {
            const kid = friendId;
            const bullies = [{ id: kid, spot: "meetB", move: "pointlaugh", face: "laugh" }];
            S = bk % 2 === 0
              ? { set: "street", actors: [...bullies, { id: "hero", spot: "meetA", move: "idle", face: "sad" }], crowd: crowdFor("street", { n: 5, move: "pointlaugh", face: "laugh", area: "around", near: "meetB", r0: 1.8, r1: 3.5, hold: null, wear: null }), cam: { frame: "ots", on: ["hero", kid], side }, dress: { activity: actKey } }
              : { set: "street", actors: [{ id: "hero", spot: "meetA", move: "idle", face: "sad" }], cam: { frame: "close", on: ["hero"], move: "push", side }, dress: { activity: actKey } };
          }
          break;
        }
        case "alone": case "habit": case "catch": case "montage": {
          const frames = beat === "catch" ? ["low", "close", "behind", "medium", "wide"] : ["wide", "medium", "close", "behind", "low", "full"];
          const frame = fr(frames);
          const useBedroom = gear.key === "study" && k % 2 === 1;
          if (useBedroom) S = { set: "bedroom", actors: [{ id: "hero", spot: "desk", move: "read", hold: "book", face: "determined" }], cam: { frame: frame === "top" || frame === "behind" ? "wide" : frame, on: ["hero"], move: camMove(), side } };
          else if (gear.key === "running" && k % 2 === 0) S = { set: "street", actors: [{ id: "hero", spot: "walkStart", to: "walkEnd", move: "run", face: "determined" }], cam: { frame: "full", on: ["hero"], move: "drift", side: 1, angle: 0.9 }, dress: { activity: "dark" } };
          else if (beat === "montage" && k % 2 === 1 && gear.venue !== "stage") S = { set: "venue", mood: "night", actors: [{ id: "hero", spot: "shoot", move: gear.move, hold: gear.item, face: "determined", phase: variety }], ball: gear.ball ? { who: "hero", mode: gear.ball === "kick" ? "kick" : gear.ball } : null, cam: { frame: pick(["full", "medium"], bk), on: ["hero"], move: "push", side, angle: 0.9 }, dress: { thing: gear.key, eventName: "Open Court" } };
          else if (gear.ball === "dribble" && (beat === "catch" || bk % 2 === 1)) S = { set: "practice", actors: [heroPractice({ move: "shoot", phase: 0 })], ball: { who: "hero", mode: "shoot", to: "hoop", toY: 8.2 }, cam: { frame: beat === "catch" ? pick(["behind", "low"], bk) : pick(["behind", "full"], bk), on: ["hero"], toward: "hoop", towardY: 6.5, back: 8, up: 1.6, offset: 2.4, move: "push", side }, dress: { thing: gear.key } };
          else S = { set: "practice", actors: [heroPractice({ phase: variety })], ball: gear.ball ? { who: "hero", mode: gear.ball === "kick" ? "wall" : gear.ball } : null, cam: { frame, on: ["hero"], toward: "gear", back: 8, up: 1.6, offset: 2.2, move: frame === "wide" ? "push" : camMove(), side }, fx: gear.fx ? [{ kind: gear.fx, on: "hero" }] : null, dress: { thing: gear.key } };
          if (beat === "habit" || /sweat|tired|hours|every night|day after|again|rain|snow/.test(L.say.toLowerCase())) S.fx = [...(S.fx || []), { kind: "sweat", on: "hero" }];
          break;
        }
        case "event": {
          const ev = { thing: gear.key, eventName: evName };
          if (bk === 0) S = { set: "venue", crowd: crowdFor("venue", { move: "cheer", face: "happy" }), cam: { frame: "wide", variant: 0, move: "drop" }, dress: ev };
          else if (bk % 3 === 1) S = { set: "venue", crowd: crowdFor("venue", { move: ACT.move === "dance" ? "cheer" : ACT.move, holdP: 1, face: "happy" }), cam: { frame: "crowd", variant: bk, move: "pan", dir: side }, dress: ev };
          else S = { set: "venue", actors: [{ id: "hero", spot: "entrance", to: "center", move: "walk", face: "determined" }], crowd: crowdFor("venue", { move: "clap" }), cam: { frame: "full", on: ["hero"], move: "drift", side, angle: 0.9 }, dress: ev };
          S.score = { home: curHome, guest: guestScore };
          break;
        }
        case "crisis": {
          // trouble before any big event (a mystery or backfire story: the town is attacked, sick, in danger) happens
          // in town, not on the court: the people the line names, shocked, with the street crowd behind them
          if (!lines.slice(0, li).some((x) => x.beat === "event")) {
            const tid = ids[0];
            const c = tid ? castById[tid] || extras.get(tid) || {} : {};
            S = tid
              ? { set: "street", actors: [withVerb({ id: tid, spot: "meetB", move: "shock", face: "shock" }, personVerb(L.say, c), c)], crowd: crowdFor("street", { n: 14, move: "shock", face: "shock" }), cam: { frame: fr(["medium", "full", "low"]), on: [tid], move: "push", side } }
              : bk % 2 === 0
                ? { set: "street", crowd: crowdFor("street", { n: 20, move: "shock", face: "shock" }), cam: { frame: "wide", variant: wideVariant("street"), move: "push" } }
                : { set: "street", crowd: crowdFor("street", { n: 20, move: "shock", face: "shock" }), cam: { frame: "crowd", variant: bk + li, move: "pan", dir: side } };
            break;
          }
          const target = ids[0] || friendId;
          const c = castById[target] || extras.get(target) || {};
          const cv = personVerb(L.say, c);
          const act = withVerb({ id: target, spot: cv?.goal ? "hoop" : "friend", move: "shock", face: "worried" }, cv, c);
          // a crisis line that names someone shows them; the scoreboard only on lines about the score
          const aboutScore = scorePair(L.say) || /\bscore|\bpoints?\b|\bgoals?\b|\blosing\b|\bwinning\b/.test(L.say.toLowerCase());
          S = !ids.length && (aboutScore || bk % 3 === 1)
            ? (aboutScore ? { set: "venue", crowd: crowdFor("venue", { move: "shock", face: "worried" }), cam: { frame: "insert", insert: "scoreboard", move: "push" } }
              : { set: "venue", crowd: crowdFor("venue", { move: "shock", face: "worried" }), cam: { frame: "crowd", variant: bk + li, move: "push" } })
            : { set: "venue", actors: [act], crowd: crowdFor("venue", { move: "shock", face: "shock" }), cam: { frame: act.move === "lie" ? "full" : "medium", on: [target], move: "push", side } };
          S.score = { home: curHome, guest: guestScore };
          break;
        }
        case "turn": {
          const v = lastSet === "venue";
          // the realisation: hero's face, then what he sees (the target), then his face again, closer
          // («what he sees» = the goal or hoop: a stage has none, so on a stage it stays on the hero's face)
          const seeIt = bk % 2 === 1 && v && gear.venue !== "stage";
          // on a stage the hero «sees» the hall instead: the crowd holding its breath, between the close-ups
          if (!seeIt && v && gear.venue === "stage" && bk % 2 === 1) { S = { set: "venue", crowd: crowdFor("venue", { move: "watch", face: "shock" }), cam: { frame: "crowd", variant: bk, move: "push" } }; break; }
          S = seeIt
            ? { set: "venue", actors: [{ id: "hero", spot: "shoot", move: "idle", face: "determined" }], cam: { frame: "behind", on: ["hero"], toward: "hoop", towardY: 6.5, back: 11, up: 2.6, offset: 3.6, move: "push", side }, score: { home: curHome, guest: guestScore } }
            : { set: v ? "venue" : "practice", actors: [{ id: "hero", spot: v ? "center" : "practice", move: "idle", face: "determined" }], cam: { frame: bk === 0 ? "close" : "extreme", on: ["hero"], move: "crash", side }, score: { home: curHome, guest: guestScore } };
          break;
        }
        case "win": {
          const action = gear.win;
          const seq = gear.venue === "stage" ? ["low", "full", "crowd", "close"] : gear.ball ? ["behind", "low", "insert", "full", "crowd"] : ["low", "full", "insert", "medium", "crowd"];
          const frame = seq[bk % seq.length];
          const move = action === "shoot" ? "shoot" : action === "kick" ? "kick" : action === "run" ? "run" : action === "proud" ? "proud" : gear.move;
          const target = winNumber;
          const totalWin = lines.filter((x) => x.beat === "win").reduce((acc, x) => acc + Math.max(1, Math.min(3, Math.round((x.timing.t1 - x.timing.t0) / 1.5))), 0);
          // the score climbs over the win shots, but a scoreboard close-up is the payoff: it always shows the final, winning score
          const climbing = Math.round(homeScore + (target - homeScore) * Math.min(1, (bk + 1) / Math.max(1, totalWin)));
          const sc = { from: curHome, to: frame === "insert" ? target : climbing, guest: guestScore };
          curHome = sc.to;
          const hero = { id: "hero", spot: action === "run" ? "entrance" : "shoot", to: action === "run" ? "hoop" : undefined, move, hold: gear.item, face: "determined", ry: Math.PI * 0 };
          const ballSpec = gear.ball === "dribble" ? { who: "hero", mode: "shoot", to: "hoop" } : gear.ball === "kick" ? { who: "hero", mode: "kick" } : null;
          if (frame === "insert") S = { set: "venue", cam: { frame: "insert", insert: "scoreboard", move: "push" }, crowd: crowdFor("venue", { move: "watch", face: "shock" }), score: sc };
          else if (frame === "crowd") S = { set: "venue", crowd: crowdFor("venue", { move: "watch", face: "shock" }), cam: { frame: "crowd", variant: bk, move: "push" }, score: sc };
          else S = { set: "venue", actors: [hero], ball: ballSpec, crowd: crowdFor("venue", { move: "watch", face: "shock" }), cam: { frame, on: ["hero"], toward: "hoop", back: 13, up: 4, offset: 4.5, move: frame === "low" ? "crash" : camMove(["push", "orbit"]), side }, score: sc, fx: gear.fx ? [{ kind: gear.fx, on: "hero" }] : null };
          if (gear.venue === "stage" && bk === totalWin - 1) S = { set: "venue", actors: [{ id: "hero", spot: "center", move: "proud", hold: "trophy", face: "proud" }], crowd: crowdFor("venue", { move: "clap", face: "shock" }), cam: { frame: "low", on: ["hero"], move: "push", side }, fx: [{ kind: "confetti", on: "hero" }] };
          S.flash = k === parts.length - 1 && li + 1 < lines.length && lines[li + 1].beat !== "win";
          afterWin = true;
          break;
        }
        case "silence": {
          S = bk % 2 === 0
            ? { set: "venue", crowd: crowdFor("venue", { move: "watch", face: "shock", hold: null }), cam: { frame: "crowd", variant: bk + 2, move: "push", amt: 0.4, still: true }, score: { home: curHome, guest: guestScore } }
            : { set: "venue", crowd: crowdFor("venue", { move: "watch", face: "shock" }), cam: { frame: "wide", variant: 1, move: "push", amt: 0.4, still: true }, actors: [{ id: "hero", spot: gear.venue === "stage" ? "center" : "shoot", move: "stand", face: "neutral" }], score: { home: curHome, guest: guestScore } };
          break;
        }
        case "line": {
          const sp = who || ids[0] || friendId;
          const venueNow = afterWin && !afterFlip;
          const set = venueNow ? "venue" : "street";
          const spA = venueNow ? "mid" : "meetA", spB = venueNow ? "friend" : "meetB";
          const face = verb?.face || (venueNow ? "shock" : "neutral");
          S = bk % 2 === 0
            ? { set, actors: [{ id: sp, spot: spB, move: "talk", talk: true, face, turnTo: "hero" }, { id: "hero", spot: spA, move: "idle", face: "neutral", turnTo: sp }], cam: { frame: "ots", on: ["hero", sp], side }, crowd: venueNow ? crowdFor("venue", { move: "watch", face: "shock" }) : null }
            : { set, actors: [{ id: sp, spot: spB, move: "talk", talk: true, face, ry: venueNow ? -0.64 : undefined }], cam: { frame: "close", on: [sp], move: "push", side } };
          S.score = { home: curHome, guest: guestScore };
          break;
        }
        case "answer": {
          const venueNow = afterWin && !afterFlip;
          S = { set: venueNow ? "venue" : "street", actors: [{ id: "hero", spot: venueNow ? "mid" : "meetA", move: "talk", talk: true, face: "smug", ry: venueNow ? 2.5 : undefined }], cam: { frame: "low", on: ["hero"], move: "push", amt: 0.6, side }, score: { home: curHome, guest: guestScore }, crowd: venueNow ? crowdFor("venue", { move: "watch", face: "shock" }) : null };
          break;
        }
        case "flip": {
          afterFlip = true;
          const targets = ids;
          if (!targets.length) {
            S = { set: "street", cam: { frame: "wide", variant: wideVariant("street"), move: "push" }, crowd: men.dark ? null : crowdFor("street", { n: 20, move: men.lookUp ? "watch" : gear.move, hold: men.lookUp ? null : gear.item, holdP: 1, wear: null, face: men.lookUp ? "happy" : "determined", area: "seats" }), dress: { activity: men.dark ? "sleep" : "practice" } };
            if (!men.dark && bk % 2 === 0) S.cam = { frame: "crowd", variant: bk, move: "pan", dir: side };
          } else {
            const tid = targets[k % targets.length];
            const c = castById[tid] || extras.get(tid) || {};
            const own = withVerb({ id: tid, spot: "practice", move: gear.move, hold: gear.item, face: "determined", wear: null }, personVerb(L.say, c), c);
            let set = "practice";
            if (own.move === "run") { set = "street"; own.spot = "walkStart"; own.to = "walkEnd"; own.hold = null; }
            else if (own.move === "pushup" || own.move === "lift") { set = c.roleKey === "grandma" || c.roleKey === "grandpa" ? "livingroom" : "practice"; own.spot = set === "livingroom" ? "floor" : "practice"; own.hold = own.move === "lift" ? "dumbbell" : null; }
            if (c.kind === "dog") { set = "yard"; Object.assign(own, { spot: "center", move: "jump", hold: null }); }
            // a runner on the street is filmed from the road side (never from the yards and trees)
            S = { set, actors: [own], ball: gear.ball && own.move === gear.move && c.kind !== "dog" ? { who: tid, mode: gear.ball === "kick" ? "wall" : gear.ball } : null, cam: { frame: own.to ? "full" : fr(["medium", "full", "close"]), on: [tid], move: own.to ? "drift" : camMove(), side: own.to ? 1 : side, angle: own.to ? 0.9 : undefined }, fx: [{ kind: "sweat", on: tid }], dress: { thing: gear.key, activity: "practice" } };
          }
          break;
        }
        case "twist": {
          const targets = ids;
          if (targets.length) {
            const tid = targets[k % targets.length];
            const c = castById[tid] || extras.get(tid) || {};
            if (c.kind === "dog" && /goal|keeper|player|team|champion|best/.test(L.say.toLowerCase())) {
              S = { set: "venue", actors: [{ id: tid, spot: "hoop", dz: gear.venue === "field" ? -2 : 0, move: "jump", wear: ACT.wear, ry: Math.PI }], cam: { frame: pick(["medium", "full", "close", "low"], bk), on: [tid], move: "push", side, angle: 0.2 + 0.25 * (bk % 2) }, fx: [{ kind: "sparkle", on: tid }], dress: { thing: gear.key, eventName: evName } };
            } else {
              const [set, spot] = c.kind === "fish" ? ["yard", "table"] : homeOf(c.roleKey || "", actKey);
              const actors = [actorDoing(tid, set, spot, { face: "happy" })];
              if (men.hero) actors.push({ id: "hero", spot: set === "yard" ? "lawnL" : "center", move: actKey === "party" ? "dance" : ACT.move, hold: ACT.hold, face: "happy", wear: ACT.wear });
              S = { set, actors, cam: { frame: fr(["medium", "close"]), on: [tid], move: "push", side }, fx: [{ kind: "sparkle", on: tid }], dress: { activity: actKey } };
            }
          } else {
            S = { set: "practice", actors: [{ id: "hero", spot: "practice", move: "shrug", face: "smug" }], cam: { frame: "medium", on: ["hero"], move: "push", side } };
          }
          if (li === lines.length - 1 && k === parts.length - 1) S.fadeOut = 0.45;
          break;
        }
        case "outro": {
          S = { set: "practice", actors: [{ id: "hero", spot: "practice", move: "wave", face: "happy" }], cam: { frame: "close", on: ["hero"], move: "push", side }, fadeOut: li === lines.length - 1 ? 0.45 : 0 };
          break;
        }
        default: S = { set: "street", cam: { frame: "wide", move: "push" }, dress: { activity: actKey } };
      }
      // night words outside the venue keep the night; the venue keeps its own light
      if (ACT.mood && S.set !== "venue" && !["alone", "habit", "catch", "montage", "flip"].includes(beat)) S.mood = ACT.mood;
      if (dayNow && S.set !== "venue" && S.set !== "livingroom" && S.set !== "bedroom" && S.set !== "classroom") S.mood = "day";
      // a storm stays (dark sky + rain) in every outdoor shot until the story says it cleared
      if (stormNow && !["livingroom", "bedroom", "classroom"].includes(S.set)) { S.mood = "night"; if (!(S.fx || []).some((f) => f.kind === "rain")) S.fx = [...(S.fx || []), { kind: "rain", on: (S.actors && S.actors[0]?.id) || "hero" }]; }
      if (S.set === "venue" && !S.dress) S.dress = { thing: gear.key, eventName: evName };
      const said = tm.words.filter((w) => w.t0 >= a - 0.01 && w.t0 < b).map((w) => w.word.toLowerCase()).join(" ");
      const onWho = (S.actors && S.actors[0]?.id) || "hero";
      if (/\brain|\bstorm|\bthunder|\bpour/.test(said) || (sky.includes("storm") && k === parts.length - 1)) S.fx = [...(S.fx || []), { kind: "rain", on: onWho }];
      if (/\bsnow/.test(said)) S.fx = [...(S.fx || []), { kind: "snow", on: onWho }];
      if (/mosquito|\bbugs?\b|\bflies\b/.test(said)) S.fx = [...(S.fx || []), { kind: "bugs", on: onWho }];
      shots.push({ t0: a, t1: b, beat, line: li, ...S, about: k === 0 ? { ...about } : { ...about, line: undefined } });
      wordsOf.set(shots[shots.length - 1], said);   // the words heard in this shot (not saved)
      { const mh = mentionsOf(said, beat), here = { who: mh.ids.filter((id) => id !== "hero"), things: pieces.filter((p) => saysPiece(p, said)).map((p) => p.name) };
        if (here.who.length || here.things.length) shots[shots.length - 1].about.here = here; }
      lastFrame = S.cam?.frame || ""; lastSet = S.set;
    });

    // captions: a short phrase at a time (up to 4 words, a break at every comma or full stop), small and low on the
    // screen: the picture is the star, the words only support it (her note 2026-12-02: the viral originals do this)
    const ws = tm.words.map((w) => ({ ...w, text: clean(w.word).toUpperCase() })).filter((w) => w.text);
    let chunk = null;
    const flush = () => { if (chunk) { captions.push(chunk); chunk = null; } };
    for (let wi = 0; wi < ws.length; wi++) {
      const w = ws[wi];
      // a sound word (chanted on the beat): the real sound plays and the word is stamped in gold
      if (w.soundWord) { flush(); captions.push({ t0: w.t0, t1: w.t1, text: w.text.replace(/[^A-Z]/g, ""), sound: true, y: 0.27 }); continue; }
      const key = w.word.toLowerCase().replace(/[^a-z0-9']/g, "").replace(/'s$/, "");
      const hl = /\d/.test(w.text) || nameWords.has(key);
      if (!chunk) chunk = { t0: Math.max(0, w.t0 - 0.06), t1: w.t1 - 0.06, text: w.text, words: [{ text: w.text, hl }] };
      else { chunk.text += " " + w.text; chunk.t1 = w.t1 - 0.06; chunk.words.push({ text: w.text, hl }); }
      if (chunk.words.length >= 4 || chunk.text.length >= 18 || /[.,!?;:…]["”]?$/.test(w.word.trim())) flush();
    }
    flush();
    // sound cues for this line
    const cue = (t, kind, gain) => events.push({ t: +t.toFixed(3), kind, ...(gain ? { gain } : {}) });
    if (beat === "laugh" || (men.laugh && beat !== "nickname")) cue(tm.t0 + 0.05, "laugh", 1.4);
    if (beat === "nickname") cue(tm.t0 + 0.2, "laugh", 0.6);
    if (beat === "silence") cue(tm.t0, "stop");
    // every sound word gets its real sound, in any beat (catch lines, «Swish, swish. Thirty points…» in the win)
    { const snd = gear.winSfx || gear.sfx || "catch"; tm.words.filter((w) => w.soundWord).forEach((w) => events.push({ t: +(w.t0 + 0.02).toFixed(3), kind: snd, gain: 1.5, snd: true })); }
    if (beat === "event") cue(tm.t0, "cheer", 0.7);
    if (beat === "win" && gear.winSfx) tm.words.filter((w) => !w.soundWord && /goal|score/i.test(w.word)).forEach((w) => cue(w.t0 + 0.04, gear.winSfx, 1.5));
    if ((beat === "win" && li + 1 < lines.length && lines[li + 1].beat !== "win" && lines[li + 1].beat !== "silence") || (beat === "flip" && men.cheer)) cue(tm.t1 - 0.2, "cheer");
    if (beat === "twist" && li === lines.length - 1) cue(tm.t0 + 0.1, "sparkle");
    if (["rule", "example", "cast"].includes(beat) && ACT.sfx && (actCues = (actCues || 0) + 1) <= 2) cue(tm.t0 + 0.15, ACT.sfx, 1.2);
    if (["alone", "habit", "montage"].includes(beat) && gear.sfx) cue(tm.t0 + 0.3, gear.sfx, 0.8);
  }

  // pieces the story designed itself (parts lists): companions beside everybody except the hero (the hero gets one when
  // a late line says «my <piece>»), costumes on every head except the hero's, a prop in the hand of whoever the line is
  // about, a big piece in the middle of the shot when the line names it
  const heroHas = {};
  for (const sh of shots) {
    const say = lines[sh.line]?.say || "";
    const ids = (sh.actors || []).map((x) => x.id);
    sh.pieces = [];
    for (const p of pieces) {
      if (p.use === "companion" || p.use === "costume") {
        // the hero's own one arrives only when a line says «my <piece>» (my dragon, my new dragon) late in the story
        const mine = new RegExp(`\\bmy\\s+(?:\\w+\\s+)?${String(p.name).toLowerCase()}`, "i").test(say);
        if (mine && (sh.line >= lines.length * 0.55 || ["win", "flip", "twist"].includes(sh.beat))) heroHas[p.name] = true;
        const on = ids.filter((id) => (id !== "hero" || heroHas[p.name]) && (castById[id]?.kind || extras.get(id)?.kind || "person") === "person");
        const mode = p.use === "costume" ? "head" : "beside";
        // a companion shows in roomy shots, and in any shot whose line names it: then the shot is filmed full so the
        // companion stands in the picture beside its owner (a medium or close-up belongs to the face)
        const named = saysPiece(p, say);
        if (mode === "beside" && on.length && named && ["medium", "close", "extreme", "low", "ots"].includes(sh.cam?.frame)) sh.cam = { ...sh.cam, frame: "full" };
        // size words in the line: «a tiny dragon» is small, «a dragon the size of a bus» is huge
        // and the shot whose words name it makes it the STAR (her note 2026-12-02: «whenever he says something, he shows
        // it»): bigger, at the owner's depth, sized the way the words say
        const towers = named && /\bbigger than (?:a|an|the|his|her|their|our|my)?\s*(house|home|bus|truck|school|building|tree|tower|church)\b/i.test(say);
        const sizeW = named && /\b(tiny|little|small|mini|baby)\b/i.test(say) ? 0.5 : towers ? 3.0 : named && /\b(huge|giant|enormous|massive|size of an? (bus|house|truck|car|elephant))\b/i.test(say) ? 1.9 : named && mode === "beside" ? 1.5 : null;
        if (on.length && (mode === "head" || named || ["wide", "crowd", "group", "top"].includes(sh.cam?.frame))) sh.pieces.push({ name: p.name, on, mode, ...(sizeW ? { scale: sizeW } : {}), ...(named && mode === "beside" ? { star: true } : {}), excited: ["win", "flip", "event"].includes(sh.beat) });
        if (towers && on.length) sh.cam = { ...sh.cam, frame: "full", dist: 1.7 };
        if (named && p.use === "costume" && p.wear === "back" && on.includes(sh.cam?.on?.[0])) sh.cam = { ...sh.cam, angle: 1.35 };
        if (sh.crowd) sh.pieces.push({ name: p.name, on: "crowd", mode });
        // a piece worn on the back (a cape) hides behind its wearer when filmed from the front: film them from the side
        if (p.use === "costume" && p.wear === "back" && on.includes(sh.cam?.on?.[0]) && ["medium", "full", "low", "group"].includes(sh.cam?.frame) && sh.cam.angle == null) sh.cam = { ...sh.cam, angle: 1.0 };
      } else if (p.use === "prop" && saysPiece(p, say) && ids[0]) sh.pieces.push({ name: p.name, on: [ids[0]], mode: "hand" });
      else if (p.use === "big" && saysPiece(p, say) && (saysPiece(p, wordsOf.get(sh) || "") || !shots.some((o) => o.line === sh.line && saysPiece(p, wordsOf.get(o) || "")))) { sh.pieces.push({ name: p.name, mode: "big", spot: "center" }); sh.cam = { frame: "piece", variant: sh.line, move: "push" }; }
    }
  }

  const kept = addWhooshes(shots, events);

  // music sections from beats
  const kindOf = { hook: "night", rule: "night", example: "night", cast: "night", nickname: "night", alone: "montage", habit: "montage", catch: "montage", montage: "montage", event: "event", laugh: "event", crisis: "tension", turn: "tension", win: "win", silence: "silence", line: "silence", answer: "silence", flip: "flip", twist: "end", outro: "end" };
  for (const s of shots) {
    const kind = kindOf[s.beat] || "night";
    const prev = sections[sections.length - 1];
    if (prev && prev.kind === kind) prev.t1 = s.t1; else sections.push({ t0: prev ? prev.t1 : 0, t1: s.t1, kind });
  }
  if (sections.length) { sections[0].t0 = 0; sections[sections.length - 1].t1 = total; }
  // hold the last shot to the end, first shot from 0
  if (shots.length) { shots[0].t0 = 0; shots[shots.length - 1].t1 = total; }
  for (let i = 1; i < shots.length; i++) shots[i - 1].t1 = shots[i].t0;

  const allCast = [...cast.map((c) => ({ id: c.id, kind: c.kind || "person", role: c.isHero ? c.role : c.role, name: c.name })), ...[...extras.values()].map((c) => ({ id: c.id, kind: c.kind, role: c.role, name: c.name }))];
  // variety (her note 2026-12-02: «you always do the same recipe, ours look identical»): never the same framing twice
  // in a row, and a framing used two shots ago is not reused at the start of a new line; the rotation adds the views
  // the draft rarely picks (from below, from above, over the shoulder)
  // A shot whose words name the story's piece keeps its framing: showing what is said comes before variety.
  const ROTATE = ["low", "full", "medium", "ots", "close"];
  for (let i = 1; i < shots.length; i++) {
    const b = shots[i].cam; if (!b || ["insert", "piece", "crowd", "behind", "wide", "top"].includes(b.frame)) continue;
    if (shots[i].pieces?.some((q) => q.star) || shots[i].about?.here?.things?.length) continue;
    const prev = shots[i - 1].cam?.frame, prev2 = i > 1 ? shots[i - 2].cam?.frame : null, newLine = shots[i].line !== shots[i - 1].line;
    if (b.frame !== prev && !(newLine && b.frame === prev2)) continue;
    const ok = (f) => f !== prev && f !== prev2 && (f !== "ots" || (b.on || []).length > 1 || (shots[i].actors || []).length > 1) && !(f === "wide" && shots[i].pieces?.some((q) => q.star));
    const f = ROTATE.slice(i % ROTATE.length).concat(ROTATE.slice(0, i % ROTATE.length)).find(ok);
    if (f) { shots[i].cam = { ...b, frame: f, ...(f === "ots" && (b.on || []).length < 2 ? { on: [b.on?.[0], ...(shots[i].actors || []).map((x) => x.id).filter((id) => id !== b.on?.[0])].slice(0, 2) } : {}) }; }
  }
  // the story's own words inside the world (her note: the viral originals show name tags, banners, a security camera):
  // the nickname on a poster, the big day on a banner, and a night alone seen by a security camera
  const firstOf = (b) => shots.find((sh) => sh.beat === b);
  const nick = String(story.hero?.nickname || "").trim(), nShot = firstOf("nickname"), eShot = firstOf("event"), aShot = firstOf("alone");
  if (nick && nShot && nShot.cam?.on?.length) nShot.sign = nick.toUpperCase();
  if (evName && eShot && eShot.cam?.on?.length) eShot.sign = String(evName).replace(/^the\s+/i, "").toUpperCase();
  if (aShot) aShot.look = "cctv";
  // a phrase stays up until the next one starts (no blink in the short pauses between words)
  for (let i = 0; i + 1 < captions.length; i++) if (!captions[i].sound && captions[i + 1].t0 - captions[i].t1 < 0.4) captions[i].t1 = captions[i + 1].t0;
  const plan = { fps, duration: total, seed, story: { activity: actKey, thing: gear.key, eventName: evName }, cast: allCast, shots, captions, crowdSize: 36, pieces };
  const lens = shots.map((s) => s.t1 - s.t0).sort((x, y) => x - y);
  const words = voice.lines.reduce((a, l) => a + l.words.filter((w) => !w.soundWord).length, 0);
  const report = { seconds: +total.toFixed(1), shots: shots.length, medianShot: +lens[Math.floor(lens.length / 2)].toFixed(2), wordsPerMin: Math.round((words / voice.duration) * 60), words, activity: actKey, gear: gear.key, sets: [...new Set(shots.map((s) => s.set))] };
  return { plan, sound: { sections, events: kept }, report };
}

// whooshes on changes of place (sparse: ≥ 2.5 s apart, max 1 in 3 changes), then one cue at a time: cues closer than
// 0.6 s to the previous one are dropped (a sound word's own sound always stays: they come 0.42 s apart on purpose)
export function addWhooshes(shots, events0) {
  const events = events0.filter((e) => e.kind !== "whoosh");
  let changes = 0, lastWhoosh = -10;
  for (let i = 1; i < shots.length; i++) if (shots[i].set !== shots[i - 1].set) { changes++; if (changes % 3 === 1 && shots[i].t0 - lastWhoosh > 2.5 && !events.some((e) => Math.abs(e.t - shots[i].t0) < 0.6)) { events.push({ t: +(shots[i].t0 - 0.12).toFixed(3), kind: "whoosh", gain: 0.6 }); lastWhoosh = shots[i].t0; } }
  events.sort((a, b) => a.t - b.t);
  const kept = []; for (const e of events) if (e.snd || !kept.length || e.t - kept[kept.length - 1].t >= 0.6) kept.push(e);
  return kept;
}
