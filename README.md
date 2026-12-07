# Striker Arena — 3D browser football

An original, arcade-first 3D football game built with three.js. No build step, no backend.

This is the football follow-up to the Reel-Cricket build: same philosophy — a procedural world, readable broadcast presentation, quick-to-learn controls, and a full match loop you can play in a browser tab. Every one of the 22 players is a rigged, skeletally animated GLB character with his own skin tone, hairstyle, hair colour, body scale and shirt number.

## Run it

From this folder:

```bash
python -m http.server 8123
```

Then open <http://localhost:8123>.

On Windows you can also double-click `serve.bat`.

> The game uses ES modules, so it must be served over HTTP. Opening `index.html` directly from disk (`file://`) will not work in most browsers.
>
> After an update, hard-refresh with **Ctrl + F5**. Module URLs carry a `?v=` cache-buster; if you edit the code, bump that version in `index.html` and the imports.

### Attack mode rules (default)

- Every attack starts immediately with the ball at a midfielder's feet, and opponents are pushed outside the 9.15 m kick-off radius so the first touch cannot be stolen. If the opposition touches the ball at any point after that, a red **FAILED** message appears and the attack restarts.
- Your player runs and dribbles on his own; passes are never automatic. Point the cursor at a teammate to pass, or drag to pass/shoot wherever you aim. Arrow keys / WASD override the auto-run and let you steer the carrier directly. If you do not take a drag shot once the carrier reaches the box, the game automatically shoots into the corner away from the keeper so the attack always resolves.
- The opposition never attacks in this mode. It is spread across the whole pitch in its formation (not parked in a block in front of its goal), holds that spread and only sends the nearest player to challenge the ball, so you have to thread passes through the entire team.
- Goals and the scoreboard are real: the ball must cross the line. The opponent scores nothing.
- The 3-minute timer and the real result screen still apply.

### Match possession rules

- MATCH plays with the same auto-run attacking shape as ATTACK, but the opposition actively comes between the ball and its goal to steal.
- When an opponent wins a challenge, the ball is usually knocked loose rather than handed over cleanly; sometimes they keep it. Either way your nearby players react first and the 50/50 is decided by difficulty.
- Your team wins loose balls and tackles back quickly on EASY. NORMAL is a little harder, and HARD is a little harder again, but your players still usually come away with the ball.

### Penalty shootout rules

- Both teams take five penalties, alternating.
- **Every kick uses a different outfield player, each with his own shirt number.** The takers rotate through #10, #11, #9, #8 and #7 for each team.
- You aim with the lime goal-plane marker; drag length sets power.
- On release the taker plays a stuttering, Neymar-style run-up — a quick start, a hesitation hop and a strike step — and the ball only leaves his boot at the end of it.
- The keeper never stands still: both the AI keeper and your keeper shuffle and feint on the line before the strike.
- The AI keeper can save your kick.
- On the AI's kick you control your keeper with the LEFT / DIVE / RIGHT buttons, `A`/`D` + `Space`, or a drag toward a side.
- A scored penalty starts a celebration: the taker sprints for the nearest corner and lands a full somersault.
- A missed or saved penalty drops the taker to one knee — head down, hands slumped — while the camera closes in on him.
- If the score is level after five each, the shootout is a draw (no sudden death).

## What is in the game

