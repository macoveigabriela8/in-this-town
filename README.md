# in-this-town

**The AI writes a 30-line story, then directs the film from preview sheets. The skill drafts, checks and films it.**

Give it one town rule, «In this town, everybody X except me», and you get a finished vertical story short:
a kid tells it, a blocky 3D night town plays it out, short captions at the bottom, music and sound effects,
75-120 seconds, 1080x1920. About 10 minutes per video with the AI's look-and-fix pass. The voice, the 3D town and the filming run on your
computer at no extra cost; the AI that writes and directs uses your AI app's plan (and the internet).

- **Three story shapes and a punch test before anything is drawn.** A mystery (why am I the exception?), a backfire
  (the town's own thing goes wrong) or a grind (train, win, the town copies you). 13 checks taken from viral
  «everybody … except me» shorts: the town as a world, other people talking, a joke every few lines, clues the ending
  pays off, an ending that answers the «except me»… A story needs 12 to be filmed.
- **A draft in seconds, then the AI's eyes.** The code drafts every shot from the story (words act: «laughed» turns the
  crowd, «rain» makes it rain, a name brings that person on screen) into `shots.json`, one line per shot. Numbered
  preview sheets show every shot; automatic checks flag bodies inside things, blocked or cut faces, captions on faces,
  black frames and lines that name someone who is not on screen. The AI fixes the failing lines, looks again, then films.
- **Light on the AI.** The AI edits small data files (a story and a shot list), never 3D code, so a small or free model
  can direct it too.
- **Installs itself.** Download the zip and tell your AI «install this skill», on Mac or Windows. No Python, no
  ffmpeg, no admin password, no keys.

## What it can make
Ask it «what can you make?» and it shows this menu. Every video is «In this town, everybody ___ except me», in one of
three kinds, each modelled on viral shorts of that kind:
1. **Everybody DOES something:** throws parties, plays video games, stares at phones, watches TV, sleeps all day, eats junk food.
2. **Everybody HAS something**, designed by the AI from blocks: a dragon, a robot, a pet monster.
3. **Everybody WEARS something**, designed the same way: a superhero cape, a mask, a crown.

The left-out kid has their own thing (basketball, a secret, a hidden talent…): they win with it, find out why they were
left out, or save the town with it. Funny, with a twist at the end. Told by a girl or a boy.

## Install
1. Download the zip (on GitHub: **Code → Download ZIP**).
2. Open your AI app (Claude Code or Antigravity) and say: **«Install this skill: <the zip>»** (drag the zip in, or give
   its path).
3. When it says ALL SET (1-3 minutes, once: it fetches the free voice), start a new chat and say:
   **«Make me an In this town short.»** It offers 3 ideas, or give it your own rule.
4. While it works, the app may ask permission to run the skill's commands or edit its files: choose
   **«Yes, and don't ask again»** so it can finish on its own (about 10 minutes).

**Good to know:** the install takes about 700 MB of disk (the free voice and the 3D tools), each video about 70 MB, in a
`town-videos` folder where you asked for it. **Update:** say «update the in-this-town skill» (it runs the installer
again and keeps the voice). **Remove:** delete the `in-this-town` folder from your AI app's skills folder. English only
for now. Tested on Mac with Claude Code; Windows and Antigravity are new.

**For the AI doing the install:** unzip it anywhere, then run the installer inside it, with no arguments:
`bash install.sh` on Mac / Linux, `powershell -ExecutionPolicy Bypass -File install.ps1` on Windows. It copies the skill
into the skills folders of Claude Code and Antigravity, brings a private Node if the computer has none (no admin needed),
installs the packages, the free voice and a browser if Chrome or Edge is missing, and ends with ALL SET.

Without downloading anything first, one line does the same:
Mac / Linux `curl -fsSL https://raw.githubusercontent.com/macoveigabriela8/in-this-town/main/install.sh | bash` ·
Windows (PowerShell) `& ([scriptblock]::Create((irm https://raw.githubusercontent.com/macoveigabriela8/in-this-town/main/install.ps1)))`

## Under the hood
1. `story.json`: the story, one line per beat (the recipe and what the town can draw: `recipe/STORY.md`).
2. `town check story.json`: the 12-check story test.
3. `town shots story.json`: free local voice → the drafted shot list `shots.json` + numbered preview sheets with flags.
4. The AI fixes the failing shots (`recipe/SHOTS.md`), then `town look story.json 4 9 12` re-checks and shows 4 moments of each.
5. `town make story.json`: films shots.json as written → music + sound effects → MP4 + final sheets.

Commands: `setup` · `check` · `pieces` · `shots` · `look` · `make` · `demo` (the built-in example).

## Credits
Font: Luckiest Guy by Astigmatic (Apache 2.0, from Google Fonts, `assets/fonts/`). Voice: Kokoro-82M (Apache 2.0)
via kokoro-js. 3D: three.js (MIT). Packages listed in package.json keep their own licenses.
