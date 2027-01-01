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
- **Aim lock** (`src/game/aimlock.js`) — the view locks onto an enemy, drone or truck engine and stays on
  it, then moves to the next one. Tap LOCK (or AIM) on touch, hold `LT` on a controller, press `T` on a
  keyboard. Flick to change enemy or let go. It needs a clear line to the target, so cover breaks it.
- **Fluid movement** — sprint, slide (`C` while sprinting), slide-jump, crouch, and a **dodge roll**
  (`Alt` or double-tap a direction; `B`/`○` on a controller) that makes you briefly immune to gunfire.
  Shooting while you sprint makes you faster still, forward or sideways, even while aiming.
- **Plays anywhere** — keyboard & mouse, controllers (Xbox, PlayStation, Switch Pro — with matching
  button icons, rumble and full menu navigation), and **phones/tablets** with on-screen touch
  controls: floating joystick, drag-to-look (also from the FIRE button), auto-fire, lighter graphics
  and Recruit difficulty by default.
- **Phones** — the touch HUD has its own sizes in `index.html` (`body.touch …`): nothing to read below 11 px, buttons
  at least 42 px, clear of the notch. Molotov, flare and smoke buttons show only while you carry some. The game pauses when you
  switch apps and waits while the phone is upright. *Add to Home Screen* gives full screen on iPhones (`manifest.webmanifest`).
- **Squad of four** — AI brothers follow you, flank, fight, scavenge weapons off the dead and
  **revive downed squadmates**. Get downed yourself and you have 20 seconds to fight on with
  your pistol: kill the enemies around you (three at most) and you get back up.
- **Local co-op, 1–4 players** — split-screen. Player 1 uses keyboard + mouse; plug in up to three
  gamepads and press **A / Start** in *Squad & Co-op* to join. Each human replaces an AI squadmate.
- **Looted loadouts** — start with nothing but an entrenching tool. Strip AK-74s, RPKs, Makarovs
  and RPG-7s from fallen guards. Scavenged **optics, drum magazines and suppressors** go into the
  squad stash; snap them on at **field workbenches**.
- **Shotguns** (`src/game/buckshot.js`) — the MP-133 pump-action and the Saiga-12 sit in the sidearm
  slot (`2`). Eight pellets a shot: lethal within about 10 m, weak past 20. The MP-133 loads shell by
  shell and you can fire mid-reload. You start with it in the convoy and at the border, and find it in
  the camp armory and the duty trench; enemy shotgunners drop the Saiga.
- **Improvised gear** — Molotovs brewed from motor-pool fuel (`Q`), rigged flare guns that blind
  enemies and **snipers** (`F`).
- **Ways to beat a sniper** (`src/game/snipers.js`) — smoke grenades (`G`) hide you, a hit while his
  scope flashes kills outright, close shots pin him down, and a ladder leads to his nest and his SVD.
- **Enemies with real firepower** — soldiers throw frag grenades and firebombs to flush you out of
  cover, grenadiers lob rounds from an under-barrel launcher, and shotgunners rush you. A shout and
  a red GRENADE marker give you about two seconds to sprint or roll clear.
- **Squad Momentum** — kills fill a shared meter; chained multi-kills fill it much faster.
  Spend it on call-ins:
  - **Jammer Pulse** (25, `Z`) — fries every drone, jams radios and delays reinforcements.
  - **Brotherhood Rally** (50, `X`) — revives the downed and gives the whole squad heavy armor.
  - **Stolen Mortar** (75, `B`) — shells the point you aim at; flattens fortified roadblocks.
- **Drone raids** — explosive FPV drones hit every stage, camp included, and dive on anyone in the
  open: guards, brothers and you. Half of the drones you see lock on, and a lock kills you 3 seconds
  later unless you shoot the drone down (or fry it with the Jammer Pulse). A red circle on the
  ground closes in under you for the last 3 to 4 seconds before a drone lands on you. **Drones cannot hurt anyone inside a house**: going in under a roof also breaks a lock.
- **Quiet spells and checkpoints** (`src/game/pacing.js`) — a fight of six kills or more is followed by
  24 seconds (12 on the road) when no wave, truck, raid or ambush starts. Each one saves a
  checkpoint: after a defeat, *Retry from the last fight* puts the squad, its gear and the cleared
  ground back as they were. The clock keeps running across tries, so best times stay honest.
- **Hits that land** — a head hit, a blast, the shovel or a few rounds close together rock a soldier
  back for a moment: he stops firing and loses his aim. He cannot be staggered again for 1.6 seconds.
- **A long way round, and a way through** — riskier detours hold better gear, and each stage has one
  shortcut: loose boards on the armory's back door (camp), the wooden service gate by the left verge
  of the full roadblock (convoy) and a cracked block under the west machine gun (border). On the
  road, drive over yellow-banded supply boxes for ammunition and repairs.
