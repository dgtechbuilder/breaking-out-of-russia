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
- **A living world** — blocky, outlined characters with painted faces, a gradient sky with drifting
  clouds (stars and a moon at night), distant artillery flashes and rumbles, sweeping searchlights,
  burning barrels, smoking wrecks and waving flags. Static props are merged into a handful of draw
  calls, so the busier levels render with fewer draw calls than before.
- **Bank hack alerts** — every 2–3 minutes of play a phone notification pops up: your Russian
  salary account has been hacked again, and a different random amount is gone. The balance starts
  at the promised 210,000 ₽ and carries over between runs (`localStorage` key `bfr_bank`); once it
  hits zero, the "hackers" open loans in your name instead.

## Stages

**Prologue: Looking for love.** *Start Campaign* opens on your phone. Create your profile on the
Sweetline dating app (name, home country, age, look), and match with Anastasia from Moscow, whether
you swipe right or not. A week of sweet messages (you pick your replies) always ends the same way:
a one-way ticket to Moscow and a promise she'll be waiting at arrivals with flowers.

**Prologue: Sign the papers.** She isn't there. Two men in uniform take your passport and lead you
to a back office at Sheremetyevo, where an officer puts a contract in front of you, every word in Russian. Asking for a translation and
refusing both get you nowhere; the only way on is to sign (draw in the box with mouse, touch or
pen, or press `A` / `Enter` on it to scrawl). The stamp comes down, and then you learn what you
signed, with your name written in Cyrillic. After the first time, both prologue scenes have a
*Skip* button.

1. **Frontline Duty** — the day before the breakout. Every four in-game hours (06:00, 10:00, 14:00)
   the handlers whistle the foreign conscripts into a column and march them up the road to the
   trenches to shoot down Ukrainian FPV drones (and, later, a scout drone that calls in mortars).
   Rifles stay slung on the march. **Fall behind the sergeant and the guards at the back shoot you
   in the leg**: a lasting wound that never heals during the stage. One wound slows you, two take
   away sprint and roll, three slow you further, and the next shot drops you (your brothers drag
   you up while the column halts). Leaving your post in the trench or the camp gets the same
   treatment. Survive three shifts, then sleep until night.
2. **Camp Lockdown** — night. Sneak out of the sleeping quarters with shovel takedowns, raid the
   armory, scavenge the motor pool and open (or blow) the main gate.
3. **Convoy Hijack** — dusk. One player drives the stolen Ural (`E` at the front of the bed) while
   the rest hang out of the back fighting technicals; smash or clear roadblocks.
4. **The Border Dash** — waves of troops, MG bunkers, sniper nests and a final barricade that only
   explosives will open. Reach the Ukrainian trenches and lower your weapon.

## Story flashbacks (playable)

After Camp Lockdown, Convoy Hijack and The Border Dash the game cuts back in time to a short **playable** scene in first
person, showing how Emeka got here:

1. **The Offer** — a street in Lagos. Find money for Mama's medicine (ride the okada, ask
   Uncle Chidi, or call the number), walk down to Tunde Travels & Jobs, pick a job off the
   agent's card, raise the "processing fee" (sell the okada to a neighbour, the quick-loan
   kiosk, or "pay from your salary"), collect a ticket that goes through Moscow, then say
   goodbye to Mama and Ada at the taxi.
2. **The Arrival** — Sheremetyevo arrivals hall: the man with your name takes your passport.
   The van, a crowded dormitory where the job is "cancelled", and a government office with a
   40-page contract in Russian.
3. **The Front** — a training ground (instructor, the sergeant's phone call home), then the
   truck west to the staging camp, where you choose between your bunk, the wire, or your
   brothers.

You make choices by walking up to people and things (`E` / `X` · `□` / USE) and picking a line
(number keys, D-pad + `A`, or tap). Choices change what happens, what you owe and what later
scenes remember, but every path leads to the same trap. A ledger tracks the salary you were
promised against what you have actually sent home: nothing.

Skip or restart a flashback from the pause menu, rewatch it from the results screen, or turn
flashbacks off in Settings. Story text is in `src/story/flashbacks.js`; the places are in
`src/story/scenes.js`.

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
src/story/dating.js   prologue: character creation + dating-app chat (Start Campaign)
src/story/contract.js prologue: forced contract signing at the airport
src/story/scenes.js   playable flashbacks after each stage (flashbacks.js story/choices, ui.js dialogue card)
src/stages/           duty.js, camp.js, convoy.js, border.js (+ shared builders in common.js)
vendor/               three.js r170 (MIT)
```

All art and sound are generated in code — no external assets. Online (networked) co-op is not
implemented; co-op is local split-screen.
