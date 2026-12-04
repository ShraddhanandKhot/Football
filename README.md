# Striker Arena — 3D browser football

An original, arcade-first 3D football game built with three.js. No build step, no external art, no backend.

This is the football follow-up to the Reel-Cricket build: same philosophy — procedural world, readable broadcast presentation, quick-to-learn controls, and a full match loop you can play in a browser tab.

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

- Your keeper starts every attack with a pass out to midfield. If the opposition touches the ball at any point, a red **FAILED** message appears and the attack restarts from your keeper.
- Your player runs and dribbles on his own; passes are never automatic. Point the cursor at a teammate to pass, or drag to pass/shoot wherever you aim. Arrow keys / WASD override the auto-run and let you steer the carrier directly.
- The opposition never attacks in this mode. It holds a compact defensive block in front of its goal and only sends one or two players to press, so you get plenty of space to build up and score.
- Goals and the scoreboard are real: the ball must cross the line. The opponent scores nothing.
- The 3-minute timer and the real result screen still apply.

### Penalty shootout rules

- Both teams take five penalties, alternating.
- You aim with the lime goal-plane marker; drag length sets power.
- The AI keeper can save your kick.
- On the AI's kick you control your keeper with the LEFT / DIVE / RIGHT buttons, `A`/`D` + `Space`, or a drag toward a side.
- If the score is level after five each, the shootout is a draw (no sudden death).

## What is in the game

- **11 v 11 football** on a full 105 × 68 m pitch.
- **Three modes**: **ATTACK** (default — easy, scripted-feeling attacking drill: keeper restarts, automatic pass chain, opponent only defends, any opponent touch = FAILED), **MATCH** (full 3-minute match where both teams attack and defend) and **PENALTIES** (5 v 5 shootout).
- **3-minute live match** with kickoff, real possession changes, interceptions, goals, throw-ins, corners, goal kicks and full time. In MATCH both teams attack and defend.
- **8 original clubs** with distinct kits and formations.
- **Real interceptions and FAILED feedback**: a pass only fails when an opponent actually blocks or wins the ball.
- **Three difficulty levels** (Easy / Normal / Hard) that tune AI speed, passing, shooting, pressing and keeper reflexes.
- **Procedural stadium in the reference style**: medium-green mown pitch, goals and nets, a blue perimeter wall with blue advertising boards, tiered stands with seated, individually varied supporters, floodlights and corner flags.
- **Penalty Shootout mode**: five penalties each. You take yours with the same drag-to-aim shot, while the AI keeper dives and can save. When the AI takes theirs, you control your goalkeeper: LEFT/RIGHT + DIVE buttons (or A/D + Space, or drag) to move and dive. Score is tracked kick by kick; a tie after five each is a draw.
- **Auto-run plus manual control**: outfielders move by AI — the carrier advances and evades, teammates make supporting runs, defenders press and mark. Hold arrow keys or WASD at any time to steer the active player yourself; releasing the keys hands control back to the auto-run.
- **Drag-to-pass-or-shoot**: with the ball, drag toward a teammate to pass exactly to them, or toward the goal to shoot at the exact goal-plane point. Drag distance sets power. A trajectory arrow and target marker show the intended destination. If an opponent actually intercepts a pass, a red **FAILED** message appears and possession switches; the opponent then attacks.
- **Smarter attacking shape**: fullbacks and midfielders join the attack based on how high the ball is, 2–3 support runners offer different passing angles, and a spacing pass keeps the unit from bunching around the ball.
- **Day / night / rain conditions**: bright day, a floodlit night with a starry sky and glowing lamps, and an overcast rain mode with falling rain streaks, a wet/darker pitch and rain ambience. Chosen from the CONDITIONS selector in the menu.
- **Procedural players**: jointed rigs with knee/elbow bends, shoulder caps, hands, faces, kit textures and back numbers. Animation states include idle, jog/run/sprint, kick/pass follow-through, first-touch trap, slide tackle, keeper crouch/dive/catch, celebration and stumble.
- **Movement feel**: acceleration/deceleration, automatic support/pressing runs, turn banking, sprint, slide and dive momentum, and dribble touches synced to the stride. The player in possession is marked by a coloured possession ring.
- **Broadcast HUD**: live scoreboard, timer, possession bar, goal banners, FAILED/SAVED set-piece messages, possession ring and result screen with the real final score.
- **Aim system**: drag toward a teammate or the goal; a cyan pass arrow / lime shot arrow and target marker show the exact destination; drag length is power.
- **Distance LOD**: small player details (numbers, hands, cuffs, nose, neck) are hidden for distant players to keep the frame rate up.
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
js/player.js          Procedural player rig, animation, active marker
js/ball.js            Ball physics, dribbling, collisions, goal/out detection
js/ai.js              Team shape, pressing, passing, shooting, keeper AI
js/input.js           Pointer / touch / keyboard input and ground raycasting
js/hud.js             Scoreboard, menus, messages, results, device handling
js/audio.js           Synthesized WebAudio SFX and crowd
js/main.js            Boot, match state machine, camera, simulation loop
vendor/three.module.js  three.js r160 (MIT)
```

## Design notes

- **Arcade, not simulation.** Ball physics, tackling and keeper saves are tuned for readable outcomes, not realism.
- **One active player.** Control follows the ball: you get the carrier when your team has it, and the nearest defender when it does not. This keeps the input scheme simple on both mouse and touch. The carrier auto-runs and auto-dribbles; passes are never automatic — point the cursor at a teammate to pass, or drag to shoot.
- **Fixed small ball substeps.** The ball integrates in ≤ 8 ms steps so fast shots do not tunnel through posts or the goal line.
- **Procedural only.** Every texture (pitch, crowd, ads, ball), every mesh and every sound is generated at runtime. There are no downloaded art assets, which keeps the game small and makes the project commercially safe.
- **Distinct players.** Skin tone, eye colour, hairstyle (crop, buzz, curly, side part, long, fade), stubble/beard and facial textures are generated per player from a deterministic seed, so a squad never looks cloned.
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
| ATTACK difficulty | opponent block depth/speed (the `0.52` scale in `updatePlay()`), `oppGk.saveReach` in `resetAttack()` |
| Animation style | pose targets in `js/player.js` (`update()`), especially the run, kick and slide blocks |
| Detail culling distance | the `d < 38` check in `updatePlay()` in `js/main.js` |
| More shot power | `userShoot()` power formula in `js/main.js` |

## Next steps for a commercial release

1. **Content**: more clubs/kits, a cup mode, a season/tournament bracket, stadium variants.
2. **Presentation**: jersey numbers, commentary lines, goal replays, crowd reactions, menu music.
3. **Modes**: online 1v1 (needs a server and netcode), local 2-player, training drills.
4. **Meta**: progression, unlocks, daily challenge, leaderboards.
5. **Platform**: bundle with Vite for production, add a PWA manifest and offline cache, add analytics/privacy policy, test on low-end Android devices.
6. **Monetization (optional)**: cosmetic kits, ad-based continues, rewarded boosts — with clear consent and age-appropriate handling.

## License / originality

The game code and all procedural art in this folder are original work for this project. three.js is MIT-licensed and vendored in `vendor/`. The design is inspired by arcade browser football games but does not copy any third-party code, assets, club marks or league IP.