- **How close it was** — a failed stage shows how far you got and your furthest yet.
- **Screen effects** (Settings, `src/core/feel.js`) — Full, Gentle or Off for camera shake, road bumps
  and sky flashes. `feel.js` is shared with Kunta's other web games.
- **Pressure** — scout drones spot you and call in mortar fire; reinforcement trucks roll in on a
  visible countdown.
- **Life in the camp** — Camp Lockdown opens with a walk around: four errands and eight people or
  things to stop at, while the guards ignore you (`src/stages/campLife.js`). Attack, fire a gun or
  linger in the armory and the calm ends early. Once you have walked it, a retry can skip it.
- **Shoot out the lights** — each lamp you break darkens the camp; guards must be much closer to
  spot you in the dark, and they shoot worse (`src/game/lights.js`).
- **Red barrels explode** when shot, and set each other off.
- **Waves on the way out** — five waves close in as you push from the barracks through the gate
  (`src/game/waves.js`). The camp wakes up slowly: five soldiers sneak in to surprise
  you, then five more every 20 seconds, up to 10 after you at once in the first two minutes and 20
  after four (`SQUADS` and `RAMP` in `src/stages/camp.js`).
- **Drones dodge** — shoot at one and it may dart aside, a few times at most (`src/game/dodge.js`).
- **Guns** (`src/core/guns.js`) are drawn from side profiles of the real ones, with working iron
  sights and a simpler version for soldiers to carry.
- **Weathered surfaces** — cracked concrete, brick under flaking plaster, planks, rust and canvas are
  painted by the shaders in `src/core/surface.js` (pass `surf: 'brick'` etc. to `mat()`); `wall()`
  adds posts, copings and broken tops. On low graphics
  (the phone default) `src/core/atlas.js` paints those surfaces once into one small shared texture, and
  every solid prop is merged into one shared material, so a level takes a third of the draw calls.
  Trees, bushes and enemies further than about 18 m are flat pictures of their own models
  (`src/core/flat.js`), and each kind of tree has one shared model.
- **Two enemy looks** — every enemy wears one of two shared looks (`ENEMY_LOOKS` in
  `src/game/enemy.js`); weapons and tactics still vary by type.
- **Propaganda on the walls** — ten original Soviet-style posters and murals hang inside the buildings.
  They are painted in code on one shared sheet (`src/core/propaganda.js`); `hang()` in
  `src/stages/common.js` puts one on a wall. Huts and ruined houses get theirs automatically.
- **Barricades outside the barracks** — timber, tyres, barbed wire, tank traps and concrete blocks
  give you cover from the first step.
- **Bulletproof barriers** — every barrier stops bullets from both sides, even for a soldier pressed right up
  against it. Only explosives break the ones that can break. Concrete T-walls, steel shields and double-height sand baskets
  (`src/stages/barriers.js`, placed with `tallCover()`) hide you standing up in every stage; on the Ural there
  are two steel corners in the bed. On the march, a guard whose shot hits a barrier walks round it.
- **Cover everywhere** — shipping containers, jersey barriers, sand-basket walls, sheds and ruined
  houses break up every sightline. Barriers are 1.2 m tall: crouch to hide, stand to shoot over. In
  the convoy, sandbags on the Ural's tailgate do the same job.
- **Character looks** — each squad member has their own face, build, hair, headgear and clothes,
  and the player's character is the one you made in the opening
- **A living world** — a gradient sky with drifting
  clouds (stars and a moon at night), distant artillery flashes and rumbles, sweeping searchlights,
  burning barrels, smoking wrecks and waving flags. Static props are merged into a handful of draw
  calls, so the busier levels render with fewer draw calls than before.
- **Ambushes** — once the alarm is up, soldiers hide around random corners on your route in the camp
  and at the border, then jump out with a shout. They hold fire for a beat, so quick reactions win.
- **Bank balance and hacks** — your Russian salary balance sits at the bottom of the screen,
  starting at the promised 210,000 ₽. Every few seconds a small pop-up says you've been hacked
  and lost another 100 ₽, 1,000 ₽ or more, and the balance flashes as it drops. It carries over
  between runs (`localStorage` key `bfr_bank`); once it hits zero, the "hackers" take out loans in
  your name and it goes negative.

## Stages

**Prologue: How it starts.** *Start Campaign* asks how your story begins: the **dating
simulator** (*Looking for love*) or the **factory job simulator** (*A job abroad*). Both have you
create your character (name, home country, age, skin, hair, shirt) with a live 3D preview you can
drag to turn. That name and look carry through every stage: the briefings, the HUD and squad list,
and your 3D model in game.

**Prologue: A job abroad.** A jobs site lists one live vacancy: Factory Packer in Almaty,
Kazakhstan. Fill in the application, then answer the agent Mr. Tunde on WhatsApp: three taps, three
fees, and your savings are gone. On a phone the chat fills the screen. The ticket routes through Moscow, and there is no connecting flight.

