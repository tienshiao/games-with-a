# Popcorn Panic (game 4)

A third-person, cartoon-shaded 3D game set in a popcorn factory where things keep going wrong.
Built with plain Three.js + TypeScript + Vite. Made for the web, played on an iPad.

## Run

```bash
bun install
bun run dev        # serves on localhost and the LAN
```

Open the `Network:` URL Vite prints on the iPad (same Wi-Fi). `bun run typecheck` type-checks;
`bun run build` makes `dist/`.

## Controls

| | Touch (iPad) | Keyboard + mouse |
|---|---|---|
| Walk | Thumb anywhere on the left side — a stick appears under it | WASD / arrows |
| Look | Drag anywhere else | Click to grab the mouse, then move it (Esc lets go) |
| Action | Big round button, bottom right | Click, E, or Space |
| Music on/off | ♪ button, top right under the money | M |

The action depends on where you are: **PICK** a ripe cob you're facing in the corn field (it goes in
the basket on your back), **LOAD** your cobs into the intake crate by the husker, **SCOOP** kernels
(or finished popcorn, when facing the butter & salt tray), **TOSS** a loaded shovel, **PACK** a
shovel of popcorn into the box on the shipping belt, or **PUMP** when standing at the pump (hold to
push the handle down, let go to let it up — one down-and-up is a stroke).

## The factory today

0. **Corn field** — out the red barn door in the left wall (it swings open as you walk up). Pick
   cobs into your basket (5 max); a picked stalk grows a new cob after a while.
1. **Corn husker** — drop cobs in the crate beside it; each cob becomes a pile of kernels that rides
   the belt to the cleaner. No cobs, no kernels.
2. **Kernel cleaner** — *jammed!* Its spout pours kernels onto the floor (alarm flashing).
3. **Popper** — shovel kernels into its yellow hopper; popcorn shoots out into the bin beside it.
4. **Pump → Butter & salt** — pump the handle to push popcorn from the bin up the glass pipe.
   Buttered popcorn piles up on the tray in front.
5. **Pack & ship** — an empty box comes out of the box maker and stops on the belt across the room from
   butter & salt. Scoop popcorn off the tray and **PACK** it in (two shovel-loads fill a box). A
   full box folds shut, gets taped and rides out through the shipping hatch in the right wall.
   Each box shipped earns money, shown top right.

The money is the only score so far; there's no timer or goal yet.

Sound starts at the first touch, click or key (browsers, and iPad Safari especially, stay silent until
then). On an iPad, the ring/silent switch or Control Centre's silent mode also mutes it.

## Where things live

| File | What's in it |
|---|---|
| `src/config.ts` | **Every tunable number**: speeds, camera, kernel counts, shovel size, station names/colours/positions, field/door/window/street/Christmas/cob settings, packing (box size, price per box) |
| `src/factory.ts` | The room, the barn door, the front windows and every machine, built from simple shapes |
| `src/field.ts` | The corn field outside: stalks, cobs, fence, sky, hills; flying cobs |
| `src/town.ts` | The street outside the front windows: road, sidewalks, shops and houses, lamps, parked cars |
| `src/christmas.ts` | Christmas in the town: string lights, wreaths, snow on roofs, the banner, the big tree, falling snow |
| `src/audio.ts` | All the sound, synthesized (no sound files): gameplay sound effects, and the Christmas music box playing Jingle Bells, Deck the Halls and We Wish You a Merry Christmas |
| `src/player.ts` | The worker model, walk cycle, shovel poses, cob basket |
| `src/kernels.ts` | Kernel physics (piling, wading, shovelling, falling into hoppers) |
| `src/puffs.ts` | Flying popcorn (arcs into the bin and boxes, rides the pipe) |
| `src/packing.ts` | Pack & ship: the box maker, shipping belt, boxes, and the hatch |
| `src/input.ts` | Keyboard, mouse, and multi-touch → move / look / action |
| `src/hud.ts` | On-screen buttons, hints, and the money counter. New right-side buttons go here |
| `src/toon.ts` | The cartoon look: banded toon shading and ink outlines |
| `src/game.ts` | Glue: the frame update, pick/load/shovel/pump/pack rules, corn supply, money, camera |
