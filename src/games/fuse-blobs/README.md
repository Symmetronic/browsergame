# Fuse Blobs

A cozy bomb maze party game for 1 to 8 players.

## The game

Blobs drop bombs in a maze, break crates and collect power-ups (+bomb, +range, +speed). The last blob wobbling wins the round, and the first to win 3 rounds wins the match. After 2 minutes, walls close the arena from the outside in.

- The setup screen seats every person from the lobby and fills up to 4 blobs with bots. The host can add up to 8 blobs, set each bot to Easy, Normal or Hard, and pick an arena. A bot takes over when a person leaves mid-match.
- Three arenas: Classic, Ice Rink (blobs slide) and Portals (blobs warp between paired portals).
- Phones play in landscape with a joystick on the left half and a bomb button on the right. Desktops use WASD or the arrow keys, Space to drop a bomb, 1 to 6 for emotes and M to mute.

## Netcode

The host runs the only authoritative simulation at 30 ticks per second. Every second tick, the host sends each guest a binary snapshot over an unordered channel. It contains positions quantized to 1/1000 tile and only the tiles that changed since the snapshot the guest last acknowledged. Guests send their input in small batches that repeat unacknowledged samples. Guests predict their own blob, reconcile it with each snapshot and smooth out corrections. They show other blobs 3 ticks in the past, interpolated between snapshots. With 8 players, a guest receives about 2 KB/s and sends about 0.25 KB/s.

## Modules

| Module              | Responsibility                                                        |
| ------------------- | --------------------------------------------------------------------- |
| `manifest.ts`       | Name, player range and lazy entry for the catalog                     |
| `game/arena.ts`     | Arena layouts: tiles, spawns, ice, portals and the closing spiral     |
| `game/round.ts`     | Deterministic simulation of one round: movement, bombs, blasts        |
| `game/match.ts`     | Rounds, countdowns, scores and the winner of a match                  |
| `game/bot.ts`       | Bot players in three difficulties                                     |
| `game/random.ts`    | Seeded random numbers, so that every simulation is reproducible       |
| `session/setup.ts`  | Participants, bots and the arena choice before a match                |
| `session/host.ts`   | Host session: runs the match and serves guests                        |
| `session/guest.ts`  | Guest session: prediction, reconciliation and interpolation           |
| `net/protocol.ts`   | Binary encoding of snapshots, inputs and control messages             |
| `net/connection.ts` | Typed messages over the platform's channels                           |
| `view/app.ts`       | Entry point: screens, the frame loop and clean-up                     |
| `view/renderer.ts`  | Canvas drawing of arenas and blobs                                    |
| `view/effects.ts`   | Particles, screen shake and flashes                                   |
| `view/moments.ts`   | What happened between two frames, which drives effects, sound and HUD |
| `view/sound.ts`     | Synthesized sound effects and vibration                               |
| `view/controls.ts`  | Touch joystick, bomb button and keyboard                              |
| `view/hud.ts`       | Player chips, timer, banners and emotes                               |
| `view/screens.ts`   | Setup and match-over screens                                          |
| `style.css`         | All styles, scoped under `.fuse-blobs`                                |
