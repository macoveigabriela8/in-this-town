---
name: in-this-town
description: Turns one town rule into a finished vertical story short, «In this town, everybody X except me» (blocky 3D night town, a kid tells it, short captions at the bottom, music, 75-120 s, 1080x1920 MP4). The voice, 3D town and filming run on the computer at no extra cost. Use when the user mentions "in this town", "everybody … except me", an In This Town story short, or asks for a short/video with a town rule. Also when they just say "make me an In this town short" with no rule (offer 3 ideas).
---

# In this town (everybody X except me)

You write the story, then you direct the film: the skill drafts every shot, and you look at every shot and fix the ones
that fail before anything is filmed. You only ever edit two small data files, `story.json` and `shots.json`. Never
write 3D, camera or animation code, and never edit the skill's files.

`SKILL_DIR` = the folder this SKILL.md is in. `TOWN` = the launcher in it, with its full path in quotes:
- Mac / Linux: `"SKILL_DIR/town"`
- Windows: `"SKILL_DIR\town.cmd"`
(`node "SKILL_DIR/town.mjs"` does the same when `node` works.)

## 1. First time only: setup
Run `TOWN setup` and wait for `ALL SET` (1-3 min, downloads the free voice once).
If there is no Node at all, run the installer from SKILL_DIR, it brings its own Node and needs no admin password:
Mac / Linux `bash "SKILL_DIR/install.sh"` · Windows `powershell -ExecutionPolicy Bypass -File "SKILL_DIR\install.ps1"`.

## 2. Pick the story
- The user asks what it can make («what kinds of stories?», «what can you do?»): show this menu as it is, then wait.
  > **I make «In this town, everybody ___ except me» shorts:** a kid tells it, a blocky 3D town plays it, 75-120 s. Three kinds:
  > 1. **Everybody DOES something:** throws parties · plays video games · stares at phones · watches TV · sleeps all day · eats junk food
  > 2. **Everybody HAS something** (I design it): a dragon · a robot · a pet monster
  > 3. **Everybody WEARS something** (I design it): a superhero cape · a mask · a crown
  >
  > The left-out kid has their own thing (basketball, a secret, a hidden talent…): they win with it, find out why they were
  > left out, or save the town with it. Funny, with a twist at the end. Told by a girl or a boy.
  > Pick 1, 2 or 3, or give me your own sentence.
- The user gave a rule («In this town, everybody … except me»): use it, go to step 3, ask nothing.
- The user gave no rule («make me a short»): show 3 ideas, one of each kind in the menu above (does, has, wears), as a
  short numbered list, one line each (the rule, the hero's thing, the twist in a few words), each in a different shape
  (STORY.md: `mystery`, `backfire`, `grind`). Build each on a card of
  that kind in `SKILL_DIR/recipe/CARDS.md` (skeletons of viral shorts, 1M+ views): same shape, new names, new details,
  new lines. Then wait for their pick («2»). «You choose» = pick yourself, for variety: run `date +%S` and use
  (seconds ÷ 20, rounded down) to take the kind (0 does, 1 has, 2 wears).
- «Make me 3 / 5 videos»: different town habits, hero things and shapes for each, one after the other.

## 3. Write the story
Read `SKILL_DIR/recipe/STORY.md` once: the 3 shapes, the punch rules, the 13 checks, and what the town can draw.
Pick the shape that fits the rule (`"shape"` in story.json; a HAS or WEARS rule is usually `mystery`). Read the
CARDS.md cards listed for that shape: take their mechanism, never their lines, names or gags.
Write `story.json` in the user's current folder. Every thing a line names must be drawable: a role, a place or an action
from STORY.md, or a piece you design. If the story needs something the town can't draw (an egg, a dragon, a giant cake),
design it as a piece (STORY.md, «design it as a piece»), run `TOWN pieces story.json`, open the sheet, and fix the parts
once if a piece doesn't read as the thing in two seconds. The same goes when the user asks to add something.

## 4. Check it, then make it punchier
Run `TOWN check story.json`. It must say `PASS` (12 or 13 of 13). On FAIL, rewrite only the lines it names, save, and
check again (up to 3 times).
Then the punch pass, once: read the story out loud in your head as a 10-year-old would hear it. Mark the 5 flattest
lines (no picture, no joke, no clue, no surprise) and rewrite each: a sharper detail, a deadpan topper, a line for
someone else to say, or cut it. Is there a laugh in the first 10 seconds? Would a kid guess the ending at line 5? If
yes, change the ending. Check again.

## 5. Draft the shots
Read `SKILL_DIR/recipe/SHOTS.md` once (the director's card: every field, what fails, how to fix it).
Run `TOWN shots story.json` (about 10 s). It writes `shots.json` (one line per shot) and numbered preview sheets of 18
shots each, the middle frame of every shot. A red cell = the automatic checks found something (the flags are listed
under the sheet paths and in each shot's `flags`).

## 6. Look and fix, one sheet at a time
For each sheet, in order:
1. Open it. Give every picture the 2-second test with its words (the strip on top): who or what is the line about,
   and is it there? Is any face cut or covered, any body inside something, the camera inside something, the picture
   black? Read the flags of the red ones.
2. Fix each failing shot by replacing its line in shots.json (SHOTS.md, «Fixes»). Change only what fails.
3. Run `TOWN look story.json <the numbers you changed>`: it re-checks all shots and shows 4 moments of each changed
   shot. Open the look sheets; fix again what still fails (2 tries per shot, then the plainest safe shot).
Then the next sheet. The film is ready when every shot passes the test and no flag is left that you can see in the
picture. Work fast: batch the fixes of a whole sheet into one look.

## 7. Make it, then the final look
Run `TOWN make story.json` (about 30 s). It films shots.json as you left it and prints the MP4 and final sheets. Open
every final sheet: if a shot still fails, fix it in shots.json and make again (once).
If you change story.json after step 5, run `TOWN shots story.json` again (it keeps your old list as shots.old.json).

## 8. Hand it over
Tell the user where the MP4 is, how long it is and the story's score, and open it. Offer one change in plain words
(«a funnier ending?», «a different hero?»): a story change means editing story.json and steps 4-7 again.
