# Gears & Goo

Tiny tower wars on a frontier planet for 1 to 8 players, with bots, in free for all or teams.
Units are free and march on their own in waves. You decide what each of your bases builds and which lane it sends its units down.

## Rules

- Every player starts with a headquarters (HQ) on the outer ring. A bouncing "YOU" arrow marks yours. Neutral outposts sit between the HQs, inner bases closer in, and the Core in the middle.
- A base produces nothing until you pick its style. The choice is permanent until the base is captured.
  - **Gears** (50 ore): hover tech. It is tough, has long range and shields, builds slowly and scales late. Its research turns towers and units into a fortress that outlasts an early rush.
  - **Goo** (50 ore on an HQ, 30 elsewhere): slime beetles. They are fast and swarm, need less army room (0.85 each), and drain a base's hold twice as fast. They win by taking the map early. Crushers burst into goolings.
- Each base builds one role, and you can switch it any time. Runner beats Shooter, Shooter beats Tank, Tank beats Runner.

  | Role    | Goo     | Gears  |
  | ------- | ------- | ------ |
  | Runner  | Skitter | Glider |
  | Shooter | Spitter | Lancer |
  | Tank    | Crusher | Walker |

- Units cost nothing. Each styled base builds them on its own.
- Units keep a small garrison at home. Every 30 seconds a wave goes out: every other unit marches off at once. The top bar counts down to the next wave.
- Each base sends its wave down a lane you pick, toward one of its neighbors. **Auto** sends units to the nearest base your team does not own. Units that reach one of your own bases stay if its garrison has room and otherwise follow that base's lane.
- Bases have no defense besides their units, unless you buy a tower. A tower is strong but expensive. Every HQ starts with a free one.
- Enemies standing on an undefended base drain its hold. When the hold is empty, the base flips. A captured base loses its style, its upgrades and its tower.
- Ore flows from every base you own. More bases pay disproportionately more, and capturing an HQ pays a bounty.
- You can spend ore on production upgrades (level 1 to 5), towers and research.
- Research has two trees, Gears and Goo, each with three tiers. In each tier you pick one of two cards.
  - Goo research is cheap and early.
  - Gears research is expensive but stronger.
  - Your second tree costs 50% more.
  - A tier needs 1, 2 or 4 bases of that style.
- Your army cap grows with your bases.
- A player with no bases and no units is out. The last team standing wins.
- Each match rolls one of four biomes: Dune Sea, Red Canyon, Crystal Flats or Ash Wastes. Styled bases reshape the ground around them: metal plates and pylons for Gears, slime and egg pods for Goo. The terrain is only for looks.

## Tips, music and settings

- Tips explain the game as it happens: your HQ, styles, free units, waves, lanes, spending, captures and sieges. Tap **Got it** to dismiss one or **No more tips** to turn them off. Tips you have seen do not come back.
- A Space Western soundtrack loops once per wave and builds to a climax right before each wave leaves.
- The ⚙ menu switches sound effects, music and tips on and off. The setup screen also has a tips switch. The settings are saved in the browser.

## Controls

| Action                            | Mouse and keyboard                     | Touch                            |
| --------------------------------- | -------------------------------------- | -------------------------------- |
| Pan                               | Drag, or WASD and the arrow keys       | Drag                             |
| Zoom                              | Mouse wheel, `+` and `-`, or + and −   | Pinch, or + and −                |
| Show the whole map                | `F` or ⤢                               | ⤢                                |
| Jump to your HQ                   | `H` or ⌂                               | ⌂                                |
| Select a base                     | Click it                               | Tap it                           |
| Pick the lane for its waves       | Click an arrow on a lane, or the panel | Tap an arrow on a lane, or panel |
| Pick a role for the selected base | `1`, `2`, `3`                          | Base panel                       |
| Upgrade production or buy a tower | `U` or `T`                             | Base panel                       |
| Research                          | `R`                                    | Research button                  |
| Close                             | `Esc`                                  | ×                                |

- Wider screens show the base panel at the side. Phones show it as a sheet at the bottom.
- Tapping the chosen lane again sets the base back to Auto.
- The minimap moves the camera, and ▾ folds it away.
- Double taps and browser pinch zoom are blocked, so the page itself never zooms.
- Arrows at the screen edge point to your team's bases under attack, in the attacker's color.

## Modules

| Module               | Role                                                                                                 |
| -------------------- | ---------------------------------------------------------------------------------------------------- |
| `manifest.ts`        | Catalog entry.                                                                                       |
| `game/rules.ts`      | Unit stats, counters, economy, research cards and the cost functions shared by the host and the HUD. |
| `game/map.ts`        | Ring and center map that scales with the player count, plus lane routing.                            |
| `game/world.ts`      | Fixed-step simulation at 20 Hz: production, movement, combat, capture and elimination.               |
| `game/bot.ts`        | Easy, Normal and Hard bots that issue the same orders as players.                                    |
| `game/random.ts`     | Seeded random numbers.                                                                               |
| `net/protocol.ts`    | Binary messages: lineup, start, picture (snapshot at 10 Hz) and order.                               |
| `session/session.ts` | Host (authoritative simulation, lineup and bots) and guest sessions.                                 |
| `view/app.ts`        | Entry point: setup screen, battle input, match over.                                                 |
| `view/scene.ts`      | Canvas 2D renderer in a 3/4 view, with camera, interpolation and the events that trigger effects.    |
| `view/art.ts`        | Vector art for units and bases.                                                                      |
| `view/effects.ts`    | Particles, projectiles, beams and ground decals.                                                     |
| `view/hud.ts`        | Top bar, wave countdown, base panel, lanes, research, settings, minimap, zoom, tips and toasts.      |
| `view/terrain.ts`    | Biomes, ground painting and the terrain that grows around styled bases.                              |
| `view/tips.ts`       | Which tip to show for the current situation, and when it counts as followed.                         |
| `view/settings.ts`   | Saved settings: sound effects, music, tips and seen tips.                                            |
| `view/music.ts`      | Web Audio Space Western soundtrack, synced to the wave timer.                                        |
| `view/palette.ts`    | Player colors and shades.                                                                            |
| `view/sound.ts`      | Web Audio synthesizer for all sounds.                                                                |
