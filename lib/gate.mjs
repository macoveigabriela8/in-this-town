// The story gate: 12 checks measured on the 12 biggest "In This Town" shorts (2.0M-36.7M views).
// A story must pass at least 11 before anything is drawn. Every check says what to fix, in plain words.
import { normBeat } from "./timeline.mjs";

const NUMBER_WORDS = /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|dozen)\b/gi;
const ROLES = /\b(grand ?ma|grand ?pa|granny|mom|mum|dad|mother|father|sister|brother|baby|mayor|teacher|principal|mail ?man|postman|coach|dog|cat|goldfish|fish|chef|baker|doctor|nurse|police|cop|neighbou?r|shop|store|school|bus|church|library|hospital|bakery|park)\b/gi;
const FAMILY = /\b(grand ?ma|grand ?pa|granny|mom|mum|dad|mother|father|sister|brother|cousin|aunt|uncle|baby|dog|cat|pet|goldfish)\b/i;
const STOP = new Set("that this with from they them their there then than were what when where which while have has had been being into onto over about after before every everybody everyone nobody only just like your yours mine because still even ever never always town night day said told asked again some more most very really here".split(" "));
const BANNED = /\b(roblox|robux|minecraft|fortnite|youtube|tiktok)\b/i;

const words = (s) => String(s).toLowerCase().match(/[a-z0-9']+/g) || [];
// a line made only of sound words («Tap. Tap. Tap.», «Swish swish swish») sounds robotic when a voice says it
const SOUNDS = new Set("swish swoosh whoosh thump thud bonk bank boom bang pop splash crack smack wham pow clang ding buzz zoom slam boing kick tap clack whack snap hush huss bounce click".split(" "));
const soundOnly = (s) => { const w = words(s); return w.length > 0 && w.every((x) => SOUNDS.has(x)); };
const nouns = (s) => words(s).filter((w) => w.length >= 4 && !STOP.has(w)).map((w) => w.replace(/'s$/, "").replace(/s$/, ""));

export function checkStory(story) {
  const out = [];
  const lines = (story.lines || []).map((l) => ({ ...l, beat: normBeat(l.beat), say: String(l.say || "") }));
  const all = lines.map((l) => l.say).join(" ");
  const nWords = words(all).length;
  const add = (id, name, ok, fix) => out.push({ id, name, ok: !!ok, fix: ok ? "" : fix });
  const idx = (pred) => lines.findIndex(pred);
  const cut = (f) => Math.floor(lines.length * f);

  // 1 hook
  const first = lines[0]?.say || "";
  add(1, "Hook: line 1 = «In this town, everybody … except me.» (≤ 15 words)",
    /^in this town,?\s+everybody\b/i.test(first) && /except me/i.test(first) && words(first).length <= 15,
    "Start with exactly: «In this town, everybody <does X>, except me.» in 15 words or fewer.");

  // 2 mechanics / price in the first ~15 s (≈ 60 words)
  let wc = 0, ruleEarly = false;
  for (const l of lines) { if (wc > 60) break; if (l.beat === "rule") ruleEarly = true; wc += words(l.say).length; }
  add(2, "The rule's mechanics or price within ~15 s", ruleEarly,
    "Within the first 60 words add a «rule» line that shows HOW the town does it or what it costs (when, how often, what happens if you don't).");

  // 3 the town adapts: ≥ 4 absurd, concrete examples with everyday roles
  const exLines = lines.filter((l) => l.beat === "example" || l.beat === "rule");
  const roles = new Set((exLines.map((l) => l.say).join(" ").match(ROLES) || []).map((r) => r.toLowerCase().replace(/\s/g, "")));
  add(3, "The town adapts: ≥ 4 drawable examples with everyday roles", lines.filter((l) => l.beat === "example").length >= 4 && roles.size >= 3,
    `Write at least 4 «example» lines, each one absurd + concrete + drawable, using everyday roles (grandma, mailman, mayor, teacher, dog, school...). Now: ${lines.filter((l) => l.beat === "example").length} examples, roles ${[...roles].join(", ") || "none"}.`);

  // 4 hero = the exception, first person, with an insult nickname
  const nick = String(story.hero?.nickname || "").trim();
  const firstPerson = lines.filter((l) => /\b(i|me|my|i'm|myself)\b/i.test(l.say)).length / Math.max(1, lines.length);
  add(4, "The hero is the exception: a kid, first person, with an insult nickname", nick && all.toLowerCase().includes(nick.toLowerCase()) && firstPerson >= 0.25,
    nick ? `Use «${nick}» in a line (other kids call the hero that) and tell the story as «I».` : "Give the hero an insult nickname from other kids (story.hero.nickname, e.g. «Grass Boy») and use it in a «nickname» line.");

  // 5 small named cast 2-4 with one family member
  const cast = story.cast || [];
  const castNamed = cast.filter((c) => { const first = String(c.name || "").split(/\s+/).find((w) => w.length > 2 && !/^(grandma|grandpa|mayor|mr|mrs|ms|coach|aunt|uncle|the|old)$/i.test(w)) || c.name; return new RegExp(`\\b${String(first).replace(/[^\w]/g, "")}`, "i").test(all); });
  add(5, "Small named cast of 2-4 with a family member", cast.length >= 2 && cast.length <= 4 && cast.some((c) => FAMILY.test(`${c.role} ${c.name}`)) && castNamed.length >= Math.min(2, cast.length),
    `Name 2-4 people (one family: sister, grandma, mom, a pet...) and say each name in the story. Now: ${cast.length} in cast, ${castNamed.length} named in lines.`);

  // 6 planted habit early that saves the day later
  const hi = idx((l) => l.beat === "habit");
  const habitWords = nouns(`${story.habit || ""} ${hi >= 0 ? lines[hi].say : ""}`);
  const later = lines.slice(Math.max(hi + 1, cut(0.5))).filter((l) => ["turn", "win", "crisis"].includes(l.beat)).map((l) => l.say).join(" ");
  const pays = habitWords.some((w) => nouns(later).includes(w));
  add(6, "A planted habit in the first half that saves the day later", hi >= 0 && hi <= cut(0.5) && pays,
    hi < 0 ? "Add a «habit» line in the first half: something the hero does that looks useless (then the turn or the win must use it, same key word)." : "The turn/win must reuse the habit's key word (the habit has to be what wins).");

  // 7 escalation with specific numbers (≥ 3)
  const nums = (all.match(/\b\d+\b/g) || []).length + (all.match(NUMBER_WORDS) || []).length;
  add(7, "Specific numbers (≥ 3)", nums >= 3, `Use at least 3 specific numbers (level 300, 100 kicks a night, 4 to 0). Now: ${nums}.`);

  // 8 a public crisis: the big moment where the town laughs / someone is in danger
  add(8, "A public crisis: the big event + the town laughs or someone is in danger", lines.some((l) => l.beat === "event") && lines.some((l) => l.beat === "laugh" || l.beat === "crisis"),
    "Add the big public «event» (a game, a show, a contest) and a «laugh» or «crisis» line (the crowd laughs at the hero, the team is losing, someone needs help).");

  // 9 the turn: «that's when I realized…»
  add(9, "The turn: «That's when I realized…»", lines.some((l) => /that'?s when i (realized|realised|knew|saw|noticed|understood|figured|remembered)/i.test(l.say)),
    "Add a «turn» line starting «That's when I realized…» that finds the way out (the planted habit).");

  // 10 a rhythm device: a repeated line or a countdown
  const counts = {};
  for (const l of lines) { const k = l.say.toLowerCase().replace(/[^a-z ]/g, "").trim(); counts[k] = (counts[k] || 0) + 1; }
  const repeated = Object.entries(counts).some(([k, c]) => c >= 2 && !soundOnly(k));
  const countdown = /(\d+)[^\d]+(\d+)[^\d]+(\d+)/.test(all) && (() => { const ns = (all.match(/\b\d+\b/g) || []).map(Number); for (let i = 2; i < ns.length; i++) if (ns[i - 2] > ns[i - 1] && ns[i - 1] > ns[i]) return true; return false; })();
  add(10, "A rhythm device: a repeated line or a countdown", repeated || countdown,
    "Repeat one short SPOKEN line at least twice («One more kick. Then one more.», «And nobody looked up.») as «catch» lines, or count down (300, 250, 200…).");

  // 11 the town changes because of the hero
  const wi = idx((l) => l.beat === "win");
  add(11, "The town changes because of the hero (after the win)", lines.some((l, i) => l.beat === "flip" && i > wi && wi >= 0),
    "After the win add «flip» lines: the whole town now does the hero's thing (name the cast doing it).");

  // 12 last line = a joke callback to an early detail
  const last = lines[lines.length - 1]?.say || "";
  const early = lines.slice(1, Math.max(3, cut(0.4))).map((l) => l.say).join(" ");
  const shared = nouns(last).filter((w) => nouns(early).includes(w));
  add(12, "Last line = a joke callback to an early detail", lines[lines.length - 1]?.beat === "twist" && shared.length > 0,
    "End with a «twist» line that calls back a silly detail from the first 40% (same key word), as a joke.");

  const score = out.filter((c) => c.ok).length;
  const estSeconds = Math.round((nWords / 245) * 60 + lines.length * 0.15);
  const warn = [];
  if (nWords < 290) warn.push(`Too short: ${nWords} words (≈ ${estSeconds} s). Aim 300-480 words (75-120 s).`);
  if (nWords > 520) warn.push(`Too long: ${nWords} words (≈ ${estSeconds} s). Aim 300-480 words.`);
  const longOnes = lines.filter((l) => words(l.say).length > 18);
  if (longOnes.length) warn.push(`Split long lines (> 18 words): ${longOnes.map((l) => `«${l.say.slice(0, 40)}…»`).join(" ")}`);
  if (BANNED.test(all)) warn.push("Remove brand or game names (no Roblox, Robux or other brands in the story).");
  // the example is a shape, not lines to copy
  const EXAMPLE_BITS = [/brickton/i, /rain\.?\s*snow\.?\s*mosquito/i, /running laps/i, /push ?ups?/i, /lay down in the goal/i, /grass boy/i, /tiny dent/i, /level three hundred/i];
  const isExample = story.title === "Everybody games all night except me";
  const copied = isExample ? [] : EXAMPLE_BITS.filter((re) => re.test(all)).map((re) => all.match(re)[0]);
  if (copied.length) warn.push(`Copied from the example: ${copied.map((c) => `«${c}»`).join(", ")}. Write your own details.`);
  // words the town cannot draw: every line is filmed, so a line about a hill, a kitchen or riding a dragon becomes an
  // empty shot. Say it with what STORY.md lists, or design a piece (a piece stands beside people: it can't be ridden)
  const UNDRAWABLE = [[/\b(hills?|mountains?|cliffs?|slopes?)\b/i, "a hill"], [/\b(rivers?|lakes?|beach|ocean|sea|pool party)\b/i, "water"], [/\b(kitchen|fridge|bathroom|supermarket|mall|airport)\b/i, "that room or building"],
    [/\b(rides?|riding|rode)\b|\bon the back of\b|\bon (his|her|their|my) (dragon|robot|unicorn)\b/i, "riding something"], [/\b(flies|flew|fly|flying) to\b/i, "a person flying somewhere"], [/\b(breathes?|breathing|sneezes?) fire\b|\bon fire\b|\bflames?\b/i, "fire"],
    [/\bup to (my|his|her) (knees|waist)\b/i, "deep snow or water"], [/\b(car|truck|bus|train|plane) (ride|trip)\b|\bdrives?\b|\bdrove\b/i, "driving"]];
  const undrawable = [];
  for (const l of lines) for (const [re, what] of UNDRAWABLE) { const m = String(l.say).match(re); if (m) undrawable.push(`«${m[0]}» (${what}) in «${l.say.slice(0, 50)}»`); }
  if (undrawable.length) warn.push(`The town can't draw these, so their shots come out empty: ${undrawable.join("; ")}. Rewrite each with a person doing something, a place or a weather word from STORY.md, or a piece standing beside someone.`);
  const sl = lines.filter((l) => soundOnly(l.say));
  if (sl.length) warn.push(`Sound-word lines sound robotic (${sl.map((l) => `«${l.say}»`).join(" ")}): cut them, the real sound plays by itself. For rhythm, repeat a short spoken line instead.`);
  // pieces the story designs itself (parts lists): plain-words problems, so the writer can fix them before drawing
  const SH = ["box", "ball", "cone", "cylinder", "egg", "ring", "wing"], MO = ["flap", "bob", "spin", "wag", "glow", "pulse", "none"];
  for (const pc of story.pieces || []) {
    const n = pc?.name || "?", ids = new Set();
    if (!pc?.name) warn.push("A piece has no name: use the word the story says («dragon»).");
    if (!["companion", "costume", "prop", "big"].includes(pc?.use)) warn.push(`Piece «${n}»: use must be companion, costume, prop or big.`);
    if (!Array.isArray(pc?.parts) || pc.parts.length < 2 || pc.parts.length > 60) warn.push(`Piece «${n}»: give it 2-60 parts.`);
    if (pc?.wear && !["head", "back"].includes(pc.wear)) warn.push(`Piece «${n}»: wear must be head or back.`);
    if (pc?.use === "costume" && pc.wear !== "back" && /\b(cape|cloak|wings?|backpack|jetpack|shell|tail)\b/i.test(n)) warn.push(`Piece «${n}» belongs on the back: add "wear": "back" and design it hanging down from its top (STORY.md, pieces).`);
    for (const [i, q] of (pc?.parts || []).entries()) {
      if (!SH.includes(q.shape)) warn.push(`Piece «${n}» part ${i + 1}: shape must be ${SH.join(" / ")}.`);
      if (q.parent && !ids.has(q.parent)) warn.push(`Piece «${n}» part ${i + 1}: parent «${q.parent}» must be listed before it.`);
      if (q.motion && !MO.includes(q.motion)) warn.push(`Piece «${n}» part ${i + 1}: motion must be ${MO.join(" / ")}.`);
      if (q.id) ids.add(q.id);
    }
    if (pc?.name && !lines.some((l) => new RegExp(`\\b${String(pc.name).toLowerCase()}`, "i").test(l.say))) warn.push(`Piece «${n}» is never named in a line, so it never shows: say «${n}» in the lines where it appears.`);
  }
  if (lines.length < 20) warn.push(`Only ${lines.length} lines: short lines make fast cuts; aim 26-45 lines.`);
  return { score, pass: score >= 11 && nWords >= 250 && !BANNED.test(all), checks: out, words: nWords, estSeconds, warnings: warn, copied };
}

export function printGate(r, log = console.log) {
  log(`Story gate: ${r.score}/12 ${r.pass ? "PASS" : "FAIL (need 11, rewrite before drawing)"} · ${r.words} words · ≈ ${r.estSeconds} s`);
  for (const c of r.checks) log(`  ${c.ok ? "✓" : "✗"} ${c.id}. ${c.name}${c.ok ? "" : `\n      fix: ${c.fix}`}`);
  for (const w of r.warnings) log(`  ! ${w}`);
}
