# Gears & Goo

Tiny tower wars on a desert planet for 1 to 8 players, with bots, in free for all or teams.
Units march on their own. You decide what each of your bases builds.

## Rules

- Every player starts with a headquarters (HQ) on the outer ring. Neutral outposts sit between the HQs, inner bases closer in, and the Core in the middle.
- A base produces nothing until you pick its style for 50 ore. The choice is permanent until the base is captured.
  - **Gears**: hover tech. It is tough, has long range and shields, builds slowly and scales late.
  - **Goo**: slime beetles. They are fast and cheap, swarm, and are strong early. Crushers burst into goolings.
- Each base builds one role, and you can switch it any time. Runner beats Shooter, Shooter beats Tank, Tank beats Runner.

  | Role    | Goo     | Gears  |
  | ------- | ------- | ------ |
  | Runner  | Skitter | Glider |
  | Shooter | Spitter | Lancer |
  | Tank    | Crusher | Walker |

- Units keep a small garrison at home. Everyone else marches along the lanes to the nearest base that your team does not own.
- Bases have no defense besides their units, unless you buy a tower. A tower is strong but expensive. Every HQ starts with a free one.
- Enemies standing on an undefended base drain its hold. When the hold is empty, the base flips. A captured base loses its style, its upgrades and its tower.
- Ore flows from every base you own. More bases pay disproportionately more, and capturing an HQ pays a bounty.
- You can spend ore on production upgrades (level 1 to 5), towers and research.
- Research has two trees, Gears and Goo, each with three tiers. In each tier you pick one of two cards.
  - Goo research is cheap and early.
  - Gears research is expensive but stronger.
  - Your second tree costs 50% more.
  - A tier needs 1, 2 or 4 bases of that style.
- Your unit cap grows with your bases.
- A player with no bases and no units is out. The last team standing wins.

## Controls

| Action                            | Mouse and keyboard               | Touch           |
| --------------------------------- | -------------------------------- | --------------- |
| Pan                               | Drag, or WASD and the arrow keys | Drag            |
| Zoom                              | Mouse wheel, `+` and `-`         | Pinch           |
| Select a base                     | Click it                         | Tap it          |
| Pick a role for the selected base | `1`, `2`, `3`                    | Radial menu     |
| Upgrade production or buy a tower | `U` or `T`                       | Radial menu     |
| Research                          | `R`                              | Research button |
| Jump to your HQ                   | `H`                              | Minimap         |
| Close                             | `Esc`                            | ×               |

- Phones show a radial menu around the base. Wider screens show a side panel.
- The minimap moves the camera.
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
| `view/hud.ts`        | Top bar, base panel, radial menu, research, minimap, edge arrows and toasts.                         |
| `view/palette.ts`    | Player colors and shades.                                                                            |
| `view/sound.ts`      | Web Audio synthesizer for all sounds.                                                                |