**Prologue: Looking for love.** The dating path opens on your phone. Create your profile on the
Sweetline dating app over three short pages (name and country, age and skin, hair and shirt), then choose who to talk to:
Anastasia (Moscow), Daria (Saint Petersburg), Alina (Kazan), Yulia (Sochi) or Polina (Novosibirsk). Each has
her own portrait, job and conversation, and all of them come on just as sweet and just as fast. A week of sweet messages (you pick your replies) always ends the same way:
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
   The column moves at your own running speed, slowed to match a wounded player. The drones swerve
   as they fly and come from all four sides. A wire fence runs round the whole level, with valleys
   beyond it.
   Rifles stay slung on the march. **Fall behind the sergeant and the guards at the back shoot you
   in the leg**: a lasting wound that never heals during the stage. One wound slows you, two take
   away sprint and roll, three slow you further, and the next shot drops you (your brothers drag
   you up while the column halts). Leaving your post in the trench or the camp gets the same
   treatment. **Run away on the march back** and the officers open fire: first your leg, then you go down. Survive three shifts, then sleep until night.
2. **Camp Lockdown** — night. Sneak out of the sleeping quarters with shovel takedowns, raid the
   armory, scavenge the motor pool and open (or blow) the main gate.
3. **Convoy Hijack** — dusk. One player drives the stolen Ural (`E` at the front of the bed) while
   the rest hang out of the back; smash or clear roadblocks. Technicals tailgate you and **ram the
   truck**. Killing the driver only buys a few seconds before someone else grabs the wheel: destroy
   the engine, blow two tires or take out the whole crew and the vehicle crashes. The highway has
   four potholed lanes with concrete barriers to dodge, for you and for them. The ammo crate
   restocks every 5 seconds.
4. **The Border Dash** — waves of troops, MG bunkers, sniper nests and a final barricade that only
   explosives will open. Reach the Ukrainian trenches and lower your weapon.

## Story flashbacks (playable)

After Camp Lockdown, Convoy Hijack and The Border Dash the game cuts back in time to a short **playable** scene in first
person, showing how Emeka got here:

1. **The Offer** (job-agent opening only; the dating app replaces it on the other path) — a street in Lagos. Find money for Mama's medicine (ride the okada, ask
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
| Aim lock | T (toggle) | hold LT |
| Sprint | Shift | L3 (toggle) |
| Roll | Alt / double-tap W A S D | B · ○ while moving |
| Slide / Crouch | C (tap while sprinting / hold) | B · ○ while sprinting / hold |
| Jump | Space | A |
| Reload | R | X (tap) |
| Interact / Revive | E (hold to revive) | X (hold) |
| Weapons | 1 2 3 / wheel | Y, D-down for RPG |
| Melee / takedown | V | R3 |
| Molotov / Flare | Q / F | LB / RB |
| Smoke grenade | G | View / Share |
| Call-ins | Z / X / B | D-left / D-up / D-right |
| Pause | Esc / P | Start |

On touch screens: left thumb moves (push to the top edge to sprint), drag the right side to look,
and use the FIRE / AIM / LOCK / JUMP / CROUCH / ROLL / RELOAD / SWAP / MELEE / USE buttons; tap the call-in
icons under the minimap. Turn the phone sideways.

## Code layout

```
index.html            menus, HUD styles, import map
src/main.js           boot, menus, co-op lobby, main loop
src/core/             input (keyboard/mouse, gamepad, touch), button glyphs, procedural audio,
                      particles/FX, collision + A* nav + static batching, procedural models, sky
src/game/             game orchestrator, player, aim assist, AI allies/enemies, ambushes, drones/vehicles/projectiles,
                      weapons, enemy ordnance (ordnance.js), momentum + call-ins, drone raids, HUD, workbench
src/story/path.js     prologue: pick the dating or factory-job opening (Start Campaign)
src/story/profile.js  your character (name, home, look), saved and used in every stage
src/story/creator.js  character-creation fields + 3D preview, shared by both openings
src/story/preview3d.js turntable that shows 3D characters in menus
src/story/factory.js  prologue: job application, short agent chat with fees
src/story/dating.js   prologue: dating-app profile, swiping + chat
src/story/matches.js  the five women on the app: portraits, bios and conversations
src/story/contract.js prologue: forced contract signing at the airport
src/story/scenes.js   playable flashbacks after each stage (flashbacks.js story/choices, ui.js dialogue card)
src/stages/           duty.js, camp.js, convoy.js, border.js (+ shared builders in common.js)
vendor/               three.js r170 (MIT)
```

All art and sound are generated in code — no external assets. Online (networked) co-op is not
implemented; co-op is local split-screen.