- **11 v 11 football** on a full 105 × 68 m pitch.
- **Three modes**: **ATTACK** (default — scripted-feeling attacking drill: keeper restarts, automatic pass chain, opposition spread across the whole pitch but only challenges near the ball, any opponent touch = FAILED), **MATCH** (full 3-minute match where both teams attack, defend and contest loose balls) and **PENALTIES** (5 v 5 shootout).
- **3-minute live match** with kickoff, real possession changes, interceptions, goals, throw-ins, corners, goal kicks and full time. In MATCH both teams attack and defend, and your team is favoured to win every loose ball and tackle-back, scaled by difficulty.
- **8 original clubs** with distinct kits and formations.
- **Real interceptions and FAILED feedback**: a pass only fails when an opponent actually blocks or wins the ball.
- **Three difficulty levels** (Easy / Normal / Hard) that tune AI speed, passing, shooting, pressing and keeper reflexes.
- **Procedural stadium in the reference style**: medium-green mown pitch, goals and nets, a blue perimeter wall with blue advertising boards, tiered stands with seated, individually varied supporters, floodlights and corner flags.
- **Penalty Shootout mode**: five penalties each, with a new taker and shirt number for every kick. You take yours with the same drag-to-aim shot, while the AI keeper dives and can save. When the AI takes theirs, you control your goalkeeper: LEFT/RIGHT + DIVE buttons (or A/D + Space, or drag) to move and dive. A missed or saved kick ends with the taker dropping to one knee in disappointment, filmed from a low camera. Score is tracked kick by kick; a tie after five each is a draw.
- **Auto-run plus manual control**: outfielders move by AI — the carrier advances and evades, teammates make supporting runs, defenders press and mark. Hold arrow keys or WASD at any time to steer the active player yourself; releasing the keys hands control back to the auto-run.
- **Drag-to-pass-or-shoot**: with the ball, drag toward a teammate to pass exactly to them, or toward the goal to shoot at the exact goal-plane point. Drag distance sets power. A trajectory arrow and target marker show the intended destination. If an opponent actually intercepts a pass, a red **FAILED** message appears and possession switches; the opponent then attacks.
- **Smarter attacking shape**: fullbacks and midfielders join the attack based on how high the ball is, 2–3 support runners offer different passing angles, and a spacing pass keeps the unit from bunching around the ball.
- **Day / night / rain conditions**: bright day, a brighter floodlit night with a starry sky and glowing lamps (clear pitch, crowd and sky), and an overcast rain mode with falling rain streaks, a wet/darker pitch and rain ambience. Chosen from the CONDITIONS selector in the menu.
- **Rigged 22-player squads**: every outfielder and both goalkeepers use GPU-skinned GLB characters (`public/models/striker.glb`, `keeper.glb`) driven by `THREE.AnimationMixer`. Smooth `crossFadeTo` transitions blend **Idle**, **Run**, **Kick**, **Dive**/**DiveLeft** and **Dejected**; the keeper chooses the mirrored dive clip from his facing. Kit colours, skin tone and hair colour are tinted per player at runtime.
- **Synced arms and hands**: the Run clip carries a real opposing arm swing with bent elbows, shoulder/clavicle motion, wrist follow-through and a relaxed finger curl; Idle adds a subtle breathing sway to the arms and hands. Arms are no longer static while the legs move.
- **Individual hair, faces and numbers**: each GLB ships eight Blender-authored hairstyles (crop, buzz, curly, quiff, long, side-part, man-bun and afro) with eyebrows that follow the head bone. Every player deterministically receives one style, a skin tone, a hair colour and a body scale, and wears his real squad number **1–11** on a runtime-generated back decal.
- **Corner celebrations**: after your team scores in ATTACK or MATCH, the scorer and nearby outfield teammates sprint to the attacking corner, then perform a full airborne somersault, with the camera tracking the scorer. Only the user's team does this; the opposition never somersaults. Penalty celebrations use the same flip.
- **Movement feel**: acceleration/deceleration, automatic support/pressing runs, turn banking, sprint, slide and dive momentum, and dribble touches synced to the stride. The player in possession is marked by a coloured possession ring.
- **Broadcast HUD**: live scoreboard, timer, possession bar, goal banners, FAILED/SAVED set-piece messages, possession ring and result screen with the real final score.
- **Aim system**: drag toward a teammate or the goal; a cyan pass arrow / lime shot arrow and target marker show the exact destination; drag length is power.
- **Game LOD**: the Blender body is decimated to ~27k triangles for browser performance; each player shows only his chosen hair mesh, and all 22 characters share the same geometry and animation clips through skeleton cloning.
- **Audio**: synthesized kicks, passes, tackles, saves, posts, whistles, crowd bed and goal horns via WebAudio.
- **Mobile support**: landscape gate, touch drag passing and shooting, tap a teammate to pass, optional PASS / SWITCH buttons.
- **Saved preferences**: last club and difficulty are remembered in localStorage.

## Controls

### Desktop

| Action | Input |
| --- | --- |
| Move | Automatic — all players are AI-controlled |
| Pass | Drag toward a teammate and release; the cyan arrow snaps to the receiver |
| Shoot | Drag toward the goal and release; the lime arrow shows the goal-plane target |
| Power | Drag distance (longer drag = firmer pass/shot) |
| Through pass | Drag into open space and release |
| Pass (alternative) | Right-click to pass to the best teammate |
| Lob pass | Right double-click |
| Pause | `Esc` or `P` |
| Conditions | Choose DAY / NIGHT / RAIN in the menu before kick-off |
| Match mode | Choose ATTACK, MATCH or PENALTIES in the menu |
| Penalty save | `A`/`D` or `←`/`→` move the keeper · `Space` or drag to dive · on-screen LEFT/DIVE/RIGHT |

### Mobile

| Action | Input |
| --- | --- |
| Move | Automatic — no movement input needed |
| Pass | Drag toward a teammate and release, or tap a teammate |
| Shoot | Drag toward the goal and release |
| Power | Drag distance |
| Pause | Pause button |

Every player moves automatically. Your team attacks and defends as a unit; the player nearest the ball is marked with a lime ring and the current ball carrier has a coloured possession ring (cyan for your team, red for the opponent).

When your team has possession, drag toward **a teammate** to pass exactly to them, or drag toward **the opposition goal** to shoot at the exact goal-plane point. The arrow and target marker preview the destination; the drag distance sets the power. The carrier slows slightly while you aim so the drag is controllable. When the opponent has possession, your team automatically drops into its defensive shape and presses; you do not need to steer a defender.

If an opponent genuinely intercepts one of your passes, a red **FAILED** message appears and possession transfers. The opponent AI then attacks with its own passing and shooting. Goals, saves, blocks and the final score are all based on the ball actually crossing the line — there are no random or scripted scores.

## Project layout

```
index.html            HUD, menu, pause, result, rotate gate
css/style.css         Broadcast theme and responsive/mobile layout
js/config.js          Pitch, match, difficulty, clubs, formations, helpers
js/world.js           Procedural stadium, pitch texture, goals, stands, ads, lights
js/player.js          Player rig, GLB character setup, hair selection, animation state machine, active marker
js/characters.js      Shared GLB loader / skeleton cloning for the outfield and keeper builds
js/ball.js            Ball physics, dribbling, collisions, goal/out detection
js/ai.js              Team shape, pressing, passing, shooting, keeper AI
js/input.js           Pointer / touch / keyboard input and ground raycasting
js/hud.js             Scoreboard, menus, messages, results, device handling
js/audio.js           Synthesized WebAudio SFX and crowd
js/main.js            Boot, match state machine, camera, simulation loop
public/models/        striker.glb and keeper.glb (rigged, skinned, eight hairstyles, LOD body)
vendor/three.module.js  three.js r160 (MIT)
vendor/GLTFLoader.js    three.js GLTFLoader r160 (MIT)
vendor/SkeletonUtils.js three.js SkeletonUtils r160 (MIT)
vendor/BufferGeometryUtils.js  three.js BufferGeometryUtils r160 (MIT)
```

## Design notes

- **Arcade, not simulation.** Ball physics, tackling and keeper saves are tuned for readable outcomes, not realism.
- **One active player.** Control follows the ball: you get the carrier when your team has it, and the nearest defender when it does not. This keeps the input scheme simple on both mouse and touch. The carrier auto-runs and auto-dribbles; passes are never automatic — point the cursor at a teammate to pass, or drag to shoot.
- **Fixed small ball substeps.** The ball integrates in ≤ 8 ms steps so fast shots do not tunnel through posts or the goal line.
- **Procedural world, rigged heroes.** The pitch, stadium, crowd, ball, UI and all audio are generated at runtime. The player base is a CC0 MakeHuman-derived GLB; this project cleans it, decimates it to a game-ready LOD, fits a football kit, authors Kick/Dive/DiveLeft clips, builds eight hair meshes and exports the optimized files in `public/models/`. All 22 players use the rigged builds.
- **Foot-contact sync.** The user's shot/pass leaves the ball on the exact frame the striker's boot reaches it: `KICK_IMPACT_SECONDS` in `js/player.js` matches the contact key in the authored Kick clip, and the ball launch is deferred to that mixer time.
- **Distinct players.** Each player deterministically gets a skin tone, hair colour, one of eight Blender-authored hairstyles, a body scale and his own shirt number, so a squad never looks cloned.
- **No real clubs or leagues.** All eight clubs, kits, names and ad boards are fictional and original.

## Tuning knobs

| Want | Change |
| --- | --- |
| Faster/slower players | `MATCH.playerSpeed` / `MATCH.sprintSpeed` in `js/config.js` |
| Longer match | `MATCH.duration` |
| Bigger goal | `PITCH.goalW` / `PITCH.goalH` |
| Harder AI | `DIFF.hard` values in `js/config.js` |
| More/less keeper saves | `DIFF.*.keeper`, and the save block in `js/ball.js` |
| Camera closer/further | `dist` / `height` lerp in `updateCamera()` in `js/main.js` |
| Day / night / rain look | the `ENV` table and `setCondition()` in `js/world.js` |
| Night floodlight strength | `SpotLight` intensity/angle in `js/world.js` |
| Rain density / speed | `COUNT`, `speed` in `makeRain()` in `js/world.js` |
| Attacking runs and spacing | `updateAttackingTeam()` / `attackTarget()` in `js/ai.js` |
| Penalty keeper skill | `diff.keeper` in `js/config.js`, `saveReach` in `setupPenaltyKick()` |
| ATTACK difficulty | opposition spread/press in the `ctx.attack` branch of `js/ai.js`, the `0.52` speed scale in `updatePlay()`, `oppGk.saveReach` in `resetAttack()` |
| Ball winning / loose balls | `oppSteal`, `oppKeep`, `userSteal`, `userPickup`, `oppPickup` per difficulty in `js/config.js` |
| Animation style | `js/player.js` (`updateGLBAnimation()` for every rigged player; procedural fallback only if a GLB fails to load) |
| Kick/ball contact timing | `KICK_IMPACT_SECONDS` in `js/player.js`; must match the Kick clip's contact frame |
| Club kit tint | `kit_jersey` / `kit_shorts` / `kit_socks` / `kit_trim` material names in `Player.attachGLB()` |
| Body LOD | the `GameDecimate` ratio in `.work/tools/blender_build.py` (`0.30` = ~27k triangles) |
| Hair style / colour / skin | `hairVariant`, `skinColor`, `hairColor` in `Player`'s constructor and `Player.attachGLB()` |
| More shot power | `userShoot()` power formula in `js/main.js` |

## Next steps for a commercial release

1. **Content**: more clubs/kits, a cup mode, a season/tournament bracket, stadium variants.
2. **Presentation**: commentary lines, goal replays, crowd reactions, menu music.
3. **Modes**: online 1v1 (needs a server and netcode), local 2-player, training drills.
4. **Meta**: progression, unlocks, daily challenge, leaderboards.
5. **Platform**: bundle with Vite for production, add a PWA manifest and offline cache, add analytics/privacy policy, test on low-end Android devices.
6. **Monetization (optional)**: cosmetic kits, ad-based continues, rewarded boosts — with clear consent and age-appropriate handling.

## License / originality

The game code and all procedural art in this folder are original work for this project. The rigged character base is **Gorgehold Scout** by [3dassets.dev](https://3dassets.dev), dedicated to the **CC0 1.0 Universal** public domain; its anatomy derives from MakeHuman's CC0 foundation. This project cleaned and joined the mesh, decimated it to a browser LOD, fitted the football kit, built eight hairstyles and eyebrows, added runtime squad-number decals and authored the Kick/Dive/DiveLeft clips in Blender before exporting `striker.glb` / `keeper.glb`. three.js is MIT-licensed and vendored in `vendor/`. The design is inspired by arcade browser football games but does not copy any third-party code, assets, club marks or league IP.
