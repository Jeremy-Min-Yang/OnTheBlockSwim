# OnTheBlockSwim

A 3D swim-start reaction game (Three.js r128). You see the race through a swimmer's eyes on the starting block. Wait for the start beep, then press Space or tap to dive. If you move before the beep, it's a false start.

Run it from a local web server. The page fetches `swimmer.json` and `sounds/*.mp3`, which browsers block when you open the file directly:

```sh
python3 -m http.server 8000   # then open http://localhost:8000
```

## Files

| File | What it does |
|------|--------------|
| `index.html` | Page markup and the script load order |
| `css/style.css` | Goggle overlays, caption, menu and result panel |
| `js/core.js` | Math helpers, renderer, scene, camera, `box` / `bar` / `tubeGeo` geometry helpers |
| `js/pool.js` | Saved options (lane, lens), pool tank, water and caustic shaders, lane ropes, flags, starting blocks |
| `js/arena.js` | Grandstands, hall, ceiling lights, scoreboard (`drawBoard`), crowd, lighting |
| `js/effects.js` | Particles: camera flashes, splash droplets, underwater bubbles |
| `js/swimmers.js` | The 7 rivals: fallback figures, rigged-model posing (`applyPose`, `plantFeet`, `makeModel`), dive animation |
| `js/player.js` | Your body: fallback POV arms, camera rig and tweens, dive path, loading `swimmer.json` |
| `js/audio.js` | Web Audio graph, synthesized crowd and effects, start beep, starter call from `sounds/marks.mp3` |
| `js/game.js` | Race state machine, results and stats, menu / result panel, input, main loop, startup |
| `swimmer.json` | Rigged swimmer model in glTF format, with `stand`, `crouch` and `stream` poses |
| `sounds/` | `crowd.mp3` (looping crowd), `marks.mp3` (step-up tone, "take your marks", beep) |

The `js/` files are plain scripts that share one global scope, so their order in `index.html` matters: each file can use anything defined in the files loaded before it. Startup runs from the end of `game.js`.

Race flow: `menu` → `prep` (whistles, step up) → `marks` (waiting for the beep) → `go` → `dove` → `done`.
