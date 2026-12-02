// The story gate: 13 checks measured on the 17 viral «everybody … except me» shorts (1.0M-8.5M views) and the 12
// biggest "In This Town" shorts. A story must pass at least 12 before anything is drawn. Every check says what to fix, in plain words.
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

  // the shape: grind (the hero trains, wins the big event, the town copies), mystery (why not me? clues, danger,
  // the reveal), backfire (the town's own thing goes wrong, the hero's difference saves it). Measured on the 17
  // viral «except me» shorts: only 5 are grind; the 4 biggest are mystery or backfire.
  const shape = ["grind", "mystery", "backfire"].includes(story.shape) ? story.shape : lines.some((l) => l.beat === "event") ? "grind" : "mystery";

  // 1 hook
  const first = lines[0]?.say || "";
  add(1, "Hook: line 1 = «In this town, everybody … except me.» (≤ 15 words)",
    /^in this town,?\s+(everybody|everyone)\b/i.test(first) && /except me/i.test(first) && words(first).length <= 15,
    "Start with exactly: «In this town, everybody <does X>, except me.» in 15 words or fewer.");

  // 2 the rule is a world: how you get it, the kinds, what it costs (2+ rule lines in the first third)
  const ruleEarly = lines.slice(0, Math.max(4, cut(0.35))).filter((l) => l.beat === "rule").length;
  add(2, "The rule is a world: 2+ «rule» lines early (how you get it, the kinds, the price)", ruleEarly >= 2,
    `In the first third add «rule» lines that build the world: the ritual (when and how you get it), the kinds or levels, and what happens if you break it or don't have it. Now: ${ruleEarly}.`);

  // 3 the town lives with it: ≥ 3 absurd, concrete examples with everyday roles
  const exLines = lines.filter((l) => l.beat === "example" || l.beat === "rule");
  const roles = new Set((exLines.map((l) => l.say).join(" ").match(ROLES) || []).map((r) => r.toLowerCase().replace(/\s/g, "")));
  const nEx = lines.filter((l) => l.beat === "example").length;
  add(3, "The town lives with it: ≥ 3 drawable examples with everyday roles", nEx >= 3 && roles.size >= 3,
    `Write 3-5 «example» lines, each absurd + concrete + drawable, with everyday roles (grandma, mailman, mayor, teacher, dog...), the wildest last («Even the goldfish has one.»). Now: ${nEx} examples, roles ${[...roles].join(", ") || "none"}.`);

  // 4 hero = the exception, first person, with an insult nickname
  const nick = String(story.hero?.nickname || "").trim();
  const firstPerson = lines.filter((l) => /\b(i|me|my|i'm|myself)\b/i.test(l.say)).length / Math.max(1, lines.length);
  add(4, "The hero is the exception: a kid, first person, with an insult nickname", nick && all.toLowerCase().includes(nick.toLowerCase()) && firstPerson >= 0.25,
    nick ? `Use «${nick}» in a line (the bully calls the hero that) and tell the story as «I».` : "Give the hero an insult nickname from the bully (story.hero.nickname) and use it in a «nickname» line.");

  // 5 small named cast 2-4 with one family member
  const cast = story.cast || [];
  const castNamed = cast.filter((c) => { const first = String(c.name || "").split(/\s+/).find((w) => w.length > 2 && !/^(grandma|grandpa|mayor|mr|mrs|ms|coach|aunt|uncle|the|old)$/i.test(w)) || c.name; return new RegExp(`\\b${String(first).replace(/[^\w]/g, "")}`, "i").test(all); });
  add(5, "Small named cast of 2-4: a family member, a bully, an ally", cast.length >= 2 && cast.length <= 4 && cast.some((c) => FAMILY.test(`${c.role} ${c.name}`)) && castNamed.length >= Math.min(2, cast.length),
    `Name 2-4 people (one family member, the bully, one ally who stays) and say each name in the story. Now: ${cast.length} in cast, ${castNamed.length} named in lines.`);

  // 6 a plant in the first half that the ending pays off (a clue, an odd detail, a habit, an old saying)
  const plants = lines.map((l, i) => ({ l, i })).filter(({ l, i }) => (l.beat === "plant" || l.beat === "habit") && i <= cut(0.55));
  const tail = lines.slice(cut(0.6)).map((l) => l.say).join(" ");
  const paid = plants.filter(({ l }) => nouns(`${l.beat === "habit" ? story.habit || "" : ""} ${l.say}`).some((w) => nouns(tail).includes(w)));
  add(6, "A plant in the first half that the ending pays off", paid.length >= 1,
    plants.length ? "The ending must reuse a plant's key word: the clue explains the reveal, or the habit wins the day." : "Add a «plant» line in the first half: a small odd detail (the rusty robot in the junkyard that turns its head when I walk by, grandma's old saying) that the ending explains with the same key word.");

  // 7 specific numbers (≥ 3)
  const nums = (all.match(/\b\d+\b/g) || []).length + (all.match(NUMBER_WORDS) || []).length;
  add(7, "Specific numbers (≥ 3)", nums >= 3, `Use at least 3 specific, funny numbers (late 40 minutes every day, 312 robots, fell off the roof 6 times). Now: ${nums}.`);

  // 8 trouble: the town is in danger or the hero is shamed in public, in the second half
  const trouble = lines.slice(cut(0.4)).some((l) => l.beat === "crisis");
  add(8, shape === "grind" ? "Trouble: the big event + a crisis" : "Trouble: a crisis in the second half that grows out of the rule",
    trouble && (shape !== "grind" || lines.some((l) => l.beat === "event")),
    shape === "grind" ? "Add the big public «event» (a game, a show) and a «crisis» line (losing four to zero, someone hurt)."
      : "Add «crisis» lines in the second half: the town's own thing turns on it (on the same night every robot freezes, the costumes won't come off, the thing they all trust turns on them).");

  // 9 voices: other people speak, short and in character
  const others = lines.filter((l) => l.who && words(l.say).length <= 12);
  add(9, "Other voices: 3+ short lines said by the cast (the bully, a teacher, the ally)", others.length >= 3,
    `Give 3+ lines to other people with "who": the bully's insult, a grown-up's one-liner («No robot, no recess.»), the ally. Under 10 words each. Now: ${others.length}.`);

  // 10 jokes: a short deadpan topper right after a setup line
  const toppers = lines.filter((l, i) => i > 0 && !["hook", "catch", "silence", "outro"].includes(l.beat) && words(l.say).length <= 6 && words(lines[i - 1].say).length >= 6 && lines[i - 1].say !== l.say).length;
  // the 17 viral shorts land one every 4 sentences (7-13 per 35); our first stories had 0-3
  const needTop = Math.max(5, Math.round(lines.length * 0.18));
  add(10, `Jokes: ${needTop}+ deadpan toppers (a setup line, then 2-6 words that land it)`, toppers >= needTop,
    `After a setup line, add a short deadpan line that lands it («My grandma's robot does her push-ups for her. She still complains.» «The mayor's robot gives his speeches. Nobody noticed for a year.»). Now: ${toppers}.`);

  // 11 a rhythm device: a repeated line or a countdown
  const counts = {};
  for (const l of lines) { const k = l.say.toLowerCase().replace(/[^a-z ]/g, "").trim(); counts[k] = (counts[k] || 0) + 1; }
  const repeated = Object.entries(counts).some(([k, c]) => c >= 2 && !soundOnly(k));
  const countdown = /(\d+)[^\d]+(\d+)[^\d]+(\d+)/.test(all) && (() => { const ns = (all.match(/\b\d+\b/g) || []).map(Number); for (let i = 2; i < ns.length; i++) if (ns[i - 2] > ns[i - 1] && ns[i - 1] > ns[i]) return true; return false; })();
  add(11, "A line that comes back (an old saying, a catch) or a countdown", repeated || countdown,
    "Repeat one short SPOKEN line at least twice: an old saying («What's yours always comes home.»), what someone always says («Not today, champ.»), or a catch.");

  // 12 the ending pays off the «except me», in the shape's own way
  const wi = idx((l) => l.beat === "win");
  const ri = idx((l) => l.beat === "reveal");
  const stock = shape !== "grind" && /\bwhile (you|they) were\b/i.test(all);
  const ends = shape === "grind" ? lines.some((l, i) => l.beat === "flip" && i > wi && wi >= 0) : ri >= cut(0.6);
  add(12, shape === "grind" ? "The ending: the win, then the town copies the hero" : "The ending: a «reveal» that answers why the hero is the exception",
    ends && !stock,
    stock ? "«While you were…» is the grind shape's ending: this story needs its own (a reveal that explains the except-me)."
      : shape === "grind" ? "After the win add «flip» lines: the whole town now does the hero's thing (name the cast doing it)."
        : "In the last third add a «reveal» line: the reason the hero was the exception all along (the mayor took mine, it was built for me, it was hiding until I needed it), explained by a plant.");

  // 13 last line = a callback to an early detail
  const last = lines[lines.length - 1]?.say || "";
  const early = lines.slice(0, Math.max(3, cut(0.4))).map((l) => l.say).join(" ");
  const shared = nouns(last).filter((w) => nouns(early).includes(w));
  add(13, "Last line = a callback to an early detail or the first line, with a twist", shared.length > 0,
    "End with a line that calls back an early detail or bends the first line («Everybody has a robot. Mine was in the attic.»).");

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
  return { score, shape, pass: score >= 12 && nWords >= 250 && !BANNED.test(all), checks: out, words: nWords, estSeconds, warnings: warn, copied };
}

export function printGate(r, log = console.log) {
  log(`Story gate (${r.shape}): ${r.score}/13 ${r.pass ? "PASS" : "FAIL (need 12, rewrite before drawing)"} · ${r.words} words · ≈ ${r.estSeconds} s`);
  for (const c of r.checks) log(`  ${c.ok ? "✓" : "✗"} ${c.id}. ${c.name}${c.ok ? "" : `\n      fix: ${c.fix}`}`);
  for (const w of r.warnings) log(`  ! ${w}`);
}
