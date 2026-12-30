# Breakout from Russia

A fast, co-op arcade first-person shooter that runs in the browser (Three.js, no build step).

You are Emeka, a Nigerian recruit lured to Kazakhstan with the promise of a factory job and
forced into a Russian staging camp in occupied Ukraine. With Kofi, Tendai and Moussa — fellow
trapped African conscripts — you blast your way through the camp, a convoy route and a cratered
border highway toward the Ukrainian line, to surrender.

> A work of fiction, inspired by reports of foreign workers coerced into military service.

## Play

```bash
npm start
```

Then open <http://localhost:8080>. Before each match the briefing screen asks how you play:
**PC** (keyboard & mouse or controller, full graphics) or **Mobile** (on-screen touch controls,
auto-fire, strong aim assist, lighter graphics). It defaults to whichever fits your device and
remembers your choice; it can also be changed in Settings. Click the game to capture the mouse. (Any static file server
works — ES modules just need to be served over HTTP, not opened as `file://`.)

## Features

- **Snappy gunplay** — hitscan rifles with recoil, bloom and headshots; enemies drop in 3–4 rifle hits.
- **Lifelike people and places** — every character is one smooth jointed mesh with their own face
  (`src/core/humanoid.js`; face shapes are in `FACES`); wind-blown trees, scrub and grass grow on
  textured ground (`src/core/nature.js`). Slow devices automatically ease off sharpness and grass.
- **Easy aiming on the move** — small accuracy penalty for moving, plus aim assist (slow-down over
  targets, tracking while you strafe, bullet magnetism, aim-snap on controller/touch). Auto by
  device: light on mouse, strong on controller and touch; adjustable in Settings.
- **Fluid movement** — sprint, slide (`C` while sprinting), slide-jump, crouch, and a **dodge roll**
  (`Alt` or double-tap a direction; `B`/`○` on a controller) that makes you briefly immune to gunfire.
- **Plays anywhere** — keyboard & mouse, controllers (Xbox, PlayStation, Switch Pro — with matching
  button icons, rumble and full menu navigation), and **phones/tablets** with on-screen touch
  controls: floating joystick, drag-to-look (also from the FIRE button), auto-fire, lighter graphics
  and Recruit difficulty by default.
- **Squad of four** — AI brothers follow you, flank, fight, scavenge weapons off the dead and
  **revive downed squadmates**. Get downed yourself and you can still fight with your pistol
  while you bleed out.
- **Local co-op, 1–4 players** — split-screen. Player 1 uses keyboard + mouse; plug in up to three
  gamepads and press **A / Start** in *Squad & Co-op* to join. Each human replaces an AI squadmate.
- **Looted loadouts** — start with nothing but an entrenching tool. Strip AK-74s, RPKs, Makarovs
  and RPG-7s from fallen guards. Scavenged **optics, drum magazines and suppressors** go into the
  squad stash; snap them on at **field workbenches**.
- **Improvised gear** — Molotovs brewed from motor-pool fuel (`Q`), rigged flare guns that blind
  enemies and **snipers** (`F`).
- **Squad Momentum** — kills fill a shared meter; chained multi-kills fill it much faster.
  Spend it on call-ins:
  - **Jammer Pulse** (25, `Z`) — fries every scout drone, jams radios and delays reinforcements.
  - **Brotherhood Rally** (50, `X`) — revives the downed and gives the whole squad heavy armor.
  - **Stolen Mortar** (75, `B`) — shells the point you aim at; flattens fortified roadblocks.
- **Pressure** — scout drones spot you and call in mortar fire; reinforcement trucks roll in on a
  visible countdown.
- **Cover everywhere** — shipping containers, jersey barriers, sand-basket walls, sheds and ruined
  houses break up every sightline. Barriers are 1.2 m tall: crouch to hide, stand to shoot over. In
  the convoy, sandbags on the Ural's tailgate do the same job.
- **Fun 3D characters** — rounded, toy-like figures with 3D eyes that blink, breathing idles, a
  swaggering walk and a lean into the run. Every squadmate has their own style (Kofi's pom-pom beanie,
  round glasses and backpack; Tendai's backwards cap, goatee and gold chain; Moussa's afro and beard),
  and enemy types read at a glance (goggled helmets, moustached ushanka gunners, officers in peaked
  caps and shades, balaclava rocketeers, ghillie snipers). About 9 draw calls per character, and
  lighter meshes in low-quality / mobile mode.
- **A living world** — a gradient sky with drifting
  clouds (stars and a moon at night), distant artillery flashes and rumbles, sweeping searchlights,
  burning barrels, smoking wrecks and waving flags. Static props are merged into a handful of draw
  calls, so the busier levels render with fewer draw calls than before.
