# 🌋 Lava Leap — 3D Adventure

A 3D browser platformer where the floor is lava. Hop across sinking rocks, climb
stairs, ride moving platforms and a sky elevator, dodge spinners, sweepers and
fireballs, and dive through the portal to clear each level.

## Run it

Three.js is vendored locally (`js/vendor/`), so no CDN or install is needed —
just serve the folder with any static server:

```bash
cd LavaLeap
python3 -m http.server 8765
# then open http://127.0.0.1:8765
```

## Controls

| Input | Action |
|---|---|
| `W A S D` / arrows | Move |
| `Space` | Jump (hold for higher, tap for a hop) |
| `Shift` | Sprint |
| Mouse | Camera (click to pointer-lock; drag works too) |
| `R` | Respawn at checkpoint |
| `P` / `Esc` | Pause |
| `M` | Mute |

Touch devices get a virtual joystick + jump/sprint buttons.

## The course — infinite only ♾️

One endless, procedurally generated course (fresh layout every run). Segments chain
together with physics-verified jump distances, hazards always leave a safe spot or a
timing window, checkpoints appear regularly, and chunks stream in/dispose behind you so
it runs forever. Pause → *End run* shows distance / gems / deaths / time / score.

**Difficulty modes** (picked on the menu, remembered between sessions):

| Mode | Object speed | Generation |
|---|---|---|
| 🟢 Chill | 0.75× | easier gaps & hazards |
| 🟡 Classic | 1× | balanced |
| 🔴 Inferno | 1.45× | harder everything |

**Obstacles:** sinking rocks · stairs · narrow beams · moving platforms (linear,
vertical elevator, and circular orbit rides) · bounce pads · **dash pads** ·
**conveyor belts** that push you back · **pulse platforms** that shrink/grow ·
vanishing rocks · spinning spiked bars · sweeping lava bars · **pendulum wrecking
balls** · **falling rocks** with warning shadows · fireball turrets with refuge pads.

**Juice:** gem streak multiplier (chain gems within 3.5s for up to ×13 points, pitch
rises with your streak), gem magnetism, dash/sprint FOV kick, screen shake, landing
dust, glow sprites, and a generative WebAudio soundtrack (Am–F–C–G plucks + bass).

- 44 collectible gems, flag checkpoints, per-level timer/death stats
- Difficulty choice remembered between sessions (localStorage)
- Animated shader lava, floating ember particles, procedural WebAudio sound effects
- Debug handle in devtools: `window.__lavaLeap` (`teleport`, `runFrames`, …)

## Project layout

```
index.html          UI overlays (menu / HUD / pause / complete) + touch controls
css/style.css
js/main.js          engine: physics, camera, input, player animation, game state
js/world.js         Three.js world building: lava/sky shaders, platforms, hazards, decor
js/generator.js     infinite-mode segment generator + chunk streaming runtime
js/audio.js         procedural sound effects (WebAudio, no audio files)
js/vendor/          vendored three.module.js (r160)
```
