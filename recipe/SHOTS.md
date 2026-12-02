# The director's card: shots.json

`TOWN shots story.json` drafts every shot of the film into `shots.json` (in the video's folder) and draws numbered
preview sheets. You are the director: look at the sheets, and change only the shots that fail. You edit data in one
file, never code. `TOWN make story.json` films the file exactly as you left it.

## One shot = one line of shots.json
```json
{"n":8,"t0":9.07,"t1":10.25,"beat":"example","say":"The mailman's dragon sneezes","flags":["blocked: a pole hides x_mailman's face (at 9.3 s)"],
 "about":{"who":["x_mailman"],"things":["dragon"],"line":"The mailman's dragon sneezes fire on every single letter."},
 "set":"street","cam":{"frame":"full","on":["x_mailman"],"side":1,"move":"push"},
 "actors":[{"id":"x_mailman","spot":"sidewalkL","move":"idle","face":"happy"}],
 "pieces":[{"name":"dragon","on":["x_mailman"],"mode":"beside"}]}
```
Read-only (the tool writes them): `n` (the number on the sheet), `t0`/`t1` (from the voice: keep), `beat`, `say` (the words
heard during the shot), `about` (who and what the line names), `flags` (what the checks found; rewritten by every look).
To edit a shot, replace its whole line. Keep it valid JSON (one line, commas between shots).

## What you can change
| field | what it does | values |
|---|---|---|
| `set` | the place | the keys of `"places"` at the top of shots.json |
| `mood` | the light | night · day · dawn · dusk · sunset · indoor (leave it out = the place's own light) |
| `cam.frame` | how close | wide (the whole place) · full (whole body; with a companion beside them = the pair) · medium (waist up) · close (head and shoulders) · extreme (face only) · low (from below, heroic) · group (2-3 people) · ots (over the 1st person's shoulder at the 2nd: `on: [a, b]`) · crowd (a few crowd faces) · behind (from behind, looking where they look) · top (from above) · insert (`"insert":"scoreboard"`) · piece (the story's big piece) |
| `cam.on` | who the camera films | ids of this shot's actors (first = the main one) |
| `cam.side` | which side the camera stands | 1 or -1 (flip it when something is in the way) |
| `cam.angle` | how far round from their front | 0 (straight on) … 1.2 (from the side); default 0.35 |
| `cam.dist` | further / closer | 1.3 = 30 % further, 0.8 = closer |
| `cam.variant` | which view of a wide or crowd shot | 0, 1, 2 … (each place has several) |
| `cam.move` | the camera's motion | push · pull · drift · orbit · rise · drop · pan · crash · shake |
| `actors` | the people in the shot | `{"id","spot","move","face"}` + optional `to` (walk to that spot), `hold`, `wear`, `dx`/`dz` (step, metres), `ry` (turn, radians), `talk: true` (mouth moves), `turnTo` (an id to face) |
| `actors[].id` | who | the keys of `"cast"`, or `x_<role>` for anyone else: grandma grandpa mom dad sister brother mayor teacher mailman coach baby chef doctor police neighbor shopkeeper dog fish |
| `actors[].spot` / `to` | where they stand / walk to | the spots of the shot's `set` in `"places"` |
| `actors[].move` | what they do | idle stand walk run jog dance cheer clap laugh pointlaugh point shrug talk sit sleep lie phone game eat wave jump facepalm cry shock proud think bow watch hold carry push dribble shoot kick juggle guitar sing read write stir punch pushup lift jumprope paint |
| `actors[].face` | the face | neutral happy laugh sad shock smug angry sleepy determined worried proud cry |
| `hold` / `wear` | in the hand / on the head | basketball soccerball phone controller guitar mic book pizza cake balloon trophy spatula pan candy popcorn drink dumbbell brush racket flashlight sign letter chesspiece / crown headband headset helmet medal nightcap partyhat sleepmask (or null) |
| `crowd` | townsfolk in the background | `{"n":16,"move":"cheer","face":"happy","area":"seats"}` (`area:"around"` + `near:<spot>` = a ring around a spot); remove it for nobody |
| `pieces` | the story's own pieces | `{"name","on":[ids],"mode":"beside"}` (a companion beside them) · `"head"` (worn) · `"hand"` (held) · `{"name","mode":"big","spot":"center"}` (the big thing in the middle; use `cam.frame` piece) · `"on":"crowd"` (beside crowd people) · `"side":1/-1` (which side on screen) · `"scale":0.5` (a tiny one) / `1.7` (a huge one) |
| `fx` | effects | `[{"kind":"rain","on":"<id>"}]`: confetti zzz notes sparkle hearts sweat rain snow bugs glow |
| `caption` | where the words sit in this shot | top · upper · middle · lower · bottom (leave it out = the first band with no face) |
| `score` | the scoreboard (venue) | `{"home":3,"guest":4}` |
| `sign` | the story's own words in the world: a board behind the main person, above their head | `"WALKING MAYA"`, `"DRAGON CUP"` (1-3 words: a name, a nickname, an event, a number) |
| `look` | a different kind of picture | `"cctv"`: a security-camera view (black and white, CAM 01, REC) for a night or secret moment |

## The look: what fails (the 2-second test on every picture)
In two seconds a stranger must see who or what the words are about, and nothing must look broken:
0. **Show what is said** (first and most important): the thing the words name is the STAR of the picture, big and
   clear («the baker's dragon is as big as a bus» = a dragon as big as a bus, not the baker's face). A face close-up
   is right only for a feeling («I cried», «she smiled»). Every line looks different from the one before: another
   place, frame or side. The viral originals change the picture on every line; a row of look-alike shots fails.
1. **Missing**: the person, pet, piece, place or weather the line names is not in the picture (flag `missing`).
2. **Bodies**: a person inside a wall, car, fence, furniture or another person; feet sunk in or floating (flag `inside`).
3. **Faces**: a face cut by the frame edge, too small, or covered by a pole, a hand, a piece, another body or a caption word (flags `cut`, `blocked`, `piece`, `caption`).
4. **Camera**: inside or against something (flag `lens`); a black or empty picture (flag `dark`).
5. **Time**: night right after «the next morning», or the reverse (flag `time`).
6. **Variety**: the same picture twice in a row (flag `jump`), a set-up used a 3rd time (flag `repeat`).
Treat every flag as real: a fix costs one edit and a 2-second look. Keep a flag only when the look strip shows the
problem in none of its 4 moments (a «blocked» flag can be a net, a goal frame or a fence you only notice in motion).

## Fixes (do the first one that fits)
| problem | edit |
|---|---|
| the line names the story's piece but the shot is a face (or the piece is small or off screen) | `cam.frame` full (a huge one: `cam.dist` 1.6), keep the piece in `pieces` with `"star": true`; a size word sets `"scale"` (tiny 0.5, size of a bus 1.9, bigger than a house 3) |
| a pole, wall, hand or body covers the face | `cam.side` → the other value; still covered → another `cam.frame` (full ↔ medium ↔ low) |
| face cut by the edge, subject too small | `cam.frame` medium or full; `extreme` → `close`; `cam.dist` 1.2 |
| caption on a face | `"caption":"bottom"` (or `"top"`); still on a face → a wider frame |
| a person inside something | another `spot` of the same set, or step them with `dx`/`dz` (2-3 m) |
| the line names someone not on screen | add them to `actors` (with a `spot`) and put them first in `cam.on` |
| the line names the story's piece, not on screen | add it to `pieces` (`beside` the owner) and use `cam.frame` full; a big thing → `mode: "big"` + `cam.frame` piece |
| a line about me (I, my) without the hero | the hero in `actors` and `cam.on` (practice spot, or walking on the street: `spot: walkStart, to: walkEnd, move: walk`) |
| weather or sky said, not shown | `fx` rain / snow / bugs; a storm also `mood: night`; «full of wings» = `pieces` `on: "crowd"` + a wide shot |
| night/day slip | `mood` day (or remove it) |
| jump cut / repeated set-up | another frame, side, spot or place for one of them |
| we see someone's back (a speaker, the person the line is about) | `cam.side` → the other value, or `close` on them alone; give the listener `turnTo` |
| only the back of a head at the bottom edge (from behind) | `cam.frame` full or low instead of behind |
| a crowd shot with half faces at the bottom | `cam.dist` 1.3, or `"caption":"bottom"`, or frame wide |
| the action said is not done | the right `move` (laughed → laugh, cried → cry, ran → run with `to`) |
| a row of look-alike shots (person standing, companion beside, again and again) | act each line out (a move, a `to` walk, a face), and change frame, side or place every time: never the same set-up twice in a row |
| the words name something the town can't draw | rewrite that line in story.json (STORY.md, «Every line is a picture»), then shots again |

After a batch of fixes: `TOWN look story.json <the numbers you changed>`. It checks every shot again and shows 4 moments
(start → end) of each shot you name. Fix again what still fails (2 tries per shot, then pick the plainest safe shot:
`full` or `medium`, side 1, the person on their home spot).