- **Bank hack alerts** — every 2–3 minutes of play a phone notification pops up: your Russian
  salary account has been hacked again, and a different random amount is gone. The balance starts
  at the promised 210,000 ₽ and carries over between runs (`localStorage` key `bfr_bank`); once it
  hits zero, the "hackers" open loans in your name instead.

## Stages

**Prologue: How it starts.** *Start Campaign* asks how your story begins: the **dating
simulator** (*Looking for love*) or the **factory job simulator** (*A job abroad*). Both have you
create your character (name, home country, age, skin, hair, shirt) with a live 3D preview you can
drag to turn. That name and look carry through every stage: the briefings, the HUD and squad list,
and your 3D model in game.

**Prologue: A job abroad.** A jobs site lists one live vacancy: Factory Packer in Almaty,
Kazakhstan. Fill in the application, then haggle with the agent Mr. Tunde on WhatsApp while a stack
of fees drains your savings. His "trial shift" is a 30-second packing-line mini-game (pack the good
boxes in the yellow zone, leave the damaged red ones; Space / A / tap). Whatever you score, you're
hired. The ticket routes through Moscow, and there is no connecting flight.

**Prologue: Looking for love.** The dating path opens on your phone. Create your profile on the
Sweetline dating app (name, home country, age, look), and match with Anastasia from Moscow, whether
you swipe right or not. A week of sweet messages (you pick your replies) always ends the same way:
a one-way ticket to Moscow and a promise she'll be waiting at arrivals with flowers.

**Prologue: Sign the papers.** She isn't there. Two men in uniform take your passport and lead you
to a back office at Sheremetyevo, where an officer puts a contract in front of you, every word in Russian. Asking for a translation and
refusing both get you nowhere; the only way on is to sign (draw in the box with mouse, touch or
pen, or press `A` / `Enter` on it to scrawl). The stamp comes down, and then you learn what you
signed, with your name written in Cyrillic. After the first time, both prologue scenes have a
*Skip* button.

1. **Camp Lockdown** — night. Sneak out of the sleeping quarters with shovel takedowns, raid the
   armory, scavenge the motor pool and open (or blow) the main gate.
2. **Convoy Hijack** — dusk. One player drives the stolen Ural (`E` at the front of the bed) while
   the rest hang out of the back fighting technicals; smash or clear roadblocks.
3. **The Border Dash** — waves of troops, MG bunkers, sniper nests and a final barricade that only
   explosives will open. Reach the Ukrainian trenches and lower your weapon.

Stages are replayable from *Select Stage*; best times are saved locally. Three difficulties:
Recruit, Veteran and Hardened.

## Controls

| Action | Keyboard / Mouse | Gamepad |
| --- | --- | --- |
| Move / Look | WASD / Mouse | Left / Right stick |
| Fire / Aim | LMB / RMB | RT / LT |
| Sprint | Shift | L3 (toggle) |
| Roll | Alt / double-tap W A S D | B · ○ while moving |
| Slide / Crouch | C (tap while sprinting / hold) | B · ○ while sprinting / hold |
| Jump | Space | A |
| Reload | R | X (tap) |
| Interact / Revive | E (hold to revive) | X (hold) |
| Weapons | 1 2 3 / wheel | Y, D-down for RPG |
| Melee / takedown | V | R3 |
| Molotov / Flare | Q / F | LB / RB |
| Call-ins | Z / X / B | D-left / D-up / D-right |
| Pause | Esc / P | Start |

On touch screens: left thumb moves (push to the top edge to sprint), drag the right side to look,
and use the FIRE / AIM / JUMP / CROUCH / ROLL / RELOAD / SWAP / MELEE / USE buttons; tap the call-in
icons under the minimap. Turn the phone sideways.

## Code layout

```
index.html            menus, HUD styles, import map
src/main.js           boot, menus, co-op lobby, main loop
src/core/             input (keyboard/mouse, gamepad, touch), button glyphs, procedural audio,
                      particles/FX, collision + A* nav + static batching, procedural models, sky
src/game/             game orchestrator, player, aim assist, AI allies/enemies, drones/vehicles/projectiles,
                      weapons, momentum + call-ins, HUD, workbench
src/story/path.js     prologue: pick the dating or factory-job opening (Start Campaign)
src/story/profile.js  your character (name, home, look), saved and used in every stage
src/story/creator.js  character-creation fields + 3D preview, shared by both openings
src/story/preview3d.js turntable that shows 3D characters in menus
src/story/factory.js  prologue: job application, agent chat with fees, packing-line mini-game
src/story/dating.js   prologue: dating-app profile + chat
src/story/contract.js prologue: forced contract signing at the airport
src/stages/           camp.js, convoy.js, border.js (+ shared builders in common.js)
vendor/               three.js r170 (MIT)
```

All art and sound are generated in code — no external assets. Online (networked) co-op is not
implemented; co-op is local split-screen.
